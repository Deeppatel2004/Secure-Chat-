import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDb, isDbConnected } from './config/db.js';
import { loadEnv } from './config/env.js';
import { AuthToken } from './models/AuthToken.js';
import { Session } from './models/Session.js';
import { User } from './models/User.js';
import { createAuthService } from './services/authService.js';
import { createMailer } from './services/mailer.js';
import { createSessionService } from './services/sessionService.js';

async function start() {
  const env = loadEnv();
  await connectDb(env.MONGODB_URI);
  console.log('Database connected');

  // Wait for the unique indexes before accepting sign-ups.
  await Promise.all([User.init(), AuthToken.init(), Session.init()]);

  const service = createAuthService({
    User,
    AuthToken,
    sendVerification: createMailer(env),
    clientOrigin: env.CLIENT_ORIGIN,
  });
  const sessions = createSessionService({ Session, User, csrfSecret: env.CSRF_SECRET });
  const app = createApp({
    isDbConnected,
    auth: {
      service,
      sessions,
      clientOrigin: env.CLIENT_ORIGIN,
      secureCookies: env.NODE_ENV === 'production',
    },
  });
  // 127.0.0.1 keeps the development server private to this computer.
  const server = app.listen(env.PORT, '127.0.0.1', (error) => {
    if (error) throw error;
    console.log(`Server running on http://localhost:${env.PORT}`);
  });

  process.once('SIGINT', () => {
    server.close();
    mongoose.disconnect();
  });
}

start().catch((error) => {
  console.error(`Could not start: ${error.message}`);
  process.exit(1);
});