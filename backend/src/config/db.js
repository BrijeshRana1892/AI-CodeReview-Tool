'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const env = require('./env');
const logger = require('./logger');

let db;

function resolvePath() {
  if (env.NODE_ENV === 'test') return ':memory:';
  const p = path.isAbsolute(env.SQLITE_PATH)
    ? env.SQLITE_PATH
    : path.resolve(process.cwd(), env.SQLITE_PATH);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
}

function getDb() {
  if (!db) {
    const p = resolvePath();
    db = new Database(p);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    logger.info({ path: p }, 'sqlite opened');
  }
  return db;
}

function initSchema() {
  const conn = getDb();
  const dir = path.resolve(__dirname, '../migrations');
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    conn.exec(sql);
    logger.debug({ migration: f }, 'migration applied');
  }
}

function close() {
  if (db) {
    try {
      db.close();
    } catch (err) {
      logger.warn({ err }, 'sqlite close failed');
    }
    db = undefined;
  }
}

async function ping() {
  try {
    const conn = getDb();
    const row = conn.prepare('SELECT 1 AS ok').get();
    return row && row.ok === 1 ? 'ok' : 'down';
  } catch {
    return 'down';
  }
}

function reset() {
  close();
  getDb();
  initSchema();
}

module.exports = { getDb, initSchema, close, ping, reset };
