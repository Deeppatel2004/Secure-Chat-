import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, requireAuth } from '../middleware/security.js';
import { ackSchema, claimSchema, lookupSchema, messageSchema } from '../validation/chat.js';

const limiter = (limit) =>
  rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'You are going too fast. Wait a minute.' },
  });

export function chatRouter({ chat, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const notFound = { error: 'No other user has that username.' };

  router.post('/chat/lookup', limiter(90), signedIn, async (req, res) => {
    const input = lookupSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Enter a valid username.' });
    const result = await chat.lookup(req.user, input.data.username);
    if (!result) return res.status(404).json(notFound);
    res.json(result);
  });

  router.post('/chat/claim', limiter(20), signedIn, async (req, res) => {
    const input = claimSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    const devices = await chat.claim(req.user, input.data);
    if (!devices) return res.status(404).json(notFound);
    res.json({ devices });
  });

  router.post('/chat/messages', limiter(60), signedIn, async (req, res) => {
    const input = messageSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    const result = await chat.send(req.user, input.data);
    if (result === 'missing') return res.status(404).json(notFound);
    if (result === 'device') return res.status(403).json({ error: 'Unknown sending device.' });
    if (result === 'unreachable') return res.status(409).json({ error: 'No device of that user can receive right now.' });
    res.status(204).end();
  });

  router.get('/chat/devices/:deviceId/messages', signedIn, async (req, res) => {
    res.json({ items: await chat.inbox(req.user._id, req.params.deviceId) });
  });

  router.post('/chat/devices/:deviceId/ack', signedIn, async (req, res) => {
    const input = ackSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    await chat.ack(req.user, req.params.deviceId, input.data.ids);
    res.status(204).end();
  });

  return router;
}