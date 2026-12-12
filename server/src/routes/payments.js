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

function clean(b) {
  const s = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
  const out = {
    post_name: s(b.post_name), candidate_name: s(b.candidate_name), platform: s(b.platform)?.toUpperCase(),
    posted_date: s(b.posted_date), closed_date: s(b.closed_date), amount: Number(String(b.amount ?? '').replace(/[^\d.]/g, '')), invoice: s(b.invoice),
  };
  const miss = [['post_name', 'Post Name'], ['platform', 'Platform'], ['posted_date', 'Posted Date'], ['closed_date', 'Closed Date']].filter(([k]) => !out[k]).map(([, l]) => l);
  if (!(out.amount > 0)) miss.push('Payment');
  if (miss.length) throw httpError(400, `Required: ${miss.join(', ')}`);
  if (out.closed_date < out.posted_date) throw httpError(400, 'Closed Date cannot be before Posted Date');
  return out;
}

r.post('/portal-payments', upload.single('invoice_file'), async (req, res) => {
  const p = clean(req.body || {});
  const file = await saveUpload(req.file);
  if (!file && !p.invoice) throw httpError(400, 'Required: Invoice (upload the file or paste the link)');
  const x = await run(`INSERT INTO portal_payments(platform, post_name, candidate_name, posted_date, closed_date, amount, invoice, invoice_file, created_by, created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`, p.platform, p.post_name, p.candidate_name, p.posted_date, p.closed_date, p.amount, p.invoice, file, req.user?.id ?? null, now());
  await logActivity('portal_payment', x.lastInsertRowid, `Portal payment added: ${p.platform} ₹${p.amount}`, p.post_name, req.user?.id);
  res.json(await get('SELECT * FROM portal_payments WHERE id=?', x.lastInsertRowid));
});

r.put('/portal-payments/:id', upload.single('invoice_file'), async (req, res) => {
  const old = await get('SELECT * FROM portal_payments WHERE id=?', req.params.id);
  if (!old) throw httpError(404, 'Payment not found');
  const p = clean(req.body || {});
  const file = (await saveUpload(req.file)) || old.invoice_file;
  if (!file && !p.invoice) throw httpError(400, 'Required: Invoice (upload the file or paste the link)');
  await run(`UPDATE portal_payments SET platform=?, post_name=?, candidate_name=?, posted_date=?, closed_date=?, amount=?, invoice=?, invoice_file=? WHERE id=?`,
    p.platform, p.post_name, p.candidate_name, p.posted_date, p.closed_date, p.amount, p.invoice, file, old.id);
  await logActivity('portal_payment', old.id, `Portal payment edited: ${p.platform} ₹${p.amount}`, p.post_name, req.user?.id);
  res.json({ ok: true });
});

r.delete('/portal-payments/:id', async (req, res) => {
  const old = await get('SELECT * FROM portal_payments WHERE id=?', req.params.id);
  if (!old) throw httpError(404, 'Payment not found');
  if (req.user?.role !== 'admin') throw httpError(403, 'Only admin can delete a payment');
  await run('DELETE FROM portal_payments WHERE id=?', old.id);
  await logActivity('portal_payment', old.id, `Portal payment deleted: ${old.platform} ₹${old.amount}`, old.post_name, req.user?.id);
  res.json({ ok: true });
});

export default r;
