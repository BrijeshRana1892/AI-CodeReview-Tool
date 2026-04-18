'use strict';

const express = require('express');
const createError = require('http-errors');
const health = require('./health');
const repos = require('./repos');

const router = express.Router();

router.use('/health', health);
router.use('/repos', repos);

const notImplemented = (_req, _res, next) =>
  next(createError(501, 'Not implemented yet', { code: 'NOT_IMPLEMENTED' }));

router.all('/reviews', notImplemented);
router.all('/reviews/*', notImplemented);
router.all('/webhooks/github', notImplemented);

module.exports = router;
