// Single-page app: customer (order + tracking), professional work tool, metrics.
const app = document.getElementById('app');
let SERVICE, poll, lastHtml = '', proToken = sessionStorage.getItem('proToken') || '';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Number(n).toLocaleString('en-IN');
const dShort = iso => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const dLong = iso => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const dTime = iso => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function ago(iso) {
  const m = Math.max(0, (Date.now() - new Date(iso)) / 60000);
  if (m < 2) return 'just now'; if (m < 60) return Math.round(m) + ' min ago';
  if (m < 1440) return Math.round(m / 60) + ' h ago'; return Math.round(m / 1440) + ' d ago';
}
function toast(msg, bad) {
  const t = document.getElementById('toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 3200);
}
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' }; if (proToken) headers['x-pro-token'] = proToken;
  const res = await fetch(path, { ...opts, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong'); e.status = res.status; throw e; }
  return data;
}
// Re-render only when something changed, and keep what the user is typing.
function mount(html, force) {
  if (!force && html === lastHtml) return false; lastHtml = html;
  const a = document.activeElement, keep = {};
  app.querySelectorAll('[id]').forEach(el => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'file') keep[el.id] = el.value; });
  const focusId = a && a.id, s = a && a.selectionStart;
  app.innerHTML = html;
  for (const id in keep) { const el = document.getElementById(id); if (el && keep[id]) el.value = keep[id]; }
  if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); try { el.setSelectionRange(s, s); } catch { } } }
  return true;
}
const names = { customer: 'You', pro: 'Your GST professional', govt: 'The GST department', none: '' };
const sName = { customer: 'Waiting on you', pro: 'Waiting on your professional', govt: 'Waiting on the GST department', none: 'Complete' };
const sNamePro = { customer: 'Waiting on customer', pro: 'Needs you', govt: 'With GST department', none: 'Complete' };
const badgeFor = w => ({ customer: 'b-amber', pro: 'b-blue', govt: 'b-blue', none: 'b-green' }[w]);

// ---------------- router ----------------
async function route() {
  clearInterval(poll); lastHtml = '';
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === ({ '': 'home', track: 'track', order: 'track', pro: 'pro', metrics: 'metrics' }[parts[0] || ''])));
  window.scrollTo(0, 0);
  try {
    if (!SERVICE) SERVICE = await api('/api/service');
    if (!parts.length) return home();
    if (parts[0] === 'track') return trackLookup();
    if (parts[0] === 'order') return tracking(parts[1], parts[2]);
    if (parts[0] === 'pro') return parts[1] ? proDetail(parts[1]) : proQueue();
    if (parts[0] === 'metrics') return metricsPage();
    home();
  } catch (e) { mount(`<div class="card"><h2>Something went wrong</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Back to start</a></div>`, true); }
}
addEventListener('hashchange', route);

