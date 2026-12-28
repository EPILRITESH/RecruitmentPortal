// Interview form ↔ outward entry matching, when the mobile number on the form does not match exactly.
// Looks at the name (any order, extra middle names), the mobile (one or two wrong / swapped digits),
// the position vs the designation, and how close the form date is to the outward entry date.
const SKIP = new Set(['MR', 'MRS', 'MS', 'MISS', 'SHRI', 'BHAI', 'BEN', 'KUMARI']);
export const nameWords = (s) => String(s || '').toUpperCase().replace(/[^A-Z]+/g, ' ').split(' ').filter((w) => w.length > 1 && !SKIP.has(w));
export const mobilesIn = (s) => [...new Set(String(s || '').replace(/\+\s*91|(?<!\d)91(?=[6-9]\d{9}(?!\d))/g, ' ').match(/(?<!\d)[6-9]\d{9}(?!\d)/g) || [])];

// very common words – two people often share them, so they do not prove it is the same person
const GENERIC = new Set(['KUMAR', 'SINGH', 'PATEL', 'DEVI', 'MD', 'MOHD', 'MOHAMMAD', 'MOHAMMED', 'BHAI']);
// 0 none · 1 weak (one real word in common, or only common words like KUMAR/SINGH) · 2 shorter name inside the longer · 3 same name
function nameScore(a, b) {
  if (!a.length || !b.length) return { n: 0 };
  const A = new Set(a), B = new Set(b);
  const common = [...A].filter((w) => B.has(w));
  if (!common.length) return { n: 0 };
  const real = common.filter((w) => !GENERIC.has(w)).length;
  const inside = common.length === Math.min(A.size, B.size);
  if (inside && real >= 2) return { n: common.length === A.size && common.length === B.size ? 3 : 2 };
  return { n: real ? 1 : 0, generic: inside && real === 1 }; // e.g. "Anil Kumar" = "ANIL KUMAR": same, but a very common name
}
// mobile typed slightly wrong: ≤2 digits differ, two digits swapped, or one digit dropped / shifted
function mobileClose(x, y) {
  if (!x || !y || x.length !== 10) return false;
  if (y.length === 10) {
    const diff = [...x].filter((d, i) => d !== y[i]).length;
    if (diff <= 2) return true;
  }
  // longest common substring ≥ 7 digits (shifted by one place)
  for (let len = 7; len <= 9; len++) for (let i = 0; i + len <= x.length; i++) if (y.includes(x.slice(i, i + len))) return true;
  return false;
}
const DES_GENERIC = new Set(['ENGINEER', 'EXECUTIVE', 'OPERATOR', 'MANAGER', 'ASSISTANT', 'SENIOR', 'JUNIOR', 'OFFICER', 'PERSON', 'HEAD', 'INCHARGE', 'SUPERVISOR']);
const DES_SAME = { SR: 'SENIOR', JR: 'JUNIOR', EXE: 'EXECUTIVE', ENGG: 'ENGINEER', ACCOUNTENT: 'ACCOUNTANT', ACCOUNTS: 'ACCOUNTANT' };
const desWords = (s) => String(s || '').toUpperCase().replace(/[^A-Z]+/g, ' ').split(' ').map((w) => DES_SAME[w] || w).filter((w) => w.length > 2 && !['AND', 'THE', 'FOR'].includes(w) && !DES_GENERIC.has(w));
const days = (a, b) => Math.abs(new Date(String(a).replace(' ', 'T')) - new Date(String(b).replace(' ', 'T'))) / 864e5;

/** score of one form against one outward entry (higher = surer), with the reasons */
export function scoreMatch(f, c) {
  const { n, generic } = nameScore(nameWords(f.name), nameWords(c.name));
  if (!n) return { score: 0 };
  const mob = f.mobiles.some((m) => mobileClose(m, String(c.mobile || '').replace(/\D/g, '').slice(-10)));
  const d = f.form_at && c.created_at ? days(f.form_at, c.created_at) : 999;
  const dw = desWords(f.position), cw = new Set(desWords(c.designation));
  const des = dw.some((w) => cw.has(w));
  const score = n * 2 + (mob ? 4 : 0) + (d <= 20 ? 3 : d <= 60 ? 2 : d <= 120 ? 1 : 0) + (des ? 1 : 0);
  return { score, n, generic, mob, d, des };
}
// sure enough to link by itself: same name + close mobile, or same name + entry within 2 months (+ designation or within 20 days)
// sure enough to link by itself:
//  • a name word in common + the mobile typed almost the same
//  • same / fuller name + outward entry within 2 months (+ same kind of job, or within 20 days)
//  • a very common name (Anil Kumar) only when the entry is within 20 days AND the job is the same kind
const sure = (m) => m.mob || (m.n >= 2 && m.d <= 60 && (m.des || m.d <= 20)) || (m.generic && m.d <= 20 && m.des);

/** best outward entry for a form, or null. cands: [{id, name, mobile, designation, created_at}] */
export function bestCandidate(form, cands) {
  const f = { ...form, mobiles: [...new Set([...mobilesIn(form.mobile), ...mobilesIn(form.contact)])] };
  let best = null, second = 0;
  for (const c of cands) {
    const m = scoreMatch(f, c);
    if (!m.score || !sure(m)) continue;
    if (!best || m.score > best.m.score) { second = best?.m.score || 0; best = { c, m }; } else if (m.score > second) second = m.score;
  }
  return best && best.m.score > second ? best : null; // two equally good entries → leave it
}
