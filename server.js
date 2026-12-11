// HTTP server. Zero dependencies: Node's built-in http + fs only.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const L = require('./lib');

const PORT = process.env.PORT || 3000;
const PRO_PASSCODE = process.env.PRO_PASSCODE || 'demo123';
const PUBLIC = path.join(__dirname, 'public');
const sessions = new Set();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.json': 'application/json' };

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 8 * 1024 * 1024) { reject(new L.HttpError(413, 'Request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}); } catch { reject(new L.HttpError(400, 'Invalid JSON')); } });
  });
}
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// customer access: order id + secret token from the tracking link
function customerOrder(id, token) {
  const o = L.getOrder(id);
  if (!token || !safeEq(token, o.token)) L.bad('Invalid tracking link', 403);
  return o;
}
function requirePro(req, url) {
  const t = req.headers['x-pro-token'] || url.searchParams.get('pt');
  if (!t || !sessions.has(t)) L.bad('Please sign in as a professional', 401);
}

async function api(req, res, url) {
  const m = (re) => url.pathname.match(re);
  const method = req.method;
  let r;

  if (method === 'GET' && url.pathname === '/api/service') return send(res, 200, L.SERVICE);

  if (method === 'POST' && url.pathname === '/api/orders') {
    const o = L.createOrder(await readBody(req));
    return send(res, 201, { id: o.id, token: o.token });
  }
  if (method === 'POST' && url.pathname === '/api/lookup') {
    const b = await readBody(req);
    const o = L.db().orders.find(x => x.id === String(b.id || '').trim().toUpperCase());
    const phone = String(b.phone || '').replace(/\D/g, '').slice(-10);
    if (!o || o.customer.phone !== phone) L.bad('We could not find an order with that ID and mobile number', 404);
    return send(res, 200, { id: o.id, token: o.token });
  }

  // ----- customer -----
  if ((r = m(/^\/api\/track\/([\w-]+)$/)) && method === 'GET') return send(res, 200, L.customerView(customerOrder(r[1], url.searchParams.get('t'))));
  if ((r = m(/^\/api\/track\/([\w-]+)\/docs\/(\w+)$/)) && method === 'POST') {
    const o = customerOrder(r[1], url.searchParams.get('t')); L.uploadDoc(o, r[2], await readBody(req));
    return send(res, 200, L.customerView(o));
  }
  if ((r = m(/^\/api\/track\/([\w-]+)\/messages$/)) && method === 'POST') {
    const o = customerOrder(r[1], url.searchParams.get('t')); L.addMessage(o, 'customer', (await readBody(req)).text);
    return send(res, 200, L.customerView(o));
  }
  if ((r = m(/^\/api\/track\/([\w-]+)\/support$/)) && method === 'POST') {
    const o = customerOrder(r[1], url.searchParams.get('t')); L.contactSupport(o);
    return send(res, 200, L.customerView(o));
  }
  if ((r = m(/^\/api\/files\/([\w-]+)\/(\w+)$/)) && method === 'GET') {
    let o = L.getOrder(r[1]);
    if (url.searchParams.get('pt')) requirePro(req, url); else customerOrder(r[1], url.searchParams.get('t'));
    const d = o.docs.find(x => x.key === r[2]); if (!d || !d.file) L.bad('No file', 404);
    const ext = path.extname(d.file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Disposition': `inline; filename="${d.fileName.replace(/"/g, '')}"` });
    return fs.createReadStream(path.join(L.UPLOAD_DIR, d.file)).pipe(res);
  }

  // ----- professional -----
  if (method === 'POST' && url.pathname === '/api/pro/login') {
    const b = await readBody(req);
    if (!safeEq(b.passcode || '', PRO_PASSCODE)) L.bad('Wrong passcode', 401);
    const t = crypto.randomBytes(16).toString('hex'); sessions.add(t);
    return send(res, 200, { token: t });
  }
  if (url.pathname.startsWith('/api/pro/')) requirePro(req, url);
  if (method === 'GET' && url.pathname === '/api/pro/orders') {
    return send(res, 200, L.db().orders.map(o => ({
      id: o.id, createdAt: o.createdAt, updatedAt: o.updatedAt, customer: o.customer.name, business: o.business,
      stage: o.stage, done: o.done, waitingOn: L.waitingOn(o), eta: L.eta(o), query: !!(o.query && o.query.open),
      unread: o.messages.length && o.messages[o.messages.length - 1].from === 'customer'
    })));
  }
  if (method === 'GET' && url.pathname === '/api/pro/metrics') return send(res, 200, L.metrics());
  if ((r = m(/^\/api\/pro\/orders\/([\w-]+)$/)) && method === 'GET') return send(res, 200, L.proView(L.getOrder(r[1])));
  if ((r = m(/^\/api\/pro\/orders\/([\w-]+)\/docs\/(\w+)$/)) && method === 'POST') {
    const o = L.getOrder(r[1]); const b = await readBody(req); L.reviewDoc(o, r[2], b.action, b.note); return send(res, 200, L.proView(o));
  }
  if ((r = m(/^\/api\/pro\/orders\/([\w-]+)\/action$/)) && method === 'POST') {
    const o = L.getOrder(r[1]); const b = await readBody(req); L.proAction(o, b.action, b); return send(res, 200, L.proView(o));
  }
  if ((r = m(/^\/api\/pro\/orders\/([\w-]+)\/messages$/)) && method === 'POST') {
    const o = L.getOrder(r[1]); L.addMessage(o, 'pro', (await readBody(req)).text); return send(res, 200, L.proView(o));
  }
  L.bad('Not found', 404);
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname); if (p === '/') p = '/index.html';
  const file = path.join(PUBLIC, path.normalize(p));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url); else serveStatic(req, res, url);
  } catch (e) {
    if (!(e instanceof L.HttpError)) console.error(e);
    if (!res.headersSent) send(res, e.code || 500, { error: e instanceof L.HttpError ? e.message : 'Something went wrong' });
  }
});

if (require.main === module) {
  if (!L.db().orders.length) require('./scripts/seed').run();
  server.listen(PORT, () => console.log(`GST service running at http://localhost:${PORT}\nProfessional passcode: ${PRO_PASSCODE}`));
}
module.exports = server;
