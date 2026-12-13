# FMS-26 Recruitment: analysis of the Google Sheets system

**Status:** reference document ("existing FMS project for analysis") for the EPIL master framework
**Sources studied (read-only):**

| File | What it is |
|---|---|
| `FMS-26 RECRUITMENT 2026 (2).xlsx` (5.7 MB, 35 tabs) | Main recruitment FMS: inward (requirements), outward (candidates), onboarding and retention, the step-update log, report and Looker source tabs |
| `FMS-26B INTERVIEW GOOGLE FORM 2026.xlsx` (1.3 MB, 15 tabs) | Interview form FMS: candidate self-filled interview form plus one PC-verification step |
| `recruitmentportal` repo | Cloudflare portal that replaced the sheet: `server/src/workflow.js` (S01–S27), `server/src/import-fms26.js` (sheet reader), `routes/deck.js`, `routes/mis.js`, `client/src/pages/Deck.jsx`, `Looker.jsx` |

All formulas below were read from the cells (`cell.formula` / shared formulas) with exceljs. Google-only functions (QUERY, FILTER, IMPORTRANGE, LET, UNIQUE, ARRAYFORMULA with spill) appear in the export as `IFERROR(__xludf.DUMMYFUNCTION("<original formula>"), <cached value>)`. The original formula is the quoted text, and the second argument is the last value Google computed. In this document they are shown unwrapped.

Data volume in this copy (as of 12 Dec 2026):

| Item | Count | Key range |
|---|---|---|
| Requirements (INWARD) | 75 | IN-100 … IN-174 |
| Candidates (OUTWARD) | 1,897 | OUT-1442 onward |
| Joinees (ONBOARDING FMS) | 98 | ONB-71 onward |
| Step submissions (`Data` log) | 6,693 | 23 Jan 2026 – 12 Dec 2026 |
| Interview form responses (26B) | 1,582 | since Dec 2024 |
| Formulas in the main workbook | ~200,000 | of which Studio-2.0 is 104k, INTERVIEW FMS 24 is 41k and OUTWARD FMS is 36k |

---

## 1. Workbook map

### 1.1 Main workbook: FMS-26 RECRUITMENT 2026

"Fill" says who writes the cells: **Form** means a Google Form appends rows, **Doer** means a person types, and **Formula** means it is computed.

| # | Tab | Vis. | Rows × cols in use | Purpose | Fill | Links / key functions |
|---|---|---|---|---|---|---|
| 1 | `INWARD` | visible | 184 × 9 (75 records) | Response tab of the **Requirement form** | Form, plus a formula for B | `B1 = {"SR-NO"; IF(A2:A<>"", ROW(B2:B)+98, "")}` (positional SR no.) |
| 2 | `INWARD FMS` | visible | 337 × 24 | Requirement FMS, steps 1–3 | Formula and Doer (X) | `A7 = INDEX(INWARD!A2:G337,0)` mirrors the form. VLOOKUP into `Data` for actuals. WORKDAY.INTL with `Holidays` |
| 3 | `OUTWARD` | visible | 2,055 × 10 (1,897 records) | Response tab of the **Candidate (outward) form** | Form, plus a formula for C | `C1 = {"SR NO."; ARRAYFORMULA(IF(A2:A="","",MATCH(ROW(A2:A),FILTER(ROW(A2:A),A2:A<>""),0)+1441))}` |
| 4 | `OUTWARD FMS` | visible | 2,527 × 68 | Candidate FMS, steps 4–14 | Formula, Doer (AF remark, AW joining date) | `A8 = INDEX(OUTWARD!A2:H2527,0)`. INDEX/MATCH into INWARD FMS. VLOOKUP into Data. FILTER into ONBOARDING FMS |
| 5 | `FILTERSHEET` | visible | 2,026 × 68 | Static values-only snapshot of OUTWARD FMS, used for manual filtering. Row 7 is `#REF!` | Pasted values | none |
| 6 | `ONBOARDING FMS` | visible | 1,188 × 67 (98 records) | Joinee FMS, steps 15–26 | Formula (QUERY of OUTWARD FMS), Doer (AN, AQ) | QUERY, MAXIFS, FILTER, XLOOKUP into Data |
| 7 | `Data` | visible | 6,989 × 35 | **Step-update log**: response tab of the single "step done" Google Form | Form | `A3 = B&"-"&C`, `AI2 = B&"-"&C` (U-code), `R` = combined final interview result |
| 8 | `Studio-2.0` | visible | 7,035 × 21 | Event table (one row per Data submission, enriched). **Main Looker Studio source** | Formula | `QUERY(Data!B3:D,"select * where B is not null order by D")` + XLOOKUP into STEPS, Data and the FMS tabs |
| 9 | `STEPS` | visible | 40 × 4 | Step-code → name list, with the "LOOKER NAME" used in the deck | Formula (A:C) + Doer (D) | `QUERY({'Steps Directory_INWARD & OUTWAR'!A1:C; 'Steps Directory'!A3:C}, "select * where Col1 is not null",1)` |
| 10 | `Steps Directory_INWARD & OUTWAR` | hidden | 16 × 7 | Config for steps 1–15: name, how, step code, planned/actual range, UID range, task QUERY text, doer | Doer | Text consumed by `DB_Format_INWARD` / `DB_Format_outward` |
| 11 | `Steps Directory` | visible | 13 × 7 | The same config for onboarding steps 15–26 | Doer | Consumed by `DB_Format` |
| 12 | `DB_Format_INWARD` | hidden | 30 × 14 | Pending-task list for inward steps (Looker task page) | Formula | stacked `QUERY({UID, Planned, Actual}, <Steps Directory query>)` |
| 13 | `DB_Format_outward` | visible | 2,016 × 16 | Pending-task list for outward steps | Formula | same pattern |
| 14 | `DB_Format` | visible | 1,136 × 15 | Pending-task list for onboarding steps | Formula | same pattern, + XLOOKUP staff status |
| 15 | `Rescue Sheet -FMS 26` | visible | 30 × 82 | Overdue list per step, with manual Follow-1 / Follow-2 dates | Formula + Doer | `QUERY(<FMS>!Planned:Delay, "select Planned, Delay where Actual is null and Planned < date '<today>'")` |
| 16 | `PORTAL SUMMARY` | visible | 500 × 9 | Weekly × source matrix (outward / interview / selection / agency payment) for the deck | Formula | LET + MAKEARRAY + LAMBDA + SWITCH over Studio-2.0 |
| 17 | `MONTHWISE RETATION` | visible | 8 × 25 | Names retained per month (columns = months) | Formula | `UNIQUE(FILTER(Studio!J, Studio!H="YES", Studio!Q=<month>))` |
| 18 | `Retention summary` | visible | 1,000 × 4 | 90-day retained names + date + month | Formula | `QUERY('ONBOARDING FMS'!B6:BK,"select B,AS where AT='Yes'",1)` |
| 19 | `RETENTION` | visible | 15 × 12 | Month-wise selection / not-join / 30-60-90 day retention % | Formula | COUNTIFS on ONBOARDING FMS (ranges truncated, see §6) |
| 20 | `Placement Payment` | visible | 1,000 × 8 | Agency payment per joinee | Formula + Doer (G invoice) | `QUERY('ONBOARDING FMS'!A7:AO1000,"SELECT D,C,B,A,AL,AO")` |
| 21 | `Portal Payment` | visible | 113 × 14 | Job-portal subscription / post payments (Apna, LinkedIn …) | Form | `I2 = TEXT(D,"MMM.YY")` |
| 22 | `DB_PAYMENT` | visible | 1,000 × 10 | Union of both payment tabs, the Looker payment source | Formula | `QUERY({Placement Payment; Portal Payment}, "select * where Col1 is not null")` + month number |
| 23 | `INTERVIEW FMS 24` | visible | 2,195 × 31 | Copy of the 26B interview FMS | Formula | `IMPORTRANGE("<26B url>", " INTERVIEW FMS!A1:AD")` |
| 24 | `Recruiter Onboarding Form` | visible | 1,001 × 16 | Form: joinee IT/admin onboarding (phone, email, laptop, buddy, SIM, travel, stay, food) | Form | `N2 = "Sr-"&ROW()-1` |
| 25 | `Auto Recruiter Onboarding Form` | visible | 21 × 6 | Printable card for one onboarding-form row (pick Sr-n in E2) | Formula | `TRANSPOSE(FILTER('Recruiter Onboarding Form'!A2:M21, N2:N21=E2))` |
| 26 | `Onboarding Checklist` | visible | 23 × 13 | Induction tick-boxes per new recruiter (desk, company intro video, buddy + HOD, doer worklist, training, 6-day shadowing, leave policy) | Doer (checkboxes) | none |
| 27 | `PC Checklist` | visible | 16 × 1 | Instructions for the Process Coordinator: per FMS, "are all steps complete" and "were they done on time" | Text | none |
| 28 | `Conversion Rate - Sr.No Month` | hidden | 40 × 28 | Funnel for one requirement (SR in A1): screening → interested → came → rejected / hold / selected | Formula | FILTER + COUNTIFS on OUTWARD FMS (one `#REF!`) |
| 29 | `SCOPE TEMPLATE` | hidden | 136 × 7 | Free-text job scope notes (e.g. electrical engineer duties, leave and notice terms) | Doer | none |
| 30 | `Holidays` | hidden | 1 × 2 | Holiday list for WORKDAY.INTL. **Empty**: only the hint "<---You can type the dates of the holidays here" in B1 | Doer | referenced as `Holidays!A:A` |
| 31 | `Setup` | hidden | 1 × 4 | Leftover from the "BMP Formulas" add-on template | none | none |
| 32–35 | `Form responses 33/49/50`, `Pivot Table 2` | 2 hidden | 1 row each / empty | Abandoned untitled forms and an empty pivot | none | none |

