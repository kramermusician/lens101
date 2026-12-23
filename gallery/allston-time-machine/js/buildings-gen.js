// Turns one building record (outline, height, roof, kind) into walls, roof, porches, steps and
// trim. Pure math with no three.js, so it runs in a worker. Codes must match js/facades.js.
import { FROM, TO, walkWidth, FOOTY, minusLife } from './config.js';

export const M = { clap: 0, shingle: 1, brick: 2, stone: 3, stucco: 4, vinyl: 5, concrete: 6, glass: 7, metal: 8, base: 10, trim: 11, roof: 12, flat: 13, rail: 14, deck: 15, ceiling: 16, chimney: 17, sign: 19, awning: 20, boards: 21, walk: 22, iron: 23, lattice: 25, drive: 26, wall: 27, rails: 28 };
const S = { none: 0, home: 1, side: 2, apt: 3, works: 4, lancet: 5, school: 6, ribbon: 7, curtain: 8, garage: 9, barn: 10, shop: 11, attic: 12, cellar: 13, porch: 14 };
const FINISH = { wood: 0, shingle: 1, brick: 2, stone: 3, stucco: 4, vinyl: 5, concrete: 6, glass: 7, metal: 8 };
const SPACING = { 1: 2.35, 2: 3.2, 3: 3.5, 4: 4.4, 5: 3.6, 6: 5.2, 7: 3, 8: 1.5, 9: 3.4, 10: 3.2, 11: 2.4, 12: 2.4, 13: 2.6, 14: 2.35 };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hash = (n) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function rngOf(id) { let s = (hash(id) * 4294967296) >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

// growable vertex store with the attributes the facade material reads
export class Geo {
  constructor(cap = 4096) { this.n = 0; this.ni = 0; this.alloc(cap); this.I = new Uint32Array(cap * 2); }
  alloc(cap) {
    const o = this.P ? this : null; const P = new Float32Array(cap * 3), N = new Int8Array(cap * 4), T = new Float32Array(cap * 2), L = new Uint16Array(cap * 2), A = new Uint16Array(cap * 4), C = new Uint8Array(cap * 4), X = new Uint8Array(cap * 4), K = new Uint8Array(cap * 2);
    if (o) { P.set(o.P); N.set(o.N); T.set(o.T); L.set(o.L); A.set(o.A); C.set(o.C); X.set(o.X); K.set(o.K); }
    Object.assign(this, { P, N, T, L, A, C, X, K, cap });
  }
  v(x, y, z, nx, ny, nz, u, w, q) {
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    const i = this.n++, a = i * 2, b = i * 3, c = i * 4;
    this.P[b] = x; this.P[b + 1] = y; this.P[b + 2] = z;
    this.N[c] = nx * 127; this.N[c + 1] = ny * 127; this.N[c + 2] = nz * 127;
    this.T[a] = u; this.T[a + 1] = w; this.L[a] = q.from; this.L[a + 1] = q.to; this.K[a] = q.cx; this.K[a + 1] = q.cz;
    this.A[c] = Math.min(65535, q.L * 100); this.A[c + 1] = clamp(q.top * 100, 0, 65535); this.A[c + 2] = clamp(q.fh * 1000, 0, 65535); this.A[c + 3] = q.seed;
    this.C[c] = q.mat; this.C[c + 1] = q.sty; this.C[c + 2] = q.door; this.C[c + 3] = q.nb;
    this.X[c] = q.floors; this.X[c + 1] = q.conf; this.X[c + 2] = q.by; this.X[c + 3] = 0;
    return i;
  }
  idx(a, b, c) { if (this.ni + 3 > this.I.length) { const I = new Uint32Array(this.I.length * 2); I.set(this.I); this.I = I; } this.I[this.ni++] = a; this.I[this.ni++] = b; this.I[this.ni++] = c; }
  // counter-clockwise from outside
  quad(a, b, c, d, q, uv) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    if (Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 1e-5) { vx = c[0] - a[0]; vy = c[1] - a[1]; vz = c[2] - a[2]; }
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    if (!uv) { const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz); uv = [0, 0, w, 0, w, h, 0, h]; }
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, uv[0], uv[1], q); this.v(b[0], b[1], b[2], nx, ny, nz, uv[2], uv[3], q); this.v(c[0], c[1], c[2], nx, ny, nz, uv[4], uv[5], q); this.v(d[0], d[1], d[2], nx, ny, nz, uv[6], uv[7], q);
    this.idx(i, i + 1, i + 2); this.idx(i, i + 2, i + 3);
  }
  tri(a, b, c, q, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, uv[0], uv[1], q); this.v(b[0], b[1], b[2], nx, ny, nz, uv[2], uv[3], q); this.v(c[0], c[1], c[2], nx, ny, nz, uv[4], uv[5], q); this.idx(i, i + 1, i + 2);
  }
  // box in a wall frame: u right, v up, d out. skip: letters of faces to leave out (l r t b f k)
  box(F, u0, u1, v0, v1, d0, d1, q, skip = 'k') {
    const p = (u, v, d) => [F.x + F.tx * u + F.nx * d, F.y + v, F.z + F.tz * u + F.nz * d];
    const a = p(u0, v0, d1), b = p(u1, v0, d1), c = p(u1, v1, d1), d = p(u0, v1, d1), e = p(u0, v0, d0), f = p(u1, v0, d0), g = p(u1, v1, d0), h = p(u0, v1, d0);
    const w = u1 - u0, t = v1 - v0, k = d1 - d0;
    if (!skip.includes('f')) this.quad(a, b, c, d, q, [u0, 0, u1, 0, u1, t, u0, t]);
    if (!skip.includes('r')) this.quad(b, f, g, c, q, [0, 0, k, 0, k, t, 0, t]);
    if (!skip.includes('l')) this.quad(e, a, d, h, q, [0, 0, k, 0, k, t, 0, t]);
    if (!skip.includes('t')) this.quad(d, c, g, h, q, [u0, 0, u1, 0, u1, k, u0, k]);
    if (!skip.includes('b')) this.quad(e, f, b, a, q, [u0, 0, u1, 0, u1, k, u0, k]);
    if (!skip.includes('k')) this.quad(f, e, h, g, q, [0, 0, w, 0, w, t, 0, t]);
  }
  pack() { const n = this.n; return { P: this.P.slice(0, n * 3), N: this.N.slice(0, n * 4), T: this.T.slice(0, n * 2), L: this.L.slice(0, n * 2), A: this.A.slice(0, n * 4), C: this.C.slice(0, n * 4), X: this.X.slice(0, n * 4), K: this.K.slice(0, n * 2), I: this.I.slice(0, this.ni) }; }
}

