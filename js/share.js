// Sharing a song, or the whole tape. Phones get their own share sheet. Everyone else gets a card with plain links.
import { artistNames } from './data.js';

const enc = encodeURIComponent;
const PLACES = [
  ['X', (url, text) => `https://x.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`],
  ['Facebook', (url) => `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`],
  ['Threads', (url, text) => `https://www.threads.com/intent/post?text=${enc(text)}&url=${enc(url)}`],
  ['WhatsApp', (url, text) => `https://wa.me/?text=${enc(`${text} ${url}`)}`],
];

export function createShare({ tape, dialog }) {
  const $ = (s) => dialog.querySelector(s);
  const copy = $('[data-copy]'), places = $('[data-places]');
  let link = '';

  async function write() {
    try { await navigator.clipboard.writeText(link); return true; } catch { /* not allowed here, so try the old way */ }
    const box = Object.assign(document.createElement('textarea'), { value: link, readOnly: true, className: 'sr-only' });
    dialog.append(box); box.select();
    const done = document.execCommand('copy');
    box.remove(); copy.focus();
    return done;
  }
  let timer = 0;
  copy.addEventListener('click', async () => {
    copy.textContent = (await write()) ? 'Copied' : 'Copy it from the line above';
    clearTimeout(timer);
    timer = setTimeout(() => { copy.textContent = 'Copy link'; }, 2200);
  });
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-done], [data-places] a')) dialog.close(); });

  // Leave the song out to share the tape.
  return async function share(track) {
    link = new URL(track ? `../s/${track.slug}/` : '../', import.meta.url).href;
    const text = track ? `${track.title} by ${artistNames(track)}` : `${tape.title}, a mixtape`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { return await navigator.share({ title: tape.title, text, url: link }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    $('[data-what]').textContent = track?.title ?? tape.title;
    $('[data-who]').textContent = track ? artistNames(track) : 'The whole tape';
    $('[data-link]').textContent = link.replace(/^https?:\/\//, '');
    copy.textContent = 'Copy link';
    places.replaceChildren(...PLACES.map(([name, to]) => {
      const a = Object.assign(document.createElement('a'), { href: to(link, text), target: '_blank', rel: 'noopener', textContent: name });
      a.setAttribute('aria-label', `Share on ${name}`);
      return a;
    }));
    dialog.showModal();
  };
}
