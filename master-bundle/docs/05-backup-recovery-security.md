# 05 · Backup, recovery and security

## Backup: three independent copies

| # | What | How often | Where | Kept |
|---|---|---|---|---|
| 1 | **Cloudflare D1 Time Travel** (point-in-time restore of the whole database) | continuous, automatic | Cloudflare | 30 days |
| 2 | **Google Sheet backup**: one tab per process + steps + activity, a dated .xlsx copy, an email | daily at 7 PM IST | Google Drive | 60 days of .xlsx (setting `KEEP_DAYS`) |
| 3 | **SQL dump** `npm run db:export` → `backups/<db>-<date>.sql` | before every big change, and monthly | the admin's PC / company drive (never git) | as long as needed |

### Setting up the daily Google Sheet backup (once per portal, 5 minutes)

1. In the portal: **Settings → Backup → Show backup key**. Copy it.
2. Google Drive → New Google Sheet named "<Portal name> – Backup".
3. **Extensions → Apps Script**, then paste `template/backup/google-apps-script.gs`. Set `PORTAL_URL` (`https://<worker>.workers.dev/api/backup/export`) and `BACKUP_KEY`.
4. Select `setup` → **Run** → allow access. A daily trigger at `BACKUP_HOUR` is created.
5. Select `runBackup` → **Run** once now. Check the tabs and the email (recipients = `backup.emails` in the config).

If a run fails, the same people get a "Backup FAILED" email with the reason, and the "Backup Log" tab records every run.
Passwords, secrets and uploaded files are **never** exported.

## Recovery procedures

| Situation | Do this |
|---|---|
| Someone deleted / changed data by mistake (last 30 days) | `npx wrangler d1 time-travel info <db> --timestamp "2026-12-10T18:00:00+05:30"` → note the bookmark → `npx wrangler d1 time-travel restore <db> --bookmark <id>`. **The whole database goes back to that moment**, so first export (step 3) if newer data must be kept |
| Need one old record only | Open the dated .xlsx in Drive, find the row, re-enter it or send it through `POST /api/import/:process` |
| Database lost / new Cloudflare account | `npx wrangler d1 create <db>` → put the id in `wrangler.jsonc` → `npx wrangler d1 execute <db> --remote --file backups/<latest>.sql` → `npm run deploy` |
| Worker code broken after a deploy | `npx wrangler rollback` (or Cloudflare dashboard → Workers → Deployments → Rollback). Data is not touched |
| Backup key leaked | Settings → Backup → **Make a new key**, paste it into the Apps Script |

Test a restore into a scratch database **once a quarter** (create `<db>-restore-test`, execute the latest dump, open a few records, then delete it).

## Security standards

**Accounts and access**
* Every person has a personal login (mobile or ID). Never use shared mailboxes or shared passwords. The audit log shows who did what.
* Roles come from the config, and each step can only be completed by its doer role (or the named person, or an admin).
* New users and password resets get a **temporary password** and must set their own at first login (8+ characters, letters and numbers).
* 5 wrong passwords lock the account for 15 minutes. Sessions last 7 days. Deactivate users who leave; never delete them, because history points to them.
* Settings, users, deleting records and imports are admin-only.

**Secrets**
* `JWT_SECRET`: `npx wrangler secret put JWT_SECRET` (a long random string). Without it, a random secret is generated and stored in the database.
* `ADMIN_PASSWORD`: the first admin's temporary password (`wrangler secret put ADMIN_PASSWORD`). Otherwise it is `admin@123`, which **must** be changed at first login.
* Passwords, API tokens and backup keys **never go into git**, the config, docs or chat messages. `.gitignore` already excludes `.env`, `data/`, `backups/` and `.wrangler/`.
* Passwords are stored as PBKDF2 hashes. Keys and passwords are never returned by the API.

**Application**
* Security headers: `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`. Error messages hide internal details.
* All input is checked against the config (types, required, unique, parent exists). All SQL uses parameters.
* The backup export needs the `X-Backup-Key` header. Use HTTPS only (workers.dev / custom domain).
* For extra protection of admin pages, put the portal behind **Cloudflare Access** (Zero Trust → Access → Application, allow `@epil.biz` emails).

**Personal data (candidates, customers)**
* Collect only what the process needs. Personal data stays in the portal and the private backup sheet; never share the backup sheet publicly.
* Remove the data of people who ask, through the admin delete (it also removes their steps and log).

## Monthly admin checklist

- [ ] The Backup Log shows a "Done" row every day, and the emails arrive
- [ ] `npm run db:export` → copy the file to the company drive
- [ ] Review users: deactivate people who left, check roles
- [ ] Look at the Dashboard "Late steps by role" and the MIS scores with the managers
