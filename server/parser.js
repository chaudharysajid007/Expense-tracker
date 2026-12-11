const CHANNELS = { mb: 'Meezan', meezan: 'Meezan', ep: 'Easypaisa', easypaisa: 'Easypaisa', jc: 'JazzCash', jazzcash: 'JazzCash', hbl: 'HBL', askari: 'Askari' };
const UNITS = { k: 1e3, hazar: 1e3, hazaar: 1e3, lac: 1e5, lakh: 1e5 };
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined); // 'constructor' jaisa lafz na bigaare

const MONTHS_RX = '(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)';
function parseAmount(text) {
  // pehle woh number jis ke saath rs/k/lakh ho, warna jo wazan, ginti, tareekh ya phone number na ho
  const all = [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)/g)];
  const next = (x) => text.slice(x.index + x[0].length);
  const isPhoneLike = (x) => !/\./.test(x[1]) && x[1].replace(/,/g, '').length >= 10; // 10+ digit number = phone, amount nahi
  const m = all.find((x) => /^\s*(?:(?:k|hazar|hazaar|lac|lakh)(?=rs\b|\b)|(?:rs|rupees?|ruppes)\b)/i.test(next(x)) || /\brs\.?\s*$/i.test(text.slice(0, x.index)))
    || all.find((x) => !isPhoneLike(x)
      && !/^\s*(kg|kilo|gram|g|ltr|litre|liter|x|pcs|piece|dozen|darjan|din|km|cm|ml|ft|inch|packet|pack|bori|bag|bottle|metre|meter)s?\b/i.test(next(x))
      && !new RegExp('^\\s*' + MONTHS_RX + '\\b', 'i').test(next(x)))
    || all[0];
  if (!m) return null;
  let n = parseFloat(m[1].replace(/,/g, ''));
  let rest = text.slice(m.index + m[0].length);
  const u = rest.match(/^\s*(k|hazar|hazaar|lac|lakh)(?=rs\b|\b)/i);
  if (u) { n *= UNITS[u[1].toLowerCase()]; rest = rest.slice(u[0].length); }
  rest = rest.replace(/^\s*(rs\.?|rupees?|ruppes)\b/i, '');
  return { amount: Math.round(n), before: text.slice(0, m.index).replace(/(^|\s)rs\.?\s*$/i, '$1').trim(), after: rest.trim() };
}

function parseExpense(line, dict) {
  const p = parseAmount(line);
  if (!p) return null;
  const words = (p.before + ' ' + p.after).split(/\s+/).filter(Boolean);
  let channel = '';
  const reason = [];
  for (const w of words) {
    const k = w.toLowerCase();
    if (!channel && Object.hasOwn(CHANNELS, k)) channel = CHANNELS[k];
    else reason.push(own(dict, k) || w);
  }
  return { amount: p.amount, channel, reason: reason.join(' ') };
}

function parseUdhaar(line, dict) {
  const p = parseAmount(line);
  if (!p) return null;
  const person = p.before.replace(/\s+(ne|ko|se)$/i, '').trim().toLowerCase();
  const note = p.after.split(/\s+/).filter(Boolean).map((w) => own(dict, w.toLowerCase()) || w).join(' ');
  return { person, amount: p.amount, note };
}

function expandReason(text, dict) {
  return String(text).split(' ').filter(Boolean).map((w) => own(dict || {}, w.toLowerCase()) || w).join(' ');
}

module.exports = { parseExpense, parseUdhaar, expandReason, CHANNELS };