const path = require('path');
const express = require('express');
const { parseExpense, CHANNELS } = require('./parser');
const { load, save } = require('./store');

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
const validAmount = (n) => Number.isInteger(n) && n > 0;
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const app = express();
app.use(express.json());
require('./auth')(app);
require('./diary')(app);
require('./search')(app);
require('./backup')(app);

// jama salary = saari salary - ab tak jo kaata
const sum = (list, key) => list.reduce((t, e) => t + e[key], 0);
const walletOf = (d) => sum(d.salaries, 'salary') - sum(d.archive, 'amount');

app.get('/api/state', async (req, res) => {
  const { d, v } = await load();
  res.json({ v, pending: d.pending, udhaar: d.udhaar, wallet: walletOf(d), lastSalary: d.salaries.at(-1) });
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
  const { id, amount, channel = '', reason = '', date } = req.body;
  if (id) require('./diary').checkPin(req.body.pin); // purani line badalna = code
  const name = String(channel).trim();
  const bank = name ? CHANNELS[name.toLowerCase()] : '';
  check(validAmount(amount), 'Rakam theek nahi');
  check(bank !== undefined, 'Bank: mb, ep, jc, hbl, askari ya khali. Cash yahan nahi aata.');
  const { d, v } = await load();
  upsert(d, d.pending, id, { date: validDate(date) ? date : id ? '' : today(), amount, channel: bank, reason: String(reason) });
  await save(d, v);
  res.json({ ok: true });
});

// sign: 1 jama, -1 minus, 0 sirf note
app.post('/api/udhaar', async (req, res) => {
  const { id, person, sign, note = '', date } = req.body;
  const name = String(person || '').trim().toLowerCase();
  const amount = sign === 0 ? 0 : req.body.amount;
  check(name, 'Naam nahi mila');
  if (!id && note === 'Total haath se set kiya') require('./diary').checkPin(req.body.pin);
  check([1, -1, 0].includes(sign), 'Qism ghalat');
  check(sign === 0 ? String(note).trim() : validAmount(amount), sign === 0 ? 'Note likhein' : 'Rakam theek nahi');
  const { d, v } = await load();
  upsert(d, d.udhaar, id, { date: validDate(date) ? date : today(), person: name, amount, sign, note: String(note) });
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
  d.archive.push({ ...e, amount: cut, settledOn: today() });
  d.pending = d.pending.filter((x) => x.amount > 0);
  await save(d, v);
  res.json({ ok: true });
});

app.use(express.static(path.join(__dirname, '..', 'client')));
app.use((err, req, res, next) => res.status(400).json({ error: err.message }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('Server chal gaya, port', PORT));
