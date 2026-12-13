function backupPage(fromPop) {
  if (!fromPop) pushNav({ screen: 'backup' });
  document.title = 'Meri diary';
  const month = input('', today().slice(0, 7), 'month');
  $('app').replaceChildren(button('← Wapas', () => history.back()),
    card(h('b', { textContent: 'Mahine ki PDF (parhne ke liye)' }), month, button('PDF banao', () => printMonth(month.value), 'main')),
    card(h('b', { textContent: 'Poora data file (wapas laane ke liye)' }),
      h('p', { className: 'mute', textContent: 'Saari diary, kharcha, udhaar. Is file mein sab kuch saaf likha hota hai, kisi ko na dein.' }),
      button('Data file download', downloadAll, 'main')),
    card(h('b', { textContent: 'Fingerprint lock' }),
      h('p', { className: 'mute', textContent: fpStored()
        ? 'Lagi hui hai. Neeche chuni hui der kuch na karo, ya upar Lock dabao, to yeh maangi jayegi, net ho ya na ho.'
        : 'Lagao to kuch der kuch na karne par (ya Lock dabane par) fingerprint maangi jayegi, net ho ya na ho.' }),
      fpStored() && lockChips(),
      fpStored()
        ? button('Fingerprint hatao', async () => {
            const pin = await askPin('Hatane ke liye asli code', true);
            if (!pin) return;
            await fpRemove(pin);
            backupPage();
          }, 'danger')
        : button('Fingerprint lagao', async () => {
            if (!fpSupported()) throw new Error('Yeh phone ya browser fingerprint support nahi karta');
            const pin = await askPin('Lagane ke liye asli code');
            if (!pin) return;
            await fpRegister(pin);
            toast('Fingerprint lag gayi');
            backupPage();
          }, 'main')));
}

async function downloadAll() {
  const data = await api('/api/backup');
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  h('a', { href: url, download: 'kharcha-backup-' + today() + '.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast(data.diary.length + ' din ki file Downloads mein gayi');
}

async function printMonth(month, fromPop) {
  if (!month) throw new Error('Mahina chunein');
  const { diary, money: m } = await api('/api/backup?month=' + month);
  const inMonth = (e) => e.date.startsWith(month);

  // ek kharcha thora thora kata ho to tukre jorr do
  const spent = {};
  for (const e of [...m.archive, ...m.pending].filter(inMonth)) {
    spent[e.id] = { ...e, amount: (spent[e.id]?.amount || 0) + e.amount };
  }
  const kharche = Object.values(spent).sort((a, b) => a.date.localeCompare(b.date));
  const udhaar = m.udhaar.filter(inMonth).sort((a, b) => a.date.localeCompare(b.date));
  if (!diary.length && !kharche.length && !udhaar.length) throw new Error('Is mahine mein kuch nahi');
  if (!fromPop) pushNav({ screen: 'print', month });

  const line = (text) => h('div', { textContent: text });
  const name = utc(month + '-01', { month: 'long', year: 'numeric' });
  document.title = 'Diary ' + name;
  $('app').replaceChildren(
    h('div', { className: 'buttons noprint' }, button('← Wapas', () => history.back()), button('Save as PDF', () => print(), 'main')),
    h('h1', { textContent: name }),
    ...diary.map((n) => h('section', null, h('h3', { textContent: title(n.date) + ' ' + weekday(n.date) }),
      h('b', { className: 'pre', textContent: n.heading }), h('div', { className: 'pre', textContent: n.body }))),
    ...(kharche.length ? [h('h2', { textContent: 'Online kharche: ' + money(kharche.reduce((t, e) => t + e.amount, 0)) }),
      ...kharche.map((e) => line(title(e.date) + ' · ' + money(e.amount) + ' ' + e.channel + ' · ' + e.reason))] : []),
    ...(udhaar.length ? [h('h2', { textContent: 'Udhaar' }),
      ...udhaar.map((u) => line(title(u.date) + ' · ' + u.person + ' ' + (u.sign > 0 ? '− ' : u.sign < 0 ? '+ ' : '') + (u.amount ? money(u.amount) : '') + ' · ' + u.note))] : []));
  scrollTo(0, 0);
}