### 1.2 Interview workbook: FMS-26B INTERVIEW GOOGLE FORM 2026

| Tab | Vis. | Purpose | Fill / formulas |
|---|---|---|---|
| `PC Checklist` | visible | PC rules: every interview walk-in is entered here, all steps planned and actual on time, remind the doer, then do PC verification | Text |
| `DOER CHEK LIST` | hidden | "Take the details of whoever fills the form and give them to Sir" | Text |
| ` google form` (leading space) | visible | **Interview form** responses (1,582), 34 questions | Form; `AH2 = "Sr-"&ROW()-1` |
| ` INTERVIEW FMS` | visible | One-step FMS: B:Y = form answers, Z = `ID-n`, AA:AD = Step 1 PC Verification (Planned / Actual / Status / Time Delay) | `A7 = INDEX(' google form'!A1:X1695,0)`, `Z8 = "ID-"&ROW()-7` |
| `Auto Resume` | visible | Printable bio-data for one candidate (choose Sr-n) | `TRANSPOSE(FILTER(' google form'!A2:AG, AH=E2))` |
| `DB_Format` | visible | Pending PC verifications with prefilled form link | stacked QUERY |
| `Data` | visible | Step log: Unique ID, Stats, Timestamp, Email | Form |
| `Z  INTERVIEW FMS`, `Interview Google form`, `INTERVIEW GOOGLE FORM1`, `Form responses 3/8` | hidden | 2023–2024 versions of the same form (older question set; `Form responses 8` is an old, richer requirement form) | Legacy |
| `Steps Directory`, `Setup`, `Holidays` | hidden | Same config pattern as the main workbook (Holidays empty) | |

### 1.3 How the tabs link

```
Requirement form ─▶ INWARD ──INDEX(…,0)──▶ INWARD FMS (Step 1-3) ──┐
Candidate form   ─▶ OUTWARD ─INDEX(…,0)──▶ OUTWARD FMS (Step 4-14) │  company/designation via INDEX/MATCH on SR
                                              │ QUERY where final = SELECTED
                                              ▼
                                         ONBOARDING FMS (Step 15-26) ──▶ Placement Payment ─┐
Step-update form ─▶ Data (log) ──VLOOKUP(UID&StepCode)──▶ ACTUAL / STATUS of every FMS      ├▶ DB_PAYMENT ─▶ Looker
                        │                                                                  │
                        └─QUERY─▶ Studio-2.0 ──▶ PORTAL SUMMARY, MONTHWISE RETATION ─▶ Looker Studio deck
Portal payment form ─▶ Portal Payment ──────────────────────────────────────────────────────┘
FMS tabs ─QUERY(Steps Directory!F)─▶ DB_Format* (pending tasks + prefilled form link) ─▶ Looker task pages
FMS tabs ─QUERY(planned<today, actual null)─▶ Rescue Sheet (Follow-1 / Follow-2)
26B INTERVIEW FMS ─IMPORTRANGE─▶ INTERVIEW FMS 24
```

The important link is that **every FMS reads its "actual" timestamps from the single `Data` log** by the composite key `UID & "Step N"`. No doer types a date into an FMS tab. They submit the step-update form, normally through a prefilled link from a DB_Format task list.

---

## 2. The workflow

### 2.1 Header block common to every FMS tab (rows 1–6)

| Row | Content | Example (`OUTWARD FMS`) |
|---|---|---|
| 1 | Control cells + **step code** over each step block | `A1 = NOW()` (INWARD uses `TODAY()`), `K1 = "Step 4"`, `O1 = "Step 5"` … |
| 2 | **What**: step name | `K2 = SCREENING` |
| 3 | **Who**: doer | `K3 = KHUSHI`, `AX3 = PC 1` |
| 4 | **How**: method | `MANUAL`, `Google form`, `Goolge sheet`, `MOBILE/WHATSAPP/HOLD AND JOIN` |
| 5 | **When**: TAT in days (or `Same day` / `WHENEVER`) | `O5 = 3`, `AB5 = 10`, `I5 = -2` (before joining) |
| 6 | Column captions | `PLANNED4 / ACTUAL4 / STATUS4 / DELAY4` |
| 7+ | Data. Row 7 often holds the spilling ARRAYFORMULA. Data starts on row 7 or 8 | |

Control cells for the office-hours logic: `INWARD FMS!B1 = 19/24-10/24` (9-hour day), `C1 = 10` (start hour), `D1 = 19` (end hour). In `OUTWARD FMS` B1:D1 are **empty**, so formulas that reference `$C$1` / `$B$1` there subtract 0 (see §6).

Week-off string `"0000001"` in every `WORKDAY.INTL` means **Monday–Saturday working, Sunday off**. The `Holidays!A:A` argument is present in some formulas and missing in others. The Holidays tab is empty anyway.

### 2.2 Formula templates used for planned dates

