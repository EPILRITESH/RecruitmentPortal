// Daily Google Sheet backup. The Apps Script in the backup sheet (backup/google-apps-script.gs) calls
// GET /api/backup/export with header X-Backup-Key every day and writes each tab.
// Passwords, secrets and uploaded file bytes are never exported.
import { Router } from 'express';
import config from '../../project.config.js';
import { all, setting } from '../db.js';
import { stepsOf } from '../fms.js';

const r = Router();
const MAX = 45000; // Google Sheets: 50,000 characters per cell
const cell = (v) => (v == null ? '' : typeof v === 'string' && v.length > MAX ? `${v.slice(0, MAX)}… [cut]` : v);

export async function backupTabs() {
  const tabs = {};
  const steps = await stepsOf();
  const users = Object.fromEntries((await all('SELECT id, name FROM users')).map((u) => [u.id, u.name]));
  for (const p of config.processes) {
    const recs = await all('SELECT * FROM records WHERE process=? ORDER BY id', p.key);
    const codes = Object.fromEntries((await all('SELECT id, code FROM records')).map((x) => [x.id, x.code]));
    tabs[p.label] = {
      columns: ['Code', 'Status', 'Stage', ...p.fields.map((f) => f.label), 'Created at', 'Closed at'],
      rows: recs.map((x) => {
        const f = JSON.parse(x.fields || '{}');
        return [x.code, x.status, x.stage, ...p.fields.map((d) => cell(d.type === 'record' ? codes[f[d.key]] || f[d.key] : f[d.key])), x.created_at, x.closed_at].map(cell);
      }),
    };
    const ps = steps.filter((s) => s.process === p.key);
    const insts = await all(`SELECT si.*, r.code FROM step_instances si JOIN records r ON r.id=si.record_id WHERE r.process=? ORDER BY r.id, si.id`, p.key);
    tabs[`${p.label} – Steps`] = {
      columns: ['Code', 'Step no', 'Step', 'Planned', 'Actual', 'State', 'Status / Result', 'Remark', 'Delay (hours)', 'Done by', 'Step fields'],
      rows: insts.map((i) => {
        const s = ps.find((x) => x.code === i.step_code);
        return [i.code, s?.no, s?.name || i.step_code, i.planned_at, i.actual_at, i.state, i.result, i.remark, i.delay_hours, users[i.done_by] || '', i.data].map(cell);
      }),
    };
  }
  tabs['Activity Log'] = { columns: ['Time', 'Record', 'Action', 'Detail', 'By'],
    rows: (await all('SELECT a.*, r.code FROM activity a LEFT JOIN records r ON r.id=a.record_id ORDER BY a.id')).map((a) => [a.created_at, a.code, a.action, a.detail, users[a.user_id] || ''].map(cell)) };
  tabs.Masters = { columns: ['Type', 'Name', 'Active'], rows: (await all('SELECT * FROM masters ORDER BY type, name')).map((m) => [m.type, m.name, m.active]) };
  tabs.Users = { columns: ['Name', 'Login', 'Email', 'Phone', 'Role', 'Active'], rows: (await all('SELECT * FROM users ORDER BY id')).map((u) => [u.name, u.login, u.email, u.phone, u.role, u.active].map(cell)) };
  tabs.Holidays = { columns: ['Date', 'Name'], rows: (await all('SELECT * FROM holidays ORDER BY date')).map((h) => [h.date, h.name]) };
  return tabs;
}

r.get('/backup/export', async (req, res) => {
  const key = await setting('backup_key', '');
  if (!key || req.headers['x-backup-key'] !== key) return res.status(401).json({ error: 'Invalid backup key' });
  res.json({ app: config.app.name, generated_at: new Date().toISOString(), emails: config.backup.emails, tables: await backupTabs() });
});

export default r;
