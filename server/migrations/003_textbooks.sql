CREATE TABLE IF NOT EXISTS english_textbooks (
    id TEXT PRIMARY KEY,
    metadata_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS english_textbook_entries (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES english_textbooks(id),
    unit_no INTEGER NOT NULL CHECK(unit_no > 0),
    sort_order INTEGER NOT NULL,
    entry_json TEXT NOT NULL,
    UNIQUE(book_id, sort_order)
);
CREATE INDEX IF NOT EXISTS idx_textbook_unit ON english_textbook_entries(book_id, unit_no, sort_order);
