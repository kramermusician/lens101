// Rail vehicles for 1850 to 2025, plus the body builder that js/models/bus.js shares.
// Every vehicle is built in code, in real meters, faces +x, and has a full interior in the hero version.
//
//   const v = makePCC(THREE, { lod: 0, sign: 'WATERTOWN', num: '', year: 1950 });
//   v.userData.rig     how it follows a path: rigid parts, trucks and wheels (see poseRig)
//   v.userData.seats   [{part, x, y, z, h}] seat surface points; v.userData.doors [{side, x, s, part, set(k)}]
//
// Sizes: US Standard LRV 21.64 x 2.70 x 3.45, Type 7 22.555 x 2.642 x 3.607, Type 8 22.555 x 2.642 x 3.596,
// Type 9 21.946 long, F40PH 17.12 long, HSP46 21.64 x 3.05 x 4.686 and RDC-1 25.91 x 3.06 x 4.45 are
// published figures (the Wikipedia page for each). PCC height 3.12 is from streetcar.org. Boston & Albany
// D-1a: 63 in drivers (railarchive.net). Center-entrance seats, 56 (nashuacitystation.org). Older sizes are estimates.
import * as THREE from 'three';
import { Builder, MAT, V3, node, paint, lerp, clamp, reach2, footPath, countTris } from './kit.js';
import { makePerson } from './people.js';

const PI = Math.PI;
const flat = (c, r = 0.75, o) => ({ c, r, m: 0, ...o });
export const IN = { cream: flat(0xe6dfc9), cherry: flat(0x6b3a22, 0.45), oak: flat(0x9a7142, 0.5), rattan: flat(0xb39a5e), green: flat(0x3d5a48, 0.6), grey: flat(0xb7bbb8), lgrey: flat(0xd4d6d2), floor: flat(0x4a4743, 0.95), wfloor: flat(0x7b6143, 0.9), blue: flat(0x3b4a66), black: flat(0x222326), red: flat(0x7c2a22), yellow: flat(0xe0b020, 0.4), carpet: flat(0x6d5a55) };

// ---------------------------------------------------------------- walls with openings
// map(u, y, inset) -> [x, y, z]. holes: {u0, u1, y0, y1, r: corner radius, kind: 'win' | 'door' | 'gap'}
// bands: [[yTop, material], ...] from the bottom up. us: extra u positions so curved ends stay smooth.
export function wall(b, map, us, y0, y1, holes, bands, o = {}) {
  const lod = b.lod, U = [...new Set([...us, ...holes.flatMap((h) => [h.u0, h.u1])].map((v) => +v.toFixed(4)))].filter((v) => v >= us[0] - 1e-6 && v <= us.at(-1) + 1e-6).sort((a, c) => a - c);
  const quads = new Map(), put = (m, a, c, d, e) => { let q = quads.get(m); if (!q) quads.set(m, q = { p: [], i: [] }); const n = q.p.length; q.p.push(a, c, d, e); q.i.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const cuts = (u) => { let iv = [[y0, y1]]; for (const h of holes) if (u > h.u0 && u < h.u1) iv = iv.flatMap(([a, c]) => (h.y1 <= a || h.y0 >= c ? [[a, c]] : [[a, h.y0], [h.y1, c]].filter((q) => q[1] - q[0] > 1e-4))); return iv; };
  const D = 0.07, fl = o.floor ?? y0, mid = o.innerSplit ?? 1e9;
  for (let k = 0; k < U.length - 1; k++) {
    const a = U[k], c = U[k + 1]; if (c - a < 1e-4) continue;
    for (const [p, q] of cuts((a + c) / 2)) {
      let lo = p; for (const [top, m] of bands) { const hi = Math.min(q, top); if (hi > lo + 1e-4) { put(m, map(a, lo, 0), map(c, lo, 0), map(c, hi, 0), map(a, hi, 0)); lo = hi; } }
      if (!lod && o.inner && q > fl) { const s = Math.max(p, fl), m1 = Math.min(q, mid); if (m1 > s) put(o.innerLow || o.inner, map(a, s, D), map(c, s, D), map(c, m1, D), map(a, m1, D)); const s2 = Math.max(s, mid); if (q > s2) put(o.inner, map(a, s2, D), map(c, s2, D), map(c, q, D), map(a, q, D)); }
    }
  }
  for (const [m, g] of quads) b.add(m, g, 32);
  const bandAt = (y) => (bands.find((q) => y < q[0]) || bands.at(-1))[1];
  for (const h of holes) {
    if (h.kind === 'gap') continue;
    const inU = U.filter((u) => u > h.u0 + 1e-3 && u < h.u1 - 1e-3), cols = [h.u0, ...inU, h.u1];
    if (h.kind === 'door' && !lod) { // jambs only; the leaves are separate nodes
      for (const u of [h.u0, h.u1]) b.add(o.frame || MAT.trim, { p: [map(u, h.y0, 0), map(u, h.y1, 0), map(u, h.y1, D), map(u, h.y0, D)], i: [0, 1, 2, 0, 2, 3] });
      continue;
    }
    const d = lod ? -0.004 : 0.035;
    b.add(lod ? MAT.glassLod : MAT.glass, { p: cols.flatMap((u) => [map(u, h.y0, d), map(u, h.y1, d)]), i: cols.slice(1).flatMap((_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]) });
    if (lod) continue;
    if (o.plain) continue;
    const r = h.r || 0, n = r > 0.02 ? 3 : 0, ring = [];
    const cor = [[h.u1 - r, h.y1 - r, 0], [h.u0 + r, h.y1 - r, 1], [h.u0 + r, h.y0 + r, 2], [h.u1 - r, h.y0 + r, 3]], hc = [[h.u1, h.y1], [h.u0, h.y1], [h.u0, h.y0], [h.u1, h.y0]];
    cor.forEach(([cu, cy, q], j) => {
      const A = []; for (let i = 0; i <= n; i++) { const t = (q + (n ? i / n : 0)) * PI / 2; A.push(n ? [cu + Math.cos(t) * r, cy + Math.sin(t) * r] : hc[j]); }
      if (n) { const tri = A.slice(1).flatMap((_, i) => [0, i + 1, i + 2]); b.add(bandAt(cy), { p: [map(...hc[j], 0), ...A.map((w) => map(w[0], w[1], 0))], i: tri }); if (o.inner) b.add(o.inner, { p: [map(...hc[j], D), ...A.map((w) => map(w[0], w[1], D))], i: tri }); }
      ring.push(...A); if (j === 0) ring.push(...[...inU].reverse().filter((u) => u < h.u1 - r && u > h.u0 + r).map((u) => [u, h.y1])); if (j === 2) ring.push(...inU.filter((u) => u < h.u1 - r && u > h.u0 + r).map((u) => [u, h.y0]));
    });
    const cu = (h.u0 + h.u1) / 2, cy = (h.y0 + h.y1) / 2, fw = o.fw ?? 0.03, gu = (w) => w[0] + Math.sign(cu - w[0]) * Math.min(fw, Math.abs(cu - w[0])), gy = (w) => w[1] + Math.sign(cy - w[1]) * Math.min(fw, Math.abs(cy - w[1]));
    b.loft(o.frame || MAT.trim, [ring.map((w) => map(w[0], w[1], -0.006)), ring.map((w) => map(gu(w), gy(w), -0.004)), ring.map((w) => map(gu(w), gy(w), 0.075)), ring.map((w) => map(w[0], w[1], 0.075))], { crease: 30 });
  }
}

// A closed body. All x positions are relative to the body center.
// s: {L, W, y0, ye, H, p (roof roundness), nose {n, len, rake, taper}, front, back (end windows), sideR, sideL, doors, bands, roof, inner ...}
export function shell(b, s) {
  const hw = s.W / 2, F = { n: 5, len: 0.35, rake: 0, taper: 0, tl: 1.6, ...s.nose, ...s.noseF }, B = { n: 5, len: 0.35, rake: 0, taper: 0, tl: 1.6, ...s.nose, ...s.noseB };
  const xf = s.L / 2 - F.len, xb = -s.L / 2 + B.len, lod = b.lod, yk = s.yk ?? (s.y0 + 1), tum = s.tum || (() => 0), sm = (t) => t * t * (3 - 2 * t);
  const wAt = (x) => hw - (F.taper ? F.taper * sm(clamp((x - (xf - F.tl)) / F.tl)) : 0) - (B.taper ? B.taper * sm(clamp((xb + B.tl - x) / B.tl)) : 0);
  const side = (sg) => (x, y, i) => [x, y, sg * (wAt(x) - tum(y) - i)];
  const end = (d, N, xc) => { const zE = wAt(xc); return (z, y, i) => { const k = Math.min(1, Math.abs(z) / zE), f = Math.max(0, 1 - k ** N.n) ** (1 / N.n), rk = N.rake * Math.max(0, y - yk) + (N.under || 0) * Math.max(0, yk - y); return [xc + d * f * (Math.max(0, N.len - i) - rk), y, (z / zE) * (zE - tum(y) - i)]; }; };
  const arcU = (N, xc) => { const zE = wAt(xc), n = lod ? 6 : 16, o = []; for (let i = 0; i <= n; i++) { const c = Math.cos(i / n * PI); o.push(-zE * Math.sign(c) * Math.abs(c) ** (2 / N.n)); } return o; };
  const xs = (() => { const o = [xb], n = lod ? 2 : 4; if (B.taper) for (let i = 1; i <= n; i++) o.push(xb + B.tl * i / n); if (F.taper) for (let i = n; i > 0; i--) o.push(xf - F.tl * i / n); o.push(xf); return o.sort((a, c) => a - c); })();
  const maps = { r: side(1), l: side(-1), f: end(1, F, xf), b: end(-1, B, xb) };
  const winO = { inner: s.inner, innerLow: s.innerLow, innerSplit: s.innerSplit, floor: s.floor, frame: s.frame, fw: s.fw, plain: s.plain };
  const doorHoles = (sd) => (s.doors || []).filter((d) => d.side === sd).map((d) => ({ u0: d.x - d.w / 2, u1: d.x + d.w / 2, y0: Math.max(s.y0, d.y0 ?? s.y0), y1: d.y1, kind: d.open ? 'gap' : 'door' }));
  const wins = (L) => (L || []).map((w) => ({ kind: 'win', r: s.wr ?? 0.05, ...w }));
  wall(b, maps.r, xs, s.y0, s.ye, [...wins(s.sideR), ...doorHoles(1)], s.bands, winO);
  wall(b, maps.l, xs, s.y0, s.ye, [...wins(s.sideL || s.sideR), ...doorHoles(-1)], s.bands, winO);
  if (!s.noF) wall(b, maps.f, arcU(F, xf), s.y0, s.ye, wins(s.front), s.bandsF || s.bands, winO);
  if (!s.noB) wall(b, maps.b, arcU(B, xb), s.y0, s.ye, wins(s.back), s.bandsB || s.bands, winO);
  const ring = (y, i) => { const o = [], n = lod ? 3 : 8; for (const z of [...arcU(F, xf)].reverse()) o.push(maps.f(z, y, i)); for (let k = 1; k < n; k++) o.push(maps.l(lerp(xf, xb, k / n), y, i)); for (const z of arcU(B, xb)) o.push(maps.b(z, y, i)); for (let k = 1; k < n; k++) o.push(maps.r(lerp(xb, xf, k / n), y, i)); return o; };
  const dome = (mat, y, i, H, p, over = 0) => { const R = ring(y, i - over), n = lod ? 3 : 7, sp = s.spine ?? (s.L / 2 - hw * 0.8), rows = []; for (let k = 0; k <= n; k++) { const t = k / n * PI / 2, r = k === n ? 0 : Math.cos(t) ** (2 / p), h = Math.sin(t) ** (2 / p); rows.push(R.map((q) => { const cx = clamp(q[0], -sp, sp); return [lerp(cx, q[0], r), y + H * h, q[2] * r]; })); } b.loft(mat, rows, { crease: 45 }); };
  if (!s.noRoof) dome(s.roof, s.ye, 0, s.H, s.p || 2.4, s.over || 0);
  const plate = (mat, y, i) => { const R = ring(y, i); b.add(mat, { p: [...R, [0, y, 0]], i: R.flatMap((_, k) => [k, (k + 1) % R.length, R.length]) }); };
  if (!lod && s.inner) { if (!s.noRoof) dome(s.ceil || IN.cream, s.ye - 0.02, 0.07, s.H * 0.86, s.p || 2.4); if (s.floor) plate(s.floorMat || IN.floor, s.floor, 0.06); }
  if (!s.noUnder) plate(MAT.black, s.y0, 0.01);
  return { maps, wAt, ring, xf, xb };
}
export const evenWins = (x0, x1, n, gap, y0, y1, o) => Array.from({ length: n }, (_, i) => { const w = (x1 - x0 + gap) / n; return { u0: x0 + i * w, u1: x0 + (i + 1) * w - gap, y0, y1, ...o }; });

// Door leaves as moving nodes. type 'fold' swings in, 'slide' runs along the outside.
export function addDoors(root, b0, list, mat, o = {}) {
  if (b0.lod) return list.filter((d) => !d.open).map((d) => ({ side: d.side, x: d.x, w: d.w, y: d.y0, set() {} }));
  return list.filter((d) => !d.open).map((d) => {
    const n = d.leaves || 2, lw = d.w / n, H = d.y1 - d.y0, g = node(root, d.x, d.y0, d.side * (d.z - 0.045), 'door'), L = [], sill = o.sill ?? 0.55, foot = o.low ?? 0.12;
    for (let i = 0; i < n; i++) {
      const left = i < n / 2, hx = left ? -d.w / 2 + (i * lw) : d.w / 2 - ((n - 1 - i) * lw), piv = node(g, hx, 0, 0), b = new Builder(0), sx = left ? 1 : -1, w = lw - 0.012;
      const bar = (a, c, y, q) => b.box(mat, [sx * (a + c) / 2, (y + q) / 2, 0], [Math.abs(c - a), q - y, 0.035]), g0 = o.fullGlass ? foot : sill;
      bar(0, 0.06, 0, H - 0.01); bar(w - 0.06, w, 0, H - 0.01); bar(0.06, w - 0.06, 0, g0); bar(0.06, w - 0.06, H - 0.1, H - 0.01);
      b.box(MAT.glass, [sx * w / 2, (g0 + H - 0.1) / 2, 0], [w - 0.12, H - 0.1 - g0, 0.008]); b.mesh(piv); L.push([piv, sx, hx, left ? n / 2 - i : i - n / 2 + 1]);
    }
    const slide = d.type === 'slide';
    return { side: d.side, x: d.x, w: d.w, y: d.y0, set: (k) => { for (const [p, sx, hx, m] of L) { if (slide) { p.position.x = hx - sx * k * lw * 0.96 * (n > 2 ? n / 2 - m + 1 + (m > 1 ? 0 : 0) : 1); p.position.z = d.side * Math.min(1, k * 6) * 0.07; } else p.rotation.y = sx * d.side * k * 1.45; } } };
  });
}

// ---------------------------------------------------------------- small parts
const canv = new Map();
export function signMat(text, o = {}) {
  const key = text + JSON.stringify(o); if (canv.has(key)) return canv.get(key);
  const w = o.w || 512, h = o.h || 96, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = o.bg || '#101010'; g.fillRect(0, 0, w, h); g.fillStyle = o.fg || '#f2eedd'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let s = h * (o.k || 0.74); do { g.font = `${o.weight || 600} ${s}px ${o.font || '"Helvetica Neue", Arial, sans-serif'}`; s -= 2; } while (g.measureText(text).width > w * 0.93 && s > 8);
  g.fillText(text, w / 2, h * 0.54); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: o.glow ?? 0.12 }); canv.set(key, m); return m;
}
const signGeo = new Map();
export function addSign(par, text, x, y, z, w, h, yaw, o) { // yaw 0 faces +x
  if (!text) return null; const k = w.toFixed(3) + '_' + h; if (!signGeo.has(k)) { const g = new THREE.PlaneGeometry(w, h); g.rotateY(PI / 2); signGeo.set(k, g); }
  const m = new THREE.Mesh(signGeo.get(k), signMat(text, { w: Math.round(clamp(w / h, 1, 12) * 64), h: 64, ...o })); m.position.set(x, y, z); m.rotation.y = yaw; m.name = 'sign'; par.add(m); return m;
}
export function wheel(b, r, z, w = 0.11, spokes = 0, mat = MAT.iron) {
  const s = Math.sign(z) || 1, q = 22;
  if (b.lod) { b.cyl(mat, [0, 0, z - w / 2], [0, 0, z + w / 2], r, r, 14); return; }
  b.lathe(mat, [[r * 0.8, z - w / 2], [r, z - w / 2], [r, z + w / 2], [r * 0.8, z + w / 2]], q); b.lathe(mat, [[r + 0.025, z - s * (w / 2 + 0.03)], [r + 0.025, z - s * w / 2], [r * 0.8, z - s * w / 2]], q);
  if (spokes) { b.lathe(mat, [[r * 0.8, z - w * 0.4], [r * 0.8, z + w * 0.4]], q); b.cyl(mat, [0, 0, z - w * 0.6], [0, 0, z + w * 0.6], r * 0.2, r * 0.2, 10); for (let i = 0; i < spokes; i++) { const a = i / spokes * 2 * PI; b.cyl(mat, [Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16, z], [Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84, z], r * 0.055, r * 0.04, 4); } }
  else b.lathe(mat, [[0.001, z + s * w * 0.35], [r * 0.3, z + s * w * 0.4], [r * 0.82, z + s * w * 0.1]], q);
}
export function axle(par, x, r, gauge = 1.435, lod = 0, spokes = 0, mat) { const n = node(par, x, r, 0, 'axle'), b = new Builder(lod); b.both((s) => wheel(b, r, s * (gauge / 2 + 0.055), 0.11, spokes, mat)); if (!lod) b.cyl(MAT.steel, [0, 0, -gauge / 2], [0, 0, gauge / 2], 0.06, 0.06, 8); b.mesh(n); n.userData.r = r; return n; }
export function truck(par, x, wb, r, lod, o = {}) { // two axles in a side frame
  const n = node(par, x, 0, 0, 'truck'), b = new Builder(lod), z = o.z || 0.93, m = MAT.iron;
  b.both((s) => { b.box(m, [0, r + 0.06, s * z], [wb + r * 1.5, 0.13, 0.08], { r: 0.02 }); if (!lod) { b.box(m, [0, r - 0.02, s * z], [0.5, 0.26, 0.12], { r: 0.02 }); for (const k of [-1, 1]) { b.box(m, [k * wb / 2, r, s * (z + 0.03)], [0.24, 0.26, 0.14], { r: 0.03 }); b.cyl(MAT.steel, [k * 0.16, r - 0.12, s * (z + 0.07)], [k * 0.16, r + 0.14, s * (z + 0.07)], 0.06, 0.06, 7); } } });
  b.box(m, [0, r + 0.02, 0], [0.4, 0.16, z * 2]); if (o.motor && !lod) for (const k of [-1, 1]) b.cyl(MAT.iron, [k * wb * 0.27, r, -0.45], [k * wb * 0.27, r, 0.4], 0.2, 0.2, 10);
  if (lod) for (const k of [-1, 1]) b.at(new THREE.Matrix4().makeTranslation(k * wb / 2, r, 0), () => b.both((s) => wheel(b, r, s * 0.77)));
  b.mesh(n); return { node: n, x, wheels: lod ? [] : [-1, 1].map((k) => axle(n, k * wb / 2, r, 1.435, 0)) };
}
export function benchLong(b, seats, part, x0, x1, side, zb, fl, mat, o = {}) { // a bench along the wall
  const z = side * zb, d = o.d || 0.46, y = fl + (o.h || 0.44), L = x1 - x0; if (!b.lod) { b.box(mat, [(x0 + x1) / 2, y - 0.04, z - side * d / 2], [L, 0.09, d], { r: 0.03 }); b.box(o.back || mat, [(x0 + x1) / 2, y + 0.24, z - side * 0.05], [L, 0.42, 0.06], { r: 0.02, rot: [side * 0.1, 0, 0] }); b.box(o.base || IN.cherry, [(x0 + x1) / 2, (fl + y) / 2 - 0.04, z - side * d * 0.55], [L, y - fl - 0.08, 0.04]); }
  const n = Math.max(1, Math.floor(L / 0.5)); for (let i = 0; i < n; i++) seats.push({ part, x: x0 + (i + 0.5) * L / n, y, z: z - side * 0.24, h: side > 0 ? PI / 2 : -PI / 2, side });
}
export function seatPair(b, seats, part, x, side, zw, fl, mat, o = {}) { // seats side by side, facing +x (or -x with o.rev)
  const f = o.rev ? -1 : 1, w = o.w || 0.86, z = side * (zw - w / 2), y = fl + 0.44, fr = o.frame || MAT.steel, n = o.n || 2;
  if (!b.lod) {
    if (o.style === 'shell') for (let i = 0; i < n; i++) { const zz = z + (i - (n - 1) / 2) * w / n; b.box(mat, [x, y, zz], [0.42, 0.06, w / n - 0.03], { r: 0.03, n: 1 }); b.box(mat, [x - f * 0.2, y + 0.3, zz], [0.06, 0.6, w / n - 0.03], { r: 0.03, n: 1, rot: [0, 0, f * 0.14] }); if (o.pad) b.box(o.pad, [x - f * 0.16, y + 0.3, zz], [0.03, 0.42, w / n - 0.1], { rot: [0, 0, f * 0.14] }); }
    else { b.box(mat, [x, y - 0.02, z], [0.44, 0.13, w], { r: 0.05, n: 1 }); b.box(mat, [x - f * 0.23, y + 0.28, z], [0.09, 0.56, w], { r: 0.045, n: 1, rot: [0, 0, f * 0.16] }); if (o.rail !== 0) b.tube(o.railMat || MAT.chrome, [[x - f * 0.29, y + 0.5, z - w / 2], [x - f * 0.31, y + 0.61, z - w / 2 + 0.05], [x - f * 0.31, y + 0.61, z + w / 2 - 0.05], [x - f * 0.29, y + 0.5, z + w / 2]], 0.014, 5); }
    b.box(fr, [x, fl + 0.2, z - side * w * 0.3], [0.3, 0.38, 0.05]); b.box(fr, [x, fl + 0.36, z], [0.36, 0.04, w * 0.9]);
  }
  for (let i = 0; i < n; i++) seats.push({ part, x: x - f * 0.02, y: y + 0.03, z: z + side * ((n - 1) / 2 - i) * w / n, h: f > 0 ? 0 : PI, side, win: i === 0 });
}
export const pole = (b, x, z, y0, y1, m = MAT.chrome) => { if (!b.lod) b.cyl(m, [x, y0, z], [x, y1, z], 0.017, 0.017, 7); };
export function straps(b, x0, x1, z, y, m = MAT.steel, strap = 0xd8d0bc) { if (b.lod) return; b.cyl(m, [x0, y, z], [x1, y, z], 0.015, 0.015, 6); for (let x = x0 + 0.3; x < x1 - 0.1; x += 0.7) { b.box(flat(strap), [x, y - 0.12, z], [0.03, 0.22, 0.012]); b.tube(flat(strap), [[x - 0.05, y - 0.24, z], [x, y - 0.3, z], [x + 0.05, y - 0.24, z]], 0.01, 4); } }
export function lampRow(b, xs, y, zs, r = 0.07) { if (b.lod) return; for (const x of xs) for (const z of zs) b.ell({ c: 0xfff2d2, r: 0.4, m: 0, e: 0.8 }, [x, y, z], [r, r * 0.7, r], 8); }
export const lightStrip = (b, x0, x1, y, zs, w = 0.14) => { if (b.lod) return; for (const z of zs) b.box({ c: 0xf6f6ee, r: 0.4, m: 0, e: 0.8 }, [(x0 + x1) / 2, y, z], [x1 - x0, 0.03, w]); };

