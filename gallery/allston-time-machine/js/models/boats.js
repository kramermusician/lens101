// Boats of the Charles, built in code. Real meters, bow toward +x, y = 0 at the waterline.
// Every boat is one hull mesh plus a Kit: instanced crew, oars, spars and one sail mesh. A single
// model owns a small Kit; the river traffic shares one big Kit, so forty boats cost a dozen draws.
import * as THREE from 'three';

const { PI, sin, cos, abs, min, max, pow, hypot, sign, atan2, sqrt } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => min(b, max(a, v));
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- sources
const SRC = {
  whitehall: { title: 'Mystic Seaport: Boston Whitehall plan (seen in search results only)', url: 'https://store.mysticseaport.org/products/boston-whitehall' },
  whitehallW: { title: 'Wikipedia: Whitehall rowboat (seen in search results only)', url: 'https://en.wikipedia.org/wiki/Whitehall_rowboat' },
  cyclo: { title: 'American Cyclopaedia: Rowing', url: 'https://chestofbooks.com/reference/American-Cyclopaedia-10/Rowing.html' },
  otca: { title: 'WCHA forum: Beams for Old Towns', url: 'https://forums.wcha.org/threads/beams-for-old-towns.8358/' },
  hub: { title: 'HUB History 41: Canoes and canoodling on the Charles', url: 'https://www.hubhistory.com/episodes/episode-41-canoes-canoodling-charles-river/' },
  klepper: { title: 'National Maritime Museum Cornwall: Klepper folding kayak', url: 'https://nmmc.co.uk/object/boats/klepper-folding-kayak-a-highly-successful-design/' },
  slalom: { title: 'Guillemot Kayaks: The day I took up sea kayaking', url: 'https://guillemot-kayaks.com/day-i-took-sea-kayaking' },
  loon: { title: 'OutdoorGearLab: Old Town Loon 120', url: 'https://www.outdoorgearlab.com/reviews/paddling/kayak/old-town-loon-120' },
  beetle: { title: 'Wikipedia: Beetle Cat', url: 'https://en.wikipedia.org/wiki/Beetle_Cat' },
  tech: { title: 'Herreshoff Catalogue: HMCo 1319 Tech Dinghy', url: 'https://herreshoff.info/Docs/S01319_Tech_Dinghy.htm' },
  techW: { title: 'Wikipedia: Tech Dinghy', url: 'https://en.wikipedia.org/wiki/Tech_Dinghy' },
  merc: { title: 'Wikipedia: Cape Cod Mercury 15', url: 'https://en.wikipedia.org/wiki/Cape_Cod_Mercury_15' },
  cbi: { title: 'Community Boating: About us', url: 'https://www.community-boating.org/about-us/' },
  pbs: { title: 'PBS American Experience: Racing shells', url: 'https://www.pbs.org/wgbh/americanexperience/features/boys36-racing-shells' },
  mit: { title: 'History of MIT crew, chapter 11 (seen in search results only)', url: 'https://web.mit.edu/stucrew/www/history/chapter11.html' },
  wintech: { title: 'WinTech launches (seen in search results only)', url: 'https://wintechracing.com/launches' },
  bahs: { title: 'Brighton Allston Historical Society: The Charles in the 19th century', url: 'https://bahistory.org/HistoryCharles19th.html' },
  grumman: { title: 'Paddling Magazine: Grumman canoes (seen in search results only)', url: 'https://paddlingmag.com/boats/grumman-canoe/' },
};

// ---------------------------------------------------------------- materials
let _atlas, _cloth;
function atlas() { // left half white, right half wood grain running along u
  if (_atlas) return _atlas;
  const w = 128, h = 256, d = new Uint8Array(w * h * 4);
  let s = 7; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const row = Array.from({ length: h }, rnd), slow = Array.from({ length: 33 }, rnd); slow[32] = slow[0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 255;
    if (x >= w / 2) {
      const yy = (y + 5 * sin(x / 64 * PI * 2 + y * 0.05)) | 0, r = row[(yy + h) % h], b = slow[(y / 8) | 0];
      v = 190 + 40 * r + 25 * b; if (y % 64 === 0) v *= 0.62;
    }
    const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = min(255, v); d[i + 3] = 255;
  }
  _atlas = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  _atlas.wrapT = THREE.RepeatWrapping; _atlas.magFilter = THREE.LinearFilter; _atlas.minFilter = THREE.LinearMipmapLinearFilter;
  _atlas.generateMipmaps = true; _atlas.anisotropy = 4; _atlas.colorSpace = THREE.SRGBColorSpace; _atlas.needsUpdate = true;
  return _atlas;
}
function cloth() { // horizontal panel seams
  if (_cloth) return _cloth;
  const w = 4, h = 256, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y % 32, v = k < 2 ? 205 : k < 3 ? 235 : 250; const i = (y * w + x) * 4; d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
  _cloth = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); _cloth.magFilter = THREE.LinearFilter; _cloth.minFilter = THREE.LinearMipmapLinearFilter;
  _cloth.generateMipmaps = true; _cloth.colorSpace = THREE.SRGBColorSpace; _cloth.needsUpdate = true;
  return _cloth;
}
const mats = {};
export const boatMaterials = () => {
  if (!mats.hull) {
    mats.hull = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas(), roughness: 0.42, metalness: 0, side: THREE.DoubleSide });
    mats.kit = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0 });
    mats.oar = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide });
    mats.sail = new THREE.MeshStandardMaterial({ vertexColors: true, map: cloth(), roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.1 });
    mats.lid = new THREE.MeshBasicMaterial({ colorWrite: false });
  }
  return mats;
};

// ---------------------------------------------------------------- geometry builder
const _c = new THREE.Color(), cache = new Map();
const rgb = (h) => { let c = cache.get(h); if (!c) { _c.set(h); cache.set(h, c = [_c.r, _c.g, _c.b]); } return c; };
class Geo {
  constructor() { this.p = []; this.c = []; this.t = []; this.i = []; }
  v(x, y, z, col, u = 0.25, w = 0.5) { const c = rgb(col); this.p.push(x, y, z); this.c.push(c[0], c[1], c[2]); this.t.push(u, w); return this.p.length / 3 - 1; }
  // fn(u, v) -> [x, y, z]; the surface faces dU x dV. col: a color or fn(u, v). wood: grain scale in meters, 0 = none
  grid(nu, nv, fn, col, { flip = false, wood = 0, skip = null } = {}) {
    const o = this.p.length / 3, cf = typeof col === 'function' ? col : () => col;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = fn(i / nu, j / nv); this.v(q[0], q[1], q[2], cf(i / nu, j / nv), wood ? 0.53 + 0.44 * i / nu : 0.25, wood ? j / nv * wood : 0.5);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (skip && skip((i + 0.5) / nu, (j + 0.5) / nv)) continue;
      const a = o + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (flip) this.i.push(a, d, b, a, c, d); else this.i.push(a, b, d, a, d, c);
    }
    return this;
  }
  box(x, y, z, lx, ly, lz, col, { ry = 0, rz = 0, wood = true } = {}) {
    const cy = cos(ry), sy = sin(ry), cz = cos(rz), sz = sin(rz);
    const f = (a, b, c) => { const X = a * lx / 2, Y = b * ly / 2, Z = c * lz / 2, x1 = X * cz - Y * sz, y1 = X * sz + Y * cz; return [x + x1 * cy + Z * sy, y + y1, z - x1 * sy + Z * cy]; };
    const q = (a, b, c, d) => { const o = [a, b, c, d].map((k, n) => { const e = f(...k); return this.v(e[0], e[1], e[2], col, wood ? (n === 1 || n === 2 ? 0.95 : 0.55) : 0.25, n > 1 ? 0.2 : 0.02); }); this.i.push(o[0], o[1], o[2], o[0], o[2], o[3]); };
    q([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]); q([1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]);
    q([-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]); q([-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]);
    q([1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]); q([-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]);
    return this;
  }
  tube(pts, r, col, seg = 6, closed = false) {
    const n = pts.length, rad = typeof r === 'function' ? r : () => r;
    const frame = pts.map((p, i) => { const a = pts[closed ? (i + n - 1) % n : max(0, i - 1)], b = pts[closed ? (i + 1) % n : min(n - 1, i + 1)]; const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); const up = abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0); const s = d.clone().cross(up).normalize(); return [s, s.clone().cross(d)]; });
    const N = closed ? n : n - 1;
    this.grid(N, seg, (u, v) => { const i = Math.round(u * N) % n, a = v * PI * 2, [s, q] = frame[i], k = rad(i / max(1, n - 1)); return [0, 1, 2].map((e) => pts[i][e] + k * (cos(a) * s.getComponent(e) + sin(a) * q.getComponent(e))); }, col, { flip: true });
    if (!closed) for (const [i, f] of [[0, 1], [n - 1, 0]]) { const o = this.v(...pts[i], col), ring = []; for (let k = 0; k < seg; k++) { const a = k / seg * PI * 2, [s, q] = frame[i], rr = rad(i / (n - 1)); ring.push(this.v(...[0, 1, 2].map((e) => pts[i][e] + rr * (cos(a) * s.getComponent(e) + sin(a) * q.getComponent(e))), col)); } for (let k = 0; k < seg; k++) { const a = ring[k], b = ring[(k + 1) % seg]; if (f) this.i.push(o, a, b); else this.i.push(o, b, a); } }
    return this;
  }
  // a rectangular strip along a path fn(t) -> [x, y, z]
  rail(fn, w, h, col, n = 30, t0 = 0, t1 = 1) {
    const e = [[-w / 2, 0], [-w / 2, h], [w / 2, h], [w / 2, 0], [-w / 2, 0]];
    for (let k = 0; k < 4; k++) this.grid(n, 1, (u, v) => {
      const t = lerp(t0, t1, u), p = fn(t), q = fn(min(t1, t + 0.004)), r = fn(max(t0, t - 0.004)), L = hypot(q[0] - r[0], q[2] - r[2]) || 1, nx = (q[2] - r[2]) / L, nz = -(q[0] - r[0]) / L, a = e[k + v];
      return [p[0] - nx * a[0], p[1] + a[1], p[2] - nz * a[0]];
    }, col, { flip: true, wood: 0.2 });
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setIndex(this.i); g.computeVertexNormals(); return g;
  }
}

