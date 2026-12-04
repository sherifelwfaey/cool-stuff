/*
 * icons.js — small line icons shared by the hub and all games.
 *
 * They use `currentColor`, so they follow the text colour of the theme
 * (emoji icons can look loud or render as coloured boxes on some phones).
 */

const svg = (body) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"
     stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

const speaker = '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" fill="currentColor" stroke="none"/>';

export const icons = {
  soundOn: svg(`${speaker}<path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>`),
  soundOff: svg(`${speaker}<path d="M16 10l4 4M20 10l-4 4" opacity=".7"/>`),
  pause: svg('<path d="M9 6v12M15 6v12"/>'),
  play: svg('<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  up: svg('<path d="M6 15l6-6 6 6"/>'),
  down: svg('<path d="M6 9l6 6 6-6"/>'),
  left: svg('<path d="M15 6l-6 6 6 6"/>'),
  right: svg('<path d="M9 6l6 6-6 6"/>'),
  refresh: svg('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/>'),
  rain: svg('<path d="M7 15a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 8a3.5 3.5 0 0 1 .5 7"/><path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2"/>'),
  shovel: svg('<path d="M12 3v10"/><path d="M8 13h8l-1 6a3 3 0 0 1-6 0z"/>'),
  vibrate: svg('<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4 9v6M20 9v6"/>'),
};
