import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkOrigin, publicUser, requireAuth } from '../middleware/security.js';
import { SESSION_MS } from '../services/sessionService.js';
import { loginSchema, registerSchema, verifySchema } from '../validation/auth.js';

export function authRouter({ service, sessions, clientOrigin, secureCookies = false, limit = 10 }) {
  const router = Router();
  router.use(checkOrigin(clientOrigin));

  // A separate counter for each address, so one does not use up another's allowance.
  const limited = () =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many attempts. Try again later.' },
    });

  router.post('/register', limited(), async (req, res) => {
    const input = registerSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Check the details you entered.' });

    const result = await service.register(input.data);
    if (result.usernameTaken) return res.status(409).json({ error: 'That username is taken.' });

    res.status(202).json({ message: 'If this email can be registered, a verification link has been created.' });
  });

  router.post('/verify-email', limited(), async (req, res) => {
    const input = verifySchema.safeParse(req.body);
    const ok = input.success && (await service.verifyEmail(input.data));
    if (!ok) return res.status(400).json({ error: 'The link or password is not valid, or the link has expired.' });

    res.json({ message: 'Email verified.' });
  });

  if (!sessions) return router;

  // HttpOnly: page scripts cannot read it. SameSite: other sites cannot send it.
  const cookie = { httpOnly: true, sameSite: 'strict', secure: secureCookies, path: '/' };

  router.post('/login', limited(), async (req, res) => {
    const input = loginSchema.safeParse(req.body);
    const result = input.success ? await service.checkLogin(input.data) : { ok: false };
    if (result.unverified) return res.status(403).json({ error: 'Verify your email before logging in.' });
    if (!result.ok) return res.status(401).json({ error: 'Email or password is incorrect.' });

    await sessions.end(req.cookies.sid); // never reuse an old session
    const token = await sessions.start(result.user, req.get('user-agent'));
    res.cookie('sid', token, { ...cookie, maxAge: SESSION_MS });
    res.json({ user: publicUser(result.user), csrfToken: sessions.csrfFor(token) });
  });

  router.post('/logout', requireAuth(sessions), async (req, res) => {
    await sessions.end(req.cookies.sid);
    res.clearCookie('sid', cookie);
    res.status(204).end();
  });

  return router;
}