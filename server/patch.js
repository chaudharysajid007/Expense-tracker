const fs = require('fs');
const file = 'client/js/diary.js', css = 'client/css/style.css';
function change(from, to) {
  const s = fs.readFileSync(file, 'utf8');
  if (s.includes(to)) return;
  if (!s.includes(from)) throw new Error('Jagah nahi mili: ' + from);
  fs.writeFileSync(file, s.replace(from, () => to));
}
change("const heading = input('Khaas baatein (bill + jumma + baji ...)', note.heading);",
  "const heading = h('textarea', { className: 'head', rows: 1, placeholder: 'Khaas baatein (bill + jumma + baji ...)', value: note.heading,\n    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } } });");
change("h('textarea', { placeholder: 'Aaj ki kahani...', value: note.body })", "h('textarea', { className: 'story', placeholder: 'Aaj ki kahani...', value: note.body })");
change("h('div', { className: 'buttons' },\n      button('← Wapas', async () =>", "h('div', { className: 'buttons topbar' },\n      button('← Wapas', async () =>");
change("card(h('b', { textContent: title(date) })", "h('div', { className: 'editor' }, h('b', { textContent: title(date) })");
change("// net band hone se jo reh gaya tha", "$('tabs').hidden = true; // likhte waqt poori screen\n\n  // net band hone se jo reh gaya tha");
change("const dict = await api('/api/dict');\n  const heading", "$('tabs').hidden = false;\n  const dict = await api('/api/dict');\n  const heading");
if (!fs.readFileSync(css, 'utf8').includes('.editor textarea')) {
  fs.appendFileSync(css, `.topbar { position: sticky; top: 0; z-index: 2; padding: 8px 0; background: var(--bg); }
.editor textarea { display: block; border: 0; border-radius: 0; background: transparent; padding: 8px 0; resize: none; outline: none; field-sizing: content; }
.editor textarea.head { min-height: 0; font-size: 18px; font-weight: 600; line-height: 1.45; border-bottom: 1px solid var(--line); padding-bottom: 12px; margin-bottom: 8px; }
.editor textarea.story { min-height: 65vh; font-size: 17px; line-height: 1.7; }
`);
}
console.log('Ho gaya');
