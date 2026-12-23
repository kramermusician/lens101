// The vehicles: which ones run in each year, when they come, how they move, stop, open their doors and
// wait for each other. Paths and tracks come from tracks.js, models from models/rail.js and models/bus.js.
//
//   G.transit.vehicles            [{id, line, x, y, z, h, v, L, W, ...}]
//   G.transit.next(x, z)          the soonest vehicle near a point
//   G.transit.takeMeThere(r)      put the player at that stop, ready to board. r comes from next()
//   G.transit.board(line, ti, k)  a vehicle standing at stop k with its doors open (used by "take me there")
//   G.transit.bring(R, stop)      the next vehicle of a run, moved to about 5 seconds before a stop
//   G.transit.hurry(test, limit)  run the clock forward until test() is true
import * as THREE from 'three';
import { loadTransit, settleAll, alive, WIRE } from './tracks.js';
import { RAIL, poseRig, flatten } from './models/rail.js';
import { BUS } from './models/bus.js';
import { opaqueMat } from './models/kit.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), STEP = 4, { atan2, cos, sin, hypot, min, max, sqrt, floor, ceil, PI } = Math;
const ease = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, MIDSTREET = new Set(['bus1925', 'bus1950', 'bus1975', 'rts', 'bus2025', 'minibus', 'trackless', 'omnibus', 'plowtruck', 'horseplow']); // these can steer round a parked car
const rand = (n) => { const v = sin(n * 127.1 + 11.7) * 43758.5453; return v - floor(v); };

