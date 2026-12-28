// Public (no login) pages: candidate interview form (personal link), joinee feedback, inbound webhook.
// These replace the Google Forms that candidates used to fill.
import { Router } from 'express';
import { get, all, run, now, logActivity, setting } from '../db.js';
import { completeStep, httpError } from '../workflow.js';
import { attachForm, normMobile } from '../candidates.js';
import { addIntake, matchRequirement } from '../intake.js';
import { upload } from './recruit.js';
import { saveUpload } from '../storage.js';

const r = Router();

r.get('/info', async (req, res) => res.json({ company: await setting('company_name', 'EPIL Group'), address: await setting('office_address', '') }));

// ---- personal application link sent on WhatsApp (Step 6) ----
r.get('/apply/:token', async (req, res) => {
  const c = await get(`SELECT c.name, c.mobile, c.email, c.form_data, c.resume_path IS NOT NULL AS has_resume, r.designation, r.company, r.salary_range
                 FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id WHERE c.apply_token=?`, req.params.token);
  if (!c) throw httpError(404, 'This link is not valid');
  const fd = c.form_data ? JSON.parse(c.form_data) : {};
  res.json({ ...c, form_data: Object.fromEntries(Object.entries(fd).filter(([k]) => !k.endsWith('_file'))), files: { typing: !!fd.typing_file, disc: !!fd.disc_file } });
});

// Interview form (Step 6): all answers are kept on the candidate; the main ones also fill the candidate's columns
const formUpload = upload.fields([{ name: 'resume', maxCount: 1 }, { name: 'typing', maxCount: 1 }, { name: 'disc', maxCount: 1 }]);
r.post('/apply/:token', formUpload, async (req, res) => {
  const c = await get('SELECT * FROM candidates WHERE apply_token=?', req.params.token);
  if (!c) throw httpError(404, 'This link is not valid');
  let a = {};
  try { a = JSON.parse(req.body?.answers || '{}'); } catch { throw httpError(400, 'Form data could not be read'); }
  const old = c.form_data ? JSON.parse(c.form_data) : {};
  const fileOf = (k) => req.files?.[k]?.[0];
  for (const k of ['typing', 'disc']) if (fileOf(k)) a[`${k}_file`] = await saveUpload(fileOf(k)); else if (old[`${k}_file`]) a[`${k}_file`] = old[`${k}_file`];
  const resumePath = fileOf('resume') ? await saveUpload(fileOf('resume')) : null;
  await attachForm(c.id, a, now(), { resumePath });
  await run('INSERT INTO form_submissions(mobile, name, form_data, form_at, candidate_id, source, created_at) VALUES(?,?,?,?,?,?,?)',
    normMobile(a.contact || c.mobile), a.employee_name || c.name, JSON.stringify(a), now(), c.id, 'Personal link', now());
  res.json({ ok: true });
});

// ---- common interview form link (one link for everyone, shared by HR like the old Google Form) ----
// The answers are matched to the outward entry by mobile number; if there is none yet, they wait in
// form_submissions and are attached automatically when the outward entry is made.
r.get('/interview-form', async (req, res) => res.json({ company: await setting('company_name', 'EPIL Group'), files: {}, has_resume: false }));
r.post('/interview-form', formUpload, async (req, res) => {
  let a = {};
  try { a = JSON.parse(req.body?.answers || '{}'); } catch { throw httpError(400, 'Form data could not be read'); }
  const mobile = normMobile(a.contact);
  if (!String(a.employee_name || '').trim() || mobile.length !== 10) throw httpError(400, 'Please enter your name and a 10-digit mobile number');
  const fileOf = (k) => req.files?.[k]?.[0];
  const resumePath = fileOf('resume') ? await saveUpload(fileOf('resume')) : null;
  if (resumePath) a.resume_file = resumePath;
  a.source = 'Common interview form link';
  const at = now();
  const cands = await all(`SELECT c.id, c.form_at, EXISTS(SELECT 1 FROM step_instances s WHERE s.entity_type='candidate' AND s.entity_id=c.id AND s.step_code='S06' AND s.state='pending') AS s06
    FROM candidates c WHERE substr(replace(replace(c.mobile,' ',''),'-',''), -10)=? ORDER BY c.created_at DESC, c.id DESC`, mobile);
  // every outward entry of this mobile that is waiting for the form; else the latest one
  let targets = cands.filter((c) => c.s06 || !c.form_at);
  if (!targets.length && cands.length) targets = [cands[0]];
  for (const c of targets) await attachForm(c.id, a, at, { resumePath });
  const ins = await run('INSERT INTO form_submissions(mobile, name, form_data, form_at, candidate_id, source, created_at) VALUES(?,?,?,?,?,?,?)',
    mobile, String(a.employee_name).trim(), JSON.stringify(a), at, targets[0]?.id ?? null, 'Common link', at);
  // mobile not in Outward (typed wrong / another number) → match by name, position and date
  if (!targets.length) await (await import('../formLink.js')).autoLinkForms({ subId: Number(ins.lastInsertRowid) }).catch(() => 0);
  res.json({ ok: true });
});

