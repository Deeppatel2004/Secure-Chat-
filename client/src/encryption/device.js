import { get, post } from '../services/api.js';
import { forgetDevice, loadDevice, saveDevice } from './keyStore.js';
import { loadCrypto } from './wasm.js';

const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));

async function setUp(userId, mayReplace = true) {
  const { Client } = await loadCrypto();
  const saved = await loadDevice(userId);
  const deviceId = saved?.deviceId ?? crypto.randomUUID();
  const client = saved ? Client.restore(saved.state) : Client.create(`${userId}:${deviceId}`);

  try {
    if (!saved) await saveDevice(userId, deviceId, client.export_state());

    try {
      await post('/devices', { deviceId, publicKey: toBase64(client.public_key()) });
    } catch (error) {
      // 410: this device was removed in Settings, so start again with new keys.
      if (error.status !== 410 || !mayReplace) throw error;
      await forgetDevice(userId);
      return setUp(userId, false);
    }

    const { devices } = await get('/devices');
    const count = devices.find((d) => d.deviceId === deviceId)?.keyPackages ?? 0;
    if (count < 5) {
      const keyPackages = Array.from({ length: 10 - count }, () => toBase64(client.new_key_package()));
      // Save the private halves first, then publish the public halves.
      await saveDevice(userId, deviceId, client.export_state());
      await post(`/devices/${deviceId}/key-packages`, { keyPackages });
    }
    return { deviceId };
  } finally {
    client.free();
  }
}

// The lock stops two open tabs from creating keys at the same time.
export const ensureDevice = (userId) => navigator.locks.request(`device-${userId}`, () => setUp(userId));