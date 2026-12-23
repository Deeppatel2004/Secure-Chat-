import argon2 from 'argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/authService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const email = 'alice@example.com';
const oldPassword = 'correct horse battery';
const newPassword = 'a brand new password';
let User, AuthToken, Session, links, app;

beforeEach(async () => {
  User = fakeModel();
  AuthToken = fakeModel();
  Session = fakeModel();
  links = [];
  const passwordHash = await argon2.hash(oldPassword);
  await User.create({ username: 'alice', email, passwordHash, emailVerifiedAt: new Date() });

  const service = createAuthService({
    User,
    AuthToken,
    clientOrigin: origin,
    sendVerification: async (to, link) => links.push(link),
  });
  const sessions = createSessionService({ Session, User, csrfSecret: 'x'.repeat(32) });
  app = createApp({ isDbConnected: () => true, auth: { service, sessions, clientOrigin: origin, limit: 100 } });
});

const post = (path, body) => request(app).post(`/api/v1/auth/${path}`).send(body);
const askForLink = async () => {
  await post('forgot-password', { email });
  return links.at(-1).split('#token=')[1];
};

describe('password reset', () => {
  it('gives the same reply for unknown emails and sends them nothing', async () => {
    const unknown = await post('forgot-password', { email: 'nobody@example.com' });
    expect(links).toHaveLength(0);
    const known = await post('forgot-password', { email });
    expect(unknown.body).toEqual(known.body);
    expect(links).toHaveLength(1);
  });

  it('changes the password and ends every session', async () => {
    await post('login', { email, password: oldPassword });
    const token = await askForLink();

    expect((await post('reset-password', { token, password: newPassword })).status).toBe(200);
    expect(Session.rows).toHaveLength(0);
    expect((await post('login', { email, password: oldPassword })).status).toBe(401);
    expect((await post('login', { email, password: newPassword })).status).toBe(200);
  });

  it('allows a link to be used only once', async () => {
    const token = await askForLink();
    await post('reset-password', { token, password: newPassword });
    expect((await post('reset-password', { token, password: 'yet another password' })).status).toBe(400);
  });

  it('rejects expired and replaced links', async () => {
    const first = await askForLink();
    const second = await askForLink();
    expect((await post('reset-password', { token: first, password: newPassword })).status).toBe(400);

    AuthToken.rows[0].expiresAt = new Date(0);
    expect((await post('reset-password', { token: second, password: newPassword })).status).toBe(400);
  });
});