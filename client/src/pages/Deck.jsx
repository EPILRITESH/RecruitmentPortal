import { Fragment, useMemo, useState, useEffect, useRef, createContext, useContext } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, LabelList, ResponsiveContainer, Tooltip } from 'recharts';
import { ChevronDown, Settings2, LayoutDashboard, Users, UserCheck, Briefcase, HeartHandshake, Wallet, CalendarDays, Copy } from 'lucide-react';
import { api, auth } from '../api';
import { useApi, Spinner, Modal, Button, toast } from '../components/ui';

// RECRUITMENT DECK – 2026 (VER-2): the Looker Studio report, page by page, inside the portal.

const PAGES = [
  ['1', '1) ACTUAL - RECRUITMENT SUMMARY'],
  ['2', '2) ACTUAL - OUTWARD - 5*3 / 5*4'],
  ['3', '3) ACTUAL - OUTWARD - Candidates'],
  ['4', '4) PLANNED - OUTWARD - 5*3 / 5*4'],
  ['5', '5) ACTUAL - ONBOARD - 5*3 / 5*4'],
  ['6', '6) ACTUAL - ONBOARD - Candidates'],
  ['7a', '7-A) ACTUAL - 5*4 Placement Weekly'],
  ['7b', '7-B) ACTUAL - 5*4 Placement Agency'],
  ['8', '8) RETENTION NAME WISE'],
  ['8a', '8-A) MONTHWISE RETENTION'],
  ['9', '9) AGENCY PAYMENT SUMMARY'],
];
// side panel: pages grouped by module
const GROUPS = [
  { title: 'Summary', icon: LayoutDashboard, color: '#1a73e8', pages: [['1', 'Recruitment summary', 'Actual']] },
  { title: 'Outward', icon: Users, color: '#e52592', pages: [['2', 'Outward 5×3 / 5×4', 'Actual'], ['3', 'Outward candidates', 'Actual'], ['4', 'Outward 5×3 / 5×4', 'Planned']] },
  { title: 'Onboarding', icon: UserCheck, color: '#e8710a', pages: [['5', 'Onboard 5×3 / 5×4', 'Actual'], ['6', 'Onboard candidates', 'Actual']] },
  { title: 'Placement', icon: Briefcase, color: '#12b5cb', pages: [['7a', 'Placement weekly', '5×4'], ['7b', 'Placement agency', '5×4']] },
  { title: 'Retention', icon: HeartHandshake, color: '#34a853', pages: [['8', 'Retention name wise', ''], ['8a', 'Monthwise retention', '']] },
  { title: 'Payments', icon: Wallet, color: '#f9ab00', pages: [['9', 'Agency payment summary', '']] },
];
const PAGE_NO = { '7a': '7-A', '7b': '7-B', '8a': '8-A' };
const pageTitle = (k) => {
  const [, l, tag] = GROUPS.flatMap((g) => g.pages).find((x) => x[0] === k) || [];
  return l ? `${l}${tag === 'Actual' ? ' · Actual date' : tag === 'Planned' ? ' · Planned date' : ''}` : '';
};

const C = { outward: '#2563eb', screening: '#06b6d4', interview: '#db2777', selection: '#f97316', retained: '#eab308' };
// planned-target cells (soft pink) and the page title shown in the deck header
const PLAN = { background: '#fde7ef', color: '#9d174d' };
const DeckPage = createContext({ no: '', title: '' });
const KPI_COLORS = ['#2563eb', '#0891b2', '#7c3aed', '#db2777', '#f97316', '#16a34a', '#eab308'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const n0 = (v) => Number(v || 0).toLocaleString('en-US');
const money = (v) => (v ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '-');
const pct = (v) => (Number.isFinite(v) ? `${v.toFixed(2)}%` : '');
const ratio = (a, b) => (b ? (a / b) * 100 : NaN); // "x / y %" = x ÷ y × 100 (e.g. 5 interviews / 50 outward = 10%)
const mKey = (d) => d?.slice(0, 7);
const mLabel = (k, sep = '-') => (k ? `${MON[+k.slice(5, 7) - 1]}${sep}${k.slice(2, 4)}` : '');
const ddmmyy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
const ymd = (x) => x.toISOString().slice(0, 10);

// ISO week (Mon–Sun) – WEEK-50 = 07/12/26 to 13/12/26
function isoWeek(d) {
  const dt = new Date(`${d}T00:00:00Z`);
  const day = (dt.getUTCDay() + 6) % 7;
  const mon = new Date(dt); mon.setUTCDate(dt.getUTCDate() - day);
  const th = new Date(mon); th.setUTCDate(mon.getUTCDate() + 3);
  const y = th.getUTCFullYear();
  const wk = 1 + Math.floor((th - Date.UTC(y, 0, 1)) / (7 * 864e5));
  const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6);
  return { key: `${y}-${String(wk).padStart(2, '0')}`, label: `WEEK-${wk}`, start: ymd(mon), end: ymd(sun) };
}

// colour scales
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function heat(v, max, hex, min = 0.1) {
  if (!v || !max) return {};
  const a = min + (1 - min) * Math.min(1, v / max);
  const [r, g, b] = rgb(hex);
  return { background: `rgba(${r},${g},${b},${a.toFixed(2)})`, color: a > 0.6 ? '#fff' : undefined };
}
const greenHeat = (v, max) => heat(v, max, '#10b981', 0.2);
const blueHeat = (v, max) => heat(v, max, '#3b82f6', 0.12);

