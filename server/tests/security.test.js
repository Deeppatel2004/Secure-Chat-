import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createSessionService } from '../src/services/sessionService.js';
import { messageSchema } from '../src/validation/chat.js';
import { groupMessageSchema } from '../src/validation/group.js';
import { fakeModel } from './fakes.js';

describe('security checks', () => {
  it('refuses a badly formed group id', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const base = { deviceIds: [id], fromDeviceId: id, clientId: id, message: 'aGk=' };
    expect(messageSchema.safeParse({ ...base, username: 'bob', groupId: 'aGk=' }).success).toBe(true);
    expect(messageSchema.safeParse({ ...base, username: 'bob', groupId: 'a===a' }).success).toBe(false);
    expect(groupMessageSchema.safeParse({ ...base, groupId: 'a===a' }).success).toBe(false);
  });

  it('reports every ended login, so live connections can be closed', async () => {
    const User = fakeModel();
    const user = await User.create({ username: 'alice' });
    const ended = [];
    const sessions = createSessionService({
      Session: fakeModel(),
      User,
      csrfSecret: 'x'.repeat(32),
      onEnded: (userId) => ended.push(userId),
    });
    await sessions.end(await sessions.start(user));
    await sessions.start(user);
    await sessions.revokeOthers(user._id, 'none');
    await sessions.revokeAll(user._id);
    expect(ended).toEqual(Array(3).fill(String(user._id)));
  });

  it('answers "not found" for an id that is not a database id', async () => {
    const app = express();
    app.get('/x', () => {
      throw Object.assign(new Error('bad id'), { name: 'CastError' });
    });
    app.use(errorHandler);
    expect((await request(app).get('/x')).status).toBe(404);
  });
});
