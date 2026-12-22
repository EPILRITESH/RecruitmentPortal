// Review queue (intake): automatic captures land here; HR checks each one and moves it to Outward.
import { get, run, now } from './db.js';
import { normMobile } from './candidates.js';

export const INTAKE_FIELDS = ['name', 'mobile', 'email', 'source', 'requirement_id', 'current_company', 'experience_years', 'current_ctc', 'expected_ctc',
  'notice_period', 'location', 'qualification', 'skills', 'resume_path', 'resume_url', 'resume_text', 'sr_no', 'consultancy_email'];

const clean = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());

/** Add one captured applicant. Skips the same portal applicant / same mobile+job already waiting. Returns { id } or { skipped }. */
export async function addIntake(b, { channel, raw } = {}) {
  const mobile = normMobile(b.mobile);
  const name = clean(b.name);
  if (!name && mobile.length !== 10) return { skipped: 'no name or mobile' };
  const ext = clean(b.external_id);
  const reqId = b.requirement_id ? Number(b.requirement_id) || null : null;
  if (ext && (await get('SELECT id FROM intake WHERE external_id=? AND source IS ?', ext, clean(b.source)?.toUpperCase() ?? null))) return { skipped: 'already captured' };
  if (mobile.length === 10 && (await get(`SELECT id FROM intake WHERE mobile=? AND requirement_id IS ? AND status='pending'`, mobile, reqId))) return { skipped: 'already in the queue' };
  const v = {
    ...Object.fromEntries(INTAKE_FIELDS.map((k) => [k, clean(b[k])])),
    name: name ? name.replace(/\s+/g, ' ') : null, mobile: mobile || null, requirement_id: reqId,
    source: clean(b.source)?.toUpperCase() || null, skills: Array.isArray(b.skills) ? b.skills.join(', ') : clean(b.skills),
    experience_years: b.experience_years != null && b.experience_years !== '' ? parseFloat(String(b.experience_years).replace(/[^\d.]/g, '')) || null : null,
  };
  const x = await run(`INSERT INTO intake(${INTAKE_FIELDS.join(',')}, channel, external_id, raw, created_at) VALUES(${INTAKE_FIELDS.map(() => '?').join(',')},?,?,?,?)`,
    ...INTAKE_FIELDS.map((k) => v[k]), channel || null, ext, raw ? JSON.stringify(raw).slice(0, 20000) : null, now());
  return { id: Number(x.lastInsertRowid) };
}
