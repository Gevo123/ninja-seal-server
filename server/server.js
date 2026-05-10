'use strict';

const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');

// ─── CONFIG ───────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
const ROUND_SHOW_MS   = 2600; // how long to show seals
const COUNTDOWN_MS    = 3000; // 3-2-1 countdown
const ROUND_INPUT_MS  = 15000; // max time to input (base, shrinks per round)
const LIVES           = 3;
const VICTORY_ROUNDS  = 10;   // first to win this many rounds wins match (if lives hold)

// ─── SEAL DATA ────────────────────────────────────────────
const SEALS = [
  { id: 'snake',  emoji: '🐍', name: 'Snake'  },
  { id: 'tiger',  emoji: '🐯', name: 'Tiger'  },
  { id: 'dragon', emoji: '🐉', name: 'Dragon' },
  { id: 'hare',   emoji: '🐰', name: 'Hare'   },
  { id: 'monkey', emoji: '🐵', name: 'Monkey' },
  { id: 'boar',   emoji: '🐗', name: 'Boar'   },
  { id: 'dog',    emoji: '🐶', name: 'Dog'    },
  { id: 'ox',     emoji: '🐮', name: 'Ox'     },
];

const TP = {
  prefix: ['Shadow','Fire','Water','Wind','Earth','Lightning','Void','Blood','Iron','Storm','Phantom','Crimson','Frost','Dark'],
  middle: ['Dragon','Phoenix','Tiger','Serpent','Wolf','Crane','Lotus','Moon','Sun','Blade','Claw','Fang','Roar','Mist'],
  suffix: ['Jutsu','Release','Style','Technique','Art','Form','Seal','Dance','Ritual','Surge','Impact','Strike','Veil','Burst'],
};
function randomTechnique() {
  const p = a => a[Math.floor(Math.random() * a.length)];
  return `${p(TP.prefix)} ${p(TP.middle)} ${p(TP.suffix)}`;
}

// ─── HELPERS ──────────────────────────────────────────────
function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
}

function rnd(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

function generateSequence(round) {
  // sequences get longer as rounds progress
  const len = Math.min(3 + Math.floor(round / 2), 9);
  const seq = [];
  for (let i = 0; i < len; i++) {
    seq.push(SEALS[Math.floor(Math.random() * SEALS.length)].id);
  }
  return seq;
}

function inputTimeForRound(round) {
  // timer shrinks from 15s → 5s over 20 rounds
  return Math.max(5000, ROUND_INPUT_MS - round * 400);
}

function send(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(obj)); } catch (e) {}
  }
}

function broadcast(room, obj, excludeId = null) {
  for (const p of Object.values(room.players)) {
    if (p.id !== excludeId) send(p.ws, obj);
  }
}

// ─── ROOM MANAGER ─────────────────────────────────────────
const rooms = new Map(); // code → Room

class Room {
  constructor(code, hostId) {
    this.code      = code;
    this.hostId    = hostId;
    this.players   = {};      // id → { id, ws, name, lives, ready, inputBuffer, finishTime }
    this.state     = 'lobby'; // lobby | countdown | showing | input | resolving | over
    this.round     = 0;
    this.sequence  = [];
    this.technique = '';
    this.roundTimer = null;
    this.inputTimer = null;
    this.createdAt  = Date.now();
  }

  playerCount() { return Object.keys(this.players).length; }
  isFull()      { return this.playerCount() >= 2; }
  playerList()  {
    return Object.values(this.players).map(p => ({
      id: p.id, name: p.name, lives: p.lives
    }));
  }
  opponent(id)  { return Object.values(this.players).find(p => p.id !== id); }

  clearTimers() {
    clearTimeout(this.roundTimer);
    clearTimeout(this.inputTimer);
  }

  startMatch() {
    if (this.state !== 'lobby') return;
    if (this.playerCount() < 2) return;
    this.round = 0;
    for (const p of Object.values(this.players)) p.lives = LIVES;
    this.state = 'countdown';

    broadcast(this, {
      type: 'matchStart',
      players: this.playerList(),
    });

    // Small delay then start round 1
    setTimeout(() => this.startRound(), 1200);
  }