async function sourceFrom(src) {
  const name = String(src || '').trim().toUpperCase();
  if (name && (await get('SELECT name FROM masters WHERE type=\'source\' AND name=?', name))) return name;
  return name || 'DIRECT';
}

// ---- webhook for job platforms / portal scraper / Zapier / Make / partner APIs ----
// POST /api/public/inbound/<token>   JSON or multipart (one applicant), or JSON { candidates: [ ... ] } (many):
// { name, mobile, email, platform, job_code, external_id, resume_url, resume_text, experience_years, current_ctc, expected_ctc,
//   notice_period, location, qualification, skills, current_company }
// Everything goes to the Review queue (Outward → Review queue); HR checks it and moves it to Outward.
// open requirements for the capture extension's "Requirement (Inward)" list
r.get('/inbound/:token/requirements', async (req, res) => {
  const token = await setting('inbound_token');
  if (!token || req.params.token !== token) throw httpError(401, 'Invalid token');
  res.json(await all(`SELECT code, designation, company FROM requirements WHERE status='Open' ORDER BY id DESC`));
});

// which Open Inward the portal will pick for job names (shown in the extension next to "Auto")
r.post('/inbound/:token/match', async (req, res) => {
  const token = await setting('inbound_token');
  if (!token || req.params.token !== token) throw httpError(401, 'Invalid token');
  const titles = (Array.isArray(req.body?.titles) ? req.body.titles : []).slice(0, 100);
  const out = [];
  for (const t of titles) {
    const id = await matchRequirement(String(t || ''));
    out.push(id ? await get('SELECT code, designation, company FROM requirements WHERE id=?', id) : null);
  }
  res.json(out);
});

// latest extension → old copies on recruiters' laptops show "Update available"
export const EXTENSION_VERSION = '1.4.0';
r.get('/inbound/:token/extension', async (req, res) => {
  res.json({ version: EXTENSION_VERSION, url: '/downloads/epil-jobportal-extension.zip' });
});

r.post('/inbound/:token', upload.single('resume'), async (req, res) => {
  const token = await setting('inbound_token');
  if (!token || req.params.token !== token) throw httpError(401, 'Invalid token');
  const list = Array.isArray(req.body?.candidates) ? req.body.candidates.slice(0, 200) : [req.body || {}];
  const resume_path = list.length === 1 ? await saveUpload(req.file) : null;
  const out = { added: 0, skipped: 0, results: [] };
  for (const b of list) {
    const code = b.job_code || b.requirement_code || b.job || null;
    const job = code ? await get(`SELECT id FROM requirements WHERE code=? OR id=?`, code, Number(code) || -1) : null;
    const x = await addIntake({ ...b, requirement_id: job?.id || b.requirement_id || null, source: await sourceFrom(b.platform || b.source), resume_path: resume_path || b.resume_path },
      { channel: b.channel || 'webhook', raw: b });
    if (x.id) out.added++; else out.skipped++;
    out.results.push(x);
  }
  res.json({ ok: true, ...out });
});

// ---- joinee feedback (Step 20) ----
r.get('/feedback/:token', async (req, res) => {
  const c = await get(`SELECT c.name, r.designation, r.company FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id WHERE c.apply_token=?`, req.params.token);
  if (!c) throw httpError(404, 'This link is not valid');
  res.json(c);
});
r.post('/feedback/:token', async (req, res) => {
  const c = await get('SELECT id FROM candidates WHERE apply_token=?', req.params.token);
  if (!c) throw httpError(404, 'This link is not valid');
  const o = await get('SELECT id FROM onboardings WHERE candidate_id=?', c.id);
  if (!o) throw httpError(400, 'Onboarding not started yet');
  const inst = await get(`SELECT id FROM step_instances WHERE entity_type='onboarding' AND entity_id=? AND step_code='S20' AND state='pending'`, o.id);
  const b = req.body || {};
  const remark = `Rating ${b.rating}/5. ${b.comments || ''}`.trim();
  if (inst) await completeStep(inst.id, { result: 'Filled', remark, data: b }, null);
  await logActivity('onboarding', o.id, 'Joinee feedback received', remark, null);
  res.json({ ok: true });
});

export default r;
