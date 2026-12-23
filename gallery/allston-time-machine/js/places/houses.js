// Geometry writer, surface material and house parts for hand-built streets. Every house is drawn from its
// outline and a short record (floors, roof, finish, porch). Local frame: u runs along the front wall, v runs
// back into the lot, y is up. Walls face -v in their own frame.
import * as THREE from 'three';
import { GLSL_NOISE, patch } from '../shared.js';

export const M = { PAINT: 0, CLAP: 1, SHING: 2, ASB: 3, VINYL: 4, BRICK: 5, STONE: 6, STUCCO: 7, ASPH: 8, SLATE: 9, GLASS: 10, CONC: 11, TAR: 12, PLANK: 13, HEDGE: 14, METAL: 15, GROUND: 16, WSH: 17, LATT: 18, GLOW: 19, CHAIN: 20, CAR: 21, BALLAST: 22, CARGLASS: 23, PAVE: 24 };
export const rng = (str) => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; };
export const pick = (r, a) => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ------------------------------------------------------------------ buffers
const lin = new Map();
const rgb = (c) => { let q = lin.get(c); if (!q) { const k = new THREE.Color(c); lin.set(c, q = [k.r, k.g, k.b].map((v) => Math.round(Math.sqrt(Math.min(1, v)) * 255))); } return q; };
class Buf {
  constructor() { this.n = 0; this.ni = 0; this.cap = 4096; this.P = new Float32Array(this.cap * 3); this.N = new Int8Array(this.cap * 3); this.C = new Uint8Array(this.cap * 4); this.T = new Float32Array(this.cap * 2); this.S = new Uint8Array(this.cap * 4); this.I = new Uint32Array(this.cap * 2); }
  grow() { this.cap *= 2; for (const k of ['P', 'N', 'C', 'T', 'S', 'I']) { const a = this[k], b = new a.constructor(a.length * 2); b.set(a); this[k] = b; } }
  geometry() {
    if (!this.ni) return null; const g = new THREE.BufferGeometry(), n = this.n, A = (k, a, s, norm) => g.setAttribute(k, new THREE.BufferAttribute(a.slice(0, n * s), s, norm));
    A('position', this.P, 3); A('normal', this.N, 3, true); A('aC', this.C, 4); A('uv', this.T, 2); A('aS', this.S, 4); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.I.subarray(0, this.ni)) : this.I.slice(0, this.ni), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
// f = {x, y, z, ux, uz, vx, vz, su, sv}: origin, u and v directions, and slope of the frame along u and v
export const FR = (x, y, z, ux, uz, vx, vz, su = 0, sv = 0) => ({ x, y, z, ux, uz, vx, vz, su, sv });
export class Pen {
  constructor(lod = 0) { this.lod = lod; this.body = new Buf(); this.snow = new Buf(); this.b = this.body; this.f = FR(0, 0, 0, 1, 0, 0, 1); this.ao = 1; this.seed = 0; this.conf = 0; }
  get tris() { return (this.body.ni + this.snow.ni) / 3; }
  top(fn) { const o = this.b; this.b = this.snow; fn(); this.b = o; }          // things snow can lie on
  shade(k, fn) { const o = this.ao; this.ao = o * k; fn(); this.ao = o; }
  in(f, fn) { const o = this.f; this.f = f; fn(); this.f = o; }
  sub(u, y, v, du, dv, fn) { // child frame at (u, y, v) with its u axis along (du, dv); its v axis is u turned so that v0 -> back
    const f = this.f, l = Math.hypot(du, dv); du /= l; dv /= l; const eu = -dv, ev = du; // v' = u' turned a quarter
    this.in({ x: f.x + f.ux * u + f.vx * v, y: f.y + y + f.su * u + f.sv * v, z: f.z + f.uz * u + f.vz * v, ux: f.ux * du + f.vx * dv, uz: f.uz * du + f.vz * dv, vx: f.ux * eu + f.vx * ev, vz: f.uz * eu + f.vz * ev, su: f.su * du + f.sv * dv, sv: f.su * eu + f.sv * ev }, fn);
  }
  world(u, v) { const f = this.f; return [f.x + f.ux * u + f.vx * v, f.z + f.uz * u + f.vz * v]; }
  v(p, n, code, c, s, t) {
    const b = this.b; if (b.n >= b.cap - 4) b.grow(); const i = b.n++, f = this.f, k = i * 3, a = this.ao;
    b.P[k] = f.x + f.ux * p[0] + f.vx * p[2]; b.P[k + 1] = f.y + p[1] + f.su * p[0] + f.sv * p[2]; b.P[k + 2] = f.z + f.uz * p[0] + f.vz * p[2];
    b.N[k] = (f.ux * n[0] + f.vx * n[2]) * 127; b.N[k + 1] = n[1] * 127; b.N[k + 2] = (f.uz * n[0] + f.vz * n[2]) * 127;
    const q = i * 4; b.C[q] = c[0]; b.C[q + 1] = c[1]; b.C[q + 2] = c[2]; b.C[q + 3] = code; b.T[i * 2] = s; b.T[i * 2 + 1] = t; b.S[q] = this.seed; b.S[q + 1] = this.conf; b.S[q + 2] = a * 255; b.S[q + 3] = 0; return i;
  }
  idx(a, b, c, flip) { const q = this.b; if (q.ni + 3 > q.I.length) q.grow(); q.I[q.ni++] = a; q.I[q.ni++] = flip ? c : b; q.I[q.ni++] = flip ? b : c; }
  // flat polygon (convex) from local points; h = a direction on its outer side; uv = list or a function of the point
  face(pts, h, code, col, uv) {
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    let n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]; const l = Math.hypot(...n); if (l < 1e-9) return; n = n.map((q) => q / l);
    const back = n[0] * h[0] + n[1] * h[1] + n[2] * h[2] < 0; if (back) n = n.map((q) => -q);
    // world handedness of the local frame decides the winding
    const f = this.f, mir = f.ux * f.vz - f.uz * f.vx < 0, C = rgb(col); let fn = uv;
    if (!uv) { const sx = Math.abs(n[0]), sz = Math.abs(n[2]), sy = Math.abs(n[1]); fn = sy > 0.75 ? (p) => [p[0], p[2]] : sx > sz ? (p) => [p[2], p[1]] : (p) => [p[0], p[1]]; }
    const i = pts.map((p, k) => { const t = typeof fn === 'function' ? fn(p) : fn[k]; return this.v(p, n, code, C, t[0], t[1]); });
    for (let k = 1; k < i.length - 1; k++) this.idx(i[0], i[k], i[k + 1], back !== mir);
  }
  quad(u0, y0, u1, y1, v, code, col, uv) { this.face([[u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v]], [0, 0, -1], code, col, uv); } // facing -v
  // box; skip = letters of faces to leave out: b bottom, t top, f front (-v), k back (+v), l low u, r high u
  box(u0, y0, v0, u1, y1, v1, code, col, skip = 'b') {
    const s = skip;
    if (!s.includes('f')) this.face([[u0, y0, v0], [u1, y0, v0], [u1, y1, v0], [u0, y1, v0]], [0, 0, -1], code, col);
    if (!s.includes('k')) this.face([[u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1]], [0, 0, 1], code, col);
    if (!s.includes('l')) this.face([[u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0]], [-1, 0, 0], code, col);
    if (!s.includes('r')) this.face([[u1, y0, v0], [u1, y0, v1], [u1, y1, v1], [u1, y1, v0]], [1, 0, 0], code, col);
    if (!s.includes('t')) this.face([[u0, y1, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1]], [0, 1, 0], code, col);
    if (!s.includes('b')) this.face([[u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]], [0, -1, 0], code, col);
  }
  // square bar between two points, w wide and h tall
  bar(p, q, w, h, code, col, ends = true) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], L = Math.hypot(...d); if (L < 1e-4) return; const t = d.map((x) => x / L);
    let s = Math.abs(t[1]) > 0.98 ? [1, 0, 0] : [t[2], 0, -t[0]]; const sl = Math.hypot(...s); s = s.map((x) => x / sl * w / 2);
    let k = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]]; const kl = Math.hypot(...k) || 1; k = k.map((x) => x / kl * h / 2);
    const c = (o, a, b) => [o[0] + s[0] * a + k[0] * b, o[1] + s[1] * a + k[1] * b, o[2] + s[2] * a + k[2] * b], uv = [[0, 0], [L, 0], [L, h], [0, h]];
    const neg = (x) => x.map((y) => -y);
    this.face([c(p, 1, -1), c(q, 1, -1), c(q, 1, 1), c(p, 1, 1)], s, code, col, uv); this.face([c(p, -1, -1), c(q, -1, -1), c(q, -1, 1), c(p, -1, 1)], neg(s), code, col, uv);
    this.face([c(p, -1, 1), c(q, -1, 1), c(q, 1, 1), c(p, 1, 1)], k, code, col, uv); this.face([c(p, -1, -1), c(q, -1, -1), c(q, 1, -1), c(p, 1, -1)], neg(k), code, col, uv);
    if (ends) { this.face([c(p, -1, -1), c(p, 1, -1), c(p, 1, 1), c(p, -1, 1)], neg(t), code, col); this.face([c(q, -1, -1), c(q, 1, -1), c(q, 1, 1), c(q, -1, 1)], t, code, col); }
  }
  // round post or pipe standing on (u, y, v); profile [[radius, height]...]
  turn(u, y, v, prof, n, code, col, cap = true) {
    const C = rgb(col), f = this.f, mir = f.ux * f.vz - f.uz * f.vx < 0; let last = null;
    for (let i = 0; i < prof.length; i++) {
      const [r, h] = prof[i], j = Math.min(prof.length - 1, i + 1), k = j === i ? i - 1 : i, dr = prof[j][0] - prof[k][0], dh = prof[j][1] - prof[k][1], l = Math.hypot(dr, dh) || 1, row = [];
      for (let a = 0; a <= n; a++) { const t = a / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); row.push(this.v([u + c * r, y + h, v + s * r], [c * dh / l, -dr / l, s * dh / l], code, C, a / n * r * 6.28, h)); }
      if (last) for (let a = 0; a < n; a++) { this.idx(last[a], row[a], last[a + 1], mir); this.idx(last[a + 1], row[a], row[a + 1], mir); } last = row;
    }
    const [r, h] = prof[prof.length - 1]; if (cap && r > 0.004) this.face(Array.from({ length: n }, (_, a) => [u + Math.cos(a / n * 6.2832) * r, y + h, v + Math.sin(a / n * 6.2832) * r]), [0, 1, 0], code, col);
  }
  // any outline (may be hollow-cornered) lying flat
  flat(ring, y, code, col, up = 1) { const P = ring.map((q) => new THREE.Vector2(q[0], q[1])); for (const t of THREE.ShapeUtils.triangulateShape(P, [])) this.face(t.map((i) => [ring[i][0], typeof y === 'function' ? y(ring[i]) : y, ring[i][1]]), [0, up, 0], code, col); }
  // soft lump: bush, tree crown filler, snow-free pile
  blob(u, y, v, r, h, n, code, col, wob = 0.18) {
    const R = rng(u * 91 + v * 17 + n), rows = 5, C = rgb(col), f = this.f, mir = f.ux * f.vz - f.uz * f.vx < 0; let last = null; const ph = R() * 6;
    for (let i = 0; i <= rows; i++) { const t = i / rows, e = t * Math.PI * 0.5, rr = Math.cos(e) * r * (i === 0 ? 0.86 : 1), yy = Math.sin(e) * h, row = []; const w0 = [];
      for (let a = 0; a <= n; a++) { const k = a % n; w0[k] ??= 1 + (R() - 0.5) * 2 * wob * (i === rows ? 0 : 1); const g = a / n * 6.2832 + ph, c = Math.cos(g), s = Math.sin(g); row.push(this.v([u + c * rr * w0[k], y + yy * (0.9 + 0.1 * w0[k]), v + s * rr * w0[k]], [c * Math.cos(e), Math.sin(e), s * Math.cos(e)], code, C, a / n * r * 6, yy)); }
      if (last) for (let a = 0; a < n; a++) { this.idx(last[a], row[a], last[a + 1], mir); this.idx(last[a + 1], row[a], row[a + 1], mir); } last = row; }
  }
}

