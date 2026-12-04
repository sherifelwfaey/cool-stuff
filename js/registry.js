/*
 * registry.js — the list of games in Calm Arcade.
 *
 * To add a game: create games/<id>/<id>.js and add ONE line below.
 *   id          → short unique name, also used for saving scores and in the URL
 *   name        → shown on the card
 *   emoji       → the card's picture
 *   description → one friendly line
 *   module      → path to the game file, relative to index.html
 */

export const games = [
  { id: 'snake', name: 'Snake', emoji: '🐍', description: 'Glide around, nibble snacks, grow a little.', module: './games/snake/snake.js' },
];

/* Placeholder cards so the hub feels complete. Move one up to `games` when it's built. */
export const comingSoon = [
  { name: 'Bubble Pop', emoji: '🫧', description: 'Pop soft bubbles at your own pace.' },
  { name: 'Tiny Garden', emoji: '🌷', description: 'Plant something. Watch it grow.' },
  { name: 'Cloud Breath', emoji: '☁️', description: 'Follow a slow, gentle breath.' },
];
