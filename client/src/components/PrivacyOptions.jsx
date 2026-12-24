import { useEffect, useState } from 'react';
import { get, post } from '../services/api.js';

const options = [
  ['readReceipts', 'Read status', 'Others see when you read. If off, you do not see theirs either.'],
  ['lastSeen', 'Online and last seen', 'If off, you do not see theirs either.'],
  ['typing', 'Typing indicator', 'Others see when you are typing.'],
];

export default function PrivacyOptions() {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    get('/users/me/privacy').then(setSettings).catch((e) => setError(e.message));
  }, []);

  async function change(key, value) {
    const before = settings;
    setSettings({ ...settings, [key]: value }); // show it at once
    try {
      setSettings(await post('/users/me/privacy', { [key]: value }));
      setError('');
    } catch (e) {
      setSettings(before);
      setError(e.message);
    }
  }

  return (
    <section className="mt-8 w-full max-w-xl">
      <h2 className="text-xl font-bold">Privacy</h2>
      <p role="alert" className="mt-2">{error}</p>
      {!settings && !error && <p className="text-muted">Loading...</p>}
      {settings &&
        options.map(([key, label, help]) => (
          <label key={key} className="mt-2 flex items-start gap-3 rounded-lg border border-line bg-panel p-3">
            <input type="checkbox" className="mt-1" checked={settings[key]} onChange={(e) => change(key, e.target.checked)} />
            <span>
              <span className="font-semibold">{label}</span>
              <span className="block text-sm text-muted">{help}</span>
            </span>
          </label>
        ))}
    </section>
  );
}