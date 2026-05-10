# 🥷 Ninja Seal Training — Multiplayer Web Game

A real-time multiplayer browser game where two players race to input ninja hand seals faster than their opponent.  
Built with **Node.js + WebSocket (authoritative server)** for reliable online play across the internet and mobile networks.

---

## PROJECT STRUCTURE

```
ninja-seal-game/
├── server/
│   ├── package.json      ← Node.js dependencies
│   └── server.js         ← Authoritative WebSocket game server
├── client/
│   ├── index.html        ← Main game HTML
│   ├── style.css         ← Full anime ninja theme CSS
│   ├── main.js           ← App entry point, screen flows, network events
│   ├── audio.js          ← Web Audio API: SFX + procedural music
│   ├── network.js        ← WebSocket client with ping tracking
│   ├── game.js           ← Game loop: seals, timer, phases, HUD
│   └── ui.js             ← Screen system, canvas background, DOM helpers
└── README.md
```

---

## REQUIREMENTS

- **Node.js** v18 or higher  
- A browser: Chrome (Android/Desktop), Safari (iPhone), Firefox  
- Players must be able to reach the server (same Wi-Fi OR over internet with port forwarding / hosting)

---

## HOW TO INSTALL NODE.JS

### Windows
1. Download from https://nodejs.org (choose LTS)
2. Run the installer, click through defaults
3. Restart your terminal, verify: `node --version`

### Mac
```bash
brew install node
# or download from https://nodejs.org
```

### Linux (Ubuntu/Debian)
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
```

---

## RUNNING THE SERVER

```bash
# 1. Go into the server folder
cd ninja-seal-game/server

# 2. Install dependencies (only needed once)
npm install

# 3. Start the server
node server.js
```

You'll see:
```
╔══════════════════════════════════════╗
║   🥷 NINJA SEAL GAME SERVER ONLINE   ║
╠══════════════════════════════════════╣
║  Port   : 3000                       ║
║  Status : http://localhost:3000      ║
╚══════════════════════════════════════╝
```

The server runs on **port 3000** by default.  
Change it with: `PORT=8080 node server.js`

---

## OPENING THE GAME

### Option A — Direct file (same machine)
Open `client/index.html` directly in your browser.  
The default server address `ws://localhost:3000` will work.

### Option B — Via a local web server (recommended for phones)
Serve the client folder with any static server:

```bash
# Using Python (usually pre-installed)
cd ninja-seal-game/client
python3 -m http.server 8080

# Or using Node's npx
npx serve .
```

Then open `http://YOUR_LOCAL_IP:8080` on your phone.

---

## PLAYING ON PHONES OVER LOCAL Wi-Fi

1. Connect both phones to the **same Wi-Fi network**
2. Find your computer's local IP:
   - **Mac/Linux:** `ifconfig | grep "inet "` → look for `192.168.x.x`
   - **Windows:** `ipconfig` → look for IPv4 Address
3. Start the server: `node server.js`
4. On each phone, open: `http://192.168.X.X:8080` (your client folder)
5. In the "Server Address" field, enter: `ws://192.168.X.X:3000`
6. Player 1 taps **CREATE ROOM** → shares the 6-letter code
7. Player 2 taps **JOIN ROOM** → enters the code → connect!
8. Host taps **START MATCH**

---

## PLAYING OVER THE INTERNET

To play globally, you need the server to be reachable from outside your network.

### Option A — Port Forwarding (home router)
1. Log into your router (usually `192.168.1.1`)
2. Forward **port 3000** (TCP) to your computer's local IP
3. Find your public IP at https://whatismyip.com
4. Players use: `ws://YOUR_PUBLIC_IP:3000`

### Option B — Free cloud hosting (Railway / Render / Fly.io)

**Railway (easiest — free tier available):**
```bash
# Install Railway CLI
npm install -g @railway/cli

# Login and deploy from server/
cd ninja-seal-game/server
railway login
railway init
railway up
```
Railway gives you a public URL like `ninja-seal-server-production.up.railway.app`.  
Players connect to: `wss://ninja-seal-server-production.up.railway.app`

**Render.com:**
1. Push your `server/` folder to a GitHub repo
2. Create a new **Web Service** on render.com
3. Build command: `npm install`
4. Start command: `node server.js`
5. Use the provided `.onrender.com` URL with `wss://`

**Note:** When hosting on HTTPS domains, use `wss://` (secure WebSocket), not `ws://`.

---

## HOW TO PLAY

### Game Rules
- Both players start with **3 lives ❤️❤️❤️**
- Each round the server sends a **ninja technique** with a **seal sequence**
- Seals are displayed for ~2.5 seconds, then hidden
- After a 3…2…1 countdown, both players must tap the seals **in the correct order**
- The **faster player wins the round** — loser loses 1 life
- Wrong input resets your progress (try again until time runs out)
- Time runs out → round loss
- **First to lose all 3 lives loses the match**
- Sequences get longer and timers get shorter each round

### Controls
- Tap the **emoji seal buttons** in the correct order
- Tap carefully — wrong seals reset your progress!
- Watch the **timer bar** at the top
- Watch **ENEMY progress** — race to beat them!

---

## TECH ARCHITECTURE

```
  iPhone / Android / Desktop
        |
   [Browser — client/]
   index.html + JS modules
        |
      WebSocket (JSON messages)
        |
   [Node.js Server — server/server.js]
   Authoritative game server
   Generates sequences
   Decides round winners
   Tracks all lives
        |
      WebSocket
        |
   Other Player's Browser
```

**Why authoritative server (not WebRTC P2P)?**
- ✅ Works on mobile data, carrier NAT
- ✅ Works globally without port forwarding tricks
- ✅ No ICE/STUN/TURN complexity
- ✅ Server is the single source of truth — no cheating
- ✅ Simple, reliable, fast

---

## COMMON ISSUES

| Problem | Solution |
|---|---|
| Can't connect on phone | Make sure both phone and PC are on same Wi-Fi. Use local IP not `localhost`. |
| `ws://` blocked on HTTPS page | Host server on secure server and use `wss://` |
| Port 3000 refused | Check firewall: `sudo ufw allow 3000` (Linux) |
| iPhone audio won't play | Tap the screen first — iOS requires user gesture to unlock audio |
| Server crashes | Check Node version: `node --version` — needs v18+ |

---

## CREDITS

Built with:
- **Node.js** + **ws** WebSocket library (server)
- **Vanilla JS ES Modules** (client — no framework, no bundler)
- **Web Audio API** for procedural music and SFX
- **Canvas API** for animated background
- Emoji 🐍🐯🐉🐰🐵🐗🐶🐮 for ninja hand seals
