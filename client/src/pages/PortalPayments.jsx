import { useState } from 'react';
import { Plus, Search, Pencil, Trash2, FileText, ExternalLink } from 'lucide-react';
import { api, fmtDate, inr, fileUrl, auth } from '../api';
import { useApi, Spinner, Empty, Button, PageHeader, Select, Modal, Field, ErrorBox, toast, Badge } from '../components/ui';

// Portal Payment – replaces the "Hiring Portals Payments" Google Form and the Portal Payment sheet.
const EMPTY = { post_name: '', candidate_name: '', platform: '', posted_date: '', closed_date: '', amount: '', invoice: '' };
const monthOf = (d) => (d ? new Date(d).toLocaleString('en-US', { month: 'short' }) + '.' + d.slice(2, 4) : '');

function PaymentForm({ value, platforms, onClose, onSaved }) {
  const [f, setF] = useState({ ...EMPTY, ...value });
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const hasInvoice = file || f.invoice || f.invoice_file;
  const save = async () => {
    setErr(null);
    const miss = [['post_name', 'Post Name'], ['platform', 'Platform'], ['posted_date', 'Posted Date'], ['closed_date', 'Closed Date'], ['amount', 'Payment']].filter(([k]) => !String(f[k] ?? '').trim()).map(([, l]) => l);
    if (!hasInvoice) miss.push('Invoice');
    if (miss.length) return setErr(`Required: ${miss.join(', ')}`);
    const form = new FormData();
    Object.keys(EMPTY).forEach((k) => form.append(k, f[k] ?? ''));
    if (file) form.append('invoice_file', file);
    setSaving(true);
    try {
      await api(f.id ? `/portal-payments/${f.id}` : '/portal-payments', { method: f.id ? 'PUT' : 'POST', form });
      toast(f.id ? 'Payment updated' : 'Payment saved');
      onSaved(); onClose();
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };
  const req = <span className="text-rose-500">*</span>;
  return (
    <Modal open onClose={onClose} title={f.id ? 'Edit portal payment' : 'Add portal payment'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>{f.id ? 'Update' : 'Submit'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={<>Post Name {req}</>} className="sm:col-span-2"><input className="input" value={f.post_name} onChange={set('post_name')} placeholder="e.g. TI26-27/07/23498 or Sales Coordinator" /></Field>
        <Field label="Candidate Name" className="sm:col-span-2"><input className="input" value={f.candidate_name || ''} onChange={set('candidate_name')} /></Field>
        <Field label={<>Platform {req}</>} className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {platforms.map((p) => (
              <label key={p} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${f.platform === p ? 'border-indigo-500 bg-indigo-50 font-medium' : 'border-slate-200'}`}>
                <input type="radio" name="platform" className="accent-indigo-600" checked={f.platform === p} onChange={() => setF({ ...f, platform: p })} />{p}
              </label>
            ))}
          </div>
        </Field>
        <Field label={<>Payment (₹) {req}</>}><input className="input" type="number" min="0" step="0.01" value={f.amount} onChange={set('amount')} /></Field>
        <Field label={<>Posted Date {req}</>}><input className="input" type="date" value={f.posted_date || ''} onChange={set('posted_date')} /></Field>
        <Field label={<>Closed Date {req}</>}><input className="input" type="date" value={f.closed_date || ''} min={f.posted_date || undefined} onChange={set('closed_date')} /></Field>
        <Field label={<>Invoice {req}</>} className="sm:col-span-2" hint="Upload the invoice (PDF / image) or paste its link (Google Drive etc.)">
          <input className="input" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          {f.invoice_file && !file && <div className="mt-1 text-xs text-slate-500">Current file: <a className="link" href={fileUrl(f.invoice_file)} target="_blank" rel="noreferrer">view</a> (choose a new file to replace)</div>}
          <input className="input mt-2" placeholder="or invoice link" value={f.invoice || ''} onChange={set('invoice')} />
        </Field>
      </div>
      <ErrorBox error={err} />
    </Modal>
  );
}

export default function PortalPayments() {
  const [platform, setPlatform] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const { data, loading, reload } = useApi(`/portal-payments?platform=${encodeURIComponent(platform)}&q=${encodeURIComponent(q)}`, [platform, q]);
  const rows = data?.rows || [];
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const byPlatform = Object.entries(rows.reduce((m, r) => ({ ...m, [r.platform]: (m[r.platform] || 0) + r.amount }), {}));
  const isAdmin = auth.user?.role === 'admin';
  const del = async (r) => {
    if (!window.confirm(`Delete payment "${r.post_name}" (${inr(r.amount)})?`)) return;
    await api(`/portal-payments/${r.id}`, { method: 'DELETE' }); toast('Deleted'); reload();
  };
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader title="Portal Payment" subtitle="Payments to hiring portals (Work India, LinkedIn, Apna Job) – replaces the “Hiring Portals Payments” Google Form."
        actions={<Button icon={Plus} onClick={() => setEdit({})}>Add</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-3"><div className="text-xs text-slate-500">Total ({rows.length} payments)</div><div className="text-xl font-semibold tabular-nums">{inr(Math.round(total * 100) / 100)}</div></div>
        {byPlatform.map(([p, a]) => <div key={p} className="card p-3"><div className="text-xs text-slate-500">{p}</div><div className="text-xl font-semibold tabular-nums">{inr(Math.round(a * 100) / 100)}</div></div>)}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-48"><Select value={platform} onChange={(e) => setPlatform(e.target.value)} placeholder="All platforms" options={data?.platforms || []} /></div>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search post name or candidate…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {loading && !data ? <Spinner /> : !rows.length ? <Empty text="No portal payments yet – click Add." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead><tr>
              <th className="th">Timestamp</th><th className="th">Post Name</th><th className="th">Platform</th><th className="th">Posted Date</th><th className="th">Closed Date</th>
              <th className="th text-right">Payment</th><th className="th">Invoice</th><th className="th">Candidate Name</th><th className="th">Month</th><th className="th" />
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDate(r.created_at)}{r.created_by_name ? <div>by {r.created_by_name}</div> : null}</td>
                <td className="td text-sm font-medium text-slate-800">{r.post_name}</td>
                <td className="td text-sm">{r.platform}</td>
                <td className="td whitespace-nowrap text-sm">{fmtDate(r.posted_date, false)}</td>
                <td className="td whitespace-nowrap text-sm">{fmtDate(r.closed_date, false)}{r.closed_date >= today && <Badge color="green" className="ml-1">active</Badge>}</td>
                <td className="td text-right tabular-nums">{inr(r.amount)}</td>
                <td className="td text-sm">
                  {r.invoice_file && <a className="link inline-flex items-center gap-1" href={fileUrl(r.invoice_file)} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />File</a>}
                  {r.invoice_file && r.invoice && ' · '}
                  {r.invoice && (/^https?:\/\//.test(r.invoice) ? <a className="link inline-flex items-center gap-1" href={r.invoice} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" />Link</a> : <span className="text-slate-500">{r.invoice}</span>)}
                </td>
                <td className="td text-sm">{r.candidate_name || '—'}</td>
                <td className="td whitespace-nowrap text-sm text-slate-500">{monthOf(r.posted_date)}</td>
                <td className="td whitespace-nowrap">
                  <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit" onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></button>
                  {isAdmin && <button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Delete" onClick={() => del(r)}><Trash2 className="h-4 w-4" /></button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {edit && <PaymentForm value={edit} platforms={data?.platforms || []} onClose={() => setEdit(null)} onSaved={reload} />}
    </div>
  );
}
