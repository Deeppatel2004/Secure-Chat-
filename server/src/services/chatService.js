const DAY = 24 * 60 * 60 * 1000;
const KEEP = 30 * DAY; // undelivered items are deleted after this
const MAX_WAITING = 500;

export function createChatService({ User, Device, KeyPackage, ChatItem, notify = () => {} }) {
  const activeIds = async (userId) =>
    (await Device.find({ userId })).filter((d) => !d.revokedAt).map((d) => d.deviceId);

  async function findPeer(me, username) {
    const user = await User.findOne({ username });
    if (!user?.emailVerifiedAt || String(user._id) === String(me._id)) return null;
    return user;
  }

  // Maps each device of the two people in the chat to its owner.
  async function owners(me, peer) {
    const map = new Map();
    for (const user of [me, peer]) {
      for (const id of await activeIds(user._id)) map.set(id, user);
    }
    return map;
  }

  async function lookup(me, username) {
    const peer = await findPeer(me, username);
    if (!peer) return null;
    return {
      userId: String(peer._id),
      username: peer.username,
      devices: await activeIds(peer._id),
      ownDevices: await activeIds(me._id),
    };
  }

  // Each key package is deleted as it is handed out, so it is used only once.
  async function claim(me, { username, deviceIds }) {
    const peer = await findPeer(me, username);
    if (!peer) return null;
    const map = await owners(me, peer);
    const claimed = [];
    for (const deviceId of new Set(deviceIds)) {
      const owner = map.get(deviceId);
      if (!owner) continue;
      const found = await KeyPackage.findOneAndDelete({ userId: owner._id, deviceId });
      if (found) claimed.push({ deviceId, userId: String(owner._id), keyPackage: found.data });
    }
    return claimed;
  }

  async function queue(item) {
    const waiting = await ChatItem.find({ toUserId: item.toUserId, toDeviceId: item.toDeviceId });
    if (waiting.length >= MAX_WAITING) return false;
    await ChatItem.create({ ...item, sentAt: Date.now(), expiresAt: new Date(Date.now() + KEEP) });
    notify(item.toUserId);
    return true;
  }

  async function send(me, input) {
    const peer = await findPeer(me, input.username);
    if (!peer) return 'missing';
    if (!(await activeIds(me._id)).includes(input.fromDeviceId)) return 'device';

    const map = await owners(me, peer);
    let reachedPeer = false;
    for (const deviceId of new Set(input.deviceIds)) {
      const owner = map.get(deviceId);
      if (!owner || deviceId === input.fromDeviceId) continue;
      const mine = owner === me;
      const queued = await queue({
        kind: 'message',
        toUserId: String(owner._id),
        toDeviceId: deviceId,
        // Sender details come from the login session, not from the request.
        fromUserId: String(me._id),
        fromUsername: me.username,
        fromDeviceId: input.fromDeviceId,
        // The chat this belongs to, seen from the receiving device.
        peerId: String(mine ? peer._id : me._id),
        peerUsername: mine ? peer.username : me.username,
        clientId: input.clientId,
        groupId: input.groupId,
        welcome: input.welcome,
        message: input.message,
      });
      if (queued && !mine) reachedPeer = true;
    }
    return reachedPeer ? 'ok' : 'unreachable';
  }

  async function inbox(userId, deviceId) {
    const items = await ChatItem.find({ toUserId: String(userId), toDeviceId: deviceId });
    return [...items]
      .sort((a, b) => a.sentAt - b.sentAt)
      .slice(0, 100)
      .map((i) => ({
        id: String(i._id),
        kind: i.kind,
        fromUserId: i.fromUserId,
        fromDeviceId: i.fromDeviceId,
        peerId: i.peerId,
        peerUsername: i.peerUsername,
        clientId: i.clientId,
        roomId: i.roomId,
        groupId: i.groupId,
        welcome: i.welcome,
        message: i.message,
        sentAt: i.sentAt,
      }));
  }

  // The device has saved these, so delete them and tell the sender they arrived.
  async function ack(me, deviceId, ids) {
    const items = await ChatItem.find({ toUserId: String(me._id), toDeviceId: deviceId });
    for (const item of items.filter((i) => ids.includes(String(i._id)))) {
      await ChatItem.deleteOne({ _id: item._id });
      // Groups do not have delivery receipts yet.
      if (item.kind !== 'message' || item.roomId || item.fromUserId === String(me._id)) continue;
      await queue({
        kind: 'delivered',
        toUserId: item.fromUserId,
        toDeviceId: item.fromDeviceId,
        fromUserId: String(me._id),
        fromUsername: me.username,
        fromDeviceId: deviceId,
        peerId: String(me._id),
        peerUsername: me.username,
        clientId: item.clientId,
      });
    }
  }

  return { lookup, claim, send, inbox, ack, queue };
}