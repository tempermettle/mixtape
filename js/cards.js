import { clock, artistNames, lyricsFor } from './data.js';

const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in el && k !== 'list' ? (el[k] = v) : el.setAttribute(k, v);
  el.append(...kids.filter((x) => x != null && x !== false));
  return el;
};
const link = (href, text, props = {}) => h('a', { href, target: '_blank', rel: 'noopener', ...props }, ...[text].flat());

export function drawJcard(el, tape, onPick) {
  const rows = tape.order.length;
  el.style.setProperty('--rows', rows);
  el.replaceChildren(
    h('header', {}, h('b', {}, tape.title), h('span', {}, tape.format),
      h('button', { className: 'put-back', type: 'button', 'aria-label': 'Close song list' }, 'Close')),
    ...Object.values(tape.sides).map((side) =>
      h('section', { className: `list list-${side.name.toLowerCase()}` },
        h('h2', {}, `Side ${side.name}`, h('span', {}, clock(side.seconds))),
        h('ol', {}, ...side.tracks.map((t) =>
          h('li', {}, h('button', { type: 'button', 'data-slug': t.slug, title: `${t.title}, ${artistNames(t)}`, onclick: () => onPick(t) },
            h('i', {}, String(t.number)), h('b', {}, t.title), h('span', {}, artistNames(t)), h('time', {}, clock(t.seconds)))))))),
    h('button', { className: 'share-tape', type: 'button' }, 'Share the whole tape'));
}

export function markCurrent(el, track) {
  for (const b of el.querySelectorAll('[data-slug]')) {
    b.tabIndex = b.dataset.slug === track.slug ? 0 : -1;
    if (b.dataset.slug === track.slug) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
}

// Fetches a cover ahead of time, so it is there when its song comes on.
function cover(track, img = new Image()) {
  img.sizes = '190px';
  img.srcset = `${track.art.medium} 300w, ${track.art.large} 640w`;
  img.src = track.art.large;
  return img;
}
export const fetchCover = (track) => { if (track) cover(track); };

const SIGN_IN = 'https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F';

// One song's details. Returns the element and a promise for when its cover is ready to be seen.
export function songDetails(track) {
  const artists = track.artists.flatMap((a, i) => [i ? ', ' : null, link(a.url, a.name)]);
  const img = h('img', { alt: `Album art for ${track.album.name}. Opens the song on Spotify.`, width: 640, height: 640, decoding: 'async' });
  const art = link(track.spotifyUrl, img, { className: 'art' });
  const ready = new Promise((done) => {
    img.onerror = () => {
      art.classList.add('art-missing');
      art.replaceChildren(h('b', {}, track.title));
      done();
    };
    img.onload = () => img.decode().then(done, done);
    setTimeout(done, 4000); // a slow cover should not hold the words back for ever
  });
  cover(track, img);
  const el = h('div', { className: 'song' }, art,
    h('div', { className: 'words' },
      h('header', {}, h('span', { className: 'no' }, `${track.side}${track.number}`),
        h('p', { className: 'preview' }, h('span', {}, 'Preview only'), link(SIGN_IN, ['Sign in', h('span', {}, ' for whole songs')], { 'data-sign-in': '', 'aria-label': 'Sign in for whole songs, on Spotify' }))),
      h('h2', {}, track.title),
      h('p', { className: 'artists' }, ...artists),
      h('p', { className: 'album', title: track.album.name }, link(track.album.url, track.album.name)),
      track.note ? h('p', { className: 'note' }, track.note) : null));
  return { el, ready };
}

// A line from the machine, on a side of its own.
export const noteCard = (text) => h('div', { className: 'song note-card' }, h('p', {}, text));

// The three small buttons stay put and point at whatever is playing.
export function drawActions(el) {
  const spotify = link('#', h('img', { src: new URL('../img/spotify-logo.svg', import.meta.url).href, alt: 'Listen on Spotify', width: 76, height: 21 }), { className: 'main', 'data-button': 'main' });
  const lyrics = link('#', 'Lyrics', { 'data-button': 'lyrics' });
  el.replaceChildren(spotify, lyrics, h('button', { type: 'button', 'data-share': '', 'data-button': 'share' }, 'Share'));
  return (track) => {
    el.inert = !track;
    if (track) { spotify.href = track.spotifyUrl; lyrics.href = lyricsFor(track).url; }
  };
}
