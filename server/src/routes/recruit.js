// Inward (requirements), Outward (candidates), Onboarding, Tasks, Communication, AI
import { Router } from 'express';
import multer from 'multer';
import { all, get, run, now, nextCode, logActivity, fmt, parse } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { startWorkflow, completeStep, listTasks, tracker, attachFlow, replanOnboarding, httpError, autoCompleteStep } from '../workflow.js';
import { runAutomations } from '../automation.js';
import { createCandidate, normMobile, aiScoreCV } from '../candidates.js';
import { generateJD, parseCV, draftMessage, askAssistant, imageToText } from '../ai.js';
import { fillTemplate, candidateVars, sendWhatsApp, sendEmail } from '../notify.js';
import { saveUpload } from '../storage.js';
import { dashboardData } from './reports.js';
import { findJD } from './jd.js';

// Files are kept in memory, then saved to R2 (Cloudflare) or ./uploads (Node) by saveUpload()
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const memUpload = upload;

const r = Router();
r.use(requireAuth);

// ======================= TASKS (to-do machine) =======================
r.get('/tasks', async (req, res) => {
  const { scope = 'mine', when = 'due', stage, q, from, to } = req.query;
  res.json(await listTasks({ user: req.user, scope, when, stage, q, from, to }));
});
async function rescueCounts(user, today) {
  const scope = ['admin', 'pc'].includes(user?.role) ? 'all' : 'mine';
  const late = (await listTasks({ user, scope, when: 'all' })).filter((t) => String(t.planned_at).slice(0, 10) < today);
  const rescue_recruit = late.filter((t) => t.stage === 'inward' || t.stage === 'outward').length;
  const rescue_onb = late.filter((t) => t.stage === 'onboarding').length;
  return { rescue: rescue_recruit + rescue_onb, rescue_recruit, rescue_onb };
}
r.get('/tasks/summary', async (req, res) => {
  const mine = await listTasks({ user: req.user, scope: 'mine', when: 'all' });
  const nowS = now();
  const endToday = nowS.slice(0, 10) + ' 23:59:59';
  res.json({
    overdue: mine.filter((t) => t.planned_at < nowS).length,
    today: mine.filter((t) => t.planned_at >= nowS && t.planned_at <= endToday).length,
    upcoming: mine.filter((t) => t.planned_at > endToday).length,
    // menu badges of the two Rescue Boards: late steps (planned date passed, still not done), counted from the
    // same rows the board shows when it opens (admin / PC = whole team, everyone else = own steps)
    ...(await rescueCounts(req.user, nowS.slice(0, 10))),
  });
});
// Step 6 window: the candidate's interview form (answers, if filled) + what is needed to send the link
r.get('/tasks/:id/form', async (req, res) => {
  const inst = await get('SELECT entity_type, entity_id FROM step_instances WHERE id=?', req.params.id);
  if (!inst || inst.entity_type !== 'candidate') throw httpError(404, 'Step not found');
  const c = await get(`SELECT c.id, c.code, c.name, c.mobile, c.email, c.apply_token, c.form_at, c.form_data, c.resume_path, c.resume_url, r.designation, r.company
    FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id WHERE c.id=?`, inst.entity_id);
  if (!c) throw httpError(404, 'Candidate not found');
  res.json({ ...c, form_data: c.form_data ? JSON.parse(c.form_data) : {} });
});
r.post('/tasks/:id/complete', async (req, res) => {
  const inst = await completeStep(Number(req.params.id), req.body || {}, req.user);
  res.json(inst);
});
// Bulk update (Rescue Board V2): the same result for many waiting steps, one by one, so every
// step still gets its own actual time, delay, next step and automations. Errors are reported per step.
r.post('/tasks/bulk-complete', async (req, res) => {
  const { ids, result, remark, data = {} } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) throw httpError(400, 'Select at least one step');
  if (ids.length > 200) throw httpError(400, 'Update at most 200 steps at a time');
  if (!result) throw httpError(400, 'Choose a result');
  const done = []; const failed = [];
  for (const id of ids) {
    try { await completeStep(Number(id), { result, remark, data }, req.user); done.push(id); } catch (e) { failed.push({ id, error: e.message }); }
  }
  res.json({ done, failed });
});
r.post('/tasks/:id/follow-up', async (req, res) => {
  await run('UPDATE step_instances SET follow_ups=follow_ups+1, last_follow_up=?, remark=COALESCE(?,remark) WHERE id=?', now(), req.body?.remark, req.params.id);
  res.json({ ok: true });
});

