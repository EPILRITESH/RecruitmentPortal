import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../api';
import { useApi, PageHeader, Tabs, Spinner, Empty, Select, Card, Badge } from '../components/ui';
import { TaskModal } from '../components/workflow';
import { useMasters } from '../components/forms';

// FMS: the FMS-26 sheet – every step has PLANNED, ACTUAL, STATUS and DELAY columns. Plus a performance view.
const LINK = { requirement: '/requirements/', candidate: '/candidates/', onboarding: '/onboarding/' };
const short = (s) => (s ? fmtDate(s) : '');
const delayTxt = (h) => (h >= 24 ? `${Math.round(h / 24)}d` : `${Math.round(h)}h`);
const iso = (x) => x.toISOString().slice(0, 10);

function Cells({ c, onOpen }) {
  if (!c) return [0, 1, 2, 3].map((i) => <td key={i} className={`px-2 py-1.5 text-center text-slate-300 ${i === 0 ? 'border-l-2 border-l-slate-400' : 'border-l border-slate-100'}`}>{i === 0 ? '—' : ''}</td>);
  const late = c.state === 'pending' && new Date(c.planned_at.replace(' ', 'T')) < new Date();
  const lateH = c.state === 'done' ? c.delay_hours || 0 : late ? (Date.now() - new Date(c.planned_at.replace(' ', 'T'))) / 36e5 : 0;
  const status = c.state === 'done' ? c.result : c.state === 'pending' ? (late ? 'Pending – late' : 'Pending') : c.state;
  const tone = c.state === 'done' ? (lateH > 0 ? 'bg-amber-50' : 'bg-emerald-50') : late ? 'bg-rose-50' : '';
  const click = c.state === 'pending' ? { onClick: () => onOpen(c), className: 'cursor-pointer' } : {};
  return [
    <td key="p" {...click} className={`whitespace-nowrap border-l-2 border-l-slate-400 px-2 py-1.5 ${tone} ${click.className || ''}`}>{short(c.planned_at)}</td>,
    <td key="a" className={`whitespace-nowrap border-l border-slate-100 px-2 py-1.5 ${tone}`}>{c.actual_at ? short(c.actual_at) : ''}</td>,
    <td key="s" {...click} className={`whitespace-nowrap border-l border-slate-100 px-2 py-1.5 font-medium ${tone} ${c.state === 'done' ? 'text-emerald-800' : late ? 'text-rose-700 underline' : c.state === 'pending' ? 'text-slate-600 underline' : 'text-slate-400'} ${click.className || ''}`}>{status}</td>,
    <td key="d" className={`whitespace-nowrap border-l border-slate-100 px-2 py-1.5 text-center ${tone} ${lateH > 0 ? 'font-semibold text-rose-700' : 'text-emerald-700'}`}>{c.state === 'done' || late ? (lateH > 0 ? delayTxt(lateH) : '✓') : ''}</td>,
  ];
}

function Grid({ stage }) {
  const [status, setStatus] = useState('open');
  const [source, setSource] = useState('');
  const [company, setCompany] = useState('');
  const [q, setQ] = useState('');
  const { names } = useMasters();
  const { data, loading, reload } = useApi(`/fms/${stage}?status=${status}&source=${encodeURIComponent(source)}&company=${encodeURIComponent(company)}`, [stage, status, source, company]);
  const [task, setTask] = useState(null);
  const open = (row, c) => {
    const s = data.steps.find((x) => x.code === c.step_code);
    setTask({ ...c, step_name: s.full, short_name: s.name, options: s.options, fields: s.fields, no: s.no, title: row.name, record_code: row.code, designation: row.designation, company: row.company });
  };
  const rows = (data?.rows || []).filter((r) => !q || `${r.code} ${r.name} ${r.source || ''}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Tabs value={status} onChange={setStatus} tabs={[{ value: 'open', label: 'Open only' }, { value: 'all', label: 'All (latest 200)' }]} />
        <div className="w-48"><Select value={company} onChange={(e) => setCompany(e.target.value)} placeholder="All companies" options={names('company')} /></div>
        {stage !== 'inward' && <div className="w-44"><Select value={source} onChange={(e) => setSource(e.target.value)} placeholder="All platforms" options={names('source')} /></div>}
        <input className="input !w-56" placeholder="Search key, name…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb-2 flex flex-wrap gap-3 text-xs text-slate-500">
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-100" />done on time</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-amber-100" />done late (delay shown)</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-rose-100" />pending & late</span>
        <span>Click a pending status to update it.</span>
      </div>
      {loading && !data ? <Spinner /> : !rows.length ? <Empty /> : (
        <div className="max-h-[72vh] overflow-auto border border-slate-300 bg-white">
          <table className="border-separate border-spacing-0 text-[12px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th rowSpan={2} className="sticky left-0 z-20 min-w-[210px] border-b border-slate-300 bg-[#4caf50] px-2 py-1.5 text-left font-bold uppercase text-slate-950">Unique key / Name</th>
                {data.steps.map((s) => <th key={s.code} colSpan={4} className="border-b border-l-2 border-slate-300 border-l-slate-500 bg-[#4caf50] px-2 py-1.5 text-left font-bold text-slate-950">Step {s.no} · {s.full}</th>)}
              </tr>
              <tr>{data.steps.map((s) => ['Planned', 'Actual', 'Status', 'Delay'].map((h, i) => (
                <th key={s.code + h} className={`whitespace-nowrap border-b border-slate-300 bg-[#c8e6c9] px-2 py-1 font-semibold uppercase ${i === 0 ? 'border-l-2 border-l-slate-500' : 'border-l border-slate-200'}`}>{h}</th>
              )))}</tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.id} className={i % 2 ? 'bg-slate-50/60' : ''}>
                  <td className="sticky left-0 z-[5] border-b border-slate-200 bg-white px-2 py-1.5">
                    <Link className="link" to={LINK[data.entity_type] + row.id}>{row.code}</Link>
                    <div className="max-w-[200px] truncate font-medium text-slate-800">{row.name}</div>
                    <div className="max-w-[200px] truncate text-[11px] text-slate-500">{[row.designation !== row.name ? row.designation : null, row.source, row.status].filter(Boolean).join(' · ')}</div>
                  </td>
                  {data.steps.map((s) => <Cells key={s.code} c={row.cells[s.code]} onOpen={(c) => open(row, c)} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {task && <TaskModal task={task} onClose={() => setTask(null)} onDone={reload} />}
    </>
  );
}

