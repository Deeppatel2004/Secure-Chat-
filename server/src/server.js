import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDb, isDbConnected } from './config/db.js';
import { loadEnv } from './config/env.js';
import { Attachment } from './models/Attachment.js';
import { AuthToken } from './models/AuthToken.js';
import { CallLog } from './models/CallLog.js';
import { Block } from './models/Block.js';
import { ChatItem } from './models/ChatItem.js';
import { Contact } from './models/Contact.js';
import { EncryptionKeyMetadata } from './models/EncryptionKeyMetadata.js';
import { Group } from './models/Group.js';
import { KeyPackage } from './models/KeyPackage.js';
import { PrivacySettings } from './models/PrivacySettings.js';
import { Report } from './models/Report.js';
import { Session } from './models/Session.js';
import { User } from './models/User.js';
import { createRealtime } from './realtime/socket.js';
import { createAuthService } from './services/authService.js';
import { createCallService } from './services/callService.js';
import { createChatService } from './services/chatService.js';
import { createDeviceService } from './services/deviceService.js';
import { createFileService } from './services/fileService.js';
import { createGroupService } from './services/groupService.js';
import { createMailer } from './services/mailer.js';
import { createPrivacyService } from './services/privacyService.js';
import { createProfileService } from './services/profileService.js';
import { createSafetyService } from './services/safetyService.js';
import { createSessionService } from './services/sessionService.js';
import { createIceService } from './services/iceService.js';

async function start() {
  const env = loadEnv();
  await connectDb(env.MONGODB_URI);
  console.log('Database connected');

  // Wait for the unique indexes before accepting sign-ups.
  const models = [User, AuthToken, Session, EncryptionKeyMetadata, KeyPackage, ChatItem, PrivacySettings, Contact, Attachment, Block, Report, Group, CallLog];
  await Promise.all(models.map((model) => model.init()));

  const service = createAuthService({
    User,
    AuthToken,
    sendVerification: createMailer(env),
    clientOrigin: env.CLIENT_ORIGIN,
  });
  let realtime;
  const sessions = createSessionService({
    Session,
    User,
    csrfSecret: env.CSRF_SECRET,
    onEnded: (userId) => realtime?.recheck(userId).catch((error) => console.error('Could not close connections:', error.message)),
  });
  const devices = createDeviceService({ Device: EncryptionKeyMetadata, KeyPackage });
  const files = createFileService({ User, Attachment, Group });
  const notify = (userId) => realtime?.notify(userId);
  const safety = createSafetyService({ User, Block, Report });
  const basePrivacy = createPrivacyService({
    User,
    Device: EncryptionKeyMetadata,
    PrivacySettings,
    Contact,
    ChatItem,
    notify,
  });
  // Typing signals do not pass through the web routes, so block them here.
  const privacy = {
    ...basePrivacy,
    canSendTyping: async (from, to) =>
      !(await safety.isBlocked(from, to)) && basePrivacy.canSendTyping(from, to),
  };
  const chat = privacy.withContacts(
    createChatService({ User, Device: EncryptionKeyMetadata, KeyPackage, ChatItem, notify }),
  );
  const groups = createGroupService({
    User,
    Device: EncryptionKeyMetadata,
    KeyPackage,
    Group,
    queue: chat.queue,
    isBlocked: safety.isBlocked,
    notify,
  });
  const callHistory = createCallService({ CallLog, User, changed: (userId) => realtime?.callsChanged(userId) });
  const profile = createProfileService({ User, Contact, AuthToken, sessions, isBlocked: safety.isBlocked });
  const production = env.NODE_ENV === 'production';
  const app = createApp({
    isDbConnected,
    trustProxy: env.TRUST_PROXY,
    // Online, this server also serves the website. While developing, Vite does.
    staticDir: production ? fileURLToPath(new URL('../../client/dist', import.meta.url)) : undefined,
    auth: {
      service,
      sessions,
      devices,
      chat,
      privacy,
      files,
      safety,
      groups,
      callHistory,
      profile,
      ice: createIceService({ env }),
      isOnline: (userId) => realtime?.isOnline(userId) ?? false,
      clientOrigin: env.CLIENT_ORIGIN,
      secureCookies: production,
    },
  });
  const server = createServer(app);
  // You can call someone who has messaged you, unless either of you blocked the other.
  const canCall = async (from, to) =>
    !(await safety.isBlocked(from, to)) && Boolean(await Contact.findOne({ ownerId: to, contactId: from }));
  realtime = createRealtime(server, { sessions, privacy, canCall, record: callHistory.record, clientOrigin: env.CLIENT_ORIGIN });
  server.on('error', (error) => {
    console.error(`Could not start: ${error.message}`);
    process.exit(1);
  });
  // 127.0.0.1 keeps the development server private to this computer.
  // Online, the host's proxy must be able to reach it.
  server.listen(env.PORT, production ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`Server running on port ${env.PORT}`);
  });

  // SIGINT is Ctrl+C. Hosts send SIGTERM before a restart.
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      realtime.close(); // also closes the web server
      mongoose.disconnect();
    });
  }
}

start().catch((error) => {
  console.error(`Could not start: ${error.message}`);
  process.exit(1);
});