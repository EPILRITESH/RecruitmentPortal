// One entry point for every way a candidate can arrive:
// manual form, webhook (Zapier / partner API), Excel import, bulk resumes.
import crypto from 'node:crypto';
import { get, all, run, now, nextCode, logActivity, setting } from './db.js';
import { startWorkflow, autoCompleteStep } from './workflow.js';
import { screenCandidate, resumeToText, imageToText, aiAvailable } from './ai.js';
import { runAutomations } from './automation.js';
import { readUpload } from './storage.js';

export const normMobile = (m) => String(m || '').replace(/\D/g, '').slice(-10);

let bg = (p) => { p.catch((e) => console.error('[background]', e.message)); };
/** worker.js plugs in Cloudflare's waitUntil so background work survives the response */
export function setBackground(fn) { bg = fn; }
export const background = (p) => bg(p);

/**
 * Create a candidate. Returns { id, code } or { duplicate: true, existing }.
 * opts: { user, channel, force, resume_path, autoScreen = true, scoreNow }
 * With a CV (uploaded file or link) the AI Score (CV vs JD) is worked out – right away with scoreNow, else in the background.
 */
export async function createCandidate(b, opts = {}) {
  const mobile = normMobile(b.mobile);
  if (!b.name || mobile.length !== 10) throw Object.assign(new Error('Name and a 10-digit mobile number are required'), { status: 400 });
  const reqId = b.requirement_id ? Number(b.requirement_id) : null;
  const dup = await get(`SELECT id, code, status FROM candidates WHERE substr(replace(replace(mobile,' ',''),'-',''), -10)=? AND requirement_id IS ?`, mobile, reqId);
  if (dup && !opts.force) return { duplicate: true, existing: dup };

  const source = String(b.source || 'DIRECT').trim().toUpperCase();
  const plat = await get('SELECT method, email FROM platforms WHERE name=?', source);
  const src = await get(`SELECT email FROM masters WHERE type='source' AND name=?`, source);
  // SR NO from the outward form = the number in OUT-xxxx (auto when empty or already used)
  let code = await nextCode('candidates', 'OUT', 2891);
  const sr = String(b.sr_no || '').replace(/\D/g, '');
  if (sr && !(await get('SELECT id FROM candidates WHERE code=?', `OUT-${sr}`))) code = `OUT-${sr}`;
  const x = await run(`INSERT INTO candidates(code, sr_no, requirement_id, name, mobile, email, source, consultancy_email, current_company, experience_years, current_ctc, expected_ctc,
                 notice_period, location, qualification, skills, resume_path, resume_url, resume_text, apply_token, channel, created_by, created_at)
                 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    code, code.split('-')[1], reqId, String(b.name).trim(), mobile, b.email || null, source, b.consultancy_email || (plat?.method === 'email' ? plat.email : null) || src?.email || null,
    b.current_company || null, b.experience_years ? Number(b.experience_years) || null : null, b.current_ctc || null, b.expected_ctc || null, b.notice_period || null,
    b.location || null, b.qualification || null, Array.isArray(b.skills) ? b.skills.join(', ') : b.skills || null, opts.resume_path || null, b.resume_url || null,
    b.resume_text || null, crypto.randomBytes(9).toString('base64url'), opts.channel || 'manual', opts.user?.id ?? null, now());
  const id = Number(x.lastInsertRowid);
  await startWorkflow('candidate', id);
  // interview form already filled on the common link (before this outward entry) → attach it
  const sub = await get(`SELECT * FROM form_submissions WHERE mobile=? AND candidate_id IS NULL AND form_at >= datetime('now', '-60 days') ORDER BY form_at DESC LIMIT 1`, mobile).catch(() => null);
  if (sub) {
    const fd = JSON.parse(sub.form_data || '{}');
    await attachForm(id, fd, sub.form_at, { completeS06: false, resumePath: opts.resume_path ? null : fd.resume_file || null, log: 'Interview form attached (filled earlier on the common link)' });
    await run('UPDATE form_submissions SET candidate_id=? WHERE mobile=? AND candidate_id IS NULL', id, mobile);
  }
  await logActivity('candidate', id, opts.channel && opts.channel !== 'manual' ? `Applied via ${opts.channel}` : 'Candidate added', `Source: ${source}`, opts.user?.id);
  await runAutomations('candidate.created', { candidate_id: id });
  const hasCv = !!(opts.resume_path || /^https?:/.test(b.resume_url || ''));
  if (hasCv && opts.autoScreen !== false) {
    if (opts.scoreNow) return { id, code, ai: await aiScoreCV(id, opts.user).catch((e) => ({ error: e.message })) };
    background(aiScoreCV(id, opts.user));
  } else if (opts.autoScreen !== false && (await setting('auto_screen', 'score')) !== 'off') background(autoScreen(id));
  return { id, code };
}

/**
 * Put interview-form answers on a candidate: form_data + form_at, the main answers also fill the
 * candidate's columns (only where empty-safe), the resume, and Step 6 is completed if it is waiting.
 */
export async function attachForm(candidateId, a, at, { resumePath = null, completeS06 = true, log = 'Candidate filled the interview form' } = {}) {
  const num = (v) => { const n = parseFloat(String(v || '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; };
  const cols = {
    email: a.email, location: a.address, qualification: a.qualification, current_company: a.last_company, current_ctc: a.current_salary,
    expected_ctc: a.expected_salary, notice_period: a.notice_period, experience_years: a.fresher_experienced === 'Fresher' ? 0 : num(a.last_company_experience),
  };
  const keys = Object.keys(cols);
  await run(`UPDATE candidates SET ${keys.map((k) => `${k}=COALESCE(?,${k})`).join(',')}, form_data=?, form_at=? WHERE id=?`,
    ...keys.map((k) => (cols[k] === '' || cols[k] == null ? null : cols[k])), JSON.stringify(a), at || now(), candidateId);
  if (resumePath) {
    await run('UPDATE candidates SET resume_path=?, resume_text=NULL WHERE id=?', resumePath, candidateId);
    background(aiScoreCV(candidateId)); // CV from the interview form → AI Score against the JD
  }
  if (log) await logActivity('candidate', candidateId, log, [resumePath && 'resume', a.typing_file && 'typing test', a.disc_file && 'DISC test'].filter(Boolean).join(', ') || null, null);
  if (completeS06) {
    const s6 = await get(`SELECT id FROM step_instances WHERE entity_type='candidate' AND entity_id=? AND step_code='S06' AND state='pending'`, candidateId);
    if (s6) {
      const { completeStep } = await import('./workflow.js');
      await completeStep(s6.id, { result: 'Form Filled', remark: 'Interview form filled by candidate' }, null);
    }
  }
}

/** Score the candidate; in "decide" mode also complete Step 4 when the score is clear. */
export async function autoScreen(id, user) {
  const c = await get('SELECT * FROM candidates WHERE id=?', id);
  if (!c) return null;
  const reqm = c.requirement_id ? await get('SELECT * FROM requirements WHERE id=?', c.requirement_id) : null;
  const out = await screenCandidate(c, reqm, user);
  const score = Math.round(out.score);
  await run('UPDATE candidates SET ai_score=?, ai_summary=?, ai_questions=? WHERE id=?', score,
    JSON.stringify({ verdict: out.verdict, breakdown, strengths: out.strengths, gaps: out.gaps, summary: out.summary, mode: out._mode }), JSON.stringify(out.questions), id);
  await logActivity('candidate', id, `Screening score ${score}/100 (${out.verdict})`, out._mode === 'claude' ? 'AI' : 'Keyword match', user?.id);

  const mode = await setting('auto_screen', 'score');
  if (mode === 'decide') {
    const accept = Number(await setting('screen_accept', 70));
    const reject = Number(await setting('screen_reject', 30));
    if (score >= accept) await autoCompleteStep('candidate', id, 'S04', 'Accepted', `Auto-screening: score ${score} ≥ ${accept}`, user);
    else if ((await setting('auto_reject', '0')) === '1' && score < reject) await autoCompleteStep('candidate', id, 'S04', 'Rejected', `Auto-screening: score ${score} < ${reject}`, user);
  }
  return { ...out, score };
}

// ---------------------------------------------------------------------------
// AI Score (Outward step sheet): the candidate's CV (Google Drive link from the form) against the
// requirement's JD (Inward). Only for candidates from the job portals.
// ---------------------------------------------------------------------------
export const AI_SCORE_SOURCES = ['WORK INDIA', 'APNA JOB', 'LINKEDIN'];
// job-portal candidates, and every candidate whose CV was attached in the portal (outward form, interview form, upload)
export const aiScoreEligible = (c) => AI_SCORE_SOURCES.includes(String(c?.source || '').toUpperCase().trim()) || !!c?.resume_path
  || String(c?.resume_text || '').length > 300; // CV imported from the outward Google Form (Drive folder)

const driveId = (url = '') => (String(url).match(/[?&]id=([\w-]{20,})/) || String(url).match(/\/d\/([\w-]{20,})/) || [])[1];

/** CV text: the CV file stored in the portal, else the saved text, else the Google Drive link. The full text is saved in the candidate row. */
async function cvText(c) {
  if (c.resume_text && c.resume_text.length > 300) return c.resume_text; // text already read (upload clears it, so a new CV is read again)
  if (c.resume_path) {
    const f = await readUpload(c.resume_path);
    if (!f) throw new Error('CV file not found in the portal');
    const text = (/^image\//.test(f.type || '') ? await imageToText(f.body, f.type) : await resumeToText(f.body, f.type)).slice(0, 20000);
    if (text.replace(/\s+/g, '').length < 80) throw new Error('No readable text in the CV (scanned photo?)');
    await run('UPDATE candidates SET resume_text=? WHERE id=?', text, c.id);
    return text;
  }
  const id = driveId(c.resume_url);
  if (!id) throw new Error('No CV attached');
  const res = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, { redirect: 'follow' });
  const type = (res.headers.get('content-type') || '').split(';')[0];
  if (!res.ok || type === 'text/html') throw new Error('CV is not shared – Google Drive asks for a login');
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > 15e6) throw new Error('CV file is too big');
  const text = (await resumeToText(buffer, type)).slice(0, 20000);
  if (text.replace(/\s+/g, '').length < 80) throw new Error('No readable text in the CV (scanned photo?)');
  await run('UPDATE candidates SET resume_text=? WHERE id=?', text, c.id);
  return text;
}

/** Score one candidate's CV against the JD. Saves ai_score + ai_summary; on a problem saves the reason and no score. */
export async function aiScoreCV(id, user) {
  const c = await get('SELECT * FROM candidates WHERE id=?', id);
  if (!c) return null;
  if (!aiScoreEligible(c)) return { error: `AI Score is for ${AI_SCORE_SOURCES.join(' / ')} candidates and CVs attached in the portal` };
  const fail = async (error) => {
    await run('UPDATE candidates SET ai_score=NULL, ai_summary=? WHERE id=?', JSON.stringify({ error, at: now() }), id);
    return { error };
  };
  const reqm = c.requirement_id ? await get(`SELECT r.*, COALESCE(NULLIF(r.jd_text,''), j.jd_text) AS jd_full FROM requirements r LEFT JOIN jds j ON j.id=r.jd_id WHERE r.id=?`, c.requirement_id) : null;
  if (!reqm) return fail('No Inward requirement linked');
  if (!(await aiAvailable())) return fail('AI is switched off (Settings → AI)');
  let text;
  try { text = await cvText(c); } catch (e) { return fail(e.message); }
  const out = await screenCandidate({ ...c, resume_text: text }, { ...reqm, jd_text: reqm.jd_full || '' }, user);
  if (out._mode === 'offline') return fail(`AI did not answer${out._error ? `: ${out._error}` : ''} – try again later`);
  // some free models answer on a 0-10 scale: when ×10 matches the verdict's band, use it
  const BAND = { 'Strong fit': [70, 100], 'Possible fit': [45, 69], 'Not a fit': [0, 44] }[out.verdict] || [0, 100];
  let raw = Number(out.score) || 0;
  if (raw > 0 && raw <= 10 && raw * 10 >= BAND[0] && raw * 10 <= BAND[1] && !(raw >= BAND[0] && raw <= BAND[1])) raw *= 10;
  // points per area (skills 30, experience 30, qualification 20, other 20): the score is their sum
  const CAP = { skills: 30, experience: 30, qualification: 20, other: 20 };
  let breakdown = null;
  if (out.breakdown && Object.keys(CAP).every((k) => Number.isFinite(Number(out.breakdown[k])))) {
    breakdown = Object.fromEntries(Object.entries(CAP).map(([k, max]) => [k, Math.max(0, Math.min(max, Math.round(Number(out.breakdown[k]))))]));
    raw = Object.values(breakdown).reduce((a, b) => a + b, 0);
  }
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  out.verdict = score >= 70 ? 'Strong fit' : score >= 45 ? 'Possible fit' : 'Not a fit';
  await run('UPDATE candidates SET ai_score=?, ai_summary=?, ai_questions=? WHERE id=?', score,
    JSON.stringify({ verdict: out.verdict, breakdown, strengths: out.strengths, gaps: out.gaps, summary: out.summary, mode: out._mode, jd: reqm.jd_full ? 'JD' : 'Designation only (no JD)', at: now() }),
    JSON.stringify(out.questions), id);
  await logActivity('candidate', id, `AI Score ${score}/100 (${out.verdict})`, `CV vs ${reqm.jd_full ? 'JD' : 'designation'} of ${reqm.code}`, user?.id);
  // "Auto decide" screening mode (Settings): complete Step 4 when the score is clear
  if ((await setting('auto_screen', 'score')) === 'decide') {
    const accept = Number(await setting('screen_accept', 70));
    const reject = Number(await setting('screen_reject', 30));
    if (score >= accept) await autoCompleteStep('candidate', id, 'S04', 'Accepted', `AI Score ${score} ≥ ${accept}`, user);
    else if ((await setting('auto_reject', '0')) === '1' && score < reject) await autoCompleteStep('candidate', id, 'S04', 'Rejected', `AI Score ${score} < ${reject}`, user);
  }
  return { score, verdict: out.verdict, jd: reqm.jd_full ? 'JD' : 'designation' };
}

/** Hourly: score a few not-yet-scored portal candidates (newest active first), within a daily cap (setting ai_score_daily). */
export async function aiScoreBatch(max = 5, { ignoreCap = false } = {}) {
  const today = now().slice(0, 10);
  const cap = ignoreCap ? 1e9 : Number(await setting('ai_score_daily', '40'));
  const key = `ai_score_count_${today}`;
  const used = Number(await setting(key, '0'));
  const n = Math.min(max, cap - used);
  if (n <= 0 || !(await aiAvailable())) return 0;
  // not scored yet (or the AI did not answer more than an hour ago), CV text or file in the portal, requirement past Step 1 (JD, else its details)
  const list = await all(`SELECT c.id FROM candidates c JOIN requirements r ON r.id=c.requirement_id LEFT JOIN jds j ON j.id=r.jd_id
    WHERE c.ai_score IS NULL
    AND EXISTS (SELECT 1 FROM step_instances s WHERE s.entity_type='requirement' AND s.entity_id=r.id AND s.step_code='S01' AND s.state='done')
    AND (c.resume_path IS NOT NULL OR length(c.resume_text) > 300)
    AND (c.ai_summary IS NULL OR (json_extract(c.ai_summary, '$.error') LIKE 'AI did not answer%' AND json_extract(c.ai_summary, '$.at') < datetime('now', '-1 hour')))
    ORDER BY (c.status IN ('Active','Selected')) DESC, c.id DESC LIMIT ?`, n);
  let done = 0;
  for (const x of list) {
    const r = await aiScoreCV(x.id).catch((e) => ({ error: e.message }));
    done++;
    if (r?.error?.startsWith('AI did not answer')) break; // AI limit reached – try again next hour
  }
  await run(`INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, key, String(used + done));
  return done;
}
