// Dashboard (Looker deck) for every process: KPI cards, Plan vs Actual per step, weekly Mon–Sun table, doer MIS.
import { Router } from 'express';
import config from '../../project.config.js';
import { all, now, parse, fmt } from '../db.js';
import { requireAuth } from '../auth.js';
import { stepsOf } from '../fms.js';

const r = Router();
r.use(requireAuth);

/** Monday of the week of a "YYYY-MM-DD..." string (weeks run Monday → Sunday). */
export function weekStart(s) {
  const d = parse(String(s).slice(0, 10));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return fmt(d).slice(0, 10);
}
const addDays = (ymd, n) => { const d = parse(ymd); d.setUTCDate(d.getUTCDate() + n); return fmt(d).slice(0, 10); };

r.get('/dashboard', async (req, res) => {
  const today = now().slice(0, 10);
  const from = req.query.from || addDays(weekStart(today), -49); // default: last 8 weeks
  const to = req.query.to || addDays(weekStart(today), 6);
  const lo = `${from} 00:00:00`; const hi = `${to} 23:59:59`;
  const steps = await stepsOf();
  const stepBy = Object.fromEntries(steps.map((s) => [s.code, s]));
  const insts = await all(`SELECT si.step_code, si.planned_at, si.actual_at, si.state, si.result, si.done_by, r.process, u.name AS doer
    FROM step_instances si JOIN records r ON r.id=si.record_id LEFT JOIN users u ON u.id=si.done_by
    WHERE si.state<>'cancelled' AND ((si.planned_at BETWEEN ? AND ?) OR (si.actual_at BETWEEN ? AND ?) OR (si.state='pending' AND si.planned_at < ?))`, lo, hi, lo, hi, now());
  const inRange = (v) => v && v >= lo && v <= hi;
  const n = now();

  // KPI cards
  const counts = await all('SELECT process, status, COUNT(*) n FROM records GROUP BY process, status');
  const kpis = (config.dashboard?.kpis || []).map((k) => {
    let value;
    if (k.step) value = insts.filter((i) => i.step_code === k.step && i.state === 'done' && (!k.result || i.result === k.result) && inRange(i.actual_at)).length;
    else value = counts.filter((c) => c.process === k.process && (!k.status || c.status === k.status)).reduce((s, c) => s + c.n, 0);
    return { ...k, value };
  });

  // Plan vs Actual per step + weekly table
  const processes = config.processes.map((p) => {
    const ps = steps.filter((s) => s.process === p.key);
    const rows = ps.map((s) => {
      const list = insts.filter((i) => i.step_code === s.code);
      const planned = list.filter((i) => inRange(i.planned_at)).length;
      const done = list.filter((i) => i.state === 'done' && inRange(i.actual_at));
      const ontime = done.filter((i) => !i.planned_at || i.actual_at <= i.planned_at).length;
      return { code: s.code, no: s.no, name: s.name, doer: config.roles[s.doer] || s.doer, planned, actual: done.length, ontime,
        ontime_pct: done.length ? Math.round((ontime / done.length) * 100) : null,
        pending: list.filter((i) => i.state === 'pending').length, late: list.filter((i) => i.state === 'pending' && i.planned_at < n).length };
    });
    const weeks = [];
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
      const wl = `${w} 00:00:00`; const wh = `${addDays(w, 6)} 23:59:59`;
      weeks.push({ start: w, end: addDays(w, 6), current: w === weekStart(today),
        cells: ps.map((s) => {
          const list = insts.filter((i) => i.step_code === s.code);
          return { planned: list.filter((i) => i.planned_at >= wl && i.planned_at <= wh).length, actual: list.filter((i) => i.state === 'done' && i.actual_at >= wl && i.actual_at <= wh).length };
        }) });
    }
    return { key: p.key, label: p.label, steps: rows, weeks: weeks.reverse() };
  });

  // Doer MIS: work done in the range and how much of it was on time
  const mis = {};
  for (const i of insts.filter((x) => x.state === 'done' && inRange(x.actual_at))) {
    const k = i.doer || '(sheet import)';
    mis[k] ||= { doer: k, done: 0, ontime: 0 };
    mis[k].done++;
    if (!i.planned_at || i.actual_at <= i.planned_at) mis[k].ontime++;
  }
  const late = {};
  for (const i of insts.filter((x) => x.state === 'pending' && x.planned_at < n)) {
    const role = config.roles[stepBy[i.step_code]?.doer] || stepBy[i.step_code]?.doer;
    late[role] = (late[role] || 0) + 1;
  }
  res.json({ from, to, kpis, processes, mis: Object.values(mis).map((m) => ({ ...m, score: Math.round((m.ontime / m.done) * 100) })).sort((a, b) => b.done - a.done), late });
});

export default r;
