import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../api';
import { useApi, Tabs, Spinner, Empty, Select } from './ui';
import { TaskModal, FLOW_STATUS } from './workflow';
import { useMasters } from './forms';

// FMS-26 sheet layout: one row per record, every step has PLANNED · ACTUAL · STATUS · DELAY columns.
const LINK = { requirement: '/requirements/', candidate: '/candidates/', onboarding: '/onboarding/' };

const STATUS_CELL = {
  done: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-500 text-white',
  progress: 'bg-amber-100 text-amber-800',
  late: 'bg-rose-100 text-rose-700',
  pending: 'text-slate-500',
  na: 'text-slate-300',
};
// results that mean "hold" get the sheet's yellow
const isHold = (r) => /hold/i.test(r || '');

export function SheetLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
      {['done', 'progress', 'late', 'pending', 'rejected', 'na'].map((k) => (
        <span key={k} className="inline-flex items-center gap-1">
          <span className={`inline-block h-3 w-3 rounded border border-slate-200 ${STATUS_CELL[k]}`} />{FLOW_STATUS[k].label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-5 rounded bg-rose-200" />Delay (days)</span>
    </div>
  );
}

function Cells({ f, onOpen }) {
  const st = f?.status || 'na';
  const pending = st === 'progress' || st === 'late';
  const label = st === 'done' || st === 'rejected' ? (f.result || FLOW_STATUS[st].label) : FLOW_STATUS[st].label.replace(' (late)', '');
  const tone = st === 'done' && isHold(f.result) ? 'bg-yellow-300 text-slate-900' : STATUS_CELL[st];
  const b = 'border-b border-slate-200 px-2 py-1.5 whitespace-nowrap';
  return [
    <td key="p" className={`${b} border-l-2 border-l-slate-500 ${st === 'na' ? 'text-slate-300' : ''}`}>{f?.planned_at ? fmtDate(f.planned_at) : ''}</td>,
    <td key="a" className={`${b} border-l border-l-slate-200`}>{f?.actual_at ? fmtDate(f.actual_at) : ''}</td>,
    <td key="s" className={`${b} border-l border-l-slate-200 p-0.5`}>
      <span onClick={pending ? onOpen : undefined} title={pending ? 'Click to update this step' : undefined}
        className={`block rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${tone} ${pending ? 'cursor-pointer underline' : ''}`}>{label}</span>
    </td>,
    <td key="d" className={`${b} border-l border-l-slate-200 text-center tabular-nums ${f?.delay_days > 0 ? 'bg-rose-200 font-semibold text-rose-800' : 'text-slate-400'}`}>
      {f?.delay_days > 0 ? f.delay_days : f?.delay_days === 0 ? '0' : ''}
    </td>,
  ];
}

/** stage = inward | outward | onboarding */
export default function FmsSheet({ stage, defaultStatus = 'all' }) {
  const [status, setStatus] = useState(defaultStatus);
  const [source, setSource] = useState('');
  const [company, setCompany] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(300);
  const { names } = useMasters();
  const { data, loading, reload } = useApi(`/fms/${stage}?status=${status}&source=${encodeURIComponent(source)}&company=${encodeURIComponent(company)}&q=${encodeURIComponent(q)}&limit=${limit}`, [stage, status, source, company, q, limit]);
  const [task, setTask] = useState(null);
  const open = (row, s) => {
    const c = row.cells[s.code];
    setTask({ ...c, step_code: s.code, step_name: s.full, short_name: s.name, options: s.options, fields: s.fields, no: s.no, title: row.name, record_code: row.code, designation: row.designation, company: row.company });
  };
  const rows = data?.rows || [];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Tabs value={status} onChange={setStatus} tabs={[{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} />
        <div className="w-48"><Select value={company} onChange={(e) => setCompany(e.target.value)} placeholder="All companies" options={names('company')} /></div>
        {stage !== 'inward' && <div className="w-44"><Select value={source} onChange={(e) => setSource(e.target.value)} placeholder="All platforms" options={names('source')} /></div>}
        <input className="input !w-56" placeholder="Search ID, name, mobile…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <SheetLegend />
        <span className="text-xs text-slate-400">Click an "In Progress" status to update it · {rows.length} records</span>
      </div>
      {loading && !data ? <Spinner /> : !rows.length ? <Empty /> : (
        <div className="max-h-[75vh] overflow-auto rounded border border-slate-300 bg-white">
          <table className="border-separate border-spacing-0 text-[12px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th rowSpan={2} className="sticky left-0 z-20 min-w-[220px] border-b border-r border-slate-400 bg-[#f1c232] px-2 py-1.5 text-left font-bold uppercase text-slate-900">Unique key / Name</th>
                {data.steps.map((s) => (
                  <th key={s.code} colSpan={4} className="border-b border-l-2 border-slate-400 border-l-slate-600 bg-[#6aa84f] px-2 py-1.5 text-left font-bold text-slate-950">
                    <span className="mr-1 rounded bg-[#f1c232] px-1">Step {s.no}</span>{s.full}
                  </th>
                ))}
              </tr>
              <tr>{data.steps.map((s) => ['Planned', 'Actual', 'Status', 'Delay'].map((h, i) => (
                <th key={s.code + h} className={`whitespace-nowrap border-b border-slate-400 bg-[#e6907a] px-2 py-1 text-[11px] font-bold uppercase text-slate-900 ${i === 0 ? 'border-l-2 border-l-slate-600' : 'border-l border-l-slate-300'}`}>{h}{s.no}</th>
              )))}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-sky-50/50">
                  <td className="sticky left-0 z-[5] border-b border-r border-slate-300 bg-white px-2 py-1.5">
                    <Link className="link font-semibold" to={LINK[data.entity_type] + row.id}>{row.code}</Link>
                    <div className="max-w-[210px] truncate font-medium text-slate-800">{row.name}</div>
                    <div className="max-w-[210px] truncate text-[11px] text-slate-500">{[row.designation !== row.name ? row.designation : null, row.source, row.status].filter(Boolean).join(' · ')}</div>
                  </td>
                  {data.steps.map((s) => <Cells key={s.code} f={row.flow[s.code]} onOpen={() => open(row, s)} />)}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length >= limit && limit < 1000 && (
            <div className="sticky left-0 p-3 text-center"><button className="link text-sm" onClick={() => setLimit((l) => Math.min(l + 300, 1000))}>Show more records…</button></div>
          )}
        </div>
      )}
      {task && <TaskModal task={task} onClose={() => setTask(null)} onDone={reload} />}
    </>
  );
}

/** "Step sheet | List" switch shown under the page header of Inward / Outward / Onboarding */
export function ViewSwitch({ value, onChange, options }) {
  return (
    <div className="mb-5 flex gap-1 border-b border-slate-200">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${value === v ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
      ))}
    </div>
  );
}
