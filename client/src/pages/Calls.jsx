import { useEffect } from 'react';
import { useCallHistory } from '../hooks/useCallHistory.js';
import { post } from '../services/api.js';
import { startCall } from '../services/call.js';
import { duration } from '../services/format.js';

function describe(c) {
  if (c.outcome === 'answered') return `${c.outgoing ? 'Outgoing' : 'Incoming'}, ${duration(c.seconds)}`;
  if (c.outcome === 'declined') return c.outgoing ? 'Declined by them' : 'You declined';
  return c.outgoing ? 'Not answered' : 'Missed call';
}

export default function Calls() {
  const { calls, error } = useCallHistory();

  // Opening this page counts as seeing your missed calls.
  useEffect(() => {
    if (calls?.some((c) => c.unseen)) post('/calls/seen', {}).catch(() => {});
  }, [calls]);

  return (
    <section className="w-full max-w-xl">
      <h1 className="text-2xl font-bold">Calls</h1>
      <p className="mt-1 text-sm text-muted">
        The server saves who called, when and for how long, for 90 days. It never gets the sound.
      </p>
      <p role="alert" className="mt-2 text-sm">{error}</p>
      {calls?.length === 0 && <p className="text-muted">No calls yet.</p>}
      <ul className="mt-2 space-y-2">
        {calls?.map((c) => (
          <li key={c.id} className="flex items-center gap-3 rounded-lg border border-line bg-panel p-3">
            <div className="min-w-0 flex-1">
              <p className={`truncate ${c.unseen ? 'font-bold' : ''}`}>{c.username}</p>
              <p className="text-sm text-muted">
                {c.video ? 'Video' : 'Voice'} · {describe(c)} · {new Date(c.startedAt).toLocaleString()}
              </p>
            </div>
            <button
              type="button"
              onClick={() => startCall(c.peerId, c.username, c.video)}
              className="cursor-pointer rounded-lg border border-line px-3 py-1"
            >
              Call<span className="sr-only"> {c.username}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}