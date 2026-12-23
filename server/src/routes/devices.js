import { Router } from 'express';
import { checkOrigin, requireAuth } from '../middleware/security.js';
import { deviceSchema, keyPackagesSchema } from '../validation/devices.js';

export function devicesRouter({ devices, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const problems = {
    revoked: [410, 'This device was removed.'],
    conflict: [409, 'This device already has a different key.'],
    full: [409, 'Limit reached.'],
    missing: [404, 'Not found'],
  };
  const reply = (res, result) => {
    if (result === 'ok') return res.status(204).end();
    const [status, error] = problems[result];
    res.status(status).json({ error });
  };

  router.get('/devices', signedIn, async (req, res) => {
    res.json({ devices: await devices.list(req.user._id) });
  });

  router.post('/devices', signedIn, async (req, res) => {
    const input = deviceSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    reply(res, await devices.register(req.user._id, input.data));
  });

  router.post('/devices/:deviceId/key-packages', signedIn, async (req, res) => {
    const input = keyPackagesSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    reply(res, await devices.addKeyPackages(req.user._id, req.params.deviceId, input.data.keyPackages));
  });

  router.delete('/devices/:deviceId', signedIn, async (req, res) => {
    const removed = await devices.revoke(req.user._id, req.params.deviceId);
    reply(res, removed ? 'ok' : 'missing');
  });

  return router;
}