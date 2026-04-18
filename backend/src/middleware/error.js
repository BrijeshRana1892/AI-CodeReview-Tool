'use strict';

const createError = require('http-errors');
const { ZodError } = require('zod');
const logger = require('../config/logger');

function notFound(req, _res, next) {
  next(createError(404, `Not found: ${req.method} ${req.originalUrl}`, { code: 'NOT_FOUND' }));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Internal server error';
  let details;

  if (err instanceof ZodError) {
    status = 422;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed';
    details = err.flatten();
  }

  if (status >= 500) {
    logger.error({ err, reqId: req.id }, 'request failed');
  } else {
    logger.warn({ err: { message: err.message, code }, reqId: req.id }, 'request failed');
  }

  res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
}

module.exports = { notFound, errorHandler };
