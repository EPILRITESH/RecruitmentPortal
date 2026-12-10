// JD library (Inward): create / edit / view job descriptions per company + department + profile.
// A new requirement picks its JD automatically from here (same company + profile).
import { Router } from 'express';
import { all, get, run, now } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { httpError } from '../workflow.js';
import { generateJD } from '../ai.js';

const r = Router();
r.use(requireAuth);

const norm = (s) => String(s || '').trim().toUpperCase();

/** Best JD for a company + designation (exact company match first, then the same profile in any company). */
export async function findJD(company, designation) {
  const p = norm(designation);
  if (!p) return null;
  return (await get(`SELECT * FROM jds WHERE active=1 AND UPPER(TRIM(profile))=? AND company=? ORDER BY id DESC LIMIT 1`, p, company || ''))
    || (await get(`SELECT * FROM jds WHERE active=1 AND UPPER(TRIM(profile))=? ORDER BY id DESC LIMIT 1`, p));
}

r.get('/jds', async (req, res) => {
  const { company, department, profile, q } = req.query;
  const where = ['j.active=1']; const p = [];
  if (company) { where.push('j.company=?'); p.push(company); }
  if (department) { where.push('j.department=?'); p.push(department); }
  if (profile) { where.push('UPPER(j.profile)=?'); p.push(norm(profile)); }
  if (q) { where.push('(j.profile LIKE ? OR j.jd_text LIKE ? OR j.skills LIKE ?)'); p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  res.json(await all(`SELECT j.*, u.name AS created_by_name,
      (SELECT COUNT(*) FROM requirements x WHERE x.jd_id=j.id) AS used
    FROM jds j LEFT JOIN users u ON u.id=j.created_by WHERE ${where.join(' AND ')} ORDER BY j.company, j.profile`, ...p));
});

// every known profile: designation master + inward designations + JD profiles
r.get('/jds/profiles', async (req, res) => {
  const rows = await all(`SELECT UPPER(TRIM(name)) AS p FROM masters WHERE type='designation' AND active=1
    UNION SELECT UPPER(TRIM(designation)) FROM requirements WHERE designation IS NOT NULL AND TRIM(designation)<>''
    UNION SELECT UPPER(TRIM(profile)) FROM jds WHERE active=1 ORDER BY 1`);
  res.json(rows.map((x) => x.p).filter(Boolean));
});

r.get('/jds/match', async (req, res) => res.json(await findJD(req.query.company, req.query.designation)));

r.get('/jds/:id', async (req, res) => {
  const jd = await get('SELECT * FROM jds WHERE id=?', req.params.id);
  if (!jd) throw httpError(404, 'JD not found');
  res.json(jd);
});

const FIELDS = ['company', 'department', 'profile', 'experience', 'qualification', 'skills', 'jd_text'];

r.post('/jds', requireRole('recruiter', 'hr'), async (req, res) => {
  const b = req.body || {};
  if (!b.company || !b.profile) throw httpError(400, 'Company and profile are required');
  if (!String(b.jd_text || '').trim()) throw httpError(400, 'Write the JD or create it with AI first');
  const x = await run(`INSERT INTO jds(company, department, profile, experience, qualification, skills, jd_text, created_by, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
    b.company, b.department || null, norm(b.profile), b.experience || null, b.qualification || null, b.skills || null, b.jd_text, req.user.id, now(), now());
  await run(`INSERT INTO masters(type,name) VALUES('designation',?) ON CONFLICT DO NOTHING`, norm(b.profile));
  // open requirements of the same company + profile without a JD get it now
  const id = Number(x.lastInsertRowid);
  await run(`UPDATE requirements SET jd_id=?, jd_text=? WHERE jd_id IS NULL AND status IN ('Open','On Hold') AND company=? AND UPPER(TRIM(designation))=?`, id, b.jd_text, b.company, norm(b.profile));
  res.json({ id });
});

r.put('/jds/:id', requireRole('recruiter', 'hr'), async (req, res) => {
  const b = req.body || {};
  const sets = FIELDS.filter((c) => c in b);
  if ('profile' in b) b.profile = norm(b.profile);
  if (sets.length) await run(`UPDATE jds SET ${sets.map((c) => `${c}=?`).join(',')}, updated_at=? WHERE id=?`, ...sets.map((c) => b[c]), now(), req.params.id);
  // keep open requirements that use this JD in step
  if ('jd_text' in b) await run(`UPDATE requirements SET jd_text=? WHERE jd_id=? AND status IN ('Open','On Hold')`, b.jd_text, req.params.id);
  res.json({ ok: true });
});

r.delete('/jds/:id', requireRole(), async (req, res) => {
  await run('UPDATE jds SET active=0 WHERE id=?', req.params.id);
  res.json({ ok: true });
});

// AI writes the JD from the selections (the user can edit before saving)
r.post('/jds/generate', async (req, res) => {
  const b = req.body || {};
  if (!b.company || !b.profile) throw httpError(400, 'Select company and profile first');
  const out = await generateJD({ id: null, company: b.company, designation: norm(b.profile), department: b.department, experience: b.experience,
    qualification: b.qualification, skills: b.skills, salary_range: b.salary_range, notes: b.notes, location: b.location }, req.user);
  res.json(out);
});

export default r;