// ------------------------------------------------------------------ surface
let _mat;
export function material() {
  if (_mat) return _mat;
  return _mat = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), {
    vPars: 'attribute vec4 aC; attribute vec4 aS; varying vec2 vU; varying vec3 vP; varying vec3 vWN; varying float vAO; flat varying vec4 vC; flat varying vec2 vS;',
    vMain: 'vU = uv; vP = position; vWN = normal; vC = vec4(aC.rgb * aC.rgb / 65025., aC.a); vS = aS.xy; vAO = aS.z / 255.;',
    fPars: GLSL_NOISE + `varying vec2 vU; varying vec3 vP; varying vec3 vWN; varying float vAO; flat varying vec4 vC; flat varying vec2 vS; float hR, hM, hS; vec3 hN; vec3 hE;
      vec4 bond(vec2 p, vec2 sz, vec2 gap, vec2 fw, float seed){ float row = floor(p.y / sz.y); vec2 q = vec2(p.x / sz.x + mod(row, 2.) * .5, p.y / sz.y), id = floor(q), f = fract(q), w = fw / sz; float fade = 1. - smoothstep(.35, 1.1, max(w.x * .6, w.y)); float m = 1. - bx(f.x, gap.x / sz.x, 1. - gap.x / sz.x, w.x) * bx(f.y, gap.y / sz.y, 1. - gap.y / sz.y, w.y); return vec4(h21(id + seed), m, fade, f.y); }`,
    fColor: /* glsl */`{
      float k = floor(vC.a + .5), sd = vS.x / 255.; vec3 c = vC.rgb; vec2 p = vU, fw = max(fwidth(vU), vec2(1e-4)); vec3 n = normalize(vWN) * (gl_FrontFacing ? 1. : -1.); hR = .8; hM = 0.; hS = .4; hE = vec3(0.);
      vec4 a = texture2D(uNoise, vP.xz / 7. + vP.y / 9.), b = texture2D(uNoise, vec2(p.x / 2.1, p.y / 1.3) + sd), g = texture2D(uNoise, p / .37 + sd); float dist = length(vHaze), nk = 1. - smoothstep(8., 45., dist);
      float age = uSoot * .8 + .12;
      if (k < .5) { c *= .94 + .1 * b.g; hR = .55; }
      else if (k < 1.5) { // clapboard
        float e = .115, t = fract(p.y / e), w = fw.y / e, fd = 1. - smoothstep(.3, 1., w), row = floor(p.y / e); c *= 1. - (1. - smoothstep(0., .17 + w, t)) * .55 * fd - (1. - fd) * .06; float bj = fract(p.x / 3.4 + h11(row + sd * 90.)); c *= 1. - .35 * fd * bx(bj, 0., .002, fw.x / 3.4); c *= 1. + (h21(vec2(row, floor(p.x / 3.4 + h11(row + sd * 90.)))) - .5) * .1 * fd; float peel = texture2D(uNoise, vec2(p.x * .33, p.y * 4.)).a; c *= 1. - age * .35 * peel * fd; n = normalize(n + vec3(0., -.14 * fd, 0.)); hR = .72; }
      else if (k < 2.5 || abs(k - 17.) < .5) { // wood shingles
        vec2 sz = k > 3. ? vec2(.15, .13) : vec2(.14, .15); float row = floor(p.y / sz.y), q = p.x / sz.x + h11(row + sd * 7.), id = floor(q), f = fract(q), t = fract(p.y / sz.y); vec2 w = fw / sz; float fd = 1. - smoothstep(.35, 1.1, max(w.x * .7, w.y)); c *= mix(1., .78 + .4 * h21(vec2(id, row) + sd), fd); c *= 1. - fd * (.5 * (1. - smoothstep(0., .15 + w.y, t)) + .35 * (1. - bx(f, .03, .97, w.x))) - (1. - fd) * .1; n = normalize(n + vec3(0., -.1 * fd, 0.)); hR = .9; if (k > 3.) c *= .85 + .3 * a.g; }
      else if (k < 3.5) { // asbestos-cement shingles: wide, grooved, wavy lower edge
        vec2 sz = vec2(.6, .27); float row = floor(p.y / sz.y); float wv = sin(p.x * 34.) * .012; vec2 q = vec2(p.x / sz.x + mod(row, 2.) * .5, p.y / sz.y); float t = fract((p.y + wv) / sz.y); vec2 w = fw / sz; float fd = 1. - smoothstep(.3, 1., w.y); c *= 1. - .5 * fd * (1. - smoothstep(0., .07 + w.y, t)) - .3 * fd * (1. - bx(fract(q.x), .006, .994, w.x)); c *= 1. - .12 * fd * step(.5, fract(p.x / .035)) * (1. - smoothstep(.2, .6, fw.x / .035)); c *= .93 + .12 * h21(floor(q)); hR = .75; n = normalize(n + vec3(0., -.05 * fd, 0.)); }
      else if (k < 4.5) { // vinyl and aluminum siding
        float e = .115, t = fract(p.y / e), w = fw.y / e, fd = 1. - smoothstep(.3, 1., w); c *= 1. - .42 * fd * (1. - smoothstep(0., .13 + w, t)) - (1. - fd) * .05; float row = floor(p.y / (e * 2.)); c *= 1. - .3 * fd * bx(fract(p.x / 3.7 + h11(row + sd * 50.)), 0., .0015, fw.x / 3.7); c *= .97 + .05 * b.r; n = normalize(n + vec3(0., (-.12 + .2 * smoothstep(.8, 1., t)) * fd, 0.)); hR = .5; }
      else if (k < 5.5) { vec4 q = bond(p, vec2(.205, .068), vec2(.005, .005), fw, sd * 9.); c *= mix(1., .7 + .6 * q.x, q.z); c = mix(c, c.grb * vec3(1.6, .5, .8), step(.94, q.x) * .3 * q.z); c = mix(c, mix(vec3(.40, .36, .31), vec3(.23, .2, .17), uSoot), q.y * q.z * .8 + (1. - q.z) * .14); c *= 1. - uSoot * .55 * (.5 + .5 * b.b); hR = .92; }
      else if (k < 6.5) { // rubble stone
        vec2 q = p / vec2(.62, .36); q += (texture2D(uNoise, p / 3.7).rg - .5) * 1.1; vec2 id = floor(q), f = fract(q); float md = 9., m2 = 9., rnd = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 o = vec2(float(i), float(j)); vec3 h = h23(id + o); vec2 dv = o + .15 + .7 * h.xy - f; float dd = dot(dv, dv); if (dd < md) { m2 = md; md = dd; rnd = h.z; } else if (dd < m2) m2 = dd; }
        float ed = sqrt(m2) - sqrt(md); float fd = 1. - smoothstep(.1, .5, max(fw.x, fw.y)); c *= mix(1., .62 + .75 * rnd, fd); c = mix(c, c * vec3(1.12, 1., .82), step(.6, fract(rnd * 7.)) * fd); c = mix(c, vec3(.36, .34, .3), (1. - smoothstep(.03, .10 + fw.x * 3., ed)) * fd * .8); c *= .85 + .3 * g.b; c *= 1. - uSoot * .5 * (.5 + .5 * b.b); n = normalize(n + (h23(id + rnd) - .5) * .22 * fd * nk); hR = .95; }
      else if (k < 7.5) { c *= .88 + .16 * b.a + .1 * (g.a - .5) * nk; c *= 1. - age * .3 * smoothstep(.5, .9, texture2D(uNoise, vec2(p.x / 1.5, p.y / 12.)).b); n = normalize(n + vec3(g.a - .5, g.b - .5, g.g - .5) * .16 * nk); hR = .95; }
      else if (k < 8.5) { vec4 q = bond(p, vec2(.32, .14), vec2(.004, .0), fw, sd * 5.); c *= mix(1., .78 + .42 * q.x, q.z); c *= 1. - q.z * (.45 * (1. - smoothstep(0., .16 + fw.y / .14, q.w)) + .3 * q.y); c *= .82 + .32 * a.g; c *= .85 + .3 * mix(.5, g.a, nk); hR = .96; hS = .25; }
      else if (k < 9.5) { float band = step(.62, fract(p.y / 1.3)); vec4 q = bond(p, vec2(.26, .16), vec2(.004, .0), fw, sd * 5.); c = mix(c, c * vec3(1.35, .95, .95), band * .7); c *= mix(1., .75 + .5 * q.x, q.z); c *= 1. - q.z * (.45 * (1. - smoothstep(0., .14 + fw.y / .16, q.w)) + .35 * q.y); hR = .5; }
      else if (k < 10.5) { // window glass: p is 0..1 across the pane, color carries the room's own hue
        float r = h21(vec2(sd * 91., vC.r * 300.)), r2 = h21(vec2(sd * 37. + 5., vC.g * 300.)); vec3 q = vec3(.014, .016, .018); float drop = 1. - mix(.12, .8, r2 * r2);
        if (r < .4) q = mix(q, mix(vec3(.46, .42, .33), vec3(.42), uEra / 7.) * (.6 + .25 * p.y), step(drop, p.y)); else if (r < .8) { float x = abs(p.x - .5) * 2., w = .42 + .25 * r2; q = mix(q, vec3(.42, .41, .38) * (.72 + .2 * sin(p.x * 80.) * nk), smoothstep(w - .04, w + .04, x + (1. - p.y) * .12)); }
        float lit = step(fract(r * 7.3 + r2), .45); hE = (q * 2.2 + .1) * (uEra < 2.5 ? vec3(1., .55, .2) : vec3(1., .7, .4)) * lit * uNight * 1.6; c = q; hR = .07; hS = 1.; n = normalize(n + (h23(vec2(sd * 50., r * 40.)) - .5) * .02); }
      else if (k < 11.5) { c *= .86 + .2 * b.b + .16 * (g.a - .5) * nk; c *= 1. - .25 * smoothstep(.6, .9, a.r); hR = .92; }
      else if (k < 12.5) { c *= .78 + .4 * a.g; c *= .9 + .2 * g.a; hR = .95; }
      else if (k < 13.5) { float e = .17, t = p.x / e, id = floor(t); float fd = 1. - smoothstep(.2, .7, fw.x / e); c *= mix(1., .72 + .5 * h11(id + sd * 40.), fd); c *= 1. - .6 * fd * (1. - bx(fract(t), .04, .96, fw.x / e)); c *= .8 + .4 * texture2D(uNoise, vec2(p.x * 3., p.y * .3)).a; hR = .92; }
      else if (k < 14.5) { vec4 l = texture2D(uNoise, vP.xz / .5 + vP.y / .7), l2 = texture2D(uNoise, vP.zy / .21 + vP.x / .3); c *= mix(.8, .25 + 1.35 * (l.b * .5 + l2.a * .5), .35 + .65 * nk); n = normalize(n + (vec3(l.b, l2.a, l.a) - .5) * 1.5 * nk); hR = .8; }
      else if (k < 15.5) { hM = .55; hR = .45; c *= .9 + .15 * b.g; }
      else if (k < 16.5) { vec4 q = texture2D(uNoise, vP.xz / 2.3), r = texture2D(uNoise, vP.xz / .6); c *= .62 + .5 * q.b + .45 * mix(.5, r.g, nk) * .7; hR = 1.; hS = .2; }
      else if (k < 18.5) { vec2 q = p / .11; vec2 f = abs(fract(vec2(q.x + q.y, q.x - q.y) * .5) - .5); float o = max(1. - smoothstep(.13, .13 + fw.x * 7., f.x), 1. - smoothstep(.13, .13 + fw.x * 7., f.y)); c = mix(vec3(.02), c, mix(o, .5, smoothstep(.02, .07, fw.x))); }
      else if (k < 19.5) { hE = c * (.1 + 3. * uNight); hR = .3; }
      else if (k < 20.5) { vec2 q = p / .062; vec2 f = abs(fract(vec2(q.x + q.y, q.x - q.y) * .5) - .5); float o = min(f.x, f.y), fd = smoothstep(.008, .03, fw.x); if (fd < .6 ? o > .06 + fw.x * 6. : h21(gl_FragCoord.xy) > .26) discard; hM = .5; hR = .45; }
      else if (k < 21.5) { hR = .26; hS = 1.; c *= .96 + .06 * b.g; float dirt_ = smoothstep(.5, .1, vU.y) * .3; c = mix(c, vec3(.16, .15, .13), dirt_ * b.b); }
      else if (k < 22.5) { vec4 r = texture2D(uNoise, vP.xz / .45); c *= .5 + .9 * mix(.5, r.a, nk) + .2 * (a.g - .5); hR = 1.; hS = .2; }
      else if (k < 23.5) { c = vec3(.012, .015, .017); hR = .05; hS = 1.; }
      else { // paving slabs and driveways
        float j = min(abs(fract(vP.x / 1.5) - .5), abs(fract(vP.z / 1.5) - .5)); c *= .85 + .22 * a.b + .25 * (g.a - .5) * nk; float cr = abs(texture2D(uNoise, vP.xz / 6.).b - .5) * 2.; c *= 1. - .5 * smoothstep(.03, 0., cr) * nk * step(.55, a.r); hR = .95; }
      // weather: dirt low on walls, soot, moss on roofs
      c *= vAO; hS *= mix(.3, 1., vAO);
      float sn = smoothstep(.3, .62, uSnow * smoothstep(.45, .8, n.y) + (a.g - .5) * .22); if (k != 10.) { c = mix(c, vec3(.80, .84, .90) * (.92 + .12 * b.r) * mix(.6, 1., vAO), sn); hR = mix(hR, .9, sn); hM *= 1. - sn; }
      if (uConf > 0.) c = confTint(c, vS.y);
      diffuseColor.rgb = max(c, vec3(0.)); hN = n; }`,
    fRough: 'roughnessFactor = hR;', fNormal: 'normal = normalize((viewMatrix * vec4(hN, 0.)).xyz);', fSpec: 'material.specularColor *= hS; ', fEmissive: 'totalEmissiveRadiance += hE;',
  }, {}, 'place-houses');
}

