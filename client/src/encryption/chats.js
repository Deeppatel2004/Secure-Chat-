import { get, post } from '../services/api.js';
import { ensureDevice, fromBase64, locked, toBase64, withDevice } from './device.js';
import { listChats, loadChat, loadDevice, saveChat } from './keyStore.js';
import { loadCrypto } from './wasm.js';

export { listChats, loadChat };

const DAY = 24 * 60 * 60 * 1000;
const OLD_GROUPS_KEPT = 5;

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

export async function sendMessage(userId, peerId, text) {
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
    try {
      await post('/chat/messages', {
        username: chat.username,
        deviceIds: current.members,
        fromDeviceId: deviceId,
        clientId: id,
        groupId: current.groupId,
        welcome,
        message: toBase64(client.encrypt(fromBase64(current.groupId), text)),
      });
    } catch (error) {
      if (welcome) client.delete_chat(fromBase64(current.groupId));
      throw error;
    }

    keepGroup(client, chat, current);
    chat.updated = Date.now();
    chat.messages.push({ id, mine: true, text, at: chat.updated, status: 'sent' });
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

  const entry = { id: item.clientId, mine, at: item.sentAt, status: 'sent' };
  const groupId = fromBase64(item.groupId);
  let opened;
  try {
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
    entry.text = opened.text;

    if (joined) {
      const others = members.map(([, id]) => id).filter((id) => id !== deviceId).sort();
      keepGroup(client, chat, { groupId: item.groupId, created: Date.now(), seen: others, members: others });
    }
  } catch {
    entry.failed = true;
    entry.text = 'A message could not be decrypted or verified.';
  } finally {
    opened?.free();
  }

  chat.messages.push(entry);
  chat.updated = Math.max(chat.updated, item.sentAt);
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
      for (const item of items) await handle(client, userId, deviceId, item);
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
    const unread = chat?.messages.filter((m) => !m.mine && !m.failed && !m.readSent).slice(-100) ?? [];
    if (unread.length === 0) return;
    const { deviceId } = await loadDevice(userId);
    await post('/chat/read', { username: chat.username, deviceId, clientIds: unread.map((m) => m.id) });
    for (const message of unread) message.readSent = true;
    await saveChat(userId, chat);
  });
}