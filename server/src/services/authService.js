import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';

const DAY = 24 * 60 * 60 * 1000;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// Checked when the email is unknown, so both failures take a similar time.
const dummyHash = argon2.hash(randomBytes(16).toString('hex'), { type: argon2.argon2id });

export function createAuthService({ User, AuthToken, sendVerification, clientOrigin }) {
  async function register({ username, email, password }) {
    // Hash first, so the reply takes a similar time whether or not the email exists.
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    const sameEmail = await User.findOne({ email });
    const sameName = await User.findOne({ username });

    if (sameName && sameName.email !== email) return { usernameTaken: true };
    // A verified account is never changed, and the caller is not told it exists.
    if (sameEmail?.emailVerifiedAt) return {};

    let user = sameEmail;
    if (user) {
      user.username = username;
      user.passwordHash = passwordHash;
      await user.save();
      await AuthToken.deleteMany({ userId: user._id, type: 'verify-email' });
    } else {
      user = await User.create({ username, email, passwordHash });
    }

    // The database keeps only a hash of the token, never the token itself.
    const token = randomBytes(32).toString('base64url');
    await AuthToken.create({
      userId: user._id,
      type: 'verify-email',
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + DAY),
    });
    // The part after # is not sent to servers, so it stays out of their logs.
    await sendVerification(email, `${clientOrigin}/verify-email#token=${token}`);
    return {};
  }

  // Needs the password too, so clicking a link someone else requested is not enough.
  async function verifyEmail({ token, password }) {
    const record = await AuthToken.findOne({ tokenHash: sha256(token), type: 'verify-email' });
    if (!record || record.expiresAt < new Date()) return false;

    const user = await User.findById(record.userId);
    if (!user || !(await argon2.verify(user.passwordHash, password))) return false;

    user.emailVerifiedAt = new Date();
    await user.save();
    await AuthToken.deleteMany({ userId: user._id, type: 'verify-email' });
    return true;
  }

  async function checkLogin({ email, password }) {
    const user = await User.findOne({ email });
    const matches = await argon2.verify(user?.passwordHash ?? (await dummyHash), password);
    if (!user || !matches) return { ok: false };
    if (!user.emailVerifiedAt) return { ok: false, unverified: true };
    return { ok: true, user };
  }

  async function requestReset({ email }) {
    const user = await User.findOne({ email });
    // Say nothing either way, so nobody can learn who has an account.
    if (!user?.emailVerifiedAt) return;

    await AuthToken.deleteMany({ userId: user._id, type: 'reset-password' });
    const token = randomBytes(32).toString('base64url');
    await AuthToken.create({
      userId: user._id,
      type: 'reset-password',
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
    await sendVerification(email, `${clientOrigin}/reset-password#token=${token}`, 'Password reset');
  }

  async function resetPassword({ token, password }) {
    // Find and delete in one step, so a link cannot be used twice.
    const record = await AuthToken.findOneAndDelete({ tokenHash: sha256(token), type: 'reset-password' });
    if (!record || record.expiresAt < new Date()) return null;

    const user = await User.findById(record.userId);
    if (!user) return null;

    user.passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await user.save();
    return user;
  }

  return { register, verifyEmail, checkLogin, requestReset, resetPassword };
}