// trolley pole: base on the roof, wheel or shoe on the wire. aim(wire height above the rail, sideways offset)
export function trolleyPole(par, x, y, len, lod, z = 0) {
  const g = node(par, x, y, z, 'pole'), b = new Builder(lod), arm = node(g, 0, 0.18, 0); arm.rotation.order = 'YZX'; b.box(MAT.iron, [0, 0.06, 0], [0.5, 0.12, 0.34], { r: 0.02 }); b.cyl(MAT.iron, [0, 0.05, 0], [0, 0.24, 0], 0.09, 0.07, 8); if (!lod) b.both((s) => b.cyl(MAT.steel, [-0.1, 0.18, s * 0.08], [0.45, 0.2, s * 0.08], 0.03, 0.03, 6)); b.mesh(g);
  const c = new Builder(lod); c.cyl(MAT.iron, [0, 0, 0], [-len, 0, 0], 0.032, 0.02, 6); c.box(MAT.brass, [-len, 0.03, 0], [0.14, 0.1, 0.05]); c.mesh(arm);
  const P = { node: g, arm, len, x, y, z, reach: (h) => Math.sqrt(Math.max(0.1, len * len - (h - y - 0.18) ** 2)), aim(h, side = 0) { arm.rotation.y = Math.atan2(side, P.reach(h)); arm.rotation.z = -Math.asin(clamp((h - (y + 0.18)) / len, -0.3, 0.92)); } }; P.aim(5.5); return P;
}
export function pantograph(par, x, y, lod) {
  const g = node(par, x, y, 0, 'panto'), base = new Builder(lod), A = node(g, -0.55, 0.12, 0), B = node(A, 1.05, 0, 0), l1 = 1.05, l2 = 1.15, H = node(B, -l2, 0, 0); base.box(MAT.iron, [0, 0.06, 0], [1.4, 0.07, 0.9]); base.both((s) => base.box(MAT.rubberGrey, [0.4, 0.02, s * 0.35], [0.12, 0.1, 0.12])); base.mesh(g);
  const a = new Builder(lod); a.cyl(MAT.steel, [0, 0, 0], [l1, 0, 0], 0.035, 0.03, 6); a.mesh(A); const c = new Builder(lod); c.both((s) => c.cyl(MAT.steel, [0, 0, s * 0.05], [-l2, 0, s * 0.3], 0.02, 0.016, 5)); c.mesh(B);
  const h = new Builder(lod); h.both((s) => h.tube(MAT.steel, [[s * 0.13, 0.05, -0.8], [s * 0.13, 0.12, -0.55], [s * 0.13, 0.12, 0.55], [s * 0.13, 0.05, 0.8]], 0.018, 5)); h.mesh(H);
  const P = { node: g, x, y, aim(top) { const d = clamp(top - y - 0.24, 0.12, 1.9), t1 = Math.asin(clamp(d / (l1 + l2) * 1.02, 0, 0.98)), t2 = Math.asin(clamp((d - l1 * Math.sin(t1)) / l2, -0.98, 0.98)); A.rotation.z = t1; B.rotation.z = -t2 - t1; H.rotation.z = t2; } }; P.aim(5.4); return P;
}