// ------------------------------------------------------------------ period color
const PAL = { // [body colors, trim colors]
  1850: [[0xefeadc, 0xe9e4d4, 0xddd3b4], [0xf2eee2]],
  1875: [[0xc9b68c, 0xa8936a, 0x9d8b72, 0xd9cba6, 0xb49a78, 0x9aa08c], [0x5a4634, 0xe6dcc2, 0x4e3c2e]],
  1900: [[0x7d7a4c, 0x6a7656, 0x8b5540, 0xbf9f5e, 0x596a62, 0xa5855a, 0x74463a, 0xcfbd8e, 0x8d8a72], [0x33402f, 0xe9e0c8, 0x552d24, 0xd8cba8]],
  1925: [[0xe6dfc9, 0xaaa187, 0x7c7a66, 0xcdb986, 0x716b5c, 0x98967f, 0x5f6b58, 0x8f6d50, 0xd9d3c4, 0x74604a, 0x9aa7a2], [0xf0ebde, 0x3f4a3c, 0xefe9da, 0xe4dcc6]],
  1950: [[0xf0ede4, 0xe4e0d2, 0xb3bdb2, 0xe8dcae, 0x93a898, 0xcac2ae, 0xa7a59c, 0xdfe0dc, 0xb7c3c8, 0xc7a98a], [0xf6f4ee, 0xf2efe6, 0x35513f, 0xf6f4ee]],
  1975: [[0xe9e6dc, 0xb9cdb4, 0xe6d58c, 0x8c9a68, 0xb9ccd4, 0xdedad0, 0xc49a62, 0xd9b9a8, 0x7f6650, 0xc6bfa6], [0xf2efe6, 0xeeeae0, 0x4d3b2c, 0xf2efe6]],
  2000: [[0xe9e5da, 0xc4ccd0, 0xdfd2a8, 0xa4b3ac, 0xd0c3a8, 0xadb8c2, 0xf0ede6, 0xd9cdb8, 0xe3d9a4, 0xc9a994], [0xf6f5f1, 0xf4f2ec]],
  2025: [[0xd9dbd8, 0x6d7d8a, 0xc3c9c8, 0x55636e, 0xb9ae98, 0x7f9488, 0xefeee9, 0x9fb0b9, 0xd8cdb2, 0x3f4d5c, 0x8f9a94, 0xb7a58a], [0xf6f6f4, 0xf6f6f4, 0xf0efea]],
};
const DOORS = [0x2f4a38, 0x5a2420, 0x24303c, 0x6b4a2c, 0x3a2c22, 0x7a2f26, 0x20383f];
const era = (y) => { let b = 1850; for (const k of [1850, 1875, 1900, 1925, 1950, 1975, 2000, 2025]) if (k <= y) b = k; return b; };
export const col = (c, k) => { const q = new THREE.Color(c).multiplyScalar(k); return q.getHex(); };

// what the walls are covered with in year y
export function skin(e, y) {
  const R = rng(e.id + 'skin'), r1 = R(), r2 = R(), r3 = R(), E = era(y), P = PAL[E]; let k; const fin = e.e;
  if (e.skin) { let s = e.skin[0][1]; for (const [f, q] of e.skin) if (f == null || f <= y) s = q; if (s === 'brick') k = M.BRICK; else k = M.CLAP; }
  else if (fin === 'brick') k = M.BRICK; else if (fin === 'stone') k = M.STONE; else if (fin === 'stucco') k = M.STUCCO; else if (fin === 'plank') k = M.PLANK;
  else if (e.from >= 1955 && fin === 'wood') k = M.CLAP; else if (fin === 'cement') k = M.CLAP;
  else if (fin === 'station') k = y < 1908 ? M.CLAP : M.BRICK;
  else if (fin === 'asbestos') k = y >= 1950 ? M.ASB : M.SHING;
  else if (fin === 'shingle') k = M.SHING;
  else if (fin === 'vinyl') k = y >= 1976 + r1 * 34 ? M.VINYL : y >= 1960 + r2 * 25 ? M.VINYL : y >= 1948 + r3 * 22 && r2 > 0.45 ? M.ASB : r3 < 0.25 ? M.SHING : M.CLAP;
  else k = M.CLAP;
  const C = rng(e.id + (k === M.VINYL ? (y > 2010 && r1 > 0.5 ? 'v2' : 'v1') + (y > 2010 ? '' : '') : E)); let c = pick(C, k === M.VINYL && y >= 1990 && !(y > 2010 && r1 > 0.5) ? PAL[2000][0] : P[0]), t = pick(C, P[1]);
  if (k === M.SHING && y < 1940) c = pick(C, [0x6b5138, 0x5d4a38, 0x7a6248, 0x4d5442, 0x6e4636]);
  if (k === M.ASB) c = pick(rng(e.id + 'asb'), [0xc9cfc4, 0xd9d4c8, 0xb8c6b8, 0xcdb9ac, 0xbfc5c6, 0xe2ddd0]);
  if (k === M.BRICK) c = pick(rng(e.id + 'br'), [0x8c4534, 0x96503a, 0x7c3d30]); if (k === M.STONE) c = 0x8f897c; if (k === M.STUCCO) c = y > 2010 ? pick(C, [0xe4ddcb, 0xd6cdb8]) : pick(rng(e.id + 'st'), [0xd9cfb6, 0xcfc6b2, 0xd8cdb8]);
  if (k === M.PLANK) c = pick(rng(e.id + 'pl'), [0x7c3a2c, 0x857c6e, 0x6f3529]); if (fin === 'station' && y < 1908) { c = 0xb08d55; t = 0x5a2e22; }
  // some houses wore two finishes: boards below, shingles above
  const two = y >= 1895 && y < 1960 && k === M.CLAP && r2 > 0.55 && e.k !== 'mansard2' ? { k: M.SHING, c: y < 1940 ? pick(C, [0x6b5138, 0x5d5a42, 0x7a4a38, 0x6e6450]) : col(c, 0.86) } : null;
  return { k, c, t, two, door: pick(rng(e.id + 'door' + E), DOORS), old: k !== M.VINYL && k !== M.ASB };
}
function roofing(e, y) {
  const r = rng(e.id + 'roof' + Math.floor((y - 1900) / 25))();
  if (y < 1912 && e.from < 1912) return e.r === 'mansard' ? [M.SLATE, 0x4d5058] : [M.WSH, r < 0.5 ? 0x7a6a58 : 0x6a5c50];
  if (e.r === 'mansard' && y < 1965) return [M.SLATE, 0x4d5058];
  const P = y < 1960 ? [0x55595a, 0x4a5a4c, 0x6b4038, 0x505050] : y < 1990 ? [0x4a4a4b, 0x5a4a3e, 0x3f4a42, 0x77756f, 0x6a3f36] : [0x3e3f42, 0x55504a, 0x4a4e54, 0x5d534a];
  return [M.ASPH, pick(() => r, P)];
}

