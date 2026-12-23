// The river itself for everything that floats: where the water is deep enough, which way it runs, the
// wind and its gusts, bridge clearance, ripples, a winter channel, and the period boats that use it.
//
// G.river  {iced (set it to true for a frozen river with a cleared channel), wet(x,z), current(x,z),
//           clearance(x,z), shoreDist(x,z), nearest(x,z,gap), channel, drawIce, boats}
// G.wind   {from (heading it blows from), speed, at(x,z), set(from, speed)}
import * as THREE from 'three';
import { BOATS, Kit, hullFor, boatMaterials, defaultState, strokeWet, PADDLE_DRIVE } from './models/boats.js';
import { SailSim } from './modes/sail.js';

const { PI, sin, cos, abs, min, max, hypot, floor, ceil, sqrt, sign } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), lerp = (a, b, t) => a + (b - a) * t, wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const alive = (r, y) => (r.from ?? -1e9) <= y && y < (r.to ?? 1e9);

// ---------------------------------------------------------------- wind
const NZ = 128, TILE_M = 420;
function gustNoise() {
  const a = new Float32Array(NZ * NZ), r = rng(11); let amp = 1;
  for (const f of [6, 13, 28]) { const l = Float32Array.from({ length: f * f }, r); for (let y = 0; y < NZ; y++) for (let x = 0; x < NZ; x++) { const X = x / NZ * f, Y = y / NZ * f, i = X | 0, j = Y | 0; let u = X - i, v = Y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const q = (m, n) => l[(n % f) * f + (m % f)]; a[y * NZ + x] += amp * ((q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v); } amp *= 0.5; }
  let lo = 1e9, hi = -1e9; for (const v of a) { lo = min(lo, v); hi = max(hi, v); } return a.map((v) => (v - lo) / (hi - lo));
}
export class Wind {
  constructor() { this.from = -115 * PI / 180; this.speed = 4.6; this.base = this.from; this.off = [0, 0]; this.t = 0; this.n = gustNoise(); this.set_ = false; }
  set(from, speed) { this.base = this.from = from; this.speed = speed; this.set_ = true; }
  tick(dt) { this.t += dt; this.from = this.base + 0.11 * sin(this.t / 47) + 0.06 * sin(this.t / 19 + 1); const s = this.speed * 0.9; this.off[0] -= cos(this.from) * s * dt; this.off[1] += sin(this.from) * s * dt; }
  gust(x, z) { // 0 lull .. 1 strong gust, moving downwind
    const X = (((x - this.off[0]) / TILE_M % 1) + 1) % 1 * NZ, Y = (((z - this.off[1]) / TILE_M % 1) + 1) % 1 * NZ, i = X | 0, j = Y | 0, u = X - i, v = Y - j, q = (a, b) => this.n[(b % NZ) * NZ + (a % NZ)];
    return ss(0.38, 0.82, (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v);
  }
  at(x, z) { const g = this.gust(x, z), s = this.speed * (0.8 + 0.55 * g), a = this.from + (g - 0.4) * 0.09; return { x: -cos(a) * s, z: sin(a) * s, speed: s, gust: g }; }
}

// ---------------------------------------------------------------- the river as a grid
const CELL = 6;
export class River {
  constructor(G) { this.G = G; this.iced_ = false; this.drawIce = true; this.boats = []; this.piers = []; this.t = 0; this.channelHalf = 13; this.year = null; this.nearPiers = []; this.nearBoats = []; }
  get iced() { return this.iced_; }
  set iced(v) { v = !!v; if (v === this.iced_) return; this.iced_ = v; this.onIce && this.onIce(v); }
  build(year) {
    const W = this.G.world, T = W.terrain, x0 = T ? T.x0 : -1098, z0 = T ? T.z0 : -2730, x1 = T ? T.x1 : 5490, z1 = T ? T.z1 : 1782; this.year = year; this.box = [x0 + 9, z0 + 9, x1 - 9, z1 - 9];
    const w = floor((x1 - x0) / CELL), h = floor((z1 - z0) / CELL), N = w * h, wet = new Uint8Array(N); this.w = w; this.h = h; this.x0 = x0; this.z0 = z0;
    for (let j = 0, q = 0; j < h; j++) for (let i = 0; i < w; i++, q++) wet[q] = W.isWater(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL) ? 1 : 0;
    // keep only the largest body of water
    const lab = new Int32Array(N), st = new Int32Array(N); let best = 0, bn = 0, L = 0;
    for (let q = 0; q < N; q++) { if (!wet[q] || lab[q]) continue; L++; let n = 0, k = 0; st[k++] = q; lab[q] = L; while (k) { const c = st[--k], i = c % w; n++; if (i > 0 && wet[c - 1] && !lab[c - 1]) { lab[c - 1] = L; st[k++] = c - 1; } if (i < w - 1 && wet[c + 1] && !lab[c + 1]) { lab[c + 1] = L; st[k++] = c + 1; } if (c >= w && wet[c - w] && !lab[c - w]) { lab[c - w] = L; st[k++] = c - w; } if (c < N - w && wet[c + w] && !lab[c + w]) { lab[c + w] = L; st[k++] = c + w; } } if (n > bn) { bn = n; best = L; } }
    // distance to shore, two chamfer passes; the map edge does not count as shore
    const d = this.d = new Float32Array(N).fill(1e6); for (let q = 0; q < N; q++) if (lab[q] !== best || !best) d[q] = 0;
    const D2 = Math.SQRT2; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = j * w + i; if (!d[q]) continue; let v = d[q]; if (i) v = min(v, d[q - 1] + 1); if (j) { v = min(v, d[q - w] + 1); if (i) v = min(v, d[q - w - 1] + D2); if (i < w - 1) v = min(v, d[q - w + 1] + D2); } d[q] = v; }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const q = j * w + i; if (!d[q]) continue; let v = d[q]; if (i < w - 1) v = min(v, d[q + 1] + 1); if (j < h - 1) { v = min(v, d[q + w] + 1); if (i < w - 1) v = min(v, d[q + w + 1] + D2); if (i) v = min(v, d[q + w - 1] + D2); } d[q] = v; }
    for (let q = 0; q < N; q++) d[q] = d[q] ? (d[q] - 0.5) * CELL : -CELL / 2;
    // the centerline: the easiest path from the west edge to the east edge, where shallow edges cost more
    this.line = []; this.empty = !bn; if (this.empty) return;
    let a = -1, b = -1, ax = 1e9, bx = -1e9; for (let q = 0; q < N; q++) if (d[q] > 9) { const i = q % w; if (i < ax || (i === ax && d[q] > d[a])) { ax = i; a = q; } if (i > bx || (i === bx && d[q] > d[b])) { bx = i; b = q; } }
    if (a < 0) { this.empty = true; return; }
    const cost = new Float64Array(N).fill(1e9), from = new Int32Array(N).fill(-1), heap = [[0, a]]; cost[a] = 0;
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return r; };
    while (heap.length) { const [c, q] = pop(); if (q === b) break; if (c > cost[q]) continue; const i = q % w; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const n = q + dj * w + di; if (n < 0 || n >= N || i + di < 0 || i + di >= w || d[n] <= 0) continue; const k = c + (di && dj ? D2 : 1) * (1 + 900 / (12 + d[n] * d[n])); if (k < cost[n]) { cost[n] = k; from[n] = q; push([k, n]); } } }
    let pts = []; for (let q = b; q >= 0; q = from[q]) pts.push([x0 + (q % w + 0.5) * CELL, z0 + (floor(q / w) + 0.5) * CELL]); pts.reverse();
    for (let k = 0; k < 14; k++) pts = pts.map((p, i) => (i && i < pts.length - 1 ? [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4] : p));
    pts = resample(pts, 12); let s = 0; this.line = pts.map((p, i) => { const q = pts[min(pts.length - 1, i + 2)], r = pts[max(0, i - 2)], L = hypot(q[0] - r[0], q[1] - r[1]) || 1; if (i) s += hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return { x: p[0], z: p[1], tx: (q[0] - r[0]) / L, tz: (q[1] - r[1]) / L, s, half: max(6, this.shoreDist(p[0], p[1])) }; });
    for (let k = 0; k < 4; k++) this.line.forEach((p, i, l) => { if (i && i < l.length - 1) p.half = min(p.half, (l[i - 1].half + 2 * p.half + l[i + 1].half) / 4 + 1); });
    this.length = s; this.channel = { points: this.line.map((p) => [p.x, p.z]), halfWidth: this.channelHalf };
    const era = W.waterData ? W.waterData.find((e) => alive(e, year)) : null; this.tidal = era ? !!era.tidal : year < 1910;
    this.lineGrid = new Map(); this.line.forEach((p, i) => { const k = floor(p.x / 100) + '_' + floor(p.z / 100); if (!this.lineGrid.has(k)) this.lineGrid.set(k, []); this.lineGrid.get(k).push(i); });
    this.findPiers(year);
  }
  // bridge piers, placed the way roads.js draws them (one about every 24 m). A world.piers list wins if there is one.
  findPiers(year) {
    const W = this.G.world; this.piers = []; if (W.piers) { this.piers = W.piers.filter((p) => alive(p, year)); return; }
    for (const r of W.roads || []) { if (!r.b || !alive(r, year)) continue; const p = r.p, seg = []; let L = 0; for (let i = 0; i + 5 < p.length; i += 3) { const l = hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]); seg.push([L, l, i]); L += l; } const np = floor(L / 24), foot = /footway|path|cycleway|pedestrian/.test(r.k);
      for (let k = 1; k <= np; k++) { const at = L * k / (np + 1), g = seg.find((q) => at <= q[0] + q[1] + 1e-6); if (!g) continue; const t = (at - g[0]) / (g[1] || 1), i = g[2], x = lerp(p[i], p[i + 3], t), z = lerp(p[i + 2], p[i + 5], t); if (this.shoreDist(x, z) < 1) continue; const ux = (p[i + 3] - p[i]) / (g[1] || 1), uz = (p[i + 5] - p[i + 2]) / (g[1] || 1); this.piers.push({ x, z, nx: -uz, nz: ux, a: (r.w / 2 + (r.ww || 0) + 0.3) * 0.86, b: foot ? 0.35 : 0.8 }); } }
  }
  shoreDist(x, z) { const { w, h, d } = this, X = (x - this.x0) / CELL - 0.5, Y = (z - this.z0) / CELL - 0.5; if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) return -CELL; const i = X | 0, j = Y | 0, u = X - i, v = Y - j, q = j * w + i; return (d[q] * (1 - u) + d[q + 1] * u) * (1 - v) + (d[q + w] * (1 - u) + d[q + w + 1] * u) * v; }
  along(x, z) { // nearest centerline point
    let b = -1, bd = 1e18; const I = floor(x / 100), J = floor(z / 100); for (let r = 0; r < 5 && b < 0; r++) for (let i = I - r - 1; i <= I + r + 1; i++) for (let j = J - r - 1; j <= J + r + 1; j++) for (const k of this.lineGrid.get(i + '_' + j) || []) { const p = this.line[k], q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < bd) { bd = q; b = k; } }
    if (b < 0) this.line.forEach((p, k) => { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < bd) { bd = q; b = k; } }); const p = this.line[b]; return { i: b, p, off: (x - p.x) * -p.tz + (z - p.z) * p.tx, dist: sqrt(bd) };
  }
  // open water for a hull: river, inside the map, inside the channel when frozen
  wet(x, z) { const b = this.box; if (this.empty || x < b[0] || x > b[2] || z < b[1] || z > b[3] || !this.G.world.isWater(x, z)) return false; return !this.iced_ || this.channelDist(x, z) < this.channelHalf; }
  channelDist(x, z) { const a = this.along(x, z), i = a.i, l = this.line; let d = 1e9; for (const k of [i - 1, i]) { const p = l[k], q = l[k + 1]; if (!p || !q) continue; const dx = q.x - p.x, dz = q.z - p.z, t = clamp(((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); d = min(d, hypot(x - p.x - dx * t, z - p.z - dz * t)); } return d; }
  current(x, z) { // m/s. In the tidal years it turns around slowly
    if (this.empty) return [0, 0]; const { p, off } = this.along(x, z), k = (this.tidal ? 0.3 * sin(this.t / 240 + 1) : 0.1) * clamp(38 / p.half, 0.25, 1.4) * max(0, 1 - (off / (p.half + 4)) ** 2); return [p.tx * k, p.tz * k];
  }
  clearance(x, z) { const W = this.G.world, wy = W.waterY; if (W.bridgeClearance) return W.bridgeClearance(x, z); const r = W.roadAt && W.roadAt(x, z); if (!r || !r.road || !r.road.b) return Infinity; const c = r.y - (/footway|path|cycleway|pedestrian/.test(r.road.k) ? 0.5 : 1.15) - wy; return c < 1.2 ? Infinity : c; }
  nearest(x, z, gap = 9, ok = () => true) { // closest open spot at least gap from the bank
    if (this.empty) return null; const good = (a, b) => this.shoreDist(a, b) >= gap && this.wet(a, b) && !this.pierAt(a, b, 3, this.piers) && ok(a, b); if (good(x, z)) return { x, z };
    let best = null, bd = 1e18; const n = this.w * this.h; for (let q = 0; q < n; q++) { if (this.d[q] < gap) continue; const a = this.x0 + (q % this.w + 0.5) * CELL, b = this.z0 + (floor(q / this.w) + 0.5) * CELL, e = (a - x) ** 2 + (b - z) ** 2; if (e < bd && good(a, b)) { bd = e; best = { x: a, z: b }; } }
    return best || (gap > 3 ? this.nearest(x, z, gap * 0.6, ok) : null);
  }
  pierAt(x, z, pad = 0, list = this.nearPiers) { for (const p of list) { const dx = x - p.x, dz = z - p.z, m = dx * p.nx + dz * p.nz, k = dx * p.nz - dz * p.nx; if (abs(m) < p.a + pad && abs(k) < p.b + pad) return p; } return null; }
  boatAt(x, z) { for (const b of this.nearBoats) { const dx = x - b.x, dz = z - b.z, f = dx * cos(b.h) - dz * sin(b.h), l = dx * sin(b.h) + dz * cos(b.h), k = max(0, 1 - (abs(f) / (b.L / 2)) ** 2); if (abs(f) < b.L / 2 && abs(l) < b.B / 2 * sqrt(k) + 0.12) return b; } return null; }
  look(x, z) { this.nearPiers = this.piers.filter((p) => hypot(p.x - x, p.z - z) < 45); this.nearBoats = this.boats.filter((b) => hypot(b.x - x, b.z - z) < 30 + b.L / 2); }
  blocked(x, z) { if (!this.wet(x, z)) return this.iced_ && this.G.world.isWater(x, z) ? 'ice' : 'shore'; if (this.pierAt(x, z)) return 'pier'; if (this.boatAt(x, z)) return 'boat'; return null; }
}
function resample(p, step) { const o = [p[0]]; let need = step; for (let i = 1; i < p.length; i++) { let [ax, az] = p[i - 1]; const [bx, bz] = p[i]; let L = hypot(bx - ax, bz - az); while (L >= need && L > 0) { const t = need / L; ax += (bx - ax) * t; az += (bz - az) * t; o.push([ax, az]); L -= need; need = step; } need -= L; } return o; }

// ---------------------------------------------------------------- hull against the world
// s: {x, z, h, vx, vz, r}. Moves in steps short enough that nothing is skipped at a low frame rate. A move
// that would put any part of the hull ashore is turned into a slide or refused, so a boat that starts afloat
// stays afloat. extra(x, z, h) may refuse a spot (a mast under a bridge). Returns what it touched, or null.
const HP = [[0.5, 0], [0.3, 0.7], [0.3, -0.7], [0, 1], [0, -1], [-0.32, 0.8], [-0.32, -0.8], [-0.5, 0]];
export function hullHit(R, x, z, h, L, B) { const c = cos(h), s = sin(h); for (const [a, b] of HP) { const f = a * L, l = b * B / 2, px = x + c * f + s * l, pz = z - s * f + c * l, w = R.blocked(px, pz); if (w) return { what: w, x: px, z: pz }; } return null; }
export function moveHull(R, s, L, B, dt, extra) {
  R.look(s.x, s.z); const n = clamp(ceil(max(hypot(s.vx, s.vz) * dt, abs(s.r) * L / 2 * dt) / 0.22), 1, 200), q = dt / n; let touched = null; const bad = (x, z, h) => hullHit(R, x, z, h, L, B) || (extra && extra(x, z, h) ? { what: 'bridge', x, z } : null);
  for (let i = 0; i < n; i++) {
    const nx = s.x + s.vx * q, nz = s.z + s.vz * q, nh = s.h + s.r * q, hit = bad(nx, nz, nh); if (!hit) { s.x = nx; s.z = nz; s.h = nh; continue; }
    touched = hit.what; let gx = 0, gz = 0; const test = (x, z) => (hit.what === 'bridge' ? extra(x, z, s.h) : R.blocked(x, z)), rr = hit.what === 'bridge' ? [1, 2.5] : [0.5, 1.2, 2.4];
    for (const r of rr) for (let k = 0; k < 16; k++) { const a = k / 8 * PI, dx = cos(a), dz = sin(a); if (!test(hit.x + dx * r, hit.z + dz * r)) { gx += dx; gz += dz; } }
    const g = hypot(gx, gz); if (g < 1e-3) { gx = s.x - hit.x; gz = s.z - hit.z; } const m = hypot(gx, gz) || 1; gx /= m; gz /= m;
    const vn = s.vx * gx + s.vz * gz; if (vn < 0) { s.vx -= gx * vn * 1.08; s.vz -= gz * vn * 1.08; const e0 = 0.985; s.vx *= e0; s.vz *= e0; }
    const lev = (hit.x - s.x) * -gz + (hit.z - s.z) * gx; s.r = clamp(s.r * 0.4 + clamp(lev, -2, 2) * -0.0 + (hit.what === 'bridge' ? 0 : turnAway(s, hit, gx, gz)) * min(1, abs(min(vn, 0)) + 0.12) * 0.35, -0.9, 0.9);
    for (const [k, h] of [[0.02, nh], [0.02, s.h], [0.08, s.h], [0.08, nh], [0.2, s.h]]) { const tx = s.x + s.vx * q + gx * k * 0.5, tz = s.z + s.vz * q + gz * k * 0.5; if (!bad(tx, tz, h)) { s.x = tx; s.z = tz; s.h = h; break; } }
  }
  return touched;
}
function turnAway(s, hit, gx, gz) { const lx = hit.x - s.x, lz = hit.z - s.z; return -(lx * gz - lz * gx) / (hypot(lx, lz) || 1); } // + = turns left
export function refloat(R, s, L, B, extra) { R.look(s.x, s.z); if (!hullHit(R, s.x, s.z, s.h, L, B) && !(extra && extra(s.x, s.z, s.h))) return false; const p = R.nearest(s.x, s.z, L / 2 + 2, (x, z) => !(extra && extra(x, z, s.h))); if (p) { s.x = p.x; s.z = p.z; s.vx = s.vz = s.r = 0; } return true; }

// ---------------------------------------------------------------- ripples, gust patches, ice
const NR = 1400;
class Surface {
  constructor(G, R, wind) {
    this.G = G; this.R = R; this.group = new THREE.Group(); this.group.name = 'river-surface'; G.scene.add(this.group); const wy = this.wy = G.world.waterY;
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), g = this.g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(NR * 4).fill(-1e4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(NR * 3), 3); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); g.instanceCount = NR; this.k = 0; this.lo = NR; this.hi = -1;
    const off = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -80 }, end = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
    this.un = { uT: { value: 0 }, uL: { value: new THREE.Color(0.5, 0.58, 0.64) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...off, uniforms: this.un, vertexShader: `attribute vec4 aA; attribute vec3 aB; uniform float uT; varying vec2 p; varying float vA, vK, vR, vS; void main(){ vS = fract(aA.z * 7.31 + aA.x) * 6.; float age = uT - aA.z, life = aB.z, u = age / life; vK = aB.y; float r = vK < .5 ? aA.w + age * .62 : aA.w * (1. + u * .9); vR = r; vA = (age < 0. || u > 1.) ? 0. : aB.x * (1. - u) * (1. - u); p = position.xz * (r + .25); vec3 w = vec3(aA.x + p.x, ${(wy + 0.034).toFixed(3)}, aA.y + p.y); float d = distance(w, cameraPosition); vA *= 1. - smoothstep(90., 190., d); gl_Position = vA < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `uniform vec3 uL; varying vec2 p; varying float vA, vK, vR, vS; void main(){ float d = length(p), a; vec3 c; if (vK < .5) { float x = (d - vR) / .11; float h = exp(-x * x); float x2 = (d - vR + .2) / .11; float l = exp(-x2 * x2) * .8; a = max(h, l) * vA; c = h > l ? uL : vec3(.012, .02, .022); } else { vec2 e = mat2(cos(vS), sin(vS), -sin(vS), cos(vS)) * p; float n = (sin(e.x * 19. + 2.6 * sin(e.y * 13. + vS)) * sin(e.y * 23. + 2.1 * sin(e.x * 11. + vS * 2.))) * .42; a = smoothstep(1., .35, d / vR + n) * vA; c = uL * 1.25; } if (a < .004) discard; gl_FragColor = vec4(c, a); ${end} }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.group.add(this.mesh);
    const nt = new THREE.DataTexture(new Uint8Array(wind.n.map((v) => v * 255)), NZ, NZ, THREE.RedFormat); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.magFilter = nt.minFilter = THREE.LinearFilter; nt.needsUpdate = true;
    this.wu = { uN: { value: nt }, uO: { value: new THREE.Vector2() }, uT: this.un.uT, uK: { value: 0 }, uD: { value: new THREE.Vector2(1, 0) } };
    this.paws = new THREE.Mesh(new THREE.PlaneGeometry(560, 560).rotateX(-PI / 2), new THREE.ShaderMaterial({ ...off, uniforms: this.wu, vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
      fragmentShader: `uniform sampler2D uN; uniform vec2 uO, uD; uniform float uT, uK; varying vec3 w; void main(){ float g = smoothstep(.38, .82, texture2D(uN, (w.xz - uO) / ${TILE_M.toFixed(1)}).r); vec2 q = vec2(dot(w.xz, uD), dot(w.xz, vec2(-uD.y, uD.x))); float dist = distance(w, cameraPosition); float f = texture2D(uN, vec2(q.x / 9. - uT * .35, q.y / 30.)).r * .6 + texture2D(uN, vec2(q.x / 3.7 - uT * .6, q.y / 11.)).r * .4; float rip = mix(.5, smoothstep(.36, .62, f), exp(-dist / 70.)); float a = smoothstep(.42, .95, g) * uK * (.35 + .75 * rip) * (1. - smoothstep(170., 275., length(w.xz - cameraPosition.xz))); if (a < .004) discard; gl_FragColor = vec4(vec3(.016, .034, .05), a); ${end} }` }));
    this.paws.renderOrder = 1; this.group.add(this.paws); (G.mirrorHide = G.mirrorHide || []).push(this.group);
  }
  add(x, z, r, k, kind, life) { const i = this.k; this.k = (i + 1) % NR; this.a.setXYZW(i, x, z, this.un.uT.value, r); this.b.setXYZ(i, k, kind, life); this.lo = min(this.lo, i); this.hi = max(this.hi, i); }
  ring(x, z, k = 0.4, r = 0.06, life = 3) { this.add(x, z, r, k, 0, life); }
  foam(x, z, k = 0.3, r = 0.2, life = 1.6) { this.add(x, z, r, k, 1, life); }
  tick(dt, P, wind, strength) {
    this.un.uT.value += dt; if (this.hi >= 0) { for (const t of [this.a, this.b]) { t.clearUpdateRanges(); t.addUpdateRange(this.lo * t.itemSize, (this.hi - this.lo + 1) * t.itemSize); t.needsUpdate = true; } this.lo = NR; this.hi = -1; }
    const k = this.wu.uK; k.value += (strength - k.value) * min(1, dt * 1.5); this.paws.visible = k.value > 0.01 && !this.R.iced; this.paws.position.set(P.x, this.wy + 0.03, P.z); this.wu.uO.value.set(...wind.off); this.wu.uD.value.set(-cos(wind.from), sin(wind.from));
    const c = this.G.sky && this.G.scene.fog ? this.G.scene.fog.color : null; if (c) this.un.uL.value.copy(c).multiplyScalar(0.85);
  }
  ice(on) {
    if (this.iceG) { this.group.remove(this.iceG); this.iceG.traverse((o) => o.geometry && o.geometry.dispose()); this.iceG = null; } if (!on || !this.R.drawIce || this.R.empty) return;
    const R = this.R, L = R.line, G = this.iceG = new THREE.Group(), hw = R.channelHalf, y = this.wy, rnd = rng(5), ribbon = (o1, o2, h, mat, cols) => { const p = [], c = [], I = []; L.forEach((q, i) => { for (const o of [o1(q), o2(q)]) { p.push(q.x - q.tz * o, y + h, q.z + q.tx * o); const k = 0.88 + rnd() * 0.12; c.push(cols * k, cols * k * 1.02, cols * k * 1.05); } if (i) { const a = i * 2; I.push(a - 2, a - 1, a, a, a - 1, a + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.frustumCulled = false; G.add(m); };
    const w = hw + 0.6, ice = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xe4ecf2, roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -60 }), dark = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x1a2b31, roughness: 0.22, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -40 });
    ribbon(() => -w - 0.5, () => w + 0.5, 0.022, dark, 1); for (const s of [1, -1]) ribbon((q) => s * w, (q) => s * max(w + 1, q.half * 1.5 + 40), 0.07, ice, 1);
    const n = min(2600, L.length * 6), slab = new THREE.CylinderGeometry(1, 0.94, 1, 7), m = new THREE.InstancedMesh(slab, new THREE.MeshStandardMaterial({ color: 0xe6eef3, roughness: 0.6 }), n), M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const f = rnd() * (L.length - 1), a = L[floor(f)], b = L[floor(f) + 1] || a, t = f % 1, edge = rnd() < 0.75, s = rnd() < 0.5 ? 1 : -1, r = edge ? 0.6 + rnd() * 1.5 : 0.25 + rnd() * 0.5, o = s * (edge ? hw + 0.5 + rnd() * 1.4 : rnd() * hw), x = lerp(a.x, b.x, t) - a.tz * o, z = lerp(a.z, b.z, t) + a.tx * o; Q.setFromEuler(E.set((rnd() - 0.5) * (edge ? 0.24 : 0.05), rnd() * 6, (rnd() - 0.5) * (edge ? 0.24 : 0.05))); M.compose(new THREE.Vector3(x, y + (edge ? 0.07 : 0.0), z), Q, new THREE.Vector3(r, 0.12 + rnd() * 0.12, r * (0.6 + rnd() * 0.4))); m.setMatrixAt(i, M); const k = 0.82 + rnd() * 0.18; m.setColorAt(i, c.setRGB(k, k * 1.02, k * 1.05)); }
    m.frustumCulled = false; m.receiveShadow = true; G.add(m); this.group.add(G);
  }
}

