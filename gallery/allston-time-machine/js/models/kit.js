// Shared model kit. Everything is modelled from small primitives into one vertex-colored material,
// so a whole vehicle is a handful of draw calls. bake() turns any posed model into an instanced crowd.
//
//   const b = new Builder(lod);            lod 0 = hero, 1 = traffic
//   b.box(paint(0x883322), [x,y,z], [sx,sy,sz], {r:.02});
//   b.mesh(node);                          adds the merged mesh(es) to a node
//
// A material is {c: hex, r: roughness, m: metalness, e: lamp glow 0..1, s: palette slot 0..4, k: shade, glass}.
// Slots are what an instanced crowd can recolor: 1 paint or coat, 2 second color or lower clothes, 3 skin, 4 hair.
import * as THREE from 'three';

export const KU = { uLamps: { value: 0 } };          // 0 day, 1 lamps lit. The engine may drive this.
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

// ---- materials ----
const m = (c, r, me, o) => ({ c, r, m: me, ...o });
export const paint = (c, o) => m(c, 0.3, 0.12, o);
export const MAT = {
  chrome: m(0xd5d8da, 0.16, 0.85), steel: m(0x9a9da0, 0.38, 0.7), alu: m(0xb4b7ba, 0.35, 0.65), iron: m(0x2c2d2f, 0.6, 0.45),
  brass: m(0xc39a45, 0.25, 0.8), black: m(0x15161a, 0.5, 0), trim: m(0x1b1c1e, 0.65, 0), rubber: m(0x1c1c1d, 0.88, 0), rubberGrey: m(0x8a8880, 0.9, 0),
  dark: m(0x0b0b0c, 0.95, 0), white: m(0xe9e7e0, 0.55, 0), wood: m(0x8a6a45, 0.8, 0), woodGrey: m(0x857c6e, 0.9, 0), woodDark: m(0x4b3524, 0.7, 0),
  leather: m(0x2a201b, 0.6, 0), tan: m(0x8b6b4a, 0.7, 0), cloth: m(0x4b4a4c, 0.95, 0), canvas: m(0x23211f, 0.9, 0),
  head: m(0xc3c9cb, 0.1, 0.55, { e: 1 }), headWarm: m(0xd9cfae, 0.12, 0.45, { e: 0.9 }), tail: m(0xa01512, 0.2, 0, { e: 0.55 }), amber: m(0xd9820f, 0.25, 0, { e: 0.25 }),
  glass: m(0x9fb2b4, 0.06, 0, { glass: 1 }), glassLod: m(0x1a2227, 0.1, 0.35),
};

let _opaque, _glass;
function patchRM(s, inst) {
  s.uniforms.uLamps = KU.uLamps;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRM; varying vec3 vRM;' + (inst ? INST_PARS : ''))
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = aRM.xyz;' + (inst ? '\ntransformed = (boneM() * vec4(transformed, 1.)).xyz;' : ''));
  if (inst) {
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3(boneM()) * objectNormal;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= aRM.w < .5 ? vec3(1.) : aRM.w < 1.5 ? iC1 : aRM.w < 2.5 ? iC2 : aRM.w < 3.5 ? iC3 : iC4;');
  }
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRM; uniform float uLamps;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vRM.x;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vRM.y;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vRM.z * (.05 + 2.8 * uLamps);');
}
export function opaqueMat() {
  if (_opaque) return _opaque;
  _opaque = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, metalness: 1 });
  _opaque.onBeforeCompile = (s) => patchRM(s, false);
  _opaque.customProgramCacheKey = () => 'kit-opaque';
  return _opaque;
}
export function glassMat() {
  return _glass || (_glass = new THREE.MeshStandardMaterial({ color: 0x8fa5a6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }));
}

