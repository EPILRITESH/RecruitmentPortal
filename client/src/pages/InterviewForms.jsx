import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, FileText, Link2, Download, Copy, ExternalLink, Eye, Share2, MessageCircle, FileDown } from 'lucide-react';
import { api, fmtDate, fileUrl } from '../api';
import { useApi, Spinner, Empty, Button, PageHeader, Modal, Tabs, Badge, toast } from '../components/ui';
import { INTERVIEW_FORM } from '../public/Apply';
import { downloadFormsPdf, formPdfName } from '../formPdf';

// PDF of one form (row button / view window)
export function FormPdfButton({ r, size = 'sm', variant = 'ghost', label = 'PDF' }) {
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e?.stopPropagation();
    setBusy(true);
    try { await downloadFormsPdf([r], formPdfName(r)); } catch (err) { toast(`PDF failed: ${err.message}`, 'error'); }
    setBusy(false);
  };
  return <Button size={size} variant={variant} icon={FileDown} disabled={busy} onClick={go}>{busy ? 'Making…' : label}</Button>;
}

// Interview Forms – answers candidates submit on their personal link (/apply/<token>, Step 6 "Interview Form Filled / Resume Attached").
const ALL_FIELDS = INTERVIEW_FORM.flatMap((s) => s.fields.map(([k, label]) => [k, label]));
const short = (l) => l.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\?$/, '').trim();
const applyLink = (t) => `${window.location.origin}/apply/${t}`;
export const commonFormLink = () => `${window.location.origin}/interview-form`;

