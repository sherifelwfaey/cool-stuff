/*
 * hub.js — draws the home screen and switches between the hub and a game.
 *
 * Navigation uses the URL hash so the browser Back button works:
 *   #/            → the hub
 *   #/play/snake  → the game with id "snake"
 *
 * Every game module looks like:
 *   export default { id, name, mount(container, api), unmount() }
 */

import { games, comingSoon } from './registry.js';
import * as storage from './storage.js';
import { sound } from './sound.js';
import { icons } from './icons.js';
import { haptics } from './haptics.js';

const hubEl = document.getElementById('hub');
const stageEl = document.getElementById('stage');
const gridEl = document.getElementById('game-grid');
const soundBtn = document.getElementById('sound-toggle');
const hapticsBtn = document.getElementById('haptics-toggle');

let currentGame = null; // the game module that is mounted right now
let loadToken = 0;      // guards against a slow load finishing after the player left

/* ---------- Hub rendering ---------- */

function renderCards() {
  gridEl.innerHTML = '';

  for (const game of games) {
    const best = storage.getBest(game.id);
    const li = document.createElement('li');
    li.innerHTML = `
      <a class="card" href="#/play/${game.id}">
        <span class="card-emoji" aria-hidden="true">${game.emoji}</span>
        <span class="card-name">${game.name}</span>
        <span class="card-desc">${game.description}</span>
        <span class="card-best">${game.note || (best > 0 ? `Your best: ${best}` : 'Fresh start')}</span>
      </a>`;
    gridEl.appendChild(li);
  }

  for (const soon of comingSoon) {
    const li = document.createElement('li');
    li.innerHTML = `
      <div class="card card-soon" aria-disabled="true">
        <span class="card-emoji" aria-hidden="true">${soon.emoji}</span>
        <span class="card-name">${soon.name}</span>
        <span class="card-desc">${soon.description}</span>
        <span class="card-best">Coming soon</span>
      </div>`;
    gridEl.appendChild(li);
  }
}

function renderSoundButton() {
  const on = sound.isOn();
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.querySelector('.sound-icon').innerHTML = on ? icons.soundOn : icons.soundOff;
  soundBtn.querySelector('.sound-label').textContent = on ? 'Sound on' : 'Sound off';
}

soundBtn.addEventListener('click', () => {
  sound.setOn(!sound.isOn());
  renderSoundButton();
});

// Vibration toggle: only shown on devices that can vibrate.
function renderHapticsButton() {
  hapticsBtn.hidden = !haptics.supported;
  const on = haptics.isOn();
  hapticsBtn.setAttribute('aria-pressed', String(on));
  hapticsBtn.querySelector('.sound-icon').innerHTML = icons.vibrate;
  hapticsBtn.querySelector('.sound-label').textContent = on ? 'Vibration on' : 'Vibration off';
}

hapticsBtn.addEventListener('click', () => {
  haptics.setOn(!haptics.isOn());
  renderHapticsButton();
});

/* ---------- The api object handed to every game ---------- */

function makeApi(game) {
  return {
    storage: {
      getBest: (variant) => storage.getBest(game.id, variant),
      setBest: (score, variant) => storage.setBest(game.id, score, variant),
      getPref: (name, fallback) => storage.getPref(game.id, name, fallback),
      setPref: (name, value) => storage.setPref(game.id, name, value),
    },
    sound,                        // sound.play('pop'), sound.isOn(), sound.setOn(bool)
    haptics,                      // haptics.tap() — a tiny vibration on phones (if allowed)
    icons,                        // shared SVG icons, e.g. icons.pause
    backToHub: () => { location.hash = '#/'; },
  };
}

/* ---------- Switching views ---------- */

function unmountCurrent() {
  if (currentGame) {
    try { currentGame.unmount(); } catch (err) { console.error(err); }
    currentGame = null;
  }
  stageEl.innerHTML = '';
}

function showHub() {
  unmountCurrent();
  stageEl.hidden = true;
  hubEl.hidden = false;
  document.title = 'Calm Arcade';
  renderCards(); // refresh personal bests
}

async function showGame(id) {
  const entry = games.find((g) => g.id === id);
  if (!entry) return showHub();

  unmountCurrent();
  const token = ++loadToken;
  hubEl.hidden = true;
  stageEl.hidden = false;
  stageEl.innerHTML = '<p class="stage-loading">One moment…</p>';

  try {
    // Paths in the registry are relative to index.html.
    const mod = await import(new URL(entry.module, document.baseURI).href);
    if (token !== loadToken) return; // player already went elsewhere
    stageEl.innerHTML = '';
    currentGame = mod.default;
    document.title = `${entry.name} · Calm Arcade`;
    currentGame.mount(stageEl, makeApi(entry));
  } catch (err) {
    console.error(err);
    stageEl.innerHTML = `
      <div class="stage-loading">
        <p>That game didn't load this time.</p>
        <a class="btn" href="#/">Back to the arcade</a>
      </div>`;
  }
}

function route() {
  const match = location.hash.match(/^#\/play\/([\w-]+)/);
  if (match) showGame(match[1]);
  else showHub();
}

window.addEventListener('hashchange', route);
renderSoundButton();
renderHapticsButton();
route();
