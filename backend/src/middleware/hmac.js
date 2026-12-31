'use strict';

const crypto = require('node:crypto');
const createError = require('http-errors');
const env = require('../config/env');

function sign(secret, rawBody) {
  return `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

function isValidSignature(secret, rawBody, header) {
  if (typeof header !== 'string') return false;
  const expected = Buffer.from(sign(secret, rawBody));
  const actual = Buffer.from(header);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Requires express.raw() upstream: the signature covers the exact bytes sent.
function verifyGithubSignature(req, _res, next) {
  if (!env.GITHUB_WEBHOOK_SECRET) {
    return next(
      createError(503, 'GITHUB_WEBHOOK_SECRET is not set', { code: 'WEBHOOK_NOT_CONFIGURED' }),
    );
  }
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!isValidSignature(env.GITHUB_WEBHOOK_SECRET, body, req.get('x-hub-signature-256'))) {
    return next(createError(401, 'Invalid webhook signature', { code: 'BAD_SIGNATURE' }));
  }
  return next();
}

module.exports = { sign, isValidSignature, verifyGithubSignature };
