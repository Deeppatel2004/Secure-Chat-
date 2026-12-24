import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createFileService } from '../src/services/fileService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
let app;

beforeEach(async () => {
  const User = fakeModel();
  const passwordHash = await argon2.hash(password);
  for (const username of ['alice', 'bob', 'eve']) {
    await User.create({ username, email: `${username}@example.com`, passwordHash, emailVerifiedAt: new Date() });
  }
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      files: createFileService({ User, Attachment: fakeModel() }),
      clientOrigin: origin,
    },
  });
});

async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  const csrf = res.body.csrfToken;
  return {
    get: (id) => agent.get(`/api/v1/files/${id}`),
    remove: (id) => agent.delete(`/api/v1/files/${id}`).set('X-CSRF-Token', csrf),
    upload: (data, token = csrf) =>
      agent.post('/api/v1/files/to/bob').set('X-CSRF-Token', token).set('Content-Type', 'application/octet-stream').send(data),
  };
}

describe('encrypted files', () => {
  it('requires login and the CSRF token', async () => {
    expect((await request(app).get('/api/v1/files/1')).status).toBe(401);
    expect((await (await login('alice')).upload(Buffer.from('x'), 'wrong')).status).toBe(403);
  });

  it('lets only the two people in the chat download', async () => {
    const alice = await login('alice');
    const { id } = (await alice.upload(Buffer.from('scrambled'))).body;
    const bob = await login('bob');
    expect((await bob.get(id)).body.toString()).toBe('scrambled');
    expect((await (await login('eve')).get(id)).status).toBe(404);
    expect((await bob.remove(id)).status).toBe(404);
    expect((await alice.remove(id)).status).toBe(204);
    expect((await bob.get(id)).status).toBe(404);
  });

  it('refuses files over the limit', async () => {
    const alice = await login('alice');
    expect((await alice.upload(Buffer.alloc(5 * 1024 * 1024 + 17))).status).toBe(413);
  });
});