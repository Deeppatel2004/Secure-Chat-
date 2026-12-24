import { get, post } from '../services/api.js';
import { forgetDevice, loadDevice, saveDevice } from './keyStore.js';
import { loadCrypto } from './wasm.js';

export const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// Worked out here in the browser, so it does not rely on the server's word.
export async function fingerprint(publicKey) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', publicKey));
  const hex = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{4}/g).join(' ');
}

// The lock stops two open tabs from changing the keys at the same time.
export const locked = (userId, task) => navigator.locks.request(`device-${userId}`, task);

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
    return { deviceId, fingerprint: await fingerprint(client.public_key()) };
  } finally {
    client.free();
  }
}

export const ensureDevice = (userId) => locked(userId, () => setUp(userId));

// Loads the keys, runs one action, then saves any changes to the keys.
export const withDevice = (userId, action) =>
  locked(userId, async () => {
    const { Client } = await loadCrypto();
    const saved = await loadDevice(userId);
    if (!saved) throw new Error('This browser has no keys yet. Refresh the page.');
    const client = Client.restore(saved.state);
    try {
      return await action(client, saved.deviceId);
    } finally {
      await saveDevice(userId, saved.deviceId, client.export_state());
      client.free();
    }
  });