const $ = (id) => document.getElementById(id);
const money = (n) => 'Rs ' + Number(n).toLocaleString('en-US');
// 2026-12-08 -> 8 Dec 26
const shortDate = (d) => Number(d.slice(8)) + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(2, 4);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
let state, tab = 'kharcha', person = null, editing = null, salary = 0, picked = [], busy = false;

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
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401 && url !== '/api/login') showLogin();
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Error');
  return j;
}
async function load() { state = await api('/api/state'); draw(); }
async function send(url, body) { await api(url, body); editing = null; await load(); }

// "2k", "10,000rs", "2 lakh" sab chalte hain
function amountOf(text) {
  const m = String(text).toLowerCase().replace(/,/g, '').trim().match(/^(\d+(?:\.\d+)?)\s*(k|hazar|hazaar|lac|lakh)?\s*(rs)?$/);
  return m ? Math.round(m[1] * (!m[2] ? 1 : m[2][0] === 'l' ? 1e5 : 1e3)) : 0;
}

function showLogin() {
  $('tabs').hidden = true;
  const email = input('Email', '', 'email');
  const pass = input('Password', '', 'password');
  $('app').replaceChildren(card(h('h2', { textContent: 'Login' }), email, pass, button('Login', async () => {
    await api('/api/login', { email: email.value, password: pass.value });
    await load();
  }, 'main')));
}

function draw() {
  $('tabs').hidden = false;
  $('tabs').replaceChildren(...['diary', 'kharcha', 'udhaar', 'search'].map((t) =>
    h('button', { textContent: t[0].toUpperCase() + t.slice(1), className: tab === t ? 'on' : '',
      onclick: () => { tab = t; person = null; editing = null; salary = 0; picked = []; draw(); } })));
  if (tab === 'diary') return diaryList();
  if (tab === 'search') return searchPage();
  const page = tab === 'kharcha' ? kharcha() : person ? personPage() : people();
  $('app').replaceChildren(...page.filter(Boolean));
}

/* ---------- Kharcha ---------- */
function expenseForm(e) {
  const amount = input('Rakam', e.amount);
  const channel = input('Bank (mb, ep, jc...) ya khali', e.channel);
  const reason = input('Wajah', e.reason);
  const date = input('', e.id ? e.date : today(), 'date');
  return card(amount, channel, reason, date, h('div', { className: 'buttons' },
    button('Save', () => send('/api/expenses', { id: e.id, pin: e.pin, amount: amountOf(amount.value), channel: channel.value, reason: reason.value, date: date.value }), 'main'),
    e.id && button('Delete', async () => { if (await sheet('Yeh kharcha delete karein?', { ok: 'Delete', danger: true })) await send('/api/expenses/delete', { id: e.id, pin: e.pin }); }, 'danger'),
    button('Cancel', () => { editing = null; draw(); })));
}

// Keep wala andaaz: "34,500rs suits baji ky mb"
const BANKS = { Meezan: 'mb', Easypaisa: 'ep', JazzCash: 'jc', HBL: 'hbl', Askari: 'askari' };
const kharchaLine = (e) => [(e.amount >= 10000 ? e.amount.toLocaleString('en-US') : e.amount) + 'rs', e.reason, BANKS[e.channel]].filter(Boolean).join(' ');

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
  const total = state.pending.reduce((t, e) => t + e.amount, 0);
  const line = input('1875rs mb idc');
  const rows = state.pending.map((e, i) => h('div', { className: 'row', onclick: async () => {
    if (!state.wallet) return toast('Jama salary 0 hai. Pehle salary daalein.', true);
    const cut = Math.min(state.wallet, e.amount);
    if (!(await sheet((e.reason || 'Kharcha') + ': ' + money(cut) + ' salary se kaatein?', { ok: 'Kaato' }))) return;
    try { await send('/api/pay', { id: e.id, v: state.v }); } catch (err) { toast(err.message, true); }
  } },
  h('span', { className: 'num', textContent: String(i + 1) }),
  h('div', { className: 'text' }, h('b', { textContent: kharchaLine(e).split(' ')[0] }), ' ' + kharchaLine(e).split(' ').slice(1).join(' ')),
  h('div', null,
    h('button', { textContent: '✎', onclick: async (ev) => {
      ev.stopPropagation();
      const pin = await askPin('Edit karne ke liye code');
      if (!pin) return;
      try { await api('/api/unlock', { pin }); } catch (err) { return toast(err.message, true); }
      editing = { ...e, pin };
      draw();
      scrollTo(0, 0);
    } }))));
  const salaryInput = input('Salary kitni aayi?');
  const last = state.lastSalary;
  return [
    card(h('div', { className: 'mute', textContent: 'Baaqi kharche' }), h('div', { className: 'total', textContent: money(total) }),
      h('div', { className: 'mute', textContent: 'Jama salary' }), h('div', { className: 'total', textContent: money(state.wallet) })),
    editing ? expenseForm(editing) : card(line, button('Add', async () => { editing = await api('/api/parse', { line: line.value }); draw(); }, 'main')),
    rows.length && card(h('div', { className: 'mute', textContent: 'Kaatne ke liye line par tap karein' }), rows),
    card(salaryInput, h('div', { className: 'buttons' }, button('Salary jama', async () => {
      const salary = amountOf(salaryInput.value);
      if (!salary) throw new Error('Salary likhein');
      await send('/api/salary', { salary });
    }, 'main'),
    button('Auto kaato', autoCut, 'main')),
    state.canUndo && button('Auto katoti wapas lo', async () => {
      const pin = await askPin('Aakhri auto katoti wapas lene ke liye code');
      if (pin) await send('/api/pay/auto/undo', { pin });
    }, 'wide'), last && button('Aakhri salary hatao', async () => {
      if (await sheet(money(last.salary) + ' (' + shortDate(last.date) + ') hatayein?', { ok: 'Hatao', danger: true })) await send('/api/salary/undo', {});
    }, 'danger wide')),
    button('Logout', async () => { await api('/api/logout', {}); showLogin(); }),
  ];
}

