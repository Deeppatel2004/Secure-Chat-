import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createChatService } from '../src/services/chatService.js';
import { createFileService } from '../src/services/fileService.js';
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
  const Group = fakeModel();
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      chat,
      groups: createGroupService({ User, Device, KeyPackage, Group, queue: chat.queue }),
      files: createFileService({ User, Attachment: fakeModel(), Group }),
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

const upload = (as) =>
  as('post', `/files/group/${group.id}`, Buffer.from('scrambled')).set('Content-Type', 'application/octet-stream');

describe('group files', () => {
  it('lets only members upload and download', async () => {
    const { id } = (await upload(alice)).body;
    const carol = await login('carol');
    const eve = await login('eve');
    expect((await upload(eve)).status).toBe(404);
    expect((await eve('get', `/files/${id}`)).status).toBe(404);
    expect((await carol('get', `/files/${id}`)).status).toBe(200);

    const carolId = group.members.find((m) => m.username === 'carol').userId;
    await alice('delete', `/groups/${group.id}/members/${carolId}`);
    expect((await carol('get', `/files/${id}`)).status).toBe(404);
  });

  it('follows the admins-only setting', async () => {
    await alice('post', `/groups/${group.id}/permissions`, { whoCanSend: 'admins', whoCanEdit: 'admins' });
    expect((await upload(await login('bob'))).status).toBe(403);
    expect((await upload(alice)).status).toBe(201);
  });
});