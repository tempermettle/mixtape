// The noises the machine makes, built from scratch: a few ringing tones for each part, a puff of noise, and a motor.
// They stay quiet while a song plays, because Spotify asks that nothing is mixed over its music.

// Each knock: [starts at, loudness, how dull or bright (Hz), length of the noise, tones as [Hz, loudness, length]]
const KNOCKS = {
  key: [[0, 0.5, 2600, 0.012, [[2150, 0.14, 0.018], [940, 0.2, 0.03]]], [0.028, 0.9, 700, 0.03, [[118, 0.8, 0.07], [265, 0.4, 0.045], [610, 0.16, 0.03]]]],
  up: [[0, 0.38, 1900, 0.014, [[1320, 0.12, 0.022], [480, 0.22, 0.03], [190, 0.25, 0.04]]]],
  button: [[0, 0.3, 2900, 0.008, [[2700, 0.1, 0.012], [1150, 0.14, 0.018]]]],
  pop: [[0, 0.7, 1500, 0.02, [[1720, 0.14, 0.03], [520, 0.3, 0.05], [145, 0.7, 0.08]]], [0.055, 0.28, 2100, 0.01, [[1240, 0.1, 0.02]]]],
  open: [[0, 0.5, 2300, 0.012, [[1850, 0.16, 0.024], [760, 0.2, 0.03]]], [0.3, 0.3, 900, 0.03, [[210, 0.4, 0.06], [430, 0.16, 0.05]]]],
  seat: [[0, 0.6, 1800, 0.02, [[1480, 0.16, 0.02], [640, 0.26, 0.035], [230, 0.4, 0.05]]], [0.045, 0.3, 2500, 0.01, [[2050, 0.08, 0.014]]]],
  shut: [[0, 0.95, 1100, 0.03, [[96, 0.9, 0.1], [240, 0.5, 0.06], [705, 0.22, 0.04], [1630, 0.1, 0.03]]], [0.05, 0.3, 2200, 0.01, [[1900, 0.1, 0.018]]]],
  shelf: [[0, 0.55, 800, 0.025, [[172, 0.6, 0.06], [390, 0.3, 0.045], [860, 0.12, 0.03]]], [0.06, 0.2, 1000, 0.012, [[410, 0.16, 0.03]]]],
};
const LEVEL = { up: 3, button: 5, pop: 2, open: 2.2, seat: 2.4, shut: 1.3, shelf: 2 }; // evens them out against the keys
// Sliding and handling: [length, from Hz, to Hz, loudness]
const BRUSHES = { slide: [0.24, 1500, 2600, 0.34], turn: [0.55, 700, 1300, 0.26], lift: [0.2, 900, 1500, 0.22] };

