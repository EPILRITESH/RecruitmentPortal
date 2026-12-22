import { useState } from 'react';
import { MessageCircle, Copy, Users, Send } from 'lucide-react';
import { Modal, Button, toast } from './ui';
import { api } from '../api';

// Open Inward → WhatsApp: the Recruitment group (pick it in WhatsApp) or the recruitment number.
export const RECRUITMENT_NUMBER = '7859878612';

export function inwardMessage(r) {
  const line = (label, v) => (v || v === 0 ? `${label}: ${v}\n` : '');
  return `*New Open Requirement – ${r.code}*\n\n`
    + line('Position', r.designation) + line('Company', r.company) + line('Department', r.department)
    + line('Openings', r.openings) + line('Salary', r.salary_range) + line('Experience', r.experience)
    + line('Qualification', r.qualification) + line('Skills', r.skills) + line('Location', r.location)
    + line('Priority', r.priority !== 'Normal' ? r.priority : '') + line('Requested by', r.requirement_by)
    + `\nPlease start sourcing. Portal: ${window.location.origin}/requirements/${r.id}`;
}

// every Open requirement in one message
export function allInwardMessage(list) {
  const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const items = list.map((r, i) => {
    const bits = [r.openings && `Openings: ${r.openings}`, r.salary_range && `Salary: ${r.salary_range}`, r.experience && `Exp: ${r.experience}`, r.location && `Location: ${r.location}`].filter(Boolean);
    return `${i + 1}. *${r.designation}* – ${r.company}${r.priority && r.priority !== 'Normal' ? ` (${r.priority})` : ''}\n   ${bits.join(' | ')}${bits.length ? ' | ' : ''}${r.code}`;
  });
  return `*Open Requirements – ${today}* (${list.length})\n\n${items.join('\n\n')}\n\nPortal: ${window.location.origin}/requirements`;
}

export function InwardShareModal({ r, onClose, message, title }) {
  const [text, setText] = useState(() => message ?? inwardMessage(r));
  const [num, setNum] = useState(RECRUITMENT_NUMBER);
  const m10 = num.replace(/\D/g, '').slice(-10);
  const wa = (to) => `https://wa.me/${to ? `91${to}` : ''}?text=${encodeURIComponent(text)}`;
  return (
    <Modal open wide onClose={onClose} title={title || `Send ${r.code} on WhatsApp`} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <textarea className="input font-mono text-sm" rows={12} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="mb-2 text-sm font-medium text-slate-700">Recruitment WhatsApp group</div>
          <a href={wa('')} target="_blank" rel="noreferrer"><Button icon={Users} className="w-full">Send to group</Button></a>
          <p className="mt-1.5 text-xs text-slate-500">WhatsApp opens with the message – choose the “Recruitment” group and press send.</p>
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="mb-2 text-sm font-medium text-slate-700">Send to number</div>
          <input className="input mb-2" inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value)} />
          {m10.length === 10
            ? <a href={wa(m10)} target="_blank" rel="noreferrer"><Button icon={MessageCircle} className="w-full">Send to {m10}</Button></a>
            : <Button icon={MessageCircle} className="w-full" disabled>Enter a 10-digit number</Button>}
        </div>
      </div>
      <button type="button" className="mt-3 inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline" onClick={() => { navigator.clipboard.writeText(text); toast('Message copied'); }}>
        <Copy className="h-3.5 w-3.5" />Copy message
      </button>
    </Modal>
  );
}

export function InwardShareButton({ r, size, label = 'Send on WhatsApp' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} variant="secondary" icon={MessageCircle} onClick={(e) => { e.stopPropagation(); setOpen(true); }} title="Send this requirement to the Recruitment group / number">{label}</Button>
      {open && <div onClick={(e) => e.stopPropagation()}><InwardShareModal r={r} onClose={() => setOpen(false)} /></div>}
    </>
  );
}

// Inward page: all Open requirements in one WhatsApp message
export function InwardShareAllButton() {
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const list = await api('/requirements?status=Open');
      if (!list.length) { toast('No open requirement', 'error'); return; }
      setMsg({ text: allInwardMessage(list), n: list.length });
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <>
      <Button variant="secondary" icon={Send} loading={busy} onClick={go} title="All Open requirements in one message – Recruitment group / number">Send all open on WhatsApp</Button>
      {msg && <InwardShareModal message={msg.text} title={`Send all ${msg.n} open requirements on WhatsApp`} onClose={() => setMsg(null)} />}
    </>
  );
}
