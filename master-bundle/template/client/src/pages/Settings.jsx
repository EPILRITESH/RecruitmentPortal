// Admin settings: users, drop-down masters, working calendar + holidays, step doer/TAT, backup key.
import { useState } from 'react';
import { Plus, Trash2, KeyRound, RefreshCw } from 'lucide-react';
import { useApi, PageHeader, Tabs, Card, Button, Field, Select, Modal, ErrorBox, Badge, Spinner, toast } from '../components/ui';
import { useConfig } from '../config';
import { api } from '../api';

function Users() {
  const { roles } = useConfig();
  const { data, reload } = useApi('/users');
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const save = async () => {
    setError(null);
    try {
      if (form.id) await api(`/users/${form.id}`, { method: 'PUT', body: form });
      else await api('/users', { method: 'POST', body: form });
      toast('User saved'); setForm(null); reload();
    } catch (e) { setError(e.message); }
  };
  const inp = (k, label, type = 'text') => <Field label={label}><input className="input" type={type} value={form[k] || ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></Field>;
  return (
    <Card title="Users" actions={<Button size="sm" icon={Plus} onClick={() => setForm({ role: Object.keys(roles)[1] || 'admin' })}>Add user</Button>} bodyClass="overflow-x-auto">
      <table className="w-full">
        <thead><tr>{['Name', 'Login', 'Mobile', 'Role', 'Status', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{(data || []).map((u) => (
          <tr key={u.id}>
            <td className="td">{u.name}</td><td className="td">{u.login}</td><td className="td">{u.phone}</td><td className="td">{roles[u.role] || u.role}</td>
            <td className="td">{u.active ? <Badge color="green">Active</Badge> : <Badge>Inactive</Badge>}</td>
            <td className="td text-right"><Button size="sm" variant="ghost" onClick={() => setForm({ ...u, password: '' })}>Edit</Button></td>
          </tr>))}</tbody>
      </table>
      {form && (
        <Modal open title={form.id ? `Edit ${form.name}` : 'Add user'} onClose={() => setForm(null)} footer={<Button onClick={save}>Save</Button>}>
          <div className="grid gap-3 sm:grid-cols-2">
            {inp('name', 'Name')}{form.id ? <Field label="Login"><input className="input" disabled value={form.login} /></Field> : inp('login', 'Login ID')}
            {inp('phone', 'Mobile')}{inp('email', 'Email', 'email')}
            <Field label="Role"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} options={Object.entries(roles).map(([value, label]) => ({ value, label }))} /></Field>
            {form.id && <Field label="Status"><Select value={String(form.active)} onChange={(e) => setForm({ ...form, active: Number(e.target.value) })} options={[{ value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }]} /></Field>}
            {inp('password', form.id ? 'New temporary password (optional)' : 'Temporary password', 'password')}
          </div>
          <p className="mt-2 text-xs text-slate-500">The user must change a temporary password at first login. 8+ characters, letters and numbers.</p>
          <div className="mt-3"><ErrorBox error={error} /></div>
        </Modal>
      )}
    </Card>
  );
}

function Masters() {
  const { masters } = useConfig();
  const { data, reload } = useApi('/masters');
  const [add, setAdd] = useState({});
  const save = async (type) => {
    try { await api('/masters', { method: 'POST', body: { type, name: add[type] } }); setAdd({ ...add, [type]: '' }); reload(); } catch (e) { toast(e.message, 'error'); }
  };
  const del = async (m) => { await api(`/masters/${m.id}`, { method: 'DELETE' }); reload(); };
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {masters.map((m) => (
        <Card key={m.type} title={m.label}>
          <div className="mb-3 flex gap-2">
            <input className="input" placeholder="Add new…" value={add[m.type] || ''} onChange={(e) => setAdd({ ...add, [m.type]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save(m.type)} />
            <Button size="sm" icon={Plus} onClick={() => save(m.type)} />
          </div>
          {(data || []).filter((x) => x.type === m.type).map((x) => (
            <div key={x.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm last:border-0">{x.name}
              <button className="text-slate-300 hover:text-rose-600" onClick={() => del(x)}><Trash2 className="h-4 w-4" /></button></div>
          ))}
        </Card>
      ))}
    </div>
  );
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function CalendarTab() {
  const { data, reload } = useApi('/calendar');
  const [h, setH] = useState({ date: '', name: '' });
  if (!data) return <Spinner />;
  const off = String(data.weekly_off).split(',').filter(Boolean).map(Number);
  const put = async (body) => { await api('/calendar', { method: 'PUT', body }); toast('Saved'); reload(); };
  const addH = async () => { try { await api('/holidays', { method: 'POST', body: h }); setH({ date: '', name: '' }); reload(); } catch (e) { toast(e.message, 'error'); } };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Working hours & weekly off (used for every planned date)">
        <div className="mb-4 grid grid-cols-2 gap-3">
          <Field label="Work starts (hour)"><input className="input" type="number" defaultValue={data.work_start_hour} onBlur={(e) => put({ work_start_hour: Number(e.target.value) })} /></Field>
          <Field label="Work ends (hour)"><input className="input" type="number" defaultValue={data.work_end_hour} onBlur={(e) => put({ work_end_hour: Number(e.target.value) })} /></Field>
        </div>
        <div className="label">Weekly off</div>
        <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => (
          <button key={d} onClick={() => put({ weekly_off: (off.includes(i) ? off.filter((x) => x !== i) : [...off, i]).join(',') })}
            className={`rounded-lg border px-3 py-1.5 text-sm ${off.includes(i) ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-600'}`}>{d}</button>))}</div>
      </Card>
      <Card title="Holidays">
        <div className="mb-3 flex gap-2">
          <input className="input" type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} />
          <input className="input" placeholder="Name" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} />
          <Button size="sm" icon={Plus} onClick={addH} />
        </div>
        {data.holidays.map((x) => (
          <div key={x.date} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm last:border-0">{x.date} · {x.name}
            <button className="text-slate-300 hover:text-rose-600" onClick={async () => { await api(`/holidays/${x.date}`, { method: 'DELETE' }); reload(); }}><Trash2 className="h-4 w-4" /></button></div>
        ))}
      </Card>
    </div>
  );
}

