// Core order logic and storage. No HTTP in here, so seed + tests reuse it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const SERVICE = require('./service');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- storage (single JSON file, written atomically) ----------
let db = { seq: 1000, orders: [] };
if (fs.existsSync(DB_FILE)) db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
function reset() { db = { seq: 1000, orders: [] }; save(); }

// ---------- helpers ----------
const nowISO = () => new Date().toISOString();
const HOUR = 3600e3, DAY = 24 * HOUR;
function addWorkingDays(date, n) {
  const d = new Date(date);
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) n--; }
  return d.toISOString();
}
class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (msg, code = 400) => { throw new HttpError(code, msg); };
const clean = (s, max = 200) => String(s ?? '').trim().slice(0, max);

function docsFor(constitution) {
  return SERVICE.docs
    .filter(d => !d.onlyFor || d.onlyFor.includes(constitution))
    .map(d => ({ key: d.key, label: d.label, hint: d.hint, required: d.required, status: 'pending',
      fileName: null, file: null, note: null, uploadedAt: null }));
}
function log(o, type, text, pub = true, at = nowISO()) { o.events.push({ at, type, text, public: pub }); }
const byId = id => db.orders.find(o => o.id === id);
function getOrder(id) { const o = byId(id); if (!o) bad('Order not found', 404); return o; }

// ---------- orders ----------
function createOrder(input, at = nowISO()) {
  const customer = {
    name: clean(input.name, 80), email: clean(input.email, 120).toLowerCase(), phone: clean(input.phone, 15).replace(/\D/g, '').slice(-10)
  };
  const business = { name: clean(input.businessName, 120), constitution: clean(input.constitution, 40), state: clean(input.state, 40) };
  if (customer.name.length < 2) bad('Please enter your full name');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer.email)) bad('Please enter a valid email address');
  if (!/^[6-9]\d{9}$/.test(customer.phone)) bad('Please enter a valid 10-digit mobile number');
  if (business.name.length < 2) bad('Please enter your business name');
  if (!SERVICE.constitutions.includes(business.constitution)) bad('Please choose your business type');
  if (!SERVICE.states.includes(business.state)) bad('Please choose your state');

  const o = {
    id: 'ESG-' + (++db.seq), token: crypto.randomBytes(12).toString('hex'),
    createdAt: at, updatedAt: at, customer, business, price: SERVICE.price, paid: true,
    stage: 0, done: false, docs: docsFor(business.constitution), events: [], messages: [],
    arn: null, gstin: null, query: null,
    times: { docsCompleteAt: null, filedAt: null, issuedAt: null }, supportContacts: 0
  };
  log(o, 'order', 'Order placed', true, at);
  log(o, 'payment', `Payment of ₹${SERVICE.price.toLocaleString('en-IN')} received (demo payment)`, true, at);
  log(o, 'stage', 'Next: upload your documents', true, at);
  db.orders.unshift(o); save();
  return o;
}

function waitingOn(o) {
  if (o.done) return 'none';
  if (o.stage === 3 && o.query && o.query.open) return 'customer';
  return SERVICE.stages[o.stage].who;
}
function eta(o) { return addWorkingDays(o.createdAt, SERVICE.slaWorkingDays); }

const required = o => o.docs.filter(d => d.required);
const allProvided = o => required(o).every(d => d.status === 'uploaded' || d.status === 'approved');
const allApproved = o => required(o).every(d => d.status === 'approved');

function customerView(o) {
  return {
    id: o.id, createdAt: o.createdAt, updatedAt: o.updatedAt, customerName: o.customer.name,
    business: o.business, price: o.price, stage: o.stage, done: o.done,
    waitingOn: waitingOn(o), eta: eta(o), arn: o.arn, gstin: o.gstin, query: o.query,
    docs: o.docs.map(({ file, ...d }) => d),
    events: o.events.filter(e => e.public), messages: o.messages
  };
}
function proView(o) {
  return { ...customerView(o), customer: o.customer, token: o.token, supportContacts: o.supportContacts,
    times: o.times, events: o.events, allApproved: allApproved(o) };
}

