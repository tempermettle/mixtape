// Draws the cassette. Units are tenths of a millimetre on a real one: 1004 x 638.
const HUB = 108, FULL = 235; // pack radius when a reel is empty and when it holds the whole side

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Same wobble every time for the same words, so the label never redraws differently.
function wobble(seed) {
  let n = 7;
  for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return () => ((n = (n * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}

export function handwriting(text, { x, y, size, mess = 1, max, cls = 'ink' }) {
  const r = wobble(text + mess);
  const turn = [], dy = [];
  let last = 0;
  for (const _ of text) {
    turn.push((r() * 2.2 * mess).toFixed(1));
    const at = r() * size * 0.022 * mess;
    dy.push((at - last).toFixed(1));
    last = at;
  }
  const guess = text.length * size * 0.42;
  const fit = max && guess > max ? ` textLength="${max}" lengthAdjust="spacingAndGlyphs"` : '';
  return `<text class="${cls}" x="${x}" y="${y}" font-size="${size}" rotate="${turn.join(' ')}" dy="${dy.join(' ')}"${fit}>${esc(text)}</text>`;
}

function faceArt(tape, side) {
  const b = side !== 'A';
  const id = `t${side}`;
  const paper = b ? ['#e6d5ae', '#d6c294'] : ['#eee2c6', '#dfcfaa'];
  const bands = b ? ['#8c4a2f', '#b0894a'] : ['#b0894a', '#7c4a33'];
  const screw = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><circle r="15" fill="#15100c"/><circle r="12.500" fill="#8f8066"/><path d="M-9 0H9M0-9V9" stroke="#2a2019" stroke-width="4"/></g>`;
  return `<svg class="face-art" viewBox="0 0 1004 638" aria-hidden="true">
  <defs>
    <linearGradient id="${id}s" x2="0" y2="1"><stop stop-color="#5a4334"/><stop offset=".12" stop-color="#43312599"/><stop offset="1" stop-color="#2a1e17"/></linearGradient>
    <linearGradient id="${id}p" x2=".3" y2="1"><stop stop-color="${paper[0]}"/><stop offset="1" stop-color="${paper[1]}"/></linearGradient>
    <linearGradient id="${id}t" x2="0" y2="1"><stop stop-color="#5b4536"/><stop offset="1" stop-color="#35271e"/></linearGradient>
  </defs>
  <rect width="1004" height="638" rx="24" fill="#3a2a20"/>
  <rect width="1004" height="638" rx="24" fill="url(#${id}s)"/>
  <rect x="5" y="5" width="994" height="628" rx="20" fill="none" stroke="#8a6b52" stroke-opacity=".5" stroke-width="3"/>
  <rect x="54" y="42" width="896" height="450" rx="22" fill="#1a120d" opacity=".55"/>
  <rect x="57" y="42" width="890" height="444" rx="20" fill="url(#${id}p)"/>
  <path d="M57 246H947V286H57z" fill="${bands[0]}"/><path d="M57 294H947V312H57z" fill="${bands[1]}"/>
  <path d="M200 124H915M200 196H915" stroke="#7d6b4d" stroke-opacity=".45" stroke-width="2.500"/>
  <text class="print" x="92" y="190" font-size="142">${side}</text>
  ${handwriting(tape.title, { x: 214, y: b ? 190 : 180, size: b ? 126 : 116, mess: b ? 5 : 1, max: b ? 720 : 690 })}
  <text class="print small" x="92" y="454">${esc(tape.format)}</text>
  <text class="print small" x="912" y="454" text-anchor="end">Side ${side}</text>
  <path d="M176 638L214 526Q218 514 232 514H772Q786 514 790 526L828 638z" fill="url(#${id}t)" stroke="#1b130e" stroke-width="4"/>
  <path d="M222 520H782" stroke="#927259" stroke-opacity=".5" stroke-width="3"/>
  <g fill="#120c08"><circle cx="318" cy="592" r="21"/><circle cx="686" cy="592" r="21"/><rect x="396" y="572" width="34" height="34" rx="6"/><rect x="574" y="572" width="34" height="34" rx="6"/></g>
  ${screw(34, 34, 20)}${screw(970, 34, 70)}${screw(34, 604, 48)}${screw(970, 604, 8)}${screw(502, 562, 33)}
</svg>`;
}

const hub = `<svg viewBox="-60 -60 120 120" aria-hidden="true"><circle r="58" fill="#d9ccb0"/><circle r="45" fill="#17100c"/>${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M-6-47H6V-27Q0-22-6-27z" fill="#d9ccb0" transform="rotate(${a})"/>`).join('')}</svg>`;

const face = (tape, side) => `<div class="face face-${side.toLowerCase()}">${faceArt(tape, side)}
  <div class="window">
    ${['l', 'r'].map((s) => `<i class="core ${s}"></i><i class="pack ${s}"></i><i class="hub ${s}">${hub}</i>`).join('')}
    <i class="shine"></i>
  </div></div>`;

export function drawTape(el, tape) {
  el.innerHTML = `<span class="shell">
    ${[-1, 0, 1].map((n) => `<i class="slice" style="--n:${n}"></i>`).join('')}
    <i class="edge top"></i><i class="edge bottom"></i><i class="edge left"></i><i class="edge right"></i>
    ${Object.keys(tape.sides).map((s) => face(tape, s)).join('')}
  </span>`;
}

// progress runs 0 to 1 across one side. Tape area moves over, so radius goes by square root.
export function windTape(el, side, progress) {
  const p = Math.min(1, Math.max(0, progress));
  const radius = (share) => Math.sqrt(HUB ** 2 + share * (FULL ** 2 - HUB ** 2)) / FULL;
  const root = el.querySelector(`.face-${side.toLowerCase()}`);
  root.querySelector('.pack.l').style.transform = `scale(${radius(1 - p)})`;
  root.querySelector('.pack.r').style.transform = `scale(${radius(p)})`;
}
