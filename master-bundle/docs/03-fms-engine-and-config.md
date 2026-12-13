# 03 · FMS engine and `project.config.js`

A Google-Sheet FMS and a portal process are the same thing:

| In the sheet | In `project.config.js` |
|---|---|
| A FMS tab (INWARD FMS, OUTWARD FMS…) | one entry in `processes` |
| The Google Form / first columns (name, mobile, company…) | `fields` |
| `IN-` & row number | `codePrefix` + `codeStart` (issued by the server, never changes) |
| Row 2–5: What / Who / How / When (TAT) | step `name`, `doer`, `how`, `tat` |
| PLANNED n = `WORKDAY.INTL(prev actual, TAT, "0000001", Holidays)` | calculated by `addWorking()` from `tat` + `calendar` + Holidays |
| ACTUAL n = VLOOKUP into the step-update form log | stamped when the doer clicks **Save** in the step window |
| STATUS n (Yes / No / Rejected / Hold…) | `results` |
| `IF(prev status = "Yes", planned, "")` (gates) | `next` / `outcome` on a result |
| Extra columns filled at a step (interview date, joining date) | step `fields` (saved onto the record) |
| QUERY that copies selected candidates into ONBOARDING FMS | `spawn: 'onboarding'` on the result |
| Holidays tab, office hours in C1/B1 | `calendar` + Settings → Calendar & holidays |

## File layout

```js
export default {
  app: { name, short, subtitle, company, logo, timezoneOffsetMin: 330 },
  roles: { admin: 'Admin', recruiter: 'Recruiter', ... },     // 'admin' must exist
  calendar: { workStartHour: 9, workEndHour: 19, weeklyOff: [0] }, // 0 = Sunday
  masters: [{ type: 'company', label: 'Companies' }, ...],      // drop-down lists edited in Settings
  backup: { emails: ['...'], hour: 19 },
  processes: [ { key, label, noun, icon, codePrefix, codeStart, parent?, title, closeWhenStepsDone?, fields, steps } ],
  dashboard: { kpis: [ ... ] },
};
```

### Process

| Key | Meaning |
|---|---|
| `key` | short id used in URLs and the database (`inward`). **Never change it after go-live** |
| `label`, `noun` | menu name ("Outward – Candidates") and one item ("Candidate") |
| `icon` | a lucide icon name from the list in `client/src/config.jsx` (add more there) |
| `codePrefix`, `codeStart` | codes like `OUT-1442`. Use `codeStart` to continue the sheet's numbering |
| `parent` | the process this one belongs to; its `record` field links to the parent |
| `title` | the fields that make the record title ("Accountant – EPIL KOSAMBA") |
| `closeWhenStepsDone` | default `true`: when the last step is done the record is Closed. Set `false` for records that stay open (requirements) |

### Field

`{ key, label, type, required?, list?, search?, unique?, options?, master?, process? }`

| type | input | stored as |
|---|---|---|
| `text`, `textarea` | text box | text |
| `number`, `money` | number (money shows ₹) | number |
| `date`, `datetime` | date / date-time picker | `YYYY-MM-DD` / `YYYY-MM-DD HH:MM` (India time) |
| `phone` | mobile | last 10 digits |
| `email` | email | checked format |
| `select` | drop-down from `options: [...]` or `master: 'type'` | text |
| `record` | pick a record of `process` | record id (shown as its code) |

`list: true` shows the field as a column in the List view. `unique: true` blocks duplicates (e.g. mobile).

### Step

`{ code, name, doer, tat, how?, fields?, planFrom?, optional?, results }`

* `code` is permanent (`S04`, `O3`). The **step number** shown to users is its position in the list, so you can insert a step without renaming codes.
* `doer` is a role. Admins can change the doer role, name a specific person, or change the TAT in **Settings → Step doer & TAT** without a deploy.
* `tat: { days: n }` = n working days later, at the end of office hours (`workEndHour`). `{ days: 0 }` = the same working day.
  `tat: { hours: n }` = n office hours later, so the time stops at night, on weekly offs and on holidays.
* `planFrom: 'interview_at'`: the step is planned from a date field instead of the previous step. A date-time is used as it is; a plain date gets the TAT added. If the field is edited later, the waiting step moves too.
* `optional: true`: the step is skipped in the normal flow and is reached only through a `next` (e.g. Hold Decision).
* `fields`: inputs asked in the step window. Their values are saved on the record, so later steps, spawns and reports can use them.

### Result: what happens after the doer saves

| Property | Effect |
|---|---|
| *(nothing)* | the next non-optional step is planned |
| `next: 'S09'` (or `['S09','S10']`) | jump to these step(s) — loops are allowed (QC `Rework → O3`) |
| `outcome: 'replan'` | same step stays open and is planned again (TAT from now, or the new date); follow-up count +1 |
| `outcome: 'close'` | record **Closed**, stage = the result |
| `outcome: 'reject'` / `'drop'` / `'hold'` | record **Rejected** / **Dropped** / **Hold**, all waiting steps cancelled |
| `spawn: 'onboarding'` | create a record in that process (same-named fields copied, link field set) and start its flow |
| `requires: ['joining_date']` | the step field must be filled to choose this result |
| `color` | `green`, `amber`, `red`, `blue` or `slate` for badges and buttons |

> Tip: if a "Hold" should come back later, do not use `outcome: 'hold'`. Send it with `next` to an optional decision step (as the recruitment config does with S09), so it stays visible in Looker.

### Dashboard KPIs

```js
{ label: 'Open requirements', process: 'inward', status: 'Open', tone: 'indigo' }   // count of records by status
{ label: 'Selected', process: 'outward', step: 'S08', result: 'Selected', tone: 'green' } // step results in the date range
```

## Engine functions (`server/src/fms.js`)

| Function | Does |
|---|---|
| `stepsOf(process)` | config steps + numbering + Settings overrides |
| `calendar()` / `addWorking(base, tat, cal)` | working-time arithmetic (weekly off, holidays, office hours) |
| `cleanFields()` | type checks, phone normalisation, unique checks, parent checks |
| `createRecord()` / `updateRecord()` | new code, title, activity log, first step planned; date edits re-plan steps |
| `activateStep()` | stores the planned time once (sheets recalculated it on every change) |
| `completeStep()` | role check → actual + delay → step fields → result rule → next steps / close |
| `flowOf()` / `attachFlow()` | per step: done / stopped / progress / late / pending / na + delay days (the sheet view) |
| `listTasks()` | Looker list: due / overdue / upcoming, mine / everyone |
| `importRows()` | migration from the old sheet with step history |

## Worked example: adding a step

The client wants a "Document Verification" step after Joined:

```js
{ code: 'S11A', name: 'Documents Verified', doer: 'hr', tat: { days: 2 }, how: 'Aadhaar, PAN, bank, certificates',
  results: [{ value: 'Verified', color: 'green' }, { value: 'Pending Docs', color: 'amber', outcome: 'replan' }] },
```

Put it after S11 in the `steps` array, run `npm run deploy`, and you are done. Existing records keep their history. Records that finish S11 from now on go to S11A.