// ---------------------------------------------------------------- hulls
// L length, B beam, D depth amidships, draft; m where the hull is widest (0 stern .. 1 bow); pb, ps how
// full the ends are; tr transom width (0 = pointed); sb, ss sheer rise; rb, rs keel rise; n section shape
// (2 round, higher = flat bottom); th tumblehome.
function shape(o) {
  const m = o.m ?? 0.5;
  const q = (t) => (t > m ? (t - m) / (1 - m) : (m - t) / m);
  const w = (t) => o.B / 2 * (t > m ? 1 - pow(q(t), o.pb) : 1 - (1 - (o.tr || 0)) * pow(q(t), o.ps));
  const sheer = (t) => o.D - o.draft + (t > m ? o.sb : o.ss) * pow(q(t), o.sp || 2.2);
  const keel = (t) => -o.draft + (t > m ? o.rb : o.rs) * pow(q(t), o.rp || 4);
  const n = (t) => lerp(o.n, t > m || !o.tr ? (o.nb || 1.5) : o.n * 0.9, pow(q(t), 1.5));
  const X = (t, k) => (t - 0.5) * o.L - (t > m ? (o.kb || 0) * (1 - k) * pow(q(t), 5) : -(o.ks || 0) * (1 - k) * pow(q(t), 5));
  const at = (t, a, inset = 0) => { // a: 0 keel .. 1 sheer
    const e = 2 / n(t), th = a * PI / 2, zf = pow(sin(th), e) * (1 - (o.th || 0) * ss(0.7, 1, a)), yf = 1 - pow(max(0, cos(th)), e), yk = keel(t) + inset, H = sheer(t) - yk;
    return [X(t, yf), yk + H * yf, max(0, w(t) - inset) * zf];
  };
  const wAt = (t, y) => { let z = 0; for (let a = 0; a <= 1.001; a += 0.04) { const p = at(t, a); if (p[1] <= y) z = p[2]; } return z; };
  return { o, w, wAt, sheer, keel, at, m, edge: (s, dy = 0, dz = 0) => (t) => [X(t, 1), sheer(t) + dy, s * max(0, w(t) + dz)] };
}
function hull(g, S, c, { nx = 34, ny = 9, laps = 0, floor = null, inner = true, thick = 0.018, inT = [0, 1], stripes = 0 } = {}) {
  const o = S.o, tEnd = 0.9985, T = (u) => lerp(o.tr ? 0 : 0.0015, tEnd, 0.5 - 0.5 * cos(PI * u) * (0.75 + 0.25 * abs(cos(PI * u))));
  const rows = laps ? laps * 2 - 1 : ny;
  const A = (v) => { if (!laps) return [v, 0]; const j = Math.round(v * rows), k = j >> 1; return [(k + (j & 1)) / laps, j & 1 ? 0 : 0.011]; };
  for (const s of [1, -1]) {
    g.grid(nx, rows, (u, v) => { const [a, lap] = A(v), p = S.at(T(u), a); return [p[0], p[1] - lap * 0.4, s * (p[2] + (a > 0 ? lap : 0) * min(1, S.w(T(u)) * 12))]; },
      (u, v) => { const a = A(v)[0], y = S.at(T(u), a)[1]; return y < (o.boot ?? 0.02) ? c.below : a > (o.band ?? 2) ? c.band : c.out; }, { flip: s < 0, wood: c.woodOut ? 1.5 : 0 });
    if (inner) g.grid(nx, ny, (u, v) => { const p = S.at(lerp(inT[0], inT[1], T(u)), v, thick); return [p[0] * (1 - thick / o.L * 2), floor == null ? p[1] : max(floor, p[1]), s * p[2]]; },
      stripes ? (u, v) => (Math.round(u * nx) % 2 ? c.in : c.rib || c.in) : c.in, { flip: s > 0, wood: c.woodIn === false ? 0 : 1.2 });
  }
  if (o.tr) { const f = []; for (let j = -8; j <= 8; j++) { const p = S.at(0, abs(j) / 8); f.push([p[0], p[1], sign(j) * p[2]]); } const top = S.sheer(0) + (o.crown || 0); g.grid(1, 16, (u, v) => { const p = f[Math.round(v * 16)]; return u ? [p[0] - 0.004, top, p[2]] : [p[0] - 0.004, p[1], p[2]]; }, c.transom ?? c.out, { wood: 0.6 }); }
}
// a deck with an optional oval cockpit: hole = {t, dt, b} (center, half length in t, half width as a share of beam)
function deck(g, S, col, { t0 = 0.002, t1 = 0.998, camber = 0.05, hole = null, ny = 10, rim = 0x222222, rimR = 0.014, rimH = 0.02, ridge = 1.6, wood = 0, nx = 24 } = {}) {
  const P = (t, b) => { const w = S.w(t); return [S.edge(1)(t)[0], S.sheer(t) + camber * min(1, w / (S.o.B * 0.35)) * (1 - pow(abs(b), ridge)), b * w]; };
  const part = (a, b) => g.grid(nx, ny, (u, v) => P(lerp(a, b, u), v * 2 - 1), col, { flip: true, wood });
  if (!hole) { part(t0, t1); return P; }
  const h = hole, d = h.dt * 1.35, N = 48; part(t0, h.t - d); part(h.t + d, t1);
  const E = (f, k = 1) => [h.t + h.dt * cos(f) * k, h.b * sin(f) * k];
  g.grid(N, 3, (u, v) => { const f = u * PI * 2, cx = cos(f), sx = sin(f), k = 1 / max(abs(cx), abs(sx)), e = E(f), o = [h.t + d * cx * k, sx * k]; return P(lerp(e[0], o[0], v), lerp(e[1], o[1], v)); }, col, { wood });
  g.tube(Array.from({ length: 28 }, (_, i) => { const p = P(...E(i / 28 * PI * 2, 1.02)); p[1] += rimH; return p; }), rimR, rim, 6, true);
  g.grid(28, 1, (u, v) => { const p = P(...E(u * PI * 2, 1.02)); return [p[0], p[1] + (v ? rimH : -0.05), p[2]]; }, rim);
  return P;
}
const lidGeometry = (S, a0, a1, y) => { const g = new Geo(); g.grid(24, 1, (u, v) => { const t = lerp(a0, a1, u); return [S.edge(1)(t)[0], y, (v * 2 - 1) * max(0, S.wAt(t, y) - 0.02)]; }, 0, { flip: true }); return g.build(); };

// ---------------------------------------------------------------- kit: crew, oars, spars, sails
function limbGeo() { return new THREE.LatheGeometry([[0.001, -0.05], [0.7, -0.03], [1, 0.04], [0.98, 0.35], [0.84, 0.95], [0.6, 1.02], [0.001, 1.04]].map((p) => new THREE.Vector2(...p)), 8); }
function torsoGeo() { // y 0 hip .. 1 neck, width in z, depth in x
  const R = [[0, 0.15, 0.115], [0.14, 0.155, 0.12], [0.4, 0.135, 0.1], [0.72, 0.175, 0.12], [0.88, 0.185, 0.1], [0.96, 0.12, 0.07], [1.0, 0.055, 0.05]], g = new Geo();
  g.grid(12, R.length - 1, (u, v) => { const r = R[Math.round(v * (R.length - 1))], a = u * PI * 2, k = 2 / 2.5; return [r[2] * sign(cos(a)) * pow(abs(cos(a)), k), r[0], r[1] * sign(sin(a)) * pow(abs(sin(a)), k)]; }, 0xffffff, { flip: true });
  return g.build();
}
function headGeo() { const g = new THREE.SphereGeometry(1, 12, 9); g.scale(0.095, 0.125, 0.078); g.translate(0.012, 0.13, 0); const n = new THREE.SphereGeometry(0.02, 6, 4); n.translate(0.112, 0.12, 0); const k = new THREE.CylinderGeometry(0.045, 0.05, 0.1, 8, 1, true); k.translate(-0.005, 0.02, 0); return mergeSimple([g, n, k]); }
function mergeSimple(list) {
  const p = [], n = [], idx = []; let o = 0;
  for (const g of list) { p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); const I = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()]; for (const i of I) idx.push(i + o); o += g.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); r.setIndex(idx); return r;
}
const HATS = {
  hair: () => { const g = new THREE.SphereGeometry(1, 12, 6, 0, PI * 2, 0, PI * 0.52); g.scale(0.103, 0.125, 0.087); g.rotateZ(0.35); g.translate(-0.004, 0.142, 0); return g; },
  bun: () => { const a = HATS.hair(), b = new THREE.SphereGeometry(0.05, 8, 6); b.translate(-0.09, 0.2, 0); return mergeSimple([a, b]); },
  cap: () => { const a = new THREE.SphereGeometry(1, 12, 5, 0, PI * 2, 0, PI / 2); a.scale(0.112, 0.085, 0.1); a.translate(0, 0.178, 0); const b = new THREE.CylinderGeometry(0.075, 0.075, 0.012, 10); b.scale(1, 1, 0.95); b.translate(0.085, 0.183, 0); return mergeSimple([a, b]); },
  boater: () => { const a = new THREE.CylinderGeometry(0.17, 0.17, 0.012, 16); a.translate(0, 0.19, 0); const b = new THREE.CylinderGeometry(0.095, 0.1, 0.085, 14); b.translate(0, 0.235, 0); return mergeSimple([a, b]); },
  parasol: () => { const a = new THREE.ConeGeometry(0.46, 0.2, 12, 1, true); a.translate(0, 0.72, 0); const b = new THREE.CylinderGeometry(0.009, 0.009, 0.8, 5); b.translate(0, 0.4, 0); return mergeSimple([a, b]); },
};
// oars lie along +x from the handle (0) to the tip (1, scaled to length). Blade height is real meters.
const BLADES = { // [share of length, half height] outline
  square: { x0: 0.8, w: [[0, 0.02], [0.25, 0.05], [1, 0.075]] },
  spoon: { x0: 0.8, w: [[0, 0.02], [0.3, 0.07], [0.7, 0.085], [1, 0.075]] },
  tulip: { x0: 0.845, w: [[0, 0.02], [0.35, 0.09], [0.7, 0.105], [1, 0.07]] },
  hatchet: { x0: 0.855, w: [[0, 0.02], [0.12, 0.09], [0.35, 0.115], [1, 0.125]], drop: 0.035 },
};
function oarGeo(kind, shaft = 0xb98a4e, blade = 0xd9c49a, tip = null) {
  const b = BLADES[kind], g = new Geo(), W = (v) => { let i = 0; while (i < b.w.length - 2 && v > b.w[i + 1][0]) i++; const p = b.w[i], q = b.w[i + 1]; return lerp(p[1], q[1], ss(p[0], q[0], v)); };
  g.tube([[0, 0, 0], [0.05, 0, 0], [0.055, 0, 0], [0.55, 0, 0], [b.x0 + 0.03, 0, 0]], (u) => (u < 0.3 ? 0.016 : 0.021), shaft, 7);
  g.grid(10, 4, (u, v) => { const y = (v * 2 - 1), h = W(u); return [lerp(b.x0, 1, u), y * h - (b.drop || 0) * ss(0, 0.3, u), 0.018 * (1 - y * y) * ss(0, 0.5, u) - 0.02 * u * u]; }, tip == null ? blade : (u) => (u > 0.42 ? tip : blade));
  return g.build();
}
function doublePaddleGeo(shaft, blade) { // length 1 along z, centered; blade height real
  const g = new Geo(); g.tube([[0, 0, -0.42], [0, 0, 0], [0, 0, 0.42]], 0.015, shaft, 7);
  for (const s of [1, -1]) g.grid(8, 4, (u, v) => { const y = v * 2 - 1, h = 0.015 + 0.075 * sin(min(1, u * 1.25) * PI / 2) * (u > 0.85 ? 1 - (u - 0.85) * 3 : 1); return [0.015 * (1 - y * y) - 0.01, y * h, s * lerp(0.29, 0.5, u)]; }, blade);
  return g.build();
}
function canoePaddleGeo() { // top of the grip at 0, tip at x = 1 (scaled)
  const g = new Geo(); g.tube([[0, 0, 0], [0.62, 0, 0], [0.95, 0, 0]], (u) => 0.015 - 0.006 * u, 0xb27a3c, 7); g.tube([[0.004, 0, -0.045], [0, 0, 0], [0.004, 0, 0.045]], (u) => 0.012 + 0.005 * sin(u * PI), 0xb27a3c, 8);
  g.grid(10, 4, (u, v) => { const h = 0.02 + 0.062 * sin(min(1, u * 1.15) * PI * 0.5) * (u > 0.86 ? sqrt(max(0, 1 - pow((u - 0.86) / 0.15, 2))) : 1); return [lerp(0.6, 1, u), (v * 2 - 1) * h, 0.004]; }, 0xc79352, { wood: 0.3 });
  return g.build();
}

