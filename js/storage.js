/*
 * storage.js — tiny, safe wrappers around localStorage.
 *
 * Everything is wrapped in try/catch: if storage is blocked (private mode,
 * full disk, strict browser settings) the app keeps working and simply
 * remembers things in memory until the tab closes.
 */

const PREFIX = 'calmArcade:';
const memoryFallback = {};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return key in memoryFallback ? memoryFallback[key] : fallback;
  }
}

function write(key, value) {
  memoryFallback[key] = value;
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* Storage unavailable: the in-memory copy above is enough. */
  }
}

/* ---------- Personal bests ----------
 * Stored as { gameId: { variant: score } }, e.g. { snake: { chill: 12, classic: 7 } }.
 * Games with a single mode can ignore `variant` entirely.
 */

/** Best score for a game. With a variant: that mode's best. Without: the best of any mode. */
export function getBest(gameId, variant) {
  const all = read('bests', {});
  const game = all[gameId] || {};
  if (variant !== undefined) return game[variant] || 0;
  const scores = Object.values(game);
  return scores.length ? Math.max(...scores) : 0;
}

/** Saves the score if it beats the old best. Returns true when it's a new personal best. */
export function setBest(gameId, score, variant = 'default') {
  const all = read('bests', {});
  const game = all[gameId] || {};
  if (score <= (game[variant] || 0)) return false;
  game[variant] = score;
  all[gameId] = game;
  write('bests', all);
  return true;
}

/* ---------- Settings ---------- */

const DEFAULT_SETTINGS = { sound: false, haptics: true }; // sound is OFF by default; vibration is a light tick

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...read('settings', {}) };
}

export function setSetting(name, value) {
  write('settings', { ...getSettings(), [name]: value });
}

/* ---------- Per-game preferences (e.g. last chosen mode) ---------- */

export function getPref(gameId, name, fallback) {
  const prefs = read('prefs', {});
  return prefs[gameId]?.[name] ?? fallback;
}

export function setPref(gameId, name, value) {
  const prefs = read('prefs', {});
  prefs[gameId] = { ...(prefs[gameId] || {}), [name]: value };
  write('prefs', prefs);
}
