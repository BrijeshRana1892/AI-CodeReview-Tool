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
    : path.resolve(__dirname, '../../..', env.SQLITE_PATH); // relative to the repo root
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
}

function getDb() {
  if (!db) {
    const p = resolvePath();
    db = new Database(p);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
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
  conn.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)',
  );
  // Immediate transaction: API and worker processes may start at the same time.
  conn
    .transaction(() => {
      const applied = new Set(
        conn
          .prepare('SELECT name FROM schema_migrations')
          .all()
          .map((r) => r.name),
      );
      for (const f of files.filter((name) => !applied.has(name))) {
        conn.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
        conn
          .prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)')
          .run(f, new Date().toISOString());
        logger.debug({ migration: f }, 'migration applied');
      }
    })
    .immediate();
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
