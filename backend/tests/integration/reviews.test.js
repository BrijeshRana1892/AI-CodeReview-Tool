'use strict';

const request = require('supertest');
const { createApp } = require('../../src/app');
const mock = require('../../src/services/ai/mock.provider');
const rag = require('../../src/services/rag.service');
const reviewService = require('../../src/services/review.service');
const { useApp, waitFor, addRepo } = require('../fixtures/harness');
const { githubFetch, HEAD } = require('../fixtures/githubServer');
const { jsonResponse, pullFixture } = require('../fixtures/github');

describe('reviews', () => {
  const app = createApp();
  useApp();

  let repo;
  beforeEach(async () => {
    globalThis.fetch = githubFetch();
    repo = await addRepo();
  });

  const start = (body = {}) =>
    request(app)
      .post('/api/reviews')
      .send({ repoId: repo.id, prNumber: 7, ...body });

  const finish = (id) =>
    waitFor(() => {
      const r = reviewService.getReview(id);
      return ['completed', 'failed'].includes(r.status) && r;
    });

  async function completed() {
    const res = await start();
    expect(res.status).toBe(202);
    return finish(res.body.reviewId);
  }

  it('runs a review end to end', async () => {
    const review = await completed();
    expect(review).toMatchObject({
      status: 'completed',
      headSha: HEAD,
      overallRisk: 'high', // raised by the critical finding; the mock says "low"
      warnings: [],
      metrics: { filesAnalyzed: 1, cacheHits: 0 },
    });
    expect(review.skippedFiles.map((f) => f.file)).toEqual(['package-lock.json', 'src/old.js']);
    expect(review.comments.map((c) => [c.ruleId, c.line, c.inDiff])).toEqual([
      ['sec.sql-injection', 3, true],
      ['qual.debug-logging', 2, true],
    ]);
    expect(review.comments[0].citations[0]).toMatchObject({
      docId: 'owasp-a03-sql-injection',
      url: expect.stringContaining('owasp.org'),
    });

    const again = await completed();
    expect(again.metrics).toMatchObject({ tokensIn: 0, cacheHits: 3 });

    const list = await request(app).get(`/api/reviews?repoId=${repo.id}&prNumber=7`);
    expect(list.body.items.map((r) => r.id)).toEqual([again.id, review.id]);
    expect((await request(app).get('/api/reviews?prNumber=8')).body.items).toEqual([]);
    const stats = await request(app).get('/api/reviews/stats');
    expect(stats.body).toMatchObject({
      reviews: { total: 2, completed: 2, failed: 0 },
      repos: { total: 1, indexed: 0 },
      commentsBySeverity: { critical: 2, info: 2, warning: 0, error: 0 },
    });
  });

  it('drops invented citations and flags lines outside the diff', async () => {
    const real = mock.chatJSON;
    jest.spyOn(mock, 'chatJSON').mockImplementation(async (args) => {
      if (args.meta.kind !== 'file') return real(args);
      const text = JSON.stringify({
        file: 'wrong.js',
        comments: [
          {
            line: 500,
            endLine: 3,
            severity: 'error',
            category: 'design',
            title: 't',
            body: 'b',
            confidence: 1,
            citations: [
              { source: 'rag:doc', docId: 'made-up' },
              { source: 'repo:file', file: 'ghost.js' },
              { source: 'repo:file', file: 'src/users.js', lines: '1-2' },
            ],
          },
        ],
      });
      return { text, tokensIn: 1, tokensOut: 1 };
    });
    const review = await completed();
    expect(review.overallRisk).toBe('medium');
    expect(review.comments[0]).toMatchObject({
      file: 'src/users.js',
      line: 500,
      endLine: 500,
      inDiff: false,
      citations: [{ source: 'repo:file', file: 'src/users.js', lines: '1-2' }],
    });
  });

  it('continues with a warning when retrieval fails', async () => {
    jest.spyOn(rag, 'retrieve').mockRejectedValue(new Error('vector store down'));
    const review = await completed();
    expect(review.status).toBe('completed');
    expect(review.warnings[0]).toContain('vector store down');
  });

  it('records a failure when the model output stays malformed', async () => {
    jest.spyOn(mock, 'chatJSON').mockResolvedValue({ text: 'nope', tokensIn: 1, tokensOut: 1 });
    const review = await completed();
    expect(review.status).toBe('failed');
    expect(review.error).toContain('failed validation twice');
    const post = await request(app).post(`/api/reviews/${review.id}/post-to-github`);
    expect(post.status).toBe(409);
  });

  it('completes without an LLM call when nothing is reviewable', async () => {
    globalThis.fetch = githubFetch({
      diff: 'diff --git a/yarn.lock b/yarn.lock\n--- a/yarn.lock\n+++ b/yarn.lock\n@@ -1 +1 @@\n-a\n+b\n',
    });
    const spy = jest.spyOn(mock, 'chatJSON');
    expect(await completed()).toMatchObject({ status: 'completed', comments: [] });
    expect(spy).not.toHaveBeenCalled();
  });

  it('supports sync mode for small PRs only', async () => {
    const ok = await start({ mode: 'sync' });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('completed');
    globalThis.fetch = githubFetch({ pull: pullFixture({ changed_files: 9 }) });
    const tooBig = await start({ mode: 'sync' });
    expect(tooBig.status).toBe(422);
    expect(tooBig.body.error.code).toBe('PR_TOO_LARGE_FOR_SYNC');
  });

  it('validates input and unknown ids', async () => {
    expect((await start({ prNumber: 'x' })).status).toBe(422);
    expect((await start({ repoId: 'missing' })).status).toBe(404);
    expect((await start({ prNumber: 404 })).status).toBe(404);
    expect((await request(app).get('/api/reviews/missing')).status).toBe(404);
    expect((await request(app).delete('/api/reviews/missing')).status).toBe(404);
  });

  it('posts once to GitHub, even when asked twice', async () => {
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const onReview = jest.fn(async () => {
      await gate;
      return jsonResponse({ id: 900, html_url: 'u' });
    });
    globalThis.fetch = githubFetch({ onReview });
    const review = await completed();
    const url = `/api/reviews/${review.id}/post-to-github`;
    const first = request(app)
      .post(url)
      .then((r) => r);
    await waitFor(() => onReview.mock.calls.length);
    expect((await request(app).post(url)).status).toBe(409);
    release();
    expect((await first).status).toBe(200);
    const third = await request(app).post(url);
    expect(third.body).toEqual({ postedCommentIds: [11, 12] });
    expect(onReview).toHaveBeenCalledTimes(1);
    expect(onReview.mock.calls[0][0]).toMatchObject({
      commit_id: HEAD,
      event: 'COMMENT',
      comments: [
        { path: 'src/users.js', line: 3, side: 'RIGHT' },
        { path: 'src/users.js', line: 2, side: 'RIGHT' },
      ],
    });
  });

  it('records a posting error and allows a retry', async () => {
    let fail = true;
    globalThis.fetch = githubFetch({
      onReview: () =>
        fail ? jsonResponse({ message: 'Unprocessable' }, 422) : jsonResponse({ id: 1 }),
    });
    const review = await completed();
    const url = `/api/reviews/${review.id}/post-to-github`;
    expect((await request(app).post(url)).status).toBe(422);
    expect(reviewService.getReview(review.id)).toMatchObject({
      postedAt: null,
      postError: expect.stringContaining('Unprocessable'),
    });
    fail = false;
    expect((await request(app).post(url)).status).toBe(200);
    expect(reviewService.getReview(review.id).postError).toBeNull();
  });

  it('replays and deletes a review; debug routes report state', async () => {
    const review = await completed();
    const replay = await request(app).post(`/api/debug/replay-review/${review.id}`);
    expect(replay.status).toBe(202);
    await finish(review.id);
    const queue = await request(app).get('/api/debug/queue');
    expect(queue.body.queues.review).toHaveProperty('waiting');
    expect((await request(app).get('/api/debug/cache/other')).status).toBe(422);
    expect((await request(app).get('/api/debug/cache/acr:none')).status).toBe(404);
    const pr = await request(app).get(
      `/api/debug/cache/${encodeURIComponent('acr:gh:pr:acme/widgets#7')}`,
    );
    expect(pr.body.value.number).toBe(7);
    await request(app).delete(`/api/reviews/${review.id}`).expect(204);
  });

  it('reads and updates settings without exposing keys', async () => {
    const before = await request(app).get('/api/settings');
    expect(before.body).toMatchObject({
      chatModel: 'gpt-4o-mini',
      autoPost: true,
      keys: { GITHUB_TOKEN: true, PINECONE_API_KEY: false },
    });
    expect(JSON.stringify(before.body)).not.toContain('test-token');
    const put = await request(app)
      .put('/api/settings')
      .send({ chatModel: 'gpt-4o', autoPost: false });
    expect(put.body).toMatchObject({ chatModel: 'gpt-4o', autoPost: false, autoReview: true });
    expect((await request(app).put('/api/settings').send({ chatModel: 'x' })).status).toBe(422);
    expect((await request(app).put('/api/settings').send({ nope: 1 })).status).toBe(422);
  });
});
