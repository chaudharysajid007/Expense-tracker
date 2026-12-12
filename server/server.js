const path = require('path');
const fs = require('fs');
const express = require('express');
const { parseExpense, expandReason, CHANNELS } = require('./parser');
const { load, save } = require('./store');

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
const validAmount = (n) => Number.isInteger(n) && n > 0 && n <= 1e10;
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

const text = (v, max, msg) => check(v === undefined || (typeof v === 'string' && v.length <= max), msg);
const whole = (v) => v == null || Number.isInteger(v);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Koyeb ke peeche ek hi load balancer hai
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '1mb' }));
require('./auth')(app);
require('./diary')(app);
require('./fp')(app);
require('./search')(app);
require('./backup')(app);
require('./storage')(app);

// jama salary = saari salary - ab tak jo kaata
const sum = (list, key) => list.reduce((t, e) => t + e[key], 0);
const walletOf = (d) => sum(d.salaries, 'salary') - sum(d.archive, 'amount');

app.get('/api/state', async (req, res) => {
  const { d, v } = await load();
  res.json({ v, pending: d.pending, udhaar: d.udhaar, wallet: walletOf(d), lastSalary: d.salaries.at(-1), canUndo: Boolean(d.lastAuto) });
});

app.post('/api/parse', async (req, res) => {
  const { d } = await load();
  const p = parseExpense(String(req.body.line || ''), d.dict);
  check(p, 'Rakam nahi mili');
  res.json(p);
});

// id ho to edit, warna nayi entry
function upsert(d, list, id, entry) {
  if (!id) return list.push({ id: d.nextId++, ...entry });
  const old = list.find((e) => e.id === id);
  check(old, 'Entry nahi mili');
  Object.assign(old, entry);
}

app.post('/api/expenses', async (req, res) => {
  const { id, amount, channel = '', reason = '', date, uid } = req.body;
  check(whole(id), 'Entry ghalat');
  text(channel, 100, 'Bank ka naam ghalat');
  text(reason, 1000, 'Wajah ghalat');
  text(date, 10, 'Tareekh ghalat');
  text(uid, 64, 'Entry ghalat');
  if (id) require('./diary').checkPin(req.body.pin); // purani line badalna = code
  const name = String(channel).trim();
  const bank = Object.hasOwn(CHANNELS, name.toLowerCase()) ? CHANNELS[name.toLowerCase()] : name.slice(0, 30);
  check(validAmount(amount), 'Rakam theek nahi');
  const { d, v } = await load();
  if (uid && [...d.pending, ...d.archive].some((e) => e.uid === uid)) return res.json({ ok: true });
  upsert(d, d.pending, id, { ...(validDate(date) ? { date } : !id && { date: today() }), amount, channel: bank, reason: req.body.expand ? expandReason(reason, d.dict) : String(reason), ...(uid && { uid }) });
  await save(d, v);
  res.json({ ok: true });
});

// sign: 1 jama, -1 minus, 0 sirf note
app.post('/api/udhaar', async (req, res) => {
  const { id, person, sign, note = '', date, uid } = req.body;
  check(whole(id), 'Entry ghalat');
  text(person, 100, 'Naam ghalat');
  text(note, 2000, 'Note ghalat');
  text(date, 10, 'Tareekh ghalat');
  text(uid, 64, 'Entry ghalat');
  const name = String(person || '').trim().toLowerCase();
  const amount = sign === 0 ? 0 : req.body.amount;
  check(name, 'Naam nahi mila');
  if (id) require('./diary').checkPin(req.body.pin); // purani entry badalna = code
  if (!id && note === 'Total haath se set kiya') require('./diary').checkPin(req.body.pin);
  check([1, -1, 0].includes(sign), 'Qism ghalat');
  check(sign === 0 ? String(note).trim() : validAmount(amount), sign === 0 ? 'Note likhein' : 'Rakam theek nahi');
  const { d, v } = await load();
  if (uid && d.udhaar.some((e) => e.uid === uid)) return res.json({ ok: true });
  upsert(d, d.udhaar, id, { ...(validDate(date) ? { date } : !id && { date: today() }), person: name, amount, sign, note: String(note), ...(uid && { uid }) });
  await save(d, v);
  res.json({ ok: true });
});

for (const [url, key] of [['/api/expenses/delete', 'pending'], ['/api/udhaar/delete', 'udhaar']]) {
  app.post(url, async (req, res) => {
    const { d, v } = await load();
    require('./diary').checkPin(req.body.pin); // kharcha aur udhaar dono
    d[key] = d[key].filter((e) => e.id !== req.body.id);
    await save(d, v);
    res.json({ ok: true });
  });
}

