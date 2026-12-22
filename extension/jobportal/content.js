// EPIL Portal – WorkIndia & Apna capture: finds candidates on the open page and shows them for checking before sending.
// Works without knowing the job portal's page design: every block with ONE mobile number is one candidate.
(() => {
  if (window.__epilCapture) return;

  // 10-digit Indian mobile (with or without +91 / spaces); digits may touch words ("Call 98250 44444Download")
  const MOB = /(?:\+?91[\s-]?)?(?<!\d)([6-9]\d{2}[\s-]?\d{2}[\s-]?\d{5}|[6-9]\d{4}[\s-]?\d{5})(?!\d)/g;
  const LABEL = /^(name|candidate|mobile|phone|contact|call|whatsapp|view|apply|applied|experience|exp|salary|current|expected|location|city|area|education|qualification|skills?|age|gender|male|female|resume|cv|download|shortlist|reject|hire|interview|status|job|role|profile|details|more|new|today|yesterday|ago|fresher|english|hindi|graduate|years?|months?|lpa|per month|₹)/i;
  const norm = (s) => String(s || '').replace(/\D/g, '').slice(-10);
  const mobilesIn = (el) => {
    const set = new Set();
    for (const m of (el.innerText || '').matchAll(MOB)) set.add(norm(m[1]));
    const tels = [...(el.querySelectorAll?.('a[href^="tel:"]') || [])];
    if (el.matches?.('a[href^="tel:"]')) tels.push(el);
    tels.forEach((a) => { const n = norm(a.getAttribute('href')); if (n.length === 10) set.add(n); });
    return set;
  };

  // one block of text → candidate fields
  function parse(text, el) {
    const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const c = { page_text: lines.join('\n').slice(0, 1500) };
    const mob = [...text.matchAll(MOB)].map((m) => norm(m[1]))[0] || (el && [...mobilesIn(el)][0]);
    if (mob) c.mobile = mob;
    const email = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
    if (email) c.email = email[0];
    // "Label: value" or a label line followed by its value
    const kv = {};
    lines.forEach((l, i) => {
      const m = l.match(/^([A-Za-z][A-Za-z ./()]{1,30})\s*[:\-–]\s*(.+)$/);
      if (m) kv[m[1].toLowerCase().trim()] = m[2].trim();
      else if (/^[A-Za-z][A-Za-z ./()]{1,30}$/.test(l) && lines[i + 1] && !kv[l.toLowerCase()]) kv[l.toLowerCase()] = lines[i + 1];
    });
    const pick = (re) => { const k = Object.keys(kv).find((x) => re.test(x)); return k ? kv[k] : null; };
    // name: an element that says "name", else the first line that looks like a person's name
    const named = el?.querySelector?.('[class*="name" i]:not([class*="company" i]):not([class*="job" i])');
    const nameLike = (s) => s && /^[A-Za-z][A-Za-z .']{1,40}$/.test(s) && s.split(' ').length <= 5 && !LABEL.test(s);
    c.name = pick(/^(candidate )?name$/) || (nameLike(named?.innerText?.trim()) ? named.innerText.trim() : null) || lines.find(nameLike) || null;
    const exp = pick(/^(total |work )?exp(erience)?\b(?!ected)/) || (text.match(/\b\d+(\.\d+)?\s*\+?\s*(yrs?|years?)(\s*\d+\s*(m|months?))?\b/i) || [])[0] || (/\bfresher\b/i.test(text) ? 'Fresher' : null);
    if (exp) c.experience_years = /fresher/i.test(exp) ? '0' : (String(exp).match(/\d+(\.\d+)?/) || [])[0];
    c.expected_ctc = pick(/expected/);
    const sal = text.match(/₹[ \t]?[\d,.]+[ \t]*(k|lpa|lakh)?([ \t]*(-|–|to)[ \t]*₹?[ \t]?[\d,.]+[ \t]*(k|lpa|lakh)?)?([ \t]*(\/|per)[ \t]*(month|mo|year|annum))?/i);
    c.current_ctc = pick(/current.*(salary|ctc)|^(salary|ctc)$/) || (sal && !c.expected_ctc ? sal[0].trim() : null);
    c.location = pick(/location|city|area|address/);
    c.qualification = pick(/education|qualification|degree/);
    c.skills = pick(/skill/);
    c.current_company = pick(/company|employer|organi[sz]ation/);
    c.notice_period = pick(/notice/);
    // CV link on the block
    const cv = el?.querySelector?.('a[href*=".pdf" i], a[href*="resume" i], a[href*="/cv" i], a[download]')
      || [...(el?.querySelectorAll?.('a[href]') || [])].find((a) => /resume|cv|download/i.test(a.innerText || ''));
    if (cv?.href && /^https?:/.test(cv.href)) c.resume_url = cv.href;
    // the job portal's own id (if the block carries one) → the portal skips repeats
    const idEl = el?.closest?.('[data-id],[data-candidate-id],[data-user-id],[data-applicant-id]') || el?.querySelector?.('[data-id],[data-candidate-id],[data-user-id],[data-applicant-id]');
    const ext = idEl && (idEl.dataset.candidateId || idEl.dataset.applicantId || idEl.dataset.userId || idEl.dataset.id);
    if (ext) c.external_id = `${/apna\.co$/i.test(location.hostname) ? 'apna' : 'wi'}-${ext}`;
    for (const k of Object.keys(c)) if (c[k] == null || c[k] === '') delete c[k];
    return c;
  }

  // every block of the page that holds exactly one mobile number = one candidate card
  function scanPage() {
    const seeds = new Set();
    document.querySelectorAll('a[href^="tel:"]').forEach((a) => seeds.add(a));
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { MOB.lastIndex = 0; if (MOB.test(w.currentNode.nodeValue)) seeds.add(w.currentNode.parentElement); }
    const cards = new Map();
    for (const s of seeds) {
      if (!s || s.closest('#epil-capture-host')) continue;
      const mine = [...mobilesIn(s)][0];
      if (!mine) continue;
      let el = s;
      while (el.parentElement && el.parentElement !== document.body) {
        const p = el.parentElement;
        const ms = mobilesIn(p);
        if (ms.size > 1 || (p.innerText || '').length > 4000) break;
        el = p;
      }
      if (!cards.has(mine)) cards.set(mine, el);
    }
    return [...cards.entries()].map(([m, el]) => ({ ...parse(el.innerText || '', el), mobile: m }));
  }

  function scanSelection() {
    const sel = window.getSelection();
    const text = sel ? sel.toString() : '';
    if (!text.trim()) return [];
    const node = sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    return [parse(text, el)];
  }

  // ---- the checking panel (in a shadow root so the job portal's styles do not mix in) ----
  const call = (m) => new Promise((r) => chrome.runtime.sendMessage(m, r));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  let host;

  async function open(mode) {
    host?.remove();
    const list = mode === 'selection' ? scanSelection() : scanPage();
    host = document.createElement('div');
    host.id = 'epil-capture-host';
    host.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647';
    const root = host.attachShadow({ mode: 'open' });
    document.body.appendChild(host);
    root.innerHTML = `<style>
      .p{width:560px;max-height:85vh;display:flex;flex-direction:column;background:#fff;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px system-ui,Segoe UI,Arial;color:#0f172a}
      .h{padding:12px 14px;background:#1f6f54;color:#fff;border-radius:12px 12px 0 0;display:flex;justify-content:space-between;align-items:center}
      .h b{font-size:14px}.x{background:none;border:0;color:#fff;font-size:20px;cursor:pointer}
      .b{padding:10px 14px;overflow:auto}.f{padding:10px 14px;border-top:1px solid #e2e8f0;display:flex;gap:8px;align-items:center}
      table{width:100%;border-collapse:collapse}td,th{padding:5px 4px;border-bottom:1px solid #f1f5f9;text-align:left;vertical-align:top;font-size:12px}
      th{color:#64748b;font-weight:600}input[type=text]{width:100%;box-sizing:border-box;border:1px solid #e2e8f0;border-radius:4px;padding:3px 4px;font-size:12px}
      select{flex:1;padding:7px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px}
      .go{padding:8px 14px;border:0;border-radius:6px;background:#1f6f54;color:#fff;font-weight:600;cursor:pointer}.go:disabled{opacity:.5}
      .note{color:#64748b;font-size:12px;margin-bottom:8px}.ok{color:#15803d}.err{color:#b91c1c}.warn{background:#fef3c7;color:#92400e;padding:8px;border-radius:6px;font-size:12px}
    </style>
    <div class="p">
      <div class="h"><b>Send to EPIL Portal – review queue</b><button class="x" title="Close">×</button></div>
      <div class="b">${list.length ? `
        <div class="note">${list.length} candidate${list.length > 1 ? 's' : ''} found on this page. Correct the name if needed, untick anyone you do not want. They go to <b>Outward → Review queue</b>; HR checks them there before Outward.</div>
        <table><thead><tr><th></th><th>Name</th><th>Mobile</th><th>Exp / salary / place</th><th>CV</th></tr></thead><tbody>
        ${list.map((c, i) => `<tr><td><input type="checkbox" data-i="${i}" ${c.mobile ? 'checked' : ''}></td>
          <td><input type="text" data-n="${i}" value="${esc(c.name)}" placeholder="name"></td>
          <td><input type="text" data-m="${i}" value="${esc(c.mobile)}" placeholder="mobile" style="width:92px"></td>
          <td>${esc([c.experience_years != null ? `${c.experience_years} yrs` : '', c.current_ctc, c.location, c.qualification].filter(Boolean).join(' · ')) || '—'}</td>
          <td>${c.resume_url ? '✔' : '—'}</td></tr>`).join('')}
        </tbody></table>` : `<div class="warn">No candidate with a mobile number was found on this page.<br><br>
          • Open the WorkIndia / Apna page where the applicants' mobile numbers are visible, then scan again.<br>
          • Or select one candidate's details with the mouse → right-click → <b>Send selected candidate to EPIL Portal</b>.</div>`}
      </div>
      ${list.length ? `<div class="f"><select><option value="">Requirement: Auto – loading…</option></select><button class="go">Send</button></div>` : ''}
      <div class="b" id="res" style="display:none"></div>
    </div>`;
    root.querySelector('.x').onclick = () => host.remove();
    if (!list.length) return;
    const selEl = root.querySelector('select');
    const btn = root.querySelector('.go');
    const res = root.querySelector('#res');
    const ticked = () => [...root.querySelectorAll('input[type=checkbox]')].filter((x) => x.checked).map((x) => Number(x.dataset.i));
    const label = () => { btn.textContent = `Send ${ticked().length} to portal`; btn.disabled = !ticked().length; };
    root.querySelectorAll('input[type=checkbox]').forEach((x) => (x.onchange = label));
    label();
    const r = await call({ type: 'requirements' });
    const pageJob = [document.querySelector('h1,h2')?.innerText?.trim(), document.title].filter(Boolean).join(' | ');
    const mm = r.ok ? await call({ type: 'match', titles: [pageJob] }) : null;
    const m = mm?.ok ? mm.data[0] : undefined;
    const autoTxt = m ? `Auto ✔ ${m.code} · ${m.designation} – ${m.company}` : m === null ? 'Auto: no matching Open Inward for this job – choose one ▾' : 'Requirement: Auto (from the job name)';
    if (r.ok) selEl.innerHTML = `<option value="">${esc(autoTxt)}</option>${r.data.map((q) => `<option value="${esc(q.code)}">${esc(q.code)} · ${esc(q.designation)} – ${esc(q.company)}</option>`).join('')}`;
    else selEl.innerHTML = `<option value="">Not connected – ${esc(r.error)}</option>`;
    btn.onclick = async () => {
      const jobTitle = [document.querySelector('h1,h2')?.innerText?.trim(), document.title].filter(Boolean).join(' | ');
      const picked = ticked().map((i) => ({ ...list[i], job_title: jobTitle, name: root.querySelector(`[data-n="${i}"]`).value.trim(), mobile: norm(root.querySelector(`[data-m="${i}"]`).value) }));
      btn.disabled = true; btn.textContent = 'Sending…';
      const out = await call({ type: 'send', candidates: picked, job_code: selEl.value });
      res.style.display = 'block';
      if (!out.ok) { res.innerHTML = `<span class="err">${esc(out.error)}</span>`; label(); return; }
      const d = out.data;
      res.innerHTML = `<span class="ok">✔ ${d.added} sent to the review queue</span>${d.skipped ? ` · ${d.skipped} already there` : ''}${d.errors.length ? `<div class="err">${d.errors.map(esc).join('<br>')}</div>` : ''}`;
      btn.textContent = 'Done';
    };
  }

  // ---- auto mode (background tab): load the whole list, then read it ----
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function autoScan() {
    await sleep(2500); // the page builds its list after loading
    let last = -1;
    for (let i = 0; i < 15; i++) { // infinite scroll: keep going down while new candidates appear
      const h = document.documentElement.scrollHeight;
      window.scrollTo(0, h);
      document.querySelectorAll('*').forEach((el) => { if (el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight; });
      await sleep(1500);
      const n = scanPage().length;
      if (n === last && document.documentElement.scrollHeight === h) break;
      last = n;
    }
    const loginPage = !!document.querySelector('input[type=password]') || /login|signin|sign-in|otp/i.test(location.href);
    return { url: location.href, title: document.title, heading: document.querySelector('h1,h2')?.innerText?.trim() || '', loginPage, candidates: scanPage() };
  }

  // job list page: links that open a job's applicants
  function findJobLinks() {
    const out = new Map();
    document.querySelectorAll('a[href]').forEach((a) => {
      const t = (a.innerText || a.getAttribute('aria-label') || '').trim();
      if (!/applicant|candidate|response|application|applied|leads?/i.test(t) && !/applicant|candidate|response|application/i.test(a.getAttribute('href'))) return;
      if (!/^https?:/.test(a.href) || a.href === location.href) return;
      let card = a; // the job title is usually in the same card – go up while the block holds only this one job link
      const jobLinksIn = (el) => [...el.querySelectorAll('a[href]')].filter((x) => /applicant|candidate|response|application|applied|leads?/i.test(x.innerText || '') || /applicant|candidate|response|application/i.test(x.getAttribute('href'))).length;
      for (let i = 0; i < 8 && card.parentElement && card.parentElement !== document.body && jobLinksIn(card.parentElement) <= 1; i++) card = card.parentElement;
      const label = ((card.innerText || '').replace(t, '\n').trim() || t).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' – ').slice(0, 90);
      if (!out.has(a.href)) out.set(a.href, { url: a.href, label });
    });
    return [...out.values()];
  }

  window.__epilCapture = { open, scanPage, parse, autoScan, findJobLinks, pageInfo: () => ({ url: location.href, title: document.title, heading: document.querySelector('h1,h2')?.innerText?.trim() || '' }) };
})();
