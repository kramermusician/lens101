// People. One part-based figure, dressed for its year, with natural poses, plus an instanced crowd.
// No real person is depicted. Skin tones, builds, ages and heights vary in every year.
//
//   const p = makePerson(THREE, {year: 1925, sex: 'f', winter: true, lod: 0, seed: 7});
//   p.userData.pose('walk', {u});            u is the step cycle 0..1; one cycle covers userData.stride meters
//   p.userData.pose('sit' | 'bike' | 'paddle' | 'stand' | 'ride', {...})
//   const c = makeCrowd(THREE, 1925, {count: 200, winter: false});
//   c.begin(); c.put(id, {x, y, z, h, clip: 'walk', u}); c.end();    h turns from +x toward -z, like rotation.y
//
// Silhouettes follow data/research/period-kit.json (women's shapes there come from the FIT timeline).
import * as THREE from 'three';
import { Builder, MAT, V3, node, lerp, clamp, curve, smooth, reach, reach2, footPath, bake } from './kit.js';

const cl = (c, o) => ({ c, r: 0.92, m: 0, ...o });
export const SKIN = [0xf0cdb4, 0xe5b797, 0xd9a27c, 0xc68a62, 0xa66e48, 0x855234, 0x643b27, 0x4a2b1f];
const HAIR = [0x17120f, 0x2a1b13, 0x46301f, 0x6b4a2c, 0x9a7440, 0xb9b4ac, 0x7a3b20];

