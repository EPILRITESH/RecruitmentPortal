// Generic field renderer: draws an input for any field type in project.config.js and shows its value.
import { Link } from 'react-router-dom';
import { useApi, Select } from './ui';
import { fmtDate, inr } from '../api';
import { useConfig } from '../config';

// eslint-disable-next-line react-refresh/only-export-components
export function useMasters() {
  const { data } = useApi('/masters');
  return (type) => (data || []).filter((m) => m.type === type).map((m) => m.name);
}

/** one input for a field definition { key, label, type, options, master, process, required } */
export function FieldInput({ field: f, value, onChange, masters }) {
  const v = value ?? '';
  const set = (x) => onChange(x);
  switch (f.type) {
    case 'textarea': return <textarea className="input" rows={3} value={v} onChange={(e) => set(e.target.value)} />;
    case 'number': case 'money': return <input className="input" type="number" value={v} onChange={(e) => set(e.target.value)} />;
    case 'date': return <input className="input" type="date" value={String(v).slice(0, 10)} onChange={(e) => set(e.target.value)} />;
    case 'datetime': return <input className="input" type="datetime-local" value={String(v).replace(' ', 'T').slice(0, 16)} onChange={(e) => set(e.target.value.replace('T', ' '))} />;
    case 'phone': return <input className="input" inputMode="numeric" value={v} onChange={(e) => set(e.target.value)} placeholder="10-digit mobile" />;
    case 'email': return <input className="input" type="email" value={v} onChange={(e) => set(e.target.value)} />;
    case 'select': return <Select value={v} onChange={(e) => set(e.target.value)} placeholder="— select —" options={f.options || masters?.(f.master) || []} />;
    case 'record': return <RecordPicker process={f.process} value={v} onChange={set} />;
    default: return <input className="input" value={v} onChange={(e) => set(e.target.value)} />;
  }
}

function RecordPicker({ process, value, onChange }) {
  const { data } = useApi(`/records/${process}?status=open&limit=1000`);
  const rows = data || [];
  return <Select value={value} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')} placeholder="— select —"
    options={rows.map((r) => ({ value: r.id, label: `${r.code} · ${r.title}` }))} />;
}

/** read-only display of a field value */
export function FieldValue({ field: f, value, link }) {
  const { proc } = useConfig();
  if (value == null || value === '') return <span className="text-slate-300">—</span>;
  if (f.type === 'record') {
    return link ? <Link className="link" to={`/p/${f.process}/${value}`}>{link.code} · {link.title}</Link>
      : <Link className="link" to={`/p/${f.process}/${value}`}>{proc(f.process)?.noun} #{value}</Link>;
  }
  if (f.type === 'money') return inr(value);
  if (f.type === 'date' || f.type === 'datetime') return fmtDate(value);
  if (f.type === 'phone') return <a className="link" href={`tel:${value}`}>{value}</a>;
  return String(value);
}
