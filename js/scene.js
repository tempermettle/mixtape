import * as T from './vendor/three.min.js';
import { createWall } from './wall.js';
import { PATTERNS, SHELF } from './rooms.js';
import { drawLabel, reelRadius, LABEL, WINDOW } from './tape.js';

// The page lays itself out as normal HTML. This file then models every part to fit its place on the page:
// one unit is one CSS pixel on the front of the deck, and the lens is shifted rather than tilted,
// so the front of the machine lines up exactly with the buttons, links and text above it.
// The room is then turned by `tilt`, and app.js turns the page's own parts by the same angle.
const LENS = 1400;
const asset = (name) => new URL(`../assets/${name}`, import.meta.url).href;
const { sin, cos, PI, max, min } = Math;

// How the keys move: a piano key swings into the case, a small button goes in until it is almost level.
export const KEY = { hinge: 26, swing: 0.44, face: 7, travel: 6.4 };

// The drum the song details turn on. It has six flat sides, and it sits back a little as each corner comes past.
const SIDES = 6;
export const DRUM = {
  step: PI / 3, flat: cos(PI / 6),
  // How far behind the window its axle is, for a side this tall.
  axle(at, h) { return -4 - h * cos(PI / 6 - (at - Math.floor(at)) * DRUM.step); },
};

// Shapes ----------------------------------------------------------------
function rounded(target, { x, y, w, h }, r) {
  const b = -y - h, t = -y, R = x + w;
  r = min(r, w / 2, h / 2);
  target.moveTo(x + r, b); target.lineTo(R - r, b); target.absarc(R - r, b + r, r, -PI / 2, 0);
  target.lineTo(R, t - r); target.absarc(R - r, t - r, r, 0, PI / 2);
  target.lineTo(x + r, t); target.absarc(x + r, t - r, r, PI / 2, PI);
  target.lineTo(x, b + r); target.absarc(x + r, b + r, r, PI, PI * 1.5);
  return target;
}
const grow = (r, by) => ({ x: r.x - by, y: r.y - by, w: r.w + by * 2, h: r.h + by * 2 });
const circle = (x, y, r) => new T.Path().absarc(x, y, r, 0, PI * 2, true);

// A slab with holes whose front face sits at z = 0.
function slab(outline, r, depth, bevel, holes = []) {
  const shape = rounded(new T.Shape(), outline, r);
  shape.holes = holes.map((h) => (h.isPath || h.curves ? h : rounded(new T.Path(), h, h.r ?? 6)));
  const raw = new T.ExtrudeGeometry(shape, { depth: max(0.1, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 14 });
  const geo = T.toCreasedNormals(raw, 0.5);
  // Keep the rounded edges from bending the light across the flat faces.
  const p = geo.attributes.position, n = geo.attributes.normal, a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c).normalize();
    if (Math.abs(b.z) > 0.9995) for (let k = 0; k < 3; k++) n.setXYZ(i + k, 0, 0, Math.sign(b.z));
  }
  return geo.translate(0, 0, -depth + bevel);
}

// Textures ----------------------------------------------------------------
function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}
function tiled(canvas, size, colour = false) {
  const t = new T.CanvasTexture(canvas);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.setScalar(1 / size);
  t.anisotropy = 8;
  if (colour) t.colorSpace = T.SRGBColorSpace;
  return t;
}
const brushed = () => paint(1024, 1024, (c, w, h) => {
  c.fillStyle = '#8a8a8a'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    const v = Math.random() > 0.5 ? 255 : 0, long = 60 + Math.random() * 700, x = Math.random() * w, y = Math.random() * h;
    c.fillStyle = `rgba(${v},${v},${v},${0.015 + Math.random() * 0.06})`;
    c.fillRect(x, y, long, 1); c.fillRect(x - w, y, long, 1);
  }
});
const grain = (lo, hi) => paint(256, 256, (c, w, h) => {
  const d = c.createImageData(w, h);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = lo + Math.random() * (hi - lo); d.data[i + 3] = 255; }
  c.putImageData(d, 0, 0);
});
const woundTape = () => paint(1024, 1024, (c, w) => {
  c.fillStyle = '#2c1c14'; c.fillRect(0, 0, w, w);
  for (let r = 512; r > 0; r -= 1.5) {
    const v = Math.random();
    c.strokeStyle = v > 0.93 ? 'rgba(150,105,75,.5)' : `rgba(${60 + v * 40},${38 + v * 26},${26 + v * 18},.7)`;
    c.lineWidth = 1.6; c.beginPath(); c.arc(512, 512, r, 0, PI * 2); c.stroke();
  }
});