export function clean(p) {
  let q = [];
  for (let i = 0; i < p.length; i += 2) { const l = q.length; if (!l || Math.hypot(q[l - 1][0] - p[i], q[l - 1][1] - p[i + 1]) > 0.12) q.push([p[i], p[i + 1]]); }
  if (q.length > 1 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < 0.12) q.pop();
  for (let pass = 0; pass < 2; pass++) q = q.filter((b, i) => { if (q.length < 4) return true; const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1e-6; return Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l > 0.11 || (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0; });
  if (area(q) > 0) q.reverse();
  return q;
}
function area(q) { let a = 0; for (let i = 0, j = q.length - 1; i < q.length; j = i++) a += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return a / 2; }
export function inside(q, x, z) { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function ears(q) { // triangle indices, for outlines with negative area
  const n = q.length, id = [...Array(n).keys()], out = []; let guard = 0;
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (id.length > 3 && guard++ < 4000) {
    let ok = false;
    for (let i = 0; i < id.length; i++) {
      const a = q[id[(i + id.length - 1) % id.length]], b = q[id[i]], c = q[id[(i + 1) % id.length]];
      if (cr(a, b, c) >= -1e-9) continue;
      let hit = false; for (const k of id) { const p = q[k]; if (p === a || p === b || p === c) continue; if (cr(a, b, p) <= 0 && cr(b, c, p) <= 0 && cr(c, a, p) <= 0) { hit = true; break; } }
      if (hit) continue;
      out.push(id[(i + id.length - 1) % id.length], id[i], id[(i + 1) % id.length]); id.splice(i, 1); ok = true; break;
    }
    if (!ok) { id.splice(0, 1); }
  }
  if (id.length === 3) out.push(...id);
  return out;
}
function offset(q, d) { // push the outline outward by d
  const n = q.length; return q.map((p, i) => {
    const a = q[(i + n - 1) % n], b = q[(i + 1) % n]; let ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1]; const lu = Math.hypot(ux, uz) || 1, lv = Math.hypot(vx, vz) || 1; ux /= lu; uz /= lu; vx /= lv; vz /= lv;
    let mx = -uz - vz, mz = ux + vx; const l = Math.hypot(mx, mz); if (l < 0.2) return [p[0] - uz * d, p[1] + ux * d]; mx /= l; mz /= l; const k = d / Math.max(0.45, mx * -uz + mz * ux); return [p[0] + mx * k, p[1] + mz * k];
  });
}

// Split an outline into a main rectangle and up to three wings, in its own axes.
function wings(q) {
  let best = null;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1) continue; const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const p of q) { const u = p[0] * ux + p[1] * uz, v = -p[0] * uz + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const s = (u1 - u0) * (v1 - v0) - l * 0.3; if (!best || s < best.s) best = { s, ux, uz, u0, u1, v0, v1 };
  }
  if (!best) return null;
  const { ux, uz } = best, loc = q.map((p) => [p[0] * ux + p[1] * uz, -p[0] * uz + p[1] * ux]);
  const lines = (k) => { const v = loc.map((p) => p[k]).sort((a, b) => a - b), o = []; for (const x of v) if (!o.length || x - o[o.length - 1] > 0.55) o.push(x); o[o.length - 1] = v[v.length - 1]; while (o.length > 16) { let m = 1; for (let i = 1; i < o.length - 1; i++) if (o[i + 1] - o[i - 1] < o[m + 1] - o[m - 1]) m = i; o.splice(m, 1); } return o; };
  const U = lines(0), V = lines(1), nu = U.length - 1, nv = V.length - 1; if (nu < 1 || nv < 1) return null;
  const cell = []; let total = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { let c = 0; for (const a of [0.2, 0.5, 0.8]) for (const b of [0.2, 0.5, 0.8]) c += inside(loc, U[i] + (U[i + 1] - U[i]) * a, V[j] + (V[j + 1] - V[j]) * b) ? 1 : 0; const A = (U[i + 1] - U[i]) * (V[j + 1] - V[j]); cell.push({ A, f: c / 9 }); total += A * c / 9; }
  const rects = [], used = new Uint8Array(nu * nv);
  for (let k = 0; k < 4; k++) {
    const pre = new Float64Array((nu + 1) * (nv + 1));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const c = cell[j * nu + i], s = used[j * nu + i] ? -c.A * 0.6 : c.A * (c.f * 2.4 - 1.4); pre[(j + 1) * (nu + 1) + i + 1] = s + pre[j * (nu + 1) + i + 1] + pre[(j + 1) * (nu + 1) + i] - pre[j * (nu + 1) + i]; }
    let b = null; const at = (i, j) => pre[j * (nu + 1) + i];
    for (let i = 0; i < nu; i++) for (let i2 = i + 1; i2 <= nu; i2++) for (let j = 0; j < nv; j++) for (let j2 = j + 1; j2 <= nv; j2++) { if (Math.min(U[i2] - U[i], V[j2] - V[j]) < 1.4) continue; const s = at(i2, j2) - at(i, j2) - at(i2, j) + at(i, j); if (!b || s > b.s) b = { s, i, i2, j, j2 }; }
    if (!b || b.s < Math.max(5, total * 0.05)) break;
    for (let j = b.j; j < b.j2; j++) for (let i = b.i; i < b.i2; i++) used[j * nu + i] = 1;
    rects.push({ u0: U[b.i], u1: U[b.i2], v0: V[b.j], v1: V[b.j2] });
  }
  if (!rects.length) return null;
  const m = rects[0];
  return { ux, uz, rects, fill: (m.u1 - m.u0) * (m.v1 - m.v0) / Math.max(total, 1), total };
}

export class Builder {
  constructor(env) { this.env = env; }   // {ground(x,z), nearRoad(x,z,name)}

  // Work out everything both versions share. Returns null when the outline is unusable.
  plan(b, near) {
    let q = clean(b.p); if (q.length < 3 || Math.abs(area(q)) < 4) return null;
    const R = rngOf(b.id | 0), env = this.env, k = b.k || 'house';
    const small = k === 'garage' || k === 'barn', home = k === 'house' || k === 'twofam' || k === 'triple';
    let cx = 0, cz = 0; for (const p of q) { cx += p[0]; cz += p[1]; } cx /= q.length; cz /= q.length;
    // which wall faces the street
    const name = b.a ? b.a.toLowerCase().replace(/^\S+\s+/, '').split(' ').slice(0, -1).join(' ') : '';
    const n = q.length; let fi = 0, fs = 1e9, set = 99, side = -1;
    for (let i = 0; i < n; i++) {
      const a = q[i], c = q[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 1.6 && n > 4) continue;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l, rd = env.nearRoad(mx + nx, mz + nz, name);
      let s = 60 - Math.min(l, 9) * 0.6; let st = 99;
      if (rd) { const dx = rd.x - mx, dz = rd.z - mz, d = Math.hypot(dx, dz) || 1, dot = (dx * nx + dz * nz) / d; s = d + (1 - dot) * 16 - Math.min(l, 9) * 0.7 - (rd.named ? 7 : 0); st = (dx * nx + dz * nz) - rd.hw; }
      if (s < fs) { fs = s; fi = i; set = st; }
    }
    const base = q.slice(); // data outline, before bays
    let F = this.frame(q, fi);
    let gMin = 1e9, gMax = -1e9; for (const p of q) { const g = env.ground(p[0], p[1]); gMin = Math.min(gMin, g); gMax = Math.max(gMax, g); }
    const gF = Math.max(env.ground(F.x + F.tx * F.L * 0.5 + F.nx * 1.2, F.z + F.tz * F.L * 0.5 + F.nz * 1.2), gMin);
    const by = b.from || 1900, floors = small ? 1 : Math.max(1, Math.round(b.l || b.h / 3.1));
    const raise = small ? 0.05 : k === 'shop' ? 0.12 : k === 'industrial' || k === 'office' ? 0.15 : k === 'church' || k === 'civic' || k === 'school' ? 0.7 : by > 1965 ? 0.35 : 0.5 + R() * 0.35;
    const fy = Math.max(gF + raise, gMax - (small ? 0.3 : 1.0));
    const H = small ? clamp(b.h, 2.2, 4.2) : Math.max(b.h - raise * 0.5, floors * (home ? 2.6 : 2.8));
    const fh = k === 'church' ? H : H / floors;
    const o = { b, q, base, k, R, by, floors, fy, H, fh, gMin, gF, set, home, small, cx, cz, F, fi, area: Math.abs(area(q)), seed: (hash((b.id | 0) + 77) * 65535) | 0, porch: null, bay: null };
    // bays and porch on the street side
    const L = F.L, wood = b.e === 'wood' || b.e === 'shingle' || b.e === 'vinyl' || b.e === 'stucco';
    if (home && set > 1.6 && L > 3.2) {
      const depth = clamp(set - 0.5, 0, k === 'triple' ? 2.1 : 2.0), flip = R() < 0.5;
      const old = by < 1945;
      const wantBay = L >= 6.4 && set > 1.5 && old && (k === 'triple' ? R() < 0.92 : R() < 0.55);
      const wantPorch = depth >= 1.15 && old && (k === 'triple' ? true : R() < 0.8);
      const bw = wantBay ? clamp(L * 0.42, 2.7, 3.4) : 0;
      if (wantBay) { const u0 = flip ? L - bw - 0.45 : 0.45; o.bay = { u0, u1: u0 + bw, d: 0.75, floors }; }
      if (wantPorch) { const a = wantBay ? (flip ? 0.05 : 0.45 + bw + 0.12) : 0.05, c = wantBay ? (flip ? L - bw - 0.57 : L - 0.05) : L - 0.05; o.porch = { u0: a, u1: c, d: depth, levels: k === 'triple' ? floors : k === 'twofam' && R() < 0.4 ? 2 : 1 }; }
    } else if (k === 'row' && L > 4.6 && set > 1 && by < 1930) { const bw = Math.min(3.2, L * 0.55), flip = R() < 0.5, u0 = flip ? L - bw - 0.3 : 0.3; o.bay = { u0, u1: u0 + bw, d: 0.7, floors }; }
    else if (k === 'apt' && L > 11 && set > 1.4 && by < 1935 && by > 1885) o.bays = { d: 0.8 };
    // insert the bays into the outline, so walls, cornice and foundation follow them
    const at = (u, d) => [F.x + F.tx * u + F.nx * d, F.z + F.tz * u + F.nz * d], ins = [];
    if (o.bay) { const { u0, u1, d } = o.bay; ins.push(at(u0, 0), at(u0 + d * 0.8, d), at(u1 - d * 0.8, d), at(u1, 0)); }
    if (o.bays) { const nb = Math.max(2, Math.round(L / 7)), w = L / nb; for (let i = 0; i < nb; i++) { const c = (i + 0.5) * w, h = Math.min(1.75, w * 0.3); if (nb % 2 && i === (nb >> 1)) continue; ins.push(at(c - h, 0), at(c - h + 0.6, 0.8), at(c + h - 0.6, 0.8), at(c + h, 0)); } }
    if (ins.length) q.splice(fi + 1, 0, ...ins);
    o.frontN = [F.nx, F.nz]; o.isFront = (i) => i >= fi && i <= fi + ins.length;
    o.doorU = o.porch ? (o.bay ? (o.bay.u0 < L / 2 ? L - 1.15 : 1.15) : (R() < 0.5 ? 1.2 : L - 1.2)) : o.bay ? (o.bay.u0 < L / 2 ? L - 1.1 : 1.1) : L * (R() < 0.6 ? 0.5 : 0.25);
    o.roof = (b.r || 'flat'); o.W = o.roof === 'flat' ? null : wings(base);
    if (o.roof !== 'flat' && (!o.W || o.W.fill < 0.42)) o.roof = 'flat';
    return o;
  }
  frame(q, i) { const a = q[i], b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3, tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L; return { x: a[0], z: a[1], y: 0, tx, tz, nx: -tz, nz: tx, L }; }