// ---------------------------------------------------------------- horses
const COAT = [[0x5a3a22, 0x1c130d], [0x3c2618, 0x15100c], [0x7a4a2a, 0x7a4a2a], [0x8d8a84, 0x55524e], [0x2a2320, 0x141110]];
export function makeHorse(_T, o = {}) { // 1.6 m at the withers; origin on the ground under the girth
  const lod = o.lod || 0, root = new THREE.Object3D(), b = new Builder(lod), [c, d] = COAT[(o.seed || 0) % COAT.length], m = flat(c, 0.62), k = flat(d, 0.8), q = 16, h = MAT.leather;
  b.ell(m, [0, 1.18, 0], [0.78, 0.33, 0.28], q); b.ell(m, [-0.5, 1.24, 0], [0.38, 0.34, 0.29], q); b.ell(m, [0.48, 1.2, 0], [0.34, 0.36, 0.26], q); b.ell(m, [0.35, 1.44, 0], [0.4, 0.14, 0.12], 10);
  b.tube(m, [[0.58, 1.25, 0], [0.82, 1.52, 0], [1.0, 1.8, 0], [1.08, 1.94, 0]], (t) => lerp(0.24, 0.115, t), 10, { fz: 0.62 }); b.tube(k, [[0.52, 1.56, 0], [0.74, 1.72, 0], [0.92, 1.96, 0], [1.02, 2.04, 0]], (t) => 0.07 - t * 0.03, 6, { fz: 0.4 });
  b.tube(m, [[1.02, 1.97, 0], [1.2, 1.86, 0], [1.42, 1.66, 0], [1.5, 1.58, 0]], (t) => [0.12, 0.125, 0.085, 0.07][Math.round(t * 3)], 10, { fz: 0.75 }); b.both((s) => { b.box(m, [1.03, 2.12, s * 0.07], [0.05, 0.15, 0.05], { tx: 0.2, tz: 0.3 }); if (!lod) b.ell(MAT.black, [1.21, 1.92, s * 0.088], [0.025, 0.022, 0.012], 6); });
  b.tube(k, [[-0.84, 1.36, 0], [-0.98, 1.24, 0], [-1.02, 0.9, 0], [-0.98, 0.62, 0]], (t) => 0.05 + 0.05 * Math.sin(t * 3), 7);
  b.tube(h, [[0.6, 1.62, 0], [0.68, 1.45, 0.24], [0.78, 1.1, 0.16], [0.8, 1.02, 0], [0.78, 1.1, -0.16], [0.68, 1.45, -0.24]], 0.05, 6, { closed: true }); b.both((s) => { b.box(h, [-0.1, 1.2, s * 0.31], [1.5, 0.05, 0.02]); b.box(h, [1.24, 1.92, s * 0.1], [0.12, 0.12, 0.015]); }); b.tube(h, [[0.05, 0.86, 0], [0.05, 1.2, 0.3], [0.05, 1.53, 0], [0.05, 1.2, -0.3]], 0.025, 5, { closed: true });
  b.mesh(root); const legs = [];
  for (const [x, z, hind] of [[0.52, 0.15, 0], [0.52, -0.15, 0], [-0.58, 0.16, 1], [-0.58, -0.16, 1]]) {
    const u = node(root, x, 1.05, z), l = node(u, 0, -0.52, 0); let w = new Builder(lod); w.tube(m, [[0, 0.12, 0], [hind ? -0.03 : 0, -0.1, 0], [0, -0.52, 0]], (t) => [hind ? 0.17 : 0.12, hind ? 0.13 : 0.09, 0.052][Math.round(t * 2)], 8); w.mesh(u);
    w = new Builder(lod); w.tube(k, [[0, 0.02, 0], [0, -0.2, 0], [0, -0.43, 0]], (t) => [0.055, 0.036, 0.04][Math.round(t * 2)], 7); w.cyl(MAT.black, [0.01, -0.43, 0], [0.03, -0.54, 0], 0.045, 0.07, 8); w.mesh(l); legs.push([u, l, hind]);
  }
  root.userData.step = (u, walk = 0) => { const st = walk ? 1.5 : 2.3, ph = walk ? [0.25, 0.75, 0, 0.5] : [0, 0.5, 0.5, 0]; legs.forEach(([a, l, hind], i) => { const [x, y] = footPath(u + ph[i], st, walk ? 0.1 : 0.2, walk ? 0.62 : 0.45), [t1, t2] = reach2(clamp(x, -0.5, 0.5), -1.05 + y, 0.52, 0.55, hind ? -1 : 1); a.rotation.z = t1; l.rotation.z = t2; }); };
  root.userData.stand = () => legs.forEach(([a, l]) => { a.rotation.z = 0; l.rotation.z = 0; });
  root.userData.stand(); return root;
}

// ---------------------------------------------------------------- riders: posed figures merged into one mesh per part
export function mergeInto(par, objs) {
  const geos = []; for (const [o, M] of objs) { o.updateMatrixWorld(true); o.traverse((q) => { if (!q.isMesh || !q.geometry.attributes.aRM) return; const e = q.matrixWorld.elements; if (Math.hypot(e[0], e[1], e[2]) < 1e-3) return; geos.push([q, M.clone().multiply(q.matrixWorld)]); }); }
  if (!geos.length) return null; let nv = 0, ni = 0; for (const [q] of geos) { nv += q.geometry.attributes.position.count; ni += q.geometry.index.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), R = new Float32Array(nv * 4), I = new Uint32Array(ni), v = V3(), nm = new THREE.Matrix3(); let a = 0, j = 0;
  for (const [q, M] of geos) { const g = q.geometry, p = g.attributes.position, n = g.attributes.normal; nm.getNormalMatrix(M); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M).toArray(P, (a + i) * 3); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(N, (a + i) * 3); } C.set(g.attributes.color.array, a * 3); R.set(g.attributes.aRM.array, a * 4); for (let i = 0; i < g.index.count; i++) I[j++] = g.index.array[i] + a; a += p.count; }
  const g = new THREE.BufferGeometry(); for (const [k, arr, s] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aRM', R, 4]]) g.setAttribute(k, new THREE.BufferAttribute(arr, s)); g.setIndex(new THREE.BufferAttribute(I, 1));
  const m = new THREE.Mesh(g, geos[0][0].material); m.castShadow = m.receiveShadow = true; m.name = 'riders'; par.add(m); return m;
}
const era = (y) => [1850, 1875, 1900, 1925, 1950, 1975, 2000, 2025].reduce((a, q) => (q <= y ? q : a), 1850);
export function addRiders(root, count, year, seed = 1, winter = false) { // fills seats in a repeatable random order
  const S = root.userData.seats, by = new Map(); let r = seed * 7919 + 13; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647), put = (part, p, x, y, z, h) => { if (!by.has(part)) by.set(part, []); by.get(part).push([p, new THREE.Matrix4().makeRotationY(h).setPosition(x, y, z)]); };
  for (const s of S.map((q) => [rnd(), q]).sort((a, c) => a[0] - c[0]).slice(0, count).map((q) => q[1])) { const p = makePerson(THREE, { year: era(year), lod: 1, seed: Math.floor(rnd() * 1e5), winter }); p.userData.pose('sit', { seat: 0.44 }); s.taken = true; put(s.part, p, s.x, s.y - 0.44, s.z, s.h); }
  for (const d of [].concat(root.userData.driver || [])) { const p = makePerson(THREE, { year: era(year), lod: 1, seed: 11 + seed, sex: 'm', age: 'adult', winter }); p.userData.pose(d.stand ? 'stand' : 'sit', { seat: 0.44 }); put(d.part, p, d.x, d.y - (d.stand ? 0 : 0.44), d.z, d.h || 0); }
  for (const [part, list] of by) mergeInto(part, list);
}

// ---------------------------------------------------------------- how a vehicle follows a path
// rig.parts: {node, f, r, lf, lr}: the guide points f and r meters behind the front of the vehicle sit on the
// path; lf and lr are where those points are in the part. at(s, out) returns a path point {x, y, z}.
const PA = {}, PB = {}, T1 = {}, T2 = {};
export const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
export function poseRig(root, at, s, roll, detail = true) {
  const rig = root.userData.rig;
  for (const p of rig.parts) {
    at(s - p.f, PA); at(s - p.r, PB); const dx = PA.x - PB.x, dy = PA.y - PB.y, dz = PA.z - PB.z, h = Math.atan2(-dz, dx), n = p.node, k = (0 - p.lr) / (p.lf - p.lr);
    n.position.set(PB.x + dx * k, PB.y + dy * k, PB.z + dz * k); n.rotation.order = 'YZX'; n.rotation.set(0, h, Math.atan2(dy, Math.hypot(dx, dz))); p.h = h;
    if (detail && p.trucks) for (const t of p.trucks) { const x = t.px ?? t.x, d = p.f + (p.lf - x) * (p.r - p.f) / (p.lf - p.lr); at(s - d + 0.9, T1); at(s - d - 0.9, T2); t.node.rotation.y = wrap(Math.atan2(-(T1.z - T2.z), T1.x - T2.x) - h); }
  }
  if (!detail) return;
  for (const w of rig.wheels) w.rotation.z = (w.userData.rev ? 1 : -1) * roll / w.userData.r;
  if (rig.horses) for (const q of rig.horses) { if (rig.still) q.userData.stand(); else q.userData.step(roll / 2.3 + (q.userData.ph || 0)); }
  if (rig.rods) rig.rods(roll);
}
export const finish = (root, o, u) => { root.userData = { ...root.userData, c: 'inferred', ...u }; const D = root.userData; D.rig.wheels ||= []; D.seats.forEach((s) => { s.part ||= D.rig.parts[0].node; }); D.doors.forEach((d) => { d.part ||= D.rig.parts[0].node; d.s ??= D.front - d.x; }); if (!o.lod && o.riders !== 0) addRiders(root, o.riders ?? 7, o.year || u.year || 2000, o.seed || 1, o.winter); return root; };
export const single = (body, L, tx, trucks, wheels) => ({ len: L, parts: [{ node: body, f: L / 2 - tx, r: L / 2 + tx, lf: tx, lr: -tx, trucks }], wheels });

// ================================================================ horse era
export function makeOmnibus(_T, o = {}) { // 1850. Size and colors imagined: dark green with gilt lines
  const lod = o.lod || 0, root = new THREE.Object3D(), body = node(root), b = new Builder(lod), seats = [], g = paint(o.color || 0x1f3a2c), gold = MAT.brass, cream = paint(0xd8c89a), fl = 0.78, L = 3.3, xc = -0.25;
  b.at(new THREE.Matrix4().makeTranslation(xc, 0, 0), () => {
    shell(b, { L, W: 1.86, y0: 0.7, ye: 2.22, H: 0.2, p: 2.2, nose: { n: 9, len: 0.12 }, tum: (y) => (y < 1.35 ? 0.2 * ((1.35 - y) / 0.65) ** 1.6 : 0.02 * (y - 1.35)), floor: fl, floorMat: IN.wfloor, over: 0.05, wr: 0.04, sideR: evenWins(-1.36, 1.36, 5, 0.11, 1.42, 2.06), front: [{ u0: -0.35, u1: 0.35, y0: 1.5, y1: 1.98 }], back: [{ u0: -0.26, u1: 0.26, y0: 1.4, y1: 2.05 }], bands: [[1.0, g], [1.03, gold], [1.34, g], [1.37, gold], [9, cream]], roof: flat(0x5c5a52), inner: IN.cream, innerLow: IN.cherry, innerSplit: 1.36, frame: IN.cherry });
    if (!lod) { b.cyl(MAT.brass, [-1.4, 2.12, 0], [1.4, 2.12, 0], 0.014, 0.014, 6); b.box(g, [-1.66, 1.35, 0], [0.05, 1.1, 0.62]); b.box(MAT.brass, [-1.7, 1.4, 0.24], [0.04, 0.03, 0.08]); for (const y of [0.32, 0.55]) b.box(MAT.wood, [-1.9 + (y - 0.32) * 0.5, y, 0], [0.26, 0.03, 0.55]); b.both((s) => b.cyl(MAT.iron, [-1.95, 0.3, s * 0.28], [-1.62, 0.72, s * 0.28], 0.014, 0.014, 5)); }
    for (const s of [1, -1]) benchLong(b, seats, body, -1.45, 1.45, s, 0.78, fl, IN.red, { d: 0.4 });
  }); seats.forEach((s) => { s.x += xc; });
  b.box(MAT.woodDark, [1.75, 1.98, 0], [0.5, 0.08, 1.1], { r: 0.02 }); b.box(IN.black, [1.52, 2.2, 0], [0.07, 0.4, 1.0], { r: 0.02 }); b.box(g, [2.12, 1.52, 0], [0.06, 0.5, 1.1], { rot: [0, 0, -0.5] }); b.both((s) => b.box(g, [1.6, 1.7, s * 0.5], [0.5, 0.55, 0.05]));
  b.box(MAT.iron, [0, 0.62, 0], [3.4, 0.09, 0.5]); b.both((s) => { b.tube(MAT.iron, [[-1.7, 0.6, s * 0.62], [-1.2, 0.52, s * 0.62], [-0.7, 0.6, s * 0.62]], 0.03, 5); if (!lod) b.tube(MAT.leather, [[1.95, 2.1, s * 0.12], [2.9, 1.9, s * 0.3], [4.2, 1.85, s * 0.45]], 0.008, 3); }); b.cyl(MAT.woodDark, [1.4, 0.62, 0], [4.6, 0.95, 0], 0.05, 0.035, 7); b.box(MAT.wood, [1.95, 0.68, 0], [0.09, 0.09, 1.5]); b.mesh(body);
  const mkw = (x, r) => [1, -1].map((s) => { const n = node(body, x, r, s * 0.86), w = new Builder(lod), c = paint(0xb0892f); w.lathe(MAT.iron, [[r - 0.07, -0.035], [r, -0.035], [r, 0.035], [r - 0.07, 0.035]], 26); w.lathe(c, [[r - 0.12, -0.03], [r - 0.06, -0.03], [r - 0.06, 0.03], [r - 0.12, 0.03], [r - 0.12, -0.03]], 26); w.cyl(c, [0, 0, -0.11], [0, 0, 0.11], 0.1, 0.08, 10); for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI; w.cyl(c, [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], [Math.cos(a) * (r - 0.09), Math.sin(a) * (r - 0.09), 0], 0.022, 0.018, 5); } w.mesh(n); n.userData.r = r; return n; });
  const wheels = [...mkw(1.15, 0.46), ...mkw(-1.15, 0.62)], horses = [0.5, -0.5].map((z, i) => { const h = makeHorse(THREE, { lod, seed: i + (o.seed || 0) }); h.position.set(3.35, 0, z); h.userData.ph = i * 0.13; body.add(h); return h; });
  if (o.runners) { wheels.forEach((w) => { w.visible = false; }); const r = new Builder(lod); r.both((s) => { r.tube(MAT.iron, [[-1.9, 0.05, s * 0.75], [1.5, 0.05, s * 0.75], [2.0, 0.16, s * 0.75], [2.3, 0.42, s * 0.75]], 0.045, 6); for (const x of [-1.2, 1.1]) r.cyl(MAT.woodDark, [x, 0.05, s * 0.75], [x, 0.62, s * 0.5], 0.04, 0.04, 6); }); r.mesh(body); }
  const so = { bg: '#1f3a2c', fg: '#d6b35a', font: 'Georgia, serif', glow: 0 }, tx = o.line ?? 'BRIGHTON & BOSTON'; for (const s of [1, -1]) addSign(body, tx, xc, 1.18, s * 0.93, 2.3, 0.2, -s * PI / 2, so);
  return finish(root, o, { name: 'Two-horse omnibus', L: 7.0, W: 2.0, H: 2.6, year: 1850, seats, doors: [1, -1].map((side) => ({ side, x: -2.1, rear: 1, y: 0.4, set() {} })), driver: { part: body, x: 1.7, y: 2.02, z: 0 }, front: 5, rig: { len: 7.0, parts: [{ node: body, f: 3.85, r: 6.15, lf: 1.15, lr: -1.15 }], wheels, horses }, c: 'imagined' });
}

