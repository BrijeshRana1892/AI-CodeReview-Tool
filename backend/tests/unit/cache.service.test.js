'use strict';

const cache = require('../../src/services/cache.service');
const redis = require('../../src/config/redis');

describe('cache.service', () => {
  beforeEach(async () => {
    await redis.connect();
    await redis.getRedis().flushall();
    cache.resetMetrics();
  });

  afterAll(async () => {
    await redis.close();
  });

  it('stores and reads JSON values', async () => {
    await cache.setJSON('k1', { a: 1 }, 60);
    expect(await cache.getJSON('k1')).toEqual({ a: 1 });
    expect(cache.getMetrics().hits).toBe(1);
  });

  it('misses on unknown keys', async () => {
    expect(await cache.getJSON('missing')).toBeNull();
    expect(cache.getMetrics().misses).toBe(1);
  });

  it('getOrSet loads once and caches', async () => {
    const loader = jest.fn(async () => ({ v: 42 }));
    const a = await cache.getOrSet('k2', 60, loader);
    const b = await cache.getOrSet('k2', 60, loader);
    expect(a).toEqual({ v: 42 });
    expect(b).toEqual({ v: 42 });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('del removes an entry', async () => {
    await cache.setJSON('k3', { x: 1 }, 60);
    await cache.del('k3');
    expect(await cache.getJSON('k3')).toBeNull();
  });

  it('reports a hit rate', async () => {
    await cache.setJSON('k4', 1, 60);
    await cache.getJSON('k4');
    await cache.getJSON('none');
    const m = cache.getMetrics();
    expect(m.hits).toBe(1);
    expect(m.misses).toBe(1);
    expect(m.hitRate).toBeCloseTo(0.5);
  });
});
