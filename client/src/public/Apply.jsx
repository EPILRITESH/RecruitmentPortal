import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import { api } from '../api';
import { Button, Field, ErrorBox, Spinner } from '../components/ui';

export function PublicShell({ children, title, subtitle }) {
  return (
    <div className="min-h-full bg-gradient-to-b from-indigo-50 to-white px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <div className="mb-5 flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-600 font-bold text-white">R</div>
          <div><div className="font-semibold text-slate-900">{title}</div>{subtitle && <div className="text-sm text-slate-500">{subtitle}</div>}</div>
        </div>
        {children}
      </div>
    </div>
  );
}

// Short field list used by the public careers page
export const CANDIDATE_FIELDS = [
  ['email', 'Email', 'email'], ['qualification', 'Highest qualification'], ['experience_years', 'Total experience (years)', 'number'],
  ['current_company', 'Current / last company'], ['current_ctc', 'Current monthly salary (₹)'], ['expected_ctc', 'Expected monthly salary (₹)'],
  ['notice_period', 'Notice period / when can you join?'], ['location', 'Where do you stay? (area, city)'], ['skills', 'Key skills'],
];

// Interview form (replaces the Google Form). [key, label, type, required, options]
const YES_NO = ['Yes', 'No'];
export const INTERVIEW_FORM = [
  {
    title: 'WE ARE HIRING – Eminent Paper Industries LLP',
    fields: [
      ['employee_name', 'Employee Name', 'text', 1], ['contact', 'Contact Details', 'tel', 1], ['address', 'Address (Present)', 'textarea', 1],
      ['email', 'Employee Email-id', 'email', 1], ['age', 'Age', 'number', 1], ['reference', 'Reference?', 'text', 0],
      ['position', 'Which Position are you applying for?', 'text', 1], ['qualification', 'What is your Highest Qualification? (आपकी उच्चतम योग्यता क्या है?)', 'text', 1],
      ['qualification_year', 'In Which Year have you completed your qualification? (महीना और साल?)', 'date', 1],
      ['ms_office', 'Do You know about Basic computer knowledge of M.S Office, M.S Excel?', 'radio', 1, YES_NO],
      ['google_sheet', 'Do you have the knowledge of Google Sheet? (क्या आपको Google शीट का ज्ञान है?)', 'radio', 1, YES_NO],
      ['fresher_experienced', 'Are you Fresher or Experienced?', 'radio', 1, ['Fresher', 'Experienced']],
    ],
  },
  {
    title: 'Experienced',
    when: (f) => f.fresher_experienced === 'Experienced',
    fields: [
      ['last_company', 'Last Company Name', 'text', 1], ['last_company_experience', 'Last Company Work Experience', 'text', 1], ['last_company_work', 'Last Company Work Details', 'textarea', 1],
      ['second_company', 'Second Last Company Name (if not, then skip it)', 'text', 0], ['second_company_experience', 'Second Last Company Work Experience (if not, then skip it)', 'text', 0],
      ['second_company_work', 'Second Last Company Work Details (if not, then skip it)', 'textarea', 0],
      ['third_company', 'Third Last Company Name (if not, then skip it)', 'text', 0], ['third_company_experience', 'Third Last Company Work Experience (if not, then skip it)', 'text', 0],
      ['third_company_work', 'Third Last Company Work Details (if not, then skip it)', 'textarea', 0],
      ['why_change', 'Why did you change all the last company? (जॉब छोड़ने का कारण)', 'textarea', 1], ['current_salary', 'What is Your Current salary?', 'text', 1],
      ['notice_period', 'What is the notice period of the Current company?', 'text', 1], ['experience_aligns', 'Your experience aligns with this role?', 'radio', 1, ['YES', 'No']],
    ],
  },
  {
    title: 'Continue',
    fields: [
      ['expected_salary', 'What is Your Expected salary?', 'text', 1], ['family', 'Who is there in the Family? (परिवार में कौन-कौन है?)', 'textarea', 1],
      ['family_work', 'Full work Details of all Family Person?', 'textarea', 1], ['vehicle', 'Do you have a Vehicle 2W or 4W with a Licence?', 'radio', 1, YES_NO],
      ['travel', 'How to Travel our Company? (हमारी कंपनी की यात्रा कैसे करें?)', 'text', 1],
      ['travel_time', 'How Much time Does take to reach the company from home (घर से कंपनी तक पहुंचने में कितना समय लगता है?)', 'text', 1],
      ['availability', 'Availability to Start Work?', 'date', 1],
    ],
  },
];

