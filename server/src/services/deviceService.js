import { createHash } from 'node:crypto';

const MAX_DEVICES = 10;
const MAX_PACKAGES = 50;

export function createDeviceService({ Device, KeyPackage }) {
  // Every lookup includes the user's own id, so nobody can touch another's devices.
  async function register(userId, { deviceId, publicKey }) {
    const existing = await Device.findOne({ userId, deviceId });
    if (existing?.revokedAt) return 'revoked';
    if (existing) return existing.publicKey === publicKey ? 'ok' : 'conflict';

    const active = (await Device.find({ userId })).filter((d) => !d.revokedAt);
    if (active.length >= MAX_DEVICES) return 'full';

    const fingerprint = createHash('sha256').update(Buffer.from(publicKey, 'base64')).digest('hex');
    await Device.create({ userId, deviceId, publicKey, fingerprint });
    return 'ok';
  }

  async function list(userId) {
    const devices = (await Device.find({ userId })).filter((d) => !d.revokedAt);
    return Promise.all(
      devices.map(async (d) => ({
        deviceId: d.deviceId,
        fingerprint: d.fingerprint,
        createdAt: d.createdAt,
        keyPackages: (await KeyPackage.find({ userId, deviceId: d.deviceId })).length,
      })),
    );
  }

  async function addKeyPackages(userId, deviceId, packages) {
    const device = await Device.findOne({ userId, deviceId });
    if (!device || device.revokedAt) return 'missing';
    const count = (await KeyPackage.find({ userId, deviceId })).length;
    if (count + packages.length > MAX_PACKAGES) return 'full';

    for (const data of packages) await KeyPackage.create({ userId, deviceId, data });
    return 'ok';
  }

  async function revoke(userId, deviceId) {
    const device = await Device.findOne({ userId, deviceId });
    if (!device || device.revokedAt) return false;
    device.revokedAt = new Date();
    await device.save();
    await KeyPackage.deleteMany({ userId, deviceId });
    return true;
  }

  return { register, list, addKeyPackages, revoke };
}