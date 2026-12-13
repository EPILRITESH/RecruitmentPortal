// Full SQL dump of the live D1 database into backups/<db>-<date>.sql (keep it outside git).
// Restore into a NEW database:  npx wrangler d1 execute <db> --remote --file backups/<file>.sql
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const cfg = fs.readFileSync('wrangler.jsonc', 'utf8');
const db = /"database_name":\s*"([^"]+)"/.exec(cfg)?.[1];
if (!db) { console.error('database_name not found in wrangler.jsonc'); process.exit(1); }
fs.mkdirSync('backups', { recursive: true });
const stamp = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace(/[T:]/g, '-');
const file = `backups/${db}-${stamp}.sql`;
execFileSync('npx', ['wrangler', 'd1', 'export', db, '--remote', '--output', file], { stdio: 'inherit' });
console.log(`✔ Saved ${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
