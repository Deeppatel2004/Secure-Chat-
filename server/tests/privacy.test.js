import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createPrivacyService } from '../src/services/privacyService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
const device = '11111111-1111-4111-8111-111111111111';
const read = { username: 'alice', deviceId: device, clientIds: ['44444444-4444-4444-8444-444444444444'] };
let app, privacy, ChatItem, ids, online;

beforeEach(async () => {
  const User = fakeModel();
  const Device = fakeModel();
  ChatItem = fakeModel();
  ids = {};
  online = new Set();
  const passwordHash = await argon2.hash(password);
  for (const username of ['alice', 'bob']) {
    const user = await User.create({ username, email: `${username}@example.com`, passwordHash, emailVerifiedAt: new Date() });
    ids[username] = user._id;
    await Device.create({ userId: user._id, deviceId: device, revokedAt: null });
  }
  privacy = createPrivacyService({ User, Device, PrivacySettings: fakeModel(), Contact: fakeModel(), ChatItem });
  app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      privacy,
      isOnline: (id) => online.has(id),
      clientOrigin: origin,
    },
  });
});

async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  return (path, body) =>
    body === undefined
      ? agent.get(`/api/v1${path}`)
      : agent.post(`/api/v1${path}`).set('X-CSRF-Token', res.body.csrfToken).send(body);
}

const presence = async (as) => (await as('/chat/presence', { username: 'alice' })).body;

describe('privacy settings', () => {
  it('hides status from people you have not messaged', async () => {
    const bob = await login('bob');
    online.add(ids.alice);
    expect((await presence(bob)).online).toBe(false);
    await privacy.remember(ids.alice, ids.bob);
    expect((await presence(bob)).online).toBe(true);
  });

  it('respects the last seen switch on both sides', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    await privacy.remember(ids.alice, ids.bob);
    await privacy.seen(ids.alice);
    expect((await presence(bob)).lastSeen).toBeTruthy();
    await alice('/users/me/privacy', { lastSeen: false });
    expect((await presence(bob)).lastSeen).toBeNull();
    await alice('/users/me/privacy', { lastSeen: true });
    await bob('/users/me/privacy', { lastSeen: false });
    expect((await presence(bob)).lastSeen).toBeNull();
  });

  it('sends read receipts only when both allow them', async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    await privacy.remember(ids.alice, ids.bob);
    await bob('/users/me/privacy', { readReceipts: false });
    expect((await bob('/chat/read', read)).status).toBe(204);
    expect(ChatItem.rows).toHaveLength(0);
    await bob('/users/me/privacy', { readReceipts: true });
    await bob('/chat/read', read);
    expect(ChatItem.rows[0]).toMatchObject({ kind: 'read', toUserId: ids.alice });
    expect((await alice('/users/me/privacy')).body.readReceipts).toBe(true);
  });

  it('allows typing signals only to someone who has messaged you', async () => {
    expect(await privacy.canSendTyping(ids.bob, ids.alice)).toBe(false);
    await privacy.remember(ids.alice, ids.bob);
    expect(await privacy.canSendTyping(ids.bob, ids.alice)).toBe(true);
    await privacy.update(ids.bob, { typing: false });
    expect(await privacy.canSendTyping(ids.bob, ids.alice)).toBe(false);
  });
});