// Review queue (intake): automatic captures land here; HR checks each one and moves it to Outward.
import { get, all, run, now } from './db.js';
import { normMobile } from './candidates.js';

export const INTAKE_FIELDS = ['name', 'mobile', 'email', 'source', 'requirement_id', 'current_company', 'experience_years', 'current_ctc', 'expected_ctc',
  'notice_period', 'location', 'qualification', 'skills', 'resume_path', 'resume_url', 'resume_text', 'sr_no', 'consultancy_email'];

// ---- job title on the job portal → Inward requirement (so HR does not have to pick it) ----
// short forms / common spellings on job portals → one word
const SAME = { SENIOR: 'SR', JUNIOR: 'JR', ASSISTANT: 'ASST', ASSTT: 'ASST', EXECUTIVE: 'EXE', EXEC: 'EXE', ACCOUNTENT: 'ACCOUNTANT', ACCOUNTS: 'ACCOUNTANT',
  MANAGER: 'MGR', ENGINEER: 'ENGG', ENGR: 'ENGG', ENG: 'ENGG', SUPERVISER: 'SUPERVISOR', COORDINATOR: 'COORD', CO: '', ORDINATOR: 'COORD', HOUSE: 'HOUSEKEEPING', KEEPING: '' };
const words = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).map((w) => (w in SAME ? SAME[w] : w)).filter((w) => w.length > 1 && !STOP.has(w));
const STOP = new Set(['JOB', 'JOBS', 'FOR', 'THE', 'AND', 'IN', 'AT', 'OF', 'APPLICANTS', 'APPLICANT', 'CANDIDATES', 'CANDIDATE', 'APPLIED', 'TO', 'NEW', 'OPENING',
  'VACANCY', 'HIRING', 'REQUIRED', 'URGENT', 'WORKINDIA', 'APNA', 'APNAHIRE', 'EMPLOYER', 'DASHBOARD', 'LEADS', 'ACTIVE', 'RESPONSES']);
/** Best Inward requirement for a job title (or several titles "a | b | c"). Open ones first. Returns id or null. */
export async function matchRequirement(titles) {
  const list = String(titles || '').split('|').map((t) => t.trim()).filter(Boolean);
  if (!list.length) return null;
  for (const t of list) { // an IN code written in the job title wins
    const code = t.toUpperCase().match(/\bIN-\d+\b/);
    if (code) { const r = await get('SELECT id FROM requirements WHERE code=?', code[0]); if (r) return r.id; }
  }
  const reqs = await all(`SELECT id, designation, status FROM requirements WHERE status IN ('Open','On Hold') ORDER BY CASE status WHEN 'Open' THEN 0 ELSE 1 END, id DESC`);
  let best = null;
  for (const t of list) {
    const tw = words(t);
    if (!tw.length) continue;
    const tj = tw.join(' ');
    for (const q of reqs) {
      const qw = words(q.designation);
      if (!qw.length) continue;
      const qj = qw.join(' ');
      const common = qw.filter((w) => tw.includes(w)).length;
      // exact name = 100; one name inside the other = 80+; else share of the designation's words
      let score = tj === qj ? 100 : (` ${tj} `.includes(` ${qj} `) || ` ${qj} `.includes(` ${tj} `)) ? 80 + Math.min(qw.length, 10) : Math.round((common / Math.max(qw.length, tw.length)) * 70);
      if (score < 50) continue;
      score += q.status === 'Open' ? 0.5 : 0; // same fit → the Open requirement, not the one on hold
      if (!best || score > best.score) best = { id: q.id, score, tie: false };
      else if (score === best.score && q.id !== best.id) best.tie = true;
    }
  }
  // two requirements fit equally well → do not guess, HR picks it in the review queue
  return best && !best.tie ? best.id : null;
}

const clean = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());

/** Add one captured applicant. Skips the same portal applicant / same mobile+job already waiting. Returns { id } or { skipped }. */
export async function addIntake(b, { channel, raw } = {}) {
  const mobile = normMobile(b.mobile);
  const name = clean(b.name);
  if (!name && mobile.length !== 10) return { skipped: 'no name or mobile' };
  const ext = clean(b.external_id);
  // requirement: given, else matched from the job title the candidate applied for
  const reqId = (b.requirement_id ? Number(b.requirement_id) || null : null) ?? (await matchRequirement(b.job_title));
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
