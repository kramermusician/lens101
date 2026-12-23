// Street furniture for eight years, modelled in code with the shared kit. No brands, no logos.
// Local axes: +x points at the street (for a sign: the way its face looks), y up, z along the curb.
//   FURN[name] = { years: [from, to], label, c, src, build(b), lamp?, text? }
//   makeFurniture(THREE, name)   one model as a Group, for a gallery or a hand-built place
//   geometryOf(name, lod)        its geometry alone, for the instanced plug-in js/furniture.js
// c: 'd' documented, 'i' inferred, 'm' imagined, from data/research/period-kit.json.
import * as THREE from 'three';
import { Builder, MAT, V3 } from './kit.js';
import { GLSL_NOISE, U } from '../shared.js';

const m = (c, r = 0.7, me = 0, o) => ({ c, r, m: me, ...o });
const IRON = m(0x23262a, 0.55, 0.35), GREEN = m(0x22382e, 0.5, 0.2), WOOD = m(0x6b5844, 0.92), WOODG = m(0x7d7365, 0.95), POLE = m(0x5b5147, 0.95), GALV = m(0x9a9fa1, 0.45, 0.5), GRAN = m(0xa19d96, 0.9), RED = m(0x9e1f1a, 0.45), WHITE = m(0xe6e2d6, 0.6), CONC = m(0xa7a39a, 0.92), TINT = m(0xffffff, 0.7, 0, { s: 1 }), INS = m(0x5f7f78, 0.25), PORC = m(0xdad8cf, 0.3), BLUE = m(0x1d3354, 0.45), OLIVE = m(0x4a5136, 0.5);
const glow = (c, e = 1) => m(c, 0.3, 0, { e });
const LIGHT = { oil: 0xffa850, gas: 0xffd27a, mantle: 0xe9efb0, arc: 0xc9dcff, bulb: 0xffc77c, mercury: 0xb9ecdc, sodium: 0xff9a44, led: 0xffefd8 };
const lamp = (k, y, x, r, s, halo) => ({ col: LIGHT[k], y, x, r, s, halo });   // height, reach toward the street, pool radius, strength, halo size

