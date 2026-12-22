import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, X, Pencil, FileText, Link2, AlertTriangle, RotateCcw, FileSpreadsheet, ArrowRight } from 'lucide-react';
import { api, fmtDate, fileUrl } from '../api';
import { useApi, Spinner, Empty, Button, Tabs, Modal, Field, Select, Badge, ErrorBox, toast } from './ui';
import { useMasters } from './forms';
import RequirementSelect from './RequirementSelect';

// Outward → Review queue: applicants captured automatically (portal scraper, webhook, Excel, CVs).
// HR checks each one (or a selection) and only then moves it to Outward – so wrong data never reaches the Outward sheet.

const EDIT = [['name', 'Name *'], ['mobile', 'Mobile *'], ['email', 'Email'], ['current_company', 'Current company'], ['experience_years', 'Experience (years)'],
  ['current_ctc', 'Current salary'], ['expected_ctc', 'Expected salary'], ['notice_period', 'Notice period'], ['location', 'Location'], ['qualification', 'Qualification'],
  ['skills', 'Skills'], ['resume_url', 'Resume link']];

function useReqs() {
  const [reqs, setReqs] = useState([]);
  useEffect(() => { api('/requirements').then(setReqs).catch(() => {}); }, []);
  return reqs;
}

function problems(r) {
  return [!r.name && 'name', String(r.mobile || '').length !== 10 && 'mobile', !r.source && 'platform', !r.requirement_id && 'requirement'].filter(Boolean);
}

