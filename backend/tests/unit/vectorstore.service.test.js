'use strict';

const rec = (id, values, path) => ({ id, values, metadata: { path } });

describe('sqlite vector store', () => {
  const db = require('../../src/config/db');
  const store = require('../../src/services/vectorstore.service');
  beforeEach(() => db.reset());
  afterAll(() => db.close());

  it('ranks by cosine, excludes a path, and isolates namespaces', async () => {
    await store.upsert('a', [
      rec('1', [1, 0], 'x.js'),
      rec('2', [0.9, 0.1], 'y.js'),
      rec('3', [0, 1], 'z.js'),
    ]);
    await store.upsert('b', [rec('4', [1, 0], 'b.js')]);
    const all = await store.query('a', { vector: [1, 0], topK: 2 });
    expect(all.map((h) => h.id)).toEqual(['1', '2']);
    expect(all[0].score).toBeCloseTo(1);
    const rest = await store.query('a', { vector: [1, 0], topK: 5, excludePath: 'x.js' });
    expect(rest.map((h) => h.id)).toEqual(['2', '3']);

    await store.deleteNamespace('a');
    expect(await store.query('a', { vector: [1, 0], topK: 5 })).toEqual([]);
    expect(await store.query('b', { vector: [1, 0], topK: 5 })).toHaveLength(1);
  });

  it('keeps the best hits while trimming a large namespace', async () => {
    const records = Array.from({ length: 200 }, (_, i) => rec(`${i}`, [i / 200, 1], 'f'));
    await store.upsert('big', records);
    const hits = await store.query('big', { vector: [1, 0], topK: 3 });
    expect(hits.map((h) => h.id)).toEqual(['199', '198', '197']);
  });
});

describe('pinecone vector store', () => {
  let store;
  let ns;
  let pc;
  beforeEach(() => {
    ns = {
      upsert: jest.fn(async () => {}),
      query: jest.fn(async () => ({
        matches: [{ id: '1', score: 0.5, values: [1], metadata: { path: 'a' } }],
      })),
      deleteAll: jest.fn(async () => {}),
    };
    pc = {
      listIndexes: jest.fn(async () => ({ indexes: [] })),
      createIndex: jest.fn(async () => {}),
      index: jest.fn(() => ({ namespace: () => ns, describeIndexStats: async () => ({}) })),
    };
    jest.resetModules();
    jest.doMock('@pinecone-database/pinecone', () => ({ Pinecone: jest.fn(() => pc) }));
    process.env.VECTOR_STORE = 'pinecone';
    process.env.PINECONE_API_KEY = 'k';
    store = require('../../src/services/vectorstore.service');
  });
  afterEach(() => {
    process.env.VECTOR_STORE = 'sqlite';
    process.env.PINECONE_API_KEY = '';
    jest.dontMock('@pinecone-database/pinecone');
  });

  it('creates the index once and upserts in batches of 100', async () => {
    await store.upsert(
      'n',
      Array.from({ length: 250 }, (_, i) => rec(`${i}`, [1], 'p')),
    );
    await store.upsert('n', [rec('x', [1], 'p')]);
    expect(pc.createIndex).toHaveBeenCalledTimes(1);
    expect(pc.createIndex.mock.calls[0][0]).toMatchObject({ dimension: 1536, metric: 'cosine' });
    expect(ns.upsert.mock.calls.map(([r]) => r.length)).toEqual([100, 100, 50, 1]);
  });

  it('filters the current path and maps matches', async () => {
    const hits = await store.query('n', { vector: [1], topK: 8, excludePath: 'me.js' });
    expect(ns.query.mock.calls[0][0]).toMatchObject({
      topK: 8,
      includeValues: true,
      filter: { path: { $ne: 'me.js' } },
    });
    expect(hits).toEqual([{ id: '1', score: 0.5, values: [1], metadata: { path: 'a' } }]);
  });

  it('ignores deleting a missing namespace but not other errors', async () => {
    ns.deleteAll.mockRejectedValueOnce(
      Object.assign(new Error('404'), { name: 'PineconeNotFoundError' }),
    );
    await expect(store.deleteNamespace('n')).resolves.toBeUndefined();
    ns.deleteAll.mockRejectedValueOnce(new Error('boom'));
    await expect(store.deleteNamespace('n')).rejects.toThrow('boom');
  });

  it('reports reachability and retries after a failed connection', async () => {
    pc.listIndexes.mockRejectedValueOnce(new Error('offline'));
    expect(await store.ping()).toBe('down');
    expect(await store.ping()).toBe('ok');
  });
});
