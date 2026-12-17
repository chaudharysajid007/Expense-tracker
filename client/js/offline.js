// net na ho to likha phone mein rehta hai, net aate hi database mein
let offline = false;
const draftOf = (date) => { try { return JSON.parse(localStorage.getItem('draft-' + date)); } catch { return null; } };
// phone ki jagah bhar jaye to purani copies (jo sirf nakal hain) hata kar jagah banao
const keep = (key, value) => {
  const text = JSON.stringify(value);
  for (;;) {
    try { return localStorage.setItem(key, text); } catch (e) {
      const old = key.startsWith('note-') ? null : Object.keys(localStorage).filter((k) => k.startsWith('note-')).sort()[0];
      if (!old) throw e;
      localStorage.removeItem(old);
    }
  }
};
const pending = () => Object.keys(localStorage).filter((k) => k.startsWith('draft-')).map((k) => k.slice(6))
  .filter((d) => draftOf(d)?.v !== undefined).sort().reverse();
const text = (n) => n.heading + '\u0000' + n.body;
// pichle 60 din ki copy phone mein, taake net ke baghair parho aur likho
const KEEP_DAYS = 60;
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
function remember(date, n) {
  const from = daysAgo(KEEP_DAYS);
  for (const k of Object.keys(localStorage)) if (k.startsWith('note-') && k.slice(5) < from) localStorage.removeItem(k);
  if (date >= from) { try { keep('note-' + date, { heading: n.heading, body: n.body, v: n.v, done: n.done, locked: n.locked ?? (n.done ? true : copyOf(date)?.locked), flag: n.flag !== undefined ? n.flag : copyOf(date)?.flag }); } catch {} }
}

// net ho to peeche se saari 60 din ki copy utaaro (server hi asli malik hai)
let lastFetch = 0;
async function fetchRecent(force) {
  if (offline || !navigator.onLine || document.querySelector('.login')) return;
  if (!force && Date.now() - lastFetch < 10 * 60000) return;
  lastFetch = Date.now();
  try {
    const rows = await api('/api/diary-recent?days=' + KEEP_DAYS);
    const from = daysAgo(KEEP_DAYS);
    for (const k of Object.keys(localStorage)) if (k.startsWith('note-') && k.slice(5) < from) localStorage.removeItem(k);
    let used = 0; // copies ke liye hadd, taake likhne ki jagah bachi rahe
    for (const r of rows) {
      if (draftOf(r.date)) continue; // phone ka likha, bhejna baqi
      const copy = { heading: r.heading, body: r.body, v: r.v, done: r.done, locked: r.locked, flag: r.flag };
      used += JSON.stringify(copy).length;
      if (used > 2000000) break;
      try { keep('note-' + r.date, copy); } catch { break; }
    }
  } catch {}
}

// logout par phone se sab mitao (bhejna baqi ho to pehle poochho)
const wipeLocal = () => Object.keys(localStorage).forEach((k) => (k.startsWith('note-') || k.startsWith('draft-') || k === 'money' || k === 'queue') && localStorage.removeItem(k));
// sirf 401 par: purani dikhi hui diary/paisa ki cache mitao, lekin likha-par-abhi-save-na-hua kaam
// (draft-* ya net na hone ki wajah se ruki hui entries) mat chhero — session expire hona data khone ki wajah nahi banni chahiye
const wipeCache = () => Object.keys(localStorage).forEach((k) => (k.startsWith('note-') || k === 'money') && localStorage.removeItem(k));
async function logoutNow(all) {
  const unsent = pending().length + waitingMoney().length;
  if (unsent && !(await sheet(unsent + ' cheez abhi database mein nahi gayi. Logout se woh hamesha ke liye mit jayegi.', { ok: 'Phir bhi logout', danger: true }))) return;
  await api(all ? '/api/logout-all' : '/api/logout', {});
  wipeLocal();
  showLogin();
}
const copyOf = (date) => { try { return JSON.parse(localStorage.getItem('note-' + date)); } catch { return null; } };

