import { ArrowRight } from 'lucide-react';
import { ROLE_LABEL } from '../api';
import { useApi, Card, PageHeader, Spinner, Badge } from '../components/ui';
import { FLOW_STATUS } from '../components/workflow';

const STAGES = [
  { key: 'inward', title: '1 · INWARD – we need a person (Step 1–3)', color: 'border-indigo-300 bg-indigo-50',
    text: 'HOD raises a requirement → JD comes from the JD Library → Step 1 checklist → Step 2 job posted (tick the platforms) → Step 3 PC verifies.' },
  { key: 'outward', title: '2 · OUTWARD – we find the person (Step 4–14)', color: 'border-sky-300 bg-sky-50',
    text: 'Candidates from Work India / Apna / LinkedIn / references / consultancies → screening → interested → form → interview → result (hold → Ritesh Sir → 2nd interview) → final select → mail → joining date → PC verifies.' },
  { key: 'onboarding', title: '3 · ONBOARDING – we welcome & keep the person (Step 15–27)', color: 'border-emerald-300 bg-emerald-50',
    text: 'Created automatically when the joining date is fixed (Step 13). Pre-onboarding → Day 1 → four parallel tracks up to the 90-day retention check → PC verifies.' },
];

const MENU = [
  ['Dashboard', 'Live numbers: open requirements, candidates in pipeline, joinings, retention.'],
  ['Looker', 'Your to-do list. Tabs: Inward · Outward · Onboarding · PC. Shows only steps that are planned and waiting. Click “Update” to complete a step.'],
  ['Rescue Board', 'Steps whose planned date has passed and are still not done, with the delay in days and Follow-1 / Follow-2.'],
  ['Inward – Requirements', 'Tabs: Step sheet (FMS) · Requirements list · JD Library. Open a requirement to see its JD, job posting and steps.'],
  ['Outward – Candidates', 'Tabs: Step sheet (FMS) · Candidates list (table or pipeline board). Add / import candidates here.'],
  ['Onboarding', 'Tabs: Step sheet (FMS) · Onboarding list. Open a joinee for the checklist and all steps.'],
  ['AI Agents', 'AI resume parsing, screening score and JD writing.'],
  ['Settings', 'Users (mobile + password), masters (company, source, platforms), templates, automations.'],
];

const HOWTO = [
  ['Create / update a JD', 'Inward → JD Library → Create JD → 1) select company 2) select profile. If that company already has a JD for the profile it opens for editing (Update JD). Otherwise paste or write it, use “Create with AI”, or copy another company’s JD. A new requirement for the same company + profile picks the JD up automatically.'],
  ['Record job posting', 'Post the job on the platform yourself. Then open the requirement → Job posting → tick the platform(s) → Save. The portal stores platform, date and who posted it (Posting history + Activity) and completes Step 2. Nothing is posted from the portal. Ticked by mistake? Click ✕.'],
  ['Update a step', 'From Looker, Rescue Board, the Step sheet (click an “In Progress” status) or the record’s page (“Update this step”). Pick the result, fill the step’s fields (if any), Save. The actual time is stamped and the next step is planned automatically.'],
  ['Hold case', 'Step 8 = Hold → Step 9 (ask Ritesh Sir). “Still on Hold” re-plans Step 9; “Selected” → Step 10 (2nd interview) → Step 11.'],
  ['Joining date', 'Step 13 “Joining date fixed” needs the date. It creates the Onboarding record; Steps 15, 22–26 are planned from the joining date.'],
];

const RULES = [
  'A step starts only after the previous step is completed with a result that allows it. Example: rejected at Step 4 → Step 5 is never planned.',
  'Rejected / Not Interested / Not Filled / Not Came / Not Joining / Future Hold / Left / Not Joined stop the flow – later steps become “Not Applicable”.',
  'When an Outward flow stops at Step 8 or later, Step 14 (PC verification) is still planned. When an Onboarding ends (Left / Not Joined / 90 days working), Step 27 (PC) is planned.',
  'Planned date = previous step’s actual + TAT in working days. Onboarding Steps 15, 22, 23, 24, 25, 26 are planned from the joining date.',
  'A step without a planned date never appears in Looker or Rescue Board.',
  'Rescue Board: a step moves there only after its planned date has passed and it is still not done. Delay = today − planned date (days).',
  'Delay in the Step sheet: done step = actual date − planned date; open step = today − planned date. 0 = on time.',
];

