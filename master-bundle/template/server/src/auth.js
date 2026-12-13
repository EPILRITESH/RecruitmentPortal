// Login (mobile number or email + password), JWT sessions, role checks, lock-out after repeated wrong passwords.
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { get, run, now, setting, setSetting } from './db.js';

let cachedSecret = null;
async function secret() {
  if (globalThis.process?.env?.JWT_SECRET) return globalThis.process.env.JWT_SECRET;
  if (cachedSecret) return cachedSecret;
  let s = await setting('jwt_secret');
  if (!s) { s = crypto.randomBytes(32).toString('hex'); await setSetting('jwt_secret', s); }
  cachedSecret = s;
  return s;
}

// PBKDF2-SHA256 with native crypto (fast enough for the Workers CPU limit)
const ITER = 10000;
export function hashPassword(p) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `pbkdf2$${ITER}$${salt}$${crypto.pbkdf2Sync(String(p), salt, ITER, 32, 'sha256').toString('hex')}`;
}
export function checkPassword(p, stored) {
  const [kind, iter, salt, hash] = String(stored || '').split('$');
  if (kind !== 'pbkdf2') return false;
  const h = crypto.pbkdf2Sync(String(p), salt, Number(iter), 32, 'sha256').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(hash, 'hex'));
}
export const strongEnough = (p) => String(p || '').length >= 8 && /\d/.test(p) && /[a-z]/i.test(p);

export async function login(loginId, password) {
  const id = String(loginId || '').trim().toLowerCase();
  const digits = id.replace(/\D/g, '');
  const u = await get('SELECT * FROM users WHERE (lower(login)=? OR (length(?)>=10 AND login=?)) AND active=1', id, digits, digits.slice(-10));
  const fail = Object.assign(new Error('Wrong login or password'), { status: 401 });
  if (!u) throw fail;
  if (u.locked_until && u.locked_until > now()) throw Object.assign(new Error('Too many wrong passwords – try again in 15 minutes'), { status: 429 });
  if (!checkPassword(password, u.password_hash)) {
    const n = u.failed_logins + 1;
    const lock = n >= 5 ? new Date(Date.now() + (330 + 15) * 60000).toISOString().replace('T', ' ').slice(0, 19) : null;
    await run('UPDATE users SET failed_logins=?, locked_until=? WHERE id=?', lock ? 0 : n, lock, u.id);
    throw fail;
  }
  await run('UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=?', u.id);
  const token = jwt.sign({ id: u.id, role: u.role }, await secret(), { expiresIn: '7d' });
  return { token, user: publicUser(u) };
}
export const publicUser = (u) => ({ id: u.id, name: u.name, login: u.login, email: u.email, phone: u.phone, role: u.role, must_change_password: !!u.must_change_password });

export async function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : req.query.token;
  if (!token) return res.status(401).json({ error: 'Login required' });
  let p;
  try { p = jwt.verify(token, await secret()); } catch { return res.status(401).json({ error: 'Session expired, please login again' }); }
  try {
    const u = await get('SELECT * FROM users WHERE id=? AND active=1', p.id);
    if (!u) return res.status(401).json({ error: 'User disabled' });
    req.user = publicUser(u);
    next();
  } catch (e) { next(e); }
}

export const requireRole = (...roles) => (req, res, next) =>
  req.user && (req.user.role === 'admin' || roles.includes(req.user.role)) ? next() : res.status(403).json({ error: 'Not allowed for your role' });
