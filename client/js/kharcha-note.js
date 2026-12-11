// diary mein ** likho: online kharcha ek dafa mein dono jagah
function kharchaSheet() {
  return new Promise((resolve) => {
    let answer = null;
    const box = h('dialog', { className: 'sheet tall' });
    const amount = numInput('Rakam'), reason = input('Wajah');
    const error = h('div', { className: 'mute' });
    const bank = input('Bank ka naam (khali bhi theek)');
    const chips = h('div', { className: 'chips' }, h('button', { type: 'button', textContent: 'mb', onclick: () => { bank.value = bank.value.trim().toLowerCase() === 'mb' ? '' : 'mb'; } }));
    box.append(h('form', { className: 'pad', onsubmit: (e) => {
      e.preventDefault();
      if (!amountOf(amount.value)) { error.textContent = 'Rakam likhein'; return; }
      answer = { amount: amountOf(amount.value), channel: bank.value.trim(), reason: reason.value.trim() };
      box.close();
    } },
    h('p', { textContent: 'Online kharcha (cash nahi)' }), amount, bank, chips, reason, error,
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
      const { pending } = await getMoney();
      const same = pending.some((e) => e.date === date && e.amount === got.amount && e.reason === got.reason);
      if (!same || (await sheet('Yeh kharcha is din pehle se hai. Phir bhi daalein?'))) {
        addMoney('/api/expenses', { ...got, date });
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
