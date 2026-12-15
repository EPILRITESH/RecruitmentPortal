// Job posting to platforms, queued messages, automation rules, bulk candidate actions
import { Router } from 'express';
import { all, get, run, now, logActivity } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { autoCompleteStep, completeStep, httpError } from '../workflow.js';
import { EVENTS, RECIPIENTS, afterManualSend } from '../automation.js';
import { createCandidate, autoScreen, aiScoreCV, aiScoreBatch } from '../candidates.js';
import { upload } from './recruit.js';
import { saveUpload } from '../storage.js';

const r = Router();
r.use(requireAuth);

export const DEFAULT_PLATFORMS = [
  // name, method, post_url, email, sort
  ['WORK INDIA', 'assisted', 'https://employer.workindia.in/', null, 10],
  ['APNA JOB', 'assisted', 'https://employer.apna.co/', null, 11],
  ['LINKEDIN', 'assisted', 'https://www.linkedin.com/talent/post-a-job', null, 12],
  ['NAUKRI', 'assisted', 'https://recruit.naukri.com/', null, 13],
  ['INDEED', 'assisted', 'https://employers.indeed.com/', null, 14],
  ['STAFF REFERENCE', 'whatsapp', null, null, 20],
  ['NILESH BAROT', 'email', null, 'Consultant_nilesh@yahoo.com', 30],
  ['U N PLACEMENT', 'email', null, 'un.jobplacement@gmail.com', 31],
  ['RISHI JOBS', 'email', null, 'client@rishijobs.in', 32],
  ['PLEASANT INC', 'email', null, 'hr@pleasantinc.com', 33],
  ['KAMKAJ RECRUITMENT', 'email', null, 'Kamkajplacement@gmail.com', 34],
];
export async function seedPlatforms() {
  // careers page removed – drop its platform / source rows
  await run(`DELETE FROM platforms WHERE method='careers' OR name='CAREERS PAGE / WALK-IN'`);
  await run(`DELETE FROM masters WHERE type='source' AND name='CAREERS PAGE / WALK-IN'`);
  await run(`DELETE FROM job_posts WHERE platform='CAREERS PAGE / WALK-IN'`);
  for (const [name, method, post_url, email, sort] of DEFAULT_PLATFORMS) {
    await run('INSERT INTO platforms(name, method, post_url, email, sort) VALUES(?,?,?,?,?) ON CONFLICT(name) DO NOTHING', name, method, post_url, email, sort);
    await run(`INSERT INTO masters(type,name,email) VALUES('source',?,?) ON CONFLICT(type,name) DO NOTHING`, name, email);
  }
}

