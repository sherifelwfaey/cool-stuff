/*
 * haptics.js — a tiny tap of vibration on phones that support it.
 *
 * On by default (it's very light), with a toggle in the hub.
 * Browsers without vibration (desktop, iPhone Safari) simply ignore it.
 */

import { getSettings, setSetting } from './storage.js';

// Only phones/tablets: some desktop browsers claim vibration support but have no motor.
const supported = typeof navigator !== 'undefined' && 'vibrate' in navigator
  && window.matchMedia('(pointer: coarse)').matches;

export const haptics = {
  supported,
  isOn: () => getSettings().haptics !== false,
  setOn(on) {
    setSetting('haptics', !!on);
    if (on) this.tap(12);
  },
  /** A short buzz, in milliseconds. Keep it tiny: 5–15ms feels like a "tick". */
  tap(ms = 8) {
    if (!supported || !this.isOn()) return;
    try { navigator.vibrate(ms); } catch { /* ignore */ }
  },
};