const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _s = V(), _p = V(), _q = new THREE.Color();
const UP = V(0, 1, 0);
export const SAILN = [10, 12];
export class Kit {
  constructor(cap = 24, sails = 2) {
    this.group = new THREE.Group(); this.cap = cap; this.part = {}; this.M = new THREE.Matrix4(); this.maxSails = sails; this.nSails = 0;
    if (sails) {
      const [nu, nv] = SAILN, n = (nu + 1) * (nv + 1), g = new THREE.BufferGeometry(), idx = [], uv = new Float32Array(n * sails * 2);
      for (let s = 0; s < sails; s++) { for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const k = (s * n + j * (nu + 1) + i) * 2; uv[k] = i / nu; uv[k + 1] = j / nv; } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = s * n + j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); } }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * sails * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * sails * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
      this.sailMesh = new THREE.Mesh(g, boatMaterials().sail); this.sailMesh.frustumCulled = false; this.sailMesh.castShadow = true; this.group.add(this.sailMesh);
    }
  }
  slot(name, geo, mat) {
    let p = this.part[name];
    if (!p) {
      p = this.part[name] = { n: 0, mesh: new THREE.InstancedMesh(geo(), mat || boatMaterials().kit, this.cap * (name === 'limb' ? 9 : name === 'spar' ? 4 : 1)) };
      p.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); p.mesh.frustumCulled = false; p.mesh.castShadow = true; p.mesh.receiveShadow = true; p.mesh.setColorAt(0, _q.set(0xffffff)); this.group.add(p.mesh);
    }
    return p;
  }
  put(p, m, col) { if (p.n >= p.mesh.instanceMatrix.count) return; _m.multiplyMatrices(this.M, m); p.mesh.setMatrixAt(p.n, _m); const c = rgb(col); p.mesh.setColorAt(p.n, _q.setRGB(c[0], c[1], c[2])); p.n++; }
  begin(M) { for (const k in this.part) this.part[k].n = 0; this.nSails = 0; if (M) this.M.copy(M); }
  end() {
    for (const k in this.part) { const p = this.part[k]; p.mesh.count = p.n; p.mesh.visible = p.n > 0; p.mesh.instanceMatrix.needsUpdate = true; p.mesh.instanceColor.needsUpdate = true; }
    if (this.sailMesh) { const g = this.sailMesh.geometry; this.sailMesh.visible = this.nSails > 0; g.setDrawRange(0, this.nSails * SAILN[0] * SAILN[1] * 6); if (this.nSails) { g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; g.computeVertexNormals(); } }
  }
  stick(name, geo, a, b, r, col, r2) { _y.subVectors(b, a); const L = _y.length() || 1e-4; _y.divideScalar(L); _x.crossVectors(abs(_y.z) > 0.92 ? UP : _z.set(0, 0, 1), _y).normalize(); _z.crossVectors(_x, _y); mt.makeBasis(_x.multiplyScalar(r), _y.multiplyScalar(L), _z.multiplyScalar(r2 || r)); mt.setPosition(a); this.put(this.slot(name, geo), mt, col); }
  limb(a, b, r, col) { if (this.fp && this.eye && _p.addVectors(a, b).multiplyScalar(0.5).distanceTo(this.eye) < 0.45) return; this.stick('limb', limbGeo, a, b, r, col); }
  spar(a, b, r, col) { this.stick('spar', () => { const g = new THREE.CylinderGeometry(1, 1, 1, 6); g.translate(0, 0.5, 0); return g; }, a, b, r, col); }
  // an object given by its x axis and an up hint
  axes(name, geo, pos, dir, up, col, sx = 1, mat) { _x.copy(dir).normalize(); _z.crossVectors(_x, up).normalize(); _y.crossVectors(_z, _x); mt.makeBasis(_s.copy(_x).multiplyScalar(sx), _y, _z); mt.setPosition(pos); this.put(this.slot(name, geo, mat), mt, col); }
  // yaw: facing direction in the x-z plane (0 = bow), lean: forward lean
  torso(hip, yaw, lean, roll, len, col) { e1.set(roll, -yaw, -lean, 'YZX'); mt.makeRotationFromEuler(e1); mt.scale(_s.set(1, len, 1)); mt.setPosition(hip); this.put(this.slot('torso', torsoGeo), mt, col); return V(0, len, 0).applyEuler(e1).add(hip); }
  head(p, yaw, pitch, skin, hat, hatCol) { if (this.fp) return; e1.set(0, -yaw, -pitch, 'YZX'); mt.makeRotationFromEuler(e1); mt.setPosition(p); this.put(this.slot('head', headGeo), mt, skin); if (hat) this.put(this.slot('hat_' + hat, HATS[hat]), mt, hatCol); }
  sail(sp, st) {
    if (this.nSails >= this.maxSails) return; const [nu, nv] = SAILN, n = (nu + 1) * (nv + 1), g = this.sailMesh.geometry, P = g.attributes.position.array, C = g.attributes.color.array, c = rgb(sp.col || 0xf4f1e6); let o = this.nSails++ * n * 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, o += 3) { sailPoint(sp, st, i / nu, j / nv, _p); _p.applyMatrix4(this.M); P[o] = _p.x; P[o + 1] = _p.y; P[o + 2] = _p.z; C[o] = c[0]; C[o + 1] = c[1]; C[o + 2] = c[2]; }
  }
}
const mt = new THREE.Matrix4(), e1 = new THREE.Euler();

// A sail is a sheet between four corners in the boat's x-y plane: T tack, H top of the luff, P top of the
// leech (= H for a pointed sail), C clew. st: b boom angle (+ = starboard), fill -1..1 which way it bellies,
// luff 0..1 how much it shakes, t time, raise 0..1.
export function sailPoint(sp, st, u, v, out) {
  const { T, H, P, C } = sp, up = st.raise ?? 1, lx = lerp(T[0], H[0], v), ly = lerp(T[1], H[1], v * up), ex = lerp(C[0], P[0], v), ey = lerp(C[1], P[1], v * up);
  const roach = (sp.roach || 0) * sin(v * PI) * (1 - 0.3 * v), a = (lx - ex + roach) * u, y = lerp(ly, ey, u) - (sp.foot || 0) * sin(u * PI) * pow(1 - v, 6), ch = max(0.02, lx - ex + roach);
  const b = st.b + (st.b < 0 ? -1 : 1) * (sp.twist ?? 0.16) * v * abs(st.fill), cb = cos(b), sb = sin(b);
  const L = st.luff || 0, f = 4 * u * (1 - u) * (1.3 - 0.6 * u), wave = L * sin(u * 7 - st.t * 13 + v * 3) * u * (0.35 + 0.65 * sin(st.t * 5.1 + v * 5)) * 0.1 + L * 0.05 * sin(st.t * 9 - v * 8) * u;
  const k = (st.fill * (sp.camber ?? 0.12) * f * (0.3 + 0.7 * ss(0, 0.22, v)) * (1 - 0.35 * v * v) * (1 - 0.8 * L) + wave) * ch;
  return out.set(lx - a * cb + k * sb, y, a * sb + k * cb);
}

// ---------------------------------------------------------------- people
const SKIN = [0xe2b591, 0xc98f68, 0x8d5a3a, 0xf0c9a8, 0x6b4229, 0xd9a47c];
export const LOOKS = {
  1850: { shirts: [0xe9e4d6, 0xb8433a, 0xdcd3bd], legs: 0x5b5346, hats: ['boater', 'cap'], hatc: [0xd9c48c, 0x3a3630], blade: ['square'] },
  1875: { shirts: [0xf2eee2, 0x8f1f2b, 0x2d3f63], legs: 0xe5dfcf, hats: ['cap', 'boater'], hatc: [0x8f1f2b, 0xdcc88e], blade: ['spoon'] },
  1900: { shirts: [0xf4f1e8, 0x7f1d2a, 0xf4f1e8], legs: 0xdcd6c6, hats: ['boater', 'hair', 'cap'], hatc: [0xe2cf94, 0x4a3322, 0x33343a], blade: ['spoon'] },
  1925: { shirts: [0xf1eee5, 0x7f1d2a, 0x24324f], legs: 0xe7e2d4, hats: ['hair', 'cap'], hatc: [0x3b2a1c, 0xe9e5d8], blade: ['spoon'] },
  1950: { shirts: [0xf4f3ee, 0x8a2030, 0xa9adb0], legs: 0x2c3448, hats: ['hair', 'hair', 'cap'], hatc: [0x3b2a1c, 0x8a6a3c, 0xeeeae0], blade: ['spoon'] },
  1975: { shirts: [0xf2f2ee, 0xb5232f, 0xd98a2b, 0x2f5a9a], legs: 0x1f2a44, hats: ['hair', 'bun'], hatc: [0x3b2a1c, 0x6d4a28], blade: ['tulip'] },
  2000: { shirts: [0x7a1622, 0x1c2f66, 0xf0f0ee, 0x2d2f33], legs: 0x16181d, hats: ['hair', 'bun', 'cap'], hatc: [0x3b2a1c, 0x8a6a3c, 0xf1f1ee], blade: ['hatchet'] },
  2025: { shirts: [0x1f6f8b, 0x7a1622, 0xe8e9ea, 0x20242b, 0xd1622b], legs: 0x14161b, hats: ['cap', 'bun', 'hair'], hatc: [0xf1f1ee, 0x2b1c12, 0x5a3b20], blade: ['hatchet'] },
};
export const lookYear = (y) => { let r = 1850; for (const k in LOOKS) if (+k <= y) r = +k; return r; };
function who(year, i, seed = 0) { const L = LOOKS[lookYear(year)], k = (i * 7 + seed * 13) >>> 0, h = k % L.hats.length; return { skin: SKIN[(k * 5 + seed) % SKIN.length], shirt: L.shirts[seed % L.shirts.length], solo: L.shirts[k % L.shirts.length], legs: L.legs, hat: L.hats[h], hatc: L.hatc[h] }; }
const mid = V(), dv = V();
function bone(a, b, l1, l2, hint) { // where the elbow or knee goes
  dv.subVectors(b, a); const d = min(dv.length(), (l1 + l2) * 0.999), q = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = sqrt(max(0, l1 * l1 - q * q)); dv.normalize();
  mid.copy(hint).addScaledVector(dv, -hint.dot(dv)).normalize(); return mid.multiplyScalar(h).addScaledVector(dv, q).add(a).clone();
}
function arm(kit, sh, hand, p, hint) { const e = bone(sh, hand, 0.3, 0.28, hint); kit.limb(sh, e, 0.048, p.solo2 ?? p.shirt); kit.limb(e, hand, 0.038, p.skin); }
function leg(kit, hip, foot, p, hint) { const k = bone(hip, foot, 0.44, 0.44, hint); kit.limb(hip, k, 0.078, p.legs); kit.limb(k, foot, 0.052, p.bare ? p.skin : p.legs); }
const shoulders = (neck, yaw, w = 0.17, drop = 0.07) => [V(neck.x - sin(yaw) * w, neck.y - drop, neck.z + cos(yaw) * w), V(neck.x + sin(yaw) * w, neck.y - drop, neck.z - cos(yaw) * w)]; // [right hand side of a person facing yaw, left]

