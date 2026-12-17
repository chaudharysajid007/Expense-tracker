const connect = require('./db');
const { load, decrypt } = require('./store');

module.exports = (app) => {
  // month = 2026-12 ho to us mahine ki diary, khali ho to poori
  app.get('/api/backup', async (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : '';
    const range = month ? { $gte: month, $lt: month + '-99' } : { $gte: '0', $lt: '9999-99-99' };
    const rows = await (await connect()).collection('diary').find({ _id: range }).sort({ _id: 1 }).toArray();
    const { d } = await load();
    res.json({ diary: rows.map((r) => ({ date: r._id, ...decrypt(r.data, r._id), ...(r.flag ? { flag: true } : {}) })), money: d });
  });
};
