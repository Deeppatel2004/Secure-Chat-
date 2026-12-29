import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  acceptCall, getCall, hangUp, shareScreen, stopSharing, subscribeCall, toggleCamera, toggleMute,
} from '../services/call.js';
import { duration } from '../services/format.js';
import CallVideo from './CallVideo.jsx';

const button = 'cursor-pointer rounded-lg border border-line px-3 py-2 font-semibold';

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
  const call = useSyncExternalStore(subscribeCall, getCall);
  const { status, name, note, remote, muted, since, route, video, local, camera, peerCamera, warning } = call;
  const { sharing, peerSharing, quality } = call;
  const peerPicture = peerCamera || peerSharing;
  const audio = useRef(null);
  const panel = useRef(null);
  const bigVideo = useRef(null);
  const connected = status === 'connected';

  useEffect(() => {
    if (!audio.current) return;
    audio.current.srcObject = remote;
    if (remote) audio.current.play().catch(() => {});
  }, [remote]);

  // Logging out ends the call and releases the microphone and camera.
  useEffect(() => () => hangUp(), []);

  // Leave fullscreen and picture-in-picture when the call is over.
  useEffect(() => {
    if (status !== 'ended' && status !== 'idle') return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
  }, [status]);

  const kind = video ? 'video ' : '';
  const title = {
    calling: `${video ? 'Video calling' : 'Calling'} ${name}...`,
    ringing: `${name} is ${kind}calling you`,
    connecting: `Connecting to ${name}...`,
    connected: `In a ${kind}call with ${name}`,
    ended: note,
  }[status];

  const fullscreen = () =>
    document.fullscreenElement ? document.exitFullscreen() : panel.current.requestFullscreen().catch(() => {});
  const popOut = () => bigVideo.current?.requestPictureInPicture().catch(() => {});

  return (
    <>
      <audio ref={audio} autoPlay />
      {status !== 'idle' && (
        <section
          ref={panel}
          aria-label="Call"
          className={`fixed top-4 right-4 left-4 z-20 flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto rounded-2xl border border-line bg-panel p-4 shadow-lg md:top-auto md:bottom-4 md:left-auto ${video ? 'md:w-[32rem]' : 'md:w-80'}`}
        >
          <p role="status" className="font-semibold">{title}</p>
          {connected && <Timer since={since} />}
          {connected && route && <p className="text-sm text-muted">{route}</p>}
          {connected && quality && <p className="text-sm text-muted">Connection: {quality}</p>}
          {sharing && status !== 'ended' && (
            <p role="alert" className="mt-2 rounded-lg border-2 border-accent p-2 text-sm font-semibold">
              Screen sharing is active. Information visible on your screen may be captured.
            </p>
          )}
          {peerSharing && connected && <p className="text-sm">{name} is sharing their screen.</p>}
          {warning && status !== 'ended' && <p className="text-sm">{warning}</p>}

          {video && status !== 'ended' && status !== 'ringing' && (
            <div className="relative mt-2 flex min-h-48 flex-1 items-center justify-center overflow-hidden rounded-lg bg-black">
              {connected && (
                <CallVideo
                  videoRef={bigVideo}
                  stream={remote}
                  aria-label={`Video of ${name}`}
                  className={`h-full max-h-[70dvh] w-full object-contain ${peerPicture ? '' : 'invisible'}`}
                />
              )}
              {connected && !peerPicture && <p className="absolute text-sm text-white">{name}&apos;s camera is off</p>}
              {local && (
                <CallVideo
                  stream={local}
                  aria-label="Your camera"
                  className="absolute right-2 bottom-2 w-28 -scale-x-100 rounded-lg border border-white/50"
                />
              )}
            </div>
          )}

          {status !== 'ended' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {status === 'ringing' && (
                <button type="button" onClick={() => acceptCall()} className={`${button} bg-accent text-panel`}>Accept</button>
              )}
              {status === 'ringing' && video && (
                <button type="button" onClick={() => acceptCall({ useCamera: false })} className={button}>
                  Answer without camera
                </button>
              )}
              {connected && (
                <button type="button" onClick={toggleMute} aria-pressed={muted} className={button}>
                  {muted ? 'Unmute' : 'Mute'}
                </button>
              )}
              {connected && video && (
                <>
                  {!sharing && (
                    <button type="button" onClick={toggleCamera} className={button}>
                      {camera ? 'Camera off' : 'Camera on'}
                    </button>
                  )}
                  {navigator.mediaDevices.getDisplayMedia && (
                    <button type="button" onClick={sharing ? stopSharing : shareScreen} className={button}>
                      {sharing ? 'Stop sharing' : 'Share screen'}
                    </button>
                  )}
                  <button type="button" onClick={fullscreen} className={button}>Fullscreen</button>
                  {document.pictureInPictureEnabled && (
                    <button type="button" onClick={popOut} className={button}>Small window</button>
                  )}
                </>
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