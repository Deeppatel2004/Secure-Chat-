import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const up = () => true;
const down = () => false;

describe('server basics', () => {
  it('reports ok when the database is connected', async () => {
    const res = await request(createApp({ isDbConnected: up })).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('reports 503 when the database is down', async () => {
    const res = await request(createApp({ isDbConnected: down })).get('/api/v1/health');
    expect(res.status).toBe(503);
  });

  it('sends secure headers and hides the framework', async () => {
    const res = await request(createApp({ isDbConnected: up })).get('/api/v1/health');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('blocks too many requests', async () => {
    const agent = request(createApp({ isDbConnected: up, requestLimit: 2 }));
    await agent.get('/api/v1/health');
    await agent.get('/api/v1/health');
    expect((await agent.get('/api/v1/health')).status).toBe(429);
  });

  it('rejects broken JSON without leaking details', async () => {
    const res = await request(createApp({ isDbConnected: up }))
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Bad request' });
  });

  it('refuses a missing database address', () => {
    expect(() => loadEnv({})).toThrow(/MONGODB_URI/);
  });
});