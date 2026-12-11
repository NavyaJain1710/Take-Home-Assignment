// End-to-end test of the whole journey against a throwaway data folder.
const os = require('os'), path = require('path'), fs = require('fs'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gst-test-'));
process.env.PRO_PASSCODE = 'test-pass';
const server = require('../server');

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port;
  const call = async (p, method = 'GET', body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const ok = (name) => console.log('  ✓', name);

  let r = await call('/api/orders', 'POST', { name: 'A', email: 'bad', phone: '123' });
  assert.equal(r.status, 400); ok('rejects invalid order');

  r = await call('/api/orders', 'POST', { name: 'Test User', email: 't@example.com', phone: '9123456789', businessName: 'Test Co', constitution: 'LLP', state: 'Goa' });
  assert.equal(r.status, 201); const { id, token } = r.body; ok('creates order ' + id);

  r = await call(`/api/track/${id}?t=wrong`); assert.equal(r.status, 403); ok('blocks wrong token');
  r = await call(`/api/track/${id}?t=${token}`); assert.equal(r.body.stage, 0); assert.equal(r.body.docs.length, 6); assert.equal(r.body.waitingOn, 'customer'); ok('LLP needs 6 docs, waiting on customer');
  r = await call('/api/lookup', 'POST', { id, phone: '9123456789' }); assert.equal(r.body.token, token); ok('lookup by id + phone');

  const pdf = Buffer.from('%PDF-1.4 test').toString('base64');
  r = await call(`/api/track/${id}/docs/pan?t=${token}`, 'POST', { fileName: 'x.exe', type: 'application/x-msdownload', data: pdf }); assert.equal(r.status, 400); ok('rejects bad file type');
  for (const k of ['pan', 'aadhaar', 'photo', 'address', 'bank']) { r = await call(`/api/track/${id}/docs/${k}?t=${token}`, 'POST', { fileName: k + '.pdf', type: 'application/pdf', data: pdf }); assert.equal(r.status, 200); }
  assert.equal(r.body.stage, 0); ok('not advanced with 5 of 6 docs');
  r = await call(`/api/track/${id}/docs/incorp?t=${token}`, 'POST', { fileName: 'i.pdf', type: 'application/pdf', data: pdf });
  assert.equal(r.body.stage, 1); assert.equal(r.body.waitingOn, 'pro'); ok('auto-advances to review when all docs in');

  r = await call('/api/pro/orders'); assert.equal(r.status, 401); ok('pro API needs sign-in');
  r = await call('/api/pro/login', 'POST', { passcode: 'nope' }); assert.equal(r.status, 401);
  r = await call('/api/pro/login', 'POST', { passcode: 'test-pass' }); const H = { 'x-pro-token': r.body.token }; ok('pro login');

  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'file', arn: 'AA1234567890' }, H); assert.equal(r.status, 409); ok('cannot file before approving docs');
  r = await call(`/api/pro/orders/${id}/docs/photo`, 'POST', { action: 'reject', note: 'Blurry' }, H); assert.equal(r.body.stage, 0);
  r = await call(`/api/track/${id}?t=${token}`); assert.equal(r.body.docs.find(d => d.key === 'photo').note, 'Blurry'); assert.equal(r.body.waitingOn, 'customer'); ok('send-back returns order to customer');
  await call(`/api/track/${id}/docs/photo?t=${token}`, 'POST', { fileName: 'p.png', type: 'image/png', data: pdf });
  for (const d of ['pan', 'aadhaar', 'photo', 'address', 'bank', 'incorp']) await call(`/api/pro/orders/${id}/docs/${d}`, 'POST', { action: 'approve' }, H);
  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'file', arn: 'bad' }, H); assert.equal(r.status, 400);
  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'file', arn: 'AA320912345678X' }, H); assert.equal(r.body.stage, 2); assert.equal(r.body.waitingOn, 'govt'); ok('filed with ARN');
  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'verify' }, H); assert.equal(r.body.stage, 3);
  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'query', text: 'Confirm premises' }, H); assert.equal(r.body.waitingOn, 'customer');
  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'issue', gstin: '29ABCDE1234F1Z5' }, H); assert.equal(r.status, 409); ok('cannot issue with an open query');
  await call(`/api/track/${id}/messages?t=${token}`, 'POST', { text: 'Yes, rented shop' });
  await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'resolve' }, H);
  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'issue', gstin: 'nope' }, H); assert.equal(r.status, 400);
  r = await call(`/api/pro/orders/${id}/action`, 'POST', { action: 'issue', gstin: '29ABCDE1234F1Z5' }, H); assert.ok(r.body.done); ok('GSTIN issued, order done');

  await call(`/api/track/${id}/support?t=${token}`, 'POST');
  r = await call('/api/pro/metrics', 'GET', null, H);
  assert.equal(r.body.numbers.length, 3); assert.equal(r.body.completed, 1); assert.equal(r.body.numbers[2].value, 1); assert.equal(r.body.numbers[0].display, '100%'); ok('metrics computed');

  r = await fetch(`${base}/api/files/${id}/pan?t=${token}`); assert.equal(r.status, 200); ok('customer can open own file');
  r = await fetch(`${base}/api/files/${id}/pan?t=bad`); assert.equal(r.status, 403);
  r = await fetch(`${base}/../server.js`); assert.notEqual(r.status, 200);
  r = await fetch(`${base}/%2e%2e/server.js`); assert.equal(r.status, 404); ok('static path traversal blocked');
  console.log('\nAll checks passed.'); server.close(); process.exit(0);
})().catch(e => { console.error('\nFAILED:', e); process.exit(1); });