// lower: trousers {w: hem width}, skirt {hem: fraction of height above ground, r: hem radius, dome|bell|bustle|line}
// top: coat length 'hip' | 'thigh' | 'knee'; open: shows a shirt; puff: quilted
const O = {
  // 1850
  m1850work: { sex: 'm', coat: 'hip', open: 1, vest: 1, trouser: 0.034, hat: 'wide', boots: 1, c1: [0x4a4034, 0x5b5342, 0x39424a, 0x6a5b44], c2: [0x4d463b, 0x6b6250, 0x2e2c2b] },
  m1850town: { sex: 'm', coat: 'knee', open: 1, vest: 1, trouser: 0.032, hat: 'top', c1: [0x1d1d21, 0x2a2622, 0x25303a, 0x3a2f28], c2: [0x3b3a3c, 0x6d675c, 0x25242a] },
  drover: { sex: 'm', coat: 'thigh', smock: 1, trouser: 0.036, hat: 'wide', boots: 1, c1: [0xb8ab90, 0x8b8069, 0x6b6e62], c2: [0x4a4236, 0x39352f] },
  f1850: { sex: 'f', skirt: { hem: 0.015, r: 0.30, k: 'dome' }, waist: 0.8, hat: 'bonnet', hair: 'bun', c1: [0x5b3a45, 0x3c4a5e, 0x6b5a3a, 0x4a5a45, 0x7a4e3c], c2: 1 },
  f1850shawl: { sex: 'f', skirt: { hem: 0.015, r: 0.27, k: 'dome' }, waist: 0.82, hat: 'bonnet', hair: 'bun', shawl: 0x8a7a62, apron: 1, c1: [0x4a4a55, 0x6a5444, 0x46543f], c2: 1 },
  // 1875
  m1875: { sex: 'm', coat: 'thigh', open: 1, vest: 1, trouser: 0.034, hat: 'bowler', c1: [0x222126, 0x44392e, 0x4a4b4d, 0x2b3440], c2: [0x3f3d3d, 0x5b5346, 0x2a2a30] },
  f1875: { sex: 'f', skirt: { hem: 0.012, r: 0.17, k: 'bustle' }, waist: 0.76, hat: 'small', hair: 'bun', c1: [0x513142, 0x2f4450, 0x5b4a2f, 0x3b3340, 0x6a3a32], c2: 1 },
  // 1900
  m1900: { sex: 'm', coat: 'hip', open: 1, vest: 1, trouser: 0.032, hat: 'boater', c1: [0x23252b, 0x3d3a38, 0x54493b, 0x2c3646], c2: 1 },
  m1900work: { sex: 'm', coat: 'none', vest: 1, sleeves: 0xd8d2c2, trouser: 0.036, hat: 'flat', boots: 1, c1: [0x3a3531, 0x4d4637, 0x2e3236], c2: [0x3d3a36, 0x51493d] },
  f1900: { sex: 'f', skirt: { hem: 0.02, r: 0.165, k: 'bell' }, waist: 0.76, blouse: 1, hat: 'big', hair: 'puff', c1: [0xe6e0d0, 0xd9dbe0, 0xd6c7b0, 0xb9c4cc], c2: [0x25272d, 0x46362d, 0x2f3b4c, 0x4b4b45] },
  // 1925
  m1925: { sex: 'm', coat: 'hip', open: 1, vest: 1, trouser: 0.040, hat: 'fedora', c1: [0x55524d, 0x5a4634, 0x2b3142, 0x3f403f], c2: 1 },
  m1925cap: { sex: 'm', coat: 'hip', open: 1, trouser: 0.040, hat: 'flat', c1: [0x63584a, 0x3c4048, 0x6d6350], c2: [0x4c453b, 0x33353a, 0x5d574b] },
  f1925: { sex: 'f', skirt: { hem: 0.24, r: 0.118, k: 'line' }, drop: 1, waist: 0.98, hat: 'cloche', hair: 'bob', c1: [0x8a4a4a, 0x35586a, 0xb59a63, 0x55704f, 0x6b4d78, 0x2d2f38], c2: 1 },
  // 1950
  m1950: { sex: 'm', coat: 'hip', open: 1, tie: 0x6b2027, trouser: 0.044, hat: 'fedora', c1: [0x5b5d60, 0x4f4338, 0x2e3544, 0x7a7365], c2: 1 },
  m1950work: { sex: 'm', coat: 'waist', trouser: 0.042, hat: 'flat', c1: [0x54492f, 0x34465c, 0x6c3a2f, 0x55614f], c2: [0x3a4350, 0x5b5343] },
  f1950: { sex: 'f', skirt: { hem: 0.21, r: 0.21, k: 'full' }, waist: 0.76, hat: 'pillbox', hair: 'wave', c1: [0x9a3b3f, 0x2f5a7a, 0x4f7a5c, 0xd2b48a, 0x35363f, 0xb8c0c8], c2: 1 },
  k1950: { sex: 'm', coat: 'none', stripe: 1, trouser: 0.036, c1: [0xb8433a, 0x3f6c9a, 0xd8c890, 0x5a8a5e], c2: [0x3a5070, 0x4a5a70] },
  // 1975
  m1975: { sex: 'm', coat: 'none', collar: 1, trouser: 0.064, flare: 1, hair: 'mid', c1: [0xb5651d, 0x7a8a3a, 0x8c3b2e, 0xd8c69a, 0x3e6a7c, 0x6a4a36], c2: [0x35507a, 0x5b4632, 0x8a7a58, 0x4a3a40] },
  m1975jacket: { sex: 'm', coat: 'hip', open: 1, collar: 1, trouser: 0.062, flare: 1, hair: 'afro', c1: [0x6b4a2c, 0x3d5170, 0x7a5a3a], c2: [0x35507a, 0x3a3540, 0x7a6a4c] },
  f1975: { sex: 'f', coat: 'none', neck: 1, waist: 0.86, trouser: 0.068, flare: 1, hair: 'long', c1: [0xc9702a, 0x8a3a55, 0xe0d4b4, 0x4f7a50, 0xb8a040], c2: [0x35507a, 0x6a4a34, 0x5a6a4a] },
  f1975skirt: { sex: 'f', coat: 'none', waist: 0.84, skirt: { hem: 0.31, r: 0.13, k: 'line' }, bootsHi: 1, hair: 'long', c1: [0xd8cba8, 0xa8482f, 0x5a7a88], c2: [0x7a4a2c, 0x4a5a3c, 0x8a3a3a] },
  // 2000
  m2000: { sex: 'm', coat: 'none', loose: 1, trouser: 0.050, hat: 'ball', c1: [0x34466b, 0x8a8d90, 0xa03030, 0x2f5a46, 0xe2e0da, 0x26272b], c2: [0x4a6288, 0x6d7f9a, 0x9a8a68] },
  m2000fleece: { sex: 'm', coat: 'waist', loose: 1, pack: 0x23262c, trouser: 0.048, c1: [0x2f4a6a, 0x4a5a4a, 0x6a2f33, 0x55585c], c2: [0x44597c, 0x9a8c6c, 0x35373c] },
  f2000: { sex: 'f', coat: 'none', waist: 0.86, trouser: 0.050, hair: 'pony', c1: [0x7a94b0, 0xb85a6a, 0xe6e2dc, 0x2b2c33, 0x6a8a6a], c2: [0x3a5078, 0x26272c, 0x5c7396] },
  // 2025
  m2025: { sex: 'm', coat: 'waist', hood: 1, trouser: 0.032, c1: [0x3a3d42, 0x6a7076, 0x36503f, 0x24262b, 0xb8a98c], c2: [0x24262b, 0x35465c, 0x5a5b52] },
  m2025tee: { sex: 'm', coat: 'none', loose: 1, trouser: 0.034, pack: 0x2a3138, hair: 'curl', c1: [0xe4e2dc, 0x2f3035, 0x5a7a90, 0x9a6a4a, 0x6b7a5a], c2: [0x2a2d33, 0x6b6656, 0x3c4d63] },
  f2025: { sex: 'f', coat: 'none', waist: 0.86, trouser: 0.028, hair: 'pony', c1: [0x8a9a8a, 0xc9b8a8, 0x4a4f6a, 0x25262b, 0xb06a5a], c2: [0x202126, 0x34373f, 0x4a4450] },
  f2025wide: { sex: 'f', coat: 'waist', waist: 0.9, trouser: 0.058, hair: 'long', bag: 0xb79c78, c1: [0xd8cdb8, 0x6a7a62, 0x3a3c44, 0xa8b4c0], c2: [0x5a6f8c, 0x2c2e34, 0xb8ab90] },
  f2025scarf: { sex: 'f', coat: 'thigh', waist: 0.92, trouser: 0.046, hat: 'headscarf', c1: [0x4a5a70, 0x7a5a5a, 0x3a3d45, 0x8a8068], c2: [0x2a2c32, 0x4b5668], c4: [0x8a9aa8, 0xb89a8a, 0x3a4a5a, 0xc8bca4] },
};
// Winter versions: a coat on everyone, gloves, tall boots and warm hats over the same silhouettes.
// over: how far down the skirt the coat reaches (0 waist .. 1 hem). What people wore is inferred from the period kit.
const W = {
  m1850work: { coat: 'knee', open: 0, scarf: 0x7a3a30 }, m1850town: { open: 0, scarf: 0x8a8578 }, drover: { smock: 0, coat: 'knee', scarf: 0x5a5a48 }, f1850: { coat: 'wrap', over: 0.55, shawl: 0x6a3a35 }, f1850shawl: { coat: 'wrap', over: 0.45, apron: 0, shawl: 0x5a4a3c },
  m1875: { coat: 'knee', open: 0, scarf: 0x6b6458 }, f1875: { coat: 'wrap', over: 0.62, cape: 1, hat: 'toque' }, m1900: { coat: 'knee', open: 0, hat: 'bowler' }, m1900work: { coat: 'hip', sleeves: 0, scarf: 0x6a5a40 }, f1900: { coat: 'wrap', over: 0.7, fur: 0x3a2a20, blouse: 0, hat: 'toque' },
  m1925: { coat: 'knee', open: 0, scarf: 0x8a8070 }, m1925cap: { coat: 'knee', open: 0 }, f1925: { fur: 0x4b3525, coat: 'wrap', over: 0.93, drop: 0 }, m1950: { coat: 'knee', open: 0, scarf: 0x6f6a60 }, m1950work: { coat: 'hip', scarf: 0x7a3030 }, f1950: { fur: 0x3a2c22, hat: 'beret', coat: 'wrap', over: 0.95 }, k1950: { coat: 'hip', hat: 'beanie', scarf: 0xa03a34, stripe: 0 },
  m1975: { coat: 'hip', fur: 0xc9b48c, hat: 'beanie' }, m1975jacket: { coat: 'thigh', open: 0, scarf: 0xa85a2a, hat: 'beanie', hair: 'mid' }, f1975: { coat: 'thigh', fur: 0xd0bc94, hat: 'beanie' }, f1975skirt: { coat: 'wrap', over: 0.94, scarf: 0x8a4a3a, hat: 'toque' },
  m2000: { coat: 'hip', puff: 1, hat: 'beanie' }, m2000fleece: { coat: 'hip', puff: 1, hat: 'beanie' }, f2000: { coat: 'hip', puff: 1, scarf: 0xb8b0a4, hat: 'beanie' }, m2025: { coat: 'hip', puff: 1, hat: 'beanie' }, m2025tee: { coat: 'hip', puff: 1, hat: 'beanie' }, f2025: { coat: 'knee', puff: 1, hat: 'beanie' }, f2025wide: { coat: 'knee', scarf: 0xb06a4a, hat: 'beanie' }, f2025scarf: { coat: 'knee', puff: 1 },
};
// coat colors: men, women. Then the darker wool under a coat
const COATS = { 1850: [[0x2a2622, 0x3a2f26, 0x2e3640, 0x43413c], [0x3a2a34, 0x2b3446, 0x4a3526, 0x2f3d33]], 1875: [[0x1f2226, 0x3a2f26, 0x2e3640, 0x43413c], [0x4a2a30, 0x2b3446, 0x4a3526, 0x2f3d33]], 1900: [[0x1f2226, 0x3a332c, 0x2e3640, 0x4a463e], [0x2b2f3c, 0x4a3526, 0x2f3d33, 0x5a2a2c]], 1925: [[0x4a4640, 0x2b2f38, 0x3a2c22, 0x5a5244], [0x4b2f2a, 0x2f3a30, 0x6a5238, 0x3a2c40, 0x7a3a34]], 1950: [[0x3b3d42, 0x5a4a38, 0x2a3040, 0x6a6458], [0x7a2f33, 0x8a6c48, 0x2c3f5a, 0x3f4a3e, 0x9a8564]], 1975: [[0x5a4630, 0x2f3d55, 0x4a4f34, 0x6b3a26], [0x8a5a30, 0x6a2f3a, 0xa88c62, 0x3d4a3a]], 2000: [[0x1f2a44, 0x26272b, 0x7a2328, 0x2c4a3a, 0x4a5058], [0x26272b, 0x5a2a3c, 0x34506a, 0xa89a7c, 0x7a2328]], 2025: [[0x1e2024, 0x3a4238, 0x5a5f66, 0x23304a], [0x1e2024, 0x8a7a62, 0x4a5240, 0x7a3a30, 0x6a7078]] };
const UNDER = [0x2a2a30, 0x3a2e28, 0x2f3640, 0x3d3a36];
// an outfit as worn: the plain one, or its winter version
function dress(key, year, winter) { const f = { ...O[key], ...(winter ? { ...W[key], glove: 1, wboot: 1, boots: 1, bootsHi: 0, bag: 0, c1: COATS[year][O[key].sex === 'f' ? 1 : 0] } : {}) }; if (winter && (f.c2 === 1 || f.skirt)) f.c2 = UNDER; return f; }
export const OUTFITS = {
  1850: [['m1850work', 3], ['m1850town', 2], ['f1850', 2], ['f1850shawl', 2], ['drover', 1]], 1875: [['m1875', 4], ['m1850work', 1], ['f1875', 4], ['m1900work', 1]],
  1900: [['m1900', 3], ['m1900work', 2], ['f1900', 4], ['m1875', 1]], 1925: [['m1925', 3], ['m1925cap', 2], ['f1925', 5]], 1950: [['m1950', 3], ['m1950work', 2], ['f1950', 4], ['k1950', 1]],
  1975: [['m1975', 3], ['m1975jacket', 2], ['f1975', 3], ['f1975skirt', 2]], 2000: [['m2000', 3], ['m2000fleece', 2], ['f2000', 4]], 2025: [['m2025', 2], ['m2025tee', 2], ['f2025', 2], ['f2025wide', 2], ['f2025scarf', 1]],
};
const CHILD = { 1850: ['m1850work', 'f1850shawl'], 1875: ['m1900work', 'f1875'], 1900: ['m1900work', 'f1900'], 1925: ['m1925cap', 'f1925'], 1950: ['k1950', 'f1950'], 1975: ['m1975', 'f1975'], 2000: ['m2000', 'f2000'], 2025: ['m2025', 'f2025'] };
const DIGGER = { 1850: 'm1850work', 1875: 'm1900work', 1900: 'm1900work', 1925: 'm1925cap', 1950: 'm1950work', 1975: 'm1975jacket', 2000: 'm2000fleece', 2025: 'm2025' };
export const YEARS = [1850, 1875, 1900, 1925, 1950, 1975, 2000, 2025];
const yr = (y) => YEARS.reduce((a, q) => (Math.abs(q - y) < Math.abs(a - y) ? q : a), 1850);
const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = (r, a) => a[Math.floor(r() * a.length)];
function weighted(r, L) { let t = r() * L.reduce((s, q) => s + q[1], 0); for (const q of L) if ((t -= q[1]) <= 0) return q[0]; return L[0][0]; }

