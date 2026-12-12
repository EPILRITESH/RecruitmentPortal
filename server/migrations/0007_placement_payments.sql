-- Placement Payment module (the FMS "Placement Payment" tab: payments to placement agencies / platforms per placed candidate)
CREATE TABLE IF NOT EXISTS placement_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  candidate_name TEXT,
  posted_date TEXT,
  closed_date TEXT,
  amount REAL,
  invoice TEXT,
  invoice_file TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