| Code | Template (simplified) | Meaning | Used by |
|---|---|---|---|
| **P-first** | `IF(A, WORKDAY.INTL(INT(A), n, "0000001", Holidays!A:A) + 18/24, "")` | From the form timestamp: n working days later at 18:00 (n = 1 inward, 0 outward = same day 18:00) | Step 1, Step 4 |
| **P-chain** | `IF(prevActual, WORKDAY.INTL(prevActual, TAT, "0000001") + HOUR(prevActual)/24 + MINUTE(prevActual)/1440, "")` | TAT working days after the previous step's actual time, same clock time | Steps 2, 6, 11, 15–18, 20–21, 23, 25, 26 |
| **P-window** | `IF(AND(HOUR(prev+TAT)>10, HOUR(prev+TAT)<19), prev+TAT, WORKDAY.INTL(INT(prev),1,"0000001",Holidays!A:A) + HOUR(prev+TAT-$C$1)/24 + MINUTE(prev)/1440)` | Intended as "TAT within office hours, otherwise next working day". Adding whole days does not change HOUR(), so the real rule is: **if the previous step was done between 11:00 and 18:59, planned = previous + TAT *calendar* days; otherwise planned = next working day** (the TAT is lost) | Steps 3, 5, 7, 8, 9, 10, 12, 14, 19, 24 |
| **P-anchor** | `WORKDAY.INTL(INT(A), 60, "0000001") + 20/24` / `WORKDAY.INTL(I, 30|60|90, "0000001") + time` | Counted from the joining date (A) or from the Pre-onboarding planned date (I) | Steps 22, 23, 25, 26 |
| **Gate** | `IF(prevStatus = "<value>", <planned formula>, "")` | The step exists only when the previous result leads to it | Steps 5, 6, 7, 8, 9, 10, 11, and onboarding rows gated on `AQ="Yes"` |

**Actual** (identical in every block, one ARRAYFORMULA in row 7):

```
=IF(ISBLANK($A$8:$A2527), "",
    IFNA(VLOOKUP($BJ$8:$BJ2527 & $K$1, {Data!$B:$B & Data!$C:$C, Data!$D:$D}, 2, FALSE), ""))
```

This takes the UID of the row, appends the step code from row 1 ("Step 4"), and looks up the **first** matching submission in the `Data` log, returning its form timestamp.

**Status**: either `IF(Actual<>"", "Done", "")`, or a second VLOOKUP returning that step's status column of `Data` (e.g. `{Data!B&Data!C, Data!J}` for screening).

**Delay** (one formula per row):

```
=IF(Planned, IF(Actual<>"", IF(Actual>Planned, Actual-Planned, ""), $A$1-Planned), "")
```

Delay is a day fraction (formatted as duration). For a done step it is lateness, or blank if done early. For an open step it is `NOW() - Planned`, which is negative while the step is not yet due.

### 2.3 Inward (requirement) steps: `INWARD FMS`

Record = one requirement row from the Requirement form. UID `T = "IN-" & SR`.

| Step | Name (row 2) | Who (row 3 / Steps Directory) | How | TAT (row 5) | Columns | Planned formula | Actual / status |
|---|---|---|---|---|---|---|---|
| 1 | Checklist updated | KHUSHI / SANJAY | Google form | Same day | H:K | P-first: `WORKDAY.INTL(INT(A7),1,"0000001",Holidays!A:A)+18/24` (next working day 18:00) | I = Data D for `IN-n & "Step 1"`, J = "Done" |
| 2 | Enquiry posted in 6 days | KHUSHI / SANJAY | Manual (post on job portals) | 3 | L:O | P-chain: `WORKDAY.INTL(I7, L$5, "0000001", Holidays!A:A)+HOUR(I7)/24+MINUTE(I7)/1440` | M = Data D, N = "Done" |
| 3 | Verification (PC) | PC1 / PC | Google sheet | 1 | P:S | P-window on M with `$B$1` (9 h) | Q = Data D, R = "Done" |

Other columns: `U = TEXT(A,"MMM.YY")`, `V` = week range Mon–Sun, `W = "WEEK-"&WEEKNUM(A,2)`, `X INWARD STATUS` = manual **DONE / HOLD / PENDING** (57 / 5 / 13). X is the only "record closed" flag for a requirement. Nothing links it to the number of joinees.

### 2.4 Outward (candidate) steps: `OUTWARD FMS`

Record = one candidate submitted through the Candidate form (`B` = requirement SR, `C` = candidate SR, D name, E source/"candidate from", F consultancy e-mail, G mobile, H resume link). `I:J = INDEX('INWARD FMS'!E:F, MATCH(B, VALUE('INWARD FMS'!B:B), 0))` pulls company + designation. UID `BJ = "OUT-" & C`.

| Step | Name | Who | How | TAT | Columns | Planned (gate → base) | Actual / result (Data column) |
|---|---|---|---|---|---|---|---|
| 4 | Screening | KHUSHI | Manual | Same day | K:N | P-first with n = 0 → **same day 18:00** | L = Data D; M = Data J: ACCEPTED 1,350 / REJECTED 546 |
| 5 | Interested or not | KHUSHI | Manual (call) | 3 | O:R | `M="ACCEPTED"` → P-window on L | P = D; Q = Data H: INTERESTED / NOT INTERESTED |
| 6 | Fill Google form / resume attached / printout | KHUSHI | Manual | 4 | S:V | `Q="INTERESTED"` → P-chain on P | T = D; U = Data K: Form Filled / Form Not Filled |
| 7 | If interested, come or not | KHUSHI | Manual | 2 | W:AA (Z = remark) | `U="Form Filled"` → P-window on T | X = D; Y = "Done"; Z = Data M: Come / Not Come / Position Close |
| 8 | Interview result | KHUSHI | Manual | 10 | AB:AE (AF = "Remark future hold", manual) | not `Not Come`/`Position Close` → P-window on X | AC = D; AD = Data N: SELECTED / REJECTED / Hold / Future Hold |
| 9 | If hold, ask Ritesh Sir for status | KHUSHI | Mobile / WhatsApp / hold and join | 15 | AG:AJ | `AD="HOLD"` → P-window on AC (row 7 has the condition inverted) | AH = D (only if AD = Hold); AI = Data O: SELECTED / REJECTED |
| 10 | 2nd interview (hold) | KHUSHI | Manual | 15 | AK:AN | not `AI="REJECTED"` → P-window on AH | AL = D (only if AI = SELECTED); AM = Data P |
| 11 | Final select or reject | KHUSHI | Manual | 6 (formula uses **1**) | AO:AR | `OR(AD,AM,AI = "SELECTED")` → `WORKDAY.INTL(AC,1)+time` (from the interview actual) | AP = D; AQ = Data Q: SELECTED / REJECTED |
| 12 | If selected, send e-mail to consultancy | KHUSHI | Google sheet | 1 | AS:AV | P-window on AO (window test `HOUR>0.375 AND HOUR<10`) | AT = D; AU = Data S: SEND |
| (13) | Joining date | KHUSHI | Manual | 1 | AW | none (typed date). Steps Directory calls Step 13 "90 DAY REPLACEMENT" with range AV:AW, but no such block exists | Typed in AW |
| 14 | Verification (PC) | PC 1 | Google sheet "(AC+1)" | 1 | AX:BA | P-window on **AC** (interview actual) | AY = D; AZ = "Done" |

Reference columns: `BB ACTUAL15` = the 90-day actual from ONBOARDING FMS for the same **name**, via `INDEX(FILTER('ONBOARDING FMS'!AS8:AS50, B8:B50 = D, (AQ="Yes")+(AX="Yes")+(BB="Yes")>0),1)`. `BC = IF(BB<>"","Retained","")`. `BD Charges`. `BI = SR&"-"&Name`. `BK` month, `BL` week range, `BM` week, `BN` Indian-FY quarter (`MONTH>=4 → Q(INT((m-4)/3)+1)`). `BO Interview = IF(AD<>"",1,0)`. `BP` selected month `TEXT(AC,"MMM.YY")`.

### 2.5 Onboarding and retention steps: `ONBOARDING FMS`

Record = one finally selected candidate. `B7:H` is a single QUERY:

```
=QUERY({OUTWARD FMS D, E, J, I, M, AQ, AC},
       "select Col1..Col7 where Col6 = 'SELECTED' order by Col7", 0)
```

