/*
 * Snake — a calm take on the classic.
 *
 * Modes:
 *   Chill   (default) walls wrap around, steady slow speed, only bumping yourself ends a round.
 *   Classic           walls end the round, speed rises a little as you grow.
 *
 * Follows the Calm Arcade game interface:
 *   export default { id, name, mount(container, api), unmount() }
 */

/* ---------- Settings you can tweak ---------- */

const GRID = 18; // board is GRID x GRID cells

const MODES = {
  chill: {
    label: 'Chill',
    blurb: 'Walls wrap. Slow & steady.',
    wrap: true,
    stepMs: () => 150,
  },
  classic: {
    label: 'Classic',
    blurb: 'Walls count. Speeds up a bit.',
    wrap: false,
    stepMs: (score) => Math.max(80, 135 - score * 2.5),
  },
};

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const KEY_TO_DIR = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right',
  W: 'up', S: 'down', A: 'left', D: 'right',
};

const COLORS = {
  board: '#232636',
  dot: 'rgba(236, 233, 245, 0.06)',
  food: '#f4c7a8',
  leaf: '#a8d5ba',
  eye: '#1c1e2b',
  particles: ['#f4c7a8', '#a8d5ba', '#f1e3a6', '#c3b1e1'],
};

const MAX_QUEUED_TURNS = 3; // quick key presses are remembered, so turns never get "eaten"

/* ---------- The game ---------- */

