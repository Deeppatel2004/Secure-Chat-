import { useEffect } from 'react';
import { purgeExpired, syncChats } from '../encryption/chats.js';
import { syncGroups } from '../encryption/groups.js';
import { totalUnread } from '../encryption/unread.js';
import { notifyNewMessage } from '../services/notifications.js';
import { socket } from '../services/socket.js';

// Fetches new messages when the server says something is waiting.
export function useChatSync(userId, onError) {
  useEffect(() => {
    let running = false;
    let again = false;

    async function sync() {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          await syncGroups(userId);
          const before = await totalUnread(userId);
          await syncChats(userId);
          if ((await totalUnread(userId)) > before) notifyNewMessage();
        } while (again);
        onError('');
      } catch (error) {
        onError(`Could not fetch messages: ${error.message}`);
      } finally {
        running = false;
      }
    }

    socket.on('connect', sync);
    socket.on('inbox', sync);
    socket.connect();
    const timer = setInterval(sync, 60000); // in case the live connection drops
    sync();

    const purge = () => purgeExpired(userId).catch(() => {});
    purge();
    const cleaner = setInterval(purge, 5000);

    return () => {
      clearInterval(timer);
      clearInterval(cleaner);
      socket.off('connect', sync);
      socket.off('inbox', sync);
      socket.disconnect();
    };
  }, [userId, onError]);
}