// ---------------------------------------------------------------- frame
function Logo() {
  return (
    <div className="flex h-[54px] w-[138px] shrink-0 items-center justify-center rounded-xl bg-[#f3ead6] px-1.5 shadow-lg shadow-black/20 ring-1 ring-white/40">
      <img src="/eminent-logo.png" alt="Eminent Paper Industries LLP" className="max-h-[48px] max-w-full mix-blend-multiply" />
    </div>
  );
}
const TONE = { cyan: '#22d3ee', orange: '#fb923c', amber: '#fbbf24' }; // accent dot of each filter
function FilterBox({ label, value, options, onChange, tone = 'cyan' }) {
  return (
    <label className={`relative flex h-9 min-w-[130px] max-w-[190px] flex-1 cursor-pointer items-center gap-2 rounded-lg px-3 text-[11px] font-medium uppercase tracking-wide shadow-sm ring-1 transition ${value ? 'bg-white text-slate-900 ring-white' : 'bg-white/10 text-white ring-white/25 hover:bg-white/20'}`}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TONE[tone] }} />
      <span className="truncate pr-4">{value ? options.find((o) => (o.value ?? o) === value)?.label ?? value : label}</span>
      <ChevronDown className="absolute right-2 h-3.5 w-3.5 opacity-70" />
      <select className="absolute inset-0 cursor-pointer opacity-0" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{label}</option>
        {options.map((o) => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}
      </select>
    </label>
  );
}
// Monday-first month calendar (weeks run Monday → Sunday everywhere in the deck)
function MiniCal({ month, setMonth, value, onPick }) {
  const y = +month.slice(0, 4), m = +month.slice(5, 7) - 1;
  const first = new Date(Date.UTC(y, m, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => ymd(new Date(Date.UTC(y, m, i + 1))))];
  const shift = (n) => setMonth(ymd(new Date(Date.UTC(y, m + n, 1))).slice(0, 7));
  const inSel = (d) => value.from && value.to && d >= value.from && d <= value.to;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <button className="rounded px-2 py-0.5 hover:bg-slate-100" onClick={() => shift(-1)}>‹</button>
        <span className="font-semibold">{MON[m]} {y}</span>
        <button className="rounded px-2 py-0.5 hover:bg-slate-100" onClick={() => shift(1)}>›</button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <div key={d} className="py-0.5 text-[10px] font-semibold text-slate-400">{d}</div>)}
        {cells.map((d, i) => !d ? <div key={`e${i}`} /> : (
          <button key={d} onClick={() => onPick(d)}
            className={`rounded py-1 text-[11px] ${d === value.from || d === value.to ? 'bg-[#1a73e8] font-semibold text-white' : inSel(d) ? 'bg-sky-100 text-sky-900' : 'hover:bg-slate-100'}`}>{+d.slice(8)}</button>
        ))}
      </div>
    </div>
  );
}
function DateRange({ value, onChange, today }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState((value.from || today).slice(0, 7));
  const [picking, setPicking] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);
  const t = new Date(`${today}T00:00:00Z`);
  const mStart = (y, m) => ymd(new Date(Date.UTC(y, m, 1)));
  const mEnd = (y, m) => ymd(new Date(Date.UTC(y, m + 1, 0)));
  const y = t.getUTCFullYear(), m = t.getUTCMonth();
  const wk = isoWeek(today);
  const addD = (d, n) => ymd(new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 864e5));
  const presets = [['This week (Mon–Sun)', wk.start, wk.end], ['Last week', addD(wk.start, -7), addD(wk.start, -1)], ['This month', mStart(y, m), mEnd(y, m)],
    ['Last month', mStart(y, m - 1), mEnd(y, m - 1)], ['This year', `${y}-01-01`, `${y}-12-31`], ['All dates', '', '']];
  const fmt = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const pick = (d) => {
    if (!picking) { setPicking(d); onChange({ from: d, to: d }); return; }
    const [a, b] = picking <= d ? [picking, d] : [d, picking];
    setPicking(null); onChange({ from: a, to: b }); setOpen(false);
  };
  return (
    <div ref={ref} className="relative min-w-[190px] max-w-[230px] flex-1">
      <button onClick={() => setOpen(!open)} className={`flex h-9 w-full items-center gap-2 rounded-lg px-3 text-[11px] font-medium shadow-sm ring-1 transition ${value.from || value.to ? 'bg-white text-slate-900 ring-white' : 'bg-white/10 text-white ring-white/25 hover:bg-white/20'}`}>
        <CalendarDays className="h-3.5 w-3.5 shrink-0 opacity-70" />
        <span className="flex-1 truncate text-left">{value.from || value.to ? `${value.from ? fmt(value.from) : '…'} - ${value.to ? fmt(value.to) : '…'}` : 'Select date range'}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-2xl">
          <div className="mb-3 flex flex-wrap gap-1">{presets.map(([l, f, to]) => (
            <button key={l} className={`rounded-full border px-2 py-0.5 ${value.from === f && value.to === to ? 'border-[#1a73e8] bg-sky-50 text-[#1a73e8]' : 'border-slate-200 hover:bg-slate-50'}`}
              onClick={() => { onChange({ from: f, to }); setPicking(null); setOpen(false); }}>{l}</button>
          ))}</div>
          <MiniCal month={month} setMonth={setMonth} value={value} onPick={pick} />
          <div className="mt-2 text-[10px] text-slate-400">{picking ? 'Now pick the end date' : 'Pick a start date, then an end date · weeks run Monday → Sunday'}</div>
        </div>
      )}
    </div>
  );
}
function Canvas({ filters, children }) {
  const pg = useContext(DeckPage);
  return (
    <div className="mx-auto w-full max-w-[1120px] overflow-hidden rounded-2xl bg-white shadow-xl shadow-slate-300/50 ring-1 ring-slate-200">
      <div className="relative flex flex-wrap items-center gap-4 bg-gradient-to-r from-[#0b2a20] via-[#12432f] to-[#1d6b45] px-5 py-4">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald-400/10 blur-2xl" />
        <Logo />
        <div className="min-w-[180px] flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-300/90">Recruitment Deck · 2026{pg.no ? ` · Page ${pg.no}` : ''}</div>
          <div className="mt-0.5 text-lg font-semibold leading-tight text-white">{pg.title}</div>
        </div>
        {filters && <div className="relative flex flex-wrap items-center justify-end gap-2">{filters}</div>}
      </div>
      <div className="bg-gradient-to-b from-slate-50/80 to-white px-4 pb-10 pt-6 sm:px-7">{children}</div>
    </div>
  );
}
function Kpis({ items }) {
  return (
    <div className="mb-7 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))' }}>
      {items.map(([l, v], i) => {
        const col = KPI_COLORS[i % KPI_COLORS.length];
        return (
          <div key={l} className="group relative overflow-hidden rounded-xl bg-white px-4 pb-3 pt-4 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${col}, ${col}66)` }} />
            <div className="absolute -right-6 -top-6 h-16 w-16 rounded-full opacity-[0.07]" style={{ background: col }} />
            <div className="truncate text-[10.5px] font-semibold uppercase tracking-wide text-slate-500" title={l}>{l}</div>
            <div className="mt-1 text-[26px] font-bold leading-none tabular-nums text-slate-900">{n0(v)}</div>
          </div>
        );
      })}
    </div>
  );
}
const Title = ({ children, className = '' }) => (
  <div className={`mb-2.5 flex items-center gap-2 text-[12.5px] font-semibold tracking-wide text-slate-800 ${className}`}>
    <span className="h-4 w-1 rounded-full bg-gradient-to-b from-emerald-500 to-teal-600" />{children}
  </div>
);
const th = 'border-b border-slate-200 bg-slate-50 px-2 py-2 text-[10px] font-semibold uppercase leading-tight tracking-wide text-slate-500';
const td = 'border-b border-slate-100 px-2 py-1.5 text-[11.5px] tabular-nums text-slate-700';
const box = 'rounded-xl bg-white ring-1 ring-slate-200';

