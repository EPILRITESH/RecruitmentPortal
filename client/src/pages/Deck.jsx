import { Fragment, useMemo, useState, useEffect, useRef, createContext, useContext } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, LabelList, ResponsiveContainer, Tooltip } from 'recharts';
import { ChevronDown, ChevronRight, Settings2, LayoutDashboard, Users, UserCheck, Briefcase, HeartHandshake, Wallet, CalendarDays, CheckCircle2, Clock3, LogOut, ShieldCheck, Mic, BadgeCheck, RefreshCw, Target, BarChart3, ListFilter, Filter, Table2, TrendingUp, ClipboardList, GraduationCap, UserPlus, Star, Search, MessagesSquare, IndianRupee } from 'lucide-react';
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
  ['10', '10) JOB PORTAL PERFORMANCE – QUARTERLY'],
];
// side panel: pages grouped by module
const GROUPS = [
  { title: 'Summary', icon: LayoutDashboard, color: '#1a73e8', pages: [['1', 'Recruitment summary', 'Actual']] },
  { title: 'Outward', icon: Users, color: '#e52592', pages: [['2', 'Outward 5×3 / 5×4', 'Actual'], ['3', 'Outward candidates', 'Actual'], ['4', 'Outward 5×3 / 5×4', 'Planned']] },
  { title: 'Onboarding', icon: UserCheck, color: '#e8710a', pages: [['5', 'Onboard 5×3 / 5×4', 'Actual'], ['6', 'Onboard candidates', 'Actual']] },
  { title: 'Placement', icon: Briefcase, color: '#12b5cb', pages: [['7a', 'Placement weekly', '5×4'], ['7b', 'Placement agency', '5×4'], ['10', 'Job portal quarterly', 'Apna / WorkIndia']] },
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
const PLAN = { background: '#f9b4cd', color: '#831843', fontWeight: 600 };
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
  return <img src="/eminent-logo.png" alt="Eminent Paper Industries LLP" className="h-14 w-auto max-w-[190px] object-contain mix-blend-multiply" />;
}
const TONE = { cyan: '#22d3ee', orange: '#fb923c', amber: '#fbbf24' }; // accent dot of each filter
const filterIcon = (label) => (/WEEK|MONTH/i.test(label) ? CalendarDays : /DESIGNATION/i.test(label) ? Target : ListFilter);
function FilterBox({ label, value, options, onChange }) {
  const Icon = filterIcon(label);
  return (
    <label className={`relative flex h-10 min-w-[140px] max-w-[210px] flex-1 cursor-pointer items-center gap-2 rounded-xl bg-white px-3 text-[11.5px] font-semibold uppercase tracking-wide text-slate-800 shadow-md shadow-black/10 ring-2 transition hover:shadow-lg ${value ? 'ring-emerald-300' : 'ring-transparent'}`}>
      <Icon className="h-4 w-4 shrink-0 text-slate-600" />
      <span className="truncate pr-5">{value ? options.find((o) => (o.value ?? o) === value)?.label ?? value : label}</span>
      <ChevronDown className="absolute right-2.5 h-4 w-4 text-slate-500" />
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
    <div ref={ref} className="relative min-w-[200px] max-w-[250px] flex-1">
      <button onClick={() => setOpen(!open)} className={`flex h-10 w-full items-center gap-2 rounded-xl bg-white px-3 text-[11.5px] font-semibold text-slate-800 shadow-md shadow-black/10 ring-2 transition hover:shadow-lg ${value.from || value.to ? 'ring-emerald-300' : 'ring-transparent'}`}>
        <CalendarDays className="h-4 w-4 shrink-0 text-slate-600" />
        <span className="flex-1 truncate text-left">{value.from || value.to ? `${value.from ? fmt(value.from) : '…'} - ${value.to ? fmt(value.to) : '…'}` : 'Select date range'}</span><ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-2xl">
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
function Canvas({ filters, children, boxed }) {
  const pg = useContext(DeckPage);
  return (
    <div className="mx-auto w-full max-w-[1240px]">
      <div className="relative z-20 rounded-[28px] bg-gradient-to-r from-[#0d4a2f] via-[#14653f] to-[#1f8a4c] px-4 pb-6 pt-5 shadow-xl shadow-emerald-900/20 sm:px-6">
        {/* soft curves like a Power BI banner */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full rounded-[28px]" preserveAspectRatio="none" viewBox="0 0 1200 160">
          <path d="M0 150 C 300 90 600 170 1200 60 L1200 160 L0 160 Z" fill="#ffffff" opacity="0.06" />
          <path d="M520 0 C 700 80 900 40 1200 120 L1200 0 Z" fill="#4ade80" opacity="0.18" />
        </svg>
        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-4">
          <div className="flex min-w-[240px] flex-1 items-center gap-4">
            <span className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 sm:flex"><Users className="h-8 w-8 text-white" /></span>
            <div className="min-w-0">
              <div className="whitespace-nowrap text-[20px] font-bold leading-tight tracking-tight text-white sm:text-[26px]">Recruitment Dashboard</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-emerald-50/90">
                <span>Talent Today</span><span className="h-1 w-1 rounded-full bg-emerald-200" /><span>Growth Tomorrow</span>
                {pg.title && <span className="ml-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white ring-1 ring-white/20">{pg.no ? `Page ${pg.no} · ` : ''}{pg.title}</span>}
              </div>
            </div>
          </div>
          {filters && <div className="flex w-full flex-wrap items-center gap-2.5 xl:w-auto xl:justify-end">{filters}</div>}
          <div className="hidden h-11 items-center border-l border-white/25 pl-5 2xl:flex"><BarChart3 className="h-8 w-8 text-white" /></div>
        </div>
      </div>
      <div className="px-1 pb-10 pt-6">{boxed ? <div className={card}>{children}</div> : children}</div>
    </div>
  );
}
// KPI tiles: pastel gradient, icon, big number and a wave – icon / colour picked from the label
const KPI_STYLE = [
  [/pending/i, Clock3, '#2563eb', '#dbeafe'], [/inward/i, Users, '#16a34a', '#dcfce7'], [/week/i, CalendarDays, '#16a34a', '#dcfce7'],
  [/outward/i, LogOut, '#c026d3', '#fae8ff'], [/screening/i, ShieldCheck, '#059669', '#d1fae5'], [/interview/i, MessagesSquare, '#ea580c', '#ffedd5'],
  [/selection|selected/i, BadgeCheck, '#2563eb', '#dbeafe'], [/retain|retention/i, RefreshCw, '#0891b2', '#cffafe'], [/training/i, GraduationCap, '#7c3aed', '#ede9fe'],
  [/orientation|hr/i, UserPlus, '#db2777', '#fce7f3'], [/joined|joining/i, Star, '#f59e0b', '#fef3c7'], [/payment|amount|₹/i, IndianRupee, '#16a34a', '#dcfce7'],
];
function Kpis({ items }) {
  return (
    <div className="mb-6 grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${items.length > 5 ? 116 : 190}px, 1fr))` }}>
      {items.map(([l, v], i) => {
        const [, Icon, col, bg] = KPI_STYLE.find(([re]) => re.test(l)) || [null, BarChart3, KPI_COLORS[i % KPI_COLORS.length], '#f1f5f9'];
        return (
          <div key={l} className="relative overflow-hidden rounded-2xl px-4 pb-6 pt-4 text-center shadow-[0_8px_24px_-10px_rgba(15,23,42,0.25)] ring-1 ring-white transition hover:-translate-y-0.5"
            style={{ background: `linear-gradient(160deg, #ffffff 0%, ${bg} 100%)` }}>
            <Icon className="mx-auto h-7 w-7" style={{ color: col }} strokeWidth={2.2} />
            <div className="mt-1.5 truncate text-[12.5px] font-medium text-slate-700" title={l}>{l}</div>
            <div className="mt-0.5 text-[28px] font-bold leading-none tabular-nums text-slate-900">{n0(v)}</div>
            <svg className="absolute inset-x-0 bottom-0 h-6 w-full" preserveAspectRatio="none" viewBox="0 0 200 24">
              <path d="M0 16 C 50 4 100 26 200 6 L200 24 L0 24 Z" fill={col} opacity="0.55" />
              <path d="M0 20 C 70 10 130 28 200 14 L200 24 L0 24 Z" fill={col} opacity="0.35" />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
// section title with an icon badge – icon picked from the title
const TITLE_STYLE = [
  [/funnel/i, Filter, '#7c3aed'], [/pending/i, ClipboardList, '#f97316'], [/status|chart/i, BarChart3, '#e11d74'], [/retain|retention|retation/i, RefreshCw, '#06b6d4'],
  [/select/i, CheckCircle2, '#16a34a'], [/interview/i, Users, '#16a34a'], [/payment|agency/i, IndianRupee, '#16a34a'], [/report|5\*3|5\*4|summary/i, Table2, '#e11d74'],
];
const Title = ({ children, className = '', right }) => {
  const [, Icon, col] = TITLE_STYLE.find(([re]) => re.test(String(children))) || [null, TrendingUp, '#16a34a'];
  return (
    <div className={`mb-3 flex items-center gap-3 ${className}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-md" style={{ background: col, boxShadow: `0 6px 14px -6px ${col}` }}><Icon className="h-[18px] w-[18px]" /></span>
      <span className="flex-1 text-[15px] font-bold uppercase tracking-wide text-slate-800">{children}</span>
      {right}
    </div>
  );
};
const th = 'border-b border-white bg-slate-100 px-2 py-2.5 text-[11px] font-semibold leading-tight text-slate-700';
const td = 'border-b border-slate-100 px-2 py-1.5 text-[12px] tabular-nums text-slate-800';
const tf = 'bg-emerald-50 px-2 py-2 text-[12px] font-bold tabular-nums text-slate-800';
const box = 'rounded-xl ring-1 ring-slate-100 [scrollbar-width:thin]';
const card = 'mb-6 rounded-2xl bg-white p-4 shadow-[0_6px_28px_-12px_rgba(15,23,42,0.18)] ring-1 ring-slate-100 sm:p-5';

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
    <div className={card}>
      <Title>{title}</Title>
      <div className={`max-h-[300px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1] shadow-[0_1px_0_#e2e8f0]">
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
                  const st = heatActual ? greenHeat(a, max[m]) : a >= planOf(m) && a > 0 ? { background: '#4ade80', color: '#064e3b', fontWeight: 700 } : a > 0 ? { background: '#bbf7d0', color: '#065f46', fontWeight: 600 } : {};
                  return <Fragment key={m}><td className={`${td} text-right`} style={PLAN}>{planOf(m)}</td><td className={`${td} text-right`} style={st}>{a}</td></Fragment>;
                })}
                {pcts.map(([a, b, l]) => <td key={l} className={`${td} text-right`}>{pct(ratio(v[a] || 0, v[b] || 0))}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <td className={tf} /><td className={`${tf} text-center`}>Grand total</td>
              {cols.map(([m]) => <Fragment key={m}><td className={`${tf} text-right`}>{n0(planOf(m) * (rows.length ? 1 : 0))}</td><td className={`${tf} text-right`}>{n0(tot(m))}</td></Fragment>)}
              {pcts.map(([a, b, l]) => <td key={l} className={`${tf} text-right`}>{pct(ratio(tot(a), tot(b)))}</td>)}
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
    <div className={`${card} !mb-0`}>
      <Title>{title}</Title>
      <div className={`max-h-[300px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1] shadow-[0_1px_0_#e2e8f0]"><tr><th className={`${th} text-left font-normal`}>{head}</th><th className={`${th} w-14 text-right font-normal`}>NO.</th></tr></thead>
          <tbody>{rows.map(([n, c]) => (
            <tr key={n}><td className={`${td} py-1.5 uppercase`}>{n}</td><td className={`${td} border-l border-l-white text-center font-semibold`} style={heat(c, max, '#2563eb', 0.35)}>{c}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center rounded-lg bg-emerald-50 px-3 py-2 text-[12px] font-bold text-slate-800"><span className="flex-1 text-center">Grand total</span><span className="w-14 text-center tabular-nums">{n0(total)}</span></div>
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
  const [per, setPer] = useState('month');
  const perKey = { month: mKey, quarter: (d) => `${d.slice(0, 4)}-Q${Math.ceil(+d.slice(5, 7) / 3)}`, year: (d) => d.slice(0, 4) }[per];
  const perLabel = (k) => (per === 'month' ? new Date(`${k}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : per === 'quarter' ? `${k.slice(5)} ${k.slice(0, 4)}` : k);
  const g = groupCount(ev, Object.keys(C), r, perKey);
  const chart = Object.keys(g).sort().reverse().slice(0, 10).map((m) => ({ m: perLabel(m), ...Object.fromEntries(Object.keys(C).map((x) => [x, g[m][x] || 0])) }));
  const pend = {};
  for (const x of reqs.filter((q) => q.status === 'Open')) { const key = `${x.company}||${x.designation}`; pend[key] = (pend[key] || 0) + 1; }
  const pendRows = Object.entries(pend).sort((a, b) => a[0].localeCompare(b[0]));
  const names = { outward: 'No. of Outward', screening: 'No. of Screening', interview: 'No. of Interview', selection: 'No. Selection', retained: 'No. Retained' };
  return (
    <Canvas filters={<><FilterBox label="DESIGNATION" value={f.designation} options={desigs} onChange={(v) => setF({ ...f, designation: v })} /><DateRange value={r} today={data.today} onChange={(v) => setF({ ...f, range: v })} /></>}>
      <Kpis items={[['Inward', reqs.filter((x) => inRange(x.d, r)).length], ['Inward Pending', reqs.filter((x) => x.status === 'Open').length], ['Outward', k.outward], ['Screening', k.screening], ['Interview', k.interview], ['No. Selection', k.selection], ['No. Retained', k.retained]]} />
      <div className={card}>
      <Title right={<div className="flex rounded-full bg-slate-100 p-0.5 text-[12px] font-medium">{[['month', 'Monthly'], ['quarter', 'Quarterly'], ['year', 'Yearly']].map(([k, l]) => (
        <button key={k} onClick={() => setPer(k)} className={`rounded-full px-3.5 py-1 transition ${per === k ? 'bg-gradient-to-r from-[#e91e63] to-[#db2777] text-white shadow' : 'text-slate-600 hover:text-slate-900'}`}>{l}</button>))}</div>}>
        Recruitment Status (Actual Date)</Title>
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 pl-12 text-[12px]">{Object.entries(names).map(([x, l]) => <span key={x} className="flex items-center gap-1.5 font-medium text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{ background: C[x] }} />{l}</span>)}</div>
      <div className="h-[290px] pt-2">
        <ResponsiveContainer>
          <BarChart data={chart} margin={{ top: 18, right: 8, left: -14, bottom: 0 }} barCategoryGap="20%" barGap={2}>
            <CartesianGrid vertical={false} stroke="#eef2f7" strokeDasharray="4 4" />
            <XAxis dataKey="m" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} />
            <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -5px rgba(0,0,0,.1)' }} />
            {Object.keys(C).map((x) => (
              <Bar key={x} dataKey={x} name={names[x]} fill={C[x]} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                <LabelList dataKey={x} position="top" style={{ fontSize: 10, fill: C[x], fontWeight: 700 }} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      </div>
      <div className="grid gap-6 md:grid-cols-[44%_1fr]">
        <div className={`${card} !mb-0`}><Title>Recruitment Funnel (Actual Date)</Title><Funnel k={k} names={names} /></div>
        <div className={`${card} !mb-0`}>
          <Title>PENDING INWARD LIST (As On Now)</Title>
          <div className={`max-h-[300px] overflow-auto ${box}`}>
            <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
              <thead className="sticky top-0 z-[1] shadow-[0_1px_0_#e2e8f0]"><tr><th className={`${th} text-left`}>COMPANY ▲</th><th className={`${th} text-left`}>DESIGNATION</th><th className={`${th} w-10 text-right`}>COUNT</th></tr></thead>
              <tbody>{pendRows.map(([key, c]) => { const [co, de] = key.split('||'); return (
                <tr key={key}><td className={`${td} uppercase`}>{co}</td><td className={`${td} uppercase`}>{de}</td><td className={`${td} border-l border-l-white bg-blue-600 text-center font-semibold text-white`}>{c}</td></tr>
              ); })}</tbody>
            </table>
          </div>
          <div className="mt-2 flex items-center rounded-lg bg-emerald-50 px-3 py-2 text-[12px] font-bold text-slate-800"><span className="flex-1 text-center">Grand total</span><span className="w-12 text-center tabular-nums">{pendRows.reduce((s, x) => s + x[1], 0)}</span></div>
        </div>
      </div>
    </Canvas>
  );
}

// funnel: one tapering band per stage, with a callout (share of outward and count)
function Funnel({ k, names }) {
  const keys = Object.keys(C);
  const top = k.outward || 1;
  const H = 46, W = 230;
  return (
    <div className="flex items-center gap-3 py-1">
      <svg viewBox={`0 0 ${W} ${keys.length * H}`} className="w-[48%] shrink-0">
        {keys.map((x, i) => {
          const inset = (w) => (W - w) / 2;
          const w1 = W * (1 - i * 0.16), w2 = W * (1 - (i + 1) * 0.16);
          return <path key={x} d={`M${inset(w1)} ${i * H} L${W - inset(w1)} ${i * H} L${W - inset(w2)} ${(i + 1) * H - 3} L${inset(w2)} ${(i + 1) * H - 3} Z`} fill={C[x]} opacity={0.92} />;
        })}
      </svg>
      <div className="flex min-w-0 flex-1 flex-col justify-around gap-2">
        {keys.map((x) => (
          <div key={x} className="rounded-lg px-2.5 py-1 text-[12px] leading-tight ring-1" style={{ background: `${C[x]}1f`, borderColor: C[x], color: '#0f172a', boxShadow: `inset 3px 0 0 ${C[x]}` }}>
            <b className="tabular-nums">{Math.round((k[x] / top) * 100)}% ({n0(k[x])})</b>
            <div className="truncate text-[11px] text-slate-600">{names[x]}</div>
          </div>
        ))}
      </div>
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
  const sources = sortSrc([...new Set([...data.candidates.map((c) => c.source), ...data.portal.map((p) => p.platform)].filter(Boolean))]);
  const g = {};
  for (const e of ev) {
    if (!METRICS.some(([m]) => m === e.t) || !e.d) continue;
    // AGENCY PAYMENT = rupees paid (Step 22 "Paid" amount), the other rows = number of candidates
    const w = isoWeek(e.d).key; ((g[w] ||= {})[e.t] ||= {})[e.source] = (g[w][e.t][e.source] || 0) + (e.t === 'agency' ? Number(e.amt) || 0 : 1);
  }
  // Portal Payment (Apna / WorkIndia plans…) → AGENCY PAYMENT of the week it was posted
  for (const p of data.portal) {
    if (!p.d || !p.platform) continue;
    const w = isoWeek(p.d).key; ((g[w] ||= {}).agency ||= {})[p.platform] = (g[w].agency[p.platform] || 0) + (Number(p.amount) || 0);
  }
  // every week from the first activity up to the current week + the upcoming week (rolls forward automatically)
  const first = [...ev.filter((e) => METRICS.some(([x]) => x === e.t)).map((e) => e.d), ...data.portal.map((p) => p.d)].reduce((m, d) => (d && d < m ? d : m), data.today);
  const next = ymd(new Date(new Date(`${data.today}T00:00:00Z`).getTime() + 7 * 864e5));
  const wk = weeksIn({ from: first, to: next }, [], 'd');
  const weeks = wk.map((w) => w.key);
  const info = Object.fromEntries(wk.map((w) => [w.key, w]));
  const cur = isoWeek(data.today).key;
  const label = (k) => `WEEK-${+k.slice(5)}`;
  const rows = weeks.filter((w) => !f.week || w === f.week).flatMap((w) => METRICS.filter(([m]) => !f.metric || m === f.metric).map(([m, l]) => ({ w, m, l, v: g[w]?.[m] || {} })));
  return (
    <Canvas boxed filters={<>
      <FilterBox tone="orange" label="WEEK" value={f.week} options={weeks.map((w) => ({ value: w, label: `${label(w)}${w === cur ? ' (current)' : w > cur ? ' (upcoming)' : ''}` }))} onChange={(v) => setF({ ...f, week: v })} />
      <FilterBox tone="orange" label="METRIC" value={f.metric} options={METRICS.map(([value, label]) => ({ value, label }))} onChange={(v) => setF({ ...f, metric: v })} />
    </>}>
      <div className="h-6" />
      <Title>WEEKLY PORTAL SUMMARY</Title>
      <div className={`max-h-[560px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1] shadow-[0_1px_0_#e2e8f0]"><tr><th className={th}>WEEK</th><th className={`${th} text-left`}>METRIC</th>{sources.map((s) => <th key={s} className={`${th} text-left`}>{s}</th>)}</tr></thead>
          <tbody>{rows.map((x) => (
            <tr key={x.w + x.m} style={x.w === cur ? { background: '#ecfdf5' } : x.w > cur ? { background: '#f8fafc', color: '#94a3b8' } : undefined}><td className={`${td} whitespace-nowrap text-center`} title={`${ddmmyy(info[x.w].start)} to ${ddmmyy(info[x.w].end)}`}>{label(x.w)}{x.w === cur ? ' ●' : ''}</td><td className={`${td} whitespace-nowrap`}>{x.l}</td>{sources.map((s) => <td key={s} className={`${td}`}>{x.m === 'agency' ? money(x.v[s]) : x.v[s] || 0}</td>)}</tr>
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
    <div className={card}>
      <Title>{title}</Title>
      <div className={`overflow-hidden ${box}`}>
        <div className="max-h-[320px] overflow-auto">
          <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
            <thead className="sticky top-0 z-[1] shadow-[0_1px_0_#e2e8f0]"><tr><th className={th}>#</th>{withMonth && <th className={th}>MONTH</th>}<th className={`${th} text-left`}>CANDIDATE FROM</th>{AG_COLS.map(([k, l]) => <th key={k} className={`${th} text-right`}>{l}</th>)}</tr></thead>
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
    <Canvas boxed>
      <div className="h-2" />
      <div className="mb-2 text-center text-[11px] font-bold">Month wise Retention Report</div>
      <div className={`max-h-[560px] overflow-auto ${box}`}>
        <table className="w-full border-collapse [&_tbody_tr:hover]:bg-emerald-50/50">
          <thead className="sticky top-0 z-[1] shadow-[0_1px_0_#e2e8f0]">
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
  // default: the last 12 months up to this month (so the old year is not lost in January); or one whole year
  const [year, setYear] = useState('');
  const ty = +data.today.slice(0, 4), tm = +data.today.slice(5, 7);
  const years = [...new Set([String(ty), ...data.events.filter((e) => e.t === 'retained' && e.d).map((e) => e.d.slice(0, 4))])].sort().reverse();
  const months = year
    ? Array.from({ length: +year === ty ? tm : 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
    : Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(ty, tm - 12 + i, 1)); return d.toISOString().slice(0, 7); });
  const by = {};
  for (const e of data.events) if (e.t === 'retained' && e.d && months.includes(mKey(e.d))) (by[mKey(e.d)] ||= []).push(data.candidates.find((c) => c.id === e.c)?.name);
  const n = Math.max(0, ...Object.values(by).map((a) => a.length));
  const rows = Array.from({ length: n }, (_, i) => months.map((m) => { const a = by[m] || []; return a[a.length - n + i] || '-'; }));
  return (
    <Canvas boxed filters={<FilterBox tone="orange" label="LAST 12 MONTHS" value={year} options={years.map((y) => ({ value: y, label: `YEAR ${y}` }))} onChange={setYear} />}>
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
    <Canvas boxed filters={<>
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

// ---------------------------------------------------------------- 10) job portal performance, quarter by month (Apna Jobs / WorkIndia)
const PQ_COUNTS = [
  ['outward', 'No. of Outward Calls'], ['screening', 'No. of Candidate Screenings'], ['interview', 'No. of Interviews'],
  ['selection', 'No. of Selections'], ['joined', 'No. of Joinings'], ['enquiry', 'No. of Inward Enquiries'],
];
const PQ_PCTS = [
  ['screening', 'outward', 'Outward to Screening %'], ['interview', 'outward', 'Outward to Interview %'], ['selection', 'outward', 'Outward to Selection %'],
  ['joined', 'outward', 'Outward to Joining %'], ['interview', 'screening', 'Screening to Interview %'], ['selection', 'interview', 'Interview to Selection %'],
  ['joined', 'selection', 'Selection to Joining %'],
];
const PQ_NAMES = { 'APNA JOB': 'Apna Jobs', 'WORK INDIA': 'WorkIndia' };
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function PortalQuarter({ data }) {
  const ty = +data.today.slice(0, 4);
  const [year, setYear] = useState(String(ty));
  const [q, setQ] = useState(String(Math.floor((+data.today.slice(5, 7) - 1) / 3) + 1));
  const [srcMode, setSrcMode] = useState('');
  const cm = useMemo(() => Object.fromEntries(data.candidates.map((c) => [c.id, c])), [data]);
  const months = [0, 1, 2].map((i) => `${year}-${String((+q - 1) * 3 + i + 1).padStart(2, '0')}`);
  const all = sortSrc([...new Set(data.candidates.map((c) => c.source).filter(Boolean))]);
  const sources = srcMode === 'all' ? all : srcMode ? [srcMode] : ['APNA JOB', 'WORK INDIA'];
  // counts[source][month][metric]
  const counts = useMemo(() => {
    const g = {};
    const add = (src, d, t) => { const m = d?.slice(0, 7); if (!src || !months.includes(m)) return; ((g[src] ||= {})[m] ||= {})[t] = (g[src][m][t] || 0) + 1; };
    for (const e of data.events) if (PQ_COUNTS.some(([t]) => t === e.t)) add(cm[e.c]?.source, e.d, e.t);
    for (const x of data.intake || []) add(x.source, x.d, 'enquiry');
    return g;
  }, [data, cm, year, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const val = (src, m, t) => (m ? counts[src]?.[m]?.[t] || 0 : months.reduce((s, mm) => s + (counts[src]?.[mm]?.[t] || 0), 0));
  const cell = (src, m, row) => {
    if (row.length === 2) return n0(val(src, m, row[0]));
    const b = val(src, m, row[1]);
    return b ? `${((val(src, m, row[0]) / b) * 100).toFixed(2)}%` : '-';
  };
  const rows = [...PQ_COUNTS, ...PQ_PCTS];
  const years = [...new Set([String(ty + 1), String(ty), String(ty - 1), ...data.events.map((e) => e.d?.slice(0, 4)).filter(Boolean)])].sort().reverse();
  const qLabel = `Q${q} Total`;
  const csv = () => {
    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Sr. No.', 'Source', 'Performance Metrics', ...months.map((m) => MONTH_FULL[+m.slice(5) - 1]), qLabel];
    const lines = sources.flatMap((src) => rows.map((row, i) => [i + 1, PQ_NAMES[src] || src, row[row.length - 1], ...months.map((m) => cell(src, m, row)), cell(src, null, row)]));
    const blob = new Blob([`\ufeff${[head, ...lines].map((l) => l.map(esc).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `job-portal-performance-Q${q}-${year}.csv`; a.click();
  };
  const NAVY = '#0b1f4b', GOLD = '#d4a72c';
  const b = '1px solid #1e2a44';
  const tdc = 'px-2 py-1.5 text-[13px] tabular-nums text-slate-900';
  return (
    <Canvas boxed filters={<>
      <FilterBox tone="orange" label="YEAR" value={year} options={years} onChange={(v) => setYear(v || String(ty))} />
      <FilterBox tone="orange" label="QUARTER" value={q} options={[['1', 'Q1 · Jan – Mar'], ['2', 'Q2 · Apr – Jun'], ['3', 'Q3 · Jul – Sep'], ['4', 'Q4 · Oct – Dec']].map(([value, label]) => ({ value, label }))} onChange={(v) => setQ(v || '1')} />
      <FilterBox label="CANDIDATE FROM" value={srcMode} options={[{ value: 'all', label: 'All sources' }, ...all.map((s) => ({ value: s, label: s }))]} onChange={setSrcMode} />
    </>}>
      <Title right={<Button size="sm" variant="secondary" onClick={csv}>Download Excel (CSV)</Button>}>JOB PORTAL PERFORMANCE REPORT – Q{q} {year}</Title>
      <div className="overflow-x-auto rounded-md" style={{ border: `3px solid ${GOLD}` }}>
        <table className="w-full min-w-[760px] border-collapse" style={{ fontFamily: 'Georgia, Cambria, serif' }}>
          <thead><tr style={{ background: NAVY }}>
            {['Sr. No.', 'Source', 'Performance Metrics', ...months.map((m) => MONTH_FULL[+m.slice(5) - 1]), qLabel].map((h, i) => (
              <th key={h} className="px-2 py-3 text-[14px] font-bold text-white" style={{ border: b, borderBottom: `3px solid ${GOLD}`, minWidth: i > 2 ? 96 : undefined }}>{h}</th>
            ))}
          </tr></thead>
          {sources.map((src, si) => (
            <tbody key={src} style={si ? { borderTop: `4px solid ${GOLD}` } : undefined}>
              {rows.map((row, i) => (
                <tr key={row[row.length - 1]} className="hover:bg-amber-50/50" style={i === PQ_COUNTS.length ? { borderTop: '2px solid #1e2a44' } : undefined}>
                  <td className={`${tdc} w-14 text-center font-bold`} style={{ border: b }}>{i + 1}</td>
                  {i === 0 && <td rowSpan={rows.length} className="w-40 px-2 text-center text-[19px] font-bold" style={{ border: b, background: '#bfdbfe', color: NAVY }}>{PQ_NAMES[src] || src}</td>}
                  <td className={`${tdc} font-bold`} style={{ border: b }}>{row[row.length - 1]}</td>
                  {months.map((m) => <td key={m} className={`${tdc} text-center`} style={{ border: b }}>{cell(src, m, row)}</td>)}
                  <td className={`${tdc} text-center font-bold`} style={{ border: b, background: '#fef9e7' }}>{cell(src, null, row)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <div className="mt-3 text-[11.5px] leading-relaxed text-slate-500">
        By the actual date of each step, counted on the candidate's “Candidate from”. Outward calls = outward entries · Screening = Step 4 Accepted · Interview = Step 7 Came ·
        Selection = Step 8 / 9 Selected · Joining = HR orientation Joined (joining date) · Inward enquiries = applications that came into Outward → Review queue from the portal.
        % = first ÷ second × 100 (e.g. Outward to Interview % = interviews ÷ outward calls).
      </div>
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
    '7a': WeeklyPortal, '7b': AgencyPerf, 8: RetentionNames, '8a': RetentionMonthNames, 9: PaymentSummary, 10: PortalQuarter }[page];
  return (
    <div className="-mx-4 -my-6 flex min-h-screen flex-col bg-[#f4f7f5] sm:-mx-6 lg:flex-row">
      <aside className="relative shrink-0 overflow-hidden border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="px-5 pb-4 pt-5">
          <Logo />
          <div className="mt-5 flex items-center gap-2.5 text-[17px] font-bold text-slate-900"><Users className="h-5 w-5 text-slate-800" />Recruitment Deck – 2026</div>
          <div className="mt-2.5 flex items-center gap-2.5 text-[13px] text-slate-700"><CalendarDays className="h-4 w-4" />Weeks: Mon → Sun</div>
          {data?.duplicates > 0 && <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-[12px] font-medium text-slate-700 ring-1 ring-emerald-100" title="Same person (mobile + name) entered twice for the same requirement on the same day is counted once. Re-sending on another day counts as a new outward."><CheckCircle2 className="h-4 w-4 text-emerald-600" />{data.duplicates} duplicates counted once</div>}
        </div>
        <nav className="relative z-[1] flex gap-3 overflow-x-auto px-4 pb-4 lg:flex-col lg:gap-4 lg:overflow-visible lg:pb-28">
          {GROUPS.map((g) => (
            <div key={g.title} className="shrink-0 lg:shrink">
              <div className="mb-2 flex items-center gap-2 px-1 text-[12.5px] font-bold uppercase tracking-wide text-slate-800">
                <g.icon className="h-4 w-4" style={{ color: g.color }} />{g.title}
              </div>
              <div className="flex gap-2 lg:flex-col">
                {g.pages.map(([k, l, tag]) => {
                  const on = page === k;
                  return (
                    <button key={k} onClick={() => setParams({ page: k }, { replace: true })}
                      className={`group flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-left transition lg:shrink ${on ? 'bg-gradient-to-r from-[#e91e63] to-[#db2777] text-white shadow-lg shadow-pink-500/30' : 'bg-white shadow-sm ring-1 ring-slate-100 hover:-translate-y-px hover:shadow-md'}`}>
                      <span className={`flex h-8 min-w-[32px] items-center justify-center rounded-full px-1 text-[11px] font-bold ${on ? 'bg-white text-[#db2777]' : 'bg-slate-100 text-slate-400'}`}>{PAGE_NO[k] || k}</span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-[13px] font-semibold ${on ? 'text-white' : 'text-slate-800'}`}>{l}</span>
                        {tag && <span className={`block text-[11px] ${on ? 'text-pink-100' : 'text-slate-500'}`}>{tag === 'Planned' ? 'Planned date' : tag === 'Actual' ? 'Actual date' : tag}</span>}
                      </span>
                      {on && <ChevronRight className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {isAdmin && (
            <button onClick={() => setTargets(true)} className="hidden items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-[12px] font-medium text-slate-600 hover:bg-slate-50 lg:flex">
              <Settings2 className="h-4 w-4" />Planned targets
            </button>
          )}
        </nav>
        {/* leaves */}
        <svg className="pointer-events-none absolute bottom-0 left-0 hidden h-28 w-full lg:block" viewBox="0 0 288 112" preserveAspectRatio="none">
          <path d="M0 70 C 80 40 180 110 288 60 L288 112 L0 112 Z" fill="#dcfce7" />
          <path d="M18 104 C 20 70 45 52 70 50 C 66 78 48 98 18 104 Z" fill="#22c55e" opacity="0.85" />
          <path d="M40 108 C 60 84 92 80 112 88 C 92 104 68 110 40 108 Z" fill="#16a34a" opacity="0.8" />
        </svg>
      </aside>
      <main className="min-w-0 flex-1 overflow-x-auto p-3 sm:p-5">
        {!data ? <Spinner /> : <DeckPage.Provider value={{ no: PAGE_NO[page] || page, title: pageTitle(page) }}><P key={page} data={data} desigs={desigs} /></DeckPage.Provider>}
      </main>
      {targets && data && <TargetsModal targets={data.targets} onClose={() => setTargets(false)} onSaved={reload} />}
    </div>
  );
}
