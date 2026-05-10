// ui.js — Screen management, background canvas, DOM helpers

// ── SCREEN SYSTEM ────────────────────────────────────────
const screens = {};

export function initScreens() {
  document.querySelectorAll('.screen').forEach(el => {
    screens[el.id] = el;
  });
}

export function showScreen(id) {
  Object.entries(screens).forEach(([k, el]) => {
    if (k === id) { el.classList.remove('hidden'); el.classList.add('active'); }
    else          { el.classList.remove('active'); el.classList.add('hidden'); }
  });
}

// ── FLASH EFFECTS ────────────────────────────────────────
const flashEl = document.getElementById('screenFlash');
export function flashScreen(type) {
  flashEl.className = type;
  flashEl.style.opacity = '1';
  setTimeout(() => { flashEl.style.opacity = '0'; }, 150);
}

// ── LEVEL BANNER ─────────────────────────────────────────
const bannerEl = document.getElementById('levelBanner');
export function showBanner(text, ms = 1100) {
  bannerEl.textContent = text;
  bannerEl.classList.add('show');
  setTimeout(() => bannerEl.classList.remove('show'), ms);
}

// ── CONN INDICATOR ────────────────────────────────────────
export function setConnIndicator(state, label) {
  const dot = document.querySelector('#connIndicator .conn-dot');
  const lbl = document.getElementById('connLabel');
  dot.className = 'conn-dot ' + state;
  if (lbl) lbl.textContent = label;
}

// ── LIVES RENDER ─────────────────────────────────────────
export function renderLives(el, count, total = 3) {
  el.innerHTML = '';
  for (let i = 0; i < total; i++) {
    const s = document.createElement('span');
    s.textContent = i < count ? '❤️' : '🖤';
    el.appendChild(s);
  }
}

// ── STATUS BOX HELPER ────────────────────────────────────
export function setStatus(id, text, cls = '') {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.className = 'status-box ' + cls;
}

// ── SEAL BUTTON FLASH ─────────────────────────────────────
export function flashBtn(btn, type) {
  btn.classList.add('flash-' + type);
  setTimeout(() => btn.classList.remove('flash-' + type), 380);
}

// ── FULLSCREEN ────────────────────────────────────────────
export function initFullscreen() {
  const btn = document.getElementById('fsBtn');
  btn.addEventListener('click', () => {
    const doc = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      (doc.requestFullscreen || doc.webkitRequestFullscreen || (() => {})).call(doc);
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen || (() => {})).call(document);
    }
  });
}

// ── BACKGROUND CANVAS ─────────────────────────────────────
export function initBackground() {
  const canvas = document.getElementById('bgCanvas');
  const ctx    = canvas.getContext('2d');
  let W, H;
  const KANJI   = ['忍','術','印','火','水','土','風','雷'];
  const MAX_P   = 36;
  const MAX_S   = 7;
  let particles = [];
  let symbols   = [];

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function mkP() {
    return {
      x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 1.6 + 0.4,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -(Math.random() * 0.4 + 0.15),
      a: Math.random(),
      hue: Math.random() < 0.5 ? '260,100%,70%' : '190,100%,60%',
    };
  }
  function mkS() {
    return {
      x: Math.random() * W, y: Math.random() * H,
      char: KANJI[Math.floor(Math.random() * KANJI.length)],
      size: Math.random() * 20 + 13,
      a: Math.random() * 0.07 + 0.02,
      sp: Math.random() * 0.22 + 0.07,
      dr: (Math.random() - 0.5) * 0.22,
    };
  }

  function init() {
    particles = Array.from({ length: MAX_P }, mkP);
    symbols   = Array.from({ length: MAX_S }, mkS);
  }

  let lastTS = 0;
  function draw(ts) {
    const dt = Math.min(ts - lastTS, 50); lastTS = ts;
    ctx.clearRect(0, 0, W, H);

    const g = ctx.createRadialGradient(W/2, H*0.4, 0, W/2, H*0.4, H*0.9);
    g.addColorStop(0,   'rgba(20,10,60,1)');
    g.addColorStop(0.5, 'rgba(8,9,26,1)');
    g.addColorStop(1,   'rgba(2,3,10,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const f = dt / 16;
    symbols.forEach(s => {
      ctx.font      = `${s.size}px serif`;
      ctx.fillStyle = `rgba(123,47,255,${s.a})`;
      ctx.fillText(s.char, s.x, s.y);
      s.y -= s.sp * f; s.x += s.dr * f;
      if (s.y < -40) { s.y = H + 20; s.x = Math.random() * W; }
    });

    particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue},${p.a * 0.9})`;
      ctx.fill();
      p.x += p.vx * f; p.y += p.vy * f; p.a -= 0.002 * f;
      if (p.a <= 0 || p.y < 0) Object.assign(p, mkP(), { y: H + 5 });
    });

    const scanY = (ts / 28) % H;
    const sg = ctx.createLinearGradient(0, scanY - 25, 0, scanY + 25);
    sg.addColorStop(0, 'transparent');
    sg.addColorStop(0.5, 'rgba(0,212,255,0.028)');
    sg.addColorStop(1, 'transparent');
    ctx.fillStyle = sg;
    ctx.fillRect(0, scanY - 25, W, 50);

    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', () => { resize(); init(); });
  resize(); init();
  requestAnimationFrame(draw);
}

// ── KANJI ANIMATION ────────────────────────────────────────
export function initKanjiCycle() {
  const el    = document.getElementById('animKanji');
  const chars = ['忍','術','印','火','水','土','風','雷'];
  let i = 0;
  setInterval(() => {
    el.style.opacity = '0';
    el.style.transform = 'scale(0.8)';
    setTimeout(() => {
      i = (i + 1) % chars.length;
      el.textContent = chars[i];
      el.style.opacity = '1';
      el.style.transform = '';
    }, 300);
  }, 3500);
  el.style.transition = 'opacity .3s, transform .3s';
}