function platformCar(o, D) { // closed car with open platforms: horsecar (1858) and early electric box car (1889 on)
  const lod = o.lod || 0, root = new THREE.Object3D(), body = node(root), b = new Builder(lod), seats = [], main = paint(D.color), cream = paint(D.cream), gold = paint(0xb8913f), fl = D.fl, cl = D.L - D.plat * 2, hw = D.W / 2, yS = fl + 0.78, yT = fl + 1.56, ye = fl + 1.86, rf = flat(0x6a665d);
  const ew = [{ u0: -0.92, u1: -0.45, y0: yS, y1: yT }, { u0: 0.45, u1: 0.92, y0: yS, y1: yT }, { u0: -0.34, u1: 0.34, y0: fl - 0.16, y1: yT + 0.14, kind: 'gap' }].map((w) => ({ ...w, u0: clamp(w.u0, -hw + 0.12, hw), u1: clamp(w.u1, -hw, hw - 0.12) }));
  shell(b, { L: cl, W: D.W, y0: fl - 0.16, ye, H: 0.13, p: 2, nose: { n: 14, len: 0.05 }, tum: (y) => (y < yS ? 0.13 * ((yS - y) / 0.95) ** 1.5 : 0), floor: fl, floorMat: IN.wfloor, wr: 0.07, spine: cl / 2 - 0.1, over: 0.06, sideR: evenWins(-cl / 2 + 0.16, cl / 2 - 0.16, D.wins, 0.1, yS, yT), front: ew, back: ew, bands: [[fl + 0.32, cream], [fl + 0.35, gold], [yS - 0.03, main], [yS, gold], [9, cream]], roof: rf, inner: IN.cream, innerLow: IN.cherry, innerSplit: yS - 0.02, frame: IN.cherry });
  const cy = ye + 0.1, cL = cl - 0.5; shell(b, { L: cL, W: D.W * 0.5, y0: cy, ye: cy + 0.27, H: 0.09, p: 2, nose: { n: 10, len: 0.1 }, sideR: evenWins(-cL / 2 + 0.2, cL / 2 - 0.2, D.wins + 1, 0.12, cy + 0.07, cy + 0.22), front: [], back: [], bands: [[9, cream]], roof: rf, wr: 0.02, frame: IN.cherry, over: 0.05, noUnder: 1 });
  for (const d of [1, -1]) { // platforms, dashers, hoods
    const x0 = d * cl / 2, x1 = d * D.L / 2, n = lod ? 6 : 12, R = Array.from({ length: n + 1 }, (_, i) => { const t = (i / n - 0.5) * PI; return [x0 + d * (D.plat - 0.04) * Math.max(0, Math.cos(t)) ** 0.55, Math.sin(t) * (hw - 0.12)]; }), mid = R.slice(lod ? 1 : 2, lod ? -1 : -2);
    b.add(MAT.wood, { p: [[x0, fl - 0.1, 0], ...R.map((q) => [q[0], fl - 0.1, q[1]])], i: R.slice(1).flatMap((_, i) => [0, i + 1, i + 2]) }); b.loft(main, [mid.map((q) => [q[0], fl - 0.24, q[1]]), mid.map((q) => [q[0] + d * 0.03, fl + 0.86, q[1]])], { closed: false }); if (!lod) b.tube(MAT.brass, mid.map((q) => [q[0] + d * 0.03, fl + 0.89, q[1]]), 0.018, 6);
    b.grid(rf, (u, v) => { const q = R[Math.round(v * n)]; return [lerp(x0, q[0] + d * 0.06, u), ye + 0.13 - 0.2 * u * u - 0.12 * Math.abs(v * 2 - 1) ** 2.5, q[1] * 1.05]; }, lod ? 2 : 4, n);
    b.both((s) => { if (D.vest) b.cyl(MAT.wood, [x0 + d * D.plat * 0.75, fl + 0.86, s * 0.62], [x0 + d * D.plat * 0.75, ye - 0.05, s * 0.62], 0.03, 0.03, 6); if (!lod) { b.box(MAT.iron, [x0 + d * 0.34, fl - 0.36, s * (hw - 0.08)], [0.5, 0.03, 0.24]); for (const e of [0.1, 0.58]) b.box(MAT.iron, [x0 + d * e, fl - 0.23, s * (hw - 0.16)], [0.03, 0.28, 0.06]); b.cyl(MAT.brass, [x0 + d * 0.07, fl + 0.2, s * (hw - 0.1)], [x0 + d * 0.07, fl + 1.3, s * (hw - 0.1)], 0.015, 0.015, 6); } });
    b.cyl(MAT.iron, [x1 - d * 0.35, fl - 0.1, 0.42], [x1 - d * 0.35, fl + 0.92, 0.42], 0.022, 0.022, 6); if (!lod) b.tube(MAT.iron, [[x1 - d * 0.35, fl + 0.92, 0.42], [x1 - d * 0.35, fl + 0.96, 0.18]], 0.018, 6);
    if (D.electric) { b.box(MAT.black, [x1 - d * 0.32, fl + 0.45, -0.3], [0.3, 0.95, 0.34], { r: 0.04 }); if (!lod) b.box(MAT.brass, [x1 - d * 0.32, fl + 0.96, -0.36], [0.26, 0.03, 0.04]); b.cyl(MAT.head, [x1, fl + 0.55, 0], [x1 + d * 0.09, fl + 0.55, 0], 0.13, 0.13, 12); b.box(MAT.iron, [x1 - d * 0.1, 0.24, 0], [0.06, 0.16, D.W * 0.72]); b.both((s) => b.box(MAT.iron, [x1 - d * 0.3, fl - 0.36, s * 0.5], [0.05, 0.5, 0.05], { rot: [0, 0, d * 0.7] })); }
  }
  for (const s of [1, -1]) { benchLong(b, seats, body, -cl / 2 + 0.2, cl / 2 - 0.2, s, hw - 0.1, fl, D.seat, { d: 0.44 }); straps(b, -cl / 2 + 0.2, cl / 2 - 0.2, s * 0.45, ye - 0.06, MAT.brass, 0x6b4a2c); } lampRow(b, D.electric ? [-cl / 4, 0, cl / 4] : [0], ye + 0.02, [0]);
  b.both((s) => { b.box(MAT.iron, [0, D.r + 0.12, s * 0.95], [D.wb + 1, 0.1, 0.07]); for (const k of [-1, 1]) b.box(MAT.iron, [k * D.wb / 2, D.r, s * 0.95], [0.22, 0.3, 0.12], { r: 0.03 }); }); b.mesh(body);
  const wheels = [1, -1].map((k) => axle(body, k * D.wb / 2, D.r, 1.435, lod, D.electric ? 0 : 7)), so = { bg: D.signBg, fg: D.signFg, font: 'Georgia, serif', glow: 0 };
  for (const s of [1, -1]) { addSign(body, o.line || '', 0, ye - 0.13, s * (hw + 0.012), cl * 0.72, 0.17, -s * PI / 2, so); addSign(body, (o.sign || '').toUpperCase(), 0, ye + 0.36, s * (hw * 0.5 + 0.04), 1.9, 0.22, -s * PI / 2, { bg: '#f1ead2', fg: '#7a1a12', font: 'Georgia, serif' }); }
  return { root, body, seats, wheels, ye: cy + 0.37 };
}
export function makeHorsecar(_T, o = {}) { // Cambridge Railroad: a red car (the color comes from a guide of about 1885)
  const c = platformCar(o, { L: 5.4, W: 2.1, plat: 0.95, fl: 0.74, wb: 1.7, r: 0.38, wins: 6, color: o.color || 0x8e2318, cream: 0xe2d2a4, seat: IN.red, signBg: '#e2d2a4', signFg: '#5b1a12' }), lod = o.lod || 0, n = o.horses || 2, b = new Builder(lod); b.cyl(MAT.woodDark, [2.6, 0.62, 0], [5.3, 0.95, 0], 0.045, 0.035, 6); b.box(MAT.wood, [2.95, 0.66, 0], [0.09, 0.09, 1.3]); if (!lod) b.both((s) => b.tube(MAT.leather, [[2.5, 1.75, s * 0.1], [3.8, 1.8, s * 0.3], [5.0, 1.85, s * 0.42]], 0.008, 3)); b.mesh(c.body);
  const horses = (n === 2 ? [0.45, -0.45] : [0]).map((z, i) => { const h = makeHorse(THREE, { lod, seed: i + 1 + (o.seed || 0) }); h.position.set(4.25, 0, z); h.userData.ph = i * 0.17; c.body.add(h); return h; });
  return finish(c.root, o, { name: 'Horsecar', L: 8.5, W: 2.1, H: 3.05, year: 1875, seats: c.seats, doors: [1, -1].map((side) => ({ side, x: -2.3, y: 0.4, set() {} })), driver: { part: c.body, x: 2.3, y: 0.66, z: 0, stand: 1 }, front: 5.8, rig: { len: 8.5, parts: [{ node: c.body, f: 4.95, r: 6.65, lf: 0.85, lr: -0.85 }], wheels: c.wheels, horses } });
}
export function makeElectricCar(_T, o = {}) { // small closed car on one truck, West End Street Railway. Colors imagined
  const L = 8.0, late = (o.year || 1900) >= 1915, c = platformCar(o, { L, W: 2.4, plat: 1.15, fl: 0.88, wb: 2.1, r: 0.4, wins: 7, electric: 1, vest: 1, color: o.color || (late ? 0x2f4a34 : 0x7d1f1a), cream: 0xe4d6ac, seat: IN.rattan, signBg: '#e4d6ac', signFg: '#4b1a12' });
  return finish(c.root, o, { name: 'Small electric car', L, W: 2.4, H: 3.45, year: 1900, seats: c.seats, doors: [1, -1].map((side) => ({ side, x: -L / 2 + 0.5, y: 0.45, set() {} })), driver: { part: c.body, x: 3.4, y: 0.78, z: 0.05, stand: 1 }, poles: [trolleyPole(c.body, 0.4, c.ye - 0.02, 4.4, o.lod || 0)], front: L / 2, rig: single(c.body, L, 1.05, null, c.wheels) });
}

