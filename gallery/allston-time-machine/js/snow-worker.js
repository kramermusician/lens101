// Works out where the snow lies: how deep, how packed and how dirty, on a grid of tiles around the
// player, and builds the snow that sits on roofs, decks and fence tops. js/snow.js asks, this answers.
import { FOOTY, eraIndex } from './config.js';

const { min, max, abs, sqrt, exp, floor, hypot } = Math;
const ss = (a, b, v) => { const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const h2 = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, z) => { const i = floor(x), j = floor(z); let u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };
const G = 30, WX = -0.72, WZ = 0.69;     // the wind of a northeaster blows toward the southwest (x east, z south)
let T, roads, grid, S = null;

function init(m) {
  T = m.terrain; roads = m.roads; grid = new Map();
  roads.forEach((r, ri) => { const p = r.p; for (let i = 0; i + 5 < p.length; i += 3) { const pad = r.w / 2 + r.ww + 4, a0 = floor((min(p[i], p[i + 3]) - pad) / G), a1 = floor((max(p[i], p[i + 3]) + pad) / G), b0 = floor((min(p[i + 2], p[i + 5]) - pad) / G), b1 = floor((max(p[i + 2], p[i + 5]) + pad) / G); for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const k = a * 100003 + b; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(ri, i); } } });
}
function terrain(x, z) {
  const A = T.H, W = T.w, f = T.cell; let fx = (x - T.x0) / f, fz = (z - T.z0) / f; fx = fx < 0 ? 0 : fx > W - 1.001 ? W - 1.001 : fx; fz = fz < 0 ? 0 : fz > T.h - 1.001 ? T.h - 1.001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, q = j * W + i; return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + W] * (1 - u) + A[q + W + 1] * u) * v;
}

// How each street was cleared. y year, D snow depth in meters, storm = it is still falling.
//   cw half width of the cleared or packed lane, pd what is left in it, pk how packed, dirt, bank extra bank height,
//   gauge half the distance between the ruts, lanes 1 or 2 pairs of ruts, walk: a shoveled sidewalk, wd what is left there
function plan(r, st) {
  const { year: y, depth: D, storm, car } = st, hw = r.w / 2, k = r.rank, big = k >= 3, deep = clamp((D - 0.5) / 0.4, 0, 1); let c;
  if (k === 0) { // footpaths, park paths, cycleways
    const plowed = y >= 2000 && hw > 1.1; c = { cw: plowed ? min(hw - 0.2, 1.1) : 0.42, pd: plowed ? 0.03 : D * 0.3, pk: plowed ? 0.9 : 0.75, dirt: 0.04, bank: plowed ? D * 0.25 : 0, gauge: 0, lanes: 0 };
  } else if (y < 1890) { // snow was packed for sleighs, not taken away
    const two = big && hw > 3.4; c = { cw: min(hw * 0.86, two ? 3.3 : 1.7), pd: D * 0.36, pk: 0.86, dirt: big ? 0.34 : 0.2, bank: D * 0.12, gauge: 0.52, lanes: two ? 2 : 1 };
  } else if (y < 1915) { // horse plows; the streetcar company's plow kept its rails open
    const rail = car.has(r.i); c = { cw: rail ? min(hw - 0.6, 3.1) : min(hw - 0.5, big ? 2.9 : 1.7), pd: rail ? 0.05 : 0.1 + D * 0.08, pk: 0.9, dirt: big ? 0.42 : 0.22, bank: rail ? D * 0.75 : D * 0.45, gauge: 0.62, lanes: big && hw > 3.6 ? 2 : 1 };
  } else if (y < 1940) { // the first motor plows, main streets first
    c = { cw: big ? max(2.6, hw - 1.7) : min(hw - 0.5, 2.1), pd: big ? 0.05 : 0.11, pk: 0.92, dirt: big ? 0.4 : 0.2, bank: big ? 0.35 + D * 0.45 : D * 0.5, gauge: 0.72, lanes: big ? 2 : 1 };
  } else { // truck plows, with cars left at the curb
    const curb = k <= 5 && hw > 3.6 ? 2.15 : 0.7; c = { cw: k >= 6 ? hw - 0.8 : max(min(hw - 0.4, 2.3), hw - curb), pd: k === 1 ? 0.06 : big ? (y >= 1965 ? (k === 3 ? 0.022 : 0.008) : 0.035) : y >= 1990 ? 0.045 : 0.07, pk: 0.95, dirt: k === 1 ? 0.15 : big ? 0.55 : 0.34, bank: k === 1 ? D * 0.35 : 0.22 + min(0.75, hw * D * 0.24), gauge: 0.78, lanes: hw > 3.2 && k > 1 ? 2 : 1 };
    c.cw = max(1.7, c.cw - deep * (big ? 0.7 : 0.35)); if (deep > 0.3 && !big) c.pd += 0.05;
  }
  if (r.b) { c.bank *= 0.4; }
  if (storm) { c.pd += k === 0 ? D * 0.3 : 0.1; c.bank *= 0.8; c.dirt *= 0.25; c.pk *= 0.8; }
  c.cw = max(0.35, c.cw); c.hw = hw; c.bw = 0.75 + c.bank * 0.9;
  c.walk = r.ww > 0; c.paved = st.era >= r.we; c.wo = hw + (c.paved ? r.ww * 0.55 : r.ww * 0.5); c.ww = c.paved ? 0.55 : 0.36; c.wd = c.paved ? (y >= 1940 ? 0.03 : 0.06) : D * 0.28; if (storm) c.wd += D * 0.22;
  return c;
}
function state(m) { S = { ...m.st, car: new Set(m.st.car) }; S.era = eraIndex(S.year); if (m.H) T.H = m.H; for (const r of roads) r.on = r.from <= S.year && S.year < r.to ? plan(r, S) : null; }

