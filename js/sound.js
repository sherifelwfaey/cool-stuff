/*
 * sound.js — soft sounds made with the Web Audio API (no audio files).
 *
 * Sound is off by default. Nothing plays unless the player turns it on.
 * Every sound is short, quiet and uses gentle sine waves.
 */

import { getSettings, setSetting } from './storage.js';

let ctx = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** One soft note: frequency slides from `from` to `to` (Hz) over `dur` seconds. */
function tone(from, to, dur, volume = 0.07, delay = 0) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  // Quick fade in and a smooth fade out, so there are no clicks.
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

/* The sound library. Games call sound.play('pop') etc. */
const SOUNDS = {
  pop:   () => tone(520, 780, 0.12),
  start: () => tone(440, 560, 0.15, 0.05),
  soft:  () => tone(330, 220, 0.35, 0.05),           // round ended, gentle and low
  best:  () => { tone(660, 660, 0.18, 0.05); tone(880, 880, 0.3, 0.05, 0.12); },
  click: () => tone(600, 500, 0.06, 0.03),
};

export const sound = {
  isOn: () => getSettings().sound,
  setOn(on) {
    setSetting('sound', !!on);
    if (on) SOUNDS.click(); // tiny confirmation that sound now works
  },
  play(name) {
    if (!this.isOn()) return;
    try { SOUNDS[name]?.(); } catch { /* never let audio break a game */ }
  },
};