  attrs(o, life, cxz) {
    const b = o.b; return { from: life[0], to: life[1], cx: cxz[0], cz: cxz[1], seed: o.seed, conf: b.c === 'd' ? 0 : b.c === 'm' ? 2 : 1, by: clamp(o.by - 1700, 0, 255), floors: Math.min(o.floors, 255), fh: o.fh, L: 1, top: 0, mat: 0, sty: 0, door: 255, nb: 0 };
  }

  build(o, g, life, cxz, full, extra) {
    const { b, q, k, F, fy, H, fh, R } = o, A = this.attrs(o, life, cxz), n = q.length, Q = (m) => Object.assign(A, m);
    const fin = k === 'barn' ? M.boards : FINISH[b.e] ?? 0, modern = o.by > 1960;
    const front = k === 'shop' ? S.shop : k === 'industrial' ? S.works : k === 'church' ? S.lancet : k === 'school' ? S.school : k === 'office' ? (b.e === 'glass' ? S.curtain : S.ribbon) : k === 'civic' ? (modern ? S.ribbon : S.school) : k === 'garage' ? S.garage : k === 'barn' ? S.barn : k === 'apt' && b.e !== 'wood' && b.e !== 'vinyl' && b.e !== 'shingle' ? (b.e === 'glass' ? S.curtain : S.apt) : S.home;
    const sideS = front === S.home ? S.side : front === S.shop ? S.side : front === S.garage ? S.none : front;
    const flat = o.roof === 'flat', masonry = fin >= 2 && fin <= 4 || fin === 6;
    const par = flat ? (masonry ? 0.75 : 0.35) : 0, top = H + par, y0 = o.gMin - 0.8 - fy;
    const stand = [];
    for (let i = 0; i < n; i++) {
      const f = this.frame(q, i); if (f.L < 0.05) continue; f.y = fy;
      const fr = o.isFront(i), st = fr ? front : sideS, sp = SPACING[st] || 3;
      let nb = st === S.none ? 0 : clamp(Math.round(f.L / sp), f.L > 0.85 ? 1 : 0, 250), door = 255, sty = st;
      if (st === S.shop && f.L < 2.4) sty = S.home;
      if (fr && st !== S.garage && st !== S.barn && st !== S.shop) { // the wall piece with the front door
        const u = (F.x + F.tx * o.doorU - f.x) * f.tx + (F.z + F.tz * o.doorU - f.z) * f.tz, off = Math.abs((F.x + F.tx * o.doorU - f.x) * f.nx + (F.z + F.tz * o.doorU - f.z) * f.nz);
        if (u > 0 && u < f.L && off < 0.1 && nb > 0) { door = clamp(Math.floor(u / (f.L / nb)), 0, nb - 1); o.doorAt = { u: (door + 0.5) * f.L / nb, f }; if (k === 'triple') sty = S.porch; }
      }
      Q({ mat: fin, sty, door, nb, L: f.L, top, fh });
      const p = (u, v) => [f.x + f.tx * u, fy + v, f.z + f.tz * u];
      if (!full) { g.quad(p(0, y0), p(f.L, y0), p(f.L, top), p(0, top), A, [0, y0, f.L, y0, f.L, top, 0, top]); continue; } // the shader paints the part below zero as foundation
      g.quad(p(0, 0), p(f.L, 0), p(f.L, top), p(0, top), A, [0, 0, f.L, 0, f.L, top, 0, top]);
      Q({ mat: masonry && k !== 'row' && k !== 'apt' ? fin : M.base, sty: full && o.home ? S.cellar : 0, nb: clamp(Math.round(f.L / 2.6), 0, 250), door: 255, top: 0 });
      g.quad(p(0, y0), p(f.L, y0), p(f.L, 0), p(0, 0), A, [0, y0, f.L, y0, f.L, 0, 0, 0]);
      if (full && (o.home || k === 'apt' && !masonry) && f.L > 1.2) { // corner boards and the skirt board
        Q({ mat: M.trim, sty: 0, nb: 0, L: 1, top: 0 });
        if (!masonry) { g.box(f, 0, 0.11, 0, H, 0, 0.03, A, 'ktb'); g.box(f, f.L - 0.11, f.L, 0, H, 0, 0.03, A, 'ktb'); }
        g.box(f, 0, f.L, -0.12, 0.1, 0, 0.045, A, 'klr');
      }
    }
    if (flat) this.flatRoof(o, g, A, Q, H, par, masonry, full); else this.pitched(o, g, A, Q, H, fin, full, masonry);
    if (k === 'church') this.tower(o, g, A, Q, fin, full);
    if (full) {
      if (o.porch) this.porch(o, g, A, Q, extra);
      else if (!o.small && k !== 'shop' && o.doorAt) this.stoop(o, g, A, Q, extra);
      if (k === 'shop') this.shopTrim(o, g, A, Q, extra);
      if ((k === 'triple' || k === 'apt' && !modern && o.floors > 2 && o.area < 420) && extra.free) this.backPorch(o, g, A, Q, extra);
      this.walk(o, g, A, Q); if (o.home || k === 'apt' || k === 'row') this.garden(o, g, A, Q, extra);
    } else if (o.porch) { // far version: decks and one roof
      const P = o.porch, f = { ...F, y: fy }; for (let l = 0; l <= P.levels; l++) { Q({ mat: M.trim, sty: 0, nb: 0, L: 1, top: 0 }); g.box(f, P.u0, P.u1, l * fh - 0.2, l * fh + (l && l < P.levels ? 0.8 : 0), 0, P.d, A, 'k'); }
    }
    if (o.by < 1950 && !o.small && k !== 'church' && k !== 'office') this.chimneys(o, g, A, Q, flat ? H : null, full);
  }

  flatRoof(o, g, A, Q, H, par, masonry, full) {
    const { q, fy, k } = o, n = q.length, T = o.ears || (o.ears = ears(q)), y = fy + H;
    Q({ mat: M.flat, sty: 0, nb: 0, L: 1, top: 0, door: 255 });
    const inn = offset(q, -0.25), fancy = o.by < 1945 && !o.small && k !== 'industrial', out = fancy ? (masonry ? 0.32 : 0.5) : 0.05, dp = fancy ? (masonry ? 0.4 : 0.55) : 0.12, oq = offset(q, out), o1 = offset(q, 0.05), t = y + par;
    const s = g.n; for (const p of full ? q : oq) g.v(p[0], full ? y : t, p[1], 0, 1, 0, p[0], p[1], A); for (let i = 0; i < T.length; i += 3) g.idx(s + T[i], s + T[i + 1], s + T[i + 2]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, P = (a, h) => [a[0], h, a[1]];
      if (full) { Q({ mat: M.flat }); g.quad(P(oq[i], t), P(oq[j], t), P(inn[j], t), P(inn[i], t), A); } Q({ mat: masonry && !fancy ? M.concrete : M.trim });
      g.quad(P(oq[i], t - (fancy ? 0.2 : dp)), P(oq[j], t - (fancy ? 0.2 : dp)), P(oq[j], t), P(oq[i], t), A);
      if (fancy) {
        g.quad(P(o1[i], t - 0.26), P(o1[j], t - 0.26), P(oq[j], t - 0.2), P(oq[i], t - 0.2), A);
        if (full) g.quad(P(o1[i], t - dp - 0.25), P(o1[j], t - dp - 0.25), P(o1[j], t - 0.26), P(o1[i], t - 0.26), A);
      }
      if (!full) continue; Q({ mat: M.flat }); g.quad(P(inn[j], y), P(inn[i], y), P(inn[i], t), P(inn[j], t), A); Q({ mat: masonry && !fancy ? M.concrete : M.trim });
      if (full && fancy && o.isFront(i)) { // brackets under the cornice
        const f = this.frame(q, i); f.y = t; const c = Math.floor(f.L / 0.75); for (let m = 0; m <= c && c > 0; m++) { const u = clamp(m * f.L / c, 0.08, f.L - 0.08); g.box(f, u - 0.06, u + 0.06, -dp - 0.05, -0.24, 0.05, out - 0.07, A, 'kt'); }
      }
    }
  }

