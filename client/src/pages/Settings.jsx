import { useCallback, useEffect, useState } from 'react';
import BlockedUsers from '../components/BlockedUsers.jsx';
import DeviceList from '../components/DeviceList.jsx';
import PrivacyOptions from '../components/PrivacyOptions.jsx';
import { del, get } from '../services/api.js';
import CallPrivacy from '../components/CallPrivacy.jsx';
import ScreenPrivacy from '../components/ScreenPrivacy.jsx';
import { browserName } from '../services/format.js';

export default function Settings() {
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setSessions((await get('/sessions')).sessions);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(path) {
    try {
      await del(path);
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  const button = 'cursor-pointer rounded-lg border border-line px-3 py-2';

  return (
    <div className="w-full">
      <section className="w-full max-w-xl">
        <h1 className="text-2xl font-bold">Settings</h1>
      <h2 className="mt-4 text-xl font-bold">Active sessions</h2>
        <p className="mt-1 text-muted">Places where your account is logged in.</p>
        <p role="alert" className="mt-2">{error}</p>
        {!sessions && !error && <p className="mt-4 text-muted">Loading...</p>}

        <ul className="mt-4 space-y-2">
          {sessions?.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-lg border border-line bg-panel p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate">{browserName(s.userAgent)}</p>
                <p className="text-sm text-muted">
                  {s.current ? 'This browser' : `Last used ${new Date(s.lastUsedAt).toLocaleString()}`}
                </p>
              </div>
              {!s.current && (
                <button type="button" className={button} onClick={() => remove(`/sessions/${s.id}`)}>
                  Log out
                </button>
              )}
            </li>
          ))}
        </ul>

        {sessions?.length > 1 && (
          <button type="button" className={`${button} mt-4`} onClick={() => remove('/sessions')}>
            Log out all other devices
          </button>
        )}
      </section>
      <PrivacyOptions />
      <ScreenPrivacy />
      <CallPrivacy />
      <BlockedUsers />
      <DeviceList />
    </div>
  );
}