const post = (b, M, h, r0, r1, seg = 10) => b.cyl(M, [0, -0.3, 0], [0, h, 0], r0, r1, seg);
const castPost = (b, M, h) => { b.lathe(M, [[0, 0], [0.17, 0], [0.17, 0.1], [0.12, 0.16], [0.11, 0.5], [0.13, 0.54], [0.075, 0.62], [0.05, h * 0.6], [0.045, h - 0.12], [0.075, h - 0.08], [0.05, h], [0, h]], 12, { axis: 'y' }); b.cyl(M, [0, h - 0.28, -0.26], [0, h - 0.28, 0.26], 0.014, 0.014, 6); };
const lantern = (b, y, L, k = 1) => { // tapered square lantern
  const w0 = 0.12 * k, w1 = 0.2 * k, h = 0.4 * k, M = IRON;
  b.box(M, [0, y + 0.02, 0], [w0 * 2 + 0.03, 0.04, w0 * 2 + 0.03]); for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(M, [x * w0, y + 0.02, z * w0], [x * w1, y + h, z * w1], 0.012, 0.012, 4);
  b.box(L, [0, y + h / 2 + 0.02, 0], [w1 * 1.75, h - 0.04, w1 * 1.75], { tx: 1, tz: 1 }); b.box(M, [0, y + h, 0], [w1 * 2 + 0.05, 0.03, w1 * 2 + 0.05]);
  b.box(M, [0, y + h + 0.09, 0], [w1 * 2, 0.16, w1 * 2], { tx: 0.35, tz: 0.35 }); b.lathe(M, [[0, 0], [0.06, 0], [0.05, 0.06], [0.02, 0.08], [0.015, 0.14], [0, 0.15]], 8, { axis: 'y', c: [0, y + h + 0.17, 0] });
};
const gooseneck = (b, M, y, reach, rise, r = 0.03) => b.tube(M, [[0, y, 0], [reach * 0.25, y + rise * 0.75, 0], [reach * 0.6, y + rise, 0], [reach * 0.92, y + rise * 0.92, 0], [reach, y + rise * 0.7, 0]], r, 7);
const cobra = (b, x, y, L, M = GALV) => { b.ell(M, [x, y, 0], [0.36, 0.085, 0.16], 12); b.ell(L, [x + 0.06, y - 0.05, 0], [0.22, 0.09, 0.12], 10); };
const pole = (b, h, arms, o = {}) => {
  b.cyl(POLE, [0, -0.5, 0], [0, h, 0], 0.16, 0.105, 9); for (let k = 0; k < (o.steps ? 9 : 0); k++) b.cyl(IRON, [0, 2.6 + k * 0.45, (k & 1 ? -1 : 1) * 0.1], [0, 2.6 + k * 0.45, (k & 1 ? -1 : 1) * 0.27], 0.01, 0.01, 4);
  for (const [y, w, n] of arms) { b.box(WOODG, [0.12, y, 0], [w, 0.12, 0.1]); b.both((s) => b.cyl(IRON, [0.12 + s * w * 0.3, y - 0.04, 0.07], [0.0, y - 0.55, 0.12], 0.012, 0.012, 4)); for (let k = 0; k < n; k++) { const x = 0.12 + (k / (n - 1) - 0.5) * (w - 0.16); b.cyl(WOODG, [x, y + 0.05, 0], [x, y + 0.13, 0], 0.014, 0.014, 4); b.lathe(INS, [[0, 0], [0.04, 0], [0.045, 0.04], [0.028, 0.06], [0.03, 0.1], [0, 0.11]], 7, { axis: 'y', c: [x, y + 0.11, 0] }); } }
};
const can = (b, y, z = 0.34, s = 1) => { b.cyl(GALV, [0, y, z], [0, y + 0.95 * s, z], 0.25 * s, 0.25 * s, 12); b.both((q) => b.cyl(INS, [q * 0.1, y + 0.95 * s, z], [q * 0.1, y + 1.12 * s, z], 0.035, 0.025, 6)); b.box(IRON, [0, y + 0.5 * s, z * 0.45], [0.09, 0.5 * s, z * 0.7]); };
const hydrant = (b, body, cap, modern) => {
  b.lathe(body, modern ? [[0, 0], [0.19, 0], [0.19, 0.04], [0.12, 0.05], [0.12, 0.44], [0.17, 0.45], [0.17, 0.5], [0.13, 0.51], [0.13, 0.6]] : [[0, 0], [0.16, 0], [0.16, 0.06], [0.125, 0.08], [0.125, 0.56], [0.155, 0.58], [0.155, 0.62]], 14, { axis: 'y' });
  b.lathe(cap, modern ? [[0.15, 0.6], [0.15, 0.63], [0.12, 0.69], [0.06, 0.74], [0.03, 0.75], [0.03, 0.8], [0, 0.8]] : [[0.155, 0.62], [0.15, 0.67], [0.09, 0.73], [0.03, 0.75], [0.03, 0.8], [0, 0.8]], 14, { axis: 'y' });
  b.cyl(cap, [0.1, 0.42, 0], [0.24, 0.42, 0], 0.075, 0.075, 10); b.cyl(cap, [0.24, 0.42, 0], [0.28, 0.42, 0], 0.03, 0.03, 5); if (modern) b.both((s) => { b.cyl(cap, [0, 0.42, s * 0.1], [0, 0.42, s * 0.22], 0.055, 0.055, 9); b.cyl(cap, [0, 0.42, s * 0.22], [0, 0.42, s * 0.25], 0.025, 0.025, 5); });
};
const roundTop = (b, M, h, w, d, y0) => { // collection box: x depth, z width
  const y1 = h - w / 2 * 0.95, n = b.seg(14), P = [[-w / 2, y0], [w / 2, y0], [w / 2, y1]]; for (let k = 1; k < n; k++) { const a = k / n * Math.PI; P.push([Math.cos(a) * w / 2, y1 + Math.sin(a) * w / 2 * 0.95]); } P.push([-w / 2, y1]);
  b.ext(M, P, -d / 2, d / 2, { map: (x, y, z) => [z, y, x] }); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(M, [x * (d / 2 - 0.04), y0 / 2 - 0.05, z * (w / 2 - 0.04)], [0.05, y0 + 0.1, 0.05]);
  b.box(IRON, [-d / 2 - 0.012, y1 - 0.02, 0], [0.02, 0.18, w * 0.74]); b.cyl(MAT.steel, [-d / 2 - 0.04, y1 + 0.05, -w * 0.25], [-d / 2 - 0.04, y1 + 0.05, w * 0.25], 0.011, 0.011, 5); b.box(WHITE, [-d / 2 - 0.006, y0 + 0.36, 0], [0.01, 0.14, 0.2]);
};
const letter = (b, M, w, h, d, y) => { b.box(M, [0, y + h / 2, 0], [d, h, w], { r: 0.015 }); b.box(M, [0, y + h + 0.03, 0], [d * 1.12, 0.07, w * 1.08], { tx: 0.8, tz: 0.85 }); b.box(IRON, [-d / 2 - 0.006, y + h - 0.07, 0], [0.012, 0.03, w * 0.7]); b.box(WHITE, [-d / 2 - 0.004, y + h * 0.4, 0], [0.008, 0.1, w * 0.5]); };
const alarm = (b, M, y) => { b.box(M, [0, y, 0], [0.16, 0.4, 0.33], { r: 0.02 }); b.box(M, [0, y + 0.25, 0], [0.2, 0.12, 0.37], { tz: 0.12 }); b.box(m(0xd8d2c0, 0.6), [-0.084, y - 0.02, 0], [0.01, 0.09, 0.2]); b.cyl(MAT.brass, [-0.08, y + 0.09, 0], [-0.12, y + 0.09, 0], 0.025, 0.02, 8); };
const octagon = (b, M, y, r, x = 0.05) => { const P = Array.from({ length: 8 }, (_, k) => { const a = (k + 0.5) / 8 * Math.PI * 2; return [Math.cos(a) * r, y + Math.sin(a) * r]; }), map = (q, v, z) => [z, v, q]; b.ext(M, P, x - 0.004, x + 0.004, { map }); b.plate(GALV, P, (q, v) => [x - 0.007, v, q]); };
const signal = (b, y, x0, on, M, back) => { // three lights facing +x, one lit
  if (back) b.box(MAT.trim, [x0 - 0.02, y, 0], [0.02, 1.25, 0.62]); b.box(M, [x0 + 0.08, y, 0], [0.2, 1.02, 0.34], { r: 0.02 });
  [['r', 0xff2a1c], ['y', 0xffb020], ['g', 0x24f0a0]].forEach(([k, c], i) => { const v = y + 0.33 - i * 0.33; b.cyl(on === k ? m(c, 0.3, 0, { e: 3 }) : m(new THREE.Color(c).multiplyScalar(0.12).getHex(), 0.25), [x0 + 0.17, v, 0], [x0 + 0.195, v, 0], 0.105, 0.1, 14); b.lathe(M, [[0.12, 0], [0.118, 0.17]], 12, { axis: 'x', c: [x0 + 0.18, v, 0], a0: 0.1, a1: Math.PI - 0.1 }); });
};
const slats = (b, M, F, o = {}) => { // bench: sits facing the street
  const w = 1.7; for (let k = 0; k < 4; k++) b.box(M, [0.19 - k * 0.115, 0.44, 0], [0.09, 0.035, w]); for (let k = 0; k < 3; k++) b.box(M, [-0.25 - k * 0.028, 0.56 + k * 0.13, 0], [0.03, 0.1, w], { rot: [0, 0, 0.2] });
  for (const z of o.mid ? [-0.8, 0, 0.8] : [-0.72, 0.72]) { if (o.block) { b.box(F, [0, 0.21, z], [0.5, 0.42, 0.14]); b.box(F, [-0.26, 0.6, z], [0.07, 0.5, 0.12], { rot: [0, 0, 0.2] }); } else { b.tube(F, [[0.24, 0, z], [0.2, 0.25, z], [0.21, 0.42, z], [-0.2, 0.42, z], [-0.27, 0.6, z], [-0.33, 0.9, z]], 0.02, 6); b.tube(F, [[-0.2, 0.42, z], [-0.24, 0.2, z], [-0.32, 0, z]], 0.02, 6); if (o.arm) b.tube(F, [[0.21, 0.42, z], [0.24, 0.62, z], [0.05, 0.66, z], [-0.28, 0.64, z]], 0.018, 6); } }
};
const PW = 2.4;   // fence panels are 2.4 m along z, from -1.2 to 1.2
const picket = (b) => { b.box(TINT, [0, 0.45, -PW / 2], [0.1, 1.2, 0.1]); b.box(TINT, [0, 1.07, -PW / 2], [0.13, 0.05, 0.13], { tx: 0.5, tz: 0.5 }); for (const y of [0.28, 0.78]) b.box(TINT, [-0.03, y, 0], [0.04, 0.08, PW]); for (let k = 0; k < 17; k++) { const z = -PW / 2 + (k + 1) * PW / 18; b.ext(TINT, [[-0.036, 0.06], [0.036, 0.06], [0.036, 0.88], [0, 0.96], [-0.036, 0.88]], 0, 0.02, { map: (x, y, d) => [d, y, z + x] }); } };
const ironFence = (b) => { b.box(IRON, [0, 0.5, -PW / 2], [0.06, 1.3, 0.06]); b.ell(IRON, [0, 1.19, -PW / 2], [0.05, 0.06, 0.05], 8); for (const y of [0.16, 0.92]) b.box(IRON, [0, y, 0], [0.035, 0.03, PW]); for (let k = 0; k < 18; k++) { const z = -PW / 2 + (k + 1) * PW / 19; b.cyl(IRON, [0, 0.1, z], [0, 1.02, z], 0.0085, 0.0085, 4); b.cyl(IRON, [0, 1.0, z], [0, 1.1, z], 0.02, 0.002, 4); } };
const chain = (b, h) => { b.cyl(GALV, [0, -0.2, -PW / 2], [0, h + 0.03, -PW / 2], 0.028, 0.028, 7); b.ell(GALV, [0, h + 0.04, -PW / 2], [0.034, 0.03, 0.034], 6); for (const y of [h - 0.02, 0.06]) b.cyl(GALV, [0, y, -PW / 2], [0, y, PW / 2], 0.018, 0.018, 5); b.plate(m(0xa8adae, 0.5, 0.4, { s: 5 }), [[-PW / 2, 0.06], [PW / 2, 0.06], [PW / 2, h - 0.02], [-PW / 2, h - 0.02]], (x, y) => [0.012, y, x]); };
const stones = (b, h, w, capd) => { let s = 7; const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), rows = Math.round(h / 0.2); for (let j = 0; j < rows; j++) { let z = -PW / 2; while (z < PW / 2 - 0.05) { let l = 0.22 + R() * 0.34; if (z + l > PW / 2 - 0.16) l = PW / 2 - z; const g = 0.72 + R() * 0.4, c = new THREE.Color(0x8f897d).multiplyScalar(g).getHex(); b.box(m(c, 0.95), [(R() - 0.5) * 0.04, (j + 0.5) * h / rows, z + l / 2], [w + R() * 0.05, h / rows - 0.012, l - 0.014], { r: 0.025, n: 1 }); z += l; } } b.box(m(0x4f4a42, 1), [0, h / 2 - 0.12, 0], [w * 0.86, h + 0.18, PW]); if (capd) b.box(GRAN, [0, h + 0.05, 0], [w + 0.12, 0.1, PW], { r: 0.015 }); };
const blade = (b, w, h, M, F) => { b.cyl(IRON, [-0.02, 0.36, 0], [w + 0.22, 0.36, 0], 0.016, 0.016, 6); b.tube(IRON, [[0, 0.72, 0], [w * 0.5, 0.56, 0], [w + 0.1, 0.37, 0]], 0.009, 5); b.both((s) => b.cyl(IRON, [0.16 + w / 2 + s * w * 0.36, 0.36, 0], [0.16 + w / 2 + s * w * 0.36, h / 2 - 0.02, 0], 0.007, 0.007, 4)); b.box(F, [0.16 + w / 2, 0, 0], [w, h, 0.05]); b.box(M, [0.16 + w / 2, 0, 0], [w - 0.06, h - 0.06, 0.062]); };

