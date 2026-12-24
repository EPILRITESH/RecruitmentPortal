// Interview form → PDF (one form, or many forms in one file – every candidate starts on a new page).
// The form is drawn as an A4 page in the browser and photographed (html2canvas), so Hindi / Gujarati text and ₹ print correctly.
// Same layout and the same 32 rows (in the same order) as the old Google-Form "CANDIDATE BIO-DATA" sheet
const ROWS = [
  ['employee_name', 'Employee Name'], ['contact', 'Contact Details'], ['address', 'Address(Present)'], ['email', 'Employee Email-id'],
  ['age', 'Age'], ['reference', 'Reference?'], ['position', 'Which Position are you applying for?'],
  ['qualification', 'What is your Highest Qualification?(आपकी उच्चतम योग्यता क्या है? )'],
  ['qualification_year', 'In Which Year have you completed your qualification?\n( महीना और साल?)'],
  ['ms_office', 'Do You know about Basic computer knowledge of M.s Office, M.S Excel ?'],
  ['google_sheet', 'Do you have the knowledge of Google Sheet?\n( क्या आपको Google शीट का ज्ञान है?)'],
  ['fresher_experienced', 'Are you Fresher or Experience ?'], ['last_company', 'Last Company Name'],
  ['last_company_experience', 'Last Company Work Experience'], ['last_company_work', 'Last Company Work Details'],
  ['why_change', 'Why did you change all the last company?\n(जॉब छोड़ने का कारण )'], ['current_salary', 'What is Your Current salary ?'],
  ['expected_salary', 'What is Your Expected salary ?'], ['family', 'Who is there in the Family ?\nपरिवार में कौन-कौन है ?'],
  ['family_work', 'Full work Details of all Family Person ?'], ['vehicle', 'Do you have a Vehicle 2W or 4W with a Licence ?'],
  ['travel', 'How to Travel our Company?\n(हमारी कंपनी की यात्रा कैसे करें?)'],
  ['travel_time', 'How Much time Does take to reach the company  from home\n( घर से कंपनी तक पहुंचने में कितना समय लगता है?)'],
  ['notice_period', 'What is the notice period of the Current company?'], ['availability', 'Availability to Start Work?'],
  ['experience_aligns', 'Your experience aligns with this role ?'],
  ['second_company_work', 'Second Last Company Work Details  (if not, then skip it)'], ['second_company', 'Second Last Company Name (if not, then skip it)'],
  ['second_company_experience', 'Second Last Company Work Experience (if not, then skip it)'], ['third_company', 'Third Last Company Name (if not, then skip it)'],
  ['third_company_experience', 'Third Last Company Work Experience (if not, then skip it)'], ['third_company_work', 'Third Last Company Work Details  (if not, then skip it)'],
];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// "2026-12-18 15:09:06" → "18/12/2026 15:09:06"; "2019-09-20" → "20/09/2019"; "2020-05" → "05/2020" (as stored, no time-zone shift)
const dmy = (v) => {
  const t = String(v ?? '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4].length === 5 ? `${m[4]}:00` : m[4]}` : ''}`;
  m = t.match(/^(\d{4})-(\d{2})$/);
  return m ? `${m[2]}/${m[1]}` : t;
};
const W = 794; // A4 width in CSS px (96 dpi)
const B = '1.5px solid #000';
const cell = (extra = '') => `border:${B};padding:3px 6px;font:700 12.5px Arial,'Noto Sans Devanagari',sans-serif;text-align:center;vertical-align:middle;white-space:pre-wrap;color:#000;${extra}`;

function formHtml(r) {
  const a = r.form_data || {};
  const rows = ROWS.map(([k, label], i) => `<tr style="background:${i % 2 ? '#f2f2f2' : '#fff'}">
      <td style="${cell('width:46px')}">${i + 1}</td><td style="${cell()}">${esc(label)}</td><td style="${cell('width:300px')}">${esc(dmy(a[k]))}</td></tr>`).join('');
  return `<div style="width:${W}px;box-sizing:border-box;padding:56px 36px;background:#fff">
    <table style="width:100%;border-collapse:collapse;border:${B}">
      <tr><td colspan="3" style="${cell('background:#ffff00;height:58px;font-size:13px')}">CANDIDATE BIO-DATA</td></tr>
      <tr style="background:#c0c0c0"><td style="${cell('width:46px;color:#1155cc;text-decoration:underline')}">Sr.no</td><td style="${cell()}">DATE</td><td style="${cell('width:300px')}">${esc(dmy(r.form_at))}</td></tr>
      ${rows}
    </table>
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

export const formPdfName = (r) => `FMS-26B_INTERVIEW_FORM_-_${String(r.name || r.form_data?.employee_name || r.mobile || '').trim().replace(/[^\w.-]+/g, '_')}${r.code && r.code !== 'Not linked' ? `_${r.code}` : ''}.pdf`;
