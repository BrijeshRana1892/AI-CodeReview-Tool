-- Phase 3-5: review bookkeeping, runtime settings, local vector store
ALTER TABLE repos ADD COLUMN indexed_sha TEXT;

ALTER TABLE reviews ADD COLUMN head_sha TEXT;
ALTER TABLE reviews ADD COLUMN model TEXT;
ALTER TABLE reviews ADD COLUMN trigger_source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE reviews ADD COLUMN auto_post INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reviews ADD COLUMN posted_at TEXT;
ALTER TABLE reviews ADD COLUMN posted_ids_json TEXT;
ALTER TABLE reviews ADD COLUMN post_error TEXT;

CREATE INDEX IF NOT EXISTS idx_reviews_created ON reviews(created_at);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vectors (
  namespace TEXT NOT NULL,
  id        TEXT NOT NULL,
  embedding BLOB NOT NULL,
  metadata  TEXT NOT NULL,
  PRIMARY KEY (namespace, id)
);
