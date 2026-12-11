// browser wale bare box ki jagah apne dialog aur chote paighaam
function toast(text, bad) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { className: 'toast' + (bad ? ' bad' : ''), textContent: text });
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

// jawab: Cancel = null, Haan = true, field = likha hua, choices = chuna hua
function sheet(text, { field, choices = [], ok = 'Haan', danger } = {}) {
  return new Promise((resolve) => {
    let answer = null;
    const box = h('dialog', { className: 'sheet' });
    const close = (value) => { answer = value; box.close(); };
    box.append(h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (!field) close(true);
      else if (field.value.trim()) close(field.value.trim());
    } },
    h('p', { textContent: text }), field,
    choices.length && h('div', { className: 'chips' }, choices.map((c) => h('button', { type: 'button', textContent: c, onclick: () => close(c) }))),
    h('div', { className: 'buttons' },
      h('button', { type: 'button', textContent: 'Cancel', onclick: () => close(null) }),
      !choices.length && h('button', { textContent: ok, className: danger ? 'main red' : 'main' }))));
    box.onclose = () => { box.remove(); resolve(answer); };
    box.onclick = (e) => { if (e.target === box) close(null); };
    document.body.append(box);
    box.showModal();
    if (field) field.focus();
  });
}
const askText = (text) => sheet(text, { field: input(''), ok: 'OK' });
// sirf number: phone par number keypad khulta hai, aur 10k / Rs / , jaise akshar likhne hi nahi dete
const numInput = (placeholder = '', value = '') => {
  const field = h('input', { placeholder, value: String(value), inputMode: 'numeric', autocomplete: 'off' });
  field.addEventListener('input', () => { const clean = field.value.replace(/[^0-9]/g, ''); if (clean !== field.value) field.value = clean; });
  return field;
};
const askAmount = (text) => sheet(text, { field: numInput(''), ok: 'OK' });
const askPin = (text, danger) => sheet(text, {
  field: h('input', { type: 'tel', className: 'secret', autocomplete: 'off', placeholder: '••••' }), ok: 'OK', danger,
});