That gives name, source, designation, company, screening status, final status and interview date. `A` (joining date) = `MAXIFS('OUTWARD FMS'!AP:AP, 'OUTWARD FMS'!D:D, B)`. Row 7 uses AW (typed joining date) and later rows use **AP (final-select actual)**, both matched by name. UID `BJ = "ONB-" & (ROW()+63)`. `BH` = interview date via `FILTER('OUTWARD FMS'!AC, AQ="SELECTED", D=B)`. BK:BO (month / week / quarter / month no.) are keyed on **BH**, not on the joining date.

| Sheet step | Name | Who | TAT (row 5) | Columns | Planned (actual formula) | Result source |
|---|---|---|---|---|---|---|
| 15 | Pre onboarding | HR (Steps Dir.: Meet) | −2 | I:L | `WORKDAY.INTL(A, -2, "0000001") + time(A)`: 2 working days **before joining** | J = Data D; K "Done" |
| 16 | Day 1 orientation / induction / HR overview | HR | 2 | M:P | P-chain on J (+2) | N = D; O "Done" |
| 17 | Training | HR | 6 | Q:T | `AQ="Yes"` gate (most rows) → P-chain on N (+6) | R = D |
| 18 | Joining form, documentation & company accessories provided | HR | 6 | U:X | P-chain on R (+6), some rows gated on `AQ="Yes"` | V = D |
| 19 | 6-day follow-up | HR | 6 | Y:AB | P-window on **U** (step 18 *planned*) | Z = D |
| 20 | Candidate feedback form filled or not | HR | 1 | AC:AF | P-chain on **U** (+1) | AD = D |
| 21 | MIS scoring add | EA (Sapna) | 1 | AG:AJ | P-chain on AC (+1) | AH = D |
| 22 | Placement agency payment | HR | 75 (formula **60**) | AK:AP | `WORKDAY.INTL(INT(A), 60, "0000001") + 20/24` | AL = D; AM "Done"; **AN PAYMENT** manual Done / Pending / Left; **AO Amount** = `XLOOKUP(BJ & "Step 22", Data!B&Data!C, Data!AH)` |
| (no no.) | Staff on boarding | maitri | 15 days | AQ (header "Remark7") | none | Manual **Yes / No / Left** (51 / 3 / 39). Also used as a gate for later steps |
| 23 | 90 days follow-up, is the candidate there | HR | 90 | AR:AU | `WORKDAY.INTL(I, 90, "0000001")+time`: 90 **working** days after the pre-onboarding *planned* date | AS = D; AT = Data AC: Yes / No |
| 25 | 30 days follow-up | HR | 30 | AV:AY | `WORKDAY.INTL(I, 30, …)` | AW = D; AX = Data AF: Yes / No |
| 26 | 60 days follow-up | HR | 60 | AZ:BC | `WORKDAY.INTL(I, 60, …)` | BA = D; BB = Data AG: Yes / No |
| 24 | Verification (PC) | PC 1 | 1 | BD:BG | P-window on AS (90-day actual) | BE = D; BF "Done" |

### 2.6 Interview form FMS (26B): ` INTERVIEW FMS`

| Step | Name | Who | How | TAT | Columns | Planned | Actual |
|---|---|---|---|---|---|---|---|
| 1 | PC verification of the interview form entry | PC 1 | Google sheet | 1 | AA:AD | `WORKDAY.INTL(A8, AA$6, "0000001") + time(A8)` | `VLOOKUP(Z, {Data!A, Data!C}, 2, 0)` (key = `ID-n` only, no step code), AC "Done" |

### 2.7 Follow-up logic

- **No automatic reminders.** Follow-up is a person (the PC) looking at three views:
  1. `DB_Format*` lists every step with a planned date and no actual (`where Col3 is null and Col1 is not null and Col2 is not null`). `For PC = IF(Planned < NOW(), "Yes", "No")` flags the overdue ones, and `Link` is a prefilled step-update form URL.
  2. `Rescue Sheet -FMS 26` has one QUERY per step: `select Planned, Delay where Actual is null and Planned < date '<TODAY>'`, followed by two manual columns **FOLLOW-1** and **FOLLOW-2** (dates when the doer was chased).
  3. `PC Checklist` rules: "all steps complete or not" and "done on time or not" for each FMS.
- Step 9 is itself a follow-up loop ("ask Ritesh Sir"), but the sheet has only one block. A second hold has no place except the free-text remark AF.
- Steps 19, 23, 25 and 26 are time-based follow-ups (6 / 30 / 60 / 90 days).

### 2.8 What ends a record

| End condition | Where it shows | Effect in the sheet |
|---|---|---|
| Screening REJECTED | M | Step 5 planned stays blank because of the `M="ACCEPTED"` gate |
| NOT INTERESTED | Q | Step 6 blank (gate) |
| Form Not Filled | U | Step 7 blank (gate) |
| Not Come / Position Close | Z | Step 8 blank (gate) |
| Interview REJECTED / Future Hold | AD | Step 11 never planned (needs SELECTED) |
| Hold → REJECTED | AI | Step 10 blank |
| Final REJECTED | AQ | Not pulled into ONBOARDING FMS |
| Left / not joined | AQ "Left", AT/AX/BB "No" | **Nothing stops later steps.** Gating on `AQ="Yes"` exists in only some rows, so planned dates keep appearing for people who left |
| Requirement closed | INWARD X = DONE / HOLD | Manual. Candidates against it are not affected |

There is no explicit "record status" column for a candidate. The status has to be read from the last filled result. The portal reproduces this with `candidates.status` + `stage` (see §7).

---

## 3. Forms feeding the sheets

| Form | Response tab | Columns | Feeds |
|---|---|---|---|
| **Requirement (inward) form** | `INWARD` | Timestamp, (B SR-NO formula), DATE, REQUIREMENT BY, COMPANY, DESIGNATION, SALARY RANGE, (I SR-NO copy) | INWARD FMS. An older 2024 version (`Form responses 8` in 26B) also asked location, no. of posts, new / replacement, qualification, job timing, week off, gender, experience, work skills and job description |
| **Candidate (outward) form** | `OUTWARD` | Timestamp, SR NO (requirement SR typed by the recruiter), (C candidate SR formula), NAME, CANDIDATE FROM (source / platform / consultancy), EMAIL-ID OF JOB CONSULTANCY, MOBILE NO, RESUME ATTACHED (Drive upload), (J SR copy) | OUTWARD FMS |
| **Step-update form** (one form for all steps, prefilled: `entry.1038273912` = UID, `entry.2138162867` = step code, `entry.1429169621` = status) | `Data` | A UNIQUE (UID-step), B UID, C Step Code, D Timestamp, E Email address (doer login), then one **status question per form section**: F checklist, G enquiry posted, H interested, I PC verification, J screening, K form fill, L come or not, M remark (Come / Not Come / Position Close), N interview status, O if hold, P 2nd hold, Q final result, R FINAL INTERVIEW RESULT (formula), S send e-mail to agency, T 90-day replacement, U PC verification, V pre-onboarding, W orientation, X training, Y joining / documentation / accessories, Z feedback form, AA MIS scoring, AB agency payment, AC 90 days, AD PC verification, AE 6-day follow-up, AF 30 days, AG 60 days, AH AMOUNT, AI U-CODE (formula) | Actual + status of every FMS step; Studio-2.0 |
| **Interview form** (candidate self-fills, 26B) | ` google form` | Timestamp, Employee Name, Contact, Present address, E-mail, Age, Reference?, Position applied, Highest qualification, Year completed, MS Office / Excel?, Google Sheets?, Fresher or experienced, Last company work details / experience / name, Reason for change, Current salary, Expected salary, Family members, Family work details, Vehicle + licence, How will you travel, Travel time, Notice period, Availability to start, Experience aligns with role?, 2nd-last company details … (34 questions, several bilingual English / Hindi) | ` INTERVIEW FMS`, `Auto Resume`; IMPORTRANGE into main `INTERVIEW FMS 24` |
| **Portal payment form** | `Portal Payment` | Timestamp, Post Name, Platform, Posted Date, Closed Date, Payment, Invoice (upload), Candidate Name, (I Month formula) | DB_PAYMENT |
| **Recruiter onboarding form** | `Recruiter Onboarding Form` | Timestamp, Name, Joining Date, Department, Location, Phone Issued, Official Email, Laptop Issued, Buddy Assigned, Sim, Travel Required, Stay Required, Food Arrangement, (N Sr-n) | Auto Recruiter Onboarding Form (print card) |
| Step-update form (26B) | `Data` (26B) | Unique ID, Stats, Timestamp, Email address | ` INTERVIEW FMS` AB |

