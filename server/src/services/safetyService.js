const MAX_BLOCKS = 500;

export function createSafetyService({ User, Block, Report }) {
  const blocks = async (blockerId, blockedId) =>
    Boolean(await Block.findOne({ blockerId: String(blockerId), blockedId: String(blockedId) }));

  // True if either of the two has blocked the other.
  const isBlocked = async (a, b) => (await blocks(a, b)) || (await blocks(b, a));

  async function other(me, username) {
    const user = await User.findOne({ username });
    return user && String(user._id) !== String(me._id) ? user : null;
  }

  async function isBlockedName(me, username) {
    const user = await other(me, username);
    return Boolean(user) && isBlocked(me._id, user._id);
  }

  async function list(me) {
    return (await Block.find({ blockerId: String(me._id) })).map((b) => b.blockedUsername);
  }

  async function block(me, username) {
    const user = await other(me, username);
    if (!user) return false;
    if (await blocks(me._id, user._id)) return true;
    if ((await Block.find({ blockerId: String(me._id) })).length >= MAX_BLOCKS) return false;
    await Block.create({ blockerId: String(me._id), blockedId: String(user._id), blockedUsername: user.username });
    return true;
  }

  async function unblock(me, username) {
    await Block.deleteOne({ blockerId: String(me._id), blockedUsername: username });
  }

  async function report(me, { username, reason, details, messages }) {
    const user = await other(me, username);
    if (!user) return false;
    await Report.create({
      reporterId: String(me._id),
      reportedId: String(user._id),
      reason,
      details,
      sharedMessages: messages,
    });
    return true;
  }

  return { isBlocked, isBlockedName, list, block, unblock, report };
}