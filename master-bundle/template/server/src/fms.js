// =============================================================================
//  FMS engine – the Google Sheet "reminder machine", rebuilt once for every EPIL portal.
//
//  Sheet idea                          → here
//  one row per record                  → records
//  Planned / Actual / Status / Delay   → step_instances (one row per step of a record)
//  WORKDAY(prev actual, TAT) + office  → plannedFrom() with the working calendar
//  Data tab (form log of step updates) → completeStep() + activity log
//  Looker Studio "pending" report      → listTasks()
//
//  The step list comes from project.config.js; admins can override doer / TAT in Settings.
// =============================================================================
import config from '../project.config.js';
import { all, get, run, batch, now, nowWall, fmt, parse, logActivity, httpError } from './db.js';

export const PROCESSES = config.processes;
export const process_ = (key) => {
  const p = PROCESSES.find((x) => x.key === key);
  if (!p) throw httpError(404, `Unknown process "${key}"`);
  return p;
};
const ALL_STEPS = PROCESSES.flatMap((p) => p.steps.map((s, i) => ({ ...s, process: p.key, no: i + 1, results: s.results || [{ value: 'Done', color: 'green' }], fields: s.fields || [] })));
const STOP = ['reject', 'drop', 'hold', 'close'];
const STATUS_FOR = { reject: 'Rejected', drop: 'Dropped', hold: 'Hold', close: 'Closed' };

/** Steps of one process with the admin overrides (doer / TAT) applied. */
export async function stepsOf(processKey) {
  const over = Object.fromEntries((await all('SELECT * FROM step_settings')).map((s) => [s.code, s]));
  return ALL_STEPS.filter((s) => !processKey || s.process === processKey).map((s) => {
    const o = over[s.code];
    if (!o) return s;
    const tat = o.tat_hours != null ? { hours: o.tat_hours } : o.tat_days != null ? { days: o.tat_days } : s.tat;
    return { ...s, doer: o.doer_role || s.doer, doer_user_id: o.doer_user_id || null, tat };
  });
}
export const stepByCode = async (code) => (await stepsOf()).find((s) => s.code === code);

// ---------------------------------------------------------------------------
// Working calendar: weekly off + holidays + office hours (settings override config)
// ---------------------------------------------------------------------------
export async function calendar() {
  const s = Object.fromEntries((await all(`SELECT key, value FROM settings WHERE key IN ('work_start_hour','work_end_hour','weekly_off')`)).map((x) => [x.key, x.value]));
  const startH = Number(s.work_start_hour ?? config.calendar.workStartHour);
  const endH = Number(s.work_end_hour ?? config.calendar.workEndHour);
  const weekOff = s.weekly_off != null ? String(s.weekly_off).split(',').filter((x) => x !== '').map(Number) : config.calendar.weeklyOff;
  const holidays = new Set((await all('SELECT date FROM holidays')).map((h) => h.date));
  const isOff = (d) => weekOff.includes(d.getUTCDay()) || holidays.has(fmt(d).slice(0, 10));
  return { startH, endH, isOff };
}

/** Planned date = base + TAT in working days (end of office hours) or working hours. */
export function addWorking(base, tat, cal) {
  const { startH, endH, isOff } = cal;
  const d = new Date(base);
  const days = tat?.days ?? 0;
  const hours = tat?.hours;
  if (hours != null) {
    let left = hours * 60;
    if (isOff(d) || d.getUTCHours() >= endH) { do d.setUTCDate(d.getUTCDate() + 1); while (isOff(d)); d.setUTCHours(startH, 0, 0, 0); }
    if (d.getUTCHours() < startH) d.setUTCHours(startH, 0, 0, 0);
    while (left > 0) {
      const endOfDay = new Date(d); endOfDay.setUTCHours(endH, 0, 0, 0);
      const can = (endOfDay - d) / 60000;
      if (left <= can) { d.setTime(d.getTime() + left * 60000); left = 0; } else {
        left -= can;
        do d.setUTCDate(d.getUTCDate() + 1); while (isOff(d));
        d.setUTCHours(startH, 0, 0, 0);
      }
    }
    return d;
  }
  if (days <= 0) {
    if (d.getUTCHours() >= endH || isOff(d)) { do d.setUTCDate(d.getUTCDate() + 1); while (isOff(d)); }
    d.setUTCHours(endH, 0, 0, 0);
    return d;
  }
  let left = Math.ceil(days);
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (!isOff(d)) left--; }
  d.setUTCHours(endH, 0, 0, 0);
  return d;
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------
export const parseRecord = (r) => (r ? { ...r, fields: JSON.parse(r.fields || '{}') } : r);

