// Street furniture plug-in: lamps, poles and wires, hydrants, alarm boxes, mailboxes, signs, signals,
// benches, bins, meters, hitching posts, fences, awnings and shop signs, placed by rule along the
// streets of the current year. Where each piece stands is imagined; what it looks like comes from
// data/research/period-kit.json. Models are in models/furniture.js.
//
//   G.dressed   areas that hand-built places dress themselves ({poly, owns}): nothing is placed inside
//   G.streets   when traffic.js runs, its signal list decides which corners have lights and what they show
//   G.furniture {group, refresh(), items(), signals()}
//
// Everything solid is one batched mesh. The rest: lettering, wires, lamp halos and two light pool layers.
import * as THREE from 'three';
import { FURN, SIGNS, AWNINGS, NAMES, Lettering, geometryOf, furnitureMaterial, furnitureDepth } from './models/furniture.js';
import { U } from './shared.js';
import { YEARS, FEATURED, FROM, TO } from './config.js';
import { inRing } from './world.js';

const hash = (a, b = 0) => { let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const strHash = (s) => { let h = 7; for (const c of s || '') h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h; };
const genHash = (n) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };   // the one buildings-gen.js uses, to know which shop bays already have an awning
const SHORT = { Street: 'ST', Avenue: 'AVE', Road: 'RD', Square: 'SQ', Place: 'PL', Court: 'CT', Terrace: 'TER', Lane: 'LN', Drive: 'DR', Parkway: 'PKWY', Boulevard: 'BLVD', Circle: 'CIR', Park: 'PK' };
const shortName = (n, y) => (y < 1925 ? n : n.replace(/\w+$/, (w) => SHORT[w] || w)).toUpperCase();
const HOME = new Set(['house', 'twofam', 'triple', 'row', 'apt']), CAP = 4096, FAR = 290, NEAR = 135, POOL = 9, POOLS = 72;
const YARD = { // share of houses with each kind of front fence
  1850: [['picket', 0.4]], 1875: [['picket', 0.38], ['ironFence', 0.12]], 1900: [['picket', 0.26], ['ironFence', 0.22], ['stoneCap', 0.08]], 1925: [['picket', 0.2], ['ironFence', 0.16], ['stoneCap', 0.08]],
  1950: [['picket', 0.18], ['chainLow', 0.24], ['ironFence', 0.08], ['stoneCap', 0.06]], 1975: [['chainLow', 0.36], ['picket', 0.1], ['stoneCap', 0.06]], 2000: [['chainLow', 0.28], ['picket', 0.12], ['ironFence', 0.08], ['stoneCap', 0.06]], 2025: [['chainLow', 0.16], ['picket', 0.12], ['ironFence', 0.16], ['stoneCap', 0.07]],
};
const SOLID = { bench: [0.35, 0.85], bin: [0.3, 0.3], trough: [0.35, 0.9], mail19: [0.28, 0.26], pump: [0.15, 0.15], hitchRail: [0.06, 1.1], rack: [0.1, 0.8] };
const PICKETS = [0xf0eee4, 0xf0eee4, 0xe0d6bc, 0x9a968a, 0x4a5a48];

