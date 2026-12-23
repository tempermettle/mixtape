// Plays the tape through Spotify's own player, which sits in the slot under the keys.
// It offers the same calls as the silent one in player.js, so the deck cannot tell them apart.
//
// What Spotify's player does, found by trying it:
//   The end of a song arrives as a last position, not as a pause.
//   A pause sent while a song is still loading is ignored, so it has to be sent again.
//   Asked for a second song while one is loading, it plays the first and leaves the second silent. So: one at a time.
//   A song can say it is playing, at the very start, and only then stop to load.
//   A song that cannot be played says nothing at all.
//   There is no volume. Muting pauses Spotify and lets the clock run on without it.
const API = 'https://open.spotify.com/embed/iframe-api/v1';
const SLOW = { script: 12000, song: 8000, start: 3500 }; // how long to wait, in ms, before saying something

export function createSpotifyPlayer({ slot, first }) {
  let on = {};
  let spotify = null, booting = false, failed = false, frame = null;
  let track = first, held = '', ready = false;   // the song asked for, the one Spotify has, and whether it has loaded
  let want = false, heard = false, muted = false; // the deck wants sound, and Spotify is making it
  let at = 0, since = 0, stalled = false;        // our own clock, set right by every report
  let last = 0, over = false, begun = false;                    // where Spotify last said it was, and whether it ran out
  let asked = 0, sent = 0, pausedAt = 0, told = false, misses = 0, cue = 0;
  const lengths = new Map();                     // how much of each song Spotify will play here
  let loading = 0, buffered = false;             // when the load under way began, and whether this song has had its pause
  let previews = false, api = null;

  const time = () => performance.now();
  const running = () => want && !stalled && (heard || muted);
  const now = () => at + (running() ? (time() - since) / 1000 : 0);
  const setClock = (seconds) => { at = seconds; since = time(); };

  // Signed out, Spotify plays under 30 seconds of a song. Asking for a later spot gets the end of the preview.
  function fit(seconds) {
    const length = lengths.get(track.spotifyUri);
    if (length) return length < track.seconds - 5 && seconds > length - 2 ? Math.max(0, length - 5) : seconds;
    return previews ? Math.min(seconds, 10) : seconds;
  }

  function bring() {
    clearTimeout(cue);
    if (!spotify || held === track.spotifyUri || loading) return; // whatever is loading brings this on when it lands
    held = track.spotifyUri; ready = over = begun = buffered = false; loading = time(); last = Math.floor(fit(at)); sent = time();
    spotify.loadUri(held, false, last);
  }
  function landed() {
    ready = time(); loading = 0;
    if (held !== track.spotifyUri) bring();
    else if (want && !muted && !heard) start();
  }
  function start() {
    if (Math.abs(last - at) > 1) spotify.seek(Math.floor(at));
    if (begun) spotify.resume(); else spotify.play();
    sent = time();
  }
  function hush() { sent = time(); if (!loading) spotify?.pause(); }
  function sound() {
    heard = stalled = told = false; pausedAt = 0; asked = time();
    if (failed) boot();
    if (!spotify) return;
    if (over) held = '';
    setClock(fit(at));
    if (held !== track.spotifyUri) bring(); else if (!loading) start(); // a song on its way plays when it lands
  }
  function finish() {
    want = heard = false; over = true;
    hush();
    on.end();
  }

  function report({ data }) {
    if (!data.duration || (data.playingURI !== held && !ready)) return; // still talking about the song before
    const seconds = data.position / 1000, length = data.duration / 1000;
    lengths.set(held, length);
    if (held === track.spotifyUri) previews = length < track.seconds - 5;
    if (data.isBuffering) { buffered = true; if (heard) { setClock(now()); stalled = true; } return; }

    if (!data.isPaused) {
      pausedAt = 0;
      if (held !== track.spotifyUri) return hush();
      if (!want || muted) {
        if (seconds >= length) return;
        // Pressed on Spotify's own player, or Spotify catching up with a pause?
        const pressed = document.activeElement === frame && time() - sent > 1500;
        hush();
        if (!pressed) return;
        if (muted) player.mute(false);
        if (!want) on.pressed('play');
        return;
      }
      if (heard && seconds >= length - 0.05) return finish();
      if (!heard && !begun && !buffered && seconds - last < 0.05) return; // says so, but nothing has moved yet
      last = seconds; stalled = false; misses = 0; begun = true;
      setClock(seconds);
      if (!heard) { heard = true; on.start(); }
    } else if (want && heard && !muted) {
      if (last > length - 2 && (seconds < 0.5 || seconds >= length - 0.5)) return finish();
      last = seconds;
      setClock(seconds); stalled = true;
      pausedAt ||= time();
    } else last = seconds;
  }

  setInterval(() => {
    const t = time();
    if (running()) {
      const seconds = now(), length = lengths.get(track.spotifyUri) ?? (previews ? 30 : track.seconds);
      if (muted && seconds >= length) return finish();
      on.progress(Math.min(seconds, length));
    } else if (want && pausedAt && t - pausedAt > 500 && t - sent > 1200) {
      pausedAt = 0;
      on.pressed('stop'); // paused on Spotify's own player
    } else if (want && loading && held !== track.spotifyUri && t - loading > SLOW.song) {
      loading = 0; bring(); // the one before never landed
    } else if (want && !heard && !told) {
      const trouble = !spotify ? (failed || t - asked > SLOW.script) && 'offline'
        : !ready ? t - Math.max(asked, sent) > SLOW.song && (++misses > 1 ? 'offline' : 'missing')
        : t - Math.max(asked, ready) > SLOW.start && 'blocked';
      if (trouble) { told = true; if (trouble === 'missing') { held = ''; loading = 0; } on.trouble(trouble); }
    }
  }, 200);

  function boot() {
    if (booting) return;
    booting = true; failed = false;
    window.onSpotifyIframeApiReady = (given) => { api = given; build(); };
    const script = document.createElement('script');
    script.src = API;
    script.onerror = () => { script.remove(); booting = false; failed = true; };
    document.head.append(script);
  }
  function build() {
    const spot = document.createElement('div');
    slot.replaceChildren(spot);
    held = track.spotifyUri;
    api.createController(spot, { uri: held, width: '100%', height: slot.clientHeight }, (made) => {
      frame = slot.querySelector('iframe');
      frame.title = 'Spotify player';
      spotify = made; // it keeps anything asked of it until it is ready
      sent = loading = time();
      made.addListener('ready', landed);
      made.addListener('playback_update', report);
      if (held !== track.spotifyUri) bring();
      if (want && !muted) sound();
    });
  }

  const player = {
    listen(calls) { on = calls; },
    // Has Spotify fetch the song while the tape is still moving. Holding FF down only fetches the last one.
    load(next, seconds = 0) {
      track = next;
      setClock(seconds);
      clearTimeout(cue);
      cue = setTimeout(bring, 140);
    },
    play() {
      if (want && (heard || muted)) return;
      want = true;
      setClock(at);
      if (muted) { stalled = false; on.start(); } else sound();
    },
    pause() {
      if (!want) return;
      setClock(now());
      want = heard = stalled = false; pausedAt = 0;
      hush();
    },
    mute(yes) {
      if (yes === muted) return;
      setClock(now());
      muted = yes;
      if (yes) { hush(); if (want) { stalled = false; if (!heard) on.start(); } } else if (want) sound();
      document.documentElement.toggleAttribute('data-muted', muted);
    },
    // Spotify is only giving us the start of this song.
    get preview() { return lengths.get(track.spotifyUri) < track.seconds - 5; },
    // Its player only looks for a sign-in when it loads, so load it again.
    renew() {
      if (!spotify) return;
      if (want) on.pressed('stop');
      spotify.destroy();
      spotify = frame = null; ready = over = begun = buffered = previews = false; loading = 0;
      lengths.clear();
      build();
    },
    get waiting() { return want && !heard && !muted; },
  };
  boot();
  return player;
}