Who submits: `Data!E` shows six logins: recruiter@ (4,708 submissions), hr@ (1,239), pc1@ (440), pc3@ (263), mis@ (8), pcagarwal@ (2). These are **shared role mailboxes**, not individual users.

---

## 4. Reports and dashboards

All weekly figures run **Monday → Sunday**:

- Week range: `TEXT(d - WEEKDAY(d,2) + 1, "dd/mm/yy") & " to " & TEXT(d - WEEKDAY(d,2) + 7, "dd/mm/yy")`
- Label: `"WEEK-" & WEEKNUM(d, 2)` (Monday-start, week 1 = the week containing 1 Jan). This equals the ISO week in 2026, because 1 Jan 2026 is a Thursday. It differs in years where 1 Jan falls Fri–Sun. The portal uses ISO weeks.
- Month: `TEXT(d,"MMM.YY")` (in Studio `MMM-YY`). Quarter: Indian FY (Apr–Jun = Q1).

### 4.1 Looker Studio "RECRUITMENT DECK – 2026 (VER-2)" and its sources

| Deck page (as rebuilt in `Deck.jsx`) | Sheet source | What it computes |
|---|---|---|
| 1 Actual: recruitment summary | Studio-2.0, INWARD FMS | Scorecards: inward, outward, screening, interview (Come), selection, joined, retained |
| 2 Actual: outward 5×3 / 5×4 | Studio-2.0 (week = WEEKNUM of the log timestamp, i.e. the actual date) | Weekly (5×3 = 5 weeks × outward / interview / selection) and monthly (5×4 also adds retained) counts against **planned targets** (pink columns, typed into Looker): week 45 / 5 / 1 / 1, month 192 / 21 / 4 / 1 |
| 3 Actual: outward candidates | Studio-2.0 J (name) + F / G remarks | Name lists: interviewed, selected, retained |
| 4 Planned: outward 5×3 / 5×4 | OUTWARD FMS planned columns | The same table bucketed by planned date |
| 5 / 6 Actual: onboard 5×3 / 5×4, candidates | Studio-2.0 steps 16 / 17 / 18 / 21 / 23 | HR orientation, training, accessories, MIS scoring, 90-day retained |
| 7-A 5×4 placement weekly | `PORTAL SUMMARY` | Week × source × {NO. OF OUTWARD, NO. OF INTERVIEW, NO. OF SELECTION, AGENCY PAYMENT} |
| 7-B 5×4 placement agency | Studio-2.0 / DB_PAYMENT | Per agency: outward → interview → selection → joined, agency payment |
| 8 Retention name-wise | `Retention summary` | 90-day retained names with date |
| 8-A Monthwise retention | `MONTHWISE RETATION` | Names retained per month |
| 9 Agency payment summary | `DB_PAYMENT` | Placement + portal spend by month and platform |
| Task pages (now `Looker.jsx`) | `DB_Format_INWARD`, `DB_Format_outward`, `DB_Format` | Pending steps per FMS with "Click here" (prefilled form link) and the For-PC flag |

### 4.2 `Studio-2.0` (the event table)

One row per `Data` submission, ordered by timestamp: `A2 = QUERY(Data!B3:D, "SELECT * WHERE B IS NOT NULL ORDER BY D", 1)` gives UID, Step Code and Timestamp. Enrichment per row:

| Col | Formula (simplified) | Meaning |
|---|---|---|
| D STEPS | `XLOOKUP(B, STEPS!C:C, STEPS!D:D)` | Looker step name |
| E SCREENING / F INTERVIEW REMARK / G SELECTION REMARK | `XLOOKUP(T, Data!AI:AI, Data!J / M / N)` | Status of *that* submission |
| H RETAINED | `IFNA(XLOOKUP(T, Data!AI, Data!AC), IFNA(… AF), … AG)` | 90 / 30 / 60-day Yes / No |
| I TYPES | `LEFT(A, SEARCH("-",A)-1)` | IN / OUT / ONB |
| J–M NAME / SOURCE / COMPANY / DESIGNATION | `IFS(I="OUT", XLOOKUP(A,'OUTWARD FMS'!BJ, …), I="ONB", XLOOKUP(A,'ONBOARDING FMS'!BJ, …), I="IN", …)` | Record attributes |
| N AGENCY PAYMENT | `IF(B="Step 22", SUMIFS('ONBOARDING FMS'!AN, BJ, A), 0)` | Sums **AN (text "Done")** instead of AO (amount), so always 0 |
| O / P / Q / R | WEEKNUM / week range / month / month no. of C | Period keys |
| S INWARD NO | `IF(B="Step 1",1,0)` | Counts requirements |
| T U-Code / U U COUNT | `A&"-"&B` / `IF(COUNTIF(T$2:T2,T2)=1,"OK","DUPLICATE")` | Duplicate flag (**520 rows flagged DUPLICATE**) |

### 4.3 `PORTAL SUMMARY` (weekly placement matrix)

- `A2` builds the row labels: every unique week from Studio O sorted by week number, each repeated 4 times (`MAKEARRAY(ROWS(weeks)*4, 1, LAMBDA(r,c, INDEX(weeks, ROUNDUP(r/4,0))))`).
- `B2` cycles the four metric names.
- `C1:I1 = TRANSPOSE(SORT(UNIQUE(FILTER(Studio!K, K<>""))))` gives the sources (APNA JOB, LINKEDIN, NILESH BAROT, RISHI JOBS, STAFF REFERENCE, U N PLACEMENT, WORK INDIA …).
- Each cell is `LET(… SWITCH($B2, …))`:
  - NO. OF OUTWARD = `COUNTIFS(week, wk, source, src, step, "Step 4")`
  - NO. OF INTERVIEW = `ROWS(UNIQUE(FILTER(uid, week=wk, source=src, TRIM(UPPER(interviewRemark))="COME")))`
  - NO. OF SELECTION = the same with `selectionRemark = "SELECTED"`
  - AGENCY PAYMENT = `COUNTIFS(…, step, "Step 22")`. This is a **count, not rupees**.

### 4.4 Retention and conversion

- `RETENTION` (per month Jan–Dec): `C` total selection = `COUNTIFS(ONB!BK, month, ONB!G, "SELECTED")`, `D` not joined = `COUNTIFS(BK, month, O, "<>DONE")`, `F` 30 days = `AX="Yes"`, `H` 60 days = `BB="Yes"`, `J` 90 days = `AT="Yes"`, each with a % of C. **The ranges are `$BK$7:BK15`, so only the first 9 joinees are ever counted.**
- `Retention summary` = `QUERY(ONB!B6:BK, "select B, AS where AT='Yes'")` + month.
- `MONTHWISE RETATION` = per month column, `UNIQUE(FILTER(Studio!J, Studio!H="YES", Studio!Q=<month>))`.
- `Conversion Rate` (hidden): for one requirement SR typed in A1, rows = candidates (FILTER on OUTWARD FMS B), columns = COUNTIFS for ACCEPTED, INTERESTED, COME (`#REF!`), REJECTED, HOLD, SELECTED. Row 1 = SUBTOTAL, row 2 = stage-to-stage %.

