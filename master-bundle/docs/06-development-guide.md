# 06 · Development guide

## Tools

Node.js 22+ (for `node:sqlite`), npm, Git, a Cloudflare account with Workers + D1, and a Google account for the backup sheet.

## New project checklist

1. **Study the sheet first.** Fill the mapping table in `07-migration-playbook.md`: tabs → processes, columns → fields, step headers → steps, gates → results. Use `fms-analysis/` as the example of how deep to go.
2. `npm run new-project -- ../<folder> "<Portal name>"` (add `--example order-to-dispatch` to start from that one).
3. Edit `server/project.config.js`. Keep the sheet's step codes and numbering so users recognise them.
4. `npm install && npm run install:all && npm run demo`, then `npm run dev:server` + `npm run dev:client`. Click through every step as each role.
5. `npm run lint` and `npm run build`: both must pass.
6. Cloudflare (once):
   ```bash
   npx wrangler login                     # or CLOUDFLARE_API_TOKEN
   npx wrangler d1 create <slug>          # paste database_id into wrangler.jsonc
   npx wrangler secret put JWT_SECRET
   npx wrangler secret put ADMIN_PASSWORD
   npm run deploy                         # build → apply migrations → deploy
   ```
7. Log in as `admin`, change the password, add users, masters, holidays and step doers.
8. Import the sheet data (`07-migration-playbook.md`), then compare counts with the sheet.
9. Set up the daily Google Sheet backup (`05-backup-recovery-security.md`).
10. Run the old sheet and the portal side by side for one week, then freeze the sheet (view-only).

## Everyday commands

| Command | Does |
|---|---|
| `npm run dev:server` / `npm run dev:client` | local API on :4000 (auto-reload) / app on :5173 |
| `npm run demo` | sample data into `server/data/local.db` (delete the file to start again) |
| `npm run lint` / `npm run build` | code checks / production build |
| `npm run deploy` | build, apply D1 migrations, deploy the Worker |
| `npm run db:export` | SQL dump of the live database into `backups/` |
| `npx wrangler tail` | live logs from the Worker |

## Coding standards

* **Config first.** If a change can be expressed in `project.config.js`, do it there. Only add code for something no project can configure yet, and then make it a config option so every project gets it.
* **Engine changes go back to the template.** Improve `fms.js`, `ui.jsx` and the others in `master-bundle/template` first, then copy them into the projects, so all portals stay on one version.
* **Database changes** = a new numbered file in `server/migrations/` (`0002_….sql`). Never edit a migration that has run live. Use `CREATE … IF NOT EXISTS` and `ALTER TABLE … ADD COLUMN`.
* **Dates**: store India wall-clock text `YYYY-MM-DD HH:MM:SS` through `now()` / `fmt()`. Never use `new Date()` strings in the database.
* **API**: every route under `/api`, JSON in and out, errors thrown with `httpError(status, 'Plain message')`. Check the role on the server, not only by hiding buttons.
* **UI**: only components from `ui.jsx` and tokens from `index.css` (see `02-design-standards.md`). Plain English labels.
* **Security**: no secrets in code or git, parameterised SQL only, validate every input against the config.
* **Style**: ES modules, 2-space indent, single quotes, short functions with a one-line comment saying *why*. ESLint must pass.
* **Git**: work on a branch, write commit messages that say what changed for the user, open a pull request, deploy after merge.

## Releasing

1. `npm run lint && npm run build`
2. `npm run db:export` (a safety copy before any migration)
3. `npm run deploy`
4. Open the live portal: log in, open Looker and one record, and save one test step on a test record
5. If anything is wrong: `npx wrangler rollback`

## Where things live (for new developers)

Read in this order: `project.config.js` → `server/src/fms.js` → `server/src/routes/records.js` → `client/src/pages/Records.jsx` → `client/src/components/FmsSheet.jsx`. That is the whole framework.
