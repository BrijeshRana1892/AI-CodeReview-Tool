'use strict';

const createError = require('http-errors');
const env = require('../config/env');

const allowed = env.CORS_ORIGIN.split(',').map((s) => s.trim());

// CORS stops other sites from reading responses, not from sending requests.
// Without auth, any page the user visits could otherwise trigger a review or a
// GitHub post. Browsers always send Origin on such requests; curl does not.
function rejectForeignOrigin(req, _res, next) {
  const origin = req.get('origin');
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !origin || allowed.includes(origin)) {
    return next();
  }
  return next(
    createError(403, `Origin ${origin} is not allowed (see CORS_ORIGIN)`, {
      code: 'ORIGIN_NOT_ALLOWED',
    }),
  );
}

module.exports = { rejectForeignOrigin };