// ======================= INWARD: requirements =======================
r.get('/requirements', async (req, res) => {
  const { status, company, q } = req.query;
  const where = ['1=1']; const p = [];
  if (status) { where.push('r.status=?'); p.push(status); }
  if (company) { where.push('r.company=?'); p.push(company); }
  if (q) { where.push('(r.designation LIKE ? OR r.code LIKE ? OR r.requirement_by LIKE ?)'); p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  res.json(await all(`SELECT r.*,
      (SELECT COUNT(*) FROM candidates c WHERE c.requirement_id=r.id) AS total_candidates,
      (SELECT COUNT(*) FROM candidates c WHERE c.requirement_id=r.id AND c.status='Active') AS active_candidates,
      (SELECT COUNT(*) FROM candidates c WHERE c.requirement_id=r.id AND c.status IN ('Selected','Joined')) AS selected,
      (SELECT s.short_name FROM step_instances si JOIN steps s ON s.code=si.step_code WHERE si.entity_type='requirement' AND si.entity_id=r.id AND si.state='pending' ORDER BY s.no LIMIT 1) AS pending_step,
      CAST(julianday('now') - julianday(r.request_date) AS INTEGER) AS age_days
    FROM requirements r WHERE ${where.join(' AND ')} ORDER BY r.id DESC`, ...p).then((rows) => attachFlow('requirement', rows)));
});

r.post('/requirements', async (req, res) => {
  const b = req.body || {};
  if (!b.company || !b.designation || !b.requirement_by) throw httpError(400, 'Company, designation and requirement by are required');
  if (!b.salary_range) throw httpError(400, 'Salary range is required');
  const code = await nextCode('requirements', 'IN', 166);
  // the rest of the details come from the JD library (same company + profile)
  const jd = b.jd_id ? await get('SELECT * FROM jds WHERE id=? AND active=1', b.jd_id) : await findJD(b.company, b.designation);
  const x = await run(`INSERT INTO requirements(code, request_date, company, designation, department, salary_range, openings, requirement_by, priority, target_date,
                 experience, qualification, skills, location, notes, jd_id, jd_text, jd_status, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    code, now().slice(0, 10), b.company, b.designation.trim().toUpperCase(), b.department || jd?.department || null, b.salary_range, Number(b.openings) || 1, b.requirement_by,
    b.priority || 'Normal', b.target_date, b.experience || jd?.experience || null, b.qualification || jd?.qualification || null, b.skills || jd?.skills || null,
    b.location, b.notes, jd?.id || null, jd?.jd_text || null, jd ? 'Approved' : 'Draft', req.user.id, now());
  const id = Number(x.lastInsertRowid);
  await run(`INSERT INTO masters(type,name) VALUES('designation',?) ON CONFLICT DO NOTHING`, b.designation.trim().toUpperCase());
  await startWorkflow('requirement', id);
  await runAutomations('requirement.created', { requirement_id: id, user: req.user });
  await logActivity('requirement', id, 'Requirement raised', `${b.designation} for ${b.company} by ${b.requirement_by}`, req.user.id);
  res.json({ id, code });
});

r.get('/requirements/:id', async (req, res) => {
  const reqm = await get('SELECT * FROM requirements WHERE id=?', req.params.id);
  if (!reqm) throw httpError(404, 'Requirement not found');
  res.json({
    requirement: reqm,
    jd: reqm.jd_id ? await get('SELECT * FROM jds WHERE id=?', reqm.jd_id) : await findJD(reqm.company, reqm.designation),
    steps: await tracker('requirement', reqm.id),
    candidates: await all('SELECT id, code, name, mobile, source, stage, status, ai_score, interview_at, created_at FROM candidates WHERE requirement_id=? ORDER BY id DESC', reqm.id),
    activity: await all(`SELECT a.*, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id=a.user_id WHERE entity_type='requirement' AND entity_id=? ORDER BY a.id DESC LIMIT 50`, reqm.id),
    payments: await all('SELECT * FROM portal_payments WHERE requirement_id=?', reqm.id),
  });
});

r.put('/requirements/:id', async (req, res) => {
  const b = req.body || {};
  const cols = ['company', 'designation', 'department', 'salary_range', 'openings', 'requirement_by', 'priority', 'target_date', 'experience', 'qualification', 'skills', 'location', 'notes', 'jd_id', 'jd_text', 'jd_status', 'status'];
  const sets = cols.filter((c) => c in b);
  if (sets.length) await run(`UPDATE requirements SET ${sets.map((c) => `${c}=?`).join(',')} WHERE id=?`, ...sets.map((c) => b[c]), req.params.id);
  if (('company' in b || 'designation' in b) && !('jd_id' in b)) {
    const cur = await get('SELECT company, designation FROM requirements WHERE id=?', req.params.id);
    const jd = await findJD(cur.company, cur.designation);
    if (jd) await run(`UPDATE requirements SET jd_id=?, jd_text=?, jd_status='Approved' WHERE id=?`, jd.id, jd.jd_text, req.params.id);
  }
  if (b.status === 'Closed' || b.status === 'Cancelled') {
    await run('UPDATE requirements SET closed_at=? WHERE id=?', now(), req.params.id);
    await run(`UPDATE step_instances SET state='cancelled' WHERE entity_type='requirement' AND entity_id=? AND state='pending'`, req.params.id);
  }
  if (b.jd_status) await logActivity('requirement', Number(req.params.id), `JD ${b.jd_status}`, null, req.user.id);
  if (b.status) await logActivity('requirement', Number(req.params.id), `Status → ${b.status}`, b.remark, req.user.id);
  res.json({ ok: true });
});

r.post('/requirements/:id/generate-jd', async (req, res) => {
  const reqm = await get('SELECT * FROM requirements WHERE id=?', req.params.id);
  if (!reqm) throw httpError(404, 'Requirement not found');
  const jd = await generateJD(reqm, req.user);
  res.json(jd);
});

// ======================= OUTWARD: candidates =======================
r.get('/candidates', async (req, res) => {
  const { status, stage, source, requirement_id, q, limit = 500 } = req.query;
  const where = ['1=1']; const p = [];
  if (status) { where.push('c.status=?'); p.push(status); }
  if (stage) { where.push('c.stage=?'); p.push(stage); }
  if (source) { where.push('c.source=?'); p.push(source); }
  if (requirement_id) { where.push('c.requirement_id=?'); p.push(requirement_id); }
  if (q) { where.push('(c.name LIKE ? OR c.mobile LIKE ? OR c.code LIKE ?)'); p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  res.json(await all(`SELECT c.id, c.code, c.name, c.mobile, c.email, c.source, c.stage, c.status, c.ai_score, c.interview_at, c.joining_date, c.created_at, c.experience_years,
      c.requirement_id, r.code AS req_code, r.designation, r.company,
      (SELECT si.planned_at FROM step_instances si WHERE si.entity_type='candidate' AND si.entity_id=c.id AND si.state='pending' LIMIT 1) AS next_due,
      (SELECT si.step_code FROM step_instances si WHERE si.entity_type='candidate' AND si.entity_id=c.id AND si.state='pending' LIMIT 1) AS current_step
    FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id WHERE ${where.join(' AND ')} ORDER BY c.id DESC LIMIT ?`, ...p, Number(limit)).then((rows) => attachFlow('candidate', rows)));
});

r.get('/candidates/next-sr', async (req, res) => res.json({ sr_no: (await nextCode('candidates', 'OUT', 2891)).split('-')[1] }));

r.get('/candidates/check-duplicate', async (req, res) => {
  const m = normMobile(req.query.mobile);
  if (m.length < 10) return res.json([]);
  res.json(await all(`SELECT c.id, c.code, c.name, c.status, c.stage, c.created_at, r.designation, r.company FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id
                WHERE substr(replace(replace(c.mobile,' ',''),'-',''), -10) = ? ORDER BY c.id DESC`, m));
});

r.post('/candidates/parse-cv', memUpload.single('resume'), async (req, res) => {
  if (!req.file && !req.body.text) throw httpError(400, 'Upload a resume or paste text');
  const out = await parseCV({ buffer: req.file?.buffer, mimetype: req.file?.mimetype, text: req.body.text }, req.user);
  res.json(out);
});

// CV + (for a PDF whose text cannot be read) a picture of its pages drawn by the browser → read by the vision model
export const cvUpload = upload.fields([{ name: 'resume', maxCount: 1 }, { name: 'resume_image', maxCount: 1 }]);
export async function pageImageText(req) {
  const img = req.files?.resume_image?.[0];
  if (!img) return null;
  try { return await imageToText(img.buffer, img.mimetype); } catch (e) { console.error('[cv] page image', e.message); return null; }
}
r.post('/candidates', cvUpload, async (req, res) => {
  req.file = req.files?.resume?.[0];
  const b = req.body || {};
  if (!b.name || !b.mobile || !b.source) throw httpError(400, 'Name, mobile and candidate from are required');
  if ((b.channel || 'manual') === 'manual' && !req.file && !b.resume_url) throw httpError(400, 'Attach the resume');
  if ((b.channel || 'manual') === 'manual' && !b.requirement_id) throw httpError(400, 'Choose the Requirement (Inward) – the AI Score compares the CV with its JD');
  const resume_path = await saveUpload(req.file);
  const pageText = await pageImageText(req);
  if (pageText) b.resume_text = pageText;
  // the outward form waits for the AI Score (CV vs JD) so it can show it right after saving; bulk channels score in the background
  const out = await createCandidate(b, { user: req.user, channel: b.channel || 'manual', force: b.force === '1' || b.force === true, resume_path, scoreNow: (b.channel || 'manual') === 'manual' });
  if (out.duplicate) throw httpError(409, `Duplicate: this mobile is already added for this requirement (${out.existing.code}, ${out.existing.status})`);
  res.json(out);
});

// Fix the interview date: updates Step 7 planned date and sends the invitation automatically
r.post('/candidates/:id/schedule-interview', async (req, res) => {
  const { interview_at, interviewer } = req.body || {};
  if (!interview_at) throw httpError(400, 'Interview date & time required');
  const when = fmt(parse(interview_at));
  await run('UPDATE candidates SET interview_at=?, interviewer=COALESCE(?, interviewer), interview_reminded=0 WHERE id=?', when, interviewer || null, req.params.id);
  await run(`UPDATE step_instances SET planned_at=? WHERE entity_type='candidate' AND entity_id=? AND step_code='S07' AND state='pending'`, when, req.params.id);
  await logActivity('candidate', Number(req.params.id), 'Interview scheduled', when, req.user.id);
  const sent = await runAutomations('interview.scheduled', { candidate_id: Number(req.params.id), user: req.user });
  res.json({ ok: true, sent });
});

r.get('/candidates/:id', async (req, res) => {
  const c = await get(`SELECT c.*, r.code AS req_code, r.designation, r.company, r.salary_range FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id WHERE c.id=?`, req.params.id);
  if (!c) throw httpError(404, 'Candidate not found');
  c.ai_questions = c.ai_questions ? JSON.parse(c.ai_questions) : null;
  c.ai_summary = c.ai_summary ? JSON.parse(c.ai_summary) : null;
  const onb = await get('SELECT id, code, status FROM onboardings WHERE candidate_id=?', c.id);
  res.json({
    candidate: c,
    onboarding: onb || null,
    steps: await tracker('candidate', c.id),
    messages: await all('SELECT m.*, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE candidate_id=? ORDER BY m.id DESC', c.id),
    activity: await all(`SELECT a.*, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id=a.user_id WHERE entity_type='candidate' AND entity_id=? ORDER BY a.id DESC LIMIT 50`, c.id),
    duplicates: await all(`SELECT c2.id, c2.code, c2.status, r.designation FROM candidates c2 LEFT JOIN requirements r ON r.id=c2.requirement_id WHERE substr(c2.mobile,-10)=substr(?, -10) AND c2.id<>?`, c.mobile, c.id),
  });
});

r.put('/candidates/:id', async (req, res) => {
  const b = { ...(req.body || {}) };
  const before = await get('SELECT * FROM candidates WHERE id=?', req.params.id);
  if (!before) throw httpError(404, 'Candidate not found');
  if ('name' in b && !String(b.name || '').trim()) throw httpError(400, 'Name is required');
  if ('mobile' in b) {
    b.mobile = normMobile(b.mobile);
    if (b.mobile.length !== 10) throw httpError(400, 'Mobile must be 10 digits');
  }
  const cols = ['sr_no', 'name', 'mobile', 'email', 'source', 'consultancy_email', 'current_company', 'experience_years', 'current_ctc', 'expected_ctc', 'notice_period', 'location',
    'qualification', 'skills', 'requirement_id', 'interview_at', 'interviewer', 'joining_date', 'offered_salary', 'resume_url', 'resume_text'];
  const sets = cols.filter((c) => c in b && String(b[c] ?? '') !== String(before[c] ?? ''));
  if (sets.length) {
    await run(`UPDATE candidates SET ${sets.map((c) => `${c}=?`).join(',')} WHERE id=?`, ...sets.map((c) => (b[c] === '' ? null : b[c])), req.params.id);
    await logActivity('candidate', Number(req.params.id), 'Outward entry edited', sets.map((c) => `${c}: ${before[c] ?? '—'} → ${b[c] || '—'}`).join(' · ').slice(0, 900), req.user?.id);
  }
  // linked to another Inward requirement → score the CV against that JD
  if (sets.includes('requirement_id') && b.requirement_id) await aiScoreCV(Number(req.params.id), req.user).catch(() => null);
  if (b.interview_at) {
    await run(`UPDATE step_instances SET planned_at=? WHERE entity_type='candidate' AND entity_id=? AND step_code='S07' AND state='pending'`, b.interview_at.replace('T', ' '), req.params.id);
  }
  res.json({ ok: true });
});

r.post('/candidates/:id/resume', cvUpload, async (req, res) => {
  req.file = req.files?.resume?.[0];
  if (!req.file) throw httpError(400, 'No file');
  const file = await saveUpload(req.file);
  await run('UPDATE candidates SET resume_path=?, resume_text=? WHERE id=?', file, await pageImageText(req), req.params.id);
  const ai = await aiScoreCV(Number(req.params.id), req.user).catch((e) => ({ error: e.message })); // new CV → new AI Score
  res.json({ ok: true, file, ai });
});

r.post('/candidates/:id/reopen', requireRole('recruiter', 'approver'), async (req, res) => {
  // bring a rejected / future-hold candidate back into the pipeline at screening
  await run(`UPDATE candidates SET status='Active', stage='Screening' WHERE id=?`, req.params.id);
  await run(`DELETE FROM step_instances WHERE entity_type='candidate' AND entity_id=? AND state IN ('cancelled')`, req.params.id);
  const last = await get(`SELECT si.step_code FROM step_instances si JOIN steps s ON s.code=si.step_code WHERE entity_type='candidate' AND entity_id=? ORDER BY s.no DESC LIMIT 1`, req.params.id);
  await run(`UPDATE step_instances SET state='pending', actual_at=NULL, result=NULL WHERE entity_type='candidate' AND entity_id=? AND step_code=?`, req.params.id, last?.step_code || 'S04');
  await logActivity('candidate', Number(req.params.id), 'Re-opened', req.body?.remark, req.user.id);
  res.json({ ok: true });
});


// ---- communication ----
r.post('/candidates/:id/message', async (req, res) => {
  const c = await get('SELECT * FROM candidates WHERE id=?', req.params.id);
  if (!c) throw httpError(404, 'Candidate not found');
  const { channel = 'whatsapp', template, body, subject, to } = req.body || {};
  const vars = await candidateVars(c.id, { recruiter: req.user.name });
  let text = body, subj = subject;
  if (!text && template) {
    const t = await get('SELECT * FROM templates WHERE key=?', template);
    text = fillTemplate(t?.body, vars);
    subj = fillTemplate(t?.subject, vars);
  }
  if (!text) throw httpError(400, 'Message is empty');
  const out = channel === 'email'
    ? await sendEmail({ to: to || c.email, subject: subj, body: text, candidate_id: c.id, template, user: req.user })
    : await sendWhatsApp({ to: to || c.mobile, body: text, vars: body ? null : vars, candidate_id: c.id, template: body ? null : template, user: req.user });
  await logActivity('candidate', c.id, `${channel === 'email' ? 'Email' : 'WhatsApp'} ${out.status}`, template || subj, req.user.id);
  res.json(out);
});

r.get('/candidates/:id/preview-template', async (req, res) => {
  const t = await get('SELECT * FROM templates WHERE key=?', req.query.template);
  const vars = await candidateVars(Number(req.params.id), { recruiter: req.user.name });
  res.json({ subject: fillTemplate(t?.subject, vars), body: fillTemplate(t?.body, vars), channel: t?.channel });
});

r.post('/candidates/:id/email-consultancy', async (req, res) => {
  const c = await get('SELECT * FROM candidates WHERE id=?', req.params.id);
  const to = c.consultancy_email;
  if (!to) throw httpError(400, 'No consultancy email for this candidate');
  const t = await get(`SELECT * FROM templates WHERE key='consultancy_selection'`);
  const vars = await candidateVars(c.id);
  const out = await sendEmail({ to, subject: fillTemplate(t.subject, vars), body: fillTemplate(t.body, vars), candidate_id: c.id, template: 'consultancy_selection', user: req.user });
  await logActivity('candidate', c.id, `Consultancy email ${out.status}`, to, req.user.id);
  res.json(out);
});

r.post('/ai/draft-message', async (req, res) => {
  const c = req.body.candidate_id ? await get('SELECT * FROM candidates WHERE id=?', req.body.candidate_id) : null;
  const reqm = c?.requirement_id ? await get('SELECT * FROM requirements WHERE id=?', c.requirement_id) : null;
  res.json(await draftMessage({ ...req.body, candidate: c, requirement: reqm }, req.user));
});

r.post('/ai/ask', async (req, res) => {
  const q = String(req.body?.question || '').trim();
  if (!q) throw httpError(400, 'Ask a question');
  const snapshot = await dashboardData({});
  snapshot.overdue = (await listTasks({ scope: 'all', when: 'overdue' })).slice(0, 60).map((t) => ({ step: t.short_name, record: t.record_code, title: t.title, planned: t.planned_at, overdue_hours: t.overdue_hours, doer: t.doer_role }));
  snapshot.open_requirements = await all(`SELECT code, designation, company, openings, filled, priority, request_date, requirement_by,
    CAST(julianday(?) - julianday(request_date) AS INTEGER) AS days_open,
    (SELECT COUNT(*) FROM candidates c WHERE c.requirement_id=requirements.id) AS candidates
    FROM requirements WHERE status='Open' ORDER BY days_open DESC LIMIT 60`, now().slice(0, 10));
  // keep the snapshot compact so smaller (free) models can read all of it
  delete snapshot.steps; delete snapshot.retention; delete snapshot.monthly;
  snapshot.today = now();
  res.json(await askAssistant(q, snapshot, req.user));
});

r.get('/ai/runs', async (req, res) => res.json(await all('SELECT a.id, a.agent, a.entity_type, a.entity_id, a.mode, a.created_at, u.name AS user_name FROM ai_runs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 100')));

// ======================= ONBOARDING =======================
r.get('/onboardings', async (req, res) => {
  const { status, q } = req.query;
  const where = ['1=1']; const p = [];
  if (status) { where.push('o.status=?'); p.push(status); }
  if (q) { where.push('(c.name LIKE ? OR o.code LIKE ?)'); p.push(`%${q}%`, `%${q}%`); }
  res.json(await all(`SELECT o.*, c.name, c.mobile, c.source, c.code AS cand_code, r.designation, r.company,
      (SELECT COUNT(*) FROM step_instances si WHERE si.entity_type='onboarding' AND si.entity_id=o.id AND si.state='done') AS done_steps,
      (SELECT COUNT(*) FROM step_instances si WHERE si.entity_type='onboarding' AND si.entity_id=o.id AND si.state<>'cancelled') AS total_steps,
      (SELECT s.short_name FROM step_instances si JOIN steps s ON s.code=si.step_code WHERE si.entity_type='onboarding' AND si.entity_id=o.id AND si.state='pending' ORDER BY si.planned_at LIMIT 1) AS next_step,
      (SELECT si.planned_at FROM step_instances si WHERE si.entity_type='onboarding' AND si.entity_id=o.id AND si.state='pending' ORDER BY si.planned_at LIMIT 1) AS next_due
    FROM onboardings o JOIN candidates c ON c.id=o.candidate_id LEFT JOIN requirements r ON r.id=c.requirement_id
    WHERE ${where.join(' AND ')} ORDER BY o.id DESC`, ...p).then((rows) => attachFlow('onboarding', rows)));
});

export const ONBOARDING_CHECKLIST = ['Dedicated desk / space ready', 'Intro to company (corporate video)', 'Intro to buddy + HOD', 'Doer worklist + buddy worklist shared',
  'Training plan shared', 'See work for 6 days', 'Leave policy explained', 'Joining form signed', 'Aadhaar / PAN / photos collected', 'Bank details collected',
  'ID card issued', 'Official email / SIM / phone issued', 'Added to attendance system', 'Added to WhatsApp work groups'];

r.get('/onboardings/:id', async (req, res) => {
  const o = await get(`SELECT o.*, c.name, c.mobile, c.email, c.source, c.id AS candidate_id, c.code AS cand_code, c.offered_salary, r.designation, r.company
                 FROM onboardings o JOIN candidates c ON c.id=o.candidate_id LEFT JOIN requirements r ON r.id=c.requirement_id WHERE o.id=?`, req.params.id);
  if (!o) throw httpError(404, 'Onboarding not found');
  o.checklist = JSON.parse(o.checklist || '{}');
  res.json({
    onboarding: o,
    checklist_items: ONBOARDING_CHECKLIST,
    steps: await tracker('onboarding', o.id),
    activity: await all(`SELECT a.*, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id=a.user_id WHERE entity_type='onboarding' AND entity_id=? ORDER BY a.id DESC LIMIT 50`, o.id),
  });
});

r.put('/onboardings/:id', async (req, res) => {
  const b = req.body || {};
  const cols = ['joining_date', 'department', 'buddy', 'agency_payment'];
  const sets = cols.filter((c) => c in b);
  if (sets.length) await run(`UPDATE onboardings SET ${sets.map((c) => `${c}=?`).join(',')} WHERE id=?`, ...sets.map((c) => b[c]), req.params.id);
  if (b.checklist) await run('UPDATE onboardings SET checklist=? WHERE id=?', JSON.stringify(b.checklist), req.params.id);
  if ('joining_date' in b) {
    await replanOnboarding(Number(req.params.id));
    const o = await get('SELECT candidate_id FROM onboardings WHERE id=?', req.params.id);
    await run('UPDATE candidates SET joining_date=? WHERE id=?', b.joining_date, o.candidate_id);
    await logActivity('onboarding', Number(req.params.id), 'Joining date changed', b.joining_date, req.user.id);
  }
  res.json({ ok: true });
});

// ======================= ACTIVITY FEED =======================
r.get('/activity', async (req, res) => res.json(await all(`SELECT a.*, u.name AS user_name,
   CASE a.entity_type WHEN 'requirement' THEN (SELECT code FROM requirements WHERE id=a.entity_id)
     WHEN 'candidate' THEN (SELECT code || ' ' || name FROM candidates WHERE id=a.entity_id)
     ELSE (SELECT o.code || ' ' || c.name FROM onboardings o JOIN candidates c ON c.id=o.candidate_id WHERE o.id=a.entity_id) END AS record
   FROM activity a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 40`)));

export default r;

