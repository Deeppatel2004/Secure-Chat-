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

let group;
let alice;

beforeEach(async () => {
  alice = await login('alice');
  group = (await alice('post', '/groups', { name: 'Friends', usernames: ['bob', 'carol'] })).body;
});

const view = async (as) => (await as('get', `/groups/${group.id}`)).body;
const message = {
  deviceIds: [devices.alice],
  fromDeviceId: devices.bob,
  clientId: '44444444-4444-4444-8444-444444444444',
  groupId: 'Z3JvdXA=',
  message: 'c2VhbGVk',
};
const details = { name: 'New name', description: 'About us' };

describe('group details and permissions', () => {
  it('lets only admins edit until the group allows everyone', async () => {
    const bob = await login('bob');
    const path = `/groups/${group.id}/details`;
    expect((await bob('post', path, details)).status).toBe(403);
    const open = { whoCanSend: 'everyone', whoCanEdit: 'everyone' };
    expect((await bob('post', `/groups/${group.id}/permissions`, open)).status).toBe(403);
    await alice('post', `/groups/${group.id}/permissions`, open);
    expect((await bob('post', path, details)).status).toBe(204);
    expect(await view(alice)).toMatchObject(details);
  });

  it('refuses a picture that is not a small JPEG', async () => {
    const path = `/groups/${group.id}/details`;
    for (const picture of ['https://example.com/x.jpg', 'data:image/svg+xml;base64,PHN2Zz4=']) {
      expect((await alice('post', path, { ...details, picture })).status).toBe(400);
    }
    expect((await alice('post', path, { ...details, picture: 'data:image/jpeg;base64,/9j/' })).status).toBe(204);
  });

  it('can limit sending to admins', async () => {
    await alice('post', `/groups/${group.id}/permissions`, { whoCanSend: 'admins', whoCanEdit: 'admins' });
    const bob = await login('bob');
    expect((await bob('post', `/groups/${group.id}/messages`, message)).status).toBe(403);
  });
});