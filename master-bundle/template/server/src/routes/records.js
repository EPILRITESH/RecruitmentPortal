// Generic records API for every process in project.config.js + step updates + Looker tasks + sheet import.
import { Router } from 'express';
import { all, get, run, httpError } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { process_, parseRecord, createRecord, updateRecord, completeStep, attachFlow, stepsOf, flowOf, listTasks, importRows } from '../fms.js';

const r = Router();
r.use(requireAuth);

// Looker: waiting steps
r.get('/tasks', async (req, res) => res.json(await listTasks({ user: req.user, ...req.query })));
r.get('/tasks/summary', async (req, res) => {
  const t = await listTasks({ user: req.user, scope: 'mine', when: 'due' });
  res.json({ due: t.length, overdue: t.filter((x) => x.overdue_hours > 0).length });
});

r.post('/steps/:id/complete', async (req, res) => {
  await completeStep(Number(req.params.id), req.body || {}, req.user);
  res.json({ ok: true });
});

// list (with the FMS sheet flow when ?flow=1)
r.get('/records/:process', async (req, res) => {
  const proc = process_(req.params.process);
  const { status = 'all', q, parent, limit = 500 } = req.query;
  const where = ['process=?']; const p = [proc.key];
  if (status === 'open') where.push(`status='Open'`);
  if (status === 'closed') where.push(`status<>'Open'`);
  if (parent) { where.push('parent_id=?'); p.push(Number(parent)); }
  if (q) { where.push(`(code LIKE ? OR title LIKE ? OR fields LIKE ?)`); p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const rows = (await all(`SELECT * FROM records WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`, ...p, Math.min(Number(limit) || 500, 2000))).map(parseRecord);
  // show linked records by code + title
  const links = proc.fields.filter((f) => f.type === 'record');
  if (links.length && rows.length) {
    const ids = [...new Set(rows.flatMap((x) => links.map((f) => x.fields[f.key]).filter(Boolean)))];
    const map = Object.fromEntries((await all('SELECT id, code, title FROM records WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids))).map((x) => [x.id, x]));
    for (const x of rows) x.links = Object.fromEntries(links.map((f) => [f.key, map[x.fields[f.key]] || null]));
  }
  if (req.query.flow === '1') await attachFlow(proc.key, rows);
  res.json(rows);
});

r.get('/records/:process/:id', async (req, res) => {
  const proc = process_(req.params.process);
  const rec = parseRecord(await get('SELECT * FROM records WHERE id=? AND process=?', req.params.id, proc.key));
  if (!rec) throw httpError(404, 'Record not found');
  const steps = await stepsOf(proc.key);
  const insts = await all('SELECT si.*, u.name AS done_by_name FROM step_instances si LEFT JOIN users u ON u.id=si.done_by WHERE record_id=?', rec.id);
  const flow = flowOf(steps, insts);
  rec.steps = steps.map((s, i) => ({ ...s, flow: flow[i], instance: insts.find((x) => x.step_code === s.code) || null }));
  rec.parent = rec.parent_id ? await get('SELECT id, process, code, title FROM records WHERE id=?', rec.parent_id) : null;
  const linkIds = proc.fields.filter((f) => f.type === 'record' && rec.fields[f.key]);
  rec.links = {};
  for (const f of linkIds) rec.links[f.key] = await get('SELECT id, code, title FROM records WHERE id=?', rec.fields[f.key]);
  rec.children = await all('SELECT id, process, code, title, status, stage FROM records WHERE parent_id=? ORDER BY id', rec.id);
  rec.activity = await all('SELECT a.*, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id=a.user_id WHERE record_id=? ORDER BY a.id DESC LIMIT 100', rec.id);
  res.json(rec);
});

r.post('/records/:process', async (req, res) => res.json({ id: await createRecord(req.params.process, req.body || {}, req.user) }));
r.put('/records/:process/:id', async (req, res) => { await updateRecord(req.params.process, Number(req.params.id), req.body || {}, req.user); res.json({ ok: true }); });

r.delete('/records/:process/:id', requireRole(), async (req, res) => {
  const id = Number(req.params.id);
  if ((await get('SELECT COUNT(*) n FROM records WHERE parent_id=?', id)).n) throw httpError(400, 'This record has linked records – delete those first');
  await run('DELETE FROM step_instances WHERE record_id=?', id);
  await run('DELETE FROM activity WHERE record_id=?', id);
  await run('DELETE FROM records WHERE id=? AND process=?', id, req.params.process);
  res.json({ ok: true });
});

// Sheet migration: rows = [{ fields: {...}, code?, status?, steps?: { S01: { planned_at, actual_at, result } } }]
r.post('/import/:process', requireRole(), async (req, res) => {
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || !rows.length) throw httpError(400, 'Send rows: [...]');
  res.json(await importRows(req.params.process, rows.slice(0, 2000), req.user));
});

export default r;
