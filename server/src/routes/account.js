import { Router } from 'express';
import { checkOrigin, publicUser, requireAuth } from '../middleware/security.js';

export function accountRouter({ sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];

  router.get('/users/me', signedIn, (req, res) => {
    res.json({ user: publicUser(req.user), csrfToken: sessions.csrfFor(req.cookies.sid) });
  });

  router.get('/sessions', signedIn, async (req, res) => {
    const list = await sessions.list(req.user._id);
    res.json({
      sessions: list.map((s) => ({
        id: String(s._id),
        userAgent: s.userAgent,
        lastUsedAt: s.lastUsedAt,
        current: String(s._id) === String(req.session._id),
      })),
    });
  });

  router.delete('/sessions/:id', signedIn, async (req, res) => {
    const removed = await sessions.revoke(req.user._id, req.params.id);
    if (!removed) return res.status(404).json({ error: 'Not found' });
    res.status(204).end();
  });

  router.delete('/sessions', signedIn, async (req, res) => {
    await sessions.revokeOthers(req.user._id, req.session._id);
    res.status(204).end();
  });

  return router;
}