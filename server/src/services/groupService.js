const MAX_GROUPS = 50; // groups one person can create

export function createGroupService({ User, Device, KeyPackage, Group, queue, isBlocked = async () => false }) {
  const activeIds = async (userId) =>
    (await Device.find({ userId })).filter((d) => !d.revokedAt).map((d) => d.deviceId);

  // Returns the group only if this person is a member.
  async function membership(me, id) {
    if (!/^[a-f0-9]{1,24}$/.test(id)) return null;
    return Group.findOne({ _id: id, memberIds: String(me._id) });
  }

  // Maps each member's device to its owner.
  async function owners(group) {
    const map = new Map();
    for (const userId of group.memberIds) {
      for (const deviceId of await activeIds(userId)) map.set(deviceId, userId);
    }
    return map;
  }

  async function describe(group) {
    const members = [];
    for (const userId of group.memberIds) {
      const user = await User.findById(userId);
      if (user) members.push({ userId, username: user.username });
    }
    return { id: String(group._id), name: group.name, members };
  }

  async function create(me, { name, usernames }) {
    const myId = String(me._id);
    if ((await Group.find({ createdBy: myId })).length >= MAX_GROUPS) return { error: 'limit' };

    const memberIds = [myId];
    for (const username of new Set(usernames)) {
      const user = await User.findOne({ username });
      if (user && String(user._id) === myId) continue;
      // The same answer for "unknown" and "blocked", so blocks are not revealed here.
      if (!user?.emailVerifiedAt || (await isBlocked(myId, String(user._id)))) return { error: 'member', username };
      memberIds.push(String(user._id));
    }
    if (memberIds.length < 2) return { error: 'empty' };
    return { group: await describe(await Group.create({ name, createdBy: myId, memberIds })) };
  }

  async function list(me) {
    const groups = await Group.find({ memberIds: String(me._id) });
    return Promise.all(groups.map(describe));
  }

  async function info(me, id) {
    const group = await membership(me, id);
    if (!group) return null;
    const devices = [...(await owners(group))].map(([deviceId, userId]) => ({ deviceId, userId }));
    return { ...(await describe(group)), devices };
  }

  // Each key package is deleted as it is handed out, so it is used only once.
  async function claim(me, id, deviceIds) {
    const group = await membership(me, id);
    if (!group) return null;
    const map = await owners(group);
    const claimed = [];
    for (const deviceId of new Set(deviceIds)) {
      const userId = map.get(deviceId);
      if (!userId) continue;
      const found = await KeyPackage.findOneAndDelete({ userId, deviceId });
      if (found) claimed.push({ deviceId, userId, keyPackage: found.data });
    }
    return claimed;
  }

  async function send(me, id, input) {
    const group = await membership(me, id);
    if (!group) return 'missing';
    const myId = String(me._id);
    if (!(await activeIds(myId)).includes(input.fromDeviceId)) return 'device';

    const map = await owners(group);
    let reachedSomeone = false;
    for (const deviceId of new Set(input.deviceIds)) {
      const userId = map.get(deviceId);
      if (!userId || deviceId === input.fromDeviceId) continue;
      const queued = await queue({
        kind: 'message',
        roomId: String(group._id),
        toUserId: userId,
        toDeviceId: deviceId,
        // Sender details come from the login session, not from the request.
        fromUserId: myId,
        fromUsername: me.username,
        fromDeviceId: input.fromDeviceId,
        peerId: String(group._id),
        peerUsername: group.name,
        clientId: input.clientId,
        groupId: input.groupId,
        welcome: input.welcome,
        message: input.message,
      });
      if (queued && userId !== myId) reachedSomeone = true;
    }
    return reachedSomeone ? 'ok' : 'unreachable';
  }

  return { create, list, info, claim, send };
}