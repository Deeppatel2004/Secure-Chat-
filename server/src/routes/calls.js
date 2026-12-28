import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, requireAuth } from '../middleware/security.js';

export function callsRouter({ callHistory, ice, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const limit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'You are going too fast. Wait a minute.' },
  });

  // Logged-in users only: these passwords let someone use our TURN allowance.
  const iceLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'You are going too fast. Wait a minute.' },
  });
  router.get('/calls/ice', iceLimit, signedIn, async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ iceServers: ice ? await ice.list() : [] });
  });

  // These routes only ever touch the logged-in user's own calls.
  router.get('/calls', limit, signedIn, async (req, res) => {
    res.json({ calls: await callHistory.list(req.user) });
  });

  router.post('/calls/seen', limit, signedIn, async (req, res) => {
    await callHistory.markSeen(req.user);
    res.status(204).end();
  });

  return router;
}