  pitched(o, g, A, Q, H, fin, full, masonry) {
    const { fy, W, k, q, R } = o, y = fy + H, { ux, uz } = W, T = o.ears || (o.ears = ears(q));
    Q({ mat: M.roof, sty: 0, nb: 0, L: 1, top: 0, door: 255 });
    if (W.fill < 0.96 || o.q.length > o.base.length) { const s = g.n; for (const p of q) g.v(p[0], y - 0.02, p[1], 0, 1, 0, p[0], p[1], A); for (let i = 0; i < T.length; i += 3) g.idx(s + T[i], s + T[i + 1], s + T[i + 2]); }
    const P = (u, v, h) => [u * ux - v * uz, y + h, u * uz + v * ux];
    const tan = k === 'church' ? 1.25 : k === 'garage' ? 0.5 : o.by > 1950 ? 0.45 : k === 'house' ? 0.75 + 0.25 * hash(o.seed) : 0.62 + 0.15 * hash(o.seed);
    const m = W.rects[0], front = o.F; let mainR = 0;
    o.ridge = null;
    W.rects.forEach((r, ri) => {
      let { u0, u1, v0, v1 } = r, a = u1 - u0, c = v1 - v0, along = a > c * 1.12 ? 1 : c > a * 1.12 ? 0 : Math.abs(front.nx * ux + front.nz * uz) > 0.7 ? 1 : 0;
      if (ri) { // a wing runs into the main roof at right angles
        const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, du = mu < m.u0 ? -1 : mu > m.u1 ? 1 : 0, dv = mv < m.v0 ? -1 : mv > m.v1 ? 1 : 0;
        if (du) { along = 1; if (du < 0) u1 = m.u0 + (m.u1 - m.u0) * 0.5; else u0 = m.u0 + (m.u1 - m.u0) * 0.5; } else if (dv) { along = 0; if (dv < 0) v1 = m.v0 + (m.v1 - m.v0) * 0.5; else v0 = m.v0 + (m.v1 - m.v0) * 0.5; }
      }
      // local axes: s along the ridge, t across
      const S0 = along ? u0 : v0, S1 = along ? u1 : v1, T0 = along ? v0 : u0, T1 = along ? v1 : u1, tm = (T0 + T1) / 2, hw = (T1 - T0) / 2, X = (s1, t1, h) => (along ? P(s1, t1, h) : P(t1, s1, h));
      const fl = along ? 1 : -1;   // keeps faces pointing out
      const quad = (a1, b1, c1, d1, uv) => (fl > 0 ? g.quad(a1, b1, c1, d1, A, uv) : g.quad(b1, a1, d1, c1, A, uv && [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]));
      const type = ri && o.roof === 'mansard' ? 'mansard' : o.roof; const ov = o.small ? 0.18 : 0.36, rk = o.small ? 0.12 : 0.26, th = 0.17;
      let rise = Math.min(hw * tan, k === 'church' ? 11 : 5.2); if (ri) rise = Math.min(rise, mainR * 0.93); else mainR = rise;
      // one roof plane: from the eave (t = te, h = he) up to (t = tr, h = hr), with ridge ends s0r, s1r
      const plane = (sg, te, he, tr, hr, s0, s1, s0r, s1r, edge) => {
        Q({ mat: M.roof, sty: 0, nb: 0, L: 1, top: 0 });
        const e = (s1_, h) => X(s1_, tm + sg * te, h), p2 = (s1_, h) => X(s1_, tm + sg * tr, h), len = Math.hypot(te - tr, hr - he);
        const uv = [s0, 0, s1, 0, s1r, len, s0r, len];
        if (sg > 0) quad(e(s0, he), e(s1, he), p2(s1r, hr), p2(s0r, hr), uv); else quad(e(s1, he), e(s0, he), p2(s0r, hr), p2(s1r, hr), [s1, 0, s0, 0, s0r, len, s1r, len]);
        if (edge) { Q({ mat: M.trim }); if (sg > 0) { quad(e(s0, he - th), e(s1, he - th), e(s1, he), e(s0, he)); if (full) quad(X(s0, tm + sg * (hw - 0.05), he - th + 0.02), X(s1, tm + sg * (hw - 0.05), he - th + 0.02), e(s1, he - th), e(s0, he - th)); } else { quad(e(s1, he - th), e(s0, he - th), e(s0, he), e(s1, he)); if (full) quad(X(s1, tm + sg * (hw - 0.05), he - th + 0.02), X(s0, tm + sg * (hw - 0.05), he - th + 0.02), e(s0, he - th), e(s1, he - th)); } }
      };
      const gable = (s0_, dir, prof) => { const s1_ = s0_ + dir * 0.015; // prof: [t offset, height] from eave to ridge
        const w = 2 * hw, st = o.small || w < 3 || rise < 1.5 ? 0 : k === 'church' ? 0 : S.attic; Q({ mat: masonry && k !== 'church' && k !== 'apt' && k !== 'row' ? fin : fin, sty: st, nb: w > 7.5 && rise > 2.6 ? 2 : 1, L: w, top: rise, fh: 9, door: 255, floors: 1 });
        if (A.nb === 2) { A.nb = 4; A.sty = st; }
        const L1 = prof.map(([t, h]) => [X(s1_, tm - t, h), hw - t, h]), R1 = prof.map(([t, h]) => [X(s1_, tm + t, h), hw + t, h]).reverse();
        const f0 = (q) => [[q[0][0], q[0][1] - 0.3, q[0][2]], q[1], q[2] - 0.3], pts = [f0(L1[0]), ...L1, ...R1.slice(1), f0(R1[R1.length - 1])];
        for (let i = 1; i < pts.length - 1; i++) { const a1 = pts[0], b1 = pts[i], c1 = pts[i + 1]; const wind = dir * fl < 0, [p1, p3] = wind ? [c1, b1] : [b1, c1]; g.tri(a1[0], p1[0], p3[0], A, !wind ? [a1[1], a1[2], p1[1], p1[2], p3[1], p3[2]] : [w - a1[1], a1[2], w - p1[1], p1[2], w - p3[1], p3[2]]); }
        Q({ fh: o.fh, floors: o.floors, sty: 0, nb: 0 });
        if (full) { // rake boards
          Q({ mat: M.trim, L: 1, top: 0 }); const so = s1_ + dir * rk;
          for (let i = 0; i < prof.length - 1; i++) for (const sg of [-1, 1]) {
            const [ta, ha] = prof[i], [tb, hb] = prof[i + 1], ex = i === 0 ? ov : 0, sl = (hb - ha) / (ta - tb || 1e-3), A0 = X(so, tm + sg * (ta + ex), ha - ex * sl), B0 = X(so, tm + sg * tb, hb), dn = (p) => [p[0], p[1] - th - 0.05, p[2]];
            const a2 = dn(A0), b2 = dn(B0), ok = sg * dir * fl < 0; if (ok) g.quad(b2, a2, A0, B0, A); else g.quad(a2, b2, B0, A0, A);
            const wa = X(s1_, tm + sg * (ta + ex), ha - ex * sl - th - 0.04), wb = X(s1_, tm + sg * tb, hb - th - 0.04); if (ok) g.quad(wb, wa, a2, b2, A); else g.quad(wa, wb, b2, a2, A);
          }
        }
      };
      if (type === 'gable') {
        const sl = rise / hw; for (const sg of [-1, 1]) plane(sg, hw + ov, -ov * sl, 0, rise, S0 - rk, S1 + rk, S0 - rk, S1 + rk, true);
        gable(S0, -1, [[hw, 0], [0, rise]]); gable(S1, 1, [[hw, 0], [0, rise]]);
      } else if (type === 'gambrel') {
        const h1 = Math.min(hw * 0.95, 3.1), t1 = hw * 0.62, h2 = h1 + t1 * 0.42; rise = h2; if (!ri) mainR = rise;
        for (const sg of [-1, 1]) { plane(sg, hw + 0.25, -0.3, t1, h1, S0 - rk, S1 + rk, S0 - rk, S1 + rk, true); plane(sg, t1, h1, 0, h2, S0 - rk, S1 + rk, S0 - rk, S1 + rk, false); }
        gable(S0, -1, [[hw, 0], [t1, h1], [0, h2]]); gable(S1, 1, [[hw, 0], [t1, h1], [0, h2]]);
      } else if (type === 'shed') {
        const h = 2 * hw * 0.25; Q({ mat: M.roof }); quad(X(S0 - 0.2, T1 + 0.3, 0), X(S1 + 0.2, T1 + 0.3, 0), X(S1 + 0.2, T0 - 0.2, h), X(S0 - 0.2, T0 - 0.2, h));
        Q({ mat: fin, L: S1 - S0, top: h }); quad(X(S1, T0, 0), X(S0, T0, 0), X(S0, T0, h), X(S1, T0, h)); rise = h;
      } else if (type === 'mansard') {
        const h1 = 2.7, ins = 0.75; rise = h1 + Math.min(1.2, hw * 0.25); if (!ri) mainR = rise;
        const c4 = (e, h) => [X(S0 - e, T1 + e, h), X(S1 + e, T1 + e, h), X(S1 + e, T0 - e, h), X(S0 - e, T0 - e, h)], lo = c4(0.32, -0.02), lo2 = c4(0.32, -0.24), mid = c4(0.12, 0.05), up = c4(-ins, h1), hi = [X(S0 + ins + hw * 0.8, tm, rise), X(S1 - ins - hw * 0.8, tm, rise)], w = [X(S0, T1, -0.42), X(S1, T1, -0.42), X(S1, T0, -0.42), X(S0, T0, -0.42)];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; Q({ mat: M.trim, L: 1 }); quad(lo2[i], lo2[j], lo[j], lo[i]); quad(w[i], w[j], lo2[j], lo2[i]); quad(lo[i], lo[j], mid[j], mid[i]); Q({ mat: M.roof }); quad(mid[i], mid[j], up[j], up[i]); }
        Q({ mat: M.roof }); quad(up[0], up[1], hi[1], hi[0]); quad(up[2], up[3], hi[0], hi[1]); quad(up[1], up[2], hi[1], hi[1]); quad(up[3], up[0], hi[0], hi[0]);
        if (!o.small) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, a1 = mid[i], b1 = mid[j], f = this.edgeFrame(fl > 0 ? a1 : b1, fl > 0 ? b1 : a1, y); this.dormers(o, g, A, Q, f, -0.25, 0.42, 1.95, 0.5, 2.6, fin, full, h1); }
      } else { // hip
        const len = S1 - S0, r = Math.min(hw, len / 2), sl = rise / hw, e = -ov * sl; rise = Math.min(rise, r * sl);
        for (const sg of [-1, 1]) plane(sg, hw + ov, e, 0, rise, S0 - ov, S1 + ov, S0 + r, S1 - r, true);
        for (const [sE, sR, dir] of [[S0 - ov, S0 + r, -1], [S1 + ov, S1 - r, 1]]) {
          const a1 = X(sE, tm + (hw + ov), e), b1 = X(sE, tm - (hw + ov), e), top = X(sR, tm, rise), l = 2 * (hw + ov), hh = Math.hypot(rise - e, r + ov), dn = (p) => [p[0], p[1] - th, p[2]], ok = dir * fl > 0;
          Q({ mat: M.roof, L: 1, top: 0 }); if (ok) g.tri(a1, b1, top, A, [0, 0, l, 0, l / 2, hh]); else g.tri(b1, a1, top, A, [0, 0, l, 0, l / 2, hh]);
          Q({ mat: M.trim }); const sI = dir < 0 ? S0 + 0.05 : S1 - 0.05, ia = X(sI, tm + hw, e - th + 0.02), ib = X(sI, tm - hw, e - th + 0.02);
          if (ok) { g.quad(dn(a1), dn(b1), b1, a1, A); if (full) g.quad(ia, ib, dn(b1), dn(a1), A); } else { g.quad(dn(b1), dn(a1), a1, b1, A); if (full) g.quad(ib, ia, dn(a1), dn(b1), A); }
        }
      }
      if (!ri) o.ridge = { a: X(S0 + (S1 - S0) * 0.28, tm, 0), b: X(S0 + (S1 - S0) * 0.72, tm, 0), h: rise, hw };
      // dormers on the long slopes of bigger old houses
      if (!ri && o.home && (type === 'hip' || type === 'gable' && hash(o.seed + 5) < 0.4) && rise > 2.3 && o.by < 1945) {
        const sl = rise / hw, sc = (S0 + S1) / 2, w = 0.85, d0 = hw * 0.72;
        for (const sg of [-1, 1]) { const c = X(sc, tm + sg * d0, 0), e1 = X(sc + 1, tm + sg * d0, 0), o1 = X(sc, tm + sg * (d0 + 1), 0); let tx = e1[0] - c[0], tz = e1[2] - c[2]; const nx = o1[0] - c[0], nz = o1[2] - c[2]; if (-tz * nx + tx * nz < 0) { tx = -tx; tz = -tz; }
          this.dormer(g, A, Q, { x: c[0], z: c[2], y: y + (hw - d0) * sl, tx, tz, nx, nz }, w, 1.35, 1.5 / sl + 0.5, fin, full, o); }
      }
    });
  }
  edgeFrame(a, b, y) { const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1e-3, tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L; return { x: a[0], z: a[2], y, tx, tz, nx: -tz, nz: tx, L }; }
  dormers(o, g, A, Q, f, d, v0, h, hw, sp, fin, full) { const n = Math.floor((f.L - 1) / sp); for (let i = 0; i < n; i++) { const u = f.L / 2 + (i - (n - 1) / 2) * sp; this.dormer(g, A, Q, { x: f.x + f.tx * u + f.nx * d, z: f.z + f.tz * u + f.nz * d, y: f.y + v0, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz }, hw + 0.05, h - 0.45, 1.1, fin, full, o); } }
  dormer(g, A, Q, f, w, h, back, fin, full, o) { // f at the foot of its face; w half width
    const p = (u, v, d) => [f.x + f.tx * u + f.nx * d, f.y + v, f.z + f.tz * u + f.nz * d], pk = h + w * 0.7;
    Q({ mat: fin, sty: S.attic, nb: 1, L: 2 * w, top: h + 0.5, fh: 9, floors: 1, door: 255 }); g.quad(p(-w, 0, 0), p(w, 0, 0), p(w, h, 0), p(-w, h, 0), A, [0, 0, 2 * w, 0, 2 * w, h, 0, h]);
    Q({ sty: 0, nb: 0 }); g.tri(p(-w, h, 0), p(w, h, 0), p(0, pk, 0), A, [0, h, 2 * w, h, w, pk]);
    g.quad(p(w, 0, 0), p(w, 0, -back), p(w, h, -back), p(w, h, 0), A); g.quad(p(-w, 0, -back), p(-w, 0, 0), p(-w, h, 0), p(-w, h, -back), A);
    Q({ mat: M.roof, L: 1, top: 0, fh: o.fh, floors: o.floors }); const e = w + 0.15, eh = h - 0.1, k = -back - w; g.quad(p(e, eh, 0.18), p(e, eh, k), p(0, pk + 0.06, k), p(0, pk + 0.06, 0.18), A); g.quad(p(-e, eh, k), p(-e, eh, 0.18), p(0, pk + 0.06, 0.18), p(0, pk + 0.06, k), A);
    if (full) { Q({ mat: M.trim }); g.quad(p(-e, eh - 0.12, 0.18), p(0, pk - 0.08, 0.18), p(0, pk + 0.06, 0.18), p(-e, eh, 0.18), A); g.quad(p(0, pk - 0.08, 0.18), p(e, eh - 0.12, 0.18), p(e, eh, 0.18), p(0, pk + 0.06, 0.18), A); }
  }

  chimneys(o, g, A, Q, flatH, full) {
    const n = o.area > 130 ? 2 : 1; Q({ mat: M.chimney, sty: 0, nb: 0, L: 1, door: 255 });
    for (let i = 0; i < n; i++) {
      let x, z, y0, y1; if (o.ridge) { const p = i ? o.ridge.b : o.ridge.a; x = p[0]; z = p[2]; const off = (hash(o.seed + i) - 0.5) * o.ridge.hw * 0.7; x += o.W.uz * off * 0.6; z -= o.W.ux * off * 0.6; y0 = o.fy + o.H; y1 = y0 + o.ridge.h + 0.95; } else { const a = o.base[(o.fi + 1 + i * 2) % o.base.length]; x = o.cx + (a[0] - o.cx) * 0.55; z = o.cz + (a[1] - o.cz) * 0.55; y0 = o.fy + o.H - 0.2; y1 = y0 + 1.9; }
      const f = { ...o.F, x, z, y: y0 }, h = y1 - y0; A.top = h; g.box(f, -0.32, 0.32, 0, h, -0.42, 0.42, A, 'b'); if (full) g.box(f, -0.38, 0.38, h - 0.28, h - 0.12, -0.48, 0.48, A, '');
    }
  }

  steps(o, g, A, Q, f, u0, u1, d0, room, extra, mat) { // from floor level down to the ground, going outward
    const env = this.env, um = (u0 + u1) / 2; let run = 0.3, gy, n;
    for (let i = 0; i < 3; i++) { gy = env.ground(f.x + f.tx * um + f.nx * (d0 + run), f.z + f.tz * um + f.nz * (d0 + run)); n = clamp(Math.ceil((f.y - gy) / 0.185), 1, 22); run = Math.min((n - 1) * 0.27 + 0.02, Math.max(0.3, room - d0)); }
    const rise = (f.y - gy) / n, tr = n > 1 ? run / (n - 1) : 0; Q({ mat, sty: 0, nb: 0, L: 1, top: 0 });
    for (let i = 1; i < n; i++) g.box(f, u0, u1, gy - f.y - 0.4, -i * rise, d0 + (i - 1) * tr, d0 + i * tr, A, 'kb');
    if (extra && extra.stand) { const p = (u, d) => [f.x + f.tx * u + f.nx * d, f.z + f.tz * u + f.nz * d]; extra.stand.push([...p(u0, d0), ...p(u1, d0), ...p(u1, d0 + run), ...p(u0, d0 + run), f.y, f.y, gy, gy, A.from, A.to]); }
    return { gy, end: d0 + run, n, rise };
  }
  standBox(extra, f, u0, u1, d0, d1, v, A) { const p = (u, d) => [f.x + f.tx * u + f.nx * d, f.z + f.tz * u + f.nz * d], y = f.y + v; extra.stand.push([...p(u0, d0), ...p(u1, d0), ...p(u1, d1), ...p(u0, d1), y, y, y, y, A.from, A.to]); }
  post(g, A, f, u, d, v0, v1, w) { g.box(f, u - w, u + w, v0, v1, d - w, d + w, A, 'tb'); g.box(f, u - w - 0.04, u + w + 0.04, v1 - 0.1, v1, d - w - 0.04, d + w + 0.04, A, 't'); g.box(f, u - w - 0.03, u + w + 0.03, v0, v0 + 0.12, d - w - 0.03, d + w + 0.03, A, 'b'); }
  rail(g, A, Q, a, b, c, d, v, hgt) { // straight railing between two points in a frame: posts are separate
    Q({ mat: M.rail, L: 1 }); const f = c, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) return; const p = (q, h) => [f.x + f.tx * q[0] + f.nx * q[1], f.y + h, f.z + f.tz * q[0] + f.nz * q[1]];
    g.quad(p(a, v + 0.08), p(b, v + 0.08), p(b, v + hgt), p(a, v + hgt), A, [0, 0, L, 0, L, hgt - 0.08, 0, hgt - 0.08]); g.quad(p(b, v + 0.08), p(a, v + 0.08), p(a, v + hgt), p(b, v + hgt), A, [0, 0, L, 0, L, hgt - 0.08, 0, hgt - 0.08]);
    Q({ mat: M.trim }); const tx = (b[0] - a[0]) / L, td = (b[1] - a[1]) / L, F2 = { x: f.x + f.tx * a[0] + f.nx * a[1], z: f.z + f.tz * a[0] + f.nz * a[1], y: f.y, tx: f.tx * tx + f.nx * td, tz: f.tz * tx + f.nz * td }; F2.nx = -F2.tz; F2.nz = F2.tx; g.box(F2, 0, L, v + hgt - 0.02, v + hgt + 0.045, -0.045, 0.045, A, 'lr');
  }

  porch(o, g, A, Q, extra) {
    const P = o.porch, f = { ...o.F, y: o.fy }, { u0, u1, d, levels } = P, fh = o.fh, triple = o.k === 'triple', W = u1 - u0, pw = triple ? 0.085 : 0.1;
    const nBay = Math.max(1, Math.round(W / 2.5)), top = Math.min(levels * fh, o.H) - 0.18, du = clamp(o.doorAt ? this.toFront(o, o.doorAt) : o.doorU, u0 + 0.65, u1 - 0.65), sw = 0.62;
    const env = this.env, solid = !triple && hash(o.seed + 3) < 0.35, hgt = o.by > 1990 ? 1.05 : 0.86;
    for (let l = 0; l < levels; l++) {
      const v = l * fh; Q({ mat: M.deck, sty: 0, nb: 0, L: 1, top: 0, door: 255 }); g.box(f, u0 - 0.06, u1 + 0.06, v - 0.06, v, 0, d + 0.08, A, 'kb'); Q({ mat: M.trim }); g.box(f, u0, u1, v - 0.3, v - 0.06, 0, d, A, 'kt'); if (l) { Q({ mat: M.ceiling }); g.box(f, u0 + 0.05, u1 - 0.05, v - 0.31, v - 0.3, 0.02, d - 0.05, A, 'klrtf'); }
      const vt = l === levels - 1 ? top : (l + 1) * fh - 0.3; this.standBox(extra, f, u0, u1, -0.02, d, v, A);
      Q({ mat: M.trim }); const xs = []; for (let i = 0; i <= nBay; i++) xs.push(u0 + pw + (W - 2 * pw) * i / nBay);
      const cuts = l === 0 ? [du - sw - 0.1, du + sw + 0.1] : null; if (cuts) for (const c of cuts) if (c > u0 + 0.4 && c < u1 - 0.4 && !xs.some((x) => Math.abs(x - c) < 0.35)) xs.push(c); xs.sort((a, b) => a - b);
      const full = (x) => !cuts || !(Math.abs(x - cuts[0]) < 0.01 || Math.abs(x - cuts[1]) < 0.01); const px = xs.filter((x) => !cuts || x < cuts[0] + 0.02 || x > cuts[1] - 0.02);
      for (const x of px) { Q({ mat: M.trim }); if (full(x)) this.post(g, A, f, x, d - pw, v, vt, pw); else this.post(g, A, f, x, d - pw, v, v + hgt + 0.12, 0.06); }
      Q({ mat: M.trim }); this.post(g, A, f, u0 + pw, pw * 0.6, v, vt, pw * 0.7); this.post(g, A, f, u1 - pw, pw * 0.6, v, vt, pw * 0.7);
      for (let i = 0; i < px.length - 1; i++) { if (cuts && px[i] < du && px[i + 1] > du) continue; if (solid && l === 0) { Q({ mat: FINISH[o.b.e] ?? 0, L: px[i + 1] - px[i] }); g.box(f, px[i], px[i + 1], v, v + hgt, d - 0.16, d - 0.04, A, 'lrb'); Q({ mat: M.trim }); g.box(f, px[i], px[i + 1], v + hgt, v + hgt + 0.05, d - 0.2, d, A, 'lr'); } else this.rail(g, A, Q, [px[i] + pw, d - pw], [px[i + 1] - pw, d - pw], f, 0, v, hgt); }
      this.rail(g, A, Q, [u0 + pw, 0.05], [u0 + pw, d - 2 * pw], f, 0, v, hgt); this.rail(g, A, Q, [u1 - pw, 0.05], [u1 - pw, d - 2 * pw], f, 0, v, hgt);
      Q({ mat: M.trim }); g.box(f, u0, u1, vt - 0.24, vt, d - 2 * pw - 0.02, d, A, ''); g.box(f, u0, u0 + 2 * pw, vt - 0.24, vt, 0, d, A, 'k'); g.box(f, u1 - 2 * pw, u1, vt - 0.24, vt, 0, d, A, 'k');
    }
    // roof over the top level
    Q({ mat: M.ceiling, L: 1, top: 0 }); g.box(f, u0, u1, top - 0.03, top, 0.02, d, A, 'klrtf');
    if (triple) { Q({ mat: M.trim }); g.box(f, u0 - 0.2, u1 + 0.2, top, top + 0.24, 0, d + 0.25, A, 'k'); Q({ mat: M.flat }); g.box(f, u0 - 0.2, u1 + 0.2, top + 0.24, top + 0.26, 0, d + 0.25, A, 'kblrf'); }
    else { const e = 0.28, r = Math.min(d * 0.42, Math.max(0.3, o.floors > levels ? 0.75 : 0.5)), p = (u, v, k) => [f.x + f.tx * u + f.nx * k, f.y + v, f.z + f.tz * u + f.nz * k]; Q({ mat: M.trim }); g.box(f, u0 - e, u1 + e, top, top + 0.16, 0, d + e, A, 'k'); Q({ mat: M.roof }); const t = top + 0.165, hx = Math.min(d + e, W * 0.3); g.quad(p(u0 - e, t, d + e), p(u1 + e, t, d + e), p(u1 + e - hx * 0.6, t + r, 0), p(u0 - e + hx * 0.6, t + r, 0), A); g.tri(p(u0 - e, t, 0), p(u0 - e, t, d + e), p(u0 - e + hx * 0.6, t + r, 0), A, [0, 0, d, 0, 0, d]); g.tri(p(u1 + e, t, d + e), p(u1 + e, t, 0), p(u1 + e - hx * 0.6, t + r, 0), A, [0, 0, d, 0, d, d]); }
    // lattice skirt and steps
    Q({ mat: M.lattice, L: 1 }); g.box(f, u0 + 0.06, u1 - 0.06, o.gMin - o.fy - 0.6, -0.3, 0, d - 0.06, A, 'kt');
    const st = this.steps(o, g, A, Q, f, du - sw, du + sw, d + 0.02, o.set - 0.12, extra, M.deck); o.walkFrom = { u: du, d: st.end, w: 0.6 };
    if (st.n > 3) for (const s of [-1, 1]) { const u = du + s * (sw + 0.03); this.slopeRail(g, A, Q, f, u, d, 0, st.end, st.gy - o.fy, hgt); }
  }
  slopeRail(g, A, Q, f, u, d0, v0, d1, v1, hgt) { const p = (d, v) => [f.x + f.tx * u + f.nx * d, f.y + v, f.z + f.tz * u + f.nz * d], L = Math.abs(d1 - d0); Q({ mat: M.rail, L: 1 }); const a = p(d0, v0 + 0.1), b = p(d1, v1 + 0.1), c = p(d1, v1 + hgt), e = p(d0, v0 + hgt), uv = [0, 0, L, 0, L, hgt, 0, hgt]; g.quad(a, b, c, e, A, uv); g.quad(b, a, e, c, A, [L, 0, 0, 0, 0, hgt, L, hgt]); Q({ mat: M.trim }); g.box({ ...f, y: f.y + v1 }, u - 0.05, u + 0.05, -0.1, hgt + 0.1, d1 - 0.05, d1 + 0.05, A, 'b'); for (const s of [-1, 1]) { const q = (d, v, k) => { const r = p(d, v); return [r[0] + f.tx * k, r[1], r[2] + f.tz * k]; }; const k = 0.035 * s; if (s > 0) g.quad(q(d1, v1 + hgt - 0.05, k), q(d0, v0 + hgt - 0.05, k), q(d0, v0 + hgt + 0.02, k), q(d1, v1 + hgt + 0.02, k), A); else g.quad(q(d0, v0 + hgt - 0.05, k), q(d1, v1 + hgt - 0.05, k), q(d1, v1 + hgt + 0.02, k), q(d0, v0 + hgt + 0.02, k), A); } }
  toFront(o, D) { const x = D.f.x + D.f.tx * D.u, z = D.f.z + D.f.tz * D.u; return (x - o.F.x) * o.F.tx + (z - o.F.z) * o.F.tz; }

  stoop(o, g, A, Q, extra) {
    const D = o.doorAt, f = { ...D.f, y: o.fy }, big = o.k === 'church' || o.k === 'school' || o.k === 'civic', w = big ? 1.9 : 0.85, mat = o.by > 1915 || big ? M.concrete : FINISH[o.b.e] === 2 ? M.stone : M.deck, room = Math.max(o.set, 0.5), d = clamp(room - 0.6, 0.3, big ? 1.6 : 1.05), u = D.u;
    Q({ mat, sty: 0, nb: 0, L: 1, top: 0, door: 255 }); g.box(f, u - w, u + w, o.gMin - o.fy - 0.5, 0, 0, d, A, 'kb'); this.standBox(extra, f, u - w, u + w, -0.02, d, 0, A);
    const st = this.steps(o, g, A, Q, f, u - w, u + w, d, room - 0.05, extra, mat); o.walkFrom = { u: this.toFront(o, { f, u }), d: st.end, w: 0.65 };
    Q({ mat: M.iron }); if (st.n > 2) for (const s of [-1, 1]) { g.box(f, u + s * (w - 0.06) - 0.02, u + s * (w - 0.06) + 0.02, 0, 0.9, d - 0.04, d, A, 'b'); this.ironRail(g, A, f, u + s * (w - 0.06), d, 0, st.end, st.gy - o.fy); }
    if (big) return;
    // hood over the door
    Q({ mat: M.trim }); const hv = 2.52; if (o.fh > 2.9 || o.floors > 1) { g.box(f, u - 0.95, u + 0.95, hv, hv + 0.16, 0, 0.85, A, 'k'); for (const s of [-1, 1]) g.box(f, u + s * 0.8 - 0.05, u + s * 0.8 + 0.05, hv - 0.5, hv, 0, 0.3, A, 'kt'); Q({ mat: M.roof }); const p = (a, v, k) => [f.x + f.tx * a + f.nx * k, f.y + v, f.z + f.tz * a + f.nz * k]; g.quad(p(u - 1, hv + 0.165, 0.9), p(u + 1, hv + 0.165, 0.9), p(u + 1, hv + 0.42, 0), p(u - 1, hv + 0.42, 0), A); }
  }
  ironRail(g, A, f, u, d0, v0, d1, v1) { const p = (d, v, k) => [f.x + f.tx * (u + k) + f.nx * d, f.y + v, f.z + f.tz * (u + k) + f.nz * d], h = 0.88, t = 0.02; g.quad(p(d1, v1 + h, t), p(d0, v0 + h, t), p(d0, v0 + h + 0.05, t), p(d1, v1 + h + 0.05, t), A); g.quad(p(d0, v0 + h, -t), p(d1, v1 + h, -t), p(d1, v1 + h + 0.05, -t), p(d0, v0 + h + 0.05, -t), A); g.quad(p(d0, v0 + h + 0.05, -t), p(d1, v1 + h + 0.05, -t), p(d1, v1 + h + 0.05, t), p(d0, v0 + h + 0.05, t), A); g.box({ ...f, y: f.y + v1 }, u - 0.02, u + 0.02, 0, h, d1 - 0.05, d1 - 0.01, A, 'b'); }

  shopTrim(o, g, A, Q) {
    const n = o.q.length, sv = Math.min(o.fh - 0.72, 3.02);
    for (let i = 0; i < n; i++) if (o.isFront(i)) {
      const f = this.frame(o.q, i); if (f.L < 2.4) continue; f.y = o.fy; const sb = Math.max(1, Math.round(f.L / 4.6)), sw = f.L / sb;
      Q({ mat: M.trim, sty: 0, nb: 0, L: 1, top: 0, door: 255 }); g.box(f, 0, f.L, sv + 0.6, sv + 0.74, 0, 0.24, A, 'k');
      for (let s = 0; s < sb; s++) { const u = s * sw; Q({ mat: M.sign, L: sw, top: 0.58 }); A.seed = (o.seed + s * 977) % 65535; const p = (a, v, k) => [f.x + f.tx * a + f.nx * k, f.y + v, f.z + f.tz * a + f.nz * k]; g.quad(p(u + 0.06, sv, 0.12), p(u + sw - 0.06, sv, 0.12), p(u + sw - 0.06, sv + 0.58, 0.12), p(u + 0.06, sv + 0.58, 0.12), A, [0, 0, sw - 0.12, 0, sw - 0.12, 0.58, 0, 0.58]); A.L = sw - 0.12;
        if (hash(o.seed + s * 31) < 0.45 && o.set > 1.4) { Q({ mat: M.awning, L: sw }); const a = u + 0.2, b = u + sw - 0.2, v1 = sv - 0.02, v0 = sv - 0.7, d = 1.15; g.quad(p(a, v0, d), p(b, v0, d), p(b, v1, 0.1), p(a, v1, 0.1), A); g.quad(p(b, v0, d), p(a, v0, d), p(a, v1, 0.1), p(b, v1, 0.1), A); g.quad(p(a, v0 - 0.2, d), p(b, v0 - 0.2, d), p(b, v0, d), p(a, v0, d), A); g.quad(p(b, v0 - 0.2, d), p(a, v0 - 0.2, d), p(a, v0, d), p(b, v0, d), A); }
        A.seed = o.seed; }
      Q({ mat: M.trim, L: 1, top: 0 }); for (let s = 0; s <= sb; s++) { const u = clamp(s * sw, 0.13, f.L - 0.13); g.box(f, u - 0.13, u + 0.13, 0, sv + 0.6, 0, 0.1, A, 'kb'); }
    }
  }

  backPorch(o, g, A, Q, extra) {
    let bi = -1, bs = 0; const q = o.q, n = q.length; for (let i = 0; i < n; i++) { const f = this.frame(q, i), d = -(f.nx * o.frontN[0] + f.nz * o.frontN[1]); if (d > 0.9 && f.L > bs) { bs = f.L; bi = i; } } if (bi < 0 || bs < 4) return;
    const f = this.frame(q, bi), w = Math.min(4.2, f.L - 0.6), u0 = (f.L - w) / 2, d = 1.7; f.y = o.fy;
    for (const [u, k] of [[u0, d + 0.4], [u0 + w, d + 0.4], [u0 + w / 2, d + 0.6]]) if (!extra.free(f.x + f.tx * u + f.nx * k, f.z + f.tz * u + f.nz * k, o.b)) return;
    for (let l = 0; l < o.floors; l++) { const v = l * o.fh; Q({ mat: M.deck, sty: 0, nb: 0, L: 1, top: 0, door: 255 }); g.box(f, u0, u0 + w, v - 0.2, v, 0, d, A, 'k'); this.rail(g, A, Q, [u0 + 0.05, d - 0.05], [u0 + w - 0.05, d - 0.05], f, 0, v, 0.95); this.rail(g, A, Q, [u0 + 0.05, 0.05], [u0 + 0.05, d - 0.05], f, 0, v, 0.95); this.rail(g, A, Q, [u0 + w - 0.05, 0.05], [u0 + w - 0.05, d - 0.05], f, 0, v, 0.95); }
    Q({ mat: M.trim }); const H = o.floors * o.fh - 0.25; for (const u of [u0 + 0.08, u0 + w / 2, u0 + w - 0.08]) g.box(f, u - 0.07, u + 0.07, o.gMin - o.fy - 0.5, H, d - 0.14, d, A, 'tb'); Q({ mat: M.flat }); g.box(f, u0 - 0.15, u0 + w + 0.15, H, H + 0.16, 0, d + 0.2, A, 'k');
  }

  walk(o, g, A, Q) { // path from the steps to the sidewalk
    const s = o.walkFrom; if (!s || o.set > 30 || o.set - s.d < 0.4) return; const f = o.F, n = Math.max(1, Math.ceil((o.set - s.d) / 1.5)), P = (u, d) => { const x = f.x + f.tx * u + f.nx * d, z = f.z + f.tz * u + f.nz * d; return [x, this.env.ground(x, z) + 0.05, z]; };
    Q({ mat: M.walk, sty: 0, nb: 0, L: 1, top: 0, door: 255 }); for (let i = 0; i < n; i++) { const a = s.d + (o.set - s.d) * i / n, b = s.d + (o.set - s.d) * (i + 1) / n; g.quad(P(s.u - s.w, b), P(s.u + s.w, b), P(s.u + s.w, a), P(s.u - s.w, a), A, [0, b, 1.2, b, 1.2, a, 0, a]); }
  }

  garden(o, g, A, Q, extra) { // shrubs along the front, and a driveway once people had cars
    const f = o.F, G = this.env.ground, room = o.set; if (room < 1.2) return;
    const P = (u, d) => [f.x + f.tx * u + f.nx * d, f.z + f.tz * u + f.nz * d], hs = (i) => hash(o.seed + 1000 + i), a = o.porch ? o.porch.u0 : (o.walkFrom ? o.walkFrom.u - 1.2 : 0), b = o.porch ? o.porch.u1 : (o.walkFrom ? o.walkFrom.u + 1.2 : 0), out = (u) => (o.porch && u > a && u < b ? o.porch.d + 0.55 : o.bay && u > o.bay.u0 - 0.3 && u < o.bay.u1 + 0.3 ? 1.35 : 0.65);
    if (extra.bush && hs(0) < 0.75) for (let u = 0.4, i = 1; u < f.L; u += 0.75 + hs(i) * 0.8, i++) { if (o.walkFrom && Math.abs(u - o.walkFrom.u) < 1.15) continue; const d = out(u); if (d > room - 0.3 || hs(i + 40) < 0.22) continue; const [x, z] = P(u, d + (hs(i + 80) - 0.5) * 0.3); extra.bush.push(x, G(x, z), z, 0.55 + hs(i + 120) * 0.65, Math.max(A.from, 1870), A.to); }
    if (extra.bush && hs(300) < 0.2 && room > 2.5 && f.L > 5) for (let u = -1; u < f.L + 1; u += 0.62) { if (o.walkFrom && Math.abs(u - o.walkFrom.u) < 0.95) continue; const [x, z] = P(u, room - 0.35); if (extra.free(x, z, o.b)) extra.bush.push(x, G(x, z), z, 0.78, Math.max(A.from, 1890), A.to); }
    if (hs(500) > 0.62 || room > 14) return; const side = hs(501) < 0.5 ? -1 : 1, w = 2.5, c = side < 0 ? -0.45 - w / 2 : f.L + 0.45 + w / 2, back = Math.min(11, 5 + o.area / f.L * 0.6);
    for (const d of [room - 0.5, 0, -back * 0.5, -back]) for (const k of [-1, 1]) { const [x, z] = P(c + k * w * 0.52, d); if (!extra.free(x, z, o.b) || inside(o.q, x, z)) return; } const keep = A.from; A.from = Math.max(A.from, 1920); if (A.from < A.to) { Q({ mat: M.drive, sty: 0, nb: 0, L: 1, top: 0, door: 255 }); const n = Math.ceil((room + back) / 1.6); for (let i = 0; i < n; i++) for (const [k0, k1] of [[-0.5, 0], [0, 0.5]]) { const d0 = room - (room + back) * i / n, d1 = room - (room + back) * (i + 1) / n, V = (u, d) => { const [x, z] = P(u, d); return [x, G(x, z) + 0.055, z]; }; g.quad(V(c + k0 * w, d0), V(c + k1 * w, d0), V(c + k1 * w, d1), V(c + k0 * w, d1), A, [k0 * w, d0 + 50, k1 * w, d0 + 50, k1 * w, d1 + 50, k0 * w, d1 + 50]); } } A.from = keep;
  }

  tower(o, g, A, Q, fin, full) { // church tower and spire at the street end
    const F = o.F, w = clamp(F.L * 0.32, 3, 5.5), h = o.H + 7 + 5 * hash(o.seed), side = hash(o.seed + 9) < 0.45 ? 0.5 : 0.12, u = F.L * side - (side === 0.5 ? w / 2 : 0), f = { ...F, x: F.x + F.tx * u - F.nx * (w - 0.7), z: F.z + F.tz * u - F.nz * (w - 0.7), y: o.fy }, p = (a, v, d) => [f.x + f.tx * a + f.nx * d, f.y + v, f.z + f.tz * a + f.nz * d];
    const y0 = o.gMin - o.fy - 0.6, c = [[0, w], [w, w], [w, 0], [0, 0]]; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; Q({ mat: fin, sty: S.lancet, nb: 1, L: w, top: h, fh: h, floors: 1, door: i === 0 && side === 0.5 ? 0 : 255 }); g.quad(p(a[0], y0, a[1]), p(b[0], y0, b[1]), p(b[0], h, b[1]), p(a[0], h, a[1]), A, [0, y0, w, y0, w, h, 0, h]); }
    Q({ mat: M.trim, sty: 0, nb: 0, L: 1, top: 0, door: 255, fh: o.fh, floors: o.floors }); g.box(f, -0.25, w + 0.25, h, h + 0.35, -0.25, w + 0.25, A, 'b'); const s = h + 0.35, tip = p(w / 2, s + w * 1.9, w / 2); Q({ mat: M.roof }); for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; g.tri(p(a[0], s, a[1]), p(b[0], s, b[1]), tip, A, [0, 0, w, 0, w / 2, w * 2]); }
  }
}
