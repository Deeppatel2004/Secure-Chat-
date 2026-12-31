import { parse } from 'cookie';
import { Server } from 'socket.io';
import { createCalls } from './calls.js';

// Sends small signals only ("something is waiting", "is typing", call setup).
// Never message contents or audio.
export function createRealtime(server, { sessions, clientOrigin, privacy, canCall, record }) {
  const io = new Server(server, {
    serveClient: false,
    maxHttpBufferSize: 30_000, // video call setup messages can be long
    // Refuse connections started by other websites.
    allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === clientOrigin),
  });

  const room = (userId) => `user:${userId}`;
  const isOnline = (userId) => Boolean(io.sockets.adapter.rooms.get(room(userId))?.size);
  const login = (socket) => sessions.find(parse(socket.request.headers.cookie ?? '').sid);
  const calls = createCalls({
    isOnline,
    canCall,
    record,
    emit: (to, event, payload, except) => {
      const target = io.to(to);
      (except ? target.except(except) : target).emit(event, payload);
    },
  });

  io.use(async (socket, next) => {
    try {
      const found = await login(socket);
      if (!found) return next(new Error('Not logged in'));
      socket.data.userId = String(found.user._id);
      socket.data.username = found.user.username;
      socket.data.expiresAt = found.session.expiresAt;
      socket.join(room(socket.data.userId));
      next();
    } catch {
      next(new Error('Connection failed'));
    }
  });

  io.on('connection', (socket) => {
    const { userId, username } = socket.data;
    const me = { userId, username, socketId: socket.id };
    let lastTyping = 0;
    let lastCall = 0;
    // The live connection must not outlast the login.
    const expiry = setTimeout(() => socket.disconnect(), socket.data.expiresAt - Date.now());

    socket.on('typing', async (to) => {
      if (typeof to !== 'string' || to.length > 40 || Date.now() - lastTyping < 1500) return;
      lastTyping = Date.now();
      try {
        if (!(await login(socket))) return socket.disconnect(); // session ended
        if (await privacy.canSendTyping(userId, to)) io.to(room(to)).emit('typing', userId);
      } catch (error) {
        console.error('Typing signal failed:', error.message);
      }
    });

    // Starting or answering a call checks the login again, then replies.
    const handle = (event, task) =>
      socket.on(event, async (value, reply) => {
        if (typeof reply !== 'function') return;
        try {
          if (!(await login(socket))) return socket.disconnect();
          reply(await task(value));
        } catch (error) {
          console.error('Call failed:', error.message);
          reply({ error: 'failed' });
        }
      });

    handle('call:start', (value) => {
      if (Date.now() - lastCall < 2000) return { error: 'too-fast' };
      lastCall = Date.now();
      return calls.start(me, value?.to ?? value, value?.video === true);
    });
    handle('call:accept', (callId) => calls.accept(me, callId));
    socket.on('call:signal', (message) => calls.signal(me, message?.callId, message));
    socket.on('call:end', (callId) => calls.end(me, callId));

    socket.on('disconnect', () => {
      clearTimeout(expiry);
      calls.disconnect(me);
      if (!isOnline(userId)) {
        privacy.seen(userId).catch((error) => console.error('Could not save last seen:', error.message));
      }
    });
  });

  // Called when a login is ended: closes the connections that used it.
  async function recheck(userId) {
    for (const id of [...(io.sockets.adapter.rooms.get(room(userId)) ?? [])]) {
      const socket = io.sockets.sockets.get(id);
      if (socket && !(await login(socket))) socket.disconnect();
    }
  }

  return {
    recheck,
    notify: (userId) => io.to(room(userId)).emit('inbox'),
    callsChanged: (userId) => io.to(room(userId)).emit('calls'),
    isOnline,
    close: () => io.close(),
  };
}