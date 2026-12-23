import { del, get, post } from '../services/api.js';
import { ensureDevice, fingerprint, fromBase64, toBase64, withDevice } from './device.js';

export async function sendTest(userId, username, text, alter) {
  await ensureDevice(userId);
  const recipient = await post('/key-packages/claim', { username });
  if (recipient.devices.length === 0) {
    throw new Error('That user has no keys ready. Ask them to log in once.');
  }

  return withDevice(userId, async (client) => {
    const prints = [];
    for (const device of recipient.devices) {
      const sealed = client.seal(fromBase64(device.keyPackage), text);
      try {
        // The keys must belong to the person and device we asked for.
        if (sealed.recipient_name !== `${recipient.userId}:${device.deviceId}`) {
          throw new Error('The server returned keys for a different device. Nothing was sent.');
        }
        const message = sealed.message;
        if (alter) message[message.length - 1] ^= 1; // for testing rejection
        await post('/test-messages', {
          username,
          deviceId: device.deviceId,
          welcome: toBase64(sealed.welcome),
          message: toBase64(message),
        });
        prints.push(await fingerprint(sealed.recipient_key));
      } finally {
        sealed.free();
      }
    }
    return prints;
  });
}

export async function receiveTests(userId) {
  const { deviceId } = await ensureDevice(userId);
  const { messages } = await get(`/devices/${deviceId}/test-messages`);
  const results = [];

  for (const envelope of messages) {
    const result = await withDevice(userId, async (client) => {
      let opened;
      try {
        opened = client.open(fromBase64(envelope.welcome), fromBase64(envelope.message));
        if (!opened.sender_name.startsWith(`${envelope.fromUserId}:`)) throw new Error('Sender mismatch');
        return {
          ok: true,
          text: opened.text,
          from: envelope.fromUsername,
          fingerprint: await fingerprint(opened.sender_key),
        };
      } catch {
        return { ok: false, from: envelope.fromUsername };
      } finally {
        opened?.free();
      }
    });
    await del(`/test-messages/${envelope.id}`);
    results.push({ id: envelope.id, ...result });
  }

  await ensureDevice(userId); // publish new key packages if running low
  return results;
}