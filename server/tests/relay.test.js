import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createRelayService } from '../src/services/relayService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
const deviceId = '3f2b8c1e-9d4a-4f6b-8a2c-1e5d7b9c0a12';
const sealed = { username: 'bob', deviceId, welcome: 'd2VsY29tZQ==', message: 'bWVzc2FnZQ==' };
let app;

beforeEach(async () => {
  const User = fakeModel();
  const Device = fakeModel();
  const KeyPackage = fakeModel();
  const passwordHash = await argon2.hash(password);
  const users = {};
  for (const name of ['alice', 'bob', 'eve']) {
    users[name] = await User.create({ username: name, email: `${name}@example.com`, passwordHash, emailVerifiedAt: new Date() });
  }
  await Device.create({ userId: users.bob._id, deviceId, revokedAt: null });
  await KeyPackage.create({ userId: users.bob._id, deviceId, data: 'cGFja2FnZQ==' });
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      relay: createRelayService({ User, Device, KeyPackage, Envelope: fakeModel() }),
      clientOrigin: origin,
    },
  });
});

async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  return (method, path, body) => agent[method](`/api/v1${path}`).set('X-CSRF-Token', res.body.csrfToken).send(body);
}

const inbox = `/devices/${deviceId}/test-messages`;

describe('encrypted relay', () => {
  it('requires login', async () => {
    expect((await request(app).post('/api/v1/key-packages/claim').send({ username: 'bob' })).status).toBe(401);
  });

  it('gives out each key package only once', async () => {
    const alice = await login('alice');
    expect((await alice('post', '/key-packages/claim', { username: 'bob' })).body.devices).toHaveLength(1);
    expect((await alice('post', '/key-packages/claim', { username: 'bob' })).body.devices).toHaveLength(0);
  });

  it('refuses readable text and takes the sender from the login', async () => {
    const alice = await login('alice');
    expect((await alice('post', '/test-messages', { ...sealed, text: 'hello' })).status).toBe(400);
    expect((await alice('post', '/test-messages', { ...sealed, fromUsername: 'eve' })).status).toBe(400);
    expect((await alice('post', '/test-messages', sealed)).status).toBe(204);
    const bob = await login('bob');
    expect((await bob('get', inbox)).body.messages[0].fromUsername).toBe('alice');
  });

  it('only lets the recipient read or delete a message', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    const eve = await login('eve');
    await alice('post', '/test-messages', sealed);
    expect((await eve('get', inbox)).body.messages).toHaveLength(0);
    const [{ id }] = (await bob('get', inbox)).body.messages;
    expect((await eve('delete', `/test-messages/${id}`)).status).toBe(404);
    expect((await bob('delete', `/test-messages/${id}`)).status).toBe(204);
  });
});