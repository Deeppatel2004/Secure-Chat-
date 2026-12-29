import { describe, expect, it } from 'vitest';
import { createCalls } from '../src/realtime/calls.js';

const alice = { userId: 'a', username: 'alice', socketId: 's-a' };
const bob = { userId: 'b', username: 'bob', socketId: 's-b' };

describe('video calls', () => {
  it('tells the other person it is video, records it and passes camera on/off', async () => {
    const sent = [];
    const records = [];
    const calls = createCalls({
      emit: (to, event, payload) => sent.push({ to, event, payload }),
      isOnline: () => true,
      canCall: async () => true,
      record: (entry) => records.push(entry),
      newId: () => 'one',
    });
    await calls.start(alice, 'b', true);
    expect(sent.at(-1).payload.video).toBe(true);
    calls.accept(bob, 'one');
    calls.signal(bob, 'one', { camera: false });
    expect(sent.at(-1)).toMatchObject({ to: 's-a', payload: { camera: false } });
        calls.signal(alice, 'one', { sharing: true });
    expect(sent.at(-1)).toMatchObject({ to: 's-b', payload: { sharing: true } });
    const count = sent.length;
    calls.signal({ socketId: 'stranger' }, 'one', { camera: true });
    calls.signal(bob, 'one', { camera: 'yes' });
    expect(sent.length).toBe(count);
    calls.end(alice, 'one');
    expect(records[0]).toMatchObject({ video: true, outcome: 'answered' });
  });
});