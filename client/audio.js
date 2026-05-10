// audio.js — Web Audio API engine with SFX + procedural background music

let ctx = null;
let masterGain = null;
let musicGain = null;
let sfxGain = null;
let musicOscs = [];
let musicNodes = [];
let musicRunning = false;
let unlocked = false;

export const settings = {
  sound:   true,
  music:   true,
  vibrate: true,
  volume:  0.70,
};

// ── UNLOCK AUDIO CONTEXT (required on mobile) ─────────────
export function unlock() {
  if (unlocked) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = ctx.createGain();
    masterGain.gain.value = settings.volume;
    masterGain.connect(ctx.destination);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 1.0;
    sfxGain.connect(masterGain);

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.25;
    musicGain.connect(masterGain);

    unlocked = true;
    if (settings.music) startMusic();
  } catch (e) {
    console.warn('AudioContext failed:', e);
  }
}

export function setVolume(v) {
  settings.volume = v;
  if (masterGain) masterGain.gain.value = v;
}

export function toggleSound(on) {
  settings.sound = on;
  if (sfxGain) sfxGain.gain.value = on ? 1.0 : 0;
}

export function toggleMusic(on) {
  settings.music = on;
  if (on) startMusic();
  else     stopMusic();
}

// ── LOW-LEVEL BEEP HELPER ─────────────────────────────────
function beep(freq, dur, type = 'sine', vol = 0.3, decay) {
  if (!unlocked || !ctx) return;
  try {
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(sfxGain);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (decay ?? dur));
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + dur);
  } catch (e) {}
}

// ── SFX ───────────────────────────────────────────────────
export function sfxCorrect() {
  if (!settings.sound) return;
  beep(523, 0.08, 'sine', 0.28, 0.08);
  setTimeout(() => beep(784, 0.12, 'sine', 0.22, 0.1), 75);
}

export function sfxWrong() {
  if (!settings.sound) return;
  beep(180, 0.24, 'sawtooth', 0.22, 0.24);
  setTimeout(() => beep(150, 0.18, 'sawtooth', 0.16, 0.18), 95);
}

export function sfxWin() {
  if (!settings.sound) return;
  [523, 659, 784, 1047].forEach((f, i) =>
    setTimeout(() => beep(f, 0.16, 'sine', 0.28, 0.16), i * 110));
}

export function sfxLose() {
  if (!settings.sound) return;
  [300, 240, 180, 120].forEach((f, i) =>
    setTimeout(() => beep(f, 0.22, 'sawtooth', 0.2, 0.22), i * 95));
}

export function sfxTick() {
  if (!settings.sound) return;
  beep(880, 0.04, 'square', 0.12, 0.04);
}

export function sfxLevelUp() {
  if (!settings.sound) return;
  [392, 523, 659, 784, 1047].forEach((f, i) =>
    setTimeout(() => beep(f, 0.12, 'sine', 0.26, 0.12), i * 75));
}

export function sfxConnect() {
  if (!settings.sound) return;
  beep(440, 0.1, 'sine', 0.2, 0.1);
  setTimeout(() => beep(660, 0.14, 'sine', 0.22, 0.14), 100);
}

// ── BACKGROUND MUSIC (procedural) ────────────────────────
// A simple pentatonic drone with arpeggiated melody
const PENTATONIC = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99];
const BASS_NOTES = [55, 73.42, 65.41, 82.41];
let melodyTimer = null;
let bassTimer   = null;
let droneNodes  = [];

export function startMusic() {
  if (!unlocked || !ctx || musicRunning) return;
  musicRunning = true;

  // Drone pad — two detuned oscillators for atmosphere
  [110, 110.5].forEach(f => {
    const osc = ctx.createOscillator();
    const g   = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    g.gain.value = 0.08;
    osc.connect(g);
    g.connect(musicGain);
    osc.start();
    droneNodes.push(osc, g);
  });

  // Melody loop
  let melodyStep = 0;
  function playMelodyNote() {
    if (!musicRunning) return;
    const freq = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
    try {
      const osc = ctx.createOscillator();
      const g   = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.12, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.connect(g); g.connect(musicGain);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);
    } catch (e) {}
    melodyTimer = setTimeout(playMelodyNote, 280 + Math.random() * 220);
  }

  // Bass loop
  let bassStep = 0;
  function playBassNote() {
    if (!musicRunning) return;
    const freq = BASS_NOTES[bassStep % BASS_NOTES.length];
    bassStep++;
    try {
      const osc = ctx.createOscillator();
      const g   = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.07, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.connect(g); g.connect(musicGain);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.8);
    } catch (e) {}
    bassTimer = setTimeout(playBassNote, 800);
  }

  setTimeout(playMelodyNote, 200);
  setTimeout(playBassNote, 400);
}

export function stopMusic() {
  musicRunning = false;
  clearTimeout(melodyTimer);
  clearTimeout(bassTimer);
  droneNodes.forEach(n => { try { n.stop?.(); n.disconnect?.(); } catch (e) {} });
  droneNodes = [];
}

// ── VIBRATION ─────────────────────────────────────────────
export function vibrate(pattern) {
  if (settings.vibrate && navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}
