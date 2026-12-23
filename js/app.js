import { loadTape, clock, artistNames } from './data.js';
import { drawJcard, markCurrent, songDetails, noteCard, drawActions, fetchCover } from './cards.js';
import { createScene, DRUM } from './scene.js';
import { createDeck } from './deck.js';
import { createCounter } from './counter.js';
import { roomFor } from './rooms.js';
import { createShare } from './share.js';
import { createSwitch } from './sounds.js';
import { createSilentPlayer } from './player.js';
import { createSpotifyPlayer } from './spotify.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const gsap = window.gsap;
const room = $('.room'), rig = $('.rig'), tapeEl = $('.tape'), seek = $('[data-seek]');
const jcard = $('#jcard'), card = $('#card'), pull = $('[data-pull]');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const drawer = matchMedia('(max-width: 1359px)'), phone = matchMedia('(max-width: 699px), (max-width: 899px) and (orientation: portrait)');

const tape = await loadTape(new URL('../tracks.json', import.meta.url));
const query = new URLSearchParams(location.search);
const start = tape.bySlug(query.get('song') ?? room.dataset.cue) ?? tape.order[0];

const pointActions = drawActions($('[data-actions]'));
let shownTrack = null, deck = null;
// The song the tape is set to. The list marks it straight away.
function showTrack(track) {
  if (track === shownTrack) return;
  shownTrack = track;
  room.dataset.side = track.side;
  fetchCover(track);
  fetchCover(tape.sides[track.side].tracks[track.number]);
  seek.max = track.seconds;
  markCurrent(jcard, track);
  const row = jcard.querySelector('[aria-current]').getBoundingClientRect(), box = jcard.getBoundingClientRect();
  if (row.top < box.top) jcard.scrollTop -= box.top - row.top + 12;
  else if (row.bottom > box.bottom) jcard.scrollTop += row.bottom - box.bottom + 12;
}

// The song you can hear. Its details sit on a drum in the machine, and the drum turns to a blank side
// when the song goes and to the next one when it comes on.
const drum = { at: 0, goal: 0, speed: 0, faces: new Map() };
let heard = null, shown = null;
function turnTo(el) {
  drum.goal += 1;
  for (const old of drum.faces.values()) old.inert = true;
  if (el) { drum.faces.set(drum.goal, el); card.append(el); }
  if (calm.matches) { drum.at = drum.goal; el?.animate({ opacity: [0, 1] }, 350); }
  showDrum();
}
function showDrum() {
  const h = card.offsetHeight;
  for (const [i, el] of drum.faces) {
    if (drum.at - i >= 1) { el.remove(); drum.faces.delete(i); continue; }
    el.style.visibility = Math.abs(i - drum.at) < 1.2 ? '' : 'hidden';
    el.style.transform = `translateZ(${DRUM.axle(drum.at, h)}px) rotateX(${(i - drum.at) * DRUM.step}rad) translateZ(${DRUM.flat * h}px)`;
  }
  view.drum(drum.at, (i) => !!drum.faces.get(i)?.matches('.song:not(.note-card)'));
}
// A geared wheel: it gets going, runs at a steady speed and drops into place with a small knock.
function runDrum(time, ms) {
  if (drum.at === drum.goal) return;
  for (let left = Math.min(ms, 60) / 1000; left > 0; left -= 0.004) {
    const dt = Math.min(left, 0.004);
    drum.speed += (110 * (drum.goal - drum.at) - 15 * drum.speed) * dt;
    drum.speed = Math.min(2.6, drum.speed);
    drum.at += drum.speed * dt;
  }
  if (Math.abs(drum.goal - drum.at) < 0.0008 && Math.abs(drum.speed) < 0.02) { drum.at = drum.goal; drum.speed = 0; }
  showDrum();
}
const NOTES = {
  blocked: () => 'Press play on Spotify, just below. Your browser wants the first press to come from you.',
  missing: (track) => `${track.title} won't play here. Winding past it.`,
  offline: () => 'Spotify didn\'t load. Check your connection, then press PLAY.',
};
function reveal(track, text = '') {
  const next = text || track;
  if (next === shown) return;
  if (shown) turnTo(null);
  shown = next;
  heard = text ? null : track;
  pointActions(heard);
  $('[data-no]').textContent = heard ? `${heard.side}${heard.number}` : '';
  $('[data-title]').textContent = heard?.title ?? '';
  $('[data-artist]').textContent = heard ? artistNames(heard) : '';
  $('[data-note]').textContent = text;
  const length = $('[data-length]');
  length.classList.toggle('on', !!heard);
  if (text) turnTo(noteCard(text));
  if (!heard) return;
  length.textContent = clock(track.seconds);
  const { el, ready } = songDetails(track);
  ready.then(() => { if (shown === track) turnTo(el); });
}

