/*
 * registry.js — the list of games in Calm Arcade.
 *
 * To add a game: create games/<id>/<id>.js and add ONE line below.
 *   id          → short unique name, also used for saving scores and in the URL
 *   name        → shown on the card
 *   emoji       → the card's picture
 *   description → one friendly line
 *   module      → path to the game file, relative to index.html
 *   note        → (optional) text shown on the card instead of a personal best,
 *                 for games without a score
 */

export const games = [
  { id: 'bubblewrap', name: 'Bubble Wrap', emoji: '🫧', description: 'An endless sheet. Pop as many as you like.', module: './games/bubblewrap/bubblewrap.js', note: 'No score. Just pops.' },
  { id: 'pond', name: 'Still Pond', emoji: '🪷', description: 'Touch the water. Watch it ripple.', module: './games/pond/pond.js', note: 'No score. Just ripples.' },
  { id: 'garden', name: 'Tiny Garden', emoji: '🌷', description: 'Plant something. Watch it grow.', module: './games/garden/garden.js', note: 'No score. Just growing.' },
  { id: 'breath', name: 'Cloud Breath', emoji: '☁️', description: 'Follow a slow, gentle breath.', module: './games/breath/breath.js', note: 'No score. Just breathing.' },
  { id: 'snake', name: 'Snake', emoji: '🐍', description: 'Glide around, nibble snacks, grow a little.', module: './games/snake/snake.js' },
];

/* Placeholder cards so the hub feels complete. Move one up to `games` when it's built. */
// Example: { name: 'Star Sorter', emoji: '⭐', description: 'Tidy the night sky.' },
export const comingSoon = [];
