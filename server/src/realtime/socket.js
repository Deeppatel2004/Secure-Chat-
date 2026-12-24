import { parse } from 'cookie';
import { Server } from 'socket.io';

// Sends small signals only ("something is waiting", "is typing"). Never message contents.
export function createRealtime(server, { sessions, clientOrigin, privacy }) {
  const io = new Server(server, {
    serveClient: false,
    maxHttpBufferSize: 1000,
    // Refuse connections started by other websites.
    allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === clientOrigin),
  });

  const room = (userId) => `user:${userId}`;
  const isOnline = (userId) => Boolean(io.sockets.adapter.rooms.get(room(userId))?.size);
  const login = (socket) => sessions.find(parse(socket.request.headers.cookie ?? '').sid);

  io.use(async (socket, next) => {
    try {
      const found = await login(socket);
      if (!found) return next(new Error('Not logged in'));
      socket.data.userId = String(found.user._id);
      socket.join(room(socket.data.userId));
      next();
    } catch {
      next(new Error('Connection failed'));
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data;
    let lastTyping = 0;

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

    socket.on('disconnect', () => {
      if (!isOnline(userId)) {
        privacy.seen(userId).catch((error) => console.error('Could not save last seen:', error.message));
      }
    });
  });

  return {
    notify: (userId) => io.to(room(userId)).emit('inbox'),
    isOnline,
    close: () => io.close(),
  };
}