// One screen for every process: FMS sheet view (Planned/Actual/Status/Delay per step) or a simple list.
import { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Plus, Download } from 'lucide-react';
import { useApi, PageHeader, Tabs, Spinner, Empty, Button, StatusBadge } from '../components/ui';
import { useConfig } from '../config';
import FmsSheet, { SheetLegend } from '../components/FmsSheet';
import RecordForm from '../components/RecordForm';
import { FieldValue } from '../components/fields';
import { fmtDate } from '../api';

function toCsv(proc, rows) {
  const cols = ['code', 'status', 'stage', ...proc.fields.map((f) => f.key), 'created_at'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(c in r ? r[c] : r.fields[c])).join(','))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = `${proc.key}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

export default function Records() {
  const { process } = useParams();
  const { proc } = useConfig();
  const p = proc(process);
  const [view, setView] = useState('sheet');
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const nav = useNavigate();
  const { data, loading, reload } = useApi(p ? `/records/${process}?status=${status}&q=${encodeURIComponent(q)}&flow=1` : null, [process, status, q]);
  if (!p) return <Empty text="Unknown process" />;
  const rows = data || [];
  const cols = p.fields.filter((f) => f.list);

  return (
    <>
      <PageHeader title={p.label} subtitle={`${p.steps.length} steps · ${rows.length} records shown`}
        actions={<>
          <Button variant="secondary" icon={Download} onClick={() => toCsv(p, rows)} disabled={!rows.length}>Export CSV</Button>
          <Button icon={Plus} onClick={() => setAdding(true)}>New {p.noun}</Button>
        </>} />
      <div className="mb-5 flex gap-1 border-b border-slate-200">
        {[['sheet', 'FMS sheet'], ['list', 'List']].map(([v, l]) => (
          <button key={v} onClick={() => setView(v)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${view === v ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Tabs value={status} onChange={setStatus} tabs={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }, { value: 'all', label: 'All' }]} />
        <input className="input !w-64" placeholder="Search code, name, mobile…" value={q} onChange={(e) => setQ(e.target.value)} />
        {view === 'sheet' && <div className="ml-auto"><SheetLegend /></div>}
      </div>
      {loading && !data ? <Spinner /> : !rows.length ? <Empty /> : view === 'sheet' ? <FmsSheet proc={p} rows={rows} onChanged={reload} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className="th">Code</th>{cols.map((c) => <th key={c.key} className="th">{c.label}</th>)}<th className="th">Stage</th><th className="th">Status</th><th className="th">Added</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/p/${p.key}/${r.id}`)}>
                  <td className="td"><Link className="link" to={`/p/${p.key}/${r.id}`} onClick={(e) => e.stopPropagation()}>{r.code}</Link></td>
                  {cols.map((c) => <td key={c.key} className="td"><FieldValue field={c} value={r.fields[c.key]} link={r.links?.[c.key]} /></td>)}
                  <td className="td text-slate-600">{r.stage}</td>
                  <td className="td"><StatusBadge value={r.status} /></td>
                  <td className="td whitespace-nowrap text-slate-500">{fmtDate(r.created_at, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <RecordForm proc={p} onClose={() => setAdding(false)} onSaved={(id) => nav(`/p/${p.key}/${id}`)} />}
    </>
  );
}
