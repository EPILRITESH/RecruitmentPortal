import { useEffect, useState } from 'react';
import { MessageCircle, Copy, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { api, fmtDate } from '../api';
import { Modal, Button, Field, ErrorBox, Badge, toast } from './ui';
import MessageModal from './MessageModal';
import { FormAnswers } from '../pages/InterviewForms';

// Step 6: the candidate's interview form – answers when filled, otherwise send the link on WhatsApp
export function InterviewFormPanel({ form, reload, done }) {
  const [msg, setMsg] = useState(false);
  if (!form) return <div className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">Loading interview form…</div>;
  const link = `${window.location.origin}/apply/${form.apply_token}`;
  return (
    <div className="mb-4">
      {form.form_at ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-800"><CheckCircle2 className="h-4 w-4" />Interview form filled on {fmtDate(form.form_at)}</div>
          <div className="max-h-[45vh] overflow-auto rounded-lg bg-white p-3 ring-1 ring-emerald-100"><FormAnswers r={form} /></div>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-800"><Clock className="h-4 w-4" />{done ? 'No interview form answers in the portal' : 'Interview form not filled yet'}</div>
          <p className="mt-1 text-xs text-amber-700">{done
            ? `Step 6 was marked by hand, but ${form.name} has not submitted the interview form in the portal. Send the link to get the answers.`
            : `"Filled" can be chosen only after ${form.name} submits the form. When the candidate submits it, Step 6 is marked Filled automatically.`}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="whatsapp" icon={MessageCircle} onClick={() => setMsg(true)} disabled={!form.mobile}>Send form on WhatsApp{form.mobile ? ` (${form.mobile})` : ''}</Button>
            <Button size="sm" variant="secondary" icon={Copy} onClick={() => { navigator.clipboard.writeText(link); toast('Form link copied'); }}>Copy link</Button>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={reload}>Check again</Button>
          </div>
        </div>
      )}
      {msg && <MessageModal open candidate={form} defaultTemplate="apply_form" defaultChannel="whatsapp" onClose={() => setMsg(false)} />}
    </div>
  );
}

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

const dayDiff = (a, b) => Math.max(0, Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5));