export async function nextCode(proc) {
  const rows = await all('SELECT code FROM records WHERE process=?', proc.key);
  const max = rows.reduce((m, r) => Math.max(m, parseInt(String(r.code).split('-').pop(), 10) || 0), (proc.codeStart || 1) - 1);
  return `${proc.codePrefix}-${max + 1}`;
}

export function titleOf(proc, fields) {
  return (proc.title || []).map((k) => fields[k]).filter(Boolean).join(' – ') || null;
}

/** Validate + normalise field values against the process definition. */
export async function cleanFields(proc, input, { partial = false, recordId = null } = {}) {
  const out = {};
  for (const f of proc.fields) {
    if (!(f.key in input)) {
      if (!partial && f.required) throw httpError(400, `${f.label} is required`);
      continue;
    }
    let v = input[f.key];
    if (typeof v === 'string') v = v.trim();
    if (v === '' || v == null) {
      if (f.required) throw httpError(400, `${f.label} is required`);
      out[f.key] = null;
      continue;
    }
    if (f.type === 'number' || f.type === 'money') {
      v = Number(String(v).replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(v)) throw httpError(400, `${f.label} must be a number`);
    }
    if (f.type === 'phone') {
      const digits = String(v).replace(/\D/g, '');
      if (digits.length < 10) throw httpError(400, `${f.label} needs 10 digits`);
      v = digits.slice(-10);
    }
    if (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(v)) throw httpError(400, `${f.label} is not a valid email`);
    if (f.type === 'select' && f.options && !f.options.includes(v)) throw httpError(400, `${f.label}: choose from the list`);
    if (f.type === 'record') {
      const parent = await get('SELECT id FROM records WHERE id=? AND process=?', Number(v), f.process);
      if (!parent) throw httpError(400, `${f.label}: record not found`);
      v = Number(v);
    }
    if (f.unique) {
      const dup = await get(`SELECT code FROM records WHERE process=? AND json_extract(fields, '$.${f.key}')=? AND id IS NOT ?`, proc.key, v, recordId);
      if (dup) throw httpError(409, `${f.label} ${v} already exists in ${dup.code}`);
    }
    out[f.key] = v;
  }
  return out;
}

export async function createRecord(procKey, input, user, { startFlow = true } = {}) {
  const proc = process_(procKey);
  const fields = await cleanFields(proc, input);
  const parentField = proc.fields.find((f) => f.type === 'record' && f.process === proc.parent);
  const code = await nextCode(proc);
  const r = await run(`INSERT INTO records(process, code, title, parent_id, status, fields, created_by, created_at, updated_at) VALUES(?,?,?,?, 'Open', ?,?,?,?)`,
    proc.key, code, titleOf(proc, fields), parentField ? fields[parentField.key] : null, JSON.stringify(fields), user?.id ?? null, now(), now());
  const id = Number(r.lastInsertRowid);
  await logActivity(id, `${proc.noun} created`, code, user?.id);
  if (startFlow) {
    const first = (await stepsOf(proc.key)).find((s) => !s.optional);
    if (first) await activateStep(id, first, nowWall(), fields);
  }
  return id;
}

