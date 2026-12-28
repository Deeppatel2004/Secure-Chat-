import { get } from './api.js';
import { hideIp } from './callPrefs.js';
import { socket } from './socket.js';

// One voice call at a time. The audio goes between the two browsers, directly or
// through a TURN relay, encrypted by WebRTC. The server only passes setup messages.

const messages = {
  offline: 'They are offline.',
  busy: 'They are in another call.',
  'busy-self': 'You are already in a call.',
  unavailable: 'You cannot call this person until they have sent you a message.',
  'too-fast': 'Wait a moment, then try again.',
  rejected: 'Call declined.',
  noanswer: 'No answer.',
  cancelled: 'Call cancelled.',
  ended: 'Call ended.',
  gone: 'That call is no longer available.',
  lost: 'The connection was lost.',
  noconnect: 'Could not connect the call.',
  norelay: 'Hiding your IP needs a TURN server, and none is available. Change this in Settings.',
  microphone: 'No microphone access. Allow it in your browser and try again.',
  failed: 'The call failed.',
};

const idle = { status: 'idle', name: '', note: '', remote: null, muted: false, since: null, route: '' };
let state = idle;
let call = null; // the running call: { id, pc, stream, config, waiting, queue }
let timer;
const listeners = new Set();

function update(changes) {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

export const getCall = () => state;
export function subscribeCall(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function newCall(id = null) {
  clearTimeout(timer);
  call = { id, pc: null, stream: null, config: null, waiting: [], queue: Promise.resolve() };
  return call;
}

// Releases the microphone and shows why the call stopped.
function finish(reason) {
  if (!call) return;
  clearTimeout(call.connectTimer);
  call.pc?.close();
  call.stream?.getTracks().forEach((track) => track.stop());
  call = null;
  if (!reason) return update(idle);
  update({ status: 'ended', note: messages[reason] ?? messages.failed, remote: null });
  timer = setTimeout(() => update(idle), 4000);
}

// Muting sends silence. The microphone stays reserved until the call ends.
export function toggleMute() {
  const tracks = call?.stream?.getAudioTracks();
  if (!tracks?.length) return;
  const muted = !state.muted;
  tracks.forEach((track) => {
    track.enabled = !muted;
  });
  update({ muted });
}

export function hangUp() {
  if (call?.id && socket.connected) socket.emit('call:end', call.id);
  finish(state.status === 'ringing' ? null : 'ended');
}

function fail(current, reason) {
  if (current !== call) return;
  if (call.id && socket.connected) socket.emit('call:end', call.id);
  finish(reason);
}

const ask = (event, value) => socket.timeout(8000).emitWithAck(event, value);

async function openMicrophone(current) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  // The call may have ended while the browser was asking for permission.
  if (current !== call) return stream.getTracks().forEach((track) => track.stop());
  current.stream = stream;
}

// Which STUN/TURN servers to use. Returns an error code, or nothing if all is well.
async function loadServers(current) {
  const { iceServers = [] } = await get('/calls/ice').catch(() => ({}));
  const relayOnly = hideIp();
  const hasRelay = iceServers.some((server) => [server.urls].flat().some((url) => /^turns?:/.test(url)));
  // Never fall back to a direct connection when the user asked to hide their address.
  if (relayOnly && !hasRelay) return 'norelay';
  current.config = { iceServers, iceTransportPolicy: relayOnly ? 'relay' : 'all' };
}

// Is the audio going straight to the other browser, or through a relay?
async function findRoute(pc) {
  const stats = await pc.getStats();
  let pair;
  stats.forEach((report) => {
    if (report.type === 'transport') pair = stats.get(report.selectedCandidatePairId) ?? pair;
    if (report.type === 'candidate-pair' && report.selected) pair = report; // Firefox
  });
  if (!pair) return '';
  const relayed = [pair.localCandidateId, pair.remoteCandidateId].some((id) => stats.get(id)?.candidateType === 'relay');
  return relayed ? 'Through a relay' : 'Direct connection';
}

function connect(current) {
  const pc = new RTCPeerConnection(current.config);
  current.pc = pc;
  // Do not stay on "Connecting" for ever.
  current.connectTimer = setTimeout(() => fail(current, 'noconnect'), 20_000);
  current.stream.getTracks().forEach((track) => pc.addTrack(track, current.stream));
  pc.onicecandidate = ({ candidate }) => {
    if (candidate && current === call) socket.emit('call:signal', { callId: current.id, candidate: candidate.toJSON() });
  };
  pc.ontrack = ({ streams }) => {
    if (current === call) update({ remote: streams[0] });
  };
  pc.onconnectionstatechange = () => {
    if (current !== call) return;
    if (pc.connectionState === 'connected') {
      clearTimeout(current.connectTimer);
      update({ status: 'connected', since: state.since ?? Date.now() });
      findRoute(pc)
        .then((route) => current === call && update({ route }))
        .catch(() => {});
    }
    if (pc.connectionState === 'failed') fail(current, 'noconnect');
  };
}

export async function startCall(userId, name) {
  if (call) return;
  const current = newCall();
  update({ ...idle, status: 'calling', name });
  if (!socket.connected) return finish('lost');
  try {
    await openMicrophone(current);
  } catch {
    return fail(current, 'microphone');
  }
  if (current !== call) return;
  const problem = await loadServers(current);
  if (current !== call) return;
  if (problem) return finish(problem);
  try {
    const answer = await ask('call:start', userId);
    if (current !== call) {
      // Cancelled while the server was still setting it up.
      if (answer.callId) socket.emit('call:end', answer.callId);
      return;
    }
    if (answer.error) return finish(answer.error);
    current.id = answer.callId;
  } catch {
    fail(current, 'failed');
  }
}

export async function acceptCall() {
  const current = call;
  if (!current || state.status !== 'ringing') return;
  update({ status: 'connecting' });
  try {
    await openMicrophone(current);
  } catch {
    return fail(current, 'microphone');
  }
  if (current !== call) return;
  const problem = await loadServers(current);
  if (current !== call) return;
  if (problem) return fail(current, problem);
  try {
    connect(current);
    const answer = await ask('call:accept', current.id);
    if (current === call && answer.error) finish(answer.error);
  } catch {
    fail(current, 'failed');
  }
}

async function handleSignal(current, { description, candidate }) {
  const { pc } = current;
  if (!pc || current !== call) return;
  if (candidate) {
    // Network addresses can arrive before the offer or answer. Keep them until then.
    if (!pc.remoteDescription) return current.waiting.push(candidate);
    return pc.addIceCandidate(candidate);
  }
  await pc.setRemoteDescription(description);
  for (const early of current.waiting.splice(0)) await pc.addIceCandidate(early);
  if (description.type === 'offer') {
    await pc.setLocalDescription(await pc.createAnswer());
    socket.emit('call:signal', { callId: current.id, description: pc.localDescription.toJSON() });
  }
}

socket.on('call:incoming', ({ callId, name }) => {
  if (call) return;
  newCall(callId);
  update({ ...idle, status: 'ringing', name });
});

socket.on('call:accepted', async ({ callId }) => {
  const current = call;
  if (current?.id !== callId) return;
  update({ status: 'connecting' });
  try {
    connect(current);
    const { pc } = current;
    await pc.setLocalDescription(await pc.createOffer());
    socket.emit('call:signal', { callId, description: pc.localDescription.toJSON() });
  } catch {
    fail(current, 'failed');
  }
});

socket.on('call:signal', (message) => {
  const current = call;
  if (current?.id !== message.callId) return;
  // One at a time, in the order they arrived.
  current.queue = current.queue.then(() => handleSignal(current, message)).catch(() => fail(current, 'failed'));
});

socket.on('call:ended', ({ callId, reason }) => {
  if (call?.id !== callId) return;
  finish(reason === 'elsewhere' ? null : reason);
});

// The server forgets the call when this connection drops, so end it here too.
socket.on('disconnect', () => finish('lost'));