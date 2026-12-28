import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, requireAuth } from '../middleware/security.js';

export function callsRouter({ callHistory, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const limit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'You are going too fast. Wait a minute.' },
  });

  // Both routes only ever touch the logged-in user's own calls.
  router.get('/calls', limit, signedIn, async (req, res) => {
    res.json({ calls: await callHistory.list(req.user) });
  });

  router.post('/calls/seen', limit, signedIn, async (req, res) => {
    await callHistory.markSeen(req.user);
    res.status(204).end();
  });

  return router;
}