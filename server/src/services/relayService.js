const HOUR = 60 * 60 * 1000;
const MAX_WAITING = 50;

export function createRelayService({ User, Device, KeyPackage, Envelope }) {
  async function findRecipient(sender, username) {
    const user = await User.findOne({ username });
    if (!user?.emailVerifiedAt || String(user._id) === String(sender._id)) return null;
    return user;
  }

  const activeDevices = async (userId) => (await Device.find({ userId })).filter((d) => !d.revokedAt);

  // Hands out one key package per device. Each is deleted so it is used only once.
  async function claim(sender, username) {
    const user = await findRecipient(sender, username);
    if (!user) return null;

    const claimed = [];
    for (const { deviceId } of await activeDevices(user._id)) {
      const found = await KeyPackage.findOneAndDelete({ userId: user._id, deviceId });
      if (found) claimed.push({ deviceId, keyPackage: found.data });
    }
    return { userId: String(user._id), devices: claimed };
  }

  async function send(sender, { username, deviceId, welcome, message }) {
    const user = await findRecipient(sender, username);
    const device = user && (await Device.findOne({ userId: user._id, deviceId }));
    if (!device || device.revokedAt) return 'missing';

    const waiting = await Envelope.find({ toUserId: user._id, toDeviceId: deviceId });
    if (waiting.length >= MAX_WAITING) return 'full';

    await Envelope.create({
      toUserId: user._id,
      toDeviceId: deviceId,
      // Taken from the login session, never from the request.
      fromUserId: sender._id,
      fromUsername: sender.username,
      welcome,
      message,
      expiresAt: new Date(Date.now() + HOUR),
    });
    return 'ok';
  }

  async function inbox(userId, deviceId) {
    const waiting = await Envelope.find({ toUserId: userId, toDeviceId: deviceId });
    return waiting.map((e) => ({
      id: String(e._id),
      fromUserId: String(e.fromUserId),
      fromUsername: e.fromUsername,
      welcome: e.welcome,
      message: e.message,
    }));
  }

  async function remove(userId, id) {
    const own = (await Envelope.find({ toUserId: userId })).find((e) => String(e._id) === id);
    if (!own) return false;
    await Envelope.deleteOne({ _id: own._id });
    return true;
  }

  return { claim, send, inbox, remove };
}