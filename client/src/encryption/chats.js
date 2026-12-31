import { get, post } from '../services/api.js';
import { ensureDevice, fromBase64, locked, toBase64, withDevice } from './device.js';
import { encryptAndUpload, openFile, readFileInfo, removeFile } from './files.js';
import { handleGroupItem } from './groups.js';
import { listChats, loadChat, loadDevice, saveChat } from './keyStore.js';
import { loadCrypto } from './wasm.js';

export { listChats, loadChat };

const DAY = 24 * 60 * 60 * 1000;
const OLD_GROUPS_KEPT = 5;

// How long a disappearing message stays, in seconds.
export const TIMERS = [
  [0, 'Off'],
  [60, '1 minute'],
  [3600, '1 hour'],
  [86400, '1 day'],
  [604800, '1 week'],
];
const validTimer = (ttl) => TIMERS.some(([seconds]) => seconds === ttl);

export const onChatsChanged = (listener) => {
  window.addEventListener('chats-changed', listener);
  return () => window.removeEventListener('chats-changed', listener);
};
const changed = () => window.dispatchEvent(new Event('chats-changed'));

const emptyChat = (peerId, username) => ({
  peerId,
  username,
  updated: Date.now(),
  current: null, // the MLS group now used for sending
  groups: [],
  messages: [],
});

// What travels inside the encryption. The server cannot tell these types apart.
function readPayload(plain) {
  try {
    const payload = JSON.parse(plain);
    if (payload?.v === 1) return payload;
  } catch {
    // Messages sent before replies and edits existed are plain text.
  }
  return { type: 'text', text: plain };
}

// Applies one payload to the history. "mine" says whether this account wrote it,
// so nobody can edit or delete the other person's messages.
function apply(chat, payload, { id, mine, at, userId }) {
  const add = (entry) => {
    const ttl = validTimer(payload.ttl) ? payload.ttl : 0;
    chat.messages.push({ id, mine, at, status: 'sent', ...(ttl && { expiresAt: at + ttl * 1000 }), ...entry });
    chat.updated = Math.max(chat.updated, at);
  };

  if (payload.type === 'text' && typeof payload.text === 'string') {
    const entry = { text: payload.text };
    if (typeof payload.replyTo?.id === 'string') {
      entry.replyTo = { id: payload.replyTo.id, mine: payload.replyTo.author === userId };
    }
    return add(entry);
  }
  if (payload.type === 'file') {
    const file = readFileInfo(payload.file);
    if (!file) return;
    // "text" holds the file name, so previews and search work.
    if (!file.once) return add({ text: file.name, file });
    // The sender keeps no key, so cannot open a view-once photo again.
    return add({ text: 'View once photo', once: true, file: mine ? { id: file.id } : file });
  }
  if (payload.type === 'timer' && validTimer(payload.ttl)) {
    chat.ttl = payload.ttl;
    const label = TIMERS.find(([seconds]) => seconds === payload.ttl)[1];
    chat.messages.push({ id, mine, at, system: true, text: `Disappearing messages: ${label}` });
    chat.updated = Math.max(chat.updated, at);
    return;
  }
  const target = chat.messages.find((m) => m.id === payload.target && m.mine === mine);
  if (!target || target.deleted || target.failed) return;
  if (payload.type === 'edit' && !target.file && typeof payload.text === 'string') {
    target.text = payload.text;
    target.edited = true;
  } else if (payload.type === 'delete') {
    target.text = '';
    target.deleted = true;
    delete target.replyTo;
    delete target.file;
  }
}

function keepGroup(client, chat, current) {
  chat.current = current;
  chat.groups = [...chat.groups.filter((id) => id !== current.groupId), current.groupId];
  while (chat.groups.length > OLD_GROUPS_KEPT) client.delete_chat(fromBase64(chat.groups.shift()));
}

export async function openChat(userId, username) {
  const info = await post('/chat/lookup', { username });
  await locked(userId, async () => {
    if (!(await loadChat(userId, info.userId))) await saveChat(userId, emptyChat(info.userId, info.username));
  });
  changed();
  return info.userId;
}

