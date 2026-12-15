import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessageCircle, RefreshCw, Siren } from 'lucide-react';
import { auth, fmtDate } from '../api';
import { useApi, Spinner, Tabs, Badge } from '../components/ui';
import { TaskModal } from '../components/workflow';
import MessageModal from '../components/MessageModal';
import BulkStepBar from '../components/BulkStepBar';
import { FollowModal, StageGrid } from './Rescue';
import { FmsTable, YellowSelect, planned, keyCell, STAGES, TEMPLATE_FOR, iso } from './Looker';

// Rescue Board V2 = Looker + Rescue Board on one screen.
//  • Looker part: stage tabs, yellow filters, date range, My steps / Whole team, "Click here" update, WhatsApp
//  • Rescue part: Delay, Follow-1 / Follow-2 (PC), follow-up due alerts, and the RESCUE sheet grid
//    (Planned · Delay · Follow-1 · Follow-2 per step) under every stage.
const today = () => iso(new Date());
const daysLate = (p) => Math.round((Date.parse(today()) - Date.parse(String(p).slice(0, 10))) / 864e5);
const STAGE_LABEL = { inward: 'Inward', outward: 'Outward', onboarding: 'Onboarding' };
const GRID_TITLE = { inward: 'Inward FMS Rescue', outward: 'Outward FMS Rescue', onboarding: 'Onboarding FMS Rescue' };
const DEFAULT_TAB = { pc: 'pc', hr: 'onboarding', ea: 'onboarding', accounts: 'onboarding', recruiter: 'outward' };
// two boards in the menu: Recruitment (Inward, Outward, PC Step 3 / 14) and Onboarding
const BOARDS = {
  recruitment: { title: 'Rescue Board – Recruitment', tabs: ['inward', 'outward', 'pc'], stages: ['inward', 'outward'], pcSteps: 'Step 3 / 14' },
  onboarding: { title: 'Rescue Board – Onboarding', tabs: ['onboarding'], stages: ['onboarding'] },
};
const SHOW = [
  { value: '', label: 'All pending' },
  { value: 'late', label: 'Late only (Rescue)' },
  { value: 'due', label: 'Follow-up due' },
  { value: 'none', label: 'Late – not followed up' },
];

/** adds the Rescue fields (delay, follow-up due) to a Looker task row */
function withRescue(t) {
  const late = t.planned_at && t.planned_at.slice(0, 10) < today();
  const next = t.follow2_at || t.follow1_at;
  return { ...t, name: t.title, late, delay_days: late ? daysLate(t.planned_at) : 0, follow_due: late && !!next && next.slice(0, 10) <= today() };
}

