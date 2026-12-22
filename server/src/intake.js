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
  if (ext && (await get('SELECT id FROM intake WHERE external_id=? AND source IS ? AND requirement_id IS ?', ext, clean(b.source)?.toUpperCase() ?? null, reqId))) return { skipped: 'already captured' };
  // auto capture runs again and again: the same mobile for the same job comes in only once
  // (also when it was already moved to Outward or rejected, or is already an Outward entry for that job)
  if (mobile.length === 10) {
    if (await get('SELECT id FROM intake WHERE mobile=? AND requirement_id IS ?', mobile, reqId)) return { skipped: 'already captured' };
    if (reqId && (await get(`SELECT id FROM candidates WHERE substr(replace(replace(mobile,' ',''),'-',''), -10)=? AND requirement_id=?`, mobile, reqId))) return { skipped: 'already in Outward' };
  }
  const v = {
    ...Object.fromEntries(INTAKE_FIELDS.map((k) => [k, clean(b[k])])),
    name: name ? name.replace(/\s+/g, ' ') : null, mobile: mobile || null, requirement_id: reqId,
    source: clean(b.source)?.toUpperCase() || null, skills: Array.isArray(b.skills) ? b.skills.join(', ') : clean(b.skills),
    experience_years: (() => { const n = parseFloat(String(b.experience_years ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; })(),
  };
  const x = await run(`INSERT INTO intake(${INTAKE_FIELDS.join(',')}, channel, external_id, raw, created_at) VALUES(${INTAKE_FIELDS.map(() => '?').join(',')},?,?,?,?)`,
    ...INTAKE_FIELDS.map((k) => v[k]), channel || null, ext, raw ? JSON.stringify(raw).slice(0, 20000) : null, now());
  return { id: Number(x.lastInsertRowid) };
}
