import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { ensureDevice } from '../encryption/device.js';
import { del, get } from '../services/api.js';

export default function DeviceList() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const own = await ensureDevice(user.id);
      const { devices } = await get('/devices');
      setData({ deviceId: own.deviceId, fingerprint: own.fingerprint, devices });
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [user.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(deviceId) {
    try {
      await del(`/devices/${deviceId}`);
      setData((d) => ({ ...d, devices: d.devices.filter((x) => x.deviceId !== deviceId) }));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section className="mt-8 w-full max-w-xl">
      <h2 className="text-xl font-bold">Your encryption devices</h2>
      <p className="mt-1 text-muted">Each browser has its own keys. Chats are not built yet.</p>
      <p role="alert" className="mt-2">{error}</p>
      {!data && !error && <p className="mt-4 text-muted">Preparing keys...</p>}

      <ul className="mt-4 space-y-2">
        {data?.devices.map((d) => (
          <li key={d.deviceId} className="flex items-center gap-3 rounded-lg border border-line bg-panel p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{d.deviceId === data.deviceId ? 'This browser' : 'Another browser'}</p>
              <p className="font-mono text-sm break-all text-muted">
                Fingerprint:{' '}
                {d.deviceId === data.deviceId ? data.fingerprint : d.fingerprint.slice(0, 32).match(/.{4}/g).join(' ')}
              </p>
            </div>
            {d.deviceId !== data.deviceId && (
              <button type="button" className="cursor-pointer rounded-lg border border-line px-3 py-2" onClick={() => remove(d.deviceId)}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}