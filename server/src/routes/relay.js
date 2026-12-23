import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, requireAuth } from '../middleware/security.js';
import { claimSchema, envelopeSchema } from '../validation/relay.js';

export function relayRouter({ relay, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  // Stops one person using up everyone's key packages quickly.
  const claimLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many messages. Try again later.' },
  });

  router.post('/key-packages/claim', claimLimit, signedIn, async (req, res) => {
    const input = claimSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Enter a valid username.' });

    const result = await relay.claim(req.user, input.data.username);
    if (!result) return res.status(404).json({ error: 'No other user has that username.' });
    res.json(result);
  });

  router.post('/test-messages', signedIn, async (req, res) => {
    const input = envelopeSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });

    const result = await relay.send(req.user, input.data);
    if (result === 'missing') return res.status(404).json({ error: 'Not found' });
    if (result === 'full') return res.status(409).json({ error: 'The recipient has too many waiting messages.' });
    res.status(204).end();
  });

  router.get('/devices/:deviceId/test-messages', signedIn, async (req, res) => {
    res.json({ messages: await relay.inbox(req.user._id, req.params.deviceId) });
  });

  router.delete('/test-messages/:id', signedIn, async (req, res) => {
    if (!(await relay.remove(req.user._id, req.params.id))) return res.status(404).json({ error: 'Not found' });
    res.status(204).end();
  });

  return router;
}