let shownTime = '', counter = null;
function showTime(seconds, track) {
  seek.value = seconds;
  counter?.set(seconds);
  const time = clock(seconds);
  if (time === shownTime) return;
  shownTime = time;
  $('[data-wheels]').innerHTML = [...time].map((c) => (c === ':' ? '<b>:</b>' : `<i>${c}</i>`)).join('');
  seek.setAttribute('aria-valuetext', `${time} of ${clock(track.seconds)}`);
}

$('[data-tape-title]').textContent = tape.title;
drawJcard(jcard, tape, (track) => { openList(false); deck?.pick(track); });
jcard.querySelector('.put-back').addEventListener('click', () => openList(false));
if (drawer.matches) room.append(jcard);
showTrack(start);
pointActions(null);
showTime(0, start);
openList(false);

const spot = (node) => {
  let x = 0, y = 0;
  for (let n = node; n && n !== rig; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x, y, w: node.offsetWidth, h: node.offsetHeight };
};

// Where every part sits on the page. The models are built from these.
function layout() {
  const slot = spot($('.slot')), track = spot(seek), unit = spot($('.unit'));
  const r = {
    small: phone.matches, w: tapeEl.offsetWidth, h: tapeEl.offsetHeight, rim: 0,
    unit, deck: spot($('.deck')), player: spot($('.player')), bay: spot($('.bay')),
    readout: spot(card), art: spot($('.well')), keybed: spot($('.keys')),
    counter: spot($('.counter')), wheels: spot($('.wheels')), digits: $$('.wheels i').map(spot),
    track: { x: track.x, y: track.y + track.h / 2 - 3, w: track.w, h: 6 },
    keys: Object.fromEntries($$('[data-key]').map((n) => [n.dataset.key, spot(n)])),
    buttons: Object.fromEntries($$('[data-button]').map((n) => [n.dataset.button, spot(n)])),
    rest: slot, shelfY: unit.y + unit.h,
    tilt: ((phone.matches ? -14 : -31) * Math.PI) / 180,
    songs: phone.matches ? spot(pull) : null,
  };
  view.resize(rig.offsetWidth, rig.offsetHeight, unit.x + unit.w / 2, unit.y + unit.h * 0.42);
  view.build(r);
  view.slider(Number(seek.value) / shownTrack.seconds);
  for (const name in press) showPress(name);
  counter?.show();
  lean($('.unit'), unit);
  if (view.tilt) { // the drum turns behind a window, so it needs the same viewpoint as the machine around it
    card.style.perspective = `${view.LENS * Math.cos(view.tilt)}px`;
    card.style.perspectiveOrigin = `${view.eye.x - view.LENS * Math.sin(view.tilt) - r.readout.x}px ${view.eye.y - r.readout.y}px`;
  }
  showDrum();
  if (phone.matches) lean(pull, r.songs); else pull.style.transform = '';
  placeTape();
  return r;
}

// Turns a real part of the page by the same angle as the room behind it.
function lean(node, at, then = '') {
  if (!view.tilt) return;
  node.style.transformOrigin = `${view.eye.x - at.x}px ${view.eye.y - at.y}px`;
  node.style.transform = `perspective(${view.LENS}px) rotateY(${view.tilt}rad) ${then}`;
}

// The real button that sits over the drawn tape.
let inDeck = false;
function placeTape() {
  const at = spot($(inDeck ? '.bay' : '.slot'));
  const move = `translate3d(${at.x + (at.w - tapeEl.offsetWidth) / 2}px, ${at.y + (at.h - tapeEl.offsetHeight) / 2}px, ${inDeck ? 0 : -at.w * 0.17}px)`;
  tapeEl.style.transform = move;
  lean(tapeEl, { x: 0, y: 0 }, move);
  tapeEl.setAttribute('aria-label', inDeck ? 'Take the tape out' : `Put the tape in, side ${shownTrack.side} up`);
}

let view, shownKey = false;
try {
  view = await createScene({ tape, back: $('.back'), air: $('.air') });
} catch (error) {
  console.error(error);
  room.classList.add('flat');
  const nothing = () => {};
  view = { LENS: 1700, eye: { x: 0, y: 0 }, setRoom: () => nothing, counter: nothing, drum: nothing, still: nothing, resize: nothing, build: nothing, pose: nothing, reels: nothing, slider: nothing, key: nothing, snapshot: nothing, render: nothing };
}
const air = $('.air');
view.fade = () => {
  const box = (n) => { const r = n.getBoundingClientRect(), o = rig.getBoundingClientRect(); return { x: r.left - o.left - 30, y: r.top - o.top - 30, w: r.width + 60, h: r.height + 40 }; };
  view.snapshot([box($('.bay')), box($('.slot'))]);
  gsap.fromTo(air, { opacity: 1 }, { opacity: 0, duration: 0.25, onComplete: () => { air.getContext('2d').clearRect(0, 0, air.width, air.height); air.style.opacity = 1; } });
};

