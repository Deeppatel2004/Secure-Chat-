import { z } from 'zod';

const base64 = z.base64().min(1).max(4000);

export const deviceSchema = z.strictObject({
  deviceId: z.uuid(),
  publicKey: base64.max(100),
});

export const keyPackagesSchema = z.strictObject({
  keyPackages: z.array(base64).min(1).max(20),
});