// One rower facing the stern. ph[side]: stroke phase 0..1, drive first. rest 0..1: oars resting flat.
const DRIVE = 0.4;
export function strokeAngle(p, c = 0.95, f = -0.6) { return p < DRIVE ? lerp(c, f, ss(-0.1, 1.05, p / DRIVE)) : lerp(f, c, ss(0, 1, (p - DRIVE) / (1 - DRIVE))); }
export const strokeWet = (p) => ss(0, 0.05, p) * (1 - ss(DRIVE - 0.03, DRIVE + 0.03, p));
function rower(kit, r, st, p) {
  // r: {x seat, y seat height, sides: [1,-1] or [s], pinX, pinZ, pinY, inb, len, blade, slide, foot}
  const hands = {}; let body = 0, n = 0;
  for (const s of r.sides) {
    const ph = s > 0 ? st.pr : st.pl, rest = s > 0 ? st.restR : st.restL, a = lerp(strokeAngle(ph, r.c0, r.f0), 0.12, rest), wet = strokeWet(ph) * (1 - rest), out = r.len - r.inb;
    const depth = lerp(lerp(0.22, -0.1, wet), 0.03, rest), pitch = (depth - r.pinY) / out, d = V(sin(a) * 1, pitch, s * cos(a)).normalize(), pin = V(r.pinX, r.pinY, s * r.pinZ), h = pin.clone().addScaledVector(d, -r.inb);
    const roll = lerp(1.45, 0.06, max(wet, rest ? 0 : ss(0.9, 1, ph))); // feathered on the way back
    const up = V(0, cos(roll), 0).addScaledVector(_p.crossVectors(d, UP).normalize(), sin(roll));
    kit.axes('oar_' + r.blade, () => oarGeo(r.blade, r.shaft, r.bladeC, r.tip), h, d, up, 0xffffff, r.len, boatMaterials().oar);
    hands[s] = h; body += lerp(strokeSwing(ph), 0.45, rest); n++;
    r.catchP = V(pin.x + d.x * out * 0.92, 0, pin.z + d.z * out * 0.92);
  }
  body /= n; // 0 = catch, 1 = finish
  const sx = r.x + (r.slide || 0) * (ss(0, 0.75, body) - 0.5), lean = lerp(0.42, -0.36, ss(0.2, 1, body)), hip = V(sx, r.y + 0.09, 0);
  const neck = kit.torso(hip, PI, lean, 0, 0.52, p.shirt), [rh, lh] = shoulders(neck, PI);
  kit.head(neck, PI, lean * 0.35, p.skin, p.hat, p.hatc);
  // facing the stern, the right hand is on the port side (-z)
  const one = r.sides.length === 1 ? hands[r.sides[0]] : null, s1 = r.sides[0];
  const hr = one ? V(one.x, one.y, one.z).addScaledVector(V(0, 0, s1), s1 < 0 ? 0.24 : 0.03) : hands[-1], hl = one ? V(one.x, one.y, one.z).addScaledVector(V(0, 0, s1), s1 < 0 ? 0.03 : 0.24) : hands[1];
  arm(kit, rh, hr, p, V(0.4, -0.7, -0.5)); arm(kit, lh, hl, p, V(0.4, -0.7, 0.5));
  for (const s of [-1, 1]) leg(kit, V(sx - 0.02, hip.y, s * 0.085), V(r.foot, r.y + 0.02, s * 0.07), p, V(0, 1, 0));
}
const strokeSwing = (p) => (p < DRIVE ? ss(0, 1, p / DRIVE) : 1 - ss(0.05, 1, (p - DRIVE) / (1 - DRIVE)));

// A paddler facing the bow. st.side, st.p (0..1 through the stroke, drive first), st.rest 0..1
export const PADDLE_DRIVE = 0.55;
function kayaker(kit, x, y, B, st, p, opt = {}) {
  const drive = ss(0, 1, st.p / PADDLE_DRIVE), back = ss(0, 1, (st.p - PADDLE_DRIVE) / (1 - PADDLE_DRIVE)), on = 1 - (st.rest || 0), s = st.side || 1, rev = st.rev ? -1 : 1;
  const sweep = lerp(0.52, -0.5, drive) * (1 - back) * rev, dip = on * (st.p < PADDLE_DRIVE ? ss(-0.12, 0.12, st.p / PADDLE_DRIVE) : 1 - back) * 0.52, tw = -s * sweep * 0.55 * on;
  const hip = V(x, y + 0.08, 0), neck = kit.torso(hip, tw, 0.1 + 0.05 * on, 0, 0.54, p.shirt), [rh, lh] = shoulders(neck, tw);
  kit.head(neck, tw * 0.3 + (st.look || 0), 0.02, p.skin, st.fp ? null : p.hat, p.hatc);
  const c = V(x + 0.44, y + 0.44 + 0.03 * on, s * 0.1 * on), D = V(s * sweep * 1.05 * on, -s * dip, 1).normalize(), L = 2.25;
  if (!opt.passenger) { _x.set(1, 0, 0).addScaledVector(D, -D.x).normalize(); _y.crossVectors(D, _x).normalize(); mt.makeBasis(_x.clone(), _y.clone(), D.clone().multiplyScalar(L)); mt.setPosition(c); kit.put(kit.slot('paddle2', () => doublePaddleGeo(opt.shaft ?? 0x23262b, opt.blade ?? 0xe8e2d2), boatMaterials().oar), mt, 0xffffff); }
  const hr = c.clone().addScaledVector(D, 0.36), hl = c.clone().addScaledVector(D, -0.36);
  arm(kit, rh, hr, p, V(-0.1, -0.8, 0.6)); arm(kit, lh, hl, p, V(-0.1, -0.8, -0.6));
  if (opt.legs) for (const q of [-1, 1]) leg(kit, V(x, hip.y - 0.02, q * 0.09), V(x + 0.8, y + 0.02, q * 0.13), p, V(0, 1, q * 0.2));
  return c.addScaledVector(D, s * L * 0.42);
}
function canoeist(kit, x, y, B, st, p) {
  const drive = ss(0, 1, st.p / PADDLE_DRIVE), back = ss(0, 1, (st.p - PADDLE_DRIVE) / (1 - PADDLE_DRIVE)), on = 1 - (st.rest || 0), s = st.side || 1, k = lerp(0.62, -0.28, drive) * (1 - back) + 0.62 * back, up = st.p < PADDLE_DRIVE ? 1 - ss(-0.1, 0.12, st.p / PADDLE_DRIVE) : sin(back * PI);
  const hip = V(x, y + 0.1, 0), neck = kit.torso(hip, s * -0.25 * on * (k - 0.2), (0.12 + 0.28 * (k + 0.3)) * lerp(0.3, 1, on), 0, 0.54, p.shirt), [rh, lh] = shoulders(neck, 0);
  kit.head(neck, st.look || 0, 0.05, p.skin, st.fp ? null : p.hat, p.hatc);
  const top = V(x + 0.38 + k * 0.32, y + 0.72, s * (B * 0.3)).lerp(V(x + 0.25, y + 0.42, -s * 0.22), 1 - on), tip = V(x + 0.5 + k * 0.85, lerp(-0.42, 0.2, up), s * (B / 2 + 0.16 + 0.22 * sin(back * PI) * (st.p > PADDLE_DRIVE ? 1 : 0))).lerp(V(x + 0.55, y + 0.38, s * 1.05), 1 - on), d = tip.clone().sub(top), L = d.length(); d.divideScalar(L);
  const at = L > 1.45 ? 1.45 : L; kit.axes('cpaddle', canoePaddleGeo, top, d, V(0.05, 1, 0.02).cross(d).cross(V(1, 0, 0)).lengthSq() > 1e-4 ? V(0, 0, s).addScaledVector(d, -d.z * s).normalize() : UP, 0xffffff, at, boatMaterials().oar);
  const low = top.clone().addScaledVector(d, 0.62), hr = s > 0 ? low : top, hl = s > 0 ? top : low;
  arm(kit, rh, hr, p, V(-0.2, -0.6, 0.7)); arm(kit, lh, hl, p, V(-0.2, -0.6, -0.7));
  for (const q of [-1, 1]) leg(kit, V(x, hip.y - 0.02, q * 0.1), V(x + 0.58, y - 0.12, q * 0.1), p, V(0, 1, q * 0.12));
  return V(tip.x, 0, tip.z);
}
function passenger(kit, x, y, p, dress) { // sits low, facing the stern
  const hip = V(x, y + 0.04, 0), neck = kit.torso(hip, PI, -0.35, 0, 0.5, dress ? 0xf3efe6 : p.shirt), [rh, lh] = shoulders(neck, PI); kit.head(neck, PI, -0.1, p.skin, 'bun', 0x4a2f1c);
  arm(kit, rh, V(x - 0.25, y + 0.25, -0.12), { ...p, shirt: 0xf3efe6 }, V(0, -1, -0.4)); const h = V(x - 0.12, y + 0.42, 0.16); arm(kit, lh, h, { ...p, shirt: 0xf3efe6 }, V(0, -1, 0.4));
  kit.stick('limb', limbGeo, V(x + 0.02, y + 0.1, 0), V(x - 0.85, y + 0.06, 0), 0.17, dress ? 0xd9d2e0 : p.legs, 0.24);
  if (dress) { mt.makeRotationFromEuler(e1.set(0.18, 0, -0.2, 'XYZ')); mt.setPosition(h); kit.put(kit.slot('hat_parasol', HATS.parasol), mt, 0xf0e4d2); }
}

// ---------------------------------------------------------------- the boats
const still = { pl: 0.15, pr: 0.15, restL: 1, restR: 1, side: 1, p: 0, rest: 1, b: 0.4, fill: 1, luff: 0, t: 0, raise: 1, hike: 0.5, tiller: 0, bj: 0.35 };
const DEF = {};
export const BOATS = DEF;
// Each entry: label, length, beam, years, c, src, note, hull(year, traffic) -> {geo, S, floor, lid}, draw(kit, st, year, seed)

