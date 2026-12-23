// What is printed and written on the cassette. Units are tenths of a millimetre on a real one: 1004 x 638.
const HUB = 108, FULL = 235; // pack radius of an empty reel, and of one holding a whole side

// Tape area moves from reel to reel, so the radius (here in mm) goes by square root.
export const reelRadius = (share) => Math.sqrt(HUB ** 2 + share * (FULL ** 2 - HUB ** 2)) / 10;

// Same wobble every time for the same words, so the label never redraws differently.
function wobble(seed) {
  let n = 7;
  for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return () => ((n = (n * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}

export function writeByHand(ctx, text, { x, y, size, mess = 1, max = Infinity, ink = '#23263c' }) {
  const r = wobble(text + mess);
  ctx.save();
  ctx.fillStyle = ink;
  ctx.font = `${size}px Hand`;
  const wide = ctx.measureText(text).width;
  ctx.translate(x, y);
  ctx.scale(Math.min(1, max / wide), 1);
  let at = 0;
  for (const c of text) {
    const w = ctx.measureText(c).width;
    ctx.save();
    ctx.translate(at + w / 2, r() * size * 0.02 * mess);
    ctx.rotate(r() * 0.035 * mess);
    ctx.globalAlpha = 0.86 + r() * 0.1;
    ctx.fillText(c, -w / 2, 0);
    ctx.restore();
    at += w;
  }
  ctx.restore();
}

export const LABEL = { x: 57, y: 42, w: 890, h: 444, r: 18 };
export const WINDOW = { x: 205, y: 225, w: 594, h: 170, r: 30 };

// Draws one side's label on a canvas the size of LABEL.
export function drawLabel(tape, side, scale = 2) {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL.w * scale; canvas.height = LABEL.h * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(-LABEL.x, -LABEL.y);
  const b = side !== Object.keys(tape.sides)[0];

  ctx.fillStyle = b ? '#d9c597' : '#e4d5b2';
  ctx.fillRect(0, 0, 1004, 638);
  const r = wobble(`paper${side}`); // fibres and handling marks
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = r() > 0 ? 'rgba(90,60,25,.05)' : 'rgba(255,250,235,.07)';
    ctx.fillRect(502 + r() * 460, 264 + r() * 230, 2 + Math.abs(r()) * 9, 1);
  }
  const edge = ctx.createLinearGradient(0, 42, 0, 486);
  edge.addColorStop(0, 'rgba(110,70,25,.22)'); edge.addColorStop(0.07, 'rgba(110,70,25,0)');
  edge.addColorStop(0.9, 'rgba(110,70,25,0)'); edge.addColorStop(1, 'rgba(110,70,25,.28)');
  ctx.fillStyle = edge; ctx.fillRect(0, 0, 1004, 638);

  ctx.fillStyle = b ? '#7c3d26' : '#a07a3c'; ctx.fillRect(0, 246, 1004, 40);
  ctx.fillStyle = b ? '#a07a3c' : '#6d3f2a'; ctx.fillRect(0, 294, 1004, 18);
  ctx.fillStyle = 'rgba(80,60,30,.35)'; ctx.fillRect(200, 124, 715, 2.5); ctx.fillRect(200, 196, 715, 2.5);

  ctx.fillStyle = '#2b2420';
  ctx.font = '600 142px Plate'; ctx.fillText(side, 92, 190);
  ctx.font = '500 40px Plate'; ctx.fillText(tape.format, 92, 454);
  ctx.textAlign = 'right'; ctx.fillText(`Side ${side}`, 912, 454); ctx.textAlign = 'left';
  const ink = b ? '#33242b' : '#23263c';
  if (!tape.lines) writeByHand(ctx, tape.title, { x: b ? 226 : 214, y: b ? 190 : 180, size: b ? 126 : 118, mess: b ? 4.4 : 1, max: 690, ink });
  // One song on its own label, for the pictures that go with shared links.
  else tape.lines.forEach((line, i) => {
    let size = i ? 74 : 92;
    ctx.font = `${size}px Hand`;
    size = Math.max(size * 0.72, Math.min(size, (size * 700) / ctx.measureText(line).width));
    writeByHand(ctx, line, { x: 212, y: i ? 190 : 117, size, mess: b ? 2.4 : 1, max: 700, ink });
  });
  return canvas;
}