// banda: hisaab clear (history rahe) ya poora delete. Dono code se
app.post('/api/udhaar/clear', async (req, res) => {
  require('./diary').checkPin(req.body.pin);
  const { d, v } = await load();
  const total = d.udhaar.filter((u) => u.person === req.body.person).reduce((t, u) => t + u.sign * u.amount, 0);
  check(total, 'Hisaab pehle hi clear hai');
  d.udhaar.push({ id: d.nextId++, date: today(), person: req.body.person, amount: Math.abs(total), sign: -Math.sign(total), note: 'Hisaab clear' });
  await save(d, v);
  res.json({ ok: true });
});

app.post('/api/udhaar/remove-person', async (req, res) => {
  require('./diary').checkPin(req.body.pin);
  const { d, v } = await load();
  d.udhaar = d.udhaar.filter((u) => u.person !== req.body.person);
  await save(d, v);
  res.json({ ok: true });
});

app.post('/api/salary', async (req, res) => {
  const { salary } = req.body;
  check(validAmount(salary), 'Salary theek nahi');
  const { d, v } = await load();
  d.salaries.push({ date: today(), salary });
  await save(d, v);
  res.json({ ok: true });
});

app.post('/api/salary/undo', async (req, res) => {
  const { d, v } = await load();
  check(d.salaries.length, 'Koi salary nahi');
  d.salaries.pop();
  check(walletOf(d) >= 0, 'Is salary se kharcha kat chuka hai');
  await save(d, v);
  res.json({ ok: true });
});

// ek line ko jama salary se kaato
app.post('/api/pay', async (req, res) => {
  const { d, v } = await load();
  check(req.body.v === v, 'Data badal chuka hai, page refresh karein');
  const e = d.pending.find((x) => x.id === req.body.id);
  check(e, 'Line nahi mili');
  const cut = Math.min(walletOf(d), e.amount);
  check(cut > 0, 'Jama salary 0 hai');
  e.amount -= cut;
  const batch = d.nextId++;
  d.archive.push({ ...e, amount: cut, settledOn: today(), auto: batch, at: d.pending.indexOf(e) });
  d.lastAuto = batch;
  d.pending = d.pending.filter((x) => x.amount > 0);
  await save(d, v);
  res.json({ ok: true });
});

// neeche (naye) se jitni salary hai utne kharche kaato
app.post('/api/pay/auto', async (req, res) => {
  require('./diary').checkPin(req.body.pin);
  const { d, v } = await load();
  check(req.body.v === v, 'Data badal chuka hai, page refresh karein');
  let wallet = walletOf(d);
  check(wallet > 0 && d.pending.length, 'Kaatne ko kuch nahi');
  const batch = d.nextId++;
  for (let i = d.pending.length - 1; i >= 0 && wallet > 0; i--) {
    const e = d.pending[i];
    const cut = Math.min(wallet, e.amount);
    wallet -= cut;
    e.amount -= cut;
    d.archive.push({ ...e, amount: cut, settledOn: today(), auto: batch });
  }
  d.pending = d.pending.filter((e) => e.amount > 0);
  d.lastAuto = batch;
  await save(d, v);
  res.json({ ok: true });
});

// aakhri auto katoti ulta do
app.post('/api/pay/auto/undo', async (req, res) => {
  require('./diary').checkPin(req.body.pin);
  const { d, v } = await load();
  const batch = d.lastAuto;
  check(batch, 'Wapas lene ko kuch nahi');
  const old = d.pending.filter((e) => e.id < batch);
  const added = d.pending.filter((e) => e.id > batch); // katoti ke baad aaye
  for (const { amount, settledOn, auto, at, ...entry } of d.archive.filter((a) => a.auto === batch).reverse()) {
    const line = old.find((e) => e.id === entry.id);
    if (line) line.amount += amount;
    else old.splice(at ?? old.length, 0, { ...entry, amount }); // apni purani jagah
  }
  d.pending = [...old, ...added];
  d.archive = d.archive.filter((a) => a.auto !== batch);
  delete d.lastAuto;
  await save(d, v);
  res.json({ ok: true });
});

// har deploy (server restart) pe naya build-id, taake browser purana service-worker/cache khud chor de
const BUILD = String(Date.now());
app.get('/sw.js', (req, res) => {
  const sw = fs.readFileSync(path.join(__dirname, '..', 'client', 'sw.js'), 'utf8').replace('__BUILD__', BUILD);
  res.set('Cache-Control', 'no-cache').type('application/javascript').send(sw);
});
app.use(express.static(path.join(__dirname, '..', 'client')));
// database tak net na pahunche to 503, taake app samjhe "net nahi"
const noNet = (e) => /^Mongo(?!Server)|MongoServerSelection/.test(e.name) || /ENOTFOUND|ETIMEOUT|EAI_AGAIN|ECONN|ENETUNREACH/.test(e.code);
app.use((err, req, res, next) => res.status(noNet(err) ? 503 : 400).json({ error: err.type === 'entity.too.large' ? 'Yeh bahut bara hai (1 MB se zyada)' : err.message }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('Server chal gaya, port', PORT));