export function init(G) {
  const W = G.world, group = new THREE.Group(); group.name = 'street furniture'; group.userData = { snow: true, label: 'Street furniture', c: 'm' }; G.scene.add(group); if (G.mirrorHide) G.mirrorHide.push(group);
  const low = G.quality === 'low', far = low ? 200 : FAR, near = low ? 95 : NEAR;

  // ---------------------------------------------------------------- meshes
  const names = Object.keys(FURN), gid = {}; let nv = 0, ni = 0; for (const n of names) for (const l of [0, 1]) { const g = geometryOf(n, l); nv += g.attributes.position.count; ni += g.index.count; }
  const batch = new THREE.BatchedMesh(CAP, nv, ni, furnitureMaterial()); batch.name = 'furniture'; batch.sortObjects = false; batch.frustumCulled = false; batch.castShadow = batch.receiveShadow = true; batch.customDepthMaterial = furnitureDepth(); batch.userData = { snow: true };
  for (const n of names) gid[n] = [0, 1].map((l) => batch.addGeometry(geometryOf(n, l))); const M = new THREE.Matrix4(), tint = new THREE.Color(); for (let i = 0; i < CAP; i++) { batch.addInstance(gid.signPipe[1]); batch.setVisibleAt(i, false); batch.setColorAt(i, tint.set(0xffffff)); }
  const text = new Lettering(3000); group.add(batch, text.mesh);

  // wires: ribbons that never get thinner than a pixel, they get fainter instead, so they do not sparkle
  const WV = 48000, wg = new THREE.BufferGeometry(), wp = new Float32Array(WV * 3), wt = new Float32Array(WV * 4), wi = new Uint32Array(WV * 3); for (const [k, a, s] of [['position', wp, 3], ['aT', wt, 4]]) { const b = new THREE.BufferAttribute(a, s); b.usage = THREE.DynamicDrawUsage; wg.setAttribute(k, b); } { const b = new THREE.BufferAttribute(wi, 1); b.usage = THREE.DynamicDrawUsage; wg.setIndex(b); }
  const size = new THREE.Vector2(), uPx = { value: 0.001 };
  const wires = new THREE.Mesh(wg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uPx, uNight: U.uNight }, vertexShader: 'attribute vec4 aT; uniform float uPx; varying float vA; void main(){ vec3 e = cameraPosition - position; float d = length(e); vec3 s = normalize(cross(aT.xyz, e)); float r = abs(aT.w), w = max(r, d * uPx * .75); vA = r / w * exp(-d * .0022) * smoothstep(300., 220., d); gl_Position = projectionMatrix * viewMatrix * vec4(position + s * sign(aT.w) * w, 1.); }', fragmentShader: 'varying float vA; uniform float uNight; void main(){ gl_FragColor = vec4(vec3(.045, .045, .05) * (1. - .7 * uNight), vA * .92); }' }));
  wires.frustumCulled = false; wires.renderOrder = 1; wires.name = 'furniture wires'; wires.onBeforeRender = (r, s, c) => { r.getDrawingBufferSize(size); uPx.value = c.isPerspectiveCamera ? 2 * Math.tan(c.fov * Math.PI / 360) / size.y / (c.zoom || 1) : 0.001; }; group.add(wires);

  // halos: soft sprites at the lamps
  const hg = new THREE.InstancedBufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); hg.setIndex([0, 1, 2, 0, 2, 3]); const HN = 512, ho = new THREE.InstancedBufferAttribute(new Float32Array(HN * 4), 4), hc = new THREE.InstancedBufferAttribute(new Float32Array(HN * 3), 3); hg.setAttribute('aO', ho); hg.setAttribute('aC', hc); hg.instanceCount = 0;
  const NIGHT = 'uniform float uNight; float lit(){ return smoothstep(.3, .8, uNight); }';
  const halos = new THREE.Mesh(hg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight }, vertexShader: 'attribute vec4 aO; attribute vec3 aC; varying vec2 vP; varying vec3 vC; void main(){ vP = position.xy; vec4 p = viewMatrix * vec4(aO.xyz, 1.); float d = length(p.xyz); vC = aC * exp(-d * .0016) * smoothstep(1.2, 4., d); p.xyz *= 1. - .45 / max(d, .6); p.xy += position.xy * aO.w * (1. + d * .004); gl_Position = projectionMatrix * p; }', fragmentShader: NIGHT + 'varying vec2 vP; varying vec3 vC; void main(){ float r = length(vP); float a = max(0., 1. - r); a = a * a * .32 + .5 * exp(-r * r * 40.); gl_FragColor = vec4(vC * a * smoothstep(1., .8, r) * lit(), 1.); }' })); halos.frustumCulled = false; halos.renderOrder = 4; halos.name = 'lamp halos'; group.add(halos);

  // light pools: a small patch of ground per lamp, once brightening what is there and once adding light
  const PV = POOL * POOL, pg = new THREE.BufferGeometry(), pp = new THREE.BufferAttribute(new Float32Array(POOLS * PV * 3), 3), pc = new THREE.BufferAttribute(new Float32Array(POOLS * PV * 3), 3), pi = []; for (let k = 0; k < POOLS; k++) for (let j = 0; j < POOL - 1; j++) for (let i = 0; i < POOL - 1; i++) { const a = k * PV + j * POOL + i; pi.push(a, a + POOL, a + 1, a + 1, a + POOL, a + POOL + 1); }
  pg.setAttribute('position', pp); pg.setAttribute('aC', pc); const pu = new THREE.BufferAttribute(new Float32Array(POOLS * PV * 2), 2); for (let k = 0; k < POOLS * PV; k++) pu.setXY(k, (k % PV % POOL) / (POOL - 1) * 2 - 1, Math.floor(k % PV / POOL) / (POOL - 1) * 2 - 1); pg.setAttribute('aU', pu); pg.setIndex(pi); pg.setDrawRange(0, 0);
  const poolMat = (add) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: add ? THREE.OneFactor : THREE.DstColorFactor, blendDst: THREE.OneFactor, uniforms: { uNight: U.uNight, uNoise: U.uNoise }, vertexShader: 'attribute vec3 aC; attribute vec2 aU; varying vec3 vC; varying vec2 vU; varying vec2 vW; varying float vD; void main(){ vC = aC; vW = position.xz; vU = aU; vec4 p = viewMatrix * vec4(position, 1.); vD = length(p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: NIGHT + `uniform sampler2D uNoise; varying vec3 vC; varying vec2 vU; varying vec2 vW; varying float vD; void main(){ float r = length(vU), f = max(0., 1. - r * r); f *= f * (.75 + .3 * texture2D(uNoise, vW / 5.).b + .2 * texture2D(uNoise, vW / .9).b); gl_FragColor = vec4(vC * f * lit() * exp(-vD * .003) * ${add ? '.36' : '1.0'}, 1.); }` });
  const pools = [false, true].map((add, k) => { const m = new THREE.Mesh(pg, poolMat(add)); m.frustumCulled = false; m.renderOrder = 2 + k; m.name = 'light pools'; group.add(m); return m; });

  // ---------------------------------------------------------------- streets as a graph
  const nodes = [], nodeGrid = new Map(), NG = 64, roads = W.roads.filter((r) => r.rank >= 2 && r.rank <= 5), box = new Map(), nodeOf = new Map(), nk = (r, i) => Math.round(r.p[i * 3] * 5) + ',' + Math.round(r.p[i * 3 + 2] * 5) + ',' + Math.round(r.p[i * 3 + 1] / 3);
  { const at = new Map(); for (const r of roads) { const n = r.p.length / 3, b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) { const x = r.p[i * 3], z = r.p[i * 3 + 2], k = nk(r, i); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); let o = at.get(k); if (!o) at.set(k, o = { x, z, y: r.p[i * 3 + 1], on: [], id: Math.round(x) * 7919 + Math.round(z) }); o.on.push([r, i]); } box.set(r, b); }
    for (const [k, o] of at) if (o.on.length > 1) { nodes.push(o); nodeOf.set(k, o); const g = Math.floor(o.x / NG) + '_' + Math.floor(o.z / NG); if (!nodeGrid.has(g)) nodeGrid.set(g, []); nodeGrid.get(g).push(o); } }
  let year = G.year, yi = 0, cache = new Map(), occ = new Map(), kinds = new Map(), dirty = true, dressedN = -1, last = { x: 1e9, z: 1e9 }, seen = { x: 1e9, z: 1e9 }, treeN = -1, trees = new Map(), areas = [], queue = [], visible = [], used = 0, wasNight = false, recheck = true, sigList = null, sigT = 0;
  const alive = (r) => year >= r.life[0] && year < r.life[1];
  const arms = (o) => { if (o.y_ === year) return o.a_; const A = []; for (const [r, i] of o.on) if (alive(r)) { const n = r.p.length / 3; for (const s of [-1, 1]) { const j = i + s; if (j < 0 || j >= n) continue; let k = j; while (k + s >= 0 && k + s < n && Math.abs(r.s[k] - r.s[i]) < 6) k += s; const dx = r.p[k * 3] - o.x, dz = r.p[k * 3 + 2] - o.z, l = Math.hypot(dx, dz); if (l < 1) continue; A.push({ r, ux: dx / l, uz: dz / l, len: s > 0 ? r.s[n - 1] - r.s[i] : r.s[i], out: s > 0, hw: r.w / 2, ww: r.ww }); } } o.y_ = year; return (o.a_ = A.length < 3 ? A : A.filter((a, i) => !A.some((b, j) => j < i && a.ux * b.ux + a.uz * b.uz > 0.97))); };
  const isJunction = (o) => o && arms(o).length > 2;

  // ground without snow, so posts stand in the snow and not on it
  const ground = (x, z, y) => { const s = W.snowAt; W.snowAt = null; try { return W.groundY(x, z, y); } finally { W.snowAt = s; } };
  const dressed = (x, z) => { for (const d of G.dressed || []) { const q = Array.isArray(d) ? d : d.p || d.q || d.poly; if (!q || d.owns && !d.owns.some((k) => k === 'furniture' || k === 'lamps' || k === 'poles') || (d.from != null && year < FROM(d.from)) || (d.to != null && year >= TO(d.to))) continue; if (inRing(Array.isArray(q[0]) ? q.flat() : q, x, z)) return true; } return false; };
  const treeNear = (x, z, r) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const t of trees.get((Math.floor(x / 8) + a) * 100003 + Math.floor(z / 8) + b) || []) if (year >= t.from && year < t.to && Math.abs(t.x - x) < r && Math.abs(t.z - z) < r) return true; return false; };
  const indexTrees = () => { let n = 0; for (const l of W.trees.tiles.values()) n += l.length; if (n === treeN) return; treeN = n; trees = new Map(); for (const l of W.trees.tiles.values()) for (const t of l) { const k = Math.floor(t.x / 8) * 100003 + Math.floor(t.z / 8); if (!trees.has(k)) trees.set(k, []); trees.get(k).push(t); } };
  const paved = (x, z, y) => { const a = W.roadsys.at(x, z, year, y); return !!a && !a.side; };   // true on any driving surface or path
  const clear = (x, z, r, y, o = {}) => {
    if (dressed(x, z) || FEATURED.some((f) => Math.hypot(f.x - x, f.z - z) < 5.5)) return false; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (paved(x + a, z + b, y)) return false; if (!o.wall && W.hit(x, z, r + 0.12, y) || W.isWater(x, z) || treeNear(x, z, r + 0.45) || onStep(x, z)) return false;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const p of occ.get((Math.floor(x / 4) + a) * 100003 + Math.floor(z / 4) + b) || []) if (Math.hypot(p[0] - x, p[1] - z) < p[2] + r + 0.25) return false; return true;
  };
  const onStep = (x, z) => { const s = W.buildings.size || 250, ci = Math.floor(x / s), cj = Math.floor(z / s), see = (q) => { if (year < q[12] || year >= q[13] || Math.abs(q[0] - x) > 14 || Math.abs(q[1] - z) > 14) return false; const ux = q[2] - q[0], uz = q[3] - q[1], vx = q[6] - q[0], vz = q[7] - q[1], dx = x - q[0], dz = z - q[1], a = (dx * ux + dz * uz) / (ux * ux + uz * uz || 1), b = (dx * vx + dz * vz) / (vx * vx + vz * vz || 1); return a > -0.08 && a < 1.08 && b > -0.08 && b < 1.15; }; for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const q of W.stands.get(i + '_' + j) || []) if (see(q)) return true; return W.extraStand.some(see); };
  const claim = (x, z, r) => { const k = Math.floor(x / 4) * 100003 + Math.floor(z / 4); if (!occ.has(k)) occ.set(k, []); occ.get(k).push([x, z, r]); };
  // never two of a kind close together where streets run side by side
  const APART = [[/^hydrant/, 45], [/^pole/, 12], [/^lamp/, 13], [/^mail/, 70], [/^alarm/, 90], [/^(trough|pump)/, 120], [/^stop/, 6]];
  const lone = (n, x, z) => { const i = APART.findIndex((a) => a[0].test(n)); if (i < 0) return true; let l = kinds.get(i); if (!l) kinds.set(i, l = []); const d = APART[i][1]; for (const q of l) if (Math.abs(q[0] - x) < d && Math.abs(q[1] - z) < d) return false; l.push([x, z]); return true; };
  const item = (n, x, y, z, dx, dz, o) => ({ n, x, y, z, dx, dz, big: !!(FURN[n].lamp || FURN[n].wires || /^signal/.test(n)), ...o });
  const at = (r, s) => { const p = r.p, n = p.length / 3; let i = 0; while (i < n - 2 && r.s[i + 1] < s) i++; const l = r.s[i + 1] - r.s[i] || 1e-6, t = Math.max(0, Math.min(1, (s - r.s[i]) / l)), k = i * 3; let nx = r.nx[i] + (r.nx[i + 1] - r.nx[i]) * t, nz = r.nz[i] + (r.nz[i + 1] - r.nz[i]) * t; const q = Math.hypot(nx, nz) || 1; return { x: p[k] + (p[k + 3] - p[k]) * t, y: p[k + 1] + (p[k + 4] - p[k + 1]) * t, z: p[k + 2] + (p[k + 5] - p[k + 2]) * t, nx: nx / q, nz: nz / q }; };

  // ---------------------------------------------------------------- what stands along one street
  function street(r) {
    const L = [], len = r.s[r.s.length - 1]; if (len < 9 || r.b || !r.ww) return L; const key = strHash(r.n || 'r' + r.idx), nEnd = r.p.length / 3 - 1, j0 = isJunction(nodeOf.get(nk(r, 0))), j1 = isJunction(nodeOf.get(nk(r, nEnd))), lo = j0 ? r.w / 2 + 9 : 2, hi = len - (j1 ? r.w / 2 + 9 : 2), main = r.rank >= 4, mid = at(r, len / 2);
    if (hi <= lo) return L; const ps = mid.nx * Math.cos(key % 7) + mid.nz * Math.sin(key % 7) > 0 ? 1 : -1;   // the side that carries the poles stays the same along a street
    const parks = areas.filter((a) => a.k === 'park' && a.bb[0] < box.get(r)[2] + 30 && a.bb[2] > box.get(r)[0] - 30 && a.bb[1] < box.get(r)[3] + 30 && a.bb[3] > box.get(r)[1] - 30);
    const behind = (sg) => { const o = []; for (let s = 2.5; s < len; s += 5) { const a = at(r, s); let k = null; for (const t of [0.6, 3, 7, 12]) { const d = r.w / 2 + r.ww + t, h = W.hit(a.x + a.nx * sg * d, a.z + a.nz * sg * d, 0.05); if (h && h.b.k !== 'wall') { k = h.b.k; break; } } if (!k) { const x = a.x + a.nx * sg * (r.w / 2 + r.ww + 5), z = a.z + a.nz * sg * (r.w / 2 + r.ww + 5); if (parks.some((p) => inRing(p.p, x, z))) k = 'park'; } o.push(k); } return o; };
    const B = { 1: behind(1), '-1': behind(-1) }, kindAt = (sg, s) => B[sg][Math.max(0, Math.min(B[sg].length - 1, Math.floor(s / 5)))], built = [...B[1], ...B[-1]].filter((k) => k && k !== 'park').length / (B[1].length * 2), shops = [...B[1], ...B[-1]].filter((k) => k === 'shop').length;
    const put = (n, sg, s, rad = 0.2, o = {}) => { // tries the spot, then nearby ones
      for (const e of o.fixed ? [0] : [0, 1.6, -1.6, 3.4, -3.4]) { const q = s + e; if (q < lo || q > hi) continue; const a = at(r, q), off = r.w / 2 + (o.off || 0.48), x = a.x + a.nx * sg * off, z = a.z + a.nz * sg * off; if (!clear(x, z, rad, a.y + 0.3) || !lone(n, x, z)) continue; claim(x, z, o.hold || rad); const it = item(n, x, ground(x, z, a.y + 0.3), z, -a.nx * sg, -a.nz * sg, o.o); it.s = q; it.r = r; it.sg = sg; L.push(it); return it; } return null; };
    // poles
    const share = year < 1875 ? 0 : year < 1900 ? (main ? 0.9 : 0) : main ? 1 : year < 1925 ? 0.75 : 0.92; let P = [];
    if (hash(key, 3) < share && built > (year < 1900 ? 0 : 0.04)) { const base = year < 1900 ? 'poleTel' : year < 1925 ? 'pole1900' : year < 1975 ? 'pole1925' : 'poleMod', n = Math.max(1, Math.round((hi - lo) / 37)); for (let i = 0; i <= n; i++) { if (n === 1 && i && hi - lo < 18) break; const s = lo + (hi - lo) * i / n, can = year >= 1950 && hash(r.idx, i + 40) < 0.3, p = put(can ? base === 'poleMod' ? 'poleModCan' : 'poleCan' : base, ps, Math.min(hi, Math.max(lo, s)), 0.18); if (p) { p.pole = true; P.push(p); if (year >= 1900) { const h = W.hit(p.x, p.z, 15); if (h && HOME.has(h.b.k) || h && h.b.k === 'shop') { const d = 15 - h.depth; if (d > 2.5) p.drop = [p.x - h.nx * d, Math.min(h.b.y1 - 0.9, p.y + 6.4), p.z - h.nz * d]; } } } } }
    P.forEach((p, i) => { if (i) p.prev = P[i - 1]; p.end = i === 0 || i === P.length - 1; });
    // lamps
    const line = (n, gap, sides, ph = 0) => { sides.forEach((sg, k) => { const m = Math.max(1, Math.round((hi - lo) / gap)); for (let i = 0; i < m; i++) put(n, sg, lo + (hi - lo) * (i + (sides.length > 1 && k ? 0.95 : 0.45) + ph) / m, 0.2); }); }, arm = (n, every) => P.forEach((p, i) => { if (every < 2 || (i + (r.idx & 1)) % every === 0) L.push(item(n, p.x, p.y, p.z, p.dx, p.dz)); });
    if (built > 0.05 || main && year >= 1900) {
      if (year < 1875) { for (const sg of [1, -1]) B[sg].forEach((k, i) => { if (k === 'shop' && hash(r.idx, i + sg * 50) < 0.3) put('lampOil', sg, i * 5 + 1, 0.2, { hold: 9 }); }); }
      else if (year < 1900) { if (r.rank > 2 || built > 0.15) line('lampGas', main ? 48 : 62, [main ? -ps : ps]); }
      else if (year < 1925) { if (main) line('lampArc', 80, [-ps]); else line('lampMantle', 55, [-ps]); }
      else if (year < 1950) { if (main) line('lampIron', 44, [1, -1]); else if (hash(key, 5) < 0.4 || !P.length) line('lampMantle', 52, [-ps]); else arm('armBulb', 1); }
      else if (year < 1975) { if (main || !P.length) line('lampMercury', 48, [-ps]); else arm('armBulb', 1); }
      else if (year < 2025) { const na = hash(key, 6) < (year < 2000 ? 0.25 : 0.34); if (main || !P.length) line(na ? 'lampCobraNa' : 'lampCobraHg', 46, [-ps]); if (P.length) arm(na ? 'armNa' : 'armHg', main ? 2 : 1); }
      else { if (shops > 3 && hash(key, 8) < 0.5) line('lampAcorn', 26, [-ps]); else if (main || !P.length) line('lampLed', 44, [-ps]); if (P.length) arm('armLed', main ? 2 : 1); }
    }
    // water
    if (year >= 1875 && built > 0.08) { const n = year < 1900 ? 'hydrantOld' : year < 1925 ? 'hydrantOld' : year < 1950 ? 'hydrant1925' : year < 2000 ? 'hydrantRed' : 'hydrantNow', m = Math.max(1, Math.round(len / 110)); for (let i = 0; i < m; i++) put(n, -ps, lo + (hi - lo) * (i + 0.2 + 0.6 * hash(r.idx, i + 9)) / m, 0.25, { hold: 0.9 }); }
    // things that follow what is behind the sidewalk
    for (const sg of [1, -1]) B[sg].forEach((k, i) => {
      const s = i * 5 + 2.5, h = hash(r.idx * 2 + (sg > 0 ? 1 : 0), i + 200), shop = k === 'shop'; if (!k) return;
      if (year < 1925) { if (HOME.has(k) && h < (year < 1900 ? 0.09 : 0.05)) put(year >= 1875 && h < 0.025 ? 'hitchIron' : 'hitchStone', sg, s, 0.16); if (shop && h < (year < 1900 ? 0.28 : 0.1)) put(year < 1900 ? 'hitchRail' : 'hitchIron', sg, s, year < 1900 ? 1.2 : 0.16, { hold: 1.5 }); }
      const wide = r.ww >= 2; if (!wide) return;
      if (year >= 1950 && shop && r.rank >= 3) { put(year < 2000 ? 'meterOld' : 'meterNow', sg, s, 0.12, { fixed: true }); if (h > 0.9) put('parkSign', sg, s + 2.4, 0.12, { fixed: true }); }
      const bench = year < 1900 ? null : year < 1950 ? 'benchIron' : year < 2000 ? 'benchConc' : 'benchNow', bin = year < 1900 ? null : year < 1950 ? 'binBarrel' : year < 1975 ? 'binWire' : year < 2000 ? 'binConc' : 'binNow';
      if (bench && (shop && h < 0.07 || k === 'park' && h < 0.22 || k === 'civic' && h < 0.12)) { const b = put(bench, sg, s, 0.85, { off: 0.72 }); if (b && bin && h < 0.05) put(bin, sg, s + 2.2, 0.32, { off: 0.62 }); } else if (bin && shop && h > 0.12 && h < 0.2) put(bin, sg, s, 0.32, { off: 0.62 });
      if (year >= 1975 && (shop && h > 0.3 && h < (year < 2025 ? 0.34 : 0.42) || k === 'school' && h < 0.14)) put(year < 2025 ? 'rackWave' : 'rackU', sg, s, 0.8, { off: 0.7 });
    });
    return L;
  }

  // ---------------------------------------------------------------- what stands at one corner
  function corner(o) {
    const A = arms(o), L = []; if (A.length < 3 || A.every((a) => a.r.b)) return L;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of nodeGrid.get((Math.floor(o.x / NG) + a) + '_' + (Math.floor(o.z / NG) + b)) || []) if (q !== o && Math.abs(q.x - o.x) < 15 && Math.abs(q.z - o.z) < 15 && arms(q).length > 2 && (arms(q).length > A.length || arms(q).length === A.length && q.id > o.id)) return L;
    const h = (k) => hash(o.id, k), ranks = A.map((a) => a.r.rank), top = Math.max(...ranks), roadsHere = new Set(A.map((a) => a.r.n || a.r.idx)); if (roadsHere.size < 2) return L; const S = A.map((a) => ({ ...a, ang: Math.atan2(a.uz, a.ux) })).sort((p, q) => p.ang - q.ang);
    const put = (n, x, z, dx, dz, rad, e) => { if (!clear(x, z, rad, o.y + 0.3) || !lone(n, x, z)) return null; claim(x, z, rad); const it = item(n, x, ground(x, z, o.y + 0.3), z, dx, dz, e); L.push(it); return it; };
    const C = []; for (let i = 0; i < S.length; i++) { const a = S[i], b = S[(i + 1) % S.length], s = a.ux * b.uz - a.uz * b.ux; if (s < 0.45) continue; const f = (k) => { const ta = (b.hw + k) / s, tb = (a.hw + k) / s; return [o.x + a.ux * ta + b.ux * tb, o.z + a.uz * ta + b.uz * tb]; }; C.push({ a, b, f }); }
    // the near right corner of an approach: where its stop sign or signal stands
    const stopAt = (a) => { let d = 0; for (const b of A) if (b !== a) { const s = Math.abs(a.ux * b.uz - a.uz * b.ux); if (s > 0.35) d = Math.max(d, (b.hw + 0.4) / s + a.hw * Math.abs(a.ux * b.ux + a.uz * b.uz) / s); } return d + 1.1; }, right = (a) => [a.uz, -a.ux], enters = (a) => !a.r.o || !a.out;
    const net = G.streets && G.streets.signals && G.streets.year === year ? G.streets : null, sig = net && net.signals.find((c) => c.nodes.some((n) => Math.hypot(n.x - o.x, n.z - o.z) < 4)), big = A.filter((a) => a.r.rank >= 3), names3 = new Set(big.map((a) => a.r.n || a.r.idx)), lights = net ? !!sig : names3.size > 1 && A.length > 2 && (year >= 1950 && (top >= 4 || h(1) < 0.4) || year === 1925 && top >= 5 && h(1) < 0.25), lead = A[ranks.indexOf(top)];
    if (lights) for (const a of A) { if (!enters(a) || a.len < 14) continue; const d = stopAt(a), [rx, rz] = right(a), go = Math.abs(a.ux * lead.ux + a.uz * lead.uz) > 0.75; for (const k of [0.55, 0.9]) if (put((go ? 'signalG' : 'signalR') + (year < 1975 ? '50' : ''), o.x + a.ux * d + rx * (a.hw + k), o.z + a.uz * d + rz * (a.hw + k), a.ux, a.uz, 0.2, { sig: go ? 'g' : 'r', at: sig, ph: Math.atan2(a.uz, -a.ux) })) break; }
    else if (year >= 1950 && !(net && net.signals.some((c) => c.nodes.some((n) => Math.hypot(n.x - o.x, n.z - o.z) < 20)))) for (const a of A) { if (!enters(a) || a.len < 14 || a.r.rank >= top && (top > 2 || h(2) > 0.35 || Math.abs(a.ux * lead.ux + a.uz * lead.uz) > 0.75)) continue; const d = stopAt(a), [rx, rz] = right(a); for (const k of [0.5, 0.85]) if (put(year < 1954 ? 'stopYellow' : 'stopRed', o.x + a.ux * d + rx * (a.hw + k), o.z + a.uz * d + rz * (a.hw + k), a.ux, a.uz, 0.15)) break; }
    // street names
    if (year >= 1900) { let n = 0; for (const c of C) { if (n > (top > 3 ? 1 : 0) || !c.a.r.n || !c.b.r.n || c.a.r.n === c.b.r.n) continue; const [x, z] = c.f(0.75), p = put(year < 1925 ? 'signPost' : 'signPipe', x, z, 1, 0, 0.12); if (!p) continue; n++; const [bg, fg, face] = NAMES[YEARS.findLast((y) => y <= year && NAMES[y])]; [c.a, c.b].forEach((a, i) => { const s = shortName(a.r.n, year), w = Math.max(0.55, Math.min(1.5, s.length * 0.085 + 0.14)); L.push(item('nameBoard', x, p.y + (year < 1925 ? 2.9 : 3.0) + i * 0.215, z, -a.uz, a.ux, { sz: w, tint: bg, txt: [1, -1].map((q) => ({ s, p: [0.014 * q, 0, 0], n: [q, 0, 0], h: 0.115, w: w - 0.09, c: fg, f: face })) })); }); } }
    // alarm box, letter box, trough or pump, a little way back from the corner
    const back = (n, a, side, d, rad) => { const [rx, rz] = right(a), t = stopAt(a) + d, k = a.hw + 0.55; if (a.len < t + 3 || a.r.ww < 1.7) return null; return put(n, o.x + a.ux * t + rx * side * k, o.z + a.uz * t + rz * side * k, -rx * side, -rz * side, rad); }, pick = (k) => A[Math.floor(h(k) * A.length)];
    if (year >= 1875 && h(4) < (top > 2 ? 0.3 : 0.12)) back(year < 1900 ? 'alarmBlack' : year < 1925 ? 'alarmPost' : 'alarmPed', pick(5), h(6) < 0.5 ? 1 : -1, 2.2, 0.25);
    if (year >= 1875 && h(7) < (top > 2 ? 0.34 : 0.14) * (year > 2000 ? 0.6 : 1)) back(year < 1900 ? 'mail1875' : year < 1925 ? 'mail1900' : year < 1950 ? 'mail1925' : year < 1971 ? 'mail1950' : 'mail1975', pick(8), h(9) < 0.5 ? 1 : -1, 4.6, 0.35);
    if (year < 1950 && top > 3 && h(10) < (year < 1925 ? 0.14 : 0.05)) back(year < 1875 && h(11) < 0.6 ? 'pump' : 'trough', pick(12), h(13) < 0.5 ? 1 : -1, 6.5, 0.95);
    return L;
  }

  // ---------------------------------------------------------------- what belongs to one building: front fences, shop signs and awnings
  const nearest = (x, z, maxD, name) => { let best = null, bd = maxD; for (let a = Math.floor((x - maxD) / 30); a <= Math.floor((x + maxD) / 30); a++) for (let b = Math.floor((z - maxD) / 30); b <= Math.floor((z + maxD) / 30); b++) { const l = W.roadsys.grid.get(a * 100003 + b); if (l) for (let m = 0; m < l.length; m += 2) { const r = W.roads[l[m]]; if (r.rank < 2 || r.rank > 5 || r.b || !alive(r)) continue; const p = r.p, i = l[m + 1] * 3, dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], q = dx * dx + dz * dz || 1e-6, t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 2]) * dz) / q)), named = !!name && !!r.n && r.n.toLowerCase().startsWith(name), d = Math.hypot(x - p[i] - dx * t, z - p[i + 2] - dz * t) - r.w / 2 - (named ? 12 : 0); if (d < bd) { bd = d; const l2 = Math.sqrt(q); best = { r, named, x: p[i] + dx * t, y: p[i + 1] + (p[i + 4] - p[i + 1]) * t, z: p[i + 2] + dz * t, ux: dx / l2, uz: dz / l2 }; } } } return best; };
  const stands = (x, z, rad) => { const s = W.buildings.size || 250, o = [], ci = Math.floor(x / s), cj = Math.floor(z / s); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const q of W.stands.get(i + '_' + j) || []) if (year >= q[12] && year < q[13] && Math.abs(q[0] - x) < rad && Math.abs(q[1] - z) < rad) o.push(q); for (const q of W.extraStand) if (year >= q[12] && year < q[13] && Math.abs(q[0] - x) < rad && Math.abs(q[1] - z) < rad) o.push(q); return o; };
  const panel = (L, n, ax, az, bx, bz, yr, tintC) => { // one fence panel from a to b
    const x = (ax + bx) / 2, z = (az + bz) / 2, l = Math.hypot(bx - ax, bz - az); if (l < 0.35) return false; for (const t of [0.05, 0.5, 0.95]) { const px = ax + (bx - ax) * t, pz = az + (bz - az) * t; if (dressed(px, pz) || paved(px, pz, yr + 0.3) || W.isWater(px, pz) || treeNear(px, pz, 0.4) || onStep(px, pz)) return false; const h = W.hit(px, pz, 0.12); if (h && h.b.k !== 'wall') return false; }
    const y0 = ground(ax, az, yr + 1), y1 = ground(bx, bz, yr + 1); if (Math.abs(y1 - y0) > l * 0.5) return false; L.push(item(n, x, (y0 + y1) / 2, z, (bz - az) / l, -(bx - ax) / l, { sz: l / 2.4, sh: (y1 - y0) / l, tint: tintC, wall: [ax, az, bx, bz] })); return y1; };
  const run = (L, n, ax, az, bx, bz, yr, t) => { const l = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.round(l / 2.4)); let e = false; const end = (i) => { if (e !== false && FURN[n + 'End']) L.push(item(n + 'End', ax + (bx - ax) * i / k, e, az + (bz - az) * i / k, (bz - az) / l, -(bx - ax) / l, { tint: t })); }; for (let i = 0; i < k; i++) { const v = panel(L, n, ax + (bx - ax) * i / k, az + (bz - az) * i / k, ax + (bx - ax) * (i + 1) / k, az + (bz - az) * (i + 1) / k, yr, t); if (v === false) end(i); e = v; } end(k); };
  function lot(b) {
    const L = [], q = b.q, cx = (b.bb[0] + b.bb[2]) / 2, cz = (b.bb[1] + b.bb[3]) / 2, id = b.id | 0;
    if (b.k === 'shop') {
      const sg = SIGNS[year], seed = (genHash(id + 77) * 65535) | 0; let area = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) area += q[j] * q[i + 1] - q[i] * q[j + 1]; const w = area > 0 ? 1 : -1;
      const name = b.a ? b.a.toLowerCase().replace(/^\S+\s+/, '').split(' ').slice(0, -1).join(' ') : ''; let F = null, fs = 1e9;   // the same choice of front wall as buildings-gen.js
      for (let i = 0; i < q.length; i += 2) {
        const j = (i + 2) % q.length, dx = q[j] - q[i], dz = q[j + 1] - q[i + 1], l = Math.hypot(dx, dz); if (l < 1.6) continue; const nx = dz / l * w, nz = -dx / l * w, mx = (q[i] + q[j]) / 2, mz = (q[i + 1] + q[j + 1]) / 2, N = nearest(mx + nx, mz + nz, 30, name); if (!N) continue;
        const ex = N.x - mx, ez = N.z - mz, d = Math.hypot(ex, ez) || 1, dot = (ex * nx + ez * nz) / d, v = d + (1 - dot) * 16 - Math.min(l, 9) * 0.7 - (N.named ? 7 : 0); if (v < fs) { fs = v; F = { i, l, tx: dx / l, tz: dz / l, nx, nz, N, set: ex * nx + ez * nz - N.r.w / 2 - N.r.ww }; }
      }
      if (F && F.l >= 2.4 && F.set > -0.6 && F.set < 12) {
        const { i, l, tx, tz, nx, nz, N, set } = F, bays = Math.max(1, Math.round(l / 4.6)), bw = l / bays, fy = b.y1 - 0.44 - (b.h || b.y1 - b.y0 - 1.5);
        for (let s = 0; s < bays; s++) { const h = hash(id, s + i * 9), c = (s + 0.5) * bw, x = q[i] + tx * c, z = q[i + 1] + tz * c, y = fy; if (dressed(x, z)) continue; const theirs = genHash(seed + s * 31) < 0.45 && set > 1.4;
          if (year >= 1875 && !theirs && h < 0.4 && b.y1 - y > 4 && Math.abs(set - 1.4) > 0.15 && set + N.r.ww > 1.5) L.push(item(year < 1975 ? 'awning' : 'awningVinyl', x + nx * 0.12, y + 2.98, z + nz * 0.12, nx, nz, { sz: bw - 0.5, tint: AWNINGS[Math.floor(hash(id, s + 3) * AWNINGS.length)] }));
          if (sg && hash(id, s + i * 9 + 60) < 0.36 && b.y1 - y > 5.2) { const u = c + bw * 0.42, [bg, fg] = sg.cols[Math.floor(hash(id, s + 61) * sg.cols.length)], [sw, sh] = FURN[sg.kind].sign, x0 = (sg.kind === 'hangBlade' ? 0.1 : 0.16) + sw / 2, t = sg.kind === 'hangBox' ? 0.1 : 0.034; L.push(item(sg.kind, q[i] + tx * u + nx * 0.1, y + 4.35, q[i + 1] + tz * u + nz * 0.1, nx, nz, { tint: bg, txt: [1, -1].map((e) => ({ s: sg.words[Math.floor(hash(id, s + 62) * sg.words.length)], p: [x0, 0, e * t], n: [0, 0, e], h: sh * 0.4, w: sw * 0.84, c: fg, f: sg.f })) })); } }
      } return L;
    }
    if (b.k !== 'house' && b.k !== 'twofam' && b.k !== 'triple') return L; let pickd = null, h = hash(id, 77); for (const [n, p] of YARD[year]) { if (h < p) { pickd = n; break; } h -= p; } if (!pickd) return L;
    const N = nearest(cx, cz, 34); if (!N || !N.r.ww) return L; const sx = cx - N.x, sz = cz - N.z, sd = Math.sign(sx * -N.uz + sz * N.ux) || 1, ox = -N.uz * sd, oz = N.ux * sd; let a = 1e9, e = -1e9, d0 = 1e9; for (let i = 0; i < q.length; i += 2) { const px = q[i] - N.x, pz = q[i + 1] - N.z, u = px * N.ux + pz * N.uz, d = px * ox + pz * oz; a = Math.min(a, u); e = Math.max(e, u); d0 = Math.min(d0, d); }
    const line = N.r.w / 2 + N.r.ww + 0.28; if (d0 - line < 1.3 || d0 - line > 16) return L; a -= 0.5; e += 0.5; // gaps at every step, stoop and front walk
    const gaps = []; for (const s of stands(cx, cz, 22)) { let u0 = 1e9, u1 = -1e9, dm = 1e9; for (let k = 0; k < 8; k += 2) { const px = s[k] - N.x, pz = s[k + 1] - N.z, u = px * N.ux + pz * N.uz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); dm = Math.min(dm, px * ox + pz * oz); } if (dm > d0 + 0.6 || u1 < a - 1 || u0 > e + 1) continue; if (dm < line + 0.3) return L; if (Math.abs(s[8] - s[10]) > 0.05) gaps.push([(u0 + u1) / 2 - 0.85, (u0 + u1) / 2 + 0.85]); else if (u1 - u0 < 2.4) gaps.push([u0 - 0.1, u1 + 0.1]); } if (!gaps.length) return L;
    gaps.sort((p, r) => p[0] - r[0]); const P = (u, d) => [N.x + N.ux * u + ox * d, N.z + N.uz * u + oz * d], t = pickd === 'picket' ? PICKETS[Math.floor(hash(id, 5) * PICKETS.length)] : undefined; let u = a; for (const [g0, g1] of [...gaps, [e, e]]) { if (g0 - u > 0.5) run(L, pickd, ...P(u, line), ...P(Math.min(g0, e), line), N.y, t); u = Math.max(u, g1); if (u >= e) break; }
    for (const s of [a, e]) run(L, pickd, ...P(s, d0 - 0.1), ...P(s, line), N.y, t); return L;
  }
  function ringFence(o) { const L = [], q = o.p, n = o.k === 'cemetery' ? (year < 1900 ? 'stoneWall' : 'ironFence') : year < 1950 ? 'boardFence' : 'chainHigh'; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) run(L, n, q[j], q[j + 1], q[i], q[i + 1], W.terrain.height(q[i], q[i + 1])); return L; }

  // ---------------------------------------------------------------- streaming
  const reset = () => { cache = new Map(); occ = new Map(); kinds = new Map(); queue = []; W.setColliders('furniture', []); visible = []; areas = (W.land || []).filter((a) => FROM(a.from) <= year && year < TO(a.to)).map((a) => { if (!a.bb) { const x = a.p.filter((_, i) => !(i & 1)), z = a.p.filter((_, i) => i & 1); a.bb = [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)]; } return a; }); dirty = true; };
  const want = (px, pz) => { // corners first, so street pieces keep clear of them
    queue = []; const R = far + 45, bd = (b) => Math.hypot(Math.max(b[0] - px, 0, px - b[2]), Math.max(b[1] - pz, 0, pz - b[3]));
    for (let a = Math.floor((px - R) / NG); a <= Math.floor((px + R) / NG); a++) for (let b = Math.floor((pz - R) / NG); b <= Math.floor((pz + R) / NG); b++) for (const o of nodeGrid.get(a + '_' + b) || []) if (!cache.has(o)) queue.push([corner, o]);
    for (const r of roads) if (!cache.has(r) && alive(r) && bd(box.get(r)) < R) queue.push([street, r]);
    for (const a of areas) if ((a.k === 'cemetery' || a.k === 'railyard') && !cache.has(a) && bd(a.bb) < near + 40) queue.push([ringFence, a]);
    const Q = near + 30, sz = W.buildings.size || 250; for (let a = Math.floor((px - Q) / 32); a <= Math.floor((px + Q) / 32); a++) for (let b = Math.floor((pz - Q) / 32); b <= Math.floor((pz + Q) / 32); b++) for (const o of W.grid.get(a * 100003 + b) || []) if (o.id !== undefined && o.k !== 'wall' && year >= o.from && year < o.to && !cache.has(o)) { const k = Math.floor((o.bb[0] + o.bb[2]) / 2 / sz) + '_' + Math.floor((o.bb[1] + o.bb[3]) / 2 / sz); if (o.k === 'shop' || W.stands.has(k)) queue.push([lot, o]); }
    if (cache.size > 9000) cache = new Map([...cache].slice(-5000));
  };
  const work = (ms) => { const t = performance.now(); let n = 0; while (queue.length && performance.now() - t < ms) { const [f, o] = queue.shift(); if (cache.has(o)) continue; let L = []; try { L = f(o); } catch (e) { console.error('furniture ' + f.name, e); } cache.set(o, L); n += L.length; } return n; };

  let wn = 0, wx = 0; const seg = (p, q, sag, r) => { const N = 8; if (wn + 18 > WV) return; for (let i = 0; i <= N; i++) { const t = i / N, x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), z = p[2] + (q[2] - p[2]) * t, dy = q[1] - p[1] - sag * 4 * (1 - 2 * t); for (const s of [1, -1]) { wp.set([x, y, z], wn * 3); wt.set([q[0] - p[0], dy, q[2] - p[2], s * r], wn * 4); wn++; } if (i) { wi.set([wn - 4, wn - 3, wn - 2, wn - 3, wn - 1, wn - 2], wx); wx += 6; } } };
  const hang = (p, [x, y]) => [p.x + p.dx * x, p.y + y, p.z + p.dz * x];
  const span = (p, q) => { const A = FURN[p.n].wires, B = FURN[q.n].wires, d = Math.hypot(p.x - q.x, p.z - q.z), m = p.dx * q.dx + p.dz * q.dz < -0.2 ? -1 : 1; if (d > 75) return; A.forEach((w, i) => { const v = B[Math.min(i, B.length - 1)]; seg(hang(p, w), hang(q, [v[0] * m, v[1]]), 0.12 + d * d * 0.00024 + (w[2] ? 0.12 : 0), 0.009 * (w[2] || 1)); }); };

  function fill(px, pz) {
    dirty = false; visible = []; const lamps = [], P = [], solid = []; let n = 0, over = false; text.begin();
    const show = (o, d) => {
      if (n >= CAP) { over = true; return; } visible.push(o); const s = o.sz || 1; M.set(o.dx, 0, -o.dz * s, o.x, 0, 1, (o.sh || 0) * 2.4 * s * (1 / 2.4), o.y, o.dz, 0, o.dx * s, o.z, 0, 0, 0, 1);
      batch.setGeometryIdAt(n, gid[o.n][d < 42 ? 0 : 1]); batch.setMatrixAt(n, M); batch.setColorAt(n, tint.set(o.tint ?? 0xffffff)); batch.setVisibleAt(n, true); if (o.sig) { o.slot = n; o.lod = d < 42 ? 0 : 1; } n++;
      if (d < 75) for (const t of [...(FURN[o.n].text || []), ...(o.txt || [])]) { const [x, y, z] = t.p; text.put(t.s, [o.x + o.dx * x - o.dz * z, o.y + y, o.z + o.dz * x + o.dx * z], [o.dx * t.n[0] - o.dz * t.n[2], 0, o.dz * t.n[0] + o.dx * t.n[2]], t.h, t.w, t.c, t.f); }
      if (FURN[o.n].lamp) lamps.push([d, o]); if (o.pole) P.push(o);
      if (d < 60) { if (o.wall) { const [ax, az, bx, bz] = o.wall, w = /stone/.test(o.n) ? 0.2 : 0.05; solid.push({ q: [ax + o.dx * w, az + o.dz * w, bx + o.dx * w, bz + o.dz * w, bx - o.dx * w, bz - o.dz * w, ax - o.dx * w, az - o.dz * w], y0: o.y - 1, y1: o.y + 1 }); } else if (!FURN[o.n].part && !FURN[o.n].arm) { const k = Object.keys(SOLID).find((e) => o.n.startsWith(e)), [a, b] = k ? SOLID[k] : [0.11, 0.11], c = (i, j) => [o.x + o.dx * i * a - o.dz * j * b, o.z + o.dz * i * a + o.dx * j * b]; solid.push({ q: [...c(1, 1), ...c(1, -1), ...c(-1, -1), ...c(-1, 1)], y0: o.y - 1, y1: o.y + 1.2 }); } }
    };
    // nearest things first, so a full buffer only ever loses the far end
    const all = []; for (const L of cache.values()) for (const o of L) { const d = Math.hypot(o.x - px, o.z - pz); if (d < (o.big ? far : near)) all.push([d, o]); } all.sort((a, b) => a[0] - b[0]); for (const [d, o] of all) show(o, d); if (over) console.warn('furniture: more than ' + CAP + ' pieces in range');
    for (let i = n; i < used; i++) batch.setVisibleAt(i, false); used = n; text.end();
    for (const s of solid) { s.k = 'wall'; s.from = year; s.to = year + 1; s.c = 'm'; } W.setColliders('furniture', solid);
    wn = wx = 0; for (const p of P) { if (p.prev) span(p, p.prev); if (p.drop) seg(hang(p, [0.13, year < 1925 ? 7.6 : 7.3]), p.drop, 0.25, 0.012); }
    const E = P.filter((p) => p.end), done = new Set(); for (const p of E) { let best = null, bd = 62; for (const q of E) { if (q.r === p.r || q.r.n !== p.r.n || done.has(q)) continue; const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < bd) { bd = d; best = q; } } if (best && !done.has(p)) { done.add(p); done.add(best); span(p, best); } }
    wg.setDrawRange(0, wx); wg.attributes.position.needsUpdate = wg.attributes.aT.needsUpdate = wg.index.needsUpdate = true; wires.visible = wx > 0;
    // halos and pools
    let k = 0; for (const [, o] of lamps) { if (k >= HN) break; const l = FURN[o.n].lamp; ho.setXYZW(k, o.x + o.dx * l.x, o.y + l.y, o.z + o.dz * l.x, l.halo); tint.set(l.col); hc.setXYZ(k, tint.r * l.s, tint.g * l.s, tint.b * l.s); k++; } hg.instanceCount = k; ho.needsUpdate = hc.needsUpdate = true; pools.lamps = lamps.slice(0, POOLS).map((q) => q[1]); pools.dirty = true;
  }
  function light() { // ground patches, only made once it gets dark
    pools.dirty = false; let k = 0; for (const o of pools.lamps || []) {
      const l = FURN[o.n].lamp, cx = o.x + o.dx * l.x, cz = o.z + o.dz * l.x; if (!o.pool) { o.pool = new Float32Array(PV); for (let j = 0; j < POOL; j++) for (let i = 0; i < POOL; i++) { const x = cx + (i / (POOL - 1) * 2 - 1) * l.r, z = cz + (j / (POOL - 1) * 2 - 1) * l.r, a = W.roadsys.at(x, z, year, o.y + 0.5); o.pool[j * POOL + i] = ground(x, z, o.y + 0.5) + (a && !a.side ? 0.17 : 0.035); } }
      const up = W.snowAt ? 0.06 : 0; tint.set(l.col); for (let i = 0; i < PV; i++) { pp.setXYZ(k * PV + i, cx + (i % POOL / (POOL - 1) * 2 - 1) * l.r, o.pool[i] + up, cz + (Math.floor(i / POOL) / (POOL - 1) * 2 - 1) * l.r); pc.setXYZ(k * PV + i, tint.r * l.s, tint.g * l.s, tint.b * l.s); } k++; }
    pg.setDrawRange(0, k * (POOL - 1) * (POOL - 1) * 6); pp.needsUpdate = pc.needsUpdate = true;
  }

  const ready = () => W.allIn || W.buildings.farLeft === 0; let quiet = 0;
  function tick(dt, all) {
    const cam = G.camera.position, px = G.player.mode === 'heli' ? cam.x : G.player.x, pz = G.player.mode === 'heli' ? cam.z : G.player.z, high = cam.y - W.terrain.height(cam.x, cam.z) > 420; group.visible = !high; if (high || !ready()) return;
    const dn = (G.dressed || []).length, sg = G.streets && G.streets.year === year ? G.streets.signals : null; if (dn !== dressedN || sg && sg !== sigList) { dressedN = dn; sigList = sg || sigList; reset(); } quiet += dt; const moved = Math.hypot(px - last.x, pz - last.z) > 14;
    if (moved || all || quiet > 0.6 && !queue.length) { quiet = 0; indexTrees(); want(px, pz); if (moved) { last = { x: px, z: pz }; dirty = true; } }
    if (queue.length) { if (work(all ? 1e9 : 3)) dirty = true; } if (dirty && (!queue.length || moved && visible.length === 0)) fill(px, pz);
    // lights change with the traffic: a steady green, amber, then red
    if (sigList && G.traffic && (sigT += dt) > 0.15) { sigT = 0; for (const o of visible) if (o.at && o.slot !== undefined) { const k = G.streets.light(o.at, o.ph, G.traffic.t); if (k !== o.sig || o.shown !== k) { o.sig = o.shown = k; o.n = 'signal' + k.toUpperCase() + (year < 1975 ? '50' : ''); batch.setGeometryIdAt(o.slot, gid[o.n][o.lod]); } } }
    // after a jump, stoops arrive a moment later than the streets: look once more for anything standing on one
    if (moved && Math.hypot(px - seen.x, pz - seen.z) > 60) { seen = { x: px, z: pz }; recheck = true; } if (recheck && W.settled(px, pz)) { recheck = false; for (const [k, L] of cache) { const K = L.filter((o) => FURN[o.n].part || !onStep(o.x, o.z)); if (K.length < L.length) { cache.set(k, K); dirty = true; } } }
    const night = U.uNight.value > 0.28; halos.visible = pools[0].visible = pools[1].visible = night; if (night && (pools.dirty || !wasNight)) light(); wasNight = night;
  }
  G.hooks.year.push(function furnitureYear(y) { year = y; reset(); last = { x: 1e9, z: 1e9 }; recheck = true; tick(0, true); });
  G.hooks.frame.push(function furniture(dt) { tick(dt, false); });
  reset(); tick(0, true);
  return (G.furniture = { group, batch, refresh() { reset(); tick(0, true); }, items: () => visible, signals: () => visible.filter((o) => o.sig).map((o) => ({ x: o.x, z: o.z, dx: o.dx, dz: o.dz, go: o.sig === 'g' })) });
}
