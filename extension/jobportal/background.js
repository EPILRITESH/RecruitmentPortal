// EPIL Portal – WorkIndia & Apna capture (background).
// • talks to the portal (the job-portal page itself cannot, because of CORS)
// • "Fetch all now" / Auto mode: opens every saved applicants page (WorkIndia / Apna) in a background tab, reads it, sends new applicants

// which job portal a page belongs to → "Candidate from" in the portal (names as in portal Masters)
const PLATFORMS = [
  { re: /(^|\.)workindia\.in$/i, name: 'WORK INDIA', short: 'WorkIndia' },
  { re: /(^|\.)apna\.co$/i, name: 'APNA JOB', short: 'Apna' },
];
const platformOf = (url) => { try { const h = new URL(url).hostname; return PLATFORMS.find((p) => p.re.test(h)) || null; } catch { return null; } };
const store = {
  get: (k) => new Promise((r) => chrome.storage.local.get(k, (x) => r(x[k]))),
  set: (o) => new Promise((r) => chrome.storage.local.set(o, r)),
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function portal(path, opts = {}) {
  const url = await store.get('inboundUrl');
  if (!url) throw new Error('Paste the Inbound URL first (click the extension icon).');
  const res = await fetch(url.replace(/\/+$/, '') + path, opts);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `Portal error ${res.status}`);
  return j;
}

// CV on WorkIndia / Apna needs the HR login cookie → download it here and upload the file with the candidate
async function fetchCv(url) {
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.size || blob.size > 10 * 1024 * 1024 || /text\/html/.test(blob.type)) return null;
    const ext = /pdf/.test(blob.type) ? 'pdf' : /word|officedocument/.test(blob.type) ? 'docx' : /image\//.test(blob.type) ? blob.type.split('/')[1] : 'pdf';
    return { blob, name: `cv.${ext}` };
  } catch { return null; }
}

// remember what was sent, so auto mode does not post the same person again and again
async function sentSet() { return new Set((await store.get('sent')) || []); }
async function remember(keys) {
  const all = [...(await sentSet()), ...keys];
  await store.set({ sent: all.slice(-5000) });
}

async function send(cands, jobCode, { channel = 'extension', skipKnown = false, platform = null } = {}) {
  const out = { added: 0, skipped: 0, errors: [] };
  const known = skipKnown ? await sentSet() : new Set();
  const done = [];
  for (const c of cands) {
    const key = `${c.mobile || c.name}|${jobCode || ''}`;
    if (known.has(key)) { out.skipped++; continue; }
    const body = { ...c, platform: platform?.name || '', channel, job_code: jobCode || c.job_code || '' };
    try {
      let r;
      const cv = c.resume_url && platformOf(c.resume_url) ? await fetchCv(c.resume_url) : null;
      if (cv) {
        const fd = new FormData();
        for (const [k, v] of Object.entries(body)) if (v != null && v !== '') fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
        fd.append('resume', cv.blob, cv.name);
        r = await portal('', { method: 'POST', body: fd });
      } else {
        r = await portal('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      }
      out.added += r.added || 0; out.skipped += r.skipped || 0;
      done.push(key);
    } catch (e) { out.errors.push(`${c.name || c.mobile}: ${e.message}`); }
  }
  await remember(done);
  return out;
}

// open a page in a background tab, wait for it, run fn inside it, close the tab
async function inTab(url, fn) {
  const tab = await chrome.tabs.create({ url, active: false });
  try {
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 30000);
      const l = (id, info) => { if (id === tab.id && info.status === 'complete') { clearTimeout(t); chrome.tabs.onUpdated.removeListener(l); resolve(); } };
      chrome.tabs.onUpdated.addListener(l);
    });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: fn });
    return res?.result;
  } finally { chrome.tabs.remove(tab.id).catch(() => {}); }
}

