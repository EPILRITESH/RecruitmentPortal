// Interview form → PDF (one form, or many forms in one file – every candidate starts on a new page).
// The form is drawn as an A4 page in the browser and photographed (html2canvas), so Hindi / Gujarati text and ₹ print correctly.
import { INTERVIEW_FORM } from './public/Apply';
import { fmtDate } from './api';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = (d) => (d ? fmtDate(d) : ''); // same date/time as the portal shows
const W = 794; // A4 width in CSS px (96 dpi)

function formHtml(r) {
  const a = r.form_data || {};
  const meta = [
    ['Candidate code', r.code], ['Name', r.name || a.employee_name], ['Mobile', r.mobile || a.contact],
    ['Position', r.designation || a.position], ['Company', r.company], ['Candidate from', r.source], ['Form filled on', day(r.form_at)],
  ].filter(([, v]) => v);
  const files = [
    r.resume_path ? 'Resume (uploaded)' : r.resume_url ? 'Resume (link)' : '', a.typing_file ? 'Typing test' : '', a.disc_file ? 'DISC test' : '',
  ].filter(Boolean);
  const sections = INTERVIEW_FORM.filter((s) => s.fields.some(([k]) => a[k])).map((s) => `
    <div style="margin-top:14px;font:700 11px Arial;color:#1f4f8f;text-transform:uppercase;letter-spacing:.04em;border-bottom:1.5px solid #1f4f8f;padding-bottom:3px">${esc(s.title)}</div>
    <table style="width:100%;border-collapse:collapse;margin-top:4px">${s.fields.filter(([k]) => a[k]).map(([k, label]) => `
      <tr><td style="width:42%;padding:5px 8px 5px 0;vertical-align:top;font:11.5px Arial;color:#475569;border-bottom:1px solid #e2e8f0">${esc(label)}</td>
      <td style="padding:5px 0;vertical-align:top;font:12.5px Arial;color:#0f172a;white-space:pre-wrap;border-bottom:1px solid #e2e8f0">${esc(a[k])}</td></tr>`).join('')}
    </table>`).join('');
  return `<div style="width:${W}px;box-sizing:border-box;padding:40px 46px;background:#fff;color:#0f172a;font-family:Arial,'Noto Sans','Noto Sans Devanagari','Noto Sans Gujarati',sans-serif">
    <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #1f6f54;padding-bottom:8px">
      <div><div style="font:700 19px Arial;color:#1f6f54">Eminent Paper Industries LLP</div><div style="font:12px Arial;color:#475569;margin-top:2px">Interview Form</div></div>
      <div style="font:700 15px Arial;text-align:right">${esc(r.name || a.employee_name || '')}<div style="font:12px Arial;color:#475569">${esc(r.code && r.code !== 'Not linked' ? r.code : '')}</div></div>
    </div>
    <table style="width:100%;border-collapse:collapse;margin-top:10px;background:#f8fafc">${meta.map(([k, v], i) => (i % 2 === 0 ? '<tr>' : '') + `
      <td style="padding:5px 8px;font:11px Arial;color:#64748b;width:16%">${esc(k)}</td><td style="padding:5px 8px;font:700 12px Arial;width:34%">${esc(v)}</td>` + (i % 2 === 1 || i === meta.length - 1 ? '</tr>' : '')).join('')}
    </table>
    ${sections || '<div style="margin-top:16px;font:12px Arial;color:#64748b">No answers on this form.</div>'}
    ${files.length ? `<div style="margin-top:14px;font:11px Arial;color:#475569">Attachments in the portal: ${esc(files.join(', '))}</div>` : ''}
  </div>`;
}

/** Make one PDF from the given forms and download it. onProgress(done, total). */
export async function downloadFormsPdf(rows, fileName, onProgress) {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas-pro')]);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const pw = 210, ph = 297;
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;background:#fff;z-index:-1`;
  document.body.appendChild(host);
  try {
    for (let i = 0; i < rows.length; i++) {
      host.innerHTML = formHtml(rows[i]);
      const canvas = await html2canvas(host.firstElementChild, { scale: 2, backgroundColor: '#ffffff', logging: false });
      // cut a tall form into A4 pages
      const pagePx = Math.floor((canvas.width * ph) / pw);
      for (let y = 0, n = 0; y < canvas.height; y += pagePx, n++) {
        const h = Math.min(pagePx, canvas.height - y);
        const part = document.createElement('canvas');
        part.width = canvas.width; part.height = h;
        part.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (i > 0 || n > 0) pdf.addPage();
        pdf.addImage(part.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, pw, (h * pw) / canvas.width);
      }
      onProgress?.(i + 1, rows.length);
      await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
    }
    pdf.save(fileName);
  } finally {
    host.remove();
  }
}

export const formPdfName = (r) => `Interview-form-${[r.code && r.code !== 'Not linked' ? r.code : '', r.name || r.form_data?.employee_name || r.mobile].filter(Boolean).join('-').replace(/[^\w.-]+/g, '_')}.pdf`;
