import { useEffect, useState } from 'react';
import { post } from '../services/api.js';
import { socket } from '../services/socket.js';

const when = (date) => new Date(date).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

// A line such as "typing...", "online" or "last seen ..." for the open chat.
export function usePeerStatus(chat) {
  const [presence, setPresence] = useState(null);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const check = () =>
      post('/chat/presence', { username: chat.username })
        .then(setPresence)
        .catch(() => setPresence(null));
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, [chat.username]);

  useEffect(() => {
    let timer;
    const show = (from) => {
      if (from !== chat.peerId) return;
      setTyping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 3000);
    };
    socket.on('typing', show);
    return () => {
      socket.off('typing', show);
      clearTimeout(timer);
    };
  }, [chat.peerId]);

  // A new message from them means they stopped typing.
  useEffect(() => setTyping(false), [chat.messages.length]);

  if (typing) return 'typing...';
  if (presence?.online) return 'online';
  return presence?.lastSeen ? `last seen ${when(presence.lastSeen)}` : '';
}