const ROUTINE = [
  'Open Looker every morning – clear the Rescue Board (late) first, then today’s steps.',
  'Add every candidate the same day you get the profile (upload resume → AI fills it).',
  'Use the WhatsApp button on each task – the right template is already selected.',
  'Steps run in sequence – the portal does not let you skip a step.',
  'Write a short remark when the result is negative – it helps the next hiring.',
  'After posting a job on any platform, tick it in Job posting the same day.',
  'PC: open Looker → PC tab daily – verify Step 3 / 14 / 27 and follow up late steps.',
];

const OLD_NEW = [
  ['INWARD / OUTWARD / ONBOARDING FMS sheets', 'Step sheet (FMS) tab in each section – Planned / Actual / Status / Delay'],
  ['Google Form (Inward)', 'New requirement form in the portal'],
  ['JD in Word / PDF', 'JD Library – Company → Profile → JD'],
  ['Outward Google Form', 'Add candidate + AI CV parser + duplicate mobile check'],
  ['Candidate fills Google Form / printout', 'Personal form link on WhatsApp – Step 6 ticks itself'],
  ['Looker → update status one by one', 'Looker – Update, next step planned automatically'],
  ['Rescue Sheet – FMS 26', 'Rescue Board – Planned / Delay days / Follow-1 / Follow-2'],
  ['PC Checklist sheet', 'Looker → PC tab (Steps 3 / 14 / 27 + late-step follow-up)'],
  ['Job posting noted in chat / memory', 'Job posting ticks with date + who (history)'],
  ['Blank dates = 30/12/1899, #REF!', 'Empty dates stay empty, no formula errors'],
];

// what a result leads to
function resultNext(step, opt, byCode, stageSteps) {
  if (opt.end) return 'track ends';
  if (opt.outcome === 'replan') return 'same step re-planned';
  if (['reject', 'drop', 'future_hold', 'not_joined', 'left'].includes(opt.outcome)) return 'flow stops';
  const nx = opt.next ? [].concat(opt.next) : [stageSteps.find((x) => x.no > step.no && !x.optional)?.code].filter(Boolean);
  if (opt.outcome === 'onboard') return '→ Onboarding (Step 15)';
  if (!nx.length) return 'stage done';
  return '→ Step ' + nx.map((c) => byCode[c]?.no).filter(Boolean).join(', ');
}

const tat = (s) => (s.anchor === 'joining'
  ? (s.tat_days < 0 ? `${-s.tat_days} days before joining` : s.tat_days === 0 ? 'Joining day' : `Joining + ${s.tat_days} days`)
  : s.tat_days === 0 ? 'Same day' : `${s.tat_days} working day${s.tat_days == 1 ? '' : 's'}`);

