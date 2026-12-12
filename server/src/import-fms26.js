// One-time migration: FMS-26 Google Sheet (downloaded as .xlsx) -> portal database.
// Usage:  npm run import:fms -- "/path/to/FMS-26 RECRUITMENT 2026.xlsx" [--reset] [--skip-backlog-before=YYYY-MM-DD]
// Reads INWARD FMS, OUTWARD FMS, ONBOARDING FMS, Portal Payment and Holidays tabs and
// rebuilds every record with its step history (planned / actual / result / delay).
process.env.TZ = process.env.TZ || 'Asia/Kolkata';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useNodeSqlite, exec, all, get, run, now, parse, fmt, tx } from './db.js';
import { migrateNode } from './migrate-node.js';
import { seedSteps, getSteps, syncStepDefs, nextStepsFor, TERMINAL, addWorkingDays, anchoredDate, calendar } from './workflow.js';
import { bootstrap } from './seed.js';

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
const reset = process.argv.includes('--reset');
// --skip-backlog-before=2026-10-01 : old pending steps planned before this date are marked "skipped"
const skipBefore = (process.argv.find((a) => a.startsWith('--skip-backlog-before=')) || '').split('=')[1] || null;
if (!file) {
  console.error('Usage: npm run import:fms -- "/path/to/FMS-26.xlsx" [--reset]');
  process.exit(1);
}

// ---------- cell helpers ----------
function val(v) {
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('error' in v) return null;
    if ('result' in v) return val(v.result);
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return v.hyperlink && /^https?:/.test(v.hyperlink) ? v.hyperlink : v.text;
    if ('hyperlink' in v) return v.hyperlink;
    return null;
  }
  if (typeof v === 'string') {
    const s = v.trim();
    return s === '' || s.startsWith('#') ? null : s;
  }
  return v;
}
const p2 = (n) => String(n).padStart(2, '0');
// Sheet dates are IST wall-clock values; exceljs exposes them as UTC fields
// Sheet typos (year 206, #NUM!) become empty instead of breaking delay maths
function d(v) {
  const out = dRaw(v);
  if (!out) return null;
  const y = Number(out.slice(0, 4));
  return y >= 2000 && y <= 2100 && !out.includes('NaN') ? out : null;
}
function dRaw(v) {
  v = val(v);
  if (!v) return null;
  if (v instanceof Date) {
    if (v.getUTCFullYear() < 1900) return null; // 30/12/1899 blank-date bug
    return `${v.getUTCFullYear()}-${p2(v.getUTCMonth() + 1)}-${p2(v.getUTCDate())} ${p2(v.getUTCHours())}:${p2(v.getUTCMinutes())}:${p2(v.getUTCSeconds())}`;
  }
  const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return `${m[3]}-${p2(m[2])}-${p2(m[1])} ${p2(m[4] || 0)}:${m[5] || '00'}:${m[6] || '00'}`;
  return null;
}
const s = (v) => { v = val(v); return v == null ? null : v instanceof Date ? d(v) : String(v).trim(); };
const up = (v) => (s(v) || '').toUpperCase();
const num = (v) => { v = val(v); const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) && String(v ?? '').match(/\d/) ? n : null; };
const mobile = (v) => String(val(v) ?? '').replace(/\.0$/, '').replace(/\D/g, '').slice(-10);

function rowsOf(ws, startRow) {
  const out = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n < startRow) return;
    const vals = row.values; // 1-indexed
    out.push((i) => vals[i + 1]); // accessor with 0-based column index (matches header listing)
  });
  return out;
}

