'use strict';

const logger = require('../config/logger');
const { getDb } = require('../config/db');
const queues = require('../queues');
const rag = require('../services/rag.service');
const reviewService = require('../services/review.service');
const repoService = require('../services/repo.service');
const { jobIdFor } = require('../services/index-job.service');

function registerProcessors() {
  queues.registerProcessor('index', ({ repoId }) => rag.indexRepo(repoId));
  queues.registerProcessor('review', ({ reviewId }) => reviewService.runReview(reviewId));
}

/** Fail rows left "running" by a crash whose job no longer exists. */
async function recoverInterrupted() {
  const message = 'Interrupted by a server restart. Please run it again.';
  const db = getDb();
  const reviews = db.prepare(`SELECT id FROM reviews WHERE status IN ('queued', 'running')`).all();
  for (const { id } of reviews) {
    if (!(await queues.isLive('review', `review-${id}`))) reviewService.failReview(id, message);
  }
  const repos = db.prepare(`SELECT id FROM repos WHERE index_status = 'running'`).all();
  for (const { id } of repos) {
    if (!(await queues.isLive('index', jobIdFor(id)))) {
      repoService.updateIndexStatus(id, { status: 'failed', error: message });
    }
  }
}

async function start() {
  registerProcessors();
  try {
    await recoverInterrupted();
  } catch (err) {
    logger.warn({ err }, 'could not check for interrupted jobs');
  }
  queues.startWorkers();
}

module.exports = { registerProcessors, recoverInterrupted, start };
