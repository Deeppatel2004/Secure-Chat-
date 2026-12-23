import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDb, isDbConnected } from './config/db.js';
import { loadEnv } from './config/env.js';
import { AuthToken } from './models/AuthToken.js';
import { EncryptionKeyMetadata } from './models/EncryptionKeyMetadata.js';
import { Envelope } from './models/Envelope.js';
import { KeyPackage } from './models/KeyPackage.js';
import { Session } from './models/Session.js';
import { User } from './models/User.js';
import { createAuthService } from './services/authService.js';
import { createDeviceService } from './services/deviceService.js';
import { createMailer } from './services/mailer.js';
import { createRelayService } from './services/relayService.js';
import { createSessionService } from './services/sessionService.js';

async function start() {
  const env = loadEnv();
  await connectDb(env.MONGODB_URI);
  console.log('Database connected');

  // Wait for the unique indexes before accepting sign-ups.
  const models = [User, AuthToken, Session, EncryptionKeyMetadata, KeyPackage, Envelope];
  await Promise.all(models.map((model) => model.init()));

  const service = createAuthService({
    User,
    AuthToken,
    sendVerification: createMailer(env),
    clientOrigin: env.CLIENT_ORIGIN,
  });
  const sessions = createSessionService({ Session, User, csrfSecret: env.CSRF_SECRET });
  const devices = createDeviceService({ Device: EncryptionKeyMetadata, KeyPackage });
  const relay = createRelayService({ User, Device: EncryptionKeyMetadata, KeyPackage, Envelope });
  const app = createApp({
    isDbConnected,
    auth: {
      service,
      sessions,
      devices,
      relay,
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