// ---------- step writer ----------
const delayH = (planned, actual) => (planned && actual ? Math.max(0, Math.round(((parse(actual) - parse(planned)) / 36e5) * 10) / 10) : null);
async function putStep(entity_type, entity_id, code, { planned, actual, result, remark, state }) {
  await run(`INSERT INTO step_instances(entity_type, entity_id, step_code, planned_at, actual_at, state, result, remark, delay_hours, created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(entity_type, entity_id, step_code) DO NOTHING`,
    entity_type, entity_id, code, planned, actual, state, result, remark ?? null, state === 'done' ? delayH(planned, actual) : null, actual || planned || now());
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dbFile = process.env.DB_PATH || path.join(here, '..', 'data', 'recruitment.db');
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  await useNodeSqlite(dbFile);
  await migrateNode();
  console.log('Reading', file);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = (name) => wb.worksheets.find((w) => w.name.trim().toUpperCase() === name.toUpperCase());

  await seedSteps();
  await syncStepDefs();
  if (!await get('SELECT id FROM users LIMIT 1')) await bootstrap();
  await getSteps();

  const existing = (await get('SELECT COUNT(*) n FROM candidates')).n + (await get('SELECT COUNT(*) n FROM requirements')).n;
  if (existing && !reset) {
    console.error(`Database already has ${existing} records. Re-run with --reset to wipe recruitment data and import again.`);
    process.exit(1);
  }

  await exec('BEGIN');
  await tx(async () => {
    if (reset) {
      // JDs are portal master data (not in the sheet) – kept
      for (const t of ['step_instances', 'activity', 'messages', 'onboardings', 'candidates', 'job_posts', 'requirements', 'portal_payments', 'placement_payments', 'ai_runs']) await run(`DELETE FROM ${t}`);
      await run(`DELETE FROM sqlite_sequence WHERE name IN ('step_instances','activity','messages','onboardings','candidates','job_posts','requirements','portal_payments','placement_payments','ai_runs')`);
    }

    const steps = Object.fromEntries((await getSteps()).map((x) => [x.code, x]));
    const cal = await calendar();
    const norm = (x) => String(x || '').toUpperCase().replace(/\s+/g, ' ').trim();

    /**
     * Replay one record through the step rules: a step exists only when the step before it was done with a result that
     * leads to it. Done steps keep the sheet's planned / actual; the first open step becomes pending (sheet planned date,
     * or TAT from the previous actual). Nothing is planned after a reject / drop / left result.
     */
    async function replay(entity_type, id, first, sheetStep, { start, joining }) {
      const queue = [{ code: first, base: start }];
      const seen = new Set();
      const done = {};
      let stopped = null; // terminal outcome reached → only record steps the sheet already has as done
      while (queue.length) {
        const { code, base } = queue.shift();
        if (seen.has(code)) continue;
        seen.add(code);
        const step = steps[code];
        const sh = sheetStep(code, done) || {};
        let computed = null;
        if (step.anchor === 'joining' && joining) computed = fmt(await anchoredDate(joining, step.tat_days, cal));
        else if (base) computed = fmt(await addWorkingDays(parse(base), step.tat_days, cal));
        const opt = sh.result && step.options.find((o) => o.value === sh.result);
        if (opt) {
          const actual = sh.actual || sh.planned || computed || base || start;
          const planned = sh.planned || computed || actual;
          await putStep(entity_type, id, code, { planned, actual, result: opt.value, remark: sh.remark, state: 'done' });
          done[code] = { result: opt.value, actual };
          if (TERMINAL.includes(opt.outcome)) {
            stopped ||= { outcome: opt.outcome, step };
            if (entity_type === 'candidate' && step.no >= 8) queue.push({ code: 'S14', base: actual, closing: true });
            if (entity_type === 'onboarding') queue.push({ code: 'S27', base: actual, closing: true });
          }
          for (const n of await nextStepsFor(step, opt)) queue.push({ code: n.code, base: actual });
        } else if (!stopped || code === 'S14' || code === 'S27') {
          const planned = sh.planned || computed;
          if (planned) await putStep(entity_type, id, code, { planned, state: 'pending' });
        }
      }
      // a step planned on a parallel track before the terminal result was reached is not applicable any more
      if (stopped) await run(`DELETE FROM step_instances WHERE entity_type=? AND entity_id=? AND state='pending' AND step_code NOT IN ('S14','S27')`, entity_type, id);
      return { done, stopped };
    }

    // ================= INWARD =================
    const reqBySr = new Map();
    const inw = sheet('INWARD FMS');
    let nIn = 0;
    for (const c of rowsOf(inw, 8)) {
      const designation = s(c(5));
      if (!designation) continue;
      const sr = num(c(1));
      const code = s(c(19)) || `IN-${sr}`;
      const created = d(c(0)) || now();
      const st = up(c(23));
      const status = st === 'HOLD' ? 'On Hold' : st === 'DONE' ? 'Closed' : 'Open';
      const x = await run(`INSERT INTO requirements(code, request_date, company, designation, salary_range, openings, requirement_by, status, jd_status, created_at, closed_at)
                     VALUES(?,?,?,?,?,1,?,?,?,?,?) ON CONFLICT(code) DO NOTHING`,
        code, (d(c(2)) || created).slice(0, 10), s(c(4)) || '-', norm(designation), s(c(6)), norm(s(c(3)) || '-'),
        status, 'Approved', created, status === 'Closed' ? created : null);
      if (!x.changes) continue;
      const id = Number(x.lastInsertRowid);
      reqBySr.set(sr, id);
      const cols = { S01: [7, 'Done'], S02: [11, 'Posted'], S03: [15, 'Verified'] };
      const r = await replay('requirement', id, 'S01', (k) => {
        const [col, ok] = cols[k] || [];
        if (col == null) return null;
        const actual = d(c(col + 1));
        return { planned: d(c(col)), actual, result: actual ? ok : null };
      }, { start: created });
      // on hold / closed requirements have nothing waiting
      if (status !== 'Open') await run(`UPDATE step_instances SET state='cancelled' WHERE entity_type='requirement' AND entity_id=? AND state='pending'`, id);
      nIn++;
    }
    console.log(`Inward: ${nIn} requirements`);

    // ================= ONBOARDING rows (needed first: they prove selection / joining) =================
    const onbRows = rowsOf(sheet('ONBOARDING FMS'), 7).filter((c) => s(c(1)));
    const joinedByName = new Map(onbRows.map((c) => [norm(s(c(1))), c]));

    // ================= OUTWARD =================
    const out = sheet('OUTWARD FMS');
    let nOut = 0;
    const candByName = new Map();
    const RES = {
      S04: (c) => ({ ACCEPTED: 'Accepted', SELECTED: 'Accepted', REJECTED: 'Rejected' })[up(c(12))],
      S05: (c) => ({ INTERESTED: 'Interested', 'NOT INTERESTED': 'Not Interested' })[up(c(16))],
      S06: (c) => ({ 'FORM FILLED': 'Form Filled', 'FORM NOT FILLED': 'Not Filled' })[up(c(20))],
      S07: (c) => ({ COME: 'Came', 'NOT COME': 'Not Came', 'POSITION CLOSE': 'Position Close' })[up(c(25))] || (up(c(24)) === 'DONE' ? 'Came' : undefined),
      S08: (c) => ({ SELECTED: 'Selected', REJECTED: 'Rejected', HOLD: 'Hold', 'FUTURE HOLD': 'Future Hold' })[up(c(29))],
      S09: (c) => ({ SELECTED: 'Selected', REJECTED: 'Rejected' })[up(c(34))],
      S10: (c) => ({ SELECTED: 'Selected', REJECTED: 'Rejected' })[up(c(38))],
      S11: (c) => ({ SELECTED: 'Selected', REJECTED: 'Rejected' })[up(c(42))],
      S12: (c) => (up(c(46)) || d(c(45)) ? 'Sent' : undefined),
      S14: (c) => (d(c(50)) || up(c(51)) ? 'Verified' : undefined),
    };
    const COL = { S04: 10, S05: 14, S06: 18, S07: 22, S08: 27, S09: 32, S10: 36, S11: 40, S12: 44, S14: 49 };
    for (const c of rowsOf(out, 8)) {
      const name = s(c(3));
      if (!name) continue;
      const code = s(c(61)) || `OUT-${num(c(2))}`;
      const created = d(c(0)) || now();
      const reqId = reqBySr.get(num(c(1))) || null;
      const onbRow = joinedByName.get(norm(name));
      const joining = (d(c(48)) || '').slice(0, 10) || null;
      const x = await run(`INSERT INTO candidates(code, sr_no, requirement_id, name, mobile, source, consultancy_email, resume_url, joining_date, status, stage, apply_token, created_at)
                     VALUES(?,?,?,?,?,?,?,?,?, 'Active', 'Screening', ?, ?) ON CONFLICT(code) DO NOTHING`,
        code, num(c(2)), reqId, name.replace(/\s+/g, ' '), mobile(c(6)), up(c(4)) || 'OTHER', s(c(5)), s(c(7)), joining,
        Math.random().toString(36).slice(2, 12) + nOut, created);
      if (!x.changes) continue;
      const id = Number(x.lastInsertRowid);
      const s8Selected = RES.S08(c) === 'Selected' || RES.S10(c) === 'Selected';
      const r = await replay('candidate', id, 'S04', (k, done) => {
        if (k === 'S13') {
          // joining date column (or an onboarding row) = joining date fixed
          const jd = joining || (s8Selected && onbRow ? (d(onbRow(0)) || '').slice(0, 10) : null);
          return jd ? { result: 'Date Fixed', actual: done.S12?.actual || done.S11?.actual, planned: null } : null;
        }
        const col = COL[k];
        let result = RES[k](c);
        let actual = d(c(col + 1));
        // later evidence (joining date / onboarding row) completes a missing final result / selection mail
        if (!result && k === 'S11' && s8Selected && (joining || onbRow)) { result = 'Selected'; actual = done.S08?.actual || done.S10?.actual; }
        if (!result && k === 'S12' && (joining || onbRow) && done.S11?.result === 'Selected') { result = 'Not Applicable'; actual = done.S11.actual; }
        return { planned: d(c(col)), actual, result, remark: k === 'S07' ? s(c(25)) : k === 'S08' ? s(c(31)) : null };
      }, { start: created });
      let status = 'Active', stage = 'Screening';
      if (r.stopped) {
        const st = { reject: 'Rejected', drop: 'Dropped', future_hold: 'Future Hold' }[r.stopped.outcome] || 'Active';
        status = st; stage = `${st} at ${r.stopped.step.short_name}`;
      } else if (r.done.S11?.result === 'Selected') { status = 'Selected'; stage = r.done.S13 ? 'Joining date fixed' : 'Selected'; }
      const pend = await get(`SELECT s.short_name FROM step_instances si JOIN steps s ON s.code=si.step_code WHERE si.entity_type='candidate' AND si.entity_id=? AND si.state='pending' ORDER BY s.no LIMIT 1`, id);
      if (status === 'Active' && pend) stage = pend.short_name;
      await run('UPDATE candidates SET status=?, stage=?, joining_date=COALESCE(joining_date, ?) WHERE id=?', status, stage,
        r.done.S13 && onbRow ? (d(onbRow(0)) || '').slice(0, 10) || null : null, id);
      if (r.done.S13) {
        const prev = candByName.get(norm(name));
        if (!prev || !prev.selected) candByName.set(norm(name), { id, selected: true });
      } else if (!candByName.has(norm(name))) candByName.set(norm(name), { id, selected: false });
      nOut++;
    }
    console.log(`Outward: ${nOut} candidates`);

    // ================= ONBOARDING =================
    let nOnb = 0;
    const OCOL = { S15: [8, 'Done'], S16: [12, 'Joined'], S17: [16, 'Done'], S18: [20, 'Done'], S19: [24, 'Working'], S20: [28, 'Filled'], S21: [32, 'Done'],
      S22: [36, 'Paid'], S23: [43, 'YN'], S25: [47, 'YN'], S26: [51, 'YN'], S27: [55, 'Verified'] };
    for (const c of onbRows) {
      const name = s(c(1));
      const cand = candByName.get(norm(name));
      if (!cand) { console.warn('No outward row for joinee', name); continue; }
      const candId = cand.id;
      if (await get('SELECT id FROM onboardings WHERE candidate_id=?', candId)) continue;
      const joining = (d(c(0)) || d(c(59)) || '').slice(0, 10) || (await get('SELECT joining_date FROM candidates WHERE id=?', candId)).joining_date;
      const pay = up(c(39));
      const amount = num(c(40));
      const staff = up(c(42));
      const x = await run(`INSERT INTO onboardings(code, candidate_id, joining_date, checklist, agency_payment, status, created_at) VALUES(?,?,?, '{}', ?, 'Pre-Onboarding', ?)`,
        s(c(61)) || `ONB-${nOnb + 1}`, candId, joining, amount, (joining ? `${joining} 10:00:00` : now()));
      const oid = Number(x.lastInsertRowid);
      const r = await replay('onboarding', oid, 'S15', (k) => {
        if (k === 'S24') return staff ? { result: { YES: 'Yes', NO: 'No', LEFT: 'Left' }[staff] } : null;
        const [col, ok] = OCOL[k] || [];
        if (col == null) return null;
        const planned = d(c(col));
        const actual = d(c(col + 1));
        const raw = up(c(col + 2));
        let result = actual ? ok : null;
        if (ok === 'YN') result = raw.startsWith('Y') ? 'Working' : raw.startsWith('N') ? 'Left' : null;
        if (k === 'S22') result = pay === 'DONE' || actual ? 'Paid' : pay === 'LEFT' ? 'Not Applicable' : null;
        return { planned, actual, result, remark: k === 'S22' && amount ? `₹${amount}` : null };
      }, { start: joining ? `${joining} 10:00:00` : now(), joining });
      let status = 'Pre-Onboarding';
      if (r.done.S16?.result === 'Joined') status = 'Joined';
      if (r.done.S23?.result === 'Working') status = 'Retained 90';
      if (r.stopped?.outcome === 'left') status = 'Left';
      if (r.stopped?.outcome === 'not_joined') status = 'Not Joined';
      await run('UPDATE onboardings SET status=? WHERE id=?', status, oid);
      await run('UPDATE candidates SET status=?, stage=? WHERE id=?', status === 'Pre-Onboarding' ? 'Selected' : status === 'Retained 90' ? 'Joined' : status,
        status === 'Pre-Onboarding' ? 'Handed to Onboarding' : status, candId);
      nOnb++;
    }
    console.log(`Onboarding: ${nOnb} joinees`);

    // ================= FORM LOG (Data tab) =================
    // The FMS tabs sometimes miss a later step (e.g. "Not Interested" at Step 5 but the candidate came, got selected and joined).
    // Every Google-Form submission is logged in the "Data" tab (source of Studio-2.0 / Looker) – fill the missing done steps from it.
    // Data columns: B UID, C Step Code, D Timestamp, M come / not come, N interview result, AC 90-day (Yes / No).
    const log = sheet('Data');
    let nLog = 0;
    if (log) {
      const MAP = { 'STEP 7': 'S07', 'STEP 8': 'S08', 'STEP 16': 'S16', 'STEP 17': 'S17', 'STEP 18': 'S18', 'STEP 19': 'S18', 'STEP 21': 'S21', 'STEP 22': 'S22', 'STEP 23': 'S23' };
      const RES = { COME: 'Came', 'NOT COME': 'Not Came', 'POSITION CLOSE': 'Position Close', SELECTED: 'Selected', REJECTED: 'Rejected', 'FUTURE HOLD': 'Future Hold', HOLD: 'Hold', YES: 'Working', NO: 'Left' };
      const cands = new Map((await all('SELECT id, code FROM candidates')).map((x) => [x.code, x.id]));
      const onbs = new Map((await all('SELECT id, code, joining_date FROM onboardings')).map((x) => [x.code, x]));
      const best = new Map();
      for (const c of rowsOf(log, 2)) {
        const code = MAP[up(c(2))];
        if (!code) continue;
        const uid = s(c(1));
        const cid = cands.get(uid); const o = onbs.get(uid);
        if (!cid && !o) continue;
        const raw = up(c({ S07: 12, S08: 13, S23: 28 }[code] ?? 12));
        const result = ['S07', 'S08', 'S23'].includes(code) ? RES[raw] : code === 'S16' ? 'Joined' : code === 'S22' ? 'Paid' : 'Done';
        if (!result) continue;
        const ts = d(c(3)) || (o?.joining_date ? `${o.joining_date.slice(0, 10)} 10:00:00` : null);
        if (!ts) continue;
        const key = `${cid ? 'candidate' : 'onboarding'}|${cid || o.id}|${code}`;
        if (!best.has(key) || ts < best.get(key).ts) best.set(key, { result, ts }); // first submission (later ones are duplicates)
      }
      for (const [key, { result, ts }] of best) {
        const [type, id, code] = key.split('|');
        const x = await run(`INSERT INTO step_instances(entity_type, entity_id, step_code, actual_at, state, result, remark, created_at) VALUES(?,?,?,?, 'done', ?, 'From FMS form log', ?)
          ON CONFLICT(entity_type, entity_id, step_code) DO UPDATE SET state='done', result=excluded.result, actual_at=excluded.actual_at, remark=excluded.remark WHERE step_instances.state<>'done'`,
        type, Number(id), code, ts, result, ts);
        if (!x.changes) continue;
        nLog++;
        if (type === 'onboarding' && code === 'S16') await run(`UPDATE onboardings SET status='Joined' WHERE id=? AND status='Pre-Onboarding'`, Number(id));
        if (type === 'onboarding' && code === 'S23') await run(`UPDATE onboardings SET status=? WHERE id=? AND status NOT IN ('Left','Not Joined')`, result === 'Working' ? 'Retained 90' : 'Left', Number(id));
      }
    }
    console.log(`Form log: ${nLog} missing steps filled`);

    // requirement filled = joinees from it
    await run(`UPDATE requirements SET filled = (SELECT COUNT(*) FROM candidates c JOIN onboardings o ON o.candidate_id=c.id WHERE c.requirement_id=requirements.id AND o.status IN ('Joined','Retained 90','Left'))`);

    // ================= PAYMENTS =================
    const pp = sheet('Portal Payment');
    let nPay = 0;
    if (pp) {
      for (const c of rowsOf(pp, 2)) {
        const platform = up(c(2));
        const amount = num(c(5));
        if (!platform || !amount) continue;
        await run('INSERT INTO portal_payments(platform, post_name, candidate_name, posted_date, closed_date, amount, invoice, created_at) VALUES(?,?,?,?,?,?,?,?)',
          platform, s(c(1)), s(c(7)), (d(c(3)) || '').slice(0, 10) || null, (d(c(4)) || '').slice(0, 10) || null, amount, s(c(6)), d(c(0)) || now());
        nPay++;
      }
    }
    console.log(`Portal payments: ${nPay}`);

    // Placement Payment tab: Post Name | Platform | Candidate Name | Posted Date | Closed Date | Payment | Invoice
    const plp = sheet('Placement Payment');
    let nPlp = 0;
    if (plp) {
      for (const c of rowsOf(plp, 2)) {
        const post = s(c(0)); const platform = up(c(1));
        if (!post || !platform) continue;
        const amount = num(c(5));
        await run('INSERT INTO placement_payments(post_name, platform, candidate_name, posted_date, closed_date, amount, invoice, created_at) VALUES(?,?,?,?,?,?,?,?)',
          post.replace(/\s+/g, ' '), platform, (s(c(2)) || '').replace(/\s+/g, ' ') || null, (d(c(3)) || '').slice(0, 10) || null, (d(c(4)) || '').slice(0, 10) || null,
          amount, s(c(6)), d(c(4)) || d(c(3)) || now());
        nPlp++;
      }
    }
    console.log(`Placement payments: ${nPlp}`);

    // ================= HOLIDAYS =================
    const hol = sheet('Holidays');
    if (hol) {
      for (const c of rowsOf(hol, 1)) {
        for (let i = 0; i < 6; i++) {
          const v = val(c(i));
          if (v instanceof Date) await run('INSERT INTO holidays(date,name) VALUES(?,?) ON CONFLICT DO NOTHING', d(v).slice(0, 10), s(c(i + 1)) || 'Holiday');
        }
      }
    }

    // masters from data
    for (const r of await all(`SELECT DISTINCT source, consultancy_email FROM candidates WHERE source IS NOT NULL`)) {
      await run(`INSERT INTO masters(type,name,email) VALUES('source',?,?) ON CONFLICT(type,name) DO NOTHING`, r.source, r.consultancy_email);
    }
    for (const r of await all(`SELECT DISTINCT upper(trim(designation)) d FROM requirements`)) await run(`INSERT INTO masters(type,name) VALUES('designation',?) ON CONFLICT DO NOTHING`, r.d);
    for (const r of await all(`SELECT DISTINCT requirement_by d FROM requirements`)) await run(`INSERT INTO masters(type,name) VALUES('requester',?) ON CONFLICT DO NOTHING`, r.d);
  });

  await exec('COMMIT');
  if (skipBefore) {
    const r = await run(`UPDATE step_instances SET state='skipped', remark='Old backlog skipped at import' WHERE state='pending' AND planned_at < ?`, skipBefore);
    console.log(`Skipped ${r.changes} old pending steps planned before ${skipBefore}`);
  }
  console.log('Pending tasks created:', (await get(`SELECT COUNT(*) n FROM step_instances WHERE state='pending'`)).n);
  console.log('Import complete ✔');
}

main().catch((e) => { console.error(e); process.exit(1); });
