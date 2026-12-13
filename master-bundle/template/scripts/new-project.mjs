// Start a new portal from this template.
//   npm run new-project -- <folder> "<Portal name>" [--example order-to-dispatch]
// Copies the template (without node_modules / data / builds), renames the Worker + D1 database
// and sets the app name. Then: edit server/project.config.js and follow the printed steps.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const exIdx = args.indexOf('--example');
const example = exIdx >= 0 ? args.splice(exIdx, 2)[1] : null;
const [dest, name] = args;
if (!dest || !name) {
  console.log('Usage: npm run new-project -- <folder> "<Portal name>" [--example order-to-dispatch]');
  process.exit(1);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(dest);
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error(`${out} is not empty`); process.exit(1); }

const SKIP = new Set(['node_modules', 'dist', 'data', '.wrangler', 'backups', 'uploads', '.env']);
fs.cpSync(root, out, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });

const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const edit = (file, fn) => { const p = path.join(out, file); fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8'))); };

if (example) {
  const src = path.join(out, 'examples', `${example}.config.js`);
  if (!fs.existsSync(src)) { console.error(`No example ${example} in examples/`); process.exit(1); }
  fs.copyFileSync(src, path.join(out, 'server/project.config.js'));
}
edit('wrangler.jsonc', (s) => s.replace(/"name": "epil-portal"/, `"name": "${slug}"`).replace(/"database_name": "epil-portal"/, `"database_name": "${slug}"`));
edit('package.json', (s) => s.replace('"name": "epil-portal"', `"name": "${slug}"`));
edit('server/project.config.js', (s) => s.replace(/(app:\s*\{[^]*?name:\s*)'[^']*'/, (m, a) => `${a}'${name.replace(/'/g, "\\'")}'`));
fs.writeFileSync(path.join(out, 'server/src/static-bundle.js'), 'export default {};\n');

console.log(`
✔ New portal "${name}" created in ${out}

Next steps:
  cd ${dest}
  npm install && npm run install:all
  # 1. edit server/project.config.js (roles, masters, processes, steps, dashboard)
  npm run demo            # local server with demo data on http://localhost:4000 (API)
  npm run dev:client      # React app on http://localhost:5173 (login admin / admin@123)
  # 2. Cloudflare (once):
  npx wrangler d1 create ${slug}       # paste database_id into wrangler.jsonc
  npx wrangler secret put JWT_SECRET   # long random text
  npx wrangler secret put ADMIN_PASSWORD
  npm run deploy
  # 3. Settings → Backup: copy the key into backup/google-apps-script.gs in the backup Google Sheet
`);