export async function updateRecord(procKey, id, input, user) {
  const proc = process_(procKey);
  const rec = parseRecord(await get('SELECT * FROM records WHERE id=? AND process=?', id, proc.key));
  if (!rec) throw httpError(404, 'Record not found');
  const fields = { ...rec.fields, ...(await cleanFields(proc, input, { partial: true, recordId: rec.id })) };
  await run('UPDATE records SET fields=?, title=?, updated_at=? WHERE id=?', JSON.stringify(fields), titleOf(proc, fields), now(), rec.id);
  await logActivity(rec.id, 'Details edited', Object.keys(input).join(', '), user?.id);
  // steps planned from a date field (e.g. joining date) follow the new date
  for (const s of (await stepsOf(proc.key)).filter((x) => x.planFrom && input[x.planFrom])) {
    const planned = plannedFromField(s, fields[s.planFrom], await calendar());
    if (planned) await run(`UPDATE step_instances SET planned_at=? WHERE record_id=? AND step_code=? AND state='pending'`, fmt(planned), rec.id, s.code);
  }
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------
/** A step planned from a record field: a date+time is used as it is, a date gets the step TAT added (end of office day). */
function plannedFromField(step, value, cal) {
  const d = parse(value);
  if (!d) return null;
  return String(value).length > 10 ? d : addWorking(d, step.tat, cal);
}

export async function activateStep(recordId, step, base = nowWall(), fields = null) {
  const cal = await calendar();
  let planned = null;
  if (step.planFrom) {
    const f = fields || parseRecord(await get('SELECT fields FROM records WHERE id=?', recordId))?.fields || {};
    planned = plannedFromField(step, f[step.planFrom], cal);
  }
  planned ||= addWorking(base, step.tat, cal);
  await run(`INSERT INTO step_instances(record_id, step_code, planned_at, state, created_at) VALUES(?,?,?, 'pending', ?)
    ON CONFLICT(record_id, step_code) DO UPDATE SET state='pending', planned_at=excluded.planned_at, actual_at=NULL, result=NULL, remark=NULL`,
  recordId, step.code, fmt(planned), now());
  await run('UPDATE records SET stage=? WHERE id=?', step.name, recordId);
}

/** Next step(s) after a result: explicit `next`, nothing after a stop, else the next non-optional step. */
export async function nextSteps(step, result) {
  if (result.outcome && STOP.includes(result.outcome)) return [];
  const steps = await stepsOf(step.process);
  if (result.next) return [].concat(result.next).map((c) => steps.find((s) => s.code === c)).filter(Boolean);
  const n = steps.find((s) => s.no > step.no && !s.optional);
  return n ? [n] : [];
}

/** Complete a waiting step – the heart of the FMS. */
export async function completeStep(instanceId, { result: value, remark, data = {} }, user) {
  const inst = await get('SELECT * FROM step_instances WHERE id=?', instanceId);
  if (!inst) throw httpError(404, 'Step not found');
  if (inst.state !== 'pending') throw httpError(400, `This step is already ${inst.state}`);
  const step = await stepByCode(inst.step_code);
  const result = step.results.find((r) => r.value === value);
  if (!result) throw httpError(400, 'Choose a valid result');
  for (const k of result.requires || []) {
    if (!data[k]) throw httpError(400, `${step.fields.find((f) => f.key === k)?.label || k} is required`);
  }
  if (user && user.role !== 'admin' && step.doer !== user.role && step.doer_user_id !== user.id) throw httpError(403, `Only ${config.roles[step.doer] || step.doer} can update this step`);
  const rec = parseRecord(await get('SELECT * FROM records WHERE id=?', inst.record_id));

  // step fields also update the record (e.g. joining_date, interview_at)
  const stepFields = Object.fromEntries(step.fields.filter((f) => data[f.key] != null && data[f.key] !== '').map((f) => [f.key, data[f.key]]));
  if (Object.keys(stepFields).length) {
    rec.fields = { ...rec.fields, ...stepFields };
    await run('UPDATE records SET fields=?, updated_at=? WHERE id=?', JSON.stringify(rec.fields), now(), rec.id);
  }

  if (result.outcome === 'replan') {
    const cal = await calendar();
    const when = (step.planFrom && plannedFromField(step, stepFields[step.planFrom], cal)) || addWorking(nowWall(), step.tat?.days || step.tat?.hours ? step.tat : { days: 1 }, cal);
    await run('UPDATE step_instances SET planned_at=?, remark=?, follow_ups=follow_ups+1 WHERE id=?', fmt(when), remark ?? null, inst.id);
    await logActivity(rec.id, `${step.name}: ${value}`, remark, user?.id);
    return;
  }

  const actual = nowWall();
  const planned = parse(inst.planned_at);
  const delay = planned ? Math.max(0, (actual - planned) / 36e5) : 0;
  const upd = await run(`UPDATE step_instances SET state='done', actual_at=?, result=?, remark=?, data=?, delay_hours=?, done_by=? WHERE id=? AND state='pending'`,
    fmt(actual), value, remark ?? null, JSON.stringify(data), Math.round(delay * 10) / 10, user?.id ?? null, inst.id);
  if (!upd.changes) throw httpError(409, 'This step was just updated by someone else');
  await logActivity(rec.id, `${step.name}: ${value}`, remark, user?.id);

  if (result.spawn) {
    const target = process_(result.spawn);
    const link = target.fields.find((f) => f.type === 'record' && f.process === rec.process);
    const copy = Object.fromEntries(target.fields.filter((f) => f.key in rec.fields).map((f) => [f.key, rec.fields[f.key]]));
    if (link) copy[link.key] = rec.id;
    const childId = await createRecord(target.key, copy, user);
    await logActivity(rec.id, `Moved to ${target.label}`, null, user?.id);
    await logActivity(childId, `Created from ${rec.code}`, null, user?.id);
  }

  if (result.outcome && STOP.includes(result.outcome)) {
    const status = STATUS_FOR[result.outcome];
    await run(`UPDATE step_instances SET state='cancelled' WHERE record_id=? AND state='pending'`, rec.id);
    await run('UPDATE records SET status=?, stage=?, closed_at=? WHERE id=?', status, result.outcome === 'close' ? value : `${status} at ${step.name}`, now(), rec.id);
    return;
  }
  const nexts = await nextSteps(step, result);
  for (const n of nexts) await activateStep(rec.id, n, actual, rec.fields);
  const proc = process_(rec.process);
  if (proc.closeWhenStepsDone !== false && !nexts.length && !(await get(`SELECT 1 FROM step_instances WHERE record_id=? AND state='pending'`, rec.id))) {
    await run(`UPDATE records SET status='Closed', stage='Completed', closed_at=? WHERE id=?`, now(), rec.id);
  }
}

// ---------------------------------------------------------------------------
// Sheet view: every step of a record with its status (same colours as the FMS sheet)
//   done · stopped (done with a stop result) · progress · late · pending (still to come) · na
// ---------------------------------------------------------------------------
export function flowOf(steps, insts, nowStr = now()) {
  const today = nowStr.slice(0, 10);
  const by = Object.fromEntries(insts.map((i) => [i.step_code, i]));
  const ended = insts.some((i) => i.state === 'done' && steps.find((s) => s.code === i.step_code)?.results.find((r) => r.value === i.result && STOP.includes(r.outcome)));
  const maxNo = Math.max(0, ...insts.map((i) => steps.find((s) => s.code === i.step_code)?.no || 0));
  return steps.map((s) => {
    const i = by[s.code];
    let status = 'na';
    if (i?.state === 'done') status = s.results.find((r) => r.value === i.result && STOP.includes(r.outcome) && r.outcome !== 'close') ? 'stopped' : 'done';
    else if (i?.state === 'pending') status = i.planned_at && i.planned_at.slice(0, 10) < today ? 'late' : 'progress';
    else if (!i && !ended && !s.optional && s.no > maxNo) status = 'pending';
    let delay_days = null;
    if (i?.planned_at && ['done', 'stopped', 'late'].includes(status)) {
      const end = i.state === 'done' ? (i.actual_at || '').slice(0, 10) : today;
      delay_days = Math.max(0, Math.round((Date.parse(end) - Date.parse(i.planned_at.slice(0, 10))) / 864e5));
    }
    return { code: s.code, status, result: i?.result || null, planned_at: i?.planned_at || null, actual_at: i?.actual_at || null, delay_days, id: i?.id || null };
  });
}

export async function attachFlow(procKey, rows) {
  if (!rows.length) return rows;
  const steps = await stepsOf(procKey);
  const insts = await all('SELECT id, record_id, step_code, state, result, planned_at, actual_at FROM step_instances WHERE record_id IN (SELECT value FROM json_each(?))',
    JSON.stringify(rows.map((r) => r.id)));
  const by = {};
  for (const i of insts) (by[i.record_id] ||= []).push(i);
  const n = now();
  for (const r of rows) r.flow = flowOf(steps, by[r.id] || [], n);
  return rows;
}

// ---------------------------------------------------------------------------
// Looker – waiting steps (what the old Looker Studio "pending" report showed)
// ---------------------------------------------------------------------------
export async function listTasks({ user, scope = 'mine', when = 'due', process: procKey, q } = {}) {
  const where = [`si.state='pending'`];
  const params = [];
  if (procKey) { where.push('r.process=?'); params.push(procKey); }
  const endToday = `${now().slice(0, 10)} 23:59:59`;
  if (when === 'due') { where.push('si.planned_at <= ?'); params.push(endToday); }
  if (when === 'overdue') { where.push('si.planned_at < ?'); params.push(now()); }
  if (when === 'upcoming') { where.push('si.planned_at > ?'); params.push(endToday); }
  const rows = await all(`SELECT si.id, si.record_id, si.step_code, si.planned_at, si.follow_ups, r.code, r.title, r.process, r.fields
    FROM step_instances si JOIN records r ON r.id=si.record_id WHERE ${where.join(' AND ')} ORDER BY si.planned_at LIMIT 2000`, ...params);
  const steps = Object.fromEntries((await stepsOf()).map((s) => [s.code, s]));
  const nowD = nowWall();
  let out = rows.map((t) => {
    const s = steps[t.step_code];
    return { ...t, fields: JSON.parse(t.fields || '{}'), step: s ? { code: s.code, no: s.no, name: s.name, how: s.how, doer: s.doer, doer_user_id: s.doer_user_id, results: s.results, fields: s.fields } : null,
      overdue_hours: t.planned_at ? Math.max(0, Math.round((nowD - parse(t.planned_at)) / 36e5)) : 0 };
  }).filter((t) => t.step);
  if (scope === 'mine' && user && user.role !== 'admin') out = out.filter((t) => (t.step.doer_user_id ? t.step.doer_user_id === user.id : t.step.doer === user.role));
  if (q) {
    const ql = q.toLowerCase();
    out = out.filter((t) => [t.code, t.title, t.step.name, ...Object.values(t.fields)].some((v) => v != null && String(v).toLowerCase().includes(ql)));
  }
  return out;
}

/** Bulk-load rows exported from the old Google Sheet (see docs/07-migration-playbook.md). */
export async function importRows(procKey, rows, user) {
  const proc = process_(procKey);
  const steps = await stepsOf(proc.key);
  let created = 0;
  const errors = [];
  for (const [i, row] of rows.entries()) {
    try {
      const id = await createRecord(proc.key, row.fields || row, user, { startFlow: false });
      const list = [];
      // optional step history: { S01: { actual_at, result, planned_at } }
      for (const s of steps) {
        const h = row.steps?.[s.code];
        if (!h) continue;
        list.push([`INSERT INTO step_instances(record_id, step_code, planned_at, actual_at, state, result, remark, created_at) VALUES(?,?,?,?,?,?,?,?)`,
          id, s.code, h.planned_at || null, h.actual_at || null, h.actual_at ? 'done' : 'pending', h.result || null, 'Imported from sheet', now()]);
      }
      if (list.length) {
        await batch(list);
        // stage = the waiting step, else the last finished step's result
        const open = steps.find((s) => row.steps?.[s.code] && !row.steps[s.code].actual_at);
        const last = [...steps].reverse().find((s) => row.steps?.[s.code]?.actual_at);
        await run('UPDATE records SET stage=? WHERE id=?', open ? open.name : last ? row.steps[last.code].result || last.name : 'Imported', id);
      }
      if (row.code) await run('UPDATE records SET code=? WHERE id=?', row.code, id);
      if (row.status) await run('UPDATE records SET status=? WHERE id=?', row.status, id);
      if (!list.length && (!row.status || row.status === 'Open')) {
        const first = steps.find((s) => !s.optional);
        if (first) await activateStep(id, first);
      }
      created++;
    } catch (e) { errors.push({ row: i + 1, error: e.message }); }
  }
  return { created, errors };
}
