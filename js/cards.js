import { clock, artistNames, lyricsFor } from './data.js';

const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in el && k !== 'list' ? (el[k] = v) : el.setAttribute(k, v);
  el.append(...kids.filter((x) => x != null && x !== false));
  return el;
};
const link = (href, text, props = {}) => h('a', { href, target: '_blank', rel: 'noopener', ...props }, text);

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
            h('i', {}, String(t.number)), h('b', {}, t.title), h('span', {}, artistNames(t)), h('time', {}, clock(t.seconds)))))))));
}

export function markCurrent(el, track) {
  for (const b of el.querySelectorAll('[data-slug]')) {
    if (b.dataset.slug === track.slug) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
}

export function drawCard(el, track) {
  const artists = track.artists.flatMap((a, i) => [i ? ', ' : null, link(a.url, a.name)]);
  const img = h('img', { alt: `Album art for ${track.album.name}. Opens the song on Spotify.`, width: 640, height: 640, decoding: 'async' });
  const art = link(track.spotifyUrl, img, { className: 'art' });
  img.onerror = () => {
    art.classList.add('art-missing');
    art.replaceChildren(h('b', {}, track.title));
  };
  img.sizes = '260px';
  img.srcset = `${track.art.medium} 300w, ${track.art.large} 640w`;
  img.src = track.art.large;

  el.replaceChildren(
    h('button', { className: 'grip', type: 'button', 'data-grip': '', 'aria-controls': 'card-body', 'aria-expanded': 'false' },
      h('span', { className: 'sr-only' }, 'Song details, '), h('b', {}, track.title), h('span', {}, artistNames(track))),
    h('div', { className: 'card-body', id: 'card-body' },
      h('div', { className: 'mount' }, art),
      h('div', { className: 'words' },
        h('h2', {}, track.title),
        h('p', { className: 'artists' }, ...artists),
        h('p', { className: 'album' }, link(track.album.url, track.album.name)),
        track.note ? h('p', { className: 'note' }, track.note) : null),
      h('div', { className: 'actions' },
        link(track.spotifyUrl, 'Listen on Spotify', { className: 'main' }),
        link(lyricsFor(track).url, 'Lyrics'),
        h('button', { type: 'button', 'data-share': '' }, 'Share')),
      link(track.spotifyUrl, h('img', { src: new URL('../img/spotify-logo.svg', import.meta.url).href, alt: 'Spotify', width: 84, height: 23 }), { className: 'logo' })));
}