// ---- builder ----
const _c = new THREE.Color();
export class Builder {
  constructor(lod = 0, pal) { this.lod = lod; this.pal = pal || {}; this.o = []; this.g = []; this.M = null; }
  seg(n) { return this.lod ? Math.max(this.lod > 1 ? 4 : 5, Math.round(n * (this.lod > 1 ? 0.33 : 0.42))) : n; }
  both(fn) { fn(1); fn(-1); return this; }
  // geo = {p:[[x,y,z]...], i:[a,b,c...]}
  add(mat, geo, crease = 40) {
    if (this.lod && mat.glass) mat = MAT.glassLod;
    let P = geo.p;
    if (this.M) { const v = V3(); P = P.map((q) => { v.set(q[0], q[1], q[2]).applyMatrix4(this.M); return [v.x, v.y, v.z]; }); }
    const I = geo.i, nt = I.length / 3, fn = [], at = new Map(), cos = Math.cos(crease * Math.PI / 180);
    // face outward: normals decide which way shadows are offset
    const mid = [0, 0, 0]; for (const q of P) for (let k = 0; k < 3; k++) mid[k] += q[k] / P.length; let vol = 0, area = 0, ax = 0, ay = 0, az = 0; 
    const key = (q) => Math.round(q[0] * 5000) + '_' + Math.round(q[1] * 5000) + '_' + Math.round(q[2] * 5000);
    const keys = P.map(key);
    for (let t = 0; t < nt; t++) {
      const a = P[I[t * 3]], b = P[I[t * 3 + 1]], c = P[I[t * 3 + 2]];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
      if (l < 1e-9) { fn.push(null); continue; }
      area += l; ax += n[0]; ay += n[1]; az += n[2];
      vol += (a[0] + b[0] + c[0] - 3 * mid[0]) * n[0] + (a[1] + b[1] + c[1] - 3 * mid[1]) * n[1] + (a[2] + b[2] + c[2] - 3 * mid[2]) * n[2];
      fn.push([n[0], n[1], n[2], l]);
      for (let k = 0; k < 3; k++) { const kk = keys[I[t * 3 + k]]; let L = at.get(kk); if (!L) at.set(kk, L = []); L.push(t); }
    }
    const pal = this.pal[mat.s]; _c.set(mat.s && pal !== undefined ? pal : mat.c);
    const sh = mat.k ?? 1, col = [_c.r * sh, _c.g * sh, _c.b * sh], rm = [mat.r, mat.m, mat.e || 0, mat.s || 0];
    const out = mat.glass ? this.g : this.o, ext = Math.max(...[0, 1, 2].map((k) => { let lo = 1e9, hi = -1e9; for (const q of P) { lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]); } return hi - lo; }));
    if (Math.abs(vol) < 0.06 * area * ext) { const w = ax * mid[0] + ay * (mid[1] - 0.7) + az * mid[2]; if (Math.abs(w) > 1e-4 * area) vol = w; } // nearly flat: face away from the model
    const flip = vol < 0 ? -1 : 1;
    for (let t = 0; t < nt; t++) {
      const f = fn[t]; if (!f) continue;
      for (let k = 0; k < 3; k++) {
        const vi = I[t * 3 + (flip < 0 ? 2 - k : k)], q = P[vi]; let x = 0, y = 0, z = 0;
        for (const s of at.get(keys[vi])) { const g = fn[s]; if ((g[0] * f[0] + g[1] * f[1] + g[2] * f[2]) / (g[3] * f[3]) >= cos) { x += g[0]; y += g[1]; z += g[2]; } }
        const l = Math.hypot(x, y, z) || 1;
        out.push(q[0], q[1], q[2], flip * x / l, flip * y / l, flip * z / l, col[0], col[1], col[2], rm[0], rm[1], rm[2], rm[3]);
      }
    }
    return this;
  }
  at(M, fn) { const old = this.M; this.M = old ? old.clone().multiply(M) : M; fn(this); this.M = old; return this; }
  // o.r bevel, o.rot [x,y,z]; tapers: o.tx, o.tz scale the top face
  box(mat, c, s, o = {}) {
    const r = this.lod && !o.keep ? 0 : Math.min(o.r || 0, s[0] / 2.01, s[1] / 2.01, s[2] / 2.01), p = [], i = [], tx = o.tx ?? 1, tz = o.tz ?? 1;
    const E = o.rot && new THREE.Euler(...o.rot), v = V3();
    const put = (x, y, z) => {
      const f = y / s[1] + 0.5; x *= lerp(1, tx, f); z *= lerp(1, tz, f); x += (o.sx || 0) * f;
      v.set(x, y, z); if (E) v.applyEuler(E); p.push([v.x + c[0], v.y + c[1], v.z + c[2]]); return p.length - 1;
    };
    const h = s.map((q) => q / 2);
    if (!r) {
      for (let k = 0; k < 8; k++) put(k & 1 ? h[0] : -h[0], k & 2 ? h[1] : -h[1], k & 4 ? h[2] : -h[2]);
      i.push(0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5);
      return this.add(mat, { p, i }, o.crease ?? 30);
    }
    // sphere-mapped rounded box
    const n = o.n || 2, idx = {};
    const ring = [];
    for (let a = 0; a <= n * 2 + 1; a++) { // latitude: two hemispheres of n+1 rows
      const top = a > n, th = ((top ? a - 1 : a) / (2 * n) - 0.5) * Math.PI, cy = Math.cos(th), sy = Math.sin(th), row = [];
      for (let q = 0; q < 4; q++) for (let j = 0; j <= n; j++) {
        const ph = (q + j / n) * Math.PI / 2, cx = Math.cos(ph), sx = Math.sin(ph);
        row.push(put((q === 0 || q === 3 ? 1 : -1) * (h[0] - r) + r * cy * cx, (top ? 1 : -1) * (h[1] - r) + r * sy, (q < 2 ? 1 : -1) * (h[2] - r) + r * cy * sx));
      }
      ring.push(row);
    }
    const w = ring[0].length;
    for (let a = 0; a < ring.length - 1; a++) for (let j = 0; j < w; j++) { const k = (j + 1) % w; i.push(ring[a][j], ring[a + 1][j], ring[a][k], ring[a][k], ring[a + 1][j], ring[a + 1][k]); }
    for (let j = 1; j < w - 1; j++) i.push(ring[0][0], ring[0][j], ring[0][j + 1], ring.at(-1)[0], ring.at(-1)[j + 1], ring.at(-1)[j]);
    return this.add(mat, { p, i }, o.crease ?? 50);
  }
  // rings: array of equal-length rings of [x,y,z]
  loft(mat, rings, o = {}) {
    const p = [], i = [], w = rings[0].length, closed = o.closed ?? true;
    for (const r of rings) for (const q of r) p.push(q);
    for (let a = 0; a < rings.length - 1; a++) for (let j = 0; j < (closed ? w : w - 1); j++) {
      const k = (j + 1) % w, A = a * w + j, B = a * w + k, C = A + w, D = B + w; i.push(A, B, C, B, D, C);
    }
    const cap = (a, f) => {
      const c = [0, 0, 0]; for (const q of rings[a]) for (let k = 0; k < 3; k++) c[k] += q[k] / w;
      p.push(c); const n = p.length - 1;
      for (let j = 0; j < w; j++) { const A = a * w + j, B = a * w + (j + 1) % w; f ? i.push(n, B, A) : i.push(n, A, B); }
    };
    if (o.cap ?? o.cap0) cap(0, true); if (o.cap ?? o.cap1) cap(rings.length - 1, false);
    return this.add(mat, { p, i }, o.crease ?? 45);
  }
  grid(mat, fn, nu, nv, o = {}) {
    const rows = []; for (let a = 0; a <= nu; a++) { const r = []; for (let c = 0; c <= nv; c++) r.push(fn(a / nu, c / nv)); rows.push(r); }
    return this.loft(mat, rows, { closed: false, crease: o.crease });
  }
  tube(mat, pts, r, seg = 8, o = {}) {
    seg = this.lod ? Math.max(3, Math.min(this.lod > 1 ? 4 : 5, Math.round(seg * 0.5))) : seg;
    const P = pts.map((q) => V3(...q)), n = P.length, rings = []; let N = null;
    for (let a = 0; a < n; a++) {
      const T = o.closed ? P[(a + 1) % n].clone().sub(P[(a + n - 1) % n]) : P[Math.min(n - 1, a + 1)].clone().sub(P[Math.max(0, a - 1)]);
      T.normalize();
      if (!N) N = Math.abs(T.y) < 0.9 ? V3(0, 1, 0) : V3(1, 0, 0);
      N = N.clone().addScaledVector(T, -N.dot(T)).normalize();
      const B = T.clone().cross(N), rr = typeof r === 'function' ? r(a / (n - 1)) : r, ring = [];
      for (let j = 0; j < seg; j++) { const t = j / seg * TAU, c = Math.cos(t) * rr * (o.fy || 1), s = Math.sin(t) * rr * (o.fz || 1); ring.push([P[a].x + N.x * c + B.x * s, P[a].y + N.y * c + B.y * s, P[a].z + N.z * c + B.z * s]); }
      rings.push(ring);
    }
    if (o.closed) rings.push(rings[0]);
    return this.loft(mat, rings, { cap: !o.closed && !o.open, crease: 60 });
  }
  cyl(mat, a, c, r0, r1 = r0, seg = 12, o = {}) {
    seg = this.lod ? Math.max(3, Math.round(seg * 0.5)) : seg;
    const A = V3(...a), T = V3(...c).sub(A), L = T.length(); T.normalize();
    const N = Math.abs(T.y) < 0.9 ? V3(0, 1, 0) : V3(1, 0, 0); N.addScaledVector(T, -N.dot(T)).normalize(); const B = T.clone().cross(N);
    const ring = (d, r) => Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU, x = Math.cos(t) * r, y = Math.sin(t) * r; return [A.x + T.x * d + N.x * x + B.x * y, A.y + T.y * d + N.y * x + B.y * y, A.z + T.z * d + N.z * x + B.z * y]; });
    return this.loft(mat, [ring(0, r0), ring(L, r1)], { cap: !o.open, crease: seg < 5 ? 95 : 50 });
  }
  // prof: [[radius, along]...], revolved about an axis ('z' default) through c
  lathe(mat, prof, seg = 24, o = {}) {
    seg = o.exact ? seg : this.seg(seg); const c = o.c || [0, 0, 0], ax = o.axis || 'z', a0 = o.a0 || 0, a1 = o.a1 ?? TAU, full = a1 - a0 > 6.28;
    const rings = prof.map(([r, d]) => Array.from({ length: full ? seg : seg + 1 }, (_, j) => {
      const t = a0 + j / seg * (a1 - a0), x = Math.cos(t) * r, y = Math.sin(t) * r;
      return ax === 'z' ? [c[0] + x, c[1] + y, c[2] + d] : ax === 'y' ? [c[0] + x * (o.ex || 1), c[1] + d, c[2] + y * (o.ez || 1)] : [c[0] + d, c[1] + y, c[2] + x];
    }));
    return this.loft(mat, rings, { closed: full, crease: o.crease ?? 38 });
  }
  ell(mat, c, r, seg = 14, o = {}) {
    const n = this.seg(seg), h = Math.max(3, Math.round(n / 2)), E = o.rot && new THREE.Euler(...o.rot), v = V3(), rings = [], a0 = o.a0 ?? 0, a1 = o.a1 ?? 1;
    for (let a = 0; a <= h; a++) {
      const t = (lerp(a0, a1, a / h) - 0.5) * Math.PI, row = [];
      for (let j = 0; j < n; j++) { const f = j / n * TAU; v.set(Math.cos(t) * Math.cos(f) * r[0], Math.sin(t) * r[1], Math.cos(t) * Math.sin(f) * r[2]); if (E) v.applyEuler(E); row.push([v.x + c[0], v.y + c[1], v.z + c[2]]); }
      rings.push(row);
    }
    return this.loft(mat, rings, { crease: 80 });
  }
  // flat outline [[x,y]...] with holes, mapped into space
  plate(mat, poly, map, holes = [], o = {}) {
    const vv = (a) => a.map((q) => new THREE.Vector2(q[0], q[1]));
    const P = vv(poly), H = holes.map(vv); if (THREE.ShapeUtils.isClockWise(P)) P.reverse(); H.forEach((h) => { if (!THREE.ShapeUtils.isClockWise(h)) h.reverse(); });
    const f = THREE.ShapeUtils.triangulateShape(P, H), all = P.concat(...H);
    return this.add(mat, { p: all.map((q) => map(q.x, q.y)), i: f.flat() }, o.crease ?? 40);
  }
  // prism: outline in x,y pushed from z0 to z1
  ext(mat, poly, z0, z1, o = {}) {
    const map = o.map || ((x, y, z) => [x, y, z]);
    this.plate(mat, poly, (x, y) => map(x, y, z0), o.holes); this.plate(mat, poly, (x, y) => map(x, y, z1), o.holes);
    return this.loft(mat, [poly.map((q) => map(q[0], q[1], z0)), poly.map((q) => map(q[0], q[1], z1))], { crease: o.crease ?? 35 });
  }
  get tris() { return (this.o.length + this.g.length) / 39; }
  mesh(parent, name) {
    const mk = (arr, mat, order) => {
      if (!arr.length) return;
      const w = new Mesh(indexed(arr), mat); w.castShadow = !order; w.receiveShadow = !order; w.renderOrder = order; if (name) w.name = name; parent.add(w);
    };
    const Mesh = THREE.Mesh;
    mk(this.o, opaqueMat(), 0); mk(this.g, glassMat(), 2); this.o = []; this.g = [];
    return parent;
  }
}
function indexed(a) { // merge equal vertices
  const n = a.length / 13, map = new Map(), idx = new Uint32Array(n), keep = [];
  for (let i = 0; i < n; i++) {
    const o = i * 13; let k = ''; for (let j = 0; j < 13; j++) k += Math.round(a[o + j] * (j < 3 ? 5000 : 200)) + ',';
    let q = map.get(k); if (q === undefined) { q = keep.length; map.set(k, q); keep.push(o); } idx[i] = q;
  }
  const g = new THREE.BufferGeometry(), grab = (from, size) => { const f = new Float32Array(keep.length * size); keep.forEach((o, i) => { for (let j = 0; j < size; j++) f[i * size + j] = a[o + from + j]; }); return new THREE.BufferAttribute(f, size); };
  g.setAttribute('position', grab(0, 3)); g.setAttribute('normal', grab(3, 3)); g.setAttribute('color', grab(6, 3)); g.setAttribute('aRM', grab(9, 4));
  g.setIndex(new THREE.BufferAttribute(keep.length < 65536 ? new Uint16Array(idx) : idx, 1));
  return g;
}
export const node = (parent, x = 0, y = 0, z = 0, name = '') => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.name = name; if (parent) parent.add(o); return o; };
export const countTris = (o) => { let n = 0; o.traverse((q) => { if (q.isMesh) n += (q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) / 3 * (q.isInstancedMesh ? q.count : 1); }); return Math.round(n); };
export const countDraws = (o) => { let n = 0; o.traverse((q) => { if (q.isMesh) n++; }); return n; };

