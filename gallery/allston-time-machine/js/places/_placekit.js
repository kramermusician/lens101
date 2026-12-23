// Shared kit for the hand-built places. Everything a place draws goes into a few merged meshes with
// one procedural material, so a whole site costs a handful of draw calls. Meshes are split by area,
// by the set of years they exist in, and by layer: core (always drawn, the far version), fine (small
// parts, drawn only near the camera) and clear (see-through glass).
import * as THREE from 'three';
import { U, GLSL_NOISE, patch } from '../shared.js';
import { YEARS, eraIndex } from '../config.js';

// ---------------------------------------------------------------- materials
// c color, p surface pattern, r roughness, m metalness, g pattern size in meters [across, up]
export const P = { PLAIN: 0, CLAP: 1, BOARD: 2, BRICK: 3, SHINGLE: 4, TAR: 5, PANEL: 6, GRASS: 7, MUD: 8, CORR: 9, HRIB: 10, CURTAIN: 11, PANE: 12, STONE: 13, PAVE: 14, ASPH: 15, DECK: 16, LEAF: 17, SCREEN: 18, HAY: 19, PICKET: 20, TEXT: 21, BALLAST: 22, STAGGER: 23, MESH: 25 };
export const mat = (c, p = 0, r = 0.8, m = 0, g = [1, 1], o) => ({ c, p, r, m, g, ...o });
export const M = {
  whiteClap: mat(0xe9e6da, P.CLAP, 0.75), greyBoard: mat(0x8d8474, P.BOARD, 0.92), greyClap: mat(0x99907f, P.CLAP, 0.9), creamClap: mat(0xd9cfb4, P.CLAP, 0.8),
  whitePaint: mat(0xeceadf, 0, 0.7), whitewash: mat(0xe2ded0, P.PICKET, 0.85), wood: mat(0x86796a, P.DECK, 0.92), newWood: mat(0xa58a63, P.DECK, 0.9), darkWood: mat(0x4a3a2c, 0, 0.8),
  shingle: mat(0x6f695f, P.SHINGLE, 0.92), slate: mat(0x50565d, P.SHINGLE, 0.6), tar: mat(0x4b4a48, P.TAR, 0.9), tarGrey: mat(0x8b8c8b, P.TAR, 0.9), whiteRoof: mat(0xd6d8d8, P.TAR, 0.85),
  brick: mat(0x7f5142, P.BRICK, 0.85), darkBrick: mat(0x664439, P.BRICK, 0.85), stoneTrim: mat(0xa79f8d, 0, 0.85), foundation: mat(0x8b867c, P.STONE, 0.9), black: mat(0x17181a, 0, 0.5), hole: mat(0x14110e, 0, 1),
  mud: mat(0x6d5842, P.MUD, 0.95), dirt: mat(0x8c775b, P.MUD, 0.95), grass: mat(0x5d7a38, P.GRASS, 0.95), lawn: mat(0x4e7a2c, P.GRASS, 0.95), hay: mat(0xa08d5c, P.HAY, 1), ballast: mat(0x7b756c, P.BALLAST, 1),
  rail: mat(0x7a5a47, 0, 0.45, 0.6), tie: mat(0x4d4238, P.DECK, 0.95), iron: mat(0x2b2d2f, 0, 0.55, 0.5), steel: mat(0x9b9fa2, 0, 0.35, 0.7), silver: mat(0xc9ccce, 0, 0.35, 0.55),
  oldGlass: mat(0x2a3236, P.PANE, 0.1, 0.35, [0.45, 0.45]), leaf: mat(0x55683a, P.LEAF, 0.9), pine: mat(0x2f4a2b, P.LEAF, 0.95), trunk: mat(0x5b4c3d, P.BOARD, 0.95),
  pave: mat(0xb9b6ae, P.PAVE, 0.85), paveDark: mat(0x86867f, P.PAVE, 0.85), asphalt: mat(0x55565a, P.ASPH, 0.95), concrete: mat(0xb4b0a5, P.PANEL, 0.85, 0, [6, 3]), hedge: mat(0x456128, P.GRASS, 1), soil: mat(0x4a3c2e, P.MUD, 1),
  chain: mat(0x8f9496, P.MESH, 0.5, 0.5), yellow: mat(0xe0b32a, 0, 0.7), white: mat(0xeeeeea, 0, 0.55), red: mat(0xc4212b, 0, 0.45),
};
export const tint = (m, c, o) => ({ ...m, c, ...o });