export default function RescueV2({ board: boardKey = 'recruitment' }) {
  const board = BOARDS[boardKey];
  const TABS = STAGES.filter((x) => board.tabs.includes(x.value));
  const role = auth.user?.role;
  const isAdmin = role === 'admin';
  const canFollow = isAdmin || role === 'pc';
  const [params, setParams] = useSearchParams();
  const tab = board.tabs.includes(params.get('tab')) ? params.get('tab') : board.tabs.includes(DEFAULT_TAB[role]) ? DEFAULT_TAB[role] : board.tabs[board.tabs[0] === 'inward' ? 1 : 0];
  const setTab = (v) => setParams({ tab: v }, { replace: true });
  const [scope, setScope] = useState(isAdmin || role === 'pc' ? 'all' : 'mine');
  const [range, setRange] = useState('today');
  const [custom, setCustom] = useState({ from: '', to: iso(new Date()) });
  const [f, setF] = useState({ key: '', step: '', show: '', pcStage: '' });
  const [grid, setGrid] = useState(true);
  const [active, setActive] = useState(null);
  const [follow, setFollow] = useState(null);
  const [msg, setMsg] = useState(null);
  const [picked, setPicked] = useState(() => new Set()); // ticked step ids for bulk update

  const q = useMemo(() => {
    const p = new URLSearchParams({ scope, when: 'all' });
    const now = new Date();
    const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7)); // weeks run Monday → Sunday
    const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    if (range === 'today') p.set('to', iso(now));
    if (range === 'week') p.set('to', iso(addD(mon, 6)));
    if (range === 'nextweek') { p.set('from', iso(addD(mon, 7))); p.set('to', iso(addD(mon, 13))); }
    if (range === 'custom') { if (custom.from) p.set('from', custom.from); if (custom.to) p.set('to', custom.to); }
    return p.toString();
  }, [scope, range, custom]);
  const { data, loading, reload } = useApi(`/tasks?${q}`, [q]);
  const { data: rescue, reload: reloadRescue } = useApi('/rescue');
  const refresh = () => { reload(); reloadRescue(); };

  const all = (data || []).map(withRescue);
  const followDue = all.filter((t) => t.follow_due).length;
  // PC tab = PC verification steps of this board's stages only
  const stageRows = (stage) => (stage === 'pc' ? all.filter((t) => t.doer_role === 'pc' && board.stages.includes(t.stage)) : all.filter((t) => t.stage === stage));
  // late counts come from the same rows as the tab total, so Late can never be more than the total
  // (PC tab = only PC verification steps, like its table)
  const lateOf = (stage) => stageRows(stage).filter((t) => t.late);
  const gridBlocks = (k) => (rescue?.[k] || []).map((b) => ({ ...b, items: tab === 'pc' ? b.items.filter((x) => x.doer_role === 'pc') : b.items })).filter((b) => b.items.length);
  // late total of this board = the red count next to it in the menu (PC steps are already inside Inward / Outward)
  const boardLate = board.stages.reduce((n, st) => n + lateOf(st).length, 0);
  const pass = (t) => (!f.key || t.record_code === f.key) && (!f.step || t.step_code === f.step)
    && (!f.pcStage || t.stage === f.pcStage)
    && (f.show !== 'late' || t.late) && (f.show !== 'due' || t.follow_due) && (f.show !== 'none' || (t.late && !t.follow1_at));
  const rows = stageRows(tab).filter(pass);
  const keys = [...new Set(stageRows(tab).map((t) => t.record_code))].sort();
  const steps = [...new Map(stageRows(tab).map((t) => [t.step_code, { value: t.step_code, label: `Step ${t.no} – ${t.short_name}` }])).values()].sort((a, b) => a.value.localeCompare(b.value));
  const setK = (k) => (v) => setF({ ...f, [k]: v });
  const changeTab = (v) => { setF({ key: '', step: '', show: f.show, pcStage: '' }); setPicked(new Set()); setTab(v); };
  // only rows still visible stay ticked (filters / refresh can hide them)
  // checkboxes only appear once one Step Code is chosen, so a bulk update is always for one step
  const pickedRows = f.step ? rows.filter((t) => picked.has(t.id)) : [];
  const select = f.step ? {
    ids: picked,
    toggle: (id) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    toggleAll: (ids) => setPicked(new Set(ids)),
  } : null;
  const pickStep = (code) => { setF({ ...f, step: code }); setPicked((p) => new Set(rows.filter((t) => p.has(t.id) && t.step_code === code).map((t) => t.id))); };

  const contact = (t) => t.mobile && (
    <button onClick={() => setMsg(t)} title="WhatsApp" className="ml-1 align-middle text-[#1ebe5b]"><MessageCircle className="inline h-3.5 w-3.5" /></button>
  );
  const delayCell = (t) => (t.late ? <span className={`font-semibold ${t.delay_days > 7 ? 'text-rose-700' : 'text-amber-700'}`}>{t.delay_days} {t.delay_days === 1 ? 'day' : 'days'}</span> : <span className="text-emerald-700">On time</span>);
  const followCell = (at, due) => (at ? <span className={due ? 'rounded bg-rose-100 px-1 font-semibold text-rose-700' : ''}>{fmtDate(at, false)}</span> : '—');
  // Follow-1 is set from the Follow-1 column, Follow-2 from the Follow-2 column; Update column = only the step update
  const setBtn = (t, n) => <button onClick={() => setFollow(t)} className="font-medium text-rose-700 underline hover:text-rose-900">Set Follow-{n}</button>;
  const rescueCols = [
    { label: 'Delay', render: delayCell },
    { label: 'Follow-1', render: (t) => (t.follow1_at ? followCell(t.follow1_at, t.follow_due && !t.follow2_at)
      : t.late && canFollow ? setBtn(t, 1) : '—') },
    { label: 'Follow-2', render: (t) => (t.follow2_at ? followCell(t.follow2_at, t.follow_due)
      : t.follow1_at && canFollow ? setBtn(t, 2) : '—') },
  ];
  const action = (t) => <button onClick={() => setActive(t)} className="font-medium text-slate-900 underline hover:text-indigo-700">Click here</button>;
  const COLS = {
    inward: [
      { label: 'Unique Key', render: keyCell },
      { label: 'Designation', render: (t) => t.designation },
      { label: 'Requirement by', render: (t) => t.requirement_by },
      { label: 'Company', render: (t) => t.company },
      { label: 'Step', render: (t) => `Step ${t.no} – ${t.short_name}` },
      { label: 'Doer', render: (t) => t.doer_name || t.doer_role },
      { label: 'Planned', render: planned },
    ],
    outward: [
      { label: 'Unique Key', render: keyCell },
      { label: 'Name', render: (t) => <>{t.title}{contact(t)}</> },
      { label: 'Candidate from', render: (t) => t.source },
      { label: 'Step', render: (t) => `Step ${t.no} – ${t.short_name}` },
      { label: 'How', render: (t) => t.how },
      { label: 'Doer', render: (t) => t.doer_name || t.doer_role },
      { label: 'Planned', render: planned },
    ],
    onboarding: [
      { label: 'Unique Key', render: keyCell },
      { label: 'Name', render: (t) => <>{t.title}{contact(t)}</> },
      { label: 'Designation', render: (t) => t.designation },
      { label: 'Company', render: (t) => t.company },
      { label: 'Step', render: (t) => `Step ${t.no} – ${t.short_name}` },
      { label: 'Doer', render: (t) => t.doer_name || t.doer_role },
      { label: 'Planned', render: planned },
    ],
    pc: [
      { label: 'Stage', render: (t) => STAGE_LABEL[t.stage] },
      { label: 'Unique Key', render: keyCell },
      { label: 'Name / Position', render: (t) => <>{t.title}<div className="text-xs text-slate-500">{[t.designation, t.company].filter(Boolean).join(' · ')}</div></> },
      { label: 'Step', render: (t) => `Step ${t.no} – ${t.short_name}` },
      { label: 'Planned', render: planned },
    ],
  };
  const TITLE = { inward: 'Rescue – Inward FMS', outward: 'Rescue – Outward FMS', onboarding: 'Rescue – Onboarding FMS', pc: `Rescue – PC Verification (${board.pcSteps || 'Step 27'})` };
  const STRIPES = { onboarding: ['bg-white', 'bg-[#c8e6c9]'], pc: ['bg-white', 'bg-[#c8e6c9]'] };

  const stat = (label, value, tone, onClick) => (
    <button onClick={onClick} className={`rounded-sm px-4 py-3 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-slate-400 ${tone}`}>
      <div className="text-2xl font-extrabold tabular-nums text-slate-900">{value}</div>
      <div className="text-xs font-semibold uppercase text-slate-700">{label}</div>
    </button>
  );
  const late = lateOf(tab);
  const dateFilter = (
    <div className="flex flex-wrap items-center gap-2">
      <YellowSelect value={range} onChange={setRange} placeholder="All pending" options={[{ value: 'today', label: 'Due till today' }, { value: 'week', label: 'This week (Mon–Sun)' }, { value: 'nextweek', label: 'Next week (Mon–Sun)' }, { value: 'custom', label: 'Select date range…' }]} />
      {range === 'custom' && <>
        <input type="date" className="input !w-auto !py-1.5" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
        <input type="date" className="input !w-auto !py-1.5" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
      </>}
    </div>
  );
  const counts = Object.fromEntries(TABS.map((x) => [x.value, { all: stageRows(x.value).length, late: lateOf(x.value).length }]));
  const gridStages = tab === 'pc' ? board.stages : [tab];

  return (
    <div className="-mx-4 -my-6 min-h-full bg-[#eeeeee] px-4 py-6 sm:-mx-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{board.title}</h1>
          {data && rescue && <p className="mb-1 text-sm font-semibold text-rose-700">{boardLate} late step{boardLate === 1 ? '' : 's'} on this board (same as the red count in the menu){board.pcSteps ? ' – PC tab steps are part of Inward / Outward, not extra' : ''}</p>}
          <p className="max-w-3xl text-sm text-slate-500">Looker + Rescue Board together: every pending step with “Click here” to update it, its delay, and PC follow-ups.
            A step is late once its planned date has passed. PC sets Follow-1, then Follow-2 if it is still not done. Red = follow-up date reached.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge color={followDue ? 'red' : 'green'}><Siren className="h-3.5 w-3.5" />{followDue} follow-up{followDue === 1 ? '' : 's'} due</Badge>
          {tab !== 'pc' && !isAdmin && <Tabs value={scope} onChange={setScope} tabs={[{ value: 'mine', label: 'My steps' }, { value: 'all', label: 'Whole team' }]} />}
          <button onClick={refresh} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50" title="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="mb-6 flex gap-0 overflow-x-auto border-b-2 border-[#2e7d32]">
        {TABS.map((x) => (
          <button key={x.value} onClick={() => changeTab(x.value)}
            className={`-mb-0.5 flex items-center gap-2 whitespace-nowrap rounded-t-md border-2 border-b-0 px-5 py-2.5 text-sm font-bold uppercase tracking-wide transition ${tab === x.value ? 'border-[#2e7d32] bg-[#4caf50] text-slate-950' : 'border-transparent text-slate-600 hover:bg-white/70'}`}>
            {x.label}
            {data && <span className={`rounded-full px-2 py-0.5 text-[11px] ${tab === x.value ? 'bg-white/80 text-slate-900' : 'bg-slate-300 text-slate-700'}`}>{counts[x.value].all}</span>}
            {rescue && counts[x.value].late > 0 && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] text-white" title={x.value === 'pc' ? 'Late PC steps – already counted in Inward / Outward' : 'Late (Rescue)'}>{counts[x.value].late}</span>}
          </button>
        ))}
      </div>

      {(loading && !data) || !rescue ? <Spinner /> : <div key={tab}>
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stat(tab === 'pc' ? 'Verification pending' : 'Pending (selected dates)', stageRows(tab).length, 'bg-[#c8e6c9]', () => setK('show')(''))}
          {stat('Late steps (Rescue)', late.length, 'bg-[#fff2cc]', () => setK('show')('late'))}
          {stat('Follow-ups due', late.filter((x) => x.follow_due).length, late.some((x) => x.follow_due) ? 'bg-[#ffcdd2]' : 'bg-white', () => setK('show')('due'))}
          {stat('Late – not followed up', late.filter((x) => !x.follow1_at).length, 'bg-[#b2ebf2]', () => setK('show')('none'))}
        </div>

        {!f.step && rows.length > 0 && <p className="mb-2 text-sm text-slate-600">To mark steps as done with checkboxes, first choose a step in the yellow <b>Step Code</b> filter.</p>}
        <FmsTable title={TITLE[tab]} rows={rows} stripes={STRIPES[tab] || ['bg-[#fff2cc]', 'bg-[#b2ebf2]']} actionLabel="Update" action={action} select={select}
          filters={<>
            <YellowSelect value={f.show} onChange={setK('show')} placeholder="All pending" options={SHOW.slice(1)} />
            {tab === 'pc' && <YellowSelect value={f.pcStage} onChange={setK('pcStage')} placeholder="All stages" options={[{ value: 'inward', label: 'Inward (Step 3)' }, { value: 'outward', label: 'Outward (Step 14)' }]} />}
            <YellowSelect value={f.step} onChange={(v) => { setPicked(new Set()); setK('step')(v); }} placeholder="Step Code" options={steps} />
            <YellowSelect value={f.key} onChange={setK('key')} placeholder="Unique Key" options={keys} />
            {dateFilter}
          </>}
          columns={[...COLS[tab], ...rescueCols]} />

        <BulkStepBar rows={pickedRows} onClear={() => setPicked(new Set())} onPickStep={pickStep}
          onDone={(failedIds) => { setPicked(new Set(failedIds)); refresh(); }} />

        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">Rescue sheet – late steps by step (Planned · Delay · Follow-1 · Follow-2)</h2>
          <button onClick={() => setGrid(!grid)} className="text-sm text-slate-600 underline">{grid ? 'Hide' : 'Show'}</button>
        </div>
        {grid && (gridStages.every((k) => !gridBlocks(k).length)
          ? <div className="mb-8 rounded-sm bg-white p-6 text-center text-sm text-slate-400 ring-1 ring-slate-200">Nothing is late here – great job!</div>
          : gridStages.map((k) => <StageGrid key={k} title={GRID_TITLE[k]} blocks={gridBlocks(k)} onFollow={setFollow} onUpdate={setActive} canFollow={canFollow} />))}
      </div>}

      {active && <TaskModal task={{ ...active, title: active.title || active.name }} onClose={() => setActive(null)} onDone={refresh} />}
      {follow && <FollowModal item={follow} onClose={() => setFollow(null)} onDone={refresh} />}
      {msg && <MessageModal open candidate={{ id: msg.candidate_id, name: msg.title, mobile: msg.mobile }} onClose={() => setMsg(null)} defaultTemplate={TEMPLATE_FOR[msg.step_code] || ''} />}
    </div>
  );
}
