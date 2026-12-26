const KEEP = 30 * 24 * 60 * 60 * 1000;
export const MAX_FILE = 5 * 1024 * 1024 + 16; // 5 MB plus the encryption tag
const QUOTA = 50 * 1024 * 1024; // stored per user

export function createFileService({ User, Attachment }) {
  async function save(me, username, data, once = false) {
    const peer = await User.findOne({ username });
    if (!peer?.emailVerifiedAt || String(peer._id) === String(me._id)) return { error: 'missing' };

    // 'size' loads only the sizes, not the file contents.
    const mine = await Attachment.find({ ownerId: String(me._id) }, 'size');
    if (mine.reduce((total, f) => total + f.size, 0) + data.length > QUOTA) return { error: 'quota' };

    const file = await Attachment.create({
      ownerId: String(me._id),
      peerId: String(peer._id),
      size: data.length,
      data,
      once,
      expiresAt: new Date(Date.now() + KEEP),
    });
    return { id: String(file._id) };
  }

  // Only the sender and the recipient may download it.
  async function read(userId, id) {
    const file = await Attachment.findById(id);
    if (!file || ![file.ownerId, file.peerId].includes(String(userId))) return null;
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

  return { save, read, remove };
}