function Performance() {
  const t = new Date();
  const [from, setFrom] = useState(iso(new Date(t.getFullYear(), t.getMonth(), 1)));
  const [to, setTo] = useState(iso(t));
  const { data, loading } = useApi(`/performance?from=${from}&to=${to}`, [from, to]);
  const score = (s) => (s == null ? '—' : <Badge color={s >= 90 ? 'green' : s >= 70 ? 'amber' : 'red'}>{s}%</Badge>);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-500">From<input type="date" className="input !py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs text-slate-500">To<input type="date" className="input !py-1.5" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <p className="text-xs text-slate-500">Done on or before the planned date = on time. Score = on-time steps ÷ steps done.</p>
      </div>
      {loading && !data ? <Spinner /> : <>
        <Card title="Performance by person" bodyClass="p-0">
          <table className="w-full">
            <thead><tr><th className="th">Doer</th><th className="th text-right">Steps done</th><th className="th text-right">On time</th><th className="th text-right">Late</th><th className="th text-right">Avg. late (days)</th><th className="th text-right">Max late (days)</th><th className="th text-right">Pending & late now</th><th className="th text-right">Score</th></tr></thead>
            <tbody>{data.doers.map((x) => (
              <tr key={x.doer}><td className="td font-medium">{x.doer}</td><td className="td text-right tabular-nums">{x.done}</td><td className="td text-right tabular-nums text-emerald-700">{x.on_time}</td>
                <td className="td text-right tabular-nums text-rose-600">{x.done - x.on_time}</td><td className="td text-right tabular-nums">{x.avg_late_days ?? '—'}</td><td className="td text-right tabular-nums">{x.max_late_days || '—'}</td>
                <td className="td text-right tabular-nums">{data.overdue.find((o) => o.doer === x.doer)?.overdue || 0}</td><td className="td text-right">{score(x.score)}</td></tr>
            ))}</tbody>
          </table>
        </Card>
        <Card title="Performance by step" bodyClass="p-0">
          <table className="w-full">
            <thead><tr><th className="th">Step</th><th className="th">Stage</th><th className="th text-right">Done</th><th className="th text-right">On time</th><th className="th text-right">Late</th><th className="th text-right">Avg. late (days)</th><th className="th text-right">Score</th></tr></thead>
            <tbody>{data.steps.map((x) => (
              <tr key={x.code}><td className="td"><span className="text-xs text-slate-400">Step {x.no}</span> {x.short_name}</td><td className="td text-xs capitalize">{x.stage}</td>
                <td className="td text-right tabular-nums">{x.done}</td><td className="td text-right tabular-nums text-emerald-700">{x.on_time}</td><td className="td text-right tabular-nums text-rose-600">{x.done - x.on_time}</td>
                <td className="td text-right tabular-nums">{x.avg_late_days ?? '—'}</td><td className="td text-right">{score(x.score)}</td></tr>
            ))}</tbody>
          </table>
        </Card>
      </>}
    </div>
  );
}

export default function PlanActual() {
  const [stage, setStage] = useState('outward');
  return (
    <div>
      <PageHeader title="FMS" subtitle="FMS-26 sheet in the portal: every step has its Planned date, Actual date, Status and Delay. Plans come from each step's TAT (working days); actual is stamped when the step is done." />
      <div className="mb-4">
        <Tabs value={stage} onChange={setStage} tabs={[{ value: 'inward', label: 'Inward FMS' }, { value: 'outward', label: 'Outward FMS' }, { value: 'onboarding', label: 'Onboarding FMS' }, { value: 'performance', label: 'Performance' }]} />
      </div>
      {stage === 'performance' ? <Performance /> : <Grid key={stage} stage={stage} />}
    </div>
  );
}
