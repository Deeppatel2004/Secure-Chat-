import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  CSRF_SECRET: z.string().min(32, 'needs at least 32 characters'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  // Optional: fill in ONE pair to use a STUN/TURN provider for calls.
  CLOUDFLARE_TURN_KEY_ID: z.string().optional(),
  CLOUDFLARE_TURN_API_TOKEN: z.string().optional(),
  METERED_APP_NAME: z.string().regex(/^[a-z0-9-]*$/i, 'only the name, without .metered.live').optional(),
  METERED_API_KEY: z.string().optional(),
});

export function loadEnv(source = process.env) {
  const result = schema.safeParse(source);
  if (!result.success) {
    // Name the bad settings, but never print their values: they hold passwords.
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Check your .env file. ${problems.join('; ')}`);
  }
  return result.data;
}