### 4.5 Payments

| Tab | Formula | Content |
|---|---|---|
| `Placement Payment` | `QUERY('ONBOARDING FMS'!A7:AO1000, "SELECT D,C,B,A,AL,AO")` + G typed invoice + `H = TEXT(E,"MMM.YY")` | Post (designation), platform, candidate, posted date (= joining date A), closed date (= Step 22 actual AL), amount (AO) |
| `Portal Payment` | Form | Platform subscriptions: e.g. APNA JOB 12,390; LinkedIn posts 387 – 1,644 |
| `DB_PAYMENT` | `QUERY({Placement A:H; Portal B,C,H,D,E,F,G,I}, "select * where Col1 is not null")`, `I = MONTH(DATEVALUE("1-"&SUBSTITUTE(H,".","-")))` | One payment fact table for Looker |

### 4.6 Planned vs actual

There is no single planned-vs-actual tab. "Planned" comes from the FMS planned columns (deck page 4, DB_Format "For PC"), and "actual" comes from Studio-2.0 timestamps. The PC judges on-time-ness from the Delay columns. The portal adds this as `/api/mis` (plan = planned in range, actual = done in range, on_time = delay ≤ 0).

---

## 5. Masters and config tabs

| Tab | Content | Notes |
|---|---|---|
| `Steps Directory_INWARD & OUTWAR` (hidden) | Step 1–15: Step name, How, **Step Code**, Planned/Actual range (e.g. `OUTWARD FMS'!K7:L`), Unique-key range, **Query text** (`select Col1,Col2,'SCREENING','MANUAL' where Col3 is null and Col1 is not null and Col2 is not null label …`), DOER NAME (SANJAY / PC) | Ranges are documentation only and are **stale**: Step 9 says AF:AG (real AG:AH), UID says BK (real BJ), Step 13 "90 DAY REPLACEMENT" has no block |
| `Steps Directory` | Step 15–26, same columns, doer Meet / Sapna / pc | UID range BI (real BJ); Step 25 range repeats Step 24's AU:AV |
| `STEPS` | Union of both directories + **LOOKER NAME** typed in D | Names drift from row 19 on (Step 19 labelled "Provide Accessories", Step 20 "6 Day Follow Up") and Steps 13, 25, 26 have none. `workflow.js` notes it "fixes the swapped/blank names in the old STEPS tab" |
| `Holidays` | Dates in column A | Empty, so WORKDAY.INTL only skips Sundays |
| Doers | No doer master. Names live in header row 3 (KHUSHI, PC1, HR, EA, maitri) and in Steps Directory G (SANJAY, PC, Meet, Sapna) and **disagree** | |
| Platforms / sources | No master. Free text in the Candidate form ("WORK INDIA", "Workindia", "work India" all appear in the interview form) | PORTAL SUMMARY builds its column list with UNIQUE |
| `Setup` | "Install the BMP Formulas add-on" note | Template leftover |
| `PC Checklist` | Per FMS: all steps complete? done on time? | Process rule, not data |
| `DOER CHEK LIST` (26B) | "Collect details of form fillers and give to Sir" | |
| `Onboarding Checklist` | 7 induction checkboxes per new recruiter | Became `onboardings.checklist` (JSON) in the portal |

---

## 6. Pain points and risks seen in the sheet

**Identity and keys**
1. **Row-position IDs.** `SR = ROW()+98` (INWARD), `MATCH(ROW(), FILTER(ROW(), A<>""))+1441` (OUTWARD), `"ONB-"&(ROW()+63)` (ONBOARDING), `"ID-"&ROW()-7` (26B). Deleting or sorting a row renumbers every later record and detaches its `Data` history.
2. **The ONBOARDING rows come from a sorted QUERY** (`order by` interview date) while AN, AQ and the Data lookups sit beside them keyed on a row-based UID. A newly selected candidate with an earlier interview date shifts rows, so manual columns and UIDs point to the wrong person.
3. **Name-based joins**: joining date (`MAXIFS` by name), retention (`FILTER … B=D`), Studio J/K lookups. Namesakes collide and spelling variants miss.
4. **Duplicates**: `Data` has 367 repeated UID+step keys and Studio flags 520 DUPLICATE. VLOOKUP returns the *first* submission, so a corrected later submission is ignored. The same candidate can be entered twice in OUTWARD (the portal deck de-duplicates by mobile + requirement).

**Formula fragility**
5. Formula drift within a column: OUTWARD AG7 plans Step 9 when **not** on hold, while AG8+ plan it when on hold. AA465 compares the status text U instead of the actual X. AO7 differs from AO8+. ONBOARDING has 13 columns with 2–3 variants (gated or ungated on `AQ="Yes"`), and row 69 is `#REF!` in L, AR, AV, AZ.
6. Header TAT ≠ formula TAT: Step 2 "in 6 days" vs TAT 3, Step 11 header 6 vs formula 1, Step 22 header 75 vs formula 60. Retention (Steps 23, 25, 26) counts **working** days from the Pre-onboarding **planned** date, not calendar days from joining.
7. The P-window formula does not do what it intends (see §2.2). The TAT is dropped when the previous step was done outside 11:00–18:59. OUTWARD `$C$1` / `$B$1` are blank. AS/AX test `HOUR < 10` instead of `< 19`.
8. Hard-coded ranges silently truncate: RETENTION `BK7:BK15` (9 rows), OUTWARD BB `AS8:AS50`, Conversion Rate `:1000`, OUTWARD ARRAYFORMULAs `:2527`, ONBOARDING `:1188`. Records beyond them are invisible.
9. Wrong measures: Studio N sums the text column AN (agency payment always 0). PORTAL SUMMARY "AGENCY PAYMENT" counts submissions instead of summing rupees. RETENTION "Not-Join" = step 16 status ≠ "DONE" also counts people not yet due.
10. Prefilled link bug in `DB_Format` (onboarding): `entry.2138162867="&G&"Step1&entry.1429169621"` produces "Step 16Step1", so the submission's step code does not match and the step never shows done unless the doer edits the field.
11. Status vocabulary is free text: `Yes/YES/yes`, `No/NO/no`, `REJECTED ` (trailing space), `Hold` vs `HOLD`. COUNTIFS is case-insensitive but the trailing space and the spelling variants are not handled.

**Scale and operations**
12. Size and recalculation: ~200k formulas, 119k XLOOKUPs in Studio-2.0, and every ACTUAL column rebuilds `Data!B:B & Data!C:C` over the full column. The `{Data!B&Data!C, …}` array is evaluated ~30 times. `NOW()` in A1 makes every delay volatile.
13. Holidays tab is empty, and half the WORKDAY.INTL calls omit it anyway.
14. Manual entry where a form was intended: joining date (AW), payment status (AN), staff onboarding (AQ), inward status (X), FOLLOW-1/2. None of these are validated or timestamped.
15. A left employee does not stop the onboarding chain, so open "planned" steps accumulate (Rescue shows them as late for months).
16. Permissions: one shared workbook. Anyone with edit access can overwrite formulas. The step form uses shared role mailboxes (recruiter@ = 70 % of submissions), so there is no personal audit trail. IMPORTRANGE needs a cross-file grant. Candidate PII (address, family, salary) sits in an openly shared sheet.
17. Clutter: abandoned tabs (Form responses 33/49/50, Pivot Table 2, Z INTERVIEW FMS, FILTERSHEET snapshot with `#REF!`). The Steps Directory and STEPS name lists disagree with the FMS headers.
18. Excel exports (the only offline copy) carry cached values for every Google-only function, so a download is a snapshot, not a working model.

