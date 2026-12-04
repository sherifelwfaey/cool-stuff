/*
 * Cloud Breath — follow a slow, gentle breath.
 *
 * A soft cloud grows as you breathe in and shrinks as you breathe out.
 * Three rhythms to choose from. No goal, no end: stop whenever you like.
 *
 * Follows the Calm Arcade game interface:
 *   export default { id, name, mount(container, api), unmount() }
 */

/* ---------- Breathing rhythms (seconds per phase) ---------- */

const RHYTHMS = {
  gentle: { label: 'Gentle', blurb: 'in 4 · out 6', phases: [['in', 4], ['out', 6]] },
  box:    { label: 'Box',    blurb: '4 · 4 · 4 · 4', phases: [['in', 4], ['hold', 4], ['out', 4], ['rest', 4]] },
  sleepy: { label: 'Sleepy', blurb: 'in 4 · hold 7 · out 8', phases: [['in', 4], ['hold', 7], ['out', 8]] },
};

const CUES = { in: 'Breathe in', hold: 'Hold', out: 'Breathe out', rest: 'Rest' };
const SMALL = 0.55; // cloud size at the bottom of a breath (1 = full size)

// A kind word every few breaths. Never a streak, never a target.
const KIND_WORDS = ['Nice and slow 🌱', 'You’re doing well', 'Soft shoulders, soft jaw', 'Just this breath', 'Lovely 🌿'];

/* ---------- The game ---------- */

