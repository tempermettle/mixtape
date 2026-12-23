// Gives every song a page of its own at s/<slug>/, so a shared link shows the right words and picture.
//   node scripts/pages.mjs
// Run it after changing tracks.json or index.html. Each page is index.html with that song cued.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { artistNames } from '../js/data.js';

// Where the tape lives. Previews need the full address.
const SITE = process.env.SITE ?? 'https://tempermettle.github.io/mixtape/';

const root = join(import.meta.dirname, '..'), at = (...p) => join(root, ...p);
const tape = JSON.parse(await readFile(at('tracks.json')));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const between = (page, name, inside) => {
  const parts = page.split(new RegExp(`(<!-- ${name} -->)[^]*?(<!-- /${name} -->)`));
  if (parts.length !== 4) throw new Error(`index.html should have one "${name}" part`);
  return `${parts[0]}${parts[1]}\n${inside}\n${parts[2]}${parts[3]}`;
};

function head({ title, name, words, path, picture, alt }) {
  if (!existsSync(at('og', `${picture}.jpg`))) throw new Error(`No picture for ${picture}. Run: node scripts/pictures.mjs ${picture}`);
  const url = new URL(path, SITE).href, image = new URL(`og/${picture}.jpg`, SITE).href;
  const meta = (kind, key, value) => `<meta ${kind}="${key}" content="${esc(value)}">`;
  return [
    `<title>${esc(title)}</title>`,
    meta('name', 'description', words),
    `<link rel="canonical" href="${esc(url)}">`,
    meta('property', 'og:type', 'website'), meta('property', 'og:site_name', tape.title),
    meta('property', 'og:title', name), meta('property', 'og:description', words), meta('property', 'og:url', url),
    meta('property', 'og:image', image), meta('property', 'og:image:type', 'image/jpeg'),
    meta('property', 'og:image:width', '1200'), meta('property', 'og:image:height', '630'), meta('property', 'og:image:alt', alt),
    meta('name', 'twitter:card', 'summary_large_image'),
  ].join('\n');
}
const plain = (text, href) => `<noscript><p class="plain">${esc(text)} <a href="${esc(href)}">Listen on Spotify</a></p></noscript>`;

const sides = new Set(tape.tracks.map((t) => t.side)).size;
let index = await readFile(at('index.html'), 'utf8');
index = between(index, 'share', head({
  title: tape.title, name: tape.title, path: '', picture: 'tape',
  words: `A mixtape with ${tape.tracks.length} songs on ${sides} sides. Put it in the deck and press PLAY.`,
  alt: `A cassette on a shelf, labelled ${tape.title} by hand`,
}));
index = between(index, 'plain', plain(`${tape.title} is a mixtape. The deck needs JavaScript.`, tape.playlistUrl));
await writeFile(at('index.html'), index);

await rm(at('s'), { recursive: true, force: true }); // everything in s/ is made here
for (const t of tape.tracks) {
  const by = `${t.title} by ${artistNames(t)}`;
  let page = between(index, 'share', head({
    title: `${by} | ${tape.title}`, name: by, path: `s/${t.slug}/`, picture: t.slug,
    words: `Side ${t.side}, song ${t.number} on a mixtape called ${tape.title}. The tape is already wound to it.`,
    alt: `A cassette on a shelf, labelled ${by} by hand`,
  }));
  page = between(page, 'plain', plain(`${by}.`, t.spotifyUrl))
    .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="../../">')
    .replace('<main class="room"', `<main class="room" data-cue="${esc(t.slug)}"`);
  await mkdir(at('s', t.slug), { recursive: true });
  await writeFile(at('s', t.slug, 'index.html'), page);
}
console.log(`${tape.tracks.length} song pages for ${SITE}`);
