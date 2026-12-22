const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const msg = (t, cls) => { $('msg').textContent = t; $('msg').className = cls || ''; };
const call = (m) => new Promise((r) => chrome.runtime.sendMessage(m, r));
let reqs = [];
let tab;
let info;

// "Auto" shows the Open Inward the portal will pick for this job name
const autoText = (m) => (m === undefined ? 'Requirement: Auto (from the job name)' : m ? `Auto ✔ ${m.code} · ${m.designation} – ${m.company}` : 'Auto: no matching Open Inward – choose one ▾');
const matchAll = async (titles) => { const r = await call({ type: 'match', titles }); return r.ok ? r.data : titles.map(() => undefined); };
const reqOptions = (sel, guess, m) => `<option value="">${esc(autoText(m))}</option>${reqs.map((q) => `<option value="${esc(q.code)}" ${q.code === guess ? 'selected' : ''}>${esc(q.code)} · ${esc(q.designation)} – ${esc(q.company)}</option>`).join('')}`;
// requirement whose designation appears in the page / job name
const guessReq = (text) => {
  const t = String(text || '').toUpperCase();
  const code = t.match(/IN-\d+/);
  if (code && reqs.some((q) => q.code === code[0])) return code[0];
  return ''; // otherwise the portal matches the job name itself (Auto)
};

async function render() {
  const st = (await call({ type: 'state' })).data;
  $('n').textContent = st.pages.length;
  const pm = st.pages.length ? await matchAll(st.pages.map((p) => p.label)) : [];
  $('pages').innerHTML = st.pages.length ? st.pages.map((p, i) => `<div class="pg"><div class="l"><div>${p.platform ? `<b>${esc(p.platform)}</b> · ` : ''}${esc(p.label)}</div>
      <select data-id="${p.id}" style="margin-top:3px">${reqOptions(null, p.job_code, pm[i])}</select></div>
      <button class="x" data-del="${p.id}" title="Remove">×</button></div>`).join('') : 'None yet – open a job\'s applicants page and press “Save this page for auto”.';
  $('pages').className = st.pages.length ? '' : 'muted';
  $('pages').querySelectorAll('select').forEach((s) => (s.onchange = () => call({ type: 'updatePage', id: Number(s.dataset.id), patch: { job_code: s.value } })));
  $('pages').querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { await call({ type: 'removePage', id: Number(b.dataset.del) }); render(); }));
  $('auto').checked = st.auto; $('mins').value = String(st.autoMinutes);
  $('all').disabled = !st.pages.length || st.running;
  $('all').textContent = st.running ? 'Fetching…' : 'Fetch all now';
  const r = st.lastRun;
  $('last').innerHTML = r ? `Last run ${new Date(r.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} (${r.trigger}): <b class="${r.added ? 'ok' : ''}">${r.added} new</b>, ${r.found} found, ${r.skipped} already sent${r.errors.length ? `<div class="err">${r.errors.slice(0, 3).map(esc).join('<br>')}</div>` : ''}` : '';
}

async function init() {
  const s = await new Promise((r) => chrome.storage.local.get('inboundUrl', r));
  $('url').value = s.inboundUrl || '';
  if (!s.inboundUrl) { $('setup').open = true; msg('First paste the Inbound URL from the portal (Settings) and press “Save & test connection”.', 'err'); }
  else { const r = await call({ type: 'requirements' }); if (r.ok) reqs = r.data; else msg(`Not connected: ${r.error}`, 'err'); }
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url || '')) $('here').textContent = 'Open a WorkIndia or Apna (apnaHire) page to scan or save it.';
  else {
    const r = await call({ type: 'pageInfo', tabId: tab.id });
    info = r.ok ? r.data : null;
    if (!info) $('here').textContent = 'This page cannot be read.';
    else {
      const plat = info.platform ? `<b>${esc(info.platform)}</b> page · ` : '<span class="err">Not a WorkIndia / Apna page – “Candidate from” will be empty.</span><br>';
      $('here').innerHTML = plat + `${info.found ? `<b class="ok">${info.found} candidate${info.found > 1 ? 's' : ''} with mobile number</b> on this page.` : 'No candidate with a mobile number on this page.'}`
        + (info.jobLinks.length ? `<br>${info.jobLinks.length} job applicant link${info.jobLinks.length > 1 ? 's' : ''} found – <a href="#" id="addjobs">save them all for auto</a>` : '');
      if ($('addjobs')) $('addjobs').onclick = (e) => { e.preventDefault(); showJobs(); };
    }
  }
  render();
  if (s.inboundUrl) { // tell the recruiter when a newer extension is on the portal
    const l = await call({ type: 'latest' });
    if (l.ok && l.data.old) { $('upd').style.display = 'block'; $('upd').innerHTML = `<b>Update available</b> – this is version ${esc(l.data.mine)}, the portal has ${esc(l.data.version)}. <a href="${esc(l.data.url)}" target="_blank">Download</a> → unzip over the old folder → chrome://extensions → 🔄 reload.`; }
  }
}

