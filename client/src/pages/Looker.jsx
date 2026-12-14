import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { MessageCircle, RefreshCw } from 'lucide-react';
import { auth, fmtDate } from '../api';
import { FollowModal } from './Rescue';
import { useApi, Spinner, Tabs } from '../components/ui';
import { TaskModal } from '../components/workflow';
import MessageModal from '../components/MessageModal';

/* eslint-disable react-refresh/only-export-components */
// Looker-style task board (replaces the old Looker Studio report): one table per FMS, every row has "Click here" to update.
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const recordLink = (t) => (t.entity_type === 'requirement' ? `/requirements/${t.entity_id}` : t.entity_type === 'candidate' ? `/candidates/${t.entity_id}` : `/onboarding/${t.entity_id}`);
export const TEMPLATE_FOR = { S05: 'interest', S06: 'apply_form', S07: 'interview', S12: 'selection', S20: 'feedback' };

export function YellowSelect({ value, onChange, options, placeholder, className = '' }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}
      className={`rounded-sm border border-amber-500 bg-amber-400 px-3 py-2 text-sm text-slate-900 shadow-sm outline-none ${className}`}>
      <option value="">{placeholder}</option>
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}

export function Title({ children }) {
  return <div className="inline-block border-2 border-slate-800/70 bg-[#4caf50] px-5 py-2 text-lg font-extrabold uppercase tracking-tight text-slate-950 sm:text-xl">{children}</div>;
}

// select (optional) = { ids: Set, toggle(id), toggleAll(ids) } → adds a checkbox column for bulk updates
export function FmsTable({ title, rows, columns, stripes, onOpen, filters, action, actionLabel = 'Update', select }) {
  const allOn = select && rows.length > 0 && rows.every((t) => select.ids.has(t.id));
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
              {select && <th className="w-8 px-2 py-2"><input type="checkbox" className="h-4 w-4 accent-[#1b5e20]" title="Select all" checked={allOn} onChange={() => select.toggleAll(allOn ? [] : rows.map((t) => t.id))} /></th>}
              <th className="w-10 px-2 py-2" />
              {columns.map((c) => <th key={c.label} className="px-2 py-2 text-center font-bold uppercase">{c.label}</th>)}
              <th className="px-2 py-2 text-center font-bold uppercase">{actionLabel}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t, i) => (
              <tr key={t.id} className={select?.ids.has(t.id) ? 'bg-amber-200' : stripes[i % 2]}>
                {select && <td className="px-2 py-2 align-top"><input type="checkbox" className="h-4 w-4 accent-[#1b5e20]" checked={select.ids.has(t.id)} onChange={() => select.toggle(t.id)} /></td>}
                <td className="px-2 py-2 align-top text-slate-700">{i + 1}.</td>
                {columns.map((c) => <td key={c.label} className="px-2 py-2 text-center align-top text-slate-800">{c.render(t)}</td>)}
                <td className="whitespace-nowrap px-2 py-2 text-center align-top">
                  {action ? action(t) : <button onClick={() => onOpen(t)} className="font-medium text-slate-900 underline hover:text-indigo-700">Click here</button>}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={columns.length + (select ? 3 : 2)} className="bg-white px-3 py-8 text-center text-sm text-slate-400">Nothing pending here 🎉</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-2 text-right text-xs text-slate-500">{rows.length ? `1 - ${rows.length} / ${rows.length}` : '0 / 0'}</div>
    </section>
  );
}

export const planned = (t) => {
  const late = t.overdue_hours > 0;
  return <span className={late ? 'font-semibold text-rose-700' : ''}>{fmtDate(t.planned_at)}</span>;
};
export const keyCell = (t) => <Link to={recordLink(t)} className="font-medium text-slate-900 hover:underline">{t.record_code}</Link>;

