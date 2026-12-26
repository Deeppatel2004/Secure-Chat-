import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { checkOrigin, requireAuth } from '../middleware/security.js';

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/);
const blockSchema = z.strictObject({ username });
const reportSchema = z.strictObject({
  username,
  reason: z.enum(['spam', 'harassment', 'impersonation', 'illegal', 'other']),
  details: z.string().max(500).default(''),
  messages: z.array(z.string().max(2000)).max(10).default([]),
});

// Every address that lets one user reach or watch another.
const GUARDED = [
  '/chat/lookup',
  '/chat/claim',
  '/chat/messages',
  '/chat/presence',
  '/chat/read',
  '/key-packages/claim',
  '/test-messages',
  '/files/to/:username',
];

export function safetyRouter({ safety, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const reportLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many reports. Try again later.' },
  });

  // Must be mounted before the chat and file routes.
  router.post(GUARDED, signedIn, async (req, res, next) => {
    const name = req.params.username ?? req.body?.username;
    if (typeof name === 'string' && (await safety.isBlockedName(req.user, name.trim().toLowerCase()))) {
      return res.status(403).json({ error: 'You cannot contact this user.' });
    }
    next();
  });

  router.get('/blocks', signedIn, async (req, res) => {
    res.json({ blocked: await safety.list(req.user) });
  });

  router.post('/blocks', signedIn, async (req, res) => {
    const input = blockSchema.safeParse(req.body);
    if (!input.success || !(await safety.block(req.user, input.data.username))) {
      return res.status(400).json({ error: 'Could not block that user.' });
    }
    res.status(204).end();
  });

  router.delete('/blocks/:username', signedIn, async (req, res) => {
    await safety.unblock(req.user, req.params.username);
    res.status(204).end();
  });

  router.post('/reports', reportLimit, signedIn, async (req, res) => {
    const input = reportSchema.safeParse(req.body);
    if (!input.success || !(await safety.report(req.user, input.data))) {
      return res.status(400).json({ error: 'Could not send the report.' });
    }
    res.status(204).end();
  });

  return router;
}