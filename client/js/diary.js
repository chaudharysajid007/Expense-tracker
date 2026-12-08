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
// database kitna bhara: hara, peela (70%), laal (90%)
function storageLine() {
  const text = h('div', { className: 'mute' });
  const fill = h('i');
  const box = h('div', { className: 'storage', hidden: true }, h('div', { className: 'bar' }, fill), text);
  api('/api/storage').then(({ used, limit }) => {
    const pct = Math.min(100, used / limit * 100);
    const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
    fill.style.width = Math.max(1, pct) + '%';
    fill.className = pct >= 90 ? 'full' : pct >= 70 ? 'half' : '';
    text.textContent = 'Database: ' + mb(used) + ' bhara, ' + mb(Math.max(0, limit - used)) + ' baqi (' + (pct < 0.1 ? '0.1% se kam' : pct.toFixed(1) + '%') + ')';
    box.hidden = false;
  }).catch(() => {});
  return box;
}

async function diaryList() {
  const list = h('div');
  const more = button('Aur purane', () => next(), 'wide');
  let before = '';
  async function next() {
    const rows = await api('/api/diary?before=' + before);
    list.append(...rows.map((r) => h('div', { className: 'card day', onclick: () => openNote(r.date) },
      h('div', { className: 'date' }, h('b', { textContent: String(Number(r.date.slice(8))) }), utc(r.date, { month: 'short', year: '2-digit' })),
      h('div', { className: 'text' }, h('div', { textContent: r.preview }),
        h('div', { className: 'mute', textContent: utc(r.date, { weekday: 'long' }) + (r.locked ? ' · 🔒' : '') })))));
    if (rows.length) before = rows[rows.length - 1].date;
    more.hidden = rows.length < 30;
  }
  const pick = input('', today(), 'date');
  const streak = h('div', { className: 'mute' });
  const memory = h('div');
  const waiting = pendingCard();
  $('app').replaceChildren(header('Diary', button('+ Aaj', () => openNote(today()), 'main')), streak, storageLine(), h('p'), ...(waiting ? [waiting] : []), memory, list, more,
    card(h('div', { className: 'mute', textContent: 'Kisi aur tareekh ka note' }), pick,
      h('div', { className: 'buttons' }, button('Kholo', () => pick.value && openNote(pick.value)), button('Backup', backupPage))));
  await next();
  // pichle saal ka yehi din
  const old = (Number(today().slice(0, 4)) - 1) + today().slice(4);
  const note = await api('/api/diary/' + old);
  if (note.v) memory.append(h('div', { className: 'card memory', onclick: () => openNote(old) },
    h('b', { textContent: 'Aaj ke din, 1 saal pehle' }), h('div', { className: 'pre', textContent: note.heading || note.body.slice(0, 120) + '...' })));
  const { days } = await api('/api/streak');
  if (days > 1) streak.textContent = '🔥 ' + days + ' din se roz likh rahe ho';
}

async function openNote(date, query = '') {
  if (flush) await flush();
  flush = null;
  let note;
  try {
    // pehle phone wala likha bhejo, code chahiye ho to editor poochega
    if (draftOf(date) && !draftOf(date).stuck) await push(date).catch((e) => { if (e.offline) throw e; });
    note = await api('/api/diary/' + date);
    if (note.v) remember(date, note);
  } catch (e) {
    if (!e.offline) throw e;
    const copy = draftOf(date) || copyOf(date);
    note = copy ? { ...copy, locked: Boolean(copy.done) } : { v: 0, heading: '', body: '', locked: false };
    if (!copy && date < today()) toast('Is din ka purana likha phone mein nahi. Naya likha neeche judega.');
  }
  if (note.locked || query) await readNote(date, note, query);
  else editNote(date, note);
  scrollTo(0, 0);
  const first = document.querySelector('mark');
  if (first) first.scrollIntoView({ block: 'center' });
}

function matcher(text, dict) {
  const typed = (text.match(TOKEN) || []).map(normal);
  const mains = typed.map((w) => dict[w] || w);
  return { typed, matches: (t) => mains.includes(dict[t] || t) || typed.some((w) => t.startsWith(w)) };
}

// ---------- parhne wala mode ----------
async function readNote(date, note, query) {
  $('tabs').hidden = false;
  const dict = await api('/api/dict').catch(() => ({}));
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
    const { typed, matches } = matcher(find.value, dict);
    heading.replaceChildren(...mark(note.heading, matches));
    let block = false; // ## ke neeche wali lines
    body.replaceChildren(...note.body.split('\n').flatMap((line) => {
      let color = '';
      if (line.startsWith('##')) { color = 'u'; block = true; }
      else if (line.startsWith('*')) color = 'k';
      else if (!line.trim()) block = false;
      if (!color && block && /waa?pis|diye|clear/i.test(line)) color = 'w';
      return [h('span', { className: color }, ...mark(line, matches)), '\n'];
    }));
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
    editNote(date, note, pin, find.value, at);
  });

  $('app').replaceChildren(
    h('div', { className: 'readbar' }, h('div', { className: 'buttons' }, button('← Wapas', () => (offline ? offlineHome() : draw())), edit),
      h('div', { className: 'findbar' }, find, button('▲', () => go(-1)), button('▼', () => go(1)), count)),
    card(h('div', { textContent: title(date) + (note.locked ? ' 🔒' : '') }), h('div', { className: 'mute', textContent: weekday(date) }), heading, h('hr'), body));
  show();
}