// ---------------- customer: service page + order ----------------
function home() {
  const s = SERVICE;
  mount(`
  <div class="hero"><span class="badge b-green">Done by a licensed professional</span>
    <h1>${esc(s.name)}, tracked step by step</h1><p class="muted">${esc(s.tagline)}</p></div>
  <div class="grid g2">
    <div>
      <div class="card"><h2>What you get</h2>
        <ul class="ticks"><li>Your GSTIN, filed by a GST professional</li><li>A live tracking page: always see whose turn it is</li>
        <li>An ARN to follow on the government portal</li><li>Chat with your professional, no phone tag</li></ul></div>
      <div class="card"><h2>How it works</h2>
        ${s.stages.map((st, i) => `<p><span class="step-num">${i + 1}</span><b>${esc(st.title)}</b> <span class="muted small">· ${esc(st.typical)}</span><br><span class="muted small" style="margin-left:1.9rem;display:block">${esc(st.desc)}</span></p>`).join('')}
        <p class="small muted">Expected total: about ${s.slaWorkingDays} working days. Government fee: ${inr(s.govtFee)}.</p></div>
    </div>
    <form class="card" id="order-form" novalidate>
      <div class="price">${inr(s.price)} <span class="muted small">all-inclusive</span></div>
      <label for="f-name">Your full name</label><input id="f-name" name="name" autocomplete="name" required>
      <label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email" required>
      <label for="f-phone">Mobile number</label><input id="f-phone" name="phone" inputmode="numeric" maxlength="10" autocomplete="tel" placeholder="10 digits" required>
      <label for="f-biz">Business name</label><input id="f-biz" name="businessName" required>
      <label for="f-con">Business type</label><select id="f-con" name="constitution">${s.constitutions.map(c => `<option>${c}</option>`).join('')}</select>
      <label for="f-state">State</label><select id="f-state" name="state">${s.states.map(c => `<option>${c}</option>`).join('')}</select>
      <div class="err" id="form-err"></div>
      <button class="btn" style="width:100%" id="pay-btn">Pay ${inr(s.price)} and start</button>
      <p class="small muted" style="margin-top:.6rem">Demo: no real payment is taken.</p>
    </form>
  </div>`, true);
  document.getElementById('order-form').addEventListener('submit', async e => {
    e.preventDefault(); const btn = document.getElementById('pay-btn'), err = document.getElementById('form-err');
    btn.disabled = true; err.textContent = '';
    try {
      const body = Object.fromEntries(new FormData(e.target));
      const r = await api('/api/orders', { method: 'POST', body });
      localStorage.setItem('lastOrder', JSON.stringify(r));
      location.hash = `#/order/${r.id}/${r.token}`;
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  });
}

function trackLookup() {
  const last = JSON.parse(localStorage.getItem('lastOrder') || 'null');
  mount(`<div style="max-width:460px;margin:1rem auto"><form class="card" id="look">
    <h2>Find your order</h2><p class="muted small">Use the order ID from your confirmation and the mobile number you gave.</p>
    <label for="l-id">Order ID</label><input id="l-id" name="id" placeholder="ESG-1001" required>
    <label for="l-ph">Mobile number</label><input id="l-ph" name="phone" inputmode="numeric" maxlength="10" required>
    <div class="err" id="look-err"></div><button class="btn">Show my order</button>
    ${last ? `<p class="small" style="margin-top:1rem">Last order on this device: <a href="#/order/${esc(last.id)}/${esc(last.token)}">${esc(last.id)}</a></p>` : ''}
    <p class="small muted">Demo: try ESG-1001 with 9876500001.</p></form></div>`, true);
  document.getElementById('look').addEventListener('submit', async e => {
    e.preventDefault(); try { const r = await api('/api/lookup', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); location.hash = `#/order/${r.id}/${r.token}`; }
    catch (ex) { document.getElementById('look-err').textContent = ex.message; }
  });
}

// ---------------- customer: tracking page ----------------
async function tracking(id, token) {
  const load = async () => {
    try { const o = await api(`/api/track/${id}?t=${token}`); renderTracking(o, id, token); }
    catch (e) { clearInterval(poll); mount(`<div class="card"><h2>We can't open that order</h2><p>${esc(e.message)}</p><a class="btn" href="#/track">Find my order</a></div>`, true); }
  };
  await load(); poll = setInterval(load, 5000);
}
function bannerText(o) {
  const pending = o.docs.filter(d => d.status === 'pending' || d.status === 'rejected');
  if (o.done) return ['Your GSTIN is ready', 'Registered successfully. Keep this number safe.'];
  if (o.waitingOn === 'customer' && o.query && o.query.open) return ['The tax officer has a question for you', o.query.text + ' Reply in the chat below and your professional will send it on.'];
  if (o.waitingOn === 'customer') return [`Your turn: ${pending.length} document${pending.length === 1 ? '' : 's'} to ${pending.some(d => d.status === 'rejected') ? 'fix or upload' : 'upload'}`, 'Once everything is in, we start straight away.'];
  if (o.stage === 1) return ['A professional is checking your documents', 'Usually done within 1 working day. Nothing for you to do.'];
  if (o.stage === 2) return ['Your application is filed', `ARN ${o.arn}. The tax department will verify it. Nothing for you to do.`];
  return ['The tax officer is verifying your application', 'This takes about 3 to 4 working days. We will tell you if they ask anything.'];
}
function renderTracking(o, id, token) {
  const [head, sub] = bannerText(o);
  const fileUrl = k => `/api/files/${o.id}/${k}?t=${token}`;
  const doneCount = o.docs.filter(d => d.status !== 'pending' && d.status !== 'rejected').length;
  if (!mount(`
  <div class="row between" style="margin-bottom:.8rem"><div><h1 style="margin:0;font-size:1.6rem">${esc(o.business.name)}</h1>
    <span class="muted small">GST Registration · Order ${esc(o.id)} · placed ${dShort(o.createdAt)}</span></div>
    <span class="badge ${badgeFor(o.waitingOn)}">${sName[o.waitingOn]}</span></div>
  <div class="banner ${o.waitingOn}"><div class="who">${o.done ? 'Done' : 'Right now'}</div><h2>${esc(head)}</h2><p style="margin:0">${esc(sub)}</p>
    ${o.gstin ? `<div class="gstin">${esc(o.gstin)}</div>` : ''}
    ${!o.done ? `<p class="small" style="margin:.5rem 0 0">Expected by <b>${dLong(o.eta)}</b> ${o.stage === 0 ? 'if documents are in on time' : 'as things stand'}.</p>` : ''}</div>
  <div class="grid g2" style="margin-top:1rem">
    <div>
      <div class="card"><h2>Progress</h2><ol class="tl">${SERVICE.stages.map((st, i) => {
        const state = o.done || i < o.stage ? 'done' : i === o.stage ? 'now' : 'todo';
        const other = state === 'now' && o.waitingOn !== 'customer' ? ' wait-other' : '';
        return `<li class="${state}${other}"><span class="dot">${state === 'done' ? '✓' : i + 1}</span><h3>${esc(st.title)}</h3>
          <div class="muted small">${state === 'now' ? esc(st.desc) + ` <b>Who: ${esc(names[o.waitingOn])}.</b>` : state === 'done' ? 'Completed' : (i === SERVICE.stages.length - 1 ? 'When the officer approves' : 'Usually ' + esc(st.typical.toLowerCase()))}
          ${i === 2 && o.arn ? `<br>ARN: <b>${esc(o.arn)}</b>` : ''}</div></li>`; }).join('')}</ol></div>
      <div class="card"><h2>Documents <span class="muted small">${doneCount} of ${o.docs.length} received</span></h2>
        ${o.docs.map(d => `<div class="doc"><div><b>${esc(d.label)}</b>
          <div class="muted small">${esc(d.hint)}</div>${d.note ? `<div class="note">Please re-upload: ${esc(d.note)}</div>` : ''}</div>
          <div class="row"><span class="badge ${{ pending: '', uploaded: 'b-blue', approved: 'b-green', rejected: 'b-red' }[d.status]}">${{ pending: 'Needed', uploaded: 'Received', approved: 'Approved', rejected: 'Re-upload' }[d.status]}</span>
          ${d.fileName ? `<a class="small" target="_blank" rel="noopener" href="${fileUrl(d.key)}">View</a>` : ''}
          ${!o.done && d.status !== 'approved' ? `<label class="btn ghost sm" style="margin:0">${d.status === 'pending' ? 'Upload' : 'Replace'}<input type="file" data-up="${d.key}" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"></label>` : ''}</div></div>`).join('')}
        <p class="small muted" style="margin:.7rem 0 0">PDF, JPG or PNG, up to 5 MB each.</p></div>
    </div>
    <div>
      <div class="card"><h2>Chat with your professional</h2>
        <div class="chat" id="chat">${o.messages.length ? o.messages.map(m => `<div class="msg ${m.from === 'customer' ? 'me' : ''}">${esc(m.text)}<small>${m.from === 'customer' ? 'You' : 'Professional'} · ${dTime(m.at)}</small></div>`).join('') : '<p class="muted small">No messages yet. Ask anything here.</p>'}</div>
        <form id="msg-form" class="row" style="flex-wrap:nowrap"><input id="msg-text" placeholder="Write a message" maxlength="1000" autocomplete="off"><button class="btn">Send</button></form></div>
      <div class="card"><h2>Activity</h2><ul class="feed">${[...o.events].reverse().map(e => `<li><span>${esc(e.text)}</span><time>${ago(e.at)}</time></li>`).join('')}</ul></div>
      <div class="card"><h3>Need help?</h3><p class="small muted">If something looks wrong, ask us. A person will reply.</p>
        <button class="btn ghost sm" id="help">Contact support</button></div>
    </div>
  </div>`)) return;
  const chat = document.getElementById('chat'); if (chat) chat.scrollTop = chat.scrollHeight;
  app.querySelectorAll('[data-up]').forEach(inp => inp.addEventListener('change', async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast('That file is larger than 5 MB', true);
    try {
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
      const upd = await api(`/api/track/${id}/docs/${inp.dataset.up}?t=${token}`, { method: 'POST', body: { fileName: f.name, type: f.type, data } });
      toast('Uploaded'); renderTracking(upd, id, token);
    } catch (e) { toast(e.message, true); }
  }));
  document.getElementById('msg-form').addEventListener('submit', async e => {
    e.preventDefault(); const t = document.getElementById('msg-text'); if (!t.value.trim()) return;
    try { const upd = await api(`/api/track/${id}/messages?t=${token}`, { method: 'POST', body: { text: t.value } }); lastHtml = ''; t.value = ''; renderTracking(upd, id, token); }
    catch (ex) { toast(ex.message, true); }
  });
  document.getElementById('help').addEventListener('click', async () => {
    try { const upd = await api(`/api/track/${id}/support?t=${token}`, { method: 'POST' }); toast('Support has been notified'); renderTracking(upd, id, token); } catch (ex) { toast(ex.message, true); }
  });
}

