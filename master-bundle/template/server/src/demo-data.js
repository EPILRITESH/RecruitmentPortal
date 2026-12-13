// Fills a LOCAL database with sample data so a new project can be seen working in 1 minute.
//   npm run demo   (then npm run dev:server + npm run dev:client, login admin / admin@123)
// Never run against production.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import config from '../project.config.js';
import { useNodeSqlite, run, all, now } from './db.js';
import { migrateNode } from './migrate-node.js';
import { ensureReady } from './app.js';
import { hashPassword } from './auth.js';
import { createRecord, completeStep, stepsOf } from './fms.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(here, '..', 'data', 'local.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
await useNodeSqlite(DB_PATH);
await migrateNode();
await ensureReady();
if ((await all('SELECT id FROM records LIMIT 1')).length) { console.log('Database already has records – demo skipped'); process.exit(0); }

const admin = { id: 1, role: 'admin' };
const SAMPLE = {
  company: ['EPIL KOSAMBA', 'RACHNA PANDESARA', 'ATM KATARGAM'], department: ['Accounts', 'HR', 'Production', 'Sales & Marketing', 'Stores'],
  source: ['WORK INDIA', 'APNA JOB', 'LINKEDIN', 'STAFF REFERENCE'],
};
for (const m of config.masters) for (const n of SAMPLE[m.type] || []) await run('INSERT OR IGNORE INTO masters(type, name) VALUES(?,?)', m.type, n);
for (const [role, label] of Object.entries(config.roles).filter(([r]) => r !== 'admin')) {
  await run('INSERT OR IGNORE INTO users(name, login, role, password_hash, created_at) VALUES(?,?,?,?,?)', `Demo ${label}`, role, role, hashPassword('demo1234'), now());
}

const pick = (a, i) => a[i % a.length];
const done = async (recordId, result, data = {}) => {
  const [si] = await all(`SELECT id FROM step_instances WHERE record_id=? AND state='pending' ORDER BY id`, recordId);
  if (si) await completeStep(si.id, { result, data }, admin);
};

if (config.processes.some((p) => p.key === 'outward')) {
  // ---- the default recruitment config: realistic paths through every step ----
  const posts = ['Sales Coordinator', 'Store Keeper', 'Accountant', 'Electrical Engineer', 'Data Entry Operator'];
  const names = ['Amit Patel', 'Riya Shah', 'Karan Mehta', 'Pooja Desai', 'Vivek Singh', 'Neha Joshi', 'Rahul Verma', 'Sneha Rao', 'Imran Khan', 'Anjali Gupta', 'Deepak Yadav', 'Kavita Nair'];

  let n = 0;
  for (const [i, post] of posts.entries()) {
    const req = await createRecord('inward', { company: pick(SAMPLE.company, i), designation: post, department: pick(SAMPLE.department, i), openings: 1 + (i % 2), salary_range: '18000-25000', requirement_by: 'Ritesh Sir' }, admin);
    if (i < 4) { await done(req, 'Done'); await done(req, 'Posted', { portals: 'WORK INDIA, APNA JOB' }); }
    if (i < 2) await done(req, 'Verified');
    for (let k = 0; k < (i < 3 ? 4 : 1); k++) {
      const c = await createRecord('outward', { requirement: req, name: pick(names, n), mobile: `98${String(25000000 + n * 7919).padStart(8, '0')}`, source: pick(SAMPLE.source, n) }, admin);
      const path = n % 6;
      if (path === 0) await done(c, 'Rejected');
      if (path >= 1) await done(c, 'Accepted');
      if (path >= 2) await done(c, 'Interested');
      if (path >= 3) await done(c, 'Scheduled', { interview_at: `${now().slice(0, 10)} 11:00` });
      if (path >= 4) await done(c, 'Came');
      if (path === 4) await done(c, 'Hold');
      if (path === 5) { await done(c, 'Selected'); await done(c, 'Date Fixed', { joining_date: now().slice(0, 10) }); }
      n++;
    }
  }
} else {
  // ---- any other config: sample values by field type, each record walked a different number of steps ----
  for (const m of config.masters) for (const k of [1, 2, 3]) await run('INSERT OR IGNORE INTO masters(type, name) VALUES(?,?)', m.type, `${m.label} ${k}`);
  const fake = (f, i, parentId) => ({
    number: i + 1, money: 1000 * (i + 1), date: now().slice(0, 10), datetime: `${now().slice(0, 10)} 11:00`, phone: `98${String(30000000 + i * 7919).padStart(8, '0')}`,
    email: `demo${i}@example.com`, select: f.options ? pick(f.options, i) : `${config.masters.find((m) => m.type === f.master)?.label} ${(i % 3) + 1}`, record: parentId,
    textarea: `Sample ${f.label.toLowerCase()}`,
  }[f.type] ?? `${f.label} ${i + 1}`);
  const make = async (p, i, parentId) => {
    const id = await createRecord(p.key, Object.fromEntries(p.fields.map((f) => [f.key, fake(f, i, parentId)])), admin);
    const steps = (await stepsOf(p.key)).filter((x) => !x.optional);
    for (const s of steps.slice(0, i % (steps.length + 1))) {
      const r = s.results[0];
      await done(id, r.value, Object.fromEntries((s.fields || []).map((f) => [f.key, fake(f, i)])));
      if (r.outcome && r.outcome !== 'replan') break;
    }
    return id;
  };
  // child processes that a step result creates (spawn) are left to the flow; others get sample children
  const spawned = new Set(config.processes.flatMap((p) => p.steps.flatMap((x) => x.results.map((r) => r.spawn))).filter(Boolean));
  const kids = (key) => config.processes.filter((p) => p.parent === key && !spawned.has(p.key));
  const tree = async (p, i, parentId) => {
    const id = await make(p, i, parentId);
    for (const c of kids(p.key)) await tree(c, i, id);
  };
  let i = 0;
  for (const p of config.processes.filter((x) => !x.parent)) for (let k = 0; k < 8; k++) await tree(p, i++, null);
}

// make a few waiting steps late so the Looker / sheet colours show
await run(`UPDATE step_instances SET planned_at=datetime(planned_at, '-3 days') WHERE state='pending' AND id % 3 = 0`);
const steps = await stepsOf();
console.log(`Demo data ready: ${(await all('SELECT id FROM records')).length} records, ${steps.length} steps. Login admin / admin@123, or <role> / demo1234`);
