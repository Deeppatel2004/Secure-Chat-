import { z } from 'zod';

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/);
const deviceIds = z.array(z.uuid()).min(1).max(20);

export const lookupSchema = z.strictObject({ username });
export const claimSchema = z.strictObject({ username, deviceIds });

// There is no field for readable text, and extra fields are refused.
export const messageSchema = z.strictObject({
  username,
  deviceIds,
  fromDeviceId: z.uuid(),
  clientId: z.uuid(),
  groupId: z.string().regex(/^[A-Za-z0-9+/=]{1,100}$/),
  welcome: z.base64().max(60000).optional(),
  message: z.base64().min(1).max(20000),
});

export const ackSchema = z.strictObject({ ids: z.array(z.string().max(40)).max(100) });