// EPIL Portal – WorkIndia capture: talks to the portal (the page itself cannot, because of CORS).
const get = (k) => new Promise((r) => chrome.storage.local.get(k, (x) => r(x[k])));

async function portal(path, opts = {}) {
  const url = await get('inboundUrl');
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

async function send(cands, jobCode) {
  const out = { added: 0, skipped: 0, errors: [] };
  for (const c of cands) {
    const body = { ...c, platform: 'WORK INDIA', channel: 'extension', job_code: jobCode || c.job_code || '' };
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
    } catch (e) { out.errors.push(`${c.name || c.mobile}: ${e.message}`); }
  }
  return out;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    if (msg.type === 'requirements') return portal('/requirements');
    if (msg.type === 'send') return send(msg.candidates, msg.job_code);
    if (msg.type === 'scan') {
      await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, files: ['content.js'] });
      await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, func: (m) => window.__epilCapture.open(m), args: [msg.mode || 'page'] });
      return { ok: true };
    }
    return null;
  })().then((r) => reply({ ok: true, data: r }), (e) => reply({ ok: false, error: e.message }));
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'epil-selection', title: 'Send selected candidate to EPIL Portal', contexts: ['selection'] });
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'epil-selection' || !tab?.id) return;
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.__epilCapture.open('selection') });
});
