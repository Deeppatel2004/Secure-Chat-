import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, requireAuth } from '../middleware/security.js';
import { MAX_FILE } from '../services/fileService.js';

const validId = (id) => /^[a-f0-9]{1,24}$/.test(id);

export function filesRouter({ files, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const uploadLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many files. Wait a minute.' },
  });
  // Runs after the login check, so strangers cannot make the server read large uploads.
  const body = express.raw({ type: 'application/octet-stream', limit: MAX_FILE });

  router.post('/files/to/:username', uploadLimit, signedIn, body, async (req, res) => {
    const username = req.params.username.toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(username) || !Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'Bad request' });
    }
    const result = await files.save(req.user, username, req.body, req.query.once === '1');
    if (result.error === 'missing') return res.status(404).json({ error: 'No other user has that username.' });
    if (result.error === 'quota') return res.status(409).json({ error: 'Your file storage is full. Old files are removed after 30 days.' });
    res.status(201).json({ id: result.id });
  });

  router.post('/files/group/:id', uploadLimit, signedIn, body, async (req, res) => {
    if (!validId(req.params.id) || !Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'Bad request' });
    }
    const result = await files.saveGroup(req.user, req.params.id, req.body);
    if (result.error === 'group') return res.status(404).json({ error: 'Group not found.' });
    if (result.error === 'readonly') return res.status(403).json({ error: 'Only admins can send messages in this group.' });
    if (result.error === 'quota') return res.status(409).json({ error: 'Your file storage is full. Old files are removed after 30 days.' });
    res.status(201).json({ id: result.id });
  });

  router.get('/files/:id', signedIn, async (req, res) => {
    const data = validId(req.params.id) && (await files.read(req.user._id, req.params.id));
    if (!data) return res.status(404).json({ error: 'File not found' });
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'Cache-Control': 'no-store' });
    res.send(data);
  });

  router.delete('/files/:id', signedIn, async (req, res) => {
    const removed = validId(req.params.id) && (await files.remove(req.user._id, req.params.id));
    if (!removed) return res.status(404).json({ error: 'File not found' });
    res.status(204).end();
  });

  return router;
}