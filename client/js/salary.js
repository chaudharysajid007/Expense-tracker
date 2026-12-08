let salary = 0;
let picked = [];

// har chuni hui line se kitna katega
function cuts() {
  let left = salary;
  const map = new Map();
  picked.forEach((id) => {
    const cut = Math.min(left, state.pending.find((e) => e.id === id).amount);
    left -= cut;
    map.set(id, cut);
  });
  return { map, left };
}

function pendingBox() {
  const box = h('section');
  const draw = () => {
    const { map, left } = cuts();
    const rows = state.pending.map((e) => {
      const cut = map.get(e.id);
      const text = e.date + '  ' + e.channel + '  ' + e.reason;
      const amount = cut === undefined ? money(e.amount) : money(e.amount) + ' → ' + money(e.amount - cut);
      const row = h('div', { className: cut === undefined ? 'row' : 'row picked' },
        h('span', { textContent: text }), h('b', { textContent: amount }));
      if (salary) {
        row.onclick = () => {
          if (picked.includes(e.id)) picked = picked.filter((id) => id !== e.id);
          else if (left > 0) picked.push(e.id);
          draw();
        };
      } else {
        row.append(h('button', { textContent: '✕', onclick: guard(async () => {
          if (!confirm('Delete: ' + e.reason + ' ' + money(e.amount) + '?')) return;
          await api('/api/expenses/delete', { id: e.id });
          await load();
        }) }));
      }
      return row;
    });

    const buttons = salary ? [
      h('p', { textContent: 'Lines par tap karein. Salary bachi: ' + money(left) }),
      h('button', { textContent: 'Pakka karo', onclick: guard(async () => {
        if (!confirm('Katne ke baad bachat: ' + money(left) + '. Pakka?')) return;
        await api('/api/salary', { salary, ids: picked, v: state.v });
        salary = 0; picked = [];
        await load();
      }) }),
      h('button', { textContent: 'Cancel', onclick: () => { salary = 0; picked = []; draw(); } }),
    ] : [
      h('button', { textContent: 'Salary aayi', onclick: () => {
        salary = parseInt(String(prompt('Salary kitni aayi?') || '').replace(/,/g, ''), 10) || 0;
        picked = [];
        draw();
      } }),
    ];
    box.replaceChildren(h('h2', { textContent: 'Baaqi kharche: ' + money(state.pendingTotal) }), ...rows, ...buttons);
  };
  draw();
  return box;
}
