import { get } from './api.js';
import { hideIp } from './callPrefs.js';
import { watchQuality } from './quality.js';
import { socket } from './socket.js';
import { allowPicker } from '../privacy/focusProtection.js';

// One voice or video call at a time. Sound and picture go between the two browsers,
// directly or through a TURN relay, encrypted by WebRTC. The server only passes setup messages.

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
const CAMERA = { width: { ideal: 640 }, height: { ideal: 480 } };

const idle = { status: 'idle', name: '', note: '', remote: null, muted: false, since: null, route: '',
  video: false, local: null, camera: false, peerCamera: true, warning: '',
  sharing: false, peerSharing: false, quality: '' };
let state = idle;
let call = null; // the running call: { id, pc, stream, video, ... }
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

function newCall(id = null, video = false) {
  clearTimeout(timer);
  call = { id, video, pc: null, videoSender: null, stream: null, config: null, waiting: [], queue: Promise.resolve() };
  return call;
}

// Releases the microphone and shows why the call stopped.
function finish(reason) {
  if (!call) return;
  clearTimeout(call.connectTimer);
  call.stopQuality?.();
  call.screen?.stop();
  call.pc?.close();
  call.stream?.getTracks().forEach((track) => track.stop());
  call = null;
  if (!reason) return update(idle);
  update({ status: 'ended', note: messages[reason] ?? messages.failed, remote: null, local: null });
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

// Turning the camera off releases it, so the camera light goes out.
export async function toggleCamera() {
  const current = call;
  if (!current?.videoSender || current.switching || current.screen) return;
  current.switching = true;
  try {
    let [track] = current.stream.getVideoTracks();
    if (track) {
      await current.videoSender.replaceTrack(null);
      track.stop();
      current.stream.removeTrack(track);
    } else {
      [track] = (await navigator.mediaDevices.getUserMedia({ video: CAMERA })).getVideoTracks();
      if (current !== call) return track.stop();
      current.stream.addTrack(track);
      await current.videoSender.replaceTrack(track);
    }
    if (current !== call) return;
    showCamera(current);
    sendCamera(current);
  } catch {
    if (current === call) update({ warning: 'The camera is not available. Another app or browser may be using it.' });
  } finally {
    current.switching = false;
  }
}

function showCamera(current) {
  const tracks = current.stream.getVideoTracks();
  update({ camera: tracks.length > 0, local: tracks.length ? new MediaStream(tracks) : null, warning: '' });
}

function sendCamera(current) {
  if (current.video && socket.connected) socket.emit('call:signal', { callId: current.id, camera: state.camera });
}

// Sends the screen instead of the camera. The browser asks which screen to share,
// and the camera is released so it is not left running.
export async function shareScreen() {
  const current = call;
  if (!current?.videoSender || current.switching || current.screen) return;
  current.switching = true;
  let screen;
  const pickerClosed = allowPicker();
  try {
    [screen] = (await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })).getVideoTracks();
    if (current !== call) return screen.stop();
    screen.contentHint = 'detail'; // keep text sharp, even if it updates less often
    await current.videoSender.replaceTrack(screen);
    if (current !== call) return screen.stop();
    current.screen = screen;
    for (const track of current.stream.getVideoTracks()) {
      track.stop();
      current.stream.removeTrack(track);
    }
    // The browser has its own "Stop sharing" button too.
    screen.onended = () => stopSharing();
    showCamera(current);
    update({ sharing: true });
    sendCamera(current);
    sendSharing(current);
    if (screen.readyState === 'ended') queueMicrotask(stopSharing);
  } catch (error) {
    screen?.stop();
    // NotAllowedError means the person closed the browser's picker.
    if (current === call && error.name !== 'NotAllowedError') update({ warning: 'Could not share the screen.' });
  } finally {
    pickerClosed();
    current.switching = false;
  }
}

export async function stopSharing() {
  const current = call;
  if (!current?.screen) return;
  current.screen.stop(); // stop first, so nothing more leaves this computer
  current.screen = null;
  update({ sharing: false });
  sendSharing(current);
  await current.videoSender.replaceTrack(null).catch(() => {});
}

