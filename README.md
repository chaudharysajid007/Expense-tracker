<div align="center">

<img src="client/icon-192.png" width="96" alt="Meri Diary icon">

# 📔 Meri Diary

**A private, phone-first diary, expense and udhaar (lending) tracker**

*Built to replace a pile of notes with one fast, offline-friendly app.*

![Node](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla-JS-F7DF1E?logo=javascript&logoColor=black)
![PWA](https://img.shields.io/badge/PWA-installable-7C5CFF)

</div>

---

## ✨ Features

### 📔 Diary
- One note per day, with a heading for highlights
- 🔒 Notes lock after **Done** or after two days; editing needs a PIN
- 🔥 Writing streak and "this day, one year ago"
- ⚡ Type `**` to add an expense, `##` to add an udhaar entry, without leaving the note

### 💸 Expenses
- Quick entry: `1875rs mb groceries`
- 💰 Salary wallet: clear expenses one by one or all at once
- ↩️ Undo the last deduction

### 🤝 Udhaar
- Separate ledger for each person, with running balance
- 📋 Copy the full history as readable text

### 🔍 Search
- Live results and highlighting as you type
- 📅 Understands dates like `9 dec`
- 📖 Custom dictionary for different spellings of the same word

### 📱 Everywhere
- 📴 Write offline; entries sync when the internet returns
- ⚡ Opens instantly — cached shell + last known data show before the network responds
- 👆 Optional fingerprint lock — every time you open the app, online or offline
- 🏠 Add to home screen like a native app
- 🌙 Dark theme, with amounts hidden until you tap the eye
- 📊 Database storage meter
- 💾 Full data backup and monthly PDF

---

## 🔐 Security

| Layer | How |
|---|---|
| Data at rest | Diary and money records encrypted with **AES-256-GCM** |
| Password | Hashed with **scrypt** |
| Session | HttpOnly, SameSite cookie, 30 days |
| 🛡️ Brute force | Rate-limited login and PIN — per real client IP, resistant to IP spoofing |
| App lock | Optional fingerprint (WebAuthn), verified fully on-device — works offline |
| Remote logout | Logging out of all devices wipes the local cache as soon as the phone reconnects |
| Secrets | Environment variables only, never in the repo |

> ⚠️ Offline drafts on the device and downloaded backup files are **not** encrypted.

---

## 🧩 How it works

```mermaid
flowchart LR
  A[📱 Browser / PWA] -->|HTTPS| B[🟢 Node + Express]
  B -->|encrypted| C[(🍃 MongoDB Atlas)]
  A -.offline.-> D[💾 Local drafts]
  D -.sync.-> B
```

---

## 🚀 Run it yourself

**1. Install**
```bash
git clone https://github.com/chaudharysajid007/Expense-tracker.git
cd Expense-tracker/server
npm install
```

**2. Create `server/.env`**
```env
MONGODB_URI=your_connection_string
DATA_KEY=64_hex_characters
NOTE_PIN=your_4_digit_pin
```

Generate a key:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> 🔑 Keep `DATA_KEY` safe. Without it the stored data cannot be read.

**3. Create your user and start**
```bash
node create-user.js
npm start
```
Open `http://localhost:3000` 🎉

---

## 📂 Structure

```
client/   → HTML, CSS, JavaScript, service worker
server/   → Express API, encryption, search, backup
```

<div align="center">

Made with ❤️ in Pakistan 🇵🇰

</div>
