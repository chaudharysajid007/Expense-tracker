const connect = require('./db');
const LIMIT = 512 * 1024 * 1024; // Atlas free cluster

module.exports = (app) => {
  app.get('/api/storage', async (req, res) => {
    const db = await connect();
    let used;
    try {
      used = Number((await db.admin().command({ atlasSize: 1 })).atlasSize); // poora cluster
    } catch {}
    if (!Number.isFinite(used)) {
      const s = await db.stats(); // sirf is app ka database
      used = s.dataSize + s.indexSize;
    }
    res.json({ used, limit: LIMIT });
  });
};
