// FMS-26 workflow engine: the "reminder machine" from the Google Sheet, rebuilt.
// Each record (requirement / candidate / onboarding) gets one row per step in step_instances.
// When a step is completed, the engine stamps the actual time, computes delay,
// applies the outcome (reject / hold / select ...) and activates the next step with a planned date.
import { all, get, run, now, nowWall, fmt, parse, setting, setSetting, nextCode, logActivity, tx } from './db.js';
import { runAutomations } from './automation.js';

// ---------------------------------------------------------------------------
// Step definitions (one clean list – fixes the swapped/blank names in the old STEPS tab)
// effect: next = step code to activate next (default: next non-optional step of the stage)
//         outcome = what happens to the record
// ---------------------------------------------------------------------------
const OK = (label = 'Done') => ({ value: label, label, color: 'green' });

export const STEP_DEFS = [
  // ---------------- INWARD (per requirement) – Step 1 to 3 ----------------
  { code: 'S01', no: 1, stage: 'inward', name: 'Checklist Updated', short_name: 'Checklist Updated', doer_role: 'recruiter', how: 'Portal – Inward', tat_days: 1,
    options: [OK('Done')] },
  { code: 'S02', no: 2, stage: 'inward', name: 'Enquiry Posted (Job Posting)', short_name: 'Job Posted', doer_role: 'recruiter', how: 'Post on the platform, then tick it in Job posting', tat_days: 6,
    options: [OK('Posted')], fields: [{ key: 'portals', label: 'Posted on (portals)', type: 'text' }] },
  { code: 'S03', no: 3, stage: 'inward', name: 'PC Verification (Inward)', short_name: 'PC Verify – Inward', doer_role: 'pc', how: 'Portal checklist', tat_days: 1,
    options: [OK('Verified'), { value: 'Issue Found', label: 'Issue Found', color: 'amber' }] },

  // ---------------- OUTWARD (per candidate) – Step 4 to 14 ----------------
  { code: 'S04', no: 4, stage: 'outward', name: 'Screening', short_name: 'Screening', doer_role: 'recruiter', how: 'Manual / AI screening', tat_days: 0,
    options: [{ value: 'Accepted', label: 'Accepted', color: 'green' }, { value: 'Rejected', label: 'Rejected', color: 'red', outcome: 'reject' }] },
  { code: 'S05', no: 5, stage: 'outward', name: 'Interested or Not (call / WhatsApp + mock interview)', short_name: 'Interested?', doer_role: 'recruiter', how: 'Call / WhatsApp', tat_days: 3,
    options: [{ value: 'Interested', label: 'Interested', color: 'green' }, { value: 'Not Interested', label: 'Not Interested', color: 'red', outcome: 'reject' }] },
  { code: 'S06', no: 6, stage: 'outward', name: 'Interview Form Filled / Resume Attached', short_name: 'Form Filled', doer_role: 'recruiter', how: 'Interview form link (from portal)', tat_days: 4,
    options: [{ value: 'Form Filled', label: 'Filled', color: 'green' }, { value: 'Not Filled', label: 'Not Filled', color: 'red', outcome: 'drop' }] },
  { code: 'S07', no: 7, stage: 'outward', name: 'Interview – Come or Not', short_name: 'Came for Interview?', doer_role: 'recruiter', how: 'WhatsApp reminder + call', tat_days: 2,
    options: [{ value: 'Came', label: 'Came', color: 'green' }, { value: 'Rescheduled', label: 'Rescheduled', color: 'amber', outcome: 'replan' }, { value: 'Not Came', label: 'Not Came', color: 'red', outcome: 'drop' }, { value: 'Position Close', label: 'Position Closed', color: 'slate', outcome: 'drop' }],
    fields: [{ key: 'interview_at', label: 'Interview date & time', type: 'datetime-local' }, { key: 'interviewer', label: 'Interviewer', type: 'text' }] },
  { code: 'S08', no: 8, stage: 'outward', name: 'Interview Result', short_name: 'Interview Result', doer_role: 'recruiter', how: 'Interviewer feedback', tat_days: 1,
    options: [{ value: 'Selected', label: 'Selected', color: 'green', next: 'S11' }, { value: 'Hold', label: 'Hold', color: 'amber', next: 'S09' },
      { value: 'Rejected', label: 'Rejected', color: 'red', outcome: 'reject' }, { value: 'Future Hold', label: 'Future Hold', color: 'slate', outcome: 'future_hold' }],
    fields: [{ key: 'rating', label: 'Interviewer rating (1-5)', type: 'number' }] },
  { code: 'S09', no: 9, stage: 'outward', name: 'If Hold – Ask Ritesh Sir (HR / MD) for Status', short_name: 'Hold Follow-up', doer_role: 'recruiter', how: 'Follow-up with Ritesh Sir', tat_days: 4, optional: 1,
    options: [{ value: 'Selected', label: 'Selected – call for 2nd interview', color: 'green', next: 'S10' }, { value: 'Rejected', label: 'Rejected', color: 'red', outcome: 'reject' },
      { value: 'Still Hold', label: 'Still on Hold – follow up again', color: 'slate', outcome: 'replan' }] },
  { code: 'S10', no: 10, stage: 'outward', name: '2nd Interview (Hold)', short_name: '2nd Interview', doer_role: 'recruiter', how: 'Interview', tat_days: 3, optional: 1,
    options: [{ value: 'Selected', label: 'Selected', color: 'green', next: 'S11' }, { value: 'Rejected', label: 'Rejected', color: 'red', outcome: 'reject' }, { value: 'Not Came', label: 'Not Came', color: 'red', outcome: 'drop' }],
    fields: [{ key: 'interview_at', label: '2nd interview date & time', type: 'datetime-local' }] },
  { code: 'S11', no: 11, stage: 'outward', name: 'Final Select or Reject (6 days running / 2nd interview)', short_name: 'Final Result', doer_role: 'recruiter', how: 'Portal', tat_days: 6,
    options: [{ value: 'Selected', label: 'Final Selected', color: 'green', outcome: 'selected', next: 'S12' }, { value: 'Rejected', label: 'Rejected', color: 'red', outcome: 'reject' }],
    fields: [{ key: 'offered_salary', label: 'Offered salary', type: 'text' }] },
  { code: 'S12', no: 12, stage: 'outward', name: 'If Selected – Send Email to Consultancy & Candidate', short_name: 'Selection Mail', doer_role: 'recruiter', how: 'Auto email / WhatsApp', tat_days: 1,
    options: [OK('Sent'), { value: 'Not Applicable', label: 'Not Applicable (direct)', color: 'slate' }] },
  { code: 'S13', no: 13, stage: 'outward', name: 'Joining Date', short_name: 'Joining Date', doer_role: 'recruiter', how: 'Portal', tat_days: 2,
    options: [{ value: 'Date Fixed', label: 'Joining date fixed', color: 'green', outcome: 'onboard' }, { value: 'Not Joining', label: 'Not Joining', color: 'red', outcome: 'drop' }],
    fields: [{ key: 'joining_date', label: 'Joining date', type: 'date', requiredFor: 'Date Fixed' }] },
  { code: 'S14', no: 14, stage: 'outward', name: 'PC Verification (Outward)', short_name: 'PC Verify – Outward', doer_role: 'pc', how: 'Portal checklist', tat_days: 1,
    options: [OK('Verified'), { value: 'Issue Found', label: 'Issue Found', color: 'amber' }] },

  // ---------------- ONBOARDING – Step 15 to 27 ----------------
  // anchor 'joining' = planned from the joining date (tat = days from joining); otherwise planned from the previous step's actual.
  // Day 1 "Joined" opens four tracks: Training → Docs → 6-day → Feedback → MIS · Staff onboarding · 30 → 60 → 90 days → PC · Agency payment.
  { code: 'S15', no: 15, stage: 'onboarding', name: 'Pre Onboarding', short_name: 'Pre Onboarding', doer_role: 'hr', how: 'Checklist', tat_days: -2, anchor: 'joining',
    options: [{ value: 'Done', label: 'Done', color: 'green', next: 'S16' }] },
  { code: 'S16', no: 16, stage: 'onboarding', name: 'Day 1 Orientation / Induction / HR Overview', short_name: 'Day 1 Orientation', doer_role: 'hr', how: 'Checklist', tat_days: 2,
    options: [{ value: 'Joined', label: 'Joined & Inducted', color: 'green', outcome: 'joined', next: ['S17', 'S24', 'S25', 'S22'] },
      { value: 'Not Joined', label: 'Did not join', color: 'red', outcome: 'not_joined' }] },
  { code: 'S17', no: 17, stage: 'onboarding', name: 'Training', short_name: 'Training', doer_role: 'hr', how: 'Buddy + HOD', tat_days: 6,
    options: [{ value: 'Done', label: 'Done', color: 'green', next: 'S18' }] },
  { code: 'S18', no: 18, stage: 'onboarding', name: "Joining Form & Documentation & Company's Accessories Provided", short_name: 'Joining Docs & Accessories', doer_role: 'hr', how: 'Checklist', tat_days: 6,
    options: [{ value: 'Done', label: 'Done', color: 'green', next: 'S19' }] },
  { code: 'S19', no: 19, stage: 'onboarding', name: '6 Day Follow-up', short_name: '6 Day Follow-up', doer_role: 'hr', how: 'Call / Meeting', tat_days: 6,
    options: [{ value: 'Working', label: 'Working fine', color: 'green', next: 'S20' }, { value: 'Left', label: 'Left', color: 'red', outcome: 'left' }] },
  { code: 'S20', no: 20, stage: 'onboarding', name: 'Candidate Feedback Form Fill or Not', short_name: 'Feedback Form', doer_role: 'hr', how: 'Feedback link', tat_days: 1,
    options: [{ value: 'Filled', label: 'Filled', color: 'green', next: 'S21' }, { value: 'Not Filled', label: 'Not Filled', color: 'amber', next: 'S21' }] },
  { code: 'S21', no: 21, stage: 'onboarding', name: 'MIS Scoring Add', short_name: 'MIS Scoring', doer_role: 'ea', how: 'MIS', tat_days: 1,
    options: [{ value: 'Done', label: 'Done', color: 'green', end: true }] },
  { code: 'S22', no: 22, stage: 'onboarding', name: 'Placement Agency Payment', short_name: 'Agency Payment', doer_role: 'hr', how: 'Accounts', tat_days: 75, anchor: 'joining',
    options: [{ value: 'Paid', label: 'Paid', color: 'green', end: true }, { value: 'Not Applicable', label: 'Not Applicable', color: 'slate', end: true }], fields: [{ key: 'amount', label: 'Amount paid (₹)', type: 'number' }] },
  { code: 'S23', no: 23, stage: 'onboarding', name: '90 Days Follow-up (candidate is there or not)', short_name: '90 Days Check', doer_role: 'hr', how: 'Call / HOD', tat_days: 90, anchor: 'joining',
    options: [{ value: 'Working', label: 'Retained', color: 'green', outcome: 'retained', next: 'S27' }, { value: 'Left', label: 'Left', color: 'red', outcome: 'left' }] },
  { code: 'S24', no: 24, stage: 'onboarding', name: 'Staff Onboarding', short_name: 'Staff Onboarding', doer_role: 'accounts', how: 'Checklist', tat_days: 15, anchor: 'joining',
    options: [{ value: 'Yes', label: 'Done – working', color: 'green', end: true }, { value: 'No', label: 'Not done', color: 'amber', end: true }, { value: 'Left', label: 'Left', color: 'red', outcome: 'left' }] },
  { code: 'S25', no: 25, stage: 'onboarding', name: '30 Days Follow-up (candidate is there or not)', short_name: '30 Days Check', doer_role: 'hr', how: 'Call / HOD', tat_days: 30, anchor: 'joining',
    options: [{ value: 'Working', label: 'Working', color: 'green', next: 'S26' }, { value: 'Left', label: 'Left', color: 'red', outcome: 'left' }] },
  { code: 'S26', no: 26, stage: 'onboarding', name: '60 Days Follow-up (candidate is there or not)', short_name: '60 Days Check', doer_role: 'hr', how: 'Call / HOD', tat_days: 60, anchor: 'joining',
    options: [{ value: 'Working', label: 'Working', color: 'green', next: 'S23' }, { value: 'Left', label: 'Left', color: 'red', outcome: 'left' }] },
  { code: 'S27', no: 27, stage: 'onboarding', name: 'PC Verification (Onboarding)', short_name: 'PC Verify – Onboarding', doer_role: 'pc', how: 'Portal checklist', tat_days: 1,
    options: [{ value: 'Verified', label: 'Verified', color: 'green', end: true }, { value: 'Issue Found', label: 'Issue Found', color: 'amber', end: true }] },
];