// ---------------------------------------------------------------- data helpers
function useDeck(data, f) {
  return useMemo(() => {
    if (!data) return null;
    const cand = Object.fromEntries(data.candidates.map((c) => [c.id, c]));
    const ok = (c) => (!f.designation || c.designation === f.designation) && (!f.source || c.source === f.source);
    const events = data.events.map((e) => ({ ...e, ...cand[e.c] })).filter(ok);
    return { cand, events };
  }, [data, f.designation, f.source]);
}
const inRange = (d, r) => d && (!r.from || d >= r.from) && (!r.to || d <= r.to);
const count = (evs, t, r, by = 'd') => evs.filter((e) => e.t === t && inRange(e[by], r)).length;
function groupCount(evs, metrics, r, keyFn, by = 'd') {
  const g = {};
  for (const e of evs) {
    if (!metrics.includes(e.t) || !inRange(e[by], r)) continue;
    const k = keyFn(e[by]); (g[k] ||= {})[e.t] = (g[k][e.t] || 0) + 1;
  }
  return g;
}
function weeksIn(r, evs, by, today) {
  const from = r.from || evs.reduce((m, e) => (e[by] && e[by] < m ? e[by] : m), '9999');
  let to = r.to || evs.reduce((m, e) => (e[by] && e[by] > m ? e[by] : m), '0000');
  if (today && to > today) to = today;
  if (from > to) return [];
  const out = []; const seen = new Set();
  for (let d = new Date(`${from}T00:00:00Z`); ymd(d) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const w = isoWeek(ymd(d)); if (!seen.has(w.key)) { seen.add(w.key); out.push(w); }
  }
  return out.reverse();
}
function monthsIn(r, evs, by, today) {
  const from = r.from || evs.reduce((m, e) => (e[by] && e[by] < m ? e[by] : m), '9999');
  let to = r.to || evs.reduce((m, e) => (e[by] && e[by] > m ? e[by] : m), '0000');
  if (today && to > today) to = today;
  if (from > to) return [];
  const out = [];
  for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); ymd(d).slice(0, 7) <= to.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) out.push(ymd(d).slice(0, 7));
  return out.reverse();
}

