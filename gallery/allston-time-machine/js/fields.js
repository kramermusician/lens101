// The farm years: dry stone walls, post and rail fences and hedgerow trees along the old roads and
// between fields, and what each field grew. All of it is imagined filler (confidence "m"). Each length disappears when the
// first building goes up beside it, or around 1895.
import * as THREE from 'three';
import { Geo, M } from './buildings-gen.js';
import { inRing } from './world.js';

const TILE = 500, rnd = (a, b, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
export class Fields {
  constructor(world) { this.w = world; this.tiles = new Map(); this.group = new THREE.Group(); this.group.name = 'fields'; this.lines = null; }
  // when does building start beside this point
  until(x, z, r) { let y = 1886 + Math.floor(rnd(Math.round(x / 60), Math.round(z / 60)) * 20); const g = this.w.grid; for (let a = Math.floor((x - r) / 32); a <= Math.floor((x + r) / 32); a++) for (let b = Math.floor((z - r) / 32); b <= Math.floor((z + r) / 32); b++) { const l = g.get(a * 100003 + b); if (l) for (const o of l) if (o.from < y && x > o.bb[0] - r && x < o.bb[2] + r && z > o.bb[1] - r && z < o.bb[3] + r) y = o.from; } return y; }
  plan() { // straight pieces: {ax, az, bx, bz, from, k}
    this.parcels = []; this.fruit = new Map(); const W = this.w, L = this.lines = new Map(), put = (o) => { const k = Math.floor((o.ax + o.bx) / 2 / TILE) + '_' + Math.floor((o.az + o.bz) / 2 / TILE); let l = L.get(k); if (!l) L.set(k, l = []); l.push(o); };
    for (const r of W.roads) {
      if (r.life[0] > 1876 || r.rank < 2 || r.rank > 5 || r.b) continue; const p = r.p, off = r.w / 2 + r.ww + 1.3, len = r.s[r.s.length - 1]; if (len < 12) continue;
      for (const sg of [-1, 1]) for (let i = 0; i + 5 < p.length; i += 3) { const a = i / 3, b = a + 1, k = rnd(r.id % 9973, Math.floor(r.s[a] / 70), sg); if (k > 0.82) continue; put({ ax: p[i] + r.nx[a] * off * sg, az: p[i + 2] + r.nz[a] * off * sg, bx: p[i + 3] + r.nx[b] * off * sg, bz: p[i + 5] + r.nz[b] * off * sg, from: r.life[0], k: k < 0.46 ? 0 : 1, road: 1 }); }
      // farm lots behind the road: a side wall between neighbors, a back fence, and one use each
      const idn = r.idx; for (const sg of [-1, 1]) for (let s = 6, n = 0; s < len - 20; n++) {
        const f = Math.min(len - s, 55 + 75 * rnd(idn, n, sg)), at = (t) => { let i = 0; while (i < r.s.length - 2 && r.s[i + 1] < t) i++; const u = (t - r.s[i]) / (r.s[i + 1] - r.s[i] || 1); return [p[i * 3] + (p[i * 3 + 3] - p[i * 3]) * u, p[i * 3 + 2] + (p[i * 3 + 5] - p[i * 3 + 2]) * u, r.nx[i] * sg, r.nz[i] * sg]; }, A = at(s), B = at(s + f), M = at(s + f / 2); s += f; if (f < 25) continue;
        let d = 90 + 110 * rnd(idn, n, sg + 3); const free = (P, q) => { const x = P[0] + P[2] * q, z = P[1] + P[3] * q; return W.inBounds(x, z, 5) && !W.isWater(x, z) && !W.roadsys.at(x, z, 1880, undefined, 5); }; for (let q = off + 6; q < d; q += 8) if (!free(A, q) || !free(B, q) || !free(M, q)) { d = q - 6; break; } if (d < off + 24) continue;
        const pt = (P, q) => [P[0] + P[2] * q, P[1] + P[3] * q], a0 = pt(A, off), b0 = pt(B, off), a1 = pt(A, d), b1 = pt(B, d), mid = pt(M, d * 0.55), h = rnd(idn, n, sg + 7), k = h < 0.34 ? 'pasture' : h < 0.56 ? 'hay' : h < 0.68 ? 'mown' : h < 0.80 ? 'orchard' : h < 0.90 ? 'plowed' : 'garden', w = rnd(idn, n, 5), J = 0.94 + 0.12 * w, C = { pasture: [118, 124, 104], hay: [160, 142, 100], mown: [128, 142, 104], orchard: [112, 134, 96], plowed: [120, 116, 108], garden: [104, 142, 92] }[k];
        const o = { q: [...a0, ...b0, ...b1, ...a1], k, tint: `rgb(${C.map((c) => Math.round(c * J)).join()})`, from: r.life[0], to: this.until(mid[0], mid[1], 24) }; if (o.to <= 1850) continue; this.parcels.push(o);
        if (k === 'plowed' || k === 'garden') { o.rows = []; for (let u = 3; u < f - 2; u += 5) { const t = u / f, z = (P, Q) => [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]; o.rows.push([...z(a0, b0), ...z(a1, b1)]); } }
        if (k === 'orchard') for (let u = 6; u < f - 4; u += 8.5) for (let q = off + 7; q < d - 5; q += 8.5) { const t = u / f, x = A[0] + (B[0] - A[0]) * t + (A[2] + (B[2] - A[2]) * t) * q + rnd(u, q, idn) - 0.5, z = A[1] + (B[1] - A[1]) * t + (A[3] + (B[3] - A[3]) * t) * q + rnd(q, u, idn) - 0.5; if (rnd(u, q, n) < 0.1) continue; const to = this.until(x, z, 6), key = Math.floor(x / TILE) + '_' + Math.floor(z / TILE); if (to <= 1850) continue; let l = this.fruit.get(key); if (!l) this.fruit.set(key, l = []); l.push({ x, z, h: 4 + 1.6 * rnd(u, q, 9), from: 0, to: Math.min(to, o.to + 4), c: 'm' }); }
        const wall = (P, Q, kind) => { const l = Math.hypot(Q[0] - P[0], Q[1] - P[1]), m = Math.max(1, Math.round(l / 9)); for (let i = 0; i < m; i++) put({ ax: P[0] + (Q[0] - P[0]) * i / m, az: P[1] + (Q[1] - P[1]) * i / m, bx: P[0] + (Q[0] - P[0]) * (i + 1) / m, bz: P[1] + (Q[1] - P[1]) * (i + 1) / m, from: r.life[0], k: kind }); };
        wall(a0, a1, w < 0.65 ? 0 : 1); if (rnd(idn, n, 11) < 0.75) wall(a1, b1, w < 0.5 ? 0 : 1);
      }
    }
    this.yards();
    for (const [key, l] of L) { const t = []; for (const o of l) { const h = rnd(o.ax, o.az, 4); if (h > (o.road ? 0.09 : 0.24)) continue; const x = (o.ax + o.bx) / 2 + rnd(o.ax, 1) * 2 - 1, z = (o.az + o.bz) / 2 + rnd(o.az, 2) * 2 - 1, to = this.until(x, z, 7); if (to <= 1850 || W.isWater(x, z) || W.roadsys.at(x, z, 1880, undefined, 2) || W.owned(x, z, 'trees')) continue; t.push({ x, z, h: 7 + 9 * rnd(o.ax, 3), from: 0, to, c: 'm' }); } t.push(...(this.fruit.get(key) || [])); this.fruit.delete(key); W.trees.add(key, t, (x, z) => W.terrain.height(x, z)); }
    for (const [key, t] of this.fruit) W.trees.add(key, t, (x, z) => W.terrain.height(x, z)); this.fruit.clear();
  }
  // Trees in back yards and on the open ground behind houses, where the map has none. Imagined filler ("m"), none in parks,
  // lots or rail yards, and each goes when something is built on its spot.
  yards() {
    const W = this.w, near = new Set(), work = new Set(), B = new Map(), HOME = new Set(['house', 'twofam', 'triple', 'row']);
    for (const l of W.colliders.values()) for (const o of l) { if (o.k === 'wall' || !o.bb) continue; const i = Math.floor((o.bb[0] + o.bb[2]) / 64), j = Math.floor((o.bb[1] + o.bb[3]) / 64), home = HOME.has(o.k); if (home) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.add((i + a) * 100003 + j + b); else if (o.k === 'shop' || o.k === 'industrial') work.add(i * 100003 + j); }
    for (const a of W.land || []) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); } const o = { p: a.p, bb: [x0, z0, x1, z1] }; for (let i = Math.floor(x0 / 128); i <= Math.floor(x1 / 128); i++) for (let j = Math.floor(z0 / 128); j <= Math.floor(z1 / 128); j++) { const k = i * 100003 + j; let l = B.get(k); if (!l) B.set(k, l = []); l.push(o); } }
    for (const c of near) { if (work.has(c)) continue; const j = ((c % 100003) + 150004) % 100003 - 50001, i = Math.round((c - j) / 100003); for (let n = 0; n < 3; n++) {
      if (rnd(i, j, n) > 0.45) continue; const x = (i + rnd(i, n, j)) * 32, z = (j + rnd(j, n, i + 3)) * 32; if (!W.inBounds(x, z, 10) || W.isWater(x, z) || W.owned(x, z, 'trees') || W.roadsys.at(x, z, 2025, undefined, 3.5) || W.roadsys.at(x, z, 1925, undefined, 3.5)) continue;
      const l = B.get(Math.floor(x / 128) * 100003 + Math.floor(z / 128)); if (l && l.some((o) => x > o.bb[0] && x < o.bb[2] && z > o.bb[1] && z < o.bb[3] && inRing(o.p, x, z))) continue;
      const g = W.grid.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32)); let stop = 9999, start = 1888 + Math.floor(rnd(x, z) * 34); if (g) for (const o of g) if (x > o.bb[0] - 4 && x < o.bb[2] + 4 && z > o.bb[1] - 4 && z < o.bb[3] + 4) { if (o.to < 9999) start = Math.max(start, o.to + 4); else stop = Math.min(stop, o.from); } if (stop <= start) continue;
      const key = Math.floor(x / TILE) + '_' + Math.floor(z / TILE), h = rnd(z, x); let t = this.fruit.get(key); if (!t) this.fruit.set(key, t = []); t.push({ x, z, h: h < 0.35 ? 3.5 + 6 * h : 6 + 8 * h, k: h > 0.9 ? 'conifer' : undefined, from: start, to: stop, c: 'm' });
    } }
  }
  tile(key) {
    const W = this.w, l = this.lines.get(key), g = new Geo(8192), Y = (x, z) => W.terrain.heightIn(W.terrain.gradedOld, x, z), A = { from: 0, to: 0, cx: 0, cz: 0, seed: 1, conf: 2, by: 100, floors: 1, fh: 3, L: 9, top: 0, mat: 27, sty: 0, door: 255, nb: 0 }, wy = W.waterY; const solid = [];
    for (const o of l) {
      const L = Math.hypot(o.bx - o.ax, o.bz - o.az); if (L < 0.4) continue; const tx = (o.bx - o.ax) / L, tz = (o.bz - o.az) / L, n = Math.max(1, Math.round(L / 2.3)), u = L / n;
      for (let i = 0; i < n; i++) {
        const x = o.ax + tx * u * i, z = o.az + tz * u * i, mx = x + tx * u / 2, mz = z + tz * u / 2; if (rnd(Math.round(mx), Math.round(mz), 7) > 0.93 || W.owned(mx, mz, 'walls')) continue; if (W.roadsys.at(mx, mz, 1880, undefined, 1.6)) continue; const to = this.until(mx, mz, 9); if (to <= Math.max(o.from, 1850)) continue; const y0 = Y(x, z), y1 = Y(x + tx * u, z + tz * u); if (Math.min(y0, y1) < wy + 0.35) continue;
        A.from = o.from; A.to = to; A.seed = Math.floor(rnd(mx, mz) * 65535); const F = { x, z, y: 0, tx, tz, nx: -tz, nz: tx }, P = (a, y, d) => [x + tx * a - tz * d, y, z + tz * a + tx * d];
        if (o.k === 0) { A.mat = M.wall; const h0 = 0.72 + 0.3 * rnd(Math.round(x * 2), Math.round(z * 2)), h1 = 0.72 + 0.3 * rnd(Math.round((x + tx * u) * 2), Math.round((z + tz * u) * 2)), w = 0.34, v = 0.22, uv = [o.ax + i * u, 0, o.ax + (i + 1) * u, 0, o.ax + (i + 1) * u, h1, o.ax + i * u, h0], q = 0.04;
          g.quad(P(0, y0 - 0.3, w), P(u, y1 - 0.3, w), P(u, y1 + h1, v), P(0, y0 + h0, v), A, uv); g.quad(P(u, y1 - 0.3, -w), P(0, y0 - 0.3, -w), P(0, y0 + h0, -v), P(u, y1 + h1, -v), A, [uv[2], 0, uv[0], 0, uv[0], h0, uv[2], h1]); g.quad(P(0, y0 + h0, v), P(u, y1 + h1, v), P(u, y1 + h1 + q, -v), P(0, y0 + h0 + q, -v), A, [uv[0], 0, uv[2], 0, uv[2], 0.44, uv[0], 0.44]); if (i === 0 || i === n - 1 || rnd(mx, 5) > 0.8) { g.quad(P(0, y0 - 0.3, -w), P(0, y0 - 0.3, w), P(0, y0 + h0, v), P(0, y0 + h0, -v), A); g.quad(P(u, y1 - 0.3, w), P(u, y1 - 0.3, -w), P(u, y1 + h1, -v), P(u, y1 + h1, v), A); }
        } else { A.mat = M.rails; g.box({ ...F, y: y0 }, -0.06, 0.06, -0.2, 1.18, -0.06, 0.06, A, 'b'); for (let k = 0; k < 3; k++) { const h = 0.32 + k * 0.33 + rnd(mx, k) * 0.05, d = k & 1 ? 0.03 : -0.03; g.quad(P(0, y0 + h, d + 0.035), P(u, y1 + h, d + 0.035), P(u, y1 + h + 0.1, d + 0.02), P(0, y0 + h + 0.1, d + 0.02), A); g.quad(P(u, y1 + h, d - 0.035), P(0, y0 + h, d - 0.035), P(0, y0 + h + 0.1, d - 0.02), P(u, y1 + h + 0.1, d - 0.02), A); g.quad(P(0, y0 + h + 0.1, d + 0.02), P(u, y1 + h + 0.1, d + 0.02), P(u, y1 + h + 0.1, d - 0.02), P(0, y0 + h + 0.1, d - 0.02), A); } }
        solid.push({ q: [...P(0, 0, 0.3), ...P(u, 0, 0.3), ...P(u, 0, -0.3), ...P(0, 0, -0.3)].filter((_, k) => k % 3 !== 1), from: o.from, to, y0: Math.min(y0, y1) - 1, y1: Math.max(y0, y1) + 0.8, k: 'wall' });
      }
    }
    if (!g.n) return null; const m = new THREE.Mesh(W.buildings.geometry(g.pack()), W.buildings.nearMat); m.customDepthMaterial = W.buildings.nearDepth; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'fields ' + key; m.userData.solid = solid; return m;
  }
  update(x, z, year, R = 620) {
    this.group.visible = year < 1906; if (!this.group.visible) return; if (!this.lines) return;
    const d = (k) => { const [i, j] = k.split('_').map(Number); return Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE)); };
    for (const [k, m] of this.tiles) if (d(k) > R + 400) { if (m) { this.group.remove(m); m.geometry.dispose(); } this.w.setColliders('f' + k, []); this.tiles.delete(k); }
    for (const k of this.lines.keys()) if (!this.tiles.has(k) && d(k) < R) { const m = this.tile(k); this.tiles.set(k, m); if (m) { this.group.add(m); this.w.setColliders('f' + k, m.userData.solid); } return; }
  }
}