  startRound() {
    this.round++;
    this.sequence  = generateSequence(this.round);
    this.technique = randomTechnique();
    const inputMs  = inputTimeForRound(this.round);
    this.state     = 'showing';

    // reset per-round player state
    for (const p of Object.values(this.players)) {
      p.inputBuffer  = [];
      p.finishTime   = null;
      p.timedOut     = false;
    }

    // Tell clients to show the sequence
    broadcast(this, {
      type: 'roundStart',
      round:     this.round,
      sequence:  this.sequence,
      technique: this.technique,
      seals:     SEALS,
      showMs:    ROUND_SHOW_MS,
      countdownMs: COUNTDOWN_MS,
      inputMs:   inputMs,
    });

    // After show + countdown window, open input
    this.roundTimer = setTimeout(() => {
      this.state = 'input';
      broadcast(this, { type: 'inputOpen', inputMs });

      // Failsafe: if nobody finishes in time
      this.inputTimer = setTimeout(() => {
        this.resolveRound(true);
      }, inputMs + 500);

    }, ROUND_SHOW_MS + COUNTDOWN_MS);
  }

  handleInput(playerId, sealId) {
    if (this.state !== 'input') return;
    const p = this.players[playerId];
    if (!p || p.finishTime !== null || p.timedOut) return;

    const expected = this.sequence[p.inputBuffer.length];
    if (sealId === expected) {
      p.inputBuffer.push(sealId);
      send(p.ws, { type: 'inputAck', index: p.inputBuffer.length - 1, correct: true });

      if (p.inputBuffer.length === this.sequence.length) {
        // Player completed the sequence!
        p.finishTime = Date.now();
        send(p.ws, { type: 'sequenceComplete' });

        // Notify opponent that enemy finished (no time reveal yet)
        const opp = this.opponent(playerId);
        if (opp) send(opp.ws, { type: 'enemyProgress', done: true });

        this.checkRoundDone();
      } else {
        // Partial progress — tell opponent
        const opp = this.opponent(playerId);
        if (opp) send(opp.ws, { type: 'enemyProgress', index: p.inputBuffer.length - 1 });
      }
    } else {
      // Wrong seal — penalise: reset buffer, small delay flash, but player can retry
      // (design choice: wrong seal resets progress, keeps trying until timeout)
      p.inputBuffer = [];
      send(p.ws, { type: 'inputAck', index: -1, correct: false });
    }
  }

  checkRoundDone() {
    const players = Object.values(this.players);
    const allDone = players.every(p => p.finishTime !== null || p.timedOut);
    if (allDone) {
      clearTimeout(this.inputTimer);
      this.resolveRound(false);
    }
  }

  resolveRound(forceTimeout) {
    if (this.state === 'resolving' || this.state === 'over') return;
    this.state = 'resolving';
    clearTimeout(this.inputTimer);

    // If forced timeout, mark unfinished players as timed out
    for (const p of Object.values(this.players)) {
      if (p.finishTime === null) p.timedOut = true;
    }

    const players = Object.values(this.players);
    const [p1, p2] = players;
    if (!p1 || !p2) return;

    let winnerId = null;
    let loserId  = null;

    const t1 = p1.finishTime;
    const t2 = p2.finishTime;

    if (t1 !== null && t2 !== null) {
      // Both finished — faster wins
      if (t1 < t2) { winnerId = p1.id; loserId = p2.id; }
      else if (t2 < t1) { winnerId = p2.id; loserId = p1.id; }
      // exact tie — no lives lost
    } else if (t1 !== null) {
      winnerId = p1.id; loserId = p2.id;
    } else if (t2 !== null) {
      winnerId = p2.id; loserId = p1.id;
    }
    // Both timed out / wrong → tie

    if (loserId) {
      this.players[loserId].lives--;
    }

    const result = {
      type:     'roundResult',
      round:    this.round,
      winnerId,
      loserId,
      players:  this.playerList(),
    };
    broadcast(this, result);

    // Check match over
    const loser = loserId ? this.players[loserId] : null;
    if (loser && loser.lives <= 0) {
      setTimeout(() => this.endMatch(winnerId), 2000);
      return;
    }

    // Continue next round after delay
    setTimeout(() => this.startRound(), 2500);
  }

  endMatch(winnerId) {
    this.state = 'over';
    this.clearTimers();
    broadcast(this, {
      type:     'matchOver',
      winnerId,
      players:  this.playerList(),
    });
    // Clean up room after a delay
    setTimeout(() => rooms.delete(this.code), 30000);
  }

  removePlayer(id) {
    delete this.players[id];
    this.clearTimers();
    if (this.playerCount() > 0 && this.state !== 'over' && this.state !== 'lobby') {
      // Tell remaining player opponent disconnected
      broadcast(this, { type: 'opponentLeft' });
    }
    if (this.playerCount() === 0) {
      rooms.delete(this.code);
    }
  }
}

