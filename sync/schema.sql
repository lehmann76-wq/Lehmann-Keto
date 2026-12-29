-- Draft migration; do not deploy before authentication and integration tests.
CREATE TABLE IF NOT EXISTS inbox (
  owner_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  payload_json TEXT,
  payload_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  acknowledged_at INTEGER,
  PRIMARY KEY (owner_id, entry_id)
);
CREATE INDEX IF NOT EXISTS inbox_pending ON inbox(owner_id, acknowledged_at, created_at);
-- Purge acknowledged payloads after seven days; retain ID/hash tombstones.
