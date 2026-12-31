import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
    CSRF_SECRET: z.string().min(32, 'needs at least 32 characters'),
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    // Email sending (Brevo). Without these, links are printed while developing.
    BREVO_API_KEY: z.string().optional(),
    MAIL_FROM: z.email().optional(),
    // Optional: fill in ONE pair to use a STUN/TURN provider for calls.
    CLOUDFLARE_TURN_KEY_ID: z.string().optional(),
    CLOUDFLARE_TURN_API_TOKEN: z.string().optional(),
    METERED_APP_NAME: z.string().regex(/^[a-z0-9-]*$/i, 'only the name, without .metered.live').optional(),
    METERED_API_KEY: z.string().optional(),
  })
  // Stricter rules once the app is online.
  .superRefine((env, context) => {
    if (env.NODE_ENV !== 'production') return;
    const need = (name, message) => context.addIssue({ code: 'custom', path: [name], message });
    if (!env.CLIENT_ORIGIN.startsWith('https://')) need('CLIENT_ORIGIN', 'must start with https://');
    if (!env.BREVO_API_KEY) need('BREVO_API_KEY', 'is needed to send email');
    if (!env.MAIL_FROM) need('MAIL_FROM', 'is needed to send email');
  });

export function loadEnv(source = process.env) {
  // A line such as "MAIL_FROM=" means "not set".
  const set = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  // Render tells the app its own address.
  set.CLIENT_ORIGIN ??= set.RENDER_EXTERNAL_URL;

  const result = schema.safeParse(set);
  if (!result.success) {
    // Name the bad settings, but never print their values: they hold passwords.
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Check your settings. ${problems.join('; ')}`);
  }
  return result.data;
}
