'use strict';

const express = require('express');
const { z } = require('zod');
const reviewService = require('../services/review.service');

const router = express.Router();

const CreateReviewSchema = z.object({
  repoId: z.string().min(1),
  prNumber: z.number().int().min(1),
  mode: z.enum(['sync', 'async']).default('async'),
});

const ListQuery = z.object({
  repoId: z.string().optional(),
  prNumber: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

router.post('/', async (req, res, next) => {
  try {
    const body = CreateReviewSchema.parse(req.body ?? {});
    const review = await reviewService.createReview(body);
    if (body.mode === 'sync') return res.status(200).json(review);
    return res
      .status(202)
      .json({ reviewId: review.id, jobId: `review-${review.id}`, status: 'queued' });
  } catch (err) {
    return next(err);
  }
});

router.get('/', (req, res, next) => {
  try {
    res.json({ items: reviewService.listReviews(ListQuery.parse(req.query)) });
  } catch (err) {
    next(err);
  }
});

router.get('/stats', (_req, res, next) => {
  try {
    res.json(reviewService.getStats());
  } catch (err) {
    next(err);
  }
});

router.get('/:id', (req, res, next) => {
  try {
    res.json(reviewService.getReview(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/post-to-github', async (req, res, next) => {
  try {
    res.json(await reviewService.postToGithub(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res, next) => {
  try {
    reviewService.deleteReview(req.params.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