// opts: year, outfit (key of O), sex, age 'adult' | 'child' | 'old', build 0..1, height (m), skin, hair, colors [c1, c2, skin, hair], winter, lod, seed, paddle
export function makePerson(_T, opts = {}) {
  const year = yr(opts.year ?? 2025), r = rng((opts.seed ?? 1) * 7919 + year), age = opts.age || 'adult', lod = opts.lod || 0;
  let key = opts.outfit; if (!key) { if (age === 'child') key = CHILD[year][opts.sex === 'f' ? 1 : opts.sex === 'm' ? 0 : r() < 0.5 ? 1 : 0]; else { const L = OUTFITS[year].filter((q) => !opts.sex || O[q[0]].sex === opts.sex); key = weighted(r, L.length ? L : OUTFITS[year]); } }
  const winter = opts.winter ?? !!(globalThis.G && globalThis.G.snow), f = dress(key, year, winter), fem = f.sex === 'f', child = age === 'child';
  const H = opts.height ?? (child ? 1.22 + r() * 0.2 : (fem ? 1.62 : 1.74) + (r() - 0.5) * 0.12 - (year < 1925 ? 0.03 : 0)), bd = opts.build ?? 0.2 + r() * 0.6;
  const C = opts.colors || [], c1 = C[0] ?? pick(r, f.c1), c2 = C[1] ?? (f.c2 === 1 ? c1 : pick(r, f.c2)), sk = C[2] ?? opts.skin ?? pick(r, SKIN), hc = C[3] ?? opts.hair ?? (f.c4 ? pick(r, f.c4) : age === 'old' ? 0xc4c0b8 : pick(r, HAIR.slice(0, 5)));
  const A = cl(c1, { s: 1 }), A2 = cl(c1, { s: 1, k: 0.72 }), B = cl(c2, { s: 2 }), S = { c: sk, r: 0.62, m: 0, s: 3 }, HR = { c: hc, r: 0.75, m: 0, s: 4 }, SH = cl(f.vest || f.open ? 0xe4dfd2 : 0xe8e6e0), shoe = f.wboot ? { c: year >= 1975 ? 0x3a2e24 : 0x1c1815, r: 0.55, m: 0 } : { c: year >= 2000 ? 0xd4d3cf : 0x211a16, r: year >= 2000 ? 0.7 : 0.45, m: 0 }, GL = f.glove ? cl(0x2b2826) : S;
  const root = new THREE.Object3D(); root.name = 'person';
  const hipY = 0.53 * H, pelvis = node(root, 0, hipY, 0, 'pelvis'), spine = node(pelvis, 0, 0.055 * H, 0, 'spine'), head = node(spine, 0.004 * H, 0.272 * H, 0, 'head');
  const thk = lerp(0.9, 1.22, bd), sw = (fem ? 0.092 : 0.106) * (child ? 0.95 : 1) * lerp(0.97, 1.05, bd), seg = lod ? 8 : 16;
  const wst = (f.waist || 1) * lerp(0.96, 1.18, bd), coatT = f.puff ? 1.22 : f.coat && f.coat !== 'none' ? 1.1 : 1.02;
  // cross sections of the body: height -> half width, half depth, center offset (all fractions of H)
  const T = fem ? [[-0.05, 0.095, 0.068, -0.004], [0.0, 0.092, 0.064, -0.004], [0.065, 0.076 * wst, 0.054 * wst, 0], [0.13, 0.082, 0.066, 0.006], [0.165, 0.084, 0.07, 0.008], [0.202, 0.094, 0.054, 0], [0.222, 0.078, 0.047, -0.002], [0.236, 0.05, 0.04, -0.003], [0.247, 0.034, 0.034, -0.003]]
    : [[-0.05, 0.09, 0.064, 0], [0.0, 0.088, 0.063, 0], [0.065, 0.086 * wst, 0.064 * wst, 0.002], [0.13, 0.094, 0.07, 0.002], [0.175, 0.098, 0.068, 0], [0.203, 0.107, 0.057, -0.003], [0.223, 0.09, 0.05, -0.004], [0.237, 0.056, 0.042, -0.004], [0.248, 0.036, 0.036, -0.004]];
  const CW = curve(T.map((q) => [q[0], q[1]])), CD = curve(T.map((q) => [q[0], q[2]])), CX = curve(T.map((q) => [q[0], q[3]]));
  const ring = (y, w, d, xo, n = seg) => Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 0.86; return [(xo + Math.sign(c) * Math.abs(c) ** e * d) * H, y * H, Math.sign(s) * Math.abs(s) ** e * w * H]; });
  const front = (y, z, off = 0.004) => { const w = CW(y) * thk * coatT, d = CD(y) * thk * coatT; return [(CX(y) + d * Math.sqrt(Math.max(0, 1 - (z / w) ** 2)) + off) * H, y * H, z * H]; };
  let b = new Builder(lod);
  // torso
  const ys = lod ? [-0.05, 0.03, 0.065, 0.15, 0.205, 0.234, 0.248] : [-0.05, -0.02, 0.01, 0.04, 0.065, 0.09, 0.12, 0.15, 0.175, 0.2, 0.218, 0.234, 0.248];
  const torsoMat = f.sleeves ? cl(c1, { s: 1 }) : A;
  if (f.puff && !lod) { const R = []; for (let i = 0; i <= 24; i++) { const y = lerp(-0.05, 0.236, i / 24), p = 1 + 0.05 * Math.abs(Math.sin(i / 24 * Math.PI * 6)); R.push(ring(y, CW(y) * thk * coatT * p, CD(y) * thk * coatT * p, CX(y))); } b.loft(torsoMat, R, { cap: true, crease: 80 }); }
  else b.loft(torsoMat, ys.map((y) => ring(y, CW(y) * thk * coatT, CD(y) * thk * coatT, CX(y))), { cap: true, crease: 80 });
  // front details
  const strip = (mat, y0, y1, w0, w1, off, n = lod ? 1 : 4) => b.grid(mat, (u, v) => front(lerp(y0, y1, u), lerp(w0, w1, u) * (v * 2 - 1), off), n, lod ? 1 : 2);
  if (f.open) { strip(SH, f.vest ? 0.13 : 0.07, 0.24, 0.006, 0.026, 0.004); if (f.vest) strip(A2, 0.02, 0.14, 0.022, 0.010, 0.002); if (f.tie || year >= 1900 && year < 1960) strip(cl(f.tie || 0x3a2d33), 0.1, 0.236, 0.007, 0.004, 0.009); if (!lod) b.both((s) => b.grid(A2, (u, v) => front(lerp(0.12, 0.236, u), s * (lerp(0.006, 0.026, u) + v * 0.018 * Math.sin(Math.PI * (0.25 + u * 0.7))), 0.008), 4, 1)); }
  else if (f.coat && f.coat !== 'none' && !lod) { strip(A2, -0.05, 0.22, 0.0018, 0.0018, 0.004); if (year < 1990 && !fem) for (let i = 0; i < 4; i++) { const q = front(0.02 + i * 0.045, 0.012, 0.005); b.ell(cl(0x1c1814), q, [0.004, 0.006, 0.006], 6); } }
  if (f.vest && !f.open) strip(SH, 0.15, 0.24, 0.004, 0.022, 0.004);
  if (f.stripe && !lod) for (let i = 0; i < 4; i++) { const y = 0.03 + i * 0.05; b.loft(cl(0xe8e4d8), [y, y + 0.014].map((q) => ring(q, CW(q) * thk * 1.035, CD(q) * thk * 1.035, CX(q))), { crease: 80 }); }
  if (f.blouse) { b.loft(SH, [0.232, 0.262].map((q, i) => ring(q, 0.036, 0.036, -0.003))); b.loft(cl(0x2a2422), [0.055, 0.075].map((q) => ring(q, CW(q) * thk * 1.1 + 0.002, CD(q) * thk * 1.1 + 0.004, CX(q)))); }
  if (f.smock) b.loft(MAT.leather, [0.05, 0.066].map((q) => ring(q, CW(q) * thk * 1.16, CD(q) * thk * 1.16, CX(q))));
  if (f.collar || f.open && year < 1990) b.both((s) => b.box(f.open ? SH : A2, [0.024 * H, 0.246 * H, s * 0.022 * H], [0.034 * H, 0.012 * H, 0.03 * H], { rot: [s * 0.5, 0, -0.5] }));
  if (f.neck) b.loft(A, [0.235, 0.275].map((q) => ring(q, 0.037, 0.037, 0)));
  if (f.hood) { b.ell(A, [-0.04 * H, 0.235 * H, 0], [0.035 * H, 0.03 * H, 0.055 * H], 12); if (!lod) b.both((s) => b.cyl(SH, front(0.225, s * 0.018), front(0.16, s * 0.02, 0.006), 0.0022, 0.0022, 4)); }
  if (f.scarf) { b.tube(cl(f.scarf), Array.from({ length: 10 }, (_, i) => { const t = i / 10 * 6.283; return [Math.cos(t) * 0.044 * H, (0.246 + 0.006 * Math.cos(t)) * H, Math.sin(t) * 0.046 * H]; }), 0.018 * H, 8, { closed: true }); b.grid(cl(f.scarf), (u, v) => front(lerp(0.1, 0.236, u), 0.022 + (v - 0.5) * 0.034, 0.014), 3, 1); }
  if (f.fur) b.tube(cl(f.fur), Array.from({ length: 10 }, (_, i) => { const t = i / 10 * 6.283; return [(Math.cos(t) * 0.052) * H, (0.232 - 0.012 * Math.cos(t)) * H, Math.sin(t) * 0.062 * H]; }), 0.024 * H, 8, { closed: true });
  if (f.shawl || f.cape) { const c = f.cape ? cl(c1, { s: 1, k: 0.75 }) : cl(f.shawl); b.loft(c, [[0.05, 0.155, 0.098], [0.12, 0.148, 0.09], [0.18, 0.132, 0.08], [0.215, 0.1, 0.062], [0.242, 0.044, 0.04]].map((q) => ring(q[0], q[1] * lerp(1, 1.08, bd), q[2] * thk, 0)), { crease: 80 }); }
  if (f.pack) { b.box(cl(f.pack), [-0.115 * H, 0.13 * H, 0], [0.075 * H, 0.2 * H, 0.15 * H], { r: 0.03 }); if (!lod) b.both((s) => b.tube(cl(f.pack), [[-0.07 * H, 0.2 * H, s * 0.055 * H], [0, 0.246 * H, s * 0.056 * H], front(0.19, s * 0.055, 0.011), front(0.145, s * 0.059, 0.011), front(0.1, s * 0.062, 0.010), [-0.05 * H, 0.06 * H, s * 0.09 * H]], 0.009, 5)); }
  b.cyl(S, [-0.003 * H, 0.235 * H, 0], [0.006 * H, 0.31 * H, 0], 0.031 * H, 0.027 * H, 10, { open: 1 });
  b.mesh(spine);

  // head
  b = new Builder(lod); const hs = child ? 1.16 : 1.0, h = H * hs, hy = 0.066 * h;
  const HD = [[-0.064, 0.012, 0.014, 0.022], [-0.058, 0.022, 0.026, 0.017], [-0.044, fem ? 0.031 : 0.034, 0.037, 0.010], [-0.026, 0.038, 0.045, 0.005], [-0.004, 0.0425, 0.051, 0.001], [0.018, 0.0435, 0.054, -0.002], [0.038, 0.040, 0.050, -0.004], [0.054, 0.029, 0.037, -0.006], [0.064, 0.012, 0.016, -0.007]];
  const hr = (q, g = 1) => Array.from({ length: seg }, (_, i) => { const t = i / seg * Math.PI * 2; return [(q[3] + Math.cos(t) * q[2] * g) * h, hy + q[0] * h, Math.sin(t) * q[1] * g * h]; });
  b.loft(S, (lod ? HD.filter((_, i) => i !== 1 && i !== 3 && i !== 6) : HD).map((q) => hr(q)), { cap: true, crease: 85 });
  b.loft(S, [[0.045, 0.012, 0.005], [0.058, -0.012, 0.0085], [0.0615, -0.018, 0.008], [0.048, -0.024, 0.005]].map(([x, y, w]) => [[x * h, hy + y * h, 0], [(x - 0.014) * h, hy + (y - 0.001) * h, w * h], [(x - 0.014) * h, hy + (y - 0.001) * h, -w * h]]), { cap: true, crease: 70 });
  if (!lod) b.both((s) => {
    b.ell(cl(0xece8e2), [0.0448 * h, hy + 0.002 * h, s * 0.0168 * h], [0.004 * h, 0.0029 * h, 0.0064 * h], 8); b.ell({ c: 0x2a1c14, r: 0.3, m: 0 }, [0.0474 * h, hy + 0.002 * h, s * 0.0160 * h], [0.0018 * h, 0.0029 * h, 0.0031 * h], 8);
    b.box({ ...HR, k: 0.8 }, [0.0472 * h, hy + 0.0125 * h, s * 0.0175 * h], [0.004 * h, 0.0024 * h, 0.016 * h], { rot: [s * -0.06, s * -0.42, 0] });
    b.ell(S, [-0.004 * h, hy - 0.002 * h, s * 0.0435 * h], [0.0085 * h, 0.0145 * h, 0.004 * h], 8, { rot: [0, s * -0.35, 0.15] });
  });
  if (!lod) b.box({ c: new THREE.Color(sk).lerp(new THREE.Color(0x7a2f2c), 0.22).getHex(), r: 0.6, m: 0 }, [0.0462 * h, hy - 0.034 * h, 0], [0.005 * h, 0.0042 * h, 0.021 * h], { r: 0.002 });
  const hair = f.hair || (fem ? 'bun' : 'short');
  const cap = (x, y, rx, ry, rz) => b.ell(HR, [x * h, hy + y * h, 0], [rx * h, ry * h, rz * h], 16);
  if (f.hat !== 'headscarf') {
    if (hair === 'afro') cap(-0.012, 0.024, 0.066, 0.062, 0.064); else if (hair === 'curl') cap(-0.009, 0.024, 0.056, 0.053, 0.051); else cap(-0.0105, 0.017, 0.0545, 0.052, 0.0485);
    if (hair !== 'afro' && (!f.hat || ['bonnet', 'small', 'pillbox', 'big', 'beret'].includes(f.hat))) cap(0.002, 0.046, 0.052, 0.026, 0.0445);
    if (!lod && hair !== 'afro') b.ell(HR, [-0.022 * h, hy - 0.012 * h, 0], [0.037 * h, 0.032 * h, 0.045 * h], 12);
    if (hair === 'bun') b.ell(HR, [-0.062 * h, hy + (year < 1875 ? -0.012 : 0.02) * h, 0], [0.024 * h, 0.024 * h, 0.026 * h], 10);
    if (hair === 'puff') { b.ell(HR, [-0.006 * h, hy + 0.03 * h, 0], [0.062 * h, 0.036 * h, 0.06 * h], 14); }
    if (hair === 'bob' || hair === 'mid' || hair === 'wave') b.ell(HR, [-0.022 * h, hy - (hair === 'bob' ? 0.014 : 0.022) * h, 0], [0.042 * h, 0.044 * h, 0.053 * h], 14);
    if (hair === 'long') { b.ell(HR, [-0.028 * h, hy - 0.035 * h, 0], [0.034 * h, 0.082 * h, 0.052 * h], 14); }
    if (hair === 'pony') { b.ell(HR, [-0.066 * h, hy + 0.012 * h, 0], [0.017 * h, 0.017 * h, 0.017 * h], 8); b.tube(HR, [[-0.07 * h, hy + 0.012 * h, 0], [-0.088 * h, hy - 0.02 * h, 0], [-0.08 * h, hy - 0.07 * h, 0]], (t) => (0.015 - 0.008 * t) * h, 7); }
    if (!fem && year <= 1900 && (year < 1900 || age === 'old') && !child && (opts.seed ?? 1) % 3 !== 1) b.ell(HR, [0.017 * h, hy - 0.047 * h, 0], [0.034 * h, 0.026 * h, 0.034 * h], 10);
  }
  hat(b, f.hat, h, hy, c1, r, hc);
  b.mesh(head);

  // arms
  const L1 = 0.168 * H, L2 = 0.15 * H, arms = [], at = lerp(0.92, 1.12, bd) * (f.puff ? 1.35 : f.coat && f.coat !== 'none' ? 1.14 : f.loose ? 1.12 : 1), slv = f.sleeves ? cl(f.sleeves) : A;
  const short = year >= 1975 && (key === 'm2025tee' || key === 'm2000') && !winter;
  for (const s of [-1, 1]) {
    const u = node(spine, -0.002 * H, 0.197 * H, s * sw * H * lerp(1, 1.06, bd), 'armU'), l = node(u, 0, -L1, 0, 'armF');
    b = new Builder(lod); const ar = (fem ? 0.0245 : 0.0275) * at * H, puffy = f.blouse || key === 'f1900' ? 1.25 : 1;
    b.ell(slv, [0, 0, 0], [ar * 1.12 * puffy, ar * 1.02, ar * 1.06], 12);
    b.tube(slv, [[0, 0, 0], [0, -L1 * 0.5, 0], [0, -L1 * (short ? 0.62 : 1), 0]], (t) => ar * (short ? 1.12 : lerp(1.06 * puffy, 0.86, t)), 10);
    if (short) b.tube(S, [[0, -L1 * 0.5, 0], [0, -L1, 0]], ar * 0.8, 10);
    b.ell(short ? S : slv, [0, -L1, 0], [ar * 0.86, ar * 0.86, ar * 0.86], 10); b.mesh(u);
    b = new Builder(lod); b.tube(short ? S : slv, [[0, 0, 0], [0, -L2 * 0.4, 0], [0, -L2 * 0.97, 0]], (t) => ar * lerp(0.86, short ? 0.55 : 0.68, t), 10);
    if (f.open && !lod) b.cyl(SH, [0, -L2 * 0.95, 0], [0, -L2 * 1.0, 0], ar * 0.64, ar * 0.62, 10);
    b.ell(GL, [0.002 * H, -L2 - 0.026 * H, 0], [0.0165 * H, 0.030 * H, 0.0095 * H], 10); if (!lod) { b.ell(GL, [0.016 * H, -L2 - 0.018 * H, s * -0.004 * H], [0.006 * H, 0.017 * H, 0.006 * H], 7, { rot: [0, 0, 0.45] }); b.ell(GL, [0.003 * H, -L2 - 0.05 * H, 0], [0.013 * H, 0.018 * H, 0.0075 * H], 8); }
    b.mesh(l); arms.push([u, l]);
    if (f.bag && s > 0) { const q = new Builder(lod); q.box(cl(f.bag), [0, -0.17 * H, 0.02 * H], [0.17 * H, 0.17 * H, 0.05 * H], { r: 0.015 }); q.tube(cl(f.bag), [[-0.05 * H, -0.09 * H, 0.02 * H], [0, 0.0, 0.02 * H], [0.05 * H, -0.09 * H, 0.02 * H]], 0.006, 5); q.mesh(l); }
  }
  // legs
  const G1 = 0.245 * H, G2 = 0.245 * H, legs = [], tr = (f.trouser || 0.034) * H, skirted = !!f.skirt, kr = skirted ? 0.028 * H : f.flare ? 0.037 * H : Math.max(0.034 * H, tr * 0.9), stock = cl(year < 1975 && year > 1910 ? 0x8a6a56 : 0x2b2526), legM = skirted ? (year > 1910 ? stock : cl(0x2b2526)) : B;
  const coatLen = f.coat === 'knee' ? 1 : f.coat === 'thigh' ? 0.6 : 0, th = (fem ? 0.051 : 0.052) * lerp(0.92, 1.14, bd) * H;
  for (const s of [-1, 1]) {
    const u = node(pelvis, 0, 0, s * 0.047 * H, 'thigh'), l = node(u, 0, -G1, 0, 'shin'), ft = node(l, 0, -G2, 0, 'foot');
    b = new Builder(lod); const k0 = skirted ? 0.66 : 1;
    b.ell(legM, [0, 0.005 * H, 0], [th * k0 * 1.1, th * k0, th * k0], 12);
    b.tube(legM, [[0, 0, 0], [0, -G1 * 0.5, 0], [0, -G1, 0]], (t) => lerp(th * k0, kr, t), 12); b.ell(legM, [0, -G1, 0], Array(3).fill(kr), 10);
    if (coatLen) b.loft(A, [[0.02, 1.22], [-0.4 * coatLen, 1.3], [-coatLen, 1.42]].map(([y, w]) => Array.from({ length: lod ? 6 : 12 }, (_, i) => { const t = i / (lod ? 6 : 12) * 6.283; return [Math.cos(t) * th * w * 1.12, y * G1 * 1.04, Math.sin(t) * th * w * 0.98 + s * 0.004 * H]; })), { crease: 80 });
    b.mesh(u);
    b = new Builder(lod); const kn = kr, hem = -G2 * 0.985;
    if (skirted) { b.tube(f.bootsHi ? MAT.tan : legM, [[0, 0, 0], [-0.004 * H, -G2 * 0.35, 0], [0, -G2 * 0.95, 0]], (t) => (t < 0.6 ? 0.033 : 0.021) * H * (f.bootsHi ? 1.12 : 1), 10); if (f.wboot) b.tube(shoe, [[0, -G2 * 0.45, 0], [0, -G2 * 0.98, 0]], (t) => lerp(0.037, 0.028, t) * H, 10); }
    else if (f.boots) { b.tube(legM, [[0, 0, 0], [0, -G2 * 0.5, 0]], kn, 10); b.tube(shoe, [[0, -G2 * 0.42, 0], [0, -G2, 0]], (t) => lerp(0.038, 0.029, t) * H, 10); }
    else b.tube(legM, [[0, 0, 0], [0, -G2 * 0.45, 0], [f.flare ? 0.008 * H : 0, hem, 0]], (t) => (f.flare ? lerp(kn, tr, t * t) : lerp(kn, tr, t)), 12);
    b.mesh(l);
    b = new Builder(lod); const fl = 0.148 * H, hl = year === 1975 ? 0.018 * H : 0, an = -0.04 * H; // foot: ankle at 0, sole at an
    b.loft(shoe, [[-0.27, 0.6, 0.55], [-0.2, 0.85, 0.95], [0.05, 0.85, 1], [0.25, 0.98, 0.7], [0.5, 1, 0.45], [0.66, 0.82, 0.36], [0.73, 0.4, 0.22]].map(([x, w, t]) => { const ww = 0.0255 * H * w, top = 0.05 * H * t; return [[x * fl, an, -ww], [x * fl, an, ww], [x * fl, an + top * 0.6, ww], [x * fl, an + top, ww * 0.45], [x * fl, an + top, -ww * 0.45], [x * fl, an + top * 0.6, -ww]]; }), { cap: true, crease: 55 });
    if (hl) b.box(MAT.woodDark, [-0.12 * fl, an - hl / 2, 0], [0.04 * H, hl, 0.045 * H]);
    b.mesh(ft); legs.push([u, l, ft]);
  }
  // skirt: a standing shape on the pelvis, and lap pieces that appear when seated
  let skirt = null; const laps = [];
  if (skirted) {
    const q = f.skirt, top = f.drop ? 0.03 : 0.12, bot = q.hem - 0.53, bus = q.k === 'bustle';
    const P = { dome: [[0, 0.075], [0.1, 0.16], [0.3, 0.235], [0.6, 0.28], [1, q.r]], bell: [[0, 0.075], [0.12, 0.098], [0.5, 0.128], [0.8, 0.14], [1, q.r]], bustle: [[0, 0.073], [0.12, 0.105], [0.4, 0.125], [0.8, 0.14], [1, q.r]], line: [[0, 0.092], [0.25, 0.106], [1, q.r]], full: [[0, 0.072], [0.18, 0.115], [0.5, 0.16], [1, q.r]] }[q.k], R = curve(P), n = lod ? 5 : 10, N = lod ? 10 : 32;
    skirt = node(pelvis, 0, 0, 0, 'skirt'); b = new Builder(lod);
    const rows = []; for (let i = 0; i <= n; i++) {
      const t = i / n, y = lerp(top, bot, t), rr = R(t) * lerp(0.97, 1.08, bd);
      rows.push(Array.from({ length: N }, (_, j) => { const a = j / N * 6.283, fold = lod || q.k === 'line' ? 0 : 0.03 * t * Math.cos(j * Math.PI) * (q.k === 'bell' ? 0.6 : 1); let d = rr * (q.k === 'line' ? 0.8 + 0.22 * t : t < 0.15 ? 0.8 : 0.96), xo = 0; if (bus && Math.cos(a) < 0) { d *= 1 + 0.75 * Math.exp(-(((t - 0.2) / 0.16) ** 2)) + 0.5 * t; } return [(xo + Math.cos(a) * d * (1 + fold)) * H, y * H, Math.sin(a) * rr * (1 + fold) * H]; }));
    }
    b.loft(B, rows, { crease: 60 }); if (q.k === 'dome' || q.k === 'full') for (const e of lod ? [] : [0.97]) b.loft({ ...B, k: 0.8 }, [e, 1].map((t) => rows[n].map((p) => [p[0] * lerp(0.985, 1.005, t), lerp(top, bot, t) * H, p[2] * lerp(0.985, 1.005, t)])), { crease: 60 });
    if (f.over) { const m = lod ? 4 : 9, K = []; for (let i = 0; i <= m; i++) { const t = i / m * f.over, rr = R(t) * lerp(0.97, 1.08, bd) * 1.05 + 0.007; K.push(Array.from({ length: N }, (_, j) => { const a = j / N * 6.283; let d = rr * (q.k === 'line' ? 0.84 + 0.2 * t : t < 0.15 ? 0.86 : 0.98); if (bus && Math.cos(a) < 0) d *= 1 + 0.75 * Math.exp(-(((t - 0.2) / 0.16) ** 2)) + 0.5 * t; return [Math.cos(a) * d * H, lerp(top, bot, t) * H, Math.sin(a) * rr * H]; })); } b.loft(A, K, { crease: 70 }); } // the coat over it
    if (f.drop) b.loft(cl(c2, { s: 2, k: 0.7 }), [0.03, 0.01].map((y) => ring(y, 0.1 * lerp(0.97, 1.08, bd), 0.085 * lerp(0.97, 1.08, bd), 0)));
    if (f.apron) b.grid(cl(0xd9d2c0), (u, v) => { const t = u * 0.85, a = (v - 0.5) * 1.5, rr = R(t) * lerp(0.97, 1.08, bd) * 1.03; return [Math.cos(a) * rr * (t < 0.15 ? 0.82 : 0.98) * H, lerp(top, bot, t) * H, Math.sin(a) * rr * H]; }, lod ? 3 : 6, lod ? 2 : 6);
    b.mesh(skirt);
    legs.forEach(([u, l], i) => {
      const s = i ? 1 : -1, w = Math.min(0.09, q.r * 0.62), a = node(u, 0, 0, 0, 'lap'); b = new Builder(lod); b.tube(B, [[0, 0.03 * H, -s * 0.01 * H], [0, -G1 * 0.5, -s * 0.01 * H], [0, -G1 * 1.04, -s * 0.01 * H]], (t) => lerp(0.075, w, t) * H, 10); b.mesh(a); laps.push(a);
      const len = clamp((0.285 - q.hem) / 0.245, 0, 0.97); if (len > 0.1) { const c = node(l, 0, 0, 0, 'lap'); b = new Builder(lod); b.tube(B, [[0, 0.02 * H, -s * 0.01 * H], [0, -G2 * len, -s * 0.01 * H]], (t) => lerp(w, w * 1.15, t) * H, 10); b.mesh(c); laps.push(c); }
    });
  }
  if (f.coat && f.coat !== 'none' && f.coat !== 'waist' && !skirted) { b = new Builder(lod); b.loft(A, [[0.03, 1.12], [-0.02, 1.16], [f.coat === 'hip' ? -0.05 : -0.03, 1.2]].map(([y, w]) => ring(y, 0.092 * thk * w, 0.066 * thk * w, 0)), { crease: 80 }); b.mesh(pelvis); }
  else { b = new Builder(lod); b.loft(B, [[0.02, 0.94], [-0.03, 0.99], [-0.06, 0.6]].map(([y, w]) => ring(y, 0.09 * thk * w, 0.064 * thk * w, 0)), { cap: true, crease: 80 }); b.mesh(pelvis); }
  let paddle = null;
  if (opts.paddle) { paddle = node(root, 0, 0, 0, 'paddle'); b = new Builder(lod); b.cyl(year < 1950 ? MAT.wood : MAT.black, [0, 0, -1.05], [0, 0, 1.05], 0.015, 0.015, 8); b.both((s) => b.ell(year < 1950 ? MAT.wood : paintc(0xd8702a), [0, 0, s * 1.0], [0.012, 0.085, 0.23], 12, { rot: [0, 0, s * 0.4] })); b.mesh(paddle); }

  let shovel = null; // blade forward along +x, grip at the origin
  if (opts.shovel) { shovel = node(root, 0, 0, 0, 'shovel'); b = new Builder(lod); const wood = year < 1925, bl = wood ? MAT.wood : year >= 2000 ? paintc(0x2a4f8a) : { c: 0x6d7276, r: 0.45, m: 0.6 }; b.cyl(MAT.wood, [0, 0, 0], [1.0, 0, 0], 0.016, 0.016, 7); b.cyl(MAT.wood, [0, 0, -0.06], [0, 0, 0.06], 0.014, 0.014, 6); b.box(bl, [1.14, -0.01, 0], [0.34, 0.02, 0.36]); b.box(bl, [0.985, 0.03, 0], [0.02, 0.09, 0.36]); b.mesh(shovel); }

  // ---- poses ----
  const inv = new THREE.Quaternion(), tmp = V3();
  const seated = (on) => { if (skirt) skirt.scale.setScalar(on ? 1e-4 : 1); laps.forEach((l) => l.scale.setScalar(on ? 1 : 1e-4)); };
  const hands = (L, pole) => { inv.copy(spine.quaternion).invert(); L.forEach((q, i) => { if (!q) return; const s = i ? 1 : -1; tmp.set(q[0], q[1], q[2]).sub(pelvis.position).sub(spine.position).applyQuaternion(inv); reach(arms[i][0], arms[i][1], tmp, pole ? V3(pole[0], pole[1], pole[2] * s) : V3(-0.35, -1, 0.45 * s), L1, L2 + 0.03 * H); }); };
  const foot = (i, t, pitch = 0, pole) => { const s = i ? 1 : -1, [u, l, ft] = legs[i]; reach(u, l, V3(t[0], t[1], t[2] ?? s * 0.05 * H).sub(pelvis.position), pole ? V3(pole[0], pole[1], pole[2] * s) : V3(1, 0.25, 0.08 * s), G1, G2); ft.quaternion.setFromEuler(new THREE.Euler(0, 0, pitch)); inv.copy(u.quaternion).multiply(l.quaternion).invert(); ft.quaternion.premultiply(inv); };
  const rest = () => { pelvis.position.set(0, hipY, 0); pelvis.rotation.set(0, 0, 0); spine.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); for (const [u, l] of arms) { u.rotation.set(0, 0, 0); l.rotation.set(0, 0, 0); } for (const [u, l, q] of legs) { u.rotation.set(0, 0, 0); l.rotation.set(0, 0, 0); q.rotation.set(0, 0, 0); } };
  const slow = skirted && f.skirt.k === 'line' ? 0.56 : skirted ? 0.68 : age === 'old' ? 0.74 : 1, stride = 0.80 * H * slow;
  const POSE = {
    stand({ u = 0 } = {}) { rest(); seated(false); const w = Math.sin(u * 6.283); spine.rotation.z = -0.02 + 0.008 * w; head.rotation.z = -0.03; head.rotation.y = 0.12 * w; pelvis.position.y = hipY - 0.004 * H; arms.forEach(([a, l], i) => { const s = i ? 1 : -1; a.rotation.set(-s * 0.09, 0, 0.02 + 0.01 * w); l.rotation.z = 0.16; }); legs.forEach(([a], i) => { a.rotation.x = -(i ? 1 : -1) * 0.02; }); foot(0, [0.02 * H, 0.04 * H, -0.052 * H]); foot(1, [-0.01 * H, 0.04 * H, 0.056 * H]); },
    walk({ u = 0 } = {}) {
      rest(); seated(false); const duty = 0.6;
      pelvis.position.y = (0.512 + (1 - slow) * 0.02 - 0.012 * Math.cos(u * 12.566 + 0.4)) * H; pelvis.rotation.y = -0.1 * slow * Math.cos(u * 6.283);
      spine.rotation.z = age === 'old' ? -0.14 : -0.045; spine.rotation.y = 0.2 * slow * Math.cos(u * 6.283); head.rotation.y = -0.1 * slow * Math.cos(u * 6.283); head.rotation.z = age === 'old' ? 0.08 : 0.01;
      legs.forEach(([a, l, ft], i) => {
        const p = (((u + i * 0.5) % 1) + 1) % 1, [x, y, sw2] = footPath(p, stride, (skirted ? 0.018 : 0.035) * H, duty), toe = p < duty ? -0.75 * smooth(0.36, duty, p) + 0.3 * (1 - smooth(0, 0.1, p)) : lerp(-0.75, 0.3, smooth(0, 0.75, sw2));
        const up = Math.max(0, -Math.sin(toe)) * 0.105 * H + Math.max(0, Math.sin(toe)) * 0.03 * H, [t1, t2] = reach2(x + Math.max(0, -toe) * 0.02 * H, -(pelvis.position.y) + (0.04) * H + y + up, G1, G2); a.rotation.z = t1; l.rotation.z = t2; ft.rotation.z = toe - t1 - t2;
      });
      arms.forEach(([a, l], i) => { const s = i ? 1 : -1, c = Math.cos((u + (i ? 0 : 0.5)) * 6.283), k = f.shawl || f.cape ? 0.35 : 1; a.rotation.set(-s * 0.09, 0, 0.04 + 0.42 * slow * c * k); l.rotation.z = 0.28 + 0.16 * c * slow + (1 - k) * 0.9; });
    },
    // seat: height of the seat surface. feet, hands: targets in the figure's own frame.
    sit({ seat = 0.45, x = 0, lean = -0.08, feet, hands: hd, pole } = {}) {
      rest(); seated(true); pelvis.position.set(x, seat + 0.052 * H, 0); spine.rotation.z = -lean; head.rotation.z = lean * 0.8;
      const fx = x + 0.27 * H; [0, 1].forEach((i) => foot(i, feet ? feet[i] : [fx, 0.04 * H, (i ? 1 : -1) * 0.06 * H], feet && feet[i][3] || 0));
      hands(hd || [[x + 0.2 * H, seat + 0.13 * H, -0.05 * H], [x + 0.19 * H, seat + 0.13 * H, 0.06 * H]], pole);
    },
    // hip [x,y], pedals [[x,y,z],[x,y,z]], grips [[x,y,z] x2], lean in radians
    bike({ hip = [0, 0.95], pedals = [[0.1, 0.3, -0.12], [0.1, 0.6, 0.12]], grips = [[0.5, 1, -0.25], [0.5, 1, 0.25]], lean = 0.3, pitch = -0.12 } = {}) {
      rest(); seated(skirted); pelvis.position.set(hip[0], hip[1] + 0.03 * H, 0); spine.rotation.z = -lean; head.rotation.z = lean * 0.85;
     
      pedals.forEach((q, i) => foot(i, [q[0] - 0.055 * H, q[1] + 0.045 * H, q[2]], pitch)); hands(grips);
    },
    // one stroke: push the blade in, lift, toss to the side, come back
    shovel({ u = 0 } = {}) {
      rest(); seated(false); const e = (a, c) => smooth(a, c, u), dig = e(0, 0.28), up = e(0.32, 0.55), toss = e(0.55, 0.68), back = e(0.78, 1), k = (a, ...q) => q.reduce((v, [w, t]) => lerp(v, w, t), a);
      const B = V3(k(0.82, [1.02, dig], [0.86, up], [0.62, toss], [0.82, back]), k(0.06, [0.03, dig], [0.48, up], [0.78, toss], [0.06, back]), k(0.0, [0, up], [0.72, toss], [0, back])), bend = k(0.34, [0.5, dig], [0.2, up], [0.1, toss], [0.34, back]);
      pelvis.position.set(-0.02 * H, (0.49 - 0.05 * bend) * H, 0); spine.rotation.set(0, -k(0, [0, up], [0.45, toss], [0, back]), -bend); head.rotation.z = bend * 0.5;
      foot(0, [0.13 * H, 0.04 * H, -0.07 * H]); foot(1, [-0.12 * H, 0.04 * H, 0.08 * H]);
      const g = V3(k(0.0, [0.06, dig], [0.0, up], [-0.04, toss], [0, back]), k(0.55, [0.5, dig], [0.56, up], [0.6, toss], [0.55, back]) * H, -0.12), d = B.clone().sub(g).normalize(), lo = g.clone().addScaledVector(d, 0.5);
      if (shovel) { shovel.position.copy(g); shovel.quaternion.setFromUnitVectors(V3(1, 0, 0), d); } hands([[g.x, g.y, g.z], [lo.x, lo.y, lo.z]]);
    },
    // astride a horse
    ride({ seat = 1.55, u = 0 } = {}) { rest(); seated(true); pelvis.position.set(-0.05, seat + 0.05 * H + 0.012 * Math.sin(u * 12.566), 0); spine.rotation.z = 0.02 + 0.03 * Math.sin(u * 12.566); [0, 1].forEach((i) => foot(i, [0.16, seat - 0.36 * H, (i ? 1 : -1) * 0.33], 0.15, [1, 0, 0.9])); hands([[0.36, seat + 0.2, -0.06], [0.36, seat + 0.2, 0.06]]); },
    // kayak or canoe: seat height, u is one full left-right stroke
    paddle({ seat = 0.12, u = 0 } = {}) {
      rest(); seated(true); pelvis.position.set(0, seat + 0.05 * H, 0); const a = u * 6.283, tw = 0.42 * Math.sin(a), roll = 0.62 * Math.cos(a); spine.rotation.set(0, tw * 0.8, -0.1); head.rotation.set(0, -tw * 0.7, 0.06);
      [0, 1].forEach((i) => foot(i, [0.42 * H, seat + 0.03 * H, (i ? 1 : -1) * 0.09 * H], 0.9, [0, 1, 0.35]));
      const c = V3(0.27 * H + 0.05 * Math.sin(a * 2), seat + 0.30 * H, 0), d = V3(-Math.sin(tw) * 0.9, -Math.sin(roll), Math.cos(roll)).normalize(); // shaft direction, left to right
      const g = 0.18 * H; hands([[c.x - d.x * g, c.y - d.y * g, c.z - d.z * g], [c.x + d.x * g, c.y + d.y * g, c.z + d.z * g]]);
      if (paddle) { paddle.position.copy(c); paddle.quaternion.setFromUnitVectors(V3(0, 0, 1), d); }
      root.userData.shaft = { c, d };
    },
  };
  root.userData = { kind: 'person', H, stride, outfit: key, year, sex: f.sex, age, hipY, eye: [0.06 * H, 0.935 * H, 0], rig: { pelvis, spine, head, arms, legs, paddle }, pose: (n, p) => { POSE[n](p); return root; }, label: 'person', c: 'imagined', length: 0.3 * H, width: 0.45, height: H };
  POSE.stand(); return root;
}
const paintc = (c) => ({ c, r: 0.4, m: 0 });
function hat(b, k, h, hy, c1, r, hc) {
  if (!k) return; const dk = cl(pick(r, [0x1d1c1e, 0x3b3028, 0x4a4a4a, 0x2b2f3a])), at = [-0.006 * h, hy + 0.028 * h, 0], P = (mat, a, o = {}) => b.lathe(mat, a.map((q) => [q[0] * h, q[1] * h]), 20, { c: at, axis: 'y', ex: 1.16, crease: 50, ...o });
  if (k === 'top') P({ ...dk, r: 0.5 }, [[0, 0.092], [0.048, 0.092], [0.046, 0.05], [0.047, 0.0], [0.072, 0.003], [0.074, 0.001], [0.047, -0.004]]);
  if (k === 'bowler') P(dk, [[0, 0.056], [0.024, 0.053], [0.041, 0.038], [0.047, 0.012], [0.048, 0], [0.062, 0.003], [0.067, 0.009], [0.064, 0.001], [0.048, -0.004]]);
  if (k === 'boater') { P(cl(0xd9c48e), [[0, 0.036], [0.047, 0.036], [0.048, 0], [0.078, 0], [0.078, -0.004], [0.048, -0.004]]); P(cl(0x22283a), [[0.0488, 0.016], [0.0492, 0.001]]); }
  if (k === 'wide') P(cl(pick(r, [0x4a3d2c, 0x6b5a3e, 0x2c2723])), [[0, 0.043], [0.028, 0.045], [0.043, 0.036], [0.048, 0.004], [0.075, 0.0], [0.094, 0.006], [0.094, 0.002], [0.048, -0.004]]);
  if (k === 'fedora') { P(dk, [[0, 0.043], [0.018, 0.05], [0.038, 0.046], [0.047, 0.004], [0.064, -0.001], [0.076, 0.004], [0.075, 0], [0.048, -0.005]]); P(cl(0x18171a), [[0.047, 0.018], [0.0485, 0.003]]); }
  if (k === 'flat') { b.ell(dk, [0.004 * h, hy + 0.043 * h, 0], [0.066 * h, 0.02 * h, 0.056 * h], 14, { rot: [0, 0, -0.16] }); b.ell(dk, [0.052 * h, hy + 0.03 * h, 0], [0.026 * h, 0.005 * h, 0.036 * h], 10, { rot: [0, 0, -0.2] }); }
  if (k === 'cloche') P(cl(c1, { s: 1, k: 0.8 }), [[0, 0.048], [0.03, 0.043], [0.046, 0.024], [0.05, -0.004], [0.053, -0.022], [0.062, -0.03]]);
  if (k === 'toque') { P(cl(pick(r, [0x3a2a20, 0x2a2422, 0x5a4636])), [[0, 0.055], [0.034, 0.052], [0.05, 0.036], [0.056, 0.012], [0.055, -0.006], [0.047, -0.012]]); }
  if (k === 'beanie') P(cl(pick(r, [0x7a2b2b, 0x2b3a4c, 0x3b3b3e, 0xb07a2a])), [[0, 0.047], [0.027, 0.043], [0.045, 0.024], [0.0495, 0.002], [0.052, 0.002], [0.052, -0.016], [0.0485, -0.016]]);
  if (k === 'beret') b.ell(cl(c1, { s: 1, k: 0.7 }), [-0.014 * h, hy + 0.052 * h, 0], [0.06 * h, 0.017 * h, 0.058 * h], 14, { rot: [0.12, 0, 0.12] });
  if (k === 'pillbox') P(cl(c1, { s: 1, k: 0.85 }), [[0, 0.044], [0.037, 0.043], [0.04, 0.018], [0.036, 0.016]], { c: [-0.014 * h, hy + 0.034 * h, 0] });
  if (k === 'ball') { const c = cl(pick(r, [0x1f2c4a, 0x7a2222, 0x25262a, 0x2f5040])); P(c, [[0, 0.043], [0.025, 0.04], [0.042, 0.024], [0.0475, 0]]); b.ell(c, [0.066 * h, hy + 0.03 * h, 0], [0.034 * h, 0.005 * h, 0.036 * h], 12, { rot: [0, 0, -0.18] }); }
  if (k === 'big') { P(cl(0x2e2a30), [[0, 0.05], [0.042, 0.048], [0.047, 0.012], [0.1, 0.014], [0.118, 0.022], [0.117, 0.016], [0.047, 0.004]], { c: [0, hy + 0.05 * h, 0], ex: 1.05 }); for (const q of [[0.03, 0.03], [0.0, 0.045], [0.04, -0.02]]) b.ell(cl(0xa05a68), [q[0] * h, hy + 0.076 * h, q[1] * h], [0.02 * h, 0.016 * h, 0.02 * h], 8); }
  if (k === 'small') { P(cl(c1, { s: 1, k: 0.6 }), [[0, 0.03], [0.026, 0.028], [0.032, 0.004], [0.05, 0.002], [0.05, -0.002]], { c: [0.012 * h, hy + 0.06 * h, 0] }); b.tube(cl(0xb8a080), [[-0.01 * h, hy + 0.08 * h, 0.02 * h], [-0.045 * h, hy + 0.1 * h, 0.024 * h], [-0.075 * h, hy + 0.07 * h, 0.022 * h]], (t) => 0.009 * h * (1 - t * 0.6), 6); }
  if (k === 'bonnet') { const c = cl(pick(r, [0xc9bda0, 0x5a4a55, 0x3c4a52, 0x8a6a4a])); b.loft(c, [[-0.062, 0.02, 0.02], [-0.05, 0.043, 0.045], [-0.01, 0.054, 0.056], [0.028, 0.058, 0.062], [0.058, 0.066, 0.072]].map(([x, w, t]) => Array.from({ length: 14 }, (_, i) => { const a = lerp(-0.85, Math.PI + 0.85, i / 13); return [(x - 0.2 * Math.max(0, -Math.sin(a)) * 0.1) * h, hy + (0.004 + Math.sin(a) * t) * h, Math.cos(a) * w * h]; })), { closed: false, cap0: true, crease: 80 }); b.both((s) => b.tube(cl(0xb8a888), [[0.02 * h, hy - 0.03 * h, s * 0.045 * h], [0.022 * h, hy - 0.07 * h, 0.002 * h]], 0.005 * h, 4)); }
  if (k === 'headscarf') { const c = { c: hc, r: 0.9, m: 0, s: 4 }; b.loft(c, [[0.066, 0.014, 0.018, -0.008], [0.055, 0.034, 0.042, -0.008], [0.036, 0.045, 0.053, -0.008], [0.005, 0.05, 0.054, -0.014], [-0.03, 0.049, 0.05, -0.016], [-0.06, 0.044, 0.05, -0.008], [-0.085, 0.058, 0.06, -0.002]].map(([y, w, d, x]) => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 6.283, ca = Math.cos(a); const open = y < 0.03 && y > -0.05 && ca > 0.55 ? 0.72 : 1; return [(x + ca * d * open) * h, hy + y * h, Math.sin(a) * w * h]; })), { crease: 80 }); }
}

