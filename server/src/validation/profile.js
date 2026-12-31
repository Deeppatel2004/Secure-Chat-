import { z } from 'zod';

export const pictureSchema = z.strictObject({
  // Only a small JPEG made by the app. An empty string removes the picture.
  picture: z.string().max(40000).regex(/^(data:image\/jpeg;base64,[A-Za-z0-9+/=]+)?$/),
});

export const passwordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
});

export const usernameSchema = z.string().regex(/^[a-z0-9_]{3,30}$/);