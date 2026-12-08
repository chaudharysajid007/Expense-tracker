// diary mein ** likho: online kharcha ek dafa mein dono jagah
function kharchaSheet() {
  return new Promise((resolve) => {
    let answer = null, channel = '';
    const box = h('dialog', { className: 'sheet tall' });
    const amount = input('Rakam'), reason = input('Wajah');
    const error = h('div', { className: 'mute' });
    const chips = h('div', { className: 'chips' }, ['mb', 'ep', 'jc', 'hbl', 'askari'].map((bank) =>
      h('button', { type: 'button', textContent: bank, onclick: (e) => {
        channel = channel === bank ? '' : bank; // dobara tap = hata do
        chips.querySelectorAll('button').forEach((c) => c.classList.toggle('on', c === e.target && channel !== ''));
      } })));
    box.append(h('form', { className: 'pad', onsubmit: (e) => {
      e.preventDefault();
      if (!amountOf(amount.value)) { error.textContent = 'Rakam likhein'; return; }
      answer = { amount: amountOf(amount.value), channel, reason: reason.value.trim() };
      box.close();
    } },
    h('p', { textContent: 'Online kharcha (cash nahi)' }), amount, chips, reason, error,
    h('button', { className: 'main wide', textContent: 'Add' }),
    h('button', { type: 'button', className: 'wide', textContent: 'Cancel', onclick: () => box.close() })));
    box.onclose = () => { box.remove(); resolve(answer); };
    document.body.append(box);
    box.showModal();
    amount.focus();
  });
}

async function kharchaInNote(date, body, saveNote) {
  if (asking) return;
  asking = true;
  const at = body.selectionStart;
  body.blur();
  try {
    const got = await kharchaSheet();
    if (got) {
      const { pending } = await api('/api/state');
      const same = pending.some((e) => e.date === date && e.amount === got.amount && e.reason === got.reason);
      if (!same || (await sheet('Yeh kharcha is din pehle se hai. Phir bhi daalein?'))) {
        await api('/api/expenses', { ...got, date });
        state = await api('/api/state');
        const line = '*' + [got.amount + 'rs', got.channel, got.reason].filter(Boolean).join(' ') + '\n';
        const head = body.value.slice(0, at - 2); // ** hata kar wahin likho
        body.value = head + line + body.value.slice(at).replace(/^\n/, '');
        body.focus();
        body.selectionStart = body.selectionEnd = head.length + line.length;
        await saveNote();
        toast('Diary aur kharcha dono mein likh diya');
      }
    }
  } catch (e) { toast(e.message, true); }
  asking = false;
}
