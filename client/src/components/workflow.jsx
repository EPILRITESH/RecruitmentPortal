import { useState } from 'react';
import { CheckCircle2, Circle, Clock, XCircle, MinusCircle, AlertTriangle } from 'lucide-react';
import { api, fmtDate } from '../api';
import { Modal, Button, Field, ErrorBox, Badge, toast } from './ui';

export function delayText(hours) {
  if (hours == null) return '';
  if (hours <= 0) return 'on time';
  return hours < 24 ? `${Math.round(hours)}h late` : `${Math.round(hours / 24)}d late`;
}

/** Vertical step tracker for a requirement / candidate / onboarding */
export const FLOW_STATUS = {
  done: { label: 'Completed', color: 'green', box: 'bg-emerald-500 text-white border-emerald-500', icon: 'text-emerald-500' },
  progress: { label: 'In Progress', color: 'amber', box: 'bg-amber-400 text-white border-amber-400', icon: 'text-amber-500' },
  late: { label: 'In Progress (late)', color: 'red', box: 'bg-amber-400 text-white border-rose-600 ring-2 ring-rose-400', icon: 'text-rose-500' },
  pending: { label: 'Pending', color: 'slate', box: 'bg-white text-slate-500 border-slate-300', icon: 'text-slate-400' },
  rejected: { label: 'Rejected', color: 'red', box: 'bg-rose-500 text-white border-rose-500', icon: 'text-rose-500' },
  na: { label: 'Not Applicable', color: 'slate', box: 'bg-slate-100 text-slate-300 border-slate-200', icon: 'text-slate-300' },
};

/** Compact strip of all steps of a stage, coloured by status (used in list tables) */
export function StepStrip({ flow }) {
  if (!flow?.length) return null;
  return (
    <div className="flex gap-0.5">
      {flow.map((f) => {
        const st = FLOW_STATUS[f.status] || FLOW_STATUS.na;
        const tip = `Step ${f.no} · ${f.name} — ${st.label}${f.result ? ` (${f.result})` : ''}${f.planned_at ? `\nPlanned: ${fmtDate(f.planned_at)}` : ''}${f.actual_at ? `\nActual: ${fmtDate(f.actual_at)}` : ''}`;
        return (
          <span key={f.code} title={tip}
            className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded border px-0.5 text-[10px] font-semibold ${st.box}`}>
            {f.no}
          </span>
        );
      })}
    </div>
  );
}

export function StepLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
      {['done', 'progress', 'late', 'pending', 'rejected', 'na'].map((k) => (
        <span key={k} className="inline-flex items-center gap-1">
          <span className={`inline-block h-3 w-3 rounded border ${FLOW_STATUS[k].box}`} />{FLOW_STATUS[k].label}
        </span>
      ))}
    </div>
  );
}

export function StepTracker({ steps, onAction }) {
  return (
    <ol className="relative">
      {steps.map((s, idx) => {
        const i = s.instance;
        const status = s.status || (i?.state === 'done' ? 'done' : i?.state === 'pending' ? 'progress' : 'na');
        const st = FLOW_STATUS[status] || FLOW_STATUS.na;
        const overdue = status === 'late';
        const Icon = status === 'done' ? CheckCircle2 : status === 'rejected' ? XCircle : status === 'late' ? AlertTriangle
          : status === 'progress' ? Clock : status === 'na' ? MinusCircle : Circle;
        const dim = status === 'na' || status === 'pending';
        return (
          <li key={s.code} className="relative flex gap-3 pb-4 last:pb-0">
            {idx < steps.length - 1 && <span className="absolute left-[11px] top-6 h-full w-px bg-slate-200" />}
            <Icon className={`relative z-10 mt-0.5 h-6 w-6 shrink-0 bg-white ${st.icon}`} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">Step {s.no}</span>
                <span className={`text-sm font-medium ${dim ? 'text-slate-400' : 'text-slate-800'}`}>{s.name}</span>
                <Badge color={st.color}>{st.label}</Badge>
                {i?.result && <Badge color={status === 'rejected' ? 'red' : status === 'done' ? 'green' : 'slate'}>{i.result}</Badge>}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500">
                <span>Doer: {s.doer_name || s.doer_role}</span>
                {i?.planned_at && <span>Planned: {fmtDate(i.planned_at)}</span>}
                {i?.actual_at && <span>Actual: {fmtDate(i.actual_at)}</span>}
                {i?.state === 'done' && i.delay_hours != null && <span className={i.delay_hours > 0 ? 'text-rose-600' : 'text-emerald-600'}>{delayText(i.delay_hours)}</span>}
                {i?.done_by_name && <span>by {i.done_by_name}</span>}
              </div>
              {i?.remark && <div className="mt-1 rounded bg-slate-50 px-2 py-1 text-xs text-slate-600">{i.remark}</div>}
              {i?.state === 'pending' && onAction && (
                <div className="mt-2">
                  <Button size="sm" variant={overdue ? 'danger' : 'primary'} onClick={() => onAction({ ...i, step_name: s.name, short_name: s.short_name, options: s.options, fields: s.fields, step_code: s.code })}>
                    {overdue ? 'Overdue – update now' : 'Update this step'}
                  </Button>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Complete a pending step: pick a result, fill extra fields, add a remark */
export function TaskModal({ task, onClose, onDone, extra }) {
  const [result, setResult] = useState('');
  const [remark, setRemark] = useState('');
  const [data, setData] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  if (!task) return null;

  const submit = async () => {
    if (!result) return setError('Choose a result');
    setSaving(true); setError(null);
    try {
      await api(`/tasks/${task.id}/complete`, { method: 'POST', body: { result, remark, data } });
      toast(`${task.short_name || task.step_name}: ${result}`);
      onDone?.();
      onClose();
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Step ${task.no || task.step_code?.slice(1)} · ${task.step_name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving} disabled={!result}>Save & move to next step</Button></>}>
      {task.title && (
        <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <div className="font-medium text-slate-800">{task.record_code} · {task.title}</div>
          {task.designation && task.title !== `${task.designation} – ${task.company}` && <div className="text-xs text-slate-500">{task.designation} – {task.company}</div>}
          <div className="text-xs text-slate-500">Planned: {fmtDate(task.planned_at)}</div>
        </div>
      )}
      {extra}
      <div className="label">Result</div>
      <div className="mb-4 flex flex-wrap gap-2">
        {task.options.map((o) => (
          <button key={o.value} onClick={() => setResult(o.value)}
            className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${result === o.value
              ? o.color === 'red' ? 'border-rose-500 bg-rose-50 text-rose-700' : o.color === 'amber' ? 'border-amber-500 bg-amber-50 text-amber-800' : o.color === 'slate' ? 'border-slate-500 bg-slate-100 text-slate-700' : 'border-emerald-500 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>
            {o.label}
          </button>
        ))}
      </div>
      {task.fields?.length > 0 && (
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          {task.fields.map((f) => (
            <Field key={f.key} label={`${f.label}${f.requiredFor && f.requiredFor === result ? ' *' : ''}`}>
              <input className="input" type={f.type} value={data[f.key] || ''} onChange={(e) => setData({ ...data, [f.key]: e.target.value })} />
            </Field>
          ))}
        </div>
      )}
      <Field label="Remark (optional)">
        <textarea className="input" rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Any note for the team…" />
      </Field>
      <div className="mt-3"><ErrorBox error={error} /></div>
      <p className="mt-3 text-xs text-slate-400">{'Saving stamps the actual time, calculates delay and creates the next step automatically.'}</p>
    </Modal>
  );
}