// ================================================================ big streetcars
const three = (y0, y1, a = 0.98) => [{ u0: -a, u1: -0.41, y0, y1 }, { u0: -0.33, u1: 0.33, y0, y1 }, { u0: 0.41, u1: a, y0, y1 }];
export function makeCenterEntrance(_T, o = {}) { // BERy center-entrance car, 1917-20, 56 seats. Color by year not confirmed
  const lod = o.lod || 0, root = new THREE.Object3D(), body = node(root), b = new Builder(lod), seats = [], L = 14.9, W = 2.67, fl = 0.84, main = paint(o.color || 0x2f4a34), cream = paint(0xe3d3a3), yS = 1.62, yT = 2.52, ye = 2.86, hw = W / 2, T = (o.sign || '').toUpperCase();
  const doors = [1, -1].map((side) => ({ side, x: 0, w: 1.9, y0: 0.42, y1: 2.5, z: hw, leaves: 2, type: 'slide' })), wins = [...evenWins(-6.55, -1.12, 7, 0.1, yS, yT), ...evenWins(1.12, 6.55, 7, 0.1, yS, yT)];
  shell(b, { L, W, y0: 0.42, ye, H: 0.42, p: 2.1, nose: { n: 3.2, len: 0.62 }, sideR: wins, doors, front: three(yS, yT), back: three(yS, yT), floor: fl, bands: [[0.6, MAT.black], [1.52, main], [1.57, paint(0xb8913f)], [2.62, cream], [9, main]], roof: flat(0x55564f), inner: IN.cream, innerLow: IN.green, innerSplit: 1.55, frame: IN.cherry, fw: 0.028 });
  if (!lod) { for (const s of [1, -1]) b.box(IN.floor, [0, 0.62, s * 0.95], [1.9, 0.03, 0.7]); for (const x of [-0.98, 0.98]) for (const z of [-0.55, 0.55]) pole(b, x, z, fl, 2.95, MAT.brass); }
  for (const s of [1, -1]) for (const e of [1, -1]) { for (let i = 0; i < 5; i++) seatPair(b, seats, body, e * (1.75 + i * 0.84), s, hw - 0.1, fl, IN.rattan, { railMat: MAT.brass, frame: MAT.iron }); benchLong(b, seats, body, e > 0 ? 5.6 : -6.6, e > 0 ? 6.6 : -5.6, s, hw - 0.12, fl, IN.rattan); }
  straps(b, -6, 6, 0.4, 2.86, MAT.brass); straps(b, -6, 6, -0.4, 2.86, MAT.brass); lampRow(b, [-5, -2.5, 0, 2.5, 5], 3.18, [0]);
  for (const d of [1, -1]) { b.cyl(MAT.head, [d * (L / 2 - 0.02), 1.12, 0], [d * (L / 2 + 0.06), 1.12, 0], 0.15, 0.15, 14); b.box(MAT.iron, [d * (L / 2 - 0.1), 0.5, 0], [0.34, 0.14, 1.9], { r: 0.03 }); b.box(MAT.iron, [d * (L / 2 + 0.05), 0.55, 0], [0.4, 0.1, 0.14]); } b.mesh(body);
  const D = addDoors(body, b, doors, main), K = [4.6, -4.6].map((x) => truck(body, x, 1.5, 0.33, lod)); for (const d of [1, -1]) addSign(body, T, d * (L / 2 + 0.005), 2.7, 0, 1.0, 0.18, d > 0 ? 0 : PI); for (const s of [1, -1]) addSign(body, T, 1.9, 2.7, s * (hw + 0.012), 1.3, 0.16, -s * PI / 2);
  return finish(root, o, { name: 'Center-entrance car', L, W, H: 3.4, year: 1925, seats, doors: D, driver: { part: body, x: 6.6, y: fl + 0.44, z: 0 }, poles: [trolleyPole(body, 1.2, 3.24, 4.4, lod)], front: L / 2, rig: single(body, L, 4.6, K, K.flatMap((t) => t.wheels)) });
}
export function makeType5(_T, o = {}) { // semi-convertible one-man car, 1922-28
  const lod = o.lod || 0, root = new THREE.Object3D(), body = node(root), b = new Builder(lod), seats = [], L = 13.7, W = 2.6, fl = 0.92, main = paint(o.color || 0xc4581f), cream = paint(0xe9dcb2), yS = 1.66, yT = 2.54, ye = 2.82, hw = W / 2, T = (o.sign || '').toUpperCase();
  const doors = [1, -1].flatMap((side) => [5.72, -5.72].map((x) => ({ side, x, w: 0.92, y0: 0.5, y1: 2.56, z: hw - 0.04 })));
  shell(b, { L, W, y0: 0.5, ye, H: 0.44, p: 2.1, nose: { n: 2.6, len: 0.55, taper: 0.1, tl: 1.7 }, sideR: evenWins(-5.15, 5.15, 13, 0.095, yS, yT), doors, front: three(yS, yT, 0.94), back: three(yS, yT, 0.94), floor: fl, bands: [[0.62, MAT.black], [1.56, main], [1.6, paint(0x2b2b2b)], [9, cream]], roof: flat(0x6a6b66), inner: IN.cream, innerLow: IN.cherry, innerSplit: 1.6, frame: IN.cherry, fw: 0.026 });
  for (const s of [1, -1]) { for (let i = 0; i < 9; i++) seatPair(b, seats, body, -3.6 + i * 0.82, s, hw - 0.1, fl, IN.oak, { railMat: MAT.brass, frame: MAT.iron, w: 0.84 }); benchLong(b, seats, body, 3.7, 5.1, s, hw - 0.12, fl, IN.oak); benchLong(b, seats, body, -5.1, -4.2, s, hw - 0.12, fl, IN.oak); straps(b, -5, 5, s * 0.38, 2.84); }
  lampRow(b, [-4.4, -2.2, 0, 2.2, 4.4], 3.16, [0]); for (const x of [-5.1, 5.1]) for (const z of [-0.5, 0.5]) pole(b, x, z, fl, 2.95, MAT.steel);
  if (!lod) { b.both((s) => { for (const x of [5.72, -5.72]) b.box(IN.floor, [x, 0.7, s * 0.98], [0.9, 0.03, 0.55]); }); for (const d of [1, -1]) { b.box(MAT.black, [d * 6.2, fl + 0.5, -0.4], [0.32, 1, 0.34], { r: 0.04 }); for (let i = 0; i < 9; i++) b.box(MAT.woodGrey, [d * (L / 2 - 0.02), 0.2, (i - 4) * 0.19], [0.5, 0.03, 0.05]); } for (let i = 0; i < 6; i++) b.box(MAT.steel, [-3.5 + i * 1.4, 3.27, 0.35], [0.4, 0.12, 0.3], { r: 0.03 }); }
  b.both((s) => b.box(MAT.iron, [0.4, 0.52, s * 0.75], [2.2, 0.36, 0.5], { r: 0.03 })); for (const d of [1, -1]) { b.cyl(MAT.head, [d * (L / 2 - 0.03), 1.2, 0], [d * (L / 2 + 0.06), 1.2, 0], 0.15, 0.15, 14); b.box(MAT.iron, [d * (L / 2 - 0.12), 0.56, 0], [0.36, 0.14, 1.7], { r: 0.03 }); } b.mesh(body);
  const D = addDoors(body, b, doors, main), K = [4.1, -4.1].map((x) => truck(body, x, 1.5, 0.33, lod, { motor: 1 })); for (const d of [1, -1]) addSign(body, T, d * (L / 2 + 0.005), 2.68, 0, 0.95, 0.18, d > 0 ? 0 : PI); for (const s of [1, -1]) addSign(body, T, 0, 2.69, s * (hw + 0.012), 1.5, 0.17, -s * PI / 2);
  return finish(root, o, { name: 'Type 5 streetcar', L, W, H: 3.4, year: 1925, seats, doors: D, driver: { part: body, x: 5.95, y: fl + 0.44, z: -0.15 }, poles: [trolleyPole(body, 1.0, 3.26, 4.6, lod)], front: L / 2, rig: single(body, L, 4.1, K, K.flatMap((t) => t.wheels)) });
}
export function makePCC(_T, o = {}) { // Pullman-Standard for Boston. Orange and cream, or green and white from 1967
  const lod = o.lod || 0, root = new THREE.Object3D(), body = node(root), b = new Builder(lod), seats = [], L = 14.05, W = 2.54, fl = 0.84, green = (o.year || 1950) >= 1959, main = paint(o.color || (green ? 0x0d6a45 : 0xcf5c1c)), top = paint(green ? 0xe9e9e2 : 0xe9dcb6), yS = 1.6, yT = 2.3, ye = 2.6, hw = W / 2, T = (o.sign || '').toUpperCase();
  const doors = [{ side: 1, x: 5.05, w: 1.2, y0: 0.42, y1: 2.42, z: hw - 0.05 }, { side: 1, x: -0.35, w: 1.35, y0: 0.42, y1: 2.42, z: hw }, { side: -1, x: -0.35, w: 1.35, y0: 0.42, y1: 2.42, z: hw }];
  const back = evenWins(-6.0, -1.14, 7, 0.085, yS, yT), wR = [...evenWins(0.45, 4.35, 5, 0.085, yS, yT), ...back], wL = [...evenWins(0.45, 5.0, 6, 0.085, yS, yT), ...back, { u0: 5.12, u1: 5.75, y0: yS, y1: yT }];
  shell(b, { L, W, y0: 0.38, ye, H: 0.44, p: 2.3, yk: 1.5, noseF: { n: 2.5, len: 0.95, rake: 0.42, taper: 0.1, tl: 1.7, under: 0.06 }, noseB: { n: 2.3, len: 0.95, rake: 0.3, taper: 0.1, tl: 1.5, under: 0.06 }, tum: (y) => (y < 0.8 ? 0.05 * (0.8 - y) / 0.4 : y > 2.3 ? 0.06 * (y - 2.3) / 0.3 : 0), sideR: wR, sideL: wL, doors, front: [{ u0: -0.98, u1: -0.03, y0: 1.52, y1: 2.32, r: 0.08 }, { u0: 0.03, u1: 0.98, y0: 1.52, y1: 2.32, r: 0.08 }], back: three(yS, yT, 0.94), floor: fl, bands: [[1.46, main], [1.5, paint(green ? 0xe9e9e2 : 0x3a2a1c)], [9, top]], roof: paint(green ? 0xdadbd4 : 0xc9bf9f), inner: IN.cream, innerLow: IN.lgrey, innerSplit: 1.55, frame: MAT.rubber, fw: 0.02, wr: 0.09 });
  const sm = flat(green ? 0x2d5a44 : 0x7a4a2a, 0.55); for (let i = 0; i < 4; i++) seatPair(b, seats, body, 0.85 + i * 0.86, 1, hw - 0.1, fl, sm, { n: i < 2 ? 1 : 2, w: i < 2 ? 0.46 : 0.86 }); for (let i = 0; i < 5; i++) seatPair(b, seats, body, 0.85 + i * 0.8, -1, hw - 0.1, fl, sm, { n: 1, w: 0.46 }); for (const s of [1, -1]) for (let i = 0; i < 5; i++) seatPair(b, seats, body, -1.85 - i * 0.78, s, hw - 0.1, fl, sm); if (!lod) b.box(sm, [-6.05, fl + 0.42, 0], [0.5, 0.14, 1.7], { r: 0.05 });
  for (const [x, z] of [[4.4, 0.45], [0.4, 0.45], [-1.1, 0.45], [-1.1, -0.45], [0.4, -0.45]]) pole(b, x, z, fl, 2.8); lightStrip(b, -5.6, 5.0, 2.86, [0.42, -0.42], 0.07);
  if (!lod) { for (const z of [0.4, -0.4]) b.cyl(MAT.chrome, [-5.6, 2.62, z], [4.6, 2.62, z], 0.015, 0.015, 6); for (const d of doors) b.box(IN.floor, [d.x, 0.62, d.side * 0.95], [d.w, 0.03, 0.55]); b.box(IN.black, [5.85, fl + 0.4, -0.2], [0.35, 0.8, 1.3], { r: 0.08 }); b.box(MAT.chrome, [4.75, fl + 0.85, 0.05], [0.2, 0.34, 0.2], { r: 0.03 }); b.cyl(MAT.chrome, [4.75, fl, 0.05], [4.75, fl + 0.7, 0.05], 0.03, 0.03, 6); b.box(top, [-1, 3.05, 0], [5.4, 0.12, 0.7], { r: 0.05 }); }
  b.cyl(MAT.chrome, [L / 2 - 0.1, 1.06, 0], [L / 2 + 0.02, 1.06, 0], 0.17, 0.16, 18); b.ell(MAT.head, [L / 2 + 0.01, 1.06, 0], [0.05, 0.13, 0.13], 12); b.tube(MAT.steel, Array.from({ length: 9 }, (_, i) => { const t = (i / 8 - 0.5) * 2.3; return [L / 2 - 0.97 + 0.99 * Math.cos(t), 0.6, 1.16 * Math.sin(t)]; }), 0.06, 6, { fy: 1.4, fz: 0.6 }); b.both((s) => { b.ell(MAT.tail, [-L / 2 + 0.2, 1.1, s * 0.8], [0.09, 0.07, 0.07], 8); b.ell(MAT.amber, [L / 2 - 0.34, 0.98, s * 0.95], [0.07, 0.06, 0.06], 8); }); b.box(MAT.black, [-0.6, 0.42, 0], [6.4, 0.26, 1.7]); b.mesh(body);
  const D = addDoors(body, b, doors, main), K = [3.4, -3.4].map((x) => truck(body, x, 1.83, 0.32, lod, { motor: 1 })); addSign(body, T, L / 2 - 0.35, 2.46, 0, 1.0, 0.19, 0); addSign(body, T, 2.5, 2.45, hw - 0.004, 1.2, 0.16, -PI / 2);
  return finish(root, o, { name: 'PCC streetcar', L, W, H: 3.12, year: 1950, seats, doors: D, driver: { part: body, x: 5.35, y: fl + 0.46, z: -0.4 }, poles: [trolleyPole(body, -0.6, 3.08, 4.9, lod)], front: L / 2, rig: single(body, L, 3.4, K, K.flatMap((t) => t.wheels)) });
}