function Steps() {
  const { processes, roles, reload } = useConfig();
  const { data: users } = useApi('/users');
  const save = async (s, patch) => {
    const tat = s.tat || {};
    const body = { doer_role: s.doer, doer_user_id: s.doer_user_id || null, tat_days: tat.days ?? '', tat_hours: tat.hours ?? '', ...patch };
    await api(`/steps/${s.code}`, { method: 'PUT', body }); toast(`Step ${s.no} saved`); reload();
  };
  return processes.map((p) => (
    <Card key={p.key} title={p.label} className="mb-4" bodyClass="overflow-x-auto">
      <table className="w-full">
        <thead><tr>{['Step', 'Doer role', 'Doer person (optional)', 'TAT days', 'TAT hours'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{p.steps.map((s) => (
          <tr key={s.code}>
            <td className="td">{s.no}. {s.name}</td>
            <td className="td"><Select value={s.doer} onChange={(e) => save(s, { doer_role: e.target.value })} options={Object.entries(roles).map(([value, label]) => ({ value, label }))} /></td>
            <td className="td"><Select value={s.doer_user_id || ''} placeholder="Anyone with the role" onChange={(e) => save(s, { doer_user_id: e.target.value ? Number(e.target.value) : null })}
              options={(users || []).filter((u) => u.active).map((u) => ({ value: u.id, label: u.name }))} /></td>
            <td className="td"><input className="input !w-20" type="number" defaultValue={s.tat?.days ?? ''} onBlur={(e) => save(s, { tat_days: e.target.value })} /></td>
            <td className="td"><input className="input !w-20" type="number" defaultValue={s.tat?.hours ?? ''} onBlur={(e) => save(s, { tat_hours: e.target.value })} /></td>
          </tr>))}</tbody>
      </table>
    </Card>
  ));
}

function Backup() {
  const [k, setK] = useState(null);
  const load = async (rotate) => {
    if (rotate && !window.confirm('Make a new key? The old key stops working – paste the new one into the Apps Script.')) return;
    setK(await api(`/backup/key${rotate ? '?rotate=1' : ''}`));
  };
  return (
    <Card title="Daily Google Sheet backup">
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Create a Google Sheet → Extensions → Apps Script → paste <code>backup/google-apps-script.gs</code>.</li>
        <li>Fill PORTAL_URL and BACKUP_KEY (below), then run <b>setup</b> once and allow access.</li>
        <li>Every day at the set hour the sheet is refreshed, a dated .xlsx copy is kept for 60 days and an email is sent.</li>
      </ol>
      {!k ? <Button icon={KeyRound} onClick={() => load(false)}>Show backup key</Button> : (
        <div className="space-y-2 text-sm">
          <div><span className="label">Backup key (keep private)</span><code className="block break-all rounded bg-slate-100 p-2">{k.key}</code></div>
          <div className="text-slate-500">Emails: {k.emails.join(', ')} · daily at {k.hour}:00</div>
          <Button variant="secondary" icon={RefreshCw} onClick={() => load(true)}>Make a new key</Button>
        </div>
      )}
    </Card>
  );
}

export default function Settings() {
  const [tab, setTab] = useState('users');
  const T = { users: Users, masters: Masters, calendar: CalendarTab, steps: Steps, backup: Backup }[tab];
  return (
    <>
      <PageHeader title="Settings" />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'users', label: 'Users' }, { value: 'masters', label: 'Drop-down lists' }, { value: 'calendar', label: 'Calendar & holidays' }, { value: 'steps', label: 'Step doer & TAT' }, { value: 'backup', label: 'Backup' }]} /></div>
      <T />
    </>
  );
}
