import { useState } from 'react';
import { usePrivacy } from '../privacy/PrivacyProvider.jsx';

export default function ScreenPrivacy() {
  const { settings, change } = usePrivacy();
  const [error, setError] = useState('');

  function toggle(checked) {
    try {
      change({ hideWhenInactive: checked });
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section className="mt-8 w-full max-w-xl">
      <h2 className="text-xl font-bold">Screen privacy</h2>
      <label className="mt-2 flex items-center gap-2">
        <input type="checkbox" checked={settings.hideWhenInactive} onChange={(e) => toggle(e.target.checked)} />
        Hide my chats when the app is inactive
      </label>
      <p className="mt-1 text-sm text-muted">
        Covers the screen when you switch tabs, minimize or click into another program. It cannot block or detect
        screenshots or screen recording. Applies to this browser.
      </p>
      <p role="alert" className="text-sm">{error}</p>
    </section>
  );
}