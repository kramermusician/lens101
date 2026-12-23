// Building tools for the landmarks: walls with windows, columns, steps, roofs, stands and shopfronts.
// One Kit draws either the detailed version or, with far = true, the plain version seen from a distance.
import * as THREE from 'three';
import { Kit, M, P, mat, tint, toWorld, maskOf, rng } from '../_placekit.js';
export { M, P, mat, tint, toWorld, maskOf, rng };

export const C = {
  buff: mat(0xb8a27c, P.BRICK, 0.85), red: mat(0x8f4636, P.BRICK, 0.85), dark: mat(0x6e3b30, P.BRICK, 0.85), orange: mat(0xa4593d, P.BRICK, 0.85), buffLight: mat(0xc9b48a, P.BRICK, 0.85),
  lime: mat(0xcfc8b6, P.PANEL, 0.8, 0, [1.4, 0.7]), limeP: mat(0xcfc8b6, 0, 0.8), granite: mat(0xa9a7a1, P.STONE, 0.85), graniteP: mat(0xb1afa8, 0, 0.8), pudding: mat(0x8d8577, P.STONE, 0.95), puddingY: mat(0xa3977c, P.STONE, 0.95), brown: mat(0x7d5a48, P.STONE, 0.9),
  yellowClap: mat(0xd9c684, P.CLAP, 0.78), barnRed: mat(0x7c3b2d, P.CLAP, 0.9), brownShingle: mat(0x6b5442, P.SHINGLE, 0.95), greyShingle: mat(0x857b6c, P.SHINGLE, 0.95), brownClap: mat(0x6f5640, P.CLAP, 0.9), carbarn: mat(0x8c7f63, P.CLAP, 0.9),
  stucco: mat(0xd8ccb0, 0, 0.92), cream: mat(0xdcd2b8, 0, 0.9), conc: mat(0xb9b2a2, P.PANEL, 0.9, 0, [3, 1.2]), concP: mat(0xb9b2a2, 0, 0.9), concD: mat(0x9d9789, 0, 0.95),
  tile: mat(0x9c4a31, P.SHINGLE, 0.8), slate: mat(0x4d5359, P.SHINGLE, 0.88), slateG: mat(0x5e6a66, P.SHINGLE, 0.88), slateR: mat(0x7a4438, P.SHINGLE, 0.88), copper: mat(0x7fa796, 0, 0.6), newell: mat(0x7d3a34, P.SHINGLE, 0.8),
  green: mat(0x2e4634, 0, 0.6), shutter: mat(0x24382c, 0, 0.7), blackShut: mat(0x22262a, 0, 0.7), maroon: mat(0x5c2320, 0, 0.6), gold: mat(0xb8903a, 0, 0.35, 0.6), bark: mat(0x6d6151, P.BOARD, 1), oak: mat(0x61803a, P.LEAF, 0.95), ivy: mat(0x3d5a26, P.LEAF, 1),
  steelSash: mat(0x36444a, P.PANE, 0.15, 0.3, [0.5, 0.5]), shop: mat(0x26302f, P.PANE, 0.08, 0.4, [1.6, 2.4]), blue: mat(0x3a5a74, P.CURTAIN, 0.08, 0.35, [1.5, 3.6]), screen: mat(0xb9bdbd, P.STAGGER, 0.35, 0.55, [1.6, 1.1]), lead: mat(0x4a5256, 0, 0.5, 0.2), glassHouse: mat(0x9fb4b2, P.PANE, 0.1, 0.25, [0.45, 0.9]),
  turf: mat(0x4c6e3c, P.GRASS, 0.95), clay: mat(0xa8764e, P.MUD, 0.95), path: mat(0xb8ab93, P.MUD, 0.95), brickPave: mat(0x8f5a4a, P.PAVE, 0.9), canvas: mat(0xd9d2c0, 0, 0.9), stripe: mat(0x7d3028, P.CORR, 0.9, 0, [0.5, 1]), warm: mat(0xf2e3bd, 0, 0.5),
};
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
// Order the ring so that walking along it keeps the outside on the +z side of each wall's frame
export const ring = (p) => (area(p) > 0 ? p.slice().reverse() : p.slice());
export function offset(p, d) { // d > 0 grows the ring
  const n = p.length, L = []; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], l = near(a, b) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; L.push({ a: [a[0] - u[1] * d, a[1] + u[0] * d], u }); }
  return L.map((q, i) => { const o = L[(i + n - 1) % n], c = o.u[0] * q.u[1] - o.u[1] * q.u[0]; if (Math.abs(c) < 0.05) return q.a; const t = ((q.a[0] - o.a[0]) * q.u[1] - (q.a[1] - o.a[1]) * q.u[0]) / c; return [o.a[0] + o.u[0] * t, o.a[1] + o.u[1] * t]; });
}
export const rect = (x0, x1, z0, z1) => [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];   // already in ring order: front, right, back, left

