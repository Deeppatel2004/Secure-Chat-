import argon2 from 'argon2';

export function createProfileService({ User, Contact, AuthToken, sessions, isBlocked }) {
  const details = (me) => ({
    username: me.username,
    email: me.email,
    createdAt: me.createdAt,
    picture: me.picture ?? '',
  });

  async function setPicture(me, picture) {
    me.picture = picture;
    await me.save();
  }

  // You see someone's picture only if they have sent you a message and neither
  // of you blocked the other. Every other case looks the same: no picture.
  async function pictureOf(me, username) {
    const user = await User.findOne({ username });
    if (!user) return '';
    const mine = String(me._id);
    const theirs = String(user._id);
    if (mine !== theirs) {
      if (await isBlocked(me._id, user._id)) return '';
      if (!(await Contact.findOne({ ownerId: theirs, contactId: mine }))) return '';
    }
    return user.picture ?? '';
  }

  async function changePassword(me, sessionId, { currentPassword, newPassword }) {
    if (!(await argon2.verify(me.passwordHash, currentPassword))) return false;
    me.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await me.save();
    // Old reset links and other logins must stop working.
    await AuthToken.deleteMany({ userId: me._id, type: 'reset-password' });
    await sessions.revokeOthers(me._id, sessionId);
    return true;
  }

  return { details, setPicture, pictureOf, changePassword };
}