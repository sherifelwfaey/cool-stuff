/*
 * sound.js — soft sounds made with the Web Audio API (no audio files).
 *
 * Sound is off by default. Nothing plays unless the player turns it on.
 * Every sound is short and quiet. All sounds pass through a gentle
 * compressor, so many at once (fast popping, rain) never get loud or harsh.
 */

import { getSettings, setSetting } from './storage.js';

let ctx = null;
let master = null;     // everything connects here
let noiseBuffer = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Optional left/right placement: pan from -1 (left) to 1 (right). */
function output(ac, pan) {
  if (!pan || !ac.createStereoPanner) return master;
  const p = ac.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(master);
  return p;
}

/** One soft note: frequency slides from `from` to `to` (Hz) over `dur` seconds. */
function tone(from, to, dur, volume = 0.07, delay = 0, pan = 0) {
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
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(output(ac, pan));
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

/** A short burst of filtered noise — the "air" in a pop or a whoosh. */
function noise({ dur = 0.06, volume = 0.1, freq = 1800, q = 1.2, type = 'bandpass', sweepTo = null }) {
  const ac = audio();
  if (!ac) return;
  if (!noiseBuffer) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, t);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

const vary = (n, amount) => n * (1 + (Math.random() * 2 - 1) * amount); // small random variation

/* The sound library. Games call sound.play('pop') or sound.play('chime', { pitch, pan }). */
const SOUNDS = {
  pop:   () => tone(520, 780, 0.12),
  start: () => tone(440, 560, 0.15, 0.05),
  soft:  () => tone(330, 220, 0.35, 0.05),           // round ended, gentle and low
  best:  () => { tone(660, 660, 0.18, 0.05); tone(880, 880, 0.3, 0.05, 0.12); },
  click: () => tone(600, 500, 0.06, 0.03),

  // Bubble wrap: a crisp "pok" — air burst plus a tiny low thump. Never quite the same twice.
  bubble: () => {
    noise({ dur: 0.05, volume: 0.22, freq: vary(2200, 0.25), q: 1.4 });
    const f = vary(260, 0.2);
    tone(f, f * 0.45, 0.06, 0.08);
  },
  // Fresh sheet: a soft, low whoosh.
  sheet: () => noise({ dur: 0.45, volume: 0.05, freq: 300, sweepTo: 1400, type: 'lowpass', q: 0.7 }),
  // Breathing: a slow, soft swell that glides between two notes over `dur` seconds.
  swell: ({ from = 196, to = 262, dur = 4, volume = 0.045 } = {}) => {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime;
    for (const detune of [0, 3]) { // two voices, slightly apart, for a warm "pad"
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.detune.value = detune;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + Math.min(1.2, dur * 0.4));
      gain.gain.setValueAtTime(volume, t + dur * 0.7);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  },
  // Garden: planting a seed (a soft low "tuk") and a water drip.
  plant: () => { noise({ dur: 0.08, volume: 0.06, freq: 500, q: 0.8 }); tone(220, 330, 0.14, 0.05); },
  drip:  () => tone(vary(1100, 0.1), 520, 0.09, 0.05),
  // Pond: a soft bell. `pitch` in Hz, `pan` from -1 to 1, `volume` optional.
  chime: ({ pitch = 523, pan = 0, volume = 0.06 } = {}) => {
    tone(pitch, pitch, 1.8, volume, 0, pan);
    tone(pitch * 2, pitch * 2, 0.9, volume * 0.25, 0, pan); // gentle shimmer on top
  },
};

export const sound = {
  isOn: () => getSettings().sound,
  setOn(on) {
    setSetting('sound', !!on);
    if (on) SOUNDS.click(); // tiny confirmation that sound now works
  },
  play(name, options) {
    if (!this.isOn()) return;
    try { SOUNDS[name]?.(options); } catch { /* never let audio break a game */ }
  },
};
