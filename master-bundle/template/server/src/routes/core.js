// Login, current user, users, masters, working calendar, step settings, public config.
import { Router } from 'express';
import crypto from 'node:crypto';
import config from '../../project.config.js';
import { all, get, run, now, setting, setSetting, httpError } from '../db.js';
import { login, requireAuth, requireRole, hashPassword, checkPassword, strongEnough, publicUser } from '../auth.js';
import { stepsOf, calendar } from '../fms.js';

const r = Router();

// What the React app needs to draw itself (no secrets in here)
r.get('/config', async (req, res) => {
  const steps = await stepsOf();
  res.json({
    app: config.app, roles: config.roles, masters: config.masters, dashboard: config.dashboard,
    processes: config.processes.map((p) => ({ ...p, steps: steps.filter((s) => s.process === p.key) })),
  });
});

r.post('/auth/login', async (req, res) => res.json(await login(req.body?.login, req.body?.password)));

r.use(requireAuth);
r.get('/me', (req, res) => res.json(req.user));
r.post('/me/password', async (req, res) => {
  const { current, password } = req.body || {};
  const u = await get('SELECT password_hash FROM users WHERE id=?', req.user.id);
  if (!checkPassword(current, u.password_hash)) throw httpError(400, 'Current password is wrong');
  if (!strongEnough(password)) throw httpError(400, 'Use at least 8 characters with letters and numbers');
  await run('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?', hashPassword(password), req.user.id);
  res.json({ ok: true });
});

// ---- users (admin) ----
r.get('/users', async (req, res) => res.json(await all('SELECT id, name, login, email, phone, role, active, created_at FROM users ORDER BY name')));
r.post('/users', requireRole(), async (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.login || !config.roles[b.role]) throw httpError(400, 'Name, login and a valid role are required');
  if (!strongEnough(b.password)) throw httpError(400, 'Password: at least 8 characters with letters and numbers');
  const x = await run('INSERT INTO users(name, login, email, phone, role, password_hash, must_change_password, created_at) VALUES(?,?,?,?,?,?,1,?)',
    b.name, String(b.login).trim().toLowerCase(), b.email || null, b.phone || null, b.role, hashPassword(b.password), now());
  res.json({ id: Number(x.lastInsertRowid) });
});
r.put('/users/:id', requireRole(), async (req, res) => {
  const b = req.body || {};
  for (const k of ['name', 'email', 'phone', 'role', 'active']) if (k in b) await run(`UPDATE users SET ${k}=? WHERE id=?`, b[k], req.params.id);
  if (b.password) {
    if (!strongEnough(b.password)) throw httpError(400, 'Password: at least 8 characters with letters and numbers');
    await run('UPDATE users SET password_hash=?, must_change_password=1, failed_logins=0, locked_until=NULL WHERE id=?', hashPassword(b.password), req.params.id);
  }
  res.json(publicUser(await get('SELECT * FROM users WHERE id=?', req.params.id)));
});

// ---- masters (drop-down lists) ----
r.get('/masters', async (req, res) => res.json(await all('SELECT * FROM masters WHERE active=1 ORDER BY type, name')));
r.post('/masters', requireRole(), async (req, res) => {
  const { type, name } = req.body || {};
  if (!config.masters.find((m) => m.type === type) || !String(name || '').trim()) throw httpError(400, 'Type and name are required');
  await run('INSERT INTO masters(type, name) VALUES(?,?) ON CONFLICT(type, name) DO UPDATE SET active=1', type, String(name).trim());
  res.json({ ok: true });
});
r.delete('/masters/:id', requireRole(), async (req, res) => { await run('UPDATE masters SET active=0 WHERE id=?', req.params.id); res.json({ ok: true }); });

// ---- working calendar + holidays ----
r.get('/calendar', async (req, res) => {
  const c = await calendar();
  res.json({ work_start_hour: c.startH, work_end_hour: c.endH, weekly_off: (await setting('weekly_off')) ?? config.calendar.weeklyOff.join(','),
    holidays: await all('SELECT * FROM holidays ORDER BY date') });
});
r.put('/calendar', requireRole(), async (req, res) => {
  for (const k of ['work_start_hour', 'work_end_hour', 'weekly_off']) if (k in (req.body || {})) await setSetting(k, req.body[k]);
  res.json({ ok: true });
});
r.post('/holidays', requireRole(), async (req, res) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.body?.date || '')) throw httpError(400, 'Date is required');
  await run('INSERT INTO holidays(date, name) VALUES(?,?) ON CONFLICT(date) DO UPDATE SET name=excluded.name', req.body.date, req.body.name || 'Holiday');
  res.json({ ok: true });
});
r.delete('/holidays/:date', requireRole(), async (req, res) => { await run('DELETE FROM holidays WHERE date=?', req.params.date); res.json({ ok: true }); });

// ---- step doer / TAT overrides ----
r.put('/steps/:code', requireRole(), async (req, res) => {
  const b = req.body || {};
  await run(`INSERT INTO step_settings(code, doer_role, doer_user_id, tat_days, tat_hours) VALUES(?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET doer_role=excluded.doer_role, doer_user_id=excluded.doer_user_id, tat_days=excluded.tat_days, tat_hours=excluded.tat_hours`,
  req.params.code, b.doer_role || null, b.doer_user_id || null, b.tat_days === '' ? null : b.tat_days ?? null, b.tat_hours === '' ? null : b.tat_hours ?? null);
  res.json({ ok: true });
});

// ---- backup key (shown to admins once to paste into the Google Apps Script) ----
r.get('/backup/key', requireRole(), async (req, res) => {
  let key = await setting('backup_key');
  if (!key || req.query.rotate === '1') { key = crypto.randomBytes(24).toString('base64url'); await setSetting('backup_key', key); }
  res.json({ key, emails: config.backup.emails, hour: config.backup.hour });
});

export default r;