const FRAG = /* glsl */`
varying vec2 vQ; varying vec4 vPm; varying vec2 vGr; varying vec3 vWp, vWn, vCl; uniform sampler2D uAtlas;
float kR, kM; vec3 kE = vec3(0.);
`;
const COLOR = /* glsl */`{
  vec3 c = pow(vCl, vec3(2.2)); vec2 q = vQ, fw = max(fwidth(vQ), vec2(1e-4)); int p = int(vPm.x * 255. + .5); kR = vPm.y; kM = vPm.z;
  vec3 N = normalize(vWn); float up = N.y; float ground = 0.;
  vec4 nA = texture2D(uNoise, q * .11 + vWp.xz * .003), nB = texture2D(uNoise, q * .73), nC = texture2D(uNoise, vWp.xz * .021);
  if (p == 0) c *= .95 + .1 * nA.r;
  else if (p == 1) { float k = q.y / .115, f = fract(k), id = floor(k); c *= .93 + .12 * h21(vec2(id, floor(q.x / 3.7 + h11(id) * 3.))); c *= 1. - .42 * bx(f, .0, .13, fw.y / .115) ; c *= .9 + .2 * nA.g; }
  else if (p == 2) { float k = q.x / .21, f = fract(k), id = floor(k); vec4 g = texture2D(uNoise, vec2(q.x * 1.9, q.y * .09 + h11(id))); c *= .78 + .38 * h11(id + 3.1); c *= .78 + .42 * g.b; c *= 1. - .75 * bx(f, 0., .07, fw.x / .21); c *= .8 + .2 * smoothstep(0., 1.4, q.y + nA.r); }
  else if (p == 3) { vec2 s = vec2(.215, .072); float r = floor(q.y / s.y); vec2 b = vec2(q.x / s.x + .5 * mod(r, 2.), q.y / s.y), f = fract(b), id = floor(b); vec3 k = c * (.72 + .5 * h21(id)); k = mix(k, k * vec3(.75, .72, .8), step(.86, h21(id + 7.)));
    float mo = max(bx(f.x, 0., .05, fw.x / s.x), bx(f.y, 0., .14, fw.y / s.y)); c = mix(k, vec3(.42, .38, .33), mo * .7) * (1. - uSoot * .4); c *= .88 + .24 * nA.g; }
  else if (p == 4) { vec2 s = vec2(.2, .15); float r = floor(q.y / s.y); vec2 b = vec2(q.x / s.x + h11(r), q.y / s.y), f = fract(b), id = floor(b); c *= .7 + .55 * h21(id); c *= 1. - .5 * max(bx(f.x, 0., .07, fw.x / s.x), bx(f.y, 0., .16, fw.y / s.y)); c *= .85 + .3 * nA.g; ground = 1.; }
  else if (p == 5) { c *= .82 + .3 * nA.r + .08 * nB.b; c *= 1. - .18 * bx(fract(q.x / 1.0), 0., .04, fw.x); ground = 1.; }
  else if (p == 6) { vec2 f = fract(q / vGr), id = floor(q / vGr); c *= .95 + .08 * h21(id) ; c *= 1. - .55 * max(bx(f.x * vGr.x, 0., .025, fw.x), bx(f.y * vGr.y, 0., .025, fw.y)); c *= .92 + .12 * nA.g; }
  else if (p == 23) { float r = floor(q.y / vGr.y), x = q.x + h11(r * 3.7) * vGr.x; vec2 id = vec2(floor(x / vGr.x), r); c *= .72 + .42 * step(.45, h21(id)); c *= 1. - .4 * bx(fract(x / vGr.x) * vGr.x, 0., .03, fw.x); }
  else if (p == 7) { vec4 g = texture2D(uNoise, vWp.xz * .9), h = texture2D(uNoise, vWp.xz * .07); c *= .6 + .45 * g.b + .35 * h.r; c = mix(c, c * vec3(1.25, 1.12, .7), smoothstep(.5, .8, h.g) * .5); ground = 1.; }
  else if (p == 8) { vec2 w = vWp.xz; vec4 a = texture2D(uNoise, w * .045), b = texture2D(uNoise, w * .37), d = texture2D(uNoise, w * 1.9); c *= .62 + .35 * a.r + .28 * b.g + .2 * d.b; float pd = smoothstep(.64, .82, a.g * .7 + b.r * .3); c = mix(c, c * .55, pd); kR = mix(kR, .3, pd); c *= 1. - .3 * smoothstep(.55, .75, texture2D(uNoise, w * 1.1).a); ground = 1.; }
  else if (p == 9) { float f = fract(q.x / vGr.x); c *= mix(.86, .72 + .4 * smoothstep(0., .5, f) * (1. - smoothstep(.6, 1., f) * .6), 1. - smoothstep(.2, .6, fw.x / vGr.x)); c *= .94 + .1 * nA.r; }
  else if (p == 10) { float f = fract(q.y / vGr.y); c *= mix(.82, .6 + .5 * smoothstep(0., .6, f), 1. - smoothstep(.2, .6, fw.y / vGr.y)); c *= .95 + .08 * nA.r; }
  else if (p == 11) { vec2 g = q / vGr, id = floor(g), f = fract(g) * vGr; float h = h21(id); vec3 gl = c * (.62 + .5 * h);
    float lit = step(.55, h21(id * .37 + floor(id / 3.))); gl += vec3(.05, .048, .04) * bx(fract(g.y), .82, .87, fw.y / vGr.y) * lit; gl *= .8 + .3 * smoothstep(0., 1., fract(g.y));
    float mu = max(1. - bx(f.x, .035, vGr.x - .035, fw.x), 1. - bx(f.y, .04, vGr.y - .04, fw.y)); c = mix(gl, vec3(.26, .28, .29), mu * .8); kR = mix(kR + .05 * h, .4, mu); kE += (1. - mu) * vec3(1., .78, .5) * uNight * (.25 + .5 * lit) * .8; }
  else if (p == 12) { vec2 g = q / vGr, f = fract(g) * vGr, id = floor(g); float mu = max(1. - bx(f.x, .014, vGr.x - .014, fw.x), 1. - bx(f.y, .014, vGr.y - .014, fw.y)); float h = h21(floor(vWp.xz * .8) + floor(vWp.y * .4)); vec3 gl = c * (.7 + .5 * h21(id + h)); gl = mix(gl, vec3(.34, .32, .27), step(.6, h) * smoothstep(.35, .5, fract(g.y * .5)) * .6); c = mix(gl, vec3(.62, .60, .54), mu); kR = mix(kR, .7, mu); kM *= 1. - mu; kE += (1. - mu) * vec3(1., .66, .3) * uNight * step(.45, h) * .7; }
  else if (p == 13) { vec2 s = vec2(.62, .24); float r = floor(q.y / s.y); vec2 b = vec2(q.x / s.x + h11(r) * 3., q.y / s.y), f = fract(b), id = floor(b); c *= .72 + .45 * h21(id); c *= .75 + .5 * nB.b; c *= 1. - .45 * max(bx(f.x, 0., .04, fw.x / s.x), bx(f.y, 0., .09, fw.y / s.y)); }
  else if (p == 14) { vec2 w = q / 1.5, f = fract(w), id = floor(w); c *= .9 + .14 * h21(id); c *= 1. - .3 * max(bx(f.x, 0., .012, fw.x / 1.5), bx(f.y, 0., .012, fw.y / 1.5)); c *= .9 + .14 * nC.r + .06 * nB.b; ground = 1.; }
  else if (p == 15) { vec4 d = texture2D(uNoise, vWp.xz * 1.7); c *= .78 + .25 * nC.g + .22 * d.b; c *= 1. - .35 * bx(nC.r, .495, .505, .01); ground = 1.; }
  else if (p == 16) { float k = q.y / .19, f = fract(k), id = floor(k); vec4 g = texture2D(uNoise, vec2(q.x * .11 + h11(id), q.y * 1.7)); c *= .8 + .34 * h11(id + 1.7); c *= .78 + .42 * g.b; c *= 1. - .6 * bx(f, 0., .06, fw.y / .19); }
  else if (p == 17) { vec4 d = texture2D(uNoise, q * .22 + vWp.y * .05), e = texture2D(uNoise, vWp.xz * .13 + vWp.y * .17); float lf = d.b * .55 + e.b * .45; if (lf < .43) discard; c *= .35 + 1.25 * smoothstep(.4, .75, lf); c *= .8 + .4 * e.r; c *= .75 + .35 * clamp(N.y + .3, 0., 1.); }
  else if (p == 18) { vec2 s = q / vGr; float t = uTime * .035; vec2 w = s * vec2(1.7, 1.2); w += .35 * vec2(sin(w.y * 2.3 + t * 2.), cos(w.x * 1.9 - t * 1.7)); float a = texture2D(uNoise, w * .13 + t * .05).r, b = texture2D(uNoise, w * .19 - t * .04 + .4).g;
    vec3 k = mix(vec3(.03, .14, .30), vec3(.75, .28, .10), smoothstep(.35, .65, a)); k = mix(k, vec3(.90, .66, .24), smoothstep(.5, .75, b)); k = mix(k, vec3(.08, .42, .42), smoothstep(.55, .7, a * b * 2.)); vec2 dt = fract(s * vec2(192., 128.)) - .5; float led = mix(1., .55 + .7 * smoothstep(.5, .15, length(dt)), 1. - smoothstep(.3, .8, fw.x / vGr.x * 192.)); c = k * .08; kE += k * led * 1.1; kR = .5; kM = 0.; }
  else if (p == 19) { vec4 d = texture2D(uNoise, vec2(q.x * .5, q.y * 3.)), e = texture2D(uNoise, vec2(q.x * 4., q.y * .7)); c *= .55 + .5 * d.b + .4 * e.b; }
  else if (p == 20) { float f = fract(q.x / .15); float tip = vGr.y - abs(f - .3) * .22; bool rail = (q.y > .28 && q.y < .38) || (q.y > vGr.y - .42 && q.y < vGr.y - .32); if (fw.x < .12 ? !(f < .6 && q.y < tip) && !rail : false) discard; c *= .85 + .25 * h11(floor(q.x / .15)); c *= fw.x < .12 ? 1. : .8; c *= .75 + .25 * smoothstep(0., .5, q.y); }
  else if (p == 21) { float a = texture2D(uAtlas, q).r; if (a < .5) discard; kE += c * uNight * .8; }
  else if (p == 22) { vec2 w = vWp.xz; float k = h21(floor(w * 14.)); c *= .55 + .45 * texture2D(uNoise, w * 2.3).b + .35 * mix(.5, k, 1. - smoothstep(.02, .1, fw.x)); ground = 1.; }
  else if (p == 25) { vec2 w = vec2(q.x + q.y, q.x - q.y) / .085, f = abs(fract(w) - .5); if (fw.x < .03) { if (max(f.x, f.y) < .40) discard; } else if (h21(gl_FragCoord.xy) > .22) discard; }
  float sn = smoothstep(.2, .55, uSnow * smoothstep(.35, .8, up) + (nC.g - .5) * .2) * (p == 21 || p == 18 ? 0. : 1.); c = mix(c, vec3(.84, .88, .94), sn); kR = mix(kR, .9, sn); kM *= 1. - sn;
  if (uConf > 0.) { c = confTint(c, vPm.w * 255.); kE *= 1. - uConf; }
  diffuseColor.rgb = max(c, vec3(0.));
}`;
const VP = 'attribute vec4 aP, aC; attribute vec2 aG; varying vec2 vQ, vGr; varying vec4 vPm; varying vec3 vWp, vWn, vCl;';
const VM = 'vQ = uv; vPm = aP; vGr = aG; vCl = aC.rgb; vWp = position; vWn = normal;';

