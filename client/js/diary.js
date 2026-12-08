const utc = (date, options) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
const title = (date) => utc(date, { day: 'numeric', month: 'long', year: 'numeric' });
const weekday = (date) => '#' + utc(date, { weekday: 'long' }).toLowerCase();
let flush = null; // khule note ko foran save karne ke liye

async function diaryList() {
  const list = h('div');
  const more = button('Aur purane', () => next(), '');
  let before = '';
  async function next() {
    const rows = await api('/api/diary?before=' + before);
    list.append(...rows.map((r) => h('div', { className: 'card', onclick: () => openNote(r.date) },
      h('b', { textContent: title(r.date) }), h('div', { className: 'mute', textContent: weekday(r.date) }), h('div', { textContent: r.preview }))));
    if (rows.length) before = rows[rows.length - 1].date;
    more.hidden = rows.length < 30;
  }
  const pick = input('', today(), 'date');
  $('app').replaceChildren(card(button('Aaj ka note likho', () => openNote(today()), 'main'),
    h('p', { className: 'mute', textContent: 'Ya kisi aur tareekh ka:' }), pick, button('Kholo', () => pick.value && openNote(pick.value))), list, more);
  await next();
}

async function openNote(date) {
  if (flush) await flush();
  const note = await api('/api/diary/' + date);
  const key = 'draft-' + date;
  const heading = input('Khaas baatein (bill + jumma + baji ...)', note.heading);
  const body = h('textarea', { placeholder: 'Aaj ki kahani...', value: note.body });
  const status = h('div', { className: 'mute' });
  let dirty = false, timer, chain = Promise.resolve();

  const save = () => (chain = chain.then(async () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    try {
      note.v = (await api('/api/diary/' + date, { heading: heading.value, body: body.value, v: note.v })).v;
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
  heading.oninput = body.oninput = changed;
  flush = save;

  $('app').replaceChildren(
    button('← Diary', async () => { await save(); if (!dirty) draw(); }),
    card(h('b', { textContent: title(date) }), h('div', { className: 'mute', textContent: weekday(date) }), heading, body, status, button('Select kiya lafz jodo', () => linkWord(body))));

  // net band hone se jo reh gaya tha
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(key)); } catch {}
  if (draft && (draft.body !== note.body || draft.heading !== note.heading) && confirm('Is note ka unsaved draft mila. Wapas laayein?')) {
    heading.value = draft.heading;
    body.value = draft.body;
    changed();
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden && flush) flush(); });
