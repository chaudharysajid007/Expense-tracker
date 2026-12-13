const $ = (id) => document.getElementById(id);
const money = (n) => 'Rs ' + Number(n).toLocaleString('en-US');
// 2026-12-08 -> 8 Dec 26
const shortDate = (d) => Number(d.slice(8)) + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(2, 4);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
let state, tab = 'diary', person = null, editing = null, salary = 0, picked = [], busy = false, fromSearch = false;

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props || {});
  e.append(...kids.flat().filter(Boolean));
  return e;
}
const card = (...kids) => h('div', { className: 'card' }, ...kids);
const input = (placeholder, value = '', type = 'text') => h('input', { placeholder, type, value });
const button = (text, fn, className = '') => h('button', { textContent: text, className, onclick: async () => {
  if (busy) return; // double tap se do entry na banein
  busy = true;
  try { await fn(); } catch (e) { toast(e.message, true); }
  busy = false;
} });

async function api(url, body) {
  const options = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
  // paise wali POST ko beech mein mat kaato, warna do entry ban sakti hain
  if (url.startsWith('/api/diary') || url === '/api/state') options.signal = AbortSignal.timeout(12000);
  let r;
  try { r = await fetch(url, options); } catch { r = null; }
  offline = !r || r.status === 503;
  if (offline) throw Object.assign(new Error('Net nahi hai'), { offline: true });
  if (r.status === 401 && url !== '/api/login') { wipeCache(); showLogin(); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Error');
  return j;
}
let instant = false; // phone ki purani copy dikh rahi hai, server ka jawab baqi hai
async function load() {
  state = await api('/api/state');
  cacheMoney(state);
  const a = document.activeElement;
  const typing = instant && a && $('app').contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value; // likhte hue screen na badlo
  instant = false;
  if (!typing) draw();
}
async function send(url, body) {
  try { await api(url, body); editing = null; await load(); }
  catch (e) {
    // kisi aur jaga se pehle hi badal chuka: purana form band karo, taaza dikhao, user dobara try kare
    if (/badal chuka/.test(e.message)) { editing = null; await load(); }
    throw e;
  }
}

// "2k", "10,000rs", "2 lakh" sab chalte hain
function amountOf(text) {
  const m = String(text).toLowerCase().replace(/,/g, '').trim().match(/^(\d+(?:\.\d+)?)\s*(k|hazar|hazaar|lac|lakh)?\s*(rs)?$/);
  return m ? Math.round(m[1] * (!m[2] ? 1 : m[2][0] === 'l' ? 1e5 : 1e3)) : 0;
}

const LINE = {
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.5 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.4 4.5-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
};
function lineIcon(name, size = 18) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = LINE[name];
  return s;
}
const ICONS = {
  diary: '<path d="M6 3h12v18H6zM10 3v18"/>',
  kharcha: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M16 13h2M6 6l10-3v3"/>',
  udhaar: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="M21 21l-6-6"/>',
};
const header = (text, ...right) => h('div', { className: 'head-row' }, h('h1', { textContent: text }), ...right);
const amt = (text, className = '') => h('b', { className: 'amt ' + className, textContent: text });

// password dekhne wali aankh
function passBox(pass) {
  const show = h('button', { type: 'button', ariaLabel: 'Password dikhayein', onclick: () => {
    pass.type = pass.type === 'password' ? 'text' : 'password';
    show.replaceChildren(lineIcon(pass.type === 'password' ? 'eyeoff' : 'eye', 22));
  } });
  show.append(lineIcon('eyeoff', 22));
  return h('div', { className: 'passbox' }, pass, show);
}

function showLogin() {
  if (document.querySelector('.login input')) return; // likha hua na mite (lock screen mein input nahi, wahan login dikhana hai)
  $('tabs').hidden = true;
  const email = input('Email', '', 'email');
  const pass = input('Password', '', 'password');
  $('app').replaceChildren(h('div', { className: 'login' }, h('div', { className: 'logo', textContent: '🔐' }),
    h('h1', { textContent: 'Meri diary' }), h('p', { className: 'mute', textContent: 'Sirf aap ke liye' }), email, passBox(pass),
    button('Kholo', async () => {
      await api('/api/login', { email: email.value, password: pass.value });
      locked = false; // password se khul gaya, ab fingerprint dobara na maango
      await load();
      sync().then(() => fetchRecent(true));
    }, 'main wide')));
  // 5. Enter se bhi login
  for (const field of [email, pass]) field.onkeydown = (e) => { if (e.key === 'Enter') document.querySelector('.login button.main').click(); };
}