// A street crowd: a few baked figures per year, thousands of possible looks. 6 to 9 draw calls in total.
export function makeCrowd(_T, year, o = {}) {
  year = yr(year); const count = o.count || 200, group = new THREE.Group(), r = rng((o.seed || 5) * 101 + year), V = []; group.name = 'crowd' + year;
  const white = [0xffffff, 0xffffff, 0xffffff, 0xffffff], add = (outfit, share, age, seed, shovel) => {
    const p = makePerson(THREE, { year, outfit, age, winter: !!o.winter, shovel, lod: 1, seed, colors: white, build: age === 'old' ? 0.6 : [0.2, 0.75, 0.4][seed % 3], height: age === 'child' ? 1.3 : undefined }), U = p.userData;
    const mesh = bake(p, shovel ? { shovel: { n: 28, fn: (u) => U.pose('shovel', { u }) } } : { walk: { n: 24, fn: (u) => U.pose('walk', { u }) }, stand: { n: 8, fn: (u) => U.pose('stand', { u }) }, sit: { n: 1, fn: () => U.pose('sit', { seat: 0.46 }) } }, shovel ? 12 : count, { cast: o.cast });
    group.add(mesh); V.push({ mesh, share, stride: U.stride, def: dress(outfit, year, !!o.winter), age, H: U.H });
  };
  OUTFITS[year].forEach(([k, s], i) => add(k, s, i === 1 ? 'old' : 'adult', i + 2)); CHILD[year].forEach((k, i) => add(k, 0.6, 'child', i + 20));
  const tot = V.reduce((s, q) => s + q.share, 0), who = [];
  for (let i = 0; i < count; i++) { let t = r() * tot, v = 0; while ((t -= V[v].share) > 0 && v < V.length - 1) v++; const d = V[v].def, a = pick(r, d.c1); who.push({ v, scale: 0.95 + r() * 0.1, colors: [a, d.c2 === 1 ? a : pick(r, d.c2), pick(r, SKIN), d.c4 ? pick(r, d.c4) : V[v].age === 'old' ? 0xc0bcb4 : pick(r, HAIR.slice(0, 5))] }); }
  const extra = o.winter ? 12 : 0; if (extra) { add(DIGGER[year], 0, 'adult', 4, true); const v = V.length - 1, d = V[v].def; for (let i = 0; i < extra; i++) who.push({ v, scale: 0.95 + r() * 0.1, colors: [pick(r, d.c1), pick(r, d.c2), pick(r, SKIN), pick(r, HAIR.slice(0, 5))] }); } // ids count .. count + 11 shovel snow
  let n = V.map(() => 0);
  return { group, count, diggers: extra, begin() { n = V.map(() => 0); }, stride: (i) => V[who[i % count].v].stride * who[i % count].scale, put(i, p) { const w = who[i % who.length], q = V[w.v]; if (n[w.v] < (i >= count ? 12 : count)) q.mesh.put(n[w.v]++, { ...p, scale: w.scale, colors: w.colors }); }, end() { V.forEach((q, i) => q.mesh.flush(n[i])); }, dispose() { V.forEach((q) => { q.mesh.geometry.dispose(); q.mesh.material.dispose(); q.mesh.dispose(); }); group.removeFromParent(); } };
}
