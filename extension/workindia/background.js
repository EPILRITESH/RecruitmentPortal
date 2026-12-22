// EPIL Portal – WorkIndia capture (background).
// • talks to the portal (the WorkIndia page itself cannot, because of CORS)
// • "Fetch all now" / Auto mode: opens every saved WorkIndia applicants page in a background tab, reads it, sends new applicants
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

// CV on WorkIndia needs the HR login cookie → download it here and upload the file with the candidate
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

async function send(cands, jobCode, { channel = 'extension', skipKnown = false } = {}) {
  const out = { added: 0, skipped: 0, errors: [] };
  const known = skipKnown ? await sentSet() : new Set();
  const done = [];
  for (const c of cands) {
    const key = `${c.mobile || c.name}|${jobCode || ''}`;
    if (known.has(key)) { out.skipped++; continue; }
    const body = { ...c, platform: 'WORK INDIA', channel, job_code: jobCode || c.job_code || '' };
    try {
      let r;
      const cv = c.resume_url && /workindia\.in/i.test(c.resume_url) ? await fetchCv(c.resume_url) : null;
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
    if (!pages.length) throw new Error('No saved WorkIndia pages yet – open a job’s applicants page and press “Save this page”.');
    for (const p of pages) {
      try {
        const r = await inTab(p.url, () => window.__epilCapture.autoScan());
        if (!r) throw new Error('page did not open');
        if (r.loginPage && !r.candidates.length) throw new Error('WorkIndia is logged out – log in in Chrome and try again');
        const s = await send(r.candidates, p.job_code, { channel: trigger === 'auto' ? 'extension-auto' : 'extension', skipKnown: true });
        run.found += r.candidates.length; run.added += s.added; run.skipped += s.skipped;
        run.pages.push({ label: p.label, found: r.candidates.length, added: s.added });
        run.errors.push(...s.errors.map((e) => `${p.label}: ${e}`));
      } catch (e) { run.errors.push(`${p.label}: ${e.message}`); run.pages.push({ label: p.label, error: e.message }); }
      await sleep(2000); // gentle on WorkIndia
    }
  } catch (e) { run.errors.push(e.message); }
  running = false;
  await store.set({ lastRun: run });
  chrome.action.setBadgeBackgroundColor({ color: run.errors.length && !run.added ? '#b91c1c' : '#1f6f54' });
  chrome.action.setBadgeText({ text: run.added ? String(run.added) : run.errors.length ? '!' : '' });
  if (run.added || (trigger === 'auto' && run.errors.length)) {
    chrome.notifications.create(`epil-${Date.now()}`, {
      type: 'basic', iconUrl: 'icon128.png', title: 'EPIL Portal – WorkIndia',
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
      case 'send': return send(msg.candidates, msg.job_code);
      case 'scan':
        await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, files: ['content.js'] });
        await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, func: (m) => window.__epilCapture.open(m), args: [msg.mode || 'page'] });
        return { ok: true };
      case 'pageInfo': {
        await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, files: ['content.js'] });
        const [r] = await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, func: () => ({ ...window.__epilCapture.pageInfo(), found: window.__epilCapture.scanPage().length, jobLinks: window.__epilCapture.findJobLinks() }) });
        return r.result;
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
      case 'state': return { pages: (await store.get('pages')) || [], auto: !!(await store.get('auto')), autoMinutes: (await store.get('autoMinutes')) || 30, lastRun: await store.get('lastRun'), running };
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