function drawTabs() {
  $('tabs').hidden = false;
  $('tabs').replaceChildren(...['diary', 'kharcha', 'udhaar', 'search'].map((t) =>
    h('button', { innerHTML: '<svg viewBox="0 0 24 24">' + ICONS[t] + '</svg>' + t[0].toUpperCase() + t.slice(1), className: tab === t ? 'on' : '',
      onclick: () => { fromSearch = false; tab = t; person = null; editing = null; salary = 0; picked = [];
        history.replaceState({ tab, person, editing, fromSearch }, ''); draw(); } })));
}

function draw() {
  drawTabs();
  if (tab === 'diary') return diaryList().catch((e) => (e.offline ? offlineHome() : toast(e.message, true)));
  if (tab === 'search') return searchPage();
  const page = tab === 'kharcha' ? kharcha() : person ? personPage() : people();
  if (fromSearch) page.unshift(button('← Search', () => history.back(), 'wide'));
  $('app').replaceChildren(...page.filter(Boolean));
}

/* ---------- Kharcha ---------- */
function expenseForm(e) {
  const amount = numInput('Rakam', e.amount);
  const channel = input('Bank ka naam, ya khali', e.channel);
  const reason = input('Wajah', e.reason);
  const date = input('', e.id ? e.date : today(), 'date');
  return card(amount, channel, reason, date, h('div', { className: 'buttons' },
    button('Save', () => {
      const body = { id: e.id, pin: e.pin, amount: amountOf(amount.value), channel: channel.value.trim(), reason: reason.value, date: date.value };
      if (e.id) return send('/api/expenses', body); // purani line badalne ko net chahiye
      if (!body.amount) throw new Error('Rakam theek nahi');
      editing = null;
      addMoney('/api/expenses', body);
      draw();
    }, 'main'),
    e.id && button('Delete', async () => { if (await sheet('Yeh kharcha delete karein?', { ok: 'Delete', danger: true })) await send('/api/expenses/delete', { id: e.id, pin: e.pin }); }, 'danger'),
    button('Cancel', () => history.back())));
}

// Keep wala andaaz: "34,500rs suits baji ky mb"
const BANKS = { Meezan: 'mb', Easypaisa: 'ep', JazzCash: 'jc', HBL: 'hbl', Askari: 'askari' };
const kharchaLine = (e) => [(e.amount >= 10000 ? e.amount.toLocaleString('en-US') : e.amount) + 'rs', e.reason, BANKS[e.channel] || e.channel].filter(Boolean).join(' ');

async function autoCut() {
  let wallet = state.wallet;
  if (!wallet || !state.pending.length) return toast(wallet ? 'Koi kharcha nahi' : 'Pehle salary jama karein', true);
  const lines = [];
  for (let i = state.pending.length - 1; i >= 0 && wallet > 0; i--) {
    const e = state.pending[i];
    const cut = Math.min(wallet, e.amount);
    wallet -= cut;
    lines.push((i + 1) + '. ' + kharchaLine(e) + (cut < e.amount ? '  (' + cut + ' kategi, ' + (e.amount - cut) + ' baqi)' : ''));
  }
  const pin = await askPin(money(state.wallet - wallet) + ' kategi:\n\n' + lines.join('\n') + '\n\nHaan ke liye code');
  if (pin) await send('/api/pay/auto', { v: state.v, pin });
}

