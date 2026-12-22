// Review queue API – Outward → "Review queue": check captured applicants, fix them, move them to Outward.
import { Router } from 'express';
import { all, get, run, now, logActivity } from '../db.js';
import { requireAuth } from '../auth.js';
import { httpError } from '../workflow.js';
import { createCandidate } from '../candidates.js';
import { addIntake, INTAKE_FIELDS, matchRequirement } from '../intake.js';
import { upload, cvUpload, pageImageText } from './recruit.js';
import { saveUpload } from '../storage.js';

const r = Router();
r.use(requireAuth);

r.get('/intake', async (req, res) => {
  const status = req.query.status || 'pending';
  // still no requirement (e.g. the Inward entry was made later) → match again from the job name the candidate applied for
  if (status === 'pending') {
    const open = await all(`SELECT id, raw FROM intake WHERE status='pending' AND requirement_id IS NULL AND raw LIKE '%"job_title"%' LIMIT 200`);
    for (const o of open) {
      let t = null;
      try { t = JSON.parse(o.raw).job_title; } catch { t = null; }
      const id = t ? await matchRequirement(t) : null;
      if (id) await run('UPDATE intake SET requirement_id=? WHERE id=?', id, o.id);
    }
  }
  const q = req.query.q ? `%${req.query.q}%` : null;
  const rows = await all(`SELECT i.id, ${INTAKE_FIELDS.filter((k) => k !== 'resume_text').map((k) => `i.${k}`).join(', ')}, length(i.resume_text) AS text_len,
      i.channel, i.status, i.candidate_id, i.remark, substr(i.raw, 1, 8000) AS raw, i.created_at, i.reviewed_at, r.code AS req_code, r.designation, r.company, cc.code AS cand_code
    FROM intake i LEFT JOIN requirements r ON r.id=i.requirement_id LEFT JOIN candidates cc ON cc.id=i.candidate_id
    WHERE i.status=? AND (? IS NULL OR i.name LIKE ? OR i.mobile LIKE ? OR i.email LIKE ? OR i.source LIKE ?)
    ORDER BY i.id DESC LIMIT 500`, status, q, q, q, q, q);
  // already in Outward with the same mobile → show it so HR does not add a wrong / duplicate entry
  const mobiles = [...new Set(rows.map((x) => x.mobile).filter(Boolean))];
  const dups = mobiles.length ? await all(`SELECT c.id, c.code, c.status, substr(replace(replace(c.mobile,' ',''),'-',''), -10) AS m, c.requirement_id, r.designation
    FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id
    WHERE substr(replace(replace(c.mobile,' ',''),'-',''), -10) IN (SELECT value FROM json_each(?)) ORDER BY c.id DESC`, JSON.stringify(mobiles)) : [];
  const counts = Object.fromEntries((await all('SELECT status, COUNT(*) AS n FROM intake GROUP BY status')).map((x) => [x.status, x.n]));
  res.json({ rows: rows.map((x) => ({ ...x, existing: dups.filter((d) => d.m === x.mobile).slice(0, 3) })), counts });
});

r.get('/intake/count', async (req, res) => res.json({ pending: (await get(`SELECT COUNT(*) AS n FROM intake WHERE status='pending'`)).n }));

r.put('/intake/:id', async (req, res) => {
  const b = req.body || {};
  const keys = INTAKE_FIELDS.filter((k) => k in b && !['resume_path', 'resume_text'].includes(k));
  if (keys.length) await run(`UPDATE intake SET ${keys.map((k) => `${k}=?`).join(',')} WHERE id=? AND status='pending'`,
    ...keys.map((k) => (b[k] === '' ? null : k === 'source' ? String(b[k]).toUpperCase() : b[k])), req.params.id);
  res.json({ ok: true });
});

