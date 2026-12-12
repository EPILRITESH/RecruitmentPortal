// Interview Forms – every answer a candidate submits on their personal interview-form link (/apply/<token>, Step 6).
// Answers live on candidates.form_data (JSON) + form_at; this lists them in one place.
import { Router } from 'express';
import { all } from '../db.js';
import { requireAuth } from '../auth.js';

const r = Router();
r.use(requireAuth);

r.get('/interview-forms', async (req, res) => {
  const { q, from, to } = req.query;
  const like = q ? `%${q}%` : null;
  const filled = await all(`SELECT c.id, c.code, c.name, c.mobile, c.email, c.source, c.status, c.stage, c.form_at, c.form_data, c.resume_path, c.resume_url,
      c.apply_token, r.designation, r.company
    FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id
    WHERE c.form_at IS NOT NULL
      AND (? IS NULL OR c.name LIKE ? OR c.mobile LIKE ? OR c.code LIKE ? OR r.designation LIKE ? OR r.company LIKE ?)
      AND (? IS NULL OR substr(c.form_at,1,10) >= ?) AND (? IS NULL OR substr(c.form_at,1,10) <= ?)
    ORDER BY c.form_at DESC`,
  like, like, like, like, like, like, from || null, from || null, to || null, to || null);
  // Step 6 still open = link shared (or due) but the candidate has not filled it yet
  const waiting = await all(`SELECT c.id, c.code, c.name, c.mobile, c.source, c.stage, c.apply_token, r.designation, r.company, si.planned_at
    FROM step_instances si JOIN candidates c ON c.id=si.entity_id LEFT JOIN requirements r ON r.id=c.requirement_id
    WHERE si.entity_type='candidate' AND si.step_code='S06' AND si.state='pending' AND c.form_at IS NULL
      AND (? IS NULL OR c.name LIKE ? OR c.mobile LIKE ? OR c.code LIKE ? OR r.designation LIKE ? OR r.company LIKE ?)
    ORDER BY si.planned_at`, like, like, like, like, like, like);
  res.json({
    filled: filled.map((x) => ({ ...x, form_data: x.form_data ? JSON.parse(x.form_data) : {} })),
    waiting,
  });
});

export default r;
