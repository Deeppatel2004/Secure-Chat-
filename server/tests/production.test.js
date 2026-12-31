import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createMailer } from '../src/services/mailer.js';

const base = { CSRF_SECRET: 'x'.repeat(32), MONGODB_URI: 'mongodb://127.0.0.1/test' };
const online = { ...base, NODE_ENV: 'production', BREVO_API_KEY: 'k', MAIL_FROM: 'app@example.com' };

describe('going online', () => {
  it('insists on https and email settings in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/https.*BREVO_API_KEY.*MAIL_FROM/);
    expect(loadEnv({ ...online, RENDER_EXTERNAL_URL: 'https://x.onrender.com' }).CLIENT_ORIGIN).toBe('https://x.onrender.com');
    expect(loadEnv({ ...base, MAIL_FROM: '' }).MAIL_FROM).toBeUndefined();
  });

  it('sends email through the web API without printing secrets', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false, status: 401 });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await createMailer(online, fetch)('bob@example.com', 'https://x/reset-password#token=abc', 'Password reset');
    await new Promise((done) => setTimeout(done, 0));
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(JSON.parse(options.body)).toMatchObject({ to: [{ email: 'bob@example.com' }], subject: 'Password reset' });
    expect(log.mock.calls.flat().join(' ')).not.toMatch(/bob@|token=|Bearer/);
    log.mockRestore();
  });

  it('serves the website with safe headers, and keeps API errors as JSON', async () => {
    const staticDir = mkdtempSync(join(tmpdir(), 'site-'));
    writeFileSync(join(staticDir, 'index.html'), '<title>site</title>');
    const app = createApp({ isDbConnected: () => true, staticDir });
    const page = await request(app).get('/settings');
    expect(page.text).toContain('site');
    expect(page.headers['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(page.headers['referrer-policy']).toBe('same-origin');
    expect((await request(app).get('/api/v1/nothing')).body).toEqual({ error: 'Not found' });
  });

  it('believes only the configured number of proxies', async () => {
    const ip = async (trustProxy) => {
      const app = createApp({ isDbConnected: () => true, trustProxy });
      const res = await request(app).get('/api/v1/health/ip').set('X-Forwarded-For', '1.1.1.1, 2.2.2.2');
      return res.body.ip;
    };
    expect(await ip(0)).toContain('127.0.0.1');
    expect(await ip(1)).toBe('2.2.2.2');
  });
});
