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
      h('div', { className: 'date' + (r.flag ? ' flag' : '') }, h('b', { textContent: String(Number(r.date.slice(8))) }), utc(r.date, { month: 'short', year: '2-digit' })),
      h('div', { className: 'text' }, h('div', { textContent: r.preview }),
        h('div', { className: 'mute', textContent: utc(r.date, { weekday: 'long' }) })))));
    if (rows.length) before = rows[rows.length - 1].date;
    more.hidden = rows.length < 30;
  }
  const pick = input('', today(), 'date');
  const streak = h('div', { className: 'mute' });
  const memory = h('div');
  const waiting = pendingCard();
  $('app').replaceChildren(header('Diary', button('+ Aaj', () => openNote(today()), 'main')), streak, storageLine(), h('p'), ...(waiting ? [waiting] : []), memory, list, more,
    card(h('div', { className: 'mute', textContent: 'Kisi aur tareekh ka note' }), pick,
      h('div', { className: 'buttons' }, button('Kholo', () => pick.value && openNote(pick.value)), button('Backup', () => backupPage()))));
  await next();
  // pichle saal ka yehi din
  const old = (Number(today().slice(0, 4)) - 1) + today().slice(4);
  const note = await api('/api/diary/' + old);
  if (note.v) memory.append(h('div', { className: 'card memory', onclick: () => openNote(old) },
    h('div', { className: 'mem-box' }, lineIcon('history', 20), h('b', { textContent: '1 saal' })),
    h('div', null, h('div', { className: 'mem-lab', textContent: 'Aaj ke din, 1 saal pehle' }), h('div', { className: 'pre', textContent: note.heading || note.body.slice(0, 120) + '...' }))));
  const { days } = await api('/api/streak');
  if (days > 1) streak.replaceChildren(h('span', { className: 'fire', textContent: '🔥' }), ' ' + days + ' din se roz likh rahe ho');
}

async function openNote(date, query = '', fromPop = false) {
  if (!fromPop) pushNav({ screen: 'note', date, query });
  if (flush) await flush();
  flush = null;
  // 2 din se purana note phone ki copy se foran, peeche se naya mangwao
  const cached = date <= daysAgo(2) && !draftOf(date) && copyOf(date);
  if (cached) {
    api('/api/diary/' + date).then((n) => { if (n.v) remember(date, n); }).catch(() => {});
    await readNote(date, { ...cached, locked: cached.locked ?? true, fromCopy: true }, query);
    scrollTo(0, 0);
    document.querySelector('mark')?.scrollIntoView({ block: 'center' });
    return;
  }
  let note;
  try {
    // pehle phone wala likha bhejo, code chahiye ho to editor poochega
    if (draftOf(date) && !draftOf(date).stuck) await push(date).catch((e) => { if (e.offline) throw e; });
    note = await api('/api/diary/' + date);
    if (note.v) remember(date, note);
  } catch (e) {
    if (!e.offline) throw e;
    const copy = draftOf(date) || copyOf(date);
    note = copy ? { ...copy, locked: Boolean(copy.done) || (!draftOf(date) && date <= daysAgo(2)) } : { v: 0, heading: '', body: '', locked: false };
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
  const look = (w) => (Object.hasOwn(dict, w) ? dict[w] : w); // 'constructor' jaisa lafz na bigaare
  const mains = typed.map(look);
  return { typed, matches: (t) => mains.includes(look(t)) || typed.some((w) => t.startsWith(w)) };
}

// keyboard band na ho: button dabane se cursor wahin rahe
const stay = (props) => h('button', { type: 'button', onpointerdown: (e) => e.preventDefault(), onmousedown: (e) => e.preventDefault(), ...props });

// naam ke saath copy ka button, copy hone par tick
function copyRow(label, text, mk) {
  let timer, hold;
  const copy = stay({ className: 'copy', textContent: '📋', ariaLabel: label + ' copy karo', onclick: async () => {
    if (hold && hold.held()) return; // lamba dabaya tha: copy nahi, sirf mark
    if (!text().trim()) return toast(label + ' khali hai', true);
    try { await navigator.clipboard.writeText(text()); } catch { return toast('Copy nahi hua', true); }
    copy.textContent = '✓';
    clearTimeout(timer);
    timer = setTimeout(() => (copy.textContent = '📋'), 1500);
  } });
  if (mk) hold = holdMark(copy, mk);
  return h('div', { className: 'copyrow' }, h('span', { className: 'mute', textContent: label }), copy);
}

// Heading ke copy button ko lamba dabao to adhoori mark (laal), dobara lamba dabao to hat jaye
function holdMark(btn, mk) {
  let timer, held = false, working = false, x = 0, y = 0;
  const paint = () => {
    btn.classList.toggle('flag', Boolean(mk.note.flag));
    btn.ariaLabel = 'Heading copy karo. Lamba dabao to adhoori mark' + (mk.note.flag ? ' (mark hai)' : '');
  };
  mk.paint = paint;
  const stop = () => clearTimeout(timer);
  const fire = async () => {
    held = true;
    if (working) return;
    working = true;
    navigator.vibrate?.(30);
    const want = !mk.note.flag;
    try {
      if (mk.before) await mk.before();
      await api('/api/diary-flag/' + mk.date, { flag: want });
      mk.note.flag = want;
      const copy = copyOf(mk.date);
      if (copy) { try { keep('note-' + mk.date, { ...copy, flag: want }); } catch {} }
      paint();
      toast(want ? 'Adhoori mark ho gaya' : 'Mark hata diya');
    } catch (e) { toast(e.offline ? 'Net nahi hai, baad mein mark karo' : e.message, true); }
    working = false;
  };
  btn.addEventListener('pointerdown', (e) => { held = false; x = e.clientX; y = e.clientY; stop(); timer = setTimeout(fire, 600); });
  btn.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10) stop(); });
  for (const name of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(name, stop);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  paint();
  return { held: () => { const was = held; held = false; return was; } };
}

