import { useEffect, useState } from 'react';
import { del, get } from '../services/api.js';

export default function BlockedUsers() {
  const [blocked, setBlocked] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    get('/blocks').then((data) => setBlocked(data.blocked)).catch((e) => setError(e.message));
  }, []);

  async function unblock(username) {
    try {
      await del(`/blocks/${username}`);
      setBlocked((list) => list.filter((name) => name !== username));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section className="mt-8 w-full max-w-xl">
      <h2 className="text-xl font-bold">Blocked users</h2>
      <p role="alert" className="mt-2">{error}</p>
      {!blocked && !error && <p className="text-muted">Loading...</p>}
      {blocked?.length === 0 && <p className="text-muted">You have not blocked anyone.</p>}
      <ul className="space-y-2">
        {blocked?.map((username) => (
          <li key={username} className="flex items-center gap-3 rounded-lg border border-line bg-panel p-3">
            <span className="flex-1">{username}</span>
            <button type="button" onClick={() => unblock(username)} className="cursor-pointer rounded-lg border border-line px-3 py-1">
              Unblock
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}