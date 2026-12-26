import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, requireAuth } from '../middleware/security.js';
import {
  adminSchema,
  createGroupSchema,
  groupClaimSchema,
  groupMessageSchema,
  memberSchema,
} from '../validation/group.js';

const limiter = (limit) =>
  rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'You are going too fast. Wait a minute.' },
  });

export function groupsRouter({ groups, sessions, clientOrigin }) {
  const router = Router();
  const signedIn = [checkOrigin(clientOrigin), requireAuth(sessions)];
  const notFound = { error: 'Group not found.' };

  const failures = {
    missing: [404, 'Group not found.'],
    forbidden: [403, 'Only an admin can do that.'],
    user: [404, 'That person cannot be changed or added.'],
    full: [409, 'A group can have 10 members at most.'],
  };
  const answer = (res, result) =>
    result === 'ok' ? res.status(204).end() : res.status(failures[result][0]).json({ error: failures[result][1] });

  router.post('/groups/:id/members', limiter(20), signedIn, async (req, res) => {
    const input = memberSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Enter a valid username.' });
    answer(res, await groups.add(req.user, req.params.id, input.data.username));
  });

  router.delete('/groups/:id/members/:userId', limiter(20), signedIn, async (req, res) => {
    answer(res, await groups.remove(req.user, req.params.id, req.params.userId));
  });

  router.post('/groups/:id/admins', limiter(20), signedIn, async (req, res) => {
    const input = adminSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    answer(res, await groups.makeAdmin(req.user, req.params.id, input.data.userId));
  });

  router.post('/groups/:id/leave', limiter(20), signedIn, async (req, res) => {
    answer(res, await groups.leave(req.user, req.params.id));
  });

  router.post('/groups', limiter(10), signedIn, async (req, res) => {
    const input = createGroupSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Enter a group name and 1 to 9 usernames.' });
    const result = await groups.create(req.user, input.data);
    if (result.error === 'member') return res.status(404).json({ error: `Could not add ${result.username}.` });
    if (result.error === 'empty') return res.status(400).json({ error: 'Add at least one other person.' });
    if (result.error === 'limit') return res.status(409).json({ error: 'You have created too many groups.' });
    res.status(201).json(result.group);
  });

  router.get('/groups', signedIn, async (req, res) => {
    res.json({ groups: await groups.list(req.user) });
  });

  router.get('/groups/:id', signedIn, async (req, res) => {
    const group = await groups.info(req.user, req.params.id);
    if (!group) return res.status(404).json(notFound);
    res.json(group);
  });

  router.post('/groups/:id/claim', limiter(20), signedIn, async (req, res) => {
    const input = groupClaimSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    const devices = await groups.claim(req.user, req.params.id, input.data.deviceIds);
    if (!devices) return res.status(404).json(notFound);
    res.json({ devices });
  });

  router.post('/groups/:id/messages', limiter(60), signedIn, async (req, res) => {
    const input = groupMessageSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Bad request' });
    const result = await groups.send(req.user, req.params.id, input.data);
    if (result === 'missing') return res.status(404).json(notFound);
    if (result === 'device') return res.status(403).json({ error: 'Unknown sending device.' });
    if (result === 'unreachable') return res.status(409).json({ error: 'Nobody in this group can receive right now.' });
    res.status(204).end();
  });

  return router;
}