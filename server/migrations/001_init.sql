PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  grade INTEGER NOT NULL CHECK (grade IN (7, 8, 9)),
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme_style TEXT NOT NULL DEFAULT 'tech' CHECK (theme_style IN ('tech', 'realistic')),
  theme_mode TEXT NOT NULL DEFAULT 'light' CHECK (theme_mode IN ('light', 'dark', 'system'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS login_failures (
  identifier TEXT PRIMARY KEY COLLATE NOCASE,
  attempts INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  name_zh TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS textbook_versions (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  name_zh TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified'))
);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  textbook_version_id TEXT NOT NULL REFERENCES textbook_versions(id),
  grade INTEGER NOT NULL CHECK (grade IN (7,8,9)),
  title_zh TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_points (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id),
  title_zh TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  knowledge_point_id TEXT REFERENCES knowledge_points(id),
  prompt_zh TEXT NOT NULL,
  question_type TEXT NOT NULL,
  answer_key TEXT NOT NULL,
  explanation_zh TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS words (
  id TEXT PRIMARY KEY,
  spelling TEXT NOT NULL,
  ipa TEXT NOT NULL,
  meaning_zh TEXT NOT NULL,
  part_of_speech TEXT NOT NULL,
  example_en TEXT NOT NULL,
  example_zh TEXT NOT NULL,
  image_path TEXT,
  association_note_zh TEXT NOT NULL,
  grade INTEGER NOT NULL CHECK (grade IN (7,8,9)),
  unit_key TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0,1))
);

CREATE TABLE IF NOT EXISTS learning_records (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  activity_kind TEXT NOT NULL,
  activity_key TEXT NOT NULL,
  outcome TEXT NOT NULL,
  score_earned INTEGER,
  score_possible INTEGER,
  activity_day TEXT NOT NULL DEFAULT (date('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (score_earned IS NULL OR score_earned >= 0),
  CHECK (score_possible IS NULL OR score_possible > 0)
);
CREATE INDEX IF NOT EXISTS idx_learning_user_time ON learning_records(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_visit_once_daily ON learning_records(user_id, subject_id, activity_day)
  WHERE activity_kind = 'subject_visit';

CREATE TABLE IF NOT EXISTS answer_attempts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id),
  submitted_answer TEXT NOT NULL,
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_attempts_user_correct ON answer_attempts(user_id, is_correct, created_at DESC);

CREATE TABLE IF NOT EXISTS word_memory_records (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_id TEXT NOT NULL REFERENCES words(id),
  recognizes INTEGER NOT NULL DEFAULT 0 CHECK (recognizes IN (0,1)),
  recalls INTEGER NOT NULL DEFAULT 0 CHECK (recalls IN (0,1)),
  spells INTEGER NOT NULL DEFAULT 0 CHECK (spells IN (0,1)),
  uses_in_context INTEGER NOT NULL DEFAULT 0 CHECK (uses_in_context IN (0,1)),
  mastery_level INTEGER NOT NULL DEFAULT 0 CHECK (mastery_level BETWEEN 0 AND 4),
  next_review_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, word_id)
);

CREATE TABLE IF NOT EXISTS review_plans (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_id TEXT NOT NULL REFERENCES words(id),
  due_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_review_due ON review_plans(user_id, due_at);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  title_zh TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS experiment_completions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  experiment_id TEXT NOT NULL REFERENCES experiments(id),
  completed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  title_zh TEXT NOT NULL,
  description_zh TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_achievements (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES achievements(id),
  earned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS point_entries (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_key TEXT NOT NULL,
  points INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, source_type, source_key)
);

INSERT OR IGNORE INTO subjects(id, name_zh) VALUES
  ('english','英语冒险岛'), ('math','数学挑战岛'), ('biology','生物科学馆'),
  ('physics','物理探索馆'), ('chemistry','化学实验室');

INSERT OR IGNORE INTO achievements(id, title_zh, description_zh) VALUES
  ('first_launch','初次启航','完成注册，开启科创宇宙之旅。'),
  ('five_subjects','学科探索者','首次走进五大学科场馆。');
