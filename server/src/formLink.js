// Interview forms → outward entries, automatically (no "Not linked" list to work through by hand).
// 1) same mobile (the one on the form or any other number written in "Contact Details")
// 2) else name + mobile typed almost the same / position / date close to the outward entry (formMatch.js)
import { all, run } from './db.js';
import { bestCandidate, mobilesIn, nameWords } from './formMatch.js';

const CANDS = `SELECT c.id, c.code, c.name, c.mobile, c.created_at, c.form_at, c.resume_path, r.designation,
    EXISTS(SELECT 1 FROM step_instances s WHERE s.entity_type='candidate' AND s.entity_id=c.id AND s.step_code='S06' AND s.state='pending') AS s06
  FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id`;
const m10 = (v) => String(v || '').replace(/\D/g, '').slice(-10);
const formOf = (s) => {
  let a = {};
  try { a = JSON.parse(s.form_data || '{}'); } catch { a = {}; }
  return { a, name: a.employee_name || s.name, mobile: s.mobile, contact: a.contact, position: a.position, form_at: s.form_at };
};

function index(cands) {
  const byMob = {}, byWord = {};
  for (const c of cands) {
    const m = m10(c.mobile);
    if (m) (byMob[m] ||= []).push(c);
    for (const w of new Set(nameWords(c.name))) (byWord[w] ||= []).push(c);
  }
  return { byMob, byWord };
}
// the outward entry a form belongs to, or null
function pick(f, idx) {
  const mobs = [...new Set([...mobilesIn(f.mobile), ...mobilesIn(f.contact)])];
  const same = mobs.flatMap((m) => idx.byMob[m] || []);
  if (same.length) { // waiting for the form (Step 6) first, else the outward entry closest to the form date
    const wait = same.filter((c) => c.s06 || !c.form_at);
    const list = wait.length ? wait : same;
    const t = new Date(String(f.form_at).replace(' ', 'T')).getTime();
    return { c: [...list].sort((x, y) => Math.abs(new Date(x.created_at.replace(' ', 'T')) - t) - Math.abs(new Date(y.created_at.replace(' ', 'T')) - t))[0], how: 'same mobile' };
  }
  const near = [...new Set(nameWords(f.name).flatMap((w) => idx.byWord[w] || []))];
  const b = near.length ? bestCandidate(f, near) : null;
  return b ? { c: b.c, how: b.m.mob ? 'name + mobile almost the same' : 'name, position and date' } : null;
}

async function attach(sub, f, c, how) {
  await run('UPDATE form_submissions SET candidate_id=? WHERE id=?', c.id, sub.id);
  // the candidate's form = the latest one filled
  if (!c.form_at || String(c.form_at) < String(sub.form_at)) {
    const { attachForm } = await import('./candidates.js');
    await attachForm(c.id, f.a, sub.form_at, { resumePath: c.resume_path ? null : f.a.resume_file || null, log: `Interview form linked automatically (${how})` });
    c.form_at = sub.form_at; c.s06 = 0;
  }
}

/** link every form that is not linked yet; returns how many were linked */
export async function autoLinkForms({ subId = null, candidateId = null } = {}) {
  const subs = await all(`SELECT * FROM form_submissions WHERE candidate_id IS NULL ${subId ? 'AND id=?' : ''} ORDER BY form_at`, ...(subId ? [subId] : []));
  if (!subs.length) return 0;
  const cands = await all(`${CANDS} ${candidateId ? 'WHERE c.id=?' : ''}`, ...(candidateId ? [candidateId] : []));
  const idx = index(cands);
  let n = 0;
  for (const s of subs) {
    const f = formOf(s);
    const p = pick(f, idx);
    if (p) { await attach(s, f, p.c, p.how); n++; }
  }
  return n;
}