// ================================================================ articulated light rail
function bellows(par, x, y0, y1, w, lod, d) { // y0 to y1 outside, d the floor height inside
  const n = node(par, x, 0, 0, 'bellows'), b = new Builder(lod), k = lod ? 1 : 5; for (let i = 0; i < k; i++) { const xx = lod ? 0 : (i - 2) * 0.12, t = lod ? 0.6 : 0.075; b.both((s) => b.box(MAT.rubber, [xx, (y0 + y1) / 2, s * (w / 2 - 0.06)], [t, y1 - y0, 0.06])); b.box(MAT.rubber, [xx, y1, 0], [t, 0.06, w - 0.1]); }
  if (!lod) { b.both((s) => b.box(IN.grey, [0, (d + y1) / 2, s * (w / 2 - 0.13)], [0.64, y1 - d, 0.02])); b.box(IN.lgrey, [0, y1 - 0.06, 0], [0.64, 0.02, w - 0.26]); b.cyl(IN.floor, [0, d - 0.02, 0], [0, d + 0.006, 0], w * 0.42, w * 0.42, 20); } b.mesh(n); return n;
}
function lrv(o, D) { // two halves on three trucks, or two ends and a short middle on its own truck
  const lod = o.lod || 0, root = new THREE.Object3D(), W = D.W, hw = W / 2, seats = [], doors = [], wheels = [], parts = [], mid = D.mid || 0, H = D.H, gap = 0.62, half = (D.L - gap * (mid ? 2 : 1) - mid) / 2, ye = D.ye, front = D.L / 2, jx = -half / 2 - gap / 2, led = D.led ? { fg: '#ffb000', glow: 0.8 } : { fg: '#f4f4ee', glow: 0.25 };
  const sign = `${o.num || ''} ${o.sign || ''}`.trim(), txt = D.led ? sign : sign.toUpperCase(), bands = D.bands(o), roof = paint(D.roofC), dm = paint(D.doorC);
  const mkEnd = (dir) => { // built facing +x, inner end at -half/2; the rear one is turned around
    const part = node(root), g = node(part), b = new Builder(lod), x0 = -half / 2, fl = D.fl, dl = [], S = [];
    for (const side of [1, -1]) for (const q of D.doors) dl.push({ side, x: half / 2 - q, w: D.dw, y0: D.stepY, y1: D.yT + 0.06, z: hw - (D.tum ? D.tum(2) : 0) * 0.5, type: D.slide ? 'slide' : 'fold' });
    const xs = [x0 + 0.12, ...dl.filter((d) => d.side === 1).flatMap((d) => [d.x - d.w / 2 - 0.09, d.x + d.w / 2 + 0.09]).sort((a, c) => a - c), half / 2 - D.cab], wins = []; for (let i = 0; i < xs.length - 1; i += 2) if (xs[i + 1] - xs[i] > 0.5) wins.push(...evenWins(xs[i], xs[i + 1], Math.max(1, Math.round((xs[i + 1] - xs[i]) / D.ww)), 0.1, D.yS, D.yT));
    if (D.cabWin !== 0) wins.push({ u0: half / 2 - 1.5, u1: half / 2 - 0.8, y0: D.yS, y1: D.yT }); const near = dl.some((d) => d.side === 1 && d.x + d.w / 2 > half / 2 - 1.55); if (near && D.cabWin !== 0) wins.pop();
    shell(b, { L: half, W, y0: D.y0, ye, H: H - ye, p: D.p || 3.4, spine: half / 2 - 0.5, noseF: D.nose, noseB: { n: 20, len: 0.02 }, yk: D.yk, noB: 1, tum: D.tum, sideR: wins, doors: dl, front: D.front, floor: fl, bands, bandsF: D.bandsF, roof, inner: IN.lgrey, innerLow: D.innerLow || IN.grey, innerSplit: D.yS - 0.05, frame: MAT.rubber, fw: 0.018, wr: D.wr ?? 0.08, ceil: IN.lgrey });
    D.seat(b, S, part, half, fl, hw, D); if (dir < 0) for (const s of S) { s.x = -s.x; s.z = -s.z; s.h = wrap(s.h + PI); s.side = -s.side; } seats.push(...S); D.extra?.(b, half); lightStrip(b, x0 + 0.2, half / 2 - D.cab - 0.2, H - 0.2, [0.45, -0.45], 0.12);
    if (!lod) { for (const d of dl) { if (fl - D.stepY > 0.2) { b.box(IN.floor, [d.x, D.stepY + 0.02, d.side * (hw - 0.22)], [d.w, 0.04, 0.4]); b.box(IN.yellow, [d.x, fl + 0.004, d.side * (hw - 0.47)], [d.w, 0.012, 0.06]); } for (const e of [-1, 1]) pole(b, d.x + e * d.w / 2, d.side * (hw - 0.42), fl, H - 0.18, D.poleM); } for (const z of [0.42, -0.42]) b.cyl(D.poleM || MAT.chrome, [x0 + 0.2, H - 0.42, z], [half / 2 - D.cab, H - 0.42, z], 0.016, 0.016, 6); b.box(IN.grey, [half / 2 - D.cab + 0.1, (fl + H) / 2 - 0.1, -hw * 0.45], [0.05, H - fl - 0.3, hw * 1.05]); b.box(IN.black, [half / 2 - 0.62, fl + 0.45, 0], [0.4, 0.85, W * 0.7], { r: 0.08 }); }
    b.box(MAT.black, [half / 2 - 0.1, 0.42, 0], [0.5, 0.2, 0.3], { r: 0.03 }); b.both((s) => b.box(MAT.black, [-0.6, 0.42, s * 0.85], [half * 0.38, 0.36, 0.5])); if (!lod) for (let i = 0; i < 3; i++) b.box(MAT.alu, [-half * 0.12 + i * half * 0.2, H + 0.1, 0], [half * 0.16, 0.28, 1.3], { r: 0.05 }); b.mesh(g);
    for (const d of addDoors(g, b, dl, dm, { fullGlass: D.glassDoor, sill: 0.8 })) doors.push({ ...d, side: dir * d.side, x: dir * d.x, part }); const t = truck(g, half / 2 - D.tk, 1.9, 0.33, lod, { motor: 1 }); t.px = dir * t.x; t.wheels.forEach((w) => { w.userData.rev = dir < 0; }); wheels.push(...t.wheels);
    addSign(g, dir > 0 ? txt : (o.num || ''), half / 2 + D.signX, D.signY, 0, 1.25, 0.22, 0, led); for (const s of [1, -1]) addSign(g, txt, 0.2, D.yT + (ye - D.yT) * 0.55, s * (hw - (D.tum ? D.tum(D.yT + 0.1) : 0) + 0.012), 1.3, 0.17, -s * PI / 2, led);
    if (dir < 0) g.rotation.y = PI; return { part, g, t };
  };
  const E = mkEnd(1), R = mkEnd(-1), fj = front - (mid ? mid / 2 + gap / 2 : 0), rj = front + (mid ? mid / 2 + gap / 2 : 0); // joints, from the front
  parts.push({ node: E.part, f: D.tk, r: fj, lf: half / 2 - D.tk, lr: jx, trucks: [E.t] });
  if (mid) {
    const part = node(root), b = new Builder(lod), m2 = mid / 2, fl = 0.42; shell(b, { L: mid, W, y0: 0.3, ye, H: H - ye, p: D.p || 3.4, spine: m2 - 0.1, nose: { n: 20, len: 0.02 }, noF: 1, noB: 1, tum: D.tum, sideR: [{ u0: -m2 + 0.15, u1: m2 - 0.15, y0: D.yS, y1: D.yT }], front: [], back: [], floor: fl, bands, roof, inner: IN.lgrey, frame: MAT.rubber, fw: 0.018, wr: 0.08, ceil: IN.lgrey }); for (const s of [1, -1]) for (const e of [1, -1]) seatPair(b, seats, part, e * 0.55, s, hw - 0.1, fl, D.seatM, { rev: e < 0 ? 0 : 1, style: 'shell', pad: D.pad }); if (!lod) b.box(MAT.alu, [0, H + 0.1, 0], [mid * 0.8, 0.26, 1.4], { r: 0.05 }); b.mesh(part);
    const t = truck(part, 0, 1.9, 0.33, lod); wheels.push(...t.wheels); for (const e of [1, -1]) bellows(part, e * (m2 + gap / 2), 0.45, H - 0.16, W - 0.04, lod, fl); parts.push({ node: part, f: fj, r: rj, lf: m2 + gap / 2, lr: -m2 - gap / 2, trucks: [t] });
  } else { const jn = node(root), t = truck(jn, 0, 1.9, 0.33, lod); wheels.push(...t.wheels); bellows(jn, 0, 0.62, H - 0.12, W - 0.04, lod, D.fl); parts.push({ node: jn, f: front - 0.6, r: front + 0.6, lf: 0.6, lr: -0.6, trucks: [t] }); }
  parts.push({ node: R.part, f: rj, r: D.L - D.tk, lf: -jx, lr: -(half / 2 - D.tk), trucks: [R.t] });
  for (const d of doors) d.s = (d.part === E.part ? half / 2 : D.L - half / 2) - d.x;
  const P = pantograph(E.g, -half / 2 + 1.5, H + 0.02, lod);
  return finish(root, o, { name: D.name, L: D.L, W, H, year: D.year, seats, doors, driver: { part: E.part, x: half / 2 - 1.05, y: D.fl + 0.46, z: 0 }, panto: [P], front, rig: { len: D.L, parts, wheels } });
}
const green = (y, lo = 0x0d6a45) => () => [[y, paint(lo)], [9, paint(0xe7e8e2)]];
export function makeBoeing(_T, o = {}) { // US Standard Light Rail Vehicle, in Boston 1976-2007
  return lrv(o, { name: 'Boeing light rail vehicle', year: 2000, L: 21.64, W: 2.7, H: 3.45, ye: 3.12, y0: 0.5, fl: 0.864, stepY: 0.55, yS: 1.62, yT: 2.62, yk: 1.5, ww: 1.35, cab: 1.75, doors: [2.55, 9.0], dw: 1.3, tk: 4.11, tum: (y) => (y > 1.5 ? 0.09 * (y - 1.5) / 1.6 : 0.05 * (1.5 - y)), nose: { n: 3.4, len: 0.55, rake: 0.24, taper: 0.2, tl: 1.5 }, front: [{ u0: -0.96, u1: 0.96, y0: 1.6, y1: 2.62, r: 0.14 }], bands: green(1.42), roofC: 0xb9bcb6, doorC: 0xe7e8e2, signY: 2.84, signX: -0.27, innerLow: IN.oak,
    seat: (b, S, p, half, fl, hw) => { for (const s of [1, -1]) for (let i = 0; i < 5; i++) seatPair(b, S, p, -half / 2 + 2.75 + i * 0.8, s, hw - 0.14, fl, flat(0x8a5a2c), { style: 'shell', pad: flat(0x6b4322) }); }, extra: (b, half) => { b.both((s) => { b.cyl(MAT.head, [half / 2 - 0.14, 1.12, s * 0.72], [half / 2 - 0.0, 1.12, s * 0.72], 0.1, 0.1, 12); b.box(MAT.tail, [half / 2 - 0.12, 1.12, s * 0.95], [0.14, 0.1, 0.1]); }); b.box(MAT.black, [half / 2 - 0.07, 0.72, 0], [0.2, 0.2, 1.9], { r: 0.05 }); } });
}
export function makeType7(_T, o = {}) { // Kinki Sharyo, from 1986
  return lrv(o, { name: 'Type 7 light rail car', year: 2000, L: 22.555, W: 2.642, H: 3.607, ye: 3.2, y0: 0.42, fl: 0.889, stepY: 0.5, yS: 1.66, yT: 2.68, yk: 1.45, ww: 1.4, cab: 1.75, doors: [2.6, 9.4], dw: 1.3, tk: 3.6, tum: (y) => (y > 1.6 ? 0.03 * (y - 1.6) : 0), nose: { n: 6, len: 0.35, rake: 0.13, taper: 0.12, tl: 1.1 }, wr: 0.06, glassDoor: 1, front: [{ u0: -1.04, u1: 1.04, y0: 1.52, y1: 2.72, r: 0.1 }], bands: green(1.5), roofC: 0xc2c5c0, doorC: 0xe7e8e2, signY: 2.94, signX: -0.17,
    seat: (b, S, p, half, fl, hw) => { for (const s of [1, -1]) for (let i = 0; i < 5; i++) seatPair(b, S, p, -half / 2 + 2.95 + i * 0.86, s, hw - 0.12, fl, flat(0xb8482a), { style: 'shell', pad: flat(0x8c3a24), rev: i > 2 && s < 0 }); }, extra: (b, half) => { b.both((s) => { b.box(MAT.head, [half / 2 - 0.05, 1.08, s * 0.82], [0.12, 0.16, 0.28], { r: 0.02 }); b.box(MAT.tail, [half / 2 - 0.05, 1.08, s * 0.52], [0.12, 0.14, 0.2], { r: 0.02 }); }); b.box(MAT.black, [half / 2 - 0.02, 0.62, 0], [0.16, 0.24, 2.1], { r: 0.05 }); } });
}
const lowFloor = (o, D) => lrv(o, { W: 2.642, ye: 3.18, y0: 0.32, fl: 0.4, stepY: 0.36, yS: 1.45, yT: 2.66, yk: 1.2, ww: 1.5, cab: 1.9, slide: 1, dw: 1.3, tk: 3.5, led: 1, glassDoor: 1, poleM: IN.yellow, tum: (y) => (y > 1.7 ? 0.04 * (y - 1.7) : 0), signY: 2.86, seat: (b, S, p, half, fl, hw, d) => { const up = half / 2 - 3.72; if (!b.lod) { b.box(IN.floor, [up - 0.05, fl + 0.16, 0], [2.5, 0.34, 2.4]); b.box(IN.yellow, [up - 1.29, fl + 0.332, 0], [0.05, 0.012, 1.0]); } for (const s of [1, -1]) { for (let i = 0; i < 3; i++) seatPair(b, S, p, up - 0.72 + i * 0.84, s, hw - 0.12, fl + 0.33, d.seatM, { style: 'shell', pad: d.pad }); for (let i = 0; i < 2; i++) seatPair(b, S, p, -half / 2 + 0.6 + i * 0.86, s, hw - 0.12, fl, d.seatM, { style: 'shell', pad: d.pad, rev: i }); } }, ...D });
export function makeType8(_T, o = {}) { // AnsaldoBreda, low floor in the middle
  const glass = paint(0x23282a); return lowFloor(o, { name: 'Type 8 low-floor car', year: 2025, L: 22.555, H: 3.596, mid: 2.5, doors: [2.1, 6.9], seatM: flat(0x2d5f4a), pad: flat(0x244a3b), nose: { n: 4.5, len: 0.5, rake: 0.2, taper: 0.14, tl: 1.1 }, front: [{ u0: -1.0, u1: 1.0, y0: 1.35, y1: 2.7, r: 0.12 }], signX: -0.3, bands: green(1.25), bandsF: [[0.95, paint(0x0d6a45)], [9, glass]], roofC: 0xc6c9c4, doorC: 0x3a4042, extra: (b, half) => b.both((s) => { b.ell(MAT.head, [half / 2 - 0.1, 0.92, s * 0.84], [0.1, 0.1, 0.12], 10); b.box(MAT.tail, [half / 2 - 0.05, 0.92, s * 0.55], [0.12, 0.08, 0.2], { r: 0.02 }); }) });
}
export function makeType9(_T, o = {}) { // CAF, 2018-20
  const glass = paint(0x16191b); return lowFloor(o, { name: 'Type 9 low-floor car', year: 2025, L: 21.946, H: 3.6, mid: 2.4, doors: [2.15, 6.8], seatM: flat(0x32383c), pad: flat(0x1f6b4a), nose: { n: 3.6, len: 0.62, rake: 0.3, taper: 0.16, tl: 1.1 }, front: [{ u0: -0.98, u1: 0.98, y0: 1.3, y1: 2.74, r: 0.16 }], signX: -0.46, bands: () => [[1.05, paint(0x0f7a4d)], [2.8, paint(0xeceee9)], [9, paint(0x0f7a4d)]], bandsF: [[0.85, paint(0x0f7a4d)], [9, glass]], roofC: 0xcfd2cd, doorC: 0x14171a, extra: (b, half) => b.both((s) => { b.box(MAT.head, [half / 2 - 0.16, 1.0, s * 0.88], [0.2, 0.09, 0.3], { r: 0.03, rot: [0, -s * 0.5, 0] }); b.box(MAT.tail, [half / 2 - 0.13, 0.88, s * 0.84], [0.2, 0.05, 0.3], { r: 0.02, rot: [0, -s * 0.5, 0] }); }) });
}

