// node restore.js <backup file> [--save]
// sirf woh din daalta hai jo database mein nahi. Kuch overwrite nahi karta.
const fs = require('fs');
const connect = require('./db');
const { load, save, encrypt } = require('./store');

(async () => {
  const [file, flag] = process.argv.slice(2);
  if (!file) throw new Error('Likhein: node restore.js <backup file>');
  const { diary, money } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const col = (await connect()).collection('diary');
  let missing = 0;
  for (const { date, ...note } of diary) {
    if (await col.findOne({ _id: date })) continue;
    missing++;
    if (flag === '--save') await col.insertOne({ _id: date, v: 1, data: encrypt(note) });
  }
  const { v } = await load();
  if (flag === '--save' && v === 0) await save(money, 0);
  console.log('File mein din:', diary.length);
  console.log('Database mein nahi:', missing, flag === '--save' ? '(daal diye)' : '');
  console.log('File mein udhaar entries:', money.udhaar.length, '| kharche baaqi:', money.pending.length);
  console.log('Kharcha/udhaar:', v === 0 ? (flag === '--save' ? 'daal diya' : 'database khali hai') : 'database mein pehle se hai, nahi chheda');
  process.exit(0);
})().catch((e) => { console.log('Error:', e.message); process.exit(1); });
