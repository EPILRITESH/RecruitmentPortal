import { useState } from 'react';
import { useApi, PageHeader, Tabs, Spinner, Card, Badge } from '../components/ui';
import FmsSheet from '../components/FmsSheet';

// FMS: the FMS-26 sheet – every step has PLANNED, ACTUAL, STATUS and DELAY columns. Plus a performance view.
const iso = (x) => x.toISOString().slice(0, 10);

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
      {stage === 'performance' ? <Performance /> : <FmsSheet key={stage} stage={stage} defaultStatus="open" />}
    </div>
  );
}