// Keys go all the way in, and PLAY latches there until something lets it out.
const LATCH = 0.86, press = {};
const partOf = (name) => $(`[data-key="${name}"], [data-button="${name}"]`);
function sink(name, to) {
  const p = (press[name] ??= { at: 0, since: 0 });
  const down = to > p.at, now = performance.now();
  if (down) p.since = now;
  gsap.to(p, {
    at: to, overwrite: true,
    delay: down ? 0 : Math.max(0, 0.11 - (now - p.since) / 1000), // even a quick tap reaches the bottom
    duration: down ? 0.075 : to ? 0.1 : 0.22, ease: down ? 'power3.in' : to ? 'power1.out' : 'back.out(2.2)',
    onUpdate: () => showPress(name),
  });
}
function showPress(name) {
  view.key(name, press[name].at);
  partOf(name)?.style.setProperty('--press', press[name].at);
}
// A key that stops the music is heard once the music has stopped.
const sounds = createSwitch({ button: $('.sounds'), quiet: () => deck?.state === 'playing' });
let owed = false;
const click = (name) => { owed = deck?.state === 'playing' && name in keys; sounds.knock(name in keys ? 'key' : 'button'); };
const restAt = (name) => (name === 'play' && shownKey ? LATCH : 0);
let held = null;
addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('[data-key], [data-button]');
  if (b) { sink((held = b.dataset.key ?? b.dataset.button), 1); click(held); }
});
const letGo = () => { if (held) { sink(held, restAt(held)); if (held in keys && held !== 'play') sounds.knock('up'); } held = null; };
addEventListener('click', (e) => { // pressed from the keyboard
  const b = e.detail === 0 && e.target.closest?.('[data-key], [data-button]');
  if (b) { const name = b.dataset.key ?? b.dataset.button; sink(name, 1); if (!(name in keys)) click(name); setTimeout(() => sink(name, restAt(name)), 90); }
});
addEventListener('pointerup', letGo);
addEventListener('pointercancel', letGo);

// Each song has its own light, and the day drifts from one to the next.
let roomTrack = start;
view.setRoom(roomFor(start))(1);
const fade = { t: 1 };
function changeRoom(track) {
  roomTrack = track;
  const step = view.setRoom(roomFor(track));
  fade.t = 0;
  gsap.to(fade, { t: 1, duration: 10, ease: 'sine.inOut', overwrite: true, onUpdate: () => step(fade.t) });
}
counter = createCounter(view.counter);
// ?speed=40 or ?silent runs the machine without Spotify, for checking it.
const silent = query.has('speed') || query.has('silent');
const player = silent ? createSilentPlayer({ speed: Number(query.get('speed')) || 1 }) : createSpotifyPlayer({ slot: $('#player'), first: start });
window.tapePlayer = player;
deck = createDeck({
  tape, view, layout, track: start, sounds,
  player,
  onChange({ state, ended, note, keyDown, track, position, loaded }) {
    showTrack(track);
    showTime(position, track);
    view.slider(position / track.seconds);
    room.dataset.state = state;
    view.still(state !== 'playing' || calm.matches);
    // Nothing shows until the tape is in and turning. Pausing or scrubbing leaves the song up.
    if (note) reveal(null, NOTES[note](track));
    else if (state === 'playing') { reveal(track); if (track !== roomTrack) changeRoom(track); }
    else if (track !== heard || !['stopped', 'winding', 'cueing'].includes(state)) reveal(null);
    if (state === 'playing') room.classList.toggle('previews', !!player.preview);
    room.classList.toggle('ended', ended);
    const over = ended ? `End of side ${track.side}. FLIP the tape to carry on.` : '';
    if ($('[data-side-end]').textContent !== over) $('[data-side-end]').textContent = over;
    inDeck = loaded;
    placeTape();
    if (keyDown !== shownKey) {
      shownKey = keyDown;
      $('[data-key=play]').setAttribute('aria-pressed', keyDown);
      if (held !== 'play') sink('play', restAt('play'));
    }
  },
});
deck.refresh();
gsap.ticker.add((time, ms) => { runDrum(time, ms); view.render(); });
room.classList.add('ready');

