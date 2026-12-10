// Rescue board (late steps + PC follow-ups) and plan-vs-actual performance per person / step.
import { Router } from 'express';
import { all, get, run, now, logActivity } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { getSteps, httpError } from '../workflow.js';

const r = Router();
r.use(requireAuth);

const ENT_JOIN = `
  LEFT JOIN requirements rq ON si.entity_type='requirement' AND rq.id=si.entity_id
  LEFT JOIN candidates c ON si.entity_type='candidate' AND c.id=si.entity_id
  LEFT JOIN requirements cr ON cr.id=c.requirement_id
  LEFT JOIN onboardings o ON si.entity_type='onboarding' AND o.id=si.entity_id
  LEFT JOIN candidates oc ON oc.id=o.candidate_id
  LEFT JOIN requirements ocr ON ocr.id=oc.requirement_id`;
const ENT_COLS = `COALESCE(rq.code, c.code, o.code) AS record_code,
  COALESCE(rq.designation || ' – ' || rq.company, c.name, oc.name) AS name,
  COALESCE(c.mobile, oc.mobile) AS mobile, COALESCE(cr.designation, ocr.designation) AS designation`;

// A step moves to the Rescue Board only once its planned DATE has passed and it is still not done.
// Delay = whole calendar days since the planned date (planned yesterday = 1 day late).
export const daysLate = (planned, today) => Math.round((Date.parse(today) - Date.parse(String(planned).slice(0, 10))) / 864e5);

// Every late pending step, grouped by stage → step (like the RESCUE sheet: Planned / Delay / Follow-1 / Follow-2)
r.get('/rescue', async (req, res) => {
  const rows = await all(`SELECT si.id, si.entity_type, si.entity_id, si.step_code, si.planned_at, si.follow1_at, si.follow2_at, si.follow_remark, si.follow_ups,
      s.no, s.stage, s.short_name, s.name AS step_name, s.doer_role, s.options, s.fields, u.name AS doer_name, ${ENT_COLS}
    FROM step_instances si JOIN steps s ON s.code=si.step_code LEFT JOIN users u ON u.id=s.doer_user_id ${ENT_JOIN}
    WHERE si.state='pending' AND si.planned_at IS NOT NULL AND substr(si.planned_at,1,10) < ? ORDER BY s.no, si.planned_at`, now().slice(0, 10));
  const today = now().slice(0, 10);
  const steps = await getSteps();
  const out = { inward: [], outward: [], onboarding: [] };
  for (const s of steps) {
    const items = rows.filter((x) => x.step_code === s.code).map((x) => {
      const delay_days = daysLate(x.planned_at, today);
      const nextFollow = x.follow2_at || x.follow1_at;
      return { ...x, options: JSON.parse(x.options || '[]'), fields: JSON.parse(x.fields || '[]'), delay_days,
        follow_due: !!nextFollow && nextFollow.slice(0, 10) <= today };
    });
    if (items.length) out[s.stage].push({ code: s.code, no: s.no, name: s.name, short_name: s.short_name, items });
  }
  res.json(out);
});

// PC follow-up: date of follow-up 1, then follow-up 2 if the step is still not done on that date
r.post('/rescue/:id/follow', requireRole('pc'), async (req, res) => {
  const { date, remark } = req.body || {};
  if (!date) throw httpError(400, 'Follow-up date required');
  const si = await get('SELECT * FROM step_instances WHERE id=?', req.params.id);
  if (!si || si.state !== 'pending') throw httpError(400, 'This step is not pending any more');
  const slot = !si.follow1_at ? 1 : 2;
  if (slot === 2 && si.follow2_at && si.follow2_at.slice(0, 10) > now().slice(0, 10)) throw httpError(400, 'Follow-up 2 is already planned');
  await run(`UPDATE step_instances SET follow${slot}_at=?, follow_remark=COALESCE(?,follow_remark), follow_ups=follow_ups+1, last_follow_up=? WHERE id=?`,
    `${date} 00:00:00`, remark || null, now(), si.id);
  await logActivity(si.entity_type, si.entity_id, `PC follow-up ${slot} set for ${date}`, remark, req.user.id);
  res.json({ ok: true, slot });
});

// Performance: plan vs actual per doer and per step (done on/before planned = on time)
r.get('/performance', async (req, res) => {
  const from = req.query.from || `${now().slice(0, 7)}-01`;
  const to = req.query.to || now().slice(0, 10);
  const range = [`${from} 00:00:00`, `${to} 23:59:59`];
  const byDoer = await all(`SELECT COALESCE(u.name, 'System / auto') AS doer, u.role,
      COUNT(*) AS done, SUM(CASE WHEN COALESCE(si.delay_hours,0) <= 0 THEN 1 ELSE 0 END) AS on_time,
      ROUND(AVG(CASE WHEN si.delay_hours > 0 THEN si.delay_hours END) / 24.0, 1) AS avg_late_days,
      ROUND(MAX(COALESCE(si.delay_hours,0)) / 24.0, 1) AS max_late_days
    FROM step_instances si LEFT JOIN users u ON u.id=si.done_by
    WHERE si.state='done' AND si.actual_at BETWEEN ? AND ? GROUP BY si.done_by ORDER BY done DESC`, ...range);
  const pending = await all(`SELECT COALESCE(u.name, s.doer_role) AS doer, COUNT(*) AS overdue
    FROM step_instances si JOIN steps s ON s.code=si.step_code LEFT JOIN users u ON u.id=s.doer_user_id
    WHERE si.state='pending' AND substr(si.planned_at,1,10) < ? GROUP BY 1`, now().slice(0, 10));
  const bySteps = await all(`SELECT s.code, s.no, s.short_name, s.stage, COUNT(*) AS done,
      SUM(CASE WHEN COALESCE(si.delay_hours,0) <= 0 THEN 1 ELSE 0 END) AS on_time,
      ROUND(AVG(CASE WHEN si.delay_hours > 0 THEN si.delay_hours END) / 24.0, 1) AS avg_late_days
    FROM step_instances si JOIN steps s ON s.code=si.step_code
    WHERE si.state='done' AND si.actual_at BETWEEN ? AND ? GROUP BY s.code ORDER BY s.no`, ...range);
  const pct = (x) => ({ ...x, score: x.done ? Math.round((x.on_time / x.done) * 100) : null });
  res.json({ from, to, doers: byDoer.map(pct), steps: bySteps.map(pct), overdue: pending });
});

export default r;
