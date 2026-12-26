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
const idOf = (name) => group.members.find((m) => m.username === name).userId;
const names = (people) => people.map((p) => p.username);

describe('group members', () => {
  it('lets only an admin change members', async () => {
    const bob = await login('bob');
    expect((await bob('post', `/groups/${group.id}/members`, { username: 'eve' })).status).toBe(403);
    expect((await bob('delete', `/groups/${group.id}/members/${idOf('carol')}`)).status).toBe(403);
    expect((await bob('post', `/groups/${group.id}/admins`, { userId: idOf('bob') })).status).toBe(403);
    expect((await alice('post', `/groups/${group.id}/members`, { username: 'eve' })).status).toBe(204);
    expect(names((await view(alice)).members)).toContain('eve');
  });

  it('shuts out a removed member', async () => {
    const carol = await login('carol');
    expect((await alice('delete', `/groups/${group.id}/members/${idOf('carol')}`)).status).toBe(204);
    expect((await carol('get', `/groups/${group.id}`)).status).toBe(404);
    expect((await carol('get', '/groups')).body.groups).toEqual([]);
    const now = await view(alice);
    expect(now.devices.map((d) => d.deviceId)).not.toContain(devices.carol);
    expect(names(now.former)).toEqual(['carol']);
  });

  it('protects the creator from other admins', async () => {
    expect((await alice('post', `/groups/${group.id}/admins`, { userId: idOf('bob') })).status).toBe(204);
    expect((await view(alice)).adminIds).toContain(idOf('bob'));
    const bob = await login('bob');
    expect((await bob('delete', `/groups/${group.id}/members/${idOf('alice')}`)).status).toBe(403);
  });

  it('gives the group a new admin when the last one leaves', async () => {
    expect((await alice('post', `/groups/${group.id}/leave`)).status).toBe(204);
    const bob = await login('bob');
    expect((await view(bob)).adminIds).toEqual([idOf('bob')]);
  });
});