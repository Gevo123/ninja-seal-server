// game.js — Core game loop: seal grid, timer, sequence display, round phases

import { flashScreen, flashBtn, showBanner, renderLives } from './ui.js';
import { sfxCorrect, sfxWrong, sfxTick, sfxLevelUp, sfxWin, sfxLose, vibrate } from './audio.js';
import { send } from './network.js';

// ── STATE ─────────────────────────────────────────────────
export const state = {
  myId:       '',
  myName:     '',
  enemyName:  '',
  myLives:    3,
  enemyLives: 3,
  seals:      [],     // [{id,emoji,name}]
  sequence:   [],
  inputBuffer:[],
  technique:  '',
  round:      0,
  inputOpen:  false,
  inputMs:    12000,
  timerRAF:   null,
  timerStart: 0,
  enemyDone:  false,
  enemyProgress: 0,
};

// ── SEAL GRID BUILD ───────────────────────────────────────
export function buildSealGrid(containerId) {
  const grid = document.getElementById(containerId);
  grid.innerHTML = '';

  state.seals.forEach(seal => {
    const btn = document.createElement('div');
    btn.className = 'seal-btn';
    btn.dataset.id = seal.id;
    btn.innerHTML = `<span class="seal-emoji">${seal.emoji}</span><span class="seal-name">${seal.name}</span>`;

    btn.addEventListener('touchstart', e => { e.preventDefault(); onTap(seal.id, btn); }, { passive: false });
    btn.addEventListener('mousedown',  e => { e.preventDefault(); onTap(seal.id, btn); });

    grid.appendChild(btn);
  });
}

export function setSealGridDisabled(disabled) {
  document.querySelectorAll('#sealGrid .seal-btn').forEach(b => {
    b.classList.toggle('disabled', disabled);
  });
}

// ── PHASE OVERLAY ─────────────────────────────────────────
export function showPhaseOverlay(technique, sequence, showMs, countdownMs, onDone) {
  const overlay = document.getElementById('phaseOverlay');
  document.getElementById('poTitle').textContent = '⚡ TECHNIQUE REVEALED ⚡';
  document.getElementById('poTech').textContent  = technique;

  const sealsEl = document.getElementById('poSeals');
  sealsEl.innerHTML = '';
  sequence.forEach((sid, i) => {
    const seal = state.seals.find(s => s.id === sid);
    const el   = document.createElement('div');
    el.className = 'po-seal';
    el.innerHTML = `<span>${seal?.emoji ?? '?'}</span><span class="po-seal-name">${seal?.name ?? sid}</span>`;
    sealsEl.appendChild(el);
    setTimeout(() => el.classList.add('revealed'), i * 120);
  });

  document.getElementById('poCountdown').textContent = '';
  overlay.classList.remove('hidden');
  overlay.classList.add('active');

  // After showMs reveal, start countdown
  setTimeout(() => {
    let count = 3;
    const cntEl = document.getElementById('poCountdown');
    cntEl.textContent = count;
    sfxTick();

    const iv = setInterval(() => {
      count--;
      if (count > 0) { cntEl.textContent = count; sfxTick(); }
      else {
        clearInterval(iv);
        overlay.classList.remove('active');
        overlay.classList.add('hidden');
        setTimeout(onDone, 300);
      }
    }, 800);
  }, showMs);
}

// ── SEQUENCE DISPLAY ──────────────────────────────────────
export function buildSequenceDisplay(hidden) {
  const disp = document.getElementById('sequenceDisplay');
  disp.innerHTML = '';
  state.sequence.forEach(sid => {
    const seal = state.seals.find(s => s.id === sid);
    const el   = document.createElement('div');
    el.className = 'seq-seal' + (hidden ? ' hidden-seal' : '');
    el.textContent = seal?.emoji ?? '?';
    disp.appendChild(el);
  });
}

export function revealSequenceItem(idx) {
  const items = document.querySelectorAll('#sequenceDisplay .seq-seal');
  if (items[idx]) {
    items[idx].classList.remove('hidden-seal');
    items[idx].classList.add('correct');
  }
}

export function revealFullSequence() {
  document.querySelectorAll('#sequenceDisplay .seq-seal').forEach((el, i) => {
    el.classList.remove('hidden-seal');
    el.style.opacity = '1'; el.style.filter = 'none';
  });
}