function kharcha() {
  const total = [...state.pending, ...waitingOf('/api/expenses')].reduce((t, e) => t + e.amount, 0);
  const amountNew = numInput('Rakam'), reasonNew = input('Wajah');
  const bankNew = input('Bank (khali bhi theek)');
  const chips = h('div', { className: 'bankrow' }, bankNew, h('button', { type: 'button', textContent: 'mb', onclick: () => { bankNew.value = bankNew.value.trim().toLowerCase() === 'mb' ? '' : 'mb'; } }));
  const rows = state.pending.map((e, i) => h('div', { className: 'row', onclick: async () => {
    if (!state.wallet) return toast('Jama salary 0 hai. Pehle salary daalein.', true);
    const cut = Math.min(state.wallet, e.amount);
    if (!(await sheet((e.reason || 'Kharcha') + ': ' + money(cut) + ' salary se kaatein?', { ok: 'Kaato' }))) return;
    try { await send('/api/pay', { id: e.id, v: state.v }); } catch (err) { toast(err.message, true); }
  } },
  h('span', { className: 'num', textContent: String(i + 1) }),
  h('div', { className: 'text' }, [e.reason, BANKS[e.channel] || e.channel].filter(Boolean).join(' · ') || 'Kharcha'),
  amt('− ' + e.amount.toLocaleString('en-US'), 'r'),
  h('button', { textContent: '✎', onclick: async (ev) => {
    ev.stopPropagation();
    const pin = await askPin('Edit karne ke liye code');
    if (!pin) return;
    try { await api('/api/unlock', { pin }); } catch (err) { return toast(err.message, true); }
    editing = { ...e, pin };
    pushNav();
    draw();
    scrollTo(0, 0);
  } })));
  const last = state.lastSalary;
  const box = (kind, label, n, color) => h('div', { className: 'card ' + kind },
    h('div', { className: 'mute', textContent: label }), h('div', { className: 'total' }, amt(money(n), color)));
  return [
    header('Kharcha'),
    box('in', 'Jama salary', state.wallet, 'g'),
    box('out', 'Kharcha baaqi', total, 'r'),
    waitingCard(waitingOf('/api/expenses')),
    editing ? expenseForm(editing) : card(amountNew, chips, reasonNew, button('Add', () => {
      const amount = amountOf(amountNew.value);
      if (!amount) throw new Error('Rakam likhein');
      addMoney('/api/expenses', { amount, channel: bankNew.value.trim(), reason: reasonNew.value.trim(), date: today(), expand: true });
      draw();
    }, 'main wide')),
    h('div', { className: 'buttons' }, button('Salary jama', async () => {
      const text = await askAmount('Salary kitni aayi?');
      if (!text) return;
      const salary = amountOf(text);
      if (!salary) throw new Error('Salary theek likhein');
      await send('/api/salary', { salary });
    }), button('Auto kaato', autoCut)),
    h('p'),
    rows.length && card(h('div', { className: 'mute', textContent: 'Kaatne ke liye line par tap karein' }), rows),
    state.canUndo && button('Aakhri katoti wapas lo', async () => {
      const pin = await askPin('Aakhri katoti wapas lene ke liye code');
      if (pin) await send('/api/pay/auto/undo', { pin });
    }, 'wide'),
    last && button('Aakhri salary hatao', async () => {
      if (await sheet(money(last.salary) + ' (' + shortDate(last.date) + ') hatayein?', { ok: 'Hatao', danger: true })) await send('/api/salary/undo', {});
    }, 'danger wide'),
    button('Sab phones se logout', async () => {
      if (!(await sheet('Har phone aur browser se logout ho jayega.', { ok: 'Logout', danger: true }))) return;
      await logoutNow(true);
    }, 'danger wide'),
    button('Logout', () => logoutNow(false), 'wide'),
  ];
}

/* ---------- Udhaar ---------- */
const allUdhaar = () => [...state.udhaar, ...waitingOf('/api/udhaar')];
const balance = (name) => allUdhaar().filter((u) => u.person === name).reduce((t, u) => t + u.sign * u.amount, 0);
const status = (n) => (n > 0 ? 'Ny deny hai ' + money(n) : n < 0 ? 'Ky mery paas ' + money(-n) : 'Hisaab clear');

function people() {
  const names = [...new Set(allUdhaar().map((u) => u.person))];
  const fresh = input('Naye bande ka naam');
  const totals = names.map(balance);
  const sumOf = (list) => money(Math.abs(list.reduce((t, n) => t + n, 0)));
  const box = (label, value, color) => card(h('div', { className: 'mute', textContent: label }), amt(value, color));
  return [
    header('Udhaar'),
    h('div', { className: 'pair' }, box('Lene hain', sumOf(totals.filter((n) => n > 0)), 'g'), box('Dene hain', sumOf(totals.filter((n) => n < 0)), 'r')),
    names.map((name, i) => h('div', { className: 'card day', onclick: () => { person = name; pushNav(); draw(); } },
      h('div', { className: 'av', textContent: name[0] }),
      h('div', { className: 'text' }, h('b', { className: 'name', textContent: name }),
        h('div', { className: 'mute', textContent: totals[i] > 0 ? 'Ny deny hai' : totals[i] < 0 ? 'Ky mery paas' : 'Hisaab clear' })),
      totals[i] && amt(money(Math.abs(totals[i])), totals[i] > 0 ? 'g' : 'r'))),
    card(fresh, button('Naya banda', () => { person = fresh.value.trim().toLowerCase(); if (person) { pushNav(); draw(); } }, 'main wide')),
  ].flat();
}

