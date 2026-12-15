// Recruitment Deck – the Looker Studio "RECRUITMENT DECK – 2026" inside the portal.
// One endpoint returns light event rows; the page filters / groups them (week, month, designation, source).
import { Router } from 'express';
import { all, setting, setSetting, now } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';

const r = Router();
r.use(requireAuth);

export const DEFAULT_TARGETS = {
  week: { outward: 45, interview: 5, selection: 1, retained: 1 },
  month: { outward: 192, interview: 21, selection: 4, retained: 1 },
  onboard_week: { selection: 1, hr: 1, training: 1, accessories: 1, mis: 1, retained: 1 },
  onboard_month: { selection: 1, hr: 1, training: 1, accessories: 1, mis: 1, retained: 1 },
};

// metric → step + result (actual / planned date of that step)
const STEP_EVENTS = [
  ['screening', 'S04', "result='Accepted'"], // screening cleared (Step 4 Accepted), by Step 4 actual date
  ['interview', 'S07', "result='Came'"],
  ['selection', 'S08', "result='Selected'"],
  ['selection', 'S09', "result='Selected'"], // hold → later selected
  ['hr', 'S16', "result='Joined'"],
  ['training', 'S17', "1=1"],
  ['accessories', 'S18', "1=1"],
  ['mis', 'S21', "1=1"],
  ['retained', 'S23', "result='Working'"],
  ['agency', 'S22', "result='Paid'"],
];

r.get('/deck', async (req, res) => {
  const cand = await all(`SELECT c.id, c.name, c.mobile, c.requirement_id, c.source, c.created_at, r.designation, r.company
    FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id`);
  const onb = await all('SELECT id, candidate_id, agency_payment, joining_date FROM onboardings');
  const onbCand = Object.fromEntries(onb.map((o) => [o.id, o]));
  const C = Object.fromEntries(cand.map((c) => [c.id, c]));
  const ev = [];
  const push = (t, c, d, p, extra = {}) => c && ev.push({ t, c: c.id, d: d?.slice(0, 10) || null, p: p?.slice(0, 10) || null, ...extra });
  // Outward = the outward entry itself, dated by its entry date (the Timestamp column of the Outward sheet)
  for (const c of cand) push('outward', c, c.created_at, c.created_at);
  for (const [t, code, cond] of STEP_EVENTS) {
    const rows = await all(`SELECT entity_type, entity_id, planned_at, actual_at, result FROM step_instances WHERE step_code=? AND state='done' AND ${cond}`, code);
    for (const x of rows) {
      const c = x.entity_type === 'candidate' ? C[x.entity_id] : C[onbCand[x.entity_id]?.candidate_id];
      push(t, c, x.actual_at, x.planned_at, t === 'agency' ? { amt: onbCand[x.entity_id]?.agency_payment || 0 } : {});
      // Joined = HR orientation "Joined", dated by the joining date
      if (t === 'hr') push('joined', c, onbCand[x.entity_id]?.joining_date || x.actual_at, null);
    }
  }
  // Duplicates: only a true double entry is counted once – same mobile, same name, same requirement,
  // entered on the same day. Re-sending the same person on another day is a new outward entry and counts
  // (exactly like the Outward sheet). Records themselves are not touched.
  const first = (n) => String(n || '').toLowerCase().replace(/[^a-z\s]/g, '').trim().split(/\s+/)[0] || '';
  const pk = Object.fromEntries(cand.map((c) => {
    const m = String(c.mobile || '').replace(/\D/g, '').slice(-10);
    if (m.length !== 10) return [c.id, `id:${c.id}`]; // no usable mobile → never merged
    return [c.id, `${m}|${first(c.name)}|${c.requirement_id || 0}|${String(c.created_at || '').slice(0, 10)}`];
  }));
  const firstOf = new Map();
  for (const e of ev) {
    const k = `${e.t}|${pk[e.c]}`;
    const cur = firstOf.get(k);
    const better = !cur || (e.d && (!cur.d || e.d < cur.d)) || (!e.d && !cur.d && (e.p || '') < (cur.p || ''));
    if (better) firstOf.set(k, e);
  }
  const events = [...firstOf.values()];
  const duplicates = ev.length - events.length;
  const candidates = cand.map((c) => ({ id: c.id, name: c.name, source: c.source, designation: c.designation || '', company: c.company || '' }));
  const requirements = await all(`SELECT id, code, company, designation, status, substr(COALESCE(request_date, created_at),1,10) AS d FROM requirements`);
  const portal = await all(`SELECT platform, posted_date AS d, amount FROM portal_payments`);
  const targets = { ...DEFAULT_TARGETS, ...JSON.parse((await setting('deck_targets', '')) || '{}') };
  res.json({ events, duplicates, candidates, requirements, portal, targets, today: now().slice(0, 10) }); // India date, not UTC
});

r.put('/deck/targets', requireRole(), async (req, res) => {
  const t = req.body || {};
  const clean = {};
  for (const k of Object.keys(DEFAULT_TARGETS)) {
    clean[k] = {};
    for (const m of Object.keys(DEFAULT_TARGETS[k])) clean[k][m] = Math.max(0, Number(t?.[k]?.[m] ?? DEFAULT_TARGETS[k][m]) || 0);
  }
  await setSetting('deck_targets', JSON.stringify(clean));
  res.json(clean);
});

export default r;
