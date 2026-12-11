const crypto = require('crypto');
const connect = require('./db');

const key = () => {
  const k = Buffer.from(process.env.DATA_KEY || '', 'hex');
  if (k.length !== 32) throw new Error('.env mein DATA_KEY nahi ya ghalat hai');
  return k;
};
// aad diya ho (jaise note ki date) to woh ciphertext ke sath "bind" ho jata hai —
// koi ek din ka encrypted data uthaa kar doosre din ki jagah na rakh sake
function encrypt(obj, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  if (aad != null) c.setAAD(Buffer.from(String(aad)));
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function decrypt(text, aad) {
  const b = Buffer.from(text, 'base64');
  const once = (useAad) => {
    const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
    if (useAad && aad != null) d.setAAD(Buffer.from(String(aad)));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
  };
  try { return once(true); }
  catch (e) { if (aad == null) throw e; return once(false); } // purana note jo AAD ke baghair bana tha
}

async function load() {
  const col = (await connect()).collection('store');
  const row = await col.findOne({ _id: 'main' });
  if (row) return { v: row.v, d: decrypt(row.data) };
  return { v: 0, d: { pending: [], archive: [], salaries: [], udhaar: [], dict: { pckg: 'package' }, nextId: 1 } };
}

async function save(d, v) {
  const col = (await connect()).collection('store');
  if (v === 0) {
    try { return await col.insertOne({ _id: 'main', v: 1, data: encrypt(d) }); }
    catch (e) { if (e.code === 11000) throw new Error('Data badal chuka hai, page refresh karein'); throw e; }
  }
  const r = await col.updateOne({ _id: 'main', v }, { $set: { v: v + 1, data: encrypt(d) } });
  if (!r.matchedCount) throw new Error('Data badal chuka hai, page refresh karein');
}

module.exports = { load, save, encrypt, decrypt };