// ─── HTTP SERVER (serves a simple status page) ─────────────
const httpServer = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end(`Ninja Seal Game Server — ${rooms.size} active room(s)\nPort: ${PORT}\n`);
});

// ─── WEBSOCKET SERVER ─────────────────────────────────────
const wss = new WebSocketServer({ server: httpServer });

let nextId = 1;

wss.on('connection', (ws) => {
  const id = String(nextId++);
  let currentRoom = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {

      // ── CREATE ROOM ─────────────────────────────────────
      case 'createRoom': {
        if (currentRoom) return;
        let code;
        do { code = genCode(); } while (rooms.has(code));

        const room = new Room(code, id);
        room.players[id] = {
          id, ws,
          name: sanitize(msg.name) || `Ninja_${id}`,
          lives: LIVES,
          inputBuffer: [],
          finishTime: null,
          timedOut: false,
        };
        rooms.set(code, room);
        currentRoom = room;

        send(ws, {
          type: 'roomCreated',
          code,
          playerId: id,
          playerName: room.players[id].name,
          seals: SEALS,
        });
        break;
      }

      // ── JOIN ROOM ────────────────────────────────────────
      case 'joinRoom': {
        if (currentRoom) return;
        const code = (msg.code || '').toUpperCase().trim();
        const room = rooms.get(code);

        if (!room) {
          send(ws, { type: 'error', message: 'Room not found. Check the code.' });
          return;
        }
        if (room.isFull()) {
          send(ws, { type: 'error', message: 'Room is full.' });
          return;
        }
        if (room.state !== 'lobby') {
          send(ws, { type: 'error', message: 'Match already in progress.' });
          return;
        }

        room.players[id] = {
          id, ws,
          name: sanitize(msg.name) || `Ninja_${id}`,
          lives: LIVES,
          inputBuffer: [],
          finishTime: null,
          timedOut: false,
        };
        currentRoom = room;

        // Tell joining player their info
        send(ws, {
          type: 'roomJoined',
          code,
          playerId: id,
          playerName: room.players[id].name,
          players:  room.playerList(),
          seals: SEALS,
        });

        // Tell host opponent joined
        const host = room.players[room.hostId];
        if (host) {
          send(host.ws, {
            type: 'opponentJoined',
            players: room.playerList(),
          });
        }

        // Auto-start if both ready (host can also manually start)
        break;
      }

      // ── START MATCH (host only) ──────────────────────────
      case 'startMatch': {
        if (!currentRoom) return;
        if (id !== currentRoom.hostId) {
          send(ws, { type: 'error', message: 'Only host can start the match.' });
          return;
        }
        if (!currentRoom.isFull()) {
          send(ws, { type: 'error', message: 'Waiting for opponent to join.' });
          return;
        }
        currentRoom.startMatch();
        break;
      }

      // ── PLAYER SEAL INPUT ────────────────────────────────
      case 'sealInput': {
        if (!currentRoom) return;
        currentRoom.handleInput(id, msg.sealId);
        break;
      }

      // ── PING ─────────────────────────────────────────────
      case 'ping': {
        send(ws, { type: 'pong', ts: msg.ts });
        break;
      }
    }
  });

  ws.on('close', () => {
    if (currentRoom) {
      currentRoom.removePlayer(id);
      currentRoom = null;
    }
  });

  ws.on('error', () => {
    if (currentRoom) {
      currentRoom.removePlayer(id);
      currentRoom = null;
    }
  });

  // Send welcome
  send(ws, { type: 'connected', playerId: id, seals: SEALS });
});

// ─── CLEANUP STALE ROOMS ──────────────────────────────────
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.createdAt > 2 * 60 * 60 * 1000) { // 2 hours
      room.clearTimers();
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000);

// ─── SANITIZE ─────────────────────────────────────────────
function sanitize(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/[<>&"']/g, '').slice(0, 20).trim();
}

// ─── START ────────────────────────────────────────────────
httpServer.listen(PORT, () => {
  console.log(`\n╔══════════════════════════════════════╗`);
  console.log(`║   🥷 NINJA SEAL GAME SERVER ONLINE   ║`);
  console.log(`╠══════════════════════════════════════╣`);
  console.log(`║  Port   : ${String(PORT).padEnd(27)}║`);
  console.log(`║  Status : http://localhost:${String(PORT).padEnd(10)}║`);
  console.log(`╚══════════════════════════════════════╝\n`);
});
