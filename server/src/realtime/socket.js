import { parse } from 'cookie';
import { Server } from 'socket.io';

// Only tells a logged-in browser "something is waiting". No content goes through here.
export function createRealtime(server, { sessions, clientOrigin }) {
  const io = new Server(server, {
    serveClient: false,
    maxHttpBufferSize: 1000,
    // Refuse connections started by other websites.
    allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === clientOrigin),
  });

  io.use(async (socket, next) => {
    try {
      const found = await sessions.find(parse(socket.request.headers.cookie ?? '').sid);
      if (!found) return next(new Error('Not logged in'));
      socket.join(`user:${found.user._id}`);
      next();
    } catch {
      next(new Error('Connection failed'));
    }
  });

  return {
    notify: (userId) => io.to(`user:${userId}`).emit('inbox'),
    close: () => io.close(),
  };
}