// cursor hamesha upar wali patti aur neeche keyboard wali patti ke beech dikhe
function revealCaret(el) {
  if (!el || el.tagName !== 'TEXTAREA' || !el.closest('.editor') || document.activeElement !== el) return;
  const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  const mirror = document.createElement('div');
  for (const p of ['boxSizing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'wordSpacing', 'tabSize']) mirror.style[p] = cs[p];
  Object.assign(mirror.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', width: r.width + 'px', height: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
  mirror.textContent = el.value.slice(0, el.selectionEnd);
  const mark = document.createElement('span');
  mark.textContent = '|';
  mirror.append(mark);
  document.body.append(mirror);
  const line = parseFloat(cs.lineHeight) || 24;
  const y = r.top + mark.offsetTop - el.scrollTop;
  mirror.remove();
  const view = window.visualViewport, bar = document.querySelector('.readbar'), kbar = document.querySelector('.kbar');
  const top = (bar ? bar.getBoundingClientRect().bottom : 0) + 6;
  const seen = view ? Math.min(innerHeight, view.height + view.offsetTop) : innerHeight;
  const bottom = (kbar ? Math.min(kbar.getBoundingClientRect().top, seen - kbar.offsetHeight) : seen) - 14;
  if (y + line > bottom) scrollBy(0, y + line - bottom);
  else if (y < top) scrollBy(0, y - top);
}
const revealSoon = (el) => { requestAnimationFrame(() => revealCaret(el)); setTimeout(() => revealCaret(el), 150); setTimeout(() => revealCaret(el), 400); };
window.visualViewport?.addEventListener('resize', () => revealSoon(document.activeElement));

// likhne wali patti keyboard ke upar chipki rahe
function placeBar() {
  const bar = document.querySelector('.kbar');
  const view = window.visualViewport;
  if (bar && view) bar.style.bottom = Math.max(0, innerHeight - view.height - view.offsetTop) + 'px';
}
window.visualViewport?.addEventListener('resize', placeBar);
window.visualViewport?.addEventListener('scroll', placeBar);

// ---------- parhne wala mode ----------
async function readNote(date, note, query) {
  $('tabs').hidden = false;
  const dict = await api('/api/dict').catch(() => ({}));
  const heading = h('b', { className: 'pre' });
  const body = h('div', { className: 'pre' });
  const count = h('span', { className: 'mute' });
  const find = input('Is din mein dhoondo', query);
  const mk = { date, note };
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
    if (note.fromCopy) { note = await api('/api/diary/' + date); if (note.v) remember(date, note); } // asli taaza note
    let pin = '';
    if (note.locked) {
      pin = (await askPin('Edit karne ke liye code')) || '';
      if (!pin) return;
      await api('/api/unlock', { pin });
    }
    editNote(date, note, pin, find.value, at);
  });

  $('app').replaceChildren(
    h('div', { className: 'readbar' }, h('div', { className: 'buttons' }, button('← Wapas', () => history.back()), edit),
      h('div', { className: 'findbar' }, find, button('▲', () => go(-1)), button('▼', () => go(1)), count)),
    card(h('div', { textContent: title(date) + (note.locked ? ' 🔒' : '') }), h('div', { className: 'mute', textContent: weekday(date) }),
      copyRow('Heading', () => note.heading, mk), heading, h('hr'), copyRow('Diary', () => note.body), body));
  show();
  // phone ki purani copy dikh rahi ho to nishan server se taaza karo
  if (note.fromCopy) api('/api/diary/' + date).then((n) => { if (n.v) { note.flag = n.flag; mk.paint(); } }).catch(() => {});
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
      keep(key, { heading: heading.value, body: body.value, v: old?.v ?? note.v, done: done || old?.done, sent: old?.sent, base: old ? old.base : { heading: note.heading, body: note.body } });
    } catch { status.textContent = 'Phone mein jagah nahi, screenshot le lein!'; }
  };
  const save = () => (chain = chain.then(async () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    store();
    try {
      const sent = { heading: heading.value, body: body.value };
      const r = await push(date, pin);
      if (r) { note.v = r.v; note.heading = r.merged ? r.merged.heading : sent.heading; note.body = r.merged ? r.merged.body : sent.body; }
      if (r?.merged) { heading.value = r.merged.heading; body.value = r.merged.body; paint(); reset(); }
      status.textContent = 'Database mein save ho gaya ✓';
    } catch (e) {
      dirty = true;
      status.textContent = e.offline ? '📴 Phone mein save hai. Net aate hi database mein jayega.' : 'SAVE NAHI HUA: ' + e.message;
    }
  }));
  let past = [], pos = 0, typedAt = 0, typedIn = '';
  const snap = () => ({ h: heading.value, b: body.value });
  const same = (x, y) => x.h === y.h && x.b === y.b;
  const dim = () => {
    undo.classList.toggle('off', pos === 0);
    redo.classList.toggle('off', pos === past.length - 1);
  };
  const reset = () => { past = [snap()]; pos = 0; typedAt = 0; dim(); };
  // lagataar likha hua ek hi qadam gina jaye
  const record = (field, money) => {
    const now = { ...snap(), money };
    if (same(now, past[pos])) return;
    past.length = pos + 1;
    if (field && pos > 0 && field === typedIn && Date.now() - typedAt < 800 && !past[pos].money) past[pos] = now;
    else { past.push(now); pos++; }
    typedAt = Date.now();
    typedIn = field;
    dim();
  };
  const jumpTo = (step) => {
    const to = past[pos + step];
    if (!to) return;
    const from = past[pos];
    pos += step;
    typedAt = 0;
    const area = to.h !== from.h && to.b === from.b ? heading : body;
    const old = area === heading ? from.h : from.b, text = area === heading ? to.h : to.b;
    // cursor wahan jahan badlaav hua
    let start = 0, end = 0;
    const short = Math.min(old.length, text.length);
    while (start < short && old[start] === text[start]) start++;
    while (end < short - start && old[old.length - 1 - end] === text[text.length - 1 - end]) end++;
    heading.value = to.h;
    body.value = to.b;
    area.focus();
    area.selectionStart = area.selectionEnd = text.length - end;
    dim();
    commit();
    if (step < 0 && from.money) toast('Sirf diary se hata. Kharcha/udhaar wahan se alag mitayein.');
  };

  // ** ya ## : likh kar, ya patti ke button se
  const addLine = async (sign, typed) => {
    const run = sign === '**' ? kharchaInNote : udhaarInNote;
    const original = body.value;
    if (!typed) {
      // jis line par ho us ke neeche
      const found = original.indexOf('\n', body.selectionStart);
      const end = found < 0 ? original.length : found;
      const mark = (end && original[end - 1] !== '\n' ? '\n' : '') + sign;
      body.value = original.slice(0, end) + mark + original.slice(end);
      body.selectionStart = body.selectionEnd = end + mark.length;
    }
    const at = body.selectionStart;
    const clean = body.value.slice(0, at - 2) + body.value.slice(at);
    let used = false;
    await run(date, body, async () => {
      used = true;
      if (typed) past[pos] = { h: heading.value, b: clean };
      record('', true);
      commit();
      await save();
    });
    if (!used && !typed) body.value = original; // cancel kiya to nishan hata do
  };

  const commit = () => {
    dirty = true;
    status.textContent = 'Likh rahe hain...';
    paint();
    store();
    clearTimeout(timer);
    timer = setTimeout(save, 1500);
  };
  const changed = (field) => { record(field); commit(); };
  heading.oninput = () => changed('h');
  body.oninput = () => {
    changed('b');
    if (/(^|\n)\*\*$/.test(body.value.slice(0, body.selectionStart))) addLine('**', true);
    if (/(^|\n)##$/.test(body.value.slice(0, body.selectionStart))) addLine('##', true);
  };
  const undo = stay({ textContent: '↶', ariaLabel: 'Undo', onclick: () => jumpTo(-1) });
  const redo = stay({ textContent: '↷', ariaLabel: 'Redo', onclick: () => jumpTo(1) });
  const bar = h('div', { className: 'kbar' }, undo, redo, h('span'),
    stay({ textContent: '**', ariaLabel: 'Kharcha', onclick: () => addLine('**') }),
    stay({ textContent: '##', ariaLabel: 'Udhaar', onclick: () => addLine('##') }));
  reset();
  flush = save;
  flush.date = date;
  for (const area of [heading, body]) for (const ev of ['input', 'keyup', 'click', 'focus']) area.addEventListener(ev, () => revealSoon(area));

  $('app').replaceChildren(
    h('div', { className: 'readbar' }, h('div', { className: 'buttons' },
      button('← Wapas', async () => { await save(); if (!dirty || offline) { flush = null; history.back(); } }),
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
    h('div', { className: 'editor' }, h('b', { textContent: title(date) }), h('div', { className: 'mute', textContent: weekday(date) }), copyRow('Heading', () => heading.value, { date, note, before: () => save() }), layers[0].box, copyRow('Diary', () => body.value), layers[1].box, status,
      h('div', { className: 'buttons' },
        button('Select kiya lafz jodo', async () => { await linkWord(body); dict = await api('/api/dict').catch(() => dict); paint(); }))), bar);

  $('tabs').hidden = true; // likhte waqt poori screen
  placeBar();
  paint();
  api('/api/dict').then((d) => { dict = d; paint(); }).catch(() => {}).then(() => { if (query) jump(); });

  // net band hone se jo reh gaya tha
  const draft = before;
  if (draft && (draft.body !== note.body || draft.heading !== note.heading)) {
    sheet('Is note ka unsaved draft mila. Wapas laayein?').then((yes) => {
      if (!yes) return;
      heading.value = draft.heading;
      body.value = draft.body;
      changed('');
    });
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden && flush) flush(); });
