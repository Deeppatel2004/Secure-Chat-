import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { checkOrigin, requireAuth } from '../middleware/security.js';

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/);
const settingsSchema = z.strictObject({
  readReceipts: z.boolean().optional(),
  lastSeen: z.boolean().optional(),
  typing: z.boolean().optional(),
});
const presenceSchema = z.strictObject({ username });
const readSchema = z.strictObject({ username, deviceId: z.uuid(), clientIds: z.array(z.uuid()).min(1).max(100) });

export function privacyRouter({ privacy, sessions, clientOrigin, isOnline = () => false }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const limit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'You are going too fast. Wait a minute.' },
  });
  const parse = (schema, req, res) => {
    const input = schema.safeParse(req.body);
    if (!input.success) res.status(400).json({ error: 'Bad request' });
    return input.data;
  };

  router.get('/users/me/privacy', signedIn, async (req, res) => {
    res.json(await privacy.settings(req.user._id));
  });

  router.post('/users/me/privacy', signedIn, async (req, res) => {
    const input = parse(settingsSchema, req, res);
    if (input) res.json(await privacy.update(req.user._id, input));
  });

  router.post('/chat/presence', limit, signedIn, async (req, res) => {
    const input = parse(presenceSchema, req, res);
    if (input) res.json(await privacy.presence(req.user, input.username, isOnline));
  });

  router.post('/chat/read', limit, signedIn, async (req, res) => {
    const input = parse(readSchema, req, res);
    if (!input) return;
    await privacy.markRead(req.user, input);
    res.status(204).end();
  });

  return router;
}