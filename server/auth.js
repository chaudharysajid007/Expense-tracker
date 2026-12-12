const crypto = require('crypto');
const { promisify } = require('util');
const connect = require('./db');

const scrypt = promisify(crypto.scrypt);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const DUMMY_SALT = crypto.randomBytes(16).toString('hex'); // email na mile tab bhi scrypt chale, taake waqt se pata na chale email hai ya nahi
const DAYS = 30;
let dbp, total = 0, hour = 0;
const tries = new Map(); // ip -> ghalat koshishein
const getDb = () => (dbp ||= connect().catch((e) => { dbp = null; throw e; }));

const devKey = (req) => /(?:^|; ?)dk=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
const token = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
const cookie = (req, value, age) => `sid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}` +
  (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');

const devCookie = (req, value) => cookie(req, value, 365 * 86400).replace('sid=', 'dk=');

module.exports = (app) => {
  app.post('/api/login', async (req, res) => {
    const ip = req.ip; // Koyeb ke peeche: trust proxy=1, is liye spoof kiya X-Forwarded-For nahi chalta
    if (Date.now() - hour > 3600000) { hour = Date.now(); total = 0; tries.clear(); }
    const t0 = tries.get(ip) || { n: 0, until: 0 };
    // poori site ki ek-sath limit bari rakhi hai (sirf server-abuse rokne ko) — chhoti rakhne se
    // bohot saari alag IPs se mil kar asal malik hi lock ho sakta tha (per-IP wala neeche wala check asli rok hai)
    // jis phone/browser se pehle login ho chuka hai (dk cookie), us par poori-site wali limit nahi lagti, taake koi bahar se bhar-maar kar maalik ko lock na kar sake
    const dk = devKey(req);
    const known = Boolean(dk) && Boolean(await (await getDb()).collection('sessions').findOne({ _id: 'dk:' + sha(dk) }));
    if (Date.now() < t0.until || (!known && ++total > 2000)) return res.status(429).json({ error: 'Thori der baad koshish karein' });
    if (++t0.n >= 5) { t0.until = Date.now() + 15 * 60000; t0.n = 0; }
    tries.set(ip, t0);
    const { email = '', password = '' } = req.body || {};
    const db = await getDb();
    const user = await db.collection('users').findOne({ _id: String(email).trim().toLowerCase() });
    const hash = await scrypt(String(password), user ? user.salt : DUMMY_SALT, 64); // email ghalat ho tab bhi itna hi waqt lage
    const ok = Boolean(user) && crypto.timingSafeEqual(hash, Buffer.from(user.hash, 'hex'));
    if (!ok) return res.status(401).json({ error: 'Email ya password ghalat' });
    tries.delete(ip); total = 0;
    const t = crypto.randomBytes(32).toString('hex');
    await db.collection('sessions').insertOne({ _id: sha(t), expires: new Date(Date.now() + DAYS * 864e5) });
    const cookies = [cookie(req, t, DAYS * 86400)];
    if (!known) {
      const k = crypto.randomBytes(32).toString('hex');
      await db.collection('sessions').insertOne({ _id: 'dk:' + sha(k), expires: new Date(Date.now() + 365 * 864e5) });
      cookies.push(devCookie(req, k));
    }
    res.set('Set-Cookie', cookies).json({ ok: true });
  });

  // is ke baad har /api route par login lazmi
  app.use('/api', async (req, res, next) => {
    const t = token(req);
    const s = t && await (await getDb()).collection('sessions').findOne({ _id: sha(t) });
    if (!s || s.expires < new Date()) return res.status(401).json({ error: 'Login karein' });
    next();
  });

  app.post('/api/logout-all', async (req, res) => {
    await (await getDb()).collection('sessions').deleteMany({});
    res.set('Set-Cookie', cookie(req, '', 0)).json({ ok: true });
  });

  app.post('/api/logout', async (req, res) => {
    await (await getDb()).collection('sessions').deleteOne({ _id: sha(token(req)) });
    res.set('Set-Cookie', cookie(req, '', 0)).json({ ok: true });
  });
};