// ------------------------------------------------------------------ parts. Each is drawn on a wall: the wall is v = 0 and faces -v
export function window_(B, u, y, w, h, S, o = {}) {
  const x0 = u - w / 2, x1 = u + w / 2, t = S.t, r = S.R, gc = (Math.floor(r() * 255) << 16) | (Math.floor(r() * 255) << 8);
  const V = o.v || 0, uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  if (B.lod) { B.quad(x0 - 0.1, y - 0.1, x1 + 0.1, y + h + 0.12, V - 0.03, M.PAINT, t); B.quad(x0, y, x1, y + h, V - 0.05, M.GLASS, gc, uv); return; }
  const cw = o.cw ?? (S.old ? 0.115 : 0.07), d = S.old ? 0.045 : 0.03, sash = S.y > 1965 && !S.old ? 0xf4f4f0 : S.sash;
  B.quad(x0, y, x1, y + h, V - 0.008, M.GLASS, gc, uv);
  B.box(x0 - cw, y - 0.02, V - d, x0, y + h, V, M.PAINT, t, 'bkt'); B.box(x1, y - 0.02, V - d, x1 + cw, y + h, V, M.PAINT, t, 'bkt');
  B.box(x0 - cw - (S.old ? 0.03 : 0), y + h, V - d - (S.old ? 0.03 : 0), x1 + cw + (S.old ? 0.03 : 0), y + h + cw * 1.25, V, M.PAINT, t, 'k');
  B.top(() => B.box(x0 - cw - 0.03, y - 0.06, V - d - 0.045, x1 + cw + 0.03, y, V, M.PAINT, t, 'k'));
  const m = y + h * 0.5, s = 0.035; B.box(x0, m - s / 2 - 0.01, V - 0.03, x1, m + s / 2 + 0.01, V, M.PAINT, sash, 'bk'); B.quad(x0, y, x1, y + 0.05, V - 0.022, M.PAINT, sash); B.quad(x0, y + h - 0.04, x1, y + h, V - 0.022, M.PAINT, sash);
  B.quad(x0, y, x0 + 0.035, y + h, V - 0.02, M.PAINT, sash); B.quad(x1 - 0.035, y, x1, y + h, V - 0.02, M.PAINT, sash);
  const st = o.lites || S.lites; if (st !== '1/1') { const [a, b] = st.split('/').map(Number); // panes above / below
    for (const [n, y0, y1] of [[a, m, y + h], [b, y, m]]) if (n > 1) { const nc = n === 2 ? 2 : 3; for (let i = 1; i < nc; i++) { const q = x0 + w * i / nc; B.quad(q - 0.011, y0, q + 0.011, y1, V - 0.02, M.PAINT, sash); } if (n > 3) B.quad(x0, (y0 + y1) / 2 - 0.011, x1, (y0 + y1) / 2 + 0.011, V - 0.02, M.PAINT, sash); } }
  if (S.shutter && !o.plain) for (const g of [-1, 1]) { const a = g < 0 ? x0 - cw - 0.42 : x1 + cw + 0.02; B.box(a, y, V - 0.05, a + 0.4, y + h, V, M.PAINT, S.shutter, 'bk'); for (let i = 0; i < 2; i++) B.quad(a + 0.05, y + 0.06 + i * h / 2, a + 0.35, y + h / 2 - 0.05 + i * h / 2, V - 0.056, M.PAINT, col(S.shutter, 0.6)); }
  if (S.ac && r() < S.ac && !o.plain) { B.top(() => B.box(u - 0.28, y + 0.02, V - 0.36, u + 0.28, y + 0.4, V - 0.01, M.METAL, 0xcfcdc4, 'k')); B.quad(u - 0.24, y + 0.06, u + 0.24, y + 0.34, V - 0.364, M.PAINT, 0x77756e); }
}
export function door(B, u, y, S, o = {}) {
  const w = o.w || 0.92, h = o.h || 2.1, x0 = u - w / 2, x1 = u + w / 2; B.quad(x0, y, x1, y + h, -0.01, M.PAINT, S.door); if (B.lod) return;
  for (const [a, b] of [[x0 - 0.12, x0], [x1, x1 + 0.12]]) B.box(a, y, -0.06, b, y + h, 0, M.PAINT, S.t, 'bkt'); B.box(x0 - 0.15, y + h, -0.09, x1 + 0.15, y + h + 0.16, 0, M.PAINT, S.t, 'k');
  B.quad(x0 + 0.17, y + 1.08, x1 - 0.17, y + h - 0.16, -0.018, M.GLASS, 0x401020, [[0, 0], [1, 0], [1, 1], [0, 1]]); const dk = col(S.door, 0.55);
  B.quad(x0 + 0.13, y + 0.15, u - 0.04, y + 0.9, -0.016, M.PAINT, dk); B.quad(u + 0.04, y + 0.15, x1 - 0.13, y + 0.9, -0.016, M.PAINT, dk); B.box(x1 - 0.11, y + 0.98, -0.06, x1 - 0.06, y + 1.04, -0.01, M.METAL, 0xa8894a, 'k');
  if (S.y > 1945 && o.screen !== 0) { B.box(x0, y, -0.05, x0 + 0.06, y + h, -0.03, M.METAL, 0xd9d9d4, 'bk'); B.box(x1 - 0.06, y, -0.05, x1, y + h, -0.03, M.METAL, 0xd9d9d4, 'bk'); B.box(x0, y + 0.95, -0.05, x1, y + 1.03, -0.03, M.METAL, 0xd9d9d4, 'bk'); }
}
// many-sided bay standing `out` from the wall
export function bay(B, u0, u1, y0, floors, sh, S, o = {}) {
  const out = o.out || 0.85, c = o.cut ?? 0.62, P = [[u0, 0], [u0 + c, -out], [u1 - c, -out], [u1, 0]], y1 = y0 + floors * sh + (o.up || 0), low = y0 - (o.skirt ?? 0.35);
  for (let i = 0; i < 3; i++) { const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    B.sub(a[0], 0, a[1], b[0] - a[0], b[1] - a[1], () => { for (let f = 0; f < floors; f++) { const s2 = S.two && f > 0 ? S.two : S; B.quad(0, f ? y0 + f * sh : low, L, f === floors - 1 ? y1 : y0 + (f + 1) * sh, 0, s2.k, s2.c); const ww = i === 1 ? Math.min(1.05, L - 0.5) : Math.min(0.72, L - 0.36); if (ww > 0.35) window_(B, L / 2, y0 + f * sh + 0.72, ww, 1.6, S, { plain: 1, cw: 0.09 }); }
      if (!B.lod) { B.box(-0.03, y1 - 0.28, -0.05, L + 0.03, y1, 0, M.PAINT, S.t, 'k'); B.box(-0.02, low - 0.02, -0.03, L + 0.02, low + 0.14, 0, M.PAINT, S.t, 'k'); for (let f = 1; f < floors; f++) B.box(-0.02, y0 + f * sh - 0.12, -0.03, L + 0.02, y0 + f * sh + 0.03, 0, M.PAINT, S.t, 'k'); } }); }
  B.flat(P, low, M.PAINT, S.t, -1); const q = 0.14, T = [[u0 - q, 0.05], [u0 + c - q * 0.5, -out - q], [u1 - c + q * 0.5, -out - q], [u1 + q, 0.05]], h = o.roof ?? 0.45, mid = [(u0 + u1) / 2, 0.05];
  B.top(() => { for (let i = 0; i < 3; i++) B.face([[T[i][0], y1, T[i][1]], [T[i + 1][0], y1, T[i + 1][1]], i === 1 ? [u1 - c, y1 + h, 0.05] : [i ? u1 - c : u0 + c, y1 + h, 0.05], ...(i === 1 ? [[u0 + c, y1 + h, 0.05]] : [])], [0, 1, 0], S.rk, S.rc); B.face([[u0 + c, y1 + h, 0.05], [u1 - c, y1 + h, 0.05], [mid[0], y1 + h, 0.4]], [0, 1, 0], S.rk, S.rc); });
  B.flat(T, y1 - 0.005, M.PAINT, S.t, -1);
}
export function rail(B, a, b, y, S, o = {}) { // between two points [u, v] on a deck at y; o.dy = climb from a to b
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dy = o.dy || 0, h = o.h || 0.86; if (L < 0.12) return; const P = (t, e) => [a[0] + (b[0] - a[0]) * t, y + dy * t + e, a[1] + (b[1] - a[1]) * t];
  const k = o.kind ?? S.rail, c = k === 'iron' ? S.iron : S.t;
  if (k === 'solid') { const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; for (const g of [-1, 1]) B.face([P(0, -0.1), P(1, -0.1), P(1, h), P(0, h)].map((p) => [p[0] + nx * 0.05 * g, p[1], p[2] + nz * 0.05 * g]), [nx * g, 0, nz * g], S.two ? S.two.k : S.k, S.two ? S.two.c : S.c, [[0, 0], [L, 0], [L, h + 0.1], [0, h + 0.1]]); B.top(() => B.bar(P(0, h + 0.02), P(1, h + 0.02), 0.17, 0.05, M.PAINT, S.t)); return; }
  if (B.lod) { B.bar(P(0, h), P(1, h), 0.06, 0.06, M.PAINT, c, false); B.bar(P(0, 0.12), P(1, 0.12), 0.05, 0.05, M.PAINT, c, false); return; }
  const w = k === 'iron' ? 0.035 : 0.075; B.top(() => B.bar(P(0, h), P(1, h), w, k === 'iron' ? 0.03 : 0.055, M.PAINT, c)); B.bar(P(0, 0.12), P(1, 0.12), w * 0.8, 0.045, M.PAINT, c, false);
  const n = Math.max(1, Math.round(L / (k === 'iron' ? 0.13 : 0.125))), s = k === 'iron' ? 0.008 : 0.018, x = (b[0] - a[0]) / L * s, z = (b[1] - a[1]) / L * s;
  for (let i = 1; i < n; i++) { const p = P(i / n, 0.13), q = h - 0.15; for (const [dx, dz] of [[x - z, z + x], [x + z, z - x]]) B.face([[p[0] - dx, p[1], p[2] - dz], [p[0] + dx, p[1], p[2] + dz], [p[0] + dx, p[1] + q, p[2] + dz], [p[0] - dx, p[1] + q, p[2] - dz]], [-dz, 0, dx], M.PAINT, c); }
}
// flight of steps going out (-v) from a deck edge at v = v0. Returns the v of its foot
export function steps(B, u, w, yTop, yLow, v0, S, o = {}) {
  const H = yTop - yLow; if (H < 0.1) return v0; const n = Math.max(1, Math.round(H / 0.185)), r = H / n, t = o.tread || 0.28, code = o.code ?? M.PAINT, c = o.c ?? S.deck;
  for (let i = 1; i < n; i++) { const y = yTop - r * i, a = v0 - t * i; B.top(() => B.box(u - w / 2, y - 0.045, a - 0.025, u + w / 2, y, a + t, code, c, 'bk')); B.quad(u - w / 2 + 0.02, y - r, u + w / 2 - 0.02, y - 0.04, a, code, col(c, 0.72)); }
  B.quad(u - w / 2, yTop - r, u + w / 2, yTop, v0, code, col(c, 0.72)); const e = v0 - t * (n - 1);
  if (code === M.PAINT || code === M.CONC) for (const g of [-1, 1]) B.face([[u + g * w / 2, yTop, v0], [u + g * w / 2, yLow - 0.1, v0], [u + g * w / 2, yLow - 0.1, e], [u + g * w / 2, yLow + r, e]], [g, 0, 0], code, col(c, 0.8));
  if (o.rail !== 0 && n > 2) for (const g of [-1, 1]) { const x = u + g * (w / 2 - 0.05); rail(B, [x, v0], [x, e - 0.02], yTop, S, { dy: yLow + r - yTop, kind: S.rail === 'solid' ? 'wood' : undefined }); B.box(x - 0.055, yLow - 0.1, e - 0.09, x + 0.055, yLow + r + 1.0, e + 0.02, M.PAINT, S.rail === 'iron' ? S.iron : S.t); }
  return e - 0.05;
}
function post(B, u, v, y0, y1, S) {
  const k = S.post, t = S.t; if (B.lod) { B.box(u - 0.08, y0, v - 0.08, u + 0.08, y1, v + 0.08, M.PAINT, t, 'bt'); return; }
  if (k === 'turned') B.turn(u, y0, v, [[0.075, 0], [0.075, 0.85], [0.045, 0.92], [0.07, 1.05], [0.05, 1.5], [0.045, y1 - y0 - 0.5], [0.075, y1 - y0 - 0.42], [0.075, y1 - y0]], 8, M.PAINT, t, false);
  else if (k === 'round') { B.turn(u, y0, v, [[0.13, 0], [0.13, 0.07], [0.105, 0.1], [0.085, y1 - y0 - 0.12], [0.12, y1 - y0 - 0.06], [0.12, y1 - y0]], 10, M.PAINT, t, false); }
  else if (k === 'pier') { B.box(u - 0.15, y0, v - 0.15, u + 0.15, y0 + 0.95, v + 0.15, M.PAINT, t); B.box(u - 0.09, y0 + 0.95, v - 0.09, u + 0.09, y1, v + 0.09, M.PAINT, t, 'bt'); }
  else { B.box(u - 0.07, y0, v - 0.07, u + 0.07, y1, v + 0.07, M.PAINT, t, 'bt'); B.box(u - 0.1, y1 - 0.14, v - 0.1, u + 0.1, y1, v + 0.1, M.PAINT, t); }
  if (k === 'turned' && S.y < 1935) for (const g of [-1, 1]) B.face([[u, y1 - 0.42, v], [u + g * 0.34, y1 - 0.02, v], [u, y1 - 0.02, v]], [0, 0, -1], M.PAINT, t); // brackets
}
// stacked porches in front of a wall. levels: [{u0, u1, glazed}] bottom to top
export function porch(B, levels, y0, sh, pd, S, o) {
  const N = levels.length, deckT = 0.2;
  levels.forEach((L, f) => {
    const y = y0 + f * sh, yc = y + sh - deckT - 0.06, last = f === N - 1, { u0, u1 } = L, c = S.t; if (last) L.top = yc;
    B.top(() => B.face([[u0, y, -pd], [u1, y, -pd], [u1, y, 0], [u0, y, 0]], [0, 1, 0], M.PLANK, S.deck, (p) => [p[0] * 1.7, p[2]]));
    B.box(u0, y - deckT, -pd - 0.03, u1, y, 0, M.PAINT, c, 'tkb'); B.shade(0.55, () => B.face([[u0, y - deckT, -pd], [u1, y - deckT, -pd], [u1, y - deckT, 0], [u0, y - deckT, 0]], [0, -1, 0], M.PAINT, S.y > 1895 && S.y < 1960 ? 0xa9bfb6 : 0xe4e0d4));
    const W = u1 - u0, np = Math.max(2, Math.round(W / 2.7) + 1), ps = Array.from({ length: np }, (_, i) => u0 + 0.12 + (W - 0.24) * i / (np - 1));
    const v = -pd + 0.12, open = f === 0 && o.gate ? o.gate : null;
    B.box(u0, yc - 0.2, -pd, u1, yc + 0.08, -pd + 0.16, M.PAINT, c); for (const g of [u0, u1 - 0.12]) B.box(g, yc - 0.2, -pd, g + 0.12, yc + 0.08, 0, M.PAINT, c, 'fk'); // beams
    if (L.glazed) { // closed in with windows
      const s2 = S.k === M.STONE ? S : S; B.quad(u0, y, u1, y + 0.75, -pd, s2.k, s2.c); B.quad(u0, yc - 0.25, u1, yc, -pd, s2.k, s2.c); const n = Math.max(2, Math.round(W / 0.95)); B.quad(u0, y + 0.75, u1, yc - 0.25, -pd + 0.03, M.PAINT, c);
      for (let i = 0; i < n; i++) { const a = u0 + W * i / n; if (open && a + W / n / 2 > open[0] && a + W / n / 2 < open[1]) { B.quad(a + 0.05, y, a + W / n - 0.05, yc - 0.3, -pd - 0.02, M.PAINT, 0xd9d9d4); B.quad(a + 0.15, y + 0.9, a + W / n - 0.15, yc - 0.42, -pd - 0.03, M.GLASS, 0x203010, [[0, 0], [1, 0], [1, 1], [0, 1]]); } else B.quad(a + 0.06, y + 0.8, a + W / n - 0.06, yc - 0.3, -pd, M.GLASS, ((i * 47) << 16) | (f * 90 + 30) << 8, [[0, 0], [1, 0], [1, 1], [0, 1]]); }
      for (const g of [[u0, -1], [u1, 1]]) B.face([[g[0], y, -pd], [g[0], y, 0], [g[0], yc, 0], [g[0], yc, -pd]], [g[1], 0, 0], S.k, S.c);
      return;
    }
    for (const u of ps) post(B, u, v, y, yc - 0.18, S);
    const cuts = open ? [[u0 + 0.12, open[0]], [open[1], u1 - 0.12]] : [[u0 + 0.12, u1 - 0.12]]; for (const [a, b] of cuts) if (b - a > 0.2) rail(B, [a, v], [b, v], y, S);
    if (open) for (const u of open) if (ps.every((q) => Math.abs(q - u) > 0.2)) B.box(u - 0.05, y, v - 0.05, u + 0.05, y + 1.0, v + 0.05, M.PAINT, c);
    rail(B, [u0 + 0.1, v], [u0 + 0.1, -0.02], y, S); rail(B, [u1 - 0.1, v], [u1 - 0.1, -0.02], y, S);
    if (!B.lod && S.R() < 0.4 && S.y > 1890) { const a = u0 + 0.5 + S.R() * (W - 1.6); chair(B, a, y, -0.75, S); }
  });
  const L0 = levels[0]; // skirt below
  if (y0 - deckT - o.low > 0.12) { B.quad(L0.u0 + 0.04, o.low - 0.3, L0.u1 - 0.04, y0 - deckT, -pd + 0.05, S.y < 1990 || S.old ? M.LATT : M.PLANK, S.t, (p) => [p[0], p[1]]); for (const g of [[L0.u0 + 0.04, -1], [L0.u1 - 0.04, 1]]) B.face([[g[0], o.low - 0.5, -pd + 0.05], [g[0], o.low - 0.5, 0], [g[0], y0 - deckT, 0], [g[0], y0 - deckT, -pd + 0.05]], [g[1], 0, 0], M.LATT, S.t, (p) => [p[2], p[1]]); }
}
function chair(B, u, y, v, S) { const c = S.y < 1950 ? 0x6b4a2e : S.y < 1990 ? pick(S.R, [0x7f9a4a, 0xd9d6cc, 0xb8503a]) : pick(S.R, [0xe8e6df, 0x3c5a48, 0x40484e]); B.box(u, y + 0.4, v, u + 0.52, y + 0.45, v + 0.5, M.PAINT, c, ''); B.box(u, y + 0.45, v + 0.46, u + 0.52, y + 0.98, v + 0.5, M.PAINT, c); for (const a of [0, 0.47]) for (const b of [0, 0.45]) B.box(u + a, y, v + b, u + a + 0.045, y + (b ? 0.45 : 0.66), v + b + 0.045, M.PAINT, c); for (const a of [-0.02, 0.45]) B.box(u + a, y + 0.64, v, u + a + 0.09, y + 0.68, v + 0.48, M.PAINT, c); }

