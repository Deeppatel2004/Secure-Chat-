import { get, post } from '../services/api.js';
import { fromBase64, locked, toBase64, withDevice } from './device.js';
import { loadChat, saveChat } from './keyStore.js';
import { loadCrypto } from './wasm.js';

const DAY = 24 * 60 * 60 * 1000;
const OLD_GROUPS_KEPT = 10;
const changed = () => window.dispatchEvent(new Event('chats-changed'));

// A group is stored like a chat, with the group's id in place of the other person's id.
const emptyGroup = (info) => ({
  peerId: info.id,
  username: info.name,
  isGroup: true,
  members: info.members,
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

// Adds groups this account belongs to that this browser does not know yet.
export async function syncGroups(userId) {
  const { groups } = await get('/groups');
  let added = false;
  await locked(userId, async () => {
    for (const info of groups) {
      if (await loadChat(userId, info.id)) continue;
      await saveChat(userId, emptyGroup(info));
      added = true;
    }
  });
  if (added) changed();
}

export async function createGroup(userId, name, usernames) {
  const info = await post('/groups', { name, usernames });
  await locked(userId, async () => {
    if (!(await loadChat(userId, info.id))) await saveChat(userId, emptyGroup(info));
  });
  changed();
  return info.id;
}

export async function sendGroupMessage(userId, roomId, text) {
  const { Invitees } = await loadCrypto();

  await withDevice(userId, async (client, deviceId) => {
    const chat = await loadChat(userId, roomId);
    const info = await get(`/groups/${roomId}`);
    const targets = info.devices.map((d) => d.deviceId).filter((id) => id !== deviceId).sort();

    let current = chat.current;
    let welcome;
    // Start a new MLS group when the device list changes, and daily to refresh the keys.
    if (!current || Date.now() - current.created > DAY || String(current.seen) !== String(targets)) {
      const { devices } = await post(`/groups/${roomId}/claim`, { deviceIds: targets });
      if (devices.length === 0) throw new Error('Nobody in this group has keys ready.');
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
      await post(`/groups/${roomId}/messages`, {
        deviceIds: current.members,
        fromDeviceId: deviceId,
        clientId: id,
        groupId: current.groupId,
        welcome,
        message: toBase64(client.encrypt(fromBase64(current.groupId), JSON.stringify({ v: 1, type: 'text', text }))),
      });
    } catch (error) {
      if (welcome) client.delete_chat(fromBase64(current.groupId));
      throw error;
    }

    keepGroup(client, chat, current);
    chat.members = info.members;
    chat.messages.push({ id, mine: true, at: Date.now(), status: 'sent', text });
    chat.updated = Date.now();
    await saveChat(userId, chat);
  });
  changed();
}

// Checks and stores one group message from the server.
export async function handleGroupItem(client, userId, deviceId, item) {
  // Ask who belongs before decrypting. If this fails, the message is tried again later.
  let info;
  try {
    info = await get(`/groups/${item.roomId}`);
  } catch (error) {
    if (error.status === 404) return; // no longer a member
    throw error;
  }

  const chat = (await loadChat(userId, item.roomId)) ?? emptyGroup(info);
  chat.members = info.members;
  const mine = item.fromUserId === userId; // sent from my other browser
  const sender = info.members.find((m) => m.userId === item.fromUserId);
  if (chat.messages.some((m) => m.id === item.clientId && m.senderId === (mine ? undefined : item.fromUserId))) return;

  const groupId = fromBase64(item.groupId);
  let opened;
  let text = null;
  try {
    if (!sender) throw new Error('Sender is not a member');
    let joined = false;
    if (item.welcome && !client.has_chat(groupId)) {
      if (toBase64(client.join_chat(fromBase64(item.welcome))) !== item.groupId) throw new Error('Wrong group');
      joined = true;
    }

    // Only members of this group may hold its keys.
    const holders = client.chat_members(groupId).split(',').map((name) => name.split(':'));
    if (!holders.every(([owner]) => info.members.some((m) => m.userId === owner))) {
      throw new Error('Unexpected member');
    }
    opened = client.decrypt(groupId, fromBase64(item.message));
    if (opened.sender_name !== `${item.fromUserId}:${item.fromDeviceId}`) throw new Error('Sender mismatch');
    const payload = JSON.parse(opened.text);
    if (payload?.v !== 1 || payload.type !== 'text' || typeof payload.text !== 'string') throw new Error('Unknown type');
    text = payload.text;

    if (joined) {
      const others = holders.map(([, id]) => id).filter((id) => id !== deviceId).sort();
      keepGroup(client, chat, { groupId: item.groupId, created: Date.now(), seen: others, members: others });
    }
  } catch {
    text = null;
  } finally {
    opened?.free();
  }

  chat.messages.push({
    id: item.clientId,
    mine,
    at: item.sentAt,
    status: 'sent',
    ...(!mine && { senderId: item.fromUserId, senderName: sender?.username ?? 'Unknown' }),
    ...(text === null ? { failed: true, text: 'A message could not be decrypted or verified.' } : { text }),
  });
  chat.updated = Math.max(chat.updated, item.sentAt);
  await saveChat(userId, chat);
}