export default function ProcessGuide() {
  const { data } = useApi('/steps');
  const byCode = Object.fromEntries((data || []).map((s) => [s.code, s]));
  return (
    <div className="space-y-5">
      <PageHeader title="Process Guide – FMS-26 on the portal" subtitle="Who does what, by when, and how. Result: fill our vacancy as soon as possible. Doer: Recruiter · Buddy: Maitri · Problem solver: Ritesh Sir." />
      <div className="grid gap-3 lg:grid-cols-3">
        {STAGES.map((s, i) => (
          <div key={s.key} className={`relative rounded-xl border-2 p-4 ${s.color}`}>
            <div className="font-semibold text-slate-800">{s.title}</div>
            <p className="mt-1 text-sm text-slate-600">{s.text}</p>
            {i < 2 && <ArrowRight className="absolute -right-5 top-1/2 hidden h-6 w-6 -translate-y-1/2 text-slate-400 lg:block" />}
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Where to find what" bodyClass="p-0">
          <table className="w-full"><tbody>{MENU.map(([m, d]) => (
            <tr key={m}><td className="td whitespace-nowrap text-sm font-semibold text-slate-800">{m}</td><td className="td text-sm text-slate-600">{d}</td></tr>
          ))}</tbody></table>
        </Card>
        <Card title="Step status meaning (Step sheet & record pages)">
          <div className="space-y-2 text-sm">
            {[['done', 'Step done – the result is shown (Accepted, Posted, Joined…). Yellow = a Hold result.'],
              ['progress', 'Step is planned and waiting for the doer (shown in Looker).'],
              ['late', 'Waiting and the planned date has passed (shown in Rescue Board).'],
              ['pending', 'Upcoming step – will be planned when the earlier step is done.'],
              ['rejected', 'Done with a stopping result: Rejected, Not Interested, Not Came, Left, Not Joined…'],
              ['na', 'Will not happen: the flow stopped earlier, or a branch not taken (e.g. Step 9/10 when not on hold).']].map(([k, t]) => (
              <div key={k} className="flex items-start gap-2"><Badge color={FLOW_STATUS[k].color} className="min-w-[110px] justify-center">{FLOW_STATUS[k].label}</Badge><span className="text-slate-600">{t}</span></div>
            ))}
            <div className="flex items-start gap-2"><span className="inline-block min-w-[110px] rounded bg-rose-200 px-2 py-0.5 text-center text-xs font-semibold text-rose-800">Delay</span><span className="text-slate-600">Days late. Done step: actual − planned. Open step: today − planned.</span></div>
          </div>
        </Card>
      </div>

      {!data ? <Spinner /> : STAGES.map((st) => {
        const stageSteps = data.filter((s) => s.stage === st.key).sort((a, b) => a.no - b.no);
        return (
          <Card key={st.key} title={st.title} bodyClass="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead><tr><th className="th">Step</th><th className="th">What</th><th className="th">Who</th><th className="th">How</th><th className="th">When (TAT)</th><th className="th">Result → what happens next</th></tr></thead>
                <tbody>{stageSteps.map((s) => (
                  <tr key={s.code} className="align-top">
                    <td className="td font-semibold text-slate-500">{s.no}</td>
                    <td className="td font-medium">{s.name}{s.optional ? <Badge className="ml-2">only on hold</Badge> : null}</td>
                    <td className="td text-sm">{ROLE_LABEL[s.doer_role] || s.doer_role}</td>
                    <td className="td text-sm text-slate-600">{s.how}</td>
                    <td className="td whitespace-nowrap text-sm">{tat(s)}</td>
                    <td className="td"><div className="flex flex-col gap-1">{s.options.map((o) => (
                      <div key={o.value} className="flex flex-wrap items-center gap-1.5 text-xs">
                        <Badge color={o.color === 'red' ? 'red' : o.color === 'amber' ? 'amber' : o.color === 'slate' ? 'slate' : 'green'}>{o.label}</Badge>
                        <span className="text-slate-500">{resultNext(s, o, byCode, stageSteps)}</span>
                      </div>
                    ))}</div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
        );
      })}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Rules the portal follows">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">{RULES.map((x) => <li key={x}>{x}</li>)}</ul>
        </Card>
        <Card title="How to…" bodyClass="p-0">
          <table className="w-full"><tbody>{HOWTO.map(([h, d]) => (
            <tr key={h} className="align-top"><td className="td whitespace-nowrap text-sm font-semibold text-slate-800">{h}</td><td className="td text-sm text-slate-600">{d}</td></tr>
          ))}</tbody></table>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Daily routine">
          <ol className="space-y-2 text-sm text-slate-700">
            {ROUTINE.map((x, i) => (
              <li key={i} className="flex gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">{i + 1}</span>{x}</li>
            ))}
          </ol>
        </Card>
        <Card title="Old FMS-26 sheet → New portal" bodyClass="p-0">
          <table className="w-full"><tbody>{OLD_NEW.map(([o, n]) => (
            <tr key={o}><td className="td text-sm text-slate-500">{o}</td><td className="td w-6"><ArrowRight className="h-4 w-4 text-slate-300" /></td><td className="td text-sm font-medium text-slate-700">{n}</td></tr>
          ))}</tbody></table>
        </Card>
      </div>
    </div>
  );
}
