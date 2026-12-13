// Looker: every waiting step (Planned date reached, Actual empty) with a "Click here" update button.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi, PageHeader, Tabs, Spinner, Empty, Badge, Button, Select } from '../components/ui';
import StepModal from '../components/StepModal';
import { fmtDate, auth } from '../api';
import { useConfig } from '../config';

export default function Looker() {
  const { processes, roles } = useConfig();
  const [when, setWhen] = useState('due');
  const [scope, setScope] = useState('mine');
  const [process, setProcess] = useState('');
  const [q, setQ] = useState('');
  const { data, loading, reload } = useApi(`/tasks?when=${when}&scope=${scope}&process=${process}&q=${encodeURIComponent(q)}`, [when, scope, process, q]);
  const [task, setTask] = useState(null);
  const rows = data || [];
  const pname = (k) => processes.find((p) => p.key === k)?.label;

  return (
    <>
      <PageHeader title="Looker – pending work" subtitle="Every step whose planned time has come and is not yet done. Click “Click here” to update it." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={when} onChange={setWhen} tabs={[{ value: 'due', label: 'Due till today' }, { value: 'overdue', label: 'Overdue' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'all', label: 'All' }]} />
        {auth.user?.role !== 'admin' && <Tabs value={scope} onChange={setScope} tabs={[{ value: 'mine', label: 'My tasks' }, { value: 'all', label: 'Everyone' }]} />}
        <div className="w-56"><Select value={process} onChange={(e) => setProcess(e.target.value)} placeholder="All processes" options={processes.map((p) => ({ value: p.key, label: p.label }))} /></div>
        <input className="input !w-60" placeholder="Search code, name, step…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {loading && !data ? <Spinner /> : !rows.length ? <Empty text="No pending work 🎉" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead><tr>{['Record', 'Process', 'Step', 'Doer', 'Planned', 'Delay', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="td"><Link className="link" to={`/p/${t.process}/${t.record_id}`}>{t.code}</Link><div className="text-xs text-slate-500">{t.title}</div></td>
                  <td className="td text-slate-500">{pname(t.process)}</td>
                  <td className="td"><span className="text-xs text-slate-400">Step {t.step.no} · </span>{t.step.name}{t.step.how && <div className="text-xs text-slate-400">{t.step.how}</div>}</td>
                  <td className="td text-slate-500">{roles[t.step.doer] || t.step.doer}</td>
                  <td className="td whitespace-nowrap">{fmtDate(t.planned_at)}</td>
                  <td className="td">{t.overdue_hours > 0 ? <Badge color="red">{t.overdue_hours >= 24 ? `${Math.floor(t.overdue_hours / 24)}d late` : `${t.overdue_hours}h late`}</Badge> : <Badge color="green">On time</Badge>}</td>
                  <td className="td"><Button size="sm" onClick={() => setTask(t)}>Click here</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {task && <StepModal task={task} onClose={() => setTask(null)} onDone={reload} />}
    </>
  );
}
