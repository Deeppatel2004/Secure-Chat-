import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createChatService } from '../src/services/chatService.js';
import { createGroupService } from '../src/services/groupService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
const devices = {
  alice: '11111111-1111-4111-8111-111111111111',
  bob: '22222222-2222-4222-8222-222222222222',
  carol: '33333333-3333-4333-8333-333333333333',
  eve: '55555555-5555-4555-8555-555555555555',
};
const message = {
  deviceIds: [devices.bob, devices.carol, devices.eve],
  fromDeviceId: devices.alice,
  clientId: '44444444-4444-4444-8444-444444444444',
  groupId: 'Z3JvdXA=',
  message: 'c2VhbGVk',
};
let app;

beforeEach(async () => {
  const [User, Device, KeyPackage, ChatItem] = [fakeModel(), fakeModel(), fakeModel(), fakeModel()];
  const passwordHash = await argon2.hash(password);
  for (const [username, deviceId] of Object.entries(devices)) {
    const user = await User.create({ username, email: `${username}@example.com`, passwordHash, emailVerifiedAt: new Date() });
    await Device.create({ userId: user._id, deviceId, revokedAt: null });
    await KeyPackage.create({ userId: user._id, deviceId, data: 'cGFja2FnZQ==' });
  }
  const chat = createChatService({ User, Device, KeyPackage, ChatItem });
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      chat,
      groups: createGroupService({ User, Device, KeyPackage, Group: fakeModel(), queue: chat.queue }),
      clientOrigin: origin,
    },
  });
});

async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  return (method, path, body) => agent[method](`/api/v1${path}`).set('X-CSRF-Token', res.body.csrfToken).send(body);
}

const inbox = async (as, name) => (await as('get', `/chat/devices/${devices[name]}/messages`)).body.items;
const newGroup = async (as) => (await as('post', '/groups', { name: 'Friends', usernames: ['bob', 'carol'] })).body;

describe('group chat', () => {
  it('requires login', async () => {
    expect((await request(app).get('/api/v1/groups')).status).toBe(401);
  });

  it('refuses unknown members', async () => {
    const alice = await login('alice');
    expect((await alice('post', '/groups', { name: 'x', usernames: ['nobody'] })).status).toBe(404);
    expect((await alice('post', '/groups', { name: 'x', usernames: ['alice'] })).status).toBe(400);
  });

  it('keeps outsiders out', async () => {
    const group = await newGroup(await login('alice'));
    const eve = await login('eve');
    expect((await eve('get', '/groups')).body.groups).toEqual([]);
    expect((await eve('get', `/groups/${group.id}`)).status).toBe(404);
    expect((await eve('post', `/groups/${group.id}/claim`, { deviceIds: [devices.bob] })).status).toBe(404);
    const fromEve = { ...message, fromDeviceId: devices.eve };
    expect((await eve('post', `/groups/${group.id}/messages`, fromEve)).status).toBe(404);
  });

  it('delivers to members only, without readable text', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    const group = await newGroup(alice);
    const path = `/groups/${group.id}/messages`;
    expect((await alice('post', path, { ...message, text: 'hi' })).status).toBe(400);
    expect((await alice('post', path, message)).status).toBe(204);
    expect(await inbox(await login('eve'), 'eve')).toEqual([]);

    const [item] = await inbox(bob, 'bob');
    expect(item).toMatchObject({ roomId: group.id, peerUsername: 'Friends' });
    await bob('post', `/chat/devices/${devices.bob}/ack`, { ids: [item.id] });
    expect(await inbox(bob, 'bob')).toEqual([]);
    expect(await inbox(alice, 'alice')).toEqual([]);
  });
});