/* ---------- Udhaar ---------- */
const balance = (name) => state.udhaar.filter((u) => u.person === name).reduce((t, u) => t + u.sign * u.amount, 0);
const status = (n) => (n > 0 ? 'Ny deny hai ' + money(n) : n < 0 ? 'Ky mery paas ' + money(-n) : 'Hisaab clear');

function people() {
  const names = [...new Set(state.udhaar.map((u) => u.person))];
  const fresh = input('Naye bande ka naam');
  return [
    names.length && card(names.map((n) => h('div', { className: 'row', onclick: () => { person = n; draw(); } },
      h('span', { className: 'name', textContent: n }), h('b', { textContent: status(balance(n)) })))),
    card(fresh, button('Naya banda', () => { person = fresh.value.trim().toLowerCase(); if (person) draw(); }, 'main')),
  ];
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

async function copyHistory(name, log) {
  await navigator.clipboard.writeText(historyText(name, log));
  toast('History copy ho gayi');
}

function personPage() {
  const e = editing || {};
  const amount = input('Rakam', e.amount || '');
  const note = input('Kya hua? (note)', e.note);
  const date = input('', e.date || today(), 'date');
  const save = (sign) => () => send('/api/udhaar', { id: e.id, person, sign, amount: amountOf(amount.value), note: note.value, date: date.value });
  const total = balance(person);
  const newTotal = input('Naya total (jaise 5000 ya -400)');
  const log = state.udhaar.filter((u) => u.person === person).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  return [
    button('← Sab log', () => { person = null; editing = null; draw(); }),
    card(h('h2', { className: 'name', textContent: person }), h('div', { className: 'total', textContent: status(total) })),
    log.length && card(log.map((u) => h('div', { className: 'row', onclick: () => { editing = u; draw(); } },
      h('div', null, h('div', { textContent: u.note || (u.sign > 0 ? 'Udhaar' : 'Waapis') }), h('div', { className: 'mute', textContent: shortDate(u.date) })),
      h('b', { textContent: u.sign ? (u.sign > 0 ? '+ ' : '− ') + money(u.amount) : 'note' })))),
    card(e.id && h('p', { textContent: 'Edit: qism wala button dabayein' }), amount, note, date, h('div', { className: 'buttons' },
      button('+ Udhaar', save(1), 'main'), button('− Waapis', save(-1), 'main'), button('Sirf note', save(0))),
      e.id && h('div', { className: 'buttons' },
        button('Delete', async () => { const pin = await askPin('Yeh entry delete karne ke liye code', true); if (pin) await send('/api/udhaar/delete', { id: e.id, pin }); }, 'danger'),
        button('Cancel', () => { editing = null; draw(); }))),
    card(newTotal, button('Set', async () => {
      const text = newTotal.value.trim();
      const target = amountOf(text.replace(/^-/, '')) * (text.startsWith('-') ? -1 : 1);
      if (!target && text !== '0') throw new Error('Total likhein');
      const diff = target - total;
      if (!diff) return;
      const pin = await askPin(person + ' ka total badalne ke liye code');
      if (pin) await send('/api/udhaar', { person, sign: Math.sign(diff), amount: Math.abs(diff), note: 'Total haath se set kiya', pin });
    })),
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

load().catch(() => {});