// One common interview-form link (like the old Google Form) – copy it or send it on WhatsApp.
// Answers are matched to the outward entry by the mobile number the candidate enters.
export function CommonFormLinkButton({ size, variant = 'secondary' }) {
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState('');
  const link = commonFormLink();
  const text = `Please fill the interview form for EPIL: ${link}`;
  const wa = (m) => `https://wa.me/${m ? `91${m}` : ''}?text=${encodeURIComponent(text)}`;
  const m10 = mobile.replace(/\D/g, '').slice(-10);
  return (
    <>
      <Button size={size} variant={variant} icon={Share2} onClick={() => setOpen(true)}>Interview form link</Button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title="Common interview form link"
          footer={<Button onClick={() => setOpen(false)}>Close</Button>}>
          <p className="mb-3 text-sm text-slate-500">One link for every candidate (in place of the Google Form). The form is matched to the outward entry by the mobile number the candidate enters, and Step 6 is marked “Form Filled” automatically. If there is no outward entry yet, it waits under “Not linked” and is attached when the entry is made.</p>
          <div className="flex items-center gap-2">
            <input className="input flex-1 font-mono text-sm" readOnly value={link} onFocus={(e) => e.target.select()} />
            <Button variant="secondary" icon={Copy} onClick={() => { navigator.clipboard.writeText(link); toast('Link copied'); }}>Copy</Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={wa('')} target="_blank" rel="noreferrer"><Button variant="secondary" icon={MessageCircle}>Share on WhatsApp</Button></a>
            <a href={link} target="_blank" rel="noreferrer"><Button variant="ghost" icon={ExternalLink}>Open form</Button></a>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-1.5 text-sm font-medium text-slate-700">Send to a mobile number</div>
            <div className="flex items-center gap-2">
              <input className="input flex-1" inputMode="numeric" placeholder="10-digit mobile" value={mobile} onChange={(e) => setMobile(e.target.value)} />
              {m10.length === 10
                ? <a href={wa(m10)} target="_blank" rel="noreferrer"><Button icon={MessageCircle}>Send on WhatsApp</Button></a>
                : <Button icon={MessageCircle} disabled>Send on WhatsApp</Button>}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function csv(rows) {
  const cols = [['code', 'Candidate Code'], ['name', 'Name'], ['mobile', 'Mobile'], ['designation', 'Designation'], ['company', 'Company'], ['source', 'Candidate From'], ['form_at', 'Filled On']];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = [...cols.map(([, l]) => l), ...ALL_FIELDS.map(([, l]) => short(l)), 'Resume', 'Typing test', 'DISC test'];
  const lines = rows.map((r) => [
    ...cols.map(([k]) => r[k]), ...ALL_FIELDS.map(([k]) => r.form_data[k]),
    r.resume_path ? 'Uploaded' : r.resume_url || '', r.form_data.typing_file ? 'Uploaded' : '', r.form_data.disc_file ? 'Uploaded' : '',
  ].map(esc).join(','));
  const blob = new Blob([`\ufeff${[head.map(esc).join(','), ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `interview-forms-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
}

export function Files({ r, className = '' }) {
  const a = r.form_data || {};
  return (
    <div className={`flex flex-wrap gap-x-3 gap-y-1 text-sm ${className}`}>
      {r.resume_path && <a className="link inline-flex items-center gap-1" href={fileUrl(r.resume_path)} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />Resume</a>}
      {!r.resume_path && r.resume_url && <a className="link inline-flex items-center gap-1" href={r.resume_url} target="_blank" rel="noreferrer"><Link2 className="h-3.5 w-3.5" />Resume link</a>}
      {a.typing_file && <a className="link inline-flex items-center gap-1" href={fileUrl(a.typing_file)} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />Typing test</a>}
      {a.disc_file && <a className="link inline-flex items-center gap-1" href={fileUrl(a.disc_file)} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />DISC test</a>}
    </div>
  );
}

// answers of one filled interview form, grouped by section (also used in the Step 6 update window)
export function FormAnswers({ r }) {
  const a = r.form_data || {};
  return (
    <div className="space-y-5">
      {INTERVIEW_FORM.filter((sec) => sec.fields.some(([k]) => a[k])).map((sec) => (
        <div key={sec.title}>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">{sec.title}</div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {sec.fields.filter(([k]) => a[k]).map(([k, label]) => (
              <div key={k}><dt className="text-xs text-slate-400">{label}</dt><dd className="whitespace-pre-wrap text-slate-800">{a[k]}</dd></div>
            ))}
          </dl>
        </div>
      ))}
      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">Attachments</div>
        <Files r={r} />
      </div>
    </div>
  );
}

function FormView({ r, onClose }) {
  const a = r.form_data;
  return (
    <Modal open wide onClose={onClose} title={`Interview form – ${r.name}`}
      footer={<><FormPdfButton r={r} size={undefined} variant="secondary" label="Download PDF" />{r.code !== 'Not linked' && <Link to={`/candidates/${r.id}`}><Button variant="secondary" icon={ExternalLink}>Open candidate</Button></Link>}<Button onClick={onClose}>Close</Button></>}>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
        <span>{r.code}</span><span>{r.mobile}</span><span>{r.designation}{r.company ? ` · ${r.company}` : ''}</span><span>Filled {fmtDate(r.form_at)}</span>
      </div>
      <div className="space-y-5">
        {INTERVIEW_FORM.filter((sec) => sec.fields.some(([k]) => a[k])).map((sec) => (
          <div key={sec.title}>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">{sec.title}</div>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {sec.fields.filter(([k]) => a[k]).map(([k, label]) => (
                <div key={k}><dt className="text-xs text-slate-400">{label}</dt><dd className="whitespace-pre-wrap text-slate-800">{a[k]}</dd></div>
              ))}
            </dl>
          </div>
        ))}
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">Attachments</div>
          <Files r={r} />
        </div>
      </div>
    </Modal>
  );
}

