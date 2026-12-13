import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, auth } from '../api';
import { useConfig } from '../config';
import { Button, Field, ErrorBox } from '../components/ui';

export default function Login() {
  const { app } = useConfig();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const nav = useNavigate();
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api('/auth/login', { method: 'POST', body: { login, password } });
      auth.set(r.token, r.user);
      nav('/');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-full place-items-center bg-gradient-to-br from-side to-indigo-800 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          {app.logo ? <img src={app.logo} alt="" className="h-11 w-11 object-contain" />
            : <div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-600 text-lg font-bold text-white">{app.short}</div>}
          <div>
            <div className="font-semibold text-slate-900">{app.name}</div>
            <div className="text-xs text-slate-500">{app.company} · {app.subtitle}</div>
          </div>
        </div>
        <Field label="Login ID or mobile" className="mb-3"><input className="input" autoFocus value={login} onChange={(e) => setLogin(e.target.value)} /></Field>
        <Field label="Password" className="mb-4"><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <ErrorBox error={error} />
        <Button type="submit" loading={busy} className="mt-3 w-full">Login</Button>
      </form>
    </div>
  );
}
