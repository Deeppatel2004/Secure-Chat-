import { randomUUID } from 'node:crypto';

// Keeps track of who is calling whom. It passes connection messages along and
// never receives any audio. Calls are kept in memory, so a restart ends them.
export function createCalls({ emit, isOnline, canCall, record = () => {}, ringMs = 30_000, newId = randomUUID }) {
  const calls = new Map();
  const room = (userId) => `user:${userId}`;
  const busy = (userId) => [...calls.values()].some((c) => c.callerId === userId || c.calleeId === userId);

  function log({ callerId, calleeId, video, startedAt }, outcome, seconds = 0) {
    record({ callerId, calleeId, video, outcome, startedAt: new Date(startedAt), seconds });
  }

  // Ends a call and writes it into the history.
  function close(callId, outcome) {
    const call = calls.get(callId);
    if (!call) return;
    clearTimeout(call.timer);
    calls.delete(callId);
    const seconds = call.answeredAt ? Math.round((Date.now() - call.answeredAt) / 1000) : 0;
    log(call, call.answeredAt ? 'answered' : outcome, seconds);
  }

  const tell = (to, callId, reason, except) => emit(to, 'call:ended', { callId, reason }, except);

  async function start({ userId, username, socketId }, to, video = false) {
    if (typeof to !== 'string' || to.length > 40 || to === userId || !(await canCall(userId, to))) {
      return { error: 'unavailable' };
    }
    // Checked after the waiting above, so two calls cannot both get through.
    if (busy(userId)) return { error: 'busy-self' };
    const reason = !isOnline(to) ? 'offline' : busy(to) ? 'busy' : null;
    if (reason) {
      log({ callerId: userId, calleeId: to, video, startedAt: Date.now() }, 'missed');
      return { error: reason };
    }

    const callId = newId();
    const timer = setTimeout(() => {
      tell(socketId, callId, 'noanswer');
      tell(room(to), callId, 'noanswer');
      close(callId, 'missed');
    }, ringMs);
    calls.set(callId, { callerId: userId, callerSocket: socketId, calleeId: to, calleeSocket: null, video, timer, signals: 0, startedAt: Date.now() });
    emit(room(to), 'call:incoming', { callId, from: userId, name: username, video });
    return { callId };
  }

  function accept({ userId, socketId }, callId) {
    const call = calls.get(callId);
    if (!call || call.calleeId !== userId || call.calleeSocket) return { error: 'gone' };
    clearTimeout(call.timer);
    call.calleeSocket = socketId;
    call.answeredAt = Date.now();
    emit(call.callerSocket, 'call:accepted', { callId });
    tell(room(userId), callId, 'elsewhere', socketId); // stop ringing in other tabs
    return { ok: true };
  }

  // Only the two connections that are in an accepted call may send these.
  function signal({ socketId }, callId, data) {
    const call = calls.get(callId);
    if (!call?.calleeSocket || ![call.callerSocket, call.calleeSocket].includes(socketId)) return;

    const { description, candidate, camera, sharing } = data ?? {};
    let clean;
    if (['offer', 'answer'].includes(description?.type) && typeof description.sdp === 'string' && description.sdp.length <= 19_000) {
      clean = { description: { type: description.type, sdp: description.sdp } };
    } else if (typeof candidate?.candidate === 'string' && candidate.candidate.length <= 1000) {
      clean = {
        candidate: {
          candidate: candidate.candidate,
          sdpMid: typeof candidate.sdpMid === 'string' ? candidate.sdpMid.slice(0, 50) : null,
          sdpMLineIndex: Number.isInteger(candidate.sdpMLineIndex) ? candidate.sdpMLineIndex : null,
        },
      };
    } else if (typeof camera === 'boolean') {
      clean = { camera }; // so the other screen can say "camera off"
          } else if (typeof sharing === 'boolean') {
      clean = { sharing }; // so the other screen can say "is sharing their screen"
    }
    if (!clean || (call.signals += 1) > 500) return;
    const other = socketId === call.callerSocket ? call.calleeSocket : call.callerSocket;
    emit(other, 'call:signal', { callId, ...clean });
  }

  // Cancel, reject or hang up.
  function end({ userId, socketId }, callId) {
    const call = calls.get(callId);
    if (!call) return;
    let outcome = 'missed';
    if (socketId === call.callerSocket) {
      tell(call.calleeSocket ?? room(call.calleeId), callId, call.calleeSocket ? 'ended' : 'cancelled');
    } else if (socketId === call.calleeSocket) {
      tell(call.callerSocket, callId, 'ended');
    } else if (userId === call.calleeId && !call.calleeSocket) {
      tell(call.callerSocket, callId, 'rejected');
      tell(room(userId), callId, 'elsewhere', socketId);
      outcome = 'declined';
    } else {
      return; // not part of this call
    }
    close(callId, outcome);
  }

  // A closed tab or lost connection ends the calls it was part of.
  function disconnect({ userId, socketId }) {
    for (const [callId, call] of calls) {
      if (socketId === call.callerSocket) end({ userId, socketId }, callId);
      else if (socketId === call.calleeSocket) end({ userId, socketId }, callId);
      else if (userId === call.calleeId && !call.calleeSocket && !isOnline(userId)) {
        tell(call.callerSocket, callId, 'offline');
        close(callId, 'missed');
      }
    }
  }

  return { start, accept, signal, end, disconnect };
}