export async function seedSteps() {
  for (const s of STEP_DEFS) {
    await run(`INSERT INTO steps(code,no,stage,name,short_name,doer_role,how,tat_days,anchor,options,fields,optional)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO NOTHING`,
      s.code, s.no, s.stage, s.name, s.short_name, s.doer_role, s.how, s.tat_days, s.anchor || 'prev',
      JSON.stringify(s.options), JSON.stringify(s.fields || []), s.optional || 0);
  }
}

/** Dependency rules v3 (Dec 2026): push the code's step definitions into the steps table (keeps doer assignment). */
export async function syncStepDefs() {
  if ((await setting('steps_v3', '')) === '1') return false;
  for (const s of STEP_DEFS) {
    await run(`UPDATE steps SET name=?, short_name=?, how=?, tat_days=?, anchor=?, options=?, fields=?, optional=? WHERE code=?`,
      s.name, s.short_name, s.how, s.tat_days, s.anchor || 'prev', JSON.stringify(s.options), JSON.stringify(s.fields || []), s.optional || 0, s.code);
  }
  await setSetting('steps_v3', '1');
  return true;
}

/**
 * One-time move to the 27-step list (Nov 2026 sheet): outward gets "Joining Date" as Step 13 and PC verification
 * becomes Step 14; onboarding is renumbered 15-27 in the sheet's order. Existing records keep their history.
 */
