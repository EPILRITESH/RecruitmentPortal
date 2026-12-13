# 07 · Migration playbook: Google Sheets FMS → Cloudflare portal

The recruitment FMS-26 migration is the worked example. Its full study is in `../fms-analysis/RECRUITMENT-FMS-ANALYSIS.md`,
and its step list is in `../fms-analysis/recruitment-steps.json`.

## Phase 1: Study (1–2 days)

Download the workbook as .xlsx and read **formulas**, not just values (exceljs `cell.formula`). For every FMS tab, write down:

| Question | Where to look | Goes into |
|---|---|---|
| What is one row? What is its ID formula? | column A/B (`"IN-"&ROW()+98`) | `process.key`, `codePrefix`, `codeStart` (continue the numbering) |
| Which columns come from the intake form? | the `INDEX(form!A2:X)` / QUERY at the top | `fields` |
| Steps: what, who, how, TAT | header rows 1–5 | `steps[].name / doer / how / tat` |
| Planned formula | PLANNED n cells (`WORKDAY.INTL(…)`) | `tat`, `planFrom`, `calendar` |
| Gate: when is the next step planned? | `IF(status="Yes", …)` | `results[].next / outcome` |
| Values typed at a step (dates, amounts) | extra columns next to a step | step `fields` |
| Where rows move to another tab | QUERY/FILTER into another FMS | `parent` + `spawn` |
| Reports in use | Looker Studio sources, summary tabs | `dashboard.kpis`, custom reports |
| Weaknesses | header TAT ≠ formula TAT, hard ranges, name joins, duplicates | fix them in the config, and tell the owner what changed |

Confirm the list with the process owner. A TAT difference between the header and the formula is a business decision, not a coding one.

## Phase 2: Build (1–3 days)

Follow `06-development-guide.md` steps 2–7. Demo the portal to the doers using their real step names.

## Phase 3: Data migration (half a day)

1. Export each FMS tab to JSON with a small script (exceljs). Map every row to:
   ```json
   {
     "code": "OUT-1442",
     "status": "Open",
     "fields": { "requirement": 12, "name": "Riya Shah", "mobile": "9825102947", "source": "APNA JOB" },
     "steps": {
       "S04": { "planned_at": "2026-11-02 19:00:00", "actual_at": "2026-11-02 15:10:00", "result": "Accepted" },
       "S05": { "planned_at": "2026-11-05 19:00:00" }
     }
   }
   ```
   * `steps` = the PLANNED / ACTUAL / STATUS of each block. Include the **current waiting step** with only `planned_at`, so it appears in Looker.
   * Parent links (`record` fields) hold the **portal id** of the parent. Import parents first, then map their old codes to the new ids.
   * Status: `Open`, `Closed`, `Rejected`, `Dropped` or `Hold`. Use the last result to decide.
2. Load it as admin, up to 2,000 rows per call:
   ```bash
   curl -X POST https://<portal>/api/import/outward \
     -H "Authorization: Bearer <admin token>" -H "Content-Type: application/json" \
     -d @outward-rows.json            # { "rows": [ ... ] }
   ```
   The answer lists `created` and per-row `errors` (missing required field, duplicate mobile…). Fix those rows and send them again.
3. **Reconcile**: compare record counts per status, open steps per step and a sample of 20 records against the sheet. Write the numbers in the go-live note.

## Phase 4: Go-live (1 week)

| Day | Action |
|---|---|
| 0 | Users created, passwords handed out personally, 15-minute training ("Looker → Click here") |
| 0 | Daily Google Sheet backup set up, and the first email received |
| 1–5 | Sheet and portal both updated; differences fixed the same day |
| 5 | Old sheet set to view-only, and a note added on its first tab: "Moved to <portal URL>" |
| 7 | Management reviews the Dashboard / Looker Studio report on the backup sheet |

## Lessons from the recruitment migration

* Match by **mobile number** (last 10 digits), not by name. Names have spelling variants and duplicates.
* Keep the sheet's IDs (`codeStart`) so people can still search by the numbers they know.
* Form answers that belong to a record (e.g. the interview form) are matched by mobile within a date window around the record date, so old forms are not attached to new records.
* The sheet hides mistakes (e.g. agency payment summed a text column, so it was always 0). Tell the owner when the portal's numbers differ and why.
* Move everything the team looks at daily. Leave dead tabs (old form responses, pivot tables) behind.
