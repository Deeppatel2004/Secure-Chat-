import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
let User, Session, app;

beforeEach(async () => {
  User = fakeModel();
  Session = fakeModel();
  const passwordHash = await argon2.hash(password);
  await User.create({ username: 'alice', email: 'alice@example.com', passwordHash, emailVerifiedAt: new Date() });
  await User.create({ username: 'bob', email: 'bob@example.com', passwordHash, emailVerifiedAt: new Date() });
  await User.create({ username: 'carol', email: 'carol@example.com', passwordHash });

  const service = createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin });
  const sessions = createSessionService({ Session, User, csrfSecret: 'x'.repeat(32) });
  app = createApp({ isDbConnected: () => true, auth: { service, sessions, clientOrigin: origin, limit: 100 } });
});

// An "agent" keeps cookies between requests, like a browser.
async function login(name) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
  return { agent, res, csrf: res.body.csrfToken };
}

describe('login and sessions', () => {
  it('sets a protected cookie and stores only a hash', async () => {
    const { res } = await login('alice');
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(JSON.stringify(Session.rows)).not.toContain(cookie.split(';')[0].slice(4));
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('gives the same reply for a wrong password and an unknown email', async () => {
    const wrong = await request(app).post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'nope' });
    const unknown = await request(app).post('/api/v1/auth/login').send({ email: 'x@example.com', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('refuses an unverified account', async () => {
    expect((await login('carol')).res.status).toBe(403);
  });

  it('protects private addresses', async () => {
    expect((await request(app).get('/api/v1/users/me')).status).toBe(401);
    const { agent } = await login('alice');
    expect((await agent.get('/api/v1/users/me')).body.user.username).toBe('alice');
  });

  it('needs the CSRF token to log out, then ends the session', async () => {
    const { agent, csrf } = await login('alice');
    expect((await agent.post('/api/v1/auth/logout')).status).toBe(403);
    expect((await agent.post('/api/v1/auth/logout').set('X-CSRF-Token', csrf)).status).toBe(204);
    expect(Session.rows).toHaveLength(0);
    expect((await agent.get('/api/v1/users/me')).status).toBe(401);
  });

  it('refuses an expired session', async () => {
    const { agent } = await login('alice');
    Session.rows[0].expiresAt = new Date(0);
    expect((await agent.get('/api/v1/users/me')).status).toBe(401);
  });

  it("cannot end another user's session", async () => {
    const alice = await login('alice');
    const bob = await login('bob');
    const bobSession = (await bob.agent.get('/api/v1/sessions')).body.sessions[0];
    const res = await alice.agent.delete(`/api/v1/sessions/${bobSession.id}`).set('X-CSRF-Token', alice.csrf);
    expect(res.status).toBe(404);
    expect((await bob.agent.get('/api/v1/users/me')).status).toBe(200);
  });

  it('logs out other devices but not this one', async () => {
    const laptop = await login('alice');
    const phone = await login('alice');
    await laptop.agent.delete('/api/v1/sessions').set('X-CSRF-Token', laptop.csrf);
    expect((await phone.agent.get('/api/v1/users/me')).status).toBe(401);
    expect((await laptop.agent.get('/api/v1/users/me')).status).toBe(200);
  });
});