const TESTS = [
  ['typing', 'Typing test – share screenshot', 'https://www.speedtypingonline.com/typing-test', 'image/*,.pdf'],
  ['disc', 'DISC personality test – share PDF', 'https://discpersonalitytesting.com/free-disc-test/', '.pdf,image/*'],
];

export default function Apply() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [f, setF] = useState({});
  const [files, setFiles] = useState({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api(`/public/apply/${token}`).then((d) => {
      setInfo(d);
      setF({ employee_name: d.name, contact: d.mobile, email: d.email || '', position: d.designation || '', ...(d.form_data || {}) });
    }).catch((e) => setError(e.message));
  }, [token]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const form = new FormData();
      const answers = {};
      for (const sec of INTERVIEW_FORM) if (!sec.when || sec.when(f)) for (const [k] of sec.fields) if (f[k] != null && f[k] !== '') answers[k] = f[k];
      form.append('answers', JSON.stringify(answers));
      for (const [k, v] of Object.entries(files)) if (v) form.append(k, v);
      await api(`/public/apply/${token}`, { method: 'POST', form });
      setDone(true);
      window.scrollTo(0, 0);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  if (error && !info) return <PublicShell title="Interview form"><ErrorBox error={error} /></PublicShell>;
  if (!info) return <Spinner />;
  const sections = INTERVIEW_FORM.filter((s) => !s.when || s.when(f));
  return (
    <PublicShell title={`Interview form – ${info.designation || 'Job opening'}`} subtitle={info.company}>
      {done ? (
        <div className="card p-8 text-center"><CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" /><h2 className="mt-3 text-lg font-semibold">Thank you, {f.employee_name || info.name}!</h2><p className="mt-1 text-sm text-slate-500">Your form is received. Our HR team will call you for the interview.</p></div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {sections.map((sec, si) => (
            <div key={sec.title} className="card overflow-hidden">
              <div className="bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">Section {si + 1} of {sections.length + 1} · {sec.title}</div>
              <div className="space-y-3 p-5">
                {sec.fields.map(([k, label, type, req, opts]) => (
                  <Field key={k} label={`${label}${req ? ' *' : ''}`}>
                    {type === 'radio' ? (
                      <div className="flex flex-wrap gap-4 pt-1">
                        {opts.map((o) => <label key={o} className="flex items-center gap-2 text-sm"><input type="radio" name={k} value={o} required={!!req} checked={f[k] === o} onChange={set(k)} className="h-4 w-4 accent-indigo-600" />{o}</label>)}
                      </div>
                    ) : type === 'textarea' ? <textarea className="input" rows={2} required={!!req} value={f[k] ?? ''} onChange={set(k)} />
                      : <input className="input" type={type} required={!!req} value={f[k] ?? ''} onChange={set(k)} />}
                  </Field>
                ))}
              </div>
            </div>
          ))}
          <div className="card overflow-hidden">
            <div className="bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">Section {sections.length + 1} of {sections.length + 1} · Tests & resume</div>
            <div className="space-y-4 p-5">
              {TESTS.map(([k, label, url, accept]) => (
                <Field key={k} label={`${label} *`}>
                  <a href={url} target="_blank" rel="noreferrer" className="link mb-1.5 inline-flex items-center gap-1 text-sm">Open the test <ExternalLink className="h-3.5 w-3.5" /></a>
                  <input type="file" className="input" accept={accept} required={!info.files?.[k]} onChange={(e) => setFiles({ ...files, [k]: e.target.files[0] })} />
                  {info.files?.[k] && <div className="mt-1 text-xs text-slate-500">Already received – upload again to replace.</div>}
                </Field>
              ))}
              <Field label={info.has_resume ? 'Resume (already received – upload again to replace)' : 'Upload your resume (PDF / photo) *'}>
                <input type="file" className="input" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" required={!info.has_resume} onChange={(e) => setFiles({ ...files, resume: e.target.files[0] })} />
              </Field>
            </div>
          </div>
          <ErrorBox error={error} />
          <Button className="w-full" loading={busy}>Submit</Button>
        </form>
      )}
    </PublicShell>
  );
}