// ---------------------------------------------------------------- lettering: one texture for all signs
const atlas = { cv: null, x: 4, y: 4, map: new Map(), tex: { value: null } }, ROW = 72;
function atlasInit() { const c = atlas.cv = document.createElement('canvas'); c.width = 2048; c.height = 1024; atlas.cx = c.getContext('2d'); atlas.cx.fillStyle = '#000'; atlas.cx.fillRect(0, 0, 2048, 1024); const t = atlas.tex.value = new THREE.CanvasTexture(c); t.anisotropy = 8; t.flipY = true; }
function glyphs(s, font = 'bold') {
  if (!atlas.cv) atlasInit(); const k = s + '|' + font; if (atlas.map.has(k)) return atlas.map.get(k);
  const c = atlas.cx; c.font = `${font} ${ROW - 18}px Arial, Helvetica, sans-serif`; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; const w = Math.ceil(c.measureText(s).width) + 6;
  if (atlas.x + w > 2044) { atlas.x = 4; atlas.y += ROW; } c.fillText(s, atlas.x + 3, atlas.y + ROW - 20);
  const o = { u0: atlas.x / 2048, u1: (atlas.x + w) / 2048, v0: 1 - (atlas.y + ROW - 4) / 1024, v1: 1 - (atlas.y + 2) / 1024, w, h: ROW - 6 }; atlas.x += w + 6; atlas.map.set(k, o); atlas.tex.value.needsUpdate = true; return o;
}

let mats = null;
function materials() {
  if (mats) return mats; const parts = { vPars: VP, vMain: VM, fPars: GLSL_NOISE + FRAG, fColor: COLOR, fRough: 'roughnessFactor = kR;', fNormal: 'metalnessFactor = kM;', fEmissive: 'totalEmissiveRadiance += kE;' };
  const solid = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0 }), parts, { uAtlas: atlas.tex }, 'place-solid');
  const clear = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.34, depthWrite: false }), { ...parts, fRough: 'roughnessFactor = kR; diffuseColor.a = mix(.34, 1., step(.3, kR));' }, { uAtlas: atlas.tex }, 'place-clear');
  // ground covers sit just above the terrain and must win over it from far away too
  const cover = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }), parts, { uAtlas: atlas.tex }, 'place-solid');
  return mats = { core: solid, fine: solid, clear, cover };
}

