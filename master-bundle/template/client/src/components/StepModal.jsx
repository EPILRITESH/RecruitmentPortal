// "Click here" update window for one waiting step: pick a result, fill the step's fields, add a remark.
import { useState } from 'react';
import { api, fmtDate } from '../api';
import { Modal, Button, Field, ErrorBox, toast } from './ui';
import { FieldInput, useMasters } from './fields';

const TONE = {
  green: 'border-emerald-500 bg-emerald-50 text-emerald-800', red: 'border-rose-500 bg-rose-50 text-rose-800',
  amber: 'border-amber-500 bg-amber-50 text-amber-800', blue: 'border-sky-500 bg-sky-50 text-sky-800', slate: 'border-slate-400 bg-slate-50 text-slate-700',
};

/** task = { id (step instance id), code, title, planned_at, step: { no, name, how, results, fields } } */
export default function StepModal({ task, onClose, onDone }) {
  const [result, setResult] = useState('');
  const [remark, setRemark] = useState('');
  const [data, setData] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const masters = useMasters();
  const s = task.step;
  const chosen = s.results.find((r) => r.value === result);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api(`/steps/${task.id}/complete`, { method: 'POST', body: { result, remark, data } });
      toast(`${task.code}: ${s.name} → ${result}`);
      onDone?.(); onClose();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Step ${s.no} · ${s.name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy} disabled={!result}>Save</Button></>}>
      <div className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <div className="font-medium text-slate-800">{task.code} · {task.title}</div>
        <div className="text-xs text-slate-500">Planned {fmtDate(task.planned_at)}{s.how ? ` · ${s.how}` : ''}</div>
      </div>
      <div className="label">Result</div>
      <div className="mb-4 flex flex-wrap gap-2">
        {s.results.map((r) => (
          <button key={r.value} onClick={() => setResult(r.value)}
            className={`rounded-lg border-2 px-3 py-1.5 text-sm font-medium transition ${result === r.value ? TONE[r.color] || TONE.slate : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>{r.value}</button>
        ))}
      </div>
      {(s.fields || []).map((f) => (
        <Field key={f.key} className="mb-3" label={`${f.label}${chosen?.requires?.includes(f.key) ? ' *' : ''}`}>
          <FieldInput field={f} value={data[f.key]} masters={masters} onChange={(v) => setData((d) => ({ ...d, [f.key]: v }))} />
        </Field>
      ))}
      <Field label="Remark"><textarea className="input" rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} /></Field>
      <div className="mt-3"><ErrorBox error={error} /></div>
    </Modal>
  );
}
