ALTER TABLE word_memory_records ADD COLUMN study_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE word_memory_records ADD COLUMN correct_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE word_memory_records ADD COLUMN spelling_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE word_memory_records ADD COLUMN spelling_correct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE word_memory_records ADD COLUMN consecutive_correct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE word_memory_records ADD COLUMN last_studied_at TEXT;
ALTER TABLE word_memory_records ADD COLUMN last_rating TEXT NOT NULL DEFAULT 'fuzzy';

CREATE TABLE english_word_details (
  word_id TEXT PRIMARY KEY REFERENCES words(id) ON DELETE CASCADE,
  memory_method TEXT NOT NULL CHECK(memory_method IN ('scene','compound','story')),
  image_alt TEXT NOT NULL,
  version_label TEXT NOT NULL,
  book_label TEXT NOT NULL,
  unit_title TEXT NOT NULL,
  context_prompt TEXT NOT NULL,
  context_zh TEXT NOT NULL,
  source_url TEXT NOT NULL,
  checked_note TEXT NOT NULL
);
CREATE TABLE english_word_tags (
  word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY(word_id,tag)
);
CREATE TABLE english_levels (
  id TEXT PRIMARY KEY,
  grade INTEGER NOT NULL CHECK(grade IN (7,8,9)),
  region TEXT NOT NULL CHECK(region IN ('village','forest','ocean','city','stars')),
  position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 10),
  title_zh TEXT NOT NULL,
  UNIQUE(grade,position)
);
CREATE TABLE english_level_words (
  level_id TEXT NOT NULL REFERENCES english_levels(id),
  word_id TEXT NOT NULL UNIQUE REFERENCES words(id),
  PRIMARY KEY(level_id,word_id)
);
CREATE TABLE english_word_stars (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level_id TEXT NOT NULL REFERENCES english_levels(id),
  word_id TEXT NOT NULL REFERENCES words(id),
  best_stars INTEGER NOT NULL CHECK(best_stars BETWEEN 0 AND 3),
  PRIMARY KEY(user_id,level_id,word_id)
);
CREATE TABLE english_level_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level_id TEXT NOT NULL REFERENCES english_levels(id),
  best_stars INTEGER NOT NULL CHECK(best_stars BETWEEN 0 AND 3),
  attempts INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  PRIMARY KEY(user_id,level_id)
);
CREATE TABLE english_runs (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_id TEXT NOT NULL REFERENCES words(id),
  level_id TEXT NOT NULL REFERENCES english_levels(id),
  purpose TEXT NOT NULL CHECK(purpose IN ('learn','review')),
  current_step INTEGER NOT NULL DEFAULT 0 CHECK(current_step BETWEEN 0 AND 5),
  created_at INTEGER NOT NULL DEFAULT(unixepoch()),
  expires_at INTEGER NOT NULL DEFAULT(unixepoch()+86400),
  completed_at INTEGER,
  stars INTEGER NOT NULL DEFAULT 0,
  reward INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_english_runs_user ON english_runs(user_id,created_at DESC);
CREATE TABLE english_attempts (
  run_id TEXT NOT NULL REFERENCES english_runs(id) ON DELETE CASCADE,
  step INTEGER NOT NULL CHECK(step BETWEEN 0 AND 4),
  submitted_answer TEXT NOT NULL,
  is_correct INTEGER NOT NULL CHECK(is_correct IN (0,1)),
  self_rating TEXT CHECK(self_rating IN ('unknown','fuzzy','remember')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  PRIMARY KEY(run_id,step)
);
CREATE UNIQUE INDEX idx_english_record_once ON learning_records(user_id,activity_kind,activity_key)
  WHERE activity_kind='word_practice';
CREATE INDEX idx_memory_review ON word_memory_records(user_id,next_review_at);

INSERT OR IGNORE INTO achievements(id,title_zh,description_zh) VALUES
 ('english_first','词海启航','完成第一个英语微关卡。'),
 ('english_master_five','记忆小能手','通过客观练习掌握至少五个单词。');
