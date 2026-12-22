import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Download } from 'lucide-react';
import { exportUrl, fmtDate } from '../api';
import { useApi, Spinner, Empty, Button, PageHeader, Select, StatusBadge, Tabs } from '../components/ui';
import { RequirementForm, useMasters } from '../components/forms';
import { InwardShareButton, InwardShareAllButton } from '../components/InwardShare';
import JDLibrary from './JDLibrary';
import FmsSheet, { ViewSwitch } from '../components/FmsSheet';
import { StepStrip, StepLegend } from '../components/workflow';

export default function Requirements() {
  const [params, setParams] = useSearchParams();
  const section = ['jd', 'list'].includes(params.get('view')) ? params.get('view') : 'sheet';
  const setSection = (v) => setParams(v === 'sheet' ? {} : { view: v }, { replace: true });
  const [status, setStatus] = useState(params.get('status') || 'Open');
  const [company, setCompany] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const { names } = useMasters();
  const nav = useNavigate();
  const { data, loading, reload } = useApi(`/requirements?status=${status}&company=${encodeURIComponent(company)}&q=${encodeURIComponent(q)}`, [status, company, q]);

  return (
    <div>
      <PageHeader title="Inward" subtitle={section === 'jd' ? 'JD Library – select the company, then create the Job Description or update the existing one. A new requirement for the same company + profile picks it up automatically.'
          : section === 'sheet' ? 'Inward FMS – every requirement with all steps: Planned, Actual, Status and Delay (days).'
          : 'Vacancies raised by HODs. JD comes from the JD Library. Each one runs Step 1 (Checklist) → Step 2 (Job posting) → Step 3 (PC verification).'}
        actions={section !== 'jd' && <>
          <InwardShareAllButton />
          <a href={exportUrl('requirements')}><Button variant="secondary" icon={Download}>Export</Button></a>
          <Button icon={Plus} onClick={() => setOpen(true)}>New requirement</Button>
        </>} />
      <ViewSwitch value={section} onChange={setSection} options={[['sheet', 'Step sheet (FMS)'], ['list', 'Requirements list'], ['jd', 'JD Library']]} />
      {section === 'jd' ? <JDLibrary embedded /> : section === 'sheet' ? <FmsSheet stage="inward" /> : <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={status} onChange={setStatus} tabs={[{ value: 'Open', label: 'Open' }, { value: 'On Hold', label: 'On hold' }, { value: 'Closed', label: 'Closed' }, { value: '', label: 'All' }]} />
        <div className="w-52"><Select value={company} onChange={(e) => setCompany(e.target.value)} placeholder="All companies" options={names('company')} /></div>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search designation, IN-no, requested by…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {loading && !data ? <Spinner /> : !data.length ? <Empty /> : (
        <div className="card overflow-x-auto">
          <div className="border-b border-slate-100 px-3 py-2"><StepLegend /></div>
          <table className="w-full">
            <thead><tr>
              <th className="th">ID</th><th className="th">Inward entry date</th><th className="th">Position</th><th className="th">Requested by</th><th className="th">Salary</th>
              <th className="th">Steps (1–3)</th><th className="th text-right">Candidates</th><th className="th text-right">Filled</th><th className="th">Status</th><th className="th">Send</th>
            </tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/requirements/${r.id}`)}>
                  <td className="td"><Link to={`/requirements/${r.id}`} className="link">{r.code}</Link></td>
                  <td className="td whitespace-nowrap text-sm text-slate-600">{fmtDate(r.request_date, false)}</td>
                  <td className="td"><div className="font-medium text-slate-800">{r.designation}</div><div className="text-xs text-slate-500">{r.company}</div></td>
                  <td className="td text-sm">{r.requirement_by}</td>
                  <td className="td whitespace-nowrap text-sm">{r.salary_range || '—'}</td>
                  <td className="td"><StepStrip flow={r.flow} /><div className="mt-1 text-xs text-slate-400">{r.pending_step || 'sourcing'}</div></td>
                  <td className="td text-right tabular-nums">{r.total_candidates}<span className="text-xs text-slate-400"> ({r.active_candidates} active)</span></td>
                  <td className="td text-right tabular-nums">{r.filled}/{r.openings}</td>
                  <td className="td"><div className="flex flex-col gap-1"><StatusBadge value={r.status} />{r.priority !== 'Normal' && <StatusBadge value={r.priority} />}</div></td>
                  <td className="td" onClick={(e) => e.stopPropagation()}>{r.status === 'Open' && <InwardShareButton r={r} size="sm" label="WhatsApp" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </>}
      {open && <RequirementForm open onClose={() => setOpen(false)} onSaved={(r) => { reload(); if (r?.id) nav(`/requirements/${r.id}?share=1`); }} />}
    </div>
  );
}
