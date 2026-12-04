# Breachle

**The daily cyber puzzle.** Four rounds, one shot a day:

1. 🔌 **Name that port.** Read the clue and guess the port number (6 guesses, with higher/lower hints).
2. 🔐 **Decode the payload.** Base64, ROT13, hex, binary, Caesar and more (3 attempts).
3. 🎯 **Spot the threat.** Phishing emails, vulnerable code, suspicious logs or attacker commands (one answer).
4. 🕵️ **Name the breach.** Identify a famous incident from up to three clues.

Difficulty builds through the week: easy Monday–Tuesday, medium Wednesday–Friday, hard at the weekend. Every answer links to a reference (OWASP, MITRE ATT&CK, IANA, Wikipedia) to learn more.

Share your score as an emoji grid, keep a streak going, catch up on missed days in the archive, and install it on your phone.

The bank has 62 ports, 60 phrases, 58 spot-the-threat challenges and 30 breaches, each tagged easy, medium or hard.

## Install as an app

- **iPhone:** open the site in Safari → Share → **Add to Home Screen**
- **Android / desktop Chrome:** use the install icon in the address bar

It works offline once installed.

## Tech

Plain HTML, CSS and JavaScript. No framework, no build step, no tracking. It's a Progressive Web App (manifest + service worker), progress is stored in `localStorage`, and it's hosted on GitHub Pages.

| File | Purpose |
| --- | --- |
| `index.html` | Page shell and modals |
| `app.js` | Game logic, rendering, stats, sharing |
| `puzzles.js` | Puzzle bank: ports, phrases, encodings, spot-the-threat items |
| `sw.js` | Service worker for offline use |
| `manifest.webmanifest` | App name, icons and colours for install |

## Adding puzzles

Add entries to the end of the arrays in `puzzles.js` (adding to the end keeps past days unchanged). Give spot items and breaches a `level` (1–3); ports and phrases are levelled automatically in `puzzles.js`. Each level's pool is cycled in full before anything repeats. The daily puzzle is chosen from the date, so everyone gets the same set on the same day. After changing any file, bump `VERSION` in `sw.js` so installed copies update.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```