// ---------------------------------------------------------------- who is on the river, by year
// [boat, how many, lane 0 center .. 1 bank, cruising speed m/s, strokes a minute]. What was here is reasoned
// from the research notes; the numbers of boats are a guess.
const PLAN = {
  1850: { row: [['eight', 1, 0.3, 3.3, 28], ['rowboat', 5, 0.6, 1.3, 24]], sail: [['gaffsloop', 3]], moor: [['schooner', 1080, -1230, -1]] },
  1875: { row: [['four', 2, 0.35, 3.8, 28], ['single', 3, 0.5, 3.1, 24], ['rowboat', 6, 0.68, 1.3, 24]], sail: [['catboat', 3], ['gaffsloop', 1]], moor: [['schooner', 1420, -1230, 1]] },
  1900: { row: [['eight', 2, 0.3, 4.2, 28], ['four', 1, 0.38, 3.9, 28], ['single', 4, 0.5, 3.2, 24], ['canoepair', 8, 0.7, 1.35, 34], ['rowboat', 3, 0.62, 1.3, 24]], sail: [['catboat', 4]], moor: [['schooner', 1420, -1230, 1]] },
  1925: { row: [['eight', 3, 0.3, 4.3, 28, 'launch'], ['four', 1, 0.38, 4, 28], ['single', 4, 0.5, 3.3, 24], ['canoepair', 7, 0.7, 1.35, 34], ['rowboat', 2, 0.62, 1.3, 24]], sail: [['beetle', 4]] },
  1950: { row: [['eight', 4, 0.3, 4.4, 28, 'launch'], ['four', 1, 0.38, 4.1, 28], ['single', 4, 0.5, 3.4, 24], ['canoepair', 4, 0.7, 1.35, 34]], sail: [['techdinghy', 7]] },
  1975: { row: [['eight', 4, 0.3, 4.5, 28, 'launch'], ['four', 2, 0.38, 4.2, 28], ['single', 5, 0.5, 3.5, 24], ['alucanoe', 3, 0.7, 1.4, 34], ['fiberglass', 2, 0.76, 1.6, 40]], sail: [['mercury', 5], ['techdinghy', 3]] },
  2000: { row: [['eight', 5, 0.3, 4.6, 28, 'launch'], ['four', 2, 0.38, 4.3, 28], ['single', 6, 0.5, 3.6, 24], ['alucanoe', 1, 0.7, 1.4, 34], ['reckayak', 5, 0.76, 1.4, 38]], sail: [['mercury', 7], ['techdinghy', 2]] },
  2025: { row: [['eight', 5, 0.3, 4.6, 28, 'launch'], ['four', 2, 0.38, 4.3, 28], ['single', 7, 0.5, 3.6, 24], ['alucanoe', 1, 0.7, 1.4, 34], ['reckayak', 9, 0.76, 1.4, 38]], sail: [['mercury', 7], ['techdinghy', 2]] },
};
const TINT = [0xe8b21a, 0xc8321f, 0x2f78b5, 0x5e9a35, 0xe06a1c];
class Traffic {
  constructor(G, R, wind, S) { this.G = G; this.R = R; this.wind = wind; this.S = S; this.group = new THREE.Group(); this.group.name = 'river-traffic'; G.scene.add(this.group); this.kit = new Kit(110, 20); this.group.add(this.kit.group); this.hulls = new Map(); this.list = []; this.M = new THREE.Matrix4(); this.t = 0; this.half = { low: 0.6 }[G.quality] || 1; }
  // a loop down one side of the river and back up the other. Crews keep to the right, as the river rules ask
  loop(i0, i1, frac, need, r) {
    const L = this.R.line, side = (a, b, dir) => { const o = []; for (let i = a; dir > 0 ? i <= b : i >= b; i += dir) { const p = L[i], w = clamp(p.half * frac, min(4.5, p.half * 0.35), max(5, p.half - need)); o.push([p.x - p.tz * w * dir, p.z + p.tx * w * dir]); } return o; };
    let p = [...side(i0, i1, 1), ...side(i1, i0, -1)]; p.push(p[0]); p = resample(p, 6); const n = p.length;
    for (let k = 0; k < 6; k++) p = p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n]; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; });
    const clear = (reach) => { for (let i = 0; i < n; i++) { let [x, z] = p[i]; const a = p[(i + n - 1) % n], b = p[(i + 1) % n], T = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / T, nz = (b[0] - a[0]) / T; for (const q of this.R.piers) { const dx = x - q.x, dz = z - q.z, d = hypot(dx, dz); if (d > 40) continue; const l = dx * nx + dz * nz, f = sqrt(max(0, d * d - l * l)), want = (reach + q.b) * (1 - ss(q.a + 4, q.a + 26, f)); if (abs(l) < want) { const m = (l >= 0 ? 1 : -1) * (want - abs(l)); if (this.R.shoreDist(x + nx * m, z + nz * m) > need * 0.7) { x += nx * m; z += nz * m; } } } p[i] = [x, z]; } };
    clear(need + 0.6); for (let k = 0; k < 2; k++) p = p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n]; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; });
    let s = 0; const S = [0]; for (let i = 1; i < n; i++) { s += hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); S.push(s); } return { p, S, len: s };
  }
  at(l, s) { s = ((s % l.len) + l.len) % l.len; let a = 0, b = l.S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (l.S[m] <= s) a = m; else b = m; } const t = (s - l.S[a]) / (l.S[b] - l.S[a] || 1), n = l.p.length, P = (i) => l.p[((i % (n - 1)) + n - 1) % (n - 1)], p0 = P(a - 1), p1 = P(a), p2 = P(a + 1), p3 = P(a + 2), f = (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t), g = (k) => 0.5 * (p2[k] - p0[k] + 2 * (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t + 3 * (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t); return [f(0), f(1), g(0), g(1)]; }
  setYear(year) {
    for (const h of this.hulls.values()) { this.group.remove(h.mesh); h.mesh.dispose(); } this.hulls.clear(); this.list = []; const R = this.R; R.boats = []; if (R.empty) return; let py = 1850; for (const k in PLAN) if (+k <= year) py = +k; const plan = PLAN[py], r = rng(year * 7 + 3), nl = R.line.length;
    const add = (id, o) => { const D = BOATS[id], h = hullFor(id, year, true); const b = { id, D, hull: h, L: h.S.o.L, B: h.S.o.B, seed: this.list.length * 3 + floor(r() * 50), st: defaultState(), dev: 0, v: 0, stuck: 0, trail: 0, wet: 0, x: 0, z: 0, h: 0, heel: 0, tint: id === 'reckayak' ? TINT[floor(r() * TINT.length)] : 0xffffff, ...o }; this.list.push(b); return b; };
    for (const [id, n0, lane, v, spm, follow] of plan.row) { const n = max(1, Math.round(n0 * this.half)); for (let k = 0; k < n; k++) {
      const D = BOATS[id], span = floor((D.drive === 'shell' ? 1400 + r() * 2200 : 500 + r() * 900) / 12), c = floor(((k + 0.2 + r() * 0.6) / n) * nl), i0 = clamp(c - (span >> 1), 6, max(6, nl - span - 6)), i1 = min(nl - 7, i0 + span), reach = D.drive === 'shell' ? (id === 'single' ? 3.1 : 3.5) : D.drive === 'row' ? 2.6 : 1.6;
      const l = this.loop(i0, i1, clamp(lane + (r() - 0.5) * 0.12, 0.2, 0.85), reach + 2, r); const b = add(id, { kind: 'path', loop: l, s: r() * l.len, cruise: v * (0.94 + r() * 0.12), spm: spm * (0.95 + r() * 0.1), ph: r(), reach }); if (follow && k % 2 === 0) add(follow, { kind: 'follow', lead: b, back: 13 + r() * 5, side: 7.5, reach: 1.3 });
    } }
    const wide = R.line.map((p, i) => [p.half, i]).filter(([h, i]) => i > 8 && i < nl - 8 && h > 50), pool = wide.length > 12 ? wide : R.line.map((p, i) => [p.half, i]).filter(([, i]) => i > 8 && i < nl - 8).sort((a, b) => b[0] - a[0]).slice(0, floor(nl / 5));
    let sk = 0; const sn = plan.sail.reduce((a, b) => a + b[1], 0); for (const [id, n] of plan.sail) for (let k = 0; k < max(1, Math.round(n * this.half)); k++) { const p = R.line[pool[floor((sk++ + 0.5) / sn * pool.length) % pool.length][1]], o = (r() - 0.5) * p.half, sim = new SailSim(BOATS[id].phys, hullFor(id, year).S.o.L); sim.x = p.x - p.tz * o; sim.z = p.z + p.tx * o; sim.h = this.wind.from + (r() < 0.5 ? 1.6 : -1.6); add(id, { kind: 'sail', sim, home: [p.x, p.z], range: min(260, 60 + p.half * 1.6), goal: null, acc: r() * 0.05, reach: 1.5 }); }
    for (const [id, x, z, s] of plan.moor || []) { const a = R.along(x, z), p = a.p; let o = p.half; while (o > 1 && R.shoreDist(p.x - p.tz * o * s, p.z + p.tx * o * s) < 5) o -= 1; const b = add(id, { kind: 'moored', x: p.x - p.tz * o * s, z: p.z + p.tx * o * s, h: Math.atan2(-p.tz, p.tx) + (s > 0 ? 0 : PI), reach: 3 }); if (R.shoreDist(b.x, b.z) < 3) this.list.pop(); }
    const cnt = {}; for (const b of this.list) cnt[b.id] = (cnt[b.id] || 0) + 1; for (const id in cnt) { const h = hullFor(id, year, true), m = new THREE.InstancedMesh(h.geo, boatMaterials().hull, cnt[id]); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(m); this.hulls.set(id, { mesh: m, n: 0 }); }
    R.boats = this.list;
  }
  sailAI(b, dt) { // sails between marks near home; tacks when the mark is upwind; turns early at the shore
    const s = b.sim, R = this.R; b.acc += dt; let k = 0; while (b.acc >= 0.05 && k++ < 4) { b.acc -= 0.05; const w = this.wind.at(s.x, s.z);
      if (!b.goal || hypot(b.goal[0] - s.x, b.goal[1] - s.z) < 14 || (b.gt -= 0.05) < 0) { for (let q = 0; q < 12; q++) { const a = b.seed * 1.7 + (b.gi = (b.gi || 0) + 1) * 2.4, r = b.range * (0.35 + 0.65 * abs(sin(b.gi * 3.1 + b.seed))), x = b.home[0] + cos(a) * r, z = b.home[1] + sin(a) * r; if (R.shoreDist(x, z) > 16) { b.goal = [x, z]; break; } } b.goal ||= b.home; b.gt = 70; }
      const to = Math.atan2(-(b.goal[1] - s.z), b.goal[0] - s.x), up = wrap(to - this.wind.from), lim = 0.86; let want = to; if (abs(up) < lim) { b.tack ||= sign(up) || 1; want = this.wind.from + b.tack * lim; if (abs(up) > 0.3 && sign(up) !== b.tack && !(b.tw > 0)) { b.tack = -b.tack; b.tw = 8; } } else b.tack = 0; b.tw = (b.tw || 0) - 0.05;
      const sp = max(0.6, s.speed), la = 5 + sp * 4, ax = s.x + cos(s.h) * la, az = s.z - sin(s.h) * la; if (R.shoreDist(ax, az) < 9) { if (b.tack && !(b.tw > 0)) { b.tack = -b.tack; b.tw = 9; } const l = R.shoreDist(s.x + cos(s.h + 0.9) * la, s.z - sin(s.h + 0.9) * la), r = R.shoreDist(s.x + cos(s.h - 0.9) * la, s.z - sin(s.h - 0.9) * la); if (!(b.av > 0)) b.avs = l > r ? 1 : -1; b.av = 1.2; }
      for (const o of this.near(b, 34)) { const dx = o.x - s.x, dz = o.z - s.z, f = dx * cos(s.h) - dz * sin(s.h), l = dx * sin(s.h) + dz * cos(s.h); if (f > -2 && f < 32 && abs(l) < 6 + (o.L || 4) / 2) { b.av = 0.5; b.avs = l > 0 ? 1 : -1; } }
      b.av = (b.av || 0) - 0.05; if (b.av > 0) want = s.h + b.avs * 0.9; if (s.irons) want = this.wind.from + (b.tack || 1) * 1.5; const c = R.current(s.x, s.z); s.step(0.05, { steer: clamp(-wrap(want - s.h) * 1.6, -1, 1), auto: true }, w, { x: c[0], z: c[1] });
      const ok = (x, z) => R.shoreDist(x, z) > 2 && !R.pierAt(x, z, 1.5, this.R.piers) && R.clearance(x, z) === Infinity, nx = s.x + s.vx * 0.05, nz = s.z + s.vz * 0.05; if (ok(nx, nz) || !ok(s.x, s.z)) { s.x = nx; s.z = nz; } else { s.vx *= 0.8; s.vz *= 0.8; b.avs = b.avs || 1; b.av = 2.5; } s.h += s.r * 0.05; }
    b.x = s.x; b.z = s.z; b.h = s.h; b.heel = s.heel; b.v = s.speed; Object.assign(b.st, s.look(this.t + b.seed));
  }
  near(b, d) { const o = []; for (const q of this.list) if (q !== b && abs(q.x - b.x) < d + q.L / 2 && abs(q.z - b.z) < d + q.L / 2) o.push(q); const P = this.G.player; if ((P.mode === 'kayak' || P.mode === 'sail') && hypot(P.x - b.x, P.z - b.z) < d + 6) o.push({ x: P.x, z: P.z, h: P.h, v: P.speed || 0, L: 5, B: 1.4, reach: 1.4, player: true }); return o; }
  tick(dt) {
    this.t += dt; const { G, R, kit, M, S } = this, C = G.camera.position, wy = G.world.waterY; this.group.visible = !R.iced; if (R.iced || !this.list.length) return; const e = G.camera.matrixWorld.elements, fx = -e[8], fz = -e[10], fl = hypot(fx, fz) || 1; kit.begin(); for (const h of this.hulls.values()) h.n = 0;
    for (const b of this.list) {
      const far = hypot(b.x - C.x, b.z - C.z);
      if (b.kind === 'path') {
        let k = 1, dodge = 0; if (far < 700) for (const o of this.near(b, 34)) { const dx = o.x - b.x, dz = o.z - b.z, f = dx * cos(b.h) - dz * sin(b.h), l = dx * sin(b.h) + dz * cos(b.h), gap = f - b.L / 2 - (abs(cos(o.h - b.h)) * o.L + abs(sin(o.h - b.h)) * 2) / 2, side = abs(l) - b.reach - (o.reach || 1); if (f <= 0 || side > 0.6 || o.lead === b || b.lead === o) continue; if (o.player || o.kind === 'sail' || o.kind === 'moored') dodge += (l >= 0 ? -1 : 1) * (0.9 - side) * (1 - ss(18, 34, gap)); if (gap < 6) k = min(k, side < -0.4 ? 0 : 0.4); else if (gap < 20) k = min(k, cos(o.h - b.h) > 0.5 ? clamp((o.v || 0) / b.cruise, 0.3, 1) : 0.6); }
        if (k < 0.1) { b.stuck += dt; if (b.stuck > 9) { k = 0.35; if (b.stuck > 16) b.stuck = 0; } } else b.stuck = max(0, b.stuck - dt * 0.2);
        const wv = b.cruise * k, drive = b.D.drive === 'shell' ? strokeWet(b.ph) : 0; b.v += (wv - b.v) * min(1, dt * (k < 0.5 ? 0.9 : 0.45)); const surge = b.D.drive === 'shell' ? (drive ? 0.12 : -0.08) * b.v : 0; b.s += (b.v + surge * 0.5) * dt; b.dev += clamp(clamp(dodge, -9, 9) - b.dev, -1, 1) * dt * 1.3;
        const [x, z, gx, gz] = this.at(b.loop, b.s), g = hypot(gx, gz) || 1, ox = -gz / g, oz = gx / g; let dv = b.dev; if (R.shoreDist(x + ox * dv, z + oz * dv) < b.reach + 1) dv *= 0.4; const nx = x + ox * dv, nz = z + oz * dv; b.h += wrap(Math.atan2(-gz, gx) - b.h) * (b.x ? min(1, dt * 2.5) : 1); b.x = nx; b.z = nz;
        const row = clamp(b.v / b.cruise, 0, 1), was = b.ph; b.ph = (b.ph + dt * b.spm / 60 * (0.55 + 0.45 * row)) % 1; b.rest = (b.rest ?? 0) + ((k < 0.1 ? 1 : 0) - (b.rest ?? 0)) * min(1, dt * 2.5);
        const st = b.st; st.pl = st.pr = b.ph; st.restL = st.restR = b.rest; if (b.D.drive !== 'shell' && b.D.drive !== 'row') { st.rest = b.rest; st.p = b.ph; if (b.ph < was) { b.n = (b.n || 0) + 1; st.side = b.D.drive === 'canoe' ? (floor(b.n / 9) % 2 ? 1 : -1) : -st.side; } }
        if (far < 170) this.wake(b, dt, was);
      } else if (b.kind === 'follow') { const [x, z, gx, gz] = this.at(b.lead.loop, b.lead.s - b.back), g = hypot(gx, gz) || 1, sd = -min(b.side, 9) , X = x - gz / g * (sd + b.lead.dev), Z = z + gx / g * (sd + b.lead.dev); const ok = R.shoreDist(X, Z) > 3 && !R.pierAt(X, Z, 1.6, R.piers); b.off = (b.off ?? sd) + ((ok ? sd : 0) - (b.off ?? sd)) * min(1, dt); b.x = x - gz / g * (b.off + b.lead.dev); b.z = z + gx / g * (b.off + b.lead.dev); b.h += wrap(Math.atan2(-gz, gx) - b.h) * (b.v0 ? min(1, dt * 2.5) : 1); b.v0 = 1; b.v = b.lead.v; if (far < 170) this.wake(b, dt, 0); } else if (b.kind === 'sail') { if (far < 1500) this.sailAI(b, dt); if (far < 170) this.wake(b, dt, 0); }
      const dx = b.x - C.x, dz = b.z - C.z; if (far > 1500 || (far > 60 && (dx * fx + dz * fz) / fl / far < 0.15)) continue; const H = this.hulls.get(b.id), bob = b.kind === 'moored' ? 0.02 : 0.012; M.makeRotationFromEuler(E.set(b.heel + sin(this.t * 1.3 + b.seed) * bob, b.h, (b.id === 'launch' ? 0.035 : 0) + sin(this.t * 1.1 + b.seed * 2) * 0.004, 'YXZ')); M.setPosition(b.x, wy + sin(this.t * 0.9 + b.seed) * 0.012, b.z); H.mesh.setMatrixAt(H.n, M); H.mesh.setColorAt(H.n++, col.set(b.tint)); if (far < 900) { kit.M.copy(M); b.D.draw(kit, b.st, G.year, b.seed, b.hull); }
    }
    kit.end(); for (const h of this.hulls.values()) { h.mesh.count = h.n; h.mesh.visible = h.n > 0; h.mesh.instanceMatrix.needsUpdate = true; h.mesh.instanceColor.needsUpdate = true; }
  }
  wake(b, dt, was) {
    const S = this.S, c = cos(b.h), s = sin(b.h), v = b.v; b.trail += v * dt; const gap = b.id === 'launch' ? 0.6 : 0.95; if (b.trail > gap && v > 0.3) { b.trail = 0; const f = b.L * 0.42; S.ring(b.x + c * f, b.z - s * f, min(0.34, 0.07 * v) * (b.id === 'launch' ? 1.6 : 1), b.B * 0.35, 3.2); if (b.id === 'launch') S.foam(b.x - c * b.L * 0.55, b.z + s * b.L * 0.55, 0.3, 0.5, 2.2); }
    if (b.kind !== 'path' || b.rest > 0.5) return; const at = (f, l) => { S.ring(b.x + c * f + s * l, b.z - s * f + c * l, 0.32, 0.1, 2.2); S.foam(b.x + c * f + s * l, b.z - s * f + c * l, 0.2, 0.2, 1.2); }; const cross = (q) => (was < q && b.ph >= q);
    if (b.hull.seats) { if (cross(0.36)) for (const r of b.hull.seats) for (const q of r.sides) at(r.pinX - (r.len - r.inb) * 0.5, q * (r.pinZ + (r.len - r.inb) * 0.8)); } else if (b.D.drive === 'row') { if (cross(0.36)) for (const q of [1, -1]) at(-1.6, q * 1.9); } else if (cross(PADDLE_DRIVE * 0.8)) at(-0.2, b.st.side * (b.B / 2 + 0.35));
  }
}
const E = new THREE.Euler(), col = new THREE.Color();

