// Portal Payment – job-portal spend (replaces the "Hiring Portals Payments" Google Form + sheet)
import { Router } from 'express';
import { all, get, run, now, logActivity } from '../db.js';
import { requireAuth } from '../auth.js';
import { httpError } from '../workflow.js';
import { saveUpload } from '../storage.js';
import { upload } from './recruit.js';

const r = Router();
r.use(requireAuth);

export const PAYMENT_PLATFORMS = ['WORK INDIA', 'LINKEDIN', 'APNA JOB'];

r.get('/portal-payments', async (req, res) => {
  const { platform, q, from, to } = req.query;
  const rows = await all(`SELECT p.*, u.name AS created_by_name FROM portal_payments p LEFT JOIN users u ON u.id=p.created_by
    WHERE (? IS NULL OR p.platform=?) AND (? IS NULL OR p.post_name LIKE ? OR p.candidate_name LIKE ?)
      AND (? IS NULL OR p.posted_date >= ?) AND (? IS NULL OR p.posted_date <= ?)
    ORDER BY COALESCE(p.posted_date, p.created_at) DESC, p.id DESC`,
  platform || null, platform || null, q ? `%${q}%` : null, `%${q}%`, `%${q}%`, from || null, from || null, to || null, to || null);
  const platforms = [...new Set([...PAYMENT_PLATFORMS, ...(await all('SELECT DISTINCT platform FROM portal_payments')).map((x) => x.platform)])];
  res.json({ rows, platforms });
});

// Portal Payment (job-portal spend) and Placement Payment (agency / platform payment per placed candidate) share one CRUD.
const KINDS = {
  'portal-payments': { table: 'portal_payments', label: 'Portal payment', need: ['post_name', 'platform', 'posted_date', 'closed_date', 'amount', 'invoice'] },
  'placement-payments': { table: 'placement_payments', label: 'Placement payment', need: ['post_name', 'platform', 'candidate_name'] },
};
const LABEL = { post_name: 'Post Name', platform: 'Platform', candidate_name: 'Candidate Name', posted_date: 'Posted Date', closed_date: 'Closed Date', amount: 'Payment', invoice: 'Invoice' };

function clean(b, need, hasFile) {
  const s = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
  const amt = String(b.amount ?? '').replace(/[^\d.]/g, '');
  const out = {
    post_name: s(b.post_name), candidate_name: s(b.candidate_name), platform: s(b.platform)?.toUpperCase(),
    posted_date: s(b.posted_date), closed_date: s(b.closed_date), amount: amt ? Number(amt) : null, invoice: s(b.invoice),
  };
  const miss = need.filter((k) => (k === 'amount' ? !(out.amount > 0) : k === 'invoice' ? !out.invoice && !hasFile : !out[k])).map((k) => LABEL[k]);
  if (miss.length) throw httpError(400, `Required: ${miss.join(', ')}${miss.includes('Invoice') ? ' (upload the file or paste the link)' : ''}`);
  if (out.posted_date && out.closed_date && out.closed_date < out.posted_date) throw httpError(400, 'Closed Date cannot be before Posted Date');
  return out;
}

for (const [path, { table, label, need }] of Object.entries(KINDS)) {
  if (path === 'placement-payments') {
    r.get('/placement-payments', async (req, res) => {
      const { platform, q } = req.query;
      const rows = await all(`SELECT p.*, u.name AS created_by_name FROM placement_payments p LEFT JOIN users u ON u.id=p.created_by
        WHERE (? IS NULL OR p.platform=?) AND (? IS NULL OR p.post_name LIKE ? OR p.candidate_name LIKE ?)
        ORDER BY COALESCE(p.closed_date, p.posted_date, p.created_at) DESC, p.id DESC`,
      platform || null, platform || null, q ? `%${q}%` : null, `%${q}%`, `%${q}%`);
      const sources = (await all(`SELECT name FROM masters WHERE type='source' ORDER BY name`)).map((x) => x.name);
      const platforms = [...new Set([...(await all('SELECT DISTINCT platform FROM placement_payments')).map((x) => x.platform), ...sources])].filter(Boolean);
      res.json({ rows, platforms });
    });
  }

  r.post(`/${path}`, upload.single('invoice_file'), async (req, res) => {
    const file = await saveUpload(req.file);
    const p = clean(req.body || {}, need, !!file);
    const x = await run(`INSERT INTO ${table}(platform, post_name, candidate_name, posted_date, closed_date, amount, invoice, invoice_file, created_by, created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`, p.platform, p.post_name, p.candidate_name, p.posted_date, p.closed_date, (table === 'placement_payments' ? p.amount : p.amount ?? 0), p.invoice, file, req.user?.id ?? null, now());
    await logActivity(table.slice(0, -1), x.lastInsertRowid, `${label} added: ${p.platform}${p.amount ? ` ₹${p.amount}` : ''}`, p.post_name, req.user?.id);
    res.json(await get(`SELECT * FROM ${table} WHERE id=?`, x.lastInsertRowid));
  });

  r.put(`/${path}/:id`, upload.single('invoice_file'), async (req, res) => {
    const old = await get(`SELECT * FROM ${table} WHERE id=?`, req.params.id);
    if (!old) throw httpError(404, 'Payment not found');
    const file = (await saveUpload(req.file)) || old.invoice_file;
    const p = clean(req.body || {}, need, !!file);
    await run(`UPDATE ${table} SET platform=?, post_name=?, candidate_name=?, posted_date=?, closed_date=?, amount=?, invoice=?, invoice_file=? WHERE id=?`,
      p.platform, p.post_name, p.candidate_name, p.posted_date, p.closed_date, (table === 'placement_payments' ? p.amount : p.amount ?? 0), p.invoice, file, old.id);
    await logActivity(table.slice(0, -1), old.id, `${label} edited: ${p.platform}${p.amount ? ` ₹${p.amount}` : ''}`, p.post_name, req.user?.id);
    res.json({ ok: true });
  });

  r.delete(`/${path}/:id`, async (req, res) => {
    const old = await get(`SELECT * FROM ${table} WHERE id=?`, req.params.id);
    if (!old) throw httpError(404, 'Payment not found');
    if (req.user?.role !== 'admin') throw httpError(403, 'Only admin can delete a payment');
    await run(`DELETE FROM ${table} WHERE id=?`, old.id);
    await logActivity(table.slice(0, -1), old.id, `${label} deleted: ${old.platform}${old.amount ? ` ₹${old.amount}` : ''}`, old.post_name, req.user?.id);
    res.json({ ok: true });
  });
}

export default r;