async function sendPayload(userId, peerId, payload) {
  const { Invitees } = await loadCrypto();

  await withDevice(userId, async (client, deviceId) => {
    const chat = await loadChat(userId, peerId);
    const info = await post('/chat/lookup', { username: chat.username });
    if (info.userId !== peerId) throw new Error('This username now belongs to a different account.');
    const targets = [...info.devices, ...info.ownDevices.filter((id) => id !== deviceId)].sort();

    let current = chat.current;
    let welcome;
    // Start a new group when the device list changes, and daily to refresh the keys.
    if (!current || Date.now() - current.created > DAY || String(current.seen) !== String(targets)) {
      const { devices } = await post('/chat/claim', { username: chat.username, deviceIds: targets });
      if (!devices.some((d) => d.userId === peerId)) {
        throw new Error('That user has no keys ready. Ask them to log in once.');
      }
      const invitees = new Invitees();
      let started;
      try {
        for (const d of devices) invitees.add(`${d.userId}:${d.deviceId}`, fromBase64(d.keyPackage));
        started = client.start_chat(invitees);
        welcome = toBase64(started.welcome);
        current = {
          groupId: toBase64(started.group_id),
          created: Date.now(),
          seen: targets,
          members: devices.map((d) => d.deviceId),
        };
      } finally {
        started?.free();
        invitees.free();
      }
    }

    const id = crypto.randomUUID();
    // New messages follow the chat's disappearing timer.
    if (payload.type === 'text' || payload.type === 'file') payload = { ...payload, ttl: chat.ttl ?? 0 };
    try {
      await post('/chat/messages', {
        username: chat.username,
        deviceIds: current.members,
        fromDeviceId: deviceId,
        clientId: id,
        groupId: current.groupId,
        welcome,
        message: toBase64(client.encrypt(fromBase64(current.groupId), JSON.stringify({ v: 1, ...payload }))),
      });
    } catch (error) {
      if (welcome) client.delete_chat(fromBase64(current.groupId));
      throw error;
    }

    keepGroup(client, chat, current);
    apply(chat, payload, { id, mine: true, at: Date.now(), userId });
    await saveChat(userId, chat);
  });
  changed();
}

export const sendMessage = (userId, peerId, text, replyTo) =>
  sendPayload(userId, peerId, {
    type: 'text',
    text,
    replyTo: replyTo && { id: replyTo.id, author: replyTo.mine ? userId : peerId },
  });

export const editMessage = (userId, peerId, target, text) =>
  sendPayload(userId, peerId, { type: 'edit', target, text });

export async function deleteForEveryone(userId, peerId, message) {
  await sendPayload(userId, peerId, { type: 'delete', target: message.id });
  // The message is already deleted. If this fails, the locked file expires by itself.
  if (message.file) await removeFile(message.file.id).catch(() => {});
}

export const setTimer = (userId, peerId, ttl) => sendPayload(userId, peerId, { type: 'timer', ttl });

export async function sendFile(userId, peerId, chosen, once = false) {
  const { username } = await loadChat(userId, peerId);
  const file = await encryptAndUpload(username, chosen, once);
  try {
    await sendPayload(userId, peerId, { type: 'file', file });
  } catch (error) {
    await removeFile(file.id).catch(() => {});
    throw error;
  }
}

// Downloads a view-once photo, then forgets its key. The server deletes its copy.
export async function openViewOnce(userId, peerId, messageId) {
  const result = await locked(userId, async () => {
    const chat = await loadChat(userId, peerId);
    const message = chat.messages.find((m) => m.id === messageId && !m.mine);
    if (!message?.file) return null;
    let blob = null;
    try {
      blob = await openFile(message.file);
    } catch (error) {
      // Keep it for another try only if the server could not be reached.
      if (error.status !== 404) throw error;
    }
    delete message.file;
    await saveChat(userId, chat);
    return blob;
  });
  changed();
  return result;
}