function createBreath(container, api) {
  const { icons } = api;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('./breath.css', import.meta.url).href;
  document.head.appendChild(css);

  const rhythmButtons = Object.entries(RHYTHMS).map(([id, r]) => `
    <button class="choice-btn" data-action="rhythm" data-rhythm="${id}">
      <strong>${r.label}</strong><span>${r.blurb}</span>
    </button>`).join('');

  container.innerHTML = `
    <div class="hud">
      <button class="btn btn-ghost btn-icon" data-action="back" aria-label="Back to arcade" title="Back to arcade">${icons.back}</button>
      <div class="hud-stats">
        <div class="hud-stat">
          <span class="hud-stat-label">Breaths</span>
          <span class="hud-stat-value" data-el="count">0</span>
        </div>
      </div>
      <button class="btn btn-ghost btn-icon" data-action="sound"></button>
      <button class="btn btn-ghost btn-icon" data-action="pause" aria-label="Pause" title="Pause (P)">${icons.pause}</button>
    </div>

    <div class="board br-board" data-el="board">
      <div class="br-sky">
        <div class="br-cloud" data-el="cloud">
          <div class="br-halo"></div>
          <svg viewBox="0 0 200 130" aria-hidden="true">
            <defs>
              <radialGradient id="br-fill" gradientUnits="userSpaceOnUse" cx="88" cy="40" r="120">
                <stop offset="0%" stop-color="#ffffff"/>
                <stop offset="55%" stop-color="#e3dcf3"/>
                <stop offset="100%" stop-color="#b9c9e6"/>
              </radialGradient>
            </defs>
            <g fill="url(#br-fill)">
              <circle cx="62" cy="78" r="36"/>
              <circle cx="100" cy="56" r="44"/>
              <circle cx="142" cy="76" r="34"/>
              <rect x="40" y="70" width="124" height="44" rx="22"/>
            </g>
          </svg>
        </div>
        <p class="br-cue" data-el="cue" aria-live="polite">Ready when you are</p>
        <p class="br-sub" data-el="sub">Breathe along with the cloud.</p>
        <button class="btn btn-lg br-begin" data-action="begin">Begin</button>
        <p class="br-kind" data-el="kind"></p>
      </div>
    </div>

    <div class="br-rhythms choice" role="group" aria-label="Rhythm">${rhythmButtons}</div>
  `;

  const $ = (name) => container.querySelector(`[data-el="${name}"]`);
  const cloudEl = $('cloud');
  const cueEl = $('cue');
  const subEl = $('sub');
  const kindEl = $('kind');
  const countEl = $('count');
  const beginBtn = container.querySelector('[data-action="begin"]');
  const pauseBtn = container.querySelector('[data-action="pause"]');
  const soundBtn = container.querySelector('[data-action="sound"]');

  let rhythmId = RHYTHMS[api.storage.getPref('rhythm')] ? api.storage.getPref('rhythm') : 'gentle';
  let state = 'ready';     // 'ready' | 'running' | 'paused'
  let phaseIndex = 0;
  let phaseElapsed = 0;    // seconds into the current phase
  let breaths = 0;
  let lastTime = performance.now();
  let rafId = 0;
  let kindTimer = 0;

  /* ---------- Breathing ---------- */

  const phases = () => RHYTHMS[rhythmId].phases;
  const ease = (p) => 0.5 - Math.cos(Math.PI * p) / 2; // slow at both ends, like a real breath

  function enterPhase(index) {
    phaseIndex = index;
    phaseElapsed = 0;
    const [name, secs] = phases()[index];
    cueEl.textContent = CUES[name];
    api.haptics.tap(10);
    if (name === 'in') api.sound.play('swell', { from: 174, to: 233, dur: secs });
    if (name === 'out') api.sound.play('swell', { from: 233, to: 174, dur: secs, volume: 0.035 });
  }

  function begin() {
    state = 'running';
    breaths = 0;
    countEl.textContent = '0';
    beginBtn.hidden = true;
    subEl.textContent = '';
    lastTime = performance.now();
    enterPhase(0);
    updateControls();
  }

  function pause() {
    if (state !== 'running') return;
    state = 'paused';
    cueEl.textContent = 'Paused';
    subEl.textContent = 'Take your time. Tap to continue.';
    updateControls();
  }

  function resume() {
    if (state !== 'paused') return;
    state = 'running';
    lastTime = performance.now();
    cueEl.textContent = CUES[phases()[phaseIndex][0]];
    subEl.textContent = '';
    updateControls();
  }

  function setRhythm(id) {
    rhythmId = id;
    api.storage.setPref('rhythm', id);
    updateControls();
    if (state !== 'ready') { state = 'running'; lastTime = performance.now(); enterPhase(0); subEl.textContent = ''; updateControls(); }
  }

  function onBreathDone() {
    breaths++;
    countEl.textContent = breaths;
    if (breaths % 5 === 0) {
      kindEl.textContent = KIND_WORDS[(breaths / 5 - 1) % KIND_WORDS.length];
      kindEl.classList.add('show');
      clearTimeout(kindTimer);
      kindTimer = setTimeout(() => kindEl.classList.remove('show'), 3500);
    }
  }

  /** How full the cloud is right now, 0 (small) to 1 (big). */
  function fullness() {
    if (state === 'ready') return 0;
    const [name, secs] = phases()[phaseIndex];
    const p = Math.min(1, phaseElapsed / secs);
    if (name === 'in') return ease(p);
    if (name === 'out') return 1 - ease(p);
    if (name === 'hold') return 1;
    return 0; // rest
  }

  /* ---------- Loop ---------- */

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    if (state === 'running') {
      phaseElapsed += dt;
      const list = phases();
      if (phaseElapsed >= list[phaseIndex][1]) {
        const next = (phaseIndex + 1) % list.length;
        if (next === 0) onBreathDone();
        enterPhase(next);
      }
    }

    const f = fullness();
    if (reducedMotion) {
      // No growing or shrinking: the cloud gently brightens and dims instead.
      cloudEl.style.transform = 'scale(0.8)';
      cloudEl.style.opacity = String(0.45 + f * 0.55);
    } else {
      const idle = state === 'ready' ? Math.sin(now / 1400) * 0.015 : 0; // a barely-there float while waiting
      cloudEl.style.transform = `translateY(${idle * 200}px) scale(${SMALL + (1 - SMALL) * f})`;
      cloudEl.style.setProperty('--glow', String(0.25 + f * 0.5));
    }
  }

  /* ---------- Controls ---------- */

  function updateControls() {
    container.querySelectorAll('[data-action="rhythm"]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.rhythm === rhythmId));
    });
    const paused = state === 'paused';
    pauseBtn.innerHTML = paused ? icons.play : icons.pause;
    pauseBtn.setAttribute('aria-label', paused ? 'Continue' : 'Pause');
    pauseBtn.disabled = state === 'ready';
    const on = api.sound.isOn();
    soundBtn.innerHTML = on ? icons.soundOn : icons.soundOff;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
    soundBtn.title = on ? 'Sound on' : 'Sound off (turn on for a soft swell)';
  }

  function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (btn) {
      switch (btn.dataset.action) {
        case 'back': return api.backToHub();
        case 'begin': return begin();
        case 'pause': return state === 'paused' ? resume() : pause();
        case 'rhythm': return setRhythm(btn.dataset.rhythm);
        case 'sound': api.sound.setOn(!api.sound.isOn()); return updateControls();
      }
      return;
    }
    // Tapping the sky pauses or continues.
    if (e.target.closest('.br-board')) {
      if (state === 'running') pause();
      else if (state === 'paused') resume();
    }
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    const k = e.key;
    if (k === ' ' || k === 'Enter' || k === 'p' || k === 'P' || k === 'Escape') {
      e.preventDefault();
      if (state === 'ready' && (k === ' ' || k === 'Enter')) begin();
      else if (state === 'running') pause();
      else if (state === 'paused') resume();
    }
  }

  function onHidden() { if (document.hidden) pause(); }

  container.addEventListener('click', onClick);
  window.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onHidden);

  updateControls();
  rafId = requestAnimationFrame(frame);

  return function destroy() {
    cancelAnimationFrame(rafId);
    clearTimeout(kindTimer);
    window.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('visibilitychange', onHidden);
    container.innerHTML = '';
    css.remove();
  };
}

/* ---------- The module interface every Calm Arcade game shares ---------- */

let destroy = null;

export default {
  id: 'breath',
  name: 'Cloud Breath',
  mount(container, api) {
    destroy = createBreath(container, api);
  },
  unmount() {
    if (destroy) destroy();
    destroy = null;
  },
};
