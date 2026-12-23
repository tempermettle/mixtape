# Don't read into it

A mixtape. `tracks.json` holds every song, and the page works out the rest from it.

Preview it with `node scripts/serve.mjs`, then open http://127.0.0.1:5210.

- `js/scene.js` models the deck, the tape and the room. It measures the page and builds the models to fit.
- `js/deck.js` is the machine: what each button does, and how the tape moves.
- `js/rooms.js` sets the daylight for each song. The wall stays the same; edit a line to change how that song is lit.
- `js/wall.js` draws that light: window, blinds, leaves, rain and so on.
- `js/counter.js` rolls the number wheels on the timer.
- `js/spotify.js` plays the songs through Spotify's own player, in the slot under the keys. Signed out, Spotify plays short previews.
- `js/player.js` lists the calls every player has to offer, and holds a silent one for checking the machine.
- `js/sounds.js` makes the machine's noises, with no recordings. It stays quiet while a song plays, because Spotify doesn't allow other sound over its music.
- `js/share.js` is the Share button: the phone's own share sheet, or a card with plain links.
- `s/` and `og/` hold a page and a picture for every song, for shared links. Both are made by scripts, so don't edit them.
- `js/vendor/three.min.js` is built from `scripts/three-entry.js` with esbuild. Add to that list if the scene needs more of Three.js.

After changing `tracks.json`, run these two. After changing `index.html`, only the second.

```
node scripts/pictures.mjs
node scripts/pages.mjs
```

The address used in shared links is set at the top of `scripts/pages.mjs`.

For checking: `?song=mind-loaded` cues a song, `?silent` runs the machine without Spotify, and `?speed=40` does that 40 times faster.

The wood, wall and lighting are CC0. See `assets/CREDITS.md`.

## Keys

Space plays and stops. F flips the tape. Left and right change songs. In the song list, up and down move and Enter plays.

## Putting it online

Every push to `main` publishes the tape to https://tempermettle.github.io/mixtape/.