// --- rowing boats
function whitehall(year, tr) {
  const v = year >= 1865, o = { L: 4.01, B: 1.22, D: 0.5, draft: 0.14, m: 0.47, pb: 2.1, ps: 2.6, tr: 0.46, sb: 0.2, ss: 0.12, rb: 0.03, rs: 0.1, rp: 5, n: 2.15, nb: 1.3, kb: 0.05, boot: -9 }, S = shape(o), g = new Geo(), fl = tr ? 0.05 : -0.06;
  const c = v ? { out: 0xa9713a, below: 0xa9713a, in: 0xb98450, transom: 0x7c4a22, woodOut: 1 } : { out: 0xe6e2d4, below: 0x7b3b2e, in: 0xb7a27c, band: 0x2f4f46, woodOut: 0 };
  if (!v) { o.band = 0.86; o.boot = 0.03; }
  hull(g, S, c, { laps: 8, floor: fl }); const rail = v ? 0x6b3d1c : 0x3d4c42;
  for (const s of [1, -1]) g.rail(S.edge(s, -0.03, 0.004), 0.035, 0.045, rail);
  for (const [x, w] of [[-1.5, 0.42], [-0.25, 0.24], [1.0, 0.24]]) { const t = x / o.L + 0.5; g.box(x, S.sheer(t) - 0.17, 0, w, 0.025, S.wAt(t, S.sheer(t) - 0.19) * 2 - 0.05, v ? 0xc08a52 : 0xa99368); }
  g.box(0, fl + 0.006, 0, 2.4, 0.012, 0.5, 0x9b7a4c);
  for (const s of [1, -1]) { g.box(-0.72, S.sheer(0.33) + 0.03, s * (S.w(0.33) - 0.005), 0.16, 0.03, 0.05, rail); for (const d of [-0.045, 0.045]) g.box(-0.72 + d, S.sheer(0.33) + 0.075, s * S.w(0.33), 0.016, 0.09, 0.016, 0x6a6258, { wood: false }); }
  return { geo: g.build(), S, lid: [0.03, 0.93, 0.12], seat: S.sheer(0.44) - 0.16 };
}
const rowing1 = (h, year, seed) => ({ x: -0.25, y: h.seat, sides: [1, -1], pinX: -0.72, pinZ: h.S.w(0.33), pinY: h.S.sheer(0.33) + 0.09, inb: 0.62, len: 2.35, blade: 'square', shaft: 0xc9a56c, bladeC: 0xd8bd8a, slide: 0, foot: -1.08, c0: 0.7, f0: -0.55 });
DEF.rowboat = {
  label: 'Whitehall rowboat', length: 4.01, beam: 1.22, years: [1840, 1930], c: 'inferred', src: [SRC.whitehall, SRC.whitehallW], note: 'Plan of a Boston Whitehall of about 1900: 13 ft 2 in by 4 ft. The type is 19th century; its use on this reach is a guess.', drive: 'row',
  hull: whitehall, draw(kit, st, year, seed, h) { const p = who(year, 1, seed); const r = rowing1(h); r.y -= 0.09; rower(kit, r, st, p); },
};
// --- canoes
function canoeHull(kind) {
  return (year, tr) => {
    const al = kind === 'alu', o = { L: 5.18, B: al ? 0.915 : 0.9, D: 0.42, draft: 0.11, m: 0.5, pb: 2.0, ps: 2.0, tr: 0, sb: 0.27, ss: 0.27, sp: 4, rb: 0.05, rs: 0.05, rp: 6, n: 2.9, nb: 1.5, th: 0.03, kb: 0.14, ks: 0.14, boot: -9 }, S = shape(o), g = new Geo();
    const paint = year < 1910 ? 0x2c4a35 : year < 1940 ? 0x8a2a22 : 0x2b4a63, c = al ? { out: 0xaeb4b8, below: 0xaeb4b8, in: 0xa3a9ad, rib: 0x8f9599, woodIn: false } : { out: paint, below: paint, in: 0xc68d4f, rib: 0x8f5c2c };
    hull(g, S, c, { nx: 64, stripes: 1, floor: tr ? 0.03 : -0.085, thick: 0.014, ny: 8 });
    const rl = al ? 0xc4c9cc : 0x7a4a22; for (const s of [1, -1]) g.rail(S.edge(s, -0.01, 0), 0.032, 0.03, rl, 44, 0.004, 0.996);
    for (const e of [0, 1]) g.grid(8, 6, (u, v) => { const t = e ? lerp(0.91, 0.997, u) : lerp(0.003, 0.09, u); const p = S.edge(1)(t); return [p[0], p[1] + 0.012, (v * 2 - 1) * S.w(t)]; }, rl, { flip: true, wood: al ? 0 : 0.3 });
    for (const x of [-1.35, 0.1, 1.45]) { const t = x / o.L + 0.5; g.box(x, S.sheer(t) - (x === 0.1 ? 0.02 : 0.08), 0, x === 0.1 ? 0.06 : 0.24, 0.02, S.wAt(t, S.sheer(t) - (x === 0.1 ? 0.03 : 0.09)) * 2 - 0.03, al ? 0xb4babd : 0xc79a5c); }
    return { geo: g.build(), S, lid: [0.03, 0.97, 0.1], seat: 0.18 };
  };
}
const canoeDraw = (pairs) => (kit, st, year, seed, h) => {
  const a = who(year, 1, seed), b = who(year, 2, seed); a.shirt = a.solo; b.shirt = b.solo;
  const tip = canoeist(kit, -1.35, h.seat - 0.02, 0.62, st, a);
  if (pairs && seed % 2 === 0 && year < 1940) passenger(kit, 0.75, 0.06, b, true); else if (pairs) canoeist(kit, 0.95, h.seat - 0.02, 0.66, { ...st, side: -st.side }, b);
  st.tip = tip;
};
DEF.canoe = { label: 'Wood and canvas canoe', length: 5.18, beam: 0.9, years: [1885, 1960], c: 'inferred', src: [SRC.otca, SRC.hub], note: 'Length 17 ft and beam 35.5 in from one measured Old Town canoe of 1916 or 1917. The canoe craze is documented; most liveries were upriver in Newton.', drive: 'canoe', hull: canoeHull('canvas'), draw: canoeDraw(false) };
DEF.canoepair = { ...DEF.canoe, draw: canoeDraw(true) };
DEF.alucanoe = { ...DEF.canoe, label: 'Aluminum canoe', beam: 0.915, years: [1946, null], src: [SRC.grumman], note: 'A 17 ft aluminum canoe, 36 in wide. Its use here is a guess.', c: 'imagined', hull: canoeHull('alu'), draw: canoeDraw(true) };
// --- kayaks
function kayakHull(o, col, k) {
  return (year, tr) => {
    const S = shape({ boot: -9, tr: 0, ...o }), g = new Geo(), hc = typeof col.out === 'function' ? col.out(year, tr) : col.out, dc = typeof col.deck === 'function' ? col.deck(year, tr) : col.deck;
    hull(g, S, { out: hc, below: col.below ?? hc, in: 0x2a2a2a, woodIn: false }, { nx: 36, inT: [0.14, 0.86], floor: tr ? 0.03 : -o.draft + 0.03, ny: 8 });
    const P = deck(g, S, dc, { camber: k.camber, hole: k.hole, rim: k.rim, ridge: k.ridge, rimH: k.rimH ?? 0.02 });
    const sx = (k.hole.t - 0.5) * o.L - k.hole.dt * o.L * 0.45; g.box(sx, 0.02, 0, 0.36, 0.05, 0.36, 0x25262a, { wood: false }); g.box(sx - 0.2, 0.17, 0, 0.05, 0.26, 0.34, 0x25262a, { wood: false, rz: 0.18 });
    k.more && k.more(g, S, P, o);
    return { geo: g.build(), S, lid: [k.hole.t - k.hole.dt * 0.95, k.hole.t + k.hole.dt * 0.95, o.D - o.draft - 0.02], seat: 0.045, sx: sx + 0.03 };
  };
}
const kayakDraw = (opt) => (kit, st, year, seed, h) => { const p = who(year, 1, seed); p.shirt = opt.pfd ? [0xd8482c, 0xe2a31b, 0x2b6ea3, 0xb7c93a][seed % 4] : p.solo; if (opt.pfd) p.solo2 = 0x2e3238; st.tip = kayaker(kit, h.sx, h.seat, 0.6, st, p, { ...opt, legs: true }); };
const line = (g, P, a, b, col = 0x1b1c1f, r = 0.005) => g.tube([a, b].flatMap(([t, q], i, A) => (i ? [0.25, 0.5, 0.75, 1].map((e) => { const p = P(lerp(A[0][0], t, e), lerp(A[0][1], q, e)); p[1] += 0.008; return p; }) : [(() => { const p = P(t, q); p[1] += 0.008; return p; })()])), r, col, 5);
DEF.folding = {
  label: 'Folding kayak', length: 5.2, beam: 0.87, years: [1905, null], c: 'imagined', src: [SRC.klepper], note: 'Dimensions are documented for a two-seat Klepper. That one was on this river in 1950 is a guess.', drive: 'kayak',
  hull: kayakHull({ L: 5.2, B: 0.87, D: 0.36, draft: 0.12, m: 0.5, pb: 1.75, ps: 1.75, sb: 0.14, ss: 0.14, rb: 0.12, rs: 0.12, rp: 5, n: 1.75, nb: 1.2, kb: 0.05, ks: 0.05 }, { out: 0x7d8387, deck: 0x2f5b86 }, { camber: 0.1, ridge: 1.05, rim: 0x9a6a35, hole: { t: 0.47, dt: 0.19, b: 0.66 }, more: (g, S, P) => { for (const s of [1, -1]) g.rail(S.edge(s, -0.03, 0.002), 0.03, 0.03, 0x6f777b, 30, 0.02, 0.98); line(g, P, [0.7, 0], [0.97, 0], 0xd8d2c0, 0.008); line(g, P, [0.24, 0], [0.03, 0], 0xd8d2c0, 0.008); } }),
  draw: kayakDraw({ shaft: 0xb98a4e, blade: 0xcfa468 }),
};
DEF.fiberglass = {
  label: 'Fiberglass kayak', length: 4.0, beam: 0.6, years: [1960, 1990], c: 'inferred', src: [SRC.slalom], note: 'The slalom rule size of the time, about 4 m by 60 cm. Clubs made them in shared molds.', drive: 'kayak',
  hull: kayakHull({ L: 4.0, B: 0.6, D: 0.3, draft: 0.11, m: 0.49, pb: 1.9, ps: 1.9, sb: 0.03, ss: 0.03, rb: 0.2, rs: 0.2, rp: 2.6, n: 2.5, nb: 1.7 }, { out: 0xf0ede2, deck: 0xd9641e }, { camber: 0.09, ridge: 1.5, rim: 0xf0ede2, hole: { t: 0.47, dt: 0.095, b: 0.7 }, more: (g, S) => { for (const s of [1, -1]) g.rail(S.edge(s, -0.012, 0.002), 0.012, 0.025, 0x26282b, 30, 0.01, 0.99); } }),
  draw: kayakDraw({ pfd: true, shaft: 0xb98a4e, blade: 0xe4dfcf }),
};
const recCols = [0xe8b21a, 0xc8321f, 0x2f78b5, 0x5e9a35];
const recMore = (new_) => (g, S, P) => {
  line(g, P, [0.68, -0.6], [0.8, 0.6]); line(g, P, [0.68, 0.6], [0.8, -0.6]); line(g, P, [0.28, -0.6], [0.2, 0.6]); line(g, P, [0.28, 0.6], [0.2, -0.6]);
  for (const t of [0.012, 0.988]) { const p = S.edge(1)(t); g.box(p[0], p[1] + 0.01, 0, 0.12, 0.03, 0.03, 0x202226, { wood: false }); }
  if (new_) { const p = P(0.2, 0); g.box(p[0], p[1] + 0.004, 0, 0.34, 0.02, 0.26, 0x1f2124, { wood: false }); }
};
DEF.reckayak = {
  label: 'Recreational kayak', length: 3.66, beam: 0.76, years: [1995, null], c: 'inferred', src: [SRC.loon], note: 'Measured size of a 12 ft plastic recreational kayak, 30 in wide.', drive: 'kayak', colors: recCols,
  hull: kayakHull({ L: 3.66, B: 0.76, D: 0.36, draft: 0.11, m: 0.48, pb: 2.0, ps: 2.0, sb: 0.07, ss: 0.04, rb: 0.17, rs: 0.13, rp: 4, n: 2.9, nb: 1.6, kb: 0.1, ks: 0.05 }, { out: (y, tr) => (tr ? 0xf0f0f0 : y < 2010 ? 0xc8321f : 0xe8b21a), deck: (y, tr) => (tr ? 0xffffff : y < 2010 ? 0xcf3a24 : 0xeeb91f) }, { camber: 0.075, ridge: 1.8, rim: 0x24262a, rimH: 0.03, hole: { t: 0.48, dt: 0.155, b: 0.66 }, more: recMore(true) }),
  draw: kayakDraw({ pfd: true, blade: 0x1f2226 }),
};

