const crypto = require('crypto');
const connect = require('./db');
const { checkPin } = require('./diary');

const challenges = new Map();
const TTL = 2 * 60000;
function cleanup() { const now = Date.now(); for (const [k, v] of challenges) if (v.exp < now) challenges.delete(k); }
async function fpColl() { return (await connect()).collection('fp'); }

module.exports = (app) => {
  app.get('/api/fp/status', async (req, res) => {
    const doc = await (await fpColl()).findOne({ _id: 'main' });
    res.json({ registered: Boolean(doc) });
  });

  app.post('/api/fp/register-options', (req, res) => {
    checkPin(req.body.pin);
    cleanup();
    const id = crypto.randomBytes(16).toString('hex');
    const challenge = crypto.randomBytes(32);
    challenges.set(id, { challenge, exp: Date.now() + TTL });
    res.json({ challengeId: id, challenge: challenge.toString('base64url'), rpId: req.hostname });
  });

  app.post('/api/fp/register', async (req, res) => {
    const { challengeId, clientDataJSON, credentialId, publicKey } = req.body;
    const c = challenges.get(challengeId);
    challenges.delete(challengeId);
    if (!c || c.exp < Date.now()) throw new Error('Challenge khatam ho gaya, dobara koshish karein');
    if (!credentialId || !publicKey) throw new Error('Fingerprint data nahi mila');
    const clientData = JSON.parse(Buffer.from(String(clientDataJSON), 'base64url').toString());
    if (clientData.type !== 'webauthn.create') throw new Error('Ghalat request qism');
    if (clientData.challenge !== c.challenge.toString('base64url')) throw new Error('Challenge match nahi hua');
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : req.protocol;
    if (clientData.origin !== proto + '://' + req.headers.host) throw new Error('Origin match nahi hua');
    await (await fpColl()).updateOne({ _id: 'main' }, { $set: { credId: String(credentialId), pub: String(publicKey), createdAt: new Date() } }, { upsert: true });
    res.json({ ok: true });
  });

  app.post('/api/fp/remove', async (req, res) => {
    checkPin(req.body.pin);
    await (await fpColl()).deleteOne({ _id: 'main' });
    res.json({ ok: true });
  });
};