export default function InterviewForms() {
  const [tab, setTab] = useState('filled');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [view, setView] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [pdfBusy, setPdfBusy] = useState(null);
  const { data, loading, reload } = useApi(`/interview-forms?q=${encodeURIComponent(q)}&from=${from}&to=${to}`, [q, from, to]);
  const filled = data?.filled || [];
  const waiting = data?.waiting || [];
  const unlinked = data?.unlinked || [];
  // rows of the open tab, as the PDF needs them
  const tabRows = tab === 'filled' ? filled.map((r) => ({ ...r, key: `c${r.id}` }))
    : tab === 'unlinked' ? unlinked.map((r) => ({ ...r, key: `u${r.id}`, code: 'Not linked', resume_path: r.form_data?.resume_file })) : [];
  const picked = tabRows.filter((r) => sel.has(r.key));
  const toggle = (k) => setSel((s0) => { const s1 = new Set(s0); if (s1.has(k)) s1.delete(k); else s1.add(k); return s1; });
  const allOn = tabRows.length > 0 && tabRows.every((r) => sel.has(r.key));
  const toggleAll = () => setSel(allOn ? new Set() : new Set(tabRows.map((r) => r.key)));
  const changeTab = (t) => { setTab(t); setSel(new Set()); };
  const bulkPdf = async () => {
    const rows = picked.length ? picked : tabRows;
    if (!rows.length) return;
    if (rows.length > 150 && !window.confirm(`Make one PDF of ${rows.length} forms? This can take a few minutes. (Tip: tick only the forms you need, or narrow the dates.)`)) return;
    setPdfBusy([0, rows.length]);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadFormsPdf(rows, rows.length === 1 ? formPdfName(rows[0]) : `FMS-26B_INTERVIEW_FORMS_-_${rows.length}_forms_${stamp}.pdf`, (d, t) => setPdfBusy([d, t]));
      toast(`PDF downloaded – ${rows.length} form${rows.length > 1 ? 's' : ''}`);
    } catch (err) { toast(`PDF failed: ${err.message}`, 'error'); }
    setPdfBusy(null);
  };
  const Check = ({ k }) => <td className="td w-8" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.has(k)} onChange={() => toggle(k)} /></td>;
  const CheckAll = () => <th className="th w-8"><input type="checkbox" checked={allOn} onChange={toggleAll} title="Select all" /></th>;

  const link = async (r) => {
    const code = window.prompt(`Link the form of ${r.name} (${r.mobile}) to which outward entry? Enter the code, e.g. OUT-3301`);
    if (!code) return;
    try { const x = await api(`/interview-forms/submissions/${r.id}/link`, { method: 'POST', body: { code } }); toast(`Linked to ${x.code}`); reload(); } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div>
      <PageHeader title="Interview Forms" subtitle="Answers candidates submit on their interview form link (Step 6 – Interview Form Filled / Resume Attached). Step 6 is completed automatically when a form comes in."
        actions={<><CommonFormLinkButton variant="primary" />
          {tabRows.length > 0 && <Button variant="secondary" icon={FileDown} disabled={!!pdfBusy} onClick={bulkPdf}>
            {pdfBusy ? `Making PDF… ${pdfBusy[0]}/${pdfBusy[1]}` : picked.length ? `Download PDF (${picked.length} selected)` : `Download all as PDF (${tabRows.length})`}</Button>}
          {tab === 'filled' && filled.length > 0 && <Button variant="secondary" icon={Download} onClick={() => csv(filled)}>Export (Excel / CSV)</Button>}</>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={tab} onChange={changeTab} tabs={[{ value: 'filled', label: 'Filled forms', count: filled.length }, { value: 'waiting', label: 'Waiting to fill', count: waiting.length }, { value: 'unlinked', label: 'Not linked', count: unlinked.length }]} />
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input !pl-9" placeholder="Search name, mobile, code, designation, company…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {tab !== 'waiting' && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <input type="date" className="input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} title="Filled from" />
            to<input type="date" className="input !w-auto" value={to} onChange={(e) => setTo(e.target.value)} title="Filled to" />
          </div>
        )}
      </div>

      {loading && !data ? <Spinner /> : tab === 'filled' ? (
        !filled.length ? <Empty text="No interview forms filled yet. Send the link from a candidate's page (Step 6) – the answers appear here." /> : (
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead><tr>
                <CheckAll /><th className="th">Filled on</th><th className="th">Candidate</th><th className="th">Position</th><th className="th">Qualification</th>
                <th className="th">Fresher / Exp.</th><th className="th">Current → Expected salary</th><th className="th">Notice</th><th className="th">Attachments</th><th className="th" />
              </tr></thead>
              <tbody>{filled.map((r) => {
                const a = r.form_data;
                return (
                  <tr key={r.id} className={`cursor-pointer hover:bg-slate-50 ${sel.has(`c${r.id}`) ? 'bg-indigo-50/60' : ''}`} onClick={() => setView(r)}>
                    <Check k={`c${r.id}`} />
                    <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDate(r.form_at)}</td>
                    <td className="td"><div className="text-sm font-medium text-slate-800">{r.name}</div><div className="text-xs text-slate-400">{r.code} · {r.mobile}</div></td>
                    <td className="td text-sm">{r.designation || a.position || '—'}<div className="text-xs text-slate-400">{r.company}</div></td>
                    <td className="td text-sm">{a.qualification || '—'}</td>
                    <td className="td text-sm">{a.fresher_experienced ? <Badge color={a.fresher_experienced === 'Fresher' ? 'blue' : 'indigo'}>{a.fresher_experienced}</Badge> : '—'}</td>
                    <td className="td whitespace-nowrap text-sm">{a.current_salary || '—'} → {a.expected_salary || '—'}</td>
                    <td className="td text-sm">{a.notice_period || '—'}</td>
                    <td className="td" onClick={(e) => e.stopPropagation()}><Files r={r} /></td>
                    <td className="td whitespace-nowrap" onClick={(e) => e.stopPropagation()}><Button size="sm" variant="ghost" icon={Eye} onClick={() => setView(r)}>View</Button><FormPdfButton r={r} /></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )
      ) : tab === 'unlinked' ? (
        !unlinked.length ? <Empty text="Every form is linked to an outward entry." /> : (
          <div className="card overflow-x-auto">
            <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">Forms filled (common link / old Google Form) whose mobile number has no outward entry. They are attached automatically when an outward entry with the same mobile is made – or link one by hand.</div>
            <table className="w-full">
              <thead><tr><CheckAll /><th className="th">Filled on</th><th className="th">Name</th><th className="th">Position</th><th className="th">Qualification</th><th className="th">Fresher / Exp.</th><th className="th">Source</th><th className="th" /></tr></thead>
              <tbody>{unlinked.map((r) => {
                const a = r.form_data;
                const row = { ...r, code: 'Not linked', resume_path: a.resume_file };
                return (
                  <tr key={r.id} className={`cursor-pointer hover:bg-slate-50 ${sel.has(`u${r.id}`) ? 'bg-indigo-50/60' : ''}`} onClick={() => setView(row)}>
                    <Check k={`u${r.id}`} />
                    <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDate(r.form_at)}</td>
                    <td className="td"><div className="text-sm font-medium text-slate-800">{r.name}</div><div className="text-xs text-slate-400">{r.mobile}</div></td>
                    <td className="td text-sm">{a.position || '—'}</td>
                    <td className="td text-sm">{a.qualification || '—'}</td>
                    <td className="td text-sm">{a.fresher_experienced || '—'}</td>
                    <td className="td text-xs text-slate-500">{r.source}</td>
                    <td className="td whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <Button size="sm" variant="ghost" icon={Eye} onClick={() => setView(row)}>View</Button>
                      <FormPdfButton r={row} />
                      <Button size="sm" variant="secondary" icon={Link2} onClick={() => link(r)}>Link to outward</Button>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )
      ) : (
        !waiting.length ? <Empty text="No candidate is waiting to fill the form." /> : (
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="th">Due (Step 6)</th><th className="th">Candidate</th><th className="th">Position</th><th className="th">Stage</th><th className="th">Form link</th></tr></thead>
              <tbody>{waiting.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDate(r.planned_at)}</td>
                  <td className="td"><Link className="link text-sm font-medium" to={`/candidates/${r.id}`}>{r.name}</Link><div className="text-xs text-slate-400">{r.code} · {r.mobile}</div></td>
                  <td className="td text-sm">{r.designation || '—'}<div className="text-xs text-slate-400">{r.company}</div></td>
                  <td className="td text-sm">{r.stage}</td>
                  <td className="td"><Button size="sm" variant="secondary" icon={Copy} onClick={() => { navigator.clipboard.writeText(applyLink(r.apply_token)); toast('Link copied'); }}>Copy link</Button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )
      )}
      {view && <FormView r={view} onClose={() => setView(null)} />}
    </div>
  );
}
