'use strict';

const express = require('express');
const env = require('../config/env');

const router = express.Router();

router.use('/health', require('./health'));
router.use('/repos', require('./repos'));
router.use('/reviews', require('./reviews'));
router.use('/settings', require('./settings'));
if (env.NODE_ENV !== 'production') router.use('/debug', require('./debug'));

module.exports = router;
