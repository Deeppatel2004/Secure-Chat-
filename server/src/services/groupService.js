const MAX_GROUPS = 50; // groups one person can create
const MAX_MEMBERS = 10;

export function createGroupService({ User, Device, KeyPackage, Group, queue, isBlocked = async () => false, notify = () => {} }) {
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

  // Groups made before admins existed: the creator is the admin.
  const admins = (group) => (group.adminIds?.length ? [...group.adminIds] : [group.createdBy]);

  async function people(ids) {
    const found = [];
    for (const userId of ids) {
      const user = await User.findById(userId);
      if (user) found.push({ userId, username: user.username });
    }
    return found;
  }

  async function describe(group) {
    return {
      id: String(group._id),
      name: group.name,
      description: group.description ?? '',
      picture: group.picture ?? '',
      whoCanSend: group.whoCanSend ?? 'everyone',
      whoCanEdit: group.whoCanEdit ?? 'admins',
      createdBy: group.createdBy,
      adminIds: admins(group),
      members: await people(group.memberIds),
      // Needed to check messages that were sent before someone left.
      former: await people((group.formerIds ?? []).filter((id) => !group.memberIds.includes(id))),
    };
  }

  // Tells everyone affected to reload the group.
  const announce = (ids) => ids.forEach((id) => notify(id));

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
    const group = await Group.create({ name, createdBy: myId, memberIds, adminIds: [myId], formerIds: [] });
    announce(memberIds);
    return { group: await describe(group) };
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
    if (group.whoCanSend === 'admins' && !admins(group).includes(myId)) return 'readonly';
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

  // Returns the group if this person is an admin, otherwise the reason it failed.
  async function asAdmin(me, id) {
    const group = await membership(me, id);
    if (!group) return { error: 'missing' };
    return admins(group).includes(String(me._id)) ? { group } : { error: 'forbidden' };
  }

  async function add(me, id, username) {
    const { group, error } = await asAdmin(me, id);
    if (error) return error;
    const user = await User.findOne({ username });
    if (!user?.emailVerifiedAt || (await isBlocked(String(me._id), String(user._id)))) return 'user';
    const userId = String(user._id);
    if (group.memberIds.includes(userId)) return 'ok';
    if (group.memberIds.length >= MAX_MEMBERS) return 'full';
    group.memberIds = [...group.memberIds, userId];
    await group.save();
    announce(group.memberIds);
    return 'ok';
  }

  async function drop(group, userId) {
    const before = [...group.memberIds];
    group.memberIds = before.filter((id) => id !== userId);
    group.formerIds = [...new Set([...(group.formerIds ?? []), userId])];
    let adminIds = admins(group).filter((id) => id !== userId);
    // A group is never left without an admin.
    if (adminIds.length === 0 && group.memberIds.length > 0) adminIds = [group.memberIds[0]];
    group.adminIds = adminIds;
    if (group.memberIds.length === 0) await Group.deleteOne({ _id: group._id });
    else await group.save();
    announce(before);
  }

  async function remove(me, id, userId) {
    const { group, error } = await asAdmin(me, id);
    if (error) return error;
    if (userId === String(me._id) || !group.memberIds.includes(userId)) return 'user';
    // Only the creator may remove another admin.
    if (admins(group).includes(userId) && String(me._id) !== group.createdBy) return 'forbidden';
    await drop(group, userId);
    return 'ok';
  }

  async function makeAdmin(me, id, userId) {
    const { group, error } = await asAdmin(me, id);
    if (error) return error;
    if (!group.memberIds.includes(userId)) return 'user';
    group.adminIds = [...new Set([...admins(group), userId])];
    await group.save();
    announce(group.memberIds);
    return 'ok';
  }

  async function leave(me, id) {
    const group = await membership(me, id);
    if (!group) return 'missing';
    await drop(group, String(me._id));
    return 'ok';
  }

  async function setDetails(me, id, { name, description, picture }) {
    const group = await membership(me, id);
    if (!group) return 'missing';
    if (group.whoCanEdit !== 'everyone' && !admins(group).includes(String(me._id))) return 'forbidden';
    group.name = name;
    group.description = description;
    // Left out means "keep the current picture".
    if (picture !== undefined) group.picture = picture;
    await group.save();
    announce(group.memberIds);
    return 'ok';
  }

  async function setPermissions(me, id, { whoCanSend, whoCanEdit }) {
    const { group, error } = await asAdmin(me, id);
    if (error) return error;
    group.whoCanSend = whoCanSend;
    group.whoCanEdit = whoCanEdit;
    await group.save();
    announce(group.memberIds);
    return 'ok';
  }

  return { create, list, info, claim, send, add, remove, makeAdmin, leave, setDetails, setPermissions };
}