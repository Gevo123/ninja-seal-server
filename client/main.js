// main.js — Application entry point: UI flows, network events, game orchestration

import * as Net  from './network.js';
import * as UI   from './ui.js';
import * as Game from './game.js';
import * as Audio from './audio.js';

// ── INIT ─────────────────────────────────────────────────
UI.initScreens();
UI.initBackground();
UI.initFullscreen();
UI.initKanjiCycle();
UI.showScreen('s-menu');

// Default server address
const DEFAULT_SERVER = (() => {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const host  = location.hostname || 'localhost';
  const port  = '3000';
  return `${proto}://${host}:${port}`;
})();
const serverInput = document.getElementById('inputServer');
if (serverInput) serverInput.value = DEFAULT_SERVER;

// ── AUDIO UNLOCK ─────────────────────────────────────────
document.addEventListener('touchstart', Audio.unlock, { once: true, passive: true });
document.addEventListener('mousedown',  Audio.unlock, { once: true, passive: true });

// ── PREVENT MOBILE DEFAULTS ───────────────────────────────
document.addEventListener('touchmove',    e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu',  e => e.preventDefault());
document.addEventListener('selectstart',  e => e.preventDefault());
document.addEventListener('dblclick',     e => e.preventDefault());

// ── SETTINGS STATE ────────────────────────────────────────
const settings = { sound: true, music: true, vibrate: true, volume: 0.70 };

document.getElementById('togSound').addEventListener('click', function () {
  settings.sound = !settings.sound;
  this.classList.toggle('on', settings.sound);
  Audio.toggleSound(settings.sound);
});
document.getElementById('togMusic').addEventListener('click', function () {
  settings.music = !settings.music;
  this.classList.toggle('on', settings.music);
  Audio.toggleMusic(settings.music);
});
document.getElementById('togVibrate').addEventListener('click', function () {
  settings.vibrate = !settings.vibrate;
  this.classList.toggle('on', settings.vibrate);
  Audio.settings.vibrate = settings.vibrate;
});
document.getElementById('volumeSlider').addEventListener('input', function () {
  Audio.setVolume(this.value / 100);
});

// ── BUTTON ROUTING ────────────────────────────────────────
document.body.addEventListener('click', e => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  Audio.vibrate(12);
  routes[action]?.();
});
document.body.addEventListener('touchend', e => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  e.preventDefault();
  Audio.vibrate(12);
  routes[action]?.();
}, { passive: false });

const routes = {
  gotoMenu()     { UI.showScreen('s-menu'); },
  gotoOnline()   { UI.showScreen('s-connect'); },
  gotoSettings() { UI.showScreen('s-settings'); },
  gotoLobby()    { UI.showScreen('s-lobby'); },
  gotoJoin()     { UI.showScreen('s-join'); },
  cancelRoom()   { Net.send({ type: 'cancelRoom' }); UI.showScreen('s-lobby'); },
  goLobbyAfterMatch() { UI.showScreen('s-lobby'); },
  doDisconnect() {
    Net.disconnect();
    UI.setConnIndicator('disconnected', 'Not connected');
    UI.showScreen('s-menu');
  },
  doConnect:     doConnect,
  doCreateRoom:  doCreateRoom,
  doJoinRoom:    doJoinRoom,
};

// ── CONNECT TO SERVER ─────────────────────────────────────
async function doConnect() {
  const url  = (document.getElementById('inputServer')?.value || '').trim();
  const name = (document.getElementById('inputName')?.value  || '').trim() || 'Ninja';

  if (!url) { UI.setStatus('connectStatus', 'Enter a server address', 'err'); return; }

  UI.setStatus('connectStatus', 'Connecting…', 'waiting');
  UI.setConnIndicator('connecting', 'Connecting…');

  try {
    await Net.connect(url);
    Game.state.myName = name;
    UI.setStatus('connectStatus', '✓ Connected!', 'ok');
    UI.setConnIndicator('connected', 'Connected');
    Audio.sfxConnect();
    document.getElementById('lobbyPlayerName').textContent = `Connected as: ${name}`;
    setTimeout(() => UI.showScreen('s-lobby'), 600);
  } catch (err) {
    UI.setStatus('connectStatus', '✗ ' + err.message, 'err');
    UI.setConnIndicator('disconnected', 'Failed');
  }
}

