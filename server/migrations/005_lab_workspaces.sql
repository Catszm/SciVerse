CREATE TABLE lab_workspaces (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id TEXT NOT NULL CHECK(subject_id IN ('physics','chemistry','biology')),
    title TEXT NOT NULL,
    scene_json TEXT NOT NULL,
    notes TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK(revision > 0),
    updated_at TEXT NOT NULL,
    PRIMARY KEY(user_id, subject_id)
);
