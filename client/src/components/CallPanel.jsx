import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { acceptCall, getCall, hangUp, subscribeCall, toggleMute } from '../services/call.js';
import { duration } from '../services/format.js';

const button = 'cursor-pointer rounded-lg border border-line px-4 py-2 font-semibold';

function Timer({ since }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  return <p className="text-muted tabular-nums">{duration(Math.max(0, Math.floor((now - since) / 1000)))}</p>;
}

// Shows the current call on every page and plays the other person's voice.
export default function CallPanel() {
  const { status, name, note, remote, muted, since, route } = useSyncExternalStore(subscribeCall, getCall);
  const audio = useRef(null);

  useEffect(() => {
    if (!audio.current) return;
    audio.current.srcObject = remote;
    if (remote) audio.current.play().catch(() => {});
  }, [remote]);

  // Logging out ends the call and releases the microphone.
  useEffect(() => () => hangUp(), []);

  const title = {
    calling: `Calling ${name}...`,
    ringing: `${name} is calling you`,
    connecting: `Connecting to ${name}...`,
    connected: `In a call with ${name}`,
    ended: note,
  }[status];

  return (
    <>
      <audio ref={audio} autoPlay />
      {status !== 'idle' && (
        <section
          aria-label="Voice call"
          className="fixed top-4 right-4 left-4 z-20 rounded-2xl border border-line bg-panel p-4 shadow-lg md:top-auto md:bottom-4 md:left-auto md:w-80"
        >
          <p role="status" className="font-semibold">{title}</p>
          {status === 'connected' && <Timer since={since} />}
          {status === 'connected' && route && <p className="text-sm text-muted">{route}</p>}
          {status !== 'ended' && (
            <div className="mt-3 flex gap-2">
              {status === 'ringing' && (
                <button type="button" onClick={acceptCall} className={`${button} bg-accent text-panel`}>Accept</button>
              )}
              {status === 'connected' && (
                <button type="button" onClick={toggleMute} aria-pressed={muted} className={button}>
                  {muted ? 'Unmute' : 'Mute'}
                </button>
              )}
              <button type="button" onClick={hangUp} className={button}>
                {status === 'ringing' ? 'Reject' : status === 'calling' ? 'Cancel' : 'End call'}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}