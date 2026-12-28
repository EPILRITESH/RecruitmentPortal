// Interview Forms – every answer a candidate submits on their personal interview-form link (/apply/<token>, Step 6).
// Answers live on candidates.form_data (JSON) + form_at; this lists them in one place.
import { Router } from 'express';
import { all, get, run, logActivity } from '../db.js';
import { attachForm, normMobile } from '../candidates.js';
import { httpError } from '../workflow.js';
import { requireAuth } from '../auth.js';

const r = Router();
r.use(requireAuth);

r.get('/interview-forms', async (req, res) => {
  const { q, from, to } = req.query;
  const like = q ? `%${q}%` : null;
  // forms not linked yet → try to link them first (same mobile, or name + position + date)
  try { await (await import('../formLink.js')).autoLinkForms(); } catch (e) { console.error('form link', e.message); }
  // every form that was filled (common link, personal link, old Google Form) – linked to its outward entry where found
  const W = `(? IS NULL OR COALESCE(c.name, s.name) LIKE ? OR COALESCE(c.mobile, s.mobile) LIKE ? OR c.code LIKE ? OR r.designation LIKE ? OR r.company LIKE ? OR s.form_data LIKE ?)
      AND (? IS NULL OR substr(s.form_at,1,10) >= ?) AND (? IS NULL OR substr(s.form_at,1,10) <= ?)`;
  const P = [like, like, like, like, like, like, like, from || null, from || null, to || null, to || null];
  const filled = await all(`SELECT * FROM (
      SELECT s.id AS sub_id, s.form_at, s.form_data, s.source AS form_source, s.name AS form_name, s.mobile AS form_mobile,
        c.id, c.code, c.name, c.mobile, c.email, c.source, c.status, c.stage, c.resume_path, c.resume_url, c.apply_token, r.designation, r.company
      FROM form_submissions s LEFT JOIN candidates c ON c.id=s.candidate_id LEFT JOIN requirements r ON r.id=c.requirement_id
      WHERE ${W}
      UNION ALL
      SELECT NULL, c.form_at, c.form_data, 'Personal link', c.name, c.mobile,
        c.id, c.code, c.name, c.mobile, c.email, c.source, c.status, c.stage, c.resume_path, c.resume_url, c.apply_token, r.designation, r.company
      FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id LEFT JOIN form_submissions s ON s.id=-1
      WHERE c.form_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM form_submissions x WHERE x.candidate_id=c.id) AND ${W.replace(/s\.form_data/g, 'c.form_data').replace(/s\.form_at/g, 'c.form_at')}
    ) ORDER BY form_at DESC`, ...P, ...P);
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

// link a form that came in without a matching outward entry to an outward code (OUT-xxxx)
r.post('/interview-forms/submissions/:id/link', async (req, res) => {
  const sub = await get('SELECT * FROM form_submissions WHERE id=?', req.params.id);
  if (!sub) throw httpError(404, 'Form not found');
  const code = String(req.body?.code || '').trim().toUpperCase();
  const c = await get('SELECT id, code, resume_path FROM candidates WHERE code=? OR code=?', code, `OUT-${code.replace(/\D/g, '')}`);
  if (!c) throw httpError(404, `No outward entry ${code}`);
  const fd = JSON.parse(sub.form_data || '{}');
  await attachForm(c.id, fd, sub.form_at, { resumePath: c.resume_path ? null : fd.resume_file || null, log: null });
  await run('UPDATE form_submissions SET candidate_id=? WHERE id=?', c.id, sub.id);
  await logActivity('candidate', c.id, 'Interview form linked', `Mobile on form: ${normMobile(sub.mobile)}`, req.user?.id);
  res.json({ ok: true, code: c.code });
});

export default r;
