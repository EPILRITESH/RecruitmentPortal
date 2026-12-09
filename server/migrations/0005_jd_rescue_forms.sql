-- JD library (Inward): one JD per company + department + profile
CREATE TABLE IF NOT EXISTS jds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company TEXT NOT NULL,
  department TEXT,
  profile TEXT NOT NULL,           -- designation / profile name
  experience TEXT,
  qualification TEXT,
  skills TEXT,
  jd_text TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jds_cp ON jds(company, profile);
ALTER TABLE requirements ADD COLUMN jd_id INTEGER;

-- Outward: SR NO from the outward form and the full interview-form answers
ALTER TABLE candidates ADD COLUMN sr_no TEXT;
ALTER TABLE candidates ADD COLUMN form_data TEXT;   -- JSON answers of the interview form
ALTER TABLE candidates ADD COLUMN form_at TEXT;

-- Rescue board: PC follow-up dates on a late step
ALTER TABLE step_instances ADD COLUMN follow1_at TEXT;
ALTER TABLE step_instances ADD COLUMN follow2_at TEXT;
ALTER TABLE step_instances ADD COLUMN follow_remark TEXT;
