// FMS sheet view: one row per record, every step has PLANNED · ACTUAL · STATUS · DELAY columns,
// with the same colours as the Google Sheet FMS (yellow / green / red header bands).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../api';
import StepModal from './StepModal';

// eslint-disable-next-line react-refresh/only-export-components
export const FLOW = {
  done: { label: 'Done', cls: 'bg-emerald-100 text-emerald-800' },
  stopped: { label: 'Stopped', cls: 'bg-rose-500 text-white' },
  progress: { label: 'In progress', cls: 'bg-amber-100 text-amber-800' },
  late: { label: 'Late', cls: 'bg-rose-100 text-rose-700' },
  pending: { label: 'Pending', cls: 'text-slate-500' },
  na: { label: '—', cls: 'text-slate-300' },
};

export function SheetLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
      {['done', 'progress', 'late', 'pending', 'stopped'].map((k) => (
        <span key={k} className="inline-flex items-center gap-1"><span className={`inline-block h-3 w-3 rounded border border-slate-200 ${FLOW[k].cls}`} />{FLOW[k].label}</span>
      ))}
      <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-5 rounded bg-rose-200" />Delay (days)</span>
    </div>
  );
}

function Cells({ f, onOpen }) {
  const st = f?.status || 'na';
  const open = st === 'progress' || st === 'late';
  const label = st === 'done' || st === 'stopped' ? f.result || FLOW[st].label : FLOW[st].label;
  const b = 'border-b border-slate-200 px-2 py-1.5 whitespace-nowrap';
  return [
    <td key="p" className={`${b} border-l-2 border-l-slate-500`}>{f?.planned_at ? fmtDate(f.planned_at) : ''}</td>,
    <td key="a" className={`${b} border-l border-l-slate-200`}>{f?.actual_at ? fmtDate(f.actual_at) : ''}</td>,
    <td key="s" className={`${b} border-l border-l-slate-200 p-0.5`}>
      <span onClick={open ? onOpen : undefined} title={open ? 'Click to update this step' : undefined}
        className={`block rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${FLOW[st].cls} ${open ? 'cursor-pointer underline' : ''}`}>{label}</span>
    </td>,
    <td key="d" className={`${b} border-l border-l-slate-200 text-center tabular-nums ${f?.delay_days > 0 ? 'bg-rose-200 font-semibold text-rose-800' : 'text-slate-400'}`}>
      {f?.delay_days ?? ''}
    </td>,
  ];
}

/** proc = process from /api/config, rows = /api/records/:process?flow=1 */
export default function FmsSheet({ proc, rows, onChanged }) {
  const [task, setTask] = useState(null);
  const steps = proc.steps;
  const open = (row, s, f) => setTask({ id: f.id, code: row.code, title: row.title, planned_at: f.planned_at, step: s });
  return (
    <>
      <div className="max-h-[75vh] overflow-auto rounded border border-slate-300 bg-white">
        <table className="border-separate border-spacing-0 text-[12px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th rowSpan={2} className="fms-planned-head sticky left-0 z-20 min-w-[220px] border-b border-r border-slate-400 px-2 py-1.5 text-left font-bold uppercase">Unique key / Name</th>
              {steps.map((s) => (
                <th key={s.code} colSpan={4} className="fms-actual-head border-b border-l-2 border-slate-400 border-l-slate-600 px-2 py-1.5 text-left font-bold">
                  <span className="fms-planned-head mr-1 rounded px-1">Step {s.no}</span>{s.name}
                </th>
              ))}
            </tr>
            <tr>{steps.map((s) => ['Planned', 'Actual', 'Status', 'Delay'].map((h, i) => (
              <th key={s.code + h} className={`fms-late-head whitespace-nowrap border-b border-slate-400 px-2 py-1 text-[11px] font-bold uppercase ${i === 0 ? 'border-l-2 border-l-slate-600' : 'border-l border-l-slate-300'}`}>{h}</th>
            )))}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-sky-50/50">
                <td className="sticky left-0 z-[5] border-b border-r border-slate-300 bg-white px-2 py-1.5">
                  <Link className="link font-semibold" to={`/p/${proc.key}/${row.id}`}>{row.code}</Link>
                  <div className="max-w-[210px] truncate font-medium text-slate-800">{row.title}</div>
                  <div className="text-[11px] text-slate-500">{row.status} · {row.stage}</div>
                </td>
                {steps.map((s, i) => <Cells key={s.code} f={row.flow?.[i]} onOpen={() => open(row, s, row.flow[i])} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {task && <StepModal task={task} onClose={() => setTask(null)} onDone={onChanged} />}
    </>
  );
}
