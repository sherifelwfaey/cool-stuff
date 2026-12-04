/*
 * Tiny Garden — plant something, watch it grow.
 *
 * Tap the soil to plant a seed. Tap a plant to water it (it grows faster).
 * Seeds sprout, grow leaves, then bloom with a soft chime.
 * The garden is saved, so it's still there next time. Nothing ever wilts.
 *
 * Follows the Calm Arcade game interface:
 *   export default { id, name, mount(container, api), unmount() }
 */

/* ---------- Settings you can tweak ---------- */

const MAX_PLANTS = 24;
const GROW_SECONDS_PER_STAGE = 6;  // growing on its own (stages: seed → sprout → leaves → bloom)
const WATER_BOOST = 0.7;           // how much one watering helps (in stages)
const GROUND_TOP = 0.58;           // soil starts at this fraction of the height

const KINDS = ['daisy', 'tulip', 'puff'];
const BLOOM_COLORS = ['#f4c7a8', '#c3b1e1', '#e8b9d0', '#f1e3a6', '#a7c7e7', '#f6d6c8'];
const NOTES = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99]; // pentatonic, for bloom chimes

/* ---------- The game ---------- */

function createGarden(container, api) {
  const { icons } = api;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('./garden.css', import.meta.url).href;
  document.head.appendChild(css);

  container.innerHTML = `
    <div class="hud">
      <button class="btn btn-ghost btn-icon" data-action="back" aria-label="Back to arcade" title="Back to arcade">${icons.back}</button>
      <div class="hud-stats">
        <div class="hud-stat">
          <span class="hud-stat-label">Blooms</span>
          <span class="hud-stat-value" data-el="blooms">0</span>
        </div>
      </div>
      <button class="btn btn-ghost btn-icon" data-action="sound"></button>
      <button class="btn btn-ghost btn-icon" data-action="fresh" aria-label="Start a fresh patch" title="Start a fresh patch">${icons.shovel}</button>
    </div>
    <div class="board gd-board" data-el="board">
      <canvas aria-label="Your garden. Tap the soil to plant, tap a plant to water it." role="img"></canvas>
      <p class="gd-toast" data-el="toast" aria-live="polite"></p>
      <div class="overlay" data-el="confirm" hidden>
        <div class="overlay-card">
          <h2 class="overlay-title">A fresh patch?</h2>
          <p class="overlay-text">This clears the garden so you can start again. No rush.</p>
          <div class="overlay-actions">
            <button class="btn" data-action="keep">Keep my garden</button>
            <button class="btn btn-ghost" data-action="clear">Clear and start fresh</button>
          </div>
        </div>
      </div>
    </div>
    <p class="gd-hint" data-el="hint"></p>
  `;

  const $ = (name) => container.querySelector(`[data-el="${name}"]`);
  const boardEl = $('board');
  const canvas = boardEl.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const bloomsEl = $('blooms');
  const toastEl = $('toast');
  const confirmEl = $('confirm');
  const soundBtn = container.querySelector('[data-action="sound"]');
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  $('hint').textContent = isTouch
    ? 'Tap the soil to plant. Tap a plant to water it.'
    : 'Click the soil to plant, click a plant to water it · any key plants a seed';

  /* --- Garden state ---
   * Each plant: { x: 0–1 across, d: 0–1 depth (0 = back, 1 = front), kind, color, stage: 0–3, seed }
   */
  let plants = loadPlants();
  let width = 300;
  let height = 300;
  let rafId = 0;
  let lastTime = performance.now();
  let dirty = false;
  let lastSave = 0;
  let particles = [];   // water drops & bloom sparkles
  let butterflies = [];
  let toastTimer = 0;

  function loadPlants() {
    const saved = api.storage.getPref('plants', []);
    return Array.isArray(saved)
      ? saved.filter((p) => p && typeof p.x === 'number' && typeof p.stage === 'number').slice(0, MAX_PLANTS)
      : [];
  }

  function save(force = false) {
    const now = performance.now();
    if (!dirty || (!force && now - lastSave < 2000)) return;
    api.storage.setPref('plants', plants.map(({ x, d, kind, color, stage, seed }) => ({ x, d, kind, color, stage: Math.round(stage * 100) / 100, seed })));
    dirty = false;
    lastSave = now;
  }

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
  }
  const resizeObserver = new ResizeObserver(resize);

  // Where a plant's base sits on screen, and how big it is (plants further back are smaller).
  const groundY = () => height * GROUND_TOP;
  const baseOf = (p) => ({
    x: width * (0.06 + p.x * 0.88),
    y: groundY() + (height - groundY()) * (0.12 + p.d * 0.78),
    s: (0.65 + p.d * 0.45) * Math.min(1.3, Math.max(0.7, height / 600)),
  });

  /* ---------- Planting & watering ---------- */

  function plantAt(xFrac, dFrac) {
    if (plants.length >= MAX_PLANTS) {
      showToast('The garden is full 🌸 Water a plant, or start a fresh patch.');
      return;
    }
    plants.push({
      x: Math.max(0, Math.min(1, xFrac)),
      d: Math.max(0, Math.min(1, dFrac)),
      kind: KINDS[Math.floor(Math.random() * KINDS.length)],
      color: BLOOM_COLORS[Math.floor(Math.random() * BLOOM_COLORS.length)],
      stage: 0,
      seed: Math.random() * 1000,
      boost: 0,
    });
    plants.sort((a, b) => a.d - b.d); // draw back-to-front
    dirty = true;
    api.sound.play('plant');
    api.haptics.tap(10);
    updateStats();
  }

  function water(p) {
    if (p.stage < 3) p.boost = (p.boost || 0) + WATER_BOOST;
    api.sound.play('drip');
    api.haptics.tap(6);
    if (reducedMotion) return;
    const b = baseOf(p);
    const top = b.y - plantHeight(p, b.s) - 10;
    for (let i = 0; i < 7; i++) {
      particles.push({
        x: b.x + (Math.random() - 0.5) * 30 * b.s, y: top - Math.random() * 30,
        vx: (Math.random() - 0.5) * 10, vy: 30 + Math.random() * 40,
        life: 1, kind: 'drop',
      });
    }
  }

  function onBloom(p) {
    api.sound.play('chime', { pitch: NOTES[Math.floor(Math.random() * NOTES.length)], volume: 0.05, pan: p.x * 1.2 - 0.6 });
    updateStats();
    if (reducedMotion) return;
    const b = baseOf(p);
    const top = b.y - plantHeight(p, b.s);
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10;
      particles.push({ x: b.x, y: top, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, life: 1, kind: 'spark', color: p.color });
    }
  }

  /** The plant under a point, if any (front plants first). */
  function plantAtPoint(px, py) {
    for (let i = plants.length - 1; i >= 0; i--) {
      const p = plants[i];
      const b = baseOf(p);
      const h = Math.max(18 * b.s, plantHeight(p, b.s) + 14 * b.s);
      if (Math.abs(px - b.x) < 26 * b.s && py < b.y + 10 && py > b.y - h) return p;
    }
    return null;
  }

  function updateStats() {
    bloomsEl.textContent = plants.filter((p) => p.stage >= 3).length;
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  /* ---------- Input ---------- */

  function onPointerDown(e) {
    if (e.target !== canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hit = plantAtPoint(px, py);
    if (hit) return water(hit);
    if (py >= groundY()) {
      const xFrac = (px / width - 0.06) / 0.88;
      const dFrac = ((py - groundY()) / (height - groundY()) - 0.12) / 0.78;
      plantAt(xFrac, dFrac);
    } else {
      showToast(isTouch ? 'Tap the soil to plant a seed 🌱' : 'Click the soil to plant a seed 🌱');
    }
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !confirmEl.hidden) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key.length !== 1 && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.repeat) return;
    plantAt(Math.random(), Math.random());
  }

  function onClick(e) {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'back') api.backToHub();
    if (action === 'sound') { api.sound.setOn(!api.sound.isOn()); updateSoundButton(); }
    if (action === 'fresh') {
      if (!plants.length) return showToast('The soil is ready for seeds 🌱');
      confirmEl.hidden = false;
      confirmEl.querySelector('[data-action="keep"]').focus();
    }
    if (action === 'keep') confirmEl.hidden = true;
    if (action === 'clear') {
      confirmEl.hidden = true;
      plants = [];
      particles = [];
      dirty = true;
      save(true);
      updateStats();
      api.sound.play('sheet');
      showToast('Fresh soil, ready for seeds 🌱');
    }
  }

  function updateSoundButton() {
    const on = api.sound.isOn();
    soundBtn.innerHTML = on ? icons.soundOn : icons.soundOff;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
    soundBtn.title = on ? 'Sound on' : 'Sound off';
  }

  /* ---------- Growing ---------- */

  function update(dt) {
    for (const p of plants) {
      if (p.stage >= 3) { p.boost = 0; continue; }
      const before = p.stage;
      let grow = dt / GROW_SECONDS_PER_STAGE;
      if (p.boost > 0) { // watering flows in smoothly over about half a second
        const extra = Math.min(p.boost, dt * 1.6);
        p.boost -= extra;
        grow += extra;
      }
      p.stage = Math.min(3, p.stage + grow);
      dirty = true;
      if (before < 3 && p.stage >= 3) onBloom(p);
    }

    for (const q of particles) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.kind === 'drop') q.vy += 120 * dt;
      q.life -= dt * (q.kind === 'drop' ? 1.6 : 1.4);
    }
    particles = particles.filter((q) => q.life > 0);

    // A butterfly visits once a few flowers are in bloom.
    if (!reducedMotion) {
      const blooms = plants.filter((p) => p.stage >= 3).length;
      const wanted = blooms >= 3 ? Math.min(2, Math.floor(blooms / 4) + 1) : 0;
      while (butterflies.length < wanted) {
        butterflies.push({ x: -20, y: height * 0.3, t: Math.random() * 10, color: BLOOM_COLORS[butterflies.length * 2 % BLOOM_COLORS.length], dir: 1 });
      }
      butterflies.length = Math.min(butterflies.length, wanted);
      for (const f of butterflies) {
        f.t += dt;
        f.x += f.dir * 28 * dt;
        f.y = height * (0.22 + 0.12 * Math.sin(f.t * 0.7)) + Math.sin(f.t * 3) * 6;
        if (f.x > width + 20) f.dir = -1;
        if (f.x < -20) f.dir = 1;
      }
    }

    save();
  }

  /* ---------- Drawing ---------- */

  function plantHeight(p, s) {
    const grown = Math.max(0, Math.min(1, (p.stage - 0.5) / 1.6));
    return (18 + 105 * grown + (p.kind === 'tulip' ? 8 : 0)) * s;
  }

  function drawScene(t) {
    // Night-time garden sky
    const sky = ctx.createLinearGradient(0, 0, 0, groundY());
    sky.addColorStop(0, '#222538');
    sky.addColorStop(1, '#2b2f45');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, groundY());

    // A soft moon
    const mx = width * 0.82, my = groundY() * 0.28, mr = Math.min(width, height) * 0.05;
    const glow = ctx.createRadialGradient(mx, my, 0, mx, my, mr * 4);
    glow.addColorStop(0, 'rgba(241, 227, 166, 0.18)');
    glow.addColorStop(1, 'rgba(241, 227, 166, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    ctx.fillStyle = '#efe6c4';
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();

    // Distant hill
    ctx.fillStyle = '#2f3a3f';
    ctx.beginPath();
    ctx.moveTo(0, groundY());
    ctx.quadraticCurveTo(width * 0.3, groundY() - height * 0.08, width * 0.6, groundY() - height * 0.02);
    ctx.quadraticCurveTo(width * 0.85, groundY() - height * 0.07, width, groundY() - height * 0.01);
    ctx.lineTo(width, groundY());
    ctx.fill();

    // Soil
    const soil = ctx.createLinearGradient(0, groundY(), 0, height);
    soil.addColorStop(0, '#4a3b36');
    soil.addColorStop(1, '#3a2e2c');
    ctx.fillStyle = soil;
    ctx.fillRect(0, groundY(), width, height - groundY());
    // a few soft furrows
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 4; i++) {
      const y = groundY() + (height - groundY()) * (i / 5);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(width * 0.3, y - 4, width * 0.7, y + 4, width, y);
      ctx.stroke();
    }
    // grass edge
    ctx.fillStyle = '#5c7f68';
    ctx.fillRect(0, groundY() - 3, width, 6);

    if (!plants.length) {
      ctx.fillStyle = 'rgba(236, 233, 245, 0.55)';
      ctx.font = `600 ${Math.max(16, Math.min(22, width / 22))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(isTouch ? 'Tap the soil to plant a seed' : 'Click the soil to plant a seed', width / 2, groundY() + (height - groundY()) / 2);
    }
  }

  function drawPlant(p, t) {
    const { x, y, s } = baseOf(p);
    const stage = p.stage;

    // Little mound of soil
    ctx.fillStyle = '#5a4842';
    ctx.beginPath();
    ctx.ellipse(x, y, 13 * s, 4.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (stage < 0.5) { // a seed
      ctx.fillStyle = '#c9a77c';
      ctx.beginPath();
      ctx.ellipse(x, y - 2.5 * s, 4 * s, 3 * s, 0.4, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const sway = reducedMotion ? 0 : Math.sin(t * 1.1 + p.seed) * 0.06;
    const h = plantHeight(p, s);
    const topX = x + Math.sin(sway) * h;
    const topY = y - Math.cos(sway) * h;
    const midX = x + Math.sin(sway * 0.5) * h * 0.5;

    // Stem
    ctx.strokeStyle = '#7fae92';
    ctx.lineWidth = Math.max(2, 3.5 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(midX, y - h * 0.5, topX, topY);
    ctx.stroke();

    // Leaves (grow in during stage 1 → 2)
    const leaf = Math.max(0, Math.min(1, stage - 0.6));
    if (leaf > 0) {
      ctx.fillStyle = '#8fc0a2';
      for (const [side, at] of [[-1, 0.35], [1, 0.55]]) {
        const lx = x + (midX - x) * at * 2 * 0.5;
        const ly = y - h * at;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(side * 0.9 + sway);
        ctx.beginPath();
        ctx.ellipse(side * 9 * s * leaf, 0, 11 * s * leaf, 4.5 * s * leaf, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Bud → bloom (stage 2 → 3)
    const open = Math.max(0, Math.min(1, stage - 2));
    if (stage < 2) return;
    ctx.save();
    ctx.translate(topX, topY);
    ctx.rotate(sway);
    if (open < 0.25) { // closed bud
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, -4 * s, 5.5 * s, 8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const r = (7 + 14 * open) * s;
      if (p.kind === 'daisy') {
        ctx.fillStyle = p.color;
        for (let i = 0; i < 8; i++) {
          ctx.save();
          ctx.rotate((Math.PI * 2 * i) / 8);
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.7, r * 0.32, r * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#f1d78a';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'tulip') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-r * 0.75, -r * 0.2);
        ctx.quadraticCurveTo(-r * 0.8, r * 0.75, 0, r * 0.7);
        ctx.quadraticCurveTo(r * 0.8, r * 0.75, r * 0.75, -r * 0.2);
        ctx.lineTo(r * 0.4, -r * 0.75);
        ctx.lineTo(0, -r * 0.2);
        ctx.lineTo(-r * 0.4, -r * 0.75);
        ctx.closePath();
        ctx.fill();
      } else { // puff: a round pom-pom bloom
        ctx.fillStyle = p.color;
        for (let i = 0; i < 7; i++) {
          const a = (Math.PI * 2 * i) / 7;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5 - r * 0.2, r * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.beginPath(); ctx.arc(-r * 0.2, -r * 0.45, r * 0.25, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawParticles() {
    for (const q of particles) {
      ctx.globalAlpha = Math.max(0, q.life);
      ctx.fillStyle = q.kind === 'drop' ? '#a7c7e7' : q.color;
      ctx.beginPath();
      if (q.kind === 'drop') ctx.ellipse(q.x, q.y, 2, 3.2, 0, 0, Math.PI * 2);
      else ctx.arc(q.x, q.y, 2.5 * q.life + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawButterflies() {
    for (const f of butterflies) {
      const flap = Math.abs(Math.sin(f.t * 9));
      ctx.fillStyle = f.color;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(f.x + side * 4 * flap, f.y, 4.5 * flap + 1, 6, side * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#3a2e2c';
      ctx.fillRect(f.x - 0.75, f.y - 4, 1.5, 8);
    }
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    const t = now / 1000;
    update(dt);
    drawScene(t);
    for (const p of plants) drawPlant(p, t);
    drawParticles();
    drawButterflies();
  }

  /* ---------- Go! ---------- */

  boardEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('keydown', onKeyDown);
  container.addEventListener('click', onClick);

  resize();
  resizeObserver.observe(boardEl);
  updateSoundButton();
  updateStats();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    save(true);
    cancelAnimationFrame(rafId);
    clearTimeout(toastTimer);
    resizeObserver.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    container.innerHTML = '';
    css.remove();
  };
}

/* ---------- The module interface every Calm Arcade game shares ---------- */

let destroy = null;

export default {
  id: 'garden',
  name: 'Tiny Garden',
  mount(container, api) {
    destroy = createGarden(container, api);
  },
  unmount() {
    if (destroy) destroy();
    destroy = null;
  },
};