// ---------- likhne wala mode ----------
function editNote(date, note, pin = '', query = '', start = 0) {
  const key = 'draft-' + date;
  const before = draftOf(date); // pichli dafa ka reh gaya
  const heading = h('textarea', { className: 'head', rows: 1, placeholder: 'Khaas baatein (bill + jumma + baji ...)', value: note.heading,
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } } });
  const body = h('textarea', { className: 'story', placeholder: 'Aaj ki kahani...', value: note.body });
  const status = h('div', { className: 'mute' });
  let dirty = false, done = false, timer, chain = Promise.resolve();

  const find = input('Is din mein dhoondo', query);
  const count = h('span', { className: 'mute' });
  const layers = [heading, body].map((area) => {
    const back = h('div', { className: 'back' });
    return { area, back, box: h('div', { className: 'hl ' + area.className }, back, area) };
  });
  let dict = {}, marks = [], at = start;
  const current = () => {
    marks.forEach((m, i) => m.classList.toggle('now', i === at));
    count.textContent = !find.value.trim() ? '' : marks.length ? (at + 1) + ' / ' + marks.length : 'nahi mila';
  };
  const paint = () => {
    const { typed, matches } = matcher(find.value, dict);
    for (const { area, back } of layers) back.replaceChildren(...(typed.length ? [...mark(area.value, matches), ' '] : []));
    marks = layers.flatMap(({ back }) => [...back.querySelectorAll('mark')]);
    at = Math.min(at, Math.max(0, marks.length - 1));
    current();
  };
  const jump = () => marks[at]?.scrollIntoView({ block: 'center' });
  const go = (step) => {
    if (!marks.length) return;
    at = (at + step + marks.length) % marks.length;
    current();
    jump();
  };
  find.oninput = () => { at = 0; paint(); };

  // pehle phone mein, phir database mein
  const store = () => {
    const old = draftOf(date);
    try {
      keep(key, { heading: heading.value, body: body.value, v: old?.v ?? note.v, done: done || old?.done, sent: old?.sent });
    } catch { status.textContent = 'Phone mein jagah nahi, screenshot le lein!'; }
  };
  const save = () => (chain = chain.then(async () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    store();
    try {
      const r = await push(date, pin);
      if (r) note.v = r.v;
      if (r?.merged) { heading.value = r.merged.heading; body.value = r.merged.body; paint(); }
      status.textContent = 'Database mein save ho gaya ✓';
    } catch (e) {
      dirty = true;
      status.textContent = e.offline ? '📴 Phone mein save hai. Net aate hi database mein jayega.' : 'SAVE NAHI HUA: ' + e.message;
    }
  }));
  const changed = () => {
    dirty = true;
    status.textContent = 'Likh rahe hain...';
    paint();
    store();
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
  flush.date = date;

  $('app').replaceChildren(
    h('div', { className: 'readbar' }, h('div', { className: 'buttons' },
      button('← Wapas', async () => { await save(); if (!dirty || offline) { flush = null; if (offline) offlineHome(); else draw(); } }),
      button('Done ✓', async () => {
        if (!(heading.value + body.value).trim()) throw new Error('Note khali hai');
        if (!(await sheet('Din mukammal? Note lock ho jayega.', { ok: 'Done' }))) return;
        done = dirty = true;
        await save();
        if (!dirty) await openNote(date, find.value.trim());
        else if (offline) { flush = null; offlineHome(); }
      }, 'main')),
      h('div', { className: 'findbar' }, find,
        h('button', { textContent: '▲', onclick: () => go(-1) }), h('button', { textContent: '▼', onclick: () => go(1) }), count)),
    h('div', { className: 'editor' }, h('b', { textContent: title(date) }), h('div', { className: 'mute', textContent: weekday(date) }), ...layers.map((l) => l.box), status,
      h('div', { className: 'buttons' },
        button('Select kiya lafz jodo', () => linkWord(body)))));

  $('tabs').hidden = true; // likhte waqt poori screen
  paint();
  api('/api/dict').then((d) => { dict = d; paint(); }).catch(() => {}).then(() => { if (query) jump(); });

  // net band hone se jo reh gaya tha
  const draft = before;
  if (draft && (draft.body !== note.body || draft.heading !== note.heading)) {
    sheet('Is note ka unsaved draft mila. Wapas laayein?').then((yes) => {
      if (!yes) return;
      heading.value = draft.heading;
      body.value = draft.body;
      changed();
    });
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden && flush) flush(); });
