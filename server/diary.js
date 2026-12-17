const connect = require('./db');
const { encrypt, decrypt } = require('./store');

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const realDate = (s) => typeof s === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s) && s >= '1900-01-01' && s <= '2200-12-31' && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const notes = async () => (await connect()).collection('diary');

// Done dabaya ho, ya note 2 din purana ho, to lock
const TWO_DAYS = 2 * 864e5;
const cutoff = () => new Date(Date.now() - TWO_DAYS).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const isLocked = (date, note) => Boolean(note.done) || (date <= cutoff() && !(note.created > Date.now() - TWO_DAYS));

let fails = 0, blockedUntil = 0;
function checkPin(pin) {
  if (!process.env.NOTE_PIN) throw new Error('.env mein NOTE_PIN nahi hai');
  if (Date.now() < blockedUntil) throw new Error('5 minute baad koshish karein');
  if (pin !== process.env.NOTE_PIN) {
    if (++fails >= 5) { fails = 0; blockedUntil = Date.now() + 5 * 60000; }
    throw new Error('Code ghalat hai');
  }
  fails = 0;
}

module.exports = (app) => {
  module.exports.checkPin = checkPin;
  // lagataar kitne din likha
  app.get('/api/streak', async (req, res) => {
    const rows = await (await notes()).find({ _id: { $lt: '9999-99-99' } }, { projection: { _id: 1 } }).sort({ _id: -1 }).toArray();
    const has = new Set(rows.map((r) => r._id));
    const day = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) + 'T00:00:00Z');
    const key = () => day.toISOString().slice(0, 10);
    if (!has.has(key())) day.setUTCDate(day.getUTCDate() - 1); // aaj abhi nahi likha
    let days = 0;
    for (; has.has(key()); day.setUTCDate(day.getUTCDate() - 1)) days++;
    res.json({ days });
  });

  app.get('/api/diary', async (req, res) => {
    const before = isDate(req.query.before) ? req.query.before : '9999-99-99';
    const rows = await (await notes()).find({ _id: { $lt: before } }).sort({ _id: -1 }).limit(30).toArray();
    res.json(rows.map((r) => {
      const n = decrypt(r.data, r._id);
      return { date: r._id, locked: isLocked(r._id, n), preview: n.heading || n.body.slice(0, 90), flag: Boolean(r.flag) };
    }));
  });

  // phone mein rakhne ke liye pichle kuch din ka poora text
  app.get('/api/diary-recent', async (req, res) => {
    const days = Math.min(120, Math.max(1, Number(req.query.days) || 60));
    const from = new Date(Date.now() - days * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    const rows = await (await notes()).find({ _id: { $gte: from } }).sort({ _id: -1 }).toArray();
    res.json(rows.map((r) => {
      const n = decrypt(r.data, r._id);
      return { date: r._id, v: r.v, heading: n.heading, body: n.body, done: Boolean(n.done), locked: isLocked(r._id, n), flag: Boolean(r.flag) };
    }));
  });

  app.get('/api/diary/:date', async (req, res) => {
    const row = await (await notes()).findOne({ _id: req.params.date });
    if (!row) return res.json({ v: 0, heading: '', body: '', locked: false, flag: false });
    const n = decrypt(row.data, row._id);
    res.json({ v: row.v, ...n, locked: isLocked(row._id, n), flag: Boolean(row.flag) });
  });

  app.post('/api/unlock', (req, res) => {
    checkPin(req.body.pin);
    res.json({ ok: true });
  });

  // adhoori mark: sirf nishan, note ka text ya v nahi chhoota, is liye code nahi chahiye
  app.post('/api/diary-flag/:date', async (req, res) => {
    const { date } = req.params;
    if (!realDate(date)) throw new Error('Tareekh ghalat');
    if (typeof req.body.flag !== 'boolean') throw new Error('Mark ghalat hai');
    const r = await (await notes()).updateOne({ _id: date }, req.body.flag ? { $set: { flag: true } } : { $unset: { flag: '' } });
    if (!r.matchedCount) throw new Error('Yeh din abhi save nahi hua, pehle kuch likho');
    res.json({ flag: req.body.flag });
  });

  app.post('/api/diary/:date', async (req, res) => {
    const { date } = req.params;
    const { heading, body, v, pin, done } = req.body;
    if (typeof heading !== 'string' || typeof body !== 'string') throw new Error('Note ghalat hai');
    if (!realDate(date)) throw new Error('Tareekh ghalat');
    const col = await notes();
    const old = await col.findOne({ _id: date });
    if ((old ? old.v : 0) !== v) throw new Error('Yeh note kahin aur badla gaya hai, dobara kholein');
    const before = old ? decrypt(old.data, date) : null;
    if (before && isLocked(date, before)) checkPin(pin);
    const data = encrypt({
      heading: String(heading), body: String(body),
      done: Boolean(done || (before && before.done)),
      created: before ? before.created || 0 : Date.now(),
    }, date);
    if (!old) {
      try { await col.insertOne({ _id: date, v: 1, data }); }
      catch (e) { if (e.code === 11000) throw new Error('Yeh note kahin aur badla gaya hai, dobara kholein'); throw e; }
    }
    else {
      const change = { $set: { v: v + 1, data } };
      if (done === true) change.$unset = { flag: '' }; // Done dabane par adhoori nishan hat jaye
      const r = await col.updateOne({ _id: date, v }, change);
      if (!r.matchedCount) throw new Error('Dobara koshish karein');
    }
    require('./search').update(date, { heading: String(heading), body: String(body) });
    res.json({ v: v + 1 });
  });
};
