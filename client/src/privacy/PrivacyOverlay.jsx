import { useEffect, useRef, useSyncExternalStore } from 'react';
import { acceptCall, getCall, hangUp, subscribeCall, toggleMute } from '../services/call.js';
import PrivacyWarning from './PrivacyWarning.jsx';

const button = 'cursor-pointer rounded-lg border border-line px-4 py-2 font-semibold';

// Call buttons that stay usable on the cover. No names or pictures are shown.
function CoveredCall() {
  const { status, video, muted, sharing } = useSyncExternalStore(subscribeCall, getCall);
  if (status === 'idle' || status === 'ended') return null;
  const ringing = status === 'ringing';

  return (
    <section aria-label="Current call" className="w-full max-w-sm rounded-2xl border border-line bg-panel p-4">
      <p className="font-semibold">{ringing ? `Incoming ${video ? 'video ' : ''}call` : 'Call in progress'}</p>
      {sharing && <PrivacyWarning />}
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {ringing && (
          // Never turns the camera on while the screen is covered.
          <button type="button" onClick={() => acceptCall({ useCamera: false })} className={button}>
            {video ? 'Answer without camera' : 'Accept'}
          </button>
        )}
        {status === 'connected' && (
          <button type="button" onClick={toggleMute} aria-pressed={muted} className={button}>
            {muted ? 'Unmute' : 'Mute'}
          </button>
        )}
        <button type="button" onClick={hangUp} className={button}>
          {ringing ? 'Reject' : 'End call'}
        </button>
      </div>
    </section>
  );
}

// A modal dialog sits above everything, including other dialogs.
export default function PrivacyOverlay({ onShow }) {
  const dialog = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="privacy-message"
      onCancel={(event) => event.preventDefault()}
      onClose={() => dialog.current?.isConnected && !dialog.current.open && dialog.current.showModal()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-bg p-6 text-text"
    >
      <div className="flex min-h-full flex-col items-center justify-center gap-4 text-center">
        <p id="privacy-message" className="max-w-sm text-lg font-semibold">
          Your private conversation was hidden because the application became inactive.
        </p>
        <button type="button" onClick={onShow} className={`${button} bg-accent text-panel`}>
          Show my chats
        </button>
        <CoveredCall />
      </div>
    </dialog>
  );
}