const $ = (id) => document.getElementById(id);
const msg = (t, cls) => { $('msg').textContent = t; $('msg').className = cls || ''; };
const call = (m) => new Promise((r) => chrome.runtime.sendMessage(m, r));
chrome.storage.local.get('inboundUrl', (x) => { $('url').value = x.inboundUrl || ''; if (!x.inboundUrl) msg('First paste the Inbound URL from the portal (Settings).', 'err'); });
$('save').onclick = async () => {
  const url = $('url').value.trim();
  if (!/\/api\/public\/inbound\/[\w-]+$/.test(url)) return msg('This is not the Inbound URL – copy it from portal Settings.', 'err');
  await chrome.storage.local.set({ inboundUrl: url });
  const r = await call({ type: 'requirements' });
  msg(r.ok ? `Connected ✔ ${r.data.length} open requirements` : `Not connected: ${r.error}`, r.ok ? 'ok' : 'err');
};
$('scan').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || /^(chrome|edge):/.test(tab.url || '')) return msg('Open the WorkIndia page first.', 'err');
  const r = await call({ type: 'scan', tabId: tab.id });
  if (!r.ok) return msg(r.error, 'err');
  window.close();
};