export async function migrateStepsV2() {
  if ((await setting('steps_v2', '')) === '1') return;
  const old = await get(`SELECT name FROM steps WHERE code='S13'`);
  if (old && /PC Verification/i.test(old.name)) {
    // 1) park S13..S26 rows of step_instances on temporary step codes
    await run(`INSERT OR IGNORE INTO steps(code,no,stage,name,short_name,doer_role,doer_user_id,how,tat_days,anchor,options,fields,optional,active)
      SELECT 'T' || substr(code,2), no + 100, stage, name, short_name, doer_role, doer_user_id, how, tat_days, anchor, options, fields, optional, 0
      FROM steps WHERE code BETWEEN 'S13' AND 'S26'`);
    await run(`UPDATE step_instances SET step_code = 'T' || substr(step_code,2) WHERE step_code BETWEEN 'S13' AND 'S26'`);
    // 2) the new definitions
    for (const d of STEP_DEFS) {
      await run(`INSERT INTO steps(code,no,stage,name,short_name,doer_role,how,tat_days,anchor,options,fields,optional)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET no=excluded.no, stage=excluded.stage, name=excluded.name, short_name=excluded.short_name,
        doer_role=excluded.doer_role, how=excluded.how, tat_days=excluded.tat_days, anchor=excluded.anchor, options=excluded.options, fields=excluded.fields,
        optional=excluded.optional, active=1, doer_user_id=CASE WHEN steps.code BETWEEN 'S13' AND 'S27' THEN NULL ELSE steps.doer_user_id END`,
        d.code, d.no, d.stage, d.name, d.short_name, d.doer_role, d.how, d.tat_days, d.anchor || 'prev', JSON.stringify(d.options), JSON.stringify(d.fields || []), d.optional || 0);
    }
    // 3) old → new step numbers. Old 16 (joining docs) and 17 (accessories) are one step now (18).
    const map = { T13: 'S14', T14: 'S15', T15: 'S16', T16: 'S18', T18: 'S17', T19: 'S19', T20: 'S20', T21: 'S21', T22: 'S22', T23: 'S25', T24: 'S26', T25: 'S23', T26: 'S27' };
    for (const [from, to] of Object.entries(map)) await run('UPDATE step_instances SET step_code=? WHERE step_code=?', to, from);
    await run(`DELETE FROM step_instances WHERE step_code='T17' AND EXISTS(SELECT 1 FROM step_instances x WHERE x.entity_type=step_instances.entity_type AND x.entity_id=step_instances.entity_id AND x.step_code='S18')`);
    await run(`UPDATE step_instances SET step_code='S18' WHERE step_code='T17'`);
    await run(`DELETE FROM steps WHERE code LIKE 'T%'`);
    // 4) automation events follow the new numbers
    await run(`UPDATE automations SET event='S16:Joined' WHERE event='S15:Joined'`);
    await run(`INSERT OR IGNORE INTO automations(event,name,channel,recipient,template_key,complete_step,enabled)
      SELECT 'S08:Selected', name, channel, recipient, template_key, complete_step, enabled FROM automations WHERE event='S11:Selected'`);
  }
  await run(`INSERT INTO settings(key,value) VALUES('steps_v2','1') ON CONFLICT(key) DO UPDATE SET value='1'`);
}

