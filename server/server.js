const fs = require('fs');
const path = require('path');
const express = require('express');
const { parseExpense, parseUdhaar } = require('./parser');

const FILE = path.join(__dirname, 'data.json');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

function load() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch (e) { return { pending: [], archive: [], udhaar: [], dict: { pckg: 'package' }, nextId: 1 }; }
}
function save(d) {
  if (fs.existsSync(FILE)) fs.copyFileSync(FILE, FILE + '.bak');
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(d, null, 2));
  fs.renameSync(FILE + '.tmp', FILE);
}
const sum = (list) => list.reduce((t, e) => t + e.amount, 0);

const app = express();
app.use(express.json());
require('./auth')(app);

const wrap = (fn) => (req, res) => {
  try { fn(req, res); } catch (e) { res.status(400).json({ error: e.message }); }
};

app.get('/api/state', wrap((req, res) => {
  const d = load();
  const people = {};
  d.udhaar.forEach((u) => { people[u.person] = (people[u.person] || 0) + u.sign * u.amount; });
  res.json({
    pending: d.pending,
    pendingTotal: sum(d.pending),
    people: Object.entries(people).map(([name, balance]) => ({ name, balance })),
  });
}));

app.post('/api/parse', wrap((req, res) => {
  const d = load();
  const fn = req.body.kind === 'udhaar' ? parseUdhaar : parseExpense;
  const p = fn(String(req.body.line || ''), d.dict);
  if (!p) throw new Error('Rakam nahi mili');
  res.json(p);
}));

app.post('/api/expenses', wrap((req, res) => {
  const { amount, channel, reason } = req.body;
  if (!(amount > 0)) throw new Error('Rakam theek nahi');
  if (!channel) throw new Error('Channel likho (mb, ep, jc, hbl, askari). Cash yahan nahi aata.');
  const d = load();
  d.pending.push({ id: d.nextId++, date: today(), amount, channel, reason: reason || '' });
  save(d);
  res.json({ ok: true });
}));

app.post('/api/salary', wrap((req, res) => {
  const salary = Number(req.body.salary);
  if (!(salary > 0)) throw new Error('Salary theek nahi');
  const d = load();
  const order = [...d.pending].sort((a, b) => a.id - b.id);
  let run = 0;
  const take = [];
  for (const e of order) {
    if (run + e.amount > salary) break;
    run += e.amount;
    take.push(e);
  }
  const plan = {
    salary,
    settledCount: take.length,
    settledTotal: run,
    left: salary - run,
    stillPending: sum(d.pending) - run,
  };
  if (req.body.confirm) {
    const ids = new Set(take.map((e) => e.id));
    const month = today().slice(0, 7);
    take.forEach((e) => d.archive.push({ ...e, month, settledOn: today() }));
    d.pending = d.pending.filter((e) => !ids.has(e.id));
    save(d);
  }
  res.json(plan);
}));

app.post('/api/udhaar', wrap((req, res) => {
  const { person, amount, sign, note } = req.body;
  if (!person) throw new Error('Naam nahi mila');
  if (!(amount > 0)) throw new Error('Rakam theek nahi');
  const d = load();
  d.udhaar.push({ id: d.nextId++, date: today(), person: person.toLowerCase(), amount, sign: sign < 0 ? -1 : 1, note: note || '' });
  save(d);
  res.json({ ok: true });
}));

app.get('/api/udhaar/:person', wrap((req, res) => {
  const d = load();
  res.json(d.udhaar.filter((u) => u.person === req.params.person.toLowerCase()));
}));

app.use(express.static(path.join(__dirname, '..', 'client')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('Server chal gaya, port', PORT));