// ------------------------------------------------------------------ roofs over a rectangle [u0, v0, u1, v1] with eaves at y
const sideOf = (B, q, i, fn) => { const [u0, v0, u1, v1] = q; // i: 0 front, 1 high u, 2 back, 3 low u
  if (i === 0) B.sub(u0, 0, v0, 1, 0, () => fn(u1 - u0, v1 - v0)); else if (i === 1) B.sub(u1, 0, v0, 0, 1, () => fn(v1 - v0, u1 - u0)); else if (i === 2) B.sub(u1, 0, v1, -1, 0, () => fn(u1 - u0, v1 - v0)); else B.sub(u0, 0, v1, 0, -1, () => fn(v1 - v0, u1 - u0)); };
export function chimney(B, u, v, y0, y1, S, w = 0.55) { const c = S.y > 1990 && S.R() < 0.3 ? 0x9a948a : 0x7d4334; B.top(() => { B.box(u - w / 2, y0, v - w * 0.75, u + w / 2, y1, v + w * 0.75, M.BRICK, c, 'b'); if (!B.lod) { B.box(u - w / 2 - 0.05, y1 - 0.16, v - w * 0.75 - 0.05, u + w / 2 + 0.05, y1 - 0.06, v + w * 0.75 + 0.05, M.BRICK, col(c, 0.85), ''); } }); if (!B.lod) for (const g of [-0.2, 0.2]) B.turn(u, y1, v + g, [[0.09, 0], [0.08, 0.28]], 7, M.CONC, 0x9a5a40); }
function slope(B, pts, S) { const o = pts[0]; B.top(() => B.face(pts, [0, 1, 0], S.rk, S.rc, S.uvr || ((p) => [Math.abs(pts[1][0] - o[0]) > Math.abs(pts[1][2] - o[2]) ? p[0] : p[2], Math.hypot(p[1] - o[1], Math.abs(pts[1][0] - o[0]) > Math.abs(pts[1][2] - o[2]) ? p[2] - o[2] : p[0] - o[0])]))); }
// axis 'v': ridge runs front to back, gable faces the street
export function gable(B, q, y, rise, axis, S, o = {}) {
  const run = () => { const [u0, v0, u1, v1] = axis === 'v' ? q : [0, 0, q[3] - q[1], q[2] - q[0]], ov = o.over ?? 0.38, um = (u0 + u1) / 2, half = (u1 - u0) / 2, k = rise / half, ye = y - ov * k, a = v0 - (o.f ?? ov * 0.8), b = v1 + (o.k ?? ov * 0.8), th = 0.14, gam = o.gambrel;
    const prof = gam ? [[-half - ov * 0.7, y - ov * 0.5], [-half * 0.56, y + rise * 0.66], [0, y + rise]] : [[-half - ov, ye], [0, y + rise]];
    for (const g of [-1, 1]) { for (let i = 0; i < prof.length - 1; i++) { const [x0, h0] = prof[i], [x1, h1] = prof[i + 1]; slope(B, [[um - g * x0, h0 + th, a], [um - g * x0, h0 + th, b], [um - g * x1, h1 + th, b], [um - g * x1, h1 + th, a]], S); B.shade(0.6, () => B.face([[um - g * x0, h0, a], [um - g * x0, h0, b], [um - g * x1, h1, b], [um - g * x1, h1, a]], [g * 0.3, -1, 0], M.PAINT, S.t));
        for (const [v, n] of [[a, -1], [b, 1]]) B.face([[um - g * x0, h0 - 0.1, v], [um - g * x1, h1 - 0.1, v], [um - g * x1, h1 + th, v], [um - g * x0, h0 + th, v]], [0, 0, n], M.PAINT, S.t); }
      const [x0, h0] = prof[0]; B.face([[um - g * x0, h0 - 0.04, a], [um - g * x0, h0 - 0.04, b], [um - g * x0, h0 + th, b], [um - g * x0, h0 + th, a]], [g, 0, 0], M.PAINT, S.t);
      if (!B.lod && S.y > 1890) { const gx = um - g * (x0 - 0.06); B.bar([gx, h0 + 0.03, a], [gx, h0 + 0.03, b], 0.1, 0.09, M.METAL, S.gut); if (!o.low) B.bar([um + g * (half + 0.07), y - 0.1, v0 + 0.12], [um + g * (half + 0.07), (o.gy || 0) + 0.2, v0 + 0.12], 0.065, 0.065, M.METAL, S.gut, false); } }
    for (const [v, n, on] of [[v0, -1, o.front !== 0], [v1, 1, o.back !== 0]]) if (on) { const s = S.two || S, P = gam ? [[u0, y, v], [u1, y, v], [um + half * 0.56, y + rise * 0.66, v], [um, y + rise, v], [um - half * 0.56, y + rise * 0.66, v]] : [[u0, y, v], [u1, y, v], [um, y + rise, v]]; B.face(P, [0, 0, n], s.k, s.c);
      const w = () => { const n2 = half > 3.2 && rise > 2.6 ? 2 : 1; if (rise > 1.7) for (let i = 0; i < n2; i++) window_(B, half + (n2 > 1 ? (i - 0.5) * 1.15 : 0), y + 0.55, 0.78, Math.min(1.35, rise * 0.45), S, { plain: 1 }); if (!B.lod && S.old && rise > 2) B.box(-0.1, y - 0.14, -0.07, 2 * half + 0.1, y + 0.05, 0, M.PAINT, S.t, 'k'); if (!B.lod && S.returns) for (const c of [-0.3, 2 * half - 0.75]) B.box(c, y - 0.1, -0.3, c + 1.05, y + 0.12, 0, M.PAINT, S.t, 'k'); };
      if (o.win !== 0) n < 0 ? B.sub(u0, 0, v0, 1, 0, w) : B.sub(u1, 0, v1, -1, 0, w); }
    B.top(() => B.bar([um, y + rise + th, a], [um, y + rise + th, b], 0.24, 0.06, S.rk, S.rc)); };
  if (axis === 'v') run(); else B.sub(q[0], 0, q[3], 0, -1, run);
}
export function hip(B, q, y, rise, S, o = {}) {
  const [u0, v0, u1, v1] = q, ov = o.over ?? 0.45, W = u1 - u0, D = v1 - v0, r = Math.min(W, D) / 2, k = rise / r, ye = y - ov * k * 0.4, th = 0.12, a = u0 - ov, b = u1 + ov, c = v0 - ov, d = v1 + ov, long = W > D;
  const R0 = long ? [u0 + r, y + rise, (v0 + v1) / 2] : [(u0 + u1) / 2, y + rise, v0 + r], R1 = long ? [u1 - r, y + rise, (v0 + v1) / 2] : [(u0 + u1) / 2, y + rise, v1 - r], e = ye + th;
  const F = long ? [[[a, e, c], [b, e, c], R1, R0], [[a, e, d], [b, e, d], R1, R0], [[a, e, c], [a, e, d], R0], [[b, e, c], [b, e, d], R1]] : [[[a, e, c], [b, e, c], R0], [[a, e, d], [b, e, d], R1], [[a, e, c], [a, e, d], R1, R0], [[b, e, c], [b, e, d], R1, R0]];
  for (const f of F) slope(B, f, S); B.box(a, ye - 0.06, c, b, e, d, M.PAINT, S.t, 'tb'); B.shade(0.6, () => B.flat([[a, c], [b, c], [b, d], [a, d]], ye - 0.05, M.PAINT, S.t, -1));
  if (!B.lod) { if (S.y > 1890 && !o.low) for (const g of [u0 + 0.12, u1 - 0.12]) B.bar([g, y - 0.1, v0 - 0.07], [g, (o.gy || 0) + 0.2, v0 - 0.07], 0.065, 0.065, M.METAL, S.gut, false); if (o.brackets) for (let i = 0; i <= Math.round(W / 0.6); i++) B.box(u0 + W * i / Math.round(W / 0.6) - 0.035, ye - 0.17, v0 - ov + 0.06, u0 + W * i / Math.round(W / 0.6) + 0.035, ye - 0.05, v0, M.PAINT, S.t, 'k'); }
}
export function flatRoof(B, q, y, S, o = {}) {
  const [u0, v0, u1, v1] = q, p = o.par ?? 0.35, ov = o.over ?? 0.4; B.top(() => B.face([[u0, y + p * 0.4, v0], [u1, y + p * 0.4, v0], [u1, y + p * 0.4, v1], [u0, y + p * 0.4, v1]], [0, 1, 0], M.TAR, S.y > 1995 && S.R() < 0.4 ? 0xb9b9b4 : 0x4b4a48));
  if (o.cornice) { const c = S.t; B.top(() => { B.box(u0 - ov, y + p - 0.16, v0 - ov, u1 + ov, y + p, v0 + 0.05, M.PAINT, c, ''); for (const g of [0, 1]) B.box(g ? u1 - 0.05 : u0 - ov, y + p - 0.16, v0, g ? u1 + ov : u0 + 0.05, y + p, v1, M.PAINT, c, ''); }); B.box(u0 - 0.06, y - 0.35, v0 - 0.08, u1 + 0.06, y + p - 0.16, v0, M.PAINT, c, 'kt'); for (const g of [0, 1]) B.box(g ? u1 : u0 - 0.06, y - 0.3, v0, g ? u1 + 0.06 : u0, y + p - 0.16, v1, M.PAINT, c, 'kt'); B.box(u0, y, v1 - 0.1, u1, y + p * 0.6, v1, M.PAINT, c);
    if (!B.lod) { const n = Math.round((u1 - u0) / 0.55); for (let i = 0; i <= n; i++) { const x = u0 + (u1 - u0) * i / n; B.box(x - 0.05, y + p - 0.42, v0 - ov + 0.08, x + 0.05, y + p - 0.16, v0 - 0.06, M.PAINT, c); } } }
  else B.top(() => { for (const [a, b, c, d] of [[u0, v0, u1, v0 + 0.25], [u0, v1 - 0.25, u1, v1], [u0, v0 + 0.25, u0 + 0.25, v1 - 0.25], [u1 - 0.25, v0 + 0.25, u1, v1 - 0.25]]) { B.box(a, y, b, c, y + p, d, o.pk ?? S.k, o.pc ?? S.c); B.box(a - 0.03, y + p, b - 0.03, c + 0.03, y + p + 0.08, d + 0.03, M.CONC, 0xb5b0a4); } });
}
export function mansard(B, q, y, h, S, o = {}) { // steep slate story with dormers on the sides listed in o.sides
  const [u0, v0, u1, v1] = q, i = o.in ?? 0.85, ov = 0.32; B.box(u0 - ov, y - 0.12, v0 - ov, u1 + ov, y + 0.12, v1 + ov, M.PAINT, S.t, ''); B.box(u0 - 0.06, y - 0.5, v0 - 0.06, u1 + 0.06, y - 0.12, v1 + 0.06, M.PAINT, S.t, 'tb');
  const A = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], C = [[u0 + i, v0 + i], [u1 - i, v0 + i], [u1 - i, v1 - i], [u0 + i, v1 - i]];
  for (let s = 0; s < 4; s++) { const a = A[s], b = A[(s + 1) % 4], c = C[(s + 1) % 4], d = C[s], out = [[0, 0.3, -1], [1, 0.3, 0], [0, 0.3, 1], [-1, 0.3, 0]][s]; const al = s % 2; B.top(() => B.face([[a[0], y + 0.12, a[1]], [b[0], y + 0.12, b[1]], [c[0], y + h, c[1]], [d[0], y + h, d[1]]], out, S.rk, S.rc, (p) => [al ? p[2] : p[0], p[1]])); }
  B.box(u0 + i - 0.12, y + h - 0.05, v0 + i - 0.12, u1 - i + 0.12, y + h + 0.14, v1 - i + 0.12, M.PAINT, S.t, 'bt'); B.top(() => B.face(C.map((p, s) => [p[0] + (s === 0 || s === 3 ? -0.12 : 0.12), y + h + 0.14, p[1] + (s < 2 ? -0.12 : 0.12)]), [0, 1, 0], M.TAR, 0x55534f));
  for (const s of o.sides || [0, 1, 3]) sideOf(B, q, s, (L) => { const n = Math.max(1, Math.round(L / (o.step || 2.5))); for (let j = 0; j < n; j++) { const u = L * (j + 0.5) / n, w = 0.95, yb = y + 0.42, yt = y + h - 0.42, ix = (yt - y) / h * i; if (o.skip && o.skip(s, u)) continue;
      B.sub(u - w / 2, 0, 0.1, 1, 0, () => { B.quad(0, yb - 0.25, w, yt, 0, M.PAINT, S.t); window_(B, w / 2, yb, 0.66, yt - yb - 0.22, S, { plain: 1, cw: 0.08 }); for (const g of [[0, -1], [w, 1]]) B.face([[g[0], yb - 0.25, 0], [g[0], yt, 0], [g[0], yt, ix + 0.05], [g[0], yb - 0.25, 0.1]], [g[1], 0, 0], S.rk, S.rc, (p) => [p[2], p[1]]); B.top(() => { for (const g of [-1, 1]) B.face([[w / 2 + g * (w / 2 + 0.1), yt - 0.02, -0.14], [w / 2 + g * (w / 2 + 0.1), yt - 0.02, ix + 0.1], [w / 2, yt + 0.3, ix + 0.25], [w / 2, yt + 0.3, -0.14]], [g * 0.4, 1, 0], S.rk, S.rc); }); B.face([[-0.1, yt - 0.02, -0.12], [w + 0.1, yt - 0.02, -0.12], [w / 2, yt + 0.3, -0.12]], [0, 0, -1], M.PAINT, S.t); }); } });
}
// dormer on a roof side: in that side's frame the roof rises k per meter from (v = 0, y)
export function dormer(B, q, s, uc, w, y, k, S, o = {}) {
  sideOf(B, q, s, (L) => { const a = o.a ?? 0.7, u = clamp(uc, w / 2 + 0.5, L - w / 2 - 0.5), y0 = y + a * k, h = o.h ?? 1.55, yt = y0 + h, d = (yt - y) / k, g = o.shed ? 0 : 0.55 * w * 0.8;
    B.sub(u - w / 2, 0, a, 1, 0, () => { const D = d - a, x = S.two || S; B.quad(0, y0, w, yt, 0, x.k, x.c); for (const e of [[0, -1], [w, 1]]) B.face([[e[0], y0, 0], [e[0], yt, 0], [e[0], yt, D]], [e[1], 0, 0], x.k, x.c, (p) => [p[2], p[1]]); const n = Math.max(1, Math.round(w / 1.15)); for (let i = 0; i < n; i++) window_(B, w * (i + 0.5) / n, y0 + 0.28, Math.min(0.74, w / n - 0.3), h - 0.5, S, { plain: 1, cw: 0.08 });
      const e = 0.18; if (o.shed) { const r = 0.25, D2 = (yt + r - y - a * k) / k; B.top(() => B.face([[-e, yt + 0.02, -e], [w + e, yt + 0.02, -e], [w + e, yt + r + 0.05, D2 + 0.2], [-e, yt + r + 0.05, D2 + 0.2]], [0, 1, 0], S.rk, S.rc)); B.box(-e, yt - 0.12, -e, w + e, yt + 0.02, 0, M.PAINT, S.t, 'k'); }
      else { const D2 = (yt + g - y) / k - a; for (const m of [-1, 1]) { const E = w / 2 + m * (w / 2 + e); slope(B, [[E, yt - 0.03, -e], [E, yt - 0.03, D + 0.1], [w / 2, yt + g + 0.03, D2 + 0.1], [w / 2, yt + g + 0.03, -e]], S); B.face([[E, yt - 0.15, -e], [w / 2, yt + g - 0.09, -e], [w / 2, yt + g + 0.03, -e], [E, yt - 0.03, -e]], [0, 0, -1], M.PAINT, S.t); } B.face([[0, yt, 0], [w, yt, 0], [w / 2, yt + g, 0]], [0, 0, -1], x.k, x.c); } }); });
}

