// The world in one object: loads the data, streams it around the player, changes the year, and
// answers the questions every mode asks (how high is the ground, is this water, did I hit a wall).
import * as THREE from 'three';
import { Terrain } from './terrain.js';
import { Roads } from './roads.js';
import { Buildings } from './buildings.js';
import { Trees } from './trees.js';
import { Fields } from './fields.js';
import { Grass } from './grass.js';
import { Water } from './water.js';
import { U } from './shared.js';
import { setFacadeYear } from './facades.js';
import { FROM, TO, eraIndex, minusLife } from './config.js';

const HG = 32, hk = (a, b) => a * 100003 + b;
const alive = (o, y) => FROM(o.from) <= y && y < TO(o.to);
const getJson = (u, d) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).catch((e) => { console.warn(u + ' not loaded (' + e.message + ')'); missing.add(u.split('/').pop()); return d; });
export const missing = new Set();   // data files that never came

export class World {
  constructor(G, scene, q, base) {
    this.G = G; this.scene = scene; this.q = q; this.base = base; this.year = G.year; this.waterY = 0;
    this.terrain = new Terrain(); this.roadsys = new Roads(); this.buildings = new Buildings(this, q);
    this.colliders = new Map(); this.grid = new Map(); this.stands = new Map(); this.bushes = new Map(); this.extra = []; this.extraStand = [];
    // snow.js may replace this: extra ground height from snow at a point. road = true on a street
    this.snowAt = null;
  }
  async load(progress) {
    const landP = getJson(this.base + 'landuse.json', { areas: [] }), waterP = getJson(this.base + 'water.json', { eras: [] }), transP = getJson(this.base + 'transit.json', { lines: [], paths: {} }), rp = this.roadsys.load(this.base);
    await this.terrain.load(this.base, this.q.fine || 2); this.waterY = this.terrain.waterY; progress('Paving the streets');
    this.roads = await rp; this.terrain.grade(this.roads); this.allPiers = this.roadsys.makePiers(this.terrain, this.waterY);
    this.railGrid(await transP); this.land = (await landP).areas || []; this.waterData = (await waterP).eras || [];
    this.terrain.build(this.scene, this.q.far * 1.3); this.water = new Water(this.scene, this.terrain, this.q); this.trees = new Trees(this.scene, this.q, this.bushes); this.trees.off = (x, z, a, b) => this.offRails(x, z, a, b); if (this.q.grass) this.grass = new Grass(this.scene, this.terrain, this.q.grass); this.fields = new Fields(this); this.scene.add(this.roadsys.group, this.buildings.group, this.fields.group);
    await this.buildings.load(this.base, this.roads, this.terrain);
  }