/** Full step-wise history of one record, in the FMS sheet format: Step · Planned · Actual · Status · Delay */
export function StepTracker({ steps, onAction }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-[13px]">
        <thead>
          <tr className="text-left text-[11px] font-bold uppercase text-slate-900">
            <th className="rounded-tl bg-[#6aa84f] px-2 py-1.5">Step</th>
            <th className="bg-[#e6907a] px-2 py-1.5">Planned</th>
            <th className="bg-[#e6907a] px-2 py-1.5">Actual</th>
            <th className="bg-[#e6907a] px-2 py-1.5">Status</th>
            <th className="bg-[#e6907a] px-2 py-1.5 text-center">Delay (days)</th>
            <th className="rounded-tr bg-[#e6907a] px-2 py-1.5">Doer</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s) => {
            const i = s.instance;
            const status = s.status || (i?.state === 'done' ? 'done' : i?.state === 'pending' ? 'progress' : 'na');
            const st = FLOW_STATUS[status] || FLOW_STATUS.na;
            const open = i?.state === 'pending';
            const delay = i?.planned_at && (i.state === 'done' ? (i.actual_at ? dayDiff(i.planned_at, i.actual_at) : null) : status === 'late' ? dayDiff(i.planned_at, today) : null);
            const dim = status === 'na' || status === 'pending';
            const label = (status === 'done' || status === 'rejected') && i?.result ? i.result : st.label.replace(' (late)', '');
            const tone = status === 'done' && /hold/i.test(i?.result || '') ? 'bg-yellow-300 text-slate-900'
              : { done: 'bg-emerald-100 text-emerald-800', rejected: 'bg-rose-500 text-white', progress: 'bg-amber-100 text-amber-800', late: 'bg-rose-100 text-rose-700', pending: 'bg-slate-50 text-slate-500', na: 'text-slate-300' }[status];
            return (
              <tr key={s.code} className={`align-top ${open ? 'bg-amber-50/40' : ''}`}>
                <td className="border-b border-slate-100 px-2 py-2">
                  <div className={dim ? 'text-slate-400' : 'font-medium text-slate-800'}><span className="mr-1 text-xs font-semibold text-slate-400">{s.no}.</span>{s.name}</div>
                  {open && onAction && (
                    <Button className="mt-1.5" size="sm" variant={status === 'late' ? 'danger' : 'primary'} onClick={() => onAction({ ...i, step_name: s.name, short_name: s.short_name, options: s.options, fields: s.fields, step_code: s.code })}>
                      {status === 'late' ? 'Overdue – update now' : 'Update this step'}
                    </Button>
                  )}
                </td>
                <td className="whitespace-nowrap border-b border-slate-100 px-2 py-2 text-xs">{i?.planned_at ? fmtDate(i.planned_at) : <span className="text-slate-300">—</span>}</td>
                <td className="whitespace-nowrap border-b border-slate-100 px-2 py-2 text-xs">{i?.actual_at ? fmtDate(i.actual_at) : <span className="text-slate-300">—</span>}</td>
                <td className="border-b border-slate-100 px-2 py-2">
                  <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                  {(status === 'done' || status === 'rejected') && <div className="mt-0.5 text-[10px] text-slate-400">{st.label}</div>}
                </td>
                <td className={`border-b border-slate-100 px-2 py-2 text-center tabular-nums ${delay > 0 ? 'bg-rose-100 font-semibold text-rose-700' : 'text-slate-400'}`}>{delay == null ? '' : delay}</td>
                <td className="whitespace-nowrap border-b border-slate-100 px-2 py-2 text-xs text-slate-500">{i?.done_by_name || s.doer_name || s.doer_role}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Complete a pending step: pick a result and fill the step's extra fields */
export function TaskModal({ task, onClose, onDone, extra }) {
  const [result, setResult] = useState('');
  const [data, setData] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const isForm = task?.step_code === 'S06' && task?.id;
  const [form, setForm] = useState(null);
  const loadForm = () => api(`/tasks/${task.id}/form`).then(setForm).catch(() => setForm({ form_at: null, form_data: {} }));
  useEffect(() => { if (isForm) loadForm(); }, [isForm, task?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!task) return null;
  const blocked = (v) => isForm && v === 'Form Filled' && !form?.form_at; // cannot mark Filled before the form is submitted

  const submit = async () => {
    if (!result) return setError('Choose a result');
    setSaving(true); setError(null);
    try {
      await api(`/tasks/${task.id}/complete`, { method: 'POST', body: { result, data } });
      toast(`${task.short_name || task.step_name}: ${result}`);
      onDone?.();
      onClose();
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  return (
    <Modal open wide={!!isForm} onClose={onClose} title={`Step ${task.no || task.step_code?.slice(1)} · ${task.step_name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving} disabled={!result}>Save & move to next step</Button></>}>
      {task.title && (
        <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <div className="font-medium text-slate-800">{task.record_code} · {task.title}</div>
          {task.designation && task.title !== `${task.designation} – ${task.company}` && <div className="text-xs text-slate-500">{task.designation} – {task.company}</div>}
          <div className="text-xs text-slate-500">Planned: {fmtDate(task.planned_at)}</div>
        </div>
      )}
      {extra}
      {isForm && <InterviewFormPanel form={form} reload={loadForm} />}
      <div className="label">Result</div>
      <div className="mb-4 flex flex-wrap gap-2">
        {task.options.map((o) => (
          <button key={o.value} onClick={() => setResult(o.value)} disabled={blocked(o.value)} title={blocked(o.value) ? 'Candidate has not filled the interview form yet' : undefined}
            className={`rounded-lg border px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${result === o.value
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
      <div className="mt-3"><ErrorBox error={error} /></div>
      <p className="mt-3 text-xs text-slate-400">{'Saving stamps the actual time, calculates delay and creates the next step automatically.'}</p>
    </Modal>
  );
}
