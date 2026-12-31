'use strict';

const express = require('express');
const createError = require('http-errors');
const cache = require('../services/cache.service');
const queues = require('../queues');
const reviewService = require('../services/review.service');

// Mounted only when NODE_ENV !== 'production'.
const router = express.Router();

router.get('/queue', async (_req, res, next) => {
  try {
    res.json({ queues: await queues.counts(), cache: cache.getMetrics() });
  } catch (err) {
    next(err);
  }
});

router.post('/replay-review/:id', async (req, res, next) => {
  try {
    const review = await reviewService.replayReview(req.params.id);
    res.status(202).json({ reviewId: review.id, status: review.status });
  } catch (err) {
    next(err);
  }
});

router.get('/cache/:key', async (req, res, next) => {
  try {
    if (!req.params.key.startsWith('acr:')) {
      throw createError(422, 'Key must start with acr:', { code: 'VALIDATION_ERROR' });
    }
    const value = await cache.getJSON(req.params.key);
    if (value === null) throw createError(404, 'Key not cached', { code: 'NOT_FOUND' });
    res.json({ key: req.params.key, value });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
