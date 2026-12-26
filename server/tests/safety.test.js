import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createFileService } from '../src/services/fileService.js';
import { createSafetyService } from '../src/services/safetyService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
let app, Report;

beforeEach(async () => {
  const User = fakeModel();
  Report = fakeModel();
  const passwordHash = await argon2.hash(password);
  for (const username of ['alice', 'bob']) {
    await User.create({ username, email: `${username}@example.com`, passwordHash, emailVerifiedAt: new Date() });
  }
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      safety: createSafetyService({ User, Block: fakeModel(), Report }),
      files: createFileService({ User, Attachment: fakeModel() }),
      clientOrigin: origin,
    },
  });
});

async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  const csrf = (req) => req.set('X-CSRF-Token', res.body.csrfToken);
  return {
    get: (path) => agent.get(`/api/v1${path}`),
    post: (path, body) => csrf(agent.post(`/api/v1${path}`)).send(body),
    remove: (path) => csrf(agent.delete(`/api/v1${path}`)),
    upload: (to, query = '') =>
      csrf(agent.post(`/api/v1/files/to/${to}${query}`)).set('Content-Type', 'application/octet-stream').send(Buffer.from('x')),
  };
}

describe('blocking and reporting', () => {
  it('stops contact in both directions until unblocked', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    expect((await alice.post('/blocks', { username: 'bob' })).status).toBe(204);
    expect((await alice.get('/blocks')).body.blocked).toEqual(['bob']);
    expect((await bob.upload('alice')).status).toBe(403);
    expect((await alice.upload('bob')).status).toBe(403);
    expect((await bob.post('/chat/messages', { username: ' ALICE ' })).status).toBe(403);
    await alice.remove('/blocks/bob');
    expect((await bob.upload('alice')).status).toBe(201);
  });

  it('stores only what the reporter sends', async () => {
    const alice = await login('alice');
    const report = { username: 'bob', reason: 'spam', messages: ['buy now'] };
    expect((await alice.post('/reports', report)).status).toBe(204);
    expect(Report.rows[0].sharedMessages).toEqual(['buy now']);
    expect((await alice.post('/reports', { ...report, reason: 'nonsense' })).status).toBe(400);
  });

  it('lets a view-once file be downloaded only once, by the recipient', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    const { id } = (await alice.upload('bob', '?once=1')).body;
    expect((await alice.get(`/files/${id}`)).status).toBe(404);
    expect((await bob.get(`/files/${id}`)).status).toBe(200);
    expect((await bob.get(`/files/${id}`)).status).toBe(404);
  });
});