import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const alice = { username: 'alice', email: 'alice@example.com', password: 'correct horse battery' };
let User, AuthToken, links, app;

beforeEach(() => {
  User = fakeModel();
  AuthToken = fakeModel();
  links = [];
  const service = createAuthService({
    User,
    AuthToken,
    clientOrigin: origin,
    sendVerification: async (email, link) => links.push(link),
  });
  app = createApp({ isDbConnected: () => true, auth: { service, clientOrigin: origin, limit: 100 } });
});

const register = (body) => request(app).post('/api/v1/auth/register').send(body);
const verify = (body) => request(app).post('/api/v1/auth/verify-email').send(body);
const tokenFrom = (link) => link.split('#token=')[1];

describe('registration', () => {
  it('stores hashes, not the password or token', async () => {
    expect((await register(alice)).status).toBe(202);
    expect(User.rows[0].passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(User.rows)).not.toContain(alice.password);
    expect(JSON.stringify(AuthToken.rows)).not.toContain(tokenFrom(links[0]));
  });

  it('rejects weak or unexpected input', async () => {
    expect((await register({ ...alice, password: 'short' })).status).toBe(400);
    expect((await register({ ...alice, email: { $ne: null } })).status).toBe(400);
    expect((await register({ ...alice, emailVerifiedAt: new Date() })).status).toBe(400);
    expect(User.rows).toHaveLength(0);
  });

  it('refuses a taken username', async () => {
    await register(alice);
    expect((await register({ ...alice, email: 'other@example.com' })).status).toBe(409);
  });

  it('refuses requests from another website', async () => {
    const res = await register(alice).set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
  });
});

describe('email verification', () => {
  it('needs the right password, and the link works once', async () => {
    await register(alice);
    const token = tokenFrom(links[0]);

    expect((await verify({ token, password: 'the wrong password' })).status).toBe(400);
    expect((await verify({ token, password: alice.password })).status).toBe(200);
    expect(User.rows[0].emailVerifiedAt).toBeInstanceOf(Date);
    expect((await verify({ token, password: alice.password })).status).toBe(400);
  });

  it('rejects an expired link', async () => {
    await register(alice);
    AuthToken.rows[0].expiresAt = new Date(0);
    expect((await verify({ token: tokenFrom(links[0]), password: alice.password })).status).toBe(400);
  });

  it('does not change or reveal a verified account', async () => {
    const first = await register(alice);
    await verify({ token: tokenFrom(links[0]), password: alice.password });
    const hash = User.rows[0].passwordHash;

    const again = await register({ ...alice, password: 'a different password' });
    expect(again.status).toBe(202);
    expect(again.body).toEqual(first.body);
    expect(User.rows[0].passwordHash).toBe(hash);
    expect(links).toHaveLength(1);
  });
});