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

  it('rejects state-changing requests from other origins', async () => {
    const res = await request(app)
      .post('/api/repos')
      .set('Origin', 'https://evil.test')
      .send({ owner: 'a', name: 'b' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  });

  it('lets the configured frontend origin through', async () => {
    const res = await request(app)
      .post('/api/repos')
      .set('Origin', 'http://localhost:5173')
      .send({});
    expect(res.status).toBe(422);
  });

  afterAll(async () => {
    await redis.close();
    db.close();
  });
});
