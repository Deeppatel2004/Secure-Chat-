import { z } from 'zod';

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/);
const base64 = z.base64().min(1).max(20000);

export const claimSchema = z.strictObject({ username });

// There is no field for readable text, and extra fields are refused.
export const envelopeSchema = z.strictObject({
  username,
  deviceId: z.uuid(),
  welcome: base64,
  message: base64,
});