// ---------------------------------------------------------------- one river per app
export function riverOf(G) {
  if (G.river && G.river.G === G) return G.river; const R = G.river = new River(G), wind = G.wind = new Wind(); if (R.year !== G.year) R.build(G.year);
  if (!G.scene) return R; const S = R.surface = new Surface(G, R, wind); R.onIce = (v) => { S.ice(v); R.refloatPlayer = true; }; R.playing = false;
  G.hooks.year.push(function riverYear(y) { R.build(y); if (R.traffic) R.traffic.setYear(y); S.ice(R.iced); R.refloatPlayer = true; });
  G.hooks.frame.push(function riverFrame(dt) { R.t += dt; if (!wind.set_) { const n = !!G.snow; if (n !== wind.winter) { wind.winter = n; wind.base = n ? 2.35 : -115 * PI / 180; wind.speed = n ? 5.4 : 4.6; } } wind.tick(dt); const m = G.player.mode; S.tick(dt, G.player, wind, m === 'sail' ? 0.62 : m === 'kayak' ? 0.34 : 0.2); if (R.traffic) R.traffic.tick(dt); });
  return R;
}
export function init(G) { const R = riverOf(G); R.traffic = new Traffic(G, R, G.wind, R.surface); R.traffic.setYear(G.year); return { river: R, traffic: R.traffic, get count() { return R.traffic.list.length; } }; }
export default { id: 'river-traffic', init };
