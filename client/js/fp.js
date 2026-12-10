/* ---------- Fingerprint (WebAuthn): app-open lock + register/remove ---------- */
// Offline mein bhi unlock karna hai, is liye yeh sab seedha phone par verify hota hai, server ko bataye baghair.

function fpB64url(bytes) {
  let s = ''; const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fpFromB64url(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function fpFromB64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function fpToB64(bytes) {
  let s = ''; const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}
// WebAuthn ka signature DER mein aata hai, WebCrypto ko raw r||s chahiye
function fpDerToRaw(der) {
  const b = new Uint8Array(der);
  if (b[0] !== 0x30) throw new Error('Fingerprint data kharab hai');
  let off = 2;
  if (b[1] & 0x80) off = 2 + (b[1] & 0x7f);
  function readInt() {
    if (b[off] !== 0x02) throw new Error('Fingerprint data kharab hai');
    const len = b[off + 1];
    off += 2;
    let bytes = b.slice(off, off + len);
    off += len;
    bytes = bytes.slice(Math.max(0, bytes.length - 32));
    const out = new Uint8Array(32);
    out.set(bytes, 32 - bytes.length);
    return out;
  }
  const r = readInt(), s = readInt();
  const out = new Uint8Array(64);
  out.set(r, 0); out.set(s, 32);
  return out;
}
function fpConcat(...parts) {
  const total = parts.reduce((t, p) => t + p.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(new Uint8Array(p), off); off += p.byteLength; }
  return out;
}
function fpEq(a, b) {
  a = new Uint8Array(a); b = new Uint8Array(b);
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

const fpSupported = () => Boolean(window.PublicKeyCredential && navigator.credentials);
const fpStored = () => { try { return JSON.parse(localStorage.getItem('fp')); } catch { return null; } };

async function fpRegister(pin) {
  const { challengeId, challenge, rpId } = await api('/api/fp/register-options', { pin });
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: fpFromB64url(challenge),
    rp: { id: rpId, name: 'Meri diary' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'me', displayName: 'Meri diary' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { userVerification: 'required', authenticatorAttachment: 'platform', residentKey: 'discouraged' },
    timeout: 60000,
  } });
  if (!cred.response.getPublicKey) throw new Error('Yeh browser fingerprint ke liye purana hai, Chrome update karein');
  const publicKey = fpToB64(await cred.response.getPublicKey());
  const credentialId = fpB64url(cred.rawId);
  await api('/api/fp/register', { challengeId, clientDataJSON: fpB64url(cred.response.clientDataJSON), credentialId, publicKey });
  localStorage.setItem('fp', JSON.stringify({ id: credentialId, pub: publicKey }));
}

async function fpRemove(pin) {
  await api('/api/fp/remove', { pin });
  localStorage.removeItem('fp');
}

// Seedha phone par verify, net ki zaroorat nahi
async function fpUnlock() {
  const stored = fpStored();
  if (!stored) throw new Error('Fingerprint register nahi hai');
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const cred = await navigator.credentials.get({ publicKey: {
    challenge, allowCredentials: [{ id: fpFromB64url(stored.id), type: 'public-key' }], userVerification: 'required', timeout: 60000,
  } });
  const resp = cred.response;
  const clientData = JSON.parse(new TextDecoder().decode(resp.clientDataJSON));
  if (clientData.type !== 'webauthn.get') throw new Error('Ghalat request qism');
  if (clientData.challenge !== fpB64url(challenge)) throw new Error('Challenge match nahi hua');
  if (clientData.origin !== location.origin) throw new Error('Origin match nahi hua');
  const authData = new Uint8Array(resp.authenticatorData);
  const rpIdHash = authData.slice(0, 32);
  const expectedHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)));
  if (!fpEq(rpIdHash, expectedHash)) throw new Error('Yeh fingerprint is app ka nahi hai');
  const flags = authData[32];
  if (!(flags & 0x01)) throw new Error('Fingerprint confirm nahi hua');
  if (!(flags & 0x04)) throw new Error('Fingerprint confirm nahi hua');
  const key = await crypto.subtle.importKey('spki', fpFromB64(stored.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', resp.clientDataJSON));
  const signedData = fpConcat(authData, clientHash);
  const rawSig = fpDerToRaw(resp.signature);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, rawSig, signedData);
  if (!ok) throw new Error('Fingerprint match nahi hua');
}