// --- racing shells
const oarLook = (year) => { const k = lookYear(year); return { 1850: { blade: 'square', shaft: 0xc2a067, bladeC: 0xd7c08f }, 1875: { blade: 'spoon', shaft: 0xb98a4e, bladeC: 0x8f1f2b }, 1900: { blade: 'spoon', shaft: 0xb98a4e, bladeC: 0x7f1d2a }, 1925: { blade: 'spoon', shaft: 0xb98a4e, bladeC: 0x7f1d2a }, 1950: { blade: 'spoon', shaft: 0xb98a4e, bladeC: 0xf0eee6, tip: 0x7f1d2a }, 1975: { blade: 'tulip', shaft: 0xb98a4e, bladeC: 0xf0eee6, tip: 0xb5232f }, 2000: { blade: 'hatchet', shaft: 0x1c1e22, bladeC: 0xf0f0ee, tip: 0x7a1622 }, 2025: { blade: 'hatchet', shaft: 0x1c1e22, bladeC: 0xf0f0ee, tip: 0x1f4f8b } }[k]; };
function shellHull(nSeats, cox) {
  return (year, tr) => {
    const old = year < 1857 && nSeats > 1, L = old ? 11.3 : { 1: year < 1890 ? 9.1 : 8.2, 4: year < 1890 ? 12.5 : cox ? 13.4 : 12.7, 8: year < 1990 ? 18.3 : 17.5 }[nSeats], B = old ? 0.91 : { 1: year < 1890 ? 0.3 : 0.29, 4: 0.5, 8: 0.6 }[nSeats];
    const wood = year < 1965, o = { L, B, D: old ? 0.44 : nSeats > 1 ? 0.36 : 0.26, draft: old ? 0.17 : nSeats > 1 ? 0.17 : 0.1, m: 0.5, pb: old ? 2.2 : 2.6, ps: old ? 2.4 : 2.6, tr: old ? 0.12 : 0, sb: old ? 0.16 : 0.02, ss: old ? 0.12 : 0.02, rb: 0.05, rs: 0.05, rp: 4, n: 2.05, nb: 1.5, boot: -9 }, S = shape(o), g = new Geo();
    const body = wood ? (old ? 0xb08a56 : year < 1890 ? 0xc79c62 : 0x9a5a2c) : year < 1990 ? 0xeeeae0 : year < 2010 ? 0xf3f3f1 : 0x24272c, deckC = wood ? 0xd9c79c : year < 1990 ? 0xe3dccb : year < 2010 ? 0xeaeae8 : 0x2b2e34;
    const sp = old ? 1.12 : 1.4, back = old ? 1.0 : cox ? 1.5 : 0.35, x0 = -((nSeats - 1) * sp) / 2 + (nSeats > 1 ? back * 0.35 : -0.15), a = (x0 - 1.0 - (cox || old ? 0.9 : 0)) / L + 0.5, b = (x0 + (nSeats - 1) * sp + 0.75) / L + 0.5; // stroke seat (nearest the stern) first
    const fl = tr || !old ? 0.05 : -0.08, seat = old ? 0.14 : nSeats > 1 ? 0.12 : 0.1;
    hull(g, S, { out: body, below: body, in: wood ? 0xb98a55 : 0x3a3d42, woodIn: wood, woodOut: wood }, { nx: 44, laps: old ? 7 : 0, ny: 7, floor: fl, thick: 0.012 });
    if (!old) { deck(g, S, deckC, { t0: 0.001, t1: a, camber: 0.04, wood: wood ? 0.4 : 0 }); deck(g, S, deckC, { t0: b, t1: 0.999, camber: 0.04, wood: wood ? 0.4 : 0 }); g.box((b - 0.5) * L, S.sheer(b) + 0.05, 0, 0.02, 0.09, S.w(b) * 1.7, deckC, { rz: -0.4 }); g.tube([[S.edge(1)(0.999)[0], S.sheer(0.999) + 0.02, 0], [S.edge(1)(0.999)[0] + 0.05, S.sheer(0.999) + 0.02, 0]], 0.022, 0xf2f2f0, 6); }
    for (const s of [1, -1]) g.rail(S.edge(s, -0.012, 0.002), 0.022, 0.024, wood ? 0x7a4520 : 0x33363b, 40, old ? 0 : 0.01, 0.99);
    const seats = [];
    for (let i = 0; i < nSeats; i++) {
      const x = x0 + i * sp, side = nSeats === 1 ? [1, -1] : [i % 2 ? 1 : -1]; g.box(x, seat, 0, old ? 0.22 : 0.26, 0.025, old ? S.w(x / L + 0.5) * 2 - 0.05 : min(0.3, B - 0.06), old ? 0xa98754 : 0x4a3826); g.box(x - 0.85, seat - 0.0, 0, 0.03, 0.12, min(0.32, B - 0.1), 0x3a3129, { rz: 0.5 });
      const pz = old ? S.w((x - 0.42) / L + 0.5) : nSeats === 1 ? 0.79 : 0.84, py = (old ? S.sheer(0.5) + 0.06 : seat + 0.17), pinX = x - 0.42;
      for (const s of side) { const w = S.w(pinX / L + 0.5) - 0.01, y = S.sheer(0.5), rc = wood ? 0x5a5650 : 0xb9bdc1;
        if (old) for (const d of [-0.04, 0.04]) g.box(pinX + d, y + 0.05, s * w, 0.016, 0.1, 0.016, 0x6b5a40);
        else { g.tube([[pinX + 0.3, y, s * w], [pinX, py - 0.05, s * pz]], 0.011, rc, 5); g.tube([[pinX - 0.3, y, s * w], [pinX, py - 0.05, s * pz]], 0.011, rc, 5); g.tube([[pinX, y - 0.05, s * w], [pinX, py - 0.05, s * pz]], 0.009, rc, 5); g.tube([[pinX, py - 0.06, s * pz], [pinX, py + 0.06, s * pz]], 0.012, rc, 6); } }
      seats.push({ x, y: seat - 0.05, sides: side, pinX, pinZ: pz, pinY: py, inb: nSeats === 1 ? 0.86 : old ? 0.9 : 1.1, len: nSeats === 1 ? 2.9 : old ? 3.7 : 3.75, slide: year < 1870 ? 0 : 0.55, foot: x - 0.88, c0: old ? 0.6 : 0.92, f0: -0.55 });
    }
    return { geo: g.build(), S, seats, coxX: x0 - 1.45, cox: cox || old, old, lid: null, seat };
  };
}
function shellDraw(kit, st, year, seed, h) {
  const ol = oarLook(year); h.seats.forEach((r, i) => { const p = who(year, i, seed); p.bare = year >= 1900; rower(kit, Object.assign(r, ol), st, p); });
  if (h.cox) { const p = who(year, 11, seed), hip = V(h.coxX, h.seat - 0.02, 0), neck = kit.torso(hip, 0, 0.12, 0, 0.48, p.shirt), [a, b] = shoulders(neck, 0, 0.15); kit.head(neck, st.look || 0, 0, p.skin, 'cap', p.hatc); arm(kit, a, V(h.coxX + 0.2, h.seat + 0.15, 0.2), p, V(-0.3, -0.7, 0.5)); arm(kit, b, V(h.coxX + 0.2, h.seat + 0.15, -0.2), p, V(-0.3, -0.7, -0.5)); for (const q of [-1, 1]) leg(kit, V(h.coxX, hip.y, q * 0.07), V(h.coxX + 0.55, h.seat - 0.05, q * 0.08), p, V(0, 1, q * 0.2)); }
}
const shellNote = 'Sizes from the 1870s come from the American Cyclopaedia; later ones are typical figures. Seats, riggers and colors are simplified.';
DEF.single = { label: 'Single scull', length: 8.2, beam: 0.29, years: [1857, null], c: 'inferred', src: [SRC.cyclo, SRC.pbs], note: shellNote, drive: 'shell', hull: shellHull(1), draw: shellDraw };
DEF.four = { label: 'Four', length: 12.7, beam: 0.5, years: [1857, null], c: 'inferred', src: [SRC.cyclo, SRC.pbs], note: shellNote, drive: 'shell', hull: shellHull(4), draw: shellDraw };
DEF.eight = { label: 'Eight with coxswain', length: 18.3, beam: 0.6, years: [1844, null], c: 'inferred', src: [SRC.cyclo, SRC.pbs], note: 'In 1850 this is an eight-oared barge like those of the 1852 Harvard and Yale race, about 37 ft by 3 ft, with oars on the rail. Later it is an outrigged shell.', drive: 'shell', hull: shellHull(8, true), draw: shellDraw };

// --- launches
DEF.launch = {
  label: 'Coaching launch', length: 6.4, beam: 1.6, years: [1922, null], c: 'imagined', src: [SRC.mit, SRC.wintech], note: 'MIT had its first real coaching launch in 1922. The wooden launch is a guess; the modern one is about 5.2 m by 2.1 m, after a current catalog.', drive: 'motor',
  hull(year, tr) {
    const g = new Geo(), old = year < 1970;
    if (old) {
      const S = shape({ L: 6.4, B: 1.6, D: 0.8, draft: 0.3, m: 0.45, pb: 2.0, ps: 3, tr: 0.7, sb: 0.2, ss: 0.02, rb: 0.12, rs: 0.12, n: 1.9, nb: 1.2, kb: 0.15, boot: 0.03 }); hull(g, S, { out: 0xf0ece0, below: 0x6d2f25, in: 0xa9713a, transom: 0x7c4a22 }, { floor: 0.06, nx: 30 });
      deck(g, S, 0x9a5b2a, { t0: 0.6, t1: 0.998, camber: 0.07, wood: 0.8 }); for (const s of [1, -1]) g.rail(S.edge(s, -0.03, 0.01), 0.05, 0.05, 0x6b3d1c); g.box(0.62, 0.72, 0, 0.03, 0.34, 1.25, 0x8a5026, { rz: 0.25 }); g.box(-0.4, 0.42, 0, 0.9, 0.5, 0.55, 0x8a5026); g.box(-1.7, 0.3, 0, 0.45, 0.05, 1.2, 0x8a5026); g.tube([[2.9, 0.75, 0], [2.9, 1.25, 0]], 0.012, 0x8f8a80);
      return { geo: g.build(), S, seat: 0.33, dx: 0.15, cx: -1.25, floor: 0.06 };
    }
    const S = shape({ L: 5.18, B: 2.1, D: 0.7, draft: 0.2, m: 0.4, pb: 3.2, ps: 5, tr: 0.92, sb: 0.12, ss: 0, rb: 0.3, rs: 0.02, n: 3.6, nb: 2.2, kb: 0.35, boot: -9 }); hull(g, S, { out: 0xeef0f1, below: 0xeef0f1, in: 0xd9dcde, transom: 0xe4e7e9, woodIn: false }, { floor: 0.08, nx: 26 });
    for (const s of [1, -1]) g.rail(S.edge(s, -0.05, 0.01), 0.06, 0.07, 0x23262b); g.box(0.1, 0.5, 0.35, 0.4, 0.85, 0.6, 0xe4e7e9, { wood: false }); g.box(0.28, 1.0, 0.35, 0.03, 0.3, 0.56, 0x6c7f8c, { rz: 0.3, wood: false }); g.box(-0.95, 0.32, 0, 0.42, 0.42, 1.2, 0xc8ccd0, { wood: false });
    g.box(-2.72, 0.66, 0, 0.36, 0.5, 0.3, 0x1f2226, { wood: false }); g.box(-2.7, 0.12, 0, 0.18, 0.75, 0.1, 0x33373c, { wood: false });
    return { geo: g.build(), S, seat: 0.53, dx: -0.42, cx: -0.95, floor: 0.08 };
  },
  draw(kit, st, year, seed, h) {
    const p = who(year, 3, seed), q = who(year, 5, seed), y = h.floor; p.shirt = p.solo; q.shirt = year < 1970 ? 0x40464f : 0x23405f; q.legs = 0x4b4a45;
    { const hip = V(h.dx, y + 0.86, 0.35), n = kit.torso(hip, 0, 0.04, 0, 0.56, q.shirt), [a, b] = shoulders(n, 0); kit.head(n, st.look || 0, 0, q.skin, 'cap', q.hatc); arm(kit, a, V(h.dx + 0.34, y + 1.02, 0.5), q, V(-0.3, -0.8, 0.4)); arm(kit, b, V(h.dx + 0.34, y + 1.02, 0.2), q, V(-0.3, -0.8, -0.4)); for (const s of [-1, 1]) leg(kit, V(h.dx, y + 0.86, 0.35 + s * 0.09), V(h.dx, y + 0.02, 0.35 + s * 0.1), q, V(1, 0, 0)); }
    { const x = h.cx - 0.55, hip = V(x, y + 0.86, -0.4), n = kit.torso(hip, 0.2, 0.05, 0, 0.56, p.shirt), [a, b] = shoulders(n, 0.2); kit.head(n, 0.2, 0, p.skin, p.hat, p.hatc); const m = V(n.x + 0.26, n.y + 0.1, n.z); arm(kit, a, m, p, V(0, -1, 0.5)); arm(kit, b, V(x + 0.1, y + 0.9, -0.66), p, V(-0.5, -0.5, -0.5)); if (year < 1990) kit.stick('hat_megaphone', () => { const c = new THREE.CylinderGeometry(1, 0.25, 1, 12, 1, true); c.translate(0, 0.5, 0); return c; }, V(n.x + 0.13, n.y + 0.11, n.z), V(n.x + 0.52, n.y + 0.15, n.z + 0.05), 0.1, 0xb9bdc1); for (const s of [-1, 1]) leg(kit, V(x, y + 0.86, -0.4 + s * 0.09), V(x, y + 0.02, -0.4 + s * 0.12), p, V(1, 0, 0)); }
  },
};

