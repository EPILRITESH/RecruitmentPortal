# 01 · Architecture

## The big picture

```
 Browser (React app)  ──HTTPS──►  Cloudflare Worker  ──►  D1 (SQLite) database
   client/                        server/src/worker.js        tables: users, records, step_instances …
   – same screens for              – Express app (app.js)     ──►  R2 (optional, uploaded files)
     every process                 – FMS engine (fms.js)
   – reads /api/config             – serves the React files
                                     from static-bundle.js
                       ▲
 Google Apps Script ───┘  GET /api/backup/export (X-Backup-Key) every day at 7 PM
   → Google Sheet tabs + dated .xlsx in Drive + email      → Looker Studio can read this sheet
```

* **One codebase, two runtimes.** Locally the same Express app runs on Node with a SQLite file
  (`server/src/index.js`, `node:sqlite`). Live it runs inside a Cloudflare Worker with D1
  (`server/src/worker.js`). `db.js` hides the difference: every query goes through `all`, `get`, `run` and `batch`.
* **Config-driven.** `server/project.config.js` describes the app name, roles, drop-down masters,
  processes (FMS tabs), their fields, steps and results, and the dashboard KPIs. The server checks
  input against it, and the client draws its menus, forms, sheets and guide from `GET /api/config`.
  No screen is hard-coded to a process.
* **Generic tables.** Every process uses the same two tables, so a new process never needs a migration:

| Table | One row = | Key columns |
|---|---|---|
| `records` | one row of an FMS sheet (a requirement, candidate, order…) | `process`, `code` (IN-1), `title`, `status` (Open/Closed/Rejected/Dropped/Hold), `stage`, `fields` (JSON), `parent_id` |
| `step_instances` | one step block (Planned/Actual/Status/Delay) of one record | `record_id`, `step_code` (unique together), `planned_at`, `actual_at`, `state` (pending/done/cancelled), `result`, `remark`, `delay_hours`, `done_by`, `data` |
| `step_settings` | admin override of a step's doer / TAT | `code`, `doer_role`, `doer_user_id`, `tat_days`, `tat_hours` |
| `activity` | audit log line | `record_id`, `action`, `detail`, `user_id`, `created_at` |
| `users` | a person who logs in | `login`, `role`, `password_hash`, `must_change_password`, `failed_logins`, `locked_until` |
| `masters` | a drop-down value | `type`, `name`, `active` |
| `holidays`, `settings`, `files` | calendar, key/value settings (backup key, JWT secret), small uploads | |

## Folder map (template)

```
server/
  project.config.js      what this portal is (edit per project)
  migrations/0001_core.sql  database tables (D1 + local)
  src/app.js             Express app, security headers, default admin, route order
  src/auth.js            passwords (PBKDF2), JWT, roles, lock-out
  src/db.js              D1 / node:sqlite adapter, now(), logActivity, httpError
  src/fms.js             THE ENGINE – codes, field checks, planned dates, step completion, sheet flow, Looker tasks, import
  src/routes/core.js     /config, /auth/login, /me, users, masters, calendar, holidays, step overrides, backup key
  src/routes/records.js  /records/:process (list, detail, create, edit, delete), /tasks, /steps/:id/complete, /import/:process
  src/routes/reports.js  /dashboard (KPIs, plan vs actual, weekly, MIS)
  src/routes/backup.js   /backup/export (for the Apps Script)
  src/worker.js / index.js  Cloudflare / Node entry points
  src/demo-data.js       sample data for any config
client/src/
  config.jsx             loads /api/config, icon list
  api.js                 fetch wrapper, date and money formats
  components/ui.jsx      design-system components (Button, Card, Modal, Badge, Stat, Tabs, Field…)
  components/Layout.jsx  sidebar + page shell
  components/FmsSheet.jsx, StepModal.jsx, RecordForm.jsx, fields.jsx, ChangePassword.jsx
  pages/                 Login, Dashboard, Looker, Records, RecordDetail, Settings, Guide
```

## Request flow: "Click here" on a waiting step

1. Looker calls `GET /api/tasks?when=due` and gets the pending `step_instances` whose planned time has come, filtered to the user's role or the person named in Settings.
2. The doer picks a result. `POST /api/steps/:id/complete` → `completeStep()`:
   * checks the role and the `requires` fields, stamps `actual_at = now`, the result, the remark, `done_by` and the delay;
   * copies the step fields (e.g. `joining_date`) onto the record;
   * runs the result rule: `next` / `outcome` / `spawn`;
   * activates the next step(s), and `addWorking()` calculates the planned time from the calendar;
   * updates the record's `stage`/`status` and writes `activity`.
3. The sheet view and dashboard read the same `step_instances`, so every screen agrees.

## Why this design

| Sheet problem (from `fms-analysis/`) | Portal answer |
|---|---|
| IDs come from row numbers (`ROW()+98`), and sorting breaks history | Server-issued codes. Steps keyed by record id |
| Actual = VLOOKUP into a form log, duplicates, wrong first match | One row per (record, step), unique index, update in place with audit |
| 200k formulas, slow recalculation, formula drift between rows | Planned date calculated once in code, the same rule for every row |
| Shared mailboxes, anyone can overwrite formulas | Personal logins, roles, nothing editable except through the app |
| Hard-coded ranges (`BK7:BK15`) silently cut reports | Reports are SQL over all rows |
| Holidays tab empty / ignored | Holidays + weekly off + office hours used for every planned date |
