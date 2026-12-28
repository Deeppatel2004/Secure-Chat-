import argon2 from 'argon2';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createCalls } from '../src/realtime/calls.js';
import { createAuthService } from '../src/services/authService.js';
import { createCallService } from '../src/services/callService.js';
import { createSessionService } from '../src/services/sessionService.js';
import { fakeModel } from './fakes.js';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';

async function setup() {
  const User = fakeModel();
  const CallLog = fakeModel();
  const ids = {};
  const passwordHash = await argon2.hash(password);
  for (const username of ['alice', 'bob', 'carol']) {
    const user = await User.create({ username, email: `${username}@example.com`, passwordHash, emailVerifiedAt: new Date() });
    ids[username] = user._id;
  }
  const callHistory = createCallService({ CallLog, User });
  const app = createApp({
    isDbConnected: () => true,
    auth: {
      service: createAuthService({ User, AuthToken: fakeModel(), clientOrigin: origin }),
      sessions: createSessionService({ Session: fakeModel(), User, csrfSecret: 'x'.repeat(32) }),
      callHistory,
      clientOrigin: origin,
    },
  });
  const login = async (name) => {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/login').send({ email: `${name}@example.com`, password });
    return {
      list: async () => (await agent.get('/api/v1/calls')).body.calls,
      seen: (token = res.body.csrfToken) => agent.post('/api/v1/calls/seen').set('X-CSRF-Token', token).send({}),
    };
  };
  return { app, ids, callHistory, login, CallLog };
}

describe('call history', () => {
  it('requires login', async () => {
    const { app } = await setup();
    expect((await request(app).get('/api/v1/calls')).status).toBe(401);
  });

  it('records missed, declined and answered calls', async () => {
    const records = [];
    let online = true;
    const calls = createCalls({
      emit: () => {},
      isOnline: () => online,
      canCall: async () => true,
      record: (entry) => records.push(entry),
      newId: () => 'one',
    });
    const alice = { userId: 'a', username: 'alice', socketId: 's-a' };
    const bob = { userId: 'b', username: 'bob', socketId: 's-b' };
    await calls.start(alice, 'b');
    calls.end(alice, 'one');
    await calls.start(alice, 'b');
    calls.end(bob, 'one');
    await calls.start(alice, 'b');
    calls.accept(bob, 'one');
    calls.end(alice, 'one');
    online = false;
    await calls.start(alice, 'b');
    expect(records.map((r) => r.outcome)).toEqual(['missed', 'declined', 'answered', 'missed']);
  });

  it('shows each person only their own calls and clears missed ones', async () => {
    const { ids, callHistory, login, CallLog } = await setup();
    await callHistory.record({ callerId: ids.alice, calleeId: ids.bob, outcome: 'missed', startedAt: new Date(), seconds: 0 });
    const bob = await login('bob');
    const carol = await login('carol');
    expect(await carol.list()).toEqual([]);
    expect((await bob.list())[0]).toMatchObject({ username: 'alice', outgoing: false, unseen: true });
    expect((await (await login('alice')).list())[0]).toMatchObject({ username: 'bob', outgoing: true, unseen: false });
    await carol.seen();
    expect(CallLog.rows[0].seen).toBe(false);
    expect((await bob.seen('wrong')).status).toBe(403);
    expect((await bob.seen()).status).toBe(204);
    expect((await bob.list())[0].unseen).toBe(false);
  });
});