import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { syncChats } from '../encryption/chats.js';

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
          await syncChats(userId);
        } while (again);
        onError('');
      } catch (error) {
        onError(`Could not fetch messages: ${error.message}`);
      } finally {
        running = false;
      }
    }

    const socket = io();
    socket.on('connect', sync);
    socket.on('inbox', sync);
    const timer = setInterval(sync, 60000); // in case the live connection drops
    sync();

    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [userId, onError]);
}