'use strict';

const request = require('supertest');
const { createApp } = require('../src/app');
const redis = require('../src/config/redis');

describe('GET /api/health', () => {
  const app = createApp();

  it('returns 200 with status/version/uptime', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.version).toBe('string');
    expect(typeof res.body.uptime).toBe('number');
  });

  it('deep health reports redis ok when mock is reachable', async () => {
    await redis.connect();
    const res = await request(app).get('/api/health/deep');
    expect(res.status).toBe(200);
    expect(res.body.redis).toBe('ok');
    expect(res.body.openai).toBe('skipped');
    expect(res.body.pinecone).toBe('skipped');
    expect(res.body.github).toBe('skipped');
  });

  afterAll(async () => {
    await redis.close();
  });
});