async function pushNow(date, pin) {
  const d = draftOf(date);
  if (!d || d.v === undefined) return null;
  let send = { heading: d.heading, body: d.body, v: d.v, done: d.done, pin }, merged = null, r;
  try {
    try {
      r = await api('/api/diary/' + date, send);
    } catch (e) {
      if (!/kahin aur/.test(e.message)) throw e;
      // database mein kuch aur hai: kuch mitao mat, dono rakho
      const s = await api('/api/diary/' + date);
      const safe = (d.sent === text(s)) || (d.body.startsWith(s.body.trimEnd()) && d.heading.startsWith(s.heading));
      if (!safe && text(s) !== text(d)) {
        const base = d.base; // jo phone ne aakhri dafa database se liya tha
        if (base && text(base) === text(d)) merged = { heading: s.heading, body: s.body }; // phone ne kuch badla nahi, laptop wala rakho
        else {
          const added = base && d.body.startsWith(base.body) ? d.body.slice(base.body.length).replace(/^\n+/, '') : d.body; // sirf phone ka naya hissa
          const head = base ? (d.heading !== base.heading ? d.heading : '') : (d.heading !== s.heading ? d.heading : '');
          merged = { heading: s.heading || d.heading, body: s.body + '\n\n--- net ke baghair likha ---\n' + (head ? head + '\n' : '') + added };
        }
        send = { ...send, ...merged };
      }
      r = await api('/api/diary/' + date, { ...send, v: s.v });
    }
  } catch (e) {
    const now = draftOf(date);
    if (now) keep('draft-' + date, { ...now, sent: text(d), stuck: /ode/.test(e.message) });
    throw e;
  }
  const now = draftOf(date);
  if (now && text(now) === text(d) && now.done === d.done) localStorage.removeItem('draft-' + date);
  else if (now) keep('draft-' + date, { ...now, v: r.v, base: { heading: send.heading, body: send.body } });
  remember(date, { ...send, v: r.v, flag: send.done ? false : undefined });
  return { v: r.v, merged };
}
let queue = Promise.resolve();
const push = (date, pin) => (queue = queue.catch(() => {}).then(() => pushNow(date, pin)));

async function sync() {
  if (document.querySelector('.login')) return;
  if (flush) await flush();
  await sendMoney().catch(() => {});
  let sent = 0;
  for (const date of pending()) {
    if (date === flush?.date || draftOf(date).stuck) continue; // code wala note khud kholna hoga
    try { await push(date); sent++; } catch (e) { if (e.offline) return; }
  }
  if (sent) toast('Net aa gaya, ' + sent + ' note database mein save');
}
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync().then(() => fetchRecent()); });
setInterval(() => { if (offline || pending().length || waitingMoney().length) sync(); }, 15000);

function pendingCard() {
  const money = waitingMoney().length;
  return (pending().length > 0 || money > 0) && card(money > 0 && h('div', { textContent: money + ' kharcha/udhaar entry bhejna baqi' }),h('div', { className: 'mute', textContent: 'Sirf phone mein hai, database mein nahi:' }),
    pending().map((d) => h('button', { className: 'wide', textContent: title(d), onclick: () => openNote(d) })));
}

function offlineHome() {
  const m = cachedMoney();
  if (!state && m) state = { v: 0, wallet: 0, ...m };
  if (state) { tab = 'diary'; drawTabs(); } else $('tabs').hidden = true;
  $('app').replaceChildren(...[header('Diary', button('+ Aaj', () => openNote(today()), 'main')),
    card(h('div', { textContent: '📴 Net nahi hai. Likhte raho, net aate hi khud save hoga.' })),
    pendingCard(),
    button('Dobara koshish karo', async () => { await sync(); await load(); }, 'wide'),
    ...Object.keys(localStorage).filter((k) => k.startsWith('note-')).map((k) => k.slice(5)).sort().reverse().map((date) => {
      const n = copyOf(date) || {};
      return h('div', { className: 'card day', onclick: () => openNote(date) },
        h('div', { className: 'date' + (n.flag ? ' flag' : '') }, h('b', { textContent: String(Number(date.slice(8))) }), utc(date, { month: 'short', year: '2-digit' })),
        h('div', { className: 'text' }, h('div', { textContent: n.heading || String(n.body || '').slice(0, 90) }),
          h('div', { className: 'mute', textContent: utc(date, { weekday: 'long' }) })));
    })].filter(Boolean));
}

const waitingMoney = () => { try { return JSON.parse(localStorage.getItem('queue')) || []; } catch { return []; } };
const cachedMoney = () => { try { return JSON.parse(localStorage.getItem('money')); } catch { return null; } };