export const STAGES = [
  { value: 'inward', label: 'Inward', hint: 'Step 1 Checklist → Step 2 Job posting → Step 3 PC verification' },
  { value: 'outward', label: 'Outward', hint: 'Step 4 Screening → interview → result → selection → Step 13 Joining date → Step 14 PC verification' },
  { value: 'onboarding', label: 'Onboarding', hint: 'Step 15 Pre onboarding → Day 1 → training → follow-ups → 90 days → Step 27 PC verification' },
  { value: 'pc', label: 'PC', hint: 'Verify Step 3 / 14 / 27 and follow up every late step (Follow-1 → Follow-2)' },
];
const DEFAULT_TAB = { pc: 'pc', hr: 'onboarding', ea: 'onboarding', accounts: 'onboarding', recruiter: 'outward' };
const STAGE_LABEL = { inward: 'Inward', outward: 'Outward', onboarding: 'Onboarding' };

export default function Looker() {
  const role = auth.user?.role;
  const isAdmin = role === 'admin';
  const [params, setParams] = useSearchParams();
  const tab = STAGES.some((x) => x.value === params.get('tab')) ? params.get('tab') : (DEFAULT_TAB[role] || 'inward');
  const setTab = (v) => setParams({ tab: v }, { replace: true });
  const [scope, setScope] = useState(isAdmin || role === 'pc' ? 'all' : 'mine');
  const [range, setRange] = useState('today');
  const [custom, setCustom] = useState({ from: '', to: iso(new Date()) });
  const [f, setF] = useState({ outKey: '', outStep: '', onbKey: '', onbStep: '', inKey: '', inStep: '', pcStage: '', lateStage: '', lateStep: '' });
  const [active, setActive] = useState(null);
  const [msg, setMsg] = useState(null);
  const [follow, setFollow] = useState(null);

  const q = useMemo(() => {
    const p = new URLSearchParams({ scope, when: 'all' });
    const today = new Date();
    if (range === 'today') p.set('to', iso(today));
    // weeks run Monday → Sunday
    const mon = new Date(today); mon.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    if (range === 'week') p.set('to', iso(addD(mon, 6)));
    if (range === 'nextweek') { p.set('from', iso(addD(mon, 7))); p.set('to', iso(addD(mon, 13))); }
    if (range === 'custom') { if (custom.from) p.set('from', custom.from); if (custom.to) p.set('to', custom.to); }
    return p.toString();
  }, [scope, range, custom]);
  const { data, loading, reload } = useApi(`/tasks?${q}`, [q]);
  const { data: rescue, reload: reloadRescue } = useApi('/rescue');
  const refresh = () => { reload(); reloadRescue(); };
  const all = data || [];
  const by = (stage) => all.filter((t) => t.stage === stage);
  const inward = by('inward').filter((t) => (!f.inKey || t.record_code === f.inKey) && (!f.inStep || t.step_code === f.inStep));
  const outward = by('outward').filter((t) => (!f.outKey || t.record_code === f.outKey) && (!f.outStep || t.step_code === f.outStep));
  const onboarding = by('onboarding').filter((t) => (!f.onbKey || t.record_code === f.onbKey) && (!f.onbStep || t.step_code === f.onbStep));
  const pcAll = all.filter((t) => t.doer_role === 'pc');
  const pcRows = pcAll.filter((t) => !f.pcStage || t.stage === f.pcStage);
  const lateAll = rescue ? ['inward', 'outward', 'onboarding'].flatMap((k) => rescue[k].flatMap((b) => b.items)) : [];
  const late = lateAll.filter((x) => (!f.lateStage || x.stage === f.lateStage) && (!f.lateStep || x.step_code === f.lateStep));
  const followDue = lateAll.filter((x) => x.follow_due).length;
  const keys = (stage) => [...new Set(by(stage).map((t) => t.record_code))].sort();
  const stepsOf = (list) => [...new Map(list.map((t) => [t.step_code, { value: t.step_code, label: `Step ${t.no} – ${t.short_name}` }])).values()].sort((a, b) => a.value.localeCompare(b.value));
  const setK = (k) => (v) => setF({ ...f, [k]: v });
  const canFollow = isAdmin || role === 'pc';
  const counts = { inward: by('inward').length, outward: by('outward').length, onboarding: by('onboarding').length, pc: pcAll.length };

  const dateFilter = (
    <div className="flex flex-wrap items-center gap-2">
      <YellowSelect value={range} onChange={setRange} placeholder="All pending" options={[{ value: 'today', label: 'Due till today' }, { value: 'week', label: 'This week (Mon–Sun)' }, { value: 'nextweek', label: 'Next week (Mon–Sun)' }, { value: 'custom', label: 'Select date range…' }]} />
      {range === 'custom' && <>
        <input type="date" className="input !w-auto !py-1.5" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
        <input type="date" className="input !w-auto !py-1.5" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
      </>}
    </div>
  );
  const contact = (t) => t.mobile && (
    <span className="ml-1 inline-flex gap-1 align-middle">
      <button onClick={() => setMsg(t)} title="WhatsApp" className="text-[#1ebe5b]"><MessageCircle className="h-3.5 w-3.5" /></button>
    </span>
  );
  const stat = (label, value, tone) => (
    <div className={`rounded-sm px-4 py-3 shadow-sm ring-1 ring-slate-200 ${tone}`}>
      <div className="text-2xl font-extrabold tabular-nums text-slate-900">{value}</div>
      <div className="text-xs font-semibold uppercase text-slate-700">{label}</div>
    </div>
  );
  const hint = STAGES.find((x) => x.value === tab).hint;

  return (
    <div className="-mx-4 -my-6 min-h-full bg-[#eeeeee] px-4 py-6 sm:-mx-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Looker</h1>
          <p className="text-sm text-slate-500">{hint}</p>
        </div>
        <div className="flex items-center gap-2">
          {tab !== 'pc' && !isAdmin && <Tabs value={scope} onChange={setScope} tabs={[{ value: 'mine', label: 'My steps' }, { value: 'all', label: 'Whole team' }]} />}
          <button onClick={refresh} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50" title="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="mb-6 flex gap-0 overflow-x-auto border-b-2 border-[#2e7d32]">
        {STAGES.map((x) => (
          <button key={x.value} onClick={() => setTab(x.value)}
            className={`-mb-0.5 flex items-center gap-2 whitespace-nowrap rounded-t-md border-2 border-b-0 px-5 py-2.5 text-sm font-bold uppercase tracking-wide transition ${tab === x.value ? 'border-[#2e7d32] bg-[#4caf50] text-slate-950' : 'border-transparent text-slate-600 hover:bg-white/70'}`}>
            {x.label}
            {data && <span className={`rounded-full px-2 py-0.5 text-[11px] ${tab === x.value ? 'bg-white/80 text-slate-900' : 'bg-slate-300 text-slate-700'}`}>{counts[x.value]}</span>}
          </button>
        ))}
      </div>

      {loading && !data ? <Spinner /> : <div key={tab}>
        {tab === 'inward' && <FmsTable title="FMS Sheet 26 Recruitment – Inward" rows={inward} onOpen={setActive} stripes={['bg-[#fff2cc]', 'bg-[#b2ebf2]']}
          filters={<>
            <YellowSelect value={f.inStep} onChange={setK('inStep')} placeholder="Step Code" options={stepsOf(by('inward'))} />
            <YellowSelect value={f.inKey} onChange={setK('inKey')} placeholder="Unique Key" options={keys('inward')} />
            {dateFilter}
          </>}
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
          ]} />}

        {tab === 'outward' && <FmsTable title="FMS-26 – Outward FMS" rows={outward} onOpen={setActive} stripes={['bg-[#fff2cc]', 'bg-[#b2ebf2]']}
          filters={<>
            <YellowSelect value={f.outStep} onChange={setK('outStep')} placeholder="Step Code" options={stepsOf(by('outward'))} />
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
          ]} />}

        {tab === 'onboarding' && <FmsTable title="FMS-26 – Onboarding FMS" rows={onboarding} onOpen={setActive} stripes={['bg-white', 'bg-[#c8e6c9]']}
          filters={<>
            <YellowSelect value={f.onbStep} onChange={setK('onbStep')} placeholder="Step Code" options={stepsOf(by('onboarding'))} />
            <YellowSelect value={f.onbKey} onChange={setK('onbKey')} placeholder="Unique Key" options={keys('onboarding')} />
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
          ]} />}

        {tab === 'pc' && <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stat('Verification pending', pcAll.length, 'bg-[#c8e6c9]')}
            {stat('Late steps (team)', lateAll.length, 'bg-[#fff2cc]')}
            {stat('Follow-ups due today', followDue, followDue ? 'bg-[#ffcdd2]' : 'bg-white')}
            {stat('Not followed up yet', lateAll.filter((x) => !x.follow1_at).length, 'bg-[#b2ebf2]')}
          </div>

          <FmsTable title="PC Verification – Step 3 / 14 / 27" rows={pcRows} onOpen={setActive} stripes={['bg-white', 'bg-[#c8e6c9]']}
            filters={<>
              <YellowSelect value={f.pcStage} onChange={setK('pcStage')} placeholder="All stages" options={[{ value: 'inward', label: 'Inward (Step 3)' }, { value: 'outward', label: 'Outward (Step 14)' }, { value: 'onboarding', label: 'Onboarding (Step 27)' }]} />
              {dateFilter}
            </>}
            columns={[
              { label: 'Stage', render: (t) => STAGE_LABEL[t.stage] },
              { label: 'Unique Key', render: keyCell },
              { label: 'Name / Position', render: (t) => <>{t.title}<div className="text-xs text-slate-500">{[t.designation, t.company].filter(Boolean).join(' · ')}</div></> },
              { label: 'Step', render: (t) => `Step ${t.no} – ${t.short_name}` },
              { label: 'Planned', render: planned },
            ]} />

          <FmsTable title="Late Steps – PC Follow-up" rows={late} stripes={['bg-[#fff2cc]', 'bg-white']} actionLabel="Follow-up"
            filters={<>
              <YellowSelect value={f.lateStage} onChange={(v) => setF({ ...f, lateStage: v, lateStep: '' })} placeholder="All stages" options={[{ value: 'inward', label: 'Inward' }, { value: 'outward', label: 'Outward' }, { value: 'onboarding', label: 'Onboarding' }]} />
              <YellowSelect value={f.lateStep} onChange={setK('lateStep')} placeholder="Step Code" options={stepsOf(lateAll.filter((x) => !f.lateStage || x.stage === f.lateStage))} />
            </>}
            action={(x) => <div className="flex flex-col items-center gap-1">
              {canFollow && !(x.follow2_at && !x.follow_due) && <button onClick={() => setFollow(x)} className="font-medium text-slate-900 underline hover:text-indigo-700">Set Follow-{x.follow1_at ? 2 : 1}</button>}
              <button onClick={() => setActive({ ...x, title: x.name })} className="text-xs text-slate-600 underline">Update step</button>
            </div>}
            columns={[
              { label: 'Unique Key', render: keyCell },
              { label: 'Name', render: (x) => x.name },
              { label: 'Step', render: (x) => `Step ${x.no} – ${x.short_name}` },
              { label: 'Doer', render: (x) => x.doer_name || x.doer_role },
              { label: 'Planned', render: (x) => fmtDate(x.planned_at, false) },
              { label: 'Delay', render: (x) => <span className="font-semibold text-rose-700">{x.delay_days} {x.delay_days === 1 ? 'day' : 'days'}</span> },
              { label: 'Follow-1', render: (x) => (x.follow1_at ? <span className={x.follow_due && !x.follow2_at ? 'font-semibold text-rose-700' : ''}>{fmtDate(x.follow1_at, false)}</span> : '—') },
              { label: 'Follow-2', render: (x) => (x.follow2_at ? <span className={x.follow_due ? 'font-semibold text-rose-700' : ''}>{fmtDate(x.follow2_at, false)}</span> : '—') },
            ]} />
        </>}
      </div>}
      {active && <TaskModal task={active} onClose={() => setActive(null)} onDone={refresh} />}
      {follow && <FollowModal item={follow} onClose={() => setFollow(null)} onDone={reloadRescue} />}
      {msg && <MessageModal open candidate={{ id: msg.candidate_id, name: msg.title, mobile: msg.mobile }} onClose={() => setMsg(null)} defaultTemplate={TEMPLATE_FOR[msg.step_code] || ''} />}
    </div>
  );
}