export async function getSteps(stage) {
  const rows = stage ? await all('SELECT * FROM steps WHERE stage=? AND active=1 ORDER BY no', stage) : await all('SELECT * FROM steps WHERE active=1 ORDER BY no');
  return rows.map((r) => ({ ...r, options: JSON.parse(r.options || '[]'), fields: JSON.parse(r.fields || '[]') }));
}
export const getStep = async (code) => (await getSteps()).find((s) => s.code === code);

// ---------------------------------------------------------------------------
// Working calendar (Sunday + holidays off, office 09:00 – 19:00 like the sheet's 0.375 / 19)
// All Dates here are "wall" dates (UTC fields = India time), see db.js.
// ---------------------------------------------------------------------------
export async function calendar() {
  const startH = Number(await setting('work_start_hour', 9));
  const endH = Number(await setting('work_end_hour', 19));
  const weekOff = String(await setting('weekly_off', '0')).split(',').map(Number); // 0 = Sunday
  const holidays = new Set((await all('SELECT date FROM holidays')).map((h) => h.date));
  const isOff = (d) => weekOff.includes(d.getUTCDay()) || holidays.has(fmt(d).slice(0, 10));
  return { startH, endH, isOff };
}

export async function addWorkingDays(base, days, cal) {
  const { startH, endH, isOff } = cal || (await calendar());
  const d = new Date(base);
  if (days <= 0) {
    // same working day, end of office time
    if (d.getUTCHours() >= endH || isOff(d)) {
      do d.setUTCDate(d.getUTCDate() + 1); while (isOff(d));
    }
    d.setUTCHours(endH, 0, 0, 0);
    return d;
  }
  let left = Math.ceil(days);
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (!isOff(d)) left--;
  }
  if (d.getUTCHours() < startH) d.setUTCHours(startH, 0, 0, 0);
  if (d.getUTCHours() >= endH) d.setUTCHours(endH, 0, 0, 0);
  return d;
}

