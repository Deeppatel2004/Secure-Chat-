import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createChatService } from '../src/services/chatService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
const aliceDevice = '11111111-1111-4111-8111-111111111111';
const bobDevice = '22222222-2222-4222-8222-222222222222';
const eveDevice = '33333333-3333-4333-8333-333333333333';
const message = {
  username: 'bob',
  deviceIds: [bobDevice],
  fromDeviceId: aliceDevice,
  clientId: '44444444-4444-4444-8444-444444444444',
  groupId: 'Z3JvdXA=',
  message: 'c2VhbGVk',
};
let app;
let notify;

beforeEach(async () => {
  const User = fakeModel();
  const Device = fakeModel();
  const KeyPackage = fakeModel();
  notify = vi.fn();
  const passwordHash = await argon2.hash(password);
  for (const [username, deviceId] of [['alice', aliceDevice], ['bob', bobDevice], ['eve', eveDevice]]) {
    const user = await User.create({ username, email: `${username}@example.com`, passwordHash, emailVerifiedAt: new Date() });
    await Device.create({ userId: user._id, deviceId, revokedAt: null });
    await KeyPackage.create({ userId: user._id, deviceId, data: 'cGFja2FnZQ==' });
  }
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      chat: createChatService({ User, Device, KeyPackage, ChatItem: fakeModel(), notify }),
      clientOrigin: origin,
    },
  });
});

async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  return (method, path, body) => agent[method](`/api/v1${path}`).set('X-CSRF-Token', res.body.csrfToken).send(body);
}

const inbox = async (as, deviceId) => (await as('get', `/chat/devices/${deviceId}/messages`)).body.items;

describe('private chat', () => {
  it('requires login', async () => {
    expect((await request(app).post('/api/v1/chat/messages').send(message)).status).toBe(401);
  });

  it('does not hand out keys of people outside the chat', async () => {
    const alice = await login('alice');
    const res = await alice('post', '/chat/claim', { username: 'bob', deviceIds: [bobDevice, eveDevice] });
    expect(res.body.devices.map((d) => d.deviceId)).toEqual([bobDevice]);
  });

  it('refuses readable text and a device that is not yours', async () => {
    const alice = await login('alice');
    expect((await alice('post', '/chat/messages', { ...message, text: 'hi' })).status).toBe(400);
    expect((await alice('post', '/chat/messages', { ...message, fromDeviceId: eveDevice })).status).toBe(403);
    expect((await alice('post', '/chat/messages', { ...message, deviceIds: [eveDevice] })).status).toBe(409);
  });

  it('delivers to the recipient only and returns a receipt', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    const eve = await login('eve');
    expect((await alice('post', '/chat/messages', message)).status).toBe(204);
    expect(notify).toHaveBeenCalledOnce();
    expect(await inbox(eve, bobDevice)).toHaveLength(0);

    const [item] = await inbox(bob, bobDevice);
    expect(item.peerUsername).toBe('alice');
    await eve('post', `/chat/devices/${bobDevice}/ack`, { ids: [item.id] });
    expect(await inbox(bob, bobDevice)).toHaveLength(1);

    await bob('post', `/chat/devices/${bobDevice}/ack`, { ids: [item.id] });
    expect(await inbox(bob, bobDevice)).toHaveLength(0);
    const [receipt] = await inbox(alice, aliceDevice);
    expect(receipt).toMatchObject({ kind: 'delivered', clientId: message.clientId });
  });
});