---

## 7. Sheet → portal mapping

### 7.1 Records, tabs and screens

| Sheet tab / concept | Portal table / field | Portal screen / API |
|---|---|---|
| Requirement form + `INWARD` | `requirements` (code, request_date, requirement_by, company, designation, salary_range, openings, status, jd_*) | Requirements.jsx, RequirementDetail.jsx; `POST /api/requirements` |
| `INWARD FMS` steps 1–3 | `step_instances` (entity_type='requirement', S01–S03) | RequirementDetail tracker; `/api/fms/inward` grid |
| INWARD FMS X (DONE / HOLD / PENDING) | `requirements.status` (Closed / On Hold / Open), `filled` auto-closes when joinees ≥ openings | Requirements |
| Candidate form + `OUTWARD` | `candidates` (code OUT-n, sr_no, requirement_id, name, mobile, source, consultancy_email, resume_url) | Candidates.jsx (add / bulk import / CV parse), CandidateDetail.jsx |
| `OUTWARD FMS` steps 4–14 | `step_instances` (candidate, S04–S14) + `candidates.status/stage/interview_at/joining_date/offered_salary` | CandidateDetail tracker; Candidates plan-vs-actual grid (`/api/fms/outward`) |
| `ONBOARDING FMS` (QUERY of selected) | `onboardings` (code ONB-n, candidate_id UNIQUE, joining_date, agency_payment, checklist JSON, status, left_on/left_reason), created by S13 "Date Fixed" | Onboarding.jsx, OnboardingDetail.jsx |
| ONBOARDING steps 15–26 + PC | `step_instances` (onboarding, S15–S27) | OnboardingDetail tracker; `/api/fms/onboarding` |
| `Data` log (step-update form) | `step_instances` row per (entity, step), UNIQUE, with planned_at, actual_at, result, remark, data JSON, delay_hours, done_by; `activity` audit | "Update" on any task (TaskModal) → `POST /api/tasks/:id/complete` |
| Prefilled form link | `completeStep()` in workflow.js | Looker.jsx "Click here / Update" |
| `DB_Format*`, Looker task pages | `listTasks()` (pending, by doer role / user, due / overdue / upcoming) | Looker.jsx (`/looker`) |
| `Rescue Sheet` (Planned / Delay / Follow-1 / Follow-2) | `step_instances.follow1_at`, `follow2_at`, `follow_remark`, `follow_ups` | Rescue.jsx (`/api/rescue`) |
| `Studio-2.0`, `PORTAL SUMMARY`, `MONTHWISE RETATION`, `Retention summary`, `RETENTION` | Computed live from `step_instances` (events) in `routes/deck.js` and `routes/mis.js` | Deck.jsx (`/`, pages 1–9); targets in `settings.deck_targets` |
| `Placement Payment` | `placement_payments` (post_name, platform, candidate_name, posted_date, closed_date, amount, invoice, invoice_file) | PortalPayments.jsx kind=placement (`/placement-payments`) |
| `Portal Payment` | `portal_payments` (platform, post_name, candidate_name, posted/closed date, amount, invoice, invoice_file) | PortalPayments.jsx (`/portal-payments`) |
| `DB_PAYMENT` | Union in the deck payload (`portal`, onboarding `agency_payment`) | Deck page 9 |
| Interview form (26B) + ` INTERVIEW FMS` | `candidates.form_data` (JSON), `form_at`, public `/apply/:token` (Step 6) | InterviewForms.jsx |
| `Auto Resume`, `Auto Recruiter Onboarding Form` | CandidateDetail / OnboardingDetail views | |
| `Onboarding Checklist` | `onboardings.checklist` JSON + `checklist_items` | OnboardingDetail "Onboarding checklist" card |
| `Steps Directory*`, `STEPS` | `steps` (code, no, stage, name, short_name, doer_role, doer_user_id, how, tat_days, anchor, options JSON, fields JSON, optional) seeded from `STEP_DEFS` | Settings.jsx (steps / doers) |
| `Holidays` + `"0000001"` + 10–19 h | `holidays`, `settings.weekly_off`, `work_start_hour`, `work_end_hour` → `calendar()` / `addWorkingDays()` | Settings.jsx |
| Doer names (row 3) | `users` + `steps.doer_role/doer_user_id` (roles recruiter, pc, hr, ea, accounts, admin) | Settings.jsx |
| Sources (free text) | `masters(type='source')`, `platforms`, `job_posts` | Settings / Requirements job posting |
| PC Checklist | S03 / S14 / S27 PC verification steps + Rescue board | ProcessGuide.jsx |
| Week / Month / Quarter reference columns | `isoWeek()` (Mon–Sun) / `monthOf()` in mis.js, `isoWeek` in Deck.jsx | Deck / MIS |

### 7.2 Step-by-step column mapping

| Portal | Sheet step | Sheet columns (P / A / S / D) | Sheet result → portal result (from `import-fms26.js`) | TAT sheet → portal |
|---|---|---|---|---|
| S01 Checklist Updated | Inward 1 | INWARD FMS H:K | actual → Done | next WD 18:00 → 1 |
| S02 Job Posted | Inward 2 | L:O | actual → Posted | 3 → 6 |
| S03 PC Verify – Inward | Inward 3 | P:S | actual → Verified / Issue Found | 1 → 1 |
| S04 Screening | 4 | OUTWARD FMS K:N | ACCEPTED/SELECTED → Accepted, REJECTED → Rejected (reject) | same day → 0 (same day end of office) |
| S05 Interested? | 5 | O:R | INTERESTED / NOT INTERESTED (reject) | 3 → 3 |
| S06 Form Filled | 6 | S:V | Form Filled / Form Not Filled → Not Filled (drop) | 4 → 4 |
| S07 Came for Interview? | 7 | W:AA (Z remark) | Come → Came, Not Come → Not Came (drop), Position Close (drop); + Rescheduled (replan) | 2 → 2 (or the interview date) |
| S08 Interview Result | 8 | AB:AE (AF remark) | SELECTED → Selected (→ S11), Hold (→ S09), REJECTED, Future Hold | 10 → 1 |
| S09 Hold Follow-up | 9 | AG:AJ | SELECTED (→ S10) / REJECTED; + Still Hold (replan) | 15 → 4 |
| S10 2nd Interview | 10 | AK:AN | SELECTED / REJECTED; + Not Came | 15 → 3 |
| S11 Final Result | 11 | AO:AR | SELECTED (selected) / REJECTED | 1 (header 6) → 6 |
| S12 Selection Mail | 12 | AS:AV | SEND → Sent / Not Applicable | 1 → 1 |
| S13 Joining Date | (13) | AW typed date | date present → Date Fixed (creates onboarding) / Not Joining | – → 2 |
| S14 PC Verify – Outward | 14 | AX:BA | actual → Verified | 1 → 1 (also after any terminal result from S08 on) |
| S15 Pre Onboarding | 15 | ONBOARDING FMS I:L | Done | −2 WD from joining → −2 days anchored on joining |
| S16 Day 1 Orientation | 16 | M:P | Joined (→ S17, S24, S25, S22) / Not Joined | 2 → 2 |
| S17 Training | 17 | Q:T | Done | 6 → 6 |
| S18 Joining Docs & Accessories | 18 | U:X | Done | 6 → 6 |
| S19 6 Day Follow-up | 19 | Y:AB | Working / Left | 6 → 6 |
| S20 Feedback Form | 20 | AC:AF | Filled / Not Filled | 1 → 1 |
| S21 MIS Scoring | 21 | AG:AJ | Done | 1 → 1 |
| S22 Agency Payment | 22 | AK:AP (+AN status, AO amount) | Done → Paid, Left → Not Applicable; amount → `onboardings.agency_payment` | 60 WD from joining → 75 days anchored |
| S23 90 Days Check | 23 | AR:AU | Yes → Working (retained), No → Left | 90 WD from I → 90 days anchored |
| S24 Staff Onboarding | (unnumbered) | AQ | Yes / No / Left | "15 days" → 15 anchored |
| S25 30 Days Check | 25 | AV:AY | Yes → Working (→ S26), No → Left | 30 WD from I → 30 anchored |
| S26 60 Days Check | 26 | AZ:BC | Yes → Working (→ S23), No → Left | 60 WD from I → 60 anchored |
| S27 PC Verify – Onboarding | 24 | BD:BG | Verified | 1 → 1 (also after Left / Not Joined) |

