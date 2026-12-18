import RequirementSelect from './RequirementSelect';
import { useEffect, useState } from 'react';
import { Sparkles, Upload, AlertTriangle } from 'lucide-react';
import { api, fmtDate } from '../api';
import { Modal, Button, Field, Select, ErrorBox, toast } from './ui';

let mastersCache = null;
export function useMasters() {
  const [m, setM] = useState(mastersCache || {});
  useEffect(() => { api('/masters').then((x) => { mastersCache = x; setM(x); }); }, []);
  const names = (type) => (m[type] || []).map((x) => x.name);
  return { masters: m, names };
}

const REQUESTERS = ['AMAN SIR', 'RITESH SIR', 'KANISHK SIR', 'VIDHUT SIR', 'NAVEEN SIR'];

/** Inward form – same fields as the old Google Form. Everything else comes from the JD library. */
export function RequirementForm({ open, onClose, onSaved, initial }) {
  const { names } = useMasters();
  const [f, setF] = useState({ priority: 'Normal', openings: 1, request_date: new Date().toISOString().slice(0, 10), ...initial });
  const [other, setOther] = useState(initial?.requirement_by && !REQUESTERS.includes(initial.requirement_by));
  const [jd, setJd] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // which JD will this requirement use?
  useEffect(() => {
    if (!f.company || !f.designation) return setJd(undefined);
    const t = setTimeout(() => api(`/jds/match?company=${encodeURIComponent(f.company)}&designation=${encodeURIComponent(f.designation)}`).then(setJd).catch(() => setJd(null)), 300);
    return () => clearTimeout(t);
  }, [f.company, f.designation]);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      const body = { company: f.company, designation: f.designation, salary_range: f.salary_range, requirement_by: f.requirement_by, priority: f.priority, openings: f.openings };
      const r = initial?.id ? await api(`/requirements/${initial.id}`, { method: 'PUT', body }) : await api('/requirements', { method: 'POST', body });
      toast(initial?.id ? 'Requirement updated' : `Requirement ${r.code} created – Step 1 assigned`);
      onSaved?.(r); onClose();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} wide title={initial?.id ? 'Edit requirement' : 'Inward form (Requirement form)'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>{initial?.id ? 'Save' : 'Submit'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Inward entry date"><div className="input bg-slate-50 text-slate-500">{initial?.id ? fmtDate(f.request_date, false) : `${fmtDate(new Date().toISOString().slice(0, 10), false)} (automatic)`}</div></Field>
        <Field label="Company *"><Select value={f.company || ''} onChange={set('company')} placeholder="Select company" options={names('company')} /></Field>
        <Field label="Designation *">
          <input className="input" list="dl-designation" value={f.designation || ''} onChange={set('designation')} placeholder="e.g. ACCOUNTANT" />
          <datalist id="dl-designation">{names('designation').map((d) => <option key={d} value={d} />)}</datalist>
        </Field>
        <Field label="Salary range *"><input className="input" value={f.salary_range || ''} onChange={set('salary_range')} placeholder="e.g. 20000 to 25000" /></Field>
        <Field label="Requirement by *">
          <Select value={other ? '__other' : f.requirement_by || ''} placeholder="Select"
            onChange={(e) => { if (e.target.value === '__other') { setOther(true); setF({ ...f, requirement_by: '' }); } else { setOther(false); setF({ ...f, requirement_by: e.target.value }); } }}
            options={[...REQUESTERS, { value: '__other', label: 'Other…' }]} />
          {other && <input className="input mt-2" value={f.requirement_by || ''} onChange={set('requirement_by')} placeholder="Name" autoFocus />}
        </Field>
        <Field label="Priority"><Select value={f.priority} onChange={set('priority')} options={['Urgent', 'High', 'Normal', 'Low']} /></Field>
        <Field label="No. of openings"><input type="number" min="1" className="input" value={f.openings} onChange={set('openings')} /></Field>
      </div>
      {jd !== undefined && (
        <div className={`mt-4 rounded-lg p-3 text-sm ${jd ? 'bg-indigo-50 text-indigo-800' : 'bg-amber-50 text-amber-800'}`}>
          {jd ? <>✓ JD found in JD Library: <b>{jd.profile}</b> ({jd.company}{jd.department ? ` · ${jd.department}` : ''}). Department, experience, qualification, skills and JD will be filled from it.</>
            : <>No JD for this company + designation yet. You can still submit; create the JD in <b>JD Library</b> and it will be attached automatically.</>}
        </div>
      )}
      <div className="mt-3"><ErrorBox error={error} /></div>
    </Modal>
  );
}

/** Outward form – same fields as the old Google Form. The resume fills name / mobile / email by itself. */
// Outward form: add a candidate, or edit an existing outward entry (pass `candidate`)
const EDIT_FIELDS = ['sr_no', 'requirement_id', 'name', 'mobile', 'source', 'consultancy_email', 'email'];
/** A PDF CV whose text cannot be read (scanned, or "Print to PDF" that turned letters into drawings):
 *  the browser draws its first pages into one picture, so the server can read it with the AI vision model. */
