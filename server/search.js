const connect = require('./db');
const { load, save, decrypt } = require('./store');

// shuru ki dictionary: asal lafz -> likhne ke doosre tareeqe
const START = {
  package: 'pckg packg packge', whatsapp: 'whtsapp whatsap whtspp', phir: 'phirr phur phiir',
  ghar: 'ghr gharr', waapis: 'wapis waaapis', namaz: 'namaaz nmaz', samaan: 'saman saaman', uper: 'upar upr upper',
};
const UNITS = { k: 1e3, hazar: 1e3, hazaar: 1e3, lac: 1e5, lakh: 1e5 };

// 10k, 10krs, 10,000rs, 10 hazar -> "10000"
function words(text) {
  const t = String(text).toLowerCase()
    .replace(/(\d),(?=\d{2})/g, '$1')
    .replace(/(\d+(?:\.\d+)?)(?:k|\s*(hazaar|hazar|lakh|lac))(?=rs\b|\b)/g, (m, n, u) => ' ' + Math.round(n * UNITS[u || 'k']) + ' ')
    .replace(/(\d)\s*(?:rs|rupees|rupay)\b/g, '$1 ');
  return t.match(/[a-z]+|\d+/g) || [];
}

// lambi kahani ko chote tukron mein
function chunks(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const w = line.split(/\s+/).filter(Boolean);
    for (let i = 0; i < w.length; i += 25) out.push(w.slice(i, i + 30).join(' '));
  }
  return out.map((t) => ({ t, w: words(t) }));
}

let cache = null;
async function diary() {
  if (!cache) {
    const col = (await connect()).collection('diary');
    const rows = await col.find({ _id: { $lt: '9999-99-99' } }).sort({ _id: -1 }).limit(20000).toArray();
    cache = rows.map((r) => {
      const n = decrypt(r.data);
      const parts = chunks(n.heading + '\n' + n.body);
      return { date: r._id, parts, all: new Set(parts.flatMap((p) => p.w)) };
    });
  }
  return cache;
}

async function dictionary() {
  const { d, v } = await load();
  if (!d.dictReady) {
    for (const [main, list] of Object.entries(START)) for (const w of list.split(' ')) d.dict[w] ||= main;
    d.dictReady = true;
    await save(d, v);
    return dictionary();
  }
  return { d, v };
}

module.exports = (app) => {
  app.get('/api/search', async (req, res) => {
    const { d } = await dictionary();
    // har lafz ke saare roop
    const wanted = words(req.query.q).map((w) => {
      const main = d.dict[w] || w;
      return new Set([w, main, ...Object.keys(d.dict).filter((k) => d.dict[k] === main)]);
    });
    if (!wanted.length) return res.json({ total: 0, results: [] });
    const has = (list, set) => list.some((x) => set.has(x));
    const results = [];
    for (const n of await diary()) {
      if (!wanted.every((set) => [...set].some((x) => n.all.has(x)))) continue;
      const best = n.parts.find((p) => wanted.every((s) => has(p.w, s))) || n.parts.find((p) => wanted.some((s) => has(p.w, s)));
      results.push({ date: n.date, type: 'diary', text: best.t });
    }
    const match = (text) => { const w = words(text); return wanted.every((s) => has(w, s)); };
    for (const u of d.udhaar) if (match([u.person, u.note, u.amount].join(' '))) results.push({ date: u.date, type: 'udhaar', person: u.person, text: u.person + ': ' + u.note + ' ' + (u.amount || '') });
    for (const e of [...d.pending, ...d.archive]) if (match([e.reason, e.channel, e.amount].join(' '))) results.push({ date: e.date, type: 'kharcha', text: e.reason + ' ' + e.channel + ' ' + e.amount });
    results.sort((a, b) => b.date.localeCompare(a.date));
    const from = Number(req.query.from) || 0;
    res.json({ total: results.length, forms: wanted.flatMap((s) => [...s]), results: results.slice(from, from + 50) });
  });

  app.get('/api/dict', async (req, res) => res.json((await dictionary()).d.dict));

  app.post('/api/dict', async (req, res) => {
    const clean = (s) => String(s || '').trim().toLowerCase();
    const word = clean(req.body.word), same = clean(req.body.same);
    if (!/^[a-z]+$/.test(word) || !/^[a-z]+$/.test(same) || word === same) throw new Error('Do alag lafz likhein (sirf harf)');
    const { d, v } = await dictionary();
    const main = d.dict[same] || same;
    const old = d.dict[word] || word;
    for (const k of Object.keys(d.dict)) if (d.dict[k] === old) d.dict[k] = main;
    if (old !== main) d.dict[old] = main;
    if (word !== main) d.dict[word] = main;
    delete d.dict[main];
    await save(d, v);
    res.json({ ok: true });
  });

  app.post('/api/dict/remove', async (req, res) => {
    const { d, v } = await dictionary();
    delete d.dict[req.body.word];
    await save(d, v);
    res.json({ ok: true });
  });
};
module.exports.clear = () => { cache = null; };