Import notes from `import-fms26.js`: records are **replayed** through the portal rules (a step is created only if the previous result leads to it). Sheet planned/actual are kept for done steps. Blank or `1899` dates and `#REF!` become null. The `Data` log back-fills steps the FMS tabs missed (S07, S08, S16–S18, S21–S23) using the *first* submission. Onboarding rows are matched to candidates **by name** (the sheet has no shared key). `--skip-backlog-before` marks old pending steps as skipped.

---

## 8. Generic pattern: how any EPIL FMS sheet is built

This is what the master framework generalises. Every EPIL FMS (recruitment, interview, and the same "BMP Formulas" template used elsewhere) follows this structure.

### 8.1 Building blocks

| Block | Sheet implementation | Framework concept |
|---|---|---|
| **Intake form** | A Google Form per record type writes a response tab (`INWARD`, `OUTWARD`, ` google form`) | Record-create form / API |
| **Serial no. + UID** | Formula column: `PREFIX-` & serial (`IN-`, `OUT-`, `ONB-`, `ID-`), serial derived from the row position | Stable, server-issued code (`nextCode(table, prefix, start)`) |
| **FMS tab** | `INDEX(<response tab>!A2:X, 0)` (or QUERY of a parent FMS) mirrors the form into columns A…; header rows 1–6; data from row 7/8 | Record table + `step_instances` |
| **Header rows** | Row 1 step code ("Step N") + controls (NOW, office-hours span, start/end hour); rows 2–5 **What / Who / How / When(TAT)**; row 6 captions | Step definition: `name`, `doer_role`, `how`, `tat_days`, `code` |
| **Step block** | 4 adjacent columns: **PLANNED n / ACTUAL n / STATUS n / DELAY n** (optionally a REMARK or extra-value column) | One `step_instances` row: planned_at, actual_at, result, delay_hours, remark, data |
| **Planned rule** | First step: `WORKDAY.INTL(INT(timestamp), n, "0000001", Holidays) + hh/24`. Next steps: `WORKDAY.INTL(prev_actual, TAT, "0000001") + time-of-day(prev_actual)`, or the office-window variant, or anchored to a date field (joining date) with ± offset | `anchor` ('prev' or a date field), `tat_days` (may be negative), working calendar (week-off string, holidays, office hours) |
| **Gate (dependency)** | `IF(prev_status = "<value>", planned, "")` | `options[].next` / `outcome` (reject, drop, hold, replan, end) |
| **Actual capture** | Never typed: `VLOOKUP(UID & "Step N", {Data!B & Data!C, Data!D}, 2, FALSE)` from the step-update form log | `completeStep()` stamps actual = now, done_by = user |
| **Status** | `IF(actual<>"","Done","")` or a lookup of the step's result column in the log | `result` chosen from `options` |
| **Delay** | `IF(planned, IF(actual<>"", MAX(0, actual-planned), NOW()-planned), "")` | `delay_hours` on completion; live lateness = now − planned |
| **Data log** | One Google Form for all steps (prefilled UID, step code, status). Response tab `Data`: UID, Step Code, Timestamp, Email, one status column per step section, extra values (amount), U-code = UID-Step | Append-only, unique per (entity, step); `activity` audit |
| **Steps Directory** | Step / How / Step Code / Planned-Actual range / UID range / QUERY text / Doer | `steps` table (config, not code) |
| **Task list (DB_Format)** | Stacked `QUERY({UID, Planned, Actual}, "select … where Actual is null and Planned is not null")` + step name, how, doer, **For PC** = planned < NOW(), prefilled **Link** | "My tasks" (due / overdue / upcoming) with an Update action |
| **Rescue** | Per step `QUERY(planned, delay where actual is null and planned < today)` + Follow-1 / Follow-2 | Rescue board with follow-up stamps |
| **PC verification** | A last step per FMS done by the Process Coordinator ("all steps done? on time?") | PC step at the end of each stage + PC checklist |
| **Reference columns** | Month `TEXT(d,"MMM.YY")`, week range Mon–Sun, `WEEK-`&WEEKNUM(d,2), FY quarter | Derived in queries (never stored) |
| **Event table (Studio)** | QUERY of the Data log sorted by time, enriched by XLOOKUP with record attributes; duplicate flag | Events = `step_instances` joined to records |
| **Reports** | Looker Studio on the Studio / summary tabs: 5×3 weekly and 5×4 monthly planned-target vs actual, name lists, retention, payments | Deck / MIS pages driven by step results + targets in settings |
| **Masters** | Holidays tab, (implicit) doers in row 3, sources in free text | `holidays`, `users`/roles, `masters` |

### 8.2 Canonical column layout for one step

```
Row 1:   Step N         (step code; used in the lookup key)
Row 2:   <What>  <What>  <What>  <What>
Row 3:   <Who>   <Who>   <Who>   <Who>
Row 4:   <How>   <How>   <How>   <How>
Row 5:   <TAT>   <TAT>   <TAT>   <TAT>
Row 6:   PLANNEDn ACTUALn STATUSn DELAYn
Row 7+:  =IF(gate, WORKDAY.INTL(base, TAT, "0000001", Holidays!A:A) + time, "")
                 =ARRAYFORMULA(IFNA(VLOOKUP(UID & "Step N", {Data!B&Data!C, Data!D}, 2, 0)))
                          =ARRAYFORMULA(IF(ACTUAL<>"", "Done", ""))   or VLOOKUP into Data!<status col>
                                   =IF(PLANNED, IF(ACTUAL<>"", IF(ACTUAL>PLANNED, ACTUAL-PLANNED, ""), NOW()-PLANNED), "")
```

### 8.3 Rules the framework should keep and fix

| Keep (the method) | Fix (the sheet's weaknesses) |
|---|---|
| What / Who / How / When per step, with a step code | Store steps as config with stable codes. Keep the display order separate from the code |
| Planned is computed, never typed. Actual is captured at completion, never typed | Compute planned once, when the step is activated, and store it. Recompute only on explicit re-plan |
| Working calendar: week-off pattern + holidays + office hours | One calendar service. A real holiday master. TAT applied consistently (working vs calendar days stated per step) |
| Dependency gates by result | Explicit `next` / `outcome` per result. Terminal outcomes cancel open steps and trigger the closing PC step |
| One log of step completions with timestamp and doer | Unique (record, step). Corrections are edits with audit, not new rows. Individual logins |
| Delay = actual − planned; open delay = now − planned | Store delay at completion. Show lateness in days on boards |
| PC verification and Rescue follow-ups | Follow-up stamps on the step instance; nothing lost on row moves |
| Weekly (Mon–Sun) and monthly 5×3 / 5×4 reports vs targets | Targets in settings. De-duplicate by person + requirement. Measure rupees, not row counts |
| UID = prefix + number | Server-issued codes. Child records reference parent IDs, never names or row numbers |

The machine-readable step list for this FMS is in `recruitment-steps.json` (same folder).
