// Every player offers the same few calls, so the deck never knows what is making the sound:
//   load(track, at)  play()  pause()  listen({ start, progress, end, pressed, trouble })
//     start()          the song can now be heard
//     progress(s)      where it is, in seconds
//     end()            it ran out, which may be early
//     pressed(what)    someone used the player's own button: 'play' or 'stop'
//     trouble(kind)    'blocked', 'missing' or 'offline'
// Spotify's is in spotify.js. This one is silent: it keeps time and nothing else, for checking the machine.
export function createSilentPlayer({ speed = 1 } = {}) {
  let track = null, at = 0, since = 0, timer = 0, on = {};
  const now = () => (timer ? Math.min(track.seconds, at + ((performance.now() - since) / 1000) * speed) : at);
  const halt = () => { at = track ? now() : 0; clearInterval(timer); timer = 0; };

  return {
    listen(calls) { on = calls; },
    load(next, from = 0) { halt(); track = next; at = from; },
    play() {
      if (timer || !track) return;
      since = performance.now();
      timer = setInterval(() => {
        const t = now();
        on.progress(t);
        if (t >= track.seconds) { halt(); on.end(); }
      }, 200);
      on.start();
    },
    pause: halt,
  };
}
