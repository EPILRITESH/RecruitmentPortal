import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, X, Pencil, FileText, Link2, AlertTriangle, RotateCcw, FileSpreadsheet, ArrowRight, Upload } from 'lucide-react';
import { api, fmtDate, fileUrl } from '../api';
import { useApi, Spinner, Empty, Button, Tabs, Modal, Field, Select, Badge, ErrorBox, toast } from './ui';
import { useMasters, pdfPageImage } from './forms';
import RequirementSelect from './RequirementSelect';

// Outward → Review queue: applicants captured automatically (portal scraper, webhook, Excel, CVs).
// HR checks each one (or a selection) and only then moves it to Outward – so wrong data never reaches the Outward sheet.

// details captured from the job portal that are not on the Outward form – shown read-only, saved on the candidate
const EXTRA = [['current_company', 'Current company'], ['experience_years', 'Experience (years)'], ['current_ctc', 'Current salary'], ['expected_ctc', 'Expected salary'],
  ['notice_period', 'Notice period'], ['location', 'Location'], ['qualification', 'Qualification'], ['skills', 'Skills']];

function useReqs() {
  const [reqs, setReqs] = useState([]);
  useEffect(() => { api('/requirements').then(setReqs).catch(() => {}); }, []);
  return reqs;
}

// the job name on WorkIndia / Apna the candidate applied for (sent by the extension)
function appliedFor(r) {
  try { return r.raw ? String(JSON.parse(r.raw).job_title || '').split('|')[0].trim() : ''; } catch { return ''; }
}

function problems(r) {
  return [!(r.resume_path || r.resume_url) && 'resume', !r.name && 'name', String(r.mobile || '').length !== 10 && 'mobile', !r.source && 'candidate from', !r.requirement_id && 'requirement'].filter(Boolean);
}