function createSnake(container, api) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { icons } = api;

  /* --- Build the screen --- */
  container.innerHTML = `
    <div class="hud">
      <button class="btn btn-ghost btn-icon" data-action="back" aria-label="Back to arcade" title="Back to arcade">${icons.back}</button>
      <div class="hud-stats">
        <div class="hud-stat">
          <span class="hud-stat-label">Score</span>
          <span class="hud-stat-value" data-el="score">0</span>
        </div>
        <div class="hud-stat">
          <span class="hud-stat-label" data-el="best-label">Best</span>
          <span class="hud-stat-value" data-el="best">0</span>
        </div>
      </div>
      <button class="btn btn-ghost btn-icon" data-action="sound" aria-pressed="false"></button>
      <button class="btn btn-ghost btn-icon" data-action="pause" aria-label="Pause" title="Pause (P)">${icons.pause}</button>
    </div>
    <div class="board" data-el="board">
      <canvas aria-label="Snake board" role="img"></canvas>
      <div class="overlay" data-el="overlay" hidden></div>
    </div>
    <div class="dpad" aria-label="Arrow buttons">
      <button data-dir="up" aria-label="Up">${icons.up}</button>
      <button data-dir="left" aria-label="Left">${icons.left}</button>
      <button data-dir="down" aria-label="Down">${icons.down}</button>
      <button data-dir="right" aria-label="Right">${icons.right}</button>
    </div>
    <p class="sr-only" aria-live="polite" data-el="live"></p>
  `;

  const $ = (sel) => container.querySelector(`[data-el="${sel}"]`);
  const boardEl = $('board');
  const overlayEl = $('overlay');
  const scoreEl = $('score');
  const bestEl = $('best');
  const bestLabelEl = $('best-label');
  const liveEl = $('live');
  const pauseBtn = container.querySelector('[data-action="pause"]');
  const soundBtn = container.querySelector('[data-action="sound"]');
  const canvas = boardEl.querySelector('canvas');
  const ctx = canvas.getContext('2d');

  /* --- Game state --- */
  let modeId = MODES[api.storage.getPref('mode')] ? api.storage.getPref('mode') : 'chill';
  let state = 'ready';     // 'ready' | 'playing' | 'paused' | 'over'
  let snake = [];          // array of {x, y}; snake[0] is the head
  let dir = DIRS.right;    // direction the snake is moving now
  let turnQueue = [];      // buffered turns waiting for the next step
  let food = { x: 0, y: 0 };
  let score = 0;
  let bestAtStart = 0;     // personal best when this round began
  let beatBest = false;
  let overAt = 0;          // time the round ended (tiny grace period before restart)

  /* --- Drawing & animation state --- */
  let cell = 20;           // size of one cell in CSS pixels
  let accumulator = 0;
  let lastTime = performance.now();
  let rafId = 0;
  let headBump = 0;        // 1 → 0 after eating: head briefly grows
  let particles = [];

  /* ---------- Board sizing (crisp on high-DPI screens) ---------- */

  function resize() {
    const rect = boardEl.getBoundingClientRect();
    const size = Math.max(GRID * 8, Math.min(rect.width, rect.height));
    cell = Math.floor(size / GRID);
    const px = cell * GRID;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${px}px`;
    canvas.style.height = `${px}px`;
    canvas.width = Math.round(px * dpr);
    canvas.height = Math.round(px * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(boardEl);

  /* ---------- Round control ---------- */

  function resetBoard() {
    const mid = Math.floor(GRID / 2);
    // All three segments start on one cell, so the very first move can go any direction.
    snake = [{ x: mid, y: mid }, { x: mid, y: mid }, { x: mid, y: mid }];
    dir = DIRS.right;
    turnQueue = [];
    score = 0;
    beatBest = false;
    particles = [];
    placeFood();
    updateHud();
  }

  function start(firstDir) {
    resetBoard();
    if (firstDir) dir = DIRS[firstDir];
    bestAtStart = api.storage.getBest(modeId);
    state = 'playing';
    accumulator = MODES[modeId].stepMs(0) * 0.6; // first step comes quickly
    hideOverlay();
    updatePauseButton();
    api.sound.play('start');
    announce(`${MODES[modeId].label} round started.`);
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    updatePauseButton();
    showPauseOverlay();
  }

  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    lastTime = performance.now();
    hideOverlay();
    updatePauseButton();
  }

  function endRound(filledBoard = false) {
    state = 'over';
    overAt = performance.now();
    const isNewBest = api.storage.setBest(score, modeId);
    updateHud();
    updatePauseButton();
    api.sound.play(isNewBest && score > 0 ? 'best' : 'soft');
    showOverOverlay(isNewBest && score > 0, filledBoard);
  }

  /* ---------- One step of the game ---------- */

  function step() {
    if (turnQueue.length) dir = turnQueue.shift();

    const head = snake[0];
    let nx = head.x + dir.x;
    let ny = head.y + dir.y;

    if (MODES[modeId].wrap) {
      nx = (nx + GRID) % GRID;
      ny = (ny + GRID) % GRID;
    } else if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
      return endRound();
    }

    const eating = nx === food.x && ny === food.y;
    // The tail moves out of the way this step unless we're growing.
    const body = eating ? snake : snake.slice(0, -1);
    if (body.some((s) => s.x === nx && s.y === ny)) return endRound();

    snake.unshift({ x: nx, y: ny });

    if (eating) {
      score += 1;
      onEat(nx, ny);
      if (!placeFood()) return endRound(true); // board is full, wow
    } else {
      snake.pop();
    }
  }

  function onEat(x, y) {
    api.sound.play('pop');
    updateHud(true);
    if (!reducedMotion) {
      headBump = 1;
      spawnParticles((x + 0.5) * cell, (y + 0.5) * cell);
    }
    // Quietly mark a new personal best the moment it happens (no fanfare mid-run).
    if (!beatBest && bestAtStart > 0 && score > bestAtStart) {
      beatBest = true;
      bestEl.style.color = 'var(--butter)';
    }
  }

  /** Puts food on a random empty cell. Returns false if there is no room left. */
  function placeFood() {
    const taken = new Set(snake.map((s) => `${s.x},${s.y}`));
    const free = [];
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!taken.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    if (!free.length) return false;
    food = free[Math.floor(Math.random() * free.length)];
    return true;
  }

  /* ---------- Input ---------- */

  function queueTurn(name) {
    if (state === 'ready') return start(name); // the first arrow press starts the round
    if (state === 'paused') resume();
    if (state !== 'playing') return;

    const next = DIRS[name];
    const last = turnQueue.length ? turnQueue[turnQueue.length - 1] : dir;
    const isReverse = next.x === -last.x && next.y === -last.y;
    const isSame = next.x === last.x && next.y === last.y;
    if (isReverse || isSame || turnQueue.length >= MAX_QUEUED_TURNS) return;
    turnQueue.push(next);
  }

  /** Space / Enter: start, resume or play again, depending on the moment. */
  function primaryAction() {
    if (state === 'ready') start();
    else if (state === 'paused') resume();
    else if (state === 'over' && performance.now() - overAt > 400) start();
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const dirName = KEY_TO_DIR[e.key];
    if (dirName) {
      e.preventDefault();
      // On the round-over screen arrows do nothing, so a stray press never restarts by surprise.
      if (state !== 'over') queueTurn(dirName);
      return;
    }

    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      e.preventDefault();
      if (state === 'playing') pause();
      else if (state === 'paused') resume();
      return;
    }

    if (e.key === ' ' || e.key === 'Enter') {
      // If a button has focus, let the button do its own job.
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      primaryAction();
    }
  }

  // Swipes: works anywhere on the board, including over the start screen.
  let swipeStart = null;
  const SWIPE_MIN = 24; // px

  function onPointerDown(e) {
    if (e.target.closest('button')) return;
    swipeStart = { x: e.clientX, y: e.clientY };
  }
  function onPointerMove(e) {
    if (!swipeStart) return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
    if (state !== 'over') {
      queueTurn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    }
    swipeStart = { x: e.clientX, y: e.clientY }; // allows several turns in one gesture
  }
  function onPointerUp() { swipeStart = null; }

  // On-screen arrow pad (touch devices). pointerdown feels instant.
  function onDpad(e) {
    const btn = e.target.closest('[data-dir]');
    if (!btn) return;
    e.preventDefault();
    if (state !== 'over') queueTurn(btn.dataset.dir);
  }

  // Buttons anywhere in the game (HUD and overlays) use data-action.
  function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    switch (btn.dataset.action) {
      case 'back': api.backToHub(); break;
      case 'pause': state === 'paused' ? resume() : pause(); break;
      case 'sound': api.sound.setOn(!api.sound.isOn()); updateSoundButton(); break;
      case 'start': start(); break;
      case 'resume': resume(); break;
      case 'again': start(); break;
      case 'change-pace': state = 'ready'; resetBoard(); showReadyOverlay(); updatePauseButton(); break;
      case 'mode':
        modeId = btn.dataset.mode;
        api.storage.setPref('mode', modeId);
        updateHud();
        showReadyOverlay();
        break;
    }
  }

  // Pause automatically if the player switches tabs or apps. No penalty, just a pause.
  function onHidden() { if (document.hidden) pause(); }
  function onBlur() { pause(); }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onHidden);
  boardEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  container.querySelector('.dpad').addEventListener('pointerdown', onDpad);
  container.addEventListener('click', onClick);

  /* ---------- HUD & overlays ---------- */

  function updateHud(bump = false) {
    scoreEl.textContent = score;
    const best = Math.max(api.storage.getBest(modeId), score);
    bestEl.textContent = best;
    if (!beatBest) bestEl.style.color = '';
    bestLabelEl.textContent = `Best · ${MODES[modeId].label}`;
    if (bump && !reducedMotion) {
      scoreEl.classList.remove('bump');
      void scoreEl.offsetWidth; // restart the CSS animation
      scoreEl.classList.add('bump');
    }
  }

  function updatePauseButton() {
    const paused = state === 'paused';
    pauseBtn.innerHTML = paused ? icons.play : icons.pause;
    pauseBtn.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
    pauseBtn.title = paused ? 'Resume (P)' : 'Pause (P)';
    pauseBtn.disabled = state !== 'playing' && state !== 'paused';
  }

  function updateSoundButton() {
    const on = api.sound.isOn();
    soundBtn.innerHTML = on ? icons.soundOn : icons.soundOff;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
    soundBtn.title = on ? 'Sound on' : 'Sound off';
  }

  function showOverlay(html, focusSelector) {
    overlayEl.innerHTML = `<div class="overlay-card">${html}</div>`;
    overlayEl.hidden = false;
    const focusEl = overlayEl.querySelector(focusSelector);
    if (focusEl) focusEl.focus({ preventScroll: true });
  }

  function hideOverlay() {
    overlayEl.hidden = true;
    overlayEl.innerHTML = '';
  }

  const isTouch = window.matchMedia('(pointer: coarse)').matches;

  function showReadyOverlay() {
    const choices = Object.entries(MODES).map(([id, m]) => `
      <button class="choice-btn" data-action="mode" data-mode="${id}" aria-pressed="${id === modeId}">
        <strong>${m.label}</strong><span>${m.blurb}</span>
      </button>`).join('');
    showOverlay(`
      <h2 class="overlay-title">🐍 Snake</h2>
      <p class="overlay-text">Pick a pace, then off you go.</p>
      <div class="choice" role="group" aria-label="Pace">${choices}</div>
      <div class="overlay-actions">
        <button class="btn btn-lg" data-action="start">Start</button>
      </div>
      <p class="overlay-hint">${isTouch
        ? 'Swipe or use the arrows to steer.'
        : 'Press any arrow key to begin · P to pause'}</p>
    `, '[data-action="start"]');
  }

  function showPauseOverlay() {
    showOverlay(`
      <h2 class="overlay-title">Paused</h2>
      <p class="overlay-text">Take your time. It'll wait for you.</p>
      <div class="overlay-actions">
        <button class="btn btn-lg" data-action="resume">Keep going</button>
        <button class="btn btn-ghost" data-action="back">Back to arcade</button>
      </div>
      ${isTouch ? '' : '<p class="overlay-hint">P, Esc or Space to continue</p>'}
    `, '[data-action="resume"]');
  }

  function showOverOverlay(isNewBest, filledBoard) {
    const title = filledBoard ? 'You filled the whole garden! 🌸' : 'Nice run! 🌱';
    const text = score === 0
      ? 'Every round counts. Fancy another?'
      : `You nibbled ${score} snack${score === 1 ? '' : 's'}.`;
    showOverlay(`
      <h2 class="overlay-title">${title}</h2>
      <p class="overlay-text">${text}</p>
      ${isNewBest ? '<p class="overlay-best">✨ A new personal best.</p>' : ''}
      <div class="overlay-actions">
        <button class="btn btn-lg" data-action="again">Play again</button>
        <button class="btn btn-ghost" data-action="change-pace">Change pace</button>
      </div>
      ${isTouch ? '' : '<p class="overlay-hint">Space or Enter to play again</p>'}
    `, '[data-action="again"]');
    announce(`${title} Score ${score}.${isNewBest ? ' New personal best.' : ''}`);
  }

  function announce(text) { liveEl.textContent = text; }

  /* ---------- Effects ---------- */

  function spawnParticles(x, y) {
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.5;
      const speed = 40 + Math.random() * 50;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        color: COLORS.particles[i % COLORS.particles.length],
      });
    }
  }

  function updateEffects(dt) {
    const s = dt / 1000;
    headBump = Math.max(0, headBump - s * 5);
    for (const p of particles) {
      p.x += p.vx * s;
      p.y += p.vy * s;
      p.life -= s * 2.2;
    }
    particles = particles.filter((p) => p.life > 0);
  }

  /* ---------- Drawing ---------- */

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
    ctx.fill();
  }

  function draw(now) {
    const size = cell * GRID;

    // Board + soft dot grid
    ctx.fillStyle = COLORS.board;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = COLORS.dot;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        ctx.beginPath();
        ctx.arc((x + 0.5) * cell, (y + 0.5) * cell, Math.max(1, cell * 0.06), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Food: a peach with a little leaf, gently "breathing"
    const pulse = reducedMotion ? 1 : 1 + Math.sin(now / 450) * 0.06;
    const fx = (food.x + 0.5) * cell;
    const fy = (food.y + 0.5) * cell;
    ctx.fillStyle = COLORS.food;
    ctx.beginPath();
    ctx.arc(fx, fy + cell * 0.04, cell * 0.32 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.leaf;
    ctx.beginPath();
    ctx.ellipse(fx + cell * 0.1, fy - cell * 0.28, cell * 0.12, cell * 0.06, -0.6, 0, Math.PI * 2);
    ctx.fill();

    // Snake: tail is a little deeper green, head is the lightest
    const len = snake.length;
    for (let i = len - 1; i >= 0; i--) {
      const seg = snake[i];
      const t = len > 1 ? i / (len - 1) : 0; // 0 at head, 1 at tail
      ctx.fillStyle = `hsl(145, ${38 - t * 10}%, ${76 - t * 22}%)`;
      const scale = i === 0 ? 1 + headBump * 0.25 : 1;
      const inset = cell * 0.07;
      const w = (cell - inset * 2) * scale;
      const cx = (seg.x + 0.5) * cell;
      const cy = (seg.y + 0.5) * cell;
      roundRect(cx - w / 2, cy - w / 2, w, w, w * 0.38);
    }

    // Eyes on the head, looking where it's going
    if (len) {
      const h = snake[0];
      const cx = (h.x + 0.5) * cell + dir.x * cell * 0.14;
      const cy = (h.y + 0.5) * cell + dir.y * cell * 0.14;
      const off = cell * 0.17;
      ctx.fillStyle = COLORS.eye;
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + dir.y * off * sign, cy + dir.x * off * sign, Math.max(1.5, cell * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, cell * 0.1) * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Main loop ---------- */

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(now - lastTime, 250); // cap, so a hiccup never causes a jump
    lastTime = now;

    if (state === 'playing') {
      accumulator += dt;
      let stepMs = MODES[modeId].stepMs(score);
      while (accumulator >= stepMs && state === 'playing') {
        accumulator -= stepMs;
        step();
        stepMs = MODES[modeId].stepMs(score);
      }
    }

    updateEffects(dt);
    draw(now);
  }

  /* ---------- Go! ---------- */

  resize();
  resetBoard();
  updateSoundButton();
  updatePauseButton();
  showReadyOverlay();
  rafId = requestAnimationFrame(frame);

  // Everything needed to clean up when leaving the game.
  return function destroy() {
    cancelAnimationFrame(rafId);
    resizeObserver.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    container.innerHTML = '';
  };
}

/* ---------- The module interface every Calm Arcade game shares ---------- */

let destroy = null;

export default {
  id: 'snake',
  name: 'Snake',
  mount(container, api) {
    destroy = createSnake(container, api);
  },
  unmount() {
    if (destroy) destroy();
    destroy = null;
  },
};
