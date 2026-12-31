import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export function createSessionService({ Session, User, csrfSecret, onEnded = () => {} }) {
  // The CSRF token is tied to the session, so it needs no storage.
  const csrfFor = (token) => createHmac('sha256', csrfSecret).update(token).digest('base64url');

  function csrfMatches(token, sent = '') {
    const expected = Buffer.from(csrfFor(token));
    const actual = Buffer.from(sent);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  async function start(user, userAgent = '') {
    const token = randomBytes(32).toString('base64url');
    await Session.create({
      userId: user._id,
      tokenHash: sha256(token),
      userAgent: userAgent.slice(0, 200),
      lastUsedAt: new Date(),
      expiresAt: new Date(Date.now() + SESSION_MS),
    });
    return token;
  }

  async function find(token) {
    if (typeof token !== 'string') return null;
    const session = await Session.findOne({ tokenHash: sha256(token) });
    if (!session || session.expiresAt < new Date()) return null;

    const user = await User.findById(session.userId);
    if (!user) return null;

    if (Date.now() - session.lastUsedAt > 5 * 60 * 1000) {
      session.lastUsedAt = new Date();
      await session.save();
    }
    return { session, user };
  }

  async function end(token) {
    if (typeof token !== 'string') return;
    const session = await Session.findOne({ tokenHash: sha256(token) });
    if (!session) return;
    await Session.deleteOne({ _id: session._id });
    onEnded(String(session.userId));
  }

  // Only ever looks through the given user's own sessions.
  const list = (userId) => Session.find({ userId });

  async function revoke(userId, sessionId) {
    const own = (await list(userId)).find((s) => String(s._id) === sessionId);
    if (!own) return false;
    await Session.deleteOne({ _id: own._id });
    onEnded(String(userId));
    return true;
  }

  async function revokeOthers(userId, currentId) {
    for (const s of await list(userId)) {
      if (String(s._id) !== String(currentId)) await Session.deleteOne({ _id: s._id });
    }
    onEnded(String(userId));
  }

  // Used after a password reset.
  async function revokeAll(userId) {
    await Session.deleteMany({ userId });
    onEnded(String(userId));
  }

  return { start, find, end, list, revoke, revokeOthers, revokeAll, csrfFor, csrfMatches };
}