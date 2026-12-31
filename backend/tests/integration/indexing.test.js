'use strict';

const request = require('supertest');
const { createApp } = require('../../src/app');
const db = require('../../src/config/db');
const rag = require('../../src/services/rag.service');
const repoService = require('../../src/services/repo.service');
const reviewService = require('../../src/services/review.service');
const vectors = require('../../src/services/vectorstore.service');
const mock = require('../../src/services/ai/mock.provider');
const workers = require('../../src/workers');
const { useApp, waitFor, addRepo } = require('../fixtures/harness');
const { githubFetch } = require('../fixtures/githubServer');

describe('repo indexing', () => {
  const app = createApp();
  useApp();

  const settled = (id) =>
    waitFor(() => {
      const r = repoService.getRepoById(id);
      return r.indexStatus !== 'running' && r;
    });

  it('indexes eligible files and retrieves from them', async () => {
    globalThis.fetch = githubFetch();
    const repo = await addRepo();
    const res = await request(app).post(`/api/repos/${repo.id}/index`);
    expect(res.status).toBe(202);
    expect(res.body.jobId).toContain(repo.id);

    const done = await settled(repo.id);
    expect(done).toMatchObject({ indexStatus: 'done', indexProgress: 100, indexedSha: 'treesha' });
    expect(done.chunkCount).toBeGreaterThan(0);
    const urls = globalThis.fetch.mock.calls.map(([u]) => decodeURIComponent(u));
    expect(urls.some((u) => u.includes('dist/bundle.js') || u.includes('README'))).toBe(false);

    const query = { repo: done, path: 'src/other.js', queryText: 'helper1 items push length' };
    const hit = await rag.retrieve(query);
    expect(hit.repoChunks[0].path).toBe('src/helpers.js');
    expect(await rag.retrieve(query)).toEqual({ ...hit, cacheHits: 1 });
    const self = await rag.retrieve({ ...query, path: 'src/helpers.js' });
    expect(self.repoChunks.map((c) => c.path)).not.toContain('src/helpers.js');

    // Re-indexing replaces rather than duplicates.
    await rag.indexRepo(repo.id);
    expect(repoService.getRepoById(repo.id).chunkCount).toBe(done.chunkCount);
    const { n } = db.getDb().prepare('SELECT COUNT(*) AS n FROM vectors').get();
    expect(n).toBe(done.chunkCount);

    await request(app).delete(`/api/repos/${repo.id}`).expect(204);
    expect(db.getDb().prepare('SELECT COUNT(*) AS n FROM vectors').get().n).toBe(0);
  });

  it('rejects a second index while one is running, records failure, then recovers', async () => {
    globalThis.fetch = githubFetch();
    const repo = await addRepo();
    let release;
    jest.spyOn(mock, 'embed').mockImplementationOnce(
      () =>
        new Promise((_r, reject) => {
          release = () => reject(new Error('embedding down'));
        }),
    );
    await request(app).post(`/api/repos/${repo.id}/index`).expect(202);
    await waitFor(() => release);
    const second = await request(app).post(`/api/repos/${repo.id}/index`);
    expect(second.status).toBe(409);
    release();
    expect(await settled(repo.id)).toMatchObject({
      indexStatus: 'failed',
      indexError: 'embedding down',
    });

    await request(app).post(`/api/repos/${repo.id}/index`).expect(202);
    expect(await settled(repo.id)).toMatchObject({ indexStatus: 'done', indexError: null });
  });

  it('cleans up vectors when the repo is deleted mid-index', async () => {
    globalThis.fetch = githubFetch();
    const repo = await addRepo();
    const upsert = mock.embed;
    jest.spyOn(mock, 'embed').mockImplementationOnce(async (texts) => {
      repoService.deleteRepo(repo.id);
      return upsert(texts);
    });
    await expect(rag.indexRepo(repo.id)).rejects.toThrow('Repo not found');
    const hits = await vectors.query(vectors.repoNamespace(repo.id), {
      vector: (await mock.embed(['helper1']))[0],
      topK: 5,
    });
    expect(hits).toEqual([]);
  });

  it('marks jobs lost in a crash as failed on startup', async () => {
    globalThis.fetch = githubFetch();
    const repo = await addRepo();
    repoService.updateIndexStatus(repo.id, { status: 'running', progress: 40 });
    db.getDb()
      .prepare(
        "INSERT INTO reviews (id, repo_id, pr_number, status, created_at) VALUES ('r1', ?, 7, 'running', 'now')",
      )
      .run(repo.id);
    await workers.recoverInterrupted();
    expect(repoService.getRepoById(repo.id).indexStatus).toBe('failed');
    expect(reviewService.getReview('r1')).toMatchObject({
      status: 'failed',
      error: expect.stringContaining('Interrupted'),
    });
  });
});

describe('mmr', () => {
  it('prefers a diverse second pick over a near-duplicate', () => {
    const picks = rag.mmr(
      [
        { id: 'a', score: 0.9, values: [1, 0] },
        { id: 'dup', score: 0.89, values: [1, 0.01] },
        { id: 'b', score: 0.6, values: [0, 1] },
      ],
      2,
    );
    expect(picks.map((p) => p.id)).toEqual(['a', 'b']);
  });
});
