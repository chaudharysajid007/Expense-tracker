// diary likhte hue udhaar: ek dafa likho, khaate mein bhi aur diary mein bhi
function udhaarSheet(names) {
  return new Promise((resolve) => {
    let answer = null;
    const box = h('dialog', { className: 'sheet tall' });
    const who = input('Naye bande ka naam'), note = input('Wajah'), amount = input('Rakam');
    const error = h('div', { className: 'mute' });
    const choose = (chip, name) => {
      chips.querySelectorAll('button').forEach((c) => c.classList.toggle('on', c === chip));
      who.hidden = Boolean(name);
      who.value = name;
      if (name) note.focus(); else who.focus();
    };
    const chip = (text, name) => h('button', { type: 'button', className: 'name', textContent: text, onclick: (e) => choose(e.target, name) });
    const chips = h('div', { className: 'chips' }, names.map((n) => chip(n, n)), names.length && chip('+ Add new', ''));
    who.hidden = names.length > 0;
    const pick = (sign) => h('button', { type: 'button', className: 'main', textContent: sign > 0 ? 'Udhaar liya' : 'Udhaar waapis', onclick: () => {
      const person = who.value.trim().toLowerCase();
      if (!person || !amountOf(amount.value)) { error.textContent = 'Banda aur rakam zaroori hai'; return; }
      answer = { person, sign, amount: amountOf(amount.value), note: note.value.trim() };
      box.close();
    } });
    box.append(h('div', { className: 'pad' }, chips, who, note, amount, error,
      h('div', { className: 'buttons' }, pick(1), pick(-1)),
      h('button', { type: 'button', className: 'wide', textContent: 'Cancel', onclick: () => box.close() })));
    box.onclose = () => { box.remove(); resolve(answer); };
    document.body.append(box);
    box.showModal();
  });
}

// teen line: pehle kitna tha, aaj kya hua, ab kitna hai
function udhaarBlock(person, before, entry) {
  const old = before.filter((u) => u.sign);
  const total = old.reduce((t, u) => t + u.sign * u.amount, 0);
  const [what, now] = historyText(person, [...old, entry]).split('\n').slice(-2);
  const left = total + entry.sign * entry.amount;
  return [
    total ? '##' + historyText(person, old).split('\n').pop().replace(/^Ab /, '') : '',
    what.replace(/^Phir (.)/, (m, c) => c.toUpperCase()),
    left ? now : 'Udhaar clear ✅',
  ].filter(Boolean).join('\n');
}

let asking = false;
async function udhaarInNote(date, body, saveNote) {
  if (asking) return;
  asking = true;
  const at = body.selectionStart;
  const typed = /(^|\n)##$/.test(body.value.slice(0, at)); // ## likh kar bulaya?
  body.blur();
  try { await addUdhaar(date, body, saveNote, typed ? at : -1); } catch (e) { toast(e.message, true); }
  asking = false;
}

async function addUdhaar(date, body, saveNote, at) {
  const all = (await api('/api/state')).udhaar;
  const got = await udhaarSheet([...new Set(all.map((u) => u.person))]);
  if (!got) return;
  const mine = all.filter((u) => u.person === got.person);
  const same = mine.some((u) => u.date === date && u.sign === got.sign && u.amount === got.amount);
  if (same && !(await sheet('Yeh entry is din pehle se hai. Phir bhi daalein?'))) return;
  await api('/api/udhaar', { ...got, date });
  state = await api('/api/state');
  const before = mine.filter((u) => u.date <= date).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const block = udhaarBlock(got.person, before, { ...got, date }) + '\n';
  // ## wali jagah par, warna aakhir mein
  const head = at < 0 ? (body.value.trimEnd() ? body.value.trimEnd() + '\n\n' : '') : body.value.slice(0, at - 2);
  const tail = at < 0 ? '' : body.value.slice(at).replace(/^\n/, '');
  body.value = head + block + tail;
  body.focus();
  body.selectionStart = body.selectionEnd = head.length + block.length;
  await saveNote();
  toast('Diary aur udhaar dono mein likh diya');
}