const Y = (a, b = 9999) => [a, b];
export const FURN = {
  // lamps
  lampOil: { years: Y(1850, 1875), label: 'Oil lantern on a post', c: 'm', lamp: lamp('oil', 2.6, 0, 3.6, 0.5, 0.7), build: (b) => { b.box(WOOD, [0, 1.05, 0], [0.12, 2.7, 0.12]); b.box(WOOD, [0, 2.2, 0], [0.05, 0.05, 0.42]); lantern(b, 2.38, glow(LIGHT.oil), 0.8); } },
  lampGas: { years: Y(1875, 1900), label: 'Gas lamp', c: 'i', lamp: lamp('gas', 2.75, 0, 5.5, 0.62, 0.95), build: (b) => { castPost(b, IRON, 2.5); lantern(b, 2.5, glow(LIGHT.gas)); } },
  lampMantle: { years: Y(1900, 1950), label: 'Gas lamp with a mantle', c: 'i', lamp: lamp('mantle', 2.78, 0, 6.5, 0.75, 1), build: (b) => { castPost(b, GREEN, 2.5); b.lathe(glow(LIGHT.mantle), [[0.07, 0], [0.13, 0.12], [0.15, 0.24], [0.13, 0.32]], 12, { axis: 'y', c: [0, 2.54, 0] }); b.lathe(GREEN, [[0.2, 0], [0.19, 0.03], [0.09, 0.1], [0.05, 0.18], [0.02, 0.24], [0, 0.25]], 12, { axis: 'y', c: [0, 2.86, 0] }); b.cyl(GREEN, [0, 2.48, 0], [0, 2.54, 0], 0.09, 0.09, 10); } },
  lampArc: { years: Y(1900, 1925), label: 'Electric arc lamp', c: 'i', lamp: lamp('arc', 6.0, 1.9, 13, 0.9, 1.7), build: (b) => { b.cyl(POLE, [0, -0.5, 0], [0, 7.4, 0], 0.14, 0.09, 9); b.cyl(IRON, [0, 6.75, 0], [2.0, 6.95, 0], 0.028, 0.022, 6); b.cyl(IRON, [0, 7.3, 0], [1.6, 6.93, 0], 0.01, 0.01, 4); b.cyl(IRON, [1.9, 6.93, 0], [1.9, 6.7, 0], 0.012, 0.012, 4); b.lathe(IRON, [[0, 0.42], [0.06, 0.42], [0.08, 0.36], [0.08, 0.14], [0.27, 0.05], [0.28, 0.02], [0.09, 0.02]], 14, { axis: 'y', c: [1.9, 6.26, 0] }); b.ell(glow(LIGHT.arc), [1.9, 6.1, 0], [0.13, 0.17, 0.13], 12); } },
  lampIron: { years: Y(1925, 1950), label: 'Incandescent lamp on a fluted iron post', c: 'i', lamp: lamp('bulb', 4.75, 0, 9, 0.75, 1.3), build: (b) => { b.lathe(GREEN, [[0, 0], [0.22, 0], [0.22, 0.12], [0.17, 0.18], [0.15, 0.7], [0.17, 0.74], [0.1, 0.84], [0.085, 1], [0.06, 4.2], [0.1, 4.26], [0.06, 4.34], [0.12, 4.46], [0, 4.47]], 14, { axis: 'y', crease: 20 }); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; b.cyl(GREEN, [Math.cos(a) * 0.082, 1, Math.sin(a) * 0.082], [Math.cos(a) * 0.058, 4.2, Math.sin(a) * 0.058], 0.014, 0.01, 4); } b.lathe(glow(LIGHT.bulb), [[0.08, 0], [0.17, 0.14], [0.19, 0.3], [0.13, 0.46]], 14, { axis: 'y', c: [0, 4.46, 0] }); b.lathe(GREEN, [[0.15, 0], [0.12, 0.05], [0.04, 0.1], [0.015, 0.2], [0, 0.21]], 12, { axis: 'y', c: [0, 4.92, 0] }); } },
  armBulb: { years: Y(1925, 1975), label: 'Incandescent lamp on a pole bracket', c: 'i', arm: true, lamp: lamp('bulb', 5.2, 1.5, 8.5, 0.65, 1), build: (b) => { gooseneck(b, IRON, 5.1, 1.5, 0.7, 0.022); b.lathe(PORC, [[0.03, 0.24], [0.06, 0.2], [0.08, 0.13], [0.2, 0.05], [0.25, -0.02]], 14, { axis: 'y', c: [1.5, 5.36, 0] }); b.ell(glow(LIGHT.bulb), [1.5, 5.29, 0], [0.07, 0.1, 0.07], 10); } },
  lampMercury: { years: Y(1950, 1975), label: 'Mercury vapor lamp', c: 'i', lamp: lamp('mercury', 7.35, 2.1, 12, 0.8, 1.4), build: (b) => { b.lathe(GALV, [[0, 0], [0.18, 0], [0.18, 0.06], [0.11, 0.12], [0.06, 7.1]], 12, { axis: 'y' }); b.tube(GALV, [[0, 7, 0], [0.3, 7.5, 0], [1, 7.72, 0], [1.9, 7.62, 0]], 0.035, 7); b.ell(GALV, [2.1, 7.55, 0], [0.34, 0.13, 0.17], 12); b.ell(glow(LIGHT.mercury), [2.14, 7.44, 0], [0.2, 0.15, 0.14], 10); } },
  lampCobraHg: { years: Y(1975, 2025), label: 'Cobra head lamp, mercury', c: 'i', lamp: lamp('mercury', 8.75, 2.5, 13, 0.85, 1.4), build: (b) => { b.lathe(GALV, [[0, 0], [0.2, 0], [0.2, 0.05], [0.11, 0.07], [0.06, 8.3]], 10, { axis: 'y' }); b.tube(GALV, [[0, 8.2, 0], [0.5, 8.7, 0], [1.4, 8.88, 0], [2.3, 8.86, 0]], 0.034, 6); cobra(b, 2.45, 8.84, glow(LIGHT.mercury)); } },
  lampCobraNa: { years: Y(1975, 2025), label: 'Cobra head lamp, sodium', c: 'i', lamp: lamp('sodium', 8.75, 2.5, 13, 0.95, 1.4), build: (b) => { b.lathe(GALV, [[0, 0], [0.2, 0], [0.2, 0.05], [0.11, 0.07], [0.06, 8.3]], 10, { axis: 'y' }); b.tube(GALV, [[0, 8.2, 0], [0.5, 8.7, 0], [1.4, 8.88, 0], [2.3, 8.86, 0]], 0.034, 6); cobra(b, 2.45, 8.84, glow(LIGHT.sodium)); } },
  armHg: { years: Y(1975, 2025), label: 'Cobra head on a utility pole, mercury', c: 'i', arm: true, lamp: lamp('mercury', 7.75, 2.1, 11.5, 0.75, 1.3), build: (b) => { b.tube(GALV, [[0, 7.3, 0], [0.5, 7.7, 0], [1.2, 7.86, 0], [1.9, 7.84, 0]], 0.03, 6); cobra(b, 2.05, 7.82, glow(LIGHT.mercury)); } },
  armNa: { years: Y(1975, 2025), label: 'Cobra head on a utility pole, sodium', c: 'i', arm: true, lamp: lamp('sodium', 7.75, 2.1, 11.5, 0.85, 1.3), build: (b) => { b.tube(GALV, [[0, 7.3, 0], [0.5, 7.7, 0], [1.2, 7.86, 0], [1.9, 7.84, 0]], 0.03, 6); cobra(b, 2.05, 7.82, glow(LIGHT.sodium)); } },
  lampLed: { years: Y(2025), label: 'LED street lamp', c: 'i', lamp: lamp('led', 8.4, 2.4, 12.5, 0.9, 1), build: (b) => { b.lathe(GALV, [[0, 0], [0.2, 0], [0.2, 0.05], [0.1, 0.07], [0.06, 8.3]], 10, { axis: 'y' }); b.tube(GALV, [[0, 8.1, 0], [0.5, 8.42, 0], [1.4, 8.52, 0], [2.1, 8.52, 0]], 0.034, 6); b.box(GALV, [2.35, 8.52, 0], [0.62, 0.07, 0.26], { r: 0.02, tx: 0.9, tz: 0.8 }); b.box(glow(LIGHT.led), [2.4, 8.478, 0], [0.4, 0.016, 0.2]); b.cyl(MAT.trim, [2.2, 8.55, 0], [2.2, 8.62, 0], 0.035, 0.03, 7); } },
  armLed: { years: Y(2025), label: 'LED lamp on a utility pole', c: 'i', arm: true, lamp: lamp('led', 7.7, 2.1, 11, 0.8, 0.95), build: (b) => { b.tube(GALV, [[0, 7.3, 0], [0.5, 7.7, 0], [1.2, 7.82, 0], [1.8, 7.82, 0]], 0.03, 6); b.box(GALV, [2.05, 7.82, 0], [0.6, 0.07, 0.25], { r: 0.02, tx: 0.9, tz: 0.8 }); b.box(glow(LIGHT.led), [2.1, 7.778, 0], [0.38, 0.016, 0.19]); } },
  lampAcorn: { years: Y(2000), label: 'Acorn post lamp', c: 'i', lamp: lamp('led', 3.9, 0, 7.5, 0.7, 1.1), build: (b) => { b.lathe(m(0x16191a, 0.45, 0.3), [[0, 0], [0.24, 0], [0.24, 0.14], [0.16, 0.24], [0.13, 0.7], [0.08, 0.8], [0.06, 3.4], [0.1, 3.44], [0.06, 3.52], [0.12, 3.62], [0, 3.62]], 14, { axis: 'y' }); b.lathe(glow(LIGHT.led), [[0.11, 0], [0.2, 0.14], [0.21, 0.28], [0.14, 0.46], [0.05, 0.54], [0, 0.55]], 14, { axis: 'y', c: [0, 3.62, 0] }); b.lathe(m(0x16191a, 0.45, 0.3), [[0.03, 0], [0.025, 0.08], [0, 0.12]], 8, { axis: 'y', c: [0, 4.15, 0] }); } },
  // poles. wires: [x, y] points where wires hang
  poleTel: { years: Y(1875, 1900), label: 'Telegraph pole', c: 'i', wires: [[-0.55, 7.58], [0.79, 7.58]], build: (b) => pole(b, 8, [[7.35, 1.5, 4]]) },
  pole1900: { years: Y(1900, 1925), label: 'Telephone and electric pole', c: 'i', wires: [[-1.0, 9.43], [-0.35, 9.43], [0.6, 9.43], [1.24, 9.43], [-1.0, 8.73], [0.6, 8.73], [1.24, 8.73], [-1.0, 8.03], [1.24, 8.03]], build: (b) => pole(b, 10, [[9.2, 2.4, 6], [8.5, 2.4, 6], [7.8, 2.4, 6]], { steps: true }) },
  pole1925: { years: Y(1925, 1975), label: 'Utility pole', c: 'i', wires: [[-1.0, 10.43], [0.28, 10.43], [1.24, 10.43], [-1.0, 9.43], [1.24, 9.43], [0.13, 7.6, 2.2]], build: (b) => { pole(b, 11, [[10.2, 2.4, 4], [9.2, 2.4, 4]]); b.box(IRON, [0.12, 7.6, 0], [0.12, 0.08, 0.1]); } },
  poleCan: { years: Y(1950, 1975), label: 'Utility pole with a transformer', c: 'i', wires: [[-1.0, 10.43], [0.28, 10.43], [1.24, 10.43], [-1.0, 9.43], [1.24, 9.43], [0.13, 7.6, 2.2]], build: (b) => { pole(b, 11, [[10.2, 2.4, 4], [9.2, 2.4, 4]]); b.box(IRON, [0.12, 7.6, 0], [0.12, 0.08, 0.1]); can(b, 8, 0.36); } },
  poleMod: { years: Y(1975), label: 'Utility pole', c: 'i', wires: [[-1.0, 11.43], [0.28, 11.43], [1.24, 11.43], [0.13, 9.3, 1.6], [0.13, 7.4, 3], [0.13, 7.0, 3.6], [0.13, 6.7, 2]], build: (b) => { pole(b, 12, [[11.2, 2.4, 4]]); for (const y of [9.3, 7.4, 7, 6.7]) b.box(IRON, [0.12, y, 0], [0.12, 0.07, 0.09]); b.cyl(MAT.trim, [0.02, 0, 0.15], [0.02, 6.8, 0.12], 0.025, 0.025, 5); } },
  poleModCan: { years: Y(1975), label: 'Utility pole with a transformer', c: 'i', wires: [[-1.0, 11.43], [0.28, 11.43], [1.24, 11.43], [0.13, 9.3, 1.6], [0.13, 7.4, 3], [0.13, 7.0, 3.6], [0.13, 6.7, 2]], build: (b) => { pole(b, 12, [[11.2, 2.4, 4]]); for (const y of [9.3, 7.4, 7, 6.7]) b.box(IRON, [0.12, y, 0], [0.12, 0.07, 0.09]); can(b, 9.6, 0.38, 1.1); b.cyl(MAT.trim, [0.02, 0, 0.15], [0.02, 6.8, 0.12], 0.025, 0.025, 5); } },
  // water
  pump: { years: Y(1850, 1875), label: 'Town pump', c: 'm', build: (b) => { b.box(WOODG, [0, 0.03, 0], [1.4, 0.1, 1.4]); b.box(WOOD, [0, 0.65, 0], [0.2, 1.2, 0.2]); b.box(WOOD, [0, 1.28, 0], [0.26, 0.08, 0.26], { tx: 0.6, tz: 0.6 }); b.tube(IRON, [[0, 1.02, 0.11], [0, 1.08, 0.3], [0, 0.72, 0.52], [0, 0.45, 0.56]], 0.016, 6); b.cyl(IRON, [0.08, 0.82, 0], [0.32, 0.76, 0], 0.035, 0.03, 8); b.box(WOOD, [0.42, 0.2, 0], [0.42, 0.28, 0.7], { tx: 1.12, tz: 1.08 }); b.box(m(0x35424a, 0.12), [0.42, 0.335, 0], [0.38, 0.02, 0.66]); } },
  trough: { years: Y(1850, 1950), label: 'Granite horse trough', c: 'm', build: (b) => { b.box(GRAN, [0, 0.24, 0], [0.7, 0.5, 1.8], { r: 0.02 }); b.both((s) => { b.box(GRAN, [s * 0.3, 0.56, 0], [0.1, 0.16, 1.8], { r: 0.015 }); b.box(GRAN, [0, 0.56, s * 0.85], [0.7, 0.16, 0.1], { r: 0.015 }); }); b.box(m(0x33444c, 0.08), [0, 0.57, 0], [0.5, 0.02, 1.6]); b.box(GRAN, [-0.26, 0.85, 0], [0.18, 0.6, 0.34], { tz: 0.8 }); b.cyl(IRON, [-0.17, 0.92, 0], [0.0, 0.88, 0], 0.022, 0.018, 7); } },
  hydrantOld: { years: Y(1875, 1925), label: 'Post hydrant', c: 'i', build: (b) => hydrant(b, m(0x3a1512, 0.55, 0.2), m(0x3a1512, 0.55, 0.2)) },
  hydrant1925: { years: Y(1925, 1950), label: 'Post hydrant', c: 'm', build: (b) => hydrant(b, m(0x1c1d1f, 0.5, 0.25), m(0xa83026, 0.5)) },
  hydrantRed: { years: Y(1950, 2000), label: 'Fire hydrant', c: 'm', build: (b) => hydrant(b, m(0xa4261c, 0.45), m(0xa4261c, 0.45), true) },
  hydrantNow: { years: Y(2000), label: 'Fire hydrant', c: 'm', build: (b) => hydrant(b, m(0x1d1e20, 0.45, 0.2), m(0xb8bcbd, 0.4, 0.5), true) },
  // alarm and mail
  alarmBlack: { years: Y(1875, 1881), label: 'Fire alarm box', c: 'd', build: (b) => { post(b, WOOD, 1.7, 0.09, 0.08, 8); b.at(new THREE.Matrix4().makeTranslation(-0.16, 1.45, 0), (q) => alarm(q, m(0x1a1a1c, 0.5, 0.3), 0)); } },
  alarmPost: { years: Y(1900, 1925), label: 'Fire alarm box on a post', c: 'd', build: (b) => { b.lathe(RED, [[0, 0], [0.13, 0], [0.12, 0.1], [0.06, 0.16], [0.05, 1.18], [0, 1.18]], 10, { axis: 'y' }); alarm(b, RED, 1.36); } },
  alarmPed: { years: Y(1925), label: 'Fire alarm box on a pedestal', c: 'd', build: (b) => { b.lathe(RED, [[0, 0], [0.2, 0], [0.2, 0.08], [0.13, 0.16], [0.09, 0.3], [0.075, 0.95], [0.13, 1.03], [0.13, 1.06], [0, 1.06]], 12, { axis: 'y' }); alarm(b, RED, 1.27); b.cyl(RED, [0, 1.55, 0], [0, 1.66, 0], 0.03, 0.02, 7); } },
  mail1875: { years: Y(1875, 1900), label: 'Letter box on a lamp post', c: 'd', build: (b) => { castPost(b, IRON, 2.5); lantern(b, 2.5, glow(LIGHT.gas)); b.at(new THREE.Matrix4().makeTranslation(-0.16, 1.15, 0), (q) => letter(q, m(0x24402f, 0.5, 0.15), 0.3, 0.4, 0.15, 0)); }, lamp: lamp('gas', 2.75, 0, 5.5, 0.62, 0.95) },
  mail1900: { years: Y(1900, 1925), label: 'Letter box on a lamp post', c: 'd', build: (b) => { FURN.lampMantle.build(b); b.at(new THREE.Matrix4().makeTranslation(-0.18, 1.1, 0), (q) => letter(q, m(0xb4b8b8, 0.4, 0.55), 0.35, 0.46, 0.2, 0)); }, lamp: lamp('mantle', 2.78, 0, 6.5, 0.75, 1), text: [{ s: 'LETTERS', p: [-0.292, 1.42, 0], n: [-1, 0, 0], h: 0.045, w: 0.26, c: 0x8e1d18 }] },
  mail1925: { years: Y(1925, 1950), label: 'Letter box', c: 'd', build: (b) => { b.lathe(GREEN, [[0, 0], [0.14, 0], [0.12, 0.08], [0.05, 0.14], [0.045, 0.75], [0, 0.75]], 10, { axis: 'y' }); letter(b, m(0x274634, 0.45, 0.1), 0.4, 0.6, 0.25, 0.74); }, text: [{ s: 'LETTERS', p: [-0.129, 1.13, 0], n: [-1, 0, 0], h: 0.05, w: 0.3, c: 0xd8d2b8 }] },
  mail1950: { years: Y(1950, 1955), label: 'Mailbox', c: 'd', build: (b) => roundTop(b, OLIVE, 1.2, 0.5, 0.55, 0.2), text: [{ s: 'MAIL', p: [-0.28, 0.72, 0], n: [-1, 0, 0], h: 0.09, w: 0.36, c: 0xe8e2c4 }] },
  mail1975: { years: Y(1971), label: 'Mailbox', c: 'd', build: (b) => roundTop(b, BLUE, 1.25, 0.5, 0.55, 0.2), text: [{ s: 'MAIL', p: [-0.28, 0.77, 0], n: [-1, 0, 0], h: 0.09, w: 0.36, c: 0xf2f2f2 }] },
  // signs and signals
  signPost: { years: Y(1900, 1925), label: 'Street name post', c: 'i', build: (b) => { b.box(WOOD, [0, 1.2, 0], [0.1, 3, 0.1]); b.box(WOOD, [0, 2.74, 0], [0.13, 0.08, 0.13], { tx: 0.4, tz: 0.4 }); } },
  signPipe: { years: Y(1925), label: 'Street name post', c: 'i', build: (b) => { post(b, GALV, 2.85, 0.03, 0.03, 8); b.ell(GALV, [0, 2.86, 0], [0.04, 0.035, 0.04], 8); } },
  nameBoard: { years: Y(1900), label: 'Street name sign', c: 'i', part: true, build: (b) => { b.box(TINT, [0, 0, 0], [0.02, 0.2, 1]); } },
  stopYellow: { years: Y(1925, 1954), label: 'Stop sign, yellow', c: 'd', build: (b) => { post(b, GALV, 2.5, 0.03, 0.03, 8); octagon(b, m(0xe0a81c, 0.45), 2.2, 0.33); }, text: [{ s: 'STOP', p: [0.057, 2.2, 0], n: [1, 0, 0], h: 0.2, w: 0.5, c: 0x141414 }] },
  stopRed: { years: Y(1954), label: 'Stop sign', c: 'd', build: (b) => { post(b, GALV, 2.6, 0.03, 0.03, 8); octagon(b, WHITE, 2.3, 0.39, 0.046); octagon(b, m(0xa8201c, 0.4), 2.3, 0.365, 0.052); }, text: [{ s: 'STOP', p: [0.06, 2.3, 0], n: [1, 0, 0], h: 0.25, w: 0.6, c: 0xf6f4ee }] },
  parkSign: { years: Y(1950), label: 'Parking sign', c: 'i', build: (b) => { post(b, GALV, 2.4, 0.025, 0.025, 6); b.box(WHITE, [0, 2.14, 0.0], [0.012, 0.46, 0.3], { keep: true }); b.box(GALV, [0, 2.14, 0], [0.056, 0.05, 0.05]); }, text: [1, -1].flatMap((s) => [{ s: 'NO', p: [s * 0.03, 2.27, 0], n: [s, 0, 0], h: 0.09, w: 0.2, c: 0xa31e1a }, { s: 'PARKING', p: [s * 0.03, 2.15, 0], n: [s, 0, 0], h: 0.075, w: 0.25, c: 0xa31e1a }, { s: '7AM-9AM', p: [s * 0.03, 2.03, 0], n: [s, 0, 0], h: 0.05, w: 0.24, c: 0xa31e1a }]) },
  signalR50: { years: Y(1925, 1975), label: 'Traffic signal', c: 'i', build: (b) => { b.lathe(GREEN, [[0, 0], [0.18, 0], [0.16, 0.12], [0.06, 0.2], [0.055, 2.5], [0, 2.5]], 10, { axis: 'y' }); signal(b, 3.05, -0.06, 'r', GREEN); } },
  signalY50: { years: Y(1925, 1975), label: 'Traffic signal', c: 'i', build: (b) => { b.lathe(GREEN, [[0, 0], [0.18, 0], [0.16, 0.12], [0.06, 0.2], [0.055, 2.5], [0, 2.5]], 10, { axis: 'y' }); signal(b, 3.05, -0.06, 'y', GREEN); } },
  signalG50: { years: Y(1925, 1975), label: 'Traffic signal', c: 'i', build: (b) => { b.lathe(GREEN, [[0, 0], [0.18, 0], [0.16, 0.12], [0.06, 0.2], [0.055, 2.5], [0, 2.5]], 10, { axis: 'y' }); signal(b, 3.05, -0.06, 'g', GREEN); } },
  signalR: { years: Y(1975), label: 'Traffic signal', c: 'i', build: (b) => { const M = m(0xc09a1e, 0.5); b.lathe(GALV, [[0, 0], [0.18, 0], [0.16, 0.1], [0.06, 0.16], [0.055, 3.6], [0, 3.6]], 10, { axis: 'y' }); signal(b, 3.2, 0.06, 'r', MAT.trim, true); b.box(MAT.trim, [0.12, 1.15, 0.12], [0.1, 0.16, 0.1]); } },
  signalY: { years: Y(1975), label: 'Traffic signal', c: 'i', build: (b) => { const M = m(0xc09a1e, 0.5); b.lathe(GALV, [[0, 0], [0.18, 0], [0.16, 0.1], [0.06, 0.16], [0.055, 3.6], [0, 3.6]], 10, { axis: 'y' }); signal(b, 3.2, 0.06, 'y', MAT.trim, true); b.box(MAT.trim, [0.12, 1.15, 0.12], [0.1, 0.16, 0.1]); } },
  signalG: { years: Y(1975), label: 'Traffic signal', c: 'i', build: (b) => { b.lathe(GALV, [[0, 0], [0.18, 0], [0.16, 0.1], [0.06, 0.16], [0.055, 3.6], [0, 3.6]], 10, { axis: 'y' }); signal(b, 3.2, 0.06, 'g', MAT.trim, true); b.box(MAT.trim, [0.12, 1.15, 0.12], [0.1, 0.16, 0.1]); } },
  // sitting, waste, parking
  benchIron: { years: Y(1875, 1950), label: 'Slatted bench', c: 'm', build: (b) => slats(b, m(0x3d4a38, 0.7), IRON, { arm: true }) },
  benchConc: { years: Y(1950, 2000), label: 'Bench with concrete ends', c: 'm', build: (b) => slats(b, m(0x5c6b4c, 0.7), CONC, { block: true }) },
  benchNow: { years: Y(2000), label: 'Steel and wood bench', c: 'm', build: (b) => slats(b, m(0x7a5a3c, 0.75), m(0x1a1c1e, 0.45, 0.4), { arm: true, mid: true }) },
  binBarrel: { years: Y(1900, 1950), label: 'Ash barrel', c: 'm', build: (b) => { b.lathe(WOOD, [[0, 0.02], [0.24, 0], [0.29, 0.38], [0.25, 0.78], [0.22, 0.78], [0.22, 0.6], [0, 0.6]], 14, { axis: 'y' }); for (const y of [0.12, 0.66]) b.lathe(IRON, [[y < 0.4 ? 0.265 : 0.272, y], [y < 0.4 ? 0.275 : 0.268, y + 0.05]], 14, { axis: 'y' }); } },
  binWire: { years: Y(1950, 1975), label: 'Wire litter basket', c: 'm', build: (b) => { for (let k = 0; k < 18; k++) { const a = k / 18 * 6.283; b.cyl(GREEN, [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.28, 0.85, Math.sin(a) * 0.28], 0.007, 0.007, 3); } for (const [y, r] of [[0.02, 0.2], [0.42, 0.24], [0.85, 0.28]]) b.lathe(GREEN, [[r, y], [r + 0.012, y + 0.015], [r, y + 0.03]], 16, { axis: 'y' }); b.lathe(m(0x9a937f, 0.95), [[0, 0.04], [0.19, 0.04], [0.225, 0.4], [0.1, 0.46], [0, 0.44]], 9, { axis: 'y', crease: 10 }); } },
  binConc: { years: Y(1975, 2000), label: 'Concrete litter bin', c: 'm', build: (b) => { b.box(CONC, [0, 0.42, 0], [0.6, 0.84, 0.6], { r: 0.03 }); b.box(m(0x3a3f38, 0.7), [0, 0.92, 0], [0.56, 0.18, 0.56], { tx: 0.7, tz: 0.7 }); b.box(MAT.dark, [0.0, 0.86, 0], [0.58, 0.07, 0.3]); } },
  binNow: { years: Y(2000), label: 'Litter bin', c: 'm', build: (b) => { const M = m(0x24302c, 0.5, 0.1); b.box(M, [0, 0.62, 0], [0.66, 1.14, 0.62], { r: 0.03 }); b.box(m(0x11161c, 0.15, 0.3), [0, 1.23, 0], [0.62, 0.05, 0.58], { rot: [0, 0, 0.12] }); b.box(MAT.steel, [-0.335, 0.98, 0], [0.02, 0.05, 0.34]); b.box(m(0x5d8a4a, 0.6), [-0.333, 0.6, 0], [0.01, 0.42, 0.44]); } },
  rackWave: { years: Y(1975, 2025), label: 'Bike rack', c: 'm', build: (b) => { const P = []; for (let k = 0; k <= 24; k++) P.push([0, 0.43 - 0.36 * Math.cos(k / 24 * Math.PI * 6), -0.9 + k / 24 * 1.8]); P[0][1] = P[24][1] = -0.05; b.tube(GALV, P, 0.026, 7); } },
  rackU: { years: Y(2025), label: 'Bike racks', c: 'm', build: (b) => { for (const z of [-0.5, 0.5]) { const P = [[-0.3, -0.05, z], [-0.3, 0.6, z]]; for (let k = 1; k < 7; k++) { const a = Math.PI - k / 7 * Math.PI; P.push([Math.cos(a) * 0.3, 0.6 + Math.sin(a) * 0.24, z]); } P.push([0.3, 0.6, z], [0.3, -0.05, z]); b.tube(m(0x1d1f22, 0.4, 0.4), P, 0.026, 8); } } },
  meterOld: { years: Y(1950, 2000), label: 'Parking meter', c: 'i', build: (b) => { post(b, GALV, 1.08, 0.03, 0.03, 8); b.ext(m(0x7e868a, 0.4, 0.5), Array.from({ length: 14 }, (_, k) => { const a = k / 14 * 6.283; return [Math.cos(a) * 0.09, 1.3 + Math.sin(a) * (a < 3.15 ? 0.11 : 0.22)]; }), -0.05, 0.05, { map: (x, y, z) => [z, y, x] }); b.both((s) => b.box(WHITE, [s * 0.052, 1.345, 0], [0.006, 0.05, 0.1])); b.cyl(MAT.chrome, [-0.05, 1.2, 0.02], [-0.075, 1.2, 0.02], 0.014, 0.014, 6); } },
  meterNow: { years: Y(2000), label: 'Parking meter', c: 'i', build: (b) => { post(b, m(0x2a2d30, 0.5, 0.3), 1.1, 0.032, 0.032, 8); b.box(m(0x2e3338, 0.4, 0.2), [0, 1.27, 0], [0.12, 0.34, 0.17], { r: 0.025, tz: 0.9 }); b.box(m(0x8ea08a, 0.15), [-0.063, 1.34, 0], [0.006, 0.07, 0.11]); b.box(m(0x1c3d78, 0.4), [-0.063, 1.23, 0], [0.006, 0.07, 0.11]); } },
  // horses
  hitchStone: { years: Y(1850, 1925), label: 'Granite hitching post', c: 'i', build: (b) => { b.box(GRAN, [0, 0.45, 0], [0.18, 1.3, 0.18], { r: 0.015, tx: 0.85, tz: 0.85 }); b.lathe(IRON, [[0.045, -0.008], [0.06, 0], [0.045, 0.008], [0.03, 0], [0.045, -0.008]], 10, { axis: 'x', c: [0.1, 0.88, 0] }); } },
  hitchIron: { years: Y(1875, 1925), label: 'Iron hitching post', c: 'm', build: (b) => { b.lathe(IRON, [[0, 0], [0.09, 0], [0.08, 0.1], [0.035, 0.16], [0.03, 0.95], [0.055, 0.98], [0.03, 1.02], [0.06, 1.09], [0.045, 1.15], [0, 1.17]], 10, { axis: 'y' }); b.lathe(IRON, [[0.05, -0.007], [0.062, 0], [0.05, 0.007], [0.04, 0], [0.05, -0.007]], 10, { axis: 'x', c: [0.05, 0.9, 0] }); } },
  hitchRail: { years: Y(1850, 1900), label: 'Hitching rail', c: 'm', build: (b) => { b.both((s) => b.cyl(WOOD, [0, -0.3, s * 1.05], [0, 1.05, s * 1.05], 0.065, 0.06, 7)); b.cyl(WOODG, [0, 0.98, -1.35], [0, 0.98, 1.35], 0.05, 0.045, 7); } },
  // fences: one 2.4 m panel with its first post
  picket: { years: Y(1850), label: 'Picket fence', c: 'i', fence: 1, build: picket },
  ironFence: { years: Y(1875), label: 'Iron fence', c: 'i', fence: 1, build: ironFence },
  chainLow: { years: Y(1950), label: 'Chain-link fence', c: 'i', fence: 1, build: (b) => chain(b, 1.1) },
  chainHigh: { years: Y(1950), label: 'Chain-link fence', c: 'i', fence: 1, build: (b) => chain(b, 2.2) },
  boardFence: { years: Y(1850, 1950), label: 'Board fence', c: 'm', fence: 1, build: (b) => { b.box(WOOD, [-0.06, 0.85, -PW / 2], [0.11, 2.1, 0.11]); for (const y of [0.4, 1.5]) b.box(WOOD, [-0.04, y, 0], [0.05, 0.1, PW]); for (let k = 0; k < 12; k++) b.box(m(new THREE.Color(0x7d7365).multiplyScalar(0.8 + ((k * 7) % 5) * 0.08).getHex(), 0.95), [0, 0.92 + ((k * 3) % 4) * 0.008, -PW / 2 + (k + 0.5) * PW / 12], [0.025, 1.8, PW / 12 - 0.012]); } },
  stoneWall: { years: Y(1850), label: 'Stone wall', c: 'i', fence: 1, build: (b) => stones(b, 0.8, 0.42, false) },
  stoneCap: { years: Y(1875), label: 'Stone wall with a granite cap', c: 'm', fence: 1, build: (b) => stones(b, 0.6, 0.36, true) },
  // the closing post at the open end of a run
  picketEnd: { years: Y(1850), label: 'Picket fence', c: 'i', fence: 1, post: true, build: (b) => { b.box(TINT, [0, 0.45, 0], [0.1, 1.2, 0.1]); b.box(TINT, [0, 1.07, 0], [0.13, 0.05, 0.13], { tx: 0.5, tz: 0.5 }); } },
  ironFenceEnd: { years: Y(1875), label: 'Iron fence', c: 'i', fence: 1, post: true, build: (b) => { b.box(IRON, [0, 0.5, 0], [0.06, 1.3, 0.06]); b.ell(IRON, [0, 1.19, 0], [0.05, 0.06, 0.05], 8); } },
  chainLowEnd: { years: Y(1950), label: 'Chain-link fence', c: 'i', fence: 1, post: true, build: (b) => { b.cyl(GALV, [0, -0.2, 0], [0, 1.13, 0], 0.028, 0.028, 7); b.ell(GALV, [0, 1.14, 0], [0.034, 0.03, 0.034], 6); } },
  // shops. The awning is 1 m wide along z and gets stretched; +x is away from the wall, y 0 is its top edge
  awning: { years: Y(1875, 1975), label: 'Striped canvas awning', c: 'm', part: true, build: (b) => { for (let k = 0; k < 14; k++) { const M = k & 1 ? m(0xe5dfcd, 0.9) : m(0xffffff, 0.9, 0, { s: 1 }), z0 = -0.5 + k / 14, z1 = z0 + 1 / 14, q = (x, y) => (u, v) => [x[0] + (x[1] - x[0]) * v, y[0] + (y[1] - y[0]) * v, z0 + (z1 - z0) * u]; b.grid(M, q([0.05, 1.05], [0, -0.62]), 1, 1); b.plate(M, [[z0, -0.62], [z1, -0.62], [z1, -0.8], [(z0 + z1) / 2, -0.86], [z0, -0.8]], (u, v) => [1.05, v, u]); } b.both((s) => b.cyl(IRON, [0.04, -0.7, s * 0.49], [1.04, -0.64, s * 0.49], 0.012, 0.012, 4)); } },
  awningVinyl: { years: Y(1975), label: 'Vinyl awning', c: 'm', part: true, build: (b) => { b.grid(m(0xffffff, 0.5, 0, { s: 1 }), (u, v) => { const a = v * Math.PI / 2; return [0.05 + Math.sin(a) * 0.95, -(1 - Math.cos(a)) * 0.62, -0.5 + u]; }, 1, 7); b.plate(TINT, [[-0.5, -0.62], [0.5, -0.62], [0.5, -0.82], [-0.5, -0.82]], (u, v) => [1, v, u]); b.both((s) => b.plate(TINT, [[0.05, 0], [0.4, -0.05], [0.72, -0.21], [0.93, -0.42], [1, -0.62], [1, -0.82], [0.05, -0.82]], (x, y) => [x, y, s * 0.499])); } },
  hangWood: { years: Y(1850, 1925), label: 'Hanging shop sign', c: 'd', part: true, sign: [0.95, 0.5], build: (b) => blade(b, 0.95, 0.5, TINT, m(0xb08a3c, 0.4, 0.4)) },
  hangEnamel: { years: Y(1925, 1975), label: 'Enamel shop sign', c: 'd', part: true, sign: [1.05, 0.55], build: (b) => blade(b, 1.05, 0.55, m(0xffffff, 0.25, 0, { s: 1 }), WHITE) },
  hangBox: { years: Y(1975, 2025), label: 'Lit box sign', c: 'm', part: true, sign: [1.1, 0.62], build: (b) => { b.box(MAT.alu, [0.7, 0, 0], [1.14, 0.66, 0.16]); b.box(m(0xffffff, 0.35, 0, { s: 1, e: 0.35 }), [0.7, 0, 0], [1.06, 0.58, 0.19]); b.both((s) => b.cyl(MAT.steel, [0, s * 0.2, 0], [0.15, s * 0.2, 0], 0.025, 0.025, 6)); } },
  hangBlade: { years: Y(2025), label: 'Blade sign', c: 'm', part: true, sign: [0.8, 0.5], build: (b) => { b.box(TINT, [0.5, 0, 0], [0.8, 0.5, 0.06], { r: 0.01 }); b.cyl(MAT.trim, [0, 0.29, 0], [0.92, 0.29, 0], 0.014, 0.014, 6); b.both((s) => b.box(MAT.trim, [0.5 + s * 0.3, 0.265, 0], [0.02, 0.05, 0.02])); } },
  // the streetcar stop post and the bus shelter belong to the transit builder
};

