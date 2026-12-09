import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Phone, RefreshCw } from 'lucide-react';
import { auth, fmtDate } from '../api';
import { useApi, Spinner, Tabs } from '../components/ui';
import { TaskModal } from '../components/workflow';
import MessageModal from '../components/MessageModal';

// Looker-style task board (replaces the old Looker Studio report): one table per FMS, every row has "Click here" to update.
const iso = (d) => d.toISOString().slice(0, 10);
const recordLink = (t) => (t.entity_type === 'requirement' ? `/requirements/${t.entity_id}` : t.entity_type === 'candidate' ? `/candidates/${t.entity_id}` : `/onboarding/${t.entity_id}`);
const TEMPLATE_FOR = { S05: 'interest', S06: 'apply_form', S07: 'interview', S12: 'selection', S20: 'feedback' };

function YellowSelect({ value, onChange, options, placeholder, className = '' }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}
      className={`rounded-sm border border-amber-500 bg-amber-400 px-3 py-2 text-sm text-slate-900 shadow-sm outline-none ${className}`}>
      <option value="">{placeholder}</option>
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}

function Title({ children }) {
  return <div className="inline-block border-2 border-slate-800/70 bg-[#4caf50] px-5 py-2 text-lg font-extrabold uppercase tracking-tight text-slate-950 sm:text-xl">{children}</div>;
}

function FmsTable({ title, rows, columns, stripes, onOpen, filters }) {
  return (
    <section className="mb-8 rounded-sm bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Title>{title}</Title>
        <div className="flex flex-1 flex-wrap justify-end gap-3">{filters}</div>
      </div>
      <div className="overflow-x-auto border border-slate-800">
        <table className="w-full min-w-[760px] text-[13px]">
          <thead>
            <tr className="bg-[#4caf50] text-slate-950">
              <th className="w-10 px-2 py-2" />
              {columns.map((c) => <th key={c.label} className="px-2 py-2 text-center font-bold uppercase">{c.label}</th>)}
              <th className="px-2 py-2 text-center font-bold uppercase">Update</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t, i) => (
              <tr key={t.id} className={stripes[i % 2]}>
                <td className="px-2 py-2 align-top text-slate-700">{i + 1}.</td>
                {columns.map((c) => <td key={c.label} className="px-2 py-2 text-center align-top text-slate-800">{c.render(t)}</td>)}
                <td className="whitespace-nowrap px-2 py-2 text-center align-top">
                  <button onClick={() => onOpen(t)} className="font-medium text-slate-900 underline hover:text-indigo-700">Click here</button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={columns.length + 2} className="bg-white px-3 py-8 text-center text-sm text-slate-400">Nothing pending here 🎉</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-2 text-right text-xs text-slate-500">{rows.length ? `1 - ${rows.length} / ${rows.length}` : '0 / 0'}</div>
    </section>
  );
}

const planned = (t) => {
  const late = t.overdue_hours > 0;
  return <span className={late ? 'font-semibold text-rose-700' : ''}>{fmtDate(t.planned_at)}</span>;
};
const keyCell = (t) => <Link to={recordLink(t)} className="font-medium text-slate-900 hover:underline">{t.record_code}</Link>;

