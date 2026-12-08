const connect = require('./db');
const { encrypt, decrypt } = require('./store');

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const notes = async () => (await connect()).collection('diary');

// har din ek document: _id = tareekh, andar sab kuch encrypted
module.exports = (app) => {
  app.get('/api/diary', async (req, res) => {
    const before = isDate(req.query.before) ? req.query.before : '9999-99-99';
    const rows = await (await notes()).find({ _id: { $lt: before } }).sort({ _id: -1 }).limit(30).toArray();
    res.json(rows.map((r) => {
      const n = decrypt(r.data);
      return { date: r._id, preview: (n.heading || n.body).slice(0, 90) };
    }));
  });

  app.get('/api/diary/:date', async (req, res) => {
    const row = await (await notes()).findOne({ _id: req.params.date });
    res.json(row ? { v: row.v, ...decrypt(row.data) } : { v: 0, heading: '', body: '' });
  });

  app.post('/api/diary/:date', async (req, res) => {
    const { date } = req.params;
    const { heading = '', body = '', v } = req.body;
    if (!isDate(date)) throw new Error('Tareekh ghalat');
    const col = await notes();
    const old = await col.findOne({ _id: date });
    if ((old ? old.v : 0) !== v) throw new Error('Yeh note kahin aur badla gaya hai, dobara kholein');
    const data = encrypt({ heading: String(heading), body: String(body) });
    if (!old) await col.insertOne({ _id: date, v: 1, data });
    else {
      const r = await col.updateOne({ _id: date, v }, { $set: { v: v + 1, data } });
      if (!r.matchedCount) throw new Error('Dobara koshish karein');
    }
    require('./search').clear();
    res.json({ v: v + 1 });
  });
};
