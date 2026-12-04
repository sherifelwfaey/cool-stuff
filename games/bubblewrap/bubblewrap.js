/*
 * Bubble Wrap — an endless sheet of bubbles to pop.
 *
 * No score, no timer, no way to lose. Tap a bubble, drag across many,
 * or mash any key on a keyboard. When a sheet is done, a fresh one
 * (in a new soft colour) slides in by itself.
 *
 * Follows the Calm Arcade game interface:
 *   export default { id, name, mount(container, api), unmount() }
 */

/* ---------- Settings you can tweak ---------- */

const TARGET_SIZE = 72;  // ideal bubble size in px (shrinks to fit small screens)
const GAP = 10;          // space between bubbles
const MAX_COLS = 9;
const MAX_ROWS = 9;

// Each new sheet gets the next pastel tint (as "r, g, b").
const TINTS = ['167, 199, 231', '195, 177, 225', '168, 213, 186', '244, 199, 168', '241, 227, 166'];

/* ---------- The game ---------- */

function createBubbleWrap(container, api) {
  const { icons } = api;

  // This game's own stylesheet lives next to it.
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('./bubblewrap.css', import.meta.url).href;
  document.head.appendChild(css);

  container.innerHTML = `
    <div class="hud">
      <button class="btn btn-ghost btn-icon" data-action="back" aria-label="Back to arcade" title="Back to arcade">${icons.back}</button>
      <div class="hud-stats">
        <div class="hud-stat">
          <span class="hud-stat-label">Popped</span>
          <span class="hud-stat-value" data-el="count">0</span>
        </div>
      </div>
      <button class="btn btn-ghost btn-icon" data-action="sound"></button>
      <button class="btn btn-ghost btn-icon" data-action="new-sheet" aria-label="Fresh sheet" title="Fresh sheet">${icons.refresh}</button>
    </div>
    <div class="board bw-board" data-el="board">
      <div class="bw-sheet" data-el="sheet"></div>
      <p class="bw-toast" data-el="toast" aria-live="polite"></p>
    </div>
    <p class="bw-hint" data-el="hint"></p>
  `;

  const $ = (name) => container.querySelector(`[data-el="${name}"]`);
  const boardEl = $('board');
  const sheetEl = $('sheet');
  const countEl = $('count');
  const toastEl = $('toast');
  const soundBtn = container.querySelector('[data-action="sound"]');

  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  $('hint').textContent = isTouch
    ? 'Tap a bubble, or drag your finger across a row.'
    : 'Click, drag across, or press any key to pop.';

  let count = 0;
  let sheetIndex = 0;
  let remaining = 0;
  let bubbleSize = TARGET_SIZE;
  let refilling = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  /* ---------- Building a sheet ---------- */

  function buildSheet(entering = false) {
    const rect = boardEl.getBoundingClientRect();
    const PADDING = 18 * 2 + 8;   // sheet padding (see bubblewrap.css) + a little air
    const ROW_GAP = GAP * 0.6;    // rows sit a bit closer together than bubbles in a row
    const w = Math.max(200, rect.width - PADDING);
    const h = Math.max(200, rect.height - PADDING);

    const cols = Math.min(MAX_COLS, Math.max(4, Math.floor((w + GAP) / (TARGET_SIZE + GAP))));
    const rows = Math.min(MAX_ROWS, Math.max(4, Math.floor((h + ROW_GAP) / (TARGET_SIZE + ROW_GAP))));
    bubbleSize = Math.floor(Math.min(
      (w - GAP * (cols - 1)) / cols,
      (h - ROW_GAP * (rows - 1)) / rows,
      TARGET_SIZE + 12,
    ));

    sheetEl.innerHTML = '';
    sheetEl.style.setProperty('--size', `${bubbleSize}px`);
    sheetEl.style.setProperty('--gap', `${GAP}px`);
    sheetEl.style.setProperty('--tint', TINTS[sheetIndex % TINTS.length]);
    remaining = 0;

    // Odd rows have one bubble fewer, which gives the staggered real-bubble-wrap look.
    for (let r = 0; r < rows; r++) {
      const row = document.createElement('div');
      row.className = 'bw-row';
      const n = r % 2 ? cols - 1 : cols;
      for (let c = 0; c < n; c++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bw-bubble';
        b.setAttribute('aria-label', 'Bubble');
        row.appendChild(b);
        remaining++;
      }
      sheetEl.appendChild(row);
    }

    sheetEl.classList.toggle('entering', entering);
  }

  function freshSheet() {
    if (refilling) return;
    refilling = true;
    api.sound.play('sheet');
    sheetEl.classList.add('leaving');
    later(() => {
      sheetIndex++;
      sheetEl.classList.remove('leaving');
      buildSheet(true);
      refilling = false;
    }, 420);
  }

  /* ---------- Popping ---------- */

  function pop(bubble) {
    if (!bubble || bubble.classList.contains('popped') || refilling) return false;
    bubble.classList.add('popped');
    bubble.setAttribute('aria-disabled', 'true');
    bubble.tabIndex = -1;
    remaining--;
    count++;
    countEl.textContent = count;

    api.sound.play('bubble');
    api.haptics.tap(8);

    if (remaining === 0) {
      showToast(['Sheet done ✨', 'All popped 🫧', 'Lovely ✨'][sheetIndex % 3]);
      later(freshSheet, 700);
    }
    return true;
  }

  function popRandom() {
    const left = sheetEl.querySelectorAll('.bw-bubble:not(.popped)');
    if (left.length) pop(left[Math.floor(Math.random() * left.length)]);
  }

  function bubbleAt(x, y) {
    return document.elementFromPoint(x, y)?.closest('.bw-bubble') || null;
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    later(() => toastEl.classList.remove('show'), 1000);
  }

  /* ---------- Input ---------- */

  // Dragging: pop every bubble the finger/mouse passes over.
  let dragging = false;
  let last = null;

  function onPointerDown(e) {
    if (!e.target.closest('.bw-sheet')) return;
    dragging = true;
    last = { x: e.clientX, y: e.clientY };
    pop(bubbleAt(e.clientX, e.clientY));
  }

  function onPointerMove(e) {
    if (!dragging) return;
    // Check points in between too, so a fast swipe doesn't skip bubbles.
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (bubbleSize / 3)));
    for (let i = 1; i <= steps; i++) {
      pop(bubbleAt(last.x + (dx * i) / steps, last.y + (dy * i) / steps));
    }
    last = { x: e.clientX, y: e.clientY };
  }

  function onPointerUp() { dragging = false; }

  // Keyboard users: Enter/Space on a focused bubble pops it (a normal button click).
  function onClick(e) {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'back') return api.backToHub();
    if (action === 'sound') { api.sound.setOn(!api.sound.isOn()); updateSoundButton(); return; }
    if (action === 'new-sheet') return freshSheet();

    const bubble = e.target.closest('.bw-bubble');
    if (bubble && e.detail === 0 && pop(bubble)) {
      // Popped with the keyboard: move focus to the next bubble so Enter-Enter-Enter keeps going.
      const next = sheetEl.querySelector('.bw-bubble:not(.popped)');
      next?.focus();
    }
  }

  // Mash any key to pop a random bubble. Holding a key zips through gently.
  let lastKeyPop = 0;
  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    const isPopKey = e.key.length === 1 || e.key === 'Enter';
    if (!isPopKey) return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastKeyPop < 60) return;
    lastKeyPop = now;
    popRandom();
  }

  function updateSoundButton() {
    const on = api.sound.isOn();
    soundBtn.innerHTML = on ? icons.soundOn : icons.soundOff;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
    soundBtn.title = on ? 'Sound on' : 'Sound off (turn on for pops)';
  }

  // Re-fit the sheet when the window changes size, but only if nothing is popped yet.
  let lastSize = '';
  const resizeObserver = new ResizeObserver(() => {
    const r = boardEl.getBoundingClientRect();
    const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    if (size === lastSize) return;
    const firstCall = lastSize === '';
    lastSize = size;
    const fresh = !sheetEl.querySelector('.popped');
    if (!firstCall && fresh && !refilling) buildSheet();
  });

  boardEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  container.addEventListener('click', onClick);

  updateSoundButton();

  // Wait for bubblewrap.css before measuring, so the first sheet fits just right.
  let alive = true;
  const begin = () => {
    if (!alive) return;
    buildSheet(true);
    resizeObserver.observe(boardEl);
  };
  css.addEventListener('load', begin, { once: true });
  css.addEventListener('error', begin, { once: true });

  return function destroy() {
    alive = false;
    timers.forEach(clearTimeout);
    resizeObserver.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    container.innerHTML = '';
    css.remove();
  };
}

/* ---------- The module interface every Calm Arcade game shares ---------- */

let destroy = null;

export default {
  id: 'bubblewrap',
  name: 'Bubble Wrap',
  mount(container, api) {
    destroy = createBubbleWrap(container, api);
  },
  unmount() {
    if (destroy) destroy();
    destroy = null;
  },
};
