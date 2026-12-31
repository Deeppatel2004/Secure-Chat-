import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, requireAuth } from '../middleware/security.js';
import { passwordSchema, pictureSchema, usernameSchema } from '../validation/profile.js';

export function profileRouter({ profile, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const limiter = (limit, minutes) =>
    rateLimit({
      windowMs: minutes * 60 * 1000,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many attempts. Try again later.' },
    });

  router.get('/profile', signedIn, (req, res) => {
    res.json(profile.details(req.user));
  });

  router.post('/profile/picture', limiter(10, 1), signedIn, async (req, res) => {
    const input = pictureSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'That picture cannot be used.' });
    await profile.setPicture(req.user, input.data.picture);
    res.status(204).end();
  });

  // Limited, so a stolen session cannot be used to guess the password quickly.
  router.post('/profile/password', limiter(5, 15), signedIn, async (req, res) => {
    const input = passwordSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'The new password needs 12 to 128 characters.' });
    const changed = await profile.changePassword(req.user, req.session._id, input.data);
    if (!changed) return res.status(403).json({ error: 'Your current password is incorrect.' });
    res.status(204).end();
  });

  router.get('/profile/pictures/:username', limiter(120, 1), signedIn, async (req, res) => {
    const name = usernameSchema.safeParse(req.params.username);
    res.json({ picture: name.success ? await profile.pictureOf(req.user, name.data) : '' });
  });

  return router;
}