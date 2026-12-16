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
  finger: '<path d="M18.9 7a8 8 0 0 1 1.1 5v1a6 6 0 0 0 .8 3"/><path d="M8 11a4 4 0 0 1 8 0v1a10 10 0 0 0 2 6"/><path d="M12 11v2a14 14 0 0 0 2.5 8"/><path d="M8 15a18 18 0 0 0 1.8 6"/><path d="M4.9 19a22 22 0 0 1-.9-7v-1a8 8 0 0 1 12-6.95"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 7l9 6 9-6"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  shield: '<path d="M12 2.5l7.5 3v6c0 4.7-3.1 8.4-7.5 10-4.4-1.6-7.5-5.3-7.5-10v-6z"/><rect x="9" y="10.5" width="6" height="5" rx="1.2"/><path d="M10.2 10.5V9a1.8 1.8 0 0 1 3.6 0v1.5"/>',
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

function lockTile() {
  const t = h('div', { className: 'lk-tile' });
  t.append(svgBox(LOCK_ART, '0 0 120 120', 98, 98));
  return t;
}
function lockFoot() {
  return h('div', { className: 'lk-foot' }, h('div', { className: 'lk-shield' }, lineIcon('shield', 44)), svgBox(TAG_ART, '0 0 471 78', 0, 0, 'lk-tag'), svgBox(SWOOSH, '0 0 180 10', 0, 0, 'lk-swoosh'));
}
function showLogin() {
  if (document.querySelector('.login input')) return; // likha hua na mite (lock screen mein input nahi, wahan login dikhana hai)
  $('tabs').hidden = true;
  const email = input('Email', '', 'email');
  const pass = input('Password', '', 'password');
  const field = (icon, el) => h('div', { className: 'lk-field' }, lineIcon(icon, 22), el);
  $('app').replaceChildren(h('div', { className: 'login lockscreen' }, svgBox(BG_ART, '0 0 831 1893', 0, 0, 'lk-bg'), lockTile(),
    h('h1', null, 'Meri ', h('span', { textContent: 'Diary' })),
    h('div', { className: 'lk-sub' }, h('span', { textContent: 'Sirf aap ke liye' })),
    field('mail', email), field('lock', passBox(pass)),
    button('Kholo', async () => {
      await api('/api/login', { email: email.value, password: pass.value });
      locked = false; // password se khul gaya, ab fingerprint dobara na maango
      enter();
      await load();
      sync().then(() => fetchRecent(true));
    }, 'main fpbtn'), lockFoot()));
  // 5. Enter se bhi login
  for (const field of [email, pass]) field.onkeydown = (e) => { if (e.key === 'Enter') document.querySelector('.login button.main').click(); };
}