// ── CREATE ROOM ───────────────────────────────────────────
function doCreateRoom() {
  Net.send({ type: 'createRoom', name: Game.state.myName });
  UI.showScreen('s-host');
  UI.setStatus('hostStatus', 'Creating room…', 'waiting');
  document.getElementById('btnStartMatch').style.display = 'none';
  document.getElementById('hostCode').textContent = '…';
}

// ── JOIN ROOM ─────────────────────────────────────────────
function doJoinRoom() {
  const code = (document.getElementById('joinCodeInput')?.value || '').trim().toUpperCase();
  if (code.length !== 6) {
    UI.setStatus('joinStatus', 'Please enter a 6-character code', 'err');
    return;
  }
  Net.send({ type: 'joinRoom', name: Game.state.myName, code });
  UI.setStatus('joinStatus', 'Joining…', 'waiting');
}

// ── NETWORK EVENT HANDLERS ────────────────────────────────
Net.on('open', () => {
  UI.setConnIndicator('connected', 'Online');
});

Net.on('close', () => {
  UI.setConnIndicator('disconnected', 'Disconnected');
  UI.showBanner('Connection lost', 2000);
});

Net.on('ping', ({ ping }) => {
  const el = document.getElementById('pingEl');
  if (el) el.textContent = ping + 'ms';
});

Net.on('connected', (msg) => {
  // Server welcome — seals may arrive here or in roomCreated
  if (msg.seals) Game.state.seals = msg.seals;
});

Net.on('error', (msg) => {
  UI.setStatus('connectStatus', '✗ ' + (msg.message || 'Error'), 'err');
  UI.setStatus('hostStatus',    '✗ ' + (msg.message || 'Error'), 'err');
  UI.setStatus('joinStatus',    '✗ ' + (msg.message || 'Error'), 'err');
});

// ── ROOM CREATED ─────────────────────────────────────────
Net.on('roomCreated', (msg) => {
  if (msg.seals) Game.state.seals = msg.seals;
  Game.state.myId = msg.playerId;
  document.getElementById('hostCode').textContent = msg.code;
  UI.setStatus('hostStatus', 'Waiting for opponent…', 'waiting');
  document.getElementById('btnStartMatch').style.display = 'none';
});

// ── OPPONENT JOINED ──────────────────────────────────────
Net.on('opponentJoined', (msg) => {
  const opp = msg.players.find(p => p.id !== Game.state.myId);
  if (opp) Game.state.enemyName = opp.name;
  UI.setStatus('hostStatus', `✓ ${Game.state.enemyName} joined! Ready.`, 'ok');
  document.getElementById('btnStartMatch').style.display = 'block';
  Audio.sfxConnect();
  Audio.vibrate([80, 40, 80]);
});

// Host presses Start Match
document.getElementById('btnStartMatch').addEventListener('click', () => {
  Net.send({ type: 'startMatch' });
});
document.getElementById('btnStartMatch').addEventListener('touchend', e => {
  e.preventDefault();
  Net.send({ type: 'startMatch' });
}, { passive: false });

// ── ROOM JOINED ───────────────────────────────────────────
Net.on('roomJoined', (msg) => {
  if (msg.seals) Game.state.seals = msg.seals;
  Game.state.myId = msg.playerId;
  const opp = msg.players.find(p => p.id !== Game.state.myId);
  if (opp) Game.state.enemyName = opp.name;
  UI.setStatus('joinStatus', `✓ Joined! Waiting for host to start…`, 'ok');
  Audio.sfxConnect();
});

