'use strict';

const express = require('express');
const { z } = require('zod');
const createError = require('http-errors');
const repoService = require('../services/repo.service');
const github = require('../services/github.service');

const router = express.Router();

const CreateRepoSchema = z.object({
  owner: z.string().min(1).max(100),
  name: z.string().min(1).max(100),
});

const ListPullsQuery = z.object({
  state: z.enum(['open', 'closed', 'all']).default('open'),
  page: z.coerce.number().int().min(1).max(100).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(30),
});

router.post('/', async (req, res, next) => {
  try {
    const body = CreateRepoSchema.parse(req.body ?? {});
    const repo = await repoService.createRepo(body);
    res.status(201).json(repo);
  } catch (err) {
    next(err);
  }
});

router.get('/', (_req, res, next) => {
  try {
    res.json({ items: repoService.listRepos() });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', (req, res, next) => {
  try {
    res.json(repoService.getRepoById(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res, next) => {
  try {
    repoService.deleteRepo(req.params.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pulls', async (req, res, next) => {
  try {
    const repo = repoService.getRepoById(req.params.id);
    const q = ListPullsQuery.parse(req.query);
    const items = await github.listPulls(repo.owner, repo.name, q);
    res.json({ items, page: q.page, perPage: q.perPage });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pulls/:num', async (req, res, next) => {
  try {
    const repo = repoService.getRepoById(req.params.id);
    const num = Number(req.params.num);
    if (!Number.isInteger(num) || num < 1) {
      throw createError(422, 'Invalid PR number', { code: 'VALIDATION_ERROR' });
    }
    const pull = await github.getPull(repo.owner, repo.name, num);
    res.json(pull);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pulls/:num/diff', async (req, res, next) => {
  try {
    const repo = repoService.getRepoById(req.params.id);
    const num = Number(req.params.num);
    if (!Number.isInteger(num) || num < 1) {
      throw createError(422, 'Invalid PR number', { code: 'VALIDATION_ERROR' });
    }
    const diff = await github.getPullDiff(repo.owner, repo.name, num);
    res.json(diff);
  } catch (err) {
    next(err);
  }
});

// Phase 3 placeholders for indexing — kept here so repo routes own their surface.
router.post('/:id/index', (_req, _res, next) => {
  next(createError(501, 'Indexing lands in Phase 3', { code: 'NOT_IMPLEMENTED' }));
});

router.get('/:id/index/status', (req, res, next) => {
  try {
    const repo = repoService.getRepoById(req.params.id);
    res.json({
      status: repo.indexStatus,
      progress: repo.indexProgress,
      error: repo.indexError,
      chunkCount: repo.chunkCount,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