// smooth curve through points; returns fn(x) -> y (monotone cubic, no overshoot)
export function curve(pts) {
  const n = pts.length, d = [], t = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  t[0] = d[0]; t[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], s = (x - pts[i][0]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * pts[i][1] + (s3 - 2 * s2 + s) * h * t[i] + (-2 * s3 + 3 * s2) * pts[i + 1][1] + (s3 - s2) * h * t[i + 1];
  };
}
export const line = (pts) => (x) => { // straight segments
  if (x <= pts[0][0]) return pts[0][1]; for (let i = 0; i < pts.length - 1; i++) if (x <= pts[i + 1][0]) return lerp(pts[i][1], pts[i + 1][1], (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0])); return pts.at(-1)[1];
};
export const arc = (cx, cy, r, a0, a1, n = 10, z = 0) => Array.from({ length: n + 1 }, (_, i) => { const t = lerp(a0, a1, i / n) * Math.PI / 180; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r, z]; });

// ---- two-bone reach. Limbs hang along -y; target and pole are in the parent's frame. ----
const DOWN = V3(0, -1, 0), qa = new THREE.Quaternion();
export function reach(upper, lower, target, pole, L1, L2) {
  const T = target.clone().sub(upper.position), d = clamp(T.length(), Math.abs(L1 - L2) + 1e-3, (L1 + L2) * 0.9995); T.normalize();
  const a = (L1 * L1 + d * d - L2 * L2) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const P = pole.clone().addScaledVector(T, -pole.dot(T)).normalize();
  const E = T.clone().multiplyScalar(a).addScaledVector(P, h), F = T.clone().multiplyScalar(d).sub(E).normalize();
  upper.quaternion.setFromUnitVectors(DOWN, E.normalize());
  lower.quaternion.setFromUnitVectors(DOWN, F.applyQuaternion(qa.copy(upper.quaternion).invert()));
}
// flat version for gaits: angles about z, positive swings forward
export function reach2(dx, dy, L1, L2, bend = 1) {
  const d = clamp(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1e-3, (L1 + L2) * 0.9995), a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), f = Math.atan2(dx, -dy);
  const t1 = f + a * bend, kx = Math.sin(t1) * L1, ky = -Math.cos(t1) * L1, s = d / (Math.hypot(dx, dy) || 1);
  return [t1, Math.atan2(dx * s - kx, -(dy * s - ky)) - t1];
}
// foot path for one leg: u in 0..1, on the ground for the first `duty` part. Returns [x, lift, swing 0..1 or -1]
export function footPath(u, stride, lift, duty) {
  u = ((u % 1) + 1) % 1; const half = stride * duty / 2;
  if (u < duty) return [lerp(half, -half, u / duty), 0, -1];
  const s = (u - duty) / (1 - duty), e = s * s * (3 - 2 * s); return [lerp(-half, half, e), Math.sin(s * Math.PI) * lift, s];
}

