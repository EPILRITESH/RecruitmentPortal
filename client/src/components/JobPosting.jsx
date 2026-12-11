import { useState } from 'react';
import { Save, X } from 'lucide-react';
import { api, fmtDate } from '../api';
import { useApi, Card, Button, Badge, ErrorBox, toast } from './ui';

// Job posting = tracking only. The recruiter posts the job on the platform themselves,
// then ticks the platform here and saves. Nothing is posted from the portal.
export default function JobPosting({ requirement, onChange }) {
  const { data, reload } = useApi(`/requirements/${requirement.id}/posts`, [requirement.id]);
  const [sel, setSel] = useState([]);
  const [other, setOther] = useState('');
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  if (!data) return null;

  const posted = data.posts.filter((p) => p.status === 'Posted');
  const postOf = (name) => posted.find((p) => p.platform === name);
  const extra = posted.filter((p) => !data.platforms.some((x) => x.name === p.platform)); // "other" platforms saved earlier
  const toggle = (n) => setSel((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  const picks = [...sel, ...(other.trim() ? [other.trim()] : [])];

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api(`/requirements/${requirement.id}/posts/mark`, { method: 'POST', body: { platforms: picks, remark } });
      toast(r.saved.length ? `Saved: posted on ${r.saved.join(', ')}` : 'Already marked');
      setSel([]); setOther(''); setRemark(''); reload(); onChange?.();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const unmark = async (p) => {
    if (!window.confirm(`Remove "${p.platform}" from posted platforms?`)) return;
    await api(`/job-posts/${p.id}/unmark`, { method: 'POST' });
    toast(`${p.platform} removed`); reload(); onChange?.();
  };

  const row = (name) => {
    const done = postOf(name);
    return (
      <label key={name} className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-sm ${done ? 'border-emerald-200 bg-emerald-50/50' : sel.includes(name) ? 'cursor-pointer border-indigo-400 bg-indigo-50/50' : 'cursor-pointer border-slate-200 hover:border-slate-300'}`}>
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-indigo-600" disabled={!!done} checked={!!done || sel.includes(name)} onChange={() => toggle(name)} />
        <div className="min-w-0 flex-1">
          <div className="font-medium text-slate-800">{name}</div>
          {done && <div className="text-xs text-emerald-700">Posted {fmtDate(done.posted_at)}{done.posted_by_name ? ` · by ${done.posted_by_name}` : ''}</div>}
        </div>
        {done && <button type="button" title="Remove (ticked by mistake)" onClick={(e) => { e.preventDefault(); unmark(done); }} className="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"><X className="h-3.5 w-3.5" /></button>}
      </label>
    );
  };

  return (
    <Card title="Job posting" actions={<Badge color={posted.length ? 'green' : 'slate'}>{posted.length} platform{posted.length === 1 ? '' : 's'} posted</Badge>}>
      <p className="mb-3 text-xs text-slate-500">Post the job on the platform yourself, then tick it here and click Save. The portal only records where the job is posted (date + who) – nothing is posted from here. Saving also completes Step 2 (Job posted).</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {data.platforms.map((p) => row(p.name))}
        {extra.map((p) => row(p.platform))}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <input className="input" placeholder="Other platform (optional)" value={other} onChange={(e) => setOther(e.target.value)} />
        <input className="input" placeholder="Remark (optional)" value={remark} onChange={(e) => setRemark(e.target.value)} />
      </div>
      <ErrorBox error={err} />
      <div className="mt-3">
        <Button icon={Save} onClick={save} loading={busy} disabled={!picks.length}>Save{picks.length ? ` (${picks.length})` : ''}</Button>
      </div>
      {posted.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <div className="mb-1.5 text-xs font-semibold uppercase text-slate-500">Posting history</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400"><th className="py-1 font-medium">Platform</th><th className="py-1 font-medium">Posted on</th><th className="py-1 font-medium">By</th></tr></thead>
            <tbody>{[...posted].sort((a, b) => (b.posted_at || '').localeCompare(a.posted_at || '')).map((p) => (
              <tr key={p.id} className="border-t border-slate-100"><td className="py-1.5 font-medium">{p.platform}</td><td className="py-1.5">{fmtDate(p.posted_at)}</td><td className="py-1.5 text-slate-500">{p.posted_by_name || '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
