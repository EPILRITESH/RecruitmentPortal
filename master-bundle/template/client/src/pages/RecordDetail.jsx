// One record: its fields, the step tracker (FMS row as a timeline), linked records and the activity log.
import { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Pencil, Trash2, Plus, ArrowLeft, Check, X, Clock, Circle } from 'lucide-react';
import { useApi, Card, Spinner, ErrorBox, Button, StatusBadge, Badge, Empty, toast } from '../components/ui';
import { useConfig } from '../config';
import { api, auth, fmtDate } from '../api';
import { FieldValue } from '../components/fields';
import RecordForm from '../components/RecordForm';
import StepModal from '../components/StepModal';

const DOT = {
  done: ['bg-emerald-500 text-white', Check], stopped: ['bg-rose-500 text-white', X], progress: ['bg-amber-400 text-white', Clock],
  late: ['bg-rose-500 text-white', Clock], pending: ['bg-slate-200 text-slate-500', Circle], na: ['bg-slate-100 text-slate-300', Circle],
};

export default function RecordDetail() {
  const { process, id } = useParams();
  const { proc, processes, roles } = useConfig();
  const p = proc(process);
  const { data: r, loading, error, reload } = useApi(`/records/${process}/${id}`, [process, id]);
  const [edit, setEdit] = useState(false);
  const [child, setChild] = useState(null);
  const [task, setTask] = useState(null);
  const nav = useNavigate();
  if (error) return <ErrorBox error={error} />;
  if (loading && !r) return <Spinner />;
  const kids = processes.filter((x) => x.parent === p.key);

  const del = async () => {
    if (!window.confirm(`Delete ${r.code}? This cannot be undone.`)) return;
    try { await api(`/records/${process}/${id}`, { method: 'DELETE' }); toast('Deleted'); nav(`/p/${process}`); } catch (e) { toast(e.message, 'error'); }
  };
  const linkField = (cp) => cp.fields.find((f) => f.type === 'record' && f.process === p.key)?.key;

  return (
    <>
      <Link to={`/p/${process}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />{p.label}</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-xl font-semibold text-slate-900">{r.code} · {r.title}</h1><StatusBadge value={r.status} /></div>
          <p className="mt-0.5 text-sm text-slate-500">Stage: {r.stage} · added {fmtDate(r.created_at)}
            {r.parent && <> · from <Link className="link" to={`/p/${r.parent.process}/${r.parent.id}`}>{r.parent.code} · {r.parent.title}</Link></>}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={Pencil} onClick={() => setEdit(true)}>Edit</Button>
          {auth.user?.role === 'admin' && <Button variant="secondary" icon={Trash2} onClick={del}>Delete</Button>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Steps (FMS)">
            <ol className="space-y-3">
              {r.steps.map((s) => {
                const [cls, I] = DOT[s.flow.status];
                const open = s.flow.status === 'progress' || s.flow.status === 'late';
                return (
                  <li key={s.code} className="flex gap-3">
                    <div className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${cls}`}><I className="h-4 w-4" /></div>
                    <div className="min-w-0 flex-1 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-slate-400">Step {s.no}</span><span className="font-medium text-slate-800">{s.name}</span>
                        <span className="text-xs text-slate-400">· {roles[s.doer] || s.doer}</span>
                        {s.flow.result && <Badge color={s.results.find((x) => x.value === s.flow.result)?.color || 'slate'}>{s.flow.result}</Badge>}
                        {s.flow.status === 'late' && <Badge color="red">Late</Badge>}
                        {s.flow.delay_days > 0 && s.flow.status !== 'late' && <Badge color="amber">{s.flow.delay_days}d delay</Badge>}
                        {open && <Button size="sm" className="ml-auto" onClick={() => setTask({ id: s.flow.id, code: r.code, title: r.title, planned_at: s.flow.planned_at, step: s })}>Click here</Button>}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {s.flow.planned_at && <>Planned {fmtDate(s.flow.planned_at)}</>}
                        {s.flow.actual_at && <> · Actual {fmtDate(s.flow.actual_at)}{s.instance?.done_by_name && ` by ${s.instance.done_by_name}`}</>}
                        {s.instance?.remark && <div className="text-slate-600">“{s.instance.remark}”</div>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
          {kids.map((cp) => (
            <Card key={cp.key} title={cp.label} actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setChild(cp)}>Add {cp.noun}</Button>} bodyClass="">
              {!r.children.filter((c) => c.process === cp.key).length ? <Empty text={`No ${cp.noun.toLowerCase()} yet`} /> : (
                <table className="w-full"><tbody>
                  {r.children.filter((c) => c.process === cp.key).map((c) => (
                    <tr key={c.id}><td className="td"><Link className="link" to={`/p/${c.process}/${c.id}`}>{c.code}</Link></td><td className="td">{c.title}</td><td className="td text-slate-500">{c.stage}</td><td className="td"><StatusBadge value={c.status} /></td></tr>
                  ))}
                </tbody></table>
              )}
            </Card>
          ))}
        </div>
        <div className="space-y-4">
          <Card title="Details">
            <dl className="space-y-2 text-sm">
              {p.fields.map((f) => (
                <div key={f.key} className="grid grid-cols-5 gap-2"><dt className="col-span-2 text-slate-500">{f.label}</dt><dd className="col-span-3 break-words"><FieldValue field={f} value={r.fields[f.key]} link={r.links?.[f.key]} /></dd></div>
              ))}
              {p.steps.flatMap((s) => s.fields || []).filter((f) => r.fields[f.key]).map((f) => (
                <div key={f.key} className="grid grid-cols-5 gap-2"><dt className="col-span-2 text-slate-500">{f.label}</dt><dd className="col-span-3"><FieldValue field={f} value={r.fields[f.key]} /></dd></div>
              ))}
            </dl>
          </Card>
          <Card title="Activity">
            {!r.activity.length ? <Empty /> : r.activity.map((a) => (
              <div key={a.id} className="border-b border-slate-100 py-2 text-sm last:border-0">
                <div className="text-slate-800">{a.action}{a.detail && <span className="text-slate-500"> – {a.detail}</span>}</div>
                <div className="text-xs text-slate-400">{a.user_name || 'System'} · {fmtDate(a.created_at)}</div>
              </div>
            ))}
          </Card>
        </div>
      </div>
      {edit && <RecordForm proc={p} record={r} onClose={() => setEdit(false)} onSaved={reload} />}
      {child && <RecordForm proc={child} defaults={{ [linkField(child)]: r.id }} onClose={() => setChild(null)} onSaved={(nid) => nav(`/p/${child.key}/${nid}`)} />}
      {task && <StepModal task={task} onClose={() => setTask(null)} onDone={reload} />}
    </>
  );
}
