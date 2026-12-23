import * as T from './vendor/three.min.js';
import { PATTERNS, WALL } from './rooms.js';

// The wall is paint plus light. Every kind of light has its own weight, so any room can fade into any other.
const names = PATTERNS.map((n) => `W_${n}`);
const GLSL = /* glsl */`
uniform vec3 uTop, uLow, uGlow, uSky; uniform float uW[${PATTERNS.length}]; uniform float uT, uScale, uDeckTop; uniform vec2 uMid, uAt; uniform float uLean;
varying vec2 vWall;
${names.map((n, i) => `#define ${n} uW[${i}]`).join('\n')}
float rnd(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + 1.), f.x), f.y); }
float box(vec2 q, vec2 half_, float soft) { vec2 d = smoothstep(half_ + soft, half_ - soft, abs(q)); return d.x * d.y; }
vec2 lean(vec2 p) { vec2 q = p - uAt; q.x += q.y * uLean; q.y += q.x * uLean * .4; return q; }
float lights(vec2 p) {
  float s = 0.;
  if (W_window > .002) { // sun through a window of six panes
    vec2 q = lean(p); float w = box(q, vec2(.27, .36), .045);
    w *= smoothstep(.0, .034, abs(q.x)) * smoothstep(.0, .034, abs(abs(q.y) - .12));
    w *= .86 + .28 * noise(p * 2.2 + uT * .05);
    s += W_window * (w + .22 * exp(-dot(q, q) * 3.));
  }
  if (W_blinds > .002) {
    vec2 q = lean(p); float w = box(q, vec2(.36, .4), .07);
    s += W_blinds * (w * smoothstep(.10, .38, abs(fract(q.y * 13.) - .5)) * smoothstep(.004, .012, abs(abs(q.x) - .16)) + .2 * exp(-dot(q, q) * 3.));
  }
  if (W_leaves > .002) { // a tree outside, moving a little
    vec2 q = p * 3.1 + vec2(noise(vec2(uT * .16, 1.)), noise(vec2(2., uT * .13))) * .55;
    float a = noise(q + 4.), b = noise(q * 2.7 + 9. + a), c = noise(q * 6.1 - uT * .05);
    s += W_leaves * (smoothstep(.40, .66, a * .5 + b * .35 + c * .22) * .95 + .08);
  }
  if (W_palm > .002) {
    float lit = 1.;
    for (int k = 0; k < 3; k++) {
      float n = float(k); vec2 o = uAt + vec2(.42 - n * .34, .42 - n * .30); vec2 q = p - o;
      float a = atan(q.y, q.x) + sin(uT * .32 + n * 2.) * .035 + n, r = length(q), R = .62 - n * .06;
      float blade = abs(fract(a * 3.) - .5) * 2.;
      lit *= 1. - .6 * smoothstep(-.05, .2 + r * .25, blade - r / R * .92) * smoothstep(R, R - .12, r);
    }
    s += W_palm * lit * (.32 + .7 * exp(-dot(p - uAt, p - uAt) * 1.1));
  }
  if (W_water > .002) {
    vec2 q = mod(p * 5.2, 6.2832) - 250.; vec2 i = q; float c = 1.;
    for (int n = 0; n < 4; n++) { float t = uT * .32 * (1. - 3.5 / float(n + 1)); i = q + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x)); c += 1. / length(vec2(q.x / (sin(i.x + t) / .005), q.y / (cos(i.y + t) / .005))); }
    c = 1.17 - pow(c / 4., 1.4); s += W_water * min(1.5, pow(abs(c), 7.)) ;
  }
  if (W_rain > .002) { // window light with rain running down the glass
    vec2 q = lean(p); float w = box(q, vec2(.42, .44), .06), x = q.x * 34., id = floor(x), run = noise(vec2(id * 3.7, q.y * 3.2 + uT * (.35 + rnd(vec2(id)) * .5)));
    float drop = smoothstep(.5, .1, abs(fract(x) - .5)) * smoothstep(.45, .85, run);
    s += W_rain * (w * (.42 + drop * .85) * smoothstep(.004, .02, abs(q.x)) + .14);
  }
  if (W_lampshade > .002) { // a lamp just out of the picture
    vec2 q = p - uAt; float c = sqrt(.004 + q.x * q.x * .55), up = smoothstep(-.02, .06, q.y - c), down = smoothstep(-.02, .06, -q.y - c - .02);
    s += W_lampshade * ((up + down) * .95 / (1. + dot(q, q) * 7.) + .22 * exp(-dot(q, q) * 2.));
  }
  if (W_candle > .002) { vec2 q = p - uAt * vec2(1., .2); s += W_candle * exp(-dot(q, q) * (3.4 + noise(vec2(uT * 2.6, 0.)) * .8)); }
  return s;
}`;

export function createWall(normalMap) {
  const u = {
    uTop: { value: new T.Color(WALL[0]) }, uLow: { value: new T.Color(WALL[1]) }, uSky: { value: new T.Color() }, uLean: { value: 0 }, uGlow: { value: new T.Color() },
    uW: { value: PATTERNS.map(() => 0) }, uT: { value: 40 }, uScale: { value: 1 }, uDeckTop: { value: 0 },
    uMid: { value: new T.Vector2() }, uOff: { value: new T.Vector2() }, uAt: { value: new T.Vector2() },
  };
  const make = (own, far) => {
    const material = new T.MeshStandardMaterial({ normalMap, normalScale: new T.Vector2(0.32, 0.32), roughness: 0.95, envMapIntensity: 0.25 });
    material.customProgramCacheKey = () => `wall${far}`;
    material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWall; uniform vec2 uMid, uOff; uniform float uScale;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = (position.xy + uOff - uMid) / uScale;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 paint = mix(uLow, uTop, smoothstep(-.35, .55, vWall.y)); diffuseColor.rgb = paint * .46;')
      // Light that is already in the room, so shadows stay soft, and then the light with a shape to it.
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float lit = ${far ? '.10' : 'lights(vWall)'}; totalEmissiveRadiance += paint * uSky * uSky * ${far ? '.42' : '.36'} + paint * 1.05 * uGlow * lit;`);
    };
    return material;
  };
  // The wall with the shelf on it, and the one it meets in the corner, which the sun does not reach.
  const farOff = { value: new T.Vector2() };
  return { material: make({}, false), far: make({ uOff: farOff }, true), farOff, u };
}