export default function Looker() {
  const isAdmin = auth.user?.role === 'admin';
  const [scope, setScope] = useState(isAdmin ? 'all' : 'mine');
  const [range, setRange] = useState('today');
  const [custom, setCustom] = useState({ from: '', to: iso(new Date()) });
  const [f, setF] = useState({ outKey: '', outStep: '', onbKey: '', onbStep: '', inKey: '' });
  const [active, setActive] = useState(null);
  const [msg, setMsg] = useState(null);

  const q = useMemo(() => {
    const p = new URLSearchParams({ scope, when: 'all' });
    const today = new Date();
    if (range === 'today') p.set('to', iso(today));
    if (range === 'week') { const e = new Date(today); e.setDate(e.getDate() + 7); p.set('to', iso(e)); }
    if (range === 'custom') { if (custom.from) p.set('from', custom.from); if (custom.to) p.set('to', custom.to); }
    return p.toString();
  }, [scope, range, custom]);
  const { data, loading, reload } = useApi(`/tasks?${q}`, [q]);
  const all = data || [];
  const by = (stage) => all.filter((t) => t.stage === stage);
  const inward = by('inward').filter((t) => !f.inKey || t.record_code === f.inKey);
  const outward = by('outward').filter((t) => (!f.outKey || t.record_code === f.outKey) && (!f.outStep || t.step_code === f.outStep));
  const onboarding = by('onboarding').filter((t) => (!f.onbKey || t.record_code === f.onbKey) && (!f.onbStep || t.step_code === f.onbStep));
  const keys = (stage) => [...new Set(by(stage).map((t) => t.record_code))].sort();
  const stepsOf = (stage) => [...new Map(by(stage).map((t) => [t.step_code, { value: t.step_code, label: `Step ${t.no} – ${t.short_name}` }])).values()].sort((a, b) => a.value.localeCompare(b.value));
  const setK = (k) => (v) => setF({ ...f, [k]: v });

  const dateFilter = (
    <div className="flex flex-wrap items-center gap-2">
      <YellowSelect value={range} onChange={setRange} placeholder="All pending" options={[{ value: 'today', label: 'Due till today' }, { value: 'week', label: 'Next 7 days' }, { value: 'custom', label: 'Select date range…' }]} />
      {range === 'custom' && <>
        <input type="date" className="input !w-auto !py-1.5" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
        <input type="date" className="input !w-auto !py-1.5" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
      </>}
    </div>
  );
  const contact = (t) => t.mobile && (
    <span className="ml-1 inline-flex gap-1 align-middle">
      <a href={`tel:${t.mobile}`} title="Call" className="text-slate-500 hover:text-slate-800"><Phone className="h-3.5 w-3.5" /></a>
      <button onClick={() => setMsg(t)} title="WhatsApp" className="text-[#1ebe5b]"><MessageCircle className="h-3.5 w-3.5" /></button>
    </span>
  );

  return (
    <div className="-mx-4 -my-6 min-h-full bg-[#eeeeee] px-4 py-6 sm:-mx-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Looker</h1>
          <p className="text-sm text-slate-500">Every pending step of Inward, Outward and Onboarding – click “Click here” to update. Planned in red = late.</p>
        </div>
        <div className="flex items-center gap-2">
          {!isAdmin && <Tabs value={scope} onChange={setScope} tabs={[{ value: 'mine', label: 'My steps' }, { value: 'all', label: 'Whole team' }]} />}
          <button onClick={reload} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50" title="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </div>
      {loading && !data ? <Spinner /> : (
        <>
          <FmsTable title="FMS Sheet 26 Recruitment – Inward" rows={inward} onOpen={setActive} stripes={['bg-[#fff2cc]', 'bg-[#b2ebf2]']}
            filters={<>{dateFilter}<YellowSelect value={f.inKey} onChange={setK('inKey')} placeholder="Unique Key" options={keys('inward')} /></>}
            columns={[
              { label: 'Unique Key', render: keyCell },
              { label: 'Designation', render: (t) => t.designation },
              { label: 'Requirement by', render: (t) => t.requirement_by },
              { label: 'Salary range', render: (t) => t.salary_range },
              { label: 'Company', render: (t) => t.company },
              { label: 'For PC', render: (t) => (t.doer_role === 'pc' ? 'Yes' : 'No') },
              { label: 'Step Code', render: (t) => `Step ${t.no}` },
              { label: 'Step', render: (t) => t.short_name },
              { label: 'Planned', render: planned },
            ]} />

          <FmsTable title="FMS-26 – Outward FMS" rows={outward} onOpen={setActive} stripes={['bg-[#fff2cc]', 'bg-[#b2ebf2]']}
            filters={<>
              <YellowSelect value={f.outStep} onChange={setK('outStep')} placeholder="Step Code" options={stepsOf('outward')} />
              <YellowSelect value={f.outKey} onChange={setK('outKey')} placeholder="Unique Key" options={keys('outward')} />
              {dateFilter}
            </>}
            columns={[
              { label: 'Unique Key', render: keyCell },
              { label: 'Planned', render: planned },
              { label: 'Step Code', render: (t) => `Step ${t.no}` },
              { label: 'Step', render: (t) => t.short_name },
              { label: 'How', render: (t) => t.how },
              { label: 'SR No', render: (t) => t.sr_no || t.record_code?.split('-')[1] },
              { label: 'Name', render: (t) => <>{t.title}{contact(t)}</> },
              { label: 'Candidate from', render: (t) => t.source },
            ]} />

          <FmsTable title="FMS-26 – Onboarding FMS" rows={onboarding} onOpen={setActive} stripes={['bg-white', 'bg-[#c8e6c9]']}
            filters={<>
              <YellowSelect value={f.onbKey} onChange={setK('onbKey')} placeholder="Unique Key" options={keys('onboarding')} />
              <YellowSelect value={f.onbStep} onChange={setK('onbStep')} placeholder="Step Code" options={stepsOf('onboarding')} />
              {dateFilter}
            </>}
            columns={[
              { label: 'Unique Key', render: keyCell },
              { label: 'Name', render: (t) => <>{t.title}{contact(t)}</> },
              { label: 'Candidate from', render: (t) => t.source },
              { label: 'Designation', render: (t) => t.designation },
              { label: 'Company', render: (t) => t.company },
              { label: 'Step Code', render: (t) => `Step ${t.no}` },
              { label: 'Step', render: (t) => t.step_name },
              { label: 'Planned', render: planned },
            ]} />
        </>
      )}
      {active && <TaskModal task={active} onClose={() => setActive(null)} onDone={reload} />}
      {msg && <MessageModal open candidate={{ id: msg.candidate_id, name: msg.title, mobile: msg.mobile }} onClose={() => setMsg(null)} defaultTemplate={TEMPLATE_FOR[msg.step_code] || ''} />}
    </div>
  );
}