// ------------------------------------------------------------------ a whole house
export function style(e, y) {
  const s = skin(e, y), R = rng(e.id), rr = R(), r2 = R(), r3 = R(), [rk, rc] = roofing(e, y), late = e.from >= 1955;
  return { ...s, y, R: rng(e.id + 'w'), rk, rc, gut: y < 1950 ? 0x5c5a50 : s.t, sash: y < 1925 && e.from < 1912 ? (rr < 0.5 ? 0x2c2a26 : s.t) : s.t, iron: 0x24272a, deck: pick(rng(e.id + 'deck' + Math.floor(y / 50)), y > 1990 ? [0x8f8f88, 0x6b6f72, 0x9a8468, 0xb0aca2] : [0x7f8680, 0x6d6a62, 0x7a4f40]),
    lites: late ? '1/1' : e.from < 1890 && y < 1960 ? '2/2' : y < 1970 ? (r2 < 0.45 ? '2/1' : r2 < 0.7 ? '6/1' : '1/1') : y > 1990 && r2 < 0.3 ? '6/6' : '1/1',
    shutter: !late && e.k !== 'mansard2' && y > 1945 && y < 2010 && r3 < 0.28 && s.k !== M.STONE ? pick(rng(e.id + 'sh' + y), [0x2f4a38, 0x23272c, 0x5a2a26, 0x2c3c52]) : 0,
    ac: y > 1960 ? 0.09 : 0, returns: r3 > 0.45, post: late ? 'square' : e.from < 1898 ? 'turned' : rr < 0.42 ? 'round' : rr < 0.7 ? 'pier' : 'square',
    rail: y >= 1960 && r2 < 0.24 ? 'iron' : !late && e.from > 1900 && rr > 0.62 && rr < 0.82 && s.k !== M.STUCCO ? 'solid' : 'wood' };
}
const blocked = (Q, i, u, v) => Q.some((q, j) => j !== i && u > q[0] - 0.05 && u < q[2] + 0.05 && v > q[1] - 0.05 && v < q[3] + 0.05);

