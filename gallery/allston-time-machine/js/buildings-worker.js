// Fetches building chunks and builds their geometry away from the main thread.
import './fetch.js';
import { Builder, Geo, M, clean, inside } from './buildings-gen.js';
import { FROM, TO, walkWidth, FOOTY, minusLife } from './config.js';

let old = false, T, base, roads, grid, builder, excl = [], ox = 0, oz = 0, size = 250;
const cache = new Map();
const ground = (x, z) => { const f = T.cell, W = T.w; let a = (x - T.x0) / f, b = (z - T.z0) / f; a = a < 0 ? 0 : a > W - 1.001 ? W - 1.001 : a; b = b < 0 ? 0 : b > T.h - 1.001 ? T.h - 1.001 : b; const i = a | 0, j = b | 0, u = a - i, v = b - j, q = j * W + i, H = old && T.H2 ? T.H2 : T.H; return (H[q] * (1 - u) + H[q + 1] * u) * (1 - v) + (H[q + W] * (1 - u) + H[q + W + 1] * u) * v; };
const C = 40, key = (i, j) => i * 100003 + j;
function indexRoads() {
  grid = new Map();
  roads.forEach((r, ri) => { if (r.b || FOOTY.has(r.k) || r.k === 'motorway') return; const p = r.p; for (let i = 0; i + 5 < p.length; i += 3) for (let a = Math.floor((Math.min(p[i], p[i + 3]) - 30) / C); a <= Math.floor((Math.max(p[i], p[i + 3]) + 30) / C); a++) for (let b = Math.floor((Math.min(p[i + 2], p[i + 5]) - 30) / C); b <= Math.floor((Math.max(p[i + 2], p[i + 5]) + 30) / C); b++) { const k = key(a, b); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(ri, i); } });
}
function nearRoad(x, z, name) {
  const l = grid.get(key(Math.floor(x / C), Math.floor(z / C))); if (!l) return null; let best = null, bs = 1e9;
  for (let m = 0; m < l.length; m += 2) { const r = roads[l[m]], p = r.p, i = l[m + 1], ax = p[i], az = p[i + 2], dx = p[i + 3] - ax, dz = p[i + 5] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz), nm = !!(name && r.n && r.n.toLowerCase().startsWith(name)), s = d - r.w / 2 - (nm ? 12 : 0) + (r.k === 'service' ? 8 : 0); if (s < bs) { bs = s; best = { x: px, z: pz, d, hw: r.w / 2 + walkWidth(r), named: nm }; } }
  return best;
}
const lives = (b, cx, cz) => { let L = [[FROM(b.from), TO(b.to)]]; for (const e of excl) if (inside(e.q, cx, cz)) L = L.flatMap(([a, c]) => minusLife(a, c, e.from, e.to)); return L; };
async function chunk(id) {
  let c = cache.get(id); if (c) return c;
  try { const r = await fetch(base + 'chunks/' + id + '.json'); if (!r.ok) throw new Error(r.status); c = await r.json(); } catch (e) { postMessage({ op: 'warn', text: 'chunk ' + id + ': ' + e.message }); return { b: [], t: [], lost: true }; }   // not kept, so it can be asked for again
  c.b = (c.b || []).filter((b) => b && b.p && b.p.length >= 6 && b.h > 0); cache.set(id, c); return c;
}
function planned(c) { if (!c.plans) c.plans = c.b.map((b) => { try { era(b); return builder.plan(b); } catch (e) { return null; } }); return c.plans; }
const era = (b) => { old = TO(b.to) <= T.pike + 6; };   // buildings gone by the Turnpike stand on the older ground
const xfer = (m) => Object.values(m).filter((a) => a && a.buffer).map((a) => a.buffer);

// Index ranges, five numbers each: first, count, from, to, tag. The main thread draws only the ranges that stand this
// year. In the far version the trim and chimneys go to a range of their own, left out where they are too small to see.
function mark(g, s, L, tag, split, out) {
  const n = g.ni - s; if (n <= 0) return; let k = n; const I = g.I;
  if (split) { const big = [], small = []; for (let i = s; i < g.ni; i += 3) { const m = g.C[I[i] * 4]; (m === M.trim || m === M.chimney ? small : big).push(I[i], I[i + 1], I[i + 2]); } I.set(big, s); I.set(small, s + big.length); k = big.length; }
  if (k) out.push(s, k, L[0], L[1], tag); if (k < n) out.push(s + k, n - k, L[0], L[1], tag + 1);
}
let chain = Promise.resolve();
onmessage = (e) => { chain = chain.then(() => handle(e.data)).catch((err) => postMessage({ op: 'warn', text: 'building worker: ' + (err.stack || err.message) })); };
async function handle(m) {
  if (m.op === 'init') { T = m.terrain; base = m.base; roads = m.roads; ox = m.ox; oz = m.oz; size = m.size; excl = m.excl.map((e) => ({ ...e, q: clean(e.poly) })); indexRoads(); builder = new Builder({ ground, nearRoad }); }
  else if (m.op === 'exclude') excl.push({ ...m.e, q: clean(m.e.poly) });
  else if (m.op === 'far') {
    const g = new Geo(16384), info = {}, runs = [];
    for (const id of m.ids) { const c = await chunk(id), [cx, cz] = id.split('_').map(Number), k = [cx - ox, cz - oz], P = planned(c), hits = [];
      P.forEach((o) => { if (!o) return; era(o.b); for (const L of lives(o.b, o.cx, o.cz)) { const s = g.ni; builder.build(o, g, L, k, false, {}); mark(g, s, L, m.ids.indexOf(id) * 2, true, runs); hits.push({ id: o.b.id, q: o.q.flat(), from: L[0], to: L[1], y0: o.gMin - 1, y1: o.fy + o.H + 0.5, a: o.b.a, n: o.b.n, k: o.b.k, h: o.b.h, by: o.b.from, c: o.b.c }); } });
      info[id] = { hits, trees: c.t || [], lost: c.lost }; }
    const G = g.pack(); postMessage({ op: 'far', key: m.key, G, info, runs, ids: m.ids }, xfer(G));
  } else if (m.op === 'near') {
    const g = new Geo(65536), c = await chunk(m.id), [cx, cz] = m.id.split('_').map(Number), P = planned(c), stand = [], bush = [], runs = []; if (c.lost) { postMessage({ op: 'lost', id: m.id }); return; }
    const free = (x, z, me) => !P.some((o) => o && o.b !== me && Math.abs(o.cx - x) < 40 && Math.abs(o.cz - z) < 40 && inside(o.q, x, z));
    P.forEach((o) => { if (o) era(o.b); if (o) for (const L of lives(o.b, o.cx, o.cz)) { const s = g.ni; builder.build(o, g, L, [cx - ox, cz - oz], true, { stand, free, bush }); mark(g, s, L, 0, false, runs); } });
    const G = g.pack(); postMessage({ op: 'near', id: m.id, gen: m.gen, G, stand, bush, runs }, xfer(G));
  }
}
