import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { accountRouter } from './routes/account.js';
import { authRouter } from './routes/auth.js';
import { chatRouter } from './routes/chat.js';
import { devicesRouter } from './routes/devices.js';
import { filesRouter } from './routes/files.js';
import { groupsRouter } from './routes/groups.js';
import { healthRouter } from './routes/health.js';
import { privacyRouter } from './routes/privacy.js';
import { profileRouter } from './routes/profile.js';
import { relayRouter } from './routes/relay.js';
import { safetyRouter } from './routes/safety.js';
import { callsRouter } from './routes/calls.js';

export function createApp({ isDbConnected, requestLimit = 2000, auth }) {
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
  app.use(cookieParser());

  app.use('/api/v1/health', healthRouter(isDbConnected));
  if (auth) app.use('/api/v1/auth', authRouter(auth));
  if (auth?.sessions) app.use('/api/v1', accountRouter(auth));

  // First, so that blocked requests stop here.
  if (auth?.safety) app.use('/api/v1', safetyRouter(auth));
  if (auth?.devices) app.use('/api/v1', devicesRouter(auth));

  if (auth?.relay) app.use('/api/v1', relayRouter(auth));
  if (auth?.chat) app.use('/api/v1', chatRouter(auth));
  if (auth?.privacy) app.use('/api/v1', privacyRouter(auth));
  if (auth?.files) app.use('/api/v1', filesRouter(auth));
  if (auth?.groups) app.use('/api/v1', groupsRouter(auth));
  if (auth?.callHistory) app.use('/api/v1', callsRouter(auth));
  if (auth?.profile) app.use('/api/v1', profileRouter(auth));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}