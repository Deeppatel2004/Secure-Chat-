import argon2 from 'argon2';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createProfileService } from '../src/services/profileService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
const picture = 'data:image/jpeg;base64,AAAA';

async function setup() {
  const User = fakeModel();
  const Contact = fakeModel();
  const AuthToken = fakeModel();
  const passwordHash = await argon2.hash(password);
  const ids = {};
  for (const username of ['alice', 'bob']) {
    const user = await User.create({ username, email: `${username}@example.com`, passwordHash, emailVerifiedAt: new Date() });
    ids[username] = user._id;
  }
  const sessions = createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) });
  const blocked = new Set();
  const app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken, clientOrigin: origin }),
      sessions,
      profile: createProfileService({ User, Contact, AuthToken, sessions, isBlocked: async () => blocked.size > 0 }),
      clientOrigin: origin,
    },
  });
  const login = async (name, pass = password) => {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password: pass });
    return {
      status: res.status,
      get: (path) => agent.get(`/api/v1${path}`),
      post: (path, body) => agent.post(`/api/v1${path}`).set('X-CSRF-Token', res.body.csrfToken).send(body),
      bare: (path, body) => agent.post(`/api/v1${path}`).send(body),
    };
  };
  return { app, ids, Contact, AuthToken, blocked, login };
}

describe('profile', () => {
  it('requires login and the CSRF token', async () => {
    const { app, login } = await setup();
    expect((await request(app).get('/api/v1/profile')).status).toBe(401);
    const alice = await login('alice');
    expect((await alice.bare('/profile/picture', { picture })).status).toBe(403);
  });

  it('accepts only a small JPEG and hides private fields', async () => {
    const { login } = await setup();
    const alice = await login('alice');
    expect((await alice.post('/profile/picture', { picture: 'https://example.com/x.jpg' })).status).toBe(400);
    expect((await alice.post('/profile/picture', { picture })).status).toBe(204);
    const { body } = await alice.get('/profile');
    expect(body).toMatchObject({ username: 'alice', picture });
    expect(body.passwordHash).toBeUndefined();
  });

  it('shows a picture only to people the owner has messaged', async () => {
    const { ids, Contact, blocked, login } = await setup();
    const alice = await login('alice');
    await alice.post('/profile/picture', { picture });
    const bob = await login('bob');
    const see = async () => (await bob.get('/profile/pictures/alice')).body.picture;
    expect(await see()).toBe('');
    await Contact.create({ ownerId: ids.alice, contactId: ids.bob });
    expect(await see()).toBe(picture);
    blocked.add('yes');
    expect(await see()).toBe('');
  });

  it('changes the password, ends other logins and reset links', async () => {
    const { ids, AuthToken, login } = await setup();
    const laptop = await login('alice');
    const phone = await login('alice');
    await AuthToken.create({ userId: ids.alice, type: 'reset-password', tokenHash: 'h', expiresAt: new Date() });
    const next = 'a brand new passphrase';
    const wrong = await laptop.post('/profile/password', { currentPassword: 'nope', newPassword: next });
    expect(wrong.status).toBe(403);
    expect((await laptop.post('/profile/password', { currentPassword: password, newPassword: 'short' })).status).toBe(400);
    expect((await laptop.post('/profile/password', { currentPassword: password, newPassword: next })).status).toBe(204);
    expect((await laptop.get('/profile')).status).toBe(200);
    expect((await phone.get('/profile')).status).toBe(401);
    expect(AuthToken.rows).toHaveLength(0);
    expect((await login('alice')).status).toBe(401);
    expect((await login('alice', next)).status).toBe(200);
  });
});