async function showJobs() {
  $('jobsbox').style.display = 'block';
  const jm = await matchAll(info.jobLinks.map((j) => j.label));
  $('jobsbox').innerHTML = `<div class="muted">Tick the jobs to fetch automatically. The requirement is picked by itself (Auto) – change it only if it is wrong:</div>${info.jobLinks.map((j, i) => `<div class="pg"><input type="checkbox" data-j="${i}" checked style="width:auto"><div class="l"><div title="${esc(j.url)}">${esc(j.label)}</div><select data-r="${i}">${reqOptions(null, guessReq(j.label), jm[i])}</select></div></div>`).join('')}
    <div class="row"><button id="jobsok">Save ticked jobs</button><button id="jobscancel" class="s">Cancel</button></div>`;
  $('jobscancel').onclick = () => { $('jobsbox').style.display = 'none'; };
  $('jobsok').onclick = async () => {
    const pages = info.jobLinks.map((j, i) => ({ url: j.url, label: j.label, job_code: $('jobsbox').querySelector(`[data-r="${i}"]`).value }))
      .filter((_, i) => $('jobsbox').querySelector(`[data-j="${i}"]`).checked);
    await call({ type: 'savePages', pages });
    $('jobsbox').style.display = 'none'; msg(`${pages.length} job page(s) saved ✔`, 'ok'); render();
  };
}

$('save').onclick = async () => {
  const url = $('url').value.trim();
  if (!/\/api\/public\/inbound\/[\w-]+$/.test(url)) return msg('This is not the Inbound URL – copy it from portal Settings.', 'err');
  await chrome.storage.local.set({ inboundUrl: url });
  const r = await call({ type: 'requirements' });
  if (r.ok) { reqs = r.data; render(); }
  msg(r.ok ? `Connected ✔ ${r.data.length} open requirements` : `Not connected: ${r.error}`, r.ok ? 'ok' : 'err');
};
$('scan').onclick = async () => {
  if (!tab?.id) return msg('Open the WorkIndia / Apna page first.', 'err');
  const r = await call({ type: 'scan', tabId: tab.id });
  if (!r.ok) return msg(r.error, 'err');
  window.close();
};
$('savepage').onclick = async () => {
  if (!info) return msg('Open the WorkIndia / Apna applicants page first.', 'err');
  $('savebox').style.display = 'block';
  const [m] = await matchAll([[info.heading, info.title].filter(Boolean).join(' | ')]);
  $('savereq').innerHTML = reqOptions(null, guessReq(`${info.heading} ${info.title}`), m);
};
$('savecancel').onclick = () => { $('savebox').style.display = 'none'; };
$('saveok').onclick = async () => {
  const label = (info.heading || info.title || tab.url).slice(0, 90);
  await call({ type: 'savePages', pages: [{ url: tab.url, label, job_code: $('savereq').value }] });
  $('savebox').style.display = 'none'; msg('Page saved ✔ – it is fetched with “Fetch all now” and in Auto mode.', 'ok'); render();
};
$('all').onclick = async () => {
  $('all').disabled = true; $('all').textContent = 'Fetching… (tabs open and close by themselves)';
  const r = await call({ type: 'fetchAll' });
  if (!r.ok) msg(r.error, 'err');
  render();
};
const autoChange = async () => { await call({ type: 'setAuto', on: $('auto').checked, minutes: Number($('mins').value) }); msg($('auto').checked ? `Auto fetch ON – every ${$('mins').selectedOptions[0].text}` : 'Auto fetch OFF', 'ok'); };
$('auto').onchange = autoChange;
$('mins').onchange = () => { if ($('auto').checked) autoChange(); };
init();
