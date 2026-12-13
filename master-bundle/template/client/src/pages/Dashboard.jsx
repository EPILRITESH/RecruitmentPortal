// Dashboard (the "Looker deck"): KPI cards, Plan vs Actual per step, weekly Mon–Sun table, doer MIS.
import { useState } from 'react';
import { Gauge, AlertTriangle } from 'lucide-react';
import { useApi, PageHeader, Card, Stat, Spinner, Tabs, Field, ErrorBox, Empty } from '../components/ui';
import { fmtDate } from '../api';

const pctTone = (p) => (p == null ? 'text-slate-400' : p >= 90 ? 'text-emerald-700' : p >= 70 ? 'text-amber-700' : 'text-rose-700');

export default function Dashboard() {
  const [range, setRange] = useState({ from: '', to: '' });
  const qs = new URLSearchParams(Object.entries(range).filter(([, v]) => v)).toString();
  const { data, loading, error } = useApi(`/dashboard?${qs}`, [qs]);
  const [tab, setTab] = useState(null);
  if (error) return <ErrorBox error={error} />;
  if (loading && !data) return <Spinner />;
  const proc = data.processes.find((p) => p.key === tab) || data.processes[0];

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`${fmtDate(data.from, false)} → ${fmtDate(data.to, false)} · weeks run Monday → Sunday`}
        actions={<>
          <Field><input type="date" className="input" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
          <Field><input type="date" className="input" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        </>} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {data.kpis.map((k) => <Stat key={k.label} label={k.label} value={k.value} tone={k.tone} icon={Gauge} />)}
      </div>

      <div className="mb-3"><Tabs value={proc.key} onChange={setTab} tabs={data.processes.map((p) => ({ value: p.key, label: p.label }))} /></div>

      <div className="mb-6 grid gap-4 xl:grid-cols-5">
        <Card title="Plan vs Actual (selected dates)" className="xl:col-span-3" bodyClass="overflow-x-auto">
          <table className="w-full">
            <thead><tr>{['Step', 'Doer', 'Planned', 'Actual', 'On time %', 'Pending', 'Late'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>
              {proc.steps.map((s) => (
                <tr key={s.code}>
                  <td className="td"><span className="mr-1 text-xs text-slate-400">{s.no}.</span>{s.name}</td>
                  <td className="td text-slate-500">{s.doer}</td>
                  <td className="td tabular-nums">{s.planned}</td>
                  <td className="td tabular-nums">{s.actual}</td>
                  <td className={`td font-semibold tabular-nums ${pctTone(s.ontime_pct)}`}>{s.ontime_pct == null ? '—' : `${s.ontime_pct}%`}</td>
                  <td className="td tabular-nums">{s.pending}</td>
                  <td className={`td tabular-nums ${s.late ? 'font-semibold text-rose-700' : 'text-slate-400'}`}>{s.late}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <div className="space-y-4 xl:col-span-2">
          <Card title="Doer MIS – work done on time">
            {!data.mis.length ? <Empty text="No work done in these dates" /> : data.mis.map((m) => (
              <div key={m.doer} className="mb-2 flex items-center gap-3 text-sm">
                <div className="w-32 truncate">{m.doer}</div>
                <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100"><div className="h-full bg-indigo-500" style={{ width: `${m.score}%` }} /></div>
                <div className={`w-24 text-right tabular-nums ${pctTone(m.score)}`}>{m.score}% <span className="text-slate-400">of {m.done}</span></div>
              </div>
            ))}
          </Card>
          <Card title="Late steps by role">
            {!Object.keys(data.late).length ? <Empty text="Nothing is late 🎉" /> : Object.entries(data.late).map(([role, n]) => (
              <div key={role} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm last:border-0">
                <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-rose-500" />{role}</span><span className="font-semibold text-rose-700">{n}</span>
              </div>
            ))}
          </Card>
        </div>
      </div>

      <Card title={`${proc.label} – weekly Planned / Actual (Mon → Sun)`} bodyClass="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="th">Week</th>
              {proc.steps.map((s) => <th key={s.code} colSpan={2} className="th text-center">{s.no}. {s.name}</th>)}
            </tr>
            <tr>
              <th className="th" />
              {proc.steps.map((s) => [<th key={s.code + 'p'} className="th fms-planned-head text-center">Plan</th>, <th key={s.code + 'a'} className="th fms-actual-head text-center">Actual</th>])}
            </tr>
          </thead>
          <tbody>
            {proc.weeks.map((w) => (
              <tr key={w.start} className={w.current ? 'bg-indigo-50/60' : ''}>
                <td className="td whitespace-nowrap">{fmtDate(w.start, false)} – {fmtDate(w.end, false)}{w.current && <span className="ml-1 text-xs text-indigo-600">(this week)</span>}</td>
                {w.cells.map((c, i) => [
                  <td key={i + 'p'} className="td fms-planned text-center tabular-nums">{c.planned || ''}</td>,
                  <td key={i + 'a'} className={`td text-center tabular-nums ${c.actual < c.planned ? 'fms-late' : 'fms-actual'}`}>{c.actual || ''}</td>,
                ])}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
