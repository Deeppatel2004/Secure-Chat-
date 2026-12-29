import { stopSharing } from '../services/call.js';

export default function PrivacyWarning() {
  return (
    <div role="alert" className="mt-2 rounded-lg border-2 border-accent p-2 text-sm font-semibold">
      <p>Screen sharing is active. Information visible on your screen may be captured.</p>
      <button type="button" onClick={stopSharing} className="mt-1 cursor-pointer underline">
        Stop screen sharing
      </button>
    </div>
  );
}