// G(u, v) = ground height in the local frame relative to the frame's y. Returns {door, foot, base, top}
export function house(B, e, y, ground, o = {}) {
  const S = style(e, y), R = rng(e.id + 'form'), Q = e.q.map((q) => q.slice()), m = Q[0], late = e.from >= 1955, type = e.k; const f1 = R(), f2 = R(), f3 = R(), f4 = R();
  // a shallow piece in front of the main block is the porch; otherwise the porch is cut out of the front of the block
  let pd = 0, pspan = null; const fi = Q.findIndex((q, i) => i && q[3] <= m[1] + 0.05 && q[3] - q[1] < 3.2); const wantPorch = e.porch !== 0 && !(late && e.from < 1990) && e.k !== 'mansard2';
  if (fi > 0 && wantPorch) { pd = Q[fi][3] - Q[fi][1]; pspan = [Q[fi][0], Q[fi][2]]; Q.splice(fi, 1); if (pspan[1] - pspan[0] < 2.6) pspan = null; } 
  if (!pspan && wantPorch) { pd = Math.min(e.porch ? 2.1 : 1.7, (m[3] - m[1]) * 0.22); m[1] += pd; for (const q of Q) if (q !== m && q[1] < m[1]) q[1] = m[1] + 0.6; }
  if (e.k === 'mansard2' ) { pd = 0; }
  const W = m[2] - m[0], D = m[3] - m[1], full = e.k === 'chapel' ? 1 : Math.max(1, Math.floor(e.fl || 2)), flatR = e.r === 'flat', gf = [ground(m[0], m[1] - pd), ground(m[2], m[1] - pd), ground((m[0] + m[2]) / 2, m[1] - pd)], front = Math.max(...gf), low = Math.min(...gf, ground(m[0], m[3]), ground(m[2], m[3]));
  const fh = late ? 0.45 : 0.75, base = Math.max(front + fh, low + 0.4), H = e.h || (flatR ? full * 2.95 + 1.3 : full * 2.8 + 3.6), h0 = H - 0.6;
  const gfront = !(f1 < 0.12 && W > D * 0.9) && W < D * 1.25, span = gfront ? W : D, rk = e.r === 'shed' ? 'gable' : e.r;
  let rise = flatR ? 0 : rk === 'mansard' ? 2.6 : clamp(h0 - full * 2.72, rk === 'hip' ? 1.5 : 1.8, span * (rk === 'hip' ? 0.42 : rk === 'gambrel' ? 0.62 : 0.56)); const sh = clamp((h0 - rise - (flatR ? 0.4 : 0)) / full, 2.42, 3.05), ye = base + full * sh;
  if (rk === 'gambrel') rise = Math.max(rise, 2.9);
  B.seed = Math.floor(R() * 255); const fc = e.from < 1905 ? [M.STONE, 0x8b8578] : y > 1970 && f3 < 0.4 ? [M.CONC, 0xb5b0a5] : e.from > 1920 ? [M.CONC, 0xa9a498] : [M.STONE, 0x8b8578];
  // ---- walls
  const bayOn = !late && type !== 'house2' && e.k !== 'chapel' && (type === 'triple' || type === 'twofam' ? f2 < 0.72 : f2 < 0.45) && pd > 1, side = f3 < 0.5 ? 0 : 1, bw = Math.min(3.1, W * 0.44), narrow = W < 7.6;
  const doorU = m[0] + (side ? 1.05 : W - 1.05), bayU = side ? m[2] - bw - 0.35 : m[0] + 0.35;
  Q.forEach((q, i) => { for (let s = 0; s < 4; s++) sideOf(B, q, s, (L) => {
    if (L < 0.5) return; const P = (u, v) => B.world(u, v), toLocal = s === 0 ? (u) => [q[0] + u, q[1] - 0.45] : s === 1 ? (u) => [q[2] + 0.45, q[1] + u] : s === 2 ? (u) => [q[2] - u, q[3] + 0.45] : (u) => [q[0] - 0.45, q[3] - u];
    if (blocked(Q, i, ...toLocal(L * 0.1)) && blocked(Q, i, ...toLocal(L / 2)) && blocked(Q, i, ...toLocal(L * 0.9))) return;
    B.quad(0, low - 0.6, L, base - 0.05, -0.02 + 0.03, fc[0], fc[1]); if (!B.lod && S.old) B.box(-0.02, base - 0.2, -0.05, L + 0.02, base, 0, M.PAINT, S.t, 'k');
    for (let f = 0; f < full; f++) { const x = S.two && f > 0 ? S.two : S; B.quad(0, base + f * sh - (f ? 0 : 0.05), L, base + (f + 1) * sh, 0, x.k, x.c); if (!B.lod && S.two && f === 1) B.box(0, base + sh - 0.1, -0.05, L, base + sh + 0.06, 0, M.PAINT, S.t, 'k'); }
    if (!B.lod && S.k !== M.STUCCO && S.k !== M.STONE && S.k !== M.BRICK) { const w = S.old ? 0.13 : 0.08; for (const a of [0, L - w]) B.box(a, base, -0.028, a + w, ye, 0, M.PAINT, S.t, 'bkt'); }
    if (!B.lod && !flatR) B.box(0, ye - 0.26, -0.035, L, ye, 0, M.PAINT, S.t, 'bk');
    const n = Math.max(1, Math.round(L / (s === 0 ? 2.5 : 3.0))), wh = clamp(sh - 1.15, 1.25, 1.62);
    for (let f = 0; f < full; f++) for (let j = 0; j < n; j++) { const u = L * (j + 0.5) / n, lp = toLocal(u); if (blocked(Q, i, ...lp)) continue; if (s === 0 && i === 0) { const x = q[0] + u; if (bayOn && x > bayU - 0.6 && x < bayU + bw + 0.6 && f < full) continue; if ((f === 0 || pd > 1) && Math.abs(x - doorU) < 1.05) continue; if (pd > 1 && !bayOn && f > 0 && n < 3 && j === n - 1) { /* keep */ } }
      if (s && S.R() < (s === 2 ? 0.05 : 0.14)) continue; if (L < 1.6 && f % 2) continue; const wide = S.R() < 0.12 && L > 6 && s; window_(B, u + (s ? (S.R() - 0.5) * 0.5 : 0), base + f * sh + (sh - wh) * 0.58, wide ? 0.62 : 0.84, wide ? wh * 0.62 : wh, S); }
    if (!B.lod && s === 2 && i === 0 && ground(m[2], m[3]) < base - 0.2) { door(B, L * 0.25, base, S, { screen: 0 }); const g0 = ground(m[2] - L * 0.25, m[3] + 1) ; if (base - g0 < 2.6) { B.top(() => B.box(L * 0.25 - 0.7, base - 0.15, -1.1, L * 0.25 + 0.7, base - 0.03, 0, M.PAINT, S.deck, 'k')); steps(B, L * 0.25, 1.1, base - 0.03, g0, -1.1, S); } }
  }); });
  // ---- front: door, bay, porch, steps
  let foot = null; sideOf(B, m, 0, () => {
    const du = doorU - m[0], bu = bayU - m[0]; B.shade(pd > 1 ? 0.8 : 1, () => { door(B, du, base, S); if (type === 'twofam' && W > 8.2 && !bayOn) door(B, du + (side ? 1.3 : -1.3), base, S); if (pd > 1) for (let f = 1; f < full; f++) if (!B.lod) door(B, du, base + f * sh, S, { w: 0.8 }); });
    if (bayOn) bay(B, bu, bu + bw, base, narrow && f4 < 0.3 ? 1 : full, sh, S, { out: Math.min(0.9, pd * 0.42), roof: narrow && f4 < 0.3 ? 0.45 : flatR ? 0.05 : 0.02, up: flatR ? 0.1 : 0 });
    const gw = 1.25, gate = [du - gw / 2, du + gw / 2]; const gy = (u, v) => ground(m[0] + u, m[1] + v);
    if (pd > 1) {
      const a = pspan ? pspan[0] - m[0] : 0, b = pspan ? pspan[1] - m[0] : W; let n = type === 'triple' ? full : type === 'twofam' ? (f1 < 0.7 ? 2 : 1) : e.k === 'house' && e.porch && f1 > 0.75 ? 2 : 1; n = Math.min(n, full); if (e.k === 'chapel') n = 1;
      const half = f4 > 0.5 && W > 6.6 && e.porch !== null, x = Math.min(du - 1.05 > W / 2 ? W : W * 0.56, W), sm = side ? [0, W * 0.56] : [W * 0.44, W], lv = [];
      const small = !e.porch || e.k === 'chapel'; for (let f = 0; f < n; f++) lv.push({ u0: small ? du - 1.05 : f && half ? sm[0] : a, u1: small ? du + 1.05 : f && half ? sm[1] : b, glazed: !small && y >= 1955 && rng(e.id + 'gl' + f)() < (y > 2010 ? 0.12 : 0.22) });
      if (gate[0] < lv[0].u0 + 0.1 || gate[1] > lv[0].u1 - 0.1) { const c = clamp(du, lv[0].u0 + 0.75, lv[0].u1 - 0.75); gate[0] = c - gw / 2; gate[1] = c + gw / 2; }
      const gc = (gate[0] + gate[1]) / 2, gl = Math.min(gy(lv[0].u0, -pd), gy(lv[0].u1, -pd)); porch(B, lv, base - 0.02, sh, pd, S, { gate, low: gl });
      const L = lv[n - 1], yt = L.top + 0.08, covered = n === full && flatR; // porch roof
      if (n < full || flatR || pd > 1) { const g0 = [L.u0, -pd, L.u1, 0]; if (flatR && covered) { B.top(() => B.box(L.u0 - 0.2, yt, -pd - 0.25, L.u1 + 0.2, yt + 0.3, 0, M.PAINT, S.t, '')); }
        else if (f2 > 0.5 && (L.u1 - L.u0) < 4.2 && n < full) gable(B, g0, yt, Math.min(1.3, (L.u1 - L.u0) * 0.24), 'v', S, { over: 0.22, k: 0, back: 0, win: 0, low: 1 });
        else { const r = n === full ? 0.28 : 0.62, p = 0.25, A = [L.u0 - p, yt, -pd - p], C = [L.u1 + p, yt, -pd - p]; slope(B, [A, C, [L.u1 - pd * 0.5, yt + r, 0.02], [L.u0 + pd * 0.5, yt + r, 0.02]], S); slope(B, [[L.u0 - p, yt, 0.02], A, [L.u0 + pd * 0.5, yt + r, 0.02]], S); slope(B, [[L.u1 + p, yt, 0.02], C, [L.u1 - pd * 0.5, yt + r, 0.02]], S); B.box(L.u0 - p, yt - 0.16, -pd - p, L.u1 + p, yt, 0, M.PAINT, S.t, 'tk'); }
        if (half && n > 1 && !small) { const o0 = side ? [sm[1], b] : [a, sm[0]], y1 = base - 0.02 + sh - 0.12; if (o0[1] - o0[0] > 0.3) B.top(() => B.face([[o0[0], y1, -pd - 0.12], [o0[1], y1, -pd - 0.12], [o0[1], y1 + 0.42, 0], [o0[0], y1 + 0.42, 0]], [0, 1, 0], S.rk, S.rc)); } }
      const run = -pd - 0.03, st = S.y > 1955 && f3 < 0.5 ? { code: M.CONC, c: 0xb0aca0 } : {}; let fv = run; for (let i = 0; i < 4; i++) fv = run - Math.max(0, base - gy(gc, fv)) / 0.185 * 0.28; const gl2 = gy(gc, fv); foot = [m[0] + gc, m[1] + steps(B, gc, gw + 0.1, base - 0.02, gl2, run, S, st)];
    } else { // stoop with a small hood
      const g1 = gy(du, -1.3), y1 = base - 0.02; B.top(() => B.box(du - 0.75, Math.min(g1, y1) - 0.3, -1.1, du + 0.75, y1, 0, M.CONC, 0xa8a398, 'bk')); let fv = -1.1; for (let i = 0; i < 4; i++) fv = -1.1 - Math.max(0, y1 - gy(du, fv)) / 0.185 * 0.28; foot = [m[0] + du, m[1] + steps(B, du, 1.3, y1, gy(du, fv), -1.1, S, { code: M.CONC, c: 0xa8a398 })];
      if (!B.lod) { B.top(() => B.box(du - 0.85, base + 2.45, -0.95, du + 0.85, base + 2.62, 0, M.PAINT, S.t, 'k')); for (const g of [-0.7, 0.7]) B.face([[du + g, base + 1.85, 0], [du + g, base + 2.45, 0], [du + g, base + 2.45, -0.75]], [1, 0, 0], M.PAINT, S.t); }
      if (e.k === 'mansard2' ) bay(B, bu - 0.1, bu + bw * 0.86, base, y > 1960 && f4 < 0.3 ? 1 : 1, sh, S, { out: 0.75, roof: 0.3 }); }
  });
  // ---- roof
  const top = ye + rise, gyy = front;
  if (flatR) { Q.forEach((q, i) => flatRoof(B, q, ye, S, { cornice: i === 0 && !late, par: 0.55 })); }
  else if (rk === 'mansard') { mansard(B, m, ye, 2.55, S, { sides: B.lod ? [0] : [0, 1, 2, 3] }); Q.slice(1).forEach((q) => flatRoof(B, q, ye - 0.2, S, { par: 0.2 })); }
  else {
    const q = m, k = rise / (span / 2 + 0.0); const ax = gfront ? 'v' : 'u';
    if (rk === 'hip') { hip(B, q, ye, rise, S, { gy: gyy, brackets: f3 > 0.6 && S.old }); const kh = rise / (Math.min(W, D) / 2); dormer(B, q, 0, W / 2, W > 8 ? 2.5 : 1.7, ye, kh, S, { a: 0.75, h: 1.25 }); if (f1 > 0.4) dormer(B, q, side ? 1 : 3, D / 2, 1.5, ye, kh, S, { a: 0.8, h: 1.2 }); }
    else { gable(B, q, ye, rise, ax, S, { gambrel: rk === 'gambrel', gy: gyy }); if (rk !== 'gambrel' && rise > 2.3 && !late) { const s0 = gfront ? (side ? 1 : 3) : 0, L = gfront ? D : W; dormer(B, q, s0, L * (0.35 + f1 * 0.25), f4 > 0.55 ? Math.min(4.6, L * 0.42) : 1.6, ye, k, S, { a: 0.95, h: Math.min(1.45, rise * 0.5), shed: f4 > 0.55 }); if (f2 > 0.5) dormer(B, q, gfront ? (side ? 3 : 1) : 2, L * 0.55, 1.6, ye, k, S, { a: 0.95, h: Math.min(1.4, rise * 0.48) }); } }
    Q.slice(1).forEach((w, i) => { const wu = w[2] - w[0], wv = w[3] - w[1], sm = Math.min(wu, wv); if (sm < 0.9) { B.top(() => B.box(w[0] - 0.1, ye - 0.15, w[1] - 0.1, w[2] + 0.1, ye, w[3] + 0.1, M.PAINT, S.t, '')); return; } const sideWing = w[0] >= m[2] - 0.1 || w[2] <= m[0] + 0.1, r2 = Math.min(rise * 0.92, (sideWing ? wv : wu) / 2 * (rise / (span / 2)));
      if (sideWing) { const e2 = [Math.min(w[0], w[0] < m[0] ? w[0] : m[2] - r2 / k), w[1], w[0] < m[0] ? m[0] + r2 / k : w[2], w[3]]; gable(B, e2, ye, r2, 'u', S, { win: 0, low: 1, front: 1, back: 1 }); } else gable(B, [w[0], w[1] < m[1] ? w[1] : w[1] - r2 / k * 0.9, w[2], w[3]], ye - 0.02, r2, 'v', S, { win: 0, low: 1, front: w[1] < m[1] ? 1 : 0 }); });
  }
  const cy = top + (flatR ? 1.7 : 0.75), cu = m[0] + W * (gfront ? (side ? 0.4 : 0.6) : 0.3), cv = m[1] + D * (0.45 + f2 * 0.2); if (!late || e.from < 1970) chimney(B, cu, cv, ye - 0.2, cy, S); if (type === 'triple' && !late && f1 > 0.3) chimney(B, m[0] + W * (side ? 0.68 : 0.32), m[1] + D * 0.78, ye - 0.2, cy - 0.3, S);
  // ---- things on the roof and walls, by year
  if (!B.lod) { const R2 = rng(e.id + 'gear' + y); if (y >= 1950 && y < 1990 && R2() < (y === 1950 ? 0.35 : 0.85)) antenna(B, cu + 0.45, cy - 0.5, cv);
    if (y >= 2000 && R2() < 0.4) { const u = m[side ? 0 : 2] + (side ? 0.05 : -0.05); B.turn(u, ye - 0.35, m[1] + 0.5, [[0.02, 0], [0.02, 0.5]], 6, M.METAL, 0x777777); B.sub(u, ye + 0.1, m[1] + 0.45, 1, -0.5, () => B.face(Array.from({ length: 10 }, (_, i) => [Math.cos(i * 0.628) * 0.3, Math.sin(i * 0.628) * 0.34, -0.05 - Math.sin(i * 0.628) * 0.08]), [0, 0, -1], M.PAINT, 0x9a9c9c)); }
    if (y >= 2025 && !flatR && rk !== 'mansard' && R2() < 0.3 && gfront) { const k = rise / (W / 2), g = side ? 0 : 1; const n = Math.min(5, Math.floor((D - 3) / 1.05)); for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = 0.6 + j * 1.45, b = a + 1.38, v = m[1] + 1.8 + i * 1.05, U = (t) => g ? m[0] + t : m[2] - t; if (b * k > rise - 0.3) continue; B.top(() => B.face([[U(a), ye + a * k + 0.24, v], [U(b), ye + b * k + 0.24, v], [U(b), ye + b * k + 0.24, v + 1.0], [U(a), ye + a * k + 0.24, v + 1.0]], [0, 1, 0], M.CARGLASS, 0x10141c)); } }
    if (y >= 2025 && R2() < 0.35) { const v = m[1] + D * 0.75, u = side ? m[2] + 0.2 : m[0] - 0.65, g = ground(u, v); B.top(() => B.box(u, g + 0.1, v, u + 0.4, g + 0.95, v + 0.85, M.METAL, 0xd9d9d2, '')); } }
  return { door: [doorU, m[1]], foot, base, top: Math.max(top, cy), ye, S, m, pd };
}
function antenna(B, u, y, v) { B.bar([u, y - 0.6, v], [u, y + 2.2, v], 0.03, 0.03, M.METAL, 0x9a9c9e); B.bar([u - 0.9, y + 2.1, v], [u + 0.9, y + 2.1, v], 0.02, 0.02, M.METAL, 0xa9abad); for (let i = 0; i < 7; i++) { const x = u - 0.85 + i * 0.28, l = 0.75 - i * 0.07; B.bar([x, y + 2.1, v - l], [x, y + 2.1, v + l], 0.014, 0.014, M.METAL, 0xb4b6b8, false); } }
export { sideOf, PAL, era };
