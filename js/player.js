// Every player offers the same few calls, so the deck never knows what is making the sound:
//   load(track, at)  play()  pause()  seek(seconds)  onProgress(fn)  onEnd(fn)
// This one is silent. It keeps time and nothing else.
export function createSilentPlayer({ speed = 1 } = {}) {
  let track = null, at = 0, since = 0, timer = 0;
  let progress = () => {}, end = () => {};
  const now = () => (timer ? Math.min(track.seconds, at + ((performance.now() - since) / 1000) * speed) : at);
  const halt = () => { at = track ? now() : 0; clearInterval(timer); timer = 0; };

  return {
    load(next, from = 0) { halt(); track = next; at = from; },
    play() {
      if (timer || !track) return;
      since = performance.now();
      timer = setInterval(() => {
        const t = now();
        progress(t);
        if (t >= track.seconds) { halt(); end(); }
      }, 200);
    },
    pause: halt,
    seek(seconds) { at = seconds; since = performance.now(); },
    onProgress(fn) { progress = fn; },
    onEnd(fn) { end = fn; },
  };
}