// ---------------------------------------------------------------- which model, how fast
// [top speed, acceleration, braking, sideways limit], m/s and m/s2. Estimated from published top speeds and usual practice
const DRIVE = { omnibus: [2.6, 0.4, 0.6, 0.5], horsecar: [2.8, 0.4, 0.6, 0.5], electric: [7, 0.7, 0.9, 0.8], center: [9, 0.8, 1.0, 0.9], type5: [9, 0.8, 1.0, 0.9], pcc: [12, 1.2, 1.2, 1.0], lrv: [13, 1.1, 1.1, 1.0], bus: [10, 1.0, 1.1, 1.1], oldbus: [8, 0.8, 1.0, 1.0], steam: [15, 0.3, 0.5, 1], early: [10, 0.25, 0.4, 1], diesel: [20, 0.35, 0.55, 1], freight: [4.5, 0.2, 0.4, 1], plow: [5, 0.6, 0.9, 0.7] };
function kindOf(l, year) {
  const v = l.vehicle; if (/freight/.test(l.id)) return year < 1951 ? ['steam'] : ['diesel']; if (l.mode === 'omnibus') return ['omnibus']; if (l.mode === 'horsecar') return ['horsecar']; if (l.mode === 'trackless') return ['trackless'];
  if (l.mode === 'rail') return /RDC or/.test(v) ? ['rdc'] : /steam|4-4-0/i.test(v) ? ['steam'] : /Amtrak/.test(v) ? ['diesel'] : ['commuter'];
  if (l.mode === 'lightrail') return year >= 2007 ? ['type7', 'type8'] : year >= 1987 ? ['type7', 'type7'] : ['boeing', 'boeing'];
  if (l.mode === 'streetcar') return /center-entrance cars, usually/.test(v) ? ['center', 'center', 'center'] : /PCC/.test(v) ? ['pcc'] : /Type 5/.test(v) ? ['type5'] : ['electric'];
  return /Twin Coach/.test(v) ? ['minibus'] : /motor bus/.test(v) ? ['bus1925'] : year < 1962 ? ['bus1950'] : /RTS/.test(v) ? ['rts'] : /New Flyer/.test(v) ? ['bus2025'] : ['bus1975'];
}
const driveOf = (l, k, y) => DRIVE[/freight/.test(l.id) ? 'freight' : k === 'steam' && y < 1867 ? 'early' : { boeing: 'lrv', type7: 'lrv', type8: 'lrv', rdc: 'diesel', commuter: 'diesel', bus1925: 'oldbus', bus1950: 'bus', trackless: 'bus', minibus: 'oldbus', bus1975: 'bus', rts: 'bus', bus2025: 'bus' }[k] || k];
const PLAIN = { omnibus: 'horse omnibus', horsecar: 'horsecar', electric: 'electric streetcar', center: 'center-entrance streetcar', type5: 'Type 5 streetcar', pcc: 'PCC streetcar', boeing: 'light rail train', type7: 'light rail train', type8: 'light rail train', steam: 'steam train', rdc: 'rail diesel car', diesel: 'diesel train', commuter: 'commuter train', trackless: 'trackless trolley', bus1925: 'motor bus', bus1950: 'bus', bus1975: 'bus', rts: 'bus', bus2025: 'bus', minibus: 'minibus', plowcar: 'snow plow car', plowtruck: 'plow truck', horseplow: 'horse plow' };
// the short name on the sign and in the panel; buses before the late 1960s showed a destination, not a number
export function shortName(l, y) { const n = /^(\d{2,3})\b/.exec(l.name); if (n && y >= 1967) return n[1]; if (/^a-/.test(l.id)) return 'Watertown car'; if (/^b-/.test(l.id)) return y >= 1967 ? 'Green Line B' : 'Commonwealth Avenue car'; if (/^c-/.test(l.id)) return y >= 1967 ? 'Green Line C' : 'Beacon Street car'; if (/^d-/.test(l.id)) return 'Green Line D'; return l.name.split(/[:(,]/)[0].split(' - ')[0].trim(); }
const signOf = (l, to, y) => { const n = shortName(l, y); return (/^\d+$/.test(n) ? n + '  ' : /Green Line (.)/.test(n) ? n.slice(-1) + '  ' : '') + String(to || '').toUpperCase(); };

// ---------------------------------------------------------------- where paths touch
// follow: for a pair (p, q) that share a lane, where on p each sample of q lies. zones: places only one path may use at a time.
function meetings(paths, wide) {
  const near = new Map(), key = (x, z) => floor(x / 8) * 100003 + floor(z / 8), H = new Map();
  for (const P of paths) { P.D ||= Float32Array.from({ length: P.m }, (_, i) => { const a = max(0, i - 1), b = min(P.m - 1, i + 1); return atan2(-(P.Z[b] - P.Z[a]), P.X[b] - P.X[a]); }); P.K ||= Float32Array.from({ length: P.m }, (_, i) => { let d = Math.abs(P.D[min(P.m - 1, i + 1)] - P.D[max(0, i - 1)]); if (d > PI) d = 2 * PI - d; return min(1.2, d / (2 * STEP) * 24); }); H.set(P, near.size); for (let i = 0; i < P.m; i++) { const k = key(P.X[i], P.Z[i]); let l = near.get(k); if (!l) near.set(k, l = []); l.push(P, i); } }
  const follow = new Map(), zones = []; const raw = new Map();
  for (const P of paths) for (let i = 0; i < P.m; i++) {
    const x = P.X[i], z = P.Z[i], best = new Map(); const gx = floor(x / 8), gz = floor(z / 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = near.get((gx + a) * 100003 + gz + b); if (l) for (let k = 0; k < l.length; k += 2) { const Q = l[k], j = l[k + 1]; if (Q === P && Math.abs(i - j) < 30) continue; if (Math.abs(Q.Y[j] - P.Y[i]) > 3.6) continue; const d = hypot(Q.X[j] - x, Q.Z[j] - z); if (d > 7) continue; const c = cos(Q.D[j]), s = -sin(Q.D[j]), ax = x - Q.X[j], az = z - Q.Z[j], al = ax * c + az * s, la = Math.abs(ax * -s + az * c), aa = Math.abs(al); if (aa > 3.2) continue; const o = best.get(Q); if (!o || la + aa * 0.2 < o.d) best.set(Q, { d: la + aa * 0.2, la, j, s: clamp(j * STEP + al, 0, Q.len) }); } }
    for (const [Q, o] of best) {
      let dh = Math.abs(P.D[i] - Q.D[o.j]) % (2 * PI); if (dh > PI) dh = 2 * PI - dh; const same = dh < 0.6 && Q !== P; if (o.la > (wide.get(P) + wide.get(Q)) / 2 + (min(dh, PI - dh) > 0.25 ? 0.75 : 0.2 + P.K[i] + Q.K[o.j])) continue;
      const k = P.id + '|' + Q.id; if (same) { let m = follow.get(k); if (!m) follow.set(k, m = { P, Q, at: new Float32Array(Q.m).fill(-1), on: new Uint8Array(P.m) }); m.on[i] = 1; m.at[o.j] = m.at[o.j] < 0 ? i * STEP : max(m.at[o.j], i * STEP); }
      else { let l = raw.get(k); if (!l) raw.set(k, l = { P, Q, at: [] }); l.at.push([i * STEP, o.s]); }
    }
  }
  // crossings and opposite lanes that are too close
  for (const [k, r] of raw) { if (r.P.id > r.Q.id) continue; const L = r.P === r.Q ? r.at.filter((q) => q[0] < q[1]) : r.at; if (!L.length) continue; let run = [L[0]]; const flush = () => { const a = run.map((q) => q[0]), b = run.map((q) => q[1]); zones.push({ A: r.P, B: r.Q, a: [min(...a) - 4, max(...a) + 4], b: [min(...b) - 4, max(...b) + 4] }); }; for (let i = 1; i < L.length; i++) { const e = L[i], p = run.at(-1); if (e[0] - p[0] < 14 && Math.abs(e[1] - p[1]) < 30) run.push(e); else { flush(); run = [e]; } } flush(); }
  // places where two lanes become one
  for (const [k, m] of follow) { if (m.P.id > m.Q.id) continue; const o = follow.get(m.Q.id + '|' + m.P.id); if (!o) continue; for (let i = 1; i < m.P.m; i++) if (m.on[i] && !m.on[i - 1]) { let j = -1, bd = 1e9; for (let q = 0; q < m.Q.m; q++) { if (m.at[q] < 0) continue; const d = Math.abs(m.at[q] - i * STEP); if (d < bd) { bd = d; j = q; } } if (j < 3 || bd > 12) continue; zones.push({ A: m.P, B: m.Q, a: [i * STEP - 5, i * STEP + 6], b: [j * STEP - 5, j * STEP + 6], merge: true }); } }
  // stitch the holes that sampling leaves in the lane maps
  for (const m of follow.values()) { let last = -1; for (let q = 0; q < m.Q.m; q++) if (m.at[q] >= 0) { if (last >= 0 && q - last > 1 && q - last < 5) for (let w = last + 1; w < q; w++) m.at[w] = m.at[last] + (m.at[q] - m.at[last]) * (w - last) / (q - last); last = q; } }
  // overlapping zones of the same two paths become one
  const out = []; for (const z of zones) { const o = out.find((q) => q.A === z.A && q.B === z.B && z.a[0] < q.a[1] && q.a[0] < z.a[1] && z.b[0] < q.b[1] && q.b[0] < z.b[1] && !q.merge === !z.merge); if (o) { o.a = [min(o.a[0], z.a[0]), max(o.a[1], z.a[1])]; o.b = [min(o.b[0], z.b[0]), max(o.b[1], z.b[1])]; } else out.push(z); }
  const by = new Map(); out.forEach((z, i) => { z.id = i; z.held = new Map(); for (const [P, e] of [[z.A, z.a], [z.B, z.b]]) { let l = by.get(P); if (!l) by.set(P, l = []); l.push({ z, a: e[0], b: e[1] }); } }); for (const l of by.values()) l.sort((p, q) => p.a - q.a);
  const lead = new Map(); for (const m of follow.values()) { let l = lead.get(m.P); if (!l) lead.set(m.P, l = []); l.push(m); } return { zones: out, by, lead };
}

// top speed along a path, and the time to run it
function profile(P, D, limits, slow) {
  const n = P.m, v = new Float32Array(n), t = new Float32Array(n), [top, , br, lat] = D; for (let i = 0; i < n; i++) { const a = max(0, i - 2), b = min(n - 1, i + 2), ax = P.X[i] - P.X[a], az = P.Z[i] - P.Z[a], bx = P.X[b] - P.X[i], bz = P.Z[b] - P.Z[i], la = hypot(ax, az), lb = hypot(bx, bz); let k = 0; if (la > 1 && lb > 1) { const ang = Math.abs(atan2(ax * bz - az * bx, ax * bx + az * bz)); k = ang / ((la + lb) / 2); } const pike = P.kind(i * STEP) === 'pike'; v[i] = max(1.4, min((pike ? 24 : top) * slow, k > 1e-4 ? sqrt(lat * slow / k) : 99)); }
  for (let i = n - 2; i >= 0; i--) v[i] = min(v[i], sqrt(v[i + 1] ** 2 + 2 * br * 0.8 * STEP)); for (let i = 1; i < n; i++) t[i] = t[i - 1] + STEP * 2 / (v[i] + v[i - 1]); return { v, t };
}
const look = (A, s) => { const f = clamp(s / STEP, 0, A.length - 1.001), i = floor(f); return A[i] + (A[i + 1] - A[i]) * (f - i); };

class Transit {
  constructor(G, D) { this.G = G; this.D = D; this.vehicles = []; this.year = null; this.time = 0; this.ids = 1; this.stats = { stuck: 0, spawned: 0 }; this.group = new THREE.Group(); this.group.name = 'transit vehicles'; G.scene.add(this.group); (G.mirrorHide = G.mirrorHide || []).push(this.group); this.far = new Map(); this.pool = []; this.len = new Map(); this.meet = new Map(); this.smoke = makeSmoke(this.group); this.fresh = true; }
  // ---------------- the timetable for a year
  setYear(y) {
    this.year = y; this.snowKey = this.snowId(); const D = this.D; for (const v of [...this.vehicles]) if (!v.keep) this.drop(v); this.vehicles = []; const deep = this.G.snow ? this.G.snow.inches || 0 : 0; this.slow = deep ? clamp(0.8 - deep * 0.012, 0.45, 0.8) : 1; this.thin = deep ? 1 + min(1.5, deep / 16) : 1;
    this.lines = D.lines.filter((l) => alive(l, y)); this.runs = []; const wide = new Map(), paths = new Set();
    for (const l of this.lines) l.tracks.forEach((t, ti) => { const P = D.path[t.path], kinds = kindOf(l, y), drive = driveOf(l, kinds[0], y); paths.add(P); wide.set(P, max(wide.get(P) || 0, l.mode === 'rail' ? 3.05 : l.dims ? l.dims[1] : 2.6)); const R = { l, t, ti, P, kinds, drive, prof: profile(P, drive, null, this.slow), head: max(60, l.headway * 60 * this.thin), n: 0, rail: l.mode === 'rail' }; R.stops = t.stops.map((s, i) => ({ ...s, i, s: clamp(s.s + (R.rail ? 24 : 0.5), 8, P.len - 0.5) })).sort((a, b) => a.s - b.s); { const e = P.at(P.len, {}); R.edge = !this.G.world.inBounds(e.x, e.z, 40) && !(R.stops.length && P.len - R.stops.at(-1).s < 25); } this.runs.push(R); });
    const key = y; if (!this.meet.has(key)) this.meet.set(key, meetings([...paths], wide)); this.M = this.meet.get(key); for (const z of this.M.zones) z.held.clear();
    // plows, in the years that had them
    if (deep) this.addPlows(y); for (const R of this.runs) this.prewarm(R); this.year = y; this.fresh = true;
  }
  addPlows(y) {
    const want = [['streetcar', y >= 1890 ? 'plowcar' : null], ['horsecar', 'horseplow'], ['omnibus', 'horseplow'], ['bus', 'plowtruck'], ['trackless', 'plowtruck']]; for (const R of [...this.runs]) { const w = want.find((q) => q[0] === R.l.mode); if (!w || !w[1] || (w[0] === 'bus' && rand(R.ti + R.l.id.length * 7 + y) > 0.5)) continue; this.runs.push({ ...R, kinds: [w[1]], drive: DRIVE.plow, prof: profile(R.P, DRIVE.plow, null, 1), head: 1500, stops: [], plow: true, n: 0 }); }
  }
  snowId() { const s = this.G.snow; return s ? s.id + ':' + s.inches : ''; }
  unitLen(k) { let e = this.len.get(k + this.year); if (!e) { const v = this.make(k, { lod: 1, riders: 0 }); e = { L: v.userData.rig.len, W: v.userData.W, front: v.userData.front }; this.len.set(k + this.year, e); v.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); } return e; }
  make(k, o = {}) { const opt = { year: this.year, winter: !!this.G.snow, ...o }; if (k === 'omnibus' && this.G.snow) opt.runners = true; return (RAIL[k] || BUS[k])(THREE, opt); }
  add(R, s, v0) {
    const units = []; let off = 0; for (const k of R.kinds) { const e = this.unitLen(k); units.push({ k, off, L: e.L }); off += e.L + (R.kinds.length > 1 ? 0.55 : 0); } const L = off - (R.kinds.length > 1 ? 0.55 : 0), id = this.ids++, to = R.t.to2 && s > R.t.turn ? R.t.to2 : R.t.to;
    const v = { id, R, line: R.l, ti: R.ti, P: R.P, s, v: v0 ?? look(R.prof.v, s) * 0.6, L, W: this.unitLen(R.kinds[0]).W, units, to, roll: 0, state: 'run', wait: 0, doors: 0, side: 1, k: 0, holds: new Set(), still: 0, x: 0, y: 0, z: 0, h: 0, seed: id, kind: R.kinds[0], plain: PLAIN[R.kinds[0]], fade: 1, dodge: null, dodgeT: 0 };
    v.pos = (q, o) => { v.P.at(q, o); if (v.dodge) { const l = this.offset(v, q); if (l) { const h = v.P.dir(q); o.x += sin(h) * l; o.z += cos(h) * l; } } return o; };
    while (v.k < R.stops.length && R.stops[v.k].s < s - 0.5) v.k++; this.pick(v); this.vehicles.push(v); this.place(v); R.n++; this.stats.spawned++; return v;
  }
  drop(v) { for (const z of v.holds) z.held.delete(v); v.holds.clear(); v.gone = true; const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1); for (const u of v.units) if (u.hero) this.release(u); }
  // the next stop this vehicle will make. Quiet stops are passed unless somebody asks
  pick(v) { const R = v.R, S = R.stops; if (R.rail || R.l.mode === 'lightrail' || v.ask) return; while (v.k < S.length - 1 && rand(v.id * 3.7 + S[v.k].i * 9.1) > 0.7 && !this.wanted(v, S[v.k])) v.k++; }
  wanted(v, st) { if (v.ride) return false; const P = this.G.player; return this.waiting && hypot(P.x - st.x, P.z - st.z) < 45; }
  // Buses move toward the middle of the street to pass a parked car. Each parked car on the way is a bump in the
  // sideways offset, a function of the distance along the path, so the back of the bus follows the front
  offset(v, q) { let a = 0, b = 0; for (const o of v.dodge.values()) { const k = o.off * o.w * ease((q - o.s + o.half + 15) / 14) * (1 - ease((q - o.s - o.half - 1) / 14)); a = max(a, k); b = min(b, k); } return a + b; }
  parkedCars() { // from traffic.js, and from the instances that the Brooks Street page draws
    if (this.parkT === this.tick) return this.parkL; this.parkT = this.tick; const L = [], T = this.G.traffic; if (T && T.parked) for (const c of T.parked) L.push(c); const g = this.G.places && this.G.places.brooks && this.G.places.brooks.group; if (g) for (const m of g.children) if (m.isInstancedMesh && /^brooks parked/.test(m.name) && m.count) { const e = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) { const k = i * 16, l = hypot(e[k], e[k + 2]) || 1; if (e[k + 12] || e[k + 14]) L.push({ x: e[k + 12], y: e[k + 13], z: e[k + 14], c: e[k] / l, sn: -e[k + 2] / l, L: 4.9, w: 1.85 }); } } return (this.parkL = L);
  }
  steer(v, dt) {
    if (!MIDSTREET.has(v.kind) || !v.near) return; const D = v.dodge ||= new Map(); for (const [k, o] of D) { o.w = min(1, o.w + dt * 0.4); if (o.s + o.half + 16 < v.s - v.L) D.delete(k); } if ((v.dodgeT -= dt) > 0) return; v.dodgeT = 0.5; const a = {};
    for (const c of this.parkedCars()) { if (hypot(c.x - v.x, c.z - v.z) > 75 || Math.abs(c.y - v.y) > 4) continue; const key = Math.round(c.x) + '_' + Math.round(c.z); if (D.has(key)) continue; let bd = 7, bs = 0; for (let q = v.s - v.L; q < v.s + 70; q += 2) { v.P.at(q, a); const d = hypot(a.x - c.x, a.z - c.z); if (d < bd) { bd = d; bs = q; } } if (bd >= 7) continue; v.P.at(bs, a); const h = v.P.dir(bs), la = (c.x - a.x) * sin(h) + (c.z - a.z) * cos(h), e = Math.abs(cos(h) * c.c + sin(h) * c.sn), f = sqrt(max(0, 1 - e * e)), need = min(2.6, v.W / 2 + c.w / 2 * e + c.L / 2 * f + 0.35 - Math.abs(la)); let half = c.L / 2 * e + c.w / 2 * f; if (need <= 0.02) { /* parked on the far side: those who come the other way are squeezed toward us, so keep to the curb */ const k = min(0.6, v.W / 2 + 0.2 - (Math.abs(la) - c.w / 2 - 2.2)); if (la > -2.5 || e < 0.8 || k <= 0.02) continue; half += 9; D.set(key, { s: bs, half, off: k, w: bs - half - 15 > v.s ? 1 : 0 }); continue; } D.set(key, { s: bs, half, off: -Math.sign(la || 1) * need, w: bs - half - 15 > v.s ? 1 : 0 }); }
  }
  place(v) { const a = v.pos(v.s, {}), b = v.pos(v.s - min(v.L, 12), {}); v.x = (a.x + b.x) / 2; v.y = (a.y + b.y) / 2; v.z = (a.z + b.z) / 2; v.h = atan2(-(a.z - b.z), a.x - b.x); v.hidden = false; if (v.R.t.gaps) for (const g of v.R.t.gaps) if (v.s > g[0] && v.s - v.L < g[1]) v.hidden = true; }
  prewarm(R) {
    const T = R.prof.t, S = R.stops, dwell = 9, tot = T.at(-1) + S.length * dwell * 0.7, clock = (s) => look(T, s) + S.filter((q) => q.s < s).length * dwell * 0.7; let first = rand(R.ti * 5.3 + R.l.id.length * 1.7 + R.l.id.charCodeAt(0) + this.year) * R.head; R.due = this.time + R.head - (first % R.head); const L = R.kinds.reduce((a, k) => a + this.unitLen(k).L + 0.55, 0);
    for (let t = first; t < tot; t += R.head) { let a = 0, b = R.P.len; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; clock(m) < t ? (a = m) : (b = m); } let s = max(a, L + 1); if (s > R.P.len - 20) continue; let tries = 0; while (tries++ < 14 && !this.clear(R, s, L)) s += 14; if (tries < 14 && s < R.P.len - 20) this.add(R, s); }
  }
  // is there room for a vehicle of length L with its front at s?
  clear(R, s, L) {
    for (const e of this.M.by.get(R.P) || []) if (s + 3 > e.a && s - L - 3 < e.b) return false; const a = {}; for (const v of this.vehicles) { if (hypot(v.x - R.P.at(s, a).x, v.z - a.z) > v.L + L + 40) continue; if (v.P === R.P) { if (s - L - 12 < v.s && v.s - v.L < s + 12) return false; continue; } for (let q = 0; q <= L + 14; q += 3) { const c = R.P.at(s + 7 - q, a); for (let w = 0; w <= v.L + 4; w += 3) { const p = v.P.at(v.s + 2 - w, {}); if (hypot(p.x - c.x, p.z - c.z) < 3.1 && Math.abs(p.y - c.y) < 3.5) return false; } } } return true;
  }
  seen(x, y, z, r = 160) { const C = this.G.camera.position, d = hypot(x - C.x, z - C.z); if (d > r) return false; if (d < 25) return true; const f = this.G.camera.getWorldDirection(new THREE.Vector3()); return (x - C.x) * f.x + (z - C.z) * f.z > -5; }

  // ---------------- one step of the clock
  step(dt) {
    this.time += dt; this.tick = (this.tick || 0) + 1; const V = this.vehicles, P = this.G.player, foot = this.waiting || P.mode === 'walk' || P.mode === 'bike', car = P.body && P.mode === 'drive';
    for (const R of this.runs) if (this.time > R.due) { const L = R.kinds.reduce((a, k) => a + this.unitLen(k).L + 0.55, 0), s = L + 0.5, a = R.P.at(s, {}); const late = this.time - R.due; if (this.clear(R, s, L) && (late > 25 || this.quick || !this.seen(a.x, a.y, a.z, 150))) { const v = this.add(R, s, 0); if (!this.quick && this.seen(a.x, a.y, a.z, 170)) v.fade = 0; R.due += R.head; if (this.time - R.due > R.head) R.due = this.time + R.head * 0.5; } }
    for (const v of V) { v.lim = Infinity; this.steer(v, dt); }
    // trains choose first, then whoever has waited longest
    const order = V.slice().sort((a, b) => (b.R.rail - a.R.rail) || (b.still - a.still) || a.id - b.id); for (const v of order) this.plan(v, dt, foot || car);
    for (const v of [...V]) this.move(v, dt);
  }
  plan(v, dt, person) {
    const P = v.P, [, , br] = v.R.drive, room = v.v * v.v / (2 * br) + 14 + v.v * 0.8; let gap = Infinity; const buf = v.R.rail ? 12 : 2.2;
    // the vehicle ahead, on this path or on another path in the same lane
    for (const u of this.vehicles) { if (u === v) continue; if (u.P === P) { const g = u.s - u.L - v.s; if (u.s > v.s && g < gap) { gap = g; } } }
    const ls = this.M.lead.get(P); if (ls) for (const m of ls) for (const u of this.vehicles) { if (u.P !== m.Q || u === v) continue; const a = max(0, floor((u.s - u.L) / STEP)), b = min(m.Q.m - 1, ceil(u.s / STEP)); let best = Infinity; for (let j = a; j <= b; j++) { const at = m.at[j]; if (at >= 0) { const g = at + (j === a ? (u.s - u.L) - j * STEP : 0) - v.s; if (g > -v.L * 0.5 && g < best) best = g; } } if (best < Infinity) { if (best <= 0 && this.front(u, v)) continue; if (best < gap) gap = best; } }
    v.gap = gap; let lim = gap - buf; v.why = 'ahead';
    // junctions
    const Z = this.M.by.get(P); if (Z) {
      for (const z of [...v.holds]) { const e = z.held.get(v); if (!e || v.s - v.L > e.b + 1) { z.held.delete(v); v.holds.delete(z); } }
      for (let i = 0; i < Z.length; i++) {
        const e = Z[i]; if (v.s - v.L > e.b || v.holds.has(e.z)) continue; if (e.a - v.s > room) break; if (v.s > e.a + 0.5) { e.z.held.set(v, e); v.holds.add(e.z); continue; }
        // a chain: every zone that starts before there is room to stand clear of the last one
        const chain = [e]; let end = e.b; for (let j = i + 1; j < Z.length; j++) { const f = Z[j]; if (f.a > end + v.L + 3) break; if (!v.holds.has(f.z)) chain.push(f); end = max(end, f.b); }
        const free = chain.every((f) => { for (const [u, side] of f.z.held) if (u !== v && side !== f) return false; return true; }), exit = v.gap > end + v.L + buf - v.s || (v.gap > e.b - v.s && this.moving(v));
        const st = v.R.stops[v.k], halt = st && st.s > e.a && st.s < end + v.L && v.state === 'run' && false; if (free && exit && !halt) for (const f of chain) { f.z.held.set(v, f); v.holds.add(f.z); } else { if (e.a - v.s - 0.8 < lim) { lim = e.a - v.s - 0.8; v.why = free ? 'no room past the crossing' : 'crossing'; } break; }
      }
    }
    // somebody standing on the tracks or in the road
    const pl = this.G.player; if (person && !v.ride && hypot(pl.x - v.x, pl.z - v.z) < 70 + v.L && Math.abs(pl.y - v.y) < 3.2) { const a = {}; for (let d = 0.5; d < min(60, room + 4); d += 1) { v.pos(v.s + d, a); if (hypot(a.x - pl.x, a.z - pl.z) < v.W / 2 + 0.55) { if (d - 3 < lim) { lim = d - 3; v.why = 'person'; } break; } } }
    // cars from traffic.js. After a while the vehicle creeps on, so two drivers never wait for each other for good
    const T = this.G.traffic; if (T && T.enabled !== false && !v.R.rail && v.near) { if (v.still > 14) v.push = 6; else if (v.push > 0) v.push -= dt; const a = {}; for (const c of T.cars) { if (hypot(c.x - v.x, c.z - v.z) > 45 + v.L / 2 || Math.abs(c.y - v.y) > 3) continue; for (let d = 1; d < min(34, room); d += 1.5) { v.pos(v.s + d, a); const dx = a.x - c.x, dz = a.z - c.z, u = Math.abs(dx * c.c - dz * c.sn) - c.L / 2, w = Math.abs(dx * c.sn + dz * c.c) - c.w / 2; const oncoming = cos(c.h - v.h) < -0.5; if (oncoming && v.push > 0) break; if (max(u, w) < v.W / 2 + (oncoming ? 0.06 : v.still > 25 ? -0.3 : 0.25)) { if (d - 2 < lim) { lim = d - 2; v.why = c; } break; } } } }
    // a bus that swings out waits for one that comes the other way
    if (v.dodge && v.dodge.size && v.still < 12) { const a = {}; for (const u of this.vehicles) { if (u === v || u.P === P || u.R.rail || u.id > v.id || hypot(u.x - v.x, u.z - v.z) > 50 || cos(u.h - v.h) > -0.4 || Math.abs(u.y - v.y) > 3) continue; const c = cos(u.h), n = sin(u.h); for (let d = 1; d < min(34, room); d += 1.5) { v.pos(v.s + d, a); const dx = a.x - u.x, dz = a.z - u.z; if (Math.abs(dx * c - dz * n) < u.L / 2 + 6 && Math.abs(dx * n + dz * c) < (v.W + u.W) / 2 + 0.15) { lim = min(lim, d - 2); break; } } } }
    v.lim = lim;
  }
  front(u, v) { const c = cos(v.h), s = -sin(v.h); return (u.x - v.x) * c + (u.z - v.z) * s < 0; }
  moving(v) { let u = null, g = Infinity; for (const w of this.vehicles) if (w !== v && w.P === v.P && w.s > v.s && w.s - v.s < g) { g = w.s - v.s; u = w; } return !!u && u.v > 3 && g < 400 && u.state === 'run' && v.R.drive[0] < 8; }
  move(v, dt) {
    if (v.out) { v.fade -= dt / 1.8; if (v.fade <= 0 || !this.seen(v.x, v.y, v.z, 150)) this.drop(v); return; } if (v.fade < 1) v.fade = min(1, v.fade + dt / 1.8);
    const R = v.R, [, ac, br] = R.drive; if (v.state === 'stop') {
      v.wait -= dt; v.v = 0; const go = v.wait <= 0 && !v.hold; v.doors = clamp(v.doors + (go ? -1 : 1) * dt / 1.4, 0, 1); if (go && v.doors <= 0) { v.state = 'run'; v.at = null; v.ask = false; v.k++; if (R.t.to2 && v.s > R.t.turn - 60) v.to = R.t.to2; this.pick(v); } v.still = 0; return;
    }
    let lim = v.lim, st = R.stops[v.k]; if (!R.edge) lim = min(lim, R.P.len - v.s); if (st && !R.plow) { const d = st.s - v.s; if (d < -3) { v.k++; this.pick(v); st = null; } else { if (d < lim + 0.3) lim = min(lim, max(0, d)); if (d < 0.6 && v.v < 0.7) { v.state = 'stop'; v.at = st; v.wait = R.rail ? 26 : /light/.test(R.l.mode) ? 14 : 8 + rand(v.id + st.i) * 6; v.side = st.side || 1; v.v = 0; return; } } }
    const top = look(R.prof.v, min(v.s, R.P.len)), can = lim <= 0.05 ? 0 : sqrt(2 * br * 0.85 * lim); let want = min(top, can); if (lim > 0.05 && want < 0.35) want = min(0.35, lim); const old = v.v; v.v = want > v.v ? min(want, v.v + ac * dt) : max(want, v.v - (want < can * 0.98 && lim > 3 ? br * 1.3 : br * 3) * dt); if (lim <= 0.05) v.v = 0; const d = min((old + v.v) / 2 * dt, max(0, lim)); v.s += d; v.roll += d;
    v.still = v.v < 0.05 ? v.still + dt : 0; if (d > 0) this.place(v);
    if (R.edge && v.s > R.P.len - 1) { if (v.s > R.P.len + (v.ride ? 1 : v.L)) { if (v.ride) { v.end = 9; v.s = R.P.len + 1; v.v = 0; } else this.drop(v); } return; } // rolls on past the edge of the map
    if (v.s > R.P.len - 0.6 || (!R.stops[v.k] && v.s > R.P.len - 2)) { v.end = (v.end || 0) + dt; if (v.ride) return; if (this.quick || !this.seen(v.x, v.y, v.z, 150)) return this.drop(v); /* the last stop is in view: stand there until the player looks away, or fade when somebody needs the place */ if (v.end > 15 && (this.vehicles.some((u) => u !== v && u.still > 4 && hypot(u.x - v.x, u.z - v.z) < (u.L + v.L) / 2 + 9) || this.runs.some((q) => { if (this.time < q.due + 4) return false; const a = q.P.at(v.L, {}); return hypot(a.x - v.x, a.z - v.z) < 40; }))) v.out = true; return; }
    if (v.still > 150 && !v.ride) { this.stats.stuck++; (this.stats.where ||= []).push([this.year, R.l.id, v.ti, Math.round(v.s), Math.round(v.x), Math.round(v.z)]); if (!this.seen(v.x, v.y, v.z, 150)) this.drop(v); else if (v.still > 300) v.out = true; }
  }

  // ---------------- questions
  eta(v, st) { const S = v.R.stops, T = v.R.prof.t; if (st.s < v.s - 1 || v.out) return Infinity; if (S.indexOf(st) < v.k && st.s - v.s < v.v * v.v / (1.4 * v.R.drive[2]) + 1.5) return Infinity; let n = 0; for (const q of S) if (q.s > v.s && q.s < st.s) n++; return look(T, st.s) - look(T, v.s) + n * (v.R.rail ? 34 : 9) + (v.state === 'stop' ? max(0, v.wait) : 0); }
  // everything that will come to a place, soonest first. at: a list of [run, stop]
  coming(list) {
    const out = []; for (const [R, st] of list) { let any = 0; for (const v of this.vehicles) if (v.R === R && v.state !== 'gone') { const t = v.at === st || (v.state === 'stop' && Math.abs(v.s - st.s) < 1) ? 0 : this.eta(v, st); if (t < 1e5) { out.push({ R, st, v, t }); any++; } } const s0 = 20, due = max(0, R.due - this.time), run = look(R.prof.t, st.s) - look(R.prof.t, s0) + st.i * (R.rail ? 34 : 9); out.push({ R, st, v: null, t: due + max(0, run) }); if (!any) out.push({ R, st, v: null, t: due + run + R.head }); }
    return out.sort((a, b) => a.t - b.t);
  }
  stopsNear(x, z, r) { const L = []; for (const R of this.runs) if (!R.plow) for (const st of R.stops) { if (st === R.stops.at(-1) || R.P.len - st.s < 220) continue; /* nobody gets on where the ride ends */ const d = hypot(st.x - x, st.z - z); if (d < r) L.push({ R, st, d }); } return L.sort((a, b) => a.d - b.d); }
  // somebody waits: every vehicle that can still stop here will
  flag(R, st) { const k = R.stops.indexOf(st); for (const v of this.vehicles) if (v.R === R && v.k > k && v.state === 'run' && st.s - v.s > v.v * v.v / (1.4 * R.drive[2]) + 1.5) v.k = k; }
  // Move a vehicle to s on its path and clear the space it needs. Nothing else in the year changes
  shift(v, s, v0, to) {
    const P = v.P, a = {}, spots = []; for (let q = s - v.L - 6; q <= to + 3; q += 3) { P.at(q, a); spots.push([a.x, a.y, a.z]); } for (const u of [...this.vehicles]) { if (u === v || u.ride) continue; let hit = false; for (let w = 0; w <= u.L + 2 && !hit; w += 3) { u.pos(u.s + 1 - w, a); hit = spots.some((q) => hypot(q[0] - a.x, q[2] - a.z) < 3.3 && Math.abs(q[1] - a.y) < 3.5); } if (hit) this.drop(u); }
    const F = this.G.traffic; if (F && F.cars && F.cars.some) { for (const c of F.cars) if (spots.some((q) => hypot(q[0] - c.x, q[2] - c.z) < v.W / 2 + c.L / 2 + 0.6 && Math.abs(q[1] - c.y) < 3)) c.gone = true; /* traffic.js forgets a car that is marked gone */ F.cars = F.cars.filter((c) => !c.gone); }
    for (const z of v.holds) z.held.delete(v); v.holds.clear(); for (const e of this.M.by.get(P) || []) if (to + 3 > e.a && s - v.L < e.b) { for (const u of [...e.z.held.keys()]) if (u !== v && !u.ride) this.drop(u); if (s > e.a) { e.z.held.set(v, e); v.holds.add(e.z); } }
    v.s = s; v.v = v0; v.still = 0; v.fade = 1; v.out = false; v.end = 0; this.place(v); if (v.dodge) v.dodge.clear(); v.near = true; v.dodgeT = 0; this.steer(v, 0); if (v.dodge) for (const o of v.dodge.values()) o.w = 1; this.place(v);
  }
  bring(R, st, sec = 5) {
    const c = this.coming([[R, st]]).find((q) => q.t < 1e5), L = R.kinds.reduce((a, q) => a + this.unitLen(q).L + 0.55, 0), top = look(R.prof.v, st.s), br = R.drive[2]; let d = 0, t = 0, v0 = 0; while (t < sec && d < 90) { d += 0.25; v0 = min(max(top, look(R.prof.v, max(0, st.s - d))), sqrt(2 * br * 0.85 * d)); t += 0.25 / max(0.4, v0); }
    let s = max(L + 0.3, st.s - d), v = c && c.v; if (!v) { v = this.add(R, s, v0); R.due = this.time + R.head; } const at = st.s - s < 1.5; if (at) s = max(s, st.s); v.state = 'run'; v.at = null; v.ask = false; v.doors = 0; v.k = R.stops.indexOf(st); this.shift(v, s, at ? 0 : v0, st.s); if (R.t.to2 && v.s > R.t.turn - 60) v.to = R.t.to2; if (at) { v.state = 'stop'; v.at = st; v.wait = 14; v.side = st.side || 1; } return v;
  }
  // a place to stand near (x, z), well clear of every vehicle that passes
  clearSpot(x, z, gap = 1.7) {
    const W = this.G.world, y0 = W.groundY(x, z), N = []; for (const R of this.runs) { const P = R.P, w = this.unitLen(R.kinds[0]).W / 2 + gap; for (let i = 0; i < P.m - 1; i++) if (Math.abs(P.X[i] - x) < 26 && Math.abs(P.Z[i] - z) < 26 && Math.abs(P.Y[i] - y0) < 4) for (let q = 0; q < STEP; q++) { const o = P.at(i * STEP + q, {}); N.push(o.x, o.z, w); } }
    const ok = (a, b) => { for (let i = 0; i < N.length; i += 3) if (hypot(N[i] - a, N[i + 1] - b) < N[i + 2]) return false; return W.inBounds(a, b) && !W.hit(a, b, 0.45) && !W.isWater(a, b) && Math.abs(W.groundY(a, b) - y0) < 1.2 && !(this.G.traffic && this.G.traffic.hit && this.G.traffic.hit(a, b, 0.5)); };
    const F = this.G.furniture && this.G.furniture.items ? this.G.furniture.items().filter((o) => Math.abs(o.x - x) < 20 && Math.abs(o.z - z) < 20) : []; let best = null, bs = 1e9; for (let d = 0; d <= 14; d += 0.5) { if (best && d > bs) break; const n = d ? Math.ceil(d * 5) : 1; for (let k = 0; k < n; k++) { const a = x + cos(k / n * 2 * PI) * d, b = z + sin(k / n * 2 * PI) * d; if (!ok(a, b)) continue; const r = W.roadAt(a, b, y0 + 0.5), q = d + (r && !r.side ? 3.5 : 0) + (F.some((o) => hypot(o.x - a, o.z - b) < (/^(pole|lamp|sign)/.test(o.n) ? 3 : 1)) ? 5 : 0); /* not behind a pole */ if (q < bs) { bs = q; best = { x: a, z: b }; } } } return best || W.freeSpot(x, z, 0.5);
  }
  next(x, z) {
    const all = this.stopsNear(x, z, 4000); if (!all.length) return null; const d0 = all[0].d, L = all.filter((q) => q.d < max(60, d0 + 40)), c = this.coming(L.map((q) => [q.R, q.st]))[0], q = L.find((e) => e.R === c.R && e.st === c.st);
    return { line: this.title(c.R), name: c.R.l.name, vehicle: c.v ? c.v.plain : PLAIN[c.R.kinds[0]], stop: c.st.n, minutes: c.t / 60, dist: q.d, to: this.toward(c.R, c.st), headway: c.R.l.headway, c: c.R.l.c, id: c.R.l.id, ti: c.R.ti, k: c.st.i };
  }
  toward(R, st) { return R.t.to2 && st.s > R.t.turn - 60 ? R.t.to2 : R.t.to; }
  title(R) { return shortName(R.l, this.year); }
  listLines() { return this.lines.filter((l) => l.ride !== false).map((l) => ({ id: l.id, name: shortName(l, this.year), full: l.name, color: l.color, headway: l.headway, c: l.c, tracks: this.runs.filter((R) => R.l === l && !R.plow).map((R) => ({ ti: R.ti, to: R.t.to, to2: R.t.to2, stops: R.stops.map((s) => ({ k: s.i, n: s.n, x: s.x, z: s.z })) })) })); }
  // put a vehicle at a stop with its doors open
  board(id, ti = 0, k = 0) {
    const R = this.runs.find((q) => q.l.id === id && q.ti === ti && !q.plow) || this.runs.find((q) => q.l.id === id && !q.plow); if (!R || !R.stops.length) return null; const st = R.stops.find((s) => s.i === k) || R.stops[0]; let v = this.vehicles.find((u) => u.R === R && (u.at === st || (u.k === R.stops.indexOf(st) && st.s - u.s < 25 && st.s > u.s)));
    const L = R.kinds.reduce((a, q) => a + this.unitLen(q).L + 0.55, 0), s = max(st.s, L + 0.2);
    if (!v) { const p = R.P.at(s - L / 2, {}); for (const u of [...this.vehicles]) if (!u.ride && hypot(u.x - p.x, u.z - p.z) < (u.L + L) / 2 + 12) this.drop(u); for (const e of this.M.by.get(R.P) || []) if (s > e.a && s - L < e.b) for (const u of [...e.z.held.keys()]) if (u.P !== R.P) this.drop(u); v = this.add(R, s, 0); }
    v.s = max(v.s, s); v.k = R.stops.indexOf(st); v.at = st; v.state = 'stop'; v.v = 0; v.wait = 14; v.doors = 1; v.side = st.side || 1; if (R.t.to2 && v.s > R.t.turn - 60) v.to = R.t.to2; this.place(v); return v;
  }
  near(x, z, r) { return this.vehicles.filter((v) => !v.hidden && hypot(v.x - x, v.z - z) < r + v.L / 2); }
  hurry(test, limit = 1800) { this.quick = true; let t = 0; while (t < limit && !test()) { this.step(0.2); t += 0.2; } this.quick = false; return t; }

  // ---------------- drawing
  release(u) { const h = u.hero; if (!h) return; this.fade(h, 1); u.hero = null; h.model.visible = false; h.unit = null; }
  frame(dt) {
    const G = this.G; if (this.year !== G.year || this.snowKey !== this.snowId()) this.setYear(G.year); for (let r = min(dt, 0.25); r > 1e-5;) { const h = min(0.1, r); this.step(h); r -= h; } this.share(); this.draw(dt);
  }
  // tell traffic.js, people.js and the player's car where the street vehicles are. Only our own entries are touched
  share() {
    const M = this.G.moving = this.G.moving || [], C = this.G.player, mine = this.mine ||= []; let n = 0; for (const v of this.vehicles) { v.near = hypot(v.x - C.x, v.z - C.z) < 420; if (v.R.rail || v.hidden || !v.near) continue; const c = Math.max(1, ceil(v.L / 2.8)), a = {}, vx = cos(v.h) * v.v, vz = -sin(v.h) * v.v; for (let i = 0; i < c; i++) { const s = v.s - (i + 0.5) * v.L / c; v.pos(s, a); if (v.P.kind(s) === 'res') { const q = this.G.world.roadAt(a.x, a.z, a.y + 0.5); if (!q || Math.abs(q.y - a.y) > 0.8) continue; } const e = mine[n] ||= { x: 0, z: 0, r: 1, vx: 0, vz: 0, transit: true }; e.x = a.x; e.z = a.z; e.r = v.W / 2 + 0.15; e.vx = vx; e.vz = vz; e.on = true; n++; } }
    for (let i = 0; i < mine.length; i++) { const e = mine[i]; if (i < n) { if (!e.in) { M.push(e); e.in = true; } } else if (e.in) { const k = M.indexOf(e); if (k >= 0) M.splice(k, 1); e.in = false; } }
  }
  // a cap of snow on the roof only, taken from the faces of the model that look up near its top
  cap(m) {
    const D = m.userData, white = this.white ||= new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.95 }), list = []; m.updateMatrixWorld(true); m.traverse((o) => { if (o.isMesh && o.name !== 'sign' && !o.isInstancedMesh) list.push(o); });
    for (const o of list) { const g = o.geometry, p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count, out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(); for (let i = 0; i < n; i += 3) { const [i0, i1, i2] = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2]; a.fromBufferAttribute(p, i0).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, i1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, i2).applyMatrix4(o.matrixWorld); if (min(a.y, b.y, c.y) < (D.H || 3) * 0.86 || max(a.y, b.y, c.y) > (D.H || 3) + 0.2) continue; e.subVectors(b, a); f.subVectors(c, a); e.cross(f); if (e.lengthSq() < 1e-6 || e.normalize().y < 0.62) continue; for (const q of [i0, i1, i2]) { a.fromBufferAttribute(p, q); out.push(a.x, a.y + 0.045, a.z); } } if (!out.length) continue; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); q.computeVertexNormals(); const w = new THREE.Mesh(q, white); w.name = 'snow'; w.userData.snow = true; o.add(w); }
  }
  draw(dt) {
    const C = this.G.camera.position, q = { low: [1, 60], medium: [3, 85], high: [4, 110] }[this.G.quality] || [3, 85], L = []; for (const v of this.vehicles) { if (v.hidden && !v.ride) { v.units.forEach((u) => this.release(u)); continue; } for (const u of v.units) { const a = v.pos(v.s - u.off - u.L / 2, {}); L.push({ v, u, x: a.x, y: a.y, z: a.z, d: max(0, hypot(a.x - C.x, a.y - C.y, a.z - C.z) - u.L / 2) - (v.fade < 1 && hypot(a.x - C.x, a.z - C.z) < 175 ? 500 : 0) - (v.ride === u ? 1e4 : v.ride ? 60 : 0) - (u.hero ? 6 : 0) }); } }
    L.sort((a, b) => a.d - b.d); let made = 0, n = 0; const want = new Set(), key = (e) => e.u.k + '|' + this.year + '|' + (this.G.snow ? 1 : 0) + '|' + signOf(e.v.line, e.v.to, this.year); for (const e of L) if (n < q[0] && e.d < q[1]) { want.add(e.u); n++; } for (const e of L) if (e.u.hero && (!want.has(e.u) || e.u.hero.key !== key(e))) this.release(e.u);
    for (const e of L) { if (!want.has(e.u) || e.u.hero) continue; const k = key(e); let h = this.pool.find((p) => !p.unit && p.key === k); if (!h && made === 0) { made++; const free = this.pool.filter((p) => !p.unit); if (free.length > 5) { const o = free[0]; this.group.remove(o.model); o.model.traverse((m) => { if (m.geometry && m.name !== 'sign') m.geometry.dispose(); }); this.pool.splice(this.pool.indexOf(o), 1); } const R = e.v.R, plow = R.plow; h = { key: k, model: this.make(e.u.k, { lod: 0, seed: e.v.id, sign: plow ? undefined : signOf(e.v.line, e.v.to, this.year), riders: this.G.quality === 'low' ? 4 : undefined }) }; if (this.G.snow) this.cap(h.model); h.model.traverse((m) => { if (m.isMesh) { m.geometry.computeBoundingSphere(); /* wheels, doors and glass add nothing to the shadow of the body */ m.castShadow = m.geometry.boundingSphere.radius > 1.3 && !m.material.transparent; m.receiveShadow = true; } }); this.group.add(h.model); this.pool.push(h); } if (h) { h.unit = e.u; h.model.visible = true; e.u.hero = h; this.pool.splice(this.pool.indexOf(h), 1); this.pool.push(h); } }
    const view = this.view ||= new THREE.Frustum(), ball = this.ball ||= new THREE.Sphere(); view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.G.camera.projectionMatrix, this.G.camera.matrixWorldInverse)); for (const f of this.far.values()) { f.n = 0; f.cast = false; } const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YZX'), S = new THREE.Vector3(1, 1, 1), T = new THREE.Vector3(), a = {}, b = {};
    for (const e of L) {
      const { v, u } = e, at = v.pos; if (u.hero) { this.fade(u.hero, v.fade); const m = u.hero.model, D = m.userData; D.rig.still = v.v < 0.05; poseRig(m, at, v.s - u.off, v.roll, e.d < 70); for (const d of D.doors) d.set(!v.at || d.side === v.side || D.doors.every((o) => o.side !== v.side) ? v.doors : 0); this.wire(m, v, u, at); if (D.steam && D.smoke) this.smoke.puff(D.smoke, v, dt); continue; }
      if (e.d > 2600 || v.fade < 0.5) continue; const near = e.d < 170; if (!near) { ball.center.set(e.x, e.y + 1.5, e.z); ball.radius = u.L * 0.6; if (!view.intersectsSphere(ball)) continue; } let f = this.far.get(u.k + '|' + this.year); if (!f) { const m = this.make(u.k, { lod: 1, riders: 0 }), g = flatten(m), mat = opaqueMat(); f = { n: 0, rig: m.userData.rig.parts.map((p) => ({ f: p.f, r: p.r, lf: p.lf, lr: p.lr })), mesh: g.map((geo) => { if (!geo) return null; const im = new THREE.InstancedMesh(geo, mat, 48); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.name = 'far ' + u.k; im.userData.snow = true; this.group.add(im); return im; }) }; this.far.set(u.k + '|' + this.year, f); }
      if (f.n >= 48) continue; if (near) f.cast = true; f.rig.forEach((p, i) => { if (!f.mesh[i]) return; const s = v.s - u.off; at(s - p.f, a); at(s - p.r, b); const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, k = -p.lr / (p.lf - p.lr); T.set(b.x + dx * k, b.y + dy * k, b.z + dz * k); E.set(0, atan2(-dz, dx), atan2(dy, hypot(dx, dz))); Q.setFromEuler(E); M.compose(T, Q, S); f.mesh[i].setMatrixAt(f.n, M); }); f.n++;
    }
    for (const f of this.far.values()) for (const m of f.mesh) if (m) { m.count = f.n; m.visible = f.n > 0; m.castShadow = f.cast; if (f.n) m.instanceMatrix.needsUpdate = true; } this.smoke.frame(dt, C);
  }
  // fine grain that thins out evenly; used only where a line ends inside the map
  fade(h, k) {
    if (k >= 1) { if (h.solid) { for (const [o, m] of h.solid) { o.material.dispose(); o.material = m; } h.solid = null; } return; }
    if (!h.solid) { h.solid = []; const C = new Map(); h.model.traverse((o) => { if (!o.isMesh) return; const m = o.material; let c = C.get(m); if (!c) { c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; if (!m.transparent) c.alphaHash = true; C.set(m, c); } c.userData.base = m.opacity; h.solid.push([o, m]); o.material = c; }); }
    for (const [o] of h.solid) o.material.opacity = o.material.userData.base * max(0.001, k);
  }
  // keep the pole or pantograph on the wire through curves
  wire(m, v, u, at) { const D = m.userData; if (!D.poles && !D.panto) return; const w = {}; for (const p of D.poles || []) { if (!p.node.parent) continue; p.node.parent.updateWorldMatrix(true, false); const back = p.reach(WIRE), s = v.s - u.off - (D.front - p.x) - back; at(s, w); const q = new THREE.Vector3(w.x, w.y + WIRE, w.z).applyMatrix4(new THREE.Matrix4().copy(p.node.parent.matrixWorld).invert()); p.aim(q.y, clamp(q.z + (D.poles.length > 1 && Math.abs(p.z) > 0.05 ? Math.sign(p.z) * 0.3 : 0) - p.z, -2.5, 2.5)); } for (const p of D.panto || []) p.aim(WIRE - 0.02); }
}

