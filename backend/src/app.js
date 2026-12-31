'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const pinoHttp = require('pino-http');
const crypto = require('node:crypto');

const env = require('./config/env');
const logger = require('./config/logger');
const routes = require('./routes');
const webhooks = require('./routes/webhooks');
const { rejectForeignOrigin } = require('./middleware/origin');
const { createLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');

// Status polling is cheap and frequent, so it does not spend the global budget.
const isStatusPoll = (req) =>
  req.method === 'GET' && /^\/(reviews\/[^/]+|repos|repos\/[^/]+\/index\/status)$/.test(req.path);

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.headers['x-request-id'] || crypto.randomUUID(),
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );

  // Before the JSON parser (needs raw bytes) and the limiter (GitHub controls fan-in).
  app.use('/api/webhooks', webhooks);

  app.use(rejectForeignOrigin);
  app.use(express.json({ limit: '1mb' }));

  if (env.NODE_ENV !== 'test') {
    app.use('/api', createLimiter({ skip: isStatusPoll }));
    // Each review costs LLM tokens. app.post matches this exact path only.
    app.post(
      '/api/reviews',
      createLimiter({ bucket: 'reviews', max: 10, message: 'Too many reviews requested' }),
    );
  }

  app.use('/api', routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
