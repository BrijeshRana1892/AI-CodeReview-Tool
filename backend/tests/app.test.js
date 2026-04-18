'use strict';

const request = require('supertest');
const { createApp } = require('../src/app');
const redis = require('../src/config/redis');
const db = require('../src/config/db');

describe('app envelopes', () => {
  const app = createApp();

  beforeAll(() => db.reset());

  it('404s unknown routes with standard envelope', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(typeof res.body.error.message).toBe('string');
  });

  it('returns 501 NOT_IMPLEMENTED for Phase 3+ placeholder routes', async () => {
    for (const path of ['/api/reviews', '/api/webhooks/github']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(501);
      expect(res.body.error.code).toBe('NOT_IMPLEMENTED');
    }
  });

  afterAll(async () => {
    await redis.close();
    db.close();
  });
});
