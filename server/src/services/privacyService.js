const KEEP = 30 * 24 * 60 * 60 * 1000;
const KEYS = ['readReceipts', 'lastSeen', 'typing'];

export function createPrivacyService({ User, Device, PrivacySettings, Contact, ChatItem, notify = () => {} }) {
  const record = async (userId) =>
    (await PrivacySettings.findOne({ userId })) ?? (await PrivacySettings.create({ userId }));

  // Everything is on until the user turns it off.
  async function settings(userId) {
    const found = await PrivacySettings.findOne({ userId: String(userId) });
    return Object.fromEntries(KEYS.map((key) => [key, found?.[key] ?? true]));
  }

  async function update(userId, changes) {
    const doc = await record(String(userId));
    Object.assign(doc, changes);
    await doc.save();
    return settings(userId);
  }

  const hasMessaged = async (fromId, toId) =>
    Boolean(await Contact.findOne({ ownerId: String(fromId), contactId: String(toId) }));

  async function remember(fromId, toId) {
    if (await hasMessaged(fromId, toId)) return;
    try {
      await Contact.create({ ownerId: String(fromId), contactId: String(toId) });
    } catch (error) {
      if (error.code !== 11000) throw error; // 11000: already saved by another request
    }
  }

  // Adds contact tracking around the chat service.
  const withContacts = (chat) => ({
    ...chat,
    async send(me, input) {
      const result = await chat.send(me, input);
      if (result === 'ok') await remember(me._id, (await User.findOne({ username: input.username }))._id);
      return result;
    },
  });

  // Returns the other user only if they have sent me a message before.
  async function contactWhoMessagedMe(me, username) {
    const peer = await User.findOne({ username });
    return peer && (await hasMessaged(peer._id, me._id)) ? peer : null;
  }

  async function presence(me, username, isOnline) {
    const hidden = { online: false, lastSeen: null };
    const peer = await contactWhoMessagedMe(me, username);
    // Both sides must share it: hiding yours also hides other people's.
    if (!peer || !(await settings(me._id)).lastSeen || !(await settings(peer._id)).lastSeen) return hidden;
    if (isOnline(String(peer._id))) return { online: true, lastSeen: null };
    const found = await PrivacySettings.findOne({ userId: String(peer._id) });
    return { online: false, lastSeen: found?.lastSeenAt ?? null };
  }

  async function seen(userId) {
    const doc = await record(String(userId));
    doc.lastSeenAt = new Date();
    await doc.save();
  }

  async function canSendTyping(fromId, toId) {
    return (await settings(fromId)).typing && (await hasMessaged(toId, fromId));
  }

  async function markRead(me, { username, deviceId, clientIds }) {
    const peer = await contactWhoMessagedMe(me, username);
    if (!peer || !(await settings(me._id)).readReceipts || !(await settings(peer._id)).readReceipts) return;

    const devices = (await Device.find({ userId: peer._id })).filter((d) => !d.revokedAt);
    for (const device of devices) {
      const waiting = await ChatItem.find({ toUserId: String(peer._id), toDeviceId: device.deviceId });
      let room = 500 - waiting.length;
      for (const clientId of clientIds) {
        if (room-- <= 0) break;
        await ChatItem.create({
          kind: 'read',
          toUserId: String(peer._id),
          toDeviceId: device.deviceId,
          fromUserId: String(me._id),
          fromUsername: me.username,
          fromDeviceId: deviceId,
          peerId: String(me._id),
          peerUsername: me.username,
          clientId,
          sentAt: Date.now(),
          expiresAt: new Date(Date.now() + KEEP),
        });
      }
    }
    notify(String(peer._id));
  }

  return { settings, update, remember, withContacts, presence, seen, canSendTyping, markRead };
}