// Soft puffs for steam engines
function makeSmoke(group) {
  const N = 60, c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const tex = new THREE.CanvasTexture(c), P = [];
  for (let i = 0; i < N; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, color: 0xb9b5ae })); m.visible = false; group.add(m); P.push({ m, t: 9, v: new THREE.Vector3() }); } let k = 0, acc = 0; const w = new THREE.Vector3();
  return { puff(at, v, dt) { acc += dt * (v.v > 0.3 ? 5 : 1.6); if (acc < 1) return; acc = 0; const p = P[k++ % N]; at.part.localToWorld(w.set(at.x, at.y, 0)); p.m.position.copy(w); p.t = 0; p.v.set(cos(v.h) * v.v * 0.35 + 0.4, 1.9, -sin(v.h) * v.v * 0.35); }, frame(dt) { for (const p of P) { if (p.t > 5) { p.m.visible = false; continue; } p.t += dt; p.m.visible = true; p.m.position.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - dt * 0.5); const s = 0.8 + p.t * 1.3; p.m.scale.set(s, s, s); p.m.material.opacity = 0.5 * clamp(1 - p.t / 5, 0, 1) * min(1, p.t * 5); } } };
}

export async function init(G) {
  const D = await loadTransit(G), T = new Transit(G, D); G.transit = T;
  T.takeMeThere = (r) => { if (!r || !r.id || !G.modes.transit) return false; return G.modes.transit.takeMeThere(G, r); };
  // tracks.js fits the paths to the ground first; its hook runs before this one when it is listed first
  const ground = () => settleAll(G, D);
  ground(); T.setYear(G.year); G.hooks.year.push(function transit(y) { ground(); T.setYear(y); }); G.hooks.frame.push(function transit(dt) { T.frame(dt); }); return T;
}
export default { id: 'transit', init };
