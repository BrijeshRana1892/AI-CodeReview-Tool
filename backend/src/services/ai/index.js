'use strict';

const env = require('../../config/env');

// Provider interface: { name, embed(texts), chatJSON({messages, model, maxTokens, meta}), ping() }
const providers = {
  openai: () => require('./openai.provider'),
  mock: () => require('./mock.provider'),
};

module.exports = { getProvider: () => providers[env.AI_PROVIDER]() };
