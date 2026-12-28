import { describe, expect, it, vi } from 'vitest';
import { createCalls } from '../src/realtime/calls.js';

const alice = { userId: 'a', username: 'alice', socketId: 's-alice' };
const bob = { userId: 'b', username: 'bob', socketId: 's-bob' };
const carol = { userId: 'c', username: 'carol', socketId: 's-carol' };

function setup({ online = () => true, allowed = true } = {}) {
  const sent = [];
  let next = 0;
  const calls = createCalls({
    emit: (to, event, payload) => sent.push({ to, event, payload }),
    isOnline: online,
    canCall: async () => allowed,
    newId: () => `call${(next += 1)}`,
  });
  return { calls, sent, last: () => sent.at(-1) };
}

describe('voice calls', () => {
  it('rings, is answered and ends', async () => {
    const { calls, sent, last } = setup();
    expect(await calls.start(alice, 'b')).toEqual({ callId: 'call1' });
    expect(last()).toMatchObject({ to: 'user:b', event: 'call:incoming', payload: { name: 'alice' } });
    expect(calls.accept(bob, 'call1')).toEqual({ ok: true });
    expect(sent.find((m) => m.event === 'call:accepted').to).toBe('s-alice');
    calls.end(bob, 'call1');
    expect(last()).toMatchObject({ to: 's-alice', payload: { reason: 'ended' } });
    expect(calls.accept(bob, 'call1')).toEqual({ error: 'gone' });
  });

  it('refuses strangers, offline people and busy people', async () => {
    expect(await setup({ allowed: false }).calls.start(alice, 'b')).toEqual({ error: 'unavailable' });
    expect(await setup({ online: () => false }).calls.start(alice, 'b')).toEqual({ error: 'offline' });
    const { calls } = setup();
    await calls.start(alice, 'b');
    expect(await calls.start(carol, 'b')).toEqual({ error: 'busy' });
    expect(await calls.start(alice, 'c')).toEqual({ error: 'busy-self' });
  });

  it('passes setup messages only between the two people in an answered call', async () => {
    const { calls, sent, last } = setup();
    await calls.start(alice, 'b');
    const offer = { description: { type: 'offer', sdp: 'v=0' } };
    const count = sent.length;
    calls.signal(alice, 'call1', offer); // not answered yet
    expect(sent.length).toBe(count);
    calls.accept(bob, 'call1');
    calls.signal(alice, 'call1', offer);
    expect(last()).toMatchObject({ to: 's-bob', event: 'call:signal' });
    const after = sent.length;
    calls.signal(carol, 'call1', offer);
    calls.signal(alice, 'call1', { description: { type: 'offer', sdp: 'x'.repeat(20_000) } });
    calls.end(carol, 'call1');
    expect(sent.length).toBe(after);
  });

  it('only lets the called person answer, and tells the caller about a rejection', async () => {
    const { calls, last, sent } = setup();
    await calls.start(alice, 'b');
    expect(calls.accept(carol, 'call1')).toEqual({ error: 'gone' });
    calls.end(bob, 'call1');
    expect(sent.some((m) => m.to === 's-alice' && m.payload.reason === 'rejected')).toBe(true);
    expect(last().payload.reason).toBe('elsewhere');
  });

  it('stops ringing when nobody answers or the caller leaves', async () => {
    vi.useFakeTimers();
    try {
      const { calls, sent, last } = setup();
      await calls.start(alice, 'b');
      vi.advanceTimersByTime(30_000);
      expect(sent.filter((m) => m.payload.reason === 'noanswer').length).toBe(2);
      await calls.start(alice, 'b');
      calls.disconnect(alice);
      expect(last()).toMatchObject({ to: 'user:b', payload: { reason: 'cancelled' } });
    } finally {
      vi.useRealTimers();
    }
  });
});