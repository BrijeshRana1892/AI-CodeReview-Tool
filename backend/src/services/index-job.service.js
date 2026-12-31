'use strict';

const createError = require('http-errors');
const queues = require('../queues');
const repoService = require('./repo.service');

const jobIdFor = (repoId) => `index-${repoId}`;

async function requestIndex(repoId) {
  const repo = repoService.getRepoById(repoId);
  const jobId = jobIdFor(repoId);
  let live;
  try {
    live = await queues.isLive('index', jobId);
  } catch (err) {
    throw createError(503, 'Job queue is unavailable', { code: 'QUEUE_UNAVAILABLE', cause: err });
  }
  if (live) throw createError(409, 'Indexing already in progress', { code: 'INDEX_IN_PROGRESS' });

  repoService.updateIndexStatus(repoId, { status: 'running', progress: 0, error: null });
  try {
    await queues.enqueue('index', { repoId }, jobId);
  } catch (err) {
    repoService.updateIndexStatus(repoId, {
      status: repo.indexStatus,
      progress: repo.indexProgress,
      error: repo.indexError,
    });
    throw createError(503, 'Job queue is unavailable', { code: 'QUEUE_UNAVAILABLE', cause: err });
  }
  return { jobId };
}

module.exports = { requestIndex, jobIdFor };