function uploadDoc(o, key, { fileName, type, data }) {
  const d = o.docs.find(x => x.key === key); if (!d) bad('Unknown document', 404);
  if (o.done) bad('This order is already complete');
  if (d.status === 'approved') bad('This document is already approved');
  const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[type];
  if (!ext) bad('Please upload a PDF, JPG or PNG file');
  const buf = Buffer.from(String(data || ''), 'base64');
  if (!buf.length) bad('The file looks empty');
  if (buf.length > 5 * 1024 * 1024) bad('File is larger than 5 MB');
  const stored = `${o.id}-${key}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, stored), buf);
  d.file = stored; d.fileName = clean(fileName, 80).replace(/[^\w.\- ]/g, '_') || `${key}.${ext}`;
  d.status = 'uploaded'; d.note = null; d.uploadedAt = nowISO();
  log(o, 'doc', `You uploaded ${d.label}`);
  advanceIfDocsComplete(o);
  touch(o);
}
function advanceIfDocsComplete(o) {
  if (o.stage === 0 && allProvided(o)) {
    o.stage = 1;
    if (!o.times.docsCompleteAt) o.times.docsCompleteAt = nowISO();
    log(o, 'stage', 'All documents received. A professional is now reviewing them');
  }
}
const touch = o => { o.updatedAt = nowISO(); save(); };

function addMessage(o, from, text) {
  text = clean(text, 1000); if (!text) bad('Message is empty');
  o.messages.push({ at: nowISO(), from, text });
  touch(o);
}
function contactSupport(o) {
  o.supportContacts++; log(o, 'support', 'You asked for support', true); touch(o);
}

// ---------- professional actions ----------
function reviewDoc(o, key, action, note) {
  const d = o.docs.find(x => x.key === key); if (!d) bad('Unknown document', 404);
  if (d.status === 'pending') bad('Customer has not uploaded this yet');
  if (action === 'approve') {
    d.status = 'approved'; d.note = null; log(o, 'doc', `${d.label} approved`);
  } else if (action === 'reject') {
    note = clean(note, 300); if (!note) bad('Tell the customer what is wrong with it');
    d.status = 'rejected'; d.note = note;
    log(o, 'doc', `${d.label} needs to be re-uploaded: ${note}`);
    if (o.stage === 1) { o.stage = 0; log(o, 'stage', 'Back to you: please re-upload the document marked below'); }
  } else bad('Unknown action');
  touch(o);
}
function proAction(o, action, p = {}) {
  const need = (cond, msg) => { if (!cond) bad(msg, 409); };
  if (action === 'file') {
    need(o.stage === 1, 'Order is not in review');
    need(allApproved(o), 'Approve every document before filing');
    const arn = clean(p.arn, 25).toUpperCase();
    if (!/^[A-Z0-9]{10,20}$/.test(arn)) bad('Enter the ARN from the GST portal (10 to 20 letters/digits)');
    o.arn = arn; o.stage = 2; o.times.filedAt = nowISO();
    log(o, 'stage', `Application filed. Your ARN is ${arn}`);
  } else if (action === 'verify') {
    need(o.stage === 2, 'Order is not filed yet');
    o.stage = 3; log(o, 'stage', 'The tax officer has started verification');
  } else if (action === 'query') {
    need(o.stage === 3, 'Order is not in department verification');
    const text = clean(p.text, 400); if (!text) bad('Write the officer\'s question');
    o.query = { open: true, text, raisedAt: nowISO() };
    log(o, 'query', `The officer has a question for you: ${text}`);
  } else if (action === 'resolve') {
    need(o.stage === 3 && o.query && o.query.open, 'No open question');
    o.query.open = false; o.query.resolvedAt = nowISO(); log(o, 'query', 'Question answered and sent back to the officer');
  } else if (action === 'issue') {
    need(o.stage === 3, 'Order is not in department verification');
    need(!(o.query && o.query.open), 'Resolve the open question first');
    const gstin = clean(p.gstin, 15).toUpperCase();
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin)) bad('GSTIN must be 15 characters, like 29ABCDE1234F1Z5');
    o.gstin = gstin; o.stage = 4; o.done = true; o.times.issuedAt = nowISO();
    log(o, 'stage', `GSTIN issued: ${gstin}`);
  } else bad('Unknown action');
  touch(o);
}

// ---------- metrics: the 3 numbers that say whether the service works ----------
function median(a) { if (!a.length) return null; a = [...a].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
function metrics(now = Date.now()) {
  const orders = db.orders;
  // 1. Documents complete within 48h of ordering (only count orders old enough to judge)
  const judged = orders.filter(o => o.times.docsCompleteAt || now - new Date(o.createdAt) > 48 * HOUR);
  const fast = judged.filter(o => o.times.docsCompleteAt && new Date(o.times.docsCompleteAt) - new Date(o.createdAt) <= 48 * HOUR);
  const docs48 = judged.length ? fast.length / judged.length : null;
  // 2. Median days from order to GSTIN
  const days = orders.filter(o => o.times.issuedAt).map(o => (new Date(o.times.issuedAt) - new Date(o.createdAt)) / DAY);
  const medDays = median(days);
  // 3. "Where is my order?" contacts per order
  const support = orders.length ? orders.reduce((s, o) => s + o.supportContacts, 0) / orders.length : null;
  const funnel = SERVICE.stages.map((s, i) => ({ key: s.key, title: s.title, count: orders.filter(o => o.stage === i).length }));
  const stuck = orders.filter(o => !o.done && waitingOn(o) === 'customer' && now - new Date(o.updatedAt) > 48 * HOUR).length;
  const atRisk = orders.filter(o => !o.done && now > new Date(eta(o))).length;
  return {
    totalOrders: orders.length, completed: orders.filter(o => o.done).length, stuckOnCustomer: stuck, overdue: atRisk,
    numbers: [
      { key: 'docs48', label: 'Documents complete within 48 hours', value: docs48, display: docs48 == null ? '—' : Math.round(docs48 * 100) + '%',
        target: '70% or more', ok: docs48 != null && docs48 >= 0.7, sample: judged.length,
        why: 'Customers who stall on documents are the main source of delay. If this is low, the checklist or upload step needs fixing.' },
      { key: 'turnaround', label: 'Median days from order to GSTIN', value: medDays, display: medDays == null ? '—' : medDays.toFixed(1) + ' days',
        target: `${SERVICE.slaWorkingDays + 2} calendar days or fewer`, ok: medDays != null && medDays <= SERVICE.slaWorkingDays + 2, sample: days.length,
        why: 'The promise we make on the page. Median, not average, so one slow officer does not hide a good week.' },
      { key: 'support', label: '"Where is my order?" contacts per order', value: support, display: support == null ? '—' : support.toFixed(2),
        target: '0.30 or fewer', ok: support != null && support <= 0.3, sample: orders.length,
        why: 'If the tracking page works, customers stop asking. This is the direct test of the page.' }
    ],
    funnel
  };
}

module.exports = { SERVICE, db: () => db, save, reset, UPLOAD_DIR, HttpError, bad, getOrder, createOrder,
  customerView, proView, uploadDoc, addMessage, contactSupport, reviewDoc, proAction, metrics, waitingOn, eta,
  addWorkingDays, log, advanceIfDocsComplete, allProvided };