// ---------------- professional ----------------
function proLogin() {
  mount(`<div style="max-width:380px;margin:2rem auto"><form class="card" id="login"><h2>Professional sign-in</h2>
    <p class="muted small">Work tool for the GST professionals who complete orders. Demo passcode: <code>demo123</code></p>
    <label for="pc">Passcode</label><input id="pc" type="password" name="passcode" required autofocus>
    <div class="err" id="le"></div><button class="btn">Sign in</button></form></div>`, true);
  document.getElementById('login').addEventListener('submit', async e => {
    e.preventDefault(); try { const r = await api('/api/pro/login', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); proToken = r.token; sessionStorage.setItem('proToken', proToken); route(); }
    catch (ex) { document.getElementById('le').textContent = ex.message; }
  });
}
const proGuard = e => { if (e.status === 401) { proToken = ''; sessionStorage.removeItem('proToken'); proLogin(); return true; } return false; };
const stageName = o => o.done ? 'GSTIN issued' : SERVICE.stages[o.stage].title;

let proFilter = 'action';
async function proQueue() {
  const load = async () => {
    try { const list = await api('/api/pro/orders'); renderQueue(list); } catch (e) { clearInterval(poll); if (!proGuard(e)) toast(e.message, true); }
  };
  if (!proToken) return proLogin();
  await load(); poll = setInterval(load, 6000);
}
function renderQueue(list) {
  const tabs = { action: ['Needs me', o => !o.done && (o.waitingOn === 'pro' || o.unread)], govt: ['With department', o => !o.done && o.waitingOn === 'govt'],
    cust: ['Waiting on customer', o => !o.done && o.waitingOn === 'customer'], done: ['Completed', o => o.done], all: ['All', () => true] };
  const rows = list.filter(tabs[proFilter][1]);
  if (!mount(`<div class="row between"><h1>Orders</h1><a class="btn ghost sm" href="#/metrics">Launch metrics</a></div>
  <div class="tabs">${Object.entries(tabs).map(([k, [l, f]]) => `<button class="tab ${k === proFilter ? 'on' : ''}" data-tab="${k}">${l} (${list.filter(f).length})</button>`).join('')}</div>
  <div class="card tablewrap" style="padding:.4rem"><table><thead><tr><th>Order</th><th>Customer</th><th>Business</th><th>Step</th><th>Waiting on</th><th>Due</th></tr></thead><tbody>
  ${rows.map(o => `<tr class="click" data-open="${o.id}"><td><b>${o.id}</b></td><td>${esc(o.customer)}</td><td>${esc(o.business.name)}<div class="muted small">${esc(o.business.constitution)}</div></td>
    <td>${esc(stageName(o))} ${o.unread ? '<span class="badge b-amber">New message</span>' : ''}${o.query ? ' <span class="badge b-red">Open query</span>' : ''}</td>
    <td><span class="badge ${badgeFor(o.waitingOn)}">${sNamePro[o.waitingOn]}</span></td>
    <td>${o.done ? '—' : `<span class="${new Date(o.eta) < Date.now() ? 'badge b-red' : ''}">${dShort(o.eta)}</span>`}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing here.</td></tr>'}
  </tbody></table></div>`)) return;
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { proFilter = b.dataset.tab; renderQueue(list); });
  app.querySelectorAll('[data-open]').forEach(r => r.onclick = () => location.hash = '#/pro/' + r.dataset.open);
}

async function proDetail(id) {
  if (!proToken) return proLogin();
  const load = async () => { try { renderDetail(await api('/api/pro/orders/' + id)); } catch (e) { clearInterval(poll); if (!proGuard(e)) mount(`<div class="card"><p>${esc(e.message)}</p><a class="btn" href="#/pro">Back</a></div>`, true); } };
  await load(); poll = setInterval(load, 6000);
}
function renderDetail(o) {
  const fileUrl = k => `/api/files/${o.id}/${k}?pt=${proToken}`;
  const act = (() => {
    if (o.done) return `<p>Order complete. GSTIN <b>${esc(o.gstin)}</b> issued.</p>`;
    if (o.stage <= 1) return o.stage === 0
      ? `<p class="muted">Waiting for the customer to upload documents. Review the ones already in.</p>`
      : `<p class="muted">${o.allApproved ? 'All documents approved. Enter the ARN after filing on the GST portal.' : 'Review each document, then file.'}</p>
         ${o.allApproved ? `<label for="arn">ARN from the GST portal</label><input id="arn" placeholder="AA320912345678X"><button class="btn" style="margin-top:.7rem" data-act="file">Mark as filed</button>` : ''}`;
    if (o.stage === 2) return `<p class="muted">Filed with ARN <b>${esc(o.arn)}</b>. Mark when the officer starts verification.</p><button class="btn" data-act="verify">Officer verification started</button>`;
    return `${o.query && o.query.open ? `<div class="alert"><b>Open query:</b> ${esc(o.query.text)}<br><button class="btn sm" style="margin-top:.5rem" data-act="resolve">Customer answered, resolve</button></div>` : `
      <label for="qt">Officer has a question? Send it to the customer</label><textarea id="qt" rows="2"></textarea><button class="btn ghost sm" style="margin-top:.5rem" data-act="query">Ask customer</button><hr style="border:0;border-top:1px solid var(--line);margin:1rem 0">
      <label for="gstin">GSTIN from the portal</label><input id="gstin" placeholder="29ABCDE1234F1Z5"><button class="btn" style="margin-top:.7rem" data-act="issue">Issue GSTIN</button>`}`;
  })();
  if (!mount(`<a href="#/pro" class="small">← All orders</a>
  <div class="row between" style="margin:.4rem 0 1rem"><div><h1 style="margin:0;font-size:1.6rem">${esc(o.business.name)}</h1><span class="muted small">${o.id} · ${esc(o.business.constitution)} · ${esc(o.business.state)}</span></div>
    <span class="badge ${badgeFor(o.waitingOn)}">${sNamePro[o.waitingOn]}</span></div>
  <div class="grid g2"><div>
    <div class="card"><h2>Documents</h2>${o.docs.map(d => `<div class="doc"><div><b>${esc(d.label)}</b><div class="muted small">${d.fileName ? esc(d.fileName) + ' · ' + ago(d.uploadedAt) : 'Not uploaded'}</div>${d.note ? `<div class="note">Sent back: ${esc(d.note)}</div>` : ''}</div>
      <div class="row"><span class="badge ${{ pending: '', uploaded: 'b-blue', approved: 'b-green', rejected: 'b-red' }[d.status]}">${d.status}</span>
      ${d.fileName ? `<a class="small" target="_blank" rel="noopener" href="${fileUrl(d.key)}">Open</a>` : ''}
      ${d.status === 'uploaded' ? `<button class="btn sm" data-doc="approve" data-key="${d.key}">Approve</button><button class="btn danger sm" data-doc="reject" data-key="${d.key}">Send back</button>` : ''}
      ${d.status === 'approved' && !o.done ? `<button class="btn danger sm" data-doc="reject" data-key="${d.key}">Send back</button>` : ''}</div></div>`).join('')}</div>
    <div class="card"><h2>Next action</h2>${act}<div class="err" id="act-err"></div></div>
    <div class="card"><h2>Activity</h2><ul class="feed">${[...o.events].reverse().map(e => `<li><span>${esc(e.text)}</span><time>${dTime(e.at)}</time></li>`).join('')}</ul></div>
  </div><div>
    <div class="card"><h2>Customer</h2><p style="margin:0">${esc(o.customer.name)}<br><span class="muted small">${esc(o.customer.email)} · ${esc(o.customer.phone)}</span></p>
      <p class="small muted" style="margin:.6rem 0 0">Support requests: ${o.supportContacts} · Due ${dLong(o.eta)}</p>
      <p class="small" style="margin:.6rem 0 0"><a href="#/order/${o.id}/${o.token}" target="_blank">Open the customer's tracking page</a></p></div>
    <div class="card"><h2>Messages</h2><div class="chat" id="chat">${o.messages.length ? o.messages.map(m => `<div class="msg ${m.from === 'pro' ? 'me' : ''}">${esc(m.text)}<small>${m.from === 'pro' ? 'You' : 'Customer'} · ${dTime(m.at)}</small></div>`).join('') : '<p class="muted small">No messages.</p>'}</div>
      <form id="pmsg" class="row" style="flex-wrap:nowrap"><input id="pm-text" placeholder="Reply to customer" autocomplete="off"><button class="btn">Send</button></form></div>
  </div></div>`)) return;
  const chat = document.getElementById('chat'); if (chat) chat.scrollTop = chat.scrollHeight;
  const after = upd => { lastHtml = ''; renderDetail(upd); };
  const fail = e => { const el = document.getElementById('act-err'); toast(e.message, true); if (el) el.textContent = e.message; };
  app.querySelectorAll('[data-doc]').forEach(b => b.onclick = async () => {
    let note; if (b.dataset.doc === 'reject') { note = prompt('What should the customer fix? They will see this.'); if (!note) return; }
    try { after(await api(`/api/pro/orders/${o.id}/docs/${b.dataset.key}`, { method: 'POST', body: { action: b.dataset.doc, note } })); } catch (e) { fail(e); }
  });
  app.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    const v = id => (document.getElementById(id) || {}).value;
    try { after(await api(`/api/pro/orders/${o.id}/action`, { method: 'POST', body: { action: b.dataset.act, arn: v('arn'), gstin: v('gstin'), text: v('qt') } })); toast('Updated. The customer can see this.'); } catch (e) { fail(e); }
  });
  document.getElementById('pmsg').addEventListener('submit', async e => {
    e.preventDefault(); const t = document.getElementById('pm-text'); if (!t.value.trim()) return;
    try { const v = t.value; t.value = ''; after(await api(`/api/pro/orders/${o.id}/messages`, { method: 'POST', body: { text: v } })); } catch (ex) { fail(ex); }
  });
}

// ---------------- metrics ----------------
async function metricsPage() {
  if (!proToken) return proLogin();
  const load = async () => {
    try {
      const m = await api('/api/pro/metrics'); const max = Math.max(1, ...m.funnel.map(f => f.count));
      mount(`<div class="row between"><div><h1 style="margin:0">Is it working?</h1><p class="muted">Three numbers to check after 4 weeks. Calculated live from the orders in this app.</p></div>
        <a class="btn ghost sm" href="#/pro">Orders</a></div>
      <div class="grid g3">${m.numbers.map(n => `<div class="card kpi ${n.ok ? 'ok' : 'no'}"><div class="muted small">${esc(n.label)}</div><div class="val">${esc(n.display)}</div>
        <p class="small" style="margin:.3rem 0"><span class="badge ${n.ok ? 'b-green' : 'b-amber'}">${n.ok ? 'On target' : 'Off target'}</span> target: ${esc(n.target)}</p>
        <p class="small muted" style="margin:.3rem 0">${esc(n.why)}</p><p class="small muted" style="margin:0">Based on ${n.sample} order${n.sample === 1 ? '' : 's'}.</p></div>`).join('')}</div>
      <div class="grid g2" style="margin-top:1rem"><div class="card"><h2>Where orders are now</h2>${m.funnel.map(f => `<div style="margin:.55rem 0"><div class="row between small"><span>${esc(f.title)}</span><b>${f.count}</b></div><div class="bar" style="width:${f.count / max * 100}%"></div></div>`).join('')}</div>
      <div class="card"><h2>Health</h2><div class="grid" style="grid-template-columns:repeat(2,1fr)"><div><div class="stat">${m.totalOrders}</div><div class="muted small">orders</div></div><div><div class="stat">${m.completed}</div><div class="muted small">completed</div></div>
        <div><div class="stat">${m.stuckOnCustomer}</div><div class="muted small">stuck with customer over 48h</div></div><div><div class="stat">${m.overdue}</div><div class="muted small">past promised date</div></div></div></div></div>`);
    } catch (e) { clearInterval(poll); if (!proGuard(e)) toast(e.message, true); }
  };
  await load(); poll = setInterval(load, 10000);
}

route();
