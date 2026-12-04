# Calm Arcade 🌱

Tiny, simple games for moments of boredom, low energy or low focus.
No sign-up, no timers, no streaks, no guilt. Pick something small. No pressure.

## Run it

From this folder:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>. (A server is needed because the games load as ES modules.
Any static server works, e.g. `npx serve .`.)

## Project structure

```
index.html            → the hub page (also hosts the game "stage")
css/style.css         → shared design system: colours, buttons, HUD, overlays
js/hub.js             → draws game cards from the registry, switches hub ↔ game
js/registry.js        → THE list of games (one line per game)
js/storage.js         → personal bests, settings, per-game preferences (localStorage)
js/sound.js           → soft Web Audio sounds (off by default)
js/icons.js           → small shared SVG icons
js/haptics.js         → tiny vibration ticks on phones (toggle in the hub)
games/bubblewrap/     → Bubble Wrap: endless sheet to pop (fidget)
games/pond/           → Still Pond: tap water for ripples + chimes (fidget)
games/garden/         → Tiny Garden: plant, water, watch it bloom (saved between visits)
games/breath/         → Cloud Breath: guided breathing (Gentle / Box / Sleepy)
games/snake/          → Snake (Chill / Classic)
```

## How to add a new game

1. **Make a folder and file:** `games/<id>/<id>.js`, for example `games/bubbles/bubbles.js`.
2. **Export the standard shape:**

   ```js
   export default {
     id: 'bubbles',
     name: 'Bubble Pop',
     mount(container, api) {
       // Build your game inside `container` (it fills the screen).
       // Use the shared classes from css/style.css: .hud, .board, .overlay, .btn …
     },
     unmount() {
       // Stop loops (cancelAnimationFrame), remove window listeners.
     },
   };
   ```

3. **Add one line to `js/registry.js`:**

   ```js
   { id: 'bubbles', name: 'Bubble Pop', emoji: '🫧', description: 'Pop soft bubbles at your own pace.', module: './games/bubbles/bubbles.js' },
   ```

   (And remove its placeholder from `comingSoon` if it had one.)
   No score in your game? Add `note: 'No score. Just pops.'` and the card shows that instead of a best.

   Want game-only styles? Put a CSS file next to your game and load it in `mount()`.
   See `games/bubblewrap/bubblewrap.js` for the 5-line pattern (and remove it in `unmount()`).

That's it. The hub shows the card, routes to `#/play/bubbles`, and shows the personal best.

### What `api` gives your game

| What | How to use it |
| --- | --- |
| Personal best | `api.storage.getBest(mode?)`, `api.storage.setBest(score, mode?)` returns `true` on a new best |
| Remember a choice | `api.storage.getPref('mode', 'easy')`, `api.storage.setPref('mode', 'hard')` |
| Sound | `api.sound.play('pop')` (also `'start'`, `'soft'`, `'best'`, `'click'`, `'bubble'`, `'sheet'`, `'plant'`, `'drip'`, `'chime'` with `{ pitch, pan, volume }`, and `'swell'` with `{ from, to, dur, volume }`), does nothing if sound is off. `api.sound.isOn()`, `api.sound.setOn(bool)` |
| Vibration | `api.haptics.tap(8)`, a tiny tick on phones, if the player allows it |
| Icons | `api.icons.pause`, `.play`, `.back`, `.soundOn`, `.soundOff`, `.up/.down/.left/.right`, `.refresh`, `.rain`, `.shovel` (SVG strings) |
| Go home | `api.backToHub()` |

### Keep it calm (checklist for new games)

- A round takes 1 to 3 minutes. Restarting is one tap, or Space/Enter.
- Losing is soft ("Nice run! 🌱"). No red, no flashing, no "GAME OVER".
- Pause any time (P / Esc / button), and pause automatically when the tab is hidden.
- Respect `prefers-reduced-motion`.
- No timers, streaks or notifications.
