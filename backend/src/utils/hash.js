'use strict';

const { createHash } = require('node:crypto');

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

module.exports = { sha256 };
