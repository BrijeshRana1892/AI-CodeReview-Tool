'use strict';

const redis = require('../../src/config/redis');
const mock = require('../../src/services/ai/mock.provider');
const { embedTexts } = require('../../src/services/embed.service');

describe('embedTexts', () => {
  beforeEach(async () => {
    await redis.connect();
    await redis.getRedis().flushall();
  });
  afterAll(() => redis.close());

  it('batches, keeps order, and serves repeats from cache', async () => {
    const spy = jest.spyOn(mock, 'embed').mockImplementation(async (t) => t.map((x) => [x.length]));
    const texts = Array.from({ length: 150 }, (_, i) => 'a'.repeat(i + 1));
    const first = await embedTexts(texts);
    expect(first.vectors.map((v) => v[0])).toEqual(texts.map((t) => t.length));
    expect(first.cacheHits).toBe(0);
    expect(spy.mock.calls.map(([t]) => t.length)).toEqual([100, 50]);

    const second = await embedTexts(['new one', ...texts.slice(0, 2)]);
    expect(second).toEqual({ vectors: [[7], [1], [2]], cacheHits: 2 });
    expect(spy.mock.calls.at(-1)[0]).toEqual(['new one']);
  });

  it('splits batches on the token budget', async () => {
    const spy = jest.spyOn(mock, 'embed').mockImplementation(async (t) => t.map(() => [1]));
    await embedTexts(['one ', 'two ', 'three '].map((w) => w.repeat(3000)));
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