export async function createScene({ tape, back, air }) {
  const renderer = new T.WebGLRenderer({ canvas: back, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const airCtx = air.getContext('2d');
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(40, 1, 100, 6000);

  const loader = new T.TextureLoader();
  const photo = async (name, size, colour) => {
    const t = await loader.loadAsync(asset(name));
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.setScalar(1 / size);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (colour) t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  const [hdr, wood, woodN, woodR, wallN] = await Promise.all([
    new T.HDRLoader().loadAsync(asset('saloon.hdr')),
    photo('wood.jpg', 760, true), photo('wood-normal.jpg', 760), photo('wood-rough.jpg', 760),
    photo('wall-normal.jpg', 900),
    document.fonts.load('40px Hand'), document.fonts.load('600 40px Plate'), document.fonts.load('500 40px Plate'),
  ]);
  hdr.mapping = T.EquirectangularReflectionMapping;
  const pmrem = new T.PMREMGenerator(renderer);
  // What the metal reflects: the saloon, plus two soft lights placed where a photographer would put them.
  const around = new T.Scene();
  around.background = hdr; around.backgroundIntensity = 0.75; around.backgroundRotation.set(0, 1.9, 0);
  const softbox = (w, h, x, y, z, bright, warm) => {
    const map = new T.CanvasTexture(paint(128, 128, (c) => {
      const f = c.createRadialGradient(64, 64, 6, 64, 64, 64);
      f.addColorStop(0, '#fff'); f.addColorStop(0.55, '#aaa'); f.addColorStop(1, '#000');
      c.fillStyle = f; c.fillRect(0, 0, 128, 128);
    }));
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ alphaMap: map, transparent: true, side: T.DoubleSide, color: new T.Color(warm).multiplyScalar(bright) }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); around.add(m);
  };
  softbox(13, 7, -3, 5.4, 6, 2.5, '#ffe6c2');
  softbox(12, 9, -3.5, 1, 8, 0.8, '#ffe9cc');
  softbox(22, 22, 0, -8, 7, 1.65, '#ffe2bd'); // the shelf in front, which a pressed key faces
  scene.environment = pmrem.fromScene(around, 0.02, 0.1, 100).texture;
  hdr.dispose(); pmrem.dispose();

  // Materials ---------------------------------------------------------------
  const brush = brushed(), fine = grain(90, 165);
  const streaks = tiled(brush, 520), speckle = tiled(fine, 130);
  const metal = (color, extra) => new T.MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.56, roughnessMap: streaks, bumpMap: streaks, bumpScale: 0.22, anisotropy: 0.75, ...extra });
  const mat = {
    plate: metal('#d2c4a6'),
    trim: metal('#c2a06a', { roughness: 0.42, bumpScale: 0.05 }),
    key: metal('#e4d9c2', { roughness: 0.56, bumpScale: 0.06 }),
    play: metal('#cfa766', { roughness: 0.48, bumpScale: 0.06 }),
    button: new T.MeshPhysicalMaterial({ color: '#c9b78f', metalness: 0.45, roughness: 0.62, bumpMap: speckle, bumpScale: 0.15 }),
    steel: new T.MeshStandardMaterial({ color: '#cfc8ba', metalness: 1, roughness: 0.28 }),
    iron: new T.MeshStandardMaterial({ color: '#3a2f27', roughness: 0.6, metalness: 0.4, envMapIntensity: 0.7 }),
    shade: new T.MeshBasicMaterial({ color: '#2a2412', transparent: true, depthWrite: false, opacity: 0.34, alphaMap: new T.CanvasTexture(paint(128, 64, (c) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, 128, 64); c.filter = 'blur(9px)'; c.fillStyle = '#fff'; c.fillRect(22, 20, 84, 24);
    })) }),
    dark: new T.MeshStandardMaterial({ color: '#14100d', roughness: 0.72, metalness: 0.1 }),
    pit: new T.MeshLambertMaterial({ color: '#33271e', side: T.BackSide, envMapIntensity: 0, emissive: '#1d1611' }),
    sheen: new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.1, toneMapped: false, map: new T.CanvasTexture(paint(256, 160, (c) => {
      const f = c.createLinearGradient(30, 0, 200, 150); // a window somewhere behind you
      for (const [at, a] of [[0, 0.35], [0.2, 0.2], [0.21, 0.9], [0.38, 0.6], [0.39, 0.12], [0.46, 0.1], [0.47, 0.5], [0.52, 0.4], [0.53, 0.05], [1, 0]]) f.addColorStop(at, `rgba(255,244,222,${a})`);
      c.filter = 'blur(2px)'; c.fillStyle = f; c.fillRect(-10, -10, 280, 180);
    })) }),
    slot: new T.MeshBasicMaterial({ color: '#0b0806' }),
    wood: new T.MeshPhysicalMaterial({ map: wood, normalMap: woodN, roughnessMap: woodR, color: '#c2b8ae', roughness: 1, specularIntensity: 0.3, envMapIntensity: 0.9 }),
    shelf: new T.MeshPhysicalMaterial({ map: wood, normalMap: woodN, roughnessMap: woodR, color: SHELF, roughness: 0.9, specularIntensity: 0.3, envMapIntensity: 0.6 }),
    glass: new T.MeshPhysicalMaterial({ color: '#e9efe9', metalness: 0, roughness: 0.03, transparent: true, opacity: 0.06, envMapIntensity: 2.2, specularIntensity: 1, depthWrite: false }),
    clear: new T.MeshPhysicalMaterial({ color: '#f3f6f1', roughness: 0.08, transparent: true, opacity: 0.05, envMapIntensity: 1.6, side: T.DoubleSide, depthWrite: false }),
    rim: new T.MeshPhysicalMaterial({ color: '#eef4ee', roughness: 0.12, transparent: true, opacity: 0.16, envMapIntensity: 1.6, depthWrite: false }),
    paper: new T.MeshStandardMaterial({ color: '#cdbf9e', roughness: 0.94, bumpMap: speckle, bumpScale: 0.35, envMapIntensity: 0.6 }),
    shell: new T.MeshPhysicalMaterial({ color: '#3d2a1f', roughness: 0.46, specularIntensity: 0.6, envMapIntensity: 0.8, bumpMap: speckle, bumpScale: 0.25, clearcoat: 0.25, clearcoatRoughness: 0.35 }),
    seam: new T.MeshStandardMaterial({ color: '#150e0a', roughness: 0.8 }),
    hub: new T.MeshPhysicalMaterial({ color: '#e3d8c0', roughness: 0.4, clearcoat: 0.3 }),
    needle: new T.MeshStandardMaterial({ color: '#8c2f1c', roughness: 0.5 }),
  };

  // The shelf takes its grain from the photo and its colour from the room.
  mat.shelf.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = diffuse * (.25 + 6.5 * dot(sampledDiffuseColor.rgb, vec3(.4, .4, .2)));');
  };
  mat.card = new T.MeshStandardMaterial({ color: '#8d7a5a', roughness: 0.85, bumpMap: speckle, bumpScale: 0.3, envMapIntensity: 0.8 }); // the plate behind the song, lit by the room like everything else
  // The drum the song details turn on only shows through its window.
  const window_ = [new T.Plane(new T.Vector3(0, -1, 0), 0), new T.Plane(new T.Vector3(0, 1, 0), 0)];
  mat.face = mat.card.clone(); mat.edge = mat.trim.clone();
  mat.face.clippingPlanes = mat.edge.clippingPlanes = window_;
  const wall = createWall(wallN);
  // A number wheel: digits printed right round it.
  const wheelFor = (n) => {
    const cell = 160, t = new T.CanvasTexture(paint(cell * n, 128, (c, w, h) => {
      c.fillStyle = '#17120e'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffffff12'; c.fillRect(0, 0, w, 5); c.fillRect(0, h - 5, w, 5);
      c.fillStyle = '#f6ead0'; c.font = '600 158px Plate'; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = 0; i <= n; i++) {
        c.save(); c.translate(i * cell, h / 2); c.rotate(PI / 2); c.fillText(i % (n === 12 ? 6 : 10), 0, 8); c.restore();
        c.fillStyle = '#0006'; c.fillRect((i + 0.5) * cell - 1.5, 0, 3, h); c.fillStyle = '#f6ead0';
      }
    }));
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    return new T.MeshStandardMaterial({ map: t, roughness: 0.6, envMapIntensity: 0.5, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.28 });
  };
  mat.tens = wheelFor(10); mat.sixes = wheelFor(12); // tens of seconds only count to five, so 0 to 5 goes round twice
  const below = new T.Plane(new T.Vector3(0, -1, 0), 0); // the wheels are taller than their window, so keep them out of the one above
  mat.tens.clippingPlanes = mat.sixes.clippingPlanes = [below];

  const add = (parent, geo, material, { x = 0, y = 0, z = 0, cast = true, receive = true } = {}) => {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive;
    parent.add(m);
    return m;
  };

  // Light -------------------------------------------------------------------
  const lamp = new T.SpotLight('#ffd9a6', 5, 0, 0.62, 0.9, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.intensity = 0.3; lamp.shadow.radius = 14; lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 1.2;
  const fill = new T.DirectionalLight('#a9bdbd', 0.5);
  const room = new T.Group(), inner = new T.Group(); // turns about the middle of the machine
  room.add(inner); scene.add(room);
  inner.add(lamp, lamp.target, fill, fill.target);

  // Cassette ------------------------------------------------------------------
  // Built once in tenths of a millimetre, then scaled to the page.
  const cassette = new T.Group(), body = new T.Group();
  cassette.add(body);
  const reels = {};
  {
    const X = (x) => x - 502, Y = (y) => 319 - y;
    const outline = { x: -502, y: -319, w: 1004, h: 638 };
    const win = { x: X(WINDOW.x), y: WINDOW.y - 319, w: WINDOW.w, h: WINDOW.h, r: WINDOW.r };
    const pegs = [[318, 592, 20], [686, 592, 20], [413, 589, 16], [591, 589, 16]];
    const names = Object.keys(tape.sides);

    names.slice(0, 2).forEach((side, i) => {
      const half = new T.Group();
      half.rotation.y = i * PI;
      body.add(half);
      const holes = [win, ...pegs.map(([x, y, r]) => circle(X(x), Y(y), r))];
      add(half, slab(outline, 24, 24, 5, holes), mat.shell, { z: 50 });
      // Thicker part over the tape heads
      const t = new T.Shape();
      t.moveTo(X(176), Y(632)); t.lineTo(X(828), Y(632)); t.lineTo(X(790), Y(520)); t.lineTo(X(214), Y(520)); t.closePath();
      t.holes = pegs.map(([x, y, r]) => circle(X(x), Y(y), r));
      add(half, new T.ExtrudeGeometry(t, { depth: 6, bevelThickness: 5, bevelSize: 5, bevelOffset: -5, bevelSegments: 4 }), mat.shell, { z: 50 });
      // Label
      const label = rounded(new T.Shape(), { x: X(LABEL.x), y: LABEL.y - 319, w: LABEL.w, h: LABEL.h }, LABEL.r);
      label.holes = [rounded(new T.Path(), { ...grow(win, 9) }, 34)];
      const lg = new T.ShapeGeometry(label, 14), uv = lg.attributes.uv, at = lg.attributes.position;
      for (let n = 0; n < uv.count; n++) uv.setXY(n, (at.getX(n) - X(LABEL.x)) / LABEL.w, 1 - (319 - at.getY(n) - LABEL.y) / LABEL.h);
      const print = new T.CanvasTexture(drawLabel(tape, side));
      print.colorSpace = T.SRGBColorSpace; print.anisotropy = renderer.capabilities.getMaxAnisotropy();
      add(half, lg, new T.MeshStandardMaterial({ map: print, roughness: 0.82, envMapIntensity: 0.7 }), { z: 50.9, cast: false });
      // Clear window, open where the spindles go through
      const pane = rounded(new T.Shape(), win, win.r);
      pane.holes = [circle(X(290), Y(310), 50), circle(X(714), Y(310), 50)];
      add(half, new T.ShapeGeometry(pane, 16), mat.glass, { z: 40, cast: false }).renderOrder = 2;
      for (const [x, y, a] of [[34, 34, 0.4], [970, 34, 1.2], [34, 604, 0.8], [970, 604, 0.2], [502, 556, 0.6]]) {
        const s = new T.Group();
        s.position.set(X(x), Y(y), y === 556 ? 61 : 50); s.rotation.z = a;
        add(s, new T.CylinderGeometry(15, 15, 1, 24).rotateX(PI / 2), mat.seam, { z: 0.2, cast: false });
        add(s, new T.CylinderGeometry(11, 12.5, 2, 24).rotateX(PI / 2), mat.steel, { z: 0.6, cast: false });
        add(s, new T.BoxGeometry(17, 3.6, 0.6), mat.slot, { z: 1.8, cast: false });
        add(s, new T.BoxGeometry(3.6, 17, 0.6), mat.slot, { z: 1.8, cast: false });
        half.add(s);
      }
    });
    // The rim, with a seam where the halves meet
    const ring = (inset, depth, z, m) => add(body, slab(grow(outline, -inset), 22, depth, 0, [{ ...grow(outline, -inset - 26), r: 10 }]), m, { z });
    ring(0.6, 25, 26.5, mat.shell); ring(0.6, 25, -1.5, mat.shell); ring(4, 6, 3, mat.seam);

    const wound = new T.CanvasTexture(woundTape());
    wound.colorSpace = T.SRGBColorSpace; wound.anisotropy = 8;
    const edge = new T.MeshPhysicalMaterial({ map: wound, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.25, color: '#cbb0a0' });
    for (const [name, x] of [['l', 290], ['r', 714]]) {
      const reel = new T.Group(), spool = new T.Group();
      reel.position.set(X(x), Y(310), 0);
      const pack = add(reel, new T.CylinderGeometry(235, 235, 36, 72).rotateX(PI / 2), edge, { cast: false });
      const disc = new T.Shape().absarc(0, 0, 107, 0, PI * 2);
      const eye = new T.Path();
      for (let k = 0; k < 6; k++) { // six teeth around the hole
        const a = (k * PI) / 3, p = (r, d) => [cos(a + d) * r, sin(a + d) * r];
        if (!k) eye.moveTo(...p(45, 0.13)); else eye.lineTo(...p(45, 0.13));
        for (let q = 1; q <= 6; q++) eye.lineTo(...p(45, 0.13 + (q * (PI / 3 - 0.26)) / 6));
        eye.lineTo(...p(28, PI / 3 - 0.18)); eye.lineTo(...p(28, PI / 3 + 0.18));
      }
      eye.closePath();
      disc.holes = [eye];
      add(spool, new T.ExtrudeGeometry(disc, { depth: 36, bevelThickness: 2, bevelSize: 2, bevelOffset: -2, bevelSegments: 2, curveSegments: 40 }).translate(0, 0, -18), mat.hub, { cast: false });
      for (const s of [1, -1]) add(spool, new T.TorusGeometry(62, 3, 8, 48), mat.hub, { z: s * 20, cast: false });
      const mark = add(spool, new T.BoxGeometry(5, 26, 41), mat.needle, { y: 88, cast: false }); // so you can see it turn
      mark.material = new T.MeshStandardMaterial({ color: '#8d7c60', roughness: 0.6 });
      reel.add(spool); body.add(reel);
      reels[name] = { pack, spool };
    }
  }
  // Stands in for the cassette's shadow while the cassette itself is drawn on the layer above the page.
  const ghost = new T.Mesh(new T.BoxGeometry(1004, 638, 100), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  ghost.castShadow = true;
  const world = new T.Group();
  inner.add(world, cassette, ghost);

  // Room and machine, rebuilt whenever the page lays out again -------------------------------
  let sunAt = { x: 0, y: 0, k: 1 };
  let geo = null, parts = null, size = { w: 1, h: 1 };
  const screw = (parent, x, y, z, a) => {
    const s = new T.Group();
    s.position.set(x, y, z); s.rotation.z = a;
    add(s, new T.CylinderGeometry(6.4, 6.4, 0.6, 24).rotateX(PI / 2), mat.dark, { z: 0.1, cast: false });
    add(s, new T.SphereGeometry(5.4, 24, 10, 0, PI * 2, 0, PI / 2).rotateX(PI / 2).scale(1, 1, 0.42), mat.trim, { z: 0.3 });
    add(s, new T.BoxGeometry(9.6, 1.5, 1), mat.slot, { z: 2.3, cast: false });
    parent.add(s);
  };
  // Piano key: leans back at the top, rolls over at the lip.
  function pianoKey(r, material) {
    const s = new T.Shape(), h = r.h;
    s.moveTo(-26, h / 2); s.lineTo(3, h / 2 - 1.5); s.quadraticCurveTo(7, h / 2 - 2, 7.500, h / 2 - 6);
    s.quadraticCurveTo(8.500, 0, 15, -h / 2 + 13); s.quadraticCurveTo(17, -h / 2 + 3, 10, -h / 2 + 1); s.lineTo(-26, -h / 2); s.closePath();
    const raw = new T.ExtrudeGeometry(s, { depth: r.w - 5, bevelThickness: 1.6, bevelSize: 1.6, bevelOffset: -1.6, bevelSegments: 4, curveSegments: 18 });
    const g = T.toCreasedNormals(raw.translate(0, 0, -(r.w - 5) / 2).rotateY(-PI / 2), 0.5);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + r.x, p.getY(i));
    return new T.Mesh(g, material);
  }

  function build(r) {
    world.traverse((o) => o.geometry?.dispose());
    world.clear();
    geo = r;
    api.tilt = r.tilt;
    room.position.x = r.unit.x + r.unit.w / 2; inner.position.x = -room.position.x; room.rotation.y = r.tilt;
    scene.environmentRotation.y = r.tilt + 0.35; // the lights stay where they were as the machine turns
    const g = { door: new T.Group(), unit: new T.Group(), keys: {} };
    const deep = r.w * 0.1, thick = r.small ? 120 : 250, bayDeep = deep + 24;
    const plate = grow(r.deck, -r.rim);
    const mid = (q) => [q.x + q.w / 2, -q.y - q.h / 2];

    // Walnut case around the metal face, with a shelf inside it for Spotify's player
    add(g.unit, slab(r.unit, 12, bayDeep + 30, 2.5, [{ ...plate, r: 7 }, { ...grow(r.player, 5), r: 13 }]), mat.wood, { z: 5 });
    add(g.unit, slab(r.unit, 12, thick - bayDeep - 24, 0), mat.wood, { z: -bayDeep - 24 });

    // Metal face with real openings
    const keybed = grow(r.keybed, 0), readout = r.readout, dials = r.counter;
    add(g.unit, slab(plate, 6, 9, 1.3, [{ ...r.bay, r: 9 }, { ...readout, r: 7 }, { ...r.wheels, r: 4 }, { ...r.track, r: 3 }, { ...keybed, r: 7 }]), mat.plate);
    const pit = (q, depth) => add(g.unit, new T.BoxGeometry(q.w + 2, q.h + 2, depth), mat.pit, { x: mid(q)[0], y: mid(q)[1], z: -depth / 2 - 1.5, cast: false });
    pit(r.bay, bayDeep); pit(keybed, 58); add(g.unit, new T.PlaneGeometry(r.wheels.w + 4, r.wheels.h + 4), mat.slot, { x: mid(r.wheels)[0], y: mid(r.wheels)[1], z: -8.8, cast: false }); pit(r.track, 9);
    for (const q of [readout, keybed, r.wheels]) // turned edge around each opening
      add(g.unit, slab(grow(q, 2.4), 8, 3.4, 1.1, [{ ...grow(q, -0.4), r: 6 }]), mat.trim, { z: 1.7 });
    [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([a, b], i) => screw(g.unit, a > 0 ? plate.x + 11 : plate.x + plate.w - 11, b > 0 ? -plate.y - 11 : -plate.y - plate.h + 11, 0, [0.5, 2.1, 1.3, 2.8][i]));

    // Song details, on a six-sided drum
    pit(readout, readout.h * 0.36);
    g.drum = new T.Group();
    g.drum.position.set(...mid(readout), 0);
    window_[0].constant = -readout.y; window_[1].constant = readout.y + readout.h; below.constant = -readout.y - readout.h - 2;
    const flat = { x: -readout.w / 2, y: -readout.h / 2, w: readout.w, h: readout.h };
    const art = { ...r.art, x: r.art.x - mid(readout)[0], y: r.art.y + mid(readout)[1] };
    const faceGeo = slab(grow(flat, -0.6), 2, 4, 1.2), frameGeo = slab(grow(art, 4), 6, 4, 1.3, [{ ...grow(art, 0.5), r: 5 }]);
    g.faces = Array.from({ length: SIDES }, () => {
      const face = new T.Group(), out = DRUM.flat * readout.h;
      add(face, faceGeo, mat.face, { z: out, cast: false });
      face.frame = add(face, frameGeo, mat.edge, { z: out + 3, cast: false }); // around the art, never over it
      g.drum.add(face);
      return face;
    });
    g.unit.add(g.drum);

    // Counter wheels and the slider
    g.wheels = [...r.digits].reverse().map((d, i) => {
      const n = i === 1 ? 12 : 10, R = (d.h * 0.86 * n) / (PI * 2);
      return add(g.unit, new T.CylinderGeometry(R, R, d.w - 1.5, 72, 1, true).rotateZ(PI / 2), n === 12 ? mat.sixes : mat.tens, { x: mid(d)[0], y: mid(d)[1], z: -R - 1.5, cast: false });
    });
    g.slider = new T.Group();
    g.slider.position.set(0, mid(r.track)[1], 0);
    add(g.slider, new T.RoundedBoxGeometry(15, 27, 13, 5, 3), mat.key, { z: 8 });
    add(g.slider, new T.BoxGeometry(2, 24, 1), mat.needle, { z: 14.4, cast: false });
    add(g.slider, new T.BoxGeometry(4, 6, 10), mat.steel, { z: -2 });
    g.unit.add(g.slider);

    // Keys
    for (const [name, q] of Object.entries(r.keys)) {
      const k = pianoKey(q, name === 'play' ? mat.play : mat.key);
      k.castShadow = true;
      const hinge = new T.Group(); // along the top edge, inside the case
      hinge.position.set(mid(q)[0], -q.y, -KEY.hinge); k.position.set(0, -q.h / 2, KEY.hinge);
      hinge.add(k); g.unit.add(hinge); g.keys[name] = hinge;
    }
    for (const [name, q] of Object.entries(r.buttons)) {
      const k = add(g.unit, new T.RoundedBoxGeometry(q.w, q.h, 12, 5, 4), mat.button, { x: mid(q)[0], y: mid(q)[1], z: 1 });
      g.keys[name] = k;
    }

    // Inside the bay
    const [bx, by] = mid(r.bay), u = r.w / 1004;
    for (const s of [-1, 1]) {
      const post = new T.Group();
      post.position.set(bx + s * 212 * u, by + 9 * u, -bayDeep);
      add(post, new T.CylinderGeometry(24 * u, 26 * u, bayDeep - 5, 32).rotateX(PI / 2), mat.steel, { z: (bayDeep - 5) / 2 });
      add(post, new T.CylinderGeometry(70 * u, 76 * u, 5, 48).rotateX(PI / 2), mat.dark, { z: 3 });
      for (let k = 0; k < 3; k++) { const f = add(post, new T.BoxGeometry(6 * u, 78 * u, bayDeep - 12), mat.steel, { z: (bayDeep - 12) / 2 }); f.rotation.z = (k * PI) / 3; }
      g.unit.add(post);
    }
    add(g.unit, new T.RoundedBoxGeometry(150 * u, 60 * u, 14, 4, 3), mat.steel, { x: bx, y: -r.bay.y - r.bay.h + 34 * u, z: -bayDeep + 10 });

    // Door, hinged along its bottom edge
    const door = { x: -r.bay.w / 2 + 1, y: -r.bay.h + 1, w: r.bay.w - 2, h: r.bay.h - 2 }, frame = r.w * 0.036;
    add(g.door, slab(door, 8, 7, 1.6, [{ ...grow(door, -frame), r: 5 }]), mat.trim, { z: 3 });
    add(g.door, new T.BoxGeometry(door.w - frame * 1.6, door.h - frame * 1.6, 2), mat.glass, { y: r.bay.h / 2, z: -1, cast: false }).renderOrder = 4;
    const sheen = add(g.door, new T.PlaneGeometry(door.w - frame * 2, door.h - frame * 2), mat.sheen, { y: r.bay.h / 2, z: 0.4, cast: false, receive: false });
    sheen.renderOrder = 5;
    g.door.position.set(bx, -r.bay.y - r.bay.h, 0);
    g.unit.add(g.door);
    world.add(g.unit);

    // Shelf and wall
    const floor = r.shelfY, back = -thick - 14;
    add(world, new T.PlaneGeometry(6000, 5000), wall.material, { x: size.w / 2, y: -floor + 500, z: back, cast: false }).geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 5000 : 6000); });
    const lip = r.small ? 22 : 46, corner = r.unit.x - r.unit.w * (r.small ? 0.5 : 0.34);
    add(world, new T.PlaneGeometry(5000, 5000).rotateY(PI / 2), wall.far, { x: corner, y: -floor + 500, z: back + 2500, cast: false }).geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 5000; });
    const plank = new T.RoundedBoxGeometry(5200, 24, lip - back, 4, 3), pu = plank.attributes.uv, pp = plank.attributes.position, pn = plank.attributes.normal;
    for (let i = 0; i < pu.count; i++) pu.setXY(i, pp.getX(i), pn.getY(i) > 0.6 || pn.getY(i) < -0.6 ? pp.getZ(i) : pp.getY(i));
    add(world, plank, mat.shelf, { x: size.w / 2, y: -floor - 12, z: back + (lip - back) / 2 });
    // Soft shade where the shelf meets the end wall
    add(world, new T.PlaneGeometry(lip - back + 150, 170).rotateY(PI / 2), mat.shade, { x: corner + 0.6, y: -floor - 26, z: (lip + back) / 2, cast: false, receive: false });
    // Iron brackets holding it up
    const reach = (lip - back) * 0.8, drop = r.small ? 70 : 120;
    for (const at of [0.1, 0.9, 2.1]) {
      const b = new T.Group(), bar = (len, y, z, rx) => { const m = add(b, new T.RoundedBoxGeometry(13, 5, len, 2, 1.5), mat.iron, { y, z }); m.rotation.x = rx; };
      b.position.set(r.unit.x + r.unit.w * at, -floor - 24, back);
      bar(reach, -3, reach / 2, 0); bar(drop, -drop / 2, 3, PI / 2);
      bar(Math.hypot(reach * 0.8, drop * 0.8), -drop * 0.45, reach * 0.42, -Math.atan2(drop * 0.8, reach * 0.8));
      world.add(b);
    }

    const u2 = wall.u, S2 = (max(size.w, size.h) / 2) * 1.15, half = size.w / 2 / S2, top = (size.h / 2 - r.unit.y) / S2;
    u2.uOff.value.set(size.w / 2, -floor + 500); wall.farOff.value.set(0, -floor + 500);
    u2.uScale.value = S2; u2.uMid.value.set(size.w / 2, -size.h / 2); u2.uDeckTop.value = top;
    sunAt = { x: min(0.62, half * 0.74), y: half > 0.7 ? 0.1 : top + 0.1, k: half > 0.7 ? 1.4 : 0.8 };
    placeSun();

    // The song card on a phone, and the case the tape came in
    if (r.songs) { add(world, slab(r.songs, 2, 4, 0.8), mat.paper); add(world, slab({ ...r.songs, w: 12 }, 2, 16, 1.5), mat.paper, { z: 0.6 }); }
    const cw = r.w * 1.09, ch = r.h * 1.1, cd = r.w * 0.17, box = new T.Group();
    box.position.set(r.rest.x + r.w * 0.62, -r.unit.y + ch / 2 + 1, -r.w * 0.36);
    box.rotation.y = -0.3;
    add(box, new T.RoundedBoxGeometry(cw, ch, 3, 3, 1.4), mat.clear, { z: cd / 2 }).renderOrder = 1;
    add(box, new T.RoundedBoxGeometry(cw, ch, 3, 3, 1.4), mat.clear, { z: -cd / 2 }).renderOrder = 1;
    for (const s of [-1, 1]) {
      add(box, new T.BoxGeometry(3, ch, cd), mat.clear, { x: (s * cw) / 2 }).renderOrder = 1;
      add(box, new T.BoxGeometry(cw, 3, cd), mat.clear, { y: (s * ch) / 2 }).renderOrder = 1;
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      add(box, new T.BoxGeometry(cw, 2.5, 2.5), mat.rim, { y: (a * ch) / 2, z: (b * cd) / 2, cast: false }).renderOrder = 1;
      add(box, new T.BoxGeometry(2.5, ch, 2.5), mat.rim, { x: (a * cw) / 2, z: (b * cd) / 2, cast: false }).renderOrder = 1;
    }
    world.add(box);

    // Lamp up and to the left, like it is on the wall above the shelf
    const cx = mid(r.unit)[0], cy = mid(r.unit)[1], far = max(size.w, size.h, 900);
    lamp.position.set(cx - far * 0.55, cy + far * 0.85, far * 0.95);
    lamp.target.position.set(cx + far * 0.02, cy - 20, 0);
    lamp.shadow.camera.near = far * 0.4; lamp.shadow.camera.far = far * 2.6;
    fill.position.set(cx + 900, cy + 300, 900); fill.target.position.set(cx, cy, 0);
    cassette.scale.setScalar(u); ghost.scale.setScalar(u);
    parts = g;
  }

  // Lens -----------------------------------------------------------------------
  function resize(w, h, eyeX, eyeY) {
    size = { w, h };
    const dpr = min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    air.width = back.width; air.height = back.height;
    api.eye.x = eyeX; api.eye.y = eyeY;
    camera.position.set(eyeX, -eyeY, LENS);
    const n = camera.near / LENS;
    camera.projectionMatrix.makePerspective(-eyeX * n, (w - eyeX) * n, eyeY * n, (eyeY - h) * n, camera.near, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  // Everything below is called by the deck ----------------------------------------------
  let dirty = true, shadows = true, inAir = false, airUsed = false;
  let playing = false;
  let clock = 0;
  // Rooms --------------------------------------------------------------------------------
  const colour = (hex) => new T.Color(hex);
  const now = { sky: colour('#fff'), glow: colour('#fff'), lamp: colour('#fff'), sun: [0, 0, 0], power: 5, w: PATTERNS.map(() => 0) };
  // Returns a function that moves from the room as it is now to the next one, 0 to 1.
  function setRoom(room) {
    const [kind, glow, strength] = room.light;
    const to = { sky: colour(room.sky), glow: colour(glow), lamp: colour(room.lamp[0]), sun: room.sun, power: room.lamp[1], w: PATTERNS.map((n) => (n === kind ? strength : 0)) };
    const from = { ...now, w: [...now.w] };
    for (const k of ['sky', 'glow', 'lamp']) from[k] = now[k].clone();
    return (t) => {
      for (const k of ['sky', 'glow', 'lamp']) now[k].lerpColors(from[k], to[k], t);
      now.power = from.power + (to.power - from.power) * t;
      now.sun = from.sun.map((a, i) => a + (to.sun[i] - a) * t);
      now.w = from.w.map((a, i) => a + (to.w[i] - a) * t);
      wall.u.uSky.value.copy(now.sky); placeSun(); wall.u.uGlow.value.copy(now.glow); wall.u.uW.value = now.w;
      lamp.color.copy(now.lamp); lamp.intensity = now.power;
      fill.color.copy(now.sky); fill.intensity = 0.32 * now.power;
      scene.environmentIntensity = 0.42 + 0.065 * now.power;
      dirty = true;
    };
  }
  function placeSun() {
    const [x, y, lean] = now.sun;
    wall.u.uAt.value.set(sunAt.x + x * sunAt.k, sunAt.y + y * sunAt.k); wall.u.uLean.value = lean;
  }

  const api = {
    LENS, eye: { x: 0, y: 0 }, tilt: 0,
    // Where a point of the turned room lands on the page, and back again for a given depth.
    toPage(x, y, z) {
      const X = x - api.eye.x, s = sin(api.tilt), c = cos(api.tilt), k = LENS / (LENS + X * s - z * c);
      return { x: api.eye.x + (X * c + z * s) * k, y: api.eye.y + (y - api.eye.y) * k };
    },
    toRoom(px, py, z) {
      const p = px - api.eye.x, s = sin(api.tilt), c = cos(api.tilt), X = (p * (LENS - z * c) - LENS * z * s) / (LENS * c - p * s);
      return { x: api.eye.x + X, y: api.eye.y + ((py - api.eye.y) * (LENS + X * s - z * c)) / LENS };
    },
    resize, build, setRoom,
    counter(values) { parts?.wheels.forEach((w, i) => { w.rotation.x = (values[i] * PI * 2) / (i === 1 ? 12 : 10); }); dirty = true; },
    still(on) { playing = !on; },
    pose({ x, y, z, rx, ry, rz, turn, lean, jolt, held }) {
      const rad = PI / 180;
      cassette.position.set(x + geo.w / 2, -(y + geo.h / 2), z);
      cassette.rotation.set(-rx * rad, ry * rad, -rz * rad);
      body.rotation.y = turn * rad;
      ghost.position.copy(cassette.position); ghost.rotation.copy(cassette.rotation);
      ghost.rotation.y += turn * rad;
      parts.door.rotation.x = lean * rad;
      parts.unit.position.y = -jolt;
      inAir = held;
      dirty = shadows = true;
    },
    // Which reel holds what, seen from the side facing out. Turning the tape over swaps them.
    reels(front, progress, dl, dr) {
      const [a, b] = front ? ['l', 'r'] : ['r', 'l'], way = front ? 1 : -1;
      for (const [n, share, spin] of [[a, 1 - progress, dl], [b, progress, dr]]) {
        const s = (reelRadius(share) * 10) / 235;
        reels[n].pack.scale.set(s, s, 1);
        reels[n].spool.rotation.z += way * spin * (PI / 180);
      }
      dirty = true;
    },
    drum(at, filled) {
      parts.drum.position.z = DRUM.axle(at, geo.readout.h);
      parts.faces.forEach((f, k) => {
        const i = Math.round(at) + ((((k - Math.round(at)) % SIDES) + SIDES + 2) % SIDES) - 2; // the turn this side is on
        f.rotation.x = (at - i) * DRUM.step; f.visible = Math.abs(at - i) < 1.5; f.frame.visible = filled(i);
      });
      dirty = true;
    },
    slider(at) { parts.slider.position.x = geo.track.x + 8 + (geo.track.w - 16) * at; dirty = true; },
    key(name, down) {
      const k = parts.keys[name];
      if (!k) return;
      if (geo.keys[name]) k.rotation.x = down * KEY.swing; else k.position.z = 1 - down * KEY.travel;
      dirty = shadows = true;
    },
    // Keeps a picture of the old pose on the top layer, to fade away over the new one.
    snapshot(rects) {
      const k = back.width / size.w;
      airCtx.clearRect(0, 0, air.width, air.height);
      dirty = true; renderer.render(scene, camera);
      for (const q of rects) airCtx.drawImage(back, q.x * k, q.y * k, q.w * k, q.h * k, q.x * k, q.y * k, q.w * k, q.h * k);
    },
    touch() { dirty = shadows = true; },
    render() {
      if (!dirty || !parts) return;
      dirty = false;
      const now = performance.now();
      if (playing) wall.u.uT.value += min(0.1, (now - clock) / 1000); // the light only moves while the music does
      clock = now;
      if (inAir || airUsed) airCtx.clearRect(0, 0, air.width, air.height);
      airUsed = inAir;
      if (inAir) { // the cassette alone, copied to the layer above the page's text
        world.visible = ghost.visible = false; cassette.visible = true;
        renderer.shadowMap.needsUpdate = false;
        renderer.render(scene, camera);
        airCtx.drawImage(back, 0, 0);
        world.visible = true; cassette.visible = false;
      }
      ghost.visible = inAir;
      renderer.shadowMap.needsUpdate = shadows;
      shadows = false;
      renderer.render(scene, camera);
      if (inAir) cassette.visible = true;
    },
  };
  return api;
}
