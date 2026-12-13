# EPIL Master Project Bundle

One standard way to turn any EPIL Google-Sheets FMS into a secure Cloudflare portal.
Every new portal starts from this bundle, so they all look the same, work the same,
are backed up the same way and are built with the same rules.

```
master-bundle/
├── template/        ← the runnable starter portal (copy this for every new project)
│   ├── server/project.config.js   ← the ONE file you change per project
│   ├── server/                    ← Express API + FMS engine (runs on Node locally, Cloudflare Worker live)
│   ├── client/                    ← React + Tailwind UI (EPIL green theme, all screens)
│   ├── backup/google-apps-script.gs ← daily Google-Sheet backup + email
│   ├── examples/                  ← other configs (Order → Dispatch)
│   └── scripts/                   ← new-project, d1-export, bundle-client
├── fms-analysis/    ← the reference project: full study of the Recruitment FMS-26 sheet
│   ├── RECRUITMENT-FMS-ANALYSIS.md
│   └── recruitment-steps.json
└── docs/            ← standards and procedures
    ├── 01-architecture.md
    ├── 02-design-standards.md
    ├── 03-fms-engine-and-config.md
    ├── 04-reporting-looker.md
    ├── 05-backup-recovery-security.md
    ├── 06-development-guide.md
    ├── 07-migration-playbook.md
    └── screenshots/
```

## What you get out of the box

| Area | Included |
|---|---|
| **UI / UX** | EPIL green theme, dark-green sidebar, cards, tables, badges, modals, toasts, mobile menu. Every process gets an **FMS sheet view** (Planned / Actual / Status / Delay with the sheet's yellow-green-red colours), a list view, a detail page with step timeline, and CSV export |
| **FMS engine** | Steps with doer, TAT (days or hours), working hours, weekly off and holidays. Each result can jump to a step, close, reject, drop, hold or re-plan the record, or create a linked record in the next process. Planned dates are calculated once and stored |
| **Looker** | "My pending work" list: every step that is due, with the **Click here** update window (result + step fields + remark) |
| **Dashboard** | KPI cards, Plan vs Actual per step, on-time %, weekly Mon→Sun table, doer MIS score, late steps by role |
| **Security** | Personal logins, roles, hashed passwords, forced password change, lock-out after 5 wrong tries, 7-day sessions, admin-only settings, no secrets in git |
| **Backup** | Daily Google-Sheet copy + dated .xlsx + email (Apps Script), on-demand SQL dump (`npm run db:export`), Cloudflare D1 Time Travel (30 days) |
| **Cloudflare** | One Worker serves the API and the React app. Data is in D1. R2 is optional for files |
| **Migration** | `POST /api/import/:process` loads old sheet rows with their step history |

## Quick start (5 minutes, on your laptop)

```bash
cd master-bundle/template
npm install && npm run install:all
npm run demo          # creates server/data/local.db with sample data
npm run dev:server    # API on :4000
npm run dev:client    # app on http://localhost:5173  → login admin / admin@123
```

Demo users: `recruiter`, `hr`, `pc`, `approver`, all with the password `demo1234`.

## Start a new project

```bash
cd master-bundle/template
npm run new-project -- ../../my-new-portal "EPIL Order to Dispatch" --example order-to-dispatch
```

Then edit `server/project.config.js` (see `docs/03-fms-engine-and-config.md`) and deploy
(see `docs/06-development-guide.md`). The full checklist for moving a Google Sheet FMS
is in `docs/07-migration-playbook.md`.

## Reference implementation

The live **EPIL Recruitment Portal** (https://epil-recruitment.epil.workers.dev) is the first
portal built this way, from the FMS-26 sheet studied in `fms-analysis/`. The template's default
config is a compact version of it (Inward → Outward → Onboarding). `examples/order-to-dispatch.config.js`
shows that a completely different FMS needs only a new config file.

![FMS sheet view](docs/screenshots/3-sheet.png)
