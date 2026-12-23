import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(12).max(128);

export const registerSchema = z.strictObject({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),
  email,
  password,
});

export const verifySchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password,
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});

export const forgotSchema = z.strictObject({ email });

export const resetSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password,
});