function enter() {
  document.body.classList.add('enter');
  clearTimeout(enter.t);
  enter.t = setTimeout(() => document.body.classList.remove('enter'), 650);
}
function drawTabs() {
  $('tabs').hidden = false;
  $('tabs').replaceChildren(...['diary', 'kharcha', 'udhaar', 'search'].map((t) =>
    h('button', { innerHTML: '<svg viewBox="0 0 24 24">' + ICONS[t] + '</svg>' + t[0].toUpperCase() + t.slice(1), className: tab === t ? 'on' : '',
      onclick: () => { enter(); fromSearch = false; tab = t; person = null; editing = null; salary = 0; picked = [];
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
    names.map((name, i) => h('div', { className: 'card day', onclick: () => { enter(); person = name; pushNav(); draw(); } },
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
  enter();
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
  $('app').replaceChildren(lockView());
}
function svgBox(inner, vb, w, hh, cls) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', vb);
  if (w) { s.setAttribute('width', w); s.setAttribute('height', hh); }
  if (cls) s.setAttribute('class', cls);
  if (cls === 'lk-bg') s.setAttribute('preserveAspectRatio', 'none');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = inner;
  return s;
}
const LOCK_ART = '<defs><linearGradient id="lkb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27d"/><stop offset=".45" stop-color="#ffbd10"/><stop offset="1" stop-color="#ef8300"/></linearGradient><linearGradient id="lks" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef3ff"/><stop offset=".5" stop-color="#97abd2"/><stop offset="1" stop-color="#5f77a8"/></linearGradient><linearGradient id="lkp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6f3ff"/><stop offset="1" stop-color="#b9acf0"/></linearGradient></defs>' +
  '<g transform="rotate(14 90 56)"><rect x="66" y="22" width="44" height="58" rx="7" fill="url(#lkp)"/><path d="M75 36h26M75 46h26M75 56h26M75 66h15" stroke="#7b66e0" stroke-width="3.4" stroke-linecap="round"/></g>' +
  '<path d="M37 60V45a21 21 0 0 1 42 0v15" fill="none" stroke="url(#lks)" stroke-width="11" stroke-linecap="round"/><path d="M43 52V45a15 15 0 0 1 12-14.6" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2.6" stroke-linecap="round"/>' +
  '<rect x="23" y="57" width="70" height="55" rx="14" fill="url(#lkb)"/><rect x="28" y="60" width="60" height="15" rx="7.5" fill="#fff" opacity=".28"/><rect x="23" y="97" width="70" height="15" rx="9" fill="#c46a00" opacity=".35"/>' +
  '<circle cx="58" cy="82" r="8.5" fill="#3a2200"/><path d="M53.5 87h9l3 17h-15z" fill="#3a2200"/>';
const DOTS = '<g fill="#fff"><circle cx="6" cy="6" r="4.6"/><circle cx="21" cy="6" r="4.6"/><circle cx="36" cy="6" r="4.6"/><circle cx="6" cy="21" r="4.6"/><circle cx="21" cy="21" r="4.6"/><circle cx="36" cy="21" r="4.6"/></g>';
const BG_ART = '<defs><linearGradient id="bga" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a4bff"/><stop offset="1" stop-color="#2a1278"/></linearGradient><linearGradient id="bgc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b3cff" stop-opacity=".26"/><stop offset="1" stop-color="#6b3cff" stop-opacity="0"/></linearGradient><linearGradient id="bgb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5a2bdc"/><stop offset="1" stop-color="#27106c"/></linearGradient></defs><rect width="831" height="1893" fill="#05040c"/>' +
  '<path d="M0 0H430C395 60 340 105 255 135C150 172 55 215 0 330Z" fill="url(#bga)"/><path d="M0 0H430C395 60 340 105 255 135C150 172 55 215 0 330" fill="none" stroke="#a678ff" stroke-opacity=".7" stroke-width="3"/><path d="M0 0H325C298 52 235 90 150 114C75 137 25 185 0 245Z" fill="#2b1280" opacity=".8"/>' +
  '<path d="M831 370C745 410 690 480 668 570C660 650 710 730 831 800Z" fill="url(#bgc)"/><path d="M831 370C745 410 690 480 668 570" fill="none" stroke="#7a4cff" stroke-opacity=".5" stroke-width="2"/>' +
  '<g transform="translate(0 70)"><path d="M831 1470C770 1560 730 1650 650 1710L831 1710Z" fill="#4a22c9" opacity=".35"/><path d="M0 1893V1760C120 1690 260 1650 430 1700C600 1750 720 1700 831 1560V1893Z" fill="url(#bgb)"/><path d="M0 1893V1830C150 1770 330 1740 500 1790C640 1830 760 1790 831 1730V1893Z" fill="#2a1270" opacity=".9"/><path d="M0 1760C120 1690 260 1650 430 1700C600 1750 720 1700 831 1560" fill="none" stroke="#8b5cff" stroke-opacity=".55" stroke-width="2"/></g>';
const TAG_ART = '<defs><linearGradient id="tgg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cdb8ff"/><stop offset="1" stop-color="#8f63ff"/></linearGradient></defs><path fill="url(#tgg)" d="M23 76q-4 0-6-2q-3-1-3-3q0-2 2-4q1-2 5-3q6-3 13-4q6 0 13 0q2-3 4-7q1-4 2-8q1-5 2-9q-1 3-2 6q-2 3-5 6q-2 3-5 5q-3 2-7 2q-3 0-5-1q-2-2-2-5q0-1 0-1q0-1 0-1q1-3 2-7q2-3 4-6q2-4 3-7q2-3 4-6q1-3 2-6q1-3 1-5q0-2-1-4q0-1-2-2q-2-1-6-1q-4 0-8 1q-4 2-8 5q-4 3-7 7q-4 4-5 8q-1 2-2 5q0 2 0 4q0 3 1 5q1 2 3 3q2 1 4 1q2 0 4 0q2-1 4-3q2-1 4-3q1-3 2-5q0-2 0-4q0-1 0-3q-1-1-3-1q-1 0-2 1q0 0 0 0q0 0-1 0q0 0 0-1q0 0 0 0q1 0 1 0q2-1 3-1q2 0 4 2q1 1 1 3q0 3-2 6q-1 3-4 6q-3 2-7 4q-2 1-4 1q-3 0-6-2q-3-1-4-4q-2-3-2-7q0-2 1-4q0-2 2-5q2-4 5-8q4-4 8-7q5-3 9-4q5-2 9-2q2 0 3 1q2 0 3 0q3 2 5 4q1 3 1 6q0 3-1 7q-2 4-4 8q-2 3-4 7q-2 4-3 7q-2 3-2 6q0 1 0 1q-1 1-1 2q0 2 1 3q2 1 3 1q3 0 5-2q3-2 5-5q2-2 4-5q1-3 3-6q1-4 2-6q1-3 2-5q0-1 1-1q1-1 1-1q1 0 1 1q0 0 0 1q0 1 0 4q-1 3-2 7q-1 5-3 9q-1 4-3 8q-1 4-3 7q2 0 4 0q2 0 5-1q2 0 4-1q2 0 4-1q1-2 1-3l0-1q0 0 0 0q0 0 1 1q0 0 0 0q0 0 0 1q0 1-1 2q-1 2-4 3q-2 1-6 1q-4 0-9 0q-3 5-7 8q-5 3-10 5q-2 1-4 2q-3 0-5 0zM24 74q1 0 4 0q2 0 4-1q4-2 8-4q4-3 6-8q-4 0-8 1q-4 0-8 1q-4 1-8 3q-2 2-4 3q-1 1-1 2q0 2 2 3q2 0 5 0zM66 52q-3 0-4-2q-1-2-1-4q0-2 1-5q1-3 3-5q1-2 3-4q3-1 5-1q2 0 3 2q1 1 1 4q0 2 0 4q-1 2-2 4q1 0 2 0q2 0 3-1q1-1 3-4q0 0 0 1q-1 3-2 4q-2 1-4 1q-1 0-2-1q-2 3-4 5q-3 2-5 2zM67 51q1 0 3-1q1-2 2-3q1-2 2-3q-1-1-1-2q-1-1-1-2q0-1 1-1q1-1 1-1q1 0 2 1q0-1 0-1q0-1 0-2q0-1-1-2q0-1-1-1q-2 0-3 1q-1 1-3 3q-1 2-2 4q-1 2-1 3q0 2 0 3q0 2 0 3q1 1 2 1zM84 52q0 0-1 0q-1-1-2-1q-1-1-1-3q0-1 1-3q1-2 2-4q0 0 0-1q0 0 0-1q1-1 1-2q1-1 2-3q0-1 1-1q0-2 2-2l4 0q-1 1-2 2q-1 1-2 3q0 0-1 1q0 1-1 2q0 2-1 3q-1 1-1 2q-1 2-1 3q0 1 0 2q0 2 1 2q1 0 3-3q2-2 4-4q1-3 3-6q1-3 2-5q1-2 3-2l3 0q-1 1-3 3q-1 3-3 6q0 1-1 2q0 2-1 3q0 2 0 3q0 2 1 2q2 0 4-2q2-3 4-8q0 0 1 0q0 1 0 1q-1 2-2 3q-1 2-2 4q-1 2-3 3q-1 1-3 1q-1 0-2-1q-1-1-1-3q0-2 0-4q-1 2-2 4q-1 2-3 3q-1 1-3 1zM104 40q0-1 1-3q1-2 2-5q1-3 1-5q0-1 1-2q0 0 1 0q1 0 1 1q1 0 1 2q0 1-1 3q-1 1-2 2q0 0 1 0q0 0 1 0q3 0 6 0q0 0 0 0q0 1-1 2q0 1 0 2q-1 1-1 2q-1 2-2 3q-1 2-1 4q-1 2-1 3q0 1 1 1q1 0 3-2q2-3 5-8q0 0 0 1q0 2-1 3q-1 2-3 4q-1 2-2 3q-2 1-3 1q-1 0-2-1q-1-1-1-3q0-2 0-4q1-1 2-3q1-1 1-3q1-1 1-2q0-1-1-1q-2-1-4-1q-1 3-1 4q-1 2-1 3q-1 0-1-1zM145 54q-1 0-2 0q-4 0-6-2q-2-2-2-4q0-2 2-4q2-2 6-2q1 0 3 1q1 0 2 0q1 0 1 1q0 0 0 0q-1 0-1 0q-1 0-2 0q-1-1-1-1q-3 0-4 2q-2 1-2 3q0 2 2 3q1 1 4 1q4 0 7-1q3-2 6-5q3-3 6-7q2-4 5-9q2-5 5-10q3-5 7-9q1-1 1-2q1-1 2-1q-2-1-4-1q-2 0-4 0q-4 0-6 0q-3 0-6 1q-3 0-6 2q-4 1-7 3q-3 1-5 4q-3 3-3 6q0 0 0 1q0 0 0 0q0 3 1 5q2 2 5 2q2 0 3-1q2-1 4-3q1-2 2-4q0 0 0 0q0 0 0 0q0 3-1 5q-2 2-4 3q-2 1-4 1q-3 0-5-1q-2-1-3-3q-1-2-1-5q0-3 1-6q2-2 5-4q2-2 6-4q3-1 6-2q3-1 6-1q3 0 6-1q2 0 5 0q3 0 6 0q2 1 5 1q1-1 2-1q1-1 2-1q1-1 1-1q1 0 1 0q0 1-1 1q-1 1-1 1q-1 1-2 2q4 1 7 3q4 2 5 4q1 2 1 5q0 2-1 5q-2 3-5 5q-2 2-6 4q-3 2-6 3q-3 0-6 1q-3 0-6 0q0 0-1 0q0 0 0 0q-2 3-5 6q-2 2-5 5q-3 3-7 5q-4 1-8 1zM170 36q3 0 5-1q3 0 6-1q5-1 9-4q3-3 5-6q3-3 3-6q0-2-1-4q-1-2-3-3q-2-1-3-2q-2-1-4-1q-3 4-6 9q-2 5-5 9q-3 5-6 10zM199 52q-3 0-4-1q-2-2-2-5q0-2 1-5q1-3 3-5q2-2 4-4q2-1 4-1q2 0 3 0q1 1 1 2q0 2-1 4q-2 2-4 3q-1 1-2 1q-1 1-3 1q-1 1-2 1q0 0-1 2q0 1 0 2q0 2 1 3q0 1 2 1q2 0 4-1q1-1 3-3q1-2 2-4q1-1 2-3q0 0 0 1q0 2-1 4q-1 2-3 3q-1 2-3 3q-2 1-4 1zM197 42q1 0 3-1q2-1 4-2q1-1 2-3q1-2 1-3q0-1-1-1q-1 0-2 1q-1 1-3 3q-1 2-2 3q-1 2-2 3zM210 40q0-1 1-3q1-2 1-5q1-3 2-5q0-1 0-2q1 0 1 0q1 0 2 1q1 0 1 2q0 1-1 3q-1 1-3 2q1 0 1 0q1 0 2 0q3 0 5 0q1 0 1 0q0 1-1 2q0 1-1 2q0 1-1 2q-1 2-1 3q-1 2-2 4q0 2 0 3q0 1 1 1q1 0 3-2q2-3 4-8q1 0 1 1q-1 2-2 3q-1 2-2 4q-1 2-3 3q-1 1-2 1q-2 0-3-1q-1-1-1-3q0-2 1-4q1-1 1-3q1-1 2-3q1-1 1-2q0-1-2-1q-1-1-3-1q-1 3-2 4q0 2-1 3q-1 0 0-1zM226 52q-2 0-4-1q-1-2-1-3q0-2 1-3q0-1 1-1l0 0q2-3 3-5q1-3 3-6q1-2 2-3q2-2 4-2q0 0 1 0q1 1 1 1q0 1-1 1q0 0 0-1q-1 0-1 0q-1 0-2 2q-1 1-1 2q0 2 1 3q0 2 1 3q1 1 1 2q1 1 1 3q0 3-1 4q-2 2-3 3l0 0q3 0 5-3q2-3 4-8q1 0 1 1q-1 3-3 5q-1 3-3 4q-2 2-5 2q-1 0-2 0q-1 0-3 0zM225 46q0 1 1 3q1 1 3 2q1-1 2-3q1-2 1-4q0-2-1-4q0-1 0-3q-1-2-1-3q0 0 0-1q0 0 0 0q-1 1-2 3q-1 3-2 5q-1 2-2 3q1 0 1 2zM223 49q0 1 1 2q1 0 2 0q1 0 1 0q-1-1-2-2q-1-1-1-3q0 1 0 2q-1 0-1 1zM245 52q-3 0-4-2q-1-2-1-4q0-2 1-5q1-3 2-5q2-2 4-4q2-1 4-1q3 0 4 2q1 1 1 4q0 2 0 4q-1 2-2 4q1 0 2 0q2 0 3-1q1-1 2-4q1 0 1 1q-1 3-2 4q-2 1-4 1q-2 0-3-1q-1 3-4 5q-2 2-4 2zM246 51q1 0 2-1q2-2 3-3q1-2 1-3q-1-1-1-2q0-1 0-2q0-1 1-1q0-1 1-1q1 0 1 1q1-1 1-1q0-1 0-2q0-1-1-2q0-1-2-1q-1 0-2 1q-2 1-3 3q-1 2-2 4q-1 2-1 3q-1 2-1 3q0 2 1 3q0 1 2 1zM256 52q2-4 4-8q2-4 4-8q1-3 2-3q1-1 2-1q1 0 1 0q1 0 1 0q1 0 1 0q-1 0-2 2q-2 2-3 5q-2 2-3 4q2-1 3-2q1-2 3-3q1-1 3-3q2-1 4-2q2-1 3-1q0 0 1 0q0 0-1 1q-1 2-2 3q-1 2-2 4q-1 3-2 5q0 1-1 3q0 1 0 1q0 1 1 1q0 1 0 1q1 0 3-1q1-1 2-3q1-1 2-3q1-2 2-4q0 0 0 1q0 2-1 4q-1 1-2 3q-2 2-3 3q-2 1-3 1q-2 0-3-1q-1 0-1-3q0 0 0-1q0-1 0-2q1-1 1-2q1-2 3-4q0-1 0-1q0-1 0-1q0 0 0 0q-1 0-2 0q-1 1-3 2q-1 2-3 4q-2 3-5 8q0 1-1 1q0 0-1 0q-1 0-1 0q-1 0-1 0zM295 52q-2 0-3-1q-1 0-1-3q0-1 0-2q1-1 1-2q-1 1-2 3q-1 1-2 2q-1 1-2 2q-2 1-3 1q-1 0-2-1q-1-2-1-4q0-2 1-5q1-3 3-6q2-2 5-4q2-1 5-1q2 0 3 0q1 0 2 1q0 1 0 1q0 1 0 1q0 0-1 0q0-2-2-2q-1 0-3 1q-1 1-3 2q-2 2-4 4q-1 3-2 5q-1 2-1 4q0 2 1 2q2 0 3-1q1-1 3-3q1-2 2-4q1-2 2-3q1-1 1-2q1-2 3-2q0 0 1 1q1 0 1 0q-2 1-3 4q-1 2-2 5q-1 2-1 4q0 2 2 2q0 0 2-2q1-1 2-2q1-2 2-4q1-1 1-3q0 0 1 0q0 1 0 1q0 0 0 0q0 1-1 1q0 1-1 3q-1 2-2 3q-1 2-3 3q-1 1-2 1zM306 52q-2 0-3-1q-1-2-1-3q0-2 0-4q1-2 1-4q1-3 3-7q1-4 3-7q2-4 3-7q2-2 3-4q2-1 3-1q1 0 2 1q0 1 0 2q0 1 0 2q0 2-1 3q-2 5-5 10q-3 4-8 8q0 2-1 4q0 2 0 3q0 4 2 4q2 0 5-3q2-3 4-8q0 0 0 1q1 0 1 0q-1 2-2 4q-1 1-2 3q-2 2-3 3q-2 1-4 1zM307 38q2-2 4-5q2-3 4-6q2-3 3-6q0-1 1-2q0-1 0-1q0-1-1-1q0 0 0 0q-1 1-2 2q-1 1-2 4q-1 2-3 5q-1 3-2 6q-1 3-2 4zM343 55q-2 0-4-1q-3-1-4-2q-1-2-1-4q0-2 2-4q2-2 5-2q4 0 7 2q4 2 7 4q4-3 6-7q3-4 5-9q2-4 5-9q2-4 5-8q1-1 1-2q1 0 1-1q-3-2-6-3q-4-1-8-1q-5 0-9 1q-5 2-8 4q-3 2-4 4q-2 3-2 6q0 2 1 4q1 2 3 3q1 0 3 0q2 0 3 0q2-1 3-2q1-2 1-3q1-1 1-2q0 0 0 0q1 0 1 1q0 2-2 4q-1 2-3 3q-3 1-5 1q-2 0-5-1q-2-1-3-3q-1-2-1-5q0-4 2-7q2-3 6-5q3-3 8-4q5-1 10-1q4 0 8 1q4 1 8 3q2-2 3-3q2-1 4-2q0 0 1 0q0 0 0 0q0 0-1 1q-1 1-2 3q-1 1-2 3q3 2 6 5q3 4 5 8q1 4 1 9q0 5-1 9q-2 4-5 6q-3 3-7 4q-4 1-8 1q-5 0-10-1q-4-1-8-3q-3 2-6 3q-3 2-7 2zM379 18q-2 2-3 5q-2 3-4 7q-3 3-5 7q-2 3-5 7q-2 3-4 5q3 1 7 2q3 2 8 2q6 0 10-3q4-2 6-6q2-4 2-9q0-7-2-12q-3-5-8-9q0 1-1 2q-1 2-1 2zM343 53q3 0 6-1q3-2 5-3q-3-2-6-3q-4-2-6-2q-2 0-3 1q-1 2-1 3q0 2 1 3q2 2 4 2zM400 52q-2 0-3-1q-1-2-1-3q0-1 0-2q0-1 1-2l4-10q0-1 0-1q0-1-1-1q0 0 0-1l3 0q1 0 2 1q0 0 0 0q0 0 0 1q-1 2-2 4q-1 2-2 5q-1 2-2 4q0 2 0 3q0 1 0 1q0 1 1 1q2 0 3-1q1-1 2-3q1-1 2-3q1-2 2-4q0 0 0 1q0 1-1 3q-1 2-2 4q-2 2-3 3q-2 1-3 1zM405 28q-1 0-1-1q-1-1-1-1q0-1 1-2q1-1 2-1q1 0 1 0q1 1 1 2q0 1-1 2q-1 1-2 1zM422 52q-2 0-3-1q-1 0-1-3q0-1 0-2q1-1 1-2q-1 1-2 3q-1 1-2 2q-1 1-2 2q-1 1-3 1q-1 0-2-1q-1-2-1-4q0-2 1-5q1-3 3-6q2-2 5-4q2-1 5-1q2 0 3 0q1 0 2 1q0 1 0 1q0 1 0 1q0 0-1 0q0-2-2-2q-1 0-3 1q-1 1-3 2q-2 2-4 4q-1 3-2 5q-1 2-1 4q0 2 1 2q2 0 3-1q1-1 3-3q1-2 2-4q1-2 2-3q1-1 1-2q1-2 3-2q0 0 1 1q1 0 1 0q-2 1-3 4q-1 2-2 5q-1 2-1 4q0 2 2 2q1 0 2-2q1-1 2-2q1-2 2-4q1-1 1-3q0 0 1 0q0 1 0 1q0 0 0 0q0 1-1 1q0 1-1 3q-1 2-2 3q-1 2-3 3q-1 1-2 1zM430 40q1-1 2-3q0-2 1-5q1-3 1-5q1-1 1-2q1 0 1 0q1 0 2 1q0 0 0 2q0 1-1 3q-1 1-2 2q0 0 1 0q1 0 1 0q3 0 6 0q0 0 0 0q0 1 0 2q-1 1-1 2q0 1-1 2q-1 2-2 3q-1 2-1 4q-1 2-1 3q0 1 1 1q2 0 4-2q2-3 4-8q0 0 0 1q0 2-1 3q-1 2-2 4q-2 2-3 3q-1 1-3 1q-1 0-2-1q-1-1-1-3q0-2 0-4q1-1 2-3q1-1 2-3q0-1 0-2q0-1-1-1q-1-1-3-1q-2 3-2 4q-1 2-1 3q-1 0-1-1zM437 71q-3 0-4-1q-1-1-1-3q0-3 2-5q1-2 4-3q3-2 7-3q4-1 8-2q1-2 2-4q1-3 2-5q1-3 1-4q-1 1-2 3q-1 2-2 4q-2 2-3 3q-2 1-4 1q0 0-1 0q-1-1-2-1q0-1 0-3q0-1 1-3q0-2 1-4q0 0 0 0q0 0 0-1q0 0 0-1q1-1 2-3q0-1 1-2q1-2 1-2q1-1 2-1l4 0q-1 1-1 1q-1 0-2 1q-1 3-2 6q-2 2-3 5q-1 2-1 3q0 1 0 2q0 2 1 2q2 0 4-3q1-2 3-4q2-3 3-6q2-3 3-5q1-2 2-2l4 0q-2 1-3 3q-1 2-2 5q-1 4-2 7q-2 4-3 7q3-1 5-2q2-2 3-4q2-3 4-7q0 0 0 1q-1 3-2 5q-1 2-3 4q-1 1-3 2q-2 2-5 3q-1 3-3 5q-2 3-4 6q-3 2-5 4q-3 1-7 1zM436 70q2 0 4-1q2-1 4-3q2-2 4-4q1-2 2-3q1-1 1-1q0-1 1-2q-3 1-7 2q-3 1-6 2q-3 1-4 4q-2 2-2 3q0 2 1 2q0 1 2 1z"/>';
const SWOOSH = '<defs><linearGradient id="swg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8f63ff" stop-opacity="0"/><stop offset=".5" stop-color="#a678ff"/><stop offset="1" stop-color="#8f63ff" stop-opacity="0"/></linearGradient></defs><path d="M2 8C40 1 100 1 178 6" fill="none" stroke="url(#swg)" stroke-width="3" stroke-linecap="round"/>';
function lockView() {
  const open = async () => { await fpUnlock(); locked = false; boot(); };
  const enter = async () => {
    const pin = await askPin('Kholne ke liye code');
    if (!pin) return;
    await api('/api/unlock', { pin });
    locked = false; boot();
  };
  const fp = button('', open, 'fpbtn');
  fp.append(lineIcon('finger', 38), h('i'), h('span', { textContent: 'Fingerprint' }));
  const code = button('', enter, 'codebtn');
  code.append(svgBox(DOTS, '0 0 42 27', 42, 27), h('span', { className: 'ct' }, h('b', { textContent: 'Code likhein' }), h('small', { textContent: '(4 Digit Pin)' })),
    h('span', { className: 'go' }, lineIcon('arrow', 18)));
  const rule = (text) => h('div', { className: 'lk-or' }, h('span', { textContent: text }));
  const tile = h('div', { className: 'lk-tile' });
  tile.append(svgBox(LOCK_ART, '0 0 120 120', 98, 98));
  const online = navigator.onLine;
  return h('div', { className: 'login lockscreen' }, svgBox(BG_ART, '0 0 831 1893', 0, 0, 'lk-bg'), tile,
    h('h1', null, 'Meri ', h('span', { textContent: 'Diary' })),
    h('div', { className: 'lk-sub' }, h('span', { textContent: 'Fingerprint laga kar kholein' })),
    fp, online && rule('OR'), online && code,
    h('div', { className: 'lk-foot' }, h('div', { className: 'lk-shield' }, lineIcon('shield', 44)), svgBox(TAG_ART, '0 0 471 78', 0, 0, 'lk-tag'), svgBox(SWOOSH, '0 0 180 10', 0, 0, 'lk-swoosh')));
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (locked) lockScreen(); else if (fpStored() && shouldLock()) lockNow();
});
if (fpStored() && shouldLock()) { locked = true; lockScreen(); } else { boot(); }
