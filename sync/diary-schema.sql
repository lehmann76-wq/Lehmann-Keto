CREATE TABLE IF NOT EXISTS diary_versions (
 revision INTEGER PRIMARY KEY CHECK(revision > 0),
 payload TEXT NOT NULL,
 created_at TEXT NOT NULL
);
