import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Siren } from 'lucide-react';
import { api, auth, fmtDate } from '../api';
import { useApi, Spinner, Empty, Button, PageHeader, Modal, Field, ErrorBox, toast, Tabs, Badge } from '../components/ui';
import { TaskModal } from '../components/workflow';

// Rescue board (RESCUE sheet): every late step with Planned / Delay / Follow-1 / Follow-2.
const LINK = { requirement: '/requirements/', candidate: '/candidates/', onboarding: '/onboarding/' };
const d = (s) => (s ? fmtDate(s, false) : '');
const iso = (x) => x.toISOString().slice(0, 10);

export function FollowModal({ item, onClose, onDone }) {
  const slot = item.follow1_at ? 2 : 1;
  const t = new Date(); t.setDate(t.getDate() + 1);
  const [date, setDate] = useState(iso(t));
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api(`/rescue/${item.id}/follow`, { method: 'POST', body: { date, remark } });
      toast(`Follow-up ${slot} set for ${d(date)}`); onDone(); onClose();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`PC follow-up ${slot} – ${item.record_code}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save follow-up</Button></>}>
      <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <div className="font-medium">{item.record_code} · {item.name}</div>
        <div className="text-xs text-slate-500">Step {item.no} {item.short_name} · planned {d(item.planned_at)} · {item.delay_days} days late · doer {item.doer_name || item.doer_role}</div>
        {item.follow1_at && <div className="text-xs text-slate-500">Follow-up 1 was {d(item.follow1_at)} – still not done.</div>}
      </div>
      <Field label={`Follow-up ${slot} date (when the doer will finish)`}><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Remark" className="mt-3"><textarea className="input" rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="What did the doer say?" /></Field>
      <div className="mt-3"><ErrorBox error={error} /></div>
    </Modal>
  );
}

export function StageGrid({ title, blocks, onFollow, onUpdate, canFollow }) {
  if (!blocks.length) return null;
  const depth = Math.max(...blocks.map((b) => b.items.length));
  return (
    <section className="mb-8">
      <div className="mb-2 inline-block bg-[#4caf50] px-4 py-1.5 text-sm font-extrabold uppercase text-slate-950">{title}</div>
      <div className="max-h-[70vh] overflow-auto border border-slate-300 bg-white">
        <table className="border-separate border-spacing-0 text-[12px]">
          <thead className="sticky top-0 z-10">
            <tr>{blocks.map((b) => <th key={b.code} colSpan={4} className="border-b border-l-2 border-slate-300 border-l-slate-500 bg-amber-300 px-2 py-1.5 text-left font-bold">Step {b.no}<div className="font-semibold">{b.name}</div></th>)}</tr>
            <tr>{blocks.map((b) => ['Planned', 'Delay', 'Follow-1', 'Follow-2'].map((h, i) => (
              <th key={b.code + h} className={`whitespace-nowrap border-b border-slate-300 bg-[#c8e6c9] px-2 py-1 font-semibold uppercase ${i === 0 ? 'border-l-2 border-l-slate-500' : 'border-l border-slate-200'}`}>{h}</th>
            )))}</tr>
          </thead>
          <tbody>
            {Array.from({ length: depth }).map((_, r) => (
              <tr key={r}>
                {blocks.map((b) => {
                  const x = b.items[r];
                  if (!x) return [0, 1, 2, 3].map((i) => <td key={b.code + i} className={`px-2 py-1 ${i === 0 ? 'border-l-2 border-l-slate-500' : 'border-l border-slate-100'}`} />);
                  return [
                    <td key={b.code + 'p'} className="min-w-[110px] border-b border-l-2 border-slate-100 border-l-slate-500 px-2 py-1 align-top">
                      <button className="text-left" onClick={() => onUpdate(x)} title="Update this step">
                        <div className="font-medium text-slate-800">{d(x.planned_at)}</div>
                      </button>
                      <Link to={LINK[x.entity_type] + x.entity_id} className="block max-w-[150px] truncate text-[11px] text-indigo-700 hover:underline" title={x.name}>{x.record_code} · {x.name}</Link>
                    </td>,
                    <td key={b.code + 'd'} className={`border-b border-l border-slate-100 px-2 py-1 text-center align-top whitespace-nowrap font-semibold ${x.delay_days > 7 ? 'text-rose-600' : 'text-amber-700'}`}>{x.delay_days} {x.delay_days === 1 ? 'day' : 'days'}</td>,
                    <td key={b.code + 'f1'} className={`min-w-[86px] border-b border-l border-slate-100 px-2 py-1 align-top ${x.follow1_at && !x.follow2_at && x.follow_due ? 'bg-rose-50' : ''}`}>
                      {x.follow1_at ? d(x.follow1_at) : canFollow ? <button className="text-indigo-700 underline" onClick={() => onFollow(x)}>Set</button> : ''}
                    </td>,
                    <td key={b.code + 'f2'} className={`min-w-[86px] border-b border-l border-slate-100 px-2 py-1 align-top ${x.follow2_at && x.follow_due ? 'bg-rose-50' : ''}`}>
                      {x.follow2_at ? d(x.follow2_at) : x.follow1_at && canFollow ? <button className="text-indigo-700 underline" onClick={() => onFollow(x)}>Set</button> : ''}
                    </td>,
                  ];
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Rescue() {
  const { data, loading, reload } = useApi('/rescue');
  const [stage, setStage] = useState('all');
  const [follow, setFollow] = useState(null);
  const [task, setTask] = useState(null);
  const canFollow = ['admin', 'pc'].includes(auth.user?.role);
  if (loading && !data) return <Spinner />;
  const count = (k) => data[k].reduce((a, b) => a + b.items.length, 0);
  const dueFollow = ['inward', 'outward', 'onboarding'].flatMap((k) => data[k].flatMap((b) => b.items)).filter((x) => x.follow_due).length;
  const show = (k) => stage === 'all' || stage === k;

  return (
    <div>
      <PageHeader title="Rescue Board" subtitle="A step comes here automatically once its planned date has passed and it is still not done – Delay shows how many days late it is. PC sets Follow-1 date; if the step is still not done on that date, PC sets Follow-2. Red cell = follow-up date reached."
        actions={<Badge color={dueFollow ? 'red' : 'green'}><Siren className="h-3.5 w-3.5" />{dueFollow} follow-ups due</Badge>} />
      <div className="mb-4">
        <Tabs value={stage} onChange={setStage} tabs={[
          { value: 'all', label: 'All' }, { value: 'inward', label: 'Inward', count: count('inward') },
          { value: 'outward', label: 'Outward', count: count('outward') }, { value: 'onboarding', label: 'Onboarding', count: count('onboarding') },
        ]} />
      </div>
      {!count('inward') && !count('outward') && !count('onboarding') ? <Empty text="Nothing is late – great job!" /> : <>
        {show('inward') && <StageGrid title="Inward FMS Rescue" blocks={data.inward} onFollow={setFollow} onUpdate={setTask} canFollow={canFollow} />}
        {show('outward') && <StageGrid title="Outward FMS Rescue" blocks={data.outward} onFollow={setFollow} onUpdate={setTask} canFollow={canFollow} />}
        {show('onboarding') && <StageGrid title="Onboarding FMS Rescue" blocks={data.onboarding} onFollow={setFollow} onUpdate={setTask} canFollow={canFollow} />}
      </>}
      {follow && <FollowModal item={follow} onClose={() => setFollow(null)} onDone={reload} />}
      {task && <TaskModal task={{ ...task, title: task.name }} onClose={() => setTask(null)} onDone={reload} />}
    </div>
  );
}
