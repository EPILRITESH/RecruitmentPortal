import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, MessageCircle } from 'lucide-react';
import { fmtDate, api, fileUrl } from '../api';
import { useApi, Tabs, Spinner, Empty, Select, Modal, Button, Badge, toast } from './ui';
import { TaskModal, FLOW_STATUS, InterviewFormPanel } from './workflow';
import { useMasters, EditOutward } from './forms';
import MessageModal from './MessageModal';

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

// AI Score (Outward): candidate CV vs the Inward requirement's JD – only for the job portals
const AI_SOURCES = ['WORK INDIA', 'APNA JOB', 'LINKEDIN'];
const scoreTone = (n) => (n >= 70 ? 'bg-emerald-600 text-white' : n >= 45 ? 'bg-amber-400 text-slate-900' : 'bg-rose-600 text-white');
const parseJson = (x) => { try { return x ? JSON.parse(x) : {}; } catch { return {}; } };

function AiScoreCell({ row, onDone }) {
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const info = parseJson(row.ai_summary);
  const eligible = AI_SOURCES.includes(String(row.source || '').toUpperCase().trim()) || !!row.has_cv || row.ai_score != null;
  if (!eligible) return <span className="text-slate-300" title="No CV in the portal yet">—</span>;
  const score = async () => {
    setBusy(true);
    try {
      const r = await api(`/candidates/${row.id}/ai-score`, { method: 'POST' });
      if (r.error) toast(r.error, 'error'); else toast(`${row.code}: AI Score ${r.score} (${r.verdict})`);
      onDone();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  if (busy) return <span className="text-[11px] text-slate-500">Scoring…</span>;
  const cvLink = row.resume_path ? fileUrl(row.resume_path) : row.resume_url;
  if (row.ai_score != null) {
    return <>
      <button onClick={() => setShow(true)} title="See why" className={`min-w-[2.25rem] rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums ${scoreTone(row.ai_score)}`}>{row.ai_score}</button>
      {show && <Modal open title={`AI Score ${row.ai_score}/100 – ${row.name}`} onClose={() => setShow(false)}
        footer={<><Button variant="secondary" onClick={() => { setShow(false); score(); }}>Score again</Button><Button onClick={() => setShow(false)}>Close</Button></>}>
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2"><Badge color={row.ai_score >= 70 ? 'green' : row.ai_score >= 45 ? 'amber' : 'red'}>{info.verdict || '—'}</Badge>
            <Badge>CV vs {info.jd || 'JD'}</Badge>{info.at && <Badge>Scored {fmtDate(info.at)}</Badge>}</div>
          {info.breakdown && <div className="grid gap-1.5 rounded-lg bg-slate-50 p-3">
            {[['skills', 'Skills', 30], ['experience', 'Experience', 30], ['qualification', 'Qualification', 20], ['other', 'Location / salary / notice', 20]].map(([k, label, max]) => (
              <div key={k} className="flex items-center gap-2 text-xs">
                <span className="w-40 shrink-0 text-slate-600">{label}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.round(((info.breakdown[k] || 0) / max) * 100)}%` }} /></span>
                <span className="w-12 text-right font-semibold tabular-nums text-slate-700">{info.breakdown[k] ?? 0}/{max}</span>
              </div>))}
          </div>}
          {info.summary && <p className="text-slate-700">{info.summary}</p>}
          {!!info.strengths?.length && <div><div className="font-semibold text-emerald-700">Matches</div><ul className="list-disc pl-5 text-slate-700">{info.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {!!info.gaps?.length && <div><div className="font-semibold text-rose-700">Gaps</div><ul className="list-disc pl-5 text-slate-700">{info.gaps.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {cvLink && <a className="link inline-block text-xs" href={cvLink} target="_blank" rel="noreferrer">Open CV{row.resume_path ? ' (saved in portal)' : ' (Google Drive)'}</a>}
        </div>
      </Modal>}
    </>;
  }
  if (info.error) return <button onClick={score} title={`${info.error} – click to try again`} className="text-[11px] font-medium text-amber-700 underline">CV issue ⟳</button>;
  return <button onClick={score} className="whitespace-nowrap text-[11px] font-medium text-indigo-700 underline">Get score</button>;
}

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

// Step 6 already done: show what the candidate filled in the interview form
function FormViewer({ instId, title, onClose }) {
  const [form, setForm] = useState(null);
  const load = () => api(`/tasks/${instId}/form`).then(setForm).catch(() => setForm({ form_at: null, form_data: {} }));
  useEffect(() => { load(); }, [instId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open wide onClose={onClose} title={`Step 6 · Interview form – ${title}`} footer={<Button onClick={onClose}>Close</Button>}>
      <InterviewFormPanel form={form} reload={load} done />
    </Modal>
  );
}

function Cells({ f, onOpen, onWhatsApp, onView }) {
  const st = f?.status || 'na';
  const pending = st === 'progress' || st === 'late';
  const label = st === 'done' || st === 'rejected' ? (f.result || FLOW_STATUS[st].label) : FLOW_STATUS[st].label.replace(' (late)', '');
  const tone = st === 'done' && isHold(f.result) ? 'bg-yellow-300 text-slate-900' : STATUS_CELL[st];
  const b = 'border-b border-slate-200 px-2 py-1.5 whitespace-nowrap';
  return [
    <td key="p" className={`${b} border-l-2 border-l-slate-500 ${st === 'na' ? 'text-slate-300' : ''}`}>{f?.planned_at ? fmtDate(f.planned_at) : ''}</td>,
    <td key="a" className={`${b} border-l border-l-slate-200`}>{f?.actual_at ? fmtDate(f.actual_at) : ''}</td>,
    <td key="s" className={`${b} border-l border-l-slate-200 p-0.5`}>
      <span className="flex items-center gap-1">
        <span onClick={pending ? onOpen : onView && st !== 'na' && st !== 'pending' ? onView : undefined} title={pending ? 'Click to update this step' : onView ? 'Click to see the interview form' : undefined}
          className={`block flex-1 rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${tone} ${pending || (onView && st !== 'na' && st !== 'pending') ? 'cursor-pointer underline' : ''}`}>{label}</span>
        {pending && onWhatsApp && <button onClick={onWhatsApp} title="Send interview form on WhatsApp" className="rounded p-0.5 text-[#1ebe5b] hover:bg-emerald-50"><MessageCircle className="h-4 w-4" /></button>}
      </span>
    </td>,
    <td key="d" className={`${b} border-l border-l-slate-200 text-center tabular-nums ${f?.delay_days > 0 ? 'bg-rose-200 font-semibold text-rose-800' : 'text-slate-400'}`}>
      {f?.delay_days > 0 ? f.delay_days : f?.delay_days === 0 ? '0' : ''}
    </td>,
  ];
}

// Outward status tabs (server: OUT_STATUS in routes/mis.js)
const OUT_TABS = [['all', 'All'], ['open', 'Open'], ['closed', 'Closed'], ['future', 'Future'], ['hold', 'Hold'], ['selected', 'Selected'],
  ['joined', 'Joined'], ['rejected', 'Rejected'], ['dropped', 'Dropped'], ['left', 'Left / Not joined']];

/** stage = inward | outward | onboarding */
export default function FmsSheet({ stage, defaultStatus = 'all' }) {
  const [status, setStatus] = useState(defaultStatus);
  const [source, setSource] = useState('');
  const [company, setCompany] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(300);
  const [step, setStep] = useState(''); // Outward: pending at this step
  const [late, setLate] = useState(false); // Outward: only rows with a late pending step
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { names } = useMasters();
  const { data, loading, reload } = useApi(`/fms/${stage}?status=${status}&source=${encodeURIComponent(source)}&company=${encodeURIComponent(company)}&q=${encodeURIComponent(q)}&limit=${limit}&step=${step}&late=${late ? 1 : ''}&from=${from}&to=${to}`, [stage, status, source, company, q, limit, step, late, from, to]);
  const [steps0, setSteps0] = useState([]); // keep the step list while loading
  useEffect(() => { if (data?.steps?.length) setSteps0(data.steps); }, [data]);
  const counts = data?.counts;
  const stepCount = Object.fromEntries((data?.stepCounts || []).map((x) => [x.code, x]));
  const filtered = status !== defaultStatus || source || company || q || step || late || from || to;
  const clear = () => { setStatus(defaultStatus); setSource(''); setCompany(''); setQ(''); setStep(''); setLate(false); setFrom(''); setTo(''); };
  const [task, setTask] = useState(null);
  const [editId, setEditId] = useState(null); // outward entry being edited
  const [waFor, setWaFor] = useState(null); // Step 6: send the interview form link on WhatsApp
  const [viewForm, setViewForm] = useState(null); // Step 6 done: see the filled form
  const open = (row, s) => {
    const c = row.cells[s.code];
    setTask({ ...c, step_code: s.code, step_name: s.full, short_name: s.name, options: s.options, fields: s.fields, no: s.no, title: row.name, record_code: row.code, designation: row.designation, company: row.company });
  };
  const rows = data?.rows || [];
  const split = stage === 'outward'; // Outward: Unique key | Name | AI score as separate columns

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {stage === 'outward' ? (
          <Tabs value={status} onChange={setStatus} tabs={OUT_TABS.map(([value, label]) => ({ value, label, count: counts?.[value] }))} />
        ) : <Tabs value={status} onChange={setStatus} tabs={[{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} />}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {stage === 'outward' && <>
          <select className="input !w-64" value={step} onChange={(e) => setStep(e.target.value)} title="Show candidates waiting at this step">
            <option value="">All steps (pending at any step)</option>
            {steps0.map((s) => {
              const c = stepCount[s.code];
              return <option key={s.code} value={s.code}>Step {s.no} – {s.name}{c ? ` (${c.n} pending${c.late ? `, ${c.late} late` : ''})` : ' (0)'}</option>;
            })}
          </select>
          <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" className="h-4 w-4 accent-red-600" checked={late} onChange={(e) => setLate(e.target.checked)} />Late only</label>
          <div className="flex items-center gap-1.5 text-sm text-slate-500" title="Outward entry date">
            Entry<input type="date" className="input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
            to<input type="date" className="input !w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </>}
        <div className="w-48"><Select value={company} onChange={(e) => setCompany(e.target.value)} placeholder="All companies" options={names('company')} /></div>
        {stage !== 'inward' && <div className="w-44"><Select value={source} onChange={(e) => setSource(e.target.value)} placeholder="All platforms" options={names('source')} /></div>}
        <input className="input !w-56" placeholder="Search ID, name, mobile…" value={q} onChange={(e) => setQ(e.target.value)} />
        {filtered && <button type="button" className="text-sm text-indigo-600 hover:underline" onClick={clear}>Clear filters</button>}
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
                {split ? <>
                  <th rowSpan={2} className="sticky left-0 z-20 w-[84px] min-w-[84px] border-b border-r border-slate-400 bg-[#f1c232] px-2 py-1.5 text-left font-bold uppercase text-slate-900">Unique key</th>
                  <th rowSpan={2} className="sticky left-[84px] z-20 w-[190px] min-w-[190px] border-b border-r border-slate-400 bg-[#f1c232] px-2 py-1.5 text-left font-bold uppercase text-slate-900">Name</th>
                  <th rowSpan={2} title="Candidate CV vs the requirement's JD (or its details when there is no JD)" className="sticky left-[274px] z-20 w-[78px] min-w-[78px] border-b border-r-2 border-slate-400 border-r-slate-600 bg-[#b4a7d6] px-2 py-1.5 text-center font-bold uppercase text-slate-900">AI score</th>
                  <th rowSpan={2} title="When this outward entry was added" className="min-w-[118px] whitespace-nowrap border-b border-r border-slate-400 bg-[#9fc5e8] px-2 py-1.5 text-left font-bold uppercase text-slate-900">Timestamp</th>
                </> : <th rowSpan={2} className="sticky left-0 z-20 min-w-[220px] border-b border-r border-slate-400 bg-[#f1c232] px-2 py-1.5 text-left font-bold uppercase text-slate-900">Unique key / Name</th>}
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
                  {split ? <>
                    <td className="sticky left-0 z-[5] w-[84px] border-b border-r border-slate-300 bg-white px-2 py-1.5"><Link className="link font-semibold" to={LINK[data.entity_type] + row.id}>{row.code}</Link></td>
                    <td className="group/name sticky left-[84px] z-[5] w-[190px] border-b border-r border-slate-300 bg-white px-2 py-1.5">
                      <button onClick={() => setEditId(row.id)} title="Edit outward entry" className="absolute right-1 top-1 rounded p-1 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-indigo-700 focus:opacity-100 group-hover/name:opacity-100"><Pencil className="h-3.5 w-3.5" /></button>
                      <div className="max-w-[165px] truncate font-medium text-slate-800" title={row.name}>{row.name}</div>
                      <div className="max-w-[180px] truncate text-[11px] text-slate-500">{[row.designation, row.source, row.status].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="sticky left-[274px] z-[5] w-[78px] border-b border-r-2 border-slate-300 border-r-slate-600 bg-[#f4f1fb] px-2 py-1.5 text-center"><AiScoreCell row={row} onDone={reload} /></td>
                    <td className="whitespace-nowrap border-b border-r border-slate-300 bg-[#f3f8fd] px-2 py-1.5 tabular-nums text-slate-700" title={row.created_at}>{row.created_at ? fmtDate(row.created_at) : '—'}</td>
                  </> : <td className="sticky left-0 z-[5] border-b border-r border-slate-300 bg-white px-2 py-1.5">
                    <Link className="link font-semibold" to={LINK[data.entity_type] + row.id}>{row.code}</Link>
                    <div className="max-w-[210px] truncate font-medium text-slate-800">{row.name}</div>
                    <div className="max-w-[210px] truncate text-[11px] text-slate-500">{[row.designation !== row.name ? row.designation : null, row.source, row.status].filter(Boolean).join(' · ')}</div>
                  </td>}
                  {data.steps.map((s) => <Cells key={s.code} f={row.flow[s.code]} onOpen={() => open(row, s)} onWhatsApp={stage === 'outward' && s.code === 'S06' ? () => setWaFor(row) : undefined}
                    onView={stage === 'outward' && s.code === 'S06' && row.cells.S06?.id ? () => setViewForm({ id: row.cells.S06?.id, title: `${row.code} · ${row.name}` }) : undefined} />)}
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
      {viewForm?.id && <FormViewer instId={viewForm.id} title={viewForm.title} onClose={() => setViewForm(null)} />}
      {waFor && <MessageModal open candidate={waFor} defaultTemplate="apply_form" defaultChannel="whatsapp" onClose={() => setWaFor(null)} />}
      {editId && <EditOutward id={editId} onClose={() => setEditId(null)} onSaved={reload} />}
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
