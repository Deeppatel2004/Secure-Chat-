const KEEP = 30 * 24 * 60 * 60 * 1000;
export const MAX_FILE = 5 * 1024 * 1024 + 16; // 5 MB plus the encryption tag
const QUOTA = 50 * 1024 * 1024; // stored per user

export function createFileService({ User, Attachment, Group }) {
  const memberOf = (userId, roomId) => Group.findOne({ _id: roomId, memberIds: String(userId) });

  async function store(me, data, fields) {
    // 'size' loads only the sizes, not the file contents.
    const mine = await Attachment.find({ ownerId: String(me._id) }, 'size');
    if (mine.reduce((total, f) => total + f.size, 0) + data.length > QUOTA) return { error: 'quota' };

    const file = await Attachment.create({
      ...fields,
      ownerId: String(me._id),
      size: data.length,
      data,
      expiresAt: new Date(Date.now() + KEEP),
    });
    return { id: String(file._id) };
  }

  async function save(me, username, data, once = false) {
    const peer = await User.findOne({ username });
    if (!peer?.emailVerifiedAt || String(peer._id) === String(me._id)) return { error: 'missing' };

    return store(me, data, { peerId: String(peer._id), once });
  }

  async function saveGroup(me, roomId, data) {
    const group = await memberOf(me._id, roomId);
    if (!group) return { error: 'group' };
    const admins = group.adminIds?.length ? group.adminIds : [group.createdBy];
    if (group.whoCanSend === 'admins' && !admins.includes(String(me._id))) return { error: 'readonly' };
    return store(me, data, { roomId: String(group._id), once: false });
  }

  // Only the two people in the chat, or current group members, may download it.
  async function read(userId, id) {
    const file = await Attachment.findById(id);
    if (!file) return null;
    if (file.roomId) return (await memberOf(userId, file.roomId)) ? file.data : null;
    if (![file.ownerId, file.peerId].includes(String(userId))) return null;
    if (!file.once) return file.data;

    // View once: only the recipient, and deleting and reading happen in one step.
    if (file.peerId !== String(userId)) return null;
    return (await Attachment.findOneAndDelete({ _id: file._id }))?.data ?? null;
  }

  async function remove(userId, id) {
    const file = await Attachment.findById(id);
    if (file?.ownerId !== String(userId)) return false;
    await Attachment.deleteOne({ _id: file._id });
    return true;
  }

  return { save, saveGroup, read, remove };
}