// ---------------------------------------------------------------- growing vertex store
class Store {
  constructor() { this.n = 0; this.i = 0; this.cap(1024, 2048); }
  cap(v, i) { const g = (k, T, s, n) => { const a = new T(n * s); if (this[k]) a.set(this[k]); this[k] = a; }; if (v) { g('pos', Float32Array, 3, v); g('nor', Int8Array, 4, v); g('col', Uint8Array, 4, v); g('uv', Float32Array, 2, v); g('ap', Uint8Array, 4, v); g('ag', Float32Array, 2, v); this.vc = v; } if (i) { g('idx', Uint32Array, 1, i); this.ic = i; } }
  geometry(compact) {
    const g = new THREE.BufferGeometry(), n = this.n, A = THREE.BufferAttribute; g.setAttribute('position', new A(this.pos.slice(0, n * 3), 3)); g.setAttribute('normal', new A(this.nor.slice(0, n * 4), 4, true)); g.setAttribute('aC', new A(this.col.slice(0, n * 4), 4, true)); g.setAttribute('uv', new A(this.uv.slice(0, n * 2), 2)); g.setAttribute('aP', new A(this.ap.slice(0, n * 4), 4, true)); g.setAttribute('aG', new A(this.ag.slice(0, n * 2), 2));
    g.setIndex(new A(this.idx.slice(0, this.i), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const CONF = { d: 0, i: 1, m: 2 };
export const bearing = (b) => { const t = b * Math.PI / 180; return [Math.sin(t), -Math.cos(t)]; };
// local (x along the bearing, z to its right) to world
export const toWorld = (at, x, z) => { const [ux, uz] = bearing(at[2]); return [at[0] + x * ux - z * uz, at[1] + x * uz + z * ux]; };
export const maskOf = (from, to) => YEARS.reduce((m, y, i) => ((from ?? -1e9) <= y && y < (to ?? 1e9) ? m | (1 << i) : m), 0);
export const rng = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

const v3 = (x, y, z) => new THREE.Vector3(x, y, z), UP = v3(0, 1, 0), tmp = v3(), tN = v3(), hidden = new THREE.MeshBasicMaterial({ visible: false });

export class Kit {
  constructor(G, name) { this.G = G; this.group = new THREE.Group(); this.group.name = name; this.buckets = new Map(); this.proxies = []; this.footprints = []; this.m = new THREE.Matrix4(); this.stack = []; this.layer = 'core'; this.conf = 0; this.mask = 255; this.area = 'a'; this.fineDist = 170; }
  gy(x, z) { return this.G.world.groundY(x, z); }
  // Start a structure. def: {id, name, from, to, c, title, text, src, at: [x, z, bearing], size: [w, h, d], pct, pick}
  // The base height is a percentile of the ground under it, so it neither floats nor drowns.
  struct(def, fn) {
    const mask = maskOf(def.from, def.to); this.mask = mask; this.conf = CONF[def.c] ?? 1; this.def = def; if (def.area) this.area = def.area; this.at = def.at || [0, 0, 90]; this.y = 0;
    if (def.at) { const [w, , d] = def.size, ys = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const q = toWorld(def.at, i * w / 4, j * d / 4); ys.push(this.gy(q[0], q[1])); } ys.sort((a, b) => a - b); this.y = def.y ?? ys[Math.floor((ys.length - 1) * (def.pct ?? 0.5))]; def.y = this.y; this.low = ys[0] - this.y; }
    const old = this.m; this.m = new THREE.Matrix4(); if (def.at) this.m.makeRotationY(this.rotY(def.at[2])).setPosition(def.at[0], this.y, def.at[1]);
    if (mask) fn(this, def); this.m = old;
    if (def.at && mask && def.pick !== false) this.proxy(def, def.at, this.y, def.size);
    if (def.solid && this.G.world.addCollider) for (const r of def.solid === true ? [[-def.size[0] / 2, def.size[0] / 2, -def.size[2] / 2, def.size[2] / 2]] : def.solid) this.G.world.addCollider({ q: [toWorld(def.at, r[0], r[2]), toWorld(def.at, r[1], r[2]), toWorld(def.at, r[1], r[3]), toWorld(def.at, r[0], r[3])].flat(), from: def.from, to: def.to, y0: this.y + (r[4] ?? -5), y1: this.y + (r[5] ?? def.size[1]) });
    return def;
  }
  rotY(b) { const [ux, uz] = bearing(b); return Math.atan2(-uz, ux); }
  // an unseen box that carries the info card
  proxy(def, at, y, size, dx = 0, dz = 0) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1] + 2, size[2]), hidden), q = toWorld(at, dx, dz); g.position.set(q[0], y + size[1] / 2 - 1, q[1]); g.rotation.y = this.rotY(at[2]); g.name = def.id; g.userData = { id: def.id, name: def.name, from: def.from ?? null, to: def.to ?? null, c: def.c, title: def.title || def.name, text: def.text, src: def.src || [] }; g.castShadow = g.receiveShadow = false; g.updateMatrixWorld(); g.matrixAutoUpdate = false; this.proxies.push({ g, from: def.from ?? -1e9, to: def.to ?? 1e9 });
  }
  clear(at, w, d, from = null, to = null, pad = 2) { const a = w / 2 + pad, b = d / 2 + pad; this.footprints.push({ poly: [toWorld(at, -a, -b), toWorld(at, a, -b), toWorld(at, a, b), toWorld(at, -a, b)].flat().map((v) => Math.round(v * 10) / 10), from, to }); }
  on(x, y, z, ry, fn) { const old = this.m; this.m = old.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); fn(this); this.m = old; return this; }
  mtx(M4, fn) { const old = this.m; this.m = old.clone().multiply(M4); fn(this); this.m = old; return this; }
  fine(fn) { const o = this.layer; this.layer = 'fine'; fn(this); this.layer = o; return this; }
  world(fn) { const o = this.m; this.m = new THREE.Matrix4(); fn(this); this.m = o; return this; }
  store(m) { const l = m.clear ? 'clear' : m.cover ? 'cover' : this.layer, k = this.area + '|' + this.mask + '|' + l; let s = this.buckets.get(k); if (!s) this.buckets.set(k, s = Object.assign(new Store(), { area: this.area, mask: this.mask, layer: l })); return s; }
  // points: local positions; uvs: flat; idx: triangles; nor: optional smooth normals
  put(m, pts, uvs, idx, nor) {
    const s = this.store(m), n = pts.length; while (s.n + n > s.vc) s.cap(s.vc * 2, 0); while (s.i + idx.length > s.ic) s.cap(0, s.ic * 2);
    const e = this.m.elements, b = s.n, r = m.c >> 16 & 255, g = m.c >> 8 & 255, bl = m.c & 255; let N = null; if (!nor) { const a = pts[idx[0]], c = pts[idx[1]], d = pts[idx[2]]; N = tN.set((c[1] - a[1]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[1] - a[1]), (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]), (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0])); N.transformDirection(this.m); }
    for (let i = 0; i < n; i++) {
      const p = pts[i], k = b + i; s.pos[k * 3] = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12]; s.pos[k * 3 + 1] = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]; s.pos[k * 3 + 2] = e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14];
      const q = nor ? tmp.set(...nor[i]).transformDirection(this.m) : N; s.nor[k * 4] = q.x * 127; s.nor[k * 4 + 1] = q.y * 127; s.nor[k * 4 + 2] = q.z * 127;
      s.col[k * 4] = r; s.col[k * 4 + 1] = g; s.col[k * 4 + 2] = bl; s.uv[k * 2] = uvs[i * 2]; s.uv[k * 2 + 1] = uvs[i * 2 + 1]; s.ap[k * 4] = m.p; s.ap[k * 4 + 1] = m.r * 255; s.ap[k * 4 + 2] = m.m * 255; s.ap[k * 4 + 3] = this.conf; s.ag[k * 2] = m.g[0]; s.ag[k * 2 + 1] = m.g[1];
    }
    for (let i = 0; i < idx.length; i++) s.idx[s.i + i] = b + idx[i]; s.n += n; s.i += idx.length; return this;
  }
  // four corners in order. uv in meters: u along a to b, v along a to d
  quad(m, a, b, c, d, u0 = 0, v0 = 0, uw, vh) { const L = uw ?? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), H = vh ?? Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), L2 = uw ?? Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]), o = (L - L2) / 2; return this.put(m, [a, b, c, d], [u0, v0, u0 + L, v0, u0 + L - o, v0 + H, u0 + o, v0 + H], [0, 1, 2, 0, 2, 3]); }
  tri(m, a, b, c) { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), H = c[1] - a[1]; return this.put(m, [a, b, c], [0, 0, L, 0, L / 2, H], [0, 1, 2]); }
  // faces: n s e w t b. o.no lists the ones to leave out. o.top gives the top its own material
  box(m, x0, x1, y0, y1, z0, z1, o = {}) {
    const no = o.no ?? 'b', T = o.top || m, h = (k) => !no.includes(k);
    if (h('s')) this.quad(m, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], x0, y0); if (h('n')) this.quad(m, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], -x1, y0);
    if (h('e')) this.quad(m, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], -z1, y0); if (h('w')) this.quad(m, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], z0, y0);
    if (h('t')) this.quad(T, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], x0, -z1); if (h('b')) this.quad(m, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], x0, z0); return this;
  }
  // a bar from p to q, w across and h high
  beam(m, p, q, w, h = w, ends = true) {
    const d = v3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), L = d.length(); d.normalize(); const s = Math.abs(d.y) > 0.99 ? v3(1, 0, 0) : v3().crossVectors(UP, d).normalize(), u = v3().crossVectors(d, s), M4 = new THREE.Matrix4().makeBasis(d, u, s.negate()).setPosition(...p); if (M4.determinant() < 0) M4.makeBasis(d, u, s.negate()).setPosition(...p);
    return this.mtx(M4, () => this.box(m, 0, L, -h / 2, h / 2, -w / 2, w / 2, { no: ends ? '' : 'ew' }));
  }
  cyl(m, x, y0, y1, z, r0, r1 = r0, n = 12, o = {}) {
    const pts = [], uv = [], nor = [], idx = [], a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, sl = (r0 - r1) / (y1 - y0 || 1);
    for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n, c = Math.cos(t), s = Math.sin(t); pts.push([x + c * r0 * (o.ex ?? 1), y0, z + s * r0], [x + c * r1 * (o.ex ?? 1), y1, z + s * r1]); nor.push([c, sl, s], [c, sl, s]); uv.push(t * r0, y0, t * r0, y1); if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
    this.put(m, pts, uv, idx, nor); if (o.top !== false && r1 > 0.001) this.fan(o.top || m, pts.filter((_, i) => i % 2).slice(0, n)); if (o.bottom) this.fan(m, pts.filter((_, i) => i % 2 === 0).slice(0, n)); return this;
  }
  fan(m, pts) { const uv = [], idx = []; pts.forEach((p, i) => { uv.push(p[0], p[2]); if (i > 1) idx.push(0, i, i - 1); }); return this.put(m, pts, uv, idx, pts.map(() => [0, 1, 0])); }
  // outline [[x, z] ...] raised from y0 to y1; walls listed in skip are left out
  prism(m, pts, y0, y1, top = m, o = {}) {
    const n = pts.length; for (let i = 0; i < n; i++) { if (o.skip?.includes(i)) continue; const a = pts[i], b = pts[(i + 1) % n]; this.quad((o.mats && o.mats[i]) || m, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], 0, y0); }
    if (top) { const V = pts.map((p) => new THREE.Vector2(p[0], p[1])), f = THREE.ShapeUtils.triangulateShape(V, []); for (const y of o.under ? [y1, y0] : [y1]) this.put(top, pts.map((p) => [p[0], y, p[1]]), pts.flat(), f.flat(), pts.map(() => [0, y === y1 ? 1 : -1, 0])); } return this;
  }
  // roof with its ridge along x (axis 'x') or z. eave height y, rise, overhang. wall fills the gable ends
  gable(m, x0, x1, z0, z1, y, rise, ov = 0.35, axis = 'x', wall) {
    if (axis === 'z') { const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; return this.on(cx, 0, cz, Math.PI / 2, () => this.gable(m, -d / 2, d / 2, -w / 2, w / 2, y, rise, ov, 'x', wall)); }
    const c = (z0 + z1) / 2, k = rise / (c - z0), a = x0 - ov, b = x1 + ov, ye = y - ov * k, t = 0.14;
    for (const s of [1, -1]) { const e = c + s * (c - z0 + ov), [l, r] = s > 0 ? [a, b] : [b, a]; /* both slopes wound so their normals point up: snow needs that */ this.quad(m, [l, ye + t, e], [r, ye + t, e], [r, y + rise + t, c], [l, y + rise + t, c]); this.quad(M.darkWood, [a, ye, e], [b, ye, e], [b, ye + t, e], [a, ye + t, e]); for (const x of [a, b]) this.quad(wall && wall.trim || M.darkWood, [x, ye, e], [x, y + rise, c], [x, y + rise + t, c], [x, ye + t, e]); }
    if (wall) for (const x of [x0, x1]) this.put(wall, [[x, y, z0], [x, y, z1], [x, y + rise, c]], [z0, y, z1, y, c, y + rise], [0, 1, 2]); return this;
  }
  hip(m, x0, x1, z0, z1, y, rise, ov = 0.5, flat = 0) { // flat: share of the slope cut off at the top (mansard, deck roof)
    const a = x0 - ov, b = x1 + ov, c = z0 - ov, d = z1 + ov, h = Math.min(b - a, d - c) / 2 * (1 - flat), Y = y + rise; const A = [a, y, c], B = [b, y, c], C = [b, y, d], D = [a, y, d], E = [a + h, Y, c + h], F = [b - h, Y, c + h], H = [b - h, Y, d - h], I = [a + h, Y, d - h];
    this.quad(m, D, C, H, I); this.quad(m, B, A, E, F); this.quad(m, C, B, F, H); this.quad(m, A, D, I, E); if (flat) this.quad(o5(m), I, H, F, E); this.quad(M.whitePaint, A, B, C, D); return this;
  }
  // The next calls work in a wall's own frame: x along the wall, y up, +z out of the wall
  window(x, y, w, h, o = {}) {
    const t = o.trim ?? M.whitePaint, k = o.case ?? 0.11, [nx, ny] = o.panes || [2, 4], g = o.glass || M.oldGlass, gl = { ...g, g: [w / nx, h / ny] }, X = x - w / 2; if (k) this.quad(t, [X - k, y - k, 0.03], [X + w + k, y - k, 0.03], [X + w + k, y + h + k * 1.3, 0.03], [X - k, y + h + k * 1.3, 0.03]);
    if (o.arch) { this.archFill(gl, x, y, w, h, 0.05); } else this.quad(gl, [X, y, 0.05], [X + w, y, 0.05], [X + w, y + h, 0.05], [X, y + h, 0.05]);
    this.fine(() => { this.box(o.sill || t, X - k - 0.04, X + w + k + 0.04, y - k, y - k + 0.09, 0, 0.16, { no: 'n' }); if (k) { this.box(t, X - k, X, y, y + h, 0, 0.1, { no: 'ntb' }); this.box(t, X + w, X + w + k, y, y + h, 0, 0.1, { no: 'ntb' }); if (!o.arch) this.box(t, X - k, X + w + k, y + h, y + h + k * 1.3, 0, 0.12, { no: 'n' }); } });
    if (o.shut) for (const s of [-1, 1]) this.box(o.shut, x + s * (w * 0.75 + k) - w / 4, x + s * (w * 0.75 + k) + w / 4, y - 0.02, y + h + 0.02, 0, 0.07, { no: 'n' }); return this;
  }
  archFill(m, x, y, w, h, z) { const r = w / 2, n = 8, pts = [[x - r, y, z], [x + r, y, z]]; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; pts.push([x + Math.cos(a) * r, y + h - r + Math.sin(a) * r, z]); } const uv = pts.flatMap((p) => [p[0] - x + r, p[1] - y]), idx = []; for (let i = 1; i < pts.length - 1; i++) idx.push(0, i, i + 1); return this.put(m, pts, uv, idx); }
  door(x, w, h, o = {}) { const m = o.mat || M.darkWood; this.quad(o.trim || M.whitePaint, [x - w / 2 - 0.14, 0, 0.03], [x + w / 2 + 0.14, 0, 0.03], [x + w / 2 + 0.14, h + 0.18, 0.03], [x - w / 2 - 0.14, h + 0.18, 0.03]); this.box(m, x - w / 2, x + w / 2, 0, h, 0, 0.07, { no: 'n' }); return this; }
  text(s, x, y, h, color, z = 0.06, align = 0, font) { const g = glyphs(s, font), W = h * g.w / g.h * 1.35, H = h * 1.35, X = x - W * (align + 1) / 2, m = mat(color, P.TEXT, 0.5), Y = y - H * 0.2; this.textW = W; const f = (zz) => this.put(m, [[X, Y, zz], [X + W, Y, zz], [X + W, Y + H, zz], [X, Y + H, zz]], [g.u0, g.v0, g.u1, g.v0, g.u1, g.v1, g.u0, g.v1], [0, 1, 2, 0, 2, 3]); f(z); this.fine(() => { f(z - 0.02); f(z - 0.04); }); return this; }

  // ---- things that follow the ground. World coordinates [[x, z] ...]
  along(pts, step, fn) { for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)); for (let k = 0; k < n; k++) fn(lerp2(a, b, k / n), lerp2(a, b, (k + 1) / n), L / n, k === n - 1 && i + 2 === pts.length, k); } }
  fence(pts, o = {}) {
    const rails = o.rails ?? 4, H = o.h ?? 1.5, m = o.mat || M.wood, post = o.post ?? 2.5; this.world(() => {
      if (o.picket || o.chain) { this.along(pts, 5, (a, b, L, _, k) => { const ya = this.gy(...a), yb = this.gy(...b); this.quad({ ...(o.chain ? M.chain : o.mat || M.whitewash), g: [1, H] }, [a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], yb + H, b[1]], [a[0], ya + H, a[1]], k * L, 0, L, H); if (o.chain) this.beam(M.steel, [a[0], ya + H, a[1]], [b[0], yb + H, b[1]], 0.05, 0.05, false); }); if (o.chain) this.fine(() => this.along(pts, 3, (a) => this.box(M.steel, a[0] - 0.03, a[0] + 0.03, this.gy(...a) - 0.3, this.gy(...a) + H, a[1] - 0.03, a[1] + 0.03))); return; }
      this.along(pts, post * 4, (a, b) => { const ya = this.gy(...a), yb = this.gy(...b); for (let r = 0; r < rails; r++) { const y = 0.28 + (H - 0.36) * r / (rails - 1); this.beam(m, [a[0], ya + y, a[1]], [b[0], yb + y, b[1]], 0.045, 0.16, false); } });
      this.along(pts, post, (a, b, L, last) => { for (const q of last ? [a, b] : [a]) { const y = this.gy(...q); this.box(m, q[0] - 0.08, q[0] + 0.08, y - 0.4, y + H + 0.08, q[1] - 0.08, q[1] + 0.08); } });
    }); return this;
  }
  rect(at, x0, x1, z0, z1, close = true) { const p = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((q) => toWorld(at, q[0], q[1])); return close ? [...p, p[0]] : p; }
  // ground cover cut to a polygon and laid on the terrain
  drape(m, poly, lift = 0.05, cell = 5) {
    const c = { ...m, cover: true }; let ar = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; ar += a[0] * b[1] - b[0] * a[1]; } if (ar < 0) poly = poly.slice().reverse(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    this.world(() => { for (let x = Math.floor(x0 / cell) * cell; x < x1; x += cell) for (let z = Math.floor(z0 / cell) * cell; z < z1; z += cell) { let q = poly; q = clip(q, 0, x, 1); q = clip(q, 0, x + cell, -1); q = clip(q, 1, z, 1); q = clip(q, 1, z + cell, -1); if (q.length < 3) continue; const y = q.map((p) => this.gy(p[0], p[1]) + lift), idx = []; for (let i = 1; i < q.length - 1; i++) idx.push(0, i + 1, i); this.put(c, q.map((p, i) => [p[0], y[i], p[1]]), q.flatMap((p) => p), idx, q.map((p) => { const e = 1.5; return [this.gy(p[0] - e, p[1]) - this.gy(p[0] + e, p[1]), 2 * e, this.gy(p[0], p[1] - e) - this.gy(p[0], p[1] + e)]; })); } }); return this;
  }
  tree(x, z, h = 7, o = {}) {
    const y = o.y ?? this.gy(x, z), r = rng(Math.abs(Math.round(x * 13 + z * 7)) + 1), m = o.mat || M.leaf; this.world(() => {
      if (o.pine) { this.cyl(M.trunk, x, y, y + h * 0.3, z, 0.16, 0.12, 6); for (let i = 0; i < 4; i++) { const t = i / 4; this.cyl(M.pine, x, y + h * (0.14 + t * 0.62), y + h * (0.46 + t * 0.62), z, h * 0.24 * (1 - t * 0.72), 0.02, 9, { top: false }); } return; }
      this.cyl(M.trunk, x, y - 0.2, y + h * 0.55, z, h * 0.022 + 0.04, h * 0.012 + 0.03, 7, { top: false }); const n = (o.n ?? 4) + 3; for (let i = 0; i < n; i++) { const a = i / n * 6.28 * 2.4 + r(), d = i ? h * (0.13 + r() * 0.08) : 0, s = h * (0.13 + r() * 0.08); this.blob(m, x + Math.cos(a) * d, y + h * (0.5 + (i ? 0.4 * i / n : 0.32)), z + Math.sin(a) * d, s, s * 0.8, s, 8, 5); this.fine(() => this.beam(M.trunk, [x, y + h * 0.36, z], [x + Math.cos(a) * d, y + h * (0.5 + 0.35 * i / n), z + Math.sin(a) * d], 0.07, 0.07, false)); }
    }); return this;
  }
  blob(m, x, y, z, rx, ry, rz, n = 9, k = 6) { const pts = [], uv = [], nor = [], idx = []; for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) { const t = Math.PI * j / k, a = i / n * Math.PI * 2, w = 1 + 0.16 * Math.sin(a % 6.283 * 3 + j * 2.1 + x), d = [Math.sin(t) * Math.cos(a) * w, Math.cos(t), Math.sin(t) * Math.sin(a) * w]; pts.push([x + d[0] * rx, y + d[1] * ry, z + d[2] * rz]); nor.push(d); uv.push(i / n * rx * 6, j / k * ry * 3); if (j && i) { const c = j * (n + 1) + i, e = c - n - 1; idx.push(e - 1, e, c, e - 1, c, c - 1); } } return this.put(m, pts, uv, idx, nor); }
  track(pts, o = {}) { // rails, ties and stone bed
    const w = 1.435 / 2; this.world(() => { this.along(pts, 4, (a, b, L) => { const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ya = this.gy(...a) + (o.lift ?? 0.22), yb = this.gy(...b) + (o.lift ?? 0.22), S = (q, s, y) => [q[0] - dz * s, y, q[1] + dx * s]; if (!o.bare) { this.quad(M.ballast, S(a, -1.7, ya), S(b, -1.7, yb), S(b, 1.7, yb), S(a, 1.7, ya)); for (const s of [-1, 1]) this.quad(M.ballast, S(a, s * 1.7, ya), S(b, s * 1.7, yb), S(b, s * 2.3, yb - 0.3), S(a, s * 2.3, ya - 0.3)); } for (const s of [-w, w]) this.beam(M.rail, S(a, s, ya + 0.17), S(b, s, yb + 0.17), 0.07, 0.15, false); });
      this.fine(() => this.along(pts, 0.75, (a, b, L) => { const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, y = this.gy(...a) + (o.lift ?? 0.22) + 0.03; this.beam(M.tie, [a[0] + dz * 1.25, y, a[1] - dx * 1.25], [a[0] - dz * 1.25, y, a[1] + dx * 1.25], 0.22, 0.12); })); }); return this;
  }
  bench(x, z, ry, y = 0) { return this.fine(() => this.on(x, y, z, ry, () => { for (let i = 0; i < 3; i++) this.box(M.newWood, -0.9, 0.9, 0.42, 0.46, -0.24 + i * 0.16, -0.12 + i * 0.16, { no: '' }); for (let i = 0; i < 2; i++) this.box(M.newWood, -0.9, 0.9, 0.58 + i * 0.16, 0.7 + i * 0.16, -0.3, -0.26, { no: '' }); for (const s of [-0.75, 0.75]) { this.box(M.iron, s - 0.03, s + 0.03, 0, 0.42, -0.24, 0.22); this.box(M.iron, s - 0.03, s + 0.03, 0.42, 0.86, -0.34, -0.3); } })); }
  lamp(x, z, h = 6.5, y = 0) { this.cyl(M.black, x, y, y + h, z, 0.09, 0.06, 6); this.fine(() => { this.cyl(M.black, x, y, y + 0.7, z, 0.18, 0.12, 8); }); this.beam(M.black, [x, y + h, z], [x + 1.1, y + h + 0.15, z], 0.07); this.box(tint(M.white, 0xf4ecd4), x + 0.8, x + 1.3, y + h - 0.12, y + h + 0.05, z - 0.14, z + 0.14, { no: '' }); return this; }
  bollards(list, y = 0) { return this.fine(() => list.forEach((p) => { this.cyl(M.black, p[0], y, y + 0.95, p[1], 0.09, 0.09, 8); this.cyl(M.silver, p[0], y + 0.8, y + 0.86, p[1], 0.095, 0.095, 8, { top: false }); })); }

  // ---------------------------------------------------------------- finish
  finish() {
    const mt = materials(); this.meshes = []; for (const s of this.buckets.values()) { if (!s.i) continue; const g = new THREE.Mesh(s.geometry(), mt[s.layer]); g.name = `${this.group.name} ${s.area} ${s.layer} ${s.mask}`; g.castShadow = s.layer === 'core' || s.layer === 'fine'; g.receiveShadow = true; g.renderOrder = s.layer === 'clear' ? 2 : 0; g.raycast = () => {}; g.matrixAutoUpdate = false; g.userData.tris = s.i / 3; this.group.add(g); this.meshes.push({ g, mask: s.mask, layer: s.layer }); }
    this.buckets.clear(); this.crowds = []; const c = v3(); this.tick = () => { const cam = this.G.camera; if (!cam) return; for (const o of this.meshes) if (o.layer === 'fine') { const s = o.g.geometry.boundingBox; o.g.visible = o.live && s.distanceToPoint(c.copy(cam.position)) < this.fineDist; } }; this.G.hooks?.frame?.push(Object.defineProperty(() => this.tick(), 'name', { value: this.group.name + ' detail' })); return this;
  }
  setYear(y) { this.year = y; const b = 1 << eraIndex(y); for (const o of this.meshes) { o.live = !!(o.mask & b); o.g.visible = o.live; } for (const p of this.proxies) { const on = p.from <= y && y < p.to; if (on && !p.g.parent) this.group.add(p.g); else if (!on && p.g.parent) this.group.remove(p.g); } this.tick(); }
  stats() { let d = 0, t = 0; for (const o of this.meshes) if (o.g.visible) { d++; t += o.g.userData.tris; } return { draws: d, tris: t }; }
}
const o5 = (m) => ({ ...m, p: P.TAR });
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function clip(q, k, v, s) { const out = []; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], A = (a[k] - v) * s >= 0, B = (b[k] - v) * s >= 0; if (A) out.push(a); if (A !== B) { const t = (v - a[k]) / (b[k] - a[k]); out.push(lerp2(a, b, t)); } } return out; }

