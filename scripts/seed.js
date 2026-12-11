// Demo data: orders at different stages, back-dated so the metrics page has something real to show.
const fs = require('fs');
const path = require('path');
const L = require('../lib');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 62>>stream\nBT /F1 14 Tf 20 60 Td (Sample document - demo data) Tj ET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
const H = 3600e3, D = 24 * H;

function ago(ms) { return new Date(Date.now() - ms).toISOString(); }
function fakeUpload(o, key, at) {
  const d = o.docs.find(x => x.key === key); const stored = `${o.id}-${key}-seed.pdf`;
  fs.writeFileSync(path.join(L.UPLOAD_DIR, stored), PDF);
  Object.assign(d, { file: stored, fileName: `${key}.pdf`, status: 'uploaded', uploadedAt: at });
  L.log(o, 'doc', `You uploaded ${d.label}`, true, at);
}
function make(p, ageMs, { uploadAfterH, upTo, approve, stage, arn, gstin, support = 0, query }) {
  const created = ago(ageMs);
  const o = L.createOrder(p, created);
  o.updatedAt = created;
  const keys = o.docs.map(d => d.key).slice(0, upTo ?? 0);
  const at = new Date(new Date(created).getTime() + (uploadAfterH ?? 5) * H).toISOString();
  keys.forEach(k => fakeUpload(o, k, at));
  const at2 = (h) => new Date(new Date(created).getTime() + h * H).toISOString();
  if (keys.length === o.docs.length) {
    o.stage = 1; o.times.docsCompleteAt = at; L.log(o, 'stage', 'All documents received. A professional is now reviewing them', true, at); o.updatedAt = at;
  }
  if (approve) { o.docs.forEach(d => { d.status = 'approved'; L.log(o, 'doc', `${d.label} approved`, true, at2((uploadAfterH ?? 5) + 8)); }); o.updatedAt = at2((uploadAfterH ?? 5) + 8); }
  if (stage >= 2) { o.stage = 2; o.arn = arn; o.times.filedAt = at2(uploadAfterH + 26); L.log(o, 'stage', `Application filed. Your ARN is ${arn}`, true, o.times.filedAt); o.updatedAt = o.times.filedAt; }
  if (stage >= 3) { o.stage = 3; const t = at2(uploadAfterH + 50); L.log(o, 'stage', 'The tax officer has started verification', true, t); o.updatedAt = t; }
  if (query) { o.query = { open: true, text: query, raisedAt: at2(uploadAfterH + 70) }; L.log(o, 'query', `The officer has a question for you: ${query}`, true, o.query.raisedAt); o.updatedAt = o.query.raisedAt; }
  if (stage >= 4) { o.stage = 4; o.done = true; o.gstin = gstin; o.times.issuedAt = at2(uploadAfterH + 5 * 24); L.log(o, 'stage', `GSTIN issued: ${gstin}`, true, o.times.issuedAt); o.updatedAt = o.times.issuedAt; }
  o.supportContacts = support;
  return o;
}

function run() {
  const P = (name, biz, c, st, ph) => ({ name, email: name.split(' ')[0].toLowerCase() + '@example.com', phone: ph, businessName: biz, constitution: c, state: st });
  make(P('Priya Nair', 'Nair Home Bakes', 'Proprietorship', 'Kerala', '9876500001'), 12 * D, { uploadAfterH: 6, upTo: 5, approve: true, stage: 4, arn: 'AA320912345678X', gstin: '32ABCPN1234F1Z5', support: 0 });
  make(P('Rohit Mehta', 'Mehta Logistics LLP', 'LLP', 'Gujarat', '9876500002'), 10 * D, { uploadAfterH: 30, upTo: 6, approve: true, stage: 4, arn: 'AA240912345679Y', gstin: '24AABFM5678K1Z2', support: 1 });
  make(P('Sana Qureshi', 'Qureshi Textiles', 'Partnership', 'Telangana', '9876500003'), 8 * D, { uploadAfterH: 20, upTo: 6, approve: true, stage: 4, arn: 'AA360912345680Z', gstin: '36AAEFQ9012L1Z8', support: 0 });
  make(P('Arjun Verma', 'Verma Web Studio', 'Proprietorship', 'Delhi', '9876500004'), 6 * D, { uploadAfterH: 10, upTo: 5, approve: true, stage: 3, arn: 'AA070912345681A', query: 'Please confirm the business is operated from the rented premises shown on the agreement.', support: 1 });
  make(P('Meera Iyer', 'Iyer Tutoring', 'Proprietorship', 'Tamil Nadu', '9876500005'), 4 * D, { uploadAfterH: 8, upTo: 5, approve: true, stage: 2, arn: 'AA330912345682B' });
  make(P('Karan Singh', 'Singh Auto Parts Pvt Ltd', 'Private Limited', 'Punjab', '9876500006'), 2 * D, { uploadAfterH: 9, upTo: 6, stage: 1 });
  const rej = make(P('Neha Kulkarni', 'Neha Crafts', 'Proprietorship', 'Maharashtra', '9876500007'), 3 * D, { uploadAfterH: 14, upTo: 5, stage: 1 });
  L.reviewDoc(rej, 'address', 'reject', 'The electricity bill is cut off at the bottom. Please upload the full page.');
  make(P('Vikram Joshi', 'Joshi Interiors', 'Proprietorship', 'Rajasthan', '9876500008'), 3 * H, { upTo: 0, stage: 0 });
  make(P('Anita Das', 'Das Handloom LLP', 'LLP', 'West Bengal', '9876500009'), 4 * D, { uploadAfterH: 3, upTo: 3, stage: 0 });
  L.save();
  console.log(`Seeded ${L.db().orders.length} demo orders.`);
}

if (require.main === module) { if (process.argv.includes('--reset')) L.reset(); run(); }
module.exports = { run };