const C = { x: 0 }, SEG = [];
// a raised roadbed that stands in the water, and the slope at its side, are land
function onBank(x, z, seg, wy) { for (let m = 0; m < seg.length; m += 2) { const r = roads[seg[m]]; if (r.b || r.rank < 0) continue; const p = r.p, i = seg[m + 1], dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], t = clamp(((x - p[i]) * dx + (z - p[i + 2]) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = hypot(x - p[i] - dx * t, z - p[i + 2] - dz * t) - r.on.hw - r.ww; if (d < 3 && p[i + 1] + (p[i + 4] - p[i + 1]) * t + 0.12 - max(0, d) * 2.4 > wy + 0.05) return true; } return false; }
// one sample. o = [top, depth, packed, dirt]
function at(x, z, q, wide, o) {
  const D = S.depth, wy = T.waterY; let g = terrain(x, z), wet = !q.bridge && g < wy - 0.03, pond = null; if (wet && onBank(x, z, q.seg, wy)) wet = false; if (!wet && q.ponds) for (const p of q.ponds) if (inRing(p.ring, x, z)) { pond = p; break; }
  if (wet || pond) { // ice, or open water
    if (!S.iced) { o[0] = -9; o[1] = o[2] = o[3] = 0; return; } let d = D * (0.12 + 0.75 * ss(0.3, 0.75, noise(x / 38 + 9, z / 38) * 0.7 + noise(x / 9, z / 9) * 0.3));
    if (wet && q.chan) { const L = q.chan, hw = q.chanW + 0.6; let c = 1e9; for (let i = 0; i < L.length; i += 4) { const dx = L[i + 2] - L[i], dz = L[i + 3] - L[i + 1], t = clamp(((x - L[i]) * dx + (z - L[i + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); c = min(c, hypot(x - L[i] - dx * t, z - L[i + 1] - dz * t)); } const e = ss(hw - 0.1, hw + 2.6, c + (noise(x / 1.7, z / 1.7) - 0.5) * 1.5); if (c < hw + 0.2) { o[0] = -9; o[1] = o[2] = o[3] = 0; return; } d = max(0.03, d) * e; }
    o[0] = (pond ? pond.y : wy) + 0.075 + d; o[1] = d; o[2] = 0.35; o[3] = 0; return;
  }
  // streets
  let base = null, bs = 1e9, edge = -1e9, crown = -1e9, clear = 0, pd = 0, pk = 0, dirt = 0, bank = 0, bdirt = 0, path = 0, wd = 0, deck = false; const seg = q.seg, near = {}, w2 = wide * 0.5; let last = -1, ld = 1e9, ls = 0, li = 0, ly = 0, lsd = 1;
  const flush = () => {
    const r = roads[last], c = r.on, d = ld; if (q.bridge && last !== q.only && abs(ly - q.y) > 1.2) return; if (r.b && !q.bridge) { if (d < c.hw + r.ww + 0.4 && ls > 0.05 && ls < r.len - 0.05) deck = true; return; }
    if (d < c.hw + 0.3 && r.rank > 0) crown = max(crown, ly); if (d < c.hw + r.ww) { const s = (d > c.hw ? 6 : 0) + d * 0.2 - r.rank * 0.3; if (s < bs) { bs = s; base = ly + (d > c.hw ? (S.era < r.we ? 0.02 : 0.155) : 0); } } else edge = max(edge, ly + 0.12 - (d - c.hw - r.ww) * 2.4); // snow leans against a raised roadbed
    const n = (noise(x / 1.6 + r.i, z / 1.6) - 0.5) * 0.36, soft = 0.3 + w2 * 0.7 + (c.bank + D * 0.5) * 0.55, m = 1 - ss(c.cw - 0.12 - w2 * 0.3, c.cw + soft, d + n * 0.7);
    if (m > 0) { let p = c.pd; if (c.gauge && wide < 1) { const o1 = c.lanes === 2 ? abs(d - max(1.35, c.cw * 0.5)) : d, wob = (noise(x / 9, z / 9) - 0.5) * 0.3, e = abs(o1 + wob - c.gauge); const rut = exp(-(e * e) / 0.02); p -= rut * min(0.05, p * 0.5) * (0.6 + 0.8 * noise(x / 1.9 + 7, z / 1.9)); if (S.year < 1915) p -= exp(-((o1 + wob) ** 2) / 0.05) * min(0.05, p * 0.3) * (0.5 + noise(x / 0.45, z / 0.45)); }
      p *= 0.55 + 0.9 * noise(x / 1.1 + 3, z / 2.1); if (m > clear) { clear = m; pd = p; pk = c.pk; dirt = c.dirt * (0.55 + 0.9 * noise(x / 2.3, z / 2.3)) * (1 - 0.4 * ss(0.4, 1, d / c.cw)); } }
    if (c.bank > 0) { const lump = 0.5 + 0.55 * noise(x / 1.5 + 5, z / 1.5) + 0.3 * noise(x / 0.62, z / 0.62) + 0.5 * (noise(x / 6, z / 6) - 0.5), u = (d - c.cw - c.bw * 0.42) / (c.bw * 0.55), b = c.bank * lump * exp(-u * u); if (b > bank) { bank = b; bdirt = S.year >= 1940 && r.rank > 1 && !S.storm ? 0.3 * (1 - ss(c.cw + 0.2, c.cw + c.bw * 0.6, d)) : 0.05; } }
    if (c.walk && ls > 1 && ls < r.len - 1) { const wob = (noise(ls / 7 + r.i * 3, lsd * 9) - 0.5) * 0.35, e = abs(d - c.wo - wob); let p = (1 - ss(c.ww - 0.1 - w2 * 0.2, c.ww + 0.14 + w2 * 0.6, e)) * min(1, 1.3 / (wide + 0.3)); if (p > path) { path = p; wd = c.wd; if (c.paved && h2(r.i, floor(ls / 13) * 2 + (lsd > 0 ? 1 : 0)) > 0.8) wd = D * 0.3; } }
  };
  for (let m = 0; m < seg.length; m += 2) { const r = roads[seg[m]], i = seg[m + 1], p = r.p; if (seg[m] !== last) { if (last >= 0 && ld < 1e8) flush(); last = seg[m]; ld = 1e9; } const ax = p[i], az = p[i + 2], dx = p[i + 3] - ax, dz = p[i + 5] - az, l2 = dx * dx + dz * dz || 1e-6, t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez; if (d < ld * ld || ld > 1e8) { const e = sqrt(d); if (e < r.on.hw + r.ww + 4) { ld = e; ls = r.s[i / 3] + sqrt(l2) * t; ly = p[i + 1] + (p[i + 4] - p[i + 1]) * t; lsd = dx * ez - dz * ex > 0 ? 1 : -1; } } }
  if (last >= 0 && ld < 1e8) flush();
  if (q.bridge) g = q.g; else if (base === null && edge > g && edge < g + 5) g = edge; else if (base !== null && base > g - 1.2) g = crown > base && crown < base + 0.6 ? crown : base; /* where streets meet at two heights the snow lies on the upper one */ if (q.patch) { const p = q.patch[q.pi]; if (p === p) g = p; }
  // open snow: long swells, small sculpting by the wind, thin where the wind scours
  let h = D * (0.80 + 0.40 * noise(x / 26, z / 26)) + D * 0.16 * (noise((x * 0.7 + z * 0.7) / 3.4, (x * 0.7 - z * 0.7) / 9) - 0.5), pack = 0.05, sh = 1;
  if (q.walls) for (const w of q.walls) { const b = w.bb; if (x < b[0] - 5 || x > b[2] + 5 || z < b[1] - 5 || z > b[3] + 5) continue; const p = w.q; let d2 = 1e18, nx = 0, nz = 0, ins = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const ax = p[j], az = p[j + 1], bx = p[i], bz = p[i + 1]; if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) ins = !ins; const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9), 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, e = ex * ex + ez * ez; if (e < d2) { d2 = e; nx = ex; nz = ez; } }
    if (ins) { if (!w.low) sh = 0.5; continue; } const d = sqrt(d2); if (d > 5) continue; const l = d || 1, f = (nx * WX + nz * WZ) / l, n = 0.65 + 0.7 * noise(x / 4 + 3, z / 4); h += D * n * (f > 0 ? f * 0.85 * exp(-d / 1.7) : -f * (0.42 * exp(-(((d - 1.7) / 0.9) ** 2)) - 0.65 * exp(-d / 0.45))); }
  h = max(h, D * 0.15) + bank; pack = max(pack, min(0.75, bank * 1.4)); let dr = bank > 0.05 ? bdirt : 0;
  // shoveled ways to the doors
  if (q.paths) for (let i = 0; i < q.paths.length; i += 6) { const P = q.paths, ax = P[i], az = P[i + 1], dx = P[i + 2] - ax, dz = P[i + 3] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), e = hypot(x - ax - dx * t, z - az - dz * t) + (noise(x / 0.9, z / 0.9) - 0.5) * 0.14, p = (1 - ss(P[i + 4] - 0.08 - w2 * 0.2, P[i + 4] + 0.14 + w2 * 0.6, e)) * min(1, 1.1 / (wide + 0.3)); if (p > path) { path = p; wd = P[i + 5] * D + 0.03; } }
  if (path > 0) { h = mix(h, wd + 0.02 * noise(x / 0.35, z / 0.35), path); pack = mix(pack, 0.8, path); dr = mix(dr, 0.06, path); }
  if (clear > 0) { h = mix(h, pd, clear); pack = mix(pack, pk, clear); dr = mix(dr, dirt, clear); }
  if (q.decks) for (const s of q.decks) { const ax = s[0], az = s[1], ux = s[2] - ax, uz = s[3] - az, vx = s[6] - ax, vz = s[7] - az, dx = x - ax, dz = z - az, a = (dx * ux + dz * uz) / (ux * ux + uz * uz || 1), b = (dx * vx + dz * vz) / (vx * vx + vz * vz || 1); if (a > -0.02 && a < 1.02 && b > -0.02 && b < 1.02) h = min(h, max(0, min(0.04, s[8] - g - 0.05))); }
  if (deck) h = min(h, 0.04); h *= sh; if (h < 0) h = 0; o[0] = g + h - 0.04 * (1 - ss(0.0, 0.016, h)); o[1] = h; o[2] = pack; o[3] = dr;
}
function inRing(q, x, z) { let c = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if ((q[i + 1] > z) !== (q[j + 1] > z) && x < (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; }

function tile(m) { // m: level, i, j (tile), cell, n, and what stands there
  const { n, cell: f } = m, x0 = m.i * n * f, z0 = m.j * n * f, out = new Float32Array(n * n * 4), sub = m.sub, o = [0, 0, 0, 0], pad = 1, seen = new Set(), list = [];
  for (let a = floor((x0 - pad) / G); a <= floor((x0 + n * f + pad) / G); a++) for (let b = floor((z0 - pad) / G); b <= floor((z0 + n * f + pad) / G); b++) { const l = grid.get(a * 100003 + b); if (l) for (let k = 0; k < l.length; k += 2) { const id = l[k] * 4096 + l[k + 1]; if (!roads[l[k]].on || seen.has(id)) continue; seen.add(id); list.push([l[k], l[k + 1]]); } } list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const q = { walls: m.walls && m.walls.length ? m.walls : null, paths: m.paths && m.paths.length ? m.paths : null, decks: m.decks && m.decks.length ? m.decks : null, ponds: m.ponds && m.ponds.length ? m.ponds : null, chan: m.chan, chanW: m.chanW, patch: m.patch, pi: 0, seg: null }, B = 8, bs = n / B; let k;
  for (let bj = 0; bj < B; bj++) for (let bi = 0; bi < B; bi++) { // small blocks, each with only the streets that reach it
    const cx = x0 + (bi + 0.5) * bs * f, cz = z0 + (bj + 0.5) * bs * f, R = bs * f * 0.72, L = SEG; L.length = 0; for (const [ri, i] of list) { const r = roads[ri], p = r.p, ax = p[i], az = p[i + 2], dx = p[i + 3] - ax, dz = p[i + 5] - az, t = clamp(((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); if (hypot(cx - ax - dx * t, cz - az - dz * t) < R + r.on.hw + r.ww + 4) L.push(ri, i); } q.seg = L;
    for (let jj = 0; jj < bs; jj++) for (let ii = 0; ii < bs; ii++) { const a = bi * bs + ii, b = bj * bs + jj; k = (b * n + a) * 4; q.pi = b * n + a; const x = x0 + (a + 0.5) * f, z = z0 + (b + 0.5) * f;
      if (sub === 1) { at(x, z, q, f, o); out[k] = o[0]; out[k + 1] = o[1]; out[k + 2] = o[2]; out[k + 3] = o[3]; }
      else { let c = 0, v = 0; for (const [u, w] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) { at(x + u * f, z + w * f, q, f * 0.5, o); if (o[0] < -8) { v++; continue; } c++; out[k] += o[0]; out[k + 1] += o[1]; out[k + 2] += o[2]; out[k + 3] += o[3]; } if (c) { out[k] /= c; out[k + 1] /= c; out[k + 2] /= c; out[k + 3] /= c; } if (v > 1) { out[k] = -9; out[k + 1] = 0; } } } }
  return out;
}

// ---------------------------------------------------------------- bridge decks: the same streets, on a strip of their own
function bridge(m) { // d = nu points across for each of ns steps along: x, z, top, depth, packed, dirt
  const r = roads[m.i]; if (!r.on || r.on.hw + r.ww < 0.6) return null; const W = r.on.hw + r.ww - 0.06, ns = max(2, min(400, Math.ceil(r.len / 0.7) + 1)), nu = min(61, Math.ceil(2 * W / 0.24) + 1), d = new Float32Array(ns * nu * 6), seg = [], o = [0, 0, 0, 0], q = { bridge: true, only: m.i, y: 0, g: 0, seg, walls: null, paths: null, decks: null, ponds: null, chan: null }; { let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let i = 0; i < r.p.length; i += 3) { a0 = min(a0, r.p[i]); a1 = max(a1, r.p[i]); b0 = min(b0, r.p[i + 2]); b1 = max(b1, r.p[i + 2]); } const L = [], had = new Set(); for (let a = floor((a0 - W) / G); a <= floor((a1 + W) / G); a++) for (let b = floor((b0 - W) / G); b <= floor((b1 + W) / G); b++) { const l = grid.get(a * 100003 + b); if (l) for (let k = 0; k < l.length; k += 2) { const id = l[k] * 4096 + l[k + 1]; if (!roads[l[k]].on || had.has(id)) continue; had.add(id); L.push([l[k], l[k + 1]]); } } L.sort((a, b) => a[0] - b[0] || a[1] - b[1]); for (const e of L) seg.push(e[0], e[1]); } // the streets that meet it at the ends keep their mouths open
  for (let a = 0, k = 0; a < ns; a++) { const s = r.len * a / (ns - 1); let i = 0; const n = r.p.length / 3; while (i < n - 2 && r.s[i + 1] < s) i++; const t = clamp((s - r.s[i]) / (r.s[i + 1] - r.s[i] || 1e-6), 0, 1), p = r.p, b = i * 3, dx = p[b + 3] - p[b], dz = p[b + 5] - p[b + 2], l = hypot(dx, dz) || 1, x = p[b] + dx * t, z = p[b + 2] + dz * t; q.y = p[b + 1] + (p[b + 4] - p[b + 1]) * t;
    for (let c = 0; c < nu; c++, k += 6) { const v = (c / (nu - 1) * 2 - 1) * W, X = x - dz / l * v, Z = z + dx / l * v; q.g = q.y + (abs(v) > r.on.hw ? (S.era < r.we ? 0.02 : 0.155) : 0); at(X, Z, q, 0.3, o); const e = c === 0 || c === nu - 1 ? 0 : 1; d[k] = X; d[k + 1] = Z; d[k + 2] = o[0] - o[1] * (1 - e); d[k + 3] = o[1] * e; d[k + 4] = o[2]; d[k + 5] = o[3]; } }
  return { d, ns, nu };
}

// ---------------------------------------------------------------- caps
// Take every surface that faces up, lift a copy of it by the snow, and close the open edges. A narrow
// thing holds little: aCap = [lift 0..1, most it can hold in meters, slope 0..1, 1 on the side]
const ROOF = new Set([12, 13]), SKIP = new Set([14, 16, 22, 26]);   // iron rails are drawn with holes, slabs lie under the ground snow
const KROOF = new Set([4, 5, 9, 23]); // roof patterns of the place kit
function cap(m) {
  const { P, N, I, L, C: M } = m, skip = m.skip ? new Set(m.skip) : SKIP, roof = m.skip ? KROOF : ROOF, nT = I.length / 3, stride = N.length / (P.length / 3), ns = m.norm, keep = [], wd = [], key = (i) => Math.round(P[i * 3] * 50) + ',' + Math.round(P[i * 3 + 1] * 50) + ',' + Math.round(P[i * 3 + 2] * 50), edges = new Map(), K = new Array(P.length / 3);
  const turned = new Set(); if (m.skip) for (let t = 0; t < nT; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2]; if (!KROOF.has(M[a * 4]) || (N[a * stride + 1] * ns > -0.34 && !turned.has(a))) continue; turned.add(a).add(b).add(c); I[t * 3 + 1] = c; I[t * 3 + 2] = b; for (const i of [a, b, c]) if (N[i * stride + 1] < 0) for (let k = 0; k < 3; k++) N[i * stride + k] *= -1; } // some kit roofs are stored upside down
  const k3 = (i) => K[i] || (K[i] = key(i) + (L ? '|' + L[i * 2] + '|' + L[i * 2 + 1] : ''));
  for (let t = 0; t < nT; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2]; if ((N[a * stride + 1] + N[b * stride + 1] + N[c * stride + 1]) * ns / 3 < 0.34) continue; const mat = M ? M[a * 4] : -1; if (skip.has(mat)) continue;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2], ar = hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), lg = max(hypot(ux, uy, uz), hypot(vx, vy, vz), hypot(ux - vx, uy - vy, uz - vz)); if (ar < 1e-5) continue; const w = ar / lg; if (w < (m.thin || 0.05)) continue;
    keep.push(t); wd.push(roof.has(mat) ? 9 : mat === 15 && !m.skip ? min(0.05, w) : clamp(w * 1.7, 0.02, 9));
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const s = k3(p), e = k3(q), k = s < e ? s + '/' + e : e + '/' + s; edges.set(k, (edges.get(k) || 0) + 1); }
  }
  if (!keep.length) return null; let ne = 0; for (const v of edges.values()) if (v === 1) ne++; const nv = keep.length * 3 + ne * 6, oP = new Float32Array(nv * 3), oN = new Int8Array(nv * 4), oC = new Float32Array(nv * 3), oL = L ? new Uint16Array(nv * 2) : null, oI = new Uint32Array(keep.length * 3 + ne * 12); let v = 0, ii = 0;
  const put = (i, lift, hold, nx, ny, nz, push) => { oP[v * 3] = P[i * 3] + nx * push; oP[v * 3 + 1] = P[i * 3 + 1]; oP[v * 3 + 2] = P[i * 3 + 2] + nz * push; oN[v * 4] = nx * 127; oN[v * 4 + 1] = ny * 127; oN[v * 4 + 2] = nz * 127; oC[v * 3] = lift; oC[v * 3 + 1] = hold; oC[v * 3 + 2] = ss(0.4, 0.86, N[i * stride + 1] * ns); if (oL) { oL[v * 2] = L[i * 2]; oL[v * 2 + 1] = L[i * 2 + 1]; } return v++; };
  keep.forEach((t, n) => {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], w = wd[n]; for (const i of [a, b, c]) oI[ii++] = put(i, 1, w, N[i * stride] * ns, N[i * stride + 1] * ns, N[i * stride + 2] * ns, 0);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const s = k3(p), e = k3(q); if (edges.get(s < e ? s + '/' + e : e + '/' + s) !== 1) continue; let nx = -(P[q * 3 + 2] - P[p * 3 + 2]), nz = P[q * 3] - P[p * 3]; const l = hypot(nx, nz); if (l < 1e-6) { nx = nz = 0; } else { nx /= l; nz /= l; } // outward of a counter-clockwise top
      const A = put(p, 0, w, nx, 0.05, nz, 0.01), B = put(q, 0, w, nx, 0.05, nz, 0.01), Cc = put(p, 0.68, w, nx * 0.85, 0.5, nz * 0.85, min(0.05, w * 0.12)), Dd = put(q, 0.68, w, nx * 0.85, 0.5, nz * 0.85, min(0.05, w * 0.12)), E = put(p, 1, w, nx * 0.4, 0.9, nz * 0.4, 0), F = put(q, 1, w, nx * 0.4, 0.9, nz * 0.4, 0); for (const u of [A, B, Dd, A, Dd, Cc, Cc, Dd, F, Cc, F, E]) oI[ii++] = u; }
  });
  return { P: oP, N: oN, C: oC, L: oL, I: oI };
}

onmessage = (e) => {
  const m = e.data;
  if (m.op === 'init') init(m); else if (m.op === 'state') state(m);
  else if (m.op === 'tile') { if (m.gen !== S.gen) { postMessage({ op: 'tile', gen: m.gen, key: m.key, lv: m.lv }); return; } const d = tile(m); postMessage({ op: 'tile', gen: m.gen, key: m.key, lv: m.lv, i: m.i, j: m.j, d }, [d.buffer]); }
  else if (m.op === 'bridge') { const c = m.gen === S.gen ? bridge(m) : null; postMessage({ op: 'bridge', gen: m.gen, i: m.i, c }, c ? [c.d.buffer] : []); }
  else if (m.op === 'cap') { const c = cap(m); postMessage({ op: 'cap', id: m.id, c }, c ? [c.P.buffer, c.N.buffer, c.C.buffer, c.I.buffer, ...(c.L ? [c.L.buffer] : [])] : []); }
};
