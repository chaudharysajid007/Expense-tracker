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
- 🔥 Writing streak with an animated flame
- 🔴 **Adhoori mark**: long-press (about 0.6 s) the Heading copy button in a note to flag it as unfinished; the day turns red in the list. Long-press again to clear. No PIN needed, works on locked notes, needs internet, and **Done** clears it
- 🕰️ "This day, one year ago" card — teal date-box with a history icon and its own glowing border
- ⚡ Type `**` to add an expense, `##` to add an udhaar entry, without leaving the note

### 💸 Expenses
- Quick entry: `1875rs mb groceries`
- 💰 Salary wallet: clear expenses one by one or all at once
- ↩️ Undo the last deduction
- 🟣 Jama and kharcha cards at the top, each with its own glow (purple for income, red for spending)

### 🤝 Udhaar
- Separate ledger for each person, with running balance
- ⬆️⬇️ "Lene hain" and "Dene hain" totals side by side, always equal width and never clipped, even on 320 px screens
- 📋 Copy the full history as readable text

### 🔍 Search
- Live results and highlighting as you type
- 📅 Understands dates like `9 dec`
- 📖 Custom dictionary for different spellings of the same word

### 🔐 App lock
- 👆 Optional fingerprint lock (WebAuthn), verified fully on-device — works offline
- 🔢 Or open with your 4-digit code (shown only when you are online)
- ⏱️ Auto-lock after **1 / 5 / 10 minutes** of inactivity, or never — choose it in the Backup page
- 🔒 **Lock** button at the top (when fingerprint lock is on), so you can lock instantly
- 🖼️ A full lock screen with the same design as the login screen

### 🎨 Look and feel
- 🌌 One purple neon dark theme across the whole app — diary, kharcha, udhaar, search, login and lock screen
- 🪟 Glassy cards, gradient buttons, glowing bottom navigation
- 📲 Compact login screen that still fits when the keyboard is open
- 🧊 Line (SVG) icons instead of emoji for the lock, fingerprint, mail and history
- 📱 Checked from 320 px phones up to desktop — no sideways scrolling, nothing cut off
- 🖨️ Print and PDF output stay plain and unchanged

### 🎬 Animations
- 🌊 Cards rise in when you open a screen or switch a tab — not on every redraw
- 💥 Buttons and tappable rows glow when pressed (red for delete buttons)
- 💜 Diary, Kharcha and Udhaar cards have a slow, breathing glowing border, each on its own timing
- 🔥 The streak flame flickers
- 🔴 A flagged day glows red, flame-style (opacity only, so it stays light on battery)
- 🔓 The lock icon on the login and lock screens pulses softly
- 🫥 All motion switches off when the phone's **Reduce motion** setting is on
- 🔋 Glow animates only opacity, so it stays light on the GPU and the battery

### 📱 Everywhere
- 📴 Write offline; entries sync when the internet returns
- ⚡ Opens instantly — cached shell + last known data show before the network responds
- 🏠 Add to home screen like a native app, with a matching status bar and splash colour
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
| Known devices | A device you already signed in from is not blocked by the site-wide limit, so an outsider cannot lock you out |
| App lock | Optional fingerprint (WebAuthn), verified fully on-device — works offline |
| Remote logout | Logging out of all devices wipes the local cache as soon as the phone reconnects |
| Secrets | Environment variables only, never in the repo |

> ⚠️ Offline drafts on the device and downloaded backup files are **not** encrypted.
> 🔑 The app lock is a convenience lock on the phone. Real protection is the encrypted database and your password.

---

## 🧩 How it works

```mermaid
flowchart LR
  A[📱 Browser / PWA] -->|HTTPS| B[🟢 Node + Express]
  B -->|encrypted| C[(🍃 MongoDB Atlas)]
  A -.offline.-> D[💾 Local drafts]
  D -.sync.-> B
```

- 🔁 **Safe editing:** every record carries a version number, so two devices cannot silently overwrite each other
- 📦 **Fresh code after every deploy:** the service worker cache gets a new build id each time the server restarts
- 🧷 **Diary notes are bound to their date** when encrypted, so one day's note cannot be swapped into another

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

> 💡 Running locally uses your real database, so look around but avoid test entries.
> 👆 The lock screen appears only after you register a fingerprint on that address, and WebAuthn needs `localhost` (not `127.0.0.1`).
> ⏳ Five wrong logins block your IP for 15 minutes. Restarting the server clears it.

---

## ☁️ Deploy

Any Node host works (built and tested on Koyeb). A GitHub Actions workflow (`.github/workflows/image.yml`) publishes the image to `ghcr.io/chaudharysajid007/expense-tracker:latest` on every push; on Koyeb you can deploy that image directly (make the package public). A `Dockerfile` is included: on Koyeb choose the **Dockerfile** builder (Settings, Build) if the buildpack builder fails.

1. Point it at this repo — the root `package.json` installs the server and `npm start` runs it (Node 24)
2. Add the same three environment variables: `MONGODB_URI`, `DATA_KEY`, `NOTE_PIN`
3. Every push redeploys. After "Healthy", close and reopen the installed app (twice if scripts or styles changed) to pick up new files
4. 🛟 Save `DATA_KEY`, your MongoDB URI and `NOTE_PIN` somewhere safe and offline, and take a **Backup** now and then

---

## 📂 Structure

```
client/
  index.html            → app shell
  manifest.webmanifest  → install info (name, icons, colours)
  sw.js                 → service worker, offline cache
  css/style.css         → theme, layout, animations
  js/app.js             → tabs, kharcha, udhaar, login and lock screens
  js/diary.js           → diary list, reader, editor
  js/offline.js         → offline queue and sync
  js/search.js          → search screen
  js/kharcha-note.js    → the ** expense sheet inside a diary note
  js/udhaar-note.js     → the ## udhaar sheet inside a diary note
  js/backup.js          → backup, monthly PDF, lock settings
  js/dialog.js          → PIN and choice dialogs
  js/fp.js              → fingerprint (WebAuthn)
server/
  server.js             → app setup, routes, service worker build id
  auth.js               → login, sessions, rate limits
  diary.js              → diary API
  store.js              → encryption, load and save
  storage.js            → database storage meter
  db.js                 → MongoDB connection
  search.js             → search and the custom dictionary
  parser.js             → quick-entry parsing (1875rs mb groceries)
  fp.js                 → fingerprint registration
  backup.js             → full backup export
  restore.js            → restore a backup (adds only missing days)
  import.js             → import notes from a Keep export
  create-user.js        → create the one login
```

<div align="center">

Made with ❤️ in Pakistan 🇵🇰

</div>