// Take a model out for good and free its own shapes. keep: shapes that are cached for the next model. Materials are shared by all models, so they stay.
export function drop(root, keep = []) { if (!root) return; root.removeFromParent(); root.traverse((o) => { if (o.geometry && !keep.includes(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }

// ---- instanced crowds ----
const INST_PARS = `
attribute float aBone; attribute vec3 iAnim; attribute vec3 iC1, iC2, iC3, iC4; uniform highp sampler2D uBones;
mat4 boneRow(int r){ int b = int(aBone + .5) * 3; vec4 x = texelFetch(uBones, ivec2(b, r), 0), y = texelFetch(uBones, ivec2(b + 1, r), 0), z = texelFetch(uBones, ivec2(b + 2, r), 0);
  return mat4(x.x, y.x, z.x, 0., x.y, y.y, z.y, 0., x.z, y.z, z.z, 0., x.w, y.w, z.w, 1.); }
mat4 boneM(){ float f = fract(iAnim.z) * iAnim.y, a = floor(f), t = f - a; mat4 A = boneRow(int(iAnim.x + a)), B = boneRow(int(iAnim.x + mod(a + 1., iAnim.y))); return A * (1. - t) + B * t; }`;
// root: a lod 1 model. clips: {name: {n: frames, fn: (u) => pose the root at u}}. One draw call per crowd.
// crowd.put(i, {x,y,z,h, clip, u, colors:[c1..c4], scale}); h is heading about y. Then crowd.flush(n).
export function bake(root, clips, count, o = {}) {
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.updateMatrixWorld(true);
  const bones = [], parts = []; root.traverse((q) => { if (q.isMesh) { let b = bones.indexOf(q.parent); if (b < 0) { b = bones.length; bones.push(q.parent); } parts.push([q, b]); } });
  const names = Object.keys(clips), rows = names.reduce((s, k) => s + clips[k].n, 0), W = bones.length * 3, data = new Float32Array(W * rows * 4), start = {}; let r = 0;
  for (const k of names) {
    start[k] = [r, clips[k].n];
    for (let f = 0; f < clips[k].n; f++, r++) {
      clips[k].fn(f / clips[k].n); root.updateMatrixWorld(true);
      bones.forEach((b, i) => { const e = b.matrixWorld.elements, q = (r * W + i * 3) * 4; for (let j = 0; j < 3; j++) { data[q + j * 4] = e[j]; data[q + j * 4 + 1] = e[4 + j]; data[q + j * 4 + 2] = e[8 + j]; data[q + j * 4 + 3] = e[12 + j]; } });
    }
  }
  const tex = new THREE.DataTexture(data, W, rows, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  let nv = 0, ni = 0; for (const [q] of parts) { nv += q.geometry.attributes.position.count; ni += q.geometry.index.count; }
  const g = new THREE.BufferGeometry(), A = { position: 3, normal: 3, color: 3, aRM: 4 }, idx = new Uint32Array(ni), bone = new Float32Array(nv);
  for (const k in A) { const f = new Float32Array(nv * A[k]); let v = 0; for (const [q] of parts) { f.set(q.geometry.attributes[k].array, v * A[k]); v += q.geometry.attributes.position.count; } g.setAttribute(k, new THREE.BufferAttribute(f, A[k])); }
  let v = 0, i = 0; for (const [q, b] of parts) { const n = q.geometry.attributes.position.count; bone.fill(b, v, v + n); const I = q.geometry.index.array; for (let j = 0; j < I.length; j++) idx[i++] = I[j] + v; v += n; }
  g.setAttribute('aBone', new THREE.BufferAttribute(bone, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const inst = (s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * s).fill(1), s); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const anim = inst(3), C = [inst(3), inst(3), inst(3), inst(3)]; g.setAttribute('iAnim', anim); C.forEach((c, j) => g.setAttribute('iC' + (j + 1), c));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, metalness: 1 });
  mat.onBeforeCompile = (s) => { s.uniforms.uBones = { value: tex }; patchRM(s, true); }; mat.customProgramCacheKey = () => 'kit-crowd';
  const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dep.onBeforeCompile = (s) => { s.uniforms.uBones = { value: tex }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + INST_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (boneM() * vec4(transformed, 1.)).xyz;'); };
  dep.customProgramCacheKey = () => 'kit-crowd-depth';
  const mesh = new THREE.InstancedMesh(g, mat, count); mesh.customDepthMaterial = dep; mesh.frustumCulled = false; mesh.castShadow = o.cast ?? true; mesh.receiveShadow = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.addEventListener('dispose', () => { tex.dispose(); dep.dispose(); });   // the bones go when the figure goes
  const D = new THREE.Object3D(); D.rotation.order = 'YZX'; mesh.count = 0; mesh.userData.clips = names; mesh.userData.model = { ...root.userData };
  mesh.put = (n, p) => {
    D.position.set(p.x, p.y, p.z); D.rotation.set(p.roll || 0, p.h || 0, p.pitch || 0); D.scale.setScalar(p.scale || 1); D.updateMatrix(); mesh.setMatrixAt(n, D.matrix);
    const s = start[p.clip || names[0]]; anim.setXYZ(n, s[0], s[1], p.u || 0);
    if (p.colors) p.colors.forEach((c, j) => { if (c === undefined || c === null) return; _c.set(c); C[j].setXYZ(n, _c.r, _c.g, _c.b); C[j].needsUpdate = true; });
  };
  mesh.flush = (n) => { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; anim.needsUpdate = true; };
  return mesh;
}

// ---- plain block lettering, drawn from strokes: no font file, no logo ----
const F = { A: '0,0 .5,1 1,0|.2,.4 .8,.4', B: '0,0 0,1 .8,1 .9,.75 .8,.52 0,.52|.8,.52 1,.27 .85,0 0,0', C: '1,.85 .7,1 .3,1 0,.75 0,.25 .3,0 .7,0 1,.15', D: '0,0 0,1 .6,1 1,.7 1,.3 .6,0 0,0', E: '1,1 0,1 0,0 1,0|0,.52 .8,.52', F: '1,1 0,1 0,0|0,.52 .8,.52', G: '1,.85 .7,1 .3,1 0,.75 0,.25 .3,0 1,0 1,.45 .6,.45', H: '0,0 0,1|1,0 1,1|0,.5 1,.5', I: '.5,0 .5,1', K: '0,0 0,1|1,1 0,.45|.3,.6 1,0', L: '0,1 0,0 1,0', M: '0,0 0,1 .5,.4 1,1 1,0', N: '0,0 0,1 1,0 1,1', O: '.3,0 0,.25 0,.75 .3,1 .7,1 1,.75 1,.25 .7,0 .3,0', P: '0,0 0,1 .8,1 1,.75 .8,.48 0,.48', R: '0,0 0,1 .8,1 1,.75 .8,.48 0,.48|.5,.48 1,0', S: '1,.88 .7,1 .3,1 0,.78 .2,.55 .8,.45 1,.22 .7,0 .3,0 0,.12', T: '.5,0 .5,1|0,1 1,1', U: '0,1 0,.25 .3,0 .7,0 1,.25 1,1', V: '0,1 .5,0 1,1', W: '0,1 .25,0 .5,.6 .75,0 1,1', X: '0,0 1,1|0,1 1,0', Y: '0,1 .5,.5 1,1|.5,.5 .5,0' };
// map(u, v) places text coordinates in space, in meters; text is centered on u = 0 with its base at v = 0
export function lettering(b, mat, str, h, map, o = {}) {
  const w = h * (o.w || 0.55), gap = h * 0.24, t = h * (o.t || 0.075), W = str.length * w + (str.length - 1) * gap; let x = -W / 2;
  for (const ch of str) {
    if (F[ch]) for (const st of F[ch].split('|')) { const P = st.split(' ').map((q) => q.split(',').map(Number)); for (let i = 0; i < P.length - 1; i++) { const a = [x + P[i][0] * w, P[i][1] * h], c = [x + P[i + 1][0] * w, P[i + 1][1] * h], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l * t, ny = dx / l * t, ex = dx / l * t * 0.8, ey = dy / l * t * 0.8; b.add(mat, { p: [map(a[0] + nx - ex, a[1] + ny - ey), map(a[0] - nx - ex, a[1] - ny - ey), map(c[0] - nx + ex, c[1] - ny + ey), map(c[0] + nx + ex, c[1] + ny + ey)], i: [0, 1, 2, 0, 2, 3] }); } }
    x += w + gap;
  }
}