function sendSharing(current) {
  if (current.video && socket.connected) socket.emit('call:signal', { callId: current.id, sharing: state.sharing });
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

// Asks for the microphone, and the camera for a video call. If the camera cannot
// be used, the call still works with sound.
async function openMedia(current, useCamera) {
  let stream;
  let warning = '';
  if (useCamera) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: CAMERA });
    } catch {
      warning = 'The camera is not available, so only sound is being sent.';
    }
  }
  stream ??= await navigator.mediaDevices.getUserMedia({ audio: true });
  // The call may have ended while the browser was asking for permission.
  if (current !== call) return stream.getTracks().forEach((track) => track.stop());
  current.stream = stream;
  showCamera(current);
  update({ warning });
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
  current.stream.getTracks().forEach((track) => {
    const sender = pc.addTrack(track, current.stream);
    if (track.kind === 'video') current.videoSender = sender;
  });
  pc.onicecandidate = ({ candidate }) => {
    if (candidate && current === call) socket.emit('call:signal', { callId: current.id, candidate: candidate.toJSON() });
  };
  const incoming = [];
  pc.ontrack = ({ track }) => {
    incoming.push(track);
    if (current === call) update({ remote: new MediaStream(incoming) });
  };
  pc.onconnectionstatechange = () => {
    if (current !== call) return;
    if (pc.connectionState === 'connected') {
      clearTimeout(current.connectTimer);
      update({ status: 'connected', since: state.since ?? Date.now() });
      sendCamera(current);
      current.stopQuality?.();
      current.stopQuality = watchQuality(pc, (quality) => current === call && update({ quality }));
      findRoute(pc)
        .then((route) => current === call && update({ route }))
        .catch(() => {});
    }
    if (pc.connectionState === 'disconnected') update({ quality: 'Reconnecting...' });
    if (pc.connectionState === 'failed') fail(current, 'noconnect');
  };
}

export async function startCall(userId, name, video = false) {
  if (call) return;
  const current = newCall(null, video);
  update({ ...idle, status: 'calling', name, video });
  if (!socket.connected) return finish('lost');
  try {
    await openMedia(current, video);
  } catch {
    return fail(current, 'microphone');
  }
  if (current !== call) return;
  const problem = await loadServers(current);
  if (current !== call) return;
  if (problem) return finish(problem);
  try {
    const answer = await ask('call:start', { to: userId, video });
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

export async function acceptCall({ useCamera = true } = {}) {
  const current = call;
  if (!current || state.status !== 'ringing') return;
  update({ status: 'connecting' });
  try {
    await openMedia(current, current.video && useCamera);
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

async function handleSignal(current, { description, candidate, camera, sharing }) {
  if (current !== call) return;
  if (typeof camera === 'boolean') return update({ peerCamera: camera });
  if (typeof sharing === 'boolean') return update({ peerSharing: sharing });
  const { pc } = current;
  if (!pc) return;
  if (candidate) {
    // Network addresses can arrive before the offer or answer. Keep them until then.
    if (!pc.remoteDescription) return current.waiting.push(candidate);
    return pc.addIceCandidate(candidate);
  }
  await pc.setRemoteDescription(description);
  for (const early of current.waiting.splice(0)) await pc.addIceCandidate(early);
  if (description.type === 'offer') {
    // Keep a video "slot" even without a camera, so it can be turned on later.
    const slot = current.video && pc.getTransceivers().find((t) => t.receiver.track.kind === 'video');
    if (slot) {
      slot.direction = 'sendrecv';
      current.videoSender = slot.sender;
    }
    await pc.setLocalDescription(await pc.createAnswer());
    socket.emit('call:signal', { callId: current.id, description: pc.localDescription.toJSON() });
  }
}

socket.on('call:incoming', ({ callId, name, video }) => {
  if (call) return;
  newCall(callId, video);
  update({ ...idle, status: 'ringing', name, video });
});

socket.on('call:accepted', async ({ callId }) => {
  const current = call;
  if (current?.id !== callId) return;
  update({ status: 'connecting' });
  try {
    connect(current);
    const { pc } = current;
    if (current.video && !current.videoSender) current.videoSender = pc.addTransceiver('video').sender;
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