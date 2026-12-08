let lastQuery = '';

async function searchPage() {
  const q = input('Search: baji package 400', lastQuery);
  const out = h('div');
  const run = async () => {
    lastQuery = q.value.trim();
    if (!lastQuery) return;
    const count = h('p', { className: 'mute', textContent: 'Dhoond rahe hain...' });
    const list = h('div');
    const more = button('Aur dikhao', () => next());
    let shown = 0;
    more.hidden = true;
    out.replaceChildren(count, list, more);
    async function next() {
      const r = await api('/api/search?q=' + encodeURIComponent(lastQuery) + '&from=' + shown);
      const forms = new Set(r.forms);
      list.append(...r.results.map((x) => h('div', { className: 'card', onclick: () => {
        if (x.type === 'diary') return openNote(x.date, lastQuery);
        tab = x.type; person = x.person || null; load();
      } }, h('div', { className: 'mute', textContent: title(x.date) + ' · ' + x.type }), h('div', null, mark(x.text, (t) => forms.has(t))))));
      shown += r.results.length;
      count.textContent = r.total + ' jagah mila';
      more.hidden = shown >= r.total;
    }
    await next();
  };
  q.onkeydown = (e) => { if (e.key === 'Enter') run(); };

  $('app').replaceChildren(card(q, button('Search', run, 'main')), out, button('Dictionary', dictPage));
  if (lastQuery) await run();
}

// ek lafz ki ek line; tap karo to hatane ka option
async function dictPage() {
  const groups = {};
  for (const [w, main] of Object.entries(await api('/api/dict'))) (groups[main] ||= []).push(w);
  const line = input('pckg = package');
  const rows = Object.entries(groups).map(([main, all]) => h('div', { className: 'row', onclick: async () => {
    const word = prompt(main + ' se kaunsa lafz hatana hai?\n' + all.join(', '));
    if (!word) return;
    if (!all.includes(word.trim().toLowerCase())) return alert('Yeh lafz is line mein nahi');
    await api('/api/dict/remove', { word: word.trim().toLowerCase() });
    await dictPage();
  } }, h('div', null, h('b', { textContent: main }), h('div', { className: 'mute', textContent: all.join(', ') }))));
  $('app').replaceChildren(button('← Search', draw), card(line, button('Jodo', async () => {
    const [word, same] = line.value.split('=');
    await api('/api/dict', { word, same });
    await dictPage();
  }, 'main')), rows.length ? card(rows) : '');
}

// note mein lafz select karke jodo
async function linkWord(area) {
  const picked = area.value.slice(area.selectionStart, area.selectionEnd).trim();
  const word = picked || prompt('Kaunsa lafz?');
  if (!word) return;
  const same = prompt('"' + word + '" kis lafz ke barabar hai?');
  if (!same) return;
  await api('/api/dict', { word, same });
  alert(word + ' = ' + same);
}