export async function anchoredDate(joining, offsetDays, cal) {
  const { endH, isOff } = cal || (await calendar());
  const d = parse(joining);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  const dir = offsetDays < 0 ? -1 : 1;
  let guard = 0;
  while (isOff(d) && guard++ < 10) d.setUTCDate(d.getUTCDate() + dir);
  d.setUTCHours(endH, 0, 0, 0);
  return d;
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------
const ENTITY_TABLE = { requirement: 'requirements', candidate: 'candidates', onboarding: 'onboardings' };
const STAGE_ENTITY = { inward: 'requirement', outward: 'candidate', onboarding: 'onboarding' };

export async function activateStep(entity_type, entity_id, step_code, base = nowWall(), cal) {
  const step = await getStep(step_code);
  if (!step) return;
  let planned;
  if (step.anchor === 'joining') {
    const onb = await get('SELECT joining_date FROM onboardings WHERE id=?', entity_id);
    planned = onb?.joining_date ? await anchoredDate(onb.joining_date, step.tat_days, cal) : await addWorkingDays(base, 1, cal);
  } else {
    planned = await addWorkingDays(base, step.tat_days, cal);
  }
  await run(`INSERT INTO step_instances(entity_type, entity_id, step_code, planned_at, state, created_at)
       VALUES(?,?,?,?, 'pending', ?)
       ON CONFLICT(entity_type, entity_id, step_code) DO UPDATE SET state='pending', planned_at=excluded.planned_at, actual_at=NULL, result=NULL`,
    entity_type, entity_id, step_code, fmt(planned), now());
}

export async function startWorkflow(entity_type, entity_id) {
  const stage = Object.keys(STAGE_ENTITY).find((k) => STAGE_ENTITY[k] === entity_type);
  const steps = await getSteps(stage);
  // only the first step is planned; every later step is planned when the step before it is done with a result that leads to it
  await activateStep(entity_type, entity_id, steps[0].code);
}

/** Steps that follow a result: opt.next (one code or a list), nothing for end/terminal results, else the next step by number. */
export async function nextStepsFor(step, opt) {
  if (opt.end || TERMINAL.includes(opt.outcome)) return [];
  if (opt.next) return (await Promise.all([].concat(opt.next).map(getStep))).filter(Boolean);
  const n = await nextDefaultStep(step);
  return n ? [n] : [];
}
export const TERMINAL = ['reject', 'drop', 'future_hold', 'not_joined', 'left', 'replan'];

async function nextDefaultStep(step) {
  const steps = await getSteps(step.stage);
  return steps.find((s) => s.no > step.no && !s.optional);
}

function cancelPending(entity_type, entity_id) {
  return run(`UPDATE step_instances SET state='cancelled' WHERE entity_type=? AND entity_id=? AND state='pending'`, entity_type, entity_id);
}

/** Complete a pending step. Returns updated instance. */
export async function completeStep(instanceId, { result, remark, data = {} }, user) {
  return tx(async () => {
    const inst = await get('SELECT * FROM step_instances WHERE id=?', instanceId);
    if (!inst) throw httpError(404, 'Step not found');
    if (inst.state !== 'pending') throw httpError(400, 'This step is already ' + inst.state);
    const step = await getStep(inst.step_code);
    const opt = step.options.find((o) => o.value === result);
    if (!opt) throw httpError(400, 'Choose a valid result');
    for (const f of step.fields) {
      if (f.requiredFor === result && !data[f.key]) throw httpError(400, `${f.label} is required`);
    }

    const { entity_type, entity_id } = inst;
    // Step 6 can be marked "Filled" only once the candidate has actually submitted the interview form
    if (inst.step_code === 'S06' && result === 'Form Filled' && entity_type === 'candidate') {
      const c = await get('SELECT form_at FROM candidates WHERE id=?', entity_id);
      if (!c?.form_at) throw httpError(400, 'Interview form is not filled yet – send the form link to the candidate on WhatsApp');
    }
    await applyFieldData(entity_type, entity_id, data);

    // Rescheduled interview: keep the step open with a new planned date
    if (opt.outcome === 'replan') {
      const when = data.interview_at ? parse(data.interview_at) : await addWorkingDays(nowWall(), step.tat_days || 2);
      await run('UPDATE step_instances SET planned_at=?, remark=?, follow_ups=follow_ups+1, last_follow_up=? WHERE id=?', fmt(when), remark ?? null, now(), inst.id);
      await logActivity(entity_type, entity_id, `${step.short_name}: Rescheduled`, remark, user?.id);
      return get('SELECT * FROM step_instances WHERE id=?', inst.id);
    }

    const actual = nowWall();
    const planned = parse(inst.planned_at);
    const delay = planned ? Math.max(0, (actual - planned) / 36e5) : 0;
    // guarded update: a double click cannot complete the same step twice
    const upd = await run(`UPDATE step_instances SET state='done', actual_at=?, result=?, remark=?, data=?, delay_hours=?, done_by=? WHERE id=? AND state='pending'`,
      fmt(actual), result, remark ?? null, JSON.stringify(data), Math.round(delay * 10) / 10, user?.id ?? null, inst.id);
    if (!upd.changes) throw httpError(409, 'This step was just updated by someone else');
    await logActivity(entity_type, entity_id, `${step.short_name}: ${result}`, remark, user?.id);

    await applyOutcome(step, opt, inst, data, user, remark);

    // activate the next step(s) – only what this result leads to
    const nexts = await nextStepsFor(step, opt);
    for (const next of nexts) {
      await activateStep(entity_type, entity_id, next.code, actual);
      if (entity_type === 'candidate') await run('UPDATE candidates SET stage=? WHERE id=?', next.short_name, entity_id);
      // S07 planned date = the interview date when known
      if (next.code === 'S07') {
        const c = await get('SELECT interview_at FROM candidates WHERE id=?', entity_id);
        if (c?.interview_at) await run(`UPDATE step_instances SET planned_at=? WHERE entity_type='candidate' AND entity_id=? AND step_code='S07'`, c.interview_at, entity_id);
      }
    }
    // closing PC verification: outward ends after an interview result (Step 8+) → Step 14; onboarding ends (left / not joined) → Step 27
    if (entity_type === 'candidate' && TERMINAL.includes(opt.outcome) && opt.outcome !== 'replan' && step.no >= 8) await activateStep('candidate', entity_id, 'S14', actual);
    if (entity_type === 'onboarding' && ['left', 'not_joined'].includes(opt.outcome)) await activateStep('onboarding', entity_id, 'S27', actual);
    if (entity_type === 'candidate' && step.code === 'S14') {
      const c = await get('SELECT status FROM candidates WHERE id=?', entity_id);
      if (['Selected', 'Joined'].includes(c?.status)) await run(`UPDATE candidates SET stage='Handed to Onboarding' WHERE id=?`, entity_id);
    }

    // on-action automations (WhatsApp / email / auto steps)
    let candidate_id = null;
    if (entity_type === 'candidate') candidate_id = entity_id;
    if (entity_type === 'onboarding') candidate_id = (await get('SELECT candidate_id FROM onboardings WHERE id=?', entity_id))?.candidate_id;
    const ctx = { candidate_id, requirement_id: entity_type === 'requirement' ? entity_id : null, remark, user };
    if (data.interview_at && candidate_id) await runAutomations('interview.scheduled', ctx);
    await runAutomations(`${step.code}:${result}`, ctx);
    return get('SELECT * FROM step_instances WHERE id=?', inst.id);
  });
}

/** Active candidates with no waiting step (old sheet rows without a planned date): create their next step. */
export async function repairStuckCandidates() {
  const stuck = await all(`SELECT c.id FROM candidates c WHERE c.status='Active'
    AND NOT EXISTS(SELECT 1 FROM step_instances si WHERE si.entity_type='candidate' AND si.entity_id=c.id AND si.state='pending')`);
  for (const { id } of stuck) {
    const last = await get(`SELECT si.step_code, si.result, si.actual_at FROM step_instances si JOIN steps s ON s.code=si.step_code
      WHERE si.entity_type='candidate' AND si.entity_id=? AND si.state='done' ORDER BY s.no DESC LIMIT 1`, id);
    if (!last) { await activateStep('candidate', id, 'S04'); continue; }
    const step = await getStep(last.step_code);
    const opt = step.options.find((o) => o.value === last.result);
    const next = opt ? (await nextStepsFor(step, opt))[0] : null;
    if (next) {
      await activateStep('candidate', id, next.code, parse(last.actual_at) || nowWall());
      await run('UPDATE candidates SET stage=? WHERE id=?', next.short_name, id);
    }
  }
  return stuck.length;
}

/** Mark a pending step done because the action happened in the portal (job posted, JD approved...). */
export async function autoCompleteStep(entity_type, entity_id, step_code, result, remark, user) {
  const inst = await get(`SELECT id FROM step_instances WHERE entity_type=? AND entity_id=? AND step_code=? AND state='pending'`, entity_type, entity_id, step_code);
  if (!inst) return false;
  await completeStep(inst.id, { result, remark }, user);
  return true;
}

async function applyFieldData(entity_type, entity_id, data) {
  if (entity_type === 'candidate') {
    const map = { interview_at: 'interview_at', interviewer: 'interviewer', joining_date: 'joining_date', offered_salary: 'offered_salary' };
    for (const [k, col] of Object.entries(map)) {
      if (data[k]) {
        let v = data[k];
        if (k === 'interview_at') v = fmt(parse(v));
        await run(`UPDATE candidates SET ${col}=? WHERE id=?`, v, entity_id);
      }
    }
  }
  if (entity_type === 'onboarding' && data.amount) {
    await run('UPDATE onboardings SET agency_payment=? WHERE id=?', Number(data.amount), entity_id);
  }
}

async function applyOutcome(step, opt, inst, data, user, remark) {
  const { entity_type, entity_id } = inst;
  switch (opt.outcome) {
    case 'reject':
    case 'drop':
    case 'future_hold': {
      const status = opt.outcome === 'reject' ? 'Rejected' : opt.outcome === 'drop' ? 'Dropped' : 'Future Hold';
      await run('UPDATE candidates SET status=?, stage=? WHERE id=?', status, `${status} at ${step.short_name}`, entity_id);
      await cancelPending(entity_type, entity_id);
      break;
    }
    case 'selected':
      await run(`UPDATE candidates SET status='Selected', stage='Selected' WHERE id=?`, entity_id);
      break;
    case 'onboard': {
      // Step 13: joining date fixed → onboarding record (steps 15-27 planned from the joining date)
      await run(`UPDATE candidates SET status='Selected' WHERE id=? AND status='Active'`, entity_id);
      const id = await createOnboarding(entity_id, data.joining_date, user);
      if (data.joining_date) { await run('UPDATE onboardings SET joining_date=? WHERE id=?', data.joining_date, id); await replanOnboarding(id); }
      break;
    }
    case 'joined': {
      const onb = await get('SELECT * FROM onboardings WHERE id=?', entity_id);
      await run(`UPDATE onboardings SET status='Joined' WHERE id=?`, entity_id);
      await run(`UPDATE candidates SET status='Joined' WHERE id=?`, onb.candidate_id);
      const c = await get('SELECT requirement_id FROM candidates WHERE id=?', onb.candidate_id);
      if (c?.requirement_id) {
        await run('UPDATE requirements SET filled=filled+1 WHERE id=?', c.requirement_id);
        const r = await get('SELECT filled, openings FROM requirements WHERE id=?', c.requirement_id);
        if (r.filled >= r.openings) {
          await run(`UPDATE requirements SET status='Closed', closed_at=? WHERE id=?`, now(), c.requirement_id);
          await cancelPending('requirement', c.requirement_id);
        }
      }
      break;
    }
    case 'not_joined':
    case 'left': {
      const onb = await get('SELECT * FROM onboardings WHERE id=?', entity_id);
      const st = opt.outcome === 'left' ? 'Left' : 'Not Joined';
      await run('UPDATE onboardings SET status=?, left_on=?, left_reason=? WHERE id=?', st, now(), remark ?? null, entity_id);
      await run('UPDATE candidates SET status=? WHERE id=?', st, onb.candidate_id);
      // nothing more is planned for this joinee except the closing PC verification (activated after this)
      await cancelPending('onboarding', entity_id);
      break;
    }
    case 'retained':
      await run(`UPDATE onboardings SET status='Retained 90' WHERE id=?`, entity_id);
      break;
    default:
  }
}

export async function createOnboarding(candidate_id, joining_date, user) {
  const exists = await get('SELECT id FROM onboardings WHERE candidate_id=?', candidate_id);
  if (exists) return exists.id;
  const code = await nextCode('onboardings', 'ONB', 144);
  const r = await run(`INSERT INTO onboardings(code, candidate_id, joining_date, checklist, status, created_at) VALUES(?,?,?,?, 'Pre-Onboarding', ?)`,
    code, candidate_id, joining_date || null, '{}', now());
  const id = Number(r.lastInsertRowid);
  await startWorkflow('onboarding', id);
  await logActivity('onboarding', id, 'Onboarding created', `From candidate #${candidate_id}`, user?.id);
  return id;
}

/** Re-plan anchored onboarding steps when joining date changes */
export async function replanOnboarding(onboarding_id) {
  const onb = await get('SELECT joining_date FROM onboardings WHERE id=?', onboarding_id);
  if (!onb?.joining_date) return;
  const cal = await calendar();
  for (const s of (await getSteps('onboarding')).filter((x) => x.anchor === 'joining')) {
    await run(`UPDATE step_instances SET planned_at=? WHERE entity_type='onboarding' AND entity_id=? AND step_code=? AND state='pending'`,
      fmt(await anchoredDate(onb.joining_date, s.tat_days, cal)), onboarding_id, s.code);
  }
}

// ---------------------------------------------------------------------------
// Task list (replaces Studio-2.0 + Rescue Sheet)
// ---------------------------------------------------------------------------
export async function listTasks({ user, scope = 'mine', when = 'due', stage, q, from, to } = {}) {
  const where = [`si.state='pending'`, 'si.planned_at IS NOT NULL'];
  const params = [];
  if (scope === 'mine' && user && user.role !== 'admin') {
    where.push('(s.doer_user_id = ? OR (s.doer_user_id IS NULL AND s.doer_role = ?))');
    params.push(user.id, user.role);
  }
  if (stage) { where.push('s.stage = ?'); params.push(stage); }
  const endToday = `${now().slice(0, 10)} 23:59:59`;
  if (when === 'due') { where.push('si.planned_at <= ?'); params.push(endToday); }
  if (when === 'overdue') { where.push('si.planned_at < ?'); params.push(now()); }
  if (when === 'upcoming') { where.push('si.planned_at > ?'); params.push(endToday); }
  if (from) { where.push('si.planned_at >= ?'); params.push(`${from} 00:00:00`); }
  if (to) { where.push('si.planned_at <= ?'); params.push(`${to} 23:59:59`); }

  const rows = await all(`
    SELECT si.*, s.name AS step_name, s.short_name, s.stage, s.doer_role, s.doer_user_id, s.options, s.fields, s.no, s.how,
      COALESCE(c.sr_no, oc.sr_no) AS sr_no, r.requirement_by, r.salary_range,
      u.name AS doer_name,
      COALESCE(r.code, c.code, o.code) AS record_code,
      COALESCE(r.designation || ' – ' || r.company, c.name, oc.name) AS title,
      COALESCE(c.mobile, oc.mobile) AS mobile,
      COALESCE(cr.designation, ocr.designation, r.designation) AS designation,
      COALESCE(cr.company, ocr.company, r.company) AS company,
      COALESCE(c.source, oc.source) AS source,
      COALESCE(c.id, oc.id) AS candidate_id
    FROM step_instances si
    JOIN steps s ON s.code = si.step_code
    LEFT JOIN users u ON u.id = s.doer_user_id
    LEFT JOIN requirements r ON si.entity_type='requirement' AND r.id = si.entity_id
    LEFT JOIN candidates c ON si.entity_type='candidate' AND c.id = si.entity_id
    LEFT JOIN requirements cr ON cr.id = c.requirement_id
    LEFT JOIN onboardings o ON si.entity_type='onboarding' AND o.id = si.entity_id
    LEFT JOIN candidates oc ON oc.id = o.candidate_id
    LEFT JOIN requirements ocr ON ocr.id = oc.requirement_id
    WHERE ${where.join(' AND ')}
    ORDER BY si.planned_at ASC LIMIT 1000`, ...params);
  const nowD = nowWall();
  let out = rows.map((r) => ({
    ...r,
    options: JSON.parse(r.options || '[]'),
    fields: JSON.parse(r.fields || '[]'),
    overdue_hours: r.planned_at ? Math.max(0, Math.round((nowD - parse(r.planned_at)) / 36e5)) : 0,
  }));
  if (q) {
    const ql = q.toLowerCase();
    out = out.filter((t) => [t.title, t.record_code, t.mobile, t.step_name].some((v) => v && String(v).toLowerCase().includes(ql)));
  }
  return out;
}

/** Full step tracker for one record (done + pending + not-reached) */
/**
 * Full workflow view: every step of the stage with its status.
 *   done      – Completed            rejected – done with a stopping result (Rejected / Not Came / Left …)
 *   progress  – In Progress (planned, waiting)   late – In Progress but past its planned date
 *   pending   – Pending (still to come on the normal path)   na – Not Applicable (skipped branch / after a stop / cancelled)
 */
export function flowStatuses(stageSteps, instByCode, nowStr = now()) {
  const byNo = [...stageSteps].sort((a, b) => a.no - b.no);
  const find = (c) => byNo.find((x) => x.code === c);
  const primaryNext = (st) => {
    const o = st.options?.[0];
    if (!o || o.end || TERMINAL.includes(o.outcome)) return [];
    if (o.next) return [].concat(o.next);
    const n = byNo.find((x) => x.no > st.no && !x.optional);
    return n ? [n.code] : [];
  };
  const upcoming = new Set();
  const queue = [];
  const insts = Object.values(instByCode);
  if (!insts.length && byNo[0]) queue.push(byNo[0].code);
  for (const i of insts) if (i.state === 'pending') queue.push(...primaryNext(find(i.step_code) || {}));
  while (queue.length) {
    const c = queue.shift();
    if (upcoming.has(c) || instByCode[c] || !find(c)) continue;
    upcoming.add(c);
    queue.push(...primaryNext(find(c)));
  }
  const today = nowStr.slice(0, 10);
  return byNo.map((st) => {
    const i = instByCode[st.code];
    let status = 'na';
    if (i?.state === 'done') {
      const o = st.options?.find((x) => x.value === i.result);
      status = o && TERMINAL.includes(o.outcome) && o.outcome !== 'replan' ? 'rejected' : 'done';
    } else if (i?.state === 'pending') status = i.planned_at && i.planned_at.slice(0, 10) < today ? 'late' : 'progress';
    else if (!i && upcoming.has(st.code)) status = 'pending';
    // delay in whole days: done → actual date − planned date; still open → today − planned date
    let delay_days = null;
    if (i?.planned_at && (status === 'done' || status === 'rejected' || status === 'late')) {
      const end = i.state === 'done' ? (i.actual_at || '').slice(0, 10) : today;
      if (end) delay_days = Math.max(0, Math.round((Date.parse(end) - Date.parse(i.planned_at.slice(0, 10))) / 864e5));
    }
    return { code: st.code, no: st.no, name: st.short_name, status, result: i?.result || null, planned_at: i?.planned_at || null, actual_at: i?.actual_at || null, delay_days, id: i?.id || null };
  });
}

/** Adds row.flow (all steps + status) to list rows of one entity type – one query for the whole list. */
export async function attachFlow(entity_type, rows) {
  if (!rows.length) return rows;
  const stage = Object.keys(STAGE_ENTITY).find((k) => STAGE_ENTITY[k] === entity_type);
  const steps = await getSteps(stage);
  const inst = await all(`SELECT entity_id, step_code, state, result, planned_at, actual_at FROM step_instances
    WHERE entity_type=? AND entity_id IN (SELECT value FROM json_each(?))`, entity_type, JSON.stringify(rows.map((r) => r.id)));
  const by = {};
  for (const i of inst) (by[i.entity_id] ||= {})[i.step_code] = i;
  const n = now();
  for (const r of rows) r.flow = flowStatuses(steps, by[r.id] || {}, n);
  return rows;
}

export async function tracker(entity_type, entity_id) {
  const stage = Object.keys(STAGE_ENTITY).find((k) => STAGE_ENTITY[k] === entity_type);
  const steps = await getSteps(stage);
  const inst = await all(`SELECT si.*, u.name AS done_by_name FROM step_instances si LEFT JOIN users u ON u.id = si.done_by
                    WHERE entity_type=? AND entity_id=?`, entity_type, entity_id);
  const by = Object.fromEntries(inst.map((i) => [i.step_code, i]));
  const flow = Object.fromEntries(flowStatuses(steps, by).map((f) => [f.code, f.status]));
  return steps.map((s) => {
    const i = by[s.code];
    return { ...s, status: flow[s.code], instance: i ? { ...i, data: i.data ? JSON.parse(i.data) : {} } : null };
  });
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export { ENTITY_TABLE };