// planned vs actual report (5*3 weekly / 5*4 monthly)
function PlanTable({ title, mode, cols, evs, range, by, targets, pcts = [], heatActual, today }) {
  const periods = mode === 'week' ? weeksIn(range, evs, by, today) : monthsIn(range, evs, by, today);
  const g = groupCount(evs, [...new Set([...cols.map((c) => c[0]), ...pcts.flatMap(([a, b]) => [a, b])])], range, (d) => (mode === 'week' ? isoWeek(d).key : mKey(d)), by);
  const rows = periods.map((p) => ({ p, v: g[mode === 'week' ? p.key : p] || {} }));
  const max = Object.fromEntries(cols.map(([m]) => [m, Math.max(0, ...rows.map((x) => x.v[m] || 0))]));
  const tot = (m) => rows.reduce((s, x) => s + (x.v[m] || 0), 0);
  const planOf = (m) => targets[m] || 0;
  return (
    <div className="mb-8">
      <Title>{title}</Title>
      <div className={`max-h-[280px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1]">
            <tr>
              {mode === 'week' ? <><th className={th}>WEEK NO.</th><th className={th}>WEEK RANGE</th></> : <><th className={th}>MO. NO.</th><th className={th}>MONTH</th></>}
              {cols.map(([m, pl, al]) => <Fragment key={m}><th className={`${th} text-right`}>{pl}</th><th className={`${th} text-right`}>{al}</th></Fragment>)}
              {pcts.map(([, , l]) => <th key={l} className={`${th} text-right`}>{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, v }) => (
              <tr key={p.key || p}>
                {mode === 'week' ? <><td className={`${td} whitespace-nowrap text-center`}>{p.label}</td><td className={`${td} whitespace-nowrap text-center`}>{ddmmyy(p.start)} to {ddmmyy(p.end)}</td></>
                  : <><td className={`${td} text-center`}>{+p.slice(5, 7)}</td><td className={`${td} whitespace-nowrap text-center`}>{mLabel(p)}</td></>}
                {cols.map(([m]) => {
                  const a = v[m] || 0;
                  const st = heatActual ? greenHeat(a, max[m]) : a >= planOf(m) && a > 0 ? { background: '#10b981', color: '#fff', fontWeight: 600 } : a > 0 ? { background: '#d1fae5', color: '#065f46' } : {};
                  return <Fragment key={m}><td className={`${td} text-right`} style={PLAN}>{planOf(m)}</td><td className={`${td} text-right`} style={st}>{a}</td></Fragment>;
                })}
                {pcts.map(([a, b, l]) => <td key={l} className={`${td} text-right`}>{pct(ratio(v[a] || 0, v[b] || 0))}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <td className={`${th} border-0`} /><td className={`${th} border-0 text-center`}>Grand total</td>
              {cols.map(([m]) => <Fragment key={m}><td className={`${th} border-0 text-right`}>{n0(planOf(m) * (rows.length ? 1 : 0))}</td><td className={`${th} border-0 text-right`}>{n0(tot(m))}</td></Fragment>)}
              {pcts.map(([a, b, l]) => <td key={l} className={`${th} border-0 text-right`}>{pct(ratio(tot(a), tot(b)))}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function NameList({ title, head, rows }) {
  const max = Math.max(0, ...rows.map((r) => r[1]));
  const total = rows.reduce((s, r) => s + r[1], 0);
  return (
    <div>
      <Title>{title}</Title>
      <div className={`max-h-[280px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1]"><tr><th className={`${th} text-left font-normal`}>{head}</th><th className={`${th} w-14 text-right font-normal`}>NO.</th></tr></thead>
          <tbody>{rows.map(([n, c]) => (
            <tr key={n}><td className={`${td} py-1 uppercase`}>{n}</td><td className={`${td} border-l text-right`} style={blueHeat(c, max)}>{c}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <div className="mt-1.5 flex items-center rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-700"><span className="flex-1">Grand total</span><span className="tabular-nums">{n0(total)}</span></div>
    </div>
  );
}
const namesOf = (evs, t, r) => {
  const m = {};
  for (const e of evs) if (e.t === t && inRange(e.d, r)) { const k = `${e.name}${e.designation ? ` - ${e.designation}` : ''}`; m[k] = (m[k] || 0) + 1; }
  return Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

// ---------------------------------------------------------------- pages
function useFilters(today, defaultRange = 'month') {
  const t = new Date(`${today}T00:00:00Z`);
  const r = defaultRange === 'month' ? { from: ymd(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1))), to: ymd(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0))) } : { from: '', to: '' };
  return useState({ designation: '', source: '', range: r, week: '', month: '', metric: '', platform: '' });
}

function Page1({ data, desigs }) {
  const [f, setF] = useFilters(data.today, 'all');
  const dk = useDeck(data, f);
  const r = f.range;
  const ev = dk.events;
  const reqs = data.requirements.filter((x) => !f.designation || x.designation === f.designation);
  const k = { outward: count(ev, 'outward', r), screening: count(ev, 'screening', r), interview: count(ev, 'interview', r), selection: count(ev, 'selection', r), retained: count(ev, 'retained', r) };
  const g = groupCount(ev, Object.keys(C), r, mKey);
  const chart = Object.keys(g).sort().reverse().slice(0, 10).map((m) => ({ m: new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }), ...Object.fromEntries(Object.keys(C).map((x) => [x, g[m][x] || 0])) }));
  const pend = {};
  for (const x of reqs.filter((q) => q.status === 'Open')) { const key = `${x.company}||${x.designation}`; pend[key] = (pend[key] || 0) + 1; }
  const pendRows = Object.entries(pend).sort((a, b) => a[0].localeCompare(b[0]));
  const names = { outward: 'No. of Outward', screening: 'No. of Screening', interview: 'No. of Interview', selection: 'No. Selection', retained: 'No. Retained' };
  return (
    <Canvas filters={<><FilterBox label="DESIGNATION" value={f.designation} options={desigs} onChange={(v) => setF({ ...f, designation: v })} /><DateRange value={r} today={data.today} onChange={(v) => setF({ ...f, range: v })} /></>}>
      <Kpis items={[['Inward', reqs.filter((x) => inRange(x.d, r)).length], ['Inward Pending', reqs.filter((x) => x.status === 'Open').length], ['Outward', k.outward], ['Screening', k.screening], ['Interview', k.interview], ['No. Selection', k.selection], ['No. Retained', k.retained]]} />
      <Title>Recruitment Status (Actual Date)</Title>
      <div className="mb-2 flex flex-wrap gap-2 text-[10.5px]">{Object.entries(names).map(([x, l]) => <span key={x} className="flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-medium text-slate-600 shadow-sm ring-1 ring-slate-200"><span className="h-2 w-2 rounded-full" style={{ background: C[x] }} />{l}</span>)}</div>
      <div className={`h-[270px] px-2 pt-2 ${box}`}>
        <ResponsiveContainer>
          <BarChart data={chart} margin={{ top: 18, right: 8, left: -14, bottom: 0 }} barCategoryGap="20%" barGap={2}>
            <CartesianGrid vertical={false} stroke="#eef2f7" strokeDasharray="4 4" />
            <XAxis dataKey="m" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} />
            <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgba(0,0,0,.1)' }} />
            {Object.keys(C).map((x) => (
              <Bar key={x} dataKey={x} name={names[x]} fill={C[x]} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                <LabelList dataKey={x} position="top" style={{ fontSize: 8.5, fill: C[x], fontWeight: 600 }} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
            <div className="mt-8 grid gap-6 md:grid-cols-[38%_1fr]">
        <div><Title>Recruitment Funnel (Actual Date)</Title><Funnel k={k} names={names} /></div>
        <div>
          <Title>PENDING INWARD LIST (As On Now)</Title>
          <div className={`max-h-[300px] overflow-auto ${box}`}>
            <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
              <thead className="sticky top-0 z-[1]"><tr><th className={`${th} text-left`}>COMPANY ▲</th><th className={`${th} text-left`}>DESIGNATION</th><th className={`${th} w-10 text-right`}>COUNT</th></tr></thead>
              <tbody>{pendRows.map(([key, c]) => { const [co, de] = key.split('||'); return (
                <tr key={key}><td className={`${td} uppercase`}>{co}</td><td className={`${td} uppercase`}>{de}</td><td className={`${td} text-right`}><span className="inline-flex min-w-[26px] justify-center rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">{c}</span></td></tr>
              ); })}</tbody>
            </table>
          </div>
          <div className="mt-2 flex items-center justify-end gap-6 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-700"><span>Grand total</span><span className="tabular-nums">{pendRows.reduce((s, x) => s + x[1], 0)}</span></div>
        </div>
      </div>
    </Canvas>
  );
}

function Funnel({ k, names }) {
  const keys = Object.keys(C);
  const top = k.outward || 1;
  return (
    <div className={`space-y-2.5 p-4 ${box}`}>
      {keys.map((x, i) => {
        const share = (k[x] / top) * 100;
        const prev = i ? k[keys[i - 1]] : null;
        return (
          <div key={x}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px]">
              <span className="font-medium text-slate-600">{names[x]}</span>
              <span className="tabular-nums"><b className="text-[13px] text-slate-900">{n0(k[x])}</b> <span className="text-slate-400">· {Math.round(share)}%</span></span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, share)}%`, background: `linear-gradient(90deg, ${C[x]}, ${C[x]}aa)` }} />
            </div>
            {prev != null && <div className="mt-0.5 text-right text-[10px] text-slate-400">{prev ? `${Math.round((k[x] / prev) * 100)}% of ${names[keys[i - 1]].replace(/^No\. (of )?/, '')}` : ''}</div>}
          </div>
        );
      })}
    </div>
  );
}

const PCT_ACTUAL = [['interview', 'outward', 'Interview / Outward %'], ['selection', 'outward', 'Selection / Outward %'], ['selection', 'interview', 'Selection / Interview %']];
const PCT_PLANNED = PCT_ACTUAL.slice(0, 2);
const OUT_COLS = [['outward', 'Planned Outward', 'No. of Outward'], ['interview', 'Planned Interview', 'No. of Interview'], ['selection', 'Planned Selection', 'No. Selection'], ['retained', 'Planned Retaintion', 'No. Retained']];
function OutwardPlan({ data, desigs, by }) {
  const [f, setF] = useFilters(data.today);
  const dk = useDeck(data, f);
  const r = f.range; const ev = dk.events;
  const tag = by === 'd' ? 'ACTUAL DATE' : 'PLANNED DATE';
  return (
    <Canvas filters={<><FilterBox label="DESIGNATION" value={f.designation} options={desigs} onChange={(v) => setF({ ...f, designation: v })} /><DateRange value={r} today={data.today} onChange={(v) => setF({ ...f, range: v })} /></>}>
      <Kpis items={[['Inward No.', data.requirements.filter((x) => (!f.designation || x.designation === f.designation) && inRange(x.d, r)).length], ['No. of Outward', count(ev, 'outward', r, by)], ['No. of Screening', count(ev, 'screening', r, by)], ['No. of Interview', count(ev, 'interview', r, by)], ['No. Selection', count(ev, 'selection', r, by)], ['No. Retained', count(ev, 'retained', r, by)]]} />
      <div className="h-6" />
      <PlanTable today={data.today} title={`Outward - 5*3 REPORT (${tag})`} mode="week" cols={OUT_COLS} evs={ev} range={r} by={by} targets={data.targets.week} pcts={by === 'd' ? PCT_ACTUAL : PCT_PLANNED} />
      <PlanTable today={data.today} title={`Outward - 5*4 REPORT (${tag})`} mode="month" cols={OUT_COLS} evs={ev} range={r} by={by} targets={data.targets.month} pcts={by === 'd' ? PCT_ACTUAL : PCT_PLANNED} heatActual={by === 'p'} />
    </Canvas>
  );
}

function OutwardCandidates({ data, desigs }) {
  const [f, setF] = useFilters(data.today, 'all');
  const dk = useDeck(data, f);
  let r = f.range;
  if (f.week) { const [a, b] = f.week.split('|'); r = { from: a, to: b }; }
  if (f.month) r = { from: `${f.month}-01`, to: `${f.month}-31` };
  const ev = dk.events;
  const weeks = weeksIn({ from: '', to: data.today }, ev.filter((e) => e.t === 'interview'), 'd').slice(0, 30).map((w) => ({ value: `${w.start}|${w.end}`, label: w.label }));
  const months = monthsIn({ from: '', to: data.today }, ev.filter((e) => e.t === 'interview'), 'd').map((m) => ({ value: m, label: mLabel(m, '.') }));
  return (
    <Canvas filters={<>
      <FilterBox label="WEEK NO." value={f.week} options={weeks} onChange={(v) => setF({ ...f, week: v, month: '' })} />
      <FilterBox label="MONTH" value={f.month} options={months} onChange={(v) => setF({ ...f, month: v, week: '' })} />
      <FilterBox label="DESIGNATION" value={f.designation} options={desigs} onChange={(v) => setF({ ...f, designation: v })} />
      <DateRange value={f.range} today={data.today} onChange={(v) => setF({ ...f, range: v, week: '', month: '' })} />
    </>}>
      <div className="mx-auto max-w-[620px]"><Kpis items={[['No. of Interview', count(ev, 'interview', r)], ['No. Selection', count(ev, 'selection', r)], ['No. Retained', count(ev, 'retained', r)]]} /></div>
      <div className="grid gap-6 md:grid-cols-2">
        <NameList title="INTERVIEWED CANDIDATES (Actual Date)" head="Interview - Candidates" rows={namesOf(ev, 'interview', r)} />
        <NameList title="SELECTED CANDIDATES (Actual Date)" head="Selected - Candidates" rows={namesOf(ev, 'selection', r)} />
        <div className="hidden md:block" />
        <NameList title="RETAINED CANDIDATES (Actual Date)" head="Retained - Candidates" rows={namesOf(ev, 'retained', r)} />
      </div>
    </Canvas>
  );
}

const PCT_ONB = [['training', 'hr', 'Training / Orientation %']];
const ONB_COLS = [['selection', 'Planned Selection', 'No. Selection'], ['hr', 'Planned HR Orientation', 'No. HR Orientation'], ['training', 'Planned No. Training', 'No. Training'],
  ['accessories', 'Plnned Accessories Provided', 'No. Accessories Provided'], ['mis', 'Planned MIS Scoring', 'No. MIS Scoring'], ['retained', 'Planned Retained', 'No. Retained']];
function OnboardPlan({ data, desigs }) {
  const [f, setF] = useFilters(data.today);
  const dk = useDeck(data, f);
  const r = f.range; const ev = dk.events;
  return (
    <Canvas filters={<><FilterBox label="DESIGNATION" value={f.designation} options={desigs} onChange={(v) => setF({ ...f, designation: v })} /><DateRange value={r} today={data.today} onChange={(v) => setF({ ...f, range: v })} /></>}>
      <Kpis items={[['No. Selection', count(ev, 'selection', r)], ['No. HR Orientation', count(ev, 'hr', r)], ['No. Training', count(ev, 'training', r)], ['No. Accessories Provided', count(ev, 'accessories', r)], ['No. MIS Scoring', count(ev, 'mis', r)], ['No. Retained', count(ev, 'retained', r)]]} />
      <div className="h-6" />
      <PlanTable today={data.today} title="Onboarding - 5*3 REPORT (ACTUAL DATE)" mode="week" cols={ONB_COLS} evs={ev} range={r} by="d" targets={data.targets.onboard_week} pcts={PCT_ONB} />
      <PlanTable today={data.today} title="Onboarding - 5*4 REPORT (ACTUAL DATE)" mode="month" cols={ONB_COLS} evs={ev} range={r} by="d" targets={data.targets.onboard_month} pcts={PCT_ONB} />
    </Canvas>
  );
}

function OnboardCandidates({ data, desigs }) {
  const [f, setF] = useFilters(data.today, 'all');
  const dk = useDeck(data, f);
  let r = f.range;
  if (f.month) r = { from: `${f.month}-01`, to: `${f.month}-31` };
  const ev = dk.events;
  const months = monthsIn({ from: '', to: data.today }, ev.filter((e) => ['hr', 'joined'].includes(e.t)), 'd').map((m) => ({ value: m, label: mLabel(m, '.') }));
  return (
    <Canvas filters={<>
      <FilterBox label="MONTH" value={f.month} options={months} onChange={(v) => setF({ ...f, month: v })} />
      <FilterBox label="DESIGNATION" value={f.designation} options={desigs} onChange={(v) => setF({ ...f, designation: v })} />
      <DateRange value={f.range} today={data.today} onChange={(v) => setF({ ...f, range: v, month: '' })} />
    </>}>
      <Kpis items={[['No. Joined', count(ev, 'joined', r)], ['No. HR Orientation', count(ev, 'hr', r)], ['No. Training', count(ev, 'training', r)], ['No. Accessories Provided', count(ev, 'accessories', r)], ['No. MIS Scoring', count(ev, 'mis', r)], ['No. Retained', count(ev, 'retained', r)]]} />
      <div className="grid gap-x-6 gap-y-8 md:grid-cols-2">
        <NameList title="HR ORIENTATION – JOINED (Actual Date)" head="Joined - Candidates" rows={namesOf(ev, 'joined', r)} />
        <NameList title="ORIENTATION - CANDIDATES (ACTUAL DATE)" head="Orientation - Candidates" rows={namesOf(ev, 'hr', r)} />
        <NameList title="TRAINING DONE (Actual Date)" head="Training - Candidates" rows={namesOf(ev, 'training', r)} />
        <NameList title="ACCESSORIES PROVIDED (Actual Date)" head="Accessories - Candidates" rows={namesOf(ev, 'accessories', r)} />
        <NameList title="MIS - CANDIDATES (ACTUAL DATE)" head="MIS - Candidates" rows={namesOf(ev, 'mis', r)} />
        <NameList title="RETAINED – 90 DAYS (Actual Date)" head="Retained - Candidates" rows={namesOf(ev, 'retained', r)} />
      </div>
    </Canvas>
  );
}

const SRC_ORDER = ['WORK INDIA', 'APNA JOB', 'LINKEDIN', 'U N PLACEMENT', 'STAFF REFERENCE', 'RISHI JOBS', 'NILESH BAROT', 'PLEASANT INC', 'KAMKAJ RECRUITMENT'];
const sortSrc = (a) => [...a].sort((x, y) => ((SRC_ORDER.indexOf(x) + 1 || 99) - (SRC_ORDER.indexOf(y) + 1 || 99)) || x.localeCompare(y));
const METRICS = [['outward', 'NO. OF OUTWARD'], ['interview', 'NO. OF INTERVIEW'], ['selection', 'NO. OF SELECTION'], ['agency', 'AGENCY PAYMENT']];
function WeeklyPortal({ data }) {
  const [f, setF] = useFilters(data.today, 'all');
  const cm = Object.fromEntries(data.candidates.map((c) => [c.id, c]));
  const ev = data.events.map((e) => ({ ...e, ...cm[e.c] }));
  const sources = sortSrc([...new Set(data.candidates.map((c) => c.source))]);
  const g = {};
  for (const e of ev) {
    if (!METRICS.some(([m]) => m === e.t) || !e.d) continue;
    const w = isoWeek(e.d).key; ((g[w] ||= {})[e.t] ||= {})[e.source] = (g[w][e.t][e.source] || 0) + 1;
  }
  // every week from the first activity up to the current week + the upcoming week (rolls forward automatically)
  const first = ev.reduce((m, e) => (e.d && METRICS.some(([x]) => x === e.t) && e.d < m ? e.d : m), data.today);
  const next = ymd(new Date(new Date(`${data.today}T00:00:00Z`).getTime() + 7 * 864e5));
  const wk = weeksIn({ from: first, to: next }, [], 'd');
  const weeks = wk.map((w) => w.key);
  const info = Object.fromEntries(wk.map((w) => [w.key, w]));
  const cur = isoWeek(data.today).key;
  const label = (k) => `WEEK-${+k.slice(5)}`;
  const rows = weeks.filter((w) => !f.week || w === f.week).flatMap((w) => METRICS.filter(([m]) => !f.metric || m === f.metric).map(([m, l]) => ({ w, m, l, v: g[w]?.[m] || {} })));
  return (
    <Canvas filters={<>
      <FilterBox tone="orange" label="WEEK" value={f.week} options={weeks.map((w) => ({ value: w, label: `${label(w)}${w === cur ? ' (current)' : w > cur ? ' (upcoming)' : ''}` }))} onChange={(v) => setF({ ...f, week: v })} />
      <FilterBox tone="orange" label="METRIC" value={f.metric} options={METRICS.map(([value, label]) => ({ value, label }))} onChange={(v) => setF({ ...f, metric: v })} />
    </>}>
      <div className="h-6" />
      <Title>WEEKLY PORTAL SUMMARY</Title>
      <div className={`max-h-[560px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1]"><tr><th className={th}>WEEK</th><th className={`${th} text-left`}>METRIC</th>{sources.map((s) => <th key={s} className={`${th} text-left`}>{s}</th>)}</tr></thead>
          <tbody>{rows.map((x) => (
            <tr key={x.w + x.m} style={x.w === cur ? { background: '#ecfdf5' } : x.w > cur ? { background: '#f8fafc', color: '#94a3b8' } : undefined}><td className={`${td} whitespace-nowrap text-center`} title={`${ddmmyy(info[x.w].start)} to ${ddmmyy(info[x.w].end)}`}>{label(x.w)}{x.w === cur ? ' ●' : ''}</td><td className={`${td} whitespace-nowrap`}>{x.l}</td>{sources.map((s) => <td key={s} className={`${td}`}>{x.v[s] || 0}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    </Canvas>
  );
}

const AG_COLS = [['outward', 'No. of Outward', '#1a73e8'], ['share', 'No. of Outward %', '#12b5cb'], ['interview', 'No. of Interview', '#e52592'], ['selection', 'No. Selection', '#e8710a'],
  ['selpct', 'No. Selection %', '#f9ab00'], ['selint', 'Selection / Interview %', '#7cb342'], ['intout', 'Interview / Outward %', '#5e35b1']];
function agencyRow(v, monthTotal) {
  const o = v.outward || 0, i = v.interview || 0, s = v.selection || 0;
  return { outward: o, share: monthTotal ? (o / monthTotal) * 100 : 0, interview: i, selection: s, selpct: o ? (s / o) * 100 : 0, selint: ratio(s, i), intout: ratio(i, o) };
}
function AgencyTable({ title, rows, withMonth }) {
  const max = Object.fromEntries(AG_COLS.map(([k]) => [k, Math.max(0, ...rows.map((x) => Math.abs(x[k]) || 0))]));
  const show = (k, v) => (['share', 'selpct', 'selint', 'intout'].includes(k) ? (Number.isFinite(v) ? `${Math.round(v * 100) / 100}%` : '') : n0(v));
  const tot = rows.reduce((a, x) => ({ outward: a.outward + x.outward, interview: a.interview + x.interview, selection: a.selection + x.selection }), { outward: 0, interview: 0, selection: 0 });
  const T = agencyRow(tot, tot.outward);
  return (
    <div className="mb-10">
      <Title>{title}</Title>
      <div className={`overflow-hidden ${box}`}>
        <div className="max-h-[320px] overflow-auto">
          <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
            <thead className="sticky top-0 z-[1]"><tr><th className={th}>#</th>{withMonth && <th className={th}>MONTH</th>}<th className={`${th} text-left`}>CANDIDATE FROM</th>{AG_COLS.map(([k, l]) => <th key={k} className={`${th} text-right`}>{l}</th>)}</tr></thead>
            <tbody>{rows.map((x, i) => (
              <tr key={i}><td className={`${td}`}>{i + 1}.</td>{withMonth && <td className={`${td} whitespace-nowrap text-center`}>{mLabel(x.month)}</td>}<td className={`${td}`}>{x.source}</td>
                {AG_COLS.map(([k, , col]) => <td key={k} className={`${td} text-right`} style={heat(Math.abs(x[k]) || 0, max[k], col, 0.12)}>{show(k, x[k])}</td>)}</tr>
            ))}</tbody>
            <tfoot className="sticky bottom-0 bg-white"><tr className="font-bold">
              <td className={`${th} border-t border-slate-300`} colSpan={withMonth ? 3 : 2}><span className="pl-10">Grand total</span></td>
              {AG_COLS.map(([k]) => <td key={k} className={`${th} border-t border-slate-300 text-right`}>{show(k, T[k])}</td>)}
            </tr></tfoot>
          </table>
        </div>
        <div className="px-2 pb-1 text-right text-[9px] text-slate-500">1 - {rows.length} / {rows.length}</div>
      </div>
    </div>
  );
}
function AgencyPerf({ data, desigs }) {
  const [f, setF] = useFilters(data.today);
  const dk = useDeck(data, f);
  const r = f.range; const ev = dk.events;
  const sources = sortSrc([...new Set(data.candidates.map((c) => c.source))]);
  const byMS = {}; const bySrc = {};
  for (const e of ev) {
    if (!['outward', 'interview', 'selection'].includes(e.t) || !inRange(e.d, r)) continue;
    const k = `${mKey(e.d)}|${e.source}`; (byMS[k] ||= {})[e.t] = (byMS[k][e.t] || 0) + 1;
    (bySrc[e.source] ||= {})[e.t] = (bySrc[e.source][e.t] || 0) + 1;
  }
  const mTot = {};
  for (const [k, v] of Object.entries(byMS)) mTot[k.split('|')[0]] = (mTot[k.split('|')[0]] || 0) + (v.outward || 0);
  const rows = Object.entries(byMS).map(([k, v]) => { const [month, source] = k.split('|'); return { month, source, ...agencyRow(v, mTot[month]) }; })
    .sort((a, b) => b.month.localeCompare(a.month) || b.outward - a.outward);
  const all = Object.values(bySrc).reduce((s, v) => s + (v.outward || 0), 0);
  const sum = Object.entries(bySrc).map(([source, v]) => ({ source, ...agencyRow(v, all) })).sort((a, b) => b.outward - a.outward);
  return (
    <Canvas filters={<>
      <FilterBox label="DESIGNATION" value={f.designation} options={desigs} onChange={(v) => setF({ ...f, designation: v })} />
      <FilterBox label="CANDIDATE FROM" value={f.source} options={sources} onChange={(v) => setF({ ...f, source: v })} />
      <DateRange value={r} today={data.today} onChange={(v) => setF({ ...f, range: v })} />
    </>}>
      <AgencyTable title="MONTH WISE PLACEMENT AGENCY - PERFORMAN (ACTUAL DATE)" rows={rows} withMonth />
      <AgencyTable title="PLACEMENT AGNECY - PERFORMANCE SUMMARY" rows={sum} />
    </Canvas>
  );
}

function RetentionNames({ data }) {
  const ret = data.events.filter((e) => e.t === 'retained' && e.d).map((e) => ({ ...e, name: data.candidates.find((c) => c.id === e.c)?.name }));
  const months = [...new Set(ret.map((e) => mKey(e.d)))].sort().reverse();
  const names = {};
  for (const e of ret) (names[e.name] ||= {})[mKey(e.d)] = (names[e.name][mKey(e.d)] || 0) + 1;
  const rows = Object.entries(names).sort((a, b) => Object.keys(a[1])[0].localeCompare(Object.keys(b[1])[0]) || a[0].localeCompare(b[0]));
  return (
    <Canvas>
      <div className="h-2" />
      <div className="mb-2 text-center text-[11px] font-bold">Month wise Retention Report</div>
      <div className={`max-h-[560px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1]">
            <tr><th colSpan={months.length + 1} className="bg-slate-100 px-2 py-1.5 text-right text-[10px] font-semibold uppercase tracking-wide text-slate-500">Month / Record Count</th></tr>
            <tr><th className={`${th} text-left font-normal`}>NAME</th>{months.map((m) => <th key={m} className={`${th} text-right font-normal`}>{mLabel(m, '.')}</th>)}</tr>
          </thead>
          <tbody>{rows.map(([n, v]) => (
            <tr key={n}><td className={`${td} max-w-[120px] truncate border-r`}>{n}</td>{months.map((m) => <td key={m} className={`${td} text-right`} style={v[m] ? { background: '#eff6ff', color: '#1d4ed8', fontWeight: 600 } : { color: '#cbd5e1' }}>{v[m] || 0}</td>)}</tr>
          ))}</tbody>
          <tfoot><tr className="font-bold"><td className={`${th} border-t border-slate-300`}>Grand total</td>{months.map((m) => <td key={m} className={`${th} border-t border-slate-300 text-right`}>{ret.filter((e) => mKey(e.d) === m).length}</td>)}</tr></tfoot>
        </table>
      </div>
    </Canvas>
  );
}

function RetentionMonthNames({ data }) {
  const y = data.today.slice(0, 4);
  const months = Array.from({ length: +data.today.slice(5, 7) }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const by = {};
  for (const e of data.events) if (e.t === 'retained' && e.d && months.includes(mKey(e.d))) (by[mKey(e.d)] ||= []).push(data.candidates.find((c) => c.id === e.c)?.name);
  const n = Math.max(0, ...Object.values(by).map((a) => a.length));
  const rows = Array.from({ length: n }, (_, i) => months.map((m) => { const a = by[m] || []; return a[a.length - n + i] || '-'; }));
  return (
    <Canvas>
      <div className="h-6" />
      <Title>MONTHWISE RETATION WITH NAMES</Title>
      <div className={`overflow-x-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead><tr><th className={th} />{months.map((m) => <th key={m} className={`${th} text-left`}>{mLabel(m)}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}><td className={`${td}`}>{i + 1}.</td>{r.map((x, j) => <td key={j} className={`${td} align-top`}>{x}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
      <div className="mt-6 text-right text-[10px] text-slate-500">1 - {rows.length} / {rows.length}</div>
    </Canvas>
  );
}

function PaymentSummary({ data }) {
  const [f, setF] = useFilters(data.today, 'all');
  const pays = [
    ...data.portal.filter((p) => p.d).map((p) => ({ m: mKey(p.d), plat: p.platform, a: p.amount })),
    ...data.events.filter((e) => e.t === 'agency' && e.d && e.amt).map((e) => ({ m: mKey(e.d), plat: data.candidates.find((c) => c.id === e.c)?.source, a: e.amt })),
  ];
  const allMonths = [...new Set(pays.map((p) => p.m))].sort();
  const allPlats = sortSrc([...new Set(pays.map((p) => p.plat))]);
  const months = allMonths.filter((m) => !f.month || m === f.month);
  const plats = allPlats.filter((p) => !f.platform || p === f.platform);
  const v = {};
  for (const p of pays) v[`${p.m}|${p.plat}`] = (v[`${p.m}|${p.plat}`] || 0) + p.a;
  const cell = (m, p) => v[`${m}|${p}`] || 0;
  const max = Math.max(0, ...months.flatMap((m) => plats.map((p) => cell(m, p))));
  const rowT = (m) => plats.reduce((s, p) => s + cell(m, p), 0);
  const colT = (p) => months.reduce((s, m) => s + cell(m, p), 0);
  return (
    <Canvas filters={<>
      <FilterBox tone="amber" label="Month" value={f.month} options={allMonths.map((m) => ({ value: m, label: mLabel(m, '.') }))} onChange={(x) => setF({ ...f, month: x })} />
      <FilterBox tone="amber" label="Platform" value={f.platform} options={allPlats} onChange={(x) => setF({ ...f, platform: x })} />
    </>}>
      <div className="h-6" />
      <Title>MONTHWISE PLACEMENT AGENCY - PAYMENT SUMMARY</Title>
      <div className={`overflow-x-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead>
            <tr><th colSpan={plats.length + 3} className="px-2 pt-1 text-right text-[13px] font-semibold">Platform / Payment</th></tr>
            <tr>
              <th className={`${th} border-b border-slate-200 text-left font-normal`}>Month No</th><th className={`${th} border-b border-slate-200 border-r text-left font-normal`}>Month</th>
              {plats.map((p) => <th key={p} className={`${th} border-b border-slate-200 border-r border-r-slate-200 text-right font-normal`}>{p}</th>)}
              <th className={`${th} border-b border-l border-slate-200 text-right`}>Grand total</th>
            </tr>
          </thead>
          <tbody>{months.map((m) => (
            <tr key={m}>
              <td className={`${td}`}>{+m.slice(5)}</td><td className={`${td} whitespace-nowrap border-r border-r-slate-200`}>{mLabel(m, '.')}</td>
              {plats.map((p) => <td key={p} className={`${td} border-r border-r-slate-200 text-right`} style={blueHeat(cell(m, p), max)}>{money(cell(m, p))}</td>)}
              <td className={`${td} border-l border-l-slate-200 text-right font-bold`}>{money(rowT(m))}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr className="font-bold">
            <td className={`${th} border-t-2 border-slate-300`} colSpan={2}>Grand total</td>
            {plats.map((p) => <td key={p} className={`${th} border-t-2 border-slate-300 text-right`}>{money(colT(p))}</td>)}
            <td className={`${th} border-t-2 border-l border-slate-300 text-right`}>{money(plats.reduce((s, p) => s + colT(p), 0))}</td>
          </tr></tfoot>
        </table>
      </div>
      <p className="mt-2 text-[9px] text-slate-500">Portal Payment (by posted date) + placement agency payments (Step 22 “Paid”, by paid date, platform = candidate source).</p>
    </Canvas>
  );
}

function TargetsModal({ targets, onClose, onSaved }) {
  const [t, setT] = useState(JSON.parse(JSON.stringify(targets)));
  const L = { week: 'Outward – per week (5*3)', month: 'Outward – per month (5*4)', onboard_week: 'Onboarding – per week', onboard_month: 'Onboarding – per month' };
  const save = async () => { await api('/deck/targets', { method: 'PUT', body: t }); toast('Targets saved'); onSaved(); onClose(); };
  return (
    <Modal open onClose={onClose} title="Planned targets (pink columns)" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>Save</Button></>}>
      <div className="space-y-4">{Object.keys(L).map((k) => (
        <div key={k}><div className="mb-1 text-sm font-semibold">{L[k]}</div>
          <div className="grid grid-cols-3 gap-2">{Object.keys(t[k]).map((m) => (
            <label key={m} className="text-xs capitalize text-slate-500">{m === 'hr' ? 'HR orientation' : m === 'mis' ? 'MIS scoring' : m}
              <input type="number" min="0" className="input !py-1" value={t[k][m]} onChange={(e) => setT({ ...t, [k]: { ...t[k], [m]: e.target.value } })} /></label>
          ))}</div></div>
      ))}</div>
    </Modal>
  );
}

export default function Deck() {
  const [params, setParams] = useSearchParams();
  const page = PAGES.some(([k]) => k === params.get('page')) ? params.get('page') : '1';
  const { data, reload } = useApi('/deck');
  const [targets, setTargets] = useState(false);
  const desigs = useMemo(() => [...new Set((data?.candidates || []).map((c) => c.designation).filter(Boolean))].sort(), [data]);
  const isAdmin = auth.user?.role === 'admin';
  const P = { 1: Page1, 2: (p) => <OutwardPlan {...p} by="d" />, 3: OutwardCandidates, 4: (p) => <OutwardPlan {...p} by="p" />, 5: OnboardPlan, 6: OnboardCandidates,
    '7a': WeeklyPortal, '7b': AgencyPerf, 8: RetentionNames, '8a': RetentionMonthNames, 9: PaymentSummary }[page];
  return (
    <div className="-mx-4 -my-6 flex min-h-screen flex-col bg-gradient-to-br from-slate-100 via-slate-50 to-emerald-50/60 sm:-mx-6 lg:flex-row">
      <aside className="shrink-0 border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="border-b border-slate-100 px-4 pb-3 pt-4">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Looker deck</div>
          <div className="mt-0.5 text-sm font-semibold text-slate-800">Recruitment Deck – 2026</div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-600"><CalendarDays className="h-3 w-3" />Weeks: Mon → Sun</span>
            {data?.duplicates > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-700" title="Same person entered more than once for the same requirement is counted once"><Copy className="h-3 w-3" />{data.duplicates} duplicates counted once</span>}
          </div>
        </div>
        <nav className="flex gap-3 overflow-x-auto p-3 lg:flex-col lg:gap-4 lg:overflow-visible">
          {GROUPS.map((g) => (
            <div key={g.title} className="shrink-0 lg:shrink">
              <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <g.icon className="h-3.5 w-3.5" style={{ color: g.color }} />{g.title}
              </div>
              <div className="flex gap-1 lg:flex-col">
                {g.pages.map(([k, l, tag]) => {
                  const on = page === k;
                  return (
                    <button key={k} onClick={() => setParams({ page: k }, { replace: true })}
                      className={`group flex shrink-0 items-center gap-2.5 rounded-xl border px-2 py-1.5 text-left transition lg:shrink ${on ? 'border-emerald-200 bg-emerald-50 shadow-sm' : 'border-transparent hover:border-slate-200 hover:bg-slate-50'}`}>
                      <span className="flex h-6 min-w-[28px] items-center justify-center rounded-md px-1 text-[10px] font-bold text-white" style={{ background: on ? g.color : '#cbd5e1' }}>{PAGE_NO[k] || k}</span>
                      <span className="min-w-0">
                        <span className={`block truncate text-[12px] ${on ? 'font-semibold text-emerald-800' : 'font-medium text-slate-700'}`}>{l}</span>
                        {tag && <span className="block text-[10px] text-slate-400">{tag === 'Planned' ? 'Planned date' : tag === 'Actual' ? 'Actual date' : tag}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        {isAdmin && (
          <div className="hidden border-t border-slate-100 p-3 lg:block">
            <button onClick={() => setTargets(true)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50">
              <Settings2 className="h-3.5 w-3.5" />Planned targets
            </button>
          </div>
        )}
      </aside>
      <main className="min-w-0 flex-1 overflow-x-auto p-3 sm:p-6">
        {!data ? <Spinner /> : <DeckPage.Provider value={{ no: PAGE_NO[page] || page, title: pageTitle(page) }}><P key={page} data={data} desigs={desigs} /></DeckPage.Provider>}
      </main>
      {targets && data && <TargetsModal targets={data.targets} onClose={() => setTargets(false)} onSaved={reload} />}
    </div>
  );
}
