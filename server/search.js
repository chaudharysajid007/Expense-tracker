const connect = require('./db');
const { load, save, decrypt } = require('./store');

// shuru ki dictionary: asal lafz -> likhne ke doosre tareeqe
const START = {
  package: 'pckg packg packge', whatsapp: 'whtsapp whatsap whtspp', phir: 'phirr phur phiir',
  ghar: 'ghr gharr', waapis: 'wapis waaapis', namaz: 'namaaz nmaz', samaan: 'saman saaman', uper: 'upar upr upper',
};
const UNITS = { k: 1e3, hazar: 1e3, hazaar: 1e3, lac: 1e5, lakh: 1e5 };
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined); // "constructor" jaisa lafz dictionary na bigaare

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

// "9 dec", "dec 9 2025", "9/12/25" -> tareekh
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
function dateOf(q) {
  const s = String(q || '').toLowerCase().trim();
  const month = (name) => MONTHS.findIndex((x) => x.startsWith(name)) + 1;
  let m, d, mo, y;
  if ((m = /^(\d{1,2})\s*([a-z]{3,})[\s,]*(\d*)$/.exec(s))) [d, mo, y] = [m[1], month(m[2]), m[3]];
  else if ((m = /^([a-z]{3,})\s*(\d{1,2})(?:[\s,]+(\d*))?$/.exec(s))) [d, mo, y] = [m[2], month(m[1]), m[3]];
  else if ((m = /^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d*))?$/.exec(s))) [d, mo, y] = [m[1], m[2], m[3]];
  else return null;
  if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12)) return null;
  const end = '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const year = y && y.length === 4 ? y : y && y.length === 2 ? '20' + y : '';
  return (date) => date.endsWith(end) && date.startsWith(year);
}

// Har din ka sirf text + lafzon ke number yaad rakhte hain (chhota). Tukre jab zaroorat ho tab bante hain.
const vocab = new Map(); // lafz -> number
const list = [];         // number -> lafz
const idOf = (w) => {
  let i = vocab.get(w);
  if (i === undefined) { i = list.length; list.push(w); vocab.set(w, i); }
  return i;
};
let cache = null, building = null, builtAt = 0;
const REFRESH = 10 * 60000; // import.js/restore.js jaise alag se chalne wale script seedha DB mein likhte hain,
// server ko khabar nahi hoti — is liye cache khud bhi itni dair mein taaza ho jata hai, restart ka intezar nahi
const changed = new Map(); // cache banne ke dauran jo din save hue
const entry = (date, n) => {
  const text = n.heading + '\n' + n.body;
  const ids = new Set();
  for (const part of chunks(text)) for (const w of part.w) ids.add(idOf(w));
  return { date, text, ids: Uint32Array.from(ids) };
};
// sirf badla hua din dobara parho, poori diary nahi
function put(date, note) {
  const i = cache.findIndex((n) => n.date === date);
  if (i >= 0) cache[i] = entry(date, note);
  else {
    cache.push(entry(date, note));
    cache.sort((a, b) => b.date.localeCompare(a.date));
  }
}
// saath-saath kitni bhi search aayein, cache ek hi dafa bane (warna RAM do guna)
function diary() {
  if (cache && Date.now() - builtAt < REFRESH) return cache;
  building ||= (async () => {
    const col = (await connect()).collection('diary');
    const rows = await col.find({ _id: { $lt: '9999-99-99' } }).sort({ _id: -1 }).limit(20000).toArray();
    const made = rows.map((r) => entry(r._id, decrypt(r.data, r._id)));
    cache = made;
    builtAt = Date.now();
    building = null;
    for (const [date, note] of changed) put(date, note);
    changed.clear();
    return cache;
  })().catch((e) => { building = null; throw e; });
  return building;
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
      const main = own(d.dict, w) || w;
      return new Set([w, main, ...Object.keys(d.dict).filter((k) => d.dict[k] === main)]);
    });
    if (!wanted.length) return res.json({ total: 0, results: [] });
    // adhoora lafz bhi chale: shuru ke harf milne chahiye
    const has = (list, set) => list.some((x) => [...set].some((w) => x.startsWith(w)));
    const onDate = dateOf(req.query.q);
    // har lafz ke liye: kaun kaun se number (lafz) is se milte hain
    const rows = await diary();
    const groups = wanted.map((set) => {
      const forms = [...set];
      const hit = new Uint8Array(list.length);
      for (let i = 0; i < list.length; i++) for (const f of forms) if (list[i].startsWith(f)) { hit[i] = 1; break; }
      return hit;
    });
    const results = [];
    for (const n of rows) {
      if (onDate && onDate(n.date)) {
        results.push({ date: n.date, type: 'diary', onDate: true, note: n, first: true });
        continue;
      }
      if (!groups.every((hit) => { for (const id of n.ids) if (hit[id]) return true; return false; })) continue;
      results.push({ date: n.date, type: 'diary', note: n });
    }
    const match = (text) => { const w = words(text); return wanted.every((s) => has(w, s)); };
    for (const u of d.udhaar) if (match([u.person, u.note, u.amount].join(' '))) results.push({ date: u.date, type: 'udhaar', person: u.person, text: u.person + ': ' + u.note + ' ' + (u.amount || '') });
    for (const e of [...d.pending, ...d.archive]) if (match([e.reason, e.channel, e.amount].join(' '))) results.push({ date: e.date, type: 'kharcha', text: e.reason + ' ' + e.channel + ' ' + e.amount });
    results.sort((a, b) => Boolean(b.onDate) - Boolean(a.onDate) || b.date.localeCompare(a.date));
    const from = Number(req.query.from) || 0;
    // text sirf unhi ka banao jo is page par dikhne hain
    const page = results.slice(from, from + 50).map((r) => {
      if (!r.note) return r;
      const parts = chunks(r.note.text);
      if (r.first) return { date: r.date, type: 'diary', onDate: true, text: parts[0] ? parts[0].t : '' };
      const best = parts.find((p) => wanted.every((s) => has(p.w, s))) || parts.find((p) => wanted.some((s) => has(p.w, s)));
      return { date: r.date, type: 'diary', text: best.t };
    });
    res.json({ total: results.length, forms: wanted.flatMap((s) => [...s]), results: page });
  });

  app.get('/api/dict', async (req, res) => res.json((await dictionary()).d.dict));

  app.post('/api/dict', async (req, res) => {
    const clean = (s) => String(s || '').trim().toLowerCase();
    const word = clean(req.body.word), same = clean(req.body.same);
    if (!/^[a-z]+$/.test(word) || !/^[a-z]+$/.test(same) || word === same) throw new Error('Do alag lafz likhein (sirf harf)');
    const { d, v } = await dictionary();
    const main = own(d.dict, same) || same;
    const old = own(d.dict, word) || word;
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
module.exports.update = (date, note) => { if (cache) put(date, note); else changed.set(date, note); };