// ── PROGRESS DOTS ─────────────────────────────────────────
export function buildProgressDots() {
  const prog = document.getElementById('progressDots');
  prog.innerHTML = '';
  state.sequence.forEach(() => {
    const d = document.createElement('div');
    d.className = 'prog-dot';
    prog.appendChild(d);
  });
}

export function setProgressDot(idx, cls) {
  const dots = document.querySelectorAll('#progressDots .prog-dot');
  if (dots[idx]) dots[idx].classList.add(cls);
}

export function resetProgressDots() {
  document.querySelectorAll('#progressDots .prog-dot').forEach(d => {
    d.className = 'prog-dot';
  });
}

// ── TIMER ─────────────────────────────────────────────────
export function startTimer(durationMs) {
  state.timerStart = performance.now();
  state.inputMs    = durationMs;
  cancelAnimationFrame(state.timerRAF);
  tickTimer();
}

export function stopTimer() {
  cancelAnimationFrame(state.timerRAF);
}

function tickTimer() {
  if (!state.inputOpen) return;
  const elapsed = performance.now() - state.timerStart;
  const ratio   = Math.max(0, 1 - elapsed / state.inputMs);
  const bar     = document.getElementById('timerBar');
  if (bar) {
    bar.style.width = (ratio * 100) + '%';
    if      (ratio < 0.3) bar.style.background = 'linear-gradient(90deg,#ff2255,#ff6b35)';
    else if (ratio < 0.6) bar.style.background = 'linear-gradient(90deg,#ffd700,#00d4ff)';
    else                  bar.style.background = 'linear-gradient(90deg,#00ff88,#00d4ff)';
  }
  state.timerRAF = requestAnimationFrame(tickTimer);
}

// ── SEAL TAP HANDLER ─────────────────────────────────────
function onTap(sealId, btn) {
  if (!state.inputOpen) return;
  vibrate(18);

  const idx      = state.inputBuffer.length;
  const expected = state.sequence[idx];

  if (sealId === expected) {
    state.inputBuffer.push(sealId);
    sfxCorrect();
    flashBtn(btn, 'ok');
    setProgressDot(idx, 'filled');
    revealSequenceItem(idx);
    // Send to server
    send({ type: 'sealInput', sealId });
  } else {
    sfxWrong();
    flashBtn(btn, 'bad');
    setProgressDot(idx, 'error');
    flashScreen('wrong');
    vibrate([60, 30, 60]);
    // Server resets buffer; reset local too
    state.inputBuffer = [];
    setTimeout(resetProgressDots, 400);
  }
}

// ── HUD UPDATE ────────────────────────────────────────────
export function updateHUD() {
  const myLivesEl    = document.getElementById('myLivesEl');
  const enemyLivesEl = document.getElementById('enemyLivesEl');
  const myNameEl     = document.getElementById('myNameEl');
  const enemyNameEl  = document.getElementById('enemyNameEl');
  const roundEl      = document.getElementById('roundEl');

  renderLives(myLivesEl,    state.myLives);
  renderLives(enemyLivesEl, state.enemyLives);
  if (myNameEl)    myNameEl.textContent    = state.myName;
  if (enemyNameEl) enemyNameEl.textContent = state.enemyName;
  if (roundEl)     roundEl.textContent     = `ROUND ${state.round}`;
}

// ── ENEMY PROGRESS ────────────────────────────────────────
export function updateEnemyProgress(index, done) {
  const el = document.getElementById('enemyProgressLabel');
  if (!el) return;
  if (done)   el.textContent = '⚡ ENEMY FINISHED!';
  else if (index !== undefined) el.textContent = `ENEMY: ${index + 1}/${state.sequence.length} seals`;
}

export function clearEnemyProgress() {
  const el = document.getElementById('enemyProgressLabel');
  if (el) el.textContent = '';
}

// ── PHASE LABEL ──────────────────────────────────────────
export function setPhaseLabel(text) {
  const el = document.getElementById('phaseLabel');
  if (el) el.textContent = text;
}

export function setTechniqueName(text) {
  const el = document.getElementById('techniqueName');
  if (el) el.textContent = text;
}