// ------------------------------------------------------------------ platforms
r.get('/platforms', async (req, res) => res.json(await all('SELECT * FROM platforms ORDER BY sort, name')));
r.put('/platforms/:name', requireRole('recruiter'), async (req, res) => {
  const b = req.body || {};
  await run(`INSERT INTO platforms(name, method, post_url, email, api_url, api_key, cost_note, active, sort) VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(name) DO UPDATE SET method=excluded.method, post_url=excluded.post_url, email=excluded.email, api_url=excluded.api_url,
    api_key=CASE WHEN excluded.api_key='••••' THEN platforms.api_key ELSE excluded.api_key END, cost_note=excluded.cost_note, active=excluded.active, sort=excluded.sort`,
  req.params.name.toUpperCase(), b.method || 'assisted', b.post_url || null, b.email || null, b.api_url || null, b.api_key || null, b.cost_note || null, b.active ?? 1, b.sort ?? 50);
  await run(`INSERT INTO masters(type,name,email) VALUES('source',?,?) ON CONFLICT(type,name) DO UPDATE SET email=excluded.email, active=1`, req.params.name.toUpperCase(), b.email || null);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ job posting
r.get('/requirements/:id/posts', async (req, res) => {
  const reqm = await get('SELECT * FROM requirements WHERE id=?', req.params.id);
  if (!reqm) throw httpError(404, 'Requirement not found');
  const posts = await all('SELECT p.*, u.name AS posted_by_name FROM job_posts p LEFT JOIN users u ON u.id=p.posted_by WHERE requirement_id=? ORDER BY p.id', reqm.id);
  const platforms = await all('SELECT name FROM platforms WHERE active=1 ORDER BY sort, name');
  res.json({ posts, platforms });
});

async function markPosted(post, user, url) {
  await run(`UPDATE job_posts SET status='Posted', posted_at=?, posted_by=?, post_url=COALESCE(?, post_url), error=NULL WHERE id=?`, now(), user?.id ?? null, url || null, post.id);
  await logActivity('requirement', post.requirement_id, `Job posted on ${post.platform}`, url || null, user?.id);
  // the portal knows the job is out: close Step 1 (JD) and Step 2 (enquiry posted) with actual time
  await autoCompleteStep('requirement', post.requirement_id, 'S02', 'Posted', `Auto: posted on ${post.platform}`, user);
}

// Mark platforms where the job was already posted by hand (no posting from the portal – tracking only)
r.post('/requirements/:id/posts/mark', async (req, res) => {
  const reqm = await get('SELECT * FROM requirements WHERE id=?', req.params.id);
  if (!reqm) throw httpError(404, 'Requirement not found');
  const names = [...new Set((req.body?.platforms || []).map((n) => String(n).trim().toUpperCase()).filter(Boolean))];
  if (!names.length) throw httpError(400, 'Tick at least one platform');
  const remark = String(req.body?.remark || '').trim() || null;
  const saved = [];
  for (const platform of names) {
    const old = await get('SELECT * FROM job_posts WHERE requirement_id=? AND platform=?', reqm.id, platform);
    if (old?.status === 'Posted') continue;
    await run(`INSERT INTO job_posts(requirement_id, platform, mode, status, created_at) VALUES(?,?, 'manual', 'Pending', ?)
               ON CONFLICT(requirement_id, platform) DO UPDATE SET mode='manual'`, reqm.id, platform, now());
    const post = await get('SELECT * FROM job_posts WHERE requirement_id=? AND platform=?', reqm.id, platform);
    await markPosted(post, req.user, null);
    saved.push(platform);
  }
  if (saved.length && remark) await logActivity('requirement', reqm.id, `Job posting remark (${saved.join(', ')})`, remark, req.user?.id);
  res.json({ ok: true, saved });
});
// Undo a wrong tick (kept in the activity history)
r.post('/job-posts/:id/unmark', async (req, res) => {
  const post = await get('SELECT * FROM job_posts WHERE id=?', req.params.id);
  if (!post) throw httpError(404, 'Post not found');
  await run('DELETE FROM job_posts WHERE id=?', post.id);
  await logActivity('requirement', post.requirement_id, `Job posting removed: ${post.platform}`, null, req.user?.id);
  res.json({ ok: true });
});
r.post('/job-posts/:id/close', async (req, res) => {
  await run(`UPDATE job_posts SET status='Closed', closed_at=? WHERE id=?`, now(), req.params.id);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ queued messages (sent by hand from the candidate page)
// user opened the wa.me / mailto link and sent it by hand
r.post('/messages/:id/sent', async (req, res) => {
  await run(`UPDATE messages SET status='sent-manual', sent_at=?, user_id=COALESCE(user_id, ?) WHERE id=?`, now(), req.user.id, req.params.id);
  const m = await get('SELECT * FROM messages WHERE id=?', req.params.id);
  await afterManualSend(m);
  if (m?.related_type === 'job_post' && m.related_id) {
    const post = await get('SELECT * FROM job_posts WHERE id=?', m.related_id);
    if (post && post.status !== 'Posted') await markPosted(post, req.user, `email:${m.to_addr}`);
  }
  res.json({ ok: true });
});
r.post('/messages/:id/skip', async (req, res) => {
  await run(`UPDATE messages SET status='skipped' WHERE id=?`, req.params.id);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ automations
r.get('/automations', async (req, res) => res.json({
  rules: await all('SELECT * FROM automations ORDER BY event, channel'), events: EVENTS, recipients: RECIPIENTS,
  templates: await all('SELECT key, name, channel FROM templates ORDER BY name'),
}));
r.put('/automations/:id', requireRole(), async (req, res) => {
  const b = req.body || {};
  await run('UPDATE automations SET enabled=COALESCE(?,enabled), template_key=COALESCE(?,template_key), name=COALESCE(?,name) WHERE id=?', b.enabled, b.template_key, b.name, req.params.id);
  res.json({ ok: true });
});
r.post('/automations', requireRole(), async (req, res) => {
  const b = req.body || {};
  if (!EVENTS[b.event] || !RECIPIENTS[b.recipient] || !b.template_key) throw httpError(400, 'Event, recipient and template are required');
  await run('INSERT INTO automations(event,name,channel,recipient,template_key,complete_step,enabled) VALUES(?,?,?,?,?,?,1)',
    b.event, b.name || `${EVENTS[b.event]} → ${b.recipient}`, b.channel || 'whatsapp', b.recipient, b.template_key, b.complete_step || null);
  res.json({ ok: true });
});
r.delete('/automations/:id', requireRole(), async (req, res) => { await run('DELETE FROM automations WHERE id=?', req.params.id); res.json({ ok: true }); });

// ------------------------------------------------------------------ bulk candidate work
// Excel / CSV rows (exported from Apna, Work India, Naukri…). Send in batches of ~25 rows.
r.post('/candidates/bulk-import', async (req, res) => {
  const { rows = [], requirement_id, source } = req.body || {};
  if (rows.length > 50) throw httpError(400, 'Send at most 50 rows per request');
  const out = { created: 0, duplicates: 0, errors: [] };
  for (const [i, row] of rows.entries()) {
    try {
      const resu = await createCandidate({ ...row, requirement_id: row.requirement_id || requirement_id, source: row.source || source }, { user: req.user, channel: 'import' });
      if (resu.duplicate) out.duplicates++; else out.created++;
    } catch (e) { out.errors.push({ row: i + 1, error: e.message }); }
  }
  res.json(out);
});

// Bulk result for the current step, e.g. accept / reject screening for many candidates at once
r.post('/candidates/bulk-action', async (req, res) => {
  const { ids = [], step = 'S04', result, remark } = req.body || {};
  if (!ids.length || !result) throw httpError(400, 'Select candidates and a result');
  const out = { done: 0, skipped: 0, errors: [] };
  for (const id of ids.slice(0, 100)) {
    const inst = await get(`SELECT id FROM step_instances WHERE entity_type='candidate' AND entity_id=? AND step_code=? AND state='pending'`, id, step);
    if (!inst) { out.skipped++; continue; }
    try { await completeStep(inst.id, { result, remark: remark || 'Bulk update' }, req.user); out.done++; } catch (e) { out.errors.push({ id, error: e.message }); }
  }
  res.json(out);
});

r.post('/candidates/:id/screen', async (req, res) => {
  const out = await autoScreen(Number(req.params.id), req.user);
  if (!out) throw httpError(404, 'Candidate not found');
  res.json(out);
});

// AI Score: CV (Google Drive link) vs the requirement's JD – one candidate, or a few unscored ones (admin)
r.post('/candidates/:id/ai-score', async (req, res) => {
  const out = await aiScoreCV(Number(req.params.id), req.user);
  if (!out) throw httpError(404, 'Candidate not found');
  res.json(out);
});
r.post('/candidates-ai-score/batch', async (req, res) => {
  if (req.user?.role !== 'admin') throw httpError(403, 'Admin only');
  res.json({ scored: await aiScoreBatch(Math.min(Number(req.body?.limit) || 5, 10), { ignoreCap: !!req.body?.ignore_cap }) });
});
// Admin import of an existing CV (outward Google Form → Drive): CV text, and optionally the file itself. No scoring here.
r.post('/candidates/:id/cv-import', upload.single('resume'), async (req, res) => {
  if (req.user?.role !== 'admin') throw httpError(403, 'Admin only');
  const c = await get('SELECT id FROM candidates WHERE id=?', Number(req.params.id));
  if (!c) throw httpError(404, 'Candidate not found');
  const text = String(req.body?.text || '').slice(0, 20000);
  const file = req.file ? await saveUpload(req.file) : null;
  if (file) await run('UPDATE candidates SET resume_path=? WHERE id=?', file, c.id);
  if (text) await run('UPDATE candidates SET resume_text=? WHERE id=?', text, c.id);
  res.json({ ok: true, file, text: text.length });
});

export default r;