// history aap ke apne andaaz mein: har entry ke neeche "Ab ..." wala hisaab
function historyText(name, log) {
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  const when = (d) => ' (' + Number(d.slice(8)) + 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')[Number(d.slice(5, 7)) - 1] + d.slice(2, 4) + ')';
  const out = [];
  let total = 0;
  for (const u of log) {
    if (!u.sign) { out.push(u.note + when(u.date)); continue; }
    const before = total;
    total += u.sign * u.amount;
    if (u.note !== 'Total haath se set kiya') {
      const rs = u.amount + 'rs';
      const who = out.length ? 'Phir ' + name : Name;
      // khali ya aam sa note ho to poora jumla khud banao
      const plain = /^(hisaab clear|(udhaa?r|waa?pis)?\s*(liya|liye|diya|diye|dia|kiya|kiye|kia)?)$/i.test(u.note.trim());
      let line;
      if (plain) line = u.sign < 0 ? who + ' ny ' + rs + ' diye' : before < 0 ? who + ' ko ' + rs + ' waapis diye' : who + ' ny udhaar liya ' + rs;
      else if ((u.note.match(TOKEN) || []).map(normal).includes(String(u.amount))) line = u.note;
      else line = u.sign > 0 ? u.note + ' ' + rs : who + ' ny ' + rs + ' diye - ' + u.note;
      out.push(line + when(u.date));
    }
    out.push(total > 0 ? 'Ab ' + name + ' ny ' + total + 'rs deny hai' + when(u.date)
      : total < 0 ? 'Ab mery paas ' + name + ' ky ' + -total + 'rs hai' + when(u.date)
        : 'Ab ' + name + ' ka hisaab clear hogya');
  }
  return out.join('\n');
}

// history copy: har entry ki ek line (tareekh: kya hua, baqi) aur aakhir mein "Ab: ..."
function historyLines(name, log) {
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const manyYears = new Set(log.map((u) => u.date.slice(0, 4))).size > 1;
  const when = (d) => Number(d.slice(8)) + ' ' + months[Number(d.slice(5, 7)) - 1] + (manyYears ? ' ' + d.slice(2, 4) : '');
  const num = (n) => (n >= 10000 ? n.toLocaleString('en-US') : String(n));
  const left = (t) => (t > 0 ? 'baqi ' + num(t) : t < 0 ? 'mery paas ' + name + ' ke ' + num(-t) : 'hisaab clear');
  const out = [Name + ' ka hisaab'];
  let total = 0;
  for (const u of log) {
    if (!u.sign) { out.push(when(u.date) + ': ' + u.note); continue; }
    const before = total;
    total += u.sign * u.amount;
    const note = u.note.trim();
    let what;
    if (note === 'Total haath se set kiya') what = 'total set kiya';
    else {
      const plain = /^(hisaab clear|(udhaa?r|waa?pis)?[ ]*(liya|liye|diya|diye|dia|kiya|kiye|kia)?)$/i.test(note);
      const given = u.sign < 0 ? 'diye ' + num(u.amount) : before < 0 ? 'us ko diye ' + num(u.amount) : 'udhaar ' + num(u.amount);
      if (plain) what = given;
      else if ((note.match(TOKEN) || []).map(normal).includes(String(u.amount))) what = note;
      else what = u.sign > 0 ? note + ' ' + num(u.amount) : given + ' (' + note + ')';
    }
    out.push(when(u.date) + ': ' + what + ', ' + left(total));
  }
  out.push('Ab: ' + (total > 0 ? name + ' ny ' + num(total) + ' deny hain' : total < 0 ? 'mery paas ' + name + ' ke ' + num(-total) : 'hisaab clear'));
  return out.join(String.fromCharCode(10));
}