// ── MATCH START ───────────────────────────────────────────
Net.on('matchStart', (msg) => {
  // Find my player and opponent
  const me  = msg.players.find(p => p.id === Game.state.myId);
  const opp = msg.players.find(p => p.id !== Game.state.myId);
  if (me)  { Game.state.myName    = me.name;  Game.state.myLives    = me.lives;  }
  if (opp) { Game.state.enemyName = opp.name; Game.state.enemyLives = opp.lives; }

  // VS splash
  document.getElementById('vsName1').textContent = Game.state.myName;
  document.getElementById('vsName2').textContent = Game.state.enemyName;
  UI.showScreen('s-vs');
  Audio.sfxLevelUp();

  // Build seal grid
  Game.buildSealGrid('sealGrid');

  setTimeout(() => {
    UI.showScreen('s-game');
    Game.updateHUD();
  }, 2200);
});

// ── ROUND START ───────────────────────────────────────────
Net.on('roundStart', (msg) => {
  Game.state.round     = msg.round;
  Game.state.sequence  = msg.sequence;
  Game.state.technique = msg.technique;
  Game.state.inputBuffer   = [];
  Game.state.inputOpen     = false;
  Game.state.enemyDone     = false;
  Game.state.enemyProgress = 0;

  if (msg.seals) Game.state.seals = msg.seals;

  // Make sure game screen is showing
  UI.showScreen('s-game');
  Game.updateHUD();
  Game.setTechniqueName(msg.technique);
  Game.setPhaseLabel('MEMORIZE THE SEALS');
  Game.buildSequenceDisplay(false); // show briefly
  Game.buildProgressDots();
  Game.clearEnemyProgress();
  Game.setSealGridDisabled(true);

  // Reset timer bar
  const bar = document.getElementById('timerBar');
  if (bar) { bar.style.width = '100%'; bar.style.background = 'linear-gradient(90deg,#00ff88,#00d4ff)'; }

  // Show phase overlay with the sequence
  Game.showPhaseOverlay(msg.technique, msg.sequence, msg.showMs, msg.countdownMs, () => {
    Game.setPhaseLabel('WAITING FOR GO…');
    Game.buildSequenceDisplay(true); // hide seals, wait for inputOpen
  });
});

// ── INPUT OPEN ────────────────────────────────────────────
Net.on('inputOpen', (msg) => {
  Game.state.inputOpen = true;
  Game.state.inputBuffer = [];
  Game.setSealGridDisabled(false);
  Game.setPhaseLabel('⚡ RACE! TAP THE SEALS');
  Game.startTimer(msg.inputMs);
});

// ── INPUT ACK (from server) ───────────────────────────────
Net.on('inputAck', (msg) => {
  if (msg.correct && msg.index >= 0) {
    // Already handled visually in game.js onTap
  } else if (!msg.correct) {
    // Server confirmed wrong — visual reset already done locally
    UI.flashScreen('wrong');
  }
});

// ── SEQUENCE COMPLETE (my side) ──────────────────────────
Net.on('sequenceComplete', () => {
  Game.state.inputOpen = false;
  Game.stopTimer();
  Game.setSealGridDisabled(true);
  Game.setPhaseLabel('⚡ DONE! Waiting for opponent…');
  Audio.sfxLevelUp();
  UI.flashScreen('levelup');
});

// ── ENEMY PROGRESS ────────────────────────────────────────
Net.on('enemyProgress', (msg) => {
  if (msg.done) {
    Game.state.enemyDone = true;
    Game.updateEnemyProgress(undefined, true);
  } else {
    Game.updateEnemyProgress(msg.index, false);
  }
});