// n floors of equal windows: first sill y0, floor height fh
export const floors = (n, y0, fh, h, w, o = {}) => Array.from({ length: n }, (_, i) => ({ y: y0 + i * fh, h, w, ...o, ...(i ? { skip: o.skipUp } : {}) }));
const LOW = new Set([P.GRASS, P.MUD, P.PAVE, P.ASPH, P.BALLAST, P.LEAF, P.TEXT]);
export class LKit extends Kit {
  constructor(G, name, far = false) { super(G, name); this.far = far; this.fineDist = 170; }
  fine(fn) { return this.far ? this : super.fine(fn); }
  // flat things on the ground lie under the ground snow; everything else may carry a cap of its own
  store(m) { const a = this.area; if (this.low || LOW.has(m.p)) this.area = a + '~g'; const s = super.store(m); this.area = a; return s; }
  flat(fn) { const o = this.low; this.low = true; try { fn(this); } finally { this.low = o; } return this; }
  era(from, to, fn) { const o = this.mask; this.mask = o & maskOf(from, to); if (this.mask) fn(this); this.mask = o; return this; }
  // build landmark id where data/places/landmarks.json puts it; the base height is the same for the plain and detailed versions
  mark(id, fn, o = {}) { const d = this.defs[id]; if (!d) throw new Error('No landmark ' + id); const key = o.key || id, def = { ...d, ...o }; if (this.base.has(key)) def.y = this.base.get(key); this.struct(def, fn); this.base.set(key, def.y); return this; }
  loc(id, pts) { const [ax, az, b] = this.defs[id].at, t = b * Math.PI / 180, ux = Math.sin(t), uz = -Math.cos(t); return pts.map(([x, z]) => [(x - ax) * ux + (z - az) * uz, -(x - ax) * uz + (z - az) * ux]); }
  rails(pts, lift = 0.1) { return this.flat(() => this.world(() => this.along(pts, 4, (a, b, L) => { const x = (b[0] - a[0]) / L, z = (b[1] - a[1]) / L; for (const s of [-0.72, 0.72]) this.beam(M.rail, [a[0] - z * s, this.gy(...a) + lift, a[1] + x * s], [b[0] - z * s, this.gy(...b) + lift, b[1] + x * s], 0.08, 0.1, false); }))); }
  // a low square tower with a pyramid roof and finial
  spire(m, x, z, r, y, h, n = 8, fin) { this.cyl(m, x, y, y + h, z, r, 0.05, this.far ? Math.min(n, 6) : n, { top: false }); if (fin) this.fine(() => { this.cyl(fin, x, y + h - 0.1, y + h + 1.3, z, 0.05, 0.03, 6); }); return this; }
  cross(x, y, z, h, m = C.gold) { this.box(m, x - 0.07, x + 0.07, y, y + h, z - 0.05, z + 0.05); return this.box(m, x - h * 0.3, x + h * 0.3, y + h * 0.6, y + h * 0.6 + 0.14, z - 0.05, z + 0.05, { no: '' }); }
  clock(r = 0.9) { this.round(M.white, r, C.graniteP, 0); return this.fine(() => { for (let i = 0; i < 12; i++) { const a = i / 6 * Math.PI; this.beam(M.black, [Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, 0.07], [Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94, 0.07], 0.06); } this.beam(M.black, [0, 0, 0.08], [r * 0.4, r * 0.25, 0.08], 0.07); this.beam(M.black, [0, 0, 0.09], [-r * 0.1, r * 0.75, 0.09], 0.05); }); }
  // things in world coordinates that belong to no card
  site(from, to, c, fn) { this.struct({ from, to, c, pick: false }, fn); return this; }
  drape(m, poly, lift, cell = 5) { return this.flat(() => super.drape(m, poly, lift, this.far ? cell * 2 : cell)); }
  trees(list) { const T = this.G.world.trees; if (!T?.add) return this; const by = {}; for (const t of list) (by[Math.floor(t.x / 500) + '_' + Math.floor(t.z / 500)] ||= []).push({ y: this.gy(t.x, t.z), ...t }); for (const k in by) T.add(k + '_lm' + (LKit.n = (LKit.n || 0) + 1), by[k], (x, z) => this.gy(x, z)); return this; }
  up(y, fn) { return this.on(0, y, 0, 0, fn); }
  window(x, y, w, h, o = {}) {
    if (!this.far) return super.window(x, y, w, h, o); const g = { ...(o.glass || M.oldGlass), g: [w / 2, h / 2] }; return this.quad(g, [x - w / 2, y, 0.05], [x + w / 2, y, 0.05], [x + w / 2, y + h, 0.05], [x - w / 2, y + h, 0.05]);
  }
  wall(a, b, y0, y1, m, fn) { const L = near(a, b); if (m) this.quad(m, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], 0, y0); if (fn) this.on(a[0], 0, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => fn(L)); return this; }
  // windows in even bays. s: {n or pitch, pad, rows: [{y, h, w, arch, shut, panes, trim, skip, only, head}]}
  bays(L, s) {
    const pad = s.pad ?? 0.8, n = s.n ?? Math.max(1, Math.floor((L - pad * 2) / (s.pitch || 3))); if (L < (s.min ?? 2.4)) return; const st = (L - pad * 2) / n;
    for (const r of s.rows) for (let i = 0; i < n; i++) { if (r.skip?.includes(i) || (r.only && !r.only.includes(i))) continue; const x = pad + st * (i + 0.5), o = { glass: s.glass, trim: s.trim, panes: s.panes, case: s.case, shut: s.shut, ...r }, w = Math.min(r.w ?? 1.1, st * 0.92); this.window(x, r.y, w, r.h, o);
      if (r.head) this.fine(() => this.box(r.head, x - w / 2 - 0.2, x + w / 2 + 0.2, r.y + r.h + 0.12, r.y + r.h + 0.38, 0, 0.14, { no: 'n' })); if (r.arch && r.ringm) this.fine(() => this.archRing(r.ringm, x, r.y, w, r.h, 0.18, 0.12)); }
  }
  archRing(m, x, y, w, h, t = 0.3, d = 0.15, n = 12) { const r = w / 2, c = y + h - r; for (let i = 0; i < n; i++) { const a = Math.PI * i / n, b = Math.PI * (i + 1) / n, q = (k, R, z) => [x + Math.cos(k) * R, c + Math.sin(k) * R, z]; this.quad(m, q(a, r, d), q(a, r + t, d), q(b, r + t, d), q(b, r, d)); this.quad(m, q(a, r + t, 0), q(b, r + t, 0), q(b, r + t, d), q(a, r + t, d)); this.quad(m, q(a, r, -0.02), q(b, r, -0.02), q(b, r, d), q(a, r, d)); } return this; }
  // a mass on any outline. spec: one bays spec, or a list by wall, or a function (wall index, length) => spec
  mass(poly, y0, y1, m, spec, o = {}) {
    const p = ring(poly), n = p.length, f = o.base ?? 0; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], s = typeof spec === 'function' ? spec(i, near(a, b), a, b) : Array.isArray(spec) ? spec[i] : spec; if (f || o.deep !== 0) this.wall(a, b, y0 - (o.deep ?? 3), y0 + f, o.baseM || M.foundation); this.wall(a, b, y0 + f, y1, (o.mats && o.mats[i]) || m, s && ((L) => (typeof s === 'function' ? s(L, this) : this.bays(L, s)))); }
    if (o.water) this.ledge(p, y0 + f, 0.18, 0.09, o.water); if (o.cornice) this.ledge(p, y1 - (o.cornice.h ?? 0.5), o.cornice.h ?? 0.5, o.cornice.out ?? 0.35, o.cornice.m || M.whitePaint);
    if (o.quoin) this.fine(() => p.forEach((q) => this.box(o.quoin, q[0] - 0.12, q[0] + 0.12, y0, y1, q[1] - 0.12, q[1] + 0.12, { no: 'tb' })));
    if (o.dentil) this.fine(() => { for (let i = 0; i < n; i++) this.wall(p[i], p[(i + 1) % n], 0, 0, null, (L) => { for (let x = 0.2; x < L; x += 0.62) this.box(o.dentil, x, x + 0.3, y1 - 0.85, y1 - 0.6, 0, 0.3, { no: 'n' }); }); });
    if (o.flat) { this.cap(o.flat, p, y1); }
    if (o.parapet) { const h = o.parapet; for (let i = 0; i < n; i++) { this.wall(p[i], p[(i + 1) % n], y1, y1 + h, o.parapetM || m); } this.lip(p, y1 + h, 0.3, o.coping || C.limeP); }
    if (o.hip) this.hipRoof(p, y1, o.hip, o.roof || C.slate, o); return this;
  }
  ringOf(p) { return ring(p); }
  cap(m, p, y) { const f = THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), []); for (const g of f) { const [a, b, c] = g.map((i) => p[i]); if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) g.reverse(); } return this.put(m, p.map((q) => [q[0], y, q[1]]), p.flat(), f.flat(), p.map(() => [0, 1, 0])); }
  ledge(p, y, h, d, m) { const q = offset(p, d), n = p.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(m, [q[i][0], y, q[i][1]], [q[j][0], y, q[j][1]], [q[j][0], y + h, q[j][1]], [q[i][0], y + h, q[i][1]]); this.quad(m, [q[i][0], y + h, q[i][1]], [q[j][0], y + h, q[j][1]], [p[j][0], y + h, p[j][1]], [p[i][0], y + h, p[i][1]]); this.quad(m, [p[i][0], y, p[i][1]], [p[j][0], y, p[j][1]], [q[j][0], y, q[j][1]], [q[i][0], y, q[i][1]]); } return this; }
  lip(p, y, t, m) { const a = offset(p, 0.08), b = offset(p, -t), n = p.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(m, [a[i][0], y + 0.12, a[i][1]], [a[j][0], y + 0.12, a[j][1]], [b[j][0], y + 0.12, b[j][1]], [b[i][0], y + 0.12, b[i][1]]); this.quad(m, [a[i][0], y, a[i][1]], [a[j][0], y, a[j][1]], [a[j][0], y + 0.12, a[j][1]], [a[i][0], y + 0.12, a[i][1]]); this.quad(m, [b[j][0], y - 1, b[j][1]], [b[i][0], y - 1, b[i][1]], [b[i][0], y + 0.12, b[i][1]], [b[j][0], y + 0.12, b[j][1]]); } return this; }
  // sloped sides up to a flat deck: hip = {in, rise}
  hipRoof(p, y, h, m, o = {}) { const a = offset(p, h.ov ?? 0.4), b = offset(p, -h.in), n = p.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(m, [a[i][0], y, a[i][1]], [a[j][0], y, a[j][1]], [b[j][0], y + h.rise, b[j][1]], [b[i][0], y + h.rise, b[i][1]]); } return this.cap(h.deck || { ...m, p: P.TAR }, b, y + h.rise); }
  // full hip roof on a rectangle with a proper ridge and a white eave
  hipR(x0, x1, z0, z1, y, rise, m = C.slate, ov = 0.5) { this.hip(m, x0, x1, z0, z1, y, rise, ov); return this; }
  steps(x, z, w, n, rise = 0.17, run = 0.32, m = C.graniteP) { if (this.far) return this.box(m, x - w / 2, x + w / 2, -1, n * rise * 0.6, z, z + n * run * 0.6); for (let i = 0; i < n; i++) this.box(m, x - w / 2, x + w / 2, i ? 0 : -1.2, (n - i) * rise, z + i * run, z + (i + 1) * run, { no: 'nb' }); return this; }
  column(x, z, y0, y1, r, m = M.whitePaint, o = {}) {
    const n = this.far ? 6 : 16, h = y1 - y0; if (this.far) return this.cyl(m, x, y0, y1, z, r, r * 0.85, n, { top: false }); const b = r * 0.45, c = r * 0.75; this.box(m, x - r * 1.3, x + r * 1.3, y0, y0 + b * 0.6, z - r * 1.3, z + r * 1.3, { no: 'b' }); this.cyl(m, x, y0 + b * 0.6, y0 + b * 1.3, z, r * 1.22, r * 1.05, n); this.cyl(m, x, y0 + b, y0 + h * 0.4, z, r, r * 0.98, n, { top: false }); this.cyl(m, x, y0 + h * 0.4, y1 - c, z, r * 0.98, r * 0.83, n, { top: false });
    if (o.ionic) { this.box(m, x - r * 1.25, x + r * 1.25, y1 - c * 0.35, y1, z - r * 1.05, z + r * 1.05, { no: '' }); for (const s of [-1, 1]) this.on(x + s * r * 1.08, y1 - c * 0.72, z, 0, () => this.mtx(new THREE.Matrix4().makeRotationX(Math.PI / 2), () => this.cyl(m, 0, -r * 1.05, r * 1.05, 0, r * 0.42, r * 0.42, 10, { bottom: true }))); }
    else { this.cyl(m, x, y1 - c, y1 - c * 0.35, z, r * 0.84, r * 1.2, n); this.box(m, x - r * 1.3, x + r * 1.3, y1 - c * 0.35, y1, z - r * 1.3, z + r * 1.3, { no: '' }); } return this;
  }
  // gable end with raking cornice, facing +z at depth z. roof runs back to zb
  pediment(x0, x1, z, zb, y, rise, o = {}) {
    const m = o.m || M.whitePaint, r = o.roof || C.slate, c = (x0 + x1) / 2, e = o.out ?? 0.5, hw = (x1 - x0) / 2 + e, t = 0.35; this.box(m, x0 - e, x1 + e, y, y + t, zb, z + e, { no: '' }); this.tri(o.face || m, [x0, y + t, z], [x1, y + t, z], [c, y + t + rise * (1 - e / hw), z]);
    for (const s of [-1, 1]) { const a = [c + s * hw, y + t], b = [c, y + t + rise], q = (p, dy, k) => [p[0], p[1] + dy, k]; this.quad(r, q(a, t, z + e), q(b, t, z + e), q(b, t, zb), q(a, t, zb), 0, 0); this.quad(m, q(a, 0, z + e), q(b, 0, z + e), q(b, t, z + e), q(a, t, z + e)); this.quad(m, q(a, 0, z + e), q(b, 0, z + e), q(b, 0, z), q(a, 0, z)); this.quad(m, q(a, 0, zb), q(a, 0, z + e), q(a, t, z + e), q(a, t, zb)); }
    if (o.dentil) this.fine(() => { for (let x = x0; x < x1; x += 0.5) this.box(m, x, x + 0.25, y - 0.22, y, z, z + 0.25, { no: 'n' }); }); if (o.oculus) this.on(c, y + t + rise * 0.36, z + 0.05, 0, () => this.round(M.oldGlass, o.oculus, m)); return this;
  }
  round(m, r, trim, rays) { const n = this.far ? 8 : 20, q = (R, z) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 6.2832) * R, Math.sin(i / n * 6.2832) * R, z]); const f = (g, R, z) => { const p = q(R, z), idx = []; for (let i = 2; i < n; i++) idx.push(0, i - 1, i); this.put(g, p, p.flatMap((a) => [a[0], a[1]]), idx); }; f(trim, r * 1.22, 0); f(m, r, 0.04); this.fine(() => { for (let i = 0; i < (rays ?? 4); i++) { const a = i / (rays ?? 4) * Math.PI; this.beam(trim, [Math.cos(a) * r, Math.sin(a) * r, 0.07], [-Math.cos(a) * r, -Math.sin(a) * r, 0.07], 0.06, 0.06, false); } }); return this; }
  poly(m, x, z, r, y0, y1, n = 8, o = {}) { const p = Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }); this.mass(p, y0, y1, m, o.spec, { deep: 0, flat: o.top, cornice: o.cornice }); return p; }
  dome(m, x, z, r, y, h, n = 16, k = 6) { const pts = [], uv = [], nor = [], idx = []; if (this.far) { n = 8; k = 3; } for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) { const t = j / k * Math.PI / 2, a = i / n * 6.2832, c = Math.cos(t); pts.push([x + Math.cos(a) * r * c, y + Math.sin(t) * h, z + Math.sin(a) * r * c]); nor.push([Math.cos(a) * c, Math.sin(t) * r / h, Math.sin(a) * c]); uv.push(a * r, t * r); if (i && j) { const q = j * (n + 1) + i; idx.push(q - n - 2, q - n - 1, q, q - n - 2, q, q - 1); } } return this.put(m, pts, uv, idx, nor); }
  chimney(x, z, y0, y1, w = 0.8, d = w, m = M.brick) { this.box(m, x - w / 2, x + w / 2, y0, y1, z - d / 2, z + d / 2); return this.fine(() => { this.box(m, x - w / 2 - 0.09, x + w / 2 + 0.09, y1 - 0.3, y1 - 0.08, z - d / 2 - 0.09, z + d / 2 + 0.09, { no: '' }); this.box(M.black, x - w / 4, x + w / 4, y1, y1 + 0.02, z - d / 4, z + d / 4); }); }
  // dormer facing +z whose window wall stands at z
  dormer(x, z, y, w = 1.4, h = 1.7, back = 2.6, m = M.whiteClap, r = C.slate, o = {}) { return this.on(x, y, z, 0, () => { this.box(m, -w / 2, w / 2, -0.4, h, -back, 0, { no: 'nbt' }); this.window(0, 0.25, w * 0.6, h - 0.5, { case: 0.07, ...o }); if (o.flat) this.box(r, -w / 2 - 0.2, w / 2 + 0.2, h, h + 0.15, -back, 0.25, { no: '' }); else this.gable(r, -w / 2, w / 2, -back, 0, h, w * 0.42, 0.16, 'z', m); }); }
  flag(x, z, y, h) { this.cyl(M.white, x, y, y + h, z, 0.07, 0.035, 7); return this.fine(() => { const w = h * 0.24, H = h * 0.14, T = y + h * 0.98, S = 6; for (let i = 0; i < S; i++) { const q = (t) => [x + 0.05 + t * w, Math.sin(t * 5) * 0.12 + z], A = q(i / S), B = q((i + 1) / S), f = (m, a, b) => this.quad(m, [A[0], T - H * b, A[1]], [B[0], T - H * b, B[1]], [B[0], T - H * a, B[1]], [A[0], T - H * a, A[1]]); const c = i < 3; if (c) f(mat(0x2f4272, 0, 0.9), 0, 0.54); for (let j = c ? 7 : 0; j < 13; j++) f(mat(j % 2 ? 0xeeeae0 : 0xa8323a, 0, 0.9), j / 13, (j + 1) / 13); } }); }
  rail(p, y, h = 0.95, m = M.iron, step = 0.14) { for (let i = 0; i + 1 < p.length; i++) this.wall(p[i], p[i + 1], 0, 0, null, (L) => { this.box(m, 0, L, y + h - 0.05, y + h, -0.03, 0.03, { no: 'b' }); this.fine(() => { this.box(m, 0, L, y + 0.1, y + 0.14, -0.02, 0.02); for (let x = 0; x <= L; x += step) this.box(m, x - 0.012, x + 0.012, y, y + h, -0.012, 0.012, { no: 'tb' }); }); }); return this; }
  // shopfront in a wall frame from x0 to x1
  shop(x0, x1, o = {}) {
    const w = x1 - x0, h = o.h ?? 2.9, t = o.trim || C.green, c = o.door ?? 0.5, dx = x0 + w * c; this.box(t, x0, x1, 0, 0.5, 0, 0.12, { no: 'nb' }); this.quad({ ...C.shop, g: [w / Math.max(2, Math.round(w / 1.6)), h - 0.5] }, [x0 + 0.1, 0.5, 0.06], [x1 - 0.1, 0.5, 0.06], [x1 - 0.1, h, 0.06], [x0 + 0.1, h, 0.06]); this.quad(M.hole, [dx - 0.75, 0, 0.07], [dx + 0.75, 0, 0.07], [dx + 0.75, h - 0.5, 0.07], [dx - 0.75, h - 0.5, 0.07]);
    this.fine(() => { this.box(t, dx - 0.5, dx + 0.5, 0.06, 2.1, 0.06, 0.12, { no: 'nb' }); this.quad(M.oldGlass, [dx - 0.36, 0.9, 0.13], [dx + 0.36, 0.9, 0.13], [dx + 0.36, 1.95, 0.13], [dx - 0.36, 1.95, 0.13]); for (const x of [x0, x1 - 0.14]) this.box(t, x, x + 0.14, 0, h, 0, 0.2, { no: 'nb' }); for (let i = 0; i < 5; i++) this.box(mat([0xb6482f, 0xd6b04a, 0x6f8a52, 0xe4dccb, 0x4a6a86][(i + Math.floor(x0)) % 5 < 0 ? 0 : (i + Math.floor(Math.abs(x0))) % 5]), x0 + 0.35 + i * (w - 1) / 5, x0 + 0.65 + i * (w - 1) / 5, 0.5, 0.75 + (i % 3) * 0.1, 0.065, 0.075, { no: 'nb' }); });
    this.box(o.signM || t, x0, x1, h, h + 0.75, 0, 0.16, { no: 'n' }); if (o.sign) this.text(o.sign, (x0 + x1) / 2, h + 0.17, Math.min(0.42, w * 0.95 / o.sign.length * 1.35), o.ink ?? 0xf0e6c8, 0.19);
    if (o.awning) { const m = o.awning === true ? C.stripe : o.awning; this.quad(m, [x0 + 0.1, h - 0.65, 1.35], [x1 - 0.1, h - 0.65, 1.35], [x1 - 0.1, h + 0.05, 0.12], [x0 + 0.1, h + 0.05, 0.12]); this.quad(m, [x0 + 0.1, h - 0.9, 1.35], [x1 - 0.1, h - 0.9, 1.35], [x1 - 0.1, h - 0.65, 1.35], [x0 + 0.1, h - 0.65, 1.35]); } return this;
  }
  // seats between a front line and a back line of points, rising from hf to hb
  stand(front, back, hf, hb, rows, m, o = {}) {
    const R = this.far ? Math.max(3, Math.round(rows / 6)) : rows, at = (i, t) => [front[i][0] + (back[i][0] - front[i][0]) * t, front[i][1] + (back[i][1] - front[i][1]) * t]; for (let i = 0; i + 1 < front.length; i++) for (let r = 0; r < R; r++) { const t0 = r / R, t1 = (r + 1) / R, y0 = hf + (hb - hf) * t0, y1 = hf + (hb - hf) * t1, a = at(i, t0), b = at(i + 1, t0), c = at(i + 1, t1), d = at(i, t1); this.quad(o.riser || m, [a[0], r ? y0 : 0, a[1]], [b[0], r ? y0 : 0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]); this.quad(m, [a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]); }
    if (o.ends !== false) for (const i of [0, front.length - 1]) { const a = front[i], d = back[i]; this.put(o.end || m, [[a[0], -1, a[1]], [d[0], -1, d[1]], [d[0], hb, d[1]], [a[0], hf, a[1]]], [0, -1, near(a, d), -1, near(a, d), hb, 0, hf], [0, 1, 2, 0, 2, 3]); } return this;
  }
  glasshouse(x0, x1, z0, z1, h = 1.6, rise = 1.8) { const g = C.glassHouse; this.box(M.brick, x0, x1, -7, 0.6, z0, z1); this.box(g, x0, x1, 0.6, h, z0, z1, { no: 'tb' }); return this.gable(g, x0, x1, z0, z1, h, rise, 0.1, 'x', g); }
  bed(x0, x1, z0, z1, seed = 1) { this.box(M.soil, x0, x1, -2, 0.1, z0, z1); return this.fine(() => { const r = rng(seed); for (let z = z0 + 0.4; z < z1 - 0.2; z += 0.8) for (let x = x0 + 0.4; x < x1; x += 0.7) this.blob(mat([0x54752f, 0xb8433e, 0xd9b84a, 0xc98aa0, 0x5b7f38, 0xe6e0d0, 0x7a5a94][Math.floor(r() * 7)], P.LEAF, 1), x, 0.28, z, 0.26, 0.24, 0.26, 5, 3); }); }
  // plain old houses, for estates and lost corners. o: {w, d, h, floors, roof, m, rm, porch, chim, shut}
  house(w, d, h, o = {}) {
    const n = o.floors ?? 2, m = o.m || M.whiteClap, fh = h / n, nb = o.n ?? Math.max(2, Math.round(w / 2.6)), ns = o.ns ?? Math.max(2, Math.round(d / 3)), hw = w / 2, hd = d / 2, dr = Math.floor(nb / 2), rows = (door) => Array.from({ length: n }, (_, i) => ({ y: 0.6 + i * fh + 0.75, h: fh * 0.52 * (o.top3 && i === 2 ? 0.7 : 1), w: 0.95, skip: door && !i ? [dr] : undefined })), s = (door, c) => ({ n: c, rows: rows(door), shut: o.shut, panes: o.panes || [3, 4] });
    this.mass(rect(-hw, hw, -hd, hd), 0, h + 0.6, m, [(L, k) => { k.bays(L, s(true, nb)); k.up(0.6, () => k.on(0.8 + (L - 1.6) / nb * (dr + 0.5), 0, 0, 0, () => k.door(0, 1.05, 2.25, { mat: o.doorM || C.green }))); }, s(false, ns), s(false, nb), s(false, ns)], { base: 0.6, quoin: M.whitePaint, cornice: { h: 0.35, out: 0.25 } });
    const y = h + 0.6, rm = o.rm || M.shingle, rf = o.roof || 'gable', rise = o.rise ?? d * 0.36; if (rf === 'hip') this.hipR(-hw, hw, -hd, hd, y, rise, rm); else if (rf === 'gable') this.gable(rm, -hw, hw, -hd, hd, y, rise, 0.35, 'x', m); else if (rf === 'end') this.gable(rm, -hw, hw, -hd, hd, y, rise ?? w * 0.4, 0.4, 'z', m); else if (rf === 'mansard') { this.hipRoof(ring(rect(-hw, hw, -hd, hd)), y, { in: 1, rise: 2.6 }, rm); for (let i = 0; i < nb; i++) this.dormer(-hw + (i + 0.5) * w / nb, hd - 0.15, y + 0.3, 1.2, 1.7, 1, m, rm); } else this.box(M.tar, -hw, hw, y, y + 0.1, -hd, hd);
    for (const c of o.chim || [[-hw * 0.5, 0], [hw * 0.5, 0]]) this.chimney(c[0], c[1], y, y + rise + 1.3, 0.9, 0.7); this.steps(-hw + 0.8 + (w - 1.6) / nb * (dr + 0.5), hd, 1.6, 4, 0.15);
    if (o.porch) { const p = o.porch === true ? w : o.porch; this.box(M.wood, -p / 2, p / 2, -0.8, 0.6, hd, hd + 2.2); this.box(rm, -p / 2 - 0.2, p / 2 + 0.2, 3.3, 3.48, hd, hd + 2.5, { no: '' }); this.box(M.whitePaint, -p / 2, p / 2, 3.05, 3.3, hd + 1.95, hd + 2.2, { no: '' }); const c = Math.max(2, Math.round(p / 2.6)); for (let i = 0; i <= c; i++) this.box(M.whitePaint, -p / 2 + i * (p - 0.18) / c, -p / 2 + i * (p - 0.18) / c + 0.18, 0.6, 3.05, hd + 2, hd + 2.18, { no: 'tb' }); this.rail([[-p / 2, hd + 2.1], [p / 2, hd + 2.1]], 0.6, 0.8, M.whitePaint, 0.2); }
    if (o.porch3) for (let i = 0; i < n; i++) { const Y = 0.6 + i * fh; this.box(M.whitePaint, -hw * 0.9, hw * 0.9, Y - 0.2, Y, hd, hd + 2); for (const x of [-hw * 0.9, 0, hw * 0.9 - 0.2]) this.box(M.whitePaint, x, x + 0.2, Y, Y + fh - 0.2, hd + 1.8, hd + 2, { no: 'tb' }); this.rail([[-hw * 0.9, hd + 1.9], [hw * 0.9, hd + 1.9]], Y, 0.85, M.whitePaint, 0.18); if (i === n - 1) this.box(M.tar, -hw * 0.95, hw * 0.95, Y + fh - 0.2, Y + fh, hd, hd + 2.2, { no: '' }); } return this;
  }
}
