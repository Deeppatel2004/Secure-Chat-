import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createDeviceService } from '../src/services/deviceService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
const deviceId = '3f2b8c1e-9d4a-4f6b-8a2c-1e5d7b9c0a12';
const publicKey = Buffer.alloc(32, 7).toString('base64');
const keyPackages = [Buffer.from('public package').toString('base64')];
let Device, KeyPackage, app;

beforeEach(async () => {
  const User = fakeModel();
  Device = fakeModel();
  KeyPackage = fakeModel();
  const passwordHash = await argon2.hash(password);
  for (const name of ['alice', 'bob']) {
    await User.create({ username: name, email: `${name}@example.com`, passwordHash, emailVerifiedAt: new Date() });
  }
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      devices: createDeviceService({ Device, KeyPackage }),
      clientOrigin: origin,
    },
  });
});

async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  const send = (method, path, body) =>
    agent[method](`/api/v1${path}`).set('X-CSRF-Token', res.body.csrfToken).send(body);
  return send;
}

describe('device keys', () => {
  it('requires login and the CSRF token', async () => {
    expect((await request(app).get('/api/v1/devices')).status).toBe(401);
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ email: 'alice@example.com', password });
    expect((await agent.post('/api/v1/devices').send({ deviceId, publicKey })).status).toBe(403);
  });

  it('registers a device and counts its key packages', async () => {
    const alice = await login('alice');
    expect((await alice('post', '/devices', { deviceId, publicKey })).status).toBe(204);
    expect((await alice('post', `/devices/${deviceId}/key-packages`, { keyPackages })).status).toBe(204);
    const { devices } = (await alice('get', '/devices')).body;
    expect(devices).toHaveLength(1);
    expect(devices[0].keyPackages).toBe(1);
  });

  it('refuses private fields and a changed key', async () => {
    const alice = await login('alice');
    expect((await alice('post', '/devices', { deviceId, publicKey, privateKey: 'x' })).status).toBe(400);
    await alice('post', '/devices', { deviceId, publicKey });
    const other = Buffer.alloc(32, 9).toString('base64');
    expect((await alice('post', '/devices', { deviceId, publicKey: other })).status).toBe(409);
  });

  it('does not let another user touch a device', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    await alice('post', '/devices', { deviceId, publicKey });
    expect((await bob('get', '/devices')).body.devices).toHaveLength(0);
    expect((await bob('post', `/devices/${deviceId}/key-packages`, { keyPackages })).status).toBe(404);
    expect((await bob('delete', `/devices/${deviceId}`)).status).toBe(404);
  });

  it('removes packages with the device and keeps it removed', async () => {
    const alice = await login('alice');
    await alice('post', '/devices', { deviceId, publicKey });
    await alice('post', `/devices/${deviceId}/key-packages`, { keyPackages });
    expect((await alice('delete', `/devices/${deviceId}`)).status).toBe(204);
    expect(KeyPackage.rows).toHaveLength(0);
    expect((await alice('post', '/devices', { deviceId, publicKey })).status).toBe(410);
  });
});