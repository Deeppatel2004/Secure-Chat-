import { z } from 'zod';

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/);
const deviceIds = z.array(z.uuid()).min(1).max(50);

export const createGroupSchema = z.strictObject({
  name: z.string().trim().min(1).max(50),
  usernames: z.array(username).min(1).max(9),
});
const who = z.enum(['everyone', 'admins']);
export const detailsSchema = z.strictObject({
  name: z.string().trim().min(1).max(50),
  description: z.string().trim().max(300),
  // Only a small JPEG made by the app. An empty string removes the picture.
  picture: z.string().max(40000).regex(/^(data:image\/jpeg;base64,[A-Za-z0-9+/=]+)?$/).optional(),
});
export const permissionsSchema = z.strictObject({ whoCanSend: who, whoCanEdit: who });
export const memberSchema = z.strictObject({ username });
export const adminSchema = z.strictObject({ userId: z.string().regex(/^[a-f0-9]{1,24}$/) });
export const groupClaimSchema = z.strictObject({ deviceIds });

// There is no field for readable text, and extra fields are refused.
export const groupMessageSchema = z.strictObject({
  deviceIds,
  fromDeviceId: z.uuid(),
  clientId: z.uuid(),
  groupId: z.string().regex(/^[A-Za-z0-9+/=]{1,100}$/),
  welcome: z.base64().max(60000).optional(),
  message: z.base64().min(1).max(20000),
});