// Process guide generated from project.config.js – always matches what the portal really does.
import { ArrowRight } from 'lucide-react';
import { Card, PageHeader, Badge } from '../components/ui';
import { useConfig, Icon } from '../config';

const tat = (t) => (!t ? '—' : t.hours != null ? `${t.hours} h` : `${t.days} day${t.days === 1 ? '' : 's'}`);
const after = (r) => [r.next && `go to ${r.next}`, r.outcome && r.outcome !== 'replan' && `record ${r.outcome === 'close' ? 'closed' : r.outcome === 'reject' ? 'rejected' : r.outcome === 'drop' ? 'dropped' : 'on hold'}`,
  r.outcome === 'replan' && 'same step planned again', r.spawn && `creates ${r.spawn} record`, r.requires && `needs ${r.requires.join(', ')}`].filter(Boolean).join(' · ');

export default function Guide() {
  const { processes, roles } = useConfig();
  return (
    <>
      <PageHeader title="Process Guide" subtitle="How work moves through the portal. Planned date = previous step's actual time + TAT (working hours, weekly off and holidays skipped)." />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {processes.map((p, i) => (
          <span key={p.key} className="flex items-center gap-2">
            {i > 0 && <ArrowRight className="h-4 w-4 text-slate-400" />}
            <span className="flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-800"><Icon name={p.icon} className="h-4 w-4" />{p.label}</span>
          </span>
        ))}
      </div>
      {processes.map((p) => (
        <Card key={p.key} title={p.label} className="mb-4" bodyClass="overflow-x-auto">
          <table className="w-full">
            <thead><tr>{['#', 'Step', 'Doer', 'TAT', 'How', 'Results → what happens'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{p.steps.map((s) => (
              <tr key={s.code}>
                <td className="td text-slate-400">{s.no}</td>
                <td className="td font-medium">{s.name}{s.optional && <div className="text-xs text-slate-400">only when sent here</div>}{s.planFrom && <div className="text-xs text-slate-400">planned from {s.planFrom}</div>}</td>
                <td className="td">{roles[s.doer] || s.doer}</td>
                <td className="td whitespace-nowrap">{tat(s.tat)}</td>
                <td className="td text-slate-500">{s.how || ''}</td>
                <td className="td"><div className="flex flex-col gap-1">{s.results.map((r) => (
                  <div key={r.value} className="flex flex-wrap items-center gap-1.5"><Badge color={r.color}>{r.value}</Badge><span className="text-xs text-slate-500">{after(r) || 'next step'}</span></div>
                ))}</div></td>
              </tr>))}</tbody>
          </table>
        </Card>
      ))}
    </>
  );
}
