-- Every interview-form submission (common link, personal link, old Google Form import).
-- candidate_id is set once it is matched to an outward entry (by mobile).
CREATE TABLE IF NOT EXISTS form_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mobile TEXT,
  name TEXT,
  form_data TEXT,
  form_at TEXT,
  candidate_id INTEGER,
  source TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_form_sub_mobile ON form_submissions(mobile);
CREATE INDEX IF NOT EXISTS idx_form_sub_cand ON form_submissions(candidate_id);