// --- sailing boats. rig: mast [x, foot y, top y]; main, jib corners; sail data for the physics
const PHYS = (A, ce, mass, crew, lwl, B, board, extra) => ({ A, ce, mass, crew, lwl, B, board, ...extra });
function sailDraw(kit, st, year, seed, h) {
  const R = h.rig, up = st.raise ?? 1, M0 = kit.M.clone(), wood = R.sparC;
  if (up < 0.999) { // the mast hinges aft at its foot
    const f = V(R.mast[0], R.mast[1], 0), a = (1 - ss(0, 1, up)) * 1.5; kit.M.multiply(new THREE.Matrix4().makeTranslation(f.x, f.y + (1 - up) * 0.35, 0)).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(-f.x, -f.y, 0));
  }
  const s = { b: st.b * up, fill: st.fill, luff: st.luff, t: st.t, raise: up };
  kit.spar(V(R.mast[0], R.mast[1], 0), V(R.mast[0] - (R.rake || 0), R.mast[2], 0), R.mastR || 0.035, wood);
  const cl = sailPoint(R.main, s, 1, 0, V()), g0 = V(R.mast[0], R.main.T[1] - 0.04, 0), be = V(cl.x, cl.y - 0.04, cl.z);
  if (R.boom !== false) kit.spar(g0, be.clone().lerp(g0, -0.03), 0.026, wood);
  if (up > 0.97) {
    kit.sail(R.main, s); if (R.gaff) { const th = sailPoint(R.main, s, 0, 1, V()), pk = sailPoint(R.main, s, 1, 1, V()); kit.spar(th, pk.clone().lerp(th, -0.04), 0.024, wood); kit.spar(V(R.mast[0], R.mast[2] - 0.1, 0), th.clone().lerp(pk, 0.55), 0.006, 0xd8cfb8); }
    if (R.jib) { kit.sail(R.jib, { ...s, b: st.bj, luff: max(st.luff, st.jl || 0) }); const jc = sailPoint(R.jib, { ...s, b: st.bj }, 1, 0, V()); kit.spar(jc, V(R.jib.C[0] - 0.7, h.S.sheer(0.4), sign(st.bj || 1) * h.S.w(0.4) * 0.85), 0.005, 0xe8e4d8); }
  } else kit.limb(g0.clone().add(V(0, 0.09, 0)), be.clone().add(V(0, 0.09, 0)), 0.08, R.main.col || 0xf4f1e6);
  if (R.stays) { const top = V(R.mast[0] - (R.rake || 0) * 0.8, R.stays, 0); kit.spar(V(h.S.o.L / 2 - 0.12, h.S.sheer(0.97), 0), top, 0.004, 0x8d9296); if (up > 0.97) for (const q of [1, -1]) kit.spar(V(R.mast[0] - 0.12, h.S.sheer(0.6), q * h.S.w(0.6) * 0.96), top, 0.004, 0x8d9296); }
  if (up > 0.97) { // a wind arrow at the top: it points where the wind comes from
    const top = V(R.mast[0] - (R.rake || 0), R.mast[2] + 0.06, 0), a = st.vane || 0, d = V(cos(a) * 0.2, 0, -sin(a) * -0.2); kit.spar(top.clone().sub(d), top.clone().add(d), 0.008, 0xc23b22);
  }
  kit.M.copy(M0);
  if (up > 0.97) kit.spar(be.clone().lerp(g0, R.sheet ?? 0.1), V(R.horse ?? -h.S.o.L / 2 + 0.25, h.S.sheer(0.05) - 0.02, 0), 0.006, 0xe8e4d8);
  // rudder and tiller
  const rx = -h.S.o.L / 2 - 0.02, ty = h.S.sheer(0) + 0.03, ta = -(st.tiller || 0) * 0.6, te = V(rx + cos(ta) * 0.95, ty + 0.1, sin(ta) * 0.95); kit.spar(V(rx, ty, 0), te, 0.018, 0x8a5a2c); kit.stick('spar', null, V(rx - 0.02, ty + 0.04, 0), V(rx - 0.06, -0.45, 0), 0.02, 0x8a5a2c, 0.02);
  kit.spar(V(rx - 0.14 * cos(ta), 0.2, -0.14 * sin(ta)), V(rx - 0.18 * cos(ta), -0.5, -0.18 * sin(ta)), 0.05, 0x8a5a2c);
  // crew: the helm sits on the windward side and leans out as needed
  const n = st.crew ?? h.crew ?? 1, wz = -clamp(st.hike, -1, 1);
  for (let i = 0; i < n; i++) {
    const p = who(year, i + 1, seed); p.shirt = p.solo; if (year > 1990) { p.shirt = [0xd8482c, 0x2b6ea3, 0xe2a31b][(seed + i) % 3]; p.solo2 = 0x30353c; }
    const x = h.sit + i * 0.85, t = x / h.S.o.L + 0.5, aw = abs(wz), fz = clamp(wz / 0.12, -1, 1) * (i ? min(0.95, -0.5 + aw * 2.6) : aw < 0.25 ? 0.72 : min(1.02, 0.72 + (aw - 0.25) * 0.6)), sd = fz < 0 ? -1 : 1, out = abs(fz) + (aw > 0.75 ? 0.1 : 0), z = fz * h.S.w(t), y = h.S.sheer(t) - 0.02 - (1 - min(1, out)) * 0.12, lean = max(0, aw - 0.35) * 0.9, yaw = -sd * 1.05;
    if (st.fp && i === 0) continue;
    const hip = V(x, y + 0.08, z), nk = V(0, 0, 0); e1.set(0, 0, 0); const neck = kit.torso(hip, yaw, 0.12 - lean, 0, 0.54, p.shirt), [a, b] = shoulders(neck, yaw); nk.copy(neck); kit.head(neck, clamp(yaw, -0.5, 0.5), 0, p.skin, p.hat, p.hatc);
    const tillerHand = te.clone().lerp(hip, 0.12), sheetHand = V(x + 0.32, y + 0.3, z - sd * 0.32); arm(kit, a, sd > 0 ? sheetHand : i ? V(x + 0.1, y + 0.1, z - sd * 0.2) : tillerHand, p, V(-0.2, -0.8, 0.3)); arm(kit, b, sd > 0 ? (i ? V(x + 0.1, y + 0.1, z - sd * 0.2) : tillerHand) : sheetHand, p, V(-0.2, -0.8, -0.3));
    for (const q of [-1, 1]) leg(kit, V(x + q * 0.08, hip.y - 0.02, z - sd * 0.05), V(x + 0.1 + q * 0.1, h.floor + 0.03, z - sd * (0.55 + 0.1 * q)), p, V(0, 1, -sd * 0.4));
  }
}
function openBoat(o, c, x) {
  return (year, tr) => {
    const S = shape(o), g = new Geo(), fl = tr ? 0.1 : x.floor; hull(g, S, typeof c === 'function' ? c(year) : c, { nx: 34, laps: x.laps || 0, floor: fl, ny: 9 });
    const wood = x.deckC ?? 0xc9b27c; deck(g, S, wood, { t0: x.fore, t1: 0.998, camber: 0.05, wood: x.woodDeck ? 0.8 : 0 }); // foredeck
    for (const s of [1, -1]) { g.grid(24, 1, (u, v) => { const t = lerp(0.0, x.fore, u), w = S.w(t); return [S.edge(1)(t)[0], S.sheer(t) + 0.012 * v, s * lerp(w, max(0, w - x.side), v)]; }, wood, { flip: s < 0, wood: x.woodDeck ? 0.3 : 0 }); g.rail((t) => { const p = S.edge(s, -0.03, -x.side)(t); return p; }, 0.02, 0.09, x.coam, 24, 0.02, x.fore); g.rail(S.edge(s, -0.035, 0.008), 0.03, 0.045, x.rub, 34); }
    g.box((x.fore - 0.5) * o.L, S.sheer(x.fore) + 0.03, 0, 0.025, 0.12, S.w(x.fore) * 2 - x.side, x.coam);
    for (const bx of x.thwarts || []) g.box(bx, S.sheer(0.5) - 0.16, 0, 0.24, 0.03, S.wAt(bx / o.L + 0.5, S.sheer(0.5) - 0.18) * 2 - 0.06, x.coam);
    if (x.board) g.box(x.board[0], fl + x.board[2] / 2, 0, x.board[1], x.board[2], 0.05, x.coam);
    return { geo: g.build(), S, lid: [0.02, 0.97, max(0.08, (o.D - o.draft) * 0.45)], rig: x.rig(year), sit: x.sit, floor: fl, crew: x.crew || 1 };
  };
}
const cream = 0xf2ead2, white = 0xf6f5ef;
DEF.gaffsloop = {
  label: 'Small gaff sloop', length: 5.5, beam: 2.0, years: [1820, 1890], c: 'imagined', src: [], note: 'A small working sloop. No plan was found for this river, so size and rig are guesses in the style of the time.', drive: 'sail', mast: 'lower',
  phys: PHYS(13.5, 2.5, 420, 150, 5.0, 2.0, 0.55),
  hull: openBoat({ L: 5.5, B: 2.0, D: 0.78, draft: 0.32, m: 0.52, pb: 2.0, ps: 2.8, tr: 0.62, sb: 0.26, ss: 0.12, rb: 0.08, rs: 0.18, n: 1.9, nb: 1.2, kb: 0.1, boot: 0.03, band: 0.88 }, { out: 0x23282a, below: 0x6d3a2a, in: 0x8f7a58, band: 0xd8cfae }, {
    laps: 9, floor: -0.12, fore: 0.72, side: 0.1, coam: 0x7a5a34, rub: 0x5b4024, woodDeck: 1, deckC: 0xb79a66, thwarts: [-0.6, 0.7], board: [0.35, 0.9, 0.5], sit: -1.55, crew: 1,
    rig: () => ({ mast: [1.15, 0.2, 4.6], mastR: 0.055, gaff: 1, sparC: 0x9a7038, sheet: 0.06, stays: 4.1, main: { T: [1.08, 1.0], H: [1.08, 3.5], P: [-0.85, 5.1], C: [-2.75, 1.15], col: 0xd9c49a, camber: 0.13, twist: 0.24 }, jib: { T: [2.62, 0.72], H: [1.2, 3.9], P: [1.18, 3.88], C: [1.15, 0.85], col: 0xd9c49a, camber: 0.11 } }),
  }), draw: sailDraw,
};
DEF.catboat = {
  label: 'Catboat', length: 5.5, beam: 2.3, years: [1860, 1920], c: 'imagined', src: [SRC.beetle], note: 'The catboat type is common in 19th century New England. This size comes from the project notes and is a guess.', drive: 'sail', mast: 'lower',
  phys: PHYS(17.5, 2.6, 480, 150, 5.2, 2.3, 0.62),
  hull: openBoat({ L: 5.5, B: 2.3, D: 0.72, draft: 0.26, m: 0.48, pb: 2.5, ps: 3.2, tr: 0.7, sb: 0.24, ss: 0.08, rb: 0.1, rs: 0.16, n: 2.2, nb: 1.4, boot: 0.03 }, { out: white, below: 0x8a3a2c, in: 0xb58a55, transom: 0x8a5326 }, {
    floor: -0.08, fore: 0.62, side: 0.16, coam: 0x9a6230, rub: 0x7a4a22, woodDeck: 1, deckC: 0xd6c08a, board: [0.1, 1.0, 0.46], sit: -1.45, crew: 1,
    rig: () => ({ mast: [2.2, 0.2, 5.1], mastR: 0.06, gaff: 1, sparC: 0xb07f3e, sheet: 0.05, main: { T: [2.12, 0.98], H: [2.12, 3.75], P: [-0.4, 5.75], C: [-2.95, 1.2], col: cream, camber: 0.13, twist: 0.22 } }),
  }), draw: sailDraw,
};
DEF.beetle = {
  label: 'Small catboat', length: 3.76, beam: 1.85, years: [1921, null], c: 'inferred', src: [SRC.beetle], note: 'Built to the size of the Beetle Cat of 1921: 12 ft 4 in by 6 ft 1 in, 140 square feet of sail. That one sailed here is a guess.', drive: 'sail', mast: 'lower',
  phys: PHYS(13.0, 2.3, 204, 150, 3.6, 1.85, 0.5),
  hull: openBoat({ L: 3.76, B: 1.85, D: 0.62, draft: 0.18, m: 0.48, pb: 2.6, ps: 3.2, tr: 0.72, sb: 0.2, ss: 0.06, rb: 0.1, rs: 0.12, n: 2.3, nb: 1.5, boot: 0.03 }, { out: white, below: 0x2f5b4a, in: 0xb58a55, transom: 0x8a5326 }, {
    floor: -0.06, fore: 0.6, side: 0.14, coam: 0x9a6230, rub: 0x7a4a22, woodDeck: 1, deckC: 0xe0d3b0, board: [0.05, 0.75, 0.38], sit: -0.95, crew: 1,
    rig: () => ({ mast: [1.52, 0.15, 4.15], mastR: 0.048, gaff: 1, sparC: 0xc08d48, sheet: 0.05, main: { T: [1.46, 0.85], H: [1.46, 3.05], P: [-0.6, 4.9], C: [-2.15, 1.0], col: cream, camber: 0.13, twist: 0.22 } }),
  }), draw: sailDraw,
};
DEF.techdinghy = {
  label: 'Tech dinghy', length: 3.81, beam: 1.52, years: [1935, null], c: 'documented', src: [SRC.tech, SRC.techW], note: 'Made for sailing at MIT from 1935: 12 ft 6 in by 5 ft in the builder record, 72 square feet of sail. Mast height is a guess.', drive: 'sail', mast: 'lower',
  phys: PHYS(6.7, 2.2, 135, 140, 3.51, 1.5, 0.36),
  hull: openBoat({ L: 3.81, B: 1.52, D: 0.52, draft: 0.13, m: 0.46, pb: 2.3, ps: 3, tr: 0.7, sb: 0.14, ss: 0.02, rb: 0.08, rs: 0.09, n: 2.3, nb: 1.4, kb: 0.04, boot: -9 }, (y) => (y < 1958 ? { out: 0xf3efe2, below: 0xf3efe2, in: 0xb57f42, transom: 0x9a5b2a } : { out: 0xf4f5f5, below: 0xf4f5f5, in: 0xdfe3e5, transom: 0xf4f5f5, woodIn: false }), {
    laps: 0, floor: -0.05, fore: 0.7, side: 0.07, coam: 0x9a6230, rub: 0x7a4a22, woodDeck: 1, deckC: 0xc58f4c, thwarts: [0.1], board: [0.25, 0.6, 0.34], sit: -0.8, crew: 1,
    rig: () => ({ mast: [1.1, 0.1, 5.2], mastR: 0.03, sparC: 0xc9964e, sheet: 0.1, stays: 3.9, main: { T: [1.06, 0.78], H: [1.06, 5.1], P: [0.98, 5.1], C: [-1.45, 0.86], col: white, camber: 0.11, roach: 0.28 } }),
  }), draw: sailDraw,
};
DEF.mercury = {
  label: 'Mercury 15 sloop', length: 4.57, beam: 1.65, years: [1940, null], c: 'documented', src: [SRC.merc, SRC.cbi], note: '15 ft by 5 ft 5 in with 119 square feet of sail. The main boat of the public sailing club on the Charles for decades.', drive: 'sail', mast: 'stop',
  phys: PHYS(11.06, 2.45, 213, 150, 4.22, 1.65, 0.5),
  hull: openBoat({ L: 4.57, B: 1.65, D: 0.64, draft: 0.16, m: 0.47, pb: 2.2, ps: 2.7, tr: 0.58, sb: 0.16, ss: 0.03, rb: 0.08, rs: 0.12, n: 2.1, nb: 1.4, kb: 0.05, boot: 0.02 }, (y) => ({ out: white, below: y < 1990 ? 0x8c2f28 : 0x2c5a8c, in: 0xd8d8cf, transom: white, woodIn: false }), {
    floor: -0.05, fore: 0.62, side: 0.13, coam: 0x8a5628, rub: 0x8a5628, deckC: 0xe9e4d2, thwarts: [-0.2], board: [0.3, 0.8, 0.4], sit: -1.1, crew: 2,
    rig: (y) => ({ mast: [0.72, 0.12, 6.3], mastR: 0.034, sparC: y < 1970 ? 0xc9964e : 0xb9bec2, sheet: 0.08, stays: 5.0, main: { T: [0.68, 0.98], H: [0.68, 6.2], P: [0.6, 6.2], C: [-1.95, 1.06], col: white, camber: 0.11, roach: 0.3 }, jib: { T: [2.12, 0.62], H: [0.82, 4.85], P: [0.8, 4.82], C: [0.45, 0.88], col: white, camber: 0.12, twist: 0.2 } }),
  }), draw: sailDraw,
};
// --- cargo schooner, moored
DEF.schooner = {
  label: 'Coasting schooner', length: 22, beam: 6, years: [1816, 1910], c: 'inferred', src: [SRC.bahs], note: 'Schooners and sloops tied up at the Abattoir wharves in Brighton, says the historical society. This boat and its size are guesses.', drive: 'moored',
  hull() {
    const o = { L: 22, B: 6, D: 3.1, draft: 1.7, m: 0.52, pb: 3, ps: 4, tr: 0.72, sb: 1.1, ss: 0.6, rb: 0.25, rs: 0.5, n: 3, nb: 1.5, kb: 0.8, boot: 0.1, band: 0.9 }, S = shape(o), g = new Geo(); hull(g, S, { out: 0x1f2426, below: 0x5e2f25, in: 0x9a8a6a, band: 0xd6cdb0, transom: 0x1f2426 }, { nx: 40, ny: 10, floor: 0.75, thick: 0.12 });
    for (const s of [1, -1]) g.rail(S.edge(s, -0.02, 0), 0.2, 0.1, 0x8f8468, 40);
    g.box(-7, 1.35, 0, 4, 1.2, 2.8, 0xe5ddc6); g.box(-7, 2.0, 0, 4.3, 0.12, 3.1, 0x5c4a38); g.box(0.6, 0.95, 0, 2.6, 0.4, 2, 0x7a6a50); g.box(4.6, 0.95, 0, 1.6, 0.4, 1.6, 0x7a6a50);
    for (let i = 0; i < 5; i++) for (const s of [1, -1]) g.box(-1.6 + (i % 2) * 0.3, 0.85 + i * 0.16, s * 1.75, 6.4, 0.15, 1.5 - i * 0.08, i % 2 ? 0xc9a566 : 0xd6b577); // deck load of lumber
    const sp = 0xa77b42; g.tube([[4.2, 0.7, 0], [3.95, 15.2, 0]], (u) => 0.17 - 0.08 * u, sp, 8); g.tube([[-3.3, 0.7, 0], [-3.6, 15.8, 0]], (u) => 0.17 - 0.08 * u, sp, 8); g.tube([[10, 1.9, 0], [15.2, 3.1, 0]], (u) => 0.16 - 0.08 * u, sp, 8);
    for (const [x0, x1, y] of [[4, -2.9, 2.5], [-3.5, -12.4, 2.7]]) { g.tube([[x0, y, 0], [x1, y + 0.35, 0]], 0.1, sp, 7); g.tube([[x0, y + 0.55, 0], [x1 + 1.6, y + 0.75, 0]], 0.09, sp, 7); g.tube(Array.from({ length: 12 }, (_, i) => [lerp(x0 - 0.2, x1 + 0.5, i / 11), y + 0.3 + 0.35 * i / 11 + 0.05 * sin(i * 2.1), 0.04 * sin(i * 3)]), (u) => 0.27 + 0.05 * sin(u * 40), 0xd8c9a2, 8); g.tube([[x0 + 0.05, y + 11.5, 0], [x1, y + 0.4, 0]], 0.02, 0x4d463a, 4); }
    g.tube([[3.96, 14.6, 0], [15.1, 3.1, 0]], 0.022, 0x3f3a32, 4); g.tube([[4.0, 11.6, 0], [10.6, 2.2, 0]], 0.022, 0x3f3a32, 4); g.tube([[3.96, 14.6, 0], [-3.58, 14.9, 0]], 0.02, 0x3f3a32, 4);
    for (const x of [4.1, -3.4]) for (const s of [1, -1]) for (const d of [-0.9, -0.2, 0.5]) g.tube([[x + d - 0.3, 1.5, s * (S.w((x + d) / 22 + 0.5) - 0.02)], [x - 0.05, 11.2, 0]], 0.018, 0x3f3a32, 4);
    return { geo: g.build(), S, lid: null };
  }, draw() {},
};