// ================================================================ railroad
function coach(par, lod, D0, seats, hero = 1) { // built around x = 0. hero 0: no seats or inner walls, for the far cars of a train
  const D = lod && !hero ? { ...D0, wins: Math.ceil(D0.wins / 2) } : D0, n = node(par), b = new Builder(lod), hw = D.W / 2, fl = D.fl, cl = D.L - (D.plat ? D.plat * 2 : 0), S = [], full = hero && !lod;
  const levels = D.bi ? [[1.25, 2.0], [3.05, 3.85]] : [[D.yS, D.yT]], wins = levels.flatMap(([a, c]) => evenWins(-cl / 2 + (D.dW || 0.5), cl / 2 - (D.dW || 0.5), D.wins, D.wg ?? 0.28, a, c)), dl = D.plat ? [] : [1, -1].flatMap((side) => [-1, 1].map((e) => ({ side, x: e * (cl / 2 - (D.dx || 0.85)), w: D.dw || 0.9, y0: D.bi ? 0.62 : fl - 0.02, y1: D.bi ? 2.65 : D.yT + 0.1, z: hw, type: 'slide', leaves: D.dw > 1 ? 2 : 1 })));
  shell(b, { L: cl, W: D.W, y0: D.y0, ye: D.ye, H: D.H - D.ye, p: D.p || 2.4, spine: cl / 2 - 0.2, nose: { n: 14, len: 0.08, ...D.nose }, sideR: wins, doors: dl, front: D.endW || [], back: D.endW || [], floor: fl, bands: D.bands, roof: D.roof, inner: D.inner || IN.cream, innerLow: D.innerLow || IN.cherry, innerSplit: D.bi ? 1.2 : D.yS - 0.04, frame: D.frame || IN.cherry, fw: 0.03, wr: D.wr ?? 0.03, ceil: IN.cream, floorMat: IN.carpet, plain: !hero });
  if (D.cler) { const cL = cl - 0.5, y = D.ye + 0.16; shell(b, { L: cL, W: D.W * 0.5, y0: y, ye: y + 0.32, H: 0.12, p: 2, nose: { n: 2.2, len: 0.7 }, sideR: evenWins(-cL / 2 + 0.9, cL / 2 - 0.9, lod ? 1 : Math.round(D.wins / 2), 0.25, y + 0.09, y + 0.26, { r: 0 }), front: [], back: [], bands: [[9, D.bands.at(-1)[1]]], roof: D.roof, over: 0.05, noUnder: 1 }); }
  if (D.plat) for (const d of [1, -1]) { const px = d * (cl / 2 + D.plat / 2), pe = d * (cl / 2 + D.plat - 0.06); b.box(MAT.wood, [px, fl - 0.08, 0], [D.plat, 0.12, D.W * 0.8]); b.box(D.roof, [px, D.ye + 0.12, 0], [D.plat, 0.05, D.W * 0.85]); b.both((s) => { b.cyl(MAT.iron, [pe, fl, s * 0.5], [pe, fl + 0.95, s * 0.5], 0.02, 0.02, 5); b.cyl(MAT.iron, [pe, fl + 0.95, s * 0.5], [pe, fl + 0.95, s * hw * 0.8], 0.02, 0.02, 5); for (let i = 0; i < 3; i++) b.box(MAT.wood, [px, 0.4 + i * 0.26, s * (hw - 0.05 - i * 0.1)], [D.plat * 0.8, 0.04, 0.26]); }); b.cyl(MAT.iron, [pe, fl, 0.2], [pe, fl + 1.1, 0.2], 0.018, 0.018, 5); }
  if (full) { const e = D.sx || 1.5, x0 = -cl / 2 + e, dx = (cl - 2 * e) / Math.max(1, D.rows - 1); for (let i = 0; i < D.rows; i++) for (const s of [1, -1]) seatPair(b, S, n, x0 + i * dx, s, hw - 0.1, D.bi ? 2.62 : fl, D.seat, { railMat: D.plat ? MAT.brass : MAT.chrome, frame: MAT.iron, w: D.sw || 0.92, rail: D.bi ? 0 : 1 }); if (D.bi) b.box(IN.carpet, [0, 2.58, 0], [cl * 0.72, 0.08, D.W - 0.16]); lampRow(b, [-cl / 3, 0, cl / 3], D.H - (D.cler ? -0.3 : 0.3), D.plat ? [0] : []); if (!D.plat) lightStrip(b, -cl / 2 + 1, cl / 2 - 1, D.H - 0.3, [0.5, -0.5]); }
  b.both((s) => b.box(MAT.iron, [0, fl - 0.4, s * 0.6], [cl * 0.35, 0.5, 0.6], { r: 0.03 })); for (const d of [1, -1]) b.box(MAT.iron, [d * (D.L / 2 - 0.05), 0.85, 0], [0.5, 0.2, 0.24], { r: 0.03 }); D.extra?.(b, cl); b.mesh(n);
  const DD = addDoors(n, b, dl, D.doorM || MAT.steel), tk = D.L / 2 - D.tk, T = [tk, -tk].map((x) => truck(n, x, D.wb || 2.1, D.r || 0.42, hero ? lod : 1, { z: 1.02 })); seats?.push(...S);
  return { node: n, len: D.L, tk, trucks: T, wheels: T.flatMap((t) => t.wheels), doors: (D.plat ? [1, -1].map((side) => ({ side, x: -(D.L / 2 - 0.4), y: 0.4, set() {} })) : DD).map((d) => ({ ...d, part: n })) };
}
const COAL = { c: 0x0c0c0d, r: 0.95, m: 0 };
function steamLoco(par, lod, D) { // drivers [x...], small wheels [[x, r]], boiler bx0 to bx1 at height by, radius br
  const n = node(par), b = new Builder(lod), blk = { c: 0x17181a, r: 0.38, m: 0.25 }, tr = D.trim ? paint(D.trim) : blk, cM = D.cabM ? paint(D.cabM) : blk, wheels = [], rods = [], y = D.by, r = D.br, xf = D.L / 2, sx = D.bx1 + 0.38, hl = [sx + 0.42, y + r + 0.22];
  b.box(MAT.iron, [0, D.rD + 0.12, 0], [D.L - 1.6, 0.16, 1.1]); b.cyl(blk, [D.bx0, y, 0], [D.bx1, y, 0], r * (D.fat || 1), r, 24); b.cyl(MAT.iron, [D.bx1, y, 0], [D.bx1 + 0.75, y, 0], r * 1.03, r * 1.03, 24); b.lathe(MAT.iron, [[0.001, D.bx1 + 0.83], [r * 0.6, D.bx1 + 0.81], [r * 0.95, D.bx1 + 0.75]], 24, { axis: 'x', c: [0, y, 0] });
  if (!lod) for (let i = 0; i < 5; i++) b.lathe(D.trim ? MAT.brass : MAT.iron, [[r * 1.055 * lerp(D.fat || 1, 1, i / 4), -0.03], [r * 1.06 * lerp(D.fat || 1, 1, i / 4), 0.03]].map((q) => [q[0] * 0.97, q[1]]), 24, { axis: 'x', c: [lerp(D.bx0 + 0.4, D.bx1, i / 4), y, 0] });
  if (D.balloon) b.lathe(MAT.iron, [[0.17, y + r - 0.05], [0.17, y + r + 0.45], [0.5, y + r + 1.05], [0.54, y + r + 1.15], [0.38, y + r + 1.32]], 18, { axis: 'y', c: [sx, 0, 0] }); else b.lathe(MAT.iron, [[0.24, y + r - 0.05], [0.2, y + r + 0.1], [0.22, y + r + D.stack], [0.26, y + r + D.stack], [0.2, y + r + D.stack - 0.05]], 16, { axis: 'y', c: [sx, 0, 0] });
  for (const [x, h, w, m] of D.domes) b.lathe(m || blk, [[w * 1.1, y + r - 0.12], [w, y + r + 0.05], [w, y + r + h * 0.7], [w * 0.6, y + r + h * 0.95], [0.001, y + r + h]], 16, { axis: 'y', c: [x, 0, 0] }); if (!lod) b.lathe(MAT.brass, [[0.17, y + r + 0.12], [0.12, y + r + 0.22], [0.1, y + r + 0.34], [0.001, y + r + 0.38]], 12, { axis: 'y', c: [sx - 0.75, 0, 0] });
  b.box(D.balloon ? tr : MAT.iron, [hl[0], hl[1], 0], [0.4, 0.44, 0.4], { r: 0.03 }); b.cyl(MAT.headWarm, [hl[0] + 0.18, hl[1], 0], [hl[0] + 0.24, hl[1], 0], 0.16, 0.16, 12);
  const cx = D.bx0 - D.cab / 2 + 0.2, cy = D.cf, ch = D.ch; b.both((s) => { b.box(cM, [cx, cy + 0.45, s * D.cw / 2], [D.cab, 0.9, 0.05]); b.box(cM, [cx, cy + ch - 0.12, s * D.cw / 2], [D.cab, 0.24, 0.05]); for (const e of [-1, 0, 1]) b.box(cM, [cx + e * (D.cab / 2 - 0.05), cy + ch / 2, s * D.cw / 2], [0.1, ch, 0.05]); b.box(cM, [cx + D.cab / 2, cy + ch / 2, s * (D.cw / 2 + r) / 2], [0.05, ch, D.cw / 2 - r + 0.1]); }); b.box(cM, [cx + D.cab / 2, cy + ch - 0.2, 0], [0.05, 0.4, D.cw]); b.box(MAT.iron, [cx, cy, 0], [D.cab, 0.08, D.cw]); b.grid(blk, (u, v) => [cx + (u - 0.5) * (D.cab + 0.4), cy + ch + 0.2 * (1 - (v * 2 - 1) ** 2), (v - 0.5) * (D.cw + 0.15)], 1, 8);
  b.both((s) => { b.cyl(blk, [D.cyl - 0.42, D.rD * 0.98, s * 0.98], [D.cyl + 0.42, D.rD * 0.98, s * 0.98], D.cr, D.cr, 14); b.box(blk, [D.cyl, D.rD * 0.98 + D.cr + 0.1, s * 0.95], [0.7, 0.26, 0.34], { r: 0.03 }); b.box(tr, [(D.bx0 + D.bx1) / 2, D.rD * 2 + 0.12, s * 1.0], [D.bx1 - D.bx0 + 0.9, 0.05, 0.42]); if (!lod) b.cyl(MAT.steel, [D.bx0, y + r * 0.55, s * r * 0.95], [D.bx1, y + r * 0.55, s * r * 0.95], 0.018, 0.018, 5); });
  if (D.pilot) { const px = xf - 0.95, k = lod ? 5 : 11; for (let i = 0; i < k; i++) { const z = (i / (k - 1) - 0.5) * 2; b.cyl(tr, [px, 0.75, z * 0.9], [px + 0.95 * (1 - Math.abs(z) * 0.75), 0.12, z * 1.05], 0.035, 0.035, 5); } b.box(tr, [px, 0.8, 0], [0.18, 0.24, 2.2]); } else b.box(tr, [xf - 0.2, 0.9, 0], [0.24, 0.34, 2.5]);
  if (D.tank) { const tx = -xf + D.tank / 2 + 0.3; b.box(blk, [tx, D.cf + 0.75, 0], [D.tank, 1.6, 2.7], { r: 0.08 }); b.box(COAL, [tx, D.cf + 1.6, 0], [D.tank * 0.75, 0.4, 2.0], { r: 0.12 }); b.box(blk, [-xf + 0.2, 0.9, 0], [0.24, 0.34, 2.5]); b.cyl(MAT.headWarm, [-xf + 0.32, D.cf + 1.72, 0], [-xf + 0.2, D.cf + 1.72, 0], 0.16, 0.16, 12); } b.mesh(n);
  for (const x of D.drivers) wheels.push(axle(n, x, D.rD, 1.435, lod, 14, D.trim ? paint(D.trim) : MAT.iron)); for (const [x, rr] of D.small) wheels.push(axle(n, x, rr, 1.435, lod, D.balloon ? 8 : 0));
  const cr = 0.3, dx = D.drivers, main = dx[Math.min(1, dx.length - 1)], l = D.cyl - 0.95 - main; for (const s of [1, -1]) { const side = node(n, 0, 0, s * 0.98), c = new Builder(lod); c.box(MAT.steel, [(dx[0] + dx.at(-1)) / 2, D.rD, 0], [Math.abs(dx[0] - dx.at(-1)) + 0.2, 0.1, 0.05]); c.mesh(side); const rod = node(n, main, D.rD, s * 1.06), e = new Builder(lod); e.box(MAT.steel, [l / 2, 0, 0], [l, 0.1, 0.05]); e.mesh(rod); rods.push([side, rod, s]); }
  const move = (roll) => { for (const [a, m, s] of rods) { const t = -roll / D.rD + (s > 0 ? 0 : PI / 2), px = Math.cos(t) * cr, py = Math.sin(t) * cr; a.position.x = px; a.position.y = py; m.position.x = main + px; m.position.y = D.rD + py; m.rotation.z = Math.asin(-py / l); } }; move(0.4);
  return { node: n, len: D.L, tk: D.guide || 1.6, wheels, smoke: [sx, y + r + (D.stack || 1.2) + 0.1], rods: move };
}
function tender(par, lod, D) { const n = node(par), b = new Builder(lod), m = D.color ? paint(D.color) : { c: 0x17181a, r: 0.4, m: 0.2 }; b.box(m, [0, 1.75, 0], [D.L - 0.5, 1.3, 2.5], { r: 0.06 }); if (D.wood && !lod) for (let i = 0; i < 40; i++) { const x = -0.6 + (i % 4) * 0.62, y = 2.44 + Math.floor(i / 20) * 0.17, z = -0.95 + (i % 20) * 0.1; b.cyl(MAT.wood, [x, y, z], [x + 0.55, y, z], 0.06, 0.07, 6); } else b.box(D.wood ? MAT.wood : COAL, [0.4, 2.45, 0], [2.6, 0.34, 2.0], { r: 0.12 }); b.box(MAT.iron, [0, 1.0, 0], [D.L, 0.18, 1.6]); b.mesh(n); const T = [1.5, -1.5].map((x) => truck(n, x, 1.5, 0.42, lod)); return { node: n, len: D.L, tk: 1.5, trucks: T, wheels: T.flatMap((t) => t.wheels) }; }
function dieselBody(par, lod, o, D) {
  const n = node(par), b = new Builder(lod), pc = o.pc, sil = paint(0xb9bdbf), col = pc ? paint(0x141516) : paint(0xc9ccca), hw = D.W / 2, L2 = D.L / 2;
  shell(b, { L: D.L, W: D.W, y0: 1.0, ye: D.H - 0.42, H: 0.4, p: 3.2, noseF: D.nose, noseB: { n: 14, len: 0.08 }, yk: 2.6, sideR: [{ u0: L2 - 2.2, u1: L2 - 1.5, y0: 2.75, y1: 3.4 }], front: [{ u0: -1.1, u1: -0.08, y0: 2.75, y1: 3.5 }, { u0: 0.08, u1: 1.1, y0: 2.75, y1: 3.5 }], back: [], bands: pc ? [[9, col]] : [[1.7, sil], [2.35, paint(0x6b2a7a)], [2.45, paint(0xd9a520)], [9, col]], roof: pc ? col : paint(0x8d9193), frame: MAT.rubber });
  b.box(IN.black, [L2 - 2.6, 2.6, 0], [0.1, 3.0, D.W - 0.2]);
  b.both((s) => { if (!lod) for (let i = 0; i < 9; i++) b.box(MAT.dark, [-L2 + 1.4 + i * (D.L - 5) / 9, 3.35, s * (hw + 0.005)], [0.75, 0.6, 0.02]); b.box(MAT.steel, [0, 0.9, s * 0.9], [D.L * 0.3, 0.75, 0.9], { r: 0.1 }); b.cyl(MAT.head, [L2 - 0.15, 1.5, s * 0.6], [L2 + 0.01, 1.5, s * 0.6], 0.1, 0.1, 10); b.cyl(MAT.head, [L2 - 0.75, 3.8, s * 0.12], [L2 - 0.5, 3.8, s * 0.12], 0.1, 0.1, 10); });
  b.box(MAT.iron, [L2 - 0.1, 0.5, 0], [0.3, 0.6, 2.6], { r: 0.05, tx: 0.4 }); if (!lod) for (const x of [-3, -1.2, 0.8]) b.cyl(MAT.dark, [x, D.H - 0.05, 0], [x, D.H + 0.04, 0], 0.55, 0.55, 16); b.box(MAT.iron, [0, 0.95, 0], [D.L - 1, 0.2, 2.2]); b.mesh(n);
  const T = [D.tk, -D.tk].map((x) => truck(n, x, D.wb, 0.5, lod, { z: 1.08 })); return { node: n, len: D.L, tk: D.tk, trucks: T, wheels: T.flatMap((t) => t.wheels) };
}
function train(root, units, o, U) { // units from front to back
  let d = 0; const parts = [], wheels = [], doors = [], g = 0.55; for (const u of units) { const c = d + u.len / 2; parts.push({ node: u.node, f: c - u.tk, r: c + u.tk, lf: u.tk, lr: -u.tk, trucks: u.trucks }); wheels.push(...u.wheels); for (const q of u.doors || []) doors.push({ ...q, s: c - q.x }); d += u.len + g; } const L = d - g, q = units[0];
  const out = finish(root, o, { W: 3, H: 4.3, L, front: L / 2, doors, smoke: q.smoke && { part: q.node, x: q.smoke[0], y: q.smoke[1] }, train: 1, ...U, rig: { len: L, parts, wheels, rods: q.rods } }); return out;
}
const WOOD = (c, L, o) => ({ L, W: 2.9, plat: 0.75, fl: 1.18, y0: 0.95, yS: 1.98, yT: 2.8, ye: 3.12, H: 3.34, cler: 1, wins: Math.round((L - 2) / 0.95), wg: 0.24, dW: 0.35, bands: [[1.9, paint(c)], [1.95, paint(0xb8913f)], [9, paint(c)]], roof: flat(0x55534d), seat: IN.red, rows: Math.round((L - 3.4) / 0.95), sx: 0.9, tk: 2.4, wr: 0, endW: [{ u0: -0.36, u1: 0.36, y0: 0.95, y1: 2.9, kind: 'gap' }, { u0: -1.1, u1: -0.6, y0: 1.98, y1: 2.8 }, { u0: 0.6, u1: 1.1, y0: 1.98, y1: 2.8 }], ...o });
export function makeSteamTrain(_T, o = {}) { // Boston & Worcester, then Boston & Albany. Only the first coach has seats inside
  const lod = o.lod || 0, root = new THREE.Object3D(), y = o.year || 1900, seats = [], wood = y < 1867, U = [];
  if (y < 1945) {
    const early = y < 1890, k = wood ? 0.86 : early ? 0.95 : 1.05, br = early ? MAT.brass : undefined; U.push(steamLoco(root, lod, { L: 8.8 * k, drivers: [-0.35 * k, -2.55 * k], rD: 0.78, small: [[3.3 * k, 0.38], [1.75 * k, 0.38]], bx0: -2.0 * k, bx1: 2.0 * k, by: wood ? 1.95 : 2.15, br: wood ? 0.56 : 0.66, fat: 1.12, balloon: wood, stack: early ? 0.95 : 0.7, domes: [[-1.2 * k, 0.75, 0.33, br], [0.4 * k, 0.6, 0.27, br]], cab: 1.7, cf: 1.45, ch: 1.95, cw: 2.6, cyl: 2.5 * k, cr: 0.27, pilot: 1, trim: early ? 0x8e2318 : 0, cabM: early ? 0x5a2f1c : 0, guide: 1.7 }));
    U.push(tender(root, lod, { L: 5.6, wood, color: early ? 0x1d2c26 : 0 })); const c = o.color || (wood ? 0xb8862f : early ? 0x6a2320 : 0x25402f), L = wood ? 13 : early ? 15.5 : 18; for (let i = 0; i < (o.cars || (wood ? 2 : 3)); i++) U.push(coach(root, lod, WOOD(c, L, wood ? { cler: 0, H: 3.4 } : {}), seats, i === 0));
  } else { // D-1a 4-6-6T double-ender with steel coaches
    U.push(steamLoco(root, lod, { L: 14.6, drivers: [1.9, 0.1, -1.7], rD: 0.8, small: [[5.6, 0.42], [3.7, 0.42], [-3.7, 0.42], [-5.1, 0.42], [-6.4, 0.42]], bx0: -1.0, bx1: 4.9, by: 2.75, br: 0.92, fat: 1.06, stack: 0.4, domes: [[0.8, 0.42, 0.4], [2.6, 0.4, 0.42]], cab: 1.9, cf: 1.75, ch: 2.15, cw: 2.95, cyl: 4.65, cr: 0.36, tank: 3.9, guide: 3.6 })); for (let i = 0; i < (o.cars || 3); i++) U.push(coach(root, lod, { L: 21.3, W: 3.0, fl: 1.28, y0: 1.0, yS: 2.05, yT: 2.95, ye: 3.3, H: 4.1, p: 2.1, wins: 16, wg: 0.35, dW: 1.6, bands: [[9, paint(o.color || 0x2b3d2c)]], roof: flat(0x2a2a28), seat: IN.green, rows: 16, sx: 2.4, tk: 2.6, wb: 2.4, r: 0.45, endW: [{ u0: -0.36, u1: 0.36, y0: 2.0, y1: 2.9 }], doorM: paint(0x2b3d2c), innerLow: IN.green }, seats, i === 0));
  }
  return train(root, U, o, { name: wood ? 'Wood-burning 4-4-0 and coaches' : y < 1945 ? '4-4-0 steam locomotive and coaches' : 'Suburban tank engine and steel coaches', year: y, seats, steam: 1 });
}
export function makeRDC(_T, o = {}) { // Budd Rail Diesel Car, 85 ft, bare stainless steel
  const lod = o.lod || 0, root = new THREE.Object3D(), seats = [], S = { c: 0xb9bdbe, r: 0.3, m: 0.6 }, U = []; for (let i = 0; i < (o.cars || 2); i++) U.push(coach(root, lod, { L: 25.91, W: 3.06, fl: 1.3, y0: 0.95, yS: 2.05, yT: 2.85, ye: 3.25, H: 3.98, p: 2.6, nose: { n: 9, len: 0.2 }, wins: 17, wg: 0.32, dW: 2.4, dx: 1.35, dw: 0.95, bands: [[9, S]], roof: S, seat: flat(0x3a5a6a), rows: 19, sx: 3, tk: 3.9, wb: 2.6, r: 0.42, innerLow: IN.grey, frame: MAT.rubber, doorM: S, endW: three(2.08, 2.9, 1.2), extra: (b, L) => { b.box(S, [0, 4.18, 0], [6.2, 0.5, 1.7], { r: 0.16 }); if (!b.lod) b.both((s) => { for (let k = 0; k < 7; k++) b.box({ ...S, k: 0.8 }, [0, 1.08 + k * 0.12, s * 1.535], [L - 5.4, 0.045, 0.02]); }); for (const d of [1, -1]) b.both((s) => { b.cyl(MAT.head, [d * (L / 2 - 0.02), 3.3, s * 0.13], [d * (L / 2 + 0.05), 3.3, s * 0.13], 0.1, 0.1, 10); b.box(paint(0xb5341f), [d * L / 2, 1.5, s * 0.8], [0.03, 0.22, 0.9]); }); } }, seats, i === 0)); return train(root, U, o, { name: 'Budd rail diesel cars', year: 1975, seats, H: 4.45 });
}
export function makeCommuterTrain(_T, o = {}) { // F40PH (2000) or HSP46 (2025) with single and two-level coaches
  const lod = o.lod || 0, root = new THREE.Object3D(), seats = [], y = o.year || 2025, late = y >= 2014, pur = paint(0x6b2a7a), S = paint(0xc3c7c8), W = paint(0xdfe1de), pc = o.pc, U = [];
  U.push(late ? dieselBody(root, lod, o, { L: 21.64, W: 3.05, H: 4.686, tk: 6.6, wb: 2.75, nose: { n: 4, len: 1.0, rake: 0.42, taper: 0.25, tl: 1.2 } }) : dieselBody(root, lod, o, { L: 17.12, W: 3.15, H: 4.7, tk: 5.0, wb: 2.75, nose: { n: 7, len: 0.6, rake: 0.35, taper: 0.12, tl: 0.8 } }));
  const one = { L: 25.9, W: 3.05, fl: 1.3, y0: 0.95, yS: 2.05, yT: 2.9, ye: 3.3, H: 3.95, p: 2.6, wins: 14, wg: 0.5, dW: 2.3, dx: 1.2, dw: 0.95, bands: pc ? [[9, S]] : [[1.75, S], [1.98, pur], [9, S]], roof: paint(0x9a9fa1), seat: flat(0x5b2f4c), rows: 19, sx: 2.8, tk: 3.6, wb: 2.6, r: 0.42, innerLow: IN.grey, inner: IN.lgrey, frame: MAT.rubber, doorM: S, endW: [{ u0: -0.36, u1: 0.36, y0: 2.0, y1: 2.9 }] }, bi = { ...one, bi: 1, fl: 0.68, y0: 0.45, ye: 4.15, H: 4.75, p: 3, wins: 12, wg: 0.4, dW: 3.6, dx: 2.4, dw: 1.3, bands: [[2.2, W], [2.75, pur], [9, W]], rows: 14, sx: 4.4, endW: [{ u0: -0.36, u1: 0.36, y0: 2.0, y1: 2.6 }], tk: 2.3 };
  (late ? [bi, bi, bi, bi] : pc ? [one, one, one, one] : [one, one, bi, one]).slice(0, o.cars || 4).forEach((q, i) => U.push(coach(root, lod, q, seats, i === 0))); return train(root, U, o, { name: late ? 'Diesel locomotive and two-level coaches' : pc ? 'Diesel locomotive and coaches' : 'F40 diesel and coaches', year: y, seats, H: 4.75 });
}
export function makeDieselTrain(_T, o = {}) { return makeCommuterTrain(_T, { ...o, year: 1976, pc: 1, cars: o.cars || 3 }); }
export function makePlowCar(_T, o = {}) { // work car with a slanted plow at each end. The body is a stand-in
  const lod = o.lod || 0, root = new THREE.Object3D(), body = node(root), b = new Builder(lod), m = paint(o.color || ((o.year || 1925) >= 1967 ? 0xc9a21f : 0x6e1f18)), L = 8.6, ew = [{ u0: -0.8, u1: -0.15, y0: 1.9, y1: 2.5 }, { u0: 0.15, u1: 0.8, y0: 1.9, y1: 2.5 }]; shell(b, { L: 6.4, W: 2.4, y0: 0.85, ye: 2.8, H: 0.3, p: 2, nose: { n: 9, len: 0.15 }, sideR: evenWins(-2.4, 2.4, 3, 1.1, 1.9, 2.5), front: ew, back: ew, floor: 1.0, bands: [[9, m]], roof: flat(0x55564f), inner: IN.oak, frame: IN.cherry });
  for (const d of [1, -1]) { b.add(MAT.steel, { p: [[d * 4.3, 0.06, d * -1.3], [d * 3.0, 0.06, d * 1.45], [d * 2.8, 1.15, d * 1.45], [d * 4.05, 1.15, d * -1.3]], i: [0, 1, 2, 0, 2, 3] }); b.box(MAT.iron, [d * 3.1, 0.65, 0], [0.6, 0.2, 1.0]); b.cyl(MAT.head, [d * 3.2, 1.55, 0], [d * 3.28, 1.55, 0], 0.15, 0.15, 12); } b.both((s) => b.box(MAT.iron, [0, 0.5, s * 0.95], [3.4, 0.14, 0.08])); b.mesh(body);
  const wheels = [1.1, -1.1].map((x) => axle(body, x, 0.4, 1.435, lod)); return finish(root, { ...o, riders: 0 }, { name: 'Snow plow car', L, W: 2.9, H: 3.2, year: 1925, seats: [], doors: [], plow: 1, poles: [trolleyPole(body, 0.4, 3.08, 4.4, lod)], front: L / 2, rig: single(body, L, 1.1, null, wheels) });
}
// One merged geometry per rigid part, for drawing far vehicles as instances. Signs are left out.
export function flatten(v) {
  const rig = v.userData.rig, tmp = new THREE.Object3D(); (v.userData.panto || []).forEach((p) => p.aim(5.5)); (v.userData.poles || []).forEach((p) => p.aim(5.5)); v.updateMatrixWorld(true);
  return rig.parts.map((p) => { const inv = new THREE.Matrix4().copy(p.node.matrixWorld).invert(); const m = mergeInto(tmp, [[p.node, inv]]); return m && m.geometry; });
}
export const RAIL = { omnibus: makeOmnibus, horsecar: makeHorsecar, electric: makeElectricCar, center: makeCenterEntrance, type5: makeType5, pcc: makePCC, boeing: makeBoeing, type7: makeType7, type8: makeType8, type9: makeType9, steam: makeSteamTrain, rdc: makeRDC, diesel: makeDieselTrain, commuter: makeCommuterTrain, plowcar: makePlowCar };
export { countTris };
