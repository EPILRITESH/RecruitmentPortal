import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Copy, Pencil, UserPlus, BookOpen, Plus, ShieldCheck, Bell } from 'lucide-react';
import { api, fmtDate, relTime } from '../api';
import { useApi, Spinner, Card, Button, StatusBadge, Badge, Empty, Select, toast, ErrorBox } from '../components/ui';
import { StepTracker, TaskModal } from '../components/workflow';
import { RequirementForm, CandidateForm } from '../components/forms';
import JobPosting from '../components/JobPosting';
import { InwardShareButton, InwardShareModal } from '../components/InwardShare';
import { JDForm, JDView } from './JDLibrary';

export default function RequirementDetail() {
  const { id } = useParams();
  const { data, loading, reload, error } = useApi(`/requirements/${id}`, [id]);
  const [task, setTask] = useState(null);
  const [edit, setEdit] = useState(false);
  const [addCand, setAddCand] = useState(false);
  const [jdForm, setJdForm] = useState(null);
  const [jdView, setJdView] = useState(false);
  const [params, setParams] = useSearchParams();
  const share = params.get('share') === '1'; // just created → offer to send it on WhatsApp

  if (error) return <ErrorBox error={error} />;
  if (loading && !data) return <Spinner />;
  const r = data.requirement;
  const jd = data.jd;
  const st = Object.fromEntries(data.steps.map((x) => [x.code, x.instance]));
  const remind = async (inst, label) => {
    await api(`/tasks/${inst.id}/follow-up`, { method: 'POST', body: { remark: `PC reminder: ${label}` } });
    toast('Reminder logged'); reload();
  };
  const setStatus = async (status) => {
    const remark = status !== 'Open' ? prompt(`Reason for marking ${status}?`) : null;
    await api(`/requirements/${id}`, { method: 'PUT', body: { status, remark } });
    toast(`Requirement ${status}`); reload();
  };
  const copy = (t) => { navigator.clipboard.writeText(t); toast('Copied'); };

  const funnel = ['Active', 'Selected', 'Joined', 'Rejected', 'Dropped'].map((s) => ({ s, n: data.candidates.filter((c) => c.status === s).length }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm text-slate-500"><Link to="/requirements" className="hover:underline">Requirements</Link> / {r.code}</div>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">{r.designation} <span className="font-normal text-slate-500">· {r.company}</span></h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <StatusBadge value={r.status} /><StatusBadge value={r.priority} />
            <span>Requested by <b className="text-slate-700">{r.requirement_by}</b> on {fmtDate(r.request_date, false)}</span>
            <span>· Filled {r.filled}/{r.openings}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.status === 'Open' && <InwardShareButton r={r} />}
          <Button variant="secondary" icon={Pencil} onClick={() => setEdit(true)}>Edit</Button>
          <div className="w-36"><Select value={r.status} onChange={(e) => setStatus(e.target.value)} options={['Open', 'On Hold', 'Closed', 'Cancelled']} /></div>
          <Button icon={UserPlus} onClick={() => setAddCand(true)}>Add candidate</Button>
        </div>
      </div>

      {share && r.status === 'Open' && <InwardShareModal r={r} onClose={() => setParams({}, { replace: true })} />}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Inward steps"><StepTracker steps={data.steps} onAction={setTask} /></Card>
          <Card title="Job Description (from JD Library)"
            actions={jd ? <div className="flex gap-1">
              <Button size="sm" variant="ghost" icon={Copy} onClick={() => copy(jd.jd_text)}>Copy</Button>
              <Button size="sm" variant="secondary" icon={BookOpen} onClick={() => setJdView(true)}>View</Button>
              <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setJdForm(jd)}>Edit JD</Button>
            </div> : <Button size="sm" icon={Plus} onClick={() => setJdForm({ company: r.company, profile: r.designation, department: r.department })}>Create JD</Button>}>
            {jd ? (
              <>
                <div className="mb-2 flex flex-wrap gap-2 text-xs">
                  <Badge color="green">{jd.profile}</Badge><Badge>{jd.company}</Badge>{jd.department && <Badge>{jd.department}</Badge>}
                  {jd.experience && <Badge color="blue">{jd.experience}</Badge>}{jd.qualification && <Badge color="purple">{jd.qualification}</Badge>}
                </div>
                <pre className="max-h-[300px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm leading-relaxed text-slate-700">{jd.jd_text}</pre>
              </>
            ) : <p className="text-sm text-slate-500">No JD in the library for <b>{r.designation}</b> ({r.company}) yet. Click “Create JD” – write it or let AI write it.</p>}
          </Card>

          <JobPosting requirement={r} onChange={reload} />

          <Card title={`Candidates (${data.candidates.length})`} bodyClass="p-0"
            actions={<div className="flex gap-1">{funnel.map((f) => f.n > 0 && <StatusBadge key={f.s} value={f.s} />)}</div>}>
            {!data.candidates.length ? <Empty text="No candidates yet – add from Work India, Apna, references…" /> : (
              <div className="max-h-[420px] overflow-y-auto">
                <table className="w-full">
                  <thead><tr><th className="th">ID</th><th className="th">Name</th><th className="th">Source</th><th className="th">Stage</th><th className="th text-right">AI</th><th className="th">Status</th></tr></thead>
                  <tbody>
                    {data.candidates.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="td"><Link className="link" to={`/candidates/${c.id}`}>{c.code}</Link></td>
                        <td className="td"><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.mobile}</div></td>
                        <td className="td text-xs">{c.source}</td>
                        <td className="td text-xs">{c.stage}</td>
                        <td className="td text-right tabular-nums">{c.ai_score ?? '—'}</td>
                        <td className="td"><StatusBadge value={c.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-indigo-600" /> PC check (Step 3)</span>}>
            <ul className="space-y-2 text-sm">
              {[['S01', 'Step 1 – Checklist updated'], ['S02', 'Step 2 – Job posted']].map(([code, label]) => {
                const i = st[code];
                const late = i?.state === 'pending' && i.planned_at && new Date(i.planned_at.replace(' ', 'T')) < new Date();
                return (
                  <li key={code} className="flex items-center justify-between gap-2">
                    <span>{label}</span>
                    {i?.state === 'done' ? <Badge color={i.delay_hours > 0 ? 'amber' : 'green'}>{i.delay_hours > 0 ? `Done – ${Math.round(i.delay_hours)}h late` : 'Done on time'}</Badge>
                      : late ? <span className="flex items-center gap-1"><Badge color="red">Overdue</Badge><Button size="sm" variant="ghost" icon={Bell} onClick={() => remind(i, label)}>Remind</Button></span>
                        : <Badge color="amber">{i ? `Planned ${fmtDate(i.planned_at)}` : 'Not started'}</Badge>}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-slate-400">When both are done, PC marks Step 3 “Verified” from the step list above.</p>
          </Card>
          <Card title="Details">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              {[['Salary', r.salary_range], ['Department', r.department], ['Experience', r.experience], ['Qualification', r.qualification], ['Location', r.location], ['Target date', fmtDate(r.target_date, false)], ['Skills', r.skills], ['Notes', r.notes]].map(([k, v]) => (
                <div key={k} className={k === 'Skills' || k === 'Notes' ? 'col-span-2' : ''}><dt className="text-xs text-slate-400">{k}</dt><dd className="text-slate-700">{v || '—'}</dd></div>
              ))}
            </dl>
          </Card>
          <Card title="Activity" bodyClass="p-0">
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm">
              {data.activity.map((a) => <li key={a.id} className="px-4 py-2"><div>{a.action}</div><div className="text-xs text-slate-400">{a.user_name || 'System'} · {relTime(a.created_at)}{a.detail ? ` · ${a.detail}` : ''}</div></li>)}
            </ul>
          </Card>
        </div>
      </div>

      {task && <TaskModal task={{ ...task, title: `${r.designation} – ${r.company}`, record_code: r.code }} onClose={() => setTask(null)} onDone={reload} />}
      {edit && <RequirementForm open initial={r} onClose={() => setEdit(false)} onSaved={reload} />}
      {jdForm && <JDForm initial={jdForm} onClose={() => setJdForm(null)} onSaved={reload} />}
      {jdView && jd && <JDView jd={jd} onClose={() => setJdView(false)} onEdit={() => { setJdForm(jd); setJdView(false); }} />}
      {addCand && <CandidateForm open requirementId={r.id} onClose={() => setAddCand(false)} onSaved={reload} />}
    </div>
  );
}