export async function pdfPageImage(file) {
  if (!file || !(/pdf/i.test(file.type) || /\.pdf$/i.test(file.name))) return null;
  try {
    const { getDocumentProxy, extractText } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    if (String(text).replace(/\s+/g, '').length >= 80) return null; // normal PDF – the server reads its text
    const pages = [];
    for (let i = 1; i <= Math.min(2, pdf.numPages); i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(2, 1100 / base.width) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      pages.push(c);
    }
    if (!pages.length) return null;
    const out = document.createElement('canvas');
    out.width = Math.max(...pages.map((c) => c.width)); out.height = pages.reduce((h, c) => h + c.height, 0);
    const octx = out.getContext('2d'); octx.fillStyle = '#fff'; octx.fillRect(0, 0, out.width, out.height);
    let y = 0; for (const c of pages) { octx.drawImage(c, 0, y); y += c.height; }
    const blob = await new Promise((res) => out.toBlob(res, 'image/jpeg', 0.82));
    return blob ? new File([blob], 'cv-page.jpg', { type: 'image/jpeg' }) : null;
  } catch { return null; }
}

export function CandidateForm({ open, onClose, onSaved, requirementId, candidate }) {
  const { names, masters } = useMasters();
  const editing = !!candidate;
  const [reqs, setReqs] = useState([]);
  const [f, setF] = useState({ requirement_id: requirementId || '' });
  const [otherSrc, setOtherSrc] = useState(false);
  const [file, setFile] = useState(null);
  const [dups, setDups] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [parsedNote, setParsedNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setF(Object.fromEntries(EDIT_FIELDS.map((k) => [k, candidate[k] ?? ''])));
      setFile(null); setError(null); setParsedNote(null);
    } else api('/candidates/next-sr').then((x) => setF((y) => ({ ...y, sr_no: y.sr_no || x.sr_no })));
  }, [open, candidate?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    api('/requirements').then(setReqs); // every inward entry – Open first, then Closed / On hold
  }, [open]);
  useEffect(() => {
    const m = String(f.mobile || '').replace(/\D/g, '');
    if (m.length < 10) return setDups([]);
    const t = setTimeout(() => api(`/candidates/check-duplicate?mobile=${m}`).then((d) => setDups(d.filter((x) => x.id !== candidate?.id))), 300);
    return () => clearTimeout(t);
  }, [f.mobile]);
  useEffect(() => {
    const src = (masters.source || []).find((s) => s.name === f.source);
    if (src?.email) setF((x) => ({ ...x, consultancy_email: src.email }));
  }, [f.source, masters]);

  const parse = async (fl) => {
    setFile(fl);
    if (!fl || editing) return; // when editing, a new CV only replaces the file (and is scored again)
    setParsing(true); setParsedNote(null);
    try {
      const form = new FormData(); form.append('resume', fl);
      const p = await api('/candidates/parse-cv', { method: 'POST', form });
      setF((x) => ({
        ...x, name: p.name || x.name, mobile: p.mobile || x.mobile, email: p.email || x.email, current_company: p.current_company || x.current_company,
        experience_years: p.experience_years || x.experience_years, qualification: p.qualification || x.qualification, location: p.location || x.location,
        skills: p.skills?.length ? p.skills.join(', ') : x.skills, resume_text: p.summary,
      }));
      setParsedNote(p._mode !== 'offline' ? '✨ Name, mobile and email filled from the resume – please check.' : p.summary);
    } catch (e) { setParsedNote(e.message); } finally { setParsing(false); }
  };

  const saveEdit = async () => {
    setBusy(true); setError(null);
    try {
      if (!String(f.name || '').trim()) throw new Error('Name is required');
      await api(`/candidates/${candidate.id}`, { method: 'PUT', body: Object.fromEntries(EDIT_FIELDS.map((k) => [k, f[k] ?? ''])) });
      let ai = null;
      if (file) {
        const form = new FormData(); form.append('resume', file);
        const img = await pdfPageImage(file); if (img) form.append('resume_image', img);
        ai = (await api(`/candidates/${candidate.id}/resume`, { method: 'POST', form })).ai;
      }
      toast(`${candidate.code} updated${ai?.score != null ? ` · new AI Score ${ai.score}/100 (${ai.verdict})` : ''}`);
      onSaved?.(); onClose();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const save = async (force) => {
    if (editing) return saveEdit();
    setBusy(true); setError(null);
    try {
      if (!file) throw new Error('Attach the resume');
      if (!f.requirement_id) throw new Error('Choose the Requirement (Inward) – the AI Score compares the CV with its JD');
      const form = new FormData();
      Object.entries(f).forEach(([k, v]) => v != null && v !== '' && form.append(k, v));
      form.append('resume', file);
      const img = await pdfPageImage(file); if (img) form.append('resume_image', img);
      if (force) form.append('force', '1');
      const r = await api('/candidates', { method: 'POST', form });
      // the CV is scored against the requirement's JD while saving
      if (r.ai?.score != null) toast(`${r.code} added · AI Score ${r.ai.score}/100 (${r.ai.verdict}) – CV vs ${r.ai.jd}`);
      else toast(`${r.code} added – Step 4 screening created${r.ai?.error ? ` · AI Score not done: ${r.ai.error}` : ''}`, r.ai?.error ? 'error' : 'ok');
      onSaved?.(r); onClose();
      setF({ requirement_id: requirementId || '' }); setFile(null);
    } catch (e) {
      if (e.status === 409 && window.confirm(`${e.message}\n\nAdd anyway?`)) return save(true);
      setError(e.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} wide sticky title={editing ? `Edit outward entry – ${candidate.code}` : 'Outward form (Add candidate)'}
      footer={<><Button onClick={() => save(false)} loading={busy}>{busy ? (file ? 'Saving & scoring CV…' : 'Saving…') : editing ? 'Save changes' : 'Submit'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={editing ? 'Resume (optional – upload to replace the CV)' : 'Resume attached *'} className="sm:col-span-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 p-4 hover:border-indigo-400">
            {parsing ? <Sparkles className="h-6 w-6 animate-pulse text-indigo-500" /> : <Upload className="h-6 w-6 text-indigo-500" />}
            <div className="text-sm">
              <div className="font-medium text-slate-800">{file ? file.name : editing ? (candidate.resume_path || candidate.resume_url ? 'CV already attached – choose a file only to replace it' : 'No CV yet – upload one (PDF / Word / photo)') : 'Upload resume (PDF / Word / photo, max 10 MB)'}</div>
              <div className="text-xs text-slate-500">{parsing ? 'Reading resume…' : parsedNote || 'Name, mobile and email are read from the resume automatically. On Submit the CV is saved and scored (AI Score) against the JD.'}</div>
            </div>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx" className="hidden" onChange={(e) => parse(e.target.files[0])} />
          </label>
        </Field>
        <Field label="SR NO *"><input className="input" value={f.sr_no || ''} onChange={set('sr_no')} inputMode="numeric" /></Field>
        <Field label={editing ? 'Requirement (Inward)' : 'Requirement (Inward) *'}>
          <RequirementSelect reqs={reqs} value={f.requirement_id} onChange={set('requirement_id')} placeholder={editing ? '— General pool —' : '— Select requirement —'} />
          <p className="mt-1 text-[11px] text-slate-500">All inward entries are listed – Open first, then Closed / On hold.</p>
        </Field>
        <Field label="Outward entry date"><div className="input bg-slate-50 text-slate-500">{editing ? fmtDate(candidate.created_at) : `${fmtDate(new Date().toISOString(), false)} (automatic)`}</div></Field>
        <Field label="Name *"><input className="input" value={f.name || ''} onChange={set('name')} /></Field>
        <Field label="Mobile no *"><input className="input" value={f.mobile || ''} onChange={set('mobile')} inputMode="numeric" /></Field>
        {dups.length > 0 && (
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800 sm:col-span-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <div>Already in database: {dups.map((d) => `${d.code} (${d.designation || 'pool'} – ${d.status})`).join(', ')}</div>
          </div>
        )}
        <Field label="Candidate from *">
          <Select value={otherSrc ? '__other' : f.source || ''} placeholder="Select"
            onChange={(e) => { if (e.target.value === '__other') { setOtherSrc(true); setF({ ...f, source: '' }); } else { setOtherSrc(false); setF({ ...f, source: e.target.value }); } }}
            options={[...names('source'), { value: '__other', label: 'Other…' }]} />
          {otherSrc && <input className="input mt-2" value={f.source || ''} onChange={set('source')} placeholder="Where did the candidate come from?" autoFocus />}
        </Field>
        <Field label="Email-id of job consultancy"><input className="input" value={f.consultancy_email || ''} onChange={set('consultancy_email')} /></Field>
        <Field label="Candidate email (from resume)" className="sm:col-span-2"><input className="input" value={f.email || ''} onChange={set('email')} /></Field>
      </div>
      <div className="mt-3"><ErrorBox error={error} /></div>
    </Modal>
  );
}

/** Edit an outward entry by id: loads the full entry, then opens the outward form in edit mode. */
export function EditOutward({ id, onClose, onSaved }) {
  const [c, setC] = useState(null);
  useEffect(() => { if (id) api(`/candidates/${id}`).then((d) => setC(d.candidate || d)).catch((e) => { toast(e.message, 'error'); onClose(); }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!id || !c) return null;
  return <CandidateForm open candidate={c} onClose={() => { setC(null); onClose(); }} onSaved={onSaved} />;
}