function EditModal({ row, reqs, onClose, onSaved }) {
  const { names } = useMasters();
  const [f, setF] = useState(() => Object.fromEntries([...EDIT.map(([k]) => [k, row[k] ?? '']), ['source', row.source || ''], ['requirement_id', row.requirement_id || '']]));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (move) => {
    setBusy(true); setErr(null);
    try {
      await api(`/intake/${row.id}`, { method: 'PUT', body: { ...f, mobile: String(f.mobile).replace(/\D/g, '').slice(-10) } });
      if (move) {
        const x = await api('/intake/approve', { method: 'POST', body: { ids: [row.id] } });
        if (x.errors.length) { setErr(x.errors[0].error); onSaved(false); return; }
        toast(`Moved to Outward as ${x.created[0].code}`);
      } else toast('Saved');
      onSaved(true);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const cv = row.resume_path ? fileUrl(row.resume_path) : row.resume_url;
  return (
    <Modal open wide sticky onClose={onClose} title={`Check entry – ${row.name || row.mobile || '#' + row.id}`}
      footer={<><Button variant="secondary" onClick={() => save(false)} loading={busy}>Save</Button><Button icon={ArrowRight} onClick={() => save(true)} loading={busy}>Save & move to Outward</Button></>}>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-slate-500">
        <span>Captured {fmtDate(row.created_at)} · {row.channel || 'auto'}</span>
        {cv && <a className="link inline-flex items-center gap-1" href={cv} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />Open CV</a>}
      </div>
      {row.existing?.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-800">
          This mobile is already in Outward: {row.existing.map((e) => <Link key={e.id} className="link ml-1" to={`/candidates/${e.id}`} target="_blank">{e.code} ({e.designation || 'no requirement'}, {e.status})</Link>)}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Requirement (Inward) *"><RequirementSelect reqs={reqs} value={f.requirement_id} onChange={set('requirement_id')} placeholder="— Select requirement —" /></Field>
        <Field label="Platform (candidate from) *"><Select value={f.source} onChange={set('source')} placeholder="Select" options={names('source')} /></Field>
        {EDIT.map(([k, l]) => <Field key={k} label={l}><input className="input" value={f[k]} onChange={set(k)} /></Field>)}
      </div>
      <div className="mt-3"><ErrorBox error={err} /></div>
    </Modal>
  );
}

export default function IntakeQueue({ onImport }) {
  const [status, setStatus] = useState('pending');
  const [q, setQ] = useState('');
  const { data, loading, reload } = useApi(`/intake?status=${status}&q=${encodeURIComponent(q)}`, [status, q]);
  const reqs = useReqs();
  const [picked, setPicked] = useState([]);
  const [edit, setEdit] = useState(null);
  const [bulkReq, setBulkReq] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const rows = data?.rows || [];
  const counts = data?.counts || {};
  useEffect(() => setPicked([]), [status, q]);
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const approve = async (ids) => {
    setBusy(true); setResult(null);
    try {
      const x = await api('/intake/approve', { method: 'POST', body: { ids, requirement_id: bulkReq || null } });
      toast(`${x.created.length} moved to Outward${x.errors.length ? `, ${x.errors.length} need a fix` : ''}`);
      if (x.errors.length) setResult(x.errors);
      setPicked([]); reload();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const reject = async (ids) => {
    const remark = window.prompt(`Reject ${ids.length} entr${ids.length > 1 ? 'ies' : 'y'}? Reason (optional):`, '');
    if (remark === null) return;
    await api('/intake/reject', { method: 'POST', body: { ids, remark } });
    toast('Rejected'); setPicked([]); reload();
  };
  const restore = async (id) => { await api(`/intake/${id}/restore`, { method: 'POST' }); reload(); };
  const setReq = async (r, requirement_id) => { await api(`/intake/${r.id}`, { method: 'PUT', body: { requirement_id: requirement_id || null } }); reload(); };

  return (
    <div>
      <div className="mb-3 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
        Applicants captured automatically (job-portal capture, webhook, Excel, CVs) wait here. Check each one – or tick many – and move them to Outward. Nothing reaches the Outward sheet until it is checked here.
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Tabs value={status} onChange={setStatus} tabs={[{ value: 'pending', label: 'To check', count: counts.pending || 0 }, { value: 'approved', label: 'Moved to Outward', count: counts.approved || 0 }, { value: 'rejected', label: 'Rejected', count: counts.rejected || 0 }]} />
        <input className="input !w-64" placeholder="Search name, mobile, email, platform…" value={q} onChange={(e) => setQ(e.target.value)} />
        {onImport && <Button variant="secondary" icon={FileSpreadsheet} onClick={onImport}>Add Excel / CVs to queue</Button>}
      </div>

      {status === 'pending' && picked.length > 0 && (
        <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-indigo-200 bg-white p-2.5 shadow">
          <b className="text-sm">{picked.length} selected</b>
          <div className="w-72"><RequirementSelect reqs={reqs} value={bulkReq} onChange={(e) => setBulkReq(e.target.value)} placeholder="Requirement for rows without one" /></div>
          <Button icon={CheckCheck} loading={busy} onClick={() => approve(picked)}>Move {picked.length} to Outward</Button>
          <Button variant="secondary" icon={X} onClick={() => reject(picked)}>Reject</Button>
          <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => setPicked([])}>Clear</button>
        </div>
      )}
      {result && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900">
          <div className="mb-1 font-medium">Not moved – fix these and try again:</div>
          {result.map((e) => <div key={e.id}>• {e.name || `#${e.id}`}: {e.error}</div>)}
          <button type="button" className="mt-1 text-xs underline" onClick={() => setResult(null)}>Hide</button>
        </div>
      )}

      {loading && !data ? <Spinner /> : !rows.length ? <Empty text={status === 'pending' ? 'Nothing to check. New captures from the job portals appear here.' : 'Nothing here.'} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead><tr>
              {status === 'pending' && <th className="th w-8"><input type="checkbox" className="h-4 w-4" checked={picked.length === rows.length} onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.id) : [])} /></th>}
              <th className="th">Captured</th><th className="th">Candidate</th><th className="th">Platform</th><th className="th">Experience / salary</th>
              <th className="th">Requirement</th><th className="th">CV</th><th className="th">Check</th><th className="th" />
            </tr></thead>
            <tbody>{rows.map((r) => {
              const miss = problems(r);
              const cv = r.resume_path ? fileUrl(r.resume_path) : r.resume_url;
              return (
                <tr key={r.id} className={picked.includes(r.id) ? 'bg-indigo-50/60' : 'hover:bg-slate-50'}>
                  {status === 'pending' && <td className="td"><input type="checkbox" className="h-4 w-4" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} /></td>}
                  <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDate(r.created_at)}<div className="text-[11px] text-slate-400">{r.channel}</div></td>
                  <td className="td"><div className="text-sm font-medium text-slate-800">{r.name || '—'}</div><div className="text-xs text-slate-500">{r.mobile || 'no mobile'}{r.email ? ` · ${r.email}` : ''}</div>
                    <div className="text-[11px] text-slate-400">{[r.location, r.qualification].filter(Boolean).join(' · ')}</div></td>
                  <td className="td text-sm">{r.source || '—'}</td>
                  <td className="td text-xs text-slate-600">{r.experience_years != null ? `${r.experience_years} yrs` : '—'}{r.current_company ? ` · ${r.current_company}` : ''}<div>{[r.current_ctc, r.expected_ctc].filter(Boolean).join(' → ')}</div></td>
                  <td className="td min-w-[220px]">
                    {status === 'pending'
                      ? <RequirementSelect reqs={reqs} value={r.requirement_id || ''} onChange={(e) => setReq(r, e.target.value)} placeholder="— Select —" />
                      : <span className="text-sm">{r.designation ? `${r.designation} – ${r.company}` : '—'}</span>}
                  </td>
                  <td className="td">{cv ? <a className="link inline-flex items-center gap-1 text-sm" href={cv} target="_blank" rel="noreferrer">{r.resume_path ? <FileText className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}CV</a> : <span className="text-xs text-slate-400">none</span>}</td>
                  <td className="td text-xs">
                    {status === 'approved' ? (r.cand_code ? <Link className="link" to={`/candidates/${r.candidate_id}`}>{r.cand_code}</Link> : '—')
                      : status === 'rejected' ? <span className="text-slate-500">{r.remark || 'Rejected'}</span>
                      : <div className="flex flex-col gap-1">
                        {miss.length ? <Badge color="amber">Missing {miss.join(', ')}</Badge> : <Badge color="green">Ready</Badge>}
                        {r.existing?.length > 0 && <span className="inline-flex items-center gap-1 text-amber-700" title={r.existing.map((e) => `${e.code} ${e.designation || ''} (${e.status})`).join('\n')}><AlertTriangle className="h-3.5 w-3.5" />In Outward: {r.existing.map((e) => e.code).join(', ')}</span>}
                      </div>}
                  </td>
                  <td className="td whitespace-nowrap">
                    {status === 'pending' && <>
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(r)}>Check</Button>
                      <Button size="sm" variant="secondary" icon={ArrowRight} disabled={miss.length > 0} onClick={() => approve([r.id])}>Outward</Button>
                      <Button size="sm" variant="ghost" icon={X} onClick={() => reject([r.id])} title="Reject" />
                    </>}
                    {status === 'rejected' && <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => restore(r.id)}>Restore</Button>}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {edit && <EditModal row={edit} reqs={reqs} onClose={() => setEdit(null)} onSaved={(close) => { reload(); if (close) setEdit(null); }} />}
    </div>
  );
}
