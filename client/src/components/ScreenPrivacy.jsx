import { useState } from 'react';
import { usePrivacy } from '../privacy/PrivacyProvider.jsx';

const options = [
  ['hideWhenInactive', 'Hide my chats when the app is inactive', 'Covers the screen when you switch tabs, minimize or click into another program.'],
  ['blurImages', 'Blur images', 'Pictures in chats stay blurred until you choose to see them.'],
  ['hidePreviews', 'Hide message previews', 'The chat list does not show what messages say.'],
];

export default function ScreenPrivacy() {
  const { settings, active, change } = usePrivacy();
  const [error, setError] = useState('');

  function toggle(key, checked) {
    try {
      change({ [key]: checked });
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }

  const row = (key, label, help, checked, disabled) => (
    <label key={key} className="mt-2 flex items-start gap-3 rounded-lg border border-line bg-panel p-3">
      <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => toggle(key, e.target.checked)} />
      <span>
        <span className="font-semibold">{label}</span>
        <span className="block text-sm text-muted">{help}</span>
      </span>
    </label>
  );

  return (
    <section className="mt-8 w-full max-w-xl">
      <h2 className="text-xl font-bold">Screen privacy</h2>
      {row('privacyMode', 'Privacy mode', 'Turns on all three protections below.', settings.privacyMode, false)}
      {options.map(([key, label, help]) => row(key, label, help, active[key], settings.privacyMode))}
      <p className="mt-2 text-sm text-muted">
        These apply to this browser. They cannot block or detect screenshots or screen recording.
      </p>
      <p role="alert" className="text-sm">{error}</p>
    </section>
  );
}