  // ---------------------------------------------------------------- questions
  // Height of what you stand on: street, sidewalk, bridge deck or bare ground, snow included.
  // yRef (optional) is the asker's own height, needed under and on bridges.
  groundY(x, z, yRef) {
    for (const f of this.G.groundPatches) { const h = this.G.safe('groundPatch', () => f(x, z, this.year), null); if (h != null && isFinite(h) && !(yRef !== undefined && h > yRef + 1.6)) return this.snowAt ? h + this.snowAt(x, z, false) : h; }
    const t = this.terrain.height(x, z), r = this.roadsys.at(x, z, this.year, yRef); let y = t;
    if (r && (r.road.b || r.y > t - 1.2)) y = r.side ? r.y + (eraIndex(this.year) < r.road.we ? 0.02 : 0.155) : r.y; return this.snowAt ? y + this.snowAt(x, z, !!r && !r.side) : y;
  }
  // Bridge piers standing this year: {x, z, nx, nz, a, b, y0, y1, from, to}. a is half the length across the
  // bridge (along nx, nz), b is half the thickness.
  get piers() { return (this.allPiers || []).filter((p) => alive(p, this.year)); }
  // Meters of air between the river surface and the lowest bridge over a point. Infinity in the open.
  bridgeClearance(x, z) { return this.roadsys.clearance(x, z, this.year, this.waterY); }
  // does a hand-built place draw this kind of thing here itself
  owned(x, z, what) { for (const d of this.G.dressed) if (d.owns.includes(what) && inRing(d.poly, x, z)) return true; return false; }
  isWater(x, z) { const T = this.terrain; if (x > T.x0 && x < T.x1 && z > T.z0 && z < T.z1 && T.height(x, z) < this.waterY - 0.03) return true; return (this.pondRings || []).some((p) => x > p.bb[0] && x < p.bb[2] && z > p.bb[1] && z < p.bb[3] && inRing(p.ring, x, z)); }
  inBounds(x, z, pad = 20) { const T = this.terrain; return x > T.x0 + pad && x < T.x1 - pad && z > T.z0 + pad && z < T.z1 - pad; }
  roadAt(x, z, yRef) { const r = this.roadsys.at(x, z, this.year, yRef); return r && !r.side ? r : null; }
  // Nearest street point. filter(road) may refuse a road. {road, x, y, z, dir, dist} or null
  nearestRoad(x, z, maxD = 400, filter) {
    let best = null, bd = maxD; for (const r of this.roads) { if (!alive(r, this.year) || (filter && !filter(r))) continue; const p = r.p; if (Math.abs(p[0] - x) > maxD + 800 || Math.abs(p[2] - z) > maxD + 800) continue; for (let i = 0; i + 5 < p.length; i += 3) { const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 2]) * dz) / (dx * dx + dz * dz || 1e-6))), qx = p[i] + dx * t, qz = p[i + 2] + dz * t, d = Math.hypot(x - qx, z - qz); if (d < bd) { bd = d; best = { road: r, x: qx, z: qz, y: p[i + 1] + (p[i + 4] - p[i + 1]) * t, dir: Math.atan2(-dz, dx), dist: d }; } } } return best;
  }
  // Building collision for a circle. Returns the push that frees it: {nx, nz, depth, b} or null.
  // y (optional) skips walls that are wholly above or below.
  hit(x, z, r = 0.3, y) {
    let best = null; const Y = this.year; for (let a = Math.floor((x - r) / HG); a <= Math.floor((x + r) / HG); a++) for (let b = Math.floor((z - r) / HG); b <= Math.floor((z + r) / HG); b++) { const l = this.grid.get(hk(a, b)); if (!l) continue; for (const c of l) {
      if (Y < c.from || Y >= c.to || x < c.bb[0] - r || x > c.bb[2] + r || z < c.bb[1] - r || z > c.bb[3] + r) continue; if (y !== undefined && (y > c.y1 || y + 1.8 < c.y0)) continue;
      const q = c.q; let d2 = 1e18, px = 0, pz = 0, ins = false, ex = 0, ez = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) { const ax = q[j], az = q[j + 1], bx = q[i], bz = q[i + 1]; if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) ins = !ins; const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9))), qx = ax + dx * t, qz = az + dz * t, e = (x - qx) ** 2 + (z - qz) ** 2; if (e < d2) { d2 = e; px = qx; pz = qz; ex = dx; ez = dz; } }
      const d = Math.sqrt(d2); if (!ins && d >= r) continue; let nx = (x - px) / (d || 1), nz = (z - pz) / (d || 1); if (d < 1e-4) { const l2 = Math.hypot(ex, ez) || 1; nx = -ez / l2; nz = ex / l2; } if (ins) { nx = -nx; nz = -nz; } const depth = ins ? d + r : r - d; if (!best || depth > best.depth) best = { nx, nz, depth, b: c };
    } } return best;
  }
  buildingAt(x, z) { const h = this.hit(x, z, 0.01); return h ? h.b : null; }   // {id, a: address, n: name, k: kind, by: year built, c}
  // Porch decks, stoops and steps a walker can climb. Height or null.
  standY(x, z, y) {
    let best = null; const see = (s) => { if (this.year < s[12] || this.year >= s[13]) return; const ax = s[0], az = s[1], ux = s[2] - ax, uz = s[3] - az, vx = s[6] - ax, vz = s[7] - az, dx = x - ax, dz = z - az, a = (dx * ux + dz * uz) / (ux * ux + uz * uz || 1), b = (dx * vx + dz * vz) / (vx * vx + vz * vz || 1); if (a < 0 || a > 1 || b < 0 || b > 1) return; const h = s[8] + (s[10] - s[8]) * b; if (h < y + 0.6 && (best === null || h > best)) best = h; };
    const s = this.buildings.size || 250, ci = Math.floor(x / s), cj = Math.floor(z / s); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const l = this.stands.get(i + '_' + j); if (l) for (const q of l) if (Math.abs(q[0] - x) < 14 && Math.abs(q[1] - z) < 14) see(q); } for (const q of this.extraStand) see(q); return best;
  }
  // A clear spot near (x, z) for a circle of radius r
  freeSpot(x, z, r = 0.5, ok = () => true) { const good = (a, b) => this.inBounds(a, b) && !this.hit(a, b, r) && !this.isWater(a, b) && ok(a, b); if (good(x, z)) return { x, z }; for (let d = 1; d < 300; d += d < 20 ? 1 : 5) for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2 + d, qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d; if (good(qx, qz)) return { x: qx, z: qz }; } return { x, z }; }

  // ---------------------------------------------------------------- for places
  // Clear generated buildings whose center is inside poly [x, z, ...] from year `from` to year `to`.
  exclude(poly, from, to) { this.buildings.exclude(poly, from, to); }
  // Solid walls for hand-built things: {q: [x, z, ...], from, to, y0, y1}
  addCollider(c) { const o = { from: 0, to: 9999, y0: -1e9, y1: 1e9, ...c }; o.from = FROM(c.from); o.to = TO(c.to); this.index(o); this.extra.push(o); return o; }
  // A flat or sloped surface to stand on: corners a, b, c, d in order, height y1 along a-b and y2 along c-d
  addStand(a, b, c, d, y1, y2 = y1, from, to) { this.extraStand.push([...a, ...b, ...c, ...d, y1, y1, y2, y2, FROM(from), TO(to)]); }
  index(o) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < o.q.length; i += 2) { x0 = Math.min(x0, o.q[i]); x1 = Math.max(x1, o.q[i]); z0 = Math.min(z0, o.q[i + 1]); z1 = Math.max(z1, o.q[i + 1]); } o.bb = [x0, z0, x1, z1]; for (let a = Math.floor(x0 / HG); a <= Math.floor(x1 / HG); a++) for (let b = Math.floor(z0 / HG); b <= Math.floor(z1 / HG); b++) { const k = hk(a, b); let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(o); } }
  setColliders(id, hits) { const old = this.colliders.get(id); if (old) for (const o of old) for (let a = Math.floor(o.bb[0] / HG); a <= Math.floor(o.bb[2] / HG); a++) for (let b = Math.floor(o.bb[1] / HG); b <= Math.floor(o.bb[3] / HG); b++) { const l = this.grid.get(hk(a, b)), i = l ? l.indexOf(o) : -1; if (i >= 0) l.splice(i, 1); } hits.forEach((o) => this.index(o)); this.colliders.set(id, hits); }
  // Points along every track, so trees keep 3 m away from it in the years it is there
  railGrid(T) {
    const g = this.rails = new Map(), put = (p, from, to) => { for (let i = 0; i + 5 < p.length; i += 3) { const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 1.5)); for (let k = 0; k < n; k++) { const x = p[i] + dx * k / n, z = p[i + 2] + dz * k / n, c = hk(Math.floor(x / 4), Math.floor(z / 4)); let l = g.get(c); if (!l) g.set(c, l = []); l.push(x, z, from, to); } } };
    for (const l of T.lines || []) if (/rail|streetcar|horsecar/.test(l.mode)) for (const t of l.tracks || []) { const p = T.paths[t.path]; if (p) put(p.p, Math.max(FROM(l.from), FROM(t.from)), Math.min(TO(l.to), TO(t.to))); } for (const s of T.sidings || []) put(s.p, FROM(s.from), TO(s.to));
  }
  offRails(x, z, from, to) { let L = [[from, to]]; const a = Math.floor(x / 4), b = Math.floor(z / 4); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const l = this.rails && this.rails.get(hk(i, j)); if (l) for (let k = 0; k < l.length && L.length; k += 4) if (Math.hypot(l[k] - x, l[k + 1] - z) < 3.1) L = L.flatMap(([c, d]) => minusLife(c, d, l[k + 2], l[k + 3])); } return L; }
  onTile(key, trees, last) { this.trees.add(key, this.G.dressed.length ? trees.filter((t) => !this.owned(t.x ?? t[0], t.z ?? t[1], 'trees')) : trees, (x, z) => this.terrain.height(x, z)); if (last) { this.allIn = true; this.repaint = performance.now() + 300; if (this.G.sky) this.G.sky.touch(); } }
  onNear() { this.trees.last.x = 1e9; if (this.G.sky) this.G.sky.touch(); }

  // ---------------------------------------------------------------- the year
  setYear(y) {
    this.year = y; this.buildings.setYear(); const era = eraIndex(y); U.uYear.value = y; U.uEra.value = era; setFacadeYear(era);
    const w = this.waterData.find((e) => alive(e, y)) || null, T = this.terrain; this.water.setYear(w); this.pondRings = [];
    const old = T.gradedFor(y); if (w !== this.lastWater || old !== this.lastGround) {
      T.setRiver(w && w.river.length ? w.river : null, y); if (this.lastGround && old !== this.lastGround) this.trees.reground((x, z) => T.height(x, z)); this.lastWater = w; this.lastGround = old;
      this.ponds = ((w && w.ponds) || []).filter((p) => p.p && p.p.length >= 6).map((p) => { const x = p.p.filter((_, i) => !(i & 1)), z = p.p.filter((_, i) => i & 1); return { ring: p.p, y: p.y, n: p.n, bb: [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)] }; });
    }
    this.pondRings = this.ponds; for (const p of this.ponds) this.water.addPond(p.ring, p.y);
    this.paint(); this.trees.last.x = 1e9;
  }
  paint() { const w = this.lastWater; if (this.allIn && !this.fields.lines) this.fields.plan(); this.terrain.tints(this.year, this.fields.parcels); this.terrain.paint(this.year, this.land, this.roads, w && w.marsh, this.q.fine > 2 ? null : (y) => { const L = []; for (const l of this.colliders.values()) for (const o of l) if (o.k !== 'wall' && y >= o.from && y < o.to) L.push(o); for (const o of this.extra) if (o.k !== 'wall' && y >= o.from && y < o.to && (o.bb[2] - o.bb[0]) * (o.bb[3] - o.bb[1]) > 200) L.push(o); return L; }, this.fields.parcels); }

  stream(cam, dt) {
    const x = cam.position.x, z = cam.position.z, high = cam.position.y - this.terrain.height(x, z); this.terrain.update(cam); if (this.grass) this.grass.update(cam, high); this.buildings.stream(x, z, high); this.roadsys.stream(x, z, Math.min(1300, this.q.far * 0.5), (a, b) => this.terrain.height(a, b), this.waterY, this.G.dressed.length ? (a, b, k) => this.owned(a, b, k) : null); this.trees.update(x, z, this.year, high);
    if (this.allIn && high < 400) this.fields.update(x, z, this.year);
    if (this.repaint && performance.now() > this.repaint) { this.repaint = 0; this.paint(); }
  }
  // true when everything around a point is built
  settled(x, z) { const R = this.roadsys, k = Math.floor(x / 500) + '_' + Math.floor(z / 500); return this.buildings.nearReady(x, z, Math.min(120, this.q.near)) && (!R.byTile.has(k) || R.tiles.has(k)); }
}
export function inRing(q, x, z) { let c = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if ((q[i + 1] > z) !== (q[j + 1] > z) && x < (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; }
