// Daily Google Sheet backup: the Apps Script in the backup sheet calls this at 7 PM with the backup key
// (settings.backup_key, header X-Backup-Key) and writes every table to its own tab.
// Passwords, API keys / tokens and uploaded file bytes are never exported.
import { Router } from 'express';
import { all, setting } from '../db.js';

const r = Router();
const SECRET = /pass|token|secret|api_key|backup_key/i;
const MAX = 45000; // Google Sheets allows 50,000 characters per cell

const SKIP_COLS = { users: ['password_hash'], files: ['data'] };

r.get('/backup/export', async (req, res) => {
  const key = await setting('backup_key', '');
  if (!key || (req.headers['x-backup-key'] || req.query.key) !== key) return res.status(401).json({ error: 'Invalid backup key' });
  const names = (await all(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'd1_%' ORDER BY name`)).map((x) => x.name);
  const tables = {};
  for (const t of names) {
    const cols = (await all(`SELECT name FROM pragma_table_info('${t}')`)).map((x) => x.name).filter((c) => !(SKIP_COLS[t] || []).includes(c));
    const rows = await all(`SELECT ${cols.map((c) => `"${c}"`).join(',')} FROM "${t}"`);
    tables[t] = {
      columns: cols,
      rows: rows.map((row) => cols.map((c) => {
        let v = row[c];
        if (t === 'settings' && c === 'value' && SECRET.test(row.key)) v = v ? '***' : '';
        if (v == null) return '';
        if (typeof v === 'string' && v.length > MAX) v = `${v.slice(0, MAX)}… [cut]`;
        return v;
      })),
    };
  }
  res.json({ generated_at: new Date().toISOString(), tables });
});

export default r;