// Same form as Outward → Add candidate, filled from the capture; HR checks it and submits.
function EditModal({ row, reqs, onClose, onSaved }) {
  const { names, masters } = useMasters();
  const [f, setF] = useState(() => ({
    sr_no: row.sr_no || '', requirement_id: row.requirement_id || '', name: row.name || '', mobile: row.mobile || '',
    source: row.source || '', consultancy_email: row.consultancy_email || '', email: row.email || '',
  }));
  const [file, setFile] = useState(null);
  const [dups, setDups] = useState(row.existing || []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { if (!row.sr_no) api('/candidates/next-sr').then((x) => setF((y) => ({ ...y, sr_no: y.sr_no || x.sr_no }))).catch(() => {}); }, [row.sr_no]);
  useEffect(() => {
    const src = (masters.source || []).find((x) => x.name === f.source);
    if (src?.email && !f.consultancy_email) setF((x) => ({ ...x, consultancy_email: src.email }));
  }, [f.source, masters]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const m = String(f.mobile || '').replace(/\D/g, '');
    if (m.length < 10) return setDups([]);
    const t = setTimeout(() => api(`/candidates/check-duplicate?mobile=${m}`).then(setDups).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [f.mobile]);
  const hasCv = !!(file || row.resume_path || row.resume_url);
  const cv = row.resume_path ? fileUrl(row.resume_path) : row.resume_url;

  const save = async (move) => {
    setErr(null);
    if (move) {
      const miss = [!hasCv && 'Resume', !f.sr_no && 'SR NO', !f.requirement_id && 'Requirement (Inward)', !f.name && 'Name',
        String(f.mobile).replace(/\D/g, '').length < 10 && 'Mobile no', !f.source && 'Candidate from'].filter(Boolean);
      if (miss.length) return setErr(`Fill: ${miss.join(', ')}`);
    }
    setBusy(true);
    try {
      await api(`/intake/${row.id}`, { method: 'PUT', body: { ...f, mobile: String(f.mobile).replace(/\D/g, '').slice(-10) } });
      if (file) {
        const form = new FormData(); form.append('resume', file);
        const img = await pdfPageImage(file); if (img) form.append('resume_image', img);
        await api(`/intake/${row.id}/resume`, { method: 'POST', form });
      }
      if (move) {
        const x = await api('/intake/approve', { method: 'POST', body: { ids: [row.id] } });
        if (x.errors.length) { setErr(x.errors[0].error); onSaved(false); return; }
        const ai = x.created[0].ai;
        toast(`Moved to Outward as ${x.created[0].code}${ai?.score != null ? ` · AI Score ${ai.score}` : ''}`);
      } else toast('Saved');
      onSaved(true);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const extra = EXTRA.filter(([k]) => row[k] != null && row[k] !== '');
  let pageText = null;
  try { pageText = row.raw ? JSON.parse(row.raw).page_text : null; } catch { pageText = null; }
  return (
    <Modal open wide sticky onClose={onClose} title={`Outward form – check entry (${row.source || 'auto'})`}
      footer={<><Button variant="secondary" onClick={() => save(false)} loading={busy}>Save (check later)</Button><Button icon={ArrowRight} onClick={() => save(true)} loading={busy}>{busy && file ? 'Saving & scoring CV…' : 'Submit to Outward'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Resume attached *" className="sm:col-span-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 p-4 hover:border-indigo-400">
            <Upload className="h-6 w-6 text-indigo-500" />
            <div className="text-sm">
              <div className="font-medium text-slate-800">{file ? file.name : hasCv ? 'CV received from the portal – choose a file only to replace it' : 'Upload resume (PDF / Word / photo, max 10 MB)'}</div>
              <div className="text-xs text-slate-500">On Submit the CV is saved and scored (AI Score) against the JD. Check name, mobile and other details below.</div>
            </div>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx" className="hidden" onChange={(e) => setFile(e.target.files[0] || null)} />
          </label>
          {cv && !file && <a className="link mt-1 inline-flex items-center gap-1 text-sm" href={cv} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />Open the CV</a>}
        </Field>
        <Field label="SR NO *"><input className="input" value={f.sr_no} onChange={set('sr_no')} inputMode="numeric" /></Field>
        <Field label="Requirement (Inward) *">
          <RequirementSelect reqs={reqs} value={f.requirement_id} onChange={set('requirement_id')} placeholder="— Select requirement —" />
          <p className="mt-1 text-[11px] text-slate-500">All inward entries are listed – Open first, then Closed / On hold.</p>
        </Field>
        <Field label="Outward entry date"><div className="input bg-slate-50 text-slate-500">{fmtDate(new Date().toISOString(), false)} (automatic)</div></Field>
        <Field label="Name *"><input className="input" value={f.name} onChange={set('name')} /></Field>
        <Field label="Mobile no *"><input className="input" value={f.mobile} onChange={set('mobile')} inputMode="numeric" /></Field>
        {dups.length > 0 && (
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800 sm:col-span-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <div>Already in database: {dups.map((d) => `${d.code} (${d.designation || 'pool'} – ${d.status})`).join(', ')}</div>
          </div>
        )}
        <Field label="Candidate from *"><Select value={f.source} onChange={set('source')} placeholder="Select" options={names('source')} /></Field>
        <Field label="Email-id of job consultancy"><input className="input" value={f.consultancy_email} onChange={set('consultancy_email')} /></Field>
        <Field label="Candidate email" className="sm:col-span-2"><input className="input" value={f.email} onChange={set('email')} /></Field>
      </div>
      {extra.length > 0 && (
        <div className="mt-4 rounded-lg bg-slate-50 p-3">
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Also received from {row.source || 'the portal'} (saved on the candidate)</div>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">{extra.map(([k, l]) => <div key={k} className="flex gap-2"><dt className="text-slate-400">{l}:</dt><dd className="text-slate-700">{row[k]}</dd></div>)}</dl>
        </div>
      )}
      {pageText && (
        <details className="mt-3 rounded-lg border border-slate-200 p-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-500">Text captured from the {row.source || 'job portal'} page – compare with the form</summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs text-slate-600">{pageText}</pre>
        </details>
      )}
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
        Applicants captured automatically (job-portal capture, webhook, Excel, CVs) wait here. Check each one – or tick many – and move them to Outward. Nothing reaches the Outward sheet until it is checked here. WorkIndia / Apna: use the one-click extension (Settings → <a className="underline" href="/settings">WorkIndia & Apna → portal</a>).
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
                    {appliedFor(r) && <div className="mb-1 truncate text-[11px] text-slate-500" title={appliedFor(r)}>Applied for: <b>{appliedFor(r)}</b></div>}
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
