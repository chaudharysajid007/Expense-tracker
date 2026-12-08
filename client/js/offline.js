// net na ho to likha phone mein rehta hai, net aate hi database mein
let offline = false;
const draftOf = (date) => { try { return JSON.parse(localStorage.getItem('draft-' + date)); } catch { return null; } };
const keep = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const pending = () => Object.keys(localStorage).filter((k) => k.startsWith('draft-')).map((k) => k.slice(6))
  .filter((d) => draftOf(d)?.v !== undefined).sort().reverse();
const text = (n) => n.heading + '\u0000' + n.body;
// sirf aaj aur kal ki copy, taake net ke baghair aage likh sako
function remember(date, n) {
  const recent = new Date(Date.now() - 2 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  for (const k of Object.keys(localStorage)) if (k.startsWith('note-') && k.slice(5) < recent) localStorage.removeItem(k);
  if (date >= recent) keep('note-' + date, { heading: n.heading, body: n.body, v: n.v, done: n.done });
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
        merged = { heading: s.heading || d.heading, body: s.body + '\n\n--- net ke baghair likha ---\n' + (d.heading !== s.heading ? d.heading + '\n' : '') + d.body };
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
  else if (now) keep('draft-' + date, { ...now, v: r.v });
  remember(date, { ...send, v: r.v });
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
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
    button('Dobara koshish karo', async () => { await sync(); await load(); }, 'wide')].filter(Boolean));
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
  keep('queue', [...waitingMoney(), { url, body: { ...body, uid: Date.now() + '-' + Math.random().toString(36).slice(2) } }]);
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

const cacheMoney = (m) => keep('money', { pending: m.pending, udhaar: m.udhaar, wallet: m.wallet });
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
function readLine(line) {
  const all = [...line.matchAll(/\d[\d,]*(\.\d+)?\s*((k|hazar|hazaar|lac|lakh)(?![a-z]))?\s*(rs(?![a-z]))?/gi)];
  const m = all.find((x) => x[2] || x[4])
    || all.find((x) => !/^\s*(kg|kilo|gram|g|ltr|litre|liter|x|pcs|piece|dozen|darjan|din)\b/i.test(line.slice(x.index + x[0].length))) || all[0];
  if (!m) throw new Error('Rakam nahi mili');
  const words = line.replace(m[0], ' ').split(/\s+/).filter(Boolean);
  const at = words.findIndex((w) => /^(mb|meezan|ep|easypaisa|jc|jazzcash|hbl|askari)$/i.test(w));
  const channel = at < 0 ? '' : words.splice(at, 1)[0];
  return { amount: amountOf(m[0].trim()), channel, reason: words.join(' ') };
}