const keys = { rew: deck.previous, ff: deck.next, play: deck.play, stop: deck.stop, flip: deck.flip };
$('.keys').addEventListener('click', (e) => {
  const name = e.target.closest('[data-key]')?.dataset.key;
  if (!name) return;
  if (e.detail === 0) click(name); // no press came first
  keys[name]();
  if (owed) sounds.knock('key', 0.09);
  owed = false;
});

// Space plays and stops, F flips, left and right change songs. Whatever has the focus gets first say.
const SHORT = { ArrowLeft: 'rew', ArrowRight: 'ff', KeyF: 'flip' };
let swallow = false, tabbed = false;
addEventListener('pointerdown', () => { tabbed = false; }, true);
addEventListener('keydown', (e) => { if (e.key === 'Tab') tabbed = true; }, true);
addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || $('.share').open || room.classList.contains('list-open')) return;
  const at = e.target.closest?.('button, a, input, [tabindex]');
  let name = SHORT[e.code];
  if (e.code === 'Space') {
    if (tabbed && at && at !== seek) return; // reached with Tab, so Space belongs to it
    name = shownKey ? 'stop' : 'play';
  }
  if (!name || (at === seek && e.code.startsWith('Arrow'))) return;
  e.preventDefault();
  if (e.code === 'Space') swallow = true;
  if (!e.repeat) partOf(name).click();
});
addEventListener('keyup', (e) => { if (swallow && e.code === 'Space') { swallow = false; e.preventDefault(); } });

// The song list is one stop for Tab. Up and down move through it.
jcard.addEventListener('keydown', (e) => {
  const all = [...jcard.querySelectorAll('[data-slug]')], i = all.indexOf(e.target);
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
  if (i < 0 || to === undefined) return;
  e.preventDefault();
  all[Math.max(0, Math.min(all.length - 1, to))].focus();
});
// Back from signing in to Spotify: have its player look again.
let signingIn = false;
card.addEventListener('click', (e) => { if (e.target.closest('[data-sign-in]')) signingIn = true; });
document.addEventListener('visibilitychange', () => { if (signingIn && !document.hidden) { signingIn = false; player.renew?.(); } });
seek.addEventListener('input', () => deck.scrub(Number(seek.value)));
seek.addEventListener('change', () => deck.scrubEnd());

// Pick the tape up and carry it, or just tap it
let grip = null, carried = false;
tapeEl.addEventListener('pointerdown', (e) => {
  carried = false;
  if (deck.canDrag()) { grip = { x: e.clientX, y: e.clientY }; tapeEl.setPointerCapture(e.pointerId); }
});
tapeEl.addEventListener('pointermove', (e) => {
  if (!grip) return;
  const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
  if (!carried && Math.hypot(dx, dy) < 6) return;
  if (!deck.canDrag()) { grip = null; return; }
  if (!carried) { carried = true; deck.grab(); }
  deck.drag(dx, dy);
});
const putDown = () => { if (grip && carried && deck.canDrag()) deck.drop(); grip = null; };
tapeEl.addEventListener('pointerup', putDown);
tapeEl.addEventListener('pointercancel', putDown);
tapeEl.addEventListener('click', () => { if (!carried) deck.toggleTape(); carried = false; });

// Song list: always out on wide screens, a pull-out below that.
function openList(open, refocus = true) {
  const wasOpen = room.classList.contains('list-open');
  open = open && drawer.matches;
  room.classList.toggle('list-open', open);
  jcard.inert = drawer.matches && !open;
  pull.setAttribute('aria-expanded', open);
  if (open) (jcard.querySelector('[aria-current]') ?? jcard).focus();
  else if (wasOpen && refocus && drawer.matches) pull.focus();
}
const share = createShare({ tape, dialog: $('.share') });
$('[data-share]').addEventListener('click', () => { if (heard) share(heard); });
jcard.querySelector('.share-tape').addEventListener('click', () => share());
pull.addEventListener('click', () => openList(true));
$('[data-scrim]').addEventListener('click', () => openList(false));
// Scrolling anywhere scrolls the list while it is out, and the list shows when there is more below.
room.addEventListener('wheel', (e) => { if (!jcard.contains(e.target) && room.classList.contains('list-open')) jcard.scrollTop += e.deltaY; }, { passive: true });
const more = () => jcard.classList.toggle('more', jcard.scrollHeight - jcard.clientHeight - jcard.scrollTop > 8);
jcard.addEventListener('scroll', more, { passive: true });
new ResizeObserver(more).observe(jcard);
addEventListener('keydown', (e) => { if (e.key === 'Escape') openList(false); });

let waiting = 0;
const relayout = () => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(deck.refresh); };
new ResizeObserver(relayout).observe(rig);
drawer.addEventListener('change', () => { if (drawer.matches) room.append(jcard); else rig.prepend(jcard); openList(false, false); relayout(); });
