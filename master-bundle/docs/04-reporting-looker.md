# 04 · Reporting and Looker

The old FMS used **Looker Studio** on top of helper tabs (Studio-2.0, PORTAL SUMMARY, DB_Format).
The framework gives you three layers. Use the first two every day and the third for management reports.

## 1. Built-in "Looker – My Tasks" (replaces DB_Format + prefilled form links)

* Shows every step whose planned time has come and has no actual yet: **Due till today**, **Overdue**, **Upcoming**, **All**.
* Each person sees their own work, by role or by the person named in Settings → Step doer. Admins see everyone.
* **Click here** opens the step window: result buttons, the step fields and a remark. Saving stamps the actual time, so nobody types dates.
* The sidebar badge shows the number of due tasks.

## 2. Built-in Dashboard (replaces the Looker deck / PORTAL SUMMARY / MIS)

`GET /api/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD` (default: the last 8 weeks) returns, and the Dashboard page shows:

| Block | Formula |
|---|---|
| KPI cards | from `dashboard.kpis`: records by status, or step results in the date range |
| Plan vs Actual per step | planned = steps planned in the range; actual = steps done in the range; on-time % = done with actual ≤ planned; pending; late = pending with planned < now |
| Weekly table (Mon → Sun, newest first) | planned / actual per step per week; actual < planned is shown red |
| Doer MIS | per person: steps done in the range and the % on time (the MIS score) |
| Late steps by role | open steps past their planned time |

Everything is calculated from `step_instances`. There are no hard-coded ranges, no duplicate rows and no text-summing bugs (see analysis §6, items 8–9).

Add project-specific reports as new routes in `server/src/routes/reports.js` and new cards on the Dashboard. Always count **people/records**, not form submissions.

## 3. Looker Studio (or any BI tool) for management

The daily backup sheet (see `05-backup-recovery-security.md`) holds a clean, readable tab per process
and a "– Steps" tab per process (Code, Step no, Step, Planned, Actual, State, Result, Remark, Delay hours, Done by).
That is the perfect Looker Studio source:

1. Looker Studio → **Create → Data source → Google Sheets** → pick "<Portal> – Backup" → the tab, e.g. `Outward – Candidates – Steps`. Tick "Use first row as headers".
2. Add calculated fields as needed:
   * `On time = IF(Actual <= Planned, 1, 0)`
   * `Week = WEEK(Planned)`, with weeks starting Monday in the report settings
3. Blend the process tab with its Steps tab on `Code` to report by company, source, department and so on.
4. The sheet refreshes every evening at 7 PM, so the Looker report is never more than one day old.

> Live (real-time) Looker Studio is possible too: give a read-only reporting user a JSON endpoint
> or connect through BigQuery. It is rarely needed: the built-in dashboard is live and the sheet is daily.

## Report checklist for a new project

- [ ] KPI cards that management asks for, in `dashboard.kpis`
- [ ] Every step has a sensible TAT, otherwise on-time % means nothing
- [ ] Targets (if any) go into `settings`, not into code
- [ ] One Looker Studio report on the backup sheet, shared view-only
