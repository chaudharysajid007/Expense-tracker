const path = require('path');
const express = require('express');
const { parseExpense, parseUdhaar, CHANNELS } = require('./parser');
const { load, save } = require('./store');

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const sum = (list) => list.reduce((t, e) => t + e.amount, 0);
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
const validAmount = (n) => Number.isInteger(n) && n > 0;

const app = express();
app.use(express.json());
require('./auth')(app);

app.get('/api/state', async (req, res) => {
  const { d, v } = await load();
  const people = {};
  d.udhaar.forEach((u) => { people[u.person] = (people[u.person] || 0) + u.sign * u.amount; });
  res.json({
    v,
    pending: d.pending,
    pendingTotal: sum(d.pending),
    people: Object.entries(people).map(([name, balance]) => ({ name, balance })),
  });
});

app.post('/api/parse', async (req, res) => {
  const { d } = await load();
  const fn = req.body.kind === 'udhaar' ? parseUdhaar : parseExpense;
  const p = fn(String(req.body.line || ''), d.dict);
  check(p, 'Rakam nahi mili');
  res.json(p);
});

app.post('/api/expenses', async (req, res) => {
  const { amount, channel = '', reason = '' } = req.body;
  const name = String(channel).trim();
  const bank = name ? CHANNELS[name.toLowerCase()] : '';
  check(validAmount(amount), 'Rakam theek nahi');
  check(bank !== undefined, 'Bank: mb, ep, jc, hbl, askari ya khali. Cash yahan nahi aata.');
  const { d, v } = await load();
  d.pending.push({ id: d.nextId++, date: today(), amount, channel: bank, reason: String(reason) });
  await save(d, v);
  res.json({ ok: true });
});

app.post('/api/expenses/delete', async (req, res) => {
  const { d, v } = await load();
  d.pending = d.pending.filter((e) => e.id !== req.body.id);
  await save(d, v);
  res.json({ ok: true });
});

// ids = jis tarteeb mein lines chuni gayin
app.post('/api/salary', async (req, res) => {
  const { salary, ids } = req.body;
  check(validAmount(salary), 'Salary theek nahi');
  check(Array.isArray(ids) && ids.length, 'Koi line nahi chuni');
  const { d, v } = await load();
  check(req.body.v === v, 'Data badal chuka hai, page refresh karein');
  let left = salary;
  for (const id of ids) {
    const e = d.pending.find((x) => x.id === id);
    if (!e || !left) continue;
    const cut = Math.min(left, e.amount);
    left -= cut;
    e.amount -= cut;
    d.archive.push({ ...e, amount: cut, settledOn: today() });
  }
  d.pending = d.pending.filter((e) => e.amount > 0);
  d.salaries.push({ date: today(), salary, saved: left });
  await save(d, v);
  res.json({ saved: left });
});

app.post('/api/udhaar', async (req, res) => {
  const { person, amount, sign, note } = req.body;
  check(person, 'Naam nahi mila');
  check(validAmount(amount), 'Rakam theek nahi');
  const { d, v } = await load();
  d.udhaar.push({ id: d.nextId++, date: today(), person: String(person).toLowerCase(), amount, sign: sign < 0 ? -1 : 1, note: note || '' });
  await save(d, v);
  res.json({ ok: true });
});

app.get('/api/udhaar/:person', async (req, res) => {
  const { d } = await load();
  res.json(d.udhaar.filter((u) => u.person === req.params.person.toLowerCase()));
});

app.use(express.static(path.join(__dirname, '..', 'client')));
app.use((err, req, res, next) => res.status(400).json({ error: err.message }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('Server chal gaya, port', PORT));
