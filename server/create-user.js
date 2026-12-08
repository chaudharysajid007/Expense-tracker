const crypto = require('crypto');
const readline = require('readline');
const connect = require('./db');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let hide = false;
const write = rl._writeToOutput.bind(rl);
rl._writeToOutput = (s) => { if (!hide) write(s); };

rl.question('Email: ', (email) => {
  rl.question('Password (10+ harf, nazar nahi aayega): ', async (password) => {
    rl.close();
    if (!email.includes('@') || password.length < 10) { console.log('\nEmail ya password theek nahi'); process.exit(1); }
    const db = await connect();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    await db.collection('users').deleteMany({}); // sirf ek user
    await db.collection('sessions').deleteMany({});
    await db.collection('users').insertOne({ _id: email.trim().toLowerCase(), salt, hash });
    await db.collection('sessions').createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
    console.log('\nUser ban gaya');
    process.exit();
  });
  hide = true;
});
