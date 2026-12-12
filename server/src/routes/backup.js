// Google Sheet backup of the recruitment portal: one readable tab per module.
// The Apps Script in the backup sheet calls this every day at 7 PM with the backup key
// (settings.backup_key, header X-Backup-Key). Attendance / salary modules are not in use and are left out.
// Passwords, API keys and uploaded file bytes are never exported.
import { Router } from 'express';
import { all, setting } from '../db.js';

const r = Router();
const MAX = 45000; // Google Sheets allows 50,000 characters per cell

// interview form questions, in form order (same keys as client/src/public/Apply.jsx)
const FORM = [
  ['employee_name', 'Employee Name'], ['contact', 'Contact Details'], ['address', 'Address (Present)'], ['email', 'Email-id'], ['age', 'Age'],
  ['reference', 'Reference'], ['position', 'Position applied for'], ['qualification', 'Highest Qualification'], ['qualification_year', 'Qualification year'],
  ['ms_office', 'MS Office / Excel'], ['google_sheet', 'Google Sheet'], ['fresher_experienced', 'Fresher / Experienced'],
  ['last_company', 'Last Company'], ['last_company_experience', 'Last Company Experience'], ['last_company_work', 'Last Company Work Details'],
  ['second_company', 'Second Last Company'], ['second_company_experience', 'Second Last Company Experience'], ['second_company_work', 'Second Last Company Work'],
  ['third_company', 'Third Last Company'], ['third_company_experience', 'Third Last Company Experience'], ['third_company_work', 'Third Last Company Work'],
  ['why_change', 'Why changed company'], ['current_salary', 'Current Salary'], ['expected_salary', 'Expected Salary'], ['notice_period', 'Notice Period'],
  ['experience_aligns', 'Experience aligns with role'], ['family', 'Family'], ['family_work', 'Family work details'], ['vehicle', 'Vehicle with licence'],
  ['travel', 'How will travel'], ['travel_time', 'Travel time'], ['availability', 'Available from'], ['sr', 'Google Form Sr'], ['source', 'Form source'],
];

const cell = (v) => {
  if (v == null) return '';
  if (typeof v === 'string' && v.length > MAX) return `${v.slice(0, MAX)}… [cut]`;
  return v;
};
const table = (columns, rows) => ({ columns: columns.map((c) => c[1]), rows: rows.map((x) => columns.map(([k]) => cell(x[k]))) });
const json = (s) => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };

async function stepTab(type, codeSql) {
  const rows = await all(`SELECT ${codeSql} AS record, si.step_code, st.no, st.name AS step_name, si.planned_at, si.actual_at, si.state, si.result, si.remark,
      ROUND(si.delay_hours/24.0, 1) AS delay_days, u.name AS done_by, si.follow_ups, si.last_follow_up, si.data
    FROM step_instances si LEFT JOIN steps st ON st.code=si.step_code LEFT JOIN users u ON u.id=si.done_by
    WHERE si.entity_type='${type}' ORDER BY record, st.no`);
  return table([['record', 'Record'], ['no', 'Step no'], ['step_code', 'Step code'], ['step_name', 'Step'], ['planned_at', 'Planned'], ['actual_at', 'Actual'],
    ['state', 'State'], ['result', 'Status / Result'], ['remark', 'Remark'], ['delay_days', 'Delay (days)'], ['done_by', 'Done by'],
    ['follow_ups', 'Follow-ups'], ['last_follow_up', 'Last follow-up'], ['data', 'Step fields']], rows);
}

