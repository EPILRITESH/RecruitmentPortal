-- EPIL master template – core schema (same file runs on Cloudflare D1 and on local node:sqlite).
-- Every process (FMS sheet) shares two tables: records (one row per sheet row) and step_instances
-- (one row per step of a record = the Planned / Actual / Status / Delay block of the sheet).

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,          -- mobile number or email
  email TEXT,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS masters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(type, name)
);

CREATE TABLE IF NOT EXISTS holidays (date TEXT PRIMARY KEY, name TEXT);

-- per-step overrides made in Settings (doer / TAT) – the step list itself lives in project.config.js
CREATE TABLE IF NOT EXISTS step_settings (
  code TEXT PRIMARY KEY,
  doer_role TEXT,
  doer_user_id INTEGER,
  tat_days REAL,
  tat_hours REAL
);

CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  process TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT,
  parent_id INTEGER,                    -- e.g. candidate → requirement
  status TEXT NOT NULL DEFAULT 'Open',  -- Open | Closed | Rejected | Dropped | Hold
  stage TEXT,                           -- name of the waiting step, or how it ended
  fields TEXT NOT NULL DEFAULT '{}',    -- JSON of the process fields
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  closed_at TEXT,
  UNIQUE(process, code)
);
CREATE INDEX IF NOT EXISTS idx_records_process ON records(process, status);
CREATE INDEX IF NOT EXISTS idx_records_parent ON records(parent_id);

CREATE TABLE IF NOT EXISTS step_instances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER NOT NULL,
  step_code TEXT NOT NULL,
  planned_at TEXT,
  actual_at TEXT,
  state TEXT NOT NULL DEFAULT 'pending', -- pending | done | cancelled
  result TEXT,
  remark TEXT,
  data TEXT,                             -- JSON of the step fields
  delay_hours REAL,
  done_by INTEGER,
  follow_ups INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(record_id, step_code)
);
CREATE INDEX IF NOT EXISTS idx_si_pending ON step_instances(state, planned_at);

CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER,
  action TEXT NOT NULL,
  detail TEXT,
  user_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_record ON activity(record_id);

-- uploads when R2 is not enabled (D1 rows are limited to ~2 MB)
CREATE TABLE IF NOT EXISTS files (name TEXT PRIMARY KEY, type TEXT, size INTEGER, data BLOB NOT NULL, created_at TEXT);
