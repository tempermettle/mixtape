# Don't read into it

A mixtape. `tracks.json` holds every song, and the page works out the rest from it.

Preview it with `node scripts/serve.mjs`, then open http://127.0.0.1:5210.

- `js/scene.js` models the deck, the tape and the room. It measures the page and builds the models to fit.
- `js/deck.js` is the machine: what each button does, and how the tape moves.
- `js/rooms.js` sets the daylight for each song. The wall stays the same; edit a line to change how that song is lit.
- `js/wall.js` draws that light: window, blinds, leaves, rain and so on.
- `js/counter.js` rolls the number wheels on the timer.
- `js/player.js` keeps time without sound for now. Spotify takes its place next.
- `js/vendor/three.min.js` is built from `scripts/three-entry.js` with esbuild. Add to that list if the scene needs more of Three.js.

For checking: `?song=mind-loaded` cues a song, and `?speed=40` plays 40 times faster.

The wood, wall and lighting are CC0. See `assets/CREDITS.md`.
