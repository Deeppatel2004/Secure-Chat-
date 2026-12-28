import { useEffect, useRef } from 'react';

// A <video> showing a live stream. Always muted: the sound has its own player.
export default function CallVideo({ stream, videoRef, ...props }) {
  const own = useRef(null);
  const ref = videoRef ?? own;

  useEffect(() => {
    if (!ref.current) return;
    ref.current.srcObject = stream;
    if (stream) ref.current.play().catch(() => {});
  }, [ref, stream]);

  return <video ref={ref} autoPlay playsInline muted {...props} />;
}