let running = false;
async function fetchAll(trigger) {
  if (running) return { busy: true };
  running = true;
  const pages = (await store.get('pages')) || [];
  const run = { at: new Date().toISOString(), trigger, added: 0, skipped: 0, found: 0, pages: [], errors: [] };
  chrome.action.setBadgeText({ text: '…' });
  try {
    if (!pages.length) throw new Error('No saved pages yet – open a job’s applicants page on WorkIndia / Apna and press “Save this page for auto”.');
    for (const p of pages) {
      try {
        const plat = platformOf(p.url);
        const r = await inTab(p.url, () => window.__epilCapture.autoScan());
        if (!r) throw new Error('page did not open');
        if (r.loginPage && !r.candidates.length) throw new Error(`${plat?.short || 'The job portal'} is logged out – log in in Chrome and try again`);
        // job name on the page → the portal picks the Inward requirement by itself (when none is fixed for this page)
        const jobTitle = [p.label, r.heading, r.title].filter(Boolean).join(' | ');
        const s = await send(r.candidates.map((c) => ({ ...c, job_title: jobTitle })), p.job_code, { channel: trigger === 'auto' ? 'extension-auto' : 'extension', skipKnown: true, platform: platformOf(r.url) || plat });
        run.found += r.candidates.length; run.added += s.added; run.skipped += s.skipped;
        run.pages.push({ label: p.label, found: r.candidates.length, added: s.added });
        run.errors.push(...s.errors.map((e) => `${p.label}: ${e}`));
      } catch (e) { run.errors.push(`${p.label}: ${e.message}`); run.pages.push({ label: p.label, error: e.message }); }
      await sleep(2000); // gentle on the job portal
    }
  } catch (e) { run.errors.push(e.message); }
  running = false;
  await store.set({ lastRun: run });
  chrome.action.setBadgeBackgroundColor({ color: run.errors.length && !run.added ? '#b91c1c' : '#1f6f54' });
  chrome.action.setBadgeText({ text: run.added ? String(run.added) : run.errors.length ? '!' : '' });
  if (run.added || (trigger === 'auto' && run.errors.length)) {
    chrome.notifications.create(`epil-${Date.now()}`, {
      type: 'basic', iconUrl: 'icon128.png', title: 'EPIL Portal – WorkIndia & Apna',
      message: run.added ? `${run.added} new applicant${run.added > 1 ? 's' : ''} sent to Outward → Review queue` : run.errors[0],
    });
  }
  return run;
}

async function setAuto(on, minutes) {
  await store.set({ auto: !!on, autoMinutes: minutes });
  await chrome.alarms.clear('epil-auto');
  if (on) chrome.alarms.create('epil-auto', { periodInMinutes: Math.max(15, Number(minutes) || 30), delayInMinutes: 1 });
}
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'epil-auto') fetchAll('auto'); });

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    switch (msg.type) {
      case 'requirements': return portal('/requirements');
      // which Open Inward "Auto" will pick for each job name
      case 'match': return portal('/match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titles: msg.titles || [] }) });
      case 'latest': {
        const l = await portal('/extension');
        const n = (v) => String(v).split('.').map(Number).reduce((a, x) => a * 1000 + (x || 0), 0);
        const url = await store.get('inboundUrl');
        return { ...l, mine: chrome.runtime.getManifest().version, old: n(l.version) > n(chrome.runtime.getManifest().version), url: new URL(l.url, url).href };
      }
      case 'send': return send(msg.candidates, msg.job_code, { platform: platformOf(sender.tab?.url) });
      case 'scan':
        await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, files: ['content.js'] });
        await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, func: (m) => window.__epilCapture.open(m), args: [msg.mode || 'page'] });
        return { ok: true };
      case 'pageInfo': {
        await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, files: ['content.js'] });
        const [r] = await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, func: () => ({ ...window.__epilCapture.pageInfo(), found: window.__epilCapture.scanPage().length, jobLinks: window.__epilCapture.findJobLinks() }) });
        return { ...r.result, platform: platformOf(r.result.url)?.short || null };
      }
      case 'savePages': {
        const pages = (await store.get('pages')) || [];
        for (const p of msg.pages) if (!pages.some((x) => x.url === p.url)) pages.push({ id: Date.now() + Math.random(), ...p });
        await store.set({ pages });
        return pages;
      }
      case 'updatePage': {
        const pages = ((await store.get('pages')) || []).map((p) => (p.id === msg.id ? { ...p, ...msg.patch } : p));
        await store.set({ pages });
        return pages;
      }
      case 'removePage': {
        const pages = ((await store.get('pages')) || []).filter((p) => p.id !== msg.id);
        await store.set({ pages });
        return pages;
      }
      case 'fetchAll': return fetchAll('manual');
      case 'setAuto': await setAuto(msg.on, msg.minutes); return { ok: true };
      case 'state': return { pages: ((await store.get('pages')) || []).map((p) => ({ ...p, platform: platformOf(p.url)?.short || '' })), auto: !!(await store.get('auto')), autoMinutes: (await store.get('autoMinutes')) || 30, lastRun: await store.get('lastRun'), running };
      default: return null;
    }
  })().then((r) => reply({ ok: true, data: r }), (e) => reply({ ok: false, error: e.message }));
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({ id: 'epil-selection', title: 'Send selected candidate to EPIL Portal', contexts: ['selection'] });
  if (await store.get('auto')) setAuto(true, await store.get('autoMinutes'));
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'epil-selection' || !tab?.id) return;
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.__epilCapture.open('selection') });
});
