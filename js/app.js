import { loadTape, clock, artistNames } from './data.js';
import { drawTape, windTape } from './tape.js';
import { drawJcard, markCurrent, drawCard } from './cards.js';

const $ = (s) => document.querySelector(s);
const room = $('.room'), rig = $('.rig'), tapeEl = $('.tape'), seek = $('[data-seek]');
const jcard = $('#jcard'), card = $('#card'), pull = $('[data-pull]');
const drawer = matchMedia('(max-width: 1239px)'), phone = matchMedia('(max-width: 699px), (max-width: 899px) and (orientation: portrait)');

const tape = await loadTape(new URL('../tracks.json', import.meta.url));
const query = new URLSearchParams(location.search);

// Step 1 has no motion: every change jumps straight to its final pose.
const state = {
  track: tape.bySlug(query.get('song')) ?? tape.order[0],
  loaded: query.has('in'),
  playDown: false,
  position: 0,
};
const sideOf = (t) => tape.sides[t.side];

function place() {
  const spot = state.loaded ? $('.well') : $('.slot');
  let x = 0, y = 0;
  for (let n = spot; n && n !== rig; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  x += (spot.offsetWidth - tapeEl.offsetWidth) / 2;
  y += state.loaded ? (spot.offsetHeight - tapeEl.offsetHeight) / 2 : spot.offsetHeight - tapeEl.offsetHeight;
  tapeEl.style.setProperty('--x', `${x}px`);
  tapeEl.style.setProperty('--y', `${y}px`);
}

function renderPosition() {
  const { track, position } = state, side = sideOf(track);
  seek.value = position;
  seek.setAttribute('aria-valuetext', `${clock(position)} of ${clock(track.seconds)}`);
  $('.counter').style.setProperty('--at', position / track.seconds);
  $('[data-wheels]').innerHTML = [...clock(position)].map((c) => (c === ':' ? '<b>:</b>' : `<i>${c}</i>`)).join('');
  windTape(tapeEl, side.name, (track.startsAt + position) / side.seconds);
}

function keepInView() {
  const row = jcard.querySelector('[aria-current]').getBoundingClientRect(), box = jcard.getBoundingClientRect();
  if (row.top < box.top) jcard.scrollTop -= box.top - row.top + 12;
  else if (row.bottom > box.bottom) jcard.scrollTop += row.bottom - box.bottom + 12;
}

function render() {
  const { track } = state;
  room.dataset.side = track.side;
  room.dataset.tape = state.loaded ? 'in' : 'out';
  $('[data-no]').textContent = `${track.side}${track.number}`;
  $('[data-title]').textContent = track.title;
  $('[data-artist]').textContent = artistNames(track);
  $('[data-length]').textContent = clock(track.seconds);
  $('[data-key=play]').setAttribute('aria-pressed', state.playDown);
  tapeEl.setAttribute('aria-label', state.loaded ? 'Take the tape out' : `Put the tape in, side ${track.side} up`);
  seek.max = track.seconds;
  drawCard(card, track);
  setSheet(false);
  markCurrent(jcard, track);
  keepInView();
  renderPosition();
  place();
}

const cue = (track) => { Object.assign(state, { track, position: 0 }); openList(false); render(); };
const step = (by) => {
  const list = sideOf(state.track).tracks;
  const next = list[list.indexOf(state.track) + by];
  if (next) cue(next);
};

const keys = {
  rew: () => step(-1),
  ff: () => step(1),
  play: () => { state.loaded = state.playDown = true; render(); },
  stop: () => { state.playDown = false; render(); },
  flip: () => {
    const names = Object.keys(tape.sides);
    cue(tape.sides[names[(names.indexOf(state.track.side) + 1) % names.length]].tracks[0]);
  },
};
$('.keys').addEventListener('click', (e) => keys[e.target.closest('[data-key]')?.dataset.key]?.());
tapeEl.addEventListener('click', () => { state.loaded = !state.loaded; state.playDown = false; render(); });
seek.addEventListener('input', () => { state.position = Number(seek.value); renderPosition(); });

// The deck, door and tape share one 3D space, and nothing inside it can be layered over them.
// So when the list or card is an overlay, it moves out of that space.
function layer() {
  if (drawer.matches) room.append(jcard); else rig.prepend(jcard);
  if (phone.matches) room.append(card); else $('.side-table').prepend(card);
}

// Song list: always out on wide screens, a pull-out below that.
function openList(open, refocus = true) {
  const wasOpen = room.classList.contains('list-open');
  open = open && drawer.matches;
  room.classList.toggle('list-open', open);
  jcard.inert = drawer.matches && !open;
  pull.setAttribute('aria-expanded', open);
  if (open) (jcard.querySelector('[aria-current]') ?? jcard).focus({ preventScroll: false });
  else if (wasOpen && refocus && drawer.matches) pull.focus();
}
// Song card: beside the deck, or a sheet on phones.
function setSheet(open) {
  open = open && phone.matches;
  room.classList.toggle('sheet-open', open);
  $('#card-body').inert = phone.matches && !open;
  $('[data-grip]').setAttribute('aria-expanded', open);
}
pull.addEventListener('click', () => openList(true));
$('[data-scrim]').addEventListener('click', () => { openList(false); setSheet(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { openList(false); setSheet(false); } });

let from = null, swiped = false;
card.addEventListener('pointerdown', (e) => { from = e.clientY; swiped = false; });
addEventListener('pointerup', (e) => { // the finger usually leaves the closed sheet before it lifts
  if (from === null || !phone.matches) return;
  const moved = e.clientY - from;
  from = null;
  if (Math.abs(moved) > 30) { swiped = true; setSheet(moved < 0); }
});
addEventListener('pointercancel', () => { from = null; });
card.addEventListener('click', (e) => {
  if (swiped) { swiped = false; e.preventDefault(); return; }
  if (e.target.closest('[data-grip]')) setSheet(!room.classList.contains('sheet-open'));
});

$('[data-tape-title]').textContent = tape.title;
drawTape(tapeEl, tape);
drawJcard(jcard, tape, cue);
jcard.querySelector('.put-back').addEventListener('click', () => openList(false));
layer();
render();
openList(false);
new ResizeObserver(place).observe(rig);
drawer.addEventListener('change', () => { layer(); openList(false, false); });
phone.addEventListener('change', () => { layer(); setSheet(false); });
document.fonts.ready.then(place);
