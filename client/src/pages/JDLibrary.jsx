import { useState, useEffect } from 'react';
import { Plus, Search, Sparkles, Pencil, Eye, Copy, Trash2 } from 'lucide-react';
import { api, auth, fmtDate } from '../api';
import { useApi, Spinner, Empty, Button, PageHeader, Select, Modal, Field, ErrorBox, toast, Badge } from '../components/ui';
import { useMasters } from '../components/forms';

/** Create / edit one JD. Step 1: pick the company. Step 2: pick the profile – an existing JD for that
 *  company + profile opens for editing (Update), otherwise write a new one (paste existing / AI / by hand). */
export function JDForm({ initial, onClose, onSaved }) {
  const { names } = useMasters();
  const { data: profiles } = useApi('/jds/profiles');
  const [f, setF] = useState({ ...initial });
  const [newProfile, setNewProfile] = useState(false);
  const [others, setOthers] = useState([]); // same profile, other companies
  const [lookup, setLookup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gen, setGen] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const locked = !!initial?.id; // opened from Edit – company + profile fixed

  // when company + profile are chosen, load the existing JD (if any)
  useEffect(() => {
    if (locked || !f.company || !f.profile) { setOthers([]); return; }
    let live = true;
    setLookup(true);
    api(`/jds?${new URLSearchParams({ profile: f.profile })}`).then((list) => {
      if (!live) return;
      const mine = list.find((j) => j.company === f.company);
      setOthers(list.filter((j) => j.company !== f.company && j.jd_text));
      setF((x) => (mine ? { ...mine } : { company: x.company, profile: x.profile, jd_text: x.id ? '' : x.jd_text, experience: x.id ? '' : x.experience, qualification: x.id ? '' : x.qualification, skills: x.id ? '' : x.skills }));
    }).catch(() => {}).finally(() => live && setLookup(false));
    return () => { live = false; };
  }, [f.company, f.profile, locked]);

  const generate = async () => {
    setGen(true); setError(null);
    try {
      const out = await api('/jds/generate', { method: 'POST', body: f });
      setF((x) => ({ ...x, jd_text: out.text, skills: x.skills || (out.skills || []).join(', ') }));
      toast(out._mode !== 'offline' ? 'JD written by AI – check and save' : 'Template JD created (AI offline) – edit and save');
    } catch (e) { setError(e.message); } finally { setGen(false); }
  };
  const copyFrom = (j) => setF((x) => ({ ...x, jd_text: j.jd_text, experience: x.experience || j.experience, qualification: x.qualification || j.qualification, skills: x.skills || j.skills }));
  const save = async () => {
    setBusy(true); setError(null);
    try {
      if (f.id) await api(`/jds/${f.id}`, { method: 'PUT', body: f });
      else await api('/jds', { method: 'POST', body: f });
      toast(f.id ? 'JD updated' : 'JD saved'); onSaved?.(); onClose();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const ready = f.company && f.profile;

  return (
    <Modal open wide onClose={onClose} title={f.id ? `Update JD – ${f.profile} · ${f.company}` : 'Create JD'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>{ready && <Button onClick={save} loading={busy}>{f.id ? 'Update JD' : 'Save JD'}</Button>}</>}>
      <div className="rounded-lg border border-slate-200 p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">1 · Select company</div>
        <Select value={f.company || ''} disabled={locked} onChange={(e) => setF({ company: e.target.value, profile: f.profile })} placeholder="Select company" options={names('company')} />
      </div>

      {f.company && (
        <div className="mt-4 rounded-lg border border-slate-200 p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">2 · Create Job Description</div>
          <Field label="Profile *">
            {locked ? <input className="input" disabled value={f.profile || ''} />
              : newProfile || (f.profile && profiles && !profiles.includes(String(f.profile).toUpperCase()))
                ? <div className="flex gap-2">
                    <input className="input" autoFocus value={f.profile || ''} onChange={(e) => setF({ company: f.company, profile: e.target.value.toUpperCase() })} placeholder="Type new profile, e.g. ACCOUNTANT" />
                    <Button size="sm" variant="ghost" onClick={() => { setNewProfile(false); setF({ company: f.company, profile: '' }); }}>List</Button>
                  </div>
                : <Select value={f.profile || ''} placeholder={profiles ? 'Select profile' : 'Loading…'}
                    onChange={(e) => (e.target.value === '__new' ? (setNewProfile(true), setF({ company: f.company, profile: '' })) : e.target.value !== f.profile && setF({ company: f.company, profile: e.target.value }))}
                    options={[...(profiles || []), { value: '__new', label: '+ New profile…' }]} />}
          </Field>

          {ready && (lookup ? <Spinner label="Checking for an existing JD…" /> : <>
            <div className={`mt-3 rounded-lg px-3 py-2 text-sm ${f.id ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
              {f.id ? <>A JD already exists for <b>{f.profile}</b> at <b>{f.company}</b> – edit below and click <b>Update JD</b>. Open inward requirements using it are updated too.</>
                : <>No JD yet for <b>{f.profile}</b> at <b>{f.company}</b> – paste your existing JD below, write it by hand, or create it with AI.</>}
            </div>
            {!f.id && others.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500">Use existing JD from:</span>
                {others.map((j) => <Button key={j.id} size="sm" variant="secondary" icon={Copy} onClick={() => copyFrom(j)}>{j.company}</Button>)}
              </div>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field label="Experience"><input className="input" value={f.experience || ''} onChange={set('experience')} placeholder="e.g. 2-4 years / Fresher" /></Field>
              <Field label="Qualification"><input className="input" value={f.qualification || ''} onChange={set('qualification')} placeholder="e.g. B.Com" /></Field>
              <Field label="Key skills"><input className="input" value={f.skills || ''} onChange={set('skills')} placeholder="Tally, Excel, GST…" /></Field>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div className="text-sm font-medium text-slate-700">Job description *</div>
              <Button size="sm" variant="secondary" icon={Sparkles} onClick={generate} loading={gen}>{f.jd_text ? 'Re-write with AI' : 'Create with AI'}</Button>
            </div>
            <textarea className="input mt-2 min-h-[300px] font-mono text-[13px] leading-relaxed" value={f.jd_text || ''} onChange={set('jd_text')}
              placeholder="Paste your existing Job Description here, type it, or click “Create with AI”." />
          </>)}
        </div>
      )}
      <div className="mt-3"><ErrorBox error={error} /></div>
    </Modal>
  );
}

export function JDView({ jd, onClose, onEdit }) {
  const copy = () => { navigator.clipboard.writeText(jd.jd_text || ''); toast('JD copied'); };
  return (
    <Modal open wide onClose={onClose} title={`${jd.profile} – ${jd.company}`}
      footer={<><Button variant="secondary" icon={Copy} onClick={copy}>Copy</Button>{onEdit && <Button icon={Pencil} onClick={onEdit}>Edit JD</Button>}</>}>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {jd.experience && <Badge color="blue">{jd.experience}</Badge>}{jd.qualification && <Badge color="purple">{jd.qualification}</Badge>}
      </div>
      <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-700">{jd.jd_text}</pre>
    </Modal>
  );
}

export default function JDLibrary({ embedded = false }) {
  const { names } = useMasters();
  const { data: profiles, reload: reloadProfiles } = useApi('/jds/profiles');
  const [flt, setFlt] = useState({ company: '', profile: '', q: '' });
  const [form, setForm] = useState(null);
  const [view, setView] = useState(null);
  const { data, loading, reload } = useApi(`/jds?${new URLSearchParams(flt)}`, [flt.company, flt.profile, flt.q]);
  const canEdit = ['admin', 'recruiter', 'hr'].includes(auth.user?.role);
  const setF = (k) => (e) => setFlt({ ...flt, [k]: e.target.value });
  const remove = async (j) => { if (!window.confirm(`Remove JD ${j.profile} – ${j.company}?`)) return; await api(`/jds/${j.id}`, { method: 'DELETE' }); toast('JD removed'); reload(); };

  return (
    <div>
      {!embedded && <PageHeader title="JD Library" subtitle="Create the JD once per company + profile. A new inward requirement for the same company and profile picks it up automatically." />}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-52"><Select value={flt.company} onChange={setF('company')} placeholder="All companies" options={names('company')} /></div>
        <div className="w-56"><Select value={flt.profile} onChange={setF('profile')} placeholder="All profiles" options={profiles || []} /></div>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search profile, skills, JD text…" value={flt.q} onChange={setF('q')} />
        </div>
        {canEdit && <Button icon={Plus} onClick={() => setForm({})}>Create JD</Button>}
      </div>
      {loading && !data ? <Spinner /> : !data.length ? <Empty text="No JD yet – click “Create JD”." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className="th">Profile</th><th className="th">Company</th><th className="th">Experience</th><th className="th text-right">Used in inward</th><th className="th">Updated</th><th className="th" /></tr></thead>
            <tbody>
              {data.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50">
                  <td className="td"><button className="link" onClick={() => setView(j)}>{j.profile}</button></td>
                  <td className="td text-sm">{j.company}</td>
                  <td className="td text-sm">{j.experience || '—'}</td>
                  <td className="td text-right tabular-nums">{j.used}</td>
                  <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDate(j.updated_at || j.created_at, false)}<div>{j.created_by_name}</div></td>
                  <td className="td whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" icon={Eye} onClick={() => setView(j)}>View</Button>
                    {canEdit && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setForm(j)}>Edit</Button>}
                    {auth.user?.role === 'admin' && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => remove(j)} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && <JDForm initial={form} onClose={() => setForm(null)} onSaved={() => { reload(); reloadProfiles(); }} />}
      {view && <JDView jd={view} onClose={() => setView(null)} onEdit={canEdit ? () => { setForm(view); setView(null); } : null} />}
    </div>
  );
}
