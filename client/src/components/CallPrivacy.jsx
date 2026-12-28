import { useState } from 'react';
import { hideIp, setHideIp } from '../services/callPrefs.js';

export default function CallPrivacy() {
  const [on, setOn] = useState(hideIp);
  const [error, setError] = useState('');

  function toggle(checked) {
    try {
      setHideIp(checked);
      setOn(checked);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section className="mt-8 w-full max-w-xl">
      <h2 className="text-xl font-bold">Calls</h2>
      <label className="mt-2 flex items-center gap-2">
        <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} />
        Hide my IP address in calls
      </label>
      <p className="mt-1 text-sm text-muted">
        Sends your calls through a TURN relay, so the other person sees the relay&apos;s address and not yours. The
        relay provider and this server can still see your address. Calls may be a little slower. Applies to this
        browser.
      </p>
      <p role="alert" className="text-sm">{error}</p>
    </section>
  );
}