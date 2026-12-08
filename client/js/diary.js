const utc = (date, options) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
const title = (date) => utc(date, { day: 'numeric', month: 'long', year: 'numeric' });
const weekday = (date) => '#' + utc(date, { weekday: 'long' }).toLowerCase();
let flush = null; // khule note ko foran save karne ke liye

// ---------- highlight ----------
const TOKEN = /\d[\d,]*(?:\.\d+)?(?:k(?![a-jl-qs-z])|\s*(?:hazaar|hazar|lakh|lac)(?![a-z]))?|[a-z]+/gi;
function normal(token) {
  const m = /^([\d,.]+)\s*([a-z]*)$/i.exec(token);
  if (!m) return token.toLowerCase();
  const unit = m[2].toLowerCase();
  return String(Math.round(Number(m[1].replace(/,/g, '')) * (!unit ? 1 : unit[0] === 'l' ? 1e5 : 1e3)));
}
function mark(text, matches) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (!matches(normal(m[0]))) continue;
    out.push(text.slice(last, m.index), h('mark', { textContent: m[0] }));
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

// ---------- list ----------
async function diaryList() {
  const list = h('div');
  const more = button('Aur purane', () => next());
  let before = '';
  async function next() {
    const rows = await api('/api/diary?before=' + before);
    list.append(...rows.map((r) => h('div', { className: 'card', onclick: () => openNote(r.date) },
      h('b', { textContent: title(r.date) + (r.locked ? ' 🔒' : '') }), h('div', { className: 'mute', textContent: weekday(r.date) }), h('div', { textContent: r.preview }))));
    if (rows.length) before = rows[rows.length - 1].date;
    more.hidden = rows.length < 30;
  }
  const pick = input('', today(), 'date');
  $('app').replaceChildren(card(button('Aaj ka note', () => openNote(today()), 'main'),
    h('p', { className: 'mute', textContent: 'Ya kisi aur tareekh ka:' }), pick, button('Kholo', () => pick.value && openNote(pick.value)), button('Backup', backupPage)), list, more);
  await next();
}

async function openNote(date, query = '') {
  if (flush) await flush();
  flush = null;
  const note = await api('/api/diary/' + date);
  if (note.locked || query) await readNote(date, note, query);
  else editNote(date, note);
  scrollTo(0, 0);
  const first = document.querySelector('mark');
  if (first) first.scrollIntoView({ block: 'center' });
}

// ---------- parhne wala mode ----------
async function readNote(date, note, query) {
  $('tabs').hidden = false;
  const dict = await api('/api/dict');
  const heading = h('b', { className: 'pre' });
  const body = h('div', { className: 'pre' });
  const count = h('span', { className: 'mute' });
  const find = input('Is din mein dhoondo', query);
  let marks = [], at = 0;

  const go = (step) => {
    if (!marks.length) return;
    marks[at].classList.remove('now');
    at = (at + step + marks.length) % marks.length;
    marks[at].classList.add('now');
    marks[at].scrollIntoView({ block: 'center' });
    count.textContent = (at + 1) + ' / ' + marks.length;
  };
  const show = () => {
    const typed = (find.value.match(TOKEN) || []).map(normal);
    const mains = typed.map((w) => dict[w] || w);
    const matches = (t) => mains.includes(dict[t] || t) || typed.some((w) => w.length > 2 && !/^\d/.test(w) && t.startsWith(w));
    heading.replaceChildren(...mark(note.heading, matches));
    body.replaceChildren(...mark(note.body, matches));
    marks = [...heading.querySelectorAll('mark'), ...body.querySelectorAll('mark')];
    at = 0;
    count.textContent = !typed.length ? '' : marks.length ? '1 / ' + marks.length : 'nahi mila';
    if (marks.length) marks[0].classList.add('now');
  };
  find.oninput = show;

  const edit = button('✎ Edit', async () => {
    let pin = '';
    if (note.locked) {
      pin = (await askPin('Edit karne ke liye code')) || '';
      if (!pin) return;
      await api('/api/unlock', { pin });
    }
    editNote(date, note, pin);
  });

  $('app').replaceChildren(
    h('div', { className: 'buttons' }, button('← Wapas', draw), edit),
    h('div', { className: 'findbar' }, find, button('▲', () => go(-1)), button('▼', () => go(1)), count),
    card(h('div', { textContent: title(date) + (note.locked ? ' 🔒' : '') }), h('div', { className: 'mute', textContent: weekday(date) }), heading, h('hr'), body));
  show();
}

// ---------- likhne wala mode ----------
function editNote(date, note, pin = '') {
  const key = 'draft-' + date;
  const heading = h('textarea', { className: 'head', rows: 1, placeholder: 'Khaas baatein (bill + jumma + baji ...)', value: note.heading,
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } } });
  const body = h('textarea', { className: 'story', placeholder: 'Aaj ki kahani...', value: note.body });
  const status = h('div', { className: 'mute' });
  let dirty = false, done = false, timer, chain = Promise.resolve();

  const save = () => (chain = chain.then(async () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    try {
      note.v = (await api('/api/diary/' + date, { heading: heading.value, body: body.value, v: note.v, pin, done })).v;
      if (!dirty) localStorage.removeItem(key);
      status.textContent = 'Save ho gaya';
    } catch (e) {
      dirty = true;
      status.textContent = 'SAVE NAHI HUA: ' + e.message;
    }
  }));
  const changed = () => {
    dirty = true;
    status.textContent = 'Likh rahe hain...';
    try { localStorage.setItem(key, JSON.stringify({ heading: heading.value, body: body.value })); } catch {}
    clearTimeout(timer);
    timer = setTimeout(save, 1500);
  };
  heading.oninput = changed;
  body.oninput = () => {
    changed();
    if (/(^|\n)\*\*$/.test(body.value.slice(0, body.selectionStart))) kharchaInNote(date, body, async () => { changed(); await save(); });
    if (/(^|\n)##$/.test(body.value.slice(0, body.selectionStart))) udhaarInNote(date, body, async () => { changed(); await save(); });
  };
  flush = save;

  $('app').replaceChildren(
    h('div', { className: 'buttons topbar' },
      button('← Wapas', async () => { await save(); if (!dirty) { flush = null; draw(); } }),
      button('Done ✓', async () => {
        if (!(heading.value + body.value).trim()) throw new Error('Note khali hai');
        if (!(await sheet('Din mukammal? Note lock ho jayega.', { ok: 'Done' }))) return;
        done = dirty = true;
        await save();
        if (!dirty) await openNote(date);
      }, 'main')),
    h('div', { className: 'editor' }, h('b', { textContent: title(date) }), h('div', { className: 'mute', textContent: weekday(date) }), heading, body, status,
      h('div', { className: 'buttons' },
        button('Select kiya lafz jodo', () => linkWord(body)))));

  $('tabs').hidden = true; // likhte waqt poori screen

  // net band hone se jo reh gaya tha
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(key)); } catch {}
  if (draft && (draft.body !== note.body || draft.heading !== note.heading) ) {
    sheet('Is note ka unsaved draft mila. Wapas laayein?').then((yes) => {
      if (!yes) return;
      heading.value = draft.heading;
      body.value = draft.body;
      changed();
    });
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden && flush) flush(); });
