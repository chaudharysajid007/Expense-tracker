const $ = (id) => document.getElementById(id);
const money = (n) => 'Rs ' + Number(n).toLocaleString('en-US');
let state;

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props || {});
  kids.flat().forEach((k) => e.append(k));
  return e;
}

async function api(url, body) {
  const opt = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined;
  const r = await fetch(url, opt);
  if (r.status === 401 && url !== '/api/login') showLogin();
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Error');
  return j;
}

const guard = (fn) => async () => {
  try { await fn(); } catch (e) { alert(e.message); }
};

function expenseBox() {
  const input = h('input', { placeholder: '1875rs mb idc' });
  const prev = h('div');
  const btn = h('button', { textContent: 'Samjho', onclick: guard(async () => {
    const p = await api('/api/parse', { kind: 'expense', line: input.value });
    const a = h('input', { type: 'number', value: p.amount });
    const c = h('input', { value: p.channel, placeholder: 'channel' });
    const r = h('input', { value: p.reason, placeholder: 'wajah' });
    prev.replaceChildren(a, c, r, h('button', { textContent: 'Save', onclick: guard(async () => {
      await api('/api/expenses', { amount: +a.value, channel: c.value, reason: r.value });
      await load();
    }) }));
  }) });
  return h('section', {}, h('h2', { textContent: 'Kharcha (sirf online)' }), input, btn, prev);
}

function pendingBox() {
  const rows = state.pending.map((e) => h('div', { className: 'row' },
    h('span', { textContent: e.date + '  ' + e.channel + '  ' + e.reason }),
    h('b', { textContent: money(e.amount) })));
  const sal = h('button', { textContent: 'Salary aayi', onclick: guard(async () => {
    const s = parseInt(prompt('Salary kitni aayi?'), 10);
    if (!s) return;
    const plan = await api('/api/salary', { salary: s, confirm: false });
    const msg = 'Salary ' + money(plan.salary) + '\nKatenge: ' + money(plan.settledTotal) + ' (' + plan.settledCount + ' entries)\nBachat: ' + money(plan.left) + '\nAage baaqi: ' + money(plan.stillPending) + '\nKaat dun?';
    if (confirm(msg)) {
      await api('/api/salary', { salary: s, confirm: true });
      await load();
    }
  }) });
  return h('section', {}, h('h2', { textContent: 'Baaqi kharche: ' + money(state.pendingTotal) }), rows, sal);
}

function udhaarBox() {
  const input = h('input', { placeholder: 'baji 400 package' });
  const send = (sign) => guard(async () => {
    const p = await api('/api/parse', { kind: 'udhaar', line: input.value });
    const txt = p.person + ' | ' + money(p.amount) + ' | ' + (sign > 0 ? 'unhon ne dene hain' : 'unhon ne diye') + ' | ' + p.note + '\nSave?';
    if (!confirm(txt)) return;
    await api('/api/udhaar', { person: p.person, amount: p.amount, sign, note: p.note });
    await load();
  });
  return h('section', {}, h('h2', { textContent: 'Udhaar' }), input,
    h('button', { textContent: 'Unhon ne dene hain (+)', onclick: send(1) }),
    h('button', { textContent: 'Unhon ne diye (-)', onclick: send(-1) }));
}

function peopleBox() {
  const log = h('div');
  const rows = state.people.map((p) => h('div', { className: 'row', onclick: guard(async () => {
    const items = await api('/api/udhaar/' + encodeURIComponent(p.name));
    log.replaceChildren(h('h3', { textContent: p.name }), ...items.map((u) =>
      h('div', { className: 'row' }, h('span', { textContent: u.date + '  ' + (u.sign > 0 ? '+' : '-') + '  ' + u.note }), h('b', { textContent: money(u.amount) }))));
  }) }, h('span', { textContent: p.name }),
  h('b', { textContent: (p.balance >= 0 ? 'unhon ne dene hain ' : 'mujhe dene hain ') + money(Math.abs(p.balance)) })));
  return h('section', {}, h('h2', { textContent: 'Log' }), rows, log);
}

async function load() {
  state = await api('/api/state');
  $('app').replaceChildren(expenseBox(), pendingBox(), udhaarBox(), peopleBox(), logoutButton());
}
load().catch(() => {});
function showLogin() {
  const email = h('input', { type: 'email', placeholder: 'Email' });
  const pass = h('input', { type: 'password', placeholder: 'Password' });
  const btn = h('button', { textContent: 'Login', onclick: guard(async () => {
    await api('/api/login', { email: email.value, password: pass.value });
    await load();
  }) });
  $('app').replaceChildren(h('section', {}, email, pass, btn));
}

function logoutButton() {
  return h('button', { textContent: 'Logout', onclick: guard(async () => {
    await api('/api/logout', {});
    showLogin();
  }) });
}
