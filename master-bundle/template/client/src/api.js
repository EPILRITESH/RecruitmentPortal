// Small fetch wrapper + formatting helpers shared by every screen.
const TOKEN_KEY = 'epil_portal_token';
const USER_KEY = 'epil_portal_user';

export const auth = {
  get token() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  get user() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; } },
  set(token, user) { try { if (token) localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); } catch { /* ignore */ } },
};

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`;
  let payload;
  if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  if (res.status === 401 && !path.startsWith('/auth')) {
    auth.clear();
    window.location.href = '/login';
    throw new Error('Session expired');
  }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw Object.assign(new Error(data?.error || `Error ${res.status}`), { status: res.status });
  return data;
}

export function fmtDate(s, withTime = true) {
  if (!s) return '—';
  const d = new Date(String(s).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return s;
  const long = withTime && String(s).length > 10 && String(s).slice(11, 16) !== '00:00';
  return d.toLocaleString('en-IN', long ? { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', year: '2-digit' });
}

export const inr = (n) => (n == null || n === '' ? '—' : `₹${Number(n).toLocaleString('en-IN')}`);