// ---------------------------------------------------------------- making one
const built = new Map();
export function hullFor(id, year, traffic = false) {
  const k = id + '|' + lookYear(year) + '|' + traffic; let h = built.get(k); if (!h) { h = DEF[id].hull(year, traffic); built.set(k, h); } return h;
}
export function defaultState() { return { ...still }; }
// opts: {year, seed, color (hull tint, multiplied), lid (hide water inside)}
export function makeBoat(id, opts = {}) {
  const D = DEF[id], year = opts.year ?? (D.years[1] ? min(D.years[1] - 1, max(D.years[0], 1900)) : max(D.years[0], 2000)), h = hullFor(id, year, false), m = boatMaterials(), g = new THREE.Group(), body = new THREE.Mesh(h.geo, m.hull);
  h.geo.computeBoundingBox(); const bb = h.geo.boundingBox;
  body.castShadow = body.receiveShadow = true; g.add(body); let kit = null, st = defaultState();
  if (D.drive !== 'moored') { kit = new Kit(12, h.rig ? 2 : 0); g.add(kit.group); }
  if (h.lid && opts.lid !== false) { h.lidGeo ??= lidGeometry(h.S, ...h.lid); const l = new THREE.Mesh(h.lidGeo, m.lid); l.renderOrder = -1; g.add(l); g.traverse((o) => { if (o.isMesh && o !== l) o.renderOrder = -2; }); }
  const draw = (s) => { Object.assign(st, s); if (!kit) return st; kit.begin(new THREE.Matrix4()); kit.fp = !!st.fp && !h.rig; kit.eye = st.eye; D.draw(kit, st, year, opts.seed || 0, h); kit.end(); if (g.userData.under) kit.group.traverse((o) => { if (o.isMesh) o.renderOrder = -2; }); return st; };
  g.name = id;
  g.userData = { id, label: D.label, length: +(h.S.o.L).toFixed(2), beam: h.S.o.B, years: D.years, c: D.c, src: D.src, note: D.note, drive: D.drive, mast: D.mast, phys: D.phys, top: h.rig ? max(h.rig.mast[2] + 0.1, h.rig.main.P[1]) : max(1.05, bb.max.y), hull: h, update: draw, state: st, kit, under: !!(h.lid && opts.lid !== false) };
  draw({}); return g;
}
const maker = (id) => (_T, o = {}) => makeBoat(id, o);
export const makeRowboat = maker('rowboat'), makeCanoe = maker('canoe'), makeAluminumCanoe = maker('alucanoe'), makeFoldingKayak = maker('folding'), makeFiberglassKayak = maker('fiberglass'), makeRecKayak = maker('reckayak'),
  makeSingle = maker('single'), makeFour = maker('four'), makeEight = maker('eight'), makeLaunch = maker('launch'), makeGaffSloop = maker('gaffsloop'), makeCatboat = maker('catboat'), makeSmallCatboat = maker('beetle'), makeTechDinghy = maker('techdinghy'), makeMercury = maker('mercury'), makeSchooner = maker('schooner');
const pick = (table, y) => { let r; for (const [f, id] of table) if (y >= f) r = id; return r; };
export const paddleCraft = (y) => pick([[0, 'rowboat'], [1885, 'canoe'], [1945, 'folding'], [1965, 'fiberglass'], [1990, 'reckayak']], y);
export const sailCraft = (y) => pick([[0, 'gaffsloop'], [1865, 'catboat'], [1921, 'beetle'], [1935, 'techdinghy'], [1960, 'mercury']], y);