// ── ROUND RESULT ─────────────────────────────────────────
Net.on('roundResult', (msg) => {
  Game.state.inputOpen = false;
  Game.stopTimer();
  Game.setSealGridDisabled(true);

  // Update lives from authoritative server data
  const me  = msg.players.find(p => p.id === Game.state.myId);
  const opp = msg.players.find(p => p.id !== Game.state.myId);
  if (me)  Game.state.myLives    = me.lives;
  if (opp) Game.state.enemyLives = opp.lives;

  const iWon  = msg.winnerId === Game.state.myId;
  const iLost = msg.loserId  === Game.state.myId;
  const isTie = !msg.winnerId;

  // Show round result overlay
  const card = document.getElementById('roundResultCard');
  const icon = document.getElementById('rrIcon');
  const title= document.getElementById('rrTitle');
  const sub  = document.getElementById('rrSub');

  if (isTie) {
    card.style.borderColor = 'rgba(255,215,0,.4)';
    icon.textContent  = '⚡';
    title.textContent = 'TIE ROUND';
    title.style.color = 'var(--gold)';
    sub.textContent   = 'No lives lost';
    Audio.sfxTick();
  } else if (iWon) {
    card.style.borderColor = 'rgba(0,255,136,.4)';
    icon.textContent  = '🏆';
    title.textContent = 'ROUND WIN!';
    title.style.color = 'var(--green)';
    sub.textContent   = 'Enemy loses a life';
    Audio.sfxWin();
    Audio.vibrate([50, 30, 100]);
  } else {
    card.style.borderColor = 'rgba(255,34,85,.4)';
    icon.textContent  = '💀';
    title.textContent = 'ROUND LOST';
    title.style.color = 'var(--red)';
    sub.textContent   = 'You lose a life';
    Audio.sfxLose();
    Audio.vibrate([200, 80, 200]);
    UI.flashScreen('wrong');
  }

  UI.renderLives(document.getElementById('rrMyHearts'),    Game.state.myLives);
  UI.renderLives(document.getElementById('rrEnemyHearts'), Game.state.enemyLives);
  document.getElementById('rrMyName').textContent    = Game.state.myName;
  document.getElementById('rrEnemyName').textContent = Game.state.enemyName;

  UI.showScreen('s-roundResult');

  // Return to game screen before next round starts
  setTimeout(() => {
    UI.showScreen('s-game');
    Game.updateHUD();
    Game.setTechniqueName('');
    Game.setPhaseLabel('NEXT ROUND INCOMING…');
  }, 2200);
});

// ── MATCH OVER ────────────────────────────────────────────
Net.on('matchOver', (msg) => {
  Game.state.inputOpen = false;
  Game.stopTimer();
  Game.setSealGridDisabled(true);

  const iWon = msg.winnerId === Game.state.myId;
  const me   = msg.players.find(p => p.id === Game.state.myId);

  document.getElementById('endIcon').textContent  = iWon ? '🏆' : '💀';
  document.getElementById('endTitle').textContent = iWon ? 'VICTORY!' : 'DEFEATED!';
  document.getElementById('endTitle').style.color = iWon ? 'var(--gold)' : 'var(--red)';
  document.getElementById('endSub').textContent   = iWon
    ? 'You are the stronger ninja!'
    : 'Train harder, young ninja…';

  document.getElementById('statRounds').textContent = Game.state.round;
  document.getElementById('statLives').textContent  = me ? me.lives : 0;

  if (iWon) { Audio.sfxWin(); Audio.vibrate([100,50,100,50,300]); }
  else       { Audio.sfxLose(); Audio.vibrate([300,100,300]); }

  setTimeout(() => UI.showScreen('s-matchOver'), 600);
});

// ── OPPONENT LEFT ─────────────────────────────────────────
Net.on('opponentLeft', () => {
  Game.state.inputOpen = false;
  Game.stopTimer();
  UI.showBanner('Opponent disconnected', 2500);
  setTimeout(() => UI.showScreen('s-lobby'), 2000);
});

// ── CODE INPUT FORMATTING ────────────────────────────────
const codeInput = document.getElementById('joinCodeInput');
if (codeInput) {
  codeInput.addEventListener('input', function () {
    this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });
}
