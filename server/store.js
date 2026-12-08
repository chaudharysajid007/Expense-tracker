const crypto = require('crypto');
const connect = require('./db');

const key = () => {
  const k = Buffer.from(process.env.DATA_KEY || '', 'hex');
  if (k.length !== 32) throw new Error('.env mein DATA_KEY nahi ya ghalat hai');
  return k;
};
function encrypt(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function decrypt(text) {
  const b = Buffer.from(text, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

async function load() {
  const col = (await connect()).collection('store');
  const row = await col.findOne({ _id: 'main' });
  if (row) return { v: row.v, d: decrypt(row.data) };
  return { v: 0, d: { pending: [], archive: [], salaries: [], udhaar: [], dict: { pckg: 'package' }, nextId: 1 } };
}

async function save(d, v) {
  const col = (await connect()).collection('store');
  if (v === 0) return col.insertOne({ _id: 'main', v: 1, data: encrypt(d) });
  const r = await col.updateOne({ _id: 'main', v }, { $set: { v: v + 1, data: encrypt(d) } });
  if (!r.matchedCount) throw new Error('Data badal chuka hai, page refresh karein');
}

module.exports = { load, save, encrypt, decrypt };