export async function backupTables() {
  const t = {};
  t['Inward – Requirements'] = table([
    ['code', 'Inward ID'], ['request_date', 'Inward entry date'], ['company', 'Company'], ['designation', 'Designation'], ['department', 'Department'],
    ['salary_range', 'Salary range'], ['openings', 'Openings'], ['requirement_by', 'Requirement by'], ['priority', 'Priority'], ['target_date', 'Target date'],
    ['experience', 'Experience'], ['qualification', 'Qualification'], ['skills', 'Skills'], ['location', 'Location'], ['notes', 'Notes'],
    ['jd_profile', 'JD (library)'], ['jd_status', 'JD status'], ['status', 'Status'], ['filled', 'Filled'], ['created_by', 'Created by'],
    ['created_at', 'Created at'], ['closed_at', 'Closed at'], ['jd_text', 'JD text'],
  ], await all(`SELECT r.*, j.profile AS jd_profile, u.name AS created_by FROM requirements r LEFT JOIN jds j ON j.id=r.jd_id LEFT JOIN users u ON u.id=r.created_by ORDER BY r.id`));
  t['Inward – Steps'] = await stepTab('requirement', `(SELECT code FROM requirements x WHERE x.id=si.entity_id)`);

  t['Outward – Candidates'] = table([
    ['code', 'Outward ID'], ['created_at', 'Outward entry date'], ['req_code', 'Inward ID'], ['company', 'Company'], ['designation', 'Designation'],
    ['name', 'Name'], ['mobile', 'Mobile'], ['email', 'Email'], ['source', 'Source / Platform'], ['consultancy_email', 'Consultancy email'], ['sr_no', 'SR no'],
    ['stage', 'Stage'], ['status', 'Status'], ['current_company', 'Current company'], ['experience_years', 'Experience (yrs)'], ['current_ctc', 'Current salary'],
    ['expected_ctc', 'Expected salary'], ['notice_period', 'Notice period'], ['location', 'Location'], ['qualification', 'Qualification'], ['skills', 'Skills'],
    ['ai_score', 'AI score'], ['ai_summary', 'AI summary'], ['interview_at', 'Interview at'], ['interviewer', 'Interviewer'], ['joining_date', 'Joining date'],
    ['offered_salary', 'Offered salary'], ['form_at', 'Interview form filled at'], ['resume', 'Resume'], ['created_by', 'Created by'],
  ], (await all(`SELECT c.*, r.code AS req_code, r.company, r.designation, u.name AS created_by
      FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id LEFT JOIN users u ON u.id=c.created_by ORDER BY c.id`))
    .map((c) => ({ ...c, resume: c.resume_url || (c.resume_path ? `uploaded: ${c.resume_path}` : '') })));
  t['Outward – Steps'] = await stepTab('candidate', `(SELECT code FROM candidates x WHERE x.id=si.entity_id)`);

  const forms = await all(`SELECT c.code, c.name, c.mobile, c.form_at, c.form_data, r.code AS req_code, r.company, r.designation
    FROM candidates c LEFT JOIN requirements r ON r.id=c.requirement_id WHERE c.form_at IS NOT NULL ORDER BY c.form_at`);
  t['Interview Forms'] = table([['code', 'Outward ID'], ['name', 'Name (portal)'], ['mobile', 'Mobile (portal)'], ['req_code', 'Inward ID'], ['company', 'Company'],
    ['designation', 'Designation'], ['form_at', 'Filled at'], ...FORM.map(([k, l]) => [`f_${k}`, l])],
  forms.map((x) => { const f = json(x.form_data); return { ...x, ...Object.fromEntries(FORM.map(([k]) => [`f_${k}`, f[k]])) }; }));

  t.Onboarding = table([
    ['code', 'Onboarding ID'], ['cand_code', 'Outward ID'], ['name', 'Name'], ['mobile', 'Mobile'], ['company', 'Company'], ['designation', 'Designation'],
    ['joining_date', 'Joining date'], ['department', 'Department'], ['buddy', 'Buddy'], ['agency_payment', 'Agency payment'], ['status', 'Status'],
    ['left_on', 'Left on'], ['left_reason', 'Left reason'], ['created_at', 'Created at'], ['checklist', 'Checklist'],
  ], await all(`SELECT o.*, c.code AS cand_code, c.name, c.mobile, r.company, r.designation FROM onboardings o
      LEFT JOIN candidates c ON c.id=o.candidate_id LEFT JOIN requirements r ON r.id=c.requirement_id ORDER BY o.id`));
  t['Onboarding – Steps'] = await stepTab('onboarding', `(SELECT code FROM onboardings x WHERE x.id=si.entity_id)`);

  t['JD Library'] = table([['id', 'JD ID'], ['company', 'Company'], ['department', 'Department'], ['profile', 'Profile'], ['experience', 'Experience'],
    ['qualification', 'Qualification'], ['skills', 'Skills'], ['used', 'Used by requirements'], ['active', 'Active'], ['created_by', 'Created by'],
    ['created_at', 'Created at'], ['updated_at', 'Updated at'], ['jd_text', 'JD text']],
  await all(`SELECT j.*, u.name AS created_by, (SELECT COUNT(*) FROM requirements x WHERE x.jd_id=j.id) AS used FROM jds j LEFT JOIN users u ON u.id=j.created_by ORDER BY j.company, j.profile`));

  const pay = [['id', 'ID'], ['post_name', 'Post name'], ['platform', 'Platform'], ['candidate_name', 'Candidate name'], ['posted_date', 'Posted date'],
    ['closed_date', 'Closed date'], ['amount', 'Payment'], ['invoice', 'Invoice link'], ['invoice_file', 'Invoice file'], ['created_by', 'Created by'], ['created_at', 'Timestamp']];
  t['Portal Payments'] = table([...pay.slice(0, 1), ['req_code', 'Inward ID'], ...pay.slice(1)],
    await all(`SELECT p.*, r.code AS req_code, u.name AS created_by FROM portal_payments p LEFT JOIN requirements r ON r.id=p.requirement_id LEFT JOIN users u ON u.id=p.created_by ORDER BY p.id`));
  t['Placement Payments'] = table(pay, await all(`SELECT p.*, u.name AS created_by FROM placement_payments p LEFT JOIN users u ON u.id=p.created_by ORDER BY p.id`));

  t['Messages Log'] = table([['created_at', 'Time'], ['cand_code', 'Outward ID'], ['channel', 'Channel'], ['to_addr', 'To'], ['subject', 'Subject'], ['body', 'Message'],
    ['template', 'Template'], ['status', 'Status'], ['error', 'Error'], ['sent_by', 'Sent by']],
  await all(`SELECT m.*, c.code AS cand_code, u.name AS sent_by FROM messages m LEFT JOIN candidates c ON c.id=m.candidate_id LEFT JOIN users u ON u.id=m.user_id ORDER BY m.id`));
  t['Activity Log'] = table([['created_at', 'Time'], ['entity_type', 'Type'], ['record', 'Record'], ['action', 'Action'], ['detail', 'Detail'], ['user', 'By']],
    await all(`SELECT a.*, u.name AS user, COALESCE((SELECT code FROM requirements x WHERE a.entity_type='requirement' AND x.id=a.entity_id),
        (SELECT code FROM candidates x WHERE a.entity_type='candidate' AND x.id=a.entity_id), (SELECT code FROM onboardings x WHERE a.entity_type='onboarding' AND x.id=a.entity_id)) AS record
      FROM activity a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id`));
  t['Step Definitions'] = table([['no', 'No'], ['code', 'Code'], ['stage', 'Stage'], ['name', 'Step'], ['doer_role', 'Doer'], ['how', 'How'], ['tat_days', 'TAT (days)'],
    ['anchor', 'Planned from'], ['options', 'Results'], ['fields', 'Fields'], ['optional', 'Optional'], ['active', 'Active']], await all('SELECT * FROM steps ORDER BY no'));
  t.Masters = table([['type', 'Type'], ['name', 'Name'], ['email', 'Email'], ['phone', 'Phone'], ['active', 'Active']], await all('SELECT * FROM masters ORDER BY type, name'));
  t.Users = table([['name', 'Name'], ['email', 'Login / email'], ['phone', 'Phone'], ['role', 'Role'], ['active', 'Active'], ['created_at', 'Created at']],
    await all('SELECT id, name, email, phone, role, active, created_at FROM users ORDER BY id'));
  return t;
}

r.get('/backup/export', async (req, res) => {
  const key = await setting('backup_key', '');
  if (!key || (req.headers['x-backup-key'] || req.query.key) !== key) return res.status(401).json({ error: 'Invalid backup key' });
  res.json({ generated_at: new Date().toISOString(), tables: await backupTables() });
});

export default r;
