/*
 * Still Pond — touch the water, watch it ripple.
 *
 * No score, no goal. Each touch sends out soft rings and a gentle chime
 * (higher notes near the top, panned left/right with your finger).
 * Floating petals drift away from the ripples. "Gentle rain" drops
 * ripples on its own, for when you'd rather just watch.
 *
 * Follows the Calm Arcade game interface:
 *   export default { id, name, mount(container, api), unmount() }
 */

/* ---------- Settings you can tweak ---------- */

// C major pentatonic, low → high. Any mix of these notes sounds pleasant together.
const NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

// Ripple colours (as "r, g, b"), picked by note height.
const TINTS = ['168, 213, 186', '167, 199, 231', '195, 177, 225', '244, 199, 168', '241, 227, 166'];

const MAX_RIPPLES = 50;
const DRAG_SPACING = 36;   // px between ripples while dragging
const DRAG_GAP_MS = 90;    // and at least this long between them

/* ---------- The game ---------- */

function createPond(container, api) {
  const { icons } = api;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('./pond.css', import.meta.url).href;
  document.head.appendChild(css);

  container.innerHTML = `
    <div class="hud">
      <button class="btn btn-ghost btn-icon" data-action="back" aria-label="Back to arcade" title="Back to arcade">${icons.back}</button>
      <div class="hud-stats"><span class="pond-title">Still Pond</span></div>
      <button class="btn btn-ghost btn-icon" data-action="sound"></button>
      <button class="btn btn-ghost btn-icon" data-action="rain" aria-pressed="false" aria-label="Gentle rain" title="Gentle rain">${icons.rain}</button>
    </div>
    <div class="board pond-board" data-el="board">
      <canvas aria-label="A calm pond. Touch to make ripples." role="img"></canvas>
      <div class="pond-hint" data-el="hint">
        <p class="pond-hint-main">Touch the water</p>
        <p class="pond-hint-sub" data-el="hint-sub"></p>
      </div>
    </div>
  `;

  const $ = (name) => container.querySelector(`[data-el="${name}"]`);
  const boardEl = $('board');
  const hintEl = $('hint');
  const canvas = boardEl.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const soundBtn = container.querySelector('[data-action="sound"]');
  const rainBtn = container.querySelector('[data-action="rain"]');

  let width = 300;
  let height = 300;
  let ripples = [];   // { x, y, born, strength, tint }
  let petals = [];
  let rain = api.storage.getPref('rain', false);
  let nextRainAt = 0;
  let rafId = 0;
  let lastTime = performance.now();
  let touched = false;

  const speed = reducedMotion ? 40 : 75;   // ripple growth, px per second
  const life = reducedMotion ? 1.6 : 2.6;  // seconds a ripple lasts
  const rings = reducedMotion ? 1 : 3;

  /* ---------- Sizing ---------- */

  function resize() {
    const rect = boardEl.getBoundingClientRect();
    width = Math.max(100, Math.floor(rect.width));
    height = Math.max(100, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!petals.length) makePetals();
    // Keep petals on screen after a resize.
    for (const p of petals) { p.x = Math.min(p.x, width); p.y = Math.min(p.y, height); }
  }
  const resizeObserver = new ResizeObserver(resize);

  /* ---------- Petals & lily pads ---------- */

  function makePetals() {
    const count = Math.round(Math.min(12, Math.max(6, (width * height) / 60000)));
    petals = [];
    for (let i = 0; i < count; i++) {
      const isPad = i % 3 === 0;
      const drift = reducedMotion ? 0 : 5;
      petals.push({
        kind: isPad ? 'pad' : 'petal',
        x: Math.random() * width,
        y: Math.random() * height,
        size: isPad ? 16 + Math.random() * 10 : 6 + Math.random() * 4,
        color: isPad ? '#7fae92' : ['#f4c7a8', '#e8b9d0', '#c3b1e1'][i % 3],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * (reducedMotion ? 0 : 0.2),
        baseVx: (Math.random() - 0.5) * drift,
        baseVy: (Math.random() - 0.5) * drift,
        vx: 0,
        vy: 0,
        phase: Math.random() * 10,
      });
    }
  }

  /* ---------- Ripples ---------- */

  function addRipple(x, y, strength = 1, volume = 0.06) {
    const noteIndex = Math.max(0, Math.min(NOTES.length - 1, Math.floor((1 - y / height) * NOTES.length)));
    ripples.push({
      x, y, strength,
      born: performance.now() / 1000,
      tint: TINTS[noteIndex % TINTS.length],
    });
    if (ripples.length > MAX_RIPPLES) ripples.shift();

    api.sound.play('chime', { pitch: NOTES[noteIndex], pan: (x / width) * 1.2 - 0.6, volume });
    if (strength >= 1) api.haptics.tap(6);

    if (!touched) {
      touched = true;
      hintEl.classList.add('gone');
    }
  }

  /* ---------- Input ---------- */

  let dragging = false;
  let lastDrop = null;

  function localPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e) {
    if (e.target.closest('button')) return;
    dragging = true;
    const p = localPoint(e);
    addRipple(p.x, p.y, 1);
    lastDrop = { ...p, t: performance.now() };
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const p = localPoint(e);
    const now = performance.now();
    if (Math.hypot(p.x - lastDrop.x, p.y - lastDrop.y) >= DRAG_SPACING && now - lastDrop.t >= DRAG_GAP_MS) {
      addRipple(p.x, p.y, 0.55, 0.035); // smaller, quieter ripples along the trail
      lastDrop = { ...p, t: now };
    }
  }

  function onPointerUp() { dragging = false; }

  // Any key makes a ripple somewhere on the pond.
  let lastKey = 0;
  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key.length !== 1 && e.key !== 'Enter') return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastKey < 80) return;
    lastKey = now;
    addRipple(width * (0.15 + Math.random() * 0.7), height * (0.15 + Math.random() * 0.7), 1);
  }

  function onClick(e) {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'back') api.backToHub();
    if (action === 'sound') { api.sound.setOn(!api.sound.isOn()); updateButtons(); }
    if (action === 'rain') {
      rain = !rain;
      api.storage.setPref('rain', rain);
      nextRainAt = 0;
      updateButtons();
    }
  }

  function updateButtons() {
    const on = api.sound.isOn();
    soundBtn.innerHTML = on ? icons.soundOn : icons.soundOff;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
    soundBtn.title = on ? 'Sound on' : 'Sound off (turn on for soft chimes)';
    rainBtn.setAttribute('aria-pressed', String(rain));
    rainBtn.classList.toggle('pond-on', rain);
    $('hint-sub').textContent = on
      ? 'Drag slowly for a trail of ripples.'
      : 'Tip: turn sound on for soft chimes.';
  }

  /* ---------- Update & draw ---------- */

  function update(dt, nowSec) {
    // Gentle rain: a soft drop every second or so.
    if (rain && nowSec >= nextRainAt) {
      if (nextRainAt) addRipple(Math.random() * width, Math.random() * height, 0.6, 0.03);
      nextRainAt = nowSec + 0.7 + Math.random() * 1.1;
    }

    ripples = ripples.filter((r) => nowSec - r.born < life);

    if (reducedMotion) return; // petals stay still

    for (const p of petals) {
      // Ripples nudge petals outward as the ring passes them.
      for (const r of ripples) {
        const age = nowSec - r.born;
        const dx = p.x - r.x;
        const dy = p.y - r.y;
        const d = Math.hypot(dx, dy) || 1;
        if (Math.abs(d - age * speed) < 14) {
          const force = 90 * r.strength * (1 - age / life);
          p.vx += (dx / d) * force * dt;
          p.vy += (dy / d) * force * dt;
          p.vrot += (Math.random() - 0.5) * 0.6 * dt;
        }
      }
      // Ease back towards a slow drift.
      p.vx += (p.baseVx - p.vx) * 0.6 * dt;
      p.vy += (p.baseVy - p.vy) * 0.6 * dt;
      p.vrot *= 1 - 0.3 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      // Float off one edge, come back on the other.
      const m = p.size * 2;
      if (p.x < -m) p.x = width + m;
      if (p.x > width + m) p.x = -m;
      if (p.y < -m) p.y = height + m;
      if (p.y > height + m) p.y = -m;
    }
  }

  function drawWater() {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#1f2d3a');
    g.addColorStop(1, '#1a2230');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    // Soft vignette so the edges feel deeper
    const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.3, width / 2, height / 2, Math.max(width, height) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(10,12,20,0.35)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  }

  function drawRipples(nowSec) {
    for (const r of ripples) {
      const age = nowSec - r.born;
      const fade = Math.pow(1 - age / life, 1.5);
      // A soft glow where the water was touched
      if (age < 0.5) {
        const glow = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, 34 * r.strength);
        glow.addColorStop(0, `rgba(${r.tint}, ${0.28 * (1 - age / 0.5) * r.strength})`);
        glow.addColorStop(1, `rgba(${r.tint}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 34 * r.strength, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let k = 0; k < rings; k++) {
        const radius = age * speed - k * 16;
        if (radius <= 0) continue;
        ctx.strokeStyle = `rgba(${r.tint}, ${0.75 * fade * r.strength * (1 - k * 0.3)})`;
        ctx.lineWidth = 0.6 + 2 * (1 - age / life);
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawPetals(nowSec) {
    for (const p of petals) {
      const bob = reducedMotion ? 1 : 1 + Math.sin(nowSec * 1.2 + p.phase) * 0.04;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(bob, bob);
      // a faint shadow on the water
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.beginPath();
      if (p.kind === 'pad') ctx.arc(2, 3, p.size, 0, Math.PI * 2);
      else ctx.ellipse(1.5, 2, p.size * 1.6, p.size * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (p.kind === 'pad') {
        // lily pad with its little notch
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, p.size, 0.35, Math.PI * 2 - 0.05);
        ctx.closePath();
      } else {
        ctx.ellipse(0, 0, p.size * 1.6, p.size * 0.8, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const nowSec = now / 1000;
    update(dt, nowSec);
    drawWater();
    drawRipples(nowSec);
    drawPetals(nowSec);
  }

  /* ---------- Go! ---------- */

  boardEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  container.addEventListener('click', onClick);

  resize();
  resizeObserver.observe(boardEl);
  updateButtons();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    cancelAnimationFrame(rafId);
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
  id: 'pond',
  name: 'Still Pond',
  mount(container, api) {
    destroy = createPond(container, api);
  },
  unmount() {
    if (destroy) destroy();
    destroy = null;
  },
};
