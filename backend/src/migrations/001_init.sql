-- Phase 2 initial schema
CREATE TABLE IF NOT EXISTS repos (
  id              TEXT PRIMARY KEY,
  owner           TEXT NOT NULL,
  name            TEXT NOT NULL,
  full_name       TEXT NOT NULL UNIQUE,
  default_branch  TEXT NOT NULL DEFAULT 'main',
  index_status    TEXT NOT NULL DEFAULT 'pending',
  chunk_count     INTEGER NOT NULL DEFAULT 0,
  index_progress  INTEGER NOT NULL DEFAULT 0,
  index_error     TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_repos_full_name ON repos(full_name);

CREATE TABLE IF NOT EXISTS reviews (
  id           TEXT PRIMARY KEY,
  repo_id      TEXT NOT NULL,
  pr_number    INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'queued',
  summary      TEXT,
  overall_risk TEXT,
  result_json  TEXT,
  metrics_json TEXT,
  error        TEXT,
  created_at   TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (repo_id) REFERENCES repos(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reviews_repo_pr ON reviews(repo_id, pr_number);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status);
