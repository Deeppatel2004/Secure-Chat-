import { del, get, post } from '../services/api.js';
import { fromBase64, locked, toBase64, withDevice } from './device.js';
import { encryptAndUpload, readFileInfo, removeFile } from './files.js';
import { listChats, loadChat, saveChat } from './keyStore.js';
import { loadCrypto } from './wasm.js';

const DAY = 24 * 60 * 60 * 1000;
const OLD_GROUPS_KEPT = 10;
const changed = () => window.dispatchEvent(new Event('chats-changed'));

const membersOf = (info) => ({
  username: info.name,
  description: info.description,
  picture: info.picture,
  whoCanSend: info.whoCanSend,
  whoCanEdit: info.whoCanEdit,
  members: info.members,
  adminIds: info.adminIds,
  createdBy: info.createdBy,
  removed: false,
});

// A group is stored like a chat, with the group's id in place of the other person's id.
const emptyGroup = (info) => ({
  peerId: info.id,
  isGroup: true,
  ...membersOf(info),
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

// Brings the stored groups up to date with the server's member lists.
export async function syncGroups(userId) {
  const { groups } = await get('/groups');
  let dirty = false;
  await locked(userId, async () => {
    for (const info of groups) {
      const chat = await loadChat(userId, info.id);
      const next = chat ? { ...chat, ...membersOf(info) } : emptyGroup(info);
      if (chat && JSON.stringify(chat) === JSON.stringify(next)) continue;
      await saveChat(userId, next);
      dirty = true;
    }
    // Groups we left or were removed from keep their history, but are closed.
    for (const chat of await listChats(userId)) {
      if (!chat.isGroup || chat.removed || groups.some((g) => g.id === chat.peerId)) continue;
      await saveChat(userId, { ...chat, removed: true });
      dirty = true;
    }
  });
  if (dirty) changed();
}

export async function addMember(userId, roomId, username) {
  await post(`/groups/${roomId}/members`, { username });
  await syncGroups(userId);
}

export async function removeMember(userId, roomId, memberId) {
  await del(`/groups/${roomId}/members/${memberId}`);
  await syncGroups(userId);
}

export async function makeAdmin(userId, roomId, memberId) {
  await post(`/groups/${roomId}/admins`, { userId: memberId });
  await syncGroups(userId);
}

export async function leaveGroup(userId, roomId) {
  await post(`/groups/${roomId}/leave`, {});
  await syncGroups(userId);
}

export async function saveDetails(userId, roomId, details) {
  await post(`/groups/${roomId}/details`, details);
  await syncGroups(userId);
}

export async function savePermissions(userId, roomId, permissions) {
  await post(`/groups/${roomId}/permissions`, permissions);
  await syncGroups(userId);
}

export async function createGroup(userId, name, usernames) {
  const info = await post('/groups', { name, usernames });
  await locked(userId, async () => {
    if (!(await loadChat(userId, info.id))) await saveChat(userId, emptyGroup(info));
  });
  changed();
  return info.id;
}

// Who wrote a stored message.
export const authorOf = (userId, message) => (message.mine ? userId : message.senderId);

// Applies one payload to the history. Only the author of a message can edit or delete it.
function apply(chat, payload, { id, at, authorId, senderName, userId }) {
  const mine = authorId === userId;
  const add = (entry) => {
    chat.messages.push({ id, mine, at, status: 'sent', ...(!mine && { senderId: authorId, senderName }), ...entry });
    chat.updated = Math.max(chat.updated, at);
  };

  if (payload.type === 'text' && typeof payload.text === 'string') {
    const { replyTo } = payload;
    const valid = typeof replyTo?.id === 'string' && typeof replyTo.author === 'string';
    return add({ text: payload.text, ...(valid && { replyTo: { id: replyTo.id, author: replyTo.author } }) });
  }
  if (payload.type === 'file') {
    const file = readFileInfo(payload.file);
    // "text" holds the file name, so previews and search work.
    if (file) add({ text: file.name, file: { ...file, once: false } });
    return;
  }
  const target = chat.messages.find((m) => m.id === payload.target && authorOf(userId, m) === authorId);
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

async function sendPayload(userId, roomId, payload) {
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
        message: toBase64(client.encrypt(fromBase64(current.groupId), JSON.stringify({ v: 1, ...payload }))),
      });
    } catch (error) {
      if (welcome) client.delete_chat(fromBase64(current.groupId));
      throw error;
    }

    keepGroup(client, chat, current);
    Object.assign(chat, membersOf(info));
    apply(chat, payload, { id, at: Date.now(), authorId: userId, userId });
    await saveChat(userId, chat);
  });
  changed();
}

