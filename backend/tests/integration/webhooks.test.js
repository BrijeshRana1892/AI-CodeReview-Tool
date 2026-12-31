'use strict';

const request = require('supertest');
const { createApp } = require('../../src/app');
const { sign } = require('../../src/middleware/hmac');
const reviewService = require('../../src/services/review.service');
const settings = require('../../src/services/settings.service');
const { useApp, waitFor, addRepo } = require('../fixtures/harness');
const { githubFetch, HEAD } = require('../fixtures/githubServer');
const { jsonResponse } = require('../fixtures/github');

describe('POST /api/webhooks/github', () => {
  const app = createApp();
  useApp();

  let onReview;
  beforeEach(async () => {
    onReview = jest.fn(() => jsonResponse({ id: 900, html_url: 'u' }));
    globalThis.fetch = githubFetch({ onReview });
    await addRepo();
  });

  let n = 0;
  function send({
    event = 'pull_request',
    action = 'opened',
    delivery = `d-${(n += 1)}`,
    fullName = 'Acme/Widgets', // GitHub names are case-insensitive
    sha = HEAD,
    signature,
    form = false,
  } = {}) {
    const json = JSON.stringify({
      action,
      repository: { full_name: fullName },
      pull_request: { number: 7, head: { sha } },
    });
    const body = form ? new URLSearchParams({ payload: json }).toString() : json;
    return request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', form ? 'application/x-www-form-urlencoded' : 'application/json')
      .set('X-GitHub-Event', event)
      .set('X-GitHub-Delivery', delivery)
      .set('X-Hub-Signature-256', signature ?? sign('test-secret', body))
      .send(body);
  }

  const done = (id) => waitFor(() => reviewService.getReview(id).postedCommentIds);

  it('reviews and posts back to the PR', async () => {
    const res = await send();
    expect(res.status).toBe(202);
    await done(res.body.reviewId);
    expect(reviewService.getReview(res.body.reviewId)).toMatchObject({
      trigger: 'webhook',
      status: 'completed',
      postedCommentIds: [11, 12],
    });
    expect(onReview).toHaveBeenCalledTimes(1);
  });

  it('accepts form-encoded deliveries', async () => {
    const res = await send({ form: true });
    expect(res.status).toBe(202);
    await done(res.body.reviewId);
  });

  it.each([
    ['wrong', 'sha256=deadbeef'],
    ['foreign-secret', sign('other', 'x')],
    ['empty', ''],
  ])('rejects a %s signature', async (_name, signature) => {
    const res = await send({ signature });
    expect(res.status).toBe(401);
    expect(reviewService.listReviews()).toHaveLength(0);
  });

  it('ignores replays and repeat events for the same commit', async () => {
    const first = await send({ delivery: 'same' });
    await done(first.body.reviewId);
    expect((await send({ delivery: 'same' })).body).toEqual({ duplicate: true });
    const reopened = await send({ action: 'reopened' });
    expect(reopened.body).toEqual({ duplicate: true, reviewId: first.body.reviewId });
    expect(onReview).toHaveBeenCalledTimes(1);
  });

  it('allows redelivery after a failure', async () => {
    const working = globalThis.fetch;
    globalThis.fetch = jest.fn(async () => jsonResponse({ message: 'down' }, 500));
    expect((await send({ delivery: 'retry' })).status).toBe(500);
    globalThis.fetch = working;
    const res = await send({ delivery: 'retry' });
    expect(res.status).toBe(202);
    await done(res.body.reviewId);
  });

  it('answers ping and ignores everything irrelevant', async () => {
    expect((await send({ event: 'ping' })).body).toEqual({ pong: true });
    expect((await send({ event: 'push' })).status).toBe(204);
    expect((await send({ action: 'closed' })).status).toBe(204);
    expect((await send({ fullName: 'someone/else' })).status).toBe(204);
    settings.updateSettings({ autoReview: false });
    expect((await send()).status).toBe(204);
    expect(reviewService.listReviews()).toHaveLength(0);
  });

  it('does not post when auto-post is off', async () => {
    settings.updateSettings({ autoPost: false });
    const res = await send();
    await waitFor(() => reviewService.getReview(res.body.reviewId).status === 'completed');
    expect(onReview).not.toHaveBeenCalled();
  });

  it('rejects malformed payloads', async () => {
    const body = '{nope';
    const res = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'pull_request')
      .set('X-Hub-Signature-256', sign('test-secret', body))
      .send(body);
    expect(res.status).toBe(400);
    expect((await send({ sha: '' })).status).toBe(400);
  });
});