async function copyHistory(name, log) {
  await navigator.clipboard.writeText(historyLines(name, log));
  toast('History copy ho gayi');
}

function personPage() {
  const e = editing || {};
  const amount = numInput('Rakam', e.amount || '');
  const note = input('Kya hua? (note)', e.note);
  const date = input('', e.date || today(), 'date');
  const save = (sign) => () => {
    const body = { id: e.id, pin: e.pin, person, sign, amount: amountOf(amount.value), note: note.value, date: date.value };
    if (e.id) return send('/api/udhaar', body);
    if (sign && !body.amount) throw new Error('Rakam theek nahi');
    if (!sign && !body.note.trim()) throw new Error('Note likhein');
    addMoney('/api/udhaar', body);
    draw();
  };
  const total = balance(person);
  const newTotal = numInput('Naya total');
  const setTotal = (side) => async () => {
    const text = newTotal.value.trim();
    const n = amountOf(text);
    if (!n && text !== '0') throw new Error('Total likhein');
    const diff = n * side - total;
    if (!diff) return;
    const pin = await askPin(person + ' ka total badalne ke liye code');
    if (pin) await send('/api/udhaar', { person, sign: Math.sign(diff), amount: Math.abs(diff), note: 'Total haath se set kiya', pin });
  };
  const log = state.udhaar.filter((u) => u.person === person).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  return [
    header('Udhaar'),
    button('← Sab log', () => history.back(), 'wide'),
    card(h('h2', { className: 'name', textContent: person }), h('div', { className: 'total' }, amt(status(total), total > 0 ? 'g' : total < 0 ? 'r' : ''))),
    waitingCard(waitingOf('/api/udhaar').filter((u) => u.person === person)),
    log.length && card(log.map((u) => h('div', { className: 'row', onclick: async () => {
      const pin = await askPin('Edit karne ke liye code');
      if (!pin) return;
      try { await api('/api/unlock', { pin }); } catch (err) { return toast(err.message, true); }
      editing = { ...u, pin };
      pushNav();
      draw();
    } },
      h('div', null, h('div', { className: 'amt', textContent: u.note || (u.sign > 0 ? 'Udhaar' : 'Waapis') }), h('div', { className: 'mute', textContent: shortDate(u.date) })),
      u.sign ? amt((u.sign > 0 ? '− ' : '+ ') + money(u.amount), u.sign > 0 ? 'r' : 'g') : h('span', { className: 'mute', textContent: 'note' })))),
    card(e.id && h('p', { textContent: 'Edit: qism wala button dabayein' }), amount, note, date, h('div', { className: 'buttons' },
      button('− Udhaar', save(1), 'r'), button('+ Waapis', save(-1), 'g'), button('Sirf note', save(0))),
      e.id && h('div', { className: 'buttons' },
        button('Delete', async () => { const pin = await askPin('Yeh entry delete karne ke liye code', true); if (pin) await send('/api/udhaar/delete', { id: e.id, pin }); }, 'danger'),
        button('Cancel', () => history.back()))),
    card(newTotal, h('div', { className: 'buttons' }, button('Lene hain', setTotal(1), 'g'), button('Dene hain', setTotal(-1), 'r'))),
    log.length && button('📋 History copy karo', () => copyHistory(person, log, total), 'main wide'),
    log.length && h('div', { className: 'buttons' },
      button('Hisaab clear', async () => {
        const pin = await askPin(person + ' ka hisaab 0 karne ke liye code');
        if (pin) await send('/api/udhaar/clear', { person, pin });
      }),
      button('Banda delete', async () => {
        const pin = await askPin(person + ' aur us ki ' + log.length + ' entries HAMESHA ke liye delete hongi', true);
        if (!pin) return;
        await api('/api/udhaar/remove-person', { person, pin });
        person = null; editing = null;
        await load();
      }, 'danger')),
  ];
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

let locked = false;
// phone ka back button: step-by-step wapas, foran app band na ho
// PIN kabhi browser history mein na jaye (wahan se nikal sakta hai) — wapas aane par dobara type karna parega
function pushNav(extra) { history.pushState({ tab, person, editing: editing && { ...editing, pin: undefined }, fromSearch, ...extra }, ''); }
addEventListener('popstate', (e) => {
  if (locked) return; // pehle fingerprint se khulo, phir purani jagah
  const s = e.state || {};
  tab = s.tab || 'diary'; person = s.person ?? null; editing = s.editing ?? null; fromSearch = Boolean(s.fromSearch);
  if (s.screen === 'note') return openNote(s.date, s.query || '', true);
  if (s.screen === 'backup') return backupPage(true);
  if (s.screen === 'print') return printMonth(s.month, true);
  draw();
});
history.replaceState({ tab, person: null, editing: null, fromSearch: false }, '');
function boot() {
  touch(true);
  // server jagne ka intezar kiye baghair phone ki copy foran dikhao (taaza data aate hi badal jayega)
  const copy = cachedMoney();
  if (copy) { state = { wallet: 0, ...copy }; instant = true; draw(); }
  load().then(sync).then(() => fetchRecent()).catch((e) => { instant = false; if (e.offline) offlineHome(); });
}
// ---- auto-lock: kuch der kuch na karo to lock, ya upar ka Lock button ----
let lastWrite = 0;
function touch(force) {
  const n = Date.now();
  if (!force && n - lastWrite < 4000) return;
  lastWrite = n;
  try { localStorage.setItem('lastActive', String(n)); } catch {}
}
for (const ev of ['pointerdown', 'keydown', 'input', 'touchstart', 'scroll']) addEventListener(ev, () => touch(), { capture: true, passive: true });
function lockMinutes() {
  let v = null;
  try { v = localStorage.getItem('lockAfter'); } catch {}
  return v === null ? 5 : Number(v) || 0;
}
function shouldLock() {
  const m = lockMinutes();
  if (!m) return false;
  let t = 0;
  try { t = Number(localStorage.getItem('lastActive')) || 0; } catch {}
  return !t || Date.now() - t > m * 60000;
}
function lockNow() {
  if (!fpStored() || locked) return;
  try { if (flush) flush(); } catch {}
  document.querySelectorAll('dialog.sheet').forEach((d) => d.close());
  locked = true;
  lockScreen();
}
const lockbar = h('div', { id: 'lockbar' }, h('button', { type: 'button', ariaLabel: 'App lock karo', onclick: lockNow }, lineIcon('lock', 18), 'Lock'));
document.body.append(lockbar);
const syncLockbar = () => document.body.classList.toggle('lockable', Boolean(fpStored()) && !locked && !document.querySelector('.login'));
new MutationObserver(syncLockbar).observe($('app'), { childList: true });
setInterval(() => { if (!document.hidden && !locked && fpStored() && shouldLock()) lockNow(); }, 10000);
function lockChips() {
  const row = h('div', { className: 'chips' });
  const mark = () => { for (const b of row.children) b.classList.toggle('on', b.dataset.v === String(lockMinutes())); };
  for (const [v, label] of [['1', '1 min'], ['5', '5 min'], ['10', '10 min'], ['0', 'Kabhi nahi']]) {
    const b = h('button', { type: 'button', textContent: label, onclick: () => { try { localStorage.setItem('lockAfter', v); } catch {} mark(); } });
    b.dataset.v = v;
    row.append(b);
  }
  mark();
  return h('div', {}, h('p', { className: 'mute', textContent: 'Kitni der kuch na karne par lock ho:' }), row);
}
// fingerprint lagi ho to app khulte/wapas aate waqt pehle wahi maango, net ho ya na ho
function lockScreen() {
  $('tabs').hidden = true;
  $('app').replaceChildren(h('div', { className: 'login' }, h('div', { className: 'logo', textContent: '🔒' }),
    h('h1', { textContent: 'Meri diary' }), h('p', { className: 'mute', textContent: 'Fingerprint laga kar kholein' }),
    button('👆 Fingerprint', async () => { await fpUnlock(); locked = false; boot(); }, 'main wide'),
    navigator.onLine && button('Code likhein', async () => {
      const pin = await askPin('Kholne ke liye code');
      if (!pin) return;
      await api('/api/unlock', { pin });
      locked = false; boot();
    }, 'wide')));
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (locked) lockScreen(); else if (fpStored() && shouldLock()) lockNow();
});
if (fpStored() && shouldLock()) { locked = true; lockScreen(); } else { boot(); }
