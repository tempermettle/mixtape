import { reelRadius } from './tape.js';

const gsap = window.gsap;
const OPEN = 46;          // degrees the door leans out
const NORMAL = 1.07, FAST = 2.15; // a full flip takes 3 seconds, or 1.5 when skipping to a song
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const NEXT = {
  ejected: ['inserting', 'flipping'],
  inserting: ['stopped', 'cueing', 'winding', 'ejecting', 'flipping'],
  stopped: ['cueing', 'winding', 'ejecting', 'flipping'],
  cueing: ['playing', 'stopped', 'winding', 'ejecting', 'flipping'], // PLAY is down, waiting for the first note
  playing: ['cueing', 'stopped', 'winding', 'ejecting', 'flipping'],
  winding: ['cueing', 'stopped', 'ejecting', 'flipping'],
  ejecting: ['ejected', 'inserting', 'flipping'],
  flipping: ['ejected', 'stopped', 'cueing', 'winding', 'inserting', 'ejecting'],
};

// The deck holds two things: a pose (where everything physically is) and a goal (what was asked for).
// Any request only edits the goal. Motion is then rebuilt from the current pose, so nothing queues.
export function createDeck({ tape, player, view, layout, track, sounds, onChange }) {
  const names = Object.keys(tape.sides);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const goal = { track, position: 0, loaded: false, play: false };
  // door: 0 shut, 1 open. slide: 0 seated in the door, 1 clear of it. free: 0 held by the door, 1 in the hand.
  // home: 0 on the shelf, 1 held in front of the deck. turn: degrees, odd half turns show the other side.
  const pose = { door: 1, slide: 1, free: 1, home: 0, turn: names.indexOf(track.side) * 180, bob: 0, jolt: 0, dx: 0, dy: 0, grab: 0 };
  const winds = Object.fromEntries(names.map((n) => [n, 0]));

  let state = 'ejected', heading = '', travel = null, winding = null, ended = false, scrubbing = false, geo = null;
  let note = '', noteTimer = 0, gap = 0; // something to tell the listener, and the bit of quiet tape between two songs

  const sideOf = (t) => tape.sides[t.side];
  const target = () => (goal.track.startsAt + goal.position) / sideOf(goal.track).seconds;
  const last = () => sideOf(goal.track).tracks.at(-1) === goal.track;
  const destination = () => `${goal.loaded ? 'in' : 'out'} ${goal.track.side}`;
  const facing = () => names[((Math.round(pose.turn / 180) % names.length) + names.length) % names.length];

  function enter(next) {
    if (next === state) return;
    if (!NEXT[state].includes(next)) console.warn(`Deck: ${state} to ${next} should not happen`);
    state = next;
    if (state === 'playing') sounds.hush();
    changed();
  }
  const changed = () => { sounds.wind(state === 'winding' || (!!winding && state !== 'playing')); onChange({ state, ended, note, keyDown: ['playing', 'cueing'].includes(state) || (state === 'winding' && goal.play), ...goal }); };

  // Drawing ------------------------------------------------------------

  function measure() {
    const r = layout();
    const { w, h, bay, rest } = r;
    geo = {
      w, h, deep: w * 0.1, bay, small: r.small,
      rest: { x: rest.x, y: rest.y, z: -w * 0.17, rx: 7, ry: 14 },
      front: { x: bay.x + (bay.w - w) / 2, y: bay.y + (bay.h - h) / 2 + h * 0.1, z: w * 1.05, rx: -3, ry: 0 },
    };
  }

  function draw() {
    const { w, h, deep, bay, rest, front } = geo, p = pose;
    const lean = OPEN * p.door, rad = (lean * Math.PI) / 180;

    // Held by the door: turns around the hinge along the bottom edge, and slides along the door's own plane.
    const along = -(bay.h / 2 + p.slide * h * 1.12), back = -(deep / 2 + 6);
    const held = {
      x: bay.x + (bay.w - w) / 2,
      y: bay.y + bay.h + along * Math.cos(rad) + back * Math.sin(rad) - h / 2,
      z: -along * Math.sin(rad) + back * Math.cos(rad),
      rx: -lean, ry: 0,
    };
    // In the hand: somewhere between the shelf and the front of the deck.
    const up = Math.max(p.home, p.grab);
    const hand = {
      x: mix(rest.x, front.x, p.home) + p.dx,
      y: mix(rest.y, front.y, p.home) - Math.sin(p.home * Math.PI) * h * 0.4 + p.dy - p.bob * h * 0.07,
      z: mix(rest.z, front.z, p.home) + p.grab * w * 0.25 + p.bob * w * 0.12,
      rx: mix(rest.rx, front.rx, up), ry: mix(rest.ry, front.ry, up),
    };
    if (p.grab) { // keep it exactly under the finger, however close to the viewer it comes
      const from = view.toPage(rest.x + w / 2, rest.y + h / 2, rest.z), to = view.toRoom(from.x + p.dx, from.y + p.dy, hand.z);
      const cx = to.x - w / 2, cy = to.y - h / 2;
      hand.x = mix(hand.x, cx, p.grab); hand.y = mix(hand.y, cy, p.grab);
    }
    const at = (k) => mix(held[k], hand[k], p.free);
    view.pose({
      x: at('x'), y: at('y') + p.jolt * (1 - p.free), z: at('z'), rx: at('rx'), ry: at('ry'), rz: p.bob * -3,
      turn: p.turn, lean, jolt: p.jolt, held: p.free > 0.001 && up > 0.001,
    });
  }

  // Reels turn at the speed a real tape would drive them: slower on the full reel, faster on the empty one.
  let seen = null, seenSide = '';
  function turnReels(_, ms) {
    const side = facing(), now = winds[side];
    let mm = 0;
    if (state === 'playing' || (state === 'cueing' && performance.now() < gap)) mm = 47.6 * (ms / 1000);
    else if (side === seenSide && now !== seen) mm = (now - seen) * tape.sides[side].seconds * 47.6;
    if (!mm && now === seen && side === seenSide) return;
    seen = now; seenSide = side;
    const spin = (share) => clamp(((mm / reelRadius(share)) * 180) / Math.PI, -26, 26);
    view.reels(side === names[0], now, spin(1 - now), spin(now));
  }

  // Motion --------------------------------------------------------------

  function thud(tl, at, size) {
    tl.to(pose, { jolt: size, duration: 0.035, ease: 'power1.out' }, at)
      .to(pose, { jolt: -size * 0.35, duration: 0.05 }, at + 0.035)
      .to(pose, { jolt: 0, duration: 0.09, ease: 'power1.out' }, at + 0.085);
  }

  const hear = (tl, at, name) => tl.call(() => { if (['slide', 'turn', 'lift'].includes(name)) sounds.brush(name); else sounds.knock(name); }, null, at);

  function startTravel(fast) {
    const from = heading;
    travel?.kill();
    heading = destination();
    const wanted = names.indexOf(goal.track.side) * 180;
    const lap = 180 * names.length;
    let turn = wanted + Math.round((pose.turn - wanted) / lap) * lap;
    if (turn < pose.turn - 1 && pose.turn - turn > 179) turn += lap; // a full flip always rolls the same way
    const flips = Math.abs(turn - pose.turn) > 1;
    const share = Math.min(1, Math.abs(turn - pose.turn) / 180);
    const wasOut = from.startsWith('out') || state === 'ejecting';

    enter(!goal.loaded && !(flips && pose.home < 0.02 && pose.free > 0.98) ? 'ejecting'
      : flips && !(wasOut && goal.loaded) ? 'flipping'
      : 'inserting');

    // The side about to come round is still facing away, so it can already be wound to the right place.
    if (share > 0.6) winds[goal.track.side] = target();

    const tl = gsap.timeline({ onUpdate: draw, onComplete: () => { travel = null; draw(); arrive(); } });
    travel = tl;

    if (calm.matches) {
      view.fade();
      Object.assign(pose, goal.loaded ? { door: 0, slide: 0, free: 0, home: 1 } : { door: 1, slide: 1, free: 1, home: 0 }, { turn, bob: 0, jolt: 0, dx: 0, dy: 0, grab: 0 });
      draw();
      tl.to({}, { duration: 0.28 });
      hear(tl, 0.05, goal.loaded ? 'shut' : 'shelf');
      return;
    }
    if (pose.jolt) tl.to(pose, { jolt: 0, duration: 0.1 }, 0);

    let c = 0; // where the next move starts; moves overlap so the whole thing reads as one gesture
    const comingOut = flips || !goal.loaded;
    let { door, slide, free, home } = pose;

    if (comingOut && free < 1) {
      if (door < 1) {
        if (door < 0.3) hear(tl, c, 'open');
        tl.to(pose, { door: 1, duration: 0.25 + 0.4 * (1 - door), ease: 'back.out(1.25)' }, c);
        c += 0.38 * (1 - door);
      }
      if (slide < 1) {
        if (slide < 0.5) hear(tl, c, 'slide');
        tl.to(pose, { slide: 1, duration: 0.1 + 0.36 * (1 - slide), ease: 'power1.in' }, c);
        c += 0.32 * (1 - slide);
      }
      tl.to(pose, { free: 1, duration: 0.16 + 0.34 * (1 - free), ease: 'power1.out' }, c);
      c += 0.3 * (1 - free);
      door = slide = free = 1;
    }

    if (flips) {
      const long = 0.35 + 0.6 * share;
      hear(tl, c, 'turn');
      tl.to(pose, { turn, duration: long, ease: share > 0.8 ? 'power2.inOut' : 'power2.out' }, c)
        .to(pose, { bob: 1, duration: long * 0.5, ease: 'sine.out' }, c)
        .to(pose, { bob: 0, duration: long * 0.5, ease: 'sine.in' }, c + long * 0.5);
      if (goal.loaded && home > 0.9) c += long - 0.1;
    } else if (pose.bob) tl.to(pose, { bob: 0, duration: 0.2 }, c);

    if (goal.loaded) {
      if (free > 0) {
        if (door < 1) tl.to(pose, { door: 1, duration: 0.3, ease: 'power2.out' }, c);
        if (slide < 1) tl.to(pose, { slide: 1, duration: 0.2 }, c);
        if (home < 1) {
          const long = 0.25 + 0.4 * (1 - home);
          if (home < 0.1) hear(tl, c, 'lift');
          tl.to(pose, { home: 1, dx: 0, dy: 0, grab: 0, duration: long, ease: 'power2.inOut' }, c);
          c += Math.max(long, flips ? 0.35 + 0.6 * share : 0) - 0.12;
        }
        tl.to(pose, { free: 0, duration: 0.16 + 0.26 * free, ease: 'sine.inOut' }, c);
        c += 0.02 + 0.3 * free;
        door = slide = 1;
      }
      if (slide > 0) {
        const long = 0.1 + 0.24 * slide;
        if (slide > 0.4) hear(tl, c, 'slide');
        tl.to(pose, { slide: 0, duration: long, ease: 'power2.in' }, c);
        c += long;
        hear(tl, c, 'seat');
        tl.to(pose, { door: 1.05, duration: 0.06, ease: 'power1.out' }, c) // the door gives as the tape lands
          .to(pose, { slide: 0.03, duration: 0.05, ease: 'power1.out' }, c)
          .to(pose, { slide: 0, duration: 0.06, ease: 'power1.in' }, c + 0.05);
        thud(tl, c, geo.w * 0.004);
        c += 0.09;
        door = 1;
      }
      if (door > 0) {
        const long = 0.14 + 0.3 * door;
        tl.to(pose, { door: 0, duration: long, ease: 'power3.in' }, c); // stiff at first, then it goes
        c += long;
        hear(tl, c, 'shut');
        tl.to(pose, { door: 0.028, duration: 0.05, ease: 'power1.out' }, c)
          .to(pose, { door: 0, duration: 0.07, ease: 'power1.in' }, c + 0.05);
        thud(tl, c, geo.w * 0.009);
      }
    } else {
      const long = 0.3 + 0.4 * home;
      tl.to(pose, { home: 0, dx: 0, dy: 0, grab: 0, duration: long, ease: 'power2.inOut' }, c);
      if (home > 0.1) hear(tl, c + long * 0.92, 'shelf');
      if (pose.door < 1 && free === 1) tl.to(pose, { door: 1, duration: 0.3 }, 0);
    }
    tl.timeScale(fast ? FAST : NORMAL);
  }

  function windReels() {
    winding?.kill();
    winding = null;
    if (document.hidden) { winds[goal.track.side] = target(); return; } // nobody is watching, and nothing animates in a hidden tab
    const side = goal.track.side, to = target(), far = Math.abs(winds[side] - to);
    if (far < 0.0004) { winds[side] = to; return; }
    winding = gsap.to(winds, {
      [side]: to, duration: calm.matches ? 0.15 : Math.min(0.85, 0.28 + 0.62 * Math.sqrt(far)), ease: 'power2.inOut',
      onUpdate: changed,
      onComplete: () => { winding = null; arrive(); },
    });
  }

  // Runs whenever something finishes. Acts only once nothing is moving.
  function arrive() {
    if (travel) return;
    if (!goal.loaded) return enter('ejected');
    if (winding) return enter('winding');
    if (!goal.play) return enter('stopped');
    if (last() && goal.position >= goal.track.seconds) return endOfSide();
    enter('cueing');
    player.load(goal.track, goal.position);
    player.play();
  }

  function endOfSide() {
    goal.play = false;
    ended = true;
    const tl = gsap.timeline({ onUpdate: draw });
    if (!calm.matches) thud(tl, 0, geo.w * 0.007);
    if (state === 'stopped') changed(); else enter('stopped');
    sounds.knock('pop');
  }

  function go(change, { fast = false } = {}) {
    player.pause();
    ended = false; gap = 0;
    tell('');
    Object.assign(goal, change);
    if (goal.position < goal.track.seconds) player.load(goal.track, goal.position); // fetch it while the tape moves
    if (destination() !== heading) startTravel(fast);
    else if (fast && travel) travel.timeScale(FAST);
    windReels();
    arrive();
    changed();
    settle();
  }

  function tell(what) { note = what; clearTimeout(noteTimer); }
  const following = () => { const list = sideOf(goal.track).tracks; return list[list.indexOf(goal.track) + 1]; };
  const skipOn = () => go(last() ? { position: goal.track.seconds } : { track: following(), position: 0 });

  player.listen({
    start() {
      if (state !== 'cueing') return;
      tell('');
      enter('playing');
    },
    progress(seconds) {
      if (state !== 'playing' || scrubbing) return;
      goal.position = Math.min(seconds, goal.track.seconds);
      winds[goal.track.side] = target();
      changed();
    },
    end() {
      if (state !== 'playing') return;
      if (goal.track.seconds - goal.position > 3) return skipOn(); // a preview ran out: wind past the rest of the song
      if (last()) { goal.position = goal.track.seconds; return endOfSide(); }
      goal.track = following();
      goal.position = 0;
      gap = performance.now() + 3000;
      changed();
      arrive();
    },
    pressed(what) {
      if (what === 'stop') { if (state === 'playing') go({ play: false }); }
      else if (!goal.play) go({ loaded: true, play: true });
    },
    trouble(kind) {
      if (state !== 'cueing') return;
      gap = 0;
      if (kind === 'offline') { player.pause(); goal.play = false; tell(kind); return enter('stopped'); }
      tell(kind);
      if (kind === 'missing') noteTimer = setTimeout(skipOn, 2600);
      changed();
    },
  });

  // Going out of sight in the middle of a move: finish it, so the music carries on.
  const settle = () => { if (document.hidden) { travel?.progress(1); winding?.progress(1); } };
  document.addEventListener('visibilitychange', settle);

  measure();
  heading = destination();
  winds[track.side] = target();
  draw();
  gsap.ticker.add(turnReels);

  const step = (by) => {
    const list = sideOf(goal.track).tracks, at = list.indexOf(goal.track);
    if (by < 0 && ended) return go({ position: 0 });
    if (by > 0 && at === list.length - 1) return go({ position: goal.track.seconds, play: goal.play || ended });
    go({ track: list[clamp(at + by, 0, list.length - 1)], position: 0 });
  };

  return {
    get state() { return state; },
    get pose() { return { ...pose }; },
    refresh() { measure(); if (travel) startTravel(travel.timeScale() > NORMAL); draw(); },
    pick: (next) => go({ track: next, position: 0, loaded: true, play: true }, { fast: true }),
    play() {
      if (state === 'cueing' && note !== 'missing') { tell(''); player.play(); changed(); } // ask again
      else if (state !== 'playing') go({ loaded: true, play: true });
    },
    stop: () => go(state === 'stopped' ? { loaded: false, play: false } : { play: false }),
    next: () => step(1),
    previous: () => step(-1),
    flip() {
      const other = names[(names.indexOf(goal.track.side) + 1) % names.length];
      go({ track: tape.sides[other].tracks[0], position: 0, play: goal.loaded });
    },
    toggleTape: () => go({ loaded: !goal.loaded, play: false }),
    scrub(seconds) {
      if (!scrubbing) { scrubbing = true; player.pause(); }
      ended = false;
      goal.position = clamp(seconds, 0, goal.track.seconds);
      if (!travel) { winding?.kill(); winding = null; winds[goal.track.side] = target(); }
      changed();
    },
    scrubEnd() { if (scrubbing) { scrubbing = false; go({}); } },

    // Dragging the tape by hand
    canDrag: () => !goal.loaded && !travel,
    grab: () => gsap.to(pose, { grab: 1, duration: 0.18, ease: 'power2.out', onUpdate: draw, overwrite: 'auto' }),
    drag(dx, dy) {
      pose.dx = dx; pose.dy = dy;
      draw();
    },
    drop() {
      gsap.killTweensOf(pose);
      const { rest, bay } = geo, from = view.toPage(rest.x + geo.w / 2, rest.y + geo.h / 2, rest.z);
      const { x, y } = view.toRoom(from.x + pose.dx, from.y + pose.dy, 0);
      const over = x > bay.x - bay.w * 0.2 && x < bay.x + bay.w * 1.2 && y > bay.y - bay.h * 0.5 && y < bay.y + bay.h * 1.5;
      if (over) return go({ loaded: true, play: false });
      travel = gsap.to(pose, { dx: 0, dy: 0, grab: 0, duration: 0.45, ease: 'back.out(1.2)', onUpdate: draw, onComplete: () => { travel = null; } });
    },
  };
}
