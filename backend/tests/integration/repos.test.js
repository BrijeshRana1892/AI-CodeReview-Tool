'use strict';

const request = require('supertest');
const { createApp } = require('../../src/app');
const redis = require('../../src/config/redis');
const db = require('../../src/config/db');
const github = require('../../src/services/github.service');
const cache = require('../../src/services/cache.service');
const {
  jsonResponse,
  textResponse,
  repoFixture,
  pullFixture,
  unifiedDiff,
} = require('../fixtures/github');

describe('repos routes (integration)', () => {
  const app = createApp();
  const originalFetch = globalThis.fetch;
  let fetchMock;

  beforeEach(async () => {
    db.reset();
    github.resetForTests();
    cache.resetMetrics();
    await redis.connect();
    await redis.getRedis().flushall();
    fetchMock = jest.fn();
    globalThis.fetch = fetchMock;
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    await redis.close();
    db.close();
  });

  function matchUrl(url, pattern) {
    const u = typeof url === 'string' ? url : url.url;
    return u.includes(pattern);
  }

  async function createRepo() {
    fetchMock.mockImplementationOnce(async () => jsonResponse(repoFixture()));
    const res = await request(app)
      .post('/api/repos')
      .send({ owner: 'acme', name: 'widgets' });
    expect(res.status).toBe(201);
    return res.body;
  }

  it('creates a repo and lists it', async () => {
    const repo = await createRepo();
    expect(repo.fullName).toBe('acme/widgets');
    expect(repo.indexStatus).toBe('pending');
    expect(repo.defaultBranch).toBe('main');

    const list = await request(app).get('/api/repos');
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(repo.id);
  });

  it('rejects duplicate repo with 409', async () => {
    await createRepo();
    fetchMock.mockImplementationOnce(async () => jsonResponse(repoFixture()));
    const res = await request(app)
      .post('/api/repos')
      .send({ owner: 'acme', name: 'widgets' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REPO_EXISTS');
  });

  it('returns 422 on invalid body', async () => {
    const res = await request(app).post('/api/repos').send({ owner: '' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('404 on missing repo', async () => {
    const res = await request(app).get('/api/repos/not-a-real-id');
    expect(res.status).toBe(404);
  });

  it('propagates GitHub 404 when adding missing repo', async () => {
    fetchMock.mockImplementationOnce(async () =>
      jsonResponse({ message: 'Not Found' }, 404),
    );
    const res = await request(app).post('/api/repos').send({ owner: 'ghost', name: 'none' });
    expect(res.status).toBe(404);
  });

  it('lists pulls via github with redis cache', async () => {
    const repo = await createRepo();
    fetchMock.mockImplementationOnce(async (url) => {
      expect(matchUrl(url, '/repos/acme/widgets/pulls')).toBe(true);
      return jsonResponse([pullFixture()]);
    });

    const first = await request(app).get(`/api/repos/${repo.id}/pulls`);
    expect(first.status).toBe(200);
    expect(first.body.items).toHaveLength(1);
    expect(first.body.items[0].number).toBe(7);

    // Second call should hit cache; fetchMock not invoked again.
    const second = await request(app).get(`/api/repos/${repo.id}/pulls`);
    expect(second.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 for create-repo, 1 for listPulls
    expect(cache.getMetrics().hits).toBeGreaterThanOrEqual(1);
  });

  it('fetches pull and diff, parsing unified diff', async () => {
    const repo = await createRepo();

    fetchMock.mockImplementationOnce(async (url) => {
      expect(matchUrl(url, '/repos/acme/widgets/pulls/7')).toBe(true);
      return jsonResponse(pullFixture());
    });
    const pullRes = await request(app).get(`/api/repos/${repo.id}/pulls/7`);
    expect(pullRes.status).toBe(200);
    expect(pullRes.body.head.sha).toBe('headsha1234567');

    fetchMock.mockImplementationOnce(async (url, init) => {
      expect(matchUrl(url, '/repos/acme/widgets/pulls/7')).toBe(true);
      expect(init.headers.accept).toContain('diff');
      return textResponse(unifiedDiff);
    });
    const diffRes = await request(app).get(`/api/repos/${repo.id}/pulls/7/diff`);
    expect(diffRes.status).toBe(200);
    expect(diffRes.body.headSha).toBe('headsha1234567');
    expect(diffRes.body.files).toHaveLength(1);
    expect(diffRes.body.files[0].to).toBe('src/hello.js');
    expect(diffRes.body.files[0].chunks[0].changes.length).toBeGreaterThan(0);
  });

  it('validates PR number', async () => {
    const repo = await createRepo();
    const res = await request(app).get(`/api/repos/${repo.id}/pulls/abc`);
    expect(res.status).toBe(422);
  });

  it('deletes a repo', async () => {
    const repo = await createRepo();
    const del = await request(app).delete(`/api/repos/${repo.id}`);
    expect(del.status).toBe(204);
    const list = await request(app).get('/api/repos');
    expect(list.body.items).toHaveLength(0);
  });

  it('returns index status for a new repo', async () => {
    const repo = await createRepo();
    const res = await request(app).get(`/api/repos/${repo.id}/index/status`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'pending', progress: 0, chunkCount: 0 });
  });
});