const geos = new Map();
export function geometryOf(name, lod = 0) {
  const k = name + lod; let g = geos.get(k); if (g) return g;
  const b = new Builder(lod), hold = new THREE.Group(); FURN[name].build(b); b.g = []; b.mesh(hold, name); g = hold.children[0].geometry; g.computeBoundingBox(); g.computeBoundingSphere(); geos.set(k, g); return g;
}

// One material for all of it. aRM: roughness, metalness, glow (1 = lit at dusk, 3 = always lit), slot (1 = takes the instance tint, 5 = wire mesh).
let _mat;
export function furnitureMaterial() {
  if (_mat) return _mat;
  const M = _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  M.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    const v = (at, c) => { s.vertexShader = s.vertexShader.replace(`#include <${at}>`, `#include <${at}>\n${c}`); }, f = (at, c) => { s.fragmentShader = s.fragmentShader.replace(`#include <${at}>`, `#include <${at}>\n${c}`); };
    v('common', 'attribute vec4 aRM; varying vec4 vRM; varying vec3 vWN; varying vec3 vWq; varying vec2 vMq;');
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_BATCHING_COLOR\nif (aRM.w > .5 && aRM.w < 1.5) vColor *= getBatchingColor(getIndirectIndex(gl_DrawID));\n#endif');
    v('begin_vertex', 'vRM = aRM; vWN = normal; vec4 wq_ = vec4(position, 1.); vMq = position.zy;\n#ifdef USE_BATCHING\nmat3 bm_ = mat3(batchingMatrix); vWN = normalize(bm_ * normal); wq_ = batchingMatrix * wq_;\n#endif\nvWq = (modelMatrix * wq_).xyz;');
    f('common', GLSL_NOISE + 'varying vec4 vRM; varying vec3 vWN; varying vec3 vWq; varying vec2 vMq;');
    f('color_fragment', `
      if (vRM.w > 4.5) { // woven wire: the pattern is drawn close up and turns into an even screen far away, so it never shimmers
        vec2 q = vec2(vMq.x + vMq.y, vMq.x - vMq.y) / .085; vec2 w = max(fwidth(q), vec2(1e-4)); vec2 d = abs(fract(q) - .5); float wire = max(st(d.x, .43, w.x), st(d.y, .43, w.y)), far = smoothstep(.25, .8, max(w.x, w.y)); diffuseColor.a = mix(wire, .24, far); 
        float dth = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))); if (diffuseColor.a < mix(.5, dth, far)) discard; diffuseColor.a = 1.; }
      float wn_ = texture2D(uNoise, vec2((vWq.x + vWq.z) / 1.7, (vWq.x - vWq.z) / 1.9 + vWq.y / 2.6)).b, wf_ = texture2D(uNoise, vec2((vWq.x + vWq.z) * 1.7, (vWq.x - vWq.z) * .6 + vWq.y * .22)).b; diffuseColor.rgb *= (.8 + .4 * wn_) * mix(1., .75 + .5 * wf_, clamp(vRM.x * 1.4 - .6, 0., 1.));
      float sn_ = smoothstep(.3, .6, uSnow * smoothstep(.35, .8, normalize(vWN).y) + (wn_ - .5) * .3) * step(vRM.w, 4.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .86, .92), sn_);
      if (uConf > 0.) diffuseColor.rgb = confTint(diffuseColor.rgb, 2.);`);
    f('roughnessmap_fragment', 'roughnessFactor = mix(vRM.x, .9, sn_);'); f('metalnessmap_fragment', 'metalnessFactor = vRM.y * (1. - sn_);');
    f('emissivemap_fragment', 'float on_ = vRM.z > 1.5 ? 1. + .9 * uNight : vRM.z * (.05 + 3.2 * smoothstep(.3, .8, uNight)); totalEmissiveRadiance += vColor * on_ * (1. - sn_);');
  };
  M.customProgramCacheKey = () => 'furniture'; return M;
}

