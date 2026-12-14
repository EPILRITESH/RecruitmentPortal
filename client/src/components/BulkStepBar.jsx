// Bulk "mark done" bar for Rescue Board V2: tick one or many waiting steps of the SAME step,
// pick the result once (plus step fields / remark), and every ticked step is completed one by one.
import { useState } from 'react';
import { CheckSquare, X } from 'lucide-react';
import { api } from '../api';
import { Button, Field, toast } from './ui';

const TONE = { red: 'border-rose-500 bg-rose-50 text-rose-700', amber: 'border-amber-500 bg-amber-50 text-amber-800', slate: 'border-slate-500 bg-slate-100 text-slate-700' };

export default function BulkStepBar({ rows, onClear, onDone, onPickStep }) {
  const [result, setResult] = useState('');
  const [remark, setRemark] = useState('');
  const [data, setData] = useState({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState([]);
  if (!rows.length) return null;
  const codes = [...new Set(rows.map((t) => t.step_code))];
  const one = codes.length === 1 ? rows[0] : null;
  const opts = one?.options || [];
  const chosen = opts.find((o) => o.value === result);
  // a result that needs a per-person value (e.g. interview date) can still be given once for all
  const fields = (one?.fields || []).filter((fd) => !fd.requiredFor || fd.requiredFor === result);

  const save = async () => {
    const missing = fields.find((fd) => fd.requiredFor === result && !data[fd.key]);
    if (missing) return toast(`${missing.label} is required`, 'error');
    if (!window.confirm(`Mark ${rows.length} step${rows.length > 1 ? 's' : ''} (Step ${one.no} – ${one.short_name}) as "${chosen.label}"?`)) return;
    setBusy(true); setFailed([]);
    try {
      const r = await api('/tasks/bulk-complete', { method: 'POST', body: { ids: rows.map((t) => t.id), result, remark: remark || undefined, data } });
      const byId = Object.fromEntries(rows.map((t) => [t.id, t]));
      setFailed(r.failed.map((x) => ({ ...x, code: byId[x.id]?.record_code })));
      toast(r.failed.length ? `${r.done.length} updated, ${r.failed.length} not updated` : `${r.done.length} step${r.done.length > 1 ? 's' : ''} marked "${chosen.label}"`, r.failed.length ? 'error' : 'ok');
      setResult(''); setRemark(''); setData({});
      onDone(r.failed.map((x) => x.id));
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="sticky bottom-3 z-20 mb-6 rounded-md border-2 border-[#2e7d32] bg-white p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <CheckSquare className="h-5 w-5 text-[#2e7d32]" />
        <span className="font-bold text-slate-900">{rows.length} selected</span>
        {one && <span className="text-sm text-slate-600">· Step {one.no} – {one.short_name}</span>}
        <button onClick={onClear} className="ml-auto flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><X className="h-4 w-4" />Clear</button>
      </div>
      {!one ? (
        <div className="text-sm text-amber-800">
          The ticked rows are from {codes.length} different steps. Bulk update works for one step at a time – choose a step:
          <div className="mt-2 flex flex-wrap gap-2">
            {codes.map((c) => { const t = rows.find((x) => x.step_code === c); return (
              <button key={c} onClick={() => onPickStep(c)} className="rounded border border-amber-500 bg-amber-100 px-2 py-1 text-xs font-semibold">Step {t.no} – {t.short_name} ({rows.filter((x) => x.step_code === c).length})</button>
            ); })}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <div className="label">Result for all ticked steps</div>
            <div className="flex flex-wrap gap-2">
              {opts.map((o) => (
                <button key={o.value} onClick={() => setResult(o.value)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${result === o.value ? TONE[o.color] || 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>{o.label}</button>
              ))}
            </div>
          </div>
          {result && fields.map((fd) => (
            <Field key={fd.key} label={`${fd.label}${fd.requiredFor === result ? ' *' : ''}`} className="w-48">
              <input className="input" type={fd.type} value={data[fd.key] || ''} onChange={(e) => setData({ ...data, [fd.key]: e.target.value })} />
            </Field>
          ))}
          <Field label="Remark (optional)" className="min-w-[200px] flex-1"><input className="input" value={remark} onChange={(e) => setRemark(e.target.value)} /></Field>
          <Button variant="success" loading={busy} disabled={!result} onClick={save}>Mark {rows.length} as done</Button>
        </div>
      )}
      {failed.length > 0 && (
        <div className="mt-3 rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">
          Not updated (still ticked): {failed.map((x) => `${x.code || x.id}: ${x.error}`).join(' · ')}
        </div>
      )}
    </div>
  );
}
