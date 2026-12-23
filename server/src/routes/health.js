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

  return router;
}