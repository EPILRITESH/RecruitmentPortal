// Express app shared by both runtimes: Cloudflare Workers (worker.js) and Node.js (index.js).
import express from 'express';
import config from '../project.config.js';
import { get, run, now } from './db.js';
import { requireAuth, hashPassword } from './auth.js';
import { readUpload } from './storage.js';
import coreRoutes from './routes/core.js';
import recordRoutes from './routes/records.js';
import reportRoutes from './routes/reports.js';
import backupRoutes from './routes/backup.js';

let ready = null;
/** First start: default admin + masters list. Runs once per process / Worker isolate. */
export function ensureReady() {
  ready ||= (async () => {
    if (!(await get('SELECT id FROM users LIMIT 1'))) {
      // change this password at first login (the app forces it)
      await run('INSERT INTO users(name, login, role, password_hash, must_change_password, created_at) VALUES(?,?,?,?,1,?)',
        'Admin', 'admin', 'admin', hashPassword(globalThis.process?.env?.ADMIN_PASSWORD || 'admin@123'), now());
    }
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });
  app.use(async (req, res, next) => { try { await ensureReady(); next(); } catch (e) { next(e); } });

  app.get('/api/health', (req, res) => res.json({ ok: true, app: config.app.name }));
  app.use('/api', backupRoutes); // own key check, before login-protected routes
  app.get('/api/files/:name', requireAuth, async (req, res) => {
    const f = await readUpload(req.params.name);
    if (!f) return res.status(404).json({ error: 'File not found' });
    res.setHeader('Content-Type', f.type);
    res.send(f.body);
  });
  app.use('/api', coreRoutes);
  app.use('/api', recordRoutes);
  app.use('/api', reportRoutes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  return app;
}

export function errorHandler(app) {
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong – please try again' : err.message });
  });
}