// ---------------------------------------------------------------- animals and people
// One low-poly body per kind, drawn as instances. Legs and head move in the vertex shader.
class Body {
  constructor() { this.p = []; this.n = []; this.c = []; this.l = []; this.i = []; }
  // rings along a path: [[x, y, z, ry, rz] ...], section across x. leg: [pivot x, pivot y, phase, weight]
  loft(rings, col, seg = 7, leg = [0, 0, 0, 0], dir = 'x', cap = true) {
    const b = this.p.length / 3, k = new THREE.Color(col); rings.forEach((r) => { for (let j = 0; j < seg; j++) { const a = j / seg * 6.2832, c = Math.cos(a), s = Math.sin(a); if (dir === 'x') { this.p.push(r[0], r[1] + c * r[3], r[2] + s * r[4]); this.n.push(0, c, s); } else { this.p.push(r[0] + c * r[3], r[1], r[2] + s * r[4]); this.n.push(c, 0.15, s); } this.c.push(k.r, k.g, k.b); this.l.push(...leg); } });
    for (let a = 0; a + 1 < rings.length; a++) for (let j = 0; j < seg; j++) { const u = b + a * seg + j, v = b + a * seg + (j + 1) % seg; this.i.push(u, v, u + seg, v, v + seg, u + seg); }
    if (cap) for (const a of [0, rings.length - 1]) for (let j = 1; j + 1 < seg; j++) this.i.push(b + a * seg, b + a * seg + j, b + a * seg + j + 1); return this;
  }
}
const COAT = '#fefefe'; // replaced by the coat color of each instance
function cowBody() {
  const b = new Body(); b.loft([[-1.0, 1.02, 0, 0.12, 0.12], [-0.93, 1.0, 0, 0.3, 0.24], [-0.6, 0.98, 0, 0.37, 0.31], [-0.1, 0.94, 0, 0.4, 0.36], [0.35, 0.96, 0, 0.4, 0.33], [0.68, 1.02, 0, 0.34, 0.25], [0.85, 1.12, 0, 0.24, 0.17]], COAT, 9);
  b.loft([[0.7, 1.12, 0, 0.27, 0.16], [0.95, 1.26, 0, 0.2, 0.12], [1.12, 1.33, 0, 0.16, 0.12]], COAT, 7, [0.7, 1.1, 0, 2]); b.loft([[1.05, 1.36, 0, 0.14, 0.12], [1.2, 1.33, 0, 0.15, 0.12], [1.42, 1.18, 0, 0.09, 0.08], [1.52, 1.12, 0, 0.08, 0.085]], COAT, 7, [0.7, 1.1, 0, 2]); b.loft([[1.5, 1.12, 0, 0.07, 0.08], [1.55, 1.1, 0, 0.05, 0.06]], '#3a2c28', 6, [0.7, 1.1, 0, 2]);
  for (const s of [-1, 1]) { b.loft([[1.1, 1.45, s * 0.1, 0.03, 0.03], [1.12, 1.52, s * 0.22, 0.022, 0.022], [1.17, 1.63, s * 0.24, 0.006, 0.006]], '#cfc6ac', 4, [0.7, 1.1, 0, 2]); b.loft([[1.06, 1.38, s * 0.12, 0.05, 0.02], [1.02, 1.37, s * 0.27, 0.05, 0.02]], COAT, 4, [0.7, 1.1, 0, 2]); }
  for (const [x, z, ph] of [[0.58, 0.19, 0], [0.58, -0.19, 0.5], [-0.72, 0.19, 0.75], [-0.72, -0.19, 0.25]]) { const l = [x, 0.8, ph, 1], bk = x < 0 ? -0.06 : 0; b.loft([[x, 0.95, z, 0.15, 0.1], [x + bk, 0.62, z, 0.09, 0.07], [x + bk, 0.42, z, 0.055, 0.05], [x, 0.1, z, 0.045, 0.045]], COAT, 6, l, 'y'); b.loft([[x, 0.1, z, 0.06, 0.055], [x + 0.02, 0, z, 0.075, 0.065]], '#2a2420', 6, l, 'y'); }
  b.loft([[-1.0, 1.25, 0, 0.03, 0.03], [-1.07, 0.8, 0, 0.02, 0.02], [-1.06, 0.55, 0, 0.045, 0.045], [-1.06, 0.42, 0, 0.01, 0.01]], COAT, 4, [-1, 1.2, 0.3, 0.3], 'y'); return b;
}
function sheepBody() {
  const b = new Body(); b.loft([[-0.52, 0.56, 0, 0.12, 0.1], [-0.42, 0.57, 0, 0.23, 0.2], [-0.1, 0.56, 0, 0.27, 0.25], [0.25, 0.57, 0, 0.26, 0.23], [0.42, 0.63, 0, 0.18, 0.15], [0.52, 0.72, 0, 0.12, 0.1]], COAT, 8); const h = [0.4, 0.62, 0, 2];
  b.loft([[0.44, 0.74, 0, 0.12, 0.1], [0.56, 0.8, 0, 0.1, 0.085]], COAT, 6, h); b.loft([[0.54, 0.81, 0, 0.085, 0.07], [0.68, 0.74, 0, 0.06, 0.05], [0.76, 0.69, 0, 0.035, 0.035]], '#d8cbb4', 6, h); for (const s of [-1, 1]) b.loft([[0.54, 0.84, s * 0.06, 0.03, 0.012], [0.52, 0.82, s * 0.17, 0.02, 0.01]], '#c9b8a0', 4, h);
  for (const [x, z, ph] of [[0.28, 0.11, 0], [0.28, -0.11, 0.5], [-0.34, 0.11, 0.75], [-0.34, -0.11, 0.25]]) b.loft([[x, 0.45, z, 0.06, 0.05], [x, 0.22, z, 0.03, 0.03], [x, 0, z, 0.032, 0.03]], '#6b5f52', 5, [x, 0.42, ph, 1], 'y'); return b;
}
function manBody() { // facing +x. leg weight 3 = tall hat, 4 = round hat: each instance shows one
  const b = new Body(), dk = '#2c2824'; b.loft([[0, 1.48, 0, 0.1, 0.16], [0, 1.42, 0, 0.13, 0.22], [0, 1.1, 0, 0.13, 0.19], [0, 0.86, 0, 0.15, 0.2], [0, 0.72, 0, 0.17, 0.21]], COAT, 8, [0, 0, 0, 0], 'y'); b.loft([[0, 1.5, 0, 0.055, 0.055], [0.01, 1.56, 0, 0.09, 0.075], [0.01, 1.68, 0, 0.1, 0.08], [0, 1.77, 0, 0.06, 0.05]], '#b98a6c', 7, [0, 0, 0, 0], 'y');
  for (const s of [-1, 1]) { b.loft([[0, 0.85, s * 0.09, 0.09, 0.085], [0.01, 0.45, s * 0.09, 0.065, 0.06], [0, 0.08, s * 0.09, 0.05, 0.05]], '#4a443c', 6, [0, 0.85, s > 0 ? 0 : 0.5, 1], 'y'); b.loft([[0.03, 0.09, s * 0.09, 0.09, 0.05], [0.06, 0, s * 0.09, 0.13, 0.055]], dk, 6, [0, 0.85, s > 0 ? 0 : 0.5, 1], 'y'); b.loft([[0, 1.42, s * 0.24, 0.06, 0.055], [0.02, 1.12, s * 0.27, 0.05, 0.045], [0.08, 0.86, s * 0.26, 0.04, 0.04]], COAT, 5, [0, 1.4, s > 0 ? 0.5 : 0, 0.6], 'y'); }
  b.loft([[0.08, 0.86, 0.26, 0.035, 0.035], [0.1, 0.78, 0.26, 0.04, 0.03]], '#b98a6c', 5, [0, 1.4, 0.5, 0.6], 'y'); b.loft([[0.14, 1.0, 0.27, 0.014, 0.014], [0.3, 0, 0.29, 0.012, 0.012]], '#7a5a38', 4, [0, 1.4, 0.5, 0.25], 'y');
  b.loft([[0, 1.72, 0, 0.17, 0.15], [0, 1.735, 0, 0.17, 0.15], [0, 1.74, 0, 0.1, 0.09], [0, 1.93, 0, 0.105, 0.095]], dk, 8, [0, 0, 0, 3], 'y'); b.loft([[0.02, 1.72, 0, 0.15, 0.12], [0.02, 1.735, 0, 0.14, 0.11], [0, 1.76, 0, 0.1, 0.09], [0, 1.83, 0, 0.06, 0.055]], '#4a4036', 8, [0, 0, 0, 4], 'y'); return b;
}
const AV = `attribute vec4 aL, iA; attribute vec3 iT; attribute vec3 aK; varying vec3 vKc; varying vec3 vLp; varying vec4 vIa;
vec3 limb(vec3 p){ float w = aL.w; if (w > 2.5) { bool tall = iA.w < 0.; return (w < 3.5) == tall ? p : vec3(0., 1.7, 0.); } if (w == 0.) return p; float a = w > 1.5 ? -iA.z * 1.15 + sin(iA.x * 6.2832) * .05 * iA.y : sin((iA.x + aL.z) * 6.2832) * .5 * iA.y * w; vec2 d = p.xy - aL.xy; float c = cos(a), s = sin(a); d = vec2(c * d.x - s * d.y, s * d.x + c * d.y); return vec3(aL.xy + d, p.z); }`;
export class Crowd {
  constructor(kind, max) {
    const b = kind === 'cow' ? cowBody() : kind === 'sheep' ? sheepBody() : manBody(), g = new THREE.BufferGeometry(), A = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n)); A('position', b.p, 3); A('normal', b.n, 3); A('aK', b.c, 3); A('aL', b.l, 4); g.setIndex(b.i);
    this.iA = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.iT = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.iA.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.iA); g.setAttribute('iT', this.iT); this.tris = b.i.length / 3; this.kind = kind;
    const spots = kind === 'cow' ? 'float pt = texture2D(uNoise, vLp.xy * .33 + abs(vIa.w) * 7.3 + step(0., vLp.z) * .37).r; if (vKc.r > .98) { col = vCoat; if (abs(vIa.w) > .55) col = mix(col, vec3(.72, .69, .62), smoothstep(.5, .54, pt)); col *= .8 + .3 * texture2D(uNoise, vLp.xy * 2.).b; col *= .7 + .3 * smoothstep(.45, .9, vLp.y); }' : kind === 'sheep' ? 'if (vKc.r > .98) { col = vCoat * (.62 + .5 * texture2D(uNoise, vLp.xy * 1.7 + vLp.z).b); }' : 'if (vKc.r > .98) col = vCoat;';
    const m = patch(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), { vPars: AV + 'varying vec3 vCoat;', vMain: 'transformed = limb(transformed); vKc = aK; vLp = position; vIa = iA; vCoat = iT;', fPars: GLSL_NOISE + 'varying vec3 vKc, vLp, vCoat; varying vec4 vIa;', fColor: 'vec3 col = vKc; ' + spots + ' if (uConf > 0.) col = confTint(col, 2.); diffuseColor.rgb = col;' }, {}, 'place-crowd-' + kind);
    const dep = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), { vPars: AV, vMain: 'transformed = limb(transformed);' }, {}, 'place-crowd-depth');
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.customDepthMaterial = dep; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.raycast = () => {}; this.mesh.name = 'crowd ' + kind; this.max = max; this.o = new THREE.Object3D(); this.k = new THREE.Color();
  }
  put(i, a, y) { const o = this.o; o.position.set(a.x, y, a.z); o.rotation.set(0, a.h, 0); o.scale.setScalar(a.s); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); this.iA.setXYZW(i, a.ph, a.amp, a.dn, a.seed); if (a.col !== undefined) { this.k.set(a.col); this.iT.setXYZ(i, this.k.r, this.k.g, this.k.b); } }
  flush(n) { this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true; this.iA.needsUpdate = true; this.iT.needsUpdate = true; }
}
const COWS = { early: [0x5a392b, 0x664233, 0x74523c, 0x44322a, 0x84664e, 0x2c2522, 0x937a5e], late: [0x5a392b, 0x241f1c, 0x1c1a19, 0x74523c, 0x3a2f28, 0x84664e] }, WOOL = [0xb9ae98, 0xc4baa5, 0xa99d86, 0xcfc6b2], COATS = [0x2a2723, 0x3a322b, 0x4a4036, 0x2c3036, 0x5a4c3a, 0x6b5b45];
// Calm animals standing, grazing and strolling in pens, and one herd walking a road.
// pens: [{at, x0, x1, z0, z1, kind, n, from, to}], people: [{x, z, h, from, to, walk}], drives: [{pts, from, to, n, men, speed, width, kind}]
export class Herds {
  constructor(G, group, pens, people, drives, max = { cow: 240, sheep: 200, man: 60 }) {
    this.G = G; this.pens = pens; this.people = people; this.drives = drives; this.max = max; this.set = { cow: new Crowd('cow', max.cow), sheep: new Crowd('sheep', max.sheep), man: new Crowd('man', max.man) }; for (const k in this.set) group.add(this.set[k].mesh); this.list = []; this.cool = 0; this.c = v3(); this.near = 420;
    G.hooks?.frame?.push(Object.defineProperty((dt, t) => this.update(dt, t), 'name', { value: 'cattle' }));
  }
  setYear(y) { this.year = y; const live = (o) => (o.from ?? -1e9) <= y && y < (o.to ?? 1e9), r = rng(y * 7 + 3); this.rnd = r; this.all = []; this.herd = null; const early = y < 1910;
    const mk = (kind) => ({ kind, s: kind === 'cow' ? 0.92 + r() * 0.2 : kind === 'sheep' ? 0.95 + r() * 0.2 : 0.96 + r() * 0.08, seed: kind === 'man' ? (y < 1885 ? -1 : 1) * (0.1 + r()) : 0.01 + r() * (early ? 0.75 : 1), col: kind === 'cow' ? pick(early ? COWS.early : COWS.late, r) : kind === 'sheep' ? pick(WOOL, r) : pick(COATS, r), ph: r(), amp: 0, dn: 0, v: 0, t: r() * 8, h: r() * 6.28 });
    for (const p of this.pens.filter(live)) for (let i = 0; i < p.n; i++) { const a = mk(p.kind), q = toWorld(p.at, p.x0 + r() * (p.x1 - p.x0), p.z0 + r() * (p.z1 - p.z0)); a.x = q[0]; a.z = q[1]; a.pen = p; a.graze = r() < 0.4; this.all.push(a); }
    for (const p of this.people.filter(live)) { const a = mk('man'); a.x = p.x; a.z = p.z; a.h = p.h ?? a.h; a.man = p; this.all.push(a); }
    const d = this.drives.find(live); if (d) { let L = 0; const seg = [0]; for (let i = 1; i < d.pts.length; i++) seg.push(L += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1])); this.herd = { d, L, seg, s: Math.min(L * 0.45, 260), wait: 0 }; for (let i = 0; i < d.n; i++) { const a = mk(d.kind || 'cow'); a.off = -(i / d.n) * d.n * 0.55 - r() * 2; a.lat = (r() - 0.5) * d.width; a.seed2 = r() * 10; this.all.push(a); a.herd = true; } for (let i = 0; i < d.men; i++) { const a = mk('man'); a.herd = true; a.off = i < 2 ? 4 - i * 2 : i < 5 ? -d.n * 0.55 - 3 - i * 0.5 : -(i - 4) / (d.men - 4) * d.n * 0.5; a.lat = i < 5 ? (i % 3 - 1) * d.width * 0.35 : (i % 2 ? 1 : -1) * (d.width * 0.5 + 1.2); a.seed2 = i; this.all.push(a); } }
    this.assign(true); this.update(0.016, 0, true);
  }
  at(s) { const { d, seg } = this.herd; let i = 0; while (i < seg.length - 2 && seg[i + 1] < s) i++; const t = (s - seg[i]) / (seg[i + 1] - seg[i]), a = d.pts[i], b = d.pts[i + 1], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z); return [a[0] + x * t, a[1] + z * t, x / l, z / l]; }
  assign() { const c = this.G.camera ? this.G.camera.position : this.c; this.list = []; const n = { cow: 0, sheep: 0, man: 0 }; const near = this.all.map((a) => [a.herd ? -1 : Math.hypot(a.x - c.x, a.z - c.z), a]).filter((q) => q[0] < this.near); near.sort((a, b) => a[0] - b[0]); for (const [, a] of near) if (n[a.kind] < this.max[a.kind]) { a.i = n[a.kind]++; this.list.push(a); } this.n = n; }
  update(dt, t, force) {
    if (!this.all) return; if ((this.cool -= dt) < 0) { this.cool = 1.5; this.assign(); } const w = this.G.world, r = this.rnd, H = this.herd;
    if (H) { if (H.wait > 0) { H.wait -= dt; if (H.wait <= 0) H.s = 0; } else if ((H.s += dt * (H.d.speed || 0.95)) > H.L + H.d.n * 0.55 + 8) H.wait = 25; }
    this.tickN = ((this.tickN || 0) + 1) % 60; const n = { cow: 0, sheep: 0, man: 0 }; const hs = H && this.G.camera ? (() => { const q = this.at(Math.min(Math.max(H.s, 0), H.L)); return Math.hypot(q[0] - this.G.camera.position.x, q[1] - this.G.camera.position.z) < this.near + 80; })() : true;
    for (const a of this.list) {
      if (a.herd) { if (!hs || H.wait > 0) continue; const s = H.s + a.off + Math.sin(t * 0.13 + a.seed2) * 0.7; if (s < 0 || s > H.L) continue; const q = this.at(s), l = a.lat + Math.sin(t * 0.21 + a.seed2 * 3) * 0.5; a.x = q[0] - q[3] * l; a.z = q[1] + q[2] * l; a.h = Math.atan2(-q[3], q[2]) + Math.sin(t * 0.3 + a.seed2) * 0.12; a.amp = 0.85; a.ph += dt * (a.kind === 'man' ? 0.72 : 0.62); a.dn = 0.15 + 0.1 * Math.sin(t * 0.2 + a.seed2); }
      else if (a.pen) { a.t -= dt; if (a.t < 0) { if (a.v || r() < 0.55) { a.v = 0; a.t = 4 + r() * 12; a.graze = r() < 0.45; } else { const p = a.pen, q = toWorld(p.at, p.x0 + r() * (p.x1 - p.x0), p.z0 + r() * (p.z1 - p.z0)); a.tx = q[0]; a.tz = q[1]; a.v = 0.35 + r() * 0.3; a.t = 12; } }
        if (a.v) { const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz); if (d < 0.6) { a.v = 0; a.t = 5 + r() * 10; } else { const h = Math.atan2(-dz, dx); let e = ((h - a.h + 9.4248) % 6.2832) - 3.1416; a.h += Math.max(-1, Math.min(1, e)) * dt * 0.9; const sp = a.v * Math.max(0, Math.cos(e)); a.x += Math.cos(a.h) * sp * dt; a.z -= Math.sin(a.h) * sp * dt; a.ph += sp * dt * 0.75; } }
        a.amp += ((a.v ? 0.7 : 0) - a.amp) * Math.min(1, dt * 3); a.dn += ((!a.v && a.graze ? 0.95 : 0.05) - a.dn) * Math.min(1, dt * 0.8); }
      else { a.dn = 0; a.amp = 0.06; }
      if (a.y === undefined || a.herd || a.v || a.i % 60 === this.tickN) a.y = w.groundY(a.x, a.z) + (a.man?.lift || 0);
      this.set[a.kind].put(n[a.kind]++, a, a.y);
    }
    for (const k in n) this.set[k].flush(n[k]);
  }
  stats() { let d = 0, t = 0; for (const k in this.set) { const s = this.set[k]; if (s.mesh.visible && s.mesh.count) { d++; t += s.tris * s.mesh.count; } } return { draws: d, tris: t }; }
}
const pick = (l, r) => l[Math.floor(r() * l.length)];
