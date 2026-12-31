'use strict';

const express = require('express');
const createError = require('http-errors');
const logger = require('../config/logger');
const cache = require('../services/cache.service');
const repoService = require('../services/repo.service');
const reviewService = require('../services/review.service');
const settings = require('../services/settings.service');
const { verifyGithubSignature } = require('../middleware/hmac');

const router = express.Router();
const ACTIONS = new Set(['opened', 'synchronize', 'reopened']);
const TTL_DELIVERY = 24 * 60 * 60;

function parsePayload(req) {
  try {
    const raw = req.body.toString('utf8');
    // GitHub's default content type is form-encoded, with JSON in `payload`.
    return JSON.parse(
      req.is('application/x-www-form-urlencoded') ? new URLSearchParams(raw).get('payload') : raw,
    );
  } catch {
    throw createError(400, 'Webhook body is not valid JSON', { code: 'BAD_PAYLOAD' });
  }
}

router.post(
  '/github',
  express.raw({ type: () => true, limit: '25mb' }), // GitHub's payload cap
  verifyGithubSignature,
  async (req, res, next) => {
    let claimKey;
    try {
      const event = req.get('x-github-event');
      if (event === 'ping') return res.json({ pong: true });

      const payload = parsePayload(req);
      if (event !== 'pull_request' || !ACTIONS.has(payload?.action)) return res.status(204).end();

      const { autoReview, autoPost } = settings.getSettings();
      const repo = repoService.findByFullName(payload.repository?.full_name ?? '');
      if (!repo || !autoReview) return res.status(204).end();

      const prNumber = payload.pull_request?.number;
      const headSha = payload.pull_request?.head?.sha;
      if (!Number.isInteger(prNumber) || !headSha) {
        throw createError(400, 'Payload has no pull request', { code: 'BAD_PAYLOAD' });
      }

      const delivery = req.get('x-github-delivery');
      if (delivery) {
        const key = `acr:job:idem:${delivery}`;
        if (!(await cache.claim(key, TTL_DELIVERY))) return res.json({ duplicate: true });
        claimKey = key;
      }
      // One automatic review per commit, e.g. when a PR is closed and reopened.
      const existing = reviewService.findWebhookReview(repo.id, prNumber, headSha);
      if (existing) return res.json({ duplicate: true, reviewId: existing.id });

      const review = await reviewService.createReview({
        repoId: repo.id,
        prNumber,
        trigger: 'webhook',
        autoPost,
      });
      logger.info({ repo: repo.fullName, prNumber, reviewId: review.id }, 'webhook review queued');
      return res.status(202).json({ jobId: `review-${review.id}`, reviewId: review.id });
    } catch (err) {
      if (claimKey) await cache.del(claimKey); // let GitHub redeliver after a failure
      return next(err);
    }
  },
);

module.exports = router;