let _dm;   // shadows: the open wire mesh casts none, its posts and rails do
export function furnitureDepth() {
  if (_dm) return _dm; _dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  _dm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRM;').replace('#include <project_vertex>', '#include <project_vertex>\nif (aRM.w > 4.5) gl_Position = vec4(2., 2., 2., 1.);'); }; _dm.customProgramCacheKey = () => 'furn-depth'; return _dm;
}

// ---- lettering: one glyph sheet, two faces, every sign in one mesh ----
const CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&-.\' ', CW = 64, CHH = 80; let _gl;
function glyphs() {
  if (_gl) return _gl;
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d', { willReadFrequently: true }), adv = [[], []]; c.fillStyle = '#fff'; c.textBaseline = 'alphabetic'; c.textAlign = 'center';
  ['600 62px Georgia, "Times New Roman", serif', '700 60px "Helvetica Neue", Arial, sans-serif'].forEach((font, f) => { c.font = font; for (let i = 0; i < CH.length; i++) { const w = c.measureText(CH[i]).width, k = Math.min(1, (CW - 8) / w), n = i + f * 48; c.save(); c.translate((n % 16 + 0.5) * CW, (Math.floor(n / 16) + 1) * CHH - 17); c.scale(k, 1); c.fillText(CH[i], 0, 0); c.restore(); adv[f][i] = (w * k + 3) / 46; } });
  const d = c.getImageData(0, 0, 1024, 512); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; }
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), 1024, 512); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return (_gl = { t, adv });
}
let _tm;
export class Lettering {
  constructor(max = 2400) {
    const g = this.g = new THREE.BufferGeometry(), I = new Uint16Array(max * 6); for (let i = 0; i < max; i++) I.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6);
    this.max = max; this.n = 0; this.a = { position: [3], normal: [3], color: [3], uv: [2] }; for (const k in this.a) { const at = new THREE.BufferAttribute(new Float32Array(max * 4 * this.a[k][0]), this.a[k][0]); at.usage = THREE.DynamicDrawUsage; g.setAttribute(k, at); this.a[k] = at; } g.setIndex(new THREE.BufferAttribute(I, 1));
    _tm = _tm || (() => { const M = new THREE.MeshStandardMaterial({ map: glyphs().t, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); M.onBeforeCompile = (s) => { s.uniforms.uNight = U.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .05 * uNight;'); }; M.customProgramCacheKey = () => 'furn-text'; return M; })();
    this.mesh = new THREE.Mesh(g, _tm); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 1; this.mesh.name = 'furniture lettering';
  }
  begin() { this.n = 0; }
  // center p, facing n (level), letters h tall, squeezed to fit w. face 0 serif, 1 sans
  put(str, p, n, h, w, col, face = 1) {
    const G = glyphs(), adv = G.adv[face], ix = [...str.toUpperCase()].map((c) => CH.indexOf(c)).filter((i) => i >= 0); let L = 0; for (const i of ix) L += adv[i] * h; const k = Math.min(1, w / L), ux = n[2], uz = -n[0]; let x = -L * k / 2; _c.set(col);
    for (const i of ix) {
      const a = adv[i] * h * k; if (CH[i] !== ' ' && this.n < this.max) {
        const q = i + face * 48, cx = (q % 16) * CW, cy = Math.floor(q / 16) * CHH, hw = CW / 46 * h * k / 2, y0 = p[1] - h / 2 - 17 / 46 * h + 0.02 * h, y1 = y0 + CHH / 46 * h, m = x + a / 2, o = this.n++ * 4, u0 = cx / 1024, u1 = (cx + CW) / 1024, v0 = (cy + CHH) / 512, v1 = cy / 512;
        [[-hw, y0, u0, v0], [hw, y0, u1, v0], [hw, y1, u1, v1], [-hw, y1, u0, v1]].forEach(([d, y, u, v], j) => { this.a.position.setXYZ(o + j, p[0] + ux * (m + d), y, p[2] + uz * (m + d)); this.a.normal.setXYZ(o + j, n[0], n[1], n[2]); this.a.color.setXYZ(o + j, _c.r, _c.g, _c.b); this.a.uv.setXY(o + j, u, v); });
      } x += a;
    }
  }
  end() { this.g.setDrawRange(0, this.n * 6); for (const k in this.a) this.a[k].needsUpdate = true; this.mesh.visible = this.n > 0; }
}
const _c = new THREE.Color();

export function makeFurniture(_T, name, o = {}) {
  const F = FURN[name], g = new THREE.Group(); g.name = name; const geo = geometryOf(name, o.lod || 0); let use = geo;
  if (o.tint !== undefined) { use = geo.clone(); const c = use.attributes.color, a = use.attributes.aRM, t = new THREE.Color(o.tint); for (let i = 0; i < c.count; i++) if (a.getW(i) === 1) c.setXYZ(i, c.getX(i) * t.r, c.getY(i) * t.g, c.getZ(i) * t.b); }
  const w = new THREE.Mesh(use, furnitureMaterial()); w.customDepthMaterial = furnitureDepth(); w.castShadow = w.receiveShadow = true; g.add(w); const T = [...(F.text || []), ...(o.text || [])];
  if (T.length) { const L = new Lettering(120); L.begin(); for (const t of T) L.put(t.s, t.p, t.n, t.h, t.w, t.c, t.f); L.end(); g.add(L.mesh); }
  g.userData = { ...g.userData, name, label: F.label, years: F.years, c: F.c, src: 'data/research/period-kit.json', snow: true, lamp: F.lamp }; return g;
}
// what a sign or awning looks like by year: [background, letters, face]
export const SIGNS = {
  1850: { kind: 'hangWood', words: ['TAVERN', 'STORE', 'SMITH', 'BOOTS', 'SADDLER', 'GRAIN', 'BAKER'], cols: [[0x26382c, 0xd9b45a], [0x1f1c1a, 0xd9b45a], [0xe4dcc4, 0x1c1c1c]], f: 0 },
  1875: { kind: 'hangWood', words: ['DRY GOODS', 'HARNESS', 'GROCER', 'BAKERY', 'DRUGS', 'COAL', 'BOOTS', 'TAILOR'], cols: [[0x1f2a24, 0xd9b45a], [0x3a1614, 0xd9b45a], [0x1b1b1d, 0xe4dcc4]], f: 0 },
  1900: { kind: 'hangWood', words: ['PHARMACY', 'BAKERY', 'GROCER', 'BARBER', 'CIGARS', 'HARDWARE', 'LAUNDRY', 'ICE CREAM'], cols: [[0x14263a, 0xd9b45a], [0x3a1614, 0xe4dcc4], [0x1f2a24, 0xd9b45a]], f: 0 },
  1925: { kind: 'hangEnamel', words: ['DRUGS', 'BAKERY', 'MARKET', 'BARBER', 'RADIO', 'SHOES', 'LUNCH', 'CIGARS'], cols: [[0x1c3a6a, 0xf0ede2], [0x8c1f1a, 0xf0ede2], [0xe8e3d2, 0x1c1c1c]], f: 1 },
  1950: { kind: 'hangEnamel', words: ['DINER', 'CLEANERS', 'DRUGS', 'TELEVISION', 'SHOES', 'BAKERY', 'LUNCH', 'HARDWARE'], cols: [[0x9c1f1a, 0xf4f0e2], [0x1f5a4a, 0xf4f0e2], [0xf0e6c4, 0x8c1f1a]], f: 1 },
  1975: { kind: 'hangBox', words: ['PIZZA', 'RECORDS', 'LIQUORS', 'CLEANERS', 'SUBS', 'LAUNDROMAT', 'DONUTS', 'STEREO'], cols: [[0xf0ead8, 0xa8201c], [0xe8b030, 0x1c1c1c], [0xf4f2ea, 0x1f4a8a]], f: 1 },
  2000: { kind: 'hangBox', words: ['VIDEO', 'PIZZA', 'NAILS', 'PHONE CARDS', 'NOODLES', 'CAFE', 'MARKET', 'COPIES'], cols: [[0xf4f2ea, 0x1f4a8a], [0xf4f2ea, 0xa8201c], [0x1f6a4a, 0xf4f2ea]], f: 1 },
  2025: { kind: 'hangBlade', words: ['COFFEE', 'NOODLES', 'YOGA', 'BAKERY', 'TACOS', 'BIKES', 'BUBBLE TEA', 'VINTAGE'], cols: [[0x1a1c1e, 0xf2efe6], [0x2c4a42, 0xf2efe6], [0xf2efe6, 0x1a1c1e]], f: 1 },
};
export const AWNINGS = [0x7a2420, 0x2f4a38, 0x2a3f5e, 0x8a5a20, 0x5a2a3a];
export const NAMES = { 1900: [0xe6e0cf, 0x1c1c1c, 0], 1925: [0x1c2f52, 0xf0ede2, 1], 1950: [0xe9e6da, 0x1c1c1c, 1], 1975: [0x1f5a3c, 0xf4f4ee, 1], 2000: [0x1a5c3e, 0xf4f4ee, 1], 2025: [0x146043, 0xf8f8f4, 1] };