// database wala (ya aakhri copy) + jo abhi bhejna baqi hai
async function getMoney() {
  let m = null;
  if (!offline && navigator.onLine) {
    try { m = await api('/api/state'); cacheMoney(m); } catch (e) { if (!e.offline) throw e; }
  }
  m = m || cachedMoney() || { pending: [], udhaar: [] };
  const extra = (url) => waitingMoney().filter((q) => q.url === url).map((q, i) => ({ ...q.body, id: 1e12 + i }));
  return { pending: [...m.pending, ...extra('/api/expenses')], udhaar: [...m.udhaar, ...extra('/api/udhaar')] };
}

function addMoney(url, body) {
  // uid se server do dafa entry nahi banata
  try { keep('queue', [...waitingMoney(), { url, body: { ...body, uid: Date.now() + '-' + Math.random().toString(36).slice(2) } }]); } catch { throw new Error('Phone ki jagah bhar gayi, entry save nahi hui'); }
  sendMoney();
}

let money_ = Promise.resolve();
const sendMoney = () => (money_ = money_.catch(() => {}).then(async () => {
  let sent = 0;
  for (const q of waitingMoney()) {
    try { await api(q.url, q.body); } catch (e) { if (e.offline) break; toast(e.message, true); continue; }
    keep('queue', waitingMoney().filter((x) => x.body.uid !== q.body.uid));
    sent++;
  }
  if (!sent) return;
  state = await api('/api/state');
  cacheMoney(state);
  if (!flush && !editing && !$('tabs').hidden && (tab === 'kharcha' || tab === 'udhaar')) draw();
}));

const cacheMoney = (m) => { try { keep('money', { pending: m.pending, udhaar: m.udhaar, wallet: m.wallet }); } catch {} };
const waitingOf = (url) => waitingMoney().filter((q) => q.url === url).map((q) => q.body);

// jo entry abhi database mein nahi gayi
const waitingCard = (list) => list.length > 0 && card(h('div', { className: 'mute', textContent: '⏳ Database mein bhejna baqi' }),
  list.map((b) => h('div', { className: 'row' },
    h('div', { className: 'text' }, b.person || [b.reason, b.channel].filter(Boolean).join(' · ') || 'Kharcha'),
    b.sign === 0 ? h('span', { className: 'mute', textContent: b.note }) : amt((b.sign === -1 ? '+ ' : '− ') + money(b.amount), b.sign === -1 ? 'g' : 'r'),
    h('button', { textContent: '✕', onclick: async () => {
      if (!(await sheet('Yeh entry hata dein? Database mein nahi jayegi.', { ok: 'Hatao', danger: true }))) return;
      keep('queue', waitingMoney().filter((x) => x.body.uid !== b.uid));
      draw();
    } }))));

// net ke baghair kharcha likha line se
const READLINE_MONTHS = '(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)';
function readLine(line) {
  const all = [...line.matchAll(/\d[\d,]*(\.\d+)?\s*((k|hazar|hazaar|lac|lakh)(?![a-z]))?\s*(rs(?![a-z]))?/gi)];
  const next = (x) => line.slice(x.index + x[0].length);
  const isPhoneLike = (x) => !x[1] && x[0].match(/^\d[\d,]*/)[0].replace(/,/g, '').length >= 10; // 10+ digit number = phone, amount nahi
  const m = all.find((x) => x[2] || x[4])
    || all.find((x) => !isPhoneLike(x)
      && !/^\s*(kg|kilo|gram|g|ltr|litre|liter|x|pcs|piece|dozen|darjan|din|km|cm|ml|ft|inch|packet|pack|bori|bag|bottle|metre|meter)s?\b/i.test(next(x))
      && !new RegExp('^\\s*' + READLINE_MONTHS + '\\b', 'i').test(next(x)))
    || all[0];
  if (!m) throw new Error('Rakam nahi mili');
  const words = line.replace(m[0], ' ').split(/\s+/).filter(Boolean);
  const at = words.findIndex((w) => /^(mb|meezan|ep|easypaisa|jc|jazzcash|hbl|askari)$/i.test(w));
  const channel = at < 0 ? '' : words.splice(at, 1)[0];
  return { amount: amountOf(m[0].trim()), channel, reason: words.join(' ') };
}
