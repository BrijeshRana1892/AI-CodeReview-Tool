'use strict';

const env = require('../config/env');
const { getDb } = require('../config/db');

const CHAT_MODELS = [
  ...new Set([env.OPENAI_CHAT_MODEL, env.OPENAI_CHAT_MODEL_LARGE, 'gpt-4o-mini', 'gpt-4o']),
];

function getRaw(key) {
  return getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
}

function setRaw(key, value) {
  getDb()
    .prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .run(key, String(value));
}

function getSettings() {
  const bool = (key, fallback) => {
    const v = getRaw(key);
    return v === null ? fallback : v === 'true';
  };
  return {
    chatModel: getRaw('chatModel') || env.OPENAI_CHAT_MODEL,
    autoReview: bool('autoReview', true),
    autoPost: bool('autoPost', true),
  };
}

function updateSettings(patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) setRaw(key, value);
  }
  return getSettings();
}

module.exports = { CHAT_MODELS, getRaw, setRaw, getSettings, updateSettings };
