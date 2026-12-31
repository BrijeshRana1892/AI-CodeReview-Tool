'use strict';

const { randomUUID } = require('node:crypto');
const createError = require('http-errors');
const { getDb } = require('../config/db');
const github = require('./github.service');

function nowIso() {
  return new Date().toISOString();
}

function rowToRepo(row) {
  if (!row) return null;
  return {
    id: row.id,
    owner: row.owner,
    name: row.name,
    fullName: row.full_name,
    defaultBranch: row.default_branch,
    indexStatus: row.index_status,
    chunkCount: row.chunk_count,
    indexProgress: row.index_progress,
    indexError: row.index_error,
    indexedSha: row.indexed_sha,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function createRepo({ owner, name }) {
  if (!owner || !name) {
    throw createError(422, 'owner and name are required', { code: 'VALIDATION_ERROR' });
  }
  const fullName = `${owner}/${name}`;
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM repos WHERE full_name = ? COLLATE NOCASE')
    .get(fullName);
  if (existing) {
    throw createError(409, `Repo ${fullName} already tracked`, {
      code: 'REPO_EXISTS',
      repoId: existing.id,
    });
  }
  const meta = await github.getRepo(owner, name);
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO repos (id, owner, name, full_name, default_branch, index_status, chunk_count, index_progress, created_at, updated_at)
     VALUES (@id, @owner, @name, @full_name, @default_branch, 'pending', 0, 0, @ts, @ts)`,
  ).run({
    id,
    owner: meta.owner.login,
    name: meta.name,
    full_name: meta.full_name,
    default_branch: meta.default_branch,
    ts,
  });
  return rowToRepo(db.prepare('SELECT * FROM repos WHERE id = ?').get(id));
}

function listRepos() {
  const rows = getDb().prepare('SELECT * FROM repos ORDER BY created_at DESC').all();
  return rows.map(rowToRepo);
}

function getRepoById(id) {
  const row = getDb().prepare('SELECT * FROM repos WHERE id = ?').get(id);
  if (!row) throw createError(404, 'Repo not found', { code: 'NOT_FOUND' });
  return rowToRepo(row);
}

function findByFullName(fullName) {
  return rowToRepo(
    getDb().prepare('SELECT * FROM repos WHERE full_name = ? COLLATE NOCASE').get(fullName),
  );
}

function deleteRepo(id) {
  const res = getDb().prepare('DELETE FROM repos WHERE id = ?').run(id);
  if (res.changes === 0) {
    throw createError(404, 'Repo not found', { code: 'NOT_FOUND' });
  }
}

function updateIndexStatus(id, { status, progress, error, chunkCount, indexedSha }) {
  const db = getDb();
  const repo = db.prepare('SELECT * FROM repos WHERE id = ?').get(id);
  if (!repo) throw createError(404, 'Repo not found', { code: 'NOT_FOUND' });
  db.prepare(
    `UPDATE repos SET
       index_status   = COALESCE(@status, index_status),
       index_progress = COALESCE(@progress, index_progress),
       index_error    = CASE WHEN @set_error THEN @error ELSE index_error END,
       chunk_count    = COALESCE(@chunk_count, chunk_count),
       indexed_sha    = COALESCE(@indexed_sha, indexed_sha),
       updated_at     = @ts
     WHERE id = @id`,
  ).run({
    id,
    status: status ?? null,
    progress: progress ?? null,
    error: error ?? null,
    set_error: error === undefined ? 0 : 1, // null clears a previous error
    indexed_sha: indexedSha ?? null,
    chunk_count: chunkCount ?? null,
    ts: nowIso(),
  });
  return rowToRepo(db.prepare('SELECT * FROM repos WHERE id = ?').get(id));
}

module.exports = {
  createRepo,
  listRepos,
  getRepoById,
  findByFullName,
  deleteRepo,
  updateIndexStatus,
  rowToRepo,
};
