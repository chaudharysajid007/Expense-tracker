// node import.js <Keep folder>          sirf report, kuch save nahi
// node import.js <Keep folder> --save   database mein daalo
const fs = require('fs');
const path = require('path');
const connect = require('./db');
const { encrypt } = require('./store');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DATE = /^\s*(\d{1,2})\s*(?:st|nd|rd|th)?[\s,-]*([a-z]{3,9})[\s,-]*(\d{4}|\d{2})(?!\d)/i;

// "5 December 2026 (bill + jumma)" -> { date: '2026-12-05', rest: '(bill + jumma)' }
function readDate(line) {
  const m = DATE.exec(line);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = new Date(Date.UTC(year, month, Number(m[1])));
  if (month < 0 || d.getUTCDate() !== Number(m[1])) return null;
  return { date: d.toISOString().slice(0, 10), rest: line.slice(m[0].length).trim() };
}

function convert(note) {
  const text = note.textContent || (note.listContent || []).map((i) => i.text).join('\n');
  const lines = text.split('\n');
  let found = readDate(note.title || '');
  const first = lines.findIndex((l) => l.trim());
  const inBody = first >= 0 ? readDate(lines[first]) : null;
  if (inBody) lines.splice(0, first + 1);
  if (found && inBody) found.rest = found.rest || inBody.rest;
  else if (!found && inBody) found = { date: inBody.date, rest: [note.title, inBody.rest].filter(Boolean).join(' ') };
  if (!found) return null;
  while (lines.length && !lines[0].trim()) lines.shift();
  let day = '';
  const tag = /^\s*#\s*([a-z]+)\s*$/i.exec(lines[0] || '');
  if (tag && DAYS.includes(tag[1].toLowerCase())) { day = tag[1].toLowerCase(); lines.shift(); }
  return { date: found.date, day, heading: found.rest, body: lines.join('\n').trim() };
}

async function main() {
  const [dir, flag] = process.argv.slice(2);
  if (!dir) throw new Error('Keep folder ka raasta dein');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  const byDate = new Map();
  const noDate = [], check = [];
  let trashed = 0;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const note = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (note.isTrashed) { trashed++; continue; }
    const n = convert(note);
    if (!n) { noDate.push(file); continue; }
    if (n.date > today) check.push(file + ': tareekh future mein hai (' + n.date + ')');
    if (n.day && n.day !== DAYS[new Date(n.date).getUTCDay()]) check.push(file + ': ' + n.date + ' ko #' + n.day + ' nahi tha');
    const old = byDate.get(n.date);
    if (old) {
      check.push(file + ': ' + n.date + ' ke do notes, jor diye');
      old.heading = [old.heading, n.heading].filter(Boolean).join(' + ');
      old.body += '\n\n' + n.body;
    } else byDate.set(n.date, n);
  }

  console.log('Diary ke din:', byDate.size, '| Trash chhore:', trashed);
  console.log('\nBina tareekh (import NAHI honge):', noDate.length);
  noDate.forEach((f) => console.log('  ' + f));
  console.log('\nCheck karein:', check.length);
  check.forEach((c) => console.log('  ' + c));
  if (flag !== '--save') return console.log('\nAbhi kuch save nahi hua. Theek ho to --save lagayein.');

  const col = (await connect()).collection('diary');
  let saved = 0, skipped = 0;
  for (const [date, n] of byDate) {
    if (await col.findOne({ _id: date })) { skipped++; continue; } // app wala note mehfooz
    await col.insertOne({ _id: date, v: 1, data: encrypt({ heading: n.heading, body: n.body }, date) });
    if (++saved % 50 === 0) console.log(saved, 'ho gaye...');
  }
  console.log('\nSave:', saved, '| Pehle se mojood, chhore: ' + skipped);
}

main().then(() => process.exit()).catch((e) => { console.log('Error:', e.message); process.exit(1); });