// move to Outward (one or many). requirement_id in the body applies to rows that have none.
r.post('/intake/approve', async (req, res) => {
  const { ids = [], requirement_id, force } = req.body || {};
  if (!ids.length) throw httpError(400, 'Select entries');
  const out = { created: [], errors: [] };
  for (const id of ids.slice(0, 100)) {
    const i = await get(`SELECT * FROM intake WHERE id=? AND status='pending'`, id);
    if (!i) { out.errors.push({ id, error: 'Already moved' }); continue; }
    const reqId = i.requirement_id || (requirement_id ? Number(requirement_id) : null);
    // same checks as the Outward form
    const miss = [!(i.resume_path || i.resume_url) && 'resume', !i.name && 'name', String(i.mobile || '').length !== 10 && '10-digit mobile', !i.source && 'candidate from', !reqId && 'requirement'].filter(Boolean);
    if (miss.length) { out.errors.push({ id, name: i.name, error: `Missing ${miss.join(', ')}` }); continue; }
    try {
      // one entry checked in the form → AI Score right away (like the Outward form); many → in the background
      const c = await createCandidate({ ...i, requirement_id: reqId }, { user: req.user, channel: i.channel ? `auto-${i.channel}` : 'auto', resume_path: i.resume_path, force: !!force, scoreNow: ids.length === 1 });
      if (c.duplicate) { out.errors.push({ id, name: i.name, error: `Duplicate – already ${c.existing.code} for this requirement` }); continue; }
      await run(`UPDATE intake SET status='approved', candidate_id=?, requirement_id=?, reviewed_by=?, reviewed_at=? WHERE id=?`, c.id, reqId, req.user?.id ?? null, now(), id);
      await logActivity('candidate', c.id, 'Added from review queue', `${i.source}${i.channel ? ` · ${i.channel}` : ''}`, req.user?.id);
      out.created.push({ id, code: c.code, ai: c.ai });
    } catch (e) { out.errors.push({ id, name: i.name, error: e.message }); }
  }
  res.json(out);
});

r.post('/intake/reject', async (req, res) => {
  const { ids = [], remark } = req.body || {};
  if (!ids.length) throw httpError(400, 'Select entries');
  const x = await run(`UPDATE intake SET status='rejected', remark=?, reviewed_by=?, reviewed_at=? WHERE status='pending' AND id IN (SELECT value FROM json_each(?))`,
    remark || null, req.user?.id ?? null, now(), JSON.stringify(ids));
  res.json({ rejected: x.changes });
});

// attach / replace the CV while checking (same as the Outward form; a PDF without text sends a page picture)
r.post('/intake/:id/resume', cvUpload, async (req, res) => {
  const f = req.files?.resume?.[0];
  if (!f) throw httpError(400, 'Choose the resume file');
  const path = await saveUpload(f);
  const text = await pageImageText(req);
  await run(`UPDATE intake SET resume_path=?, resume_text=? WHERE id=? AND status='pending'`, path, text || null, req.params.id);
  res.json({ ok: true, resume_path: path });
});

// back to pending (a wrong reject)
r.post('/intake/:id/restore', async (req, res) => {
  await run(`UPDATE intake SET status='pending', remark=NULL WHERE id=? AND status='rejected'`, req.params.id);
  res.json({ ok: true });
});

// Excel / CSV rows into the queue (instead of straight to Outward)
r.post('/intake/rows', async (req, res) => {
  const { rows = [], requirement_id, source } = req.body || {};
  if (rows.length > 100) throw httpError(400, 'Send at most 100 rows per request');
  const out = { added: 0, skipped: 0 };
  for (const row of rows) {
    const x = await addIntake({ ...row, requirement_id: row.requirement_id || requirement_id, source: row.source || source }, { channel: 'excel', raw: row });
    if (x.id) out.added++; else out.skipped++;
  }
  res.json(out);
});

// one CV (already read in the browser with /candidates/parse-cv) into the queue
r.post('/intake/cv', upload.single('resume'), async (req, res) => {
  const b = req.body || {};
  const resume_path = await saveUpload(req.file);
  res.json(await addIntake({ ...b, resume_path }, { channel: 'cv' }));
});

export default r;
