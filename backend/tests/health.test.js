'use strict';

const request = require('supertest');
const { createApp } = require('../src/app');
const redis = require('../src/config/redis');
const { jsonResponse } = require('./fixtures/github');

describe('GET /api/health', () => {
  const app = createApp();
  const originalFetch = globalThis.fetch;

  it('returns 200 with status/version/uptime', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.version).toBe('string');
    expect(typeof res.body.uptime).toBe('number');
  });

  it('deep health reports redis ok when mock is reachable', async () => {
    await redis.connect();
    globalThis.fetch = jest.fn(async () => jsonResponse({ rate: {} }));
    const res = await request(app).get('/api/health/deep');
    expect(res.status).toBe(200);
    expect(res.body.redis).toBe('ok');
    expect(res.body.openai).toBe('mock');
    expect(res.body.pinecone).toBe('skipped');
    expect(res.body.github).toBe('ok');
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    await redis.close();
  });
});
