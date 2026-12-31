import { Router } from 'express';

export function healthRouter(isDbConnected) {
  const router = Router();

  router.get('/', (req, res) => {
    const up = isDbConnected();
    res.status(up ? 200 : 503).json({
      status: up ? 'ok' : 'unavailable',
      database: up ? 'connected' : 'disconnected',
    });
  });

  // Shows you your own address, to check the proxy setting after going online.
  router.get('/ip', (req, res) => res.json({ ip: req.ip }));

  return router;
}