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
  // Every entry counts – no duplicate merging (each outward row in the sheet is one count)
  const events = ev;
  const candidates = cand.map((c) => ({ id: c.id, name: c.name, source: c.source, designation: c.designation || '', company: c.company || '' }));
  const requirements = await all(`SELECT id, code, company, designation, status, substr(COALESCE(request_date, created_at),1,10) AS d FROM requirements`);
  const portal = await all(`SELECT platform, posted_date AS d, amount FROM portal_payments`);
  // applications that came in from the job portals (Outward → Review queue), by the day they came
  const intake = await all(`SELECT source, substr(created_at,1,10) AS d FROM intake`);
  const targets = { ...DEFAULT_TARGETS, ...JSON.parse((await setting('deck_targets', '')) || '{}') };
  res.json({ events, duplicates: 0, candidates, requirements, portal, intake, targets, today: now().slice(0, 10) }); // India date, not UTC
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