export function createSounds(ctx, out = ctx.destination) {
  const main = ctx.createGain();
  const FULL = 0.42;
  main.gain.value = FULL;
  const up = () => { main.gain.cancelScheduledValues(ctx.currentTime); main.gain.setValueAtTime(FULL, ctx.currentTime); };
  const soft = ctx.createDynamicsCompressor(); // evens out several knocks at once
  soft.threshold.value = -14; soft.ratio.value = 5; soft.attack.value = 0.002; soft.release.value = 0.08;
  main.connect(soft).connect(out);

  const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  function noise(at, long, hz, q, level, to = hz) {
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = hiss;
    band.type = 'bandpass'; band.Q.value = q;
    band.frequency.setValueAtTime(hz, at); band.frequency.exponentialRampToValueAtTime(to, at + long);
    src.connect(band).connect(gain).connect(main);
    src.start(at, Math.random() * 0.5, long + 0.1);
    return gain.gain;
  }

  let motor = null;
  return {
    // The music is starting, so anything still ringing stops here.
    hush() { main.gain.setTargetAtTime(0, ctx.currentTime, 0.012); },
    knock(name, wait = 0) {
      up();
      const stray = 0.96 + Math.random() * 0.08; // no two presses are quite the same
      for (const [after, loud, hz, long, tones] of KNOCKS[name]) {
        const level = loud * (LEVEL[name] ?? 1);
        const at = ctx.currentTime + 0.003 + wait + after;
        const puff = noise(at, long * 4, hz * stray, 0.8, level);
        puff.setValueAtTime(level, at); puff.exponentialRampToValueAtTime(0.0005, at + long * 4);
        for (const [tone, share, ring] of tones) {
          const osc = ctx.createOscillator(), gain = ctx.createGain(), end = at + ring * 5;
          osc.frequency.setValueAtTime(tone * stray * 1.04, at); osc.frequency.exponentialRampToValueAtTime(tone * stray, at + ring);
          gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(share * level, at + 0.0015); gain.gain.exponentialRampToValueAtTime(0.0004, end);
          osc.connect(gain).connect(main);
          osc.start(at); osc.stop(end + 0.01);
        }
      }
    },
    brush(name) {
      up();
      const [long, from, to, level] = BRUSHES[name], at = ctx.currentTime + 0.003;
      const g = noise(at, long, from, 0.9, level, to);
      g.setValueAtTime(0.0005, at); g.linearRampToValueAtTime(level, at + long * 0.45); g.linearRampToValueAtTime(0.0005, at + long);
    },
    // The motor winding the tape. It spins up, and runs down when told to stop.
    wind(on) {
      const at = ctx.currentTime;
      if (on === !!motor) return;
      if (!on) {
        const { gain, parts } = motor;
        motor = null;
        gain.gain.cancelScheduledValues(at); gain.gain.setTargetAtTime(0, at, 0.028);
        for (const p of parts) { p.frequency?.setTargetAtTime(40, at, 0.06); p.stop(at + 0.25); }
        return;
      }
      up();
      const gain = ctx.createGain(), hum = ctx.createOscillator(), whine = ctx.createOscillator(), whineGain = ctx.createGain();
      const dull = ctx.createBiquadFilter(), air = ctx.createBufferSource(), airBand = ctx.createBiquadFilter(), airGain = ctx.createGain();
      gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.19, at + 0.09);
      hum.type = 'sawtooth'; hum.frequency.setValueAtTime(46, at); hum.frequency.exponentialRampToValueAtTime(118, at + 0.3);
      dull.type = 'lowpass'; dull.frequency.value = 520;
      whine.type = 'triangle'; whine.frequency.setValueAtTime(260, at); whine.frequency.exponentialRampToValueAtTime(790, at + 0.35);
      whineGain.gain.value = 0.09;
      air.buffer = hiss; air.loop = true; airBand.type = 'bandpass'; airBand.frequency.value = 1700; airBand.Q.value = 0.6; airGain.gain.value = 0.26;
      hum.connect(dull).connect(gain); whine.connect(whineGain).connect(gain); air.connect(airBand).connect(airGain).connect(gain);
      gain.connect(main);
      const parts = [hum, whine, air];
      for (const p of parts) p.start(at);
      motor = { gain, parts };
    },
  };
}

// Holds the switch, and keeps quiet whenever it should.
export function createSwitch({ button, quiet }) {
  const AT = 'deck-sounds';
  let on = true, ctx = null, made = null;
  try { on = localStorage.getItem(AT) !== 'off'; } catch { /* private windows may not keep it */ }

  // Browsers only allow sound after the first press.
  const wake = () => {
    if (!ctx) { ctx = new (window.AudioContext ?? window.webkitAudioContext)(); made = createSounds(ctx); }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  };
  addEventListener('pointerdown', wake, true);
  addEventListener('keydown', wake, true);

  const hushed = () => !on || !made || ctx.state !== 'running' || document.hidden || quiet() || document.documentElement.hasAttribute('data-muted');
  const show = () => { button.setAttribute('aria-pressed', on); button.querySelector('b').textContent = on ? 'on' : 'off'; };
  show();
  const api = {
    knock(name, wait) { if (!hushed()) made.knock(name, wait); },
    brush(name) { if (!hushed()) made.brush(name); },
    wind(yes) { made?.wind(yes && !hushed()); },
    hush() { made?.hush(); },
  };
  button.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem(AT, on ? 'on' : 'off'); } catch { /* it lasts until the page closes */ }
    show();
    if (!on) { made?.wind(false); made?.hush(); }
    api.knock('button');
  });
  return api;
}
