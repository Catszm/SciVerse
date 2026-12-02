CREATE TABLE IF NOT EXISTS science_reports (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  experiment_id TEXT NOT NULL REFERENCES experiments(id),
  submission_id TEXT NOT NULL,
  request_json TEXT NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, submission_id)
);
CREATE INDEX IF NOT EXISTS idx_science_reports_user ON science_reports(user_id, id DESC);