// Removes messages whose time is up from this browser.
export async function purgeExpired(userId) {
  const files = [];
  let removed = false;
  await locked(userId, async () => {
    for (const chat of await listChats(userId)) {
      const gone = chat.messages.filter((m) => m.expiresAt <= Date.now());
      if (gone.length === 0) continue;
      chat.messages = chat.messages.filter((m) => !gone.includes(m));
      await saveChat(userId, chat);
      removed = true;
      files.push(...gone.filter((m) => m.mine && m.file).map((m) => m.file.id));
    }
  });
  if (removed) changed();
  for (const id of files) await removeFile(id).catch(() => {});
}

// Removes it from this browser only.
export async function deleteForMe(userId, peerId, message) {
  await locked(userId, async () => {
    const chat = await loadChat(userId, peerId);
    chat.messages = chat.messages.filter((m) => m.id !== message.id || m.mine !== message.mine);
    await saveChat(userId, chat);
  });
  changed();
}

// Checks and stores one item from the server.
async function handle(client, userId, deviceId, item) {
  const chat = (await loadChat(userId, item.peerId)) ?? emptyChat(item.peerId, item.peerUsername);
  const mine = item.fromUserId === userId; // sent from my other browser

  if (item.kind === 'delivered' || item.kind === 'read') {
    const sent = chat.messages.find((m) => m.mine && m.id === item.clientId);
    // A late "delivered" must not undo "read".
    if (!sent || sent.status === 'read') return;
    sent.status = item.kind;
    return saveChat(userId, chat);
  }
  if (chat.messages.some((m) => m.id === item.clientId && m.mine === mine)) return;

  let opened;
  let payload;
  try {
    // Inside "try": a badly formed value must not stop the other messages.
    const groupId = fromBase64(item.groupId);
    let joined = false;
    if (item.welcome && !client.has_chat(groupId)) {
      if (toBase64(client.join_chat(fromBase64(item.welcome))) !== item.groupId) throw new Error('Wrong group');
      joined = true;
    }

    // Only the two people in this chat may be in the group.
    const members = client.chat_members(groupId).split(',').map((name) => name.split(':'));
    if (!members.every(([owner]) => owner === userId || owner === item.peerId)) {
      throw new Error('Unexpected member');
    }
    opened = client.decrypt(groupId, fromBase64(item.message));
    if (opened.sender_name !== `${item.fromUserId}:${item.fromDeviceId}`) throw new Error('Sender mismatch');
    payload = readPayload(opened.text);

    if (joined) {
      const others = members.map(([, id]) => id).filter((id) => id !== deviceId).sort();
      keepGroup(client, chat, { groupId: item.groupId, created: Date.now(), seen: others, members: others });
    }
  } catch {
    payload = null;
  } finally {
    opened?.free();
  }

  if (payload) {
    apply(chat, payload, { id: item.clientId, mine, at: item.sentAt, userId });
  } else {
    const text = 'A message could not be decrypted or verified.';
    chat.messages.push({ id: item.clientId, mine, at: item.sentAt, status: 'sent', failed: true, text });
  }
  await saveChat(userId, chat);
}

// Downloads waiting messages, saves them on this device, then tells the server.
export async function syncChats(userId) {
  const { deviceId } = await ensureDevice(userId);
  const path = `/chat/devices/${deviceId}`;
  let items;
  do {
    ({ items } = await get(`${path}/messages`));
    if (items.length === 0) return;
    await withDevice(userId, async (client) => {
    for (const item of items) await (item.roomId ? handleGroupItem : handle)(client, userId, deviceId, item);
    });
    // Only after the keys and history are safely saved.
    await post(`${path}/ack`, { ids: items.map((i) => i.id) });
    changed();
  } while (items.length === 100);
  await ensureDevice(userId); // publish new key packages if running low
}

// Tells the sender which messages were shown here. The server drops this if read status is off.
export async function markRead(userId, peerId) {
  await locked(userId, async () => {
    const chat = await loadChat(userId, peerId);
    const unread = chat?.messages.filter((m) => !m.mine && !m.failed && !m.system && !m.readSent).slice(-100) ?? [];
    if (unread.length === 0) return;
    const { deviceId } = await loadDevice(userId);
    await post('/chat/read', { username: chat.username, deviceId, clientIds: unread.map((m) => m.id) });
    for (const message of unread) message.readSent = true;
    await saveChat(userId, chat);
  });
}