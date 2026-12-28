import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createIceService } from '../src/services/iceService.js';

const reply = (body, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 401, json: async () => body }));
const servers = [{ urls: ['turn:example.test:3478'], username: 'u', credential: 'p' }];

describe('STUN and TURN', () => {
  it('returns nothing when no provider is set up', async () => {
    const fetch = reply({});
    expect(await createIceService({ env: {}, fetch }).list()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks Cloudflare for a password that expires', async () => {
    const fetch = reply({ iceServers: servers });
    const env = { CLOUDFLARE_TURN_KEY_ID: 'id', CLOUDFLARE_TURN_API_TOKEN: 'secret' };
    expect(await createIceService({ env, fetch }).list()).toEqual(servers);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toContain('/keys/id/');
    expect(options.headers.Authorization).toBe('Bearer secret');
    expect(JSON.parse(options.body).ttl).toBeGreaterThan(0);
  });

  it('can use Metered instead', async () => {
    const fetch = reply(servers);
    const env = { METERED_APP_NAME: 'demo', METERED_API_KEY: 'key' };
    expect(await createIceService({ env, fetch }).list()).toEqual(servers);
    expect(fetch.mock.calls[0][0]).toContain('https://demo.metered.live/');
  });

  it('carries on without it when the provider fails, and hides the key', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const env = { METERED_APP_NAME: 'demo', METERED_API_KEY: 'very-secret' };
    expect(await createIceService({ env, fetch: reply({}, false) }).list()).toEqual([]);
    expect(JSON.stringify(log.mock.calls)).not.toContain('very-secret');
    log.mockRestore();
  });

  it('is only for logged-in users', async () => {
    const app = createApp({
      isDbConnected: () => true,
      auth: { callHistory: {}, sessions: { find: async () => null }, clientOrigin: 'http://localhost:5173', service: {} },
    });
    expect((await request(app).get('/api/v1/calls/ice')).status).toBe(401);
  });
});