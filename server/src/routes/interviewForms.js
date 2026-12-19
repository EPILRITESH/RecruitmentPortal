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
  // filled on the common link (or the old Google Form) but no outward entry with that mobile yet
  const unlinked = await all(`SELECT id, mobile, name, form_at, form_data, source FROM form_submissions
    WHERE candidate_id IS NULL AND (? IS NULL OR name LIKE ? OR mobile LIKE ? OR form_data LIKE ?)
      AND (? IS NULL OR substr(form_at,1,10) >= ?) AND (? IS NULL OR substr(form_at,1,10) <= ?)
    ORDER BY form_at DESC LIMIT 1000`, like, like, like, like, from || null, from || null, to || null, to || null);
  res.json({
    filled: filled.map((x) => ({ ...x, form_data: x.form_data ? JSON.parse(x.form_data) : {} })),
    waiting,
    unlinked: unlinked.map((x) => ({ ...x, form_data: x.form_data ? JSON.parse(x.form_data) : {} })),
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
