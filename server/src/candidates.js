// One entry point for every way a candidate can arrive:
// manual form, webhook (Zapier / partner API), Excel import, bulk resumes.
import crypto from 'node:crypto';
import { get, all, run, now, nextCode, logActivity, setting } from './db.js';
import { startWorkflow, autoCompleteStep } from './workflow.js';
import { screenCandidate, resumeToText, aiAvailable } from './ai.js';
import { runAutomations } from './automation.js';

export const normMobile = (m) => String(m || '').replace(/\D/g, '').slice(-10);

let bg = (p) => { p.catch((e) => console.error('[background]', e.message)); };
/** worker.js plugs in Cloudflare's waitUntil so background work survives the response */
export function setBackground(fn) { bg = fn; }
export const background = (p) => bg(p);

/**
 * Create a candidate. Returns { id, code } or { duplicate: true, existing }.
 * opts: { user, channel, force, resume_path, autoScreen = true }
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
  await logActivity('candidate', id, opts.channel && opts.channel !== 'manual' ? `Applied via ${opts.channel}` : 'Candidate added', `Source: ${source}`, opts.user?.id);
  await runAutomations('candidate.created', { candidate_id: id });
  if (opts.autoScreen !== false && (await setting('auto_screen', 'score')) !== 'off') background(autoScreen(id));
  return { id, code };
}

/** Score the candidate; in "decide" mode also complete Step 4 when the score is clear. */
export async function autoScreen(id, user) {
  const c = await get('SELECT * FROM candidates WHERE id=?', id);
  if (!c) return null;
  const reqm = c.requirement_id ? await get('SELECT * FROM requirements WHERE id=?', c.requirement_id) : null;
  const out = await screenCandidate(c, reqm, user);
  const score = Math.round(out.score);
  await run('UPDATE candidates SET ai_score=?, ai_summary=?, ai_questions=? WHERE id=?', score,
    JSON.stringify({ verdict: out.verdict, strengths: out.strengths, gaps: out.gaps, summary: out.summary, mode: out._mode }), JSON.stringify(out.questions), id);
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
export const aiScoreEligible = (c) => AI_SCORE_SOURCES.includes(String(c?.source || '').toUpperCase().trim());

const driveId = (url = '') => (String(url).match(/[?&]id=([\w-]{20,})/) || String(url).match(/\/d\/([\w-]{20,})/) || [])[1];

/** CV text: saved text, else download the Google Drive file and read it (the text is saved for next time). */
async function cvText(c) {
  if (c.resume_text && c.resume_text.length > 50) return c.resume_text;
  const id = driveId(c.resume_url);
  if (!id) throw new Error('No CV link');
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
  if (!aiScoreEligible(c)) return { error: `AI Score is only for ${AI_SCORE_SOURCES.join(' / ')} candidates` };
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
  const score = Math.max(0, Math.min(100, Math.round(out.score)));
  await run('UPDATE candidates SET ai_score=?, ai_summary=?, ai_questions=? WHERE id=?', score,
    JSON.stringify({ verdict: out.verdict, strengths: out.strengths, gaps: out.gaps, summary: out.summary, mode: out._mode, jd: reqm.jd_full ? 'JD' : 'Designation only (no JD)', at: now() }),
    JSON.stringify(out.questions), id);
  await logActivity('candidate', id, `AI Score ${score}/100 (${out.verdict})`, `CV vs ${reqm.jd_full ? 'JD' : 'designation'} of ${reqm.code}`, user?.id);
  return { score, verdict: out.verdict };
}

/** Hourly: score a few not-yet-scored portal candidates (newest active first), within a daily cap (setting ai_score_daily). */
export async function aiScoreBatch(max = 5) {
  const today = now().slice(0, 10);
  const cap = Number(await setting('ai_score_daily', '40'));
  const key = `ai_score_count_${today}`;
  const used = Number(await setting(key, '0'));
  const n = Math.min(max, cap - used);
  if (n <= 0 || !(await aiAvailable())) return 0;
  // not scored yet, or the CV was locked more than a day ago (retried once the Drive folder is shared)
  const list = await all(`SELECT id FROM candidates WHERE ai_score IS NULL AND resume_url LIKE 'http%' AND requirement_id IS NOT NULL
    AND (ai_summary IS NULL OR (json_extract(ai_summary, '$.error') LIKE 'CV is not shared%' AND json_extract(ai_summary, '$.at') < datetime('now', '-1 day')))
    AND upper(trim(source)) IN (${AI_SCORE_SOURCES.map(() => '?').join(',')}) ORDER BY (status IN ('Active','Selected')) DESC, id DESC LIMIT ?`, ...AI_SCORE_SOURCES, n);
  let done = 0;
  for (const x of list) {
    const r = await aiScoreCV(x.id).catch((e) => ({ error: e.message }));
    done++;
    if (r?.error?.startsWith('CV is not shared')) break; // Drive folder still private – no point trying the rest this hour
  }
  await run(`INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, key, String(used + done));
  return done;
}