export const sendGroupMessage = (userId, roomId, text, replyTo) =>
  sendPayload(userId, roomId, {
    type: 'text',
    text,
    replyTo: replyTo && { id: replyTo.id, author: authorOf(userId, replyTo) },
  });

export const editGroupMessage = (userId, roomId, target, text) => sendPayload(userId, roomId, { type: 'edit', target, text });

export async function deleteGroupMessage(userId, roomId, message) {
  await sendPayload(userId, roomId, { type: 'delete', target: message.id });
  // The message is already deleted. If this fails, the locked file expires by itself.
  if (message.file) await removeFile(message.file.id).catch(() => {});
}

export async function sendGroupFile(userId, roomId, chosen) {
  const file = await encryptAndUpload(null, chosen, false, `/files/group/${roomId}`);
  try {
    await sendPayload(userId, roomId, { type: 'file', file });
  } catch (error) {
    await removeFile(file.id).catch(() => {});
    throw error;
  }
}

// Removes it from this browser only.
export async function deleteGroupMessageForMe(userId, roomId, message) {
  await locked(userId, async () => {
    const chat = await loadChat(userId, roomId);
    chat.messages = chat.messages.filter(
      (m) => m.id !== message.id || authorOf(userId, m) !== authorOf(userId, message),
    );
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
  Object.assign(chat, membersOf(info));
  const mine = item.fromUserId === userId; // sent from my other browser
  // Includes people who have since left, so their earlier messages still open.
  const known = [...info.members, ...info.former];
  const sender = known.find((m) => m.userId === item.fromUserId);
  if (chat.messages.some((m) => m.id === item.clientId && authorOf(userId, m) === item.fromUserId)) return;

  let opened;
  let payload = null;
  try {
    if (!sender) throw new Error('Sender is not a member');
    // Inside "try": a badly formed value must not stop the other messages.
    const groupId = fromBase64(item.groupId);
    let joined = false;
    if (item.welcome && !client.has_chat(groupId)) {
      if (toBase64(client.join_chat(fromBase64(item.welcome))) !== item.groupId) throw new Error('Wrong group');
      joined = true;
    }

    // Only present or past members of this group may hold its keys. If someone has
    // left, the device list no longer matches, so our next message uses new keys.
    const holders = client.chat_members(groupId).split(',').map((name) => name.split(':'));
    if (!holders.every(([owner]) => known.some((m) => m.userId === owner))) {
      throw new Error('Unexpected member');
    }
    opened = client.decrypt(groupId, fromBase64(item.message));
    if (opened.sender_name !== `${item.fromUserId}:${item.fromDeviceId}`) throw new Error('Sender mismatch');
    const read = JSON.parse(opened.text);
    if (read?.v !== 1) throw new Error('Unknown format');
    payload = read;

    if (joined) {
      const others = holders.map(([, id]) => id).filter((id) => id !== deviceId).sort();
      keepGroup(client, chat, { groupId: item.groupId, created: Date.now(), seen: others, members: others });
    }
  } catch {
    payload = null;
  } finally {
    opened?.free();
  }

  const senderName = sender?.username ?? 'Unknown';
  if (payload) {
    apply(chat, payload, { id: item.clientId, at: item.sentAt, authorId: item.fromUserId, senderName, userId });
  } else {
    const text = 'A message could not be decrypted or verified.';
    chat.messages.push({
      id: item.clientId,
      mine,
      at: item.sentAt,
      status: 'sent',
      failed: true,
      text,
      ...(!mine && { senderId: item.fromUserId, senderName }),
    });
  }
  await saveChat(userId, chat);
}