-- Review queue: candidates captured automatically (job-portal scraper / webhook / Excel / CVs)
-- wait here until HR checks them and moves them to Outward.
CREATE TABLE IF NOT EXISTS intake (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT, mobile TEXT, email TEXT, source TEXT, requirement_id INTEGER,
  current_company TEXT, experience_years REAL, current_ctc TEXT, expected_ctc TEXT, notice_period TEXT,
  location TEXT, qualification TEXT, skills TEXT,
  resume_path TEXT, resume_url TEXT, resume_text TEXT,
  channel TEXT,                -- scraper | webhook | excel | cv
  external_id TEXT,            -- id on the job portal (to skip the same applicant twice)
  raw TEXT,                    -- everything the capture sent (JSON)
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | rejected
  candidate_id INTEGER, remark TEXT, reviewed_by INTEGER, reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_intake_status ON intake(status);
CREATE INDEX IF NOT EXISTS idx_intake_mobile ON intake(mobile);
