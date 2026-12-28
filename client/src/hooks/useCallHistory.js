import { useEffect, useState } from 'react';
import { get } from '../services/api.js';
import { socket } from '../services/socket.js';

// Loads the call history and reloads it when the server says it changed.
export function useCallHistory() {
  const [calls, setCalls] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let open = true;
    const load = () =>
      get('/calls')
        .then((data) => open && (setCalls(data.calls), setError('')))
        .catch((e) => open && setError(e.message));
    load();
    socket.on('calls', load);
    socket.on('connect', load);
    return () => {
      open = false;
      socket.off('calls', load);
      socket.off('connect', load);
    };
  }, []);

  return { calls, error };
}