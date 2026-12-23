import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';

export function createApp({ isDbConnected, requestLimit = 300 }) {
  const app = express();

  app.use(helmet()); // secure HTTP headers
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: requestLimit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many requests. Try again later.' },
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/health', healthRouter(isDbConnected));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}