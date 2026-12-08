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
  if (flush) await flush();
  let sent = 0;
  for (const date of pending()) {
    if (date === flush?.date || draftOf(date).stuck) continue; // code wala note khud kholna hoga
    try { await push(date); sent++; } catch (e) { if (e.offline) return; }
  }
  if (sent) toast('Net aa gaya, ' + sent + ' note database mein save');
}
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (offline || pending().length) sync(); }, 15000);

function pendingCard() {
  return pending().length > 0 && card(h('div', { className: 'mute', textContent: 'Sirf phone mein hai, database mein nahi:' }),
    pending().map((d) => h('button', { className: 'wide', textContent: title(d), onclick: () => openNote(d) })));
}

function offlineHome() {
  $('tabs').hidden = true;
  $('app').replaceChildren(...[header('Diary', button('+ Aaj', () => openNote(today()), 'main')),
    card(h('div', { textContent: '📴 Net nahi hai. Likhte raho, net aate hi khud save hoga.' })),
    pendingCard(),
    button('Dobara koshish karo', async () => { await sync(); await load(); }, 'wide')].filter(Boolean));
}
