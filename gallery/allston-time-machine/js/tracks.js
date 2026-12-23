// Everything a line needs on the ground: rails in the street or on their own bed, overhead wire and
// poles, stop signs, shelters, platforms and tunnel mouths, for the current year. Built in tiles near
// the player. Also holds the paths that vehicles follow (Path), shared with transit.js.
//
// The depots at Brighton, Faneuil and Allston and the Boston Landing platform belong to the place builders.
import * as THREE from 'three';
import { GLSL_NOISE, patch, U } from './shared.js';
import { Builder, MAT } from './models/kit.js';

export const WIRE = 5.5;                    // contact wire above the rail (m), estimated
const TILE = 400, STEP = 4, HALF = 0.7175;  // half of standard gauge
const TODAY = [262, 486];                   // the Brooks Street page draws its own rails, bed and bridge between these x
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
export const alive = (o, y) => (o.from ?? -1e9) <= y && y < (o.to ?? 1e9);

let loading;
export const loadTransit = (G) => (loading ||= Promise.all([fetch((G.dataBase || 'data/') + 'transit.json').then((r) => { if (!r.ok) throw new Error('transit.json ' + r.status); return r.json(); }), fetch((G.dataBase || 'data/') + 'places/brooks.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)]).then(([d, b]) => prepare(d, b)));
function prepare(d, block) {
  // a loop line is one long path: out, round the loop, and back
  for (const l of d.lines) {
    if (!l.loop || l.tracks.length < 2) continue; const [a, b] = l.tracks, pa = d.paths[a.path], pb = d.paths[b.path], id = a.path + '+' + b.path;
    d.paths[id] ||= { p: pa.p.concat(pb.p.slice(3)), k: pa.k.concat(pb.k.map(([s, k]) => [s + a.len, k])) };
    l.tracks = [{ path: id, to: a.to, turn: a.len, to2: b.to, len: a.len + b.len, stops: a.stops.concat(b.stops.map((s) => ({ ...s, s: s.s + a.len }))), gaps: [...(a.gaps || []), ...(b.gaps || []).map((g) => g.map((v) => v + a.len))] }];
  }
  d.block = block; d.path = {}; for (const k in d.paths) d.path[k] = new Path(k, d.paths[k]); return d;
}

// The data holds as few points as it can, so a bend is a handful of straight pieces. Lay points 1 m apart through
// every bend and ease them into a round curve. Distances along the line stay those of the data, so stops do not move.
function round(p) {
  const n = p.length / 3, S = new Float64Array(n); for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]);
  const m = Math.max(2, Math.round(S[n - 1])) + 1, d = S[n - 1] / (m - 1); let a = new Float64Array(m * 3); for (let i = 0, j = 0; i < m; i++) { const s = i * d; while (j < n - 2 && S[j + 1] < s) j++; const t = clamp((s - S[j]) / Math.max(1e-9, S[j + 1] - S[j]), 0, 1); for (let c = 0; c < 3; c++) a[i * 3 + c] = lerp(p[j * 3 + c], p[j * 3 + 3 + c], t); }
  for (let q = 0; q < 5; q++) { const b = a.slice(); for (let i = 1; i < m - 1; i++) for (const c of [0, 2]) b[i * 3 + c] = (a[i * 3 - 3 + c] + 2 * a[i * 3 + c] + a[i * 3 + 3 + c]) / 4; a = b; }
  // straight stretches need no points between their ends
  const P = [], T = [], dir = (i) => Math.atan2(a[i * 3 + 5] - a[i * 3 + 2], a[i * 3 + 3] - a[i * 3]); let last = null, from = 0; for (let i = 0; i < m; i++) { const h = i < m - 1 ? dir(i) : last; let e = last === null ? 9 : Math.abs(h - last); if (e > Math.PI) e = 2 * Math.PI - e; if (i === 0 || i === m - 1 || e > 0.006 || i - from >= 25) { P.push(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]); T.push(i * d); last = h; from = i; } }
  P.S = Float64Array.from(T); return P;
}

// A line through the world. s is the distance along it in meters.
export class Path {
  constructor(id, o) {
    const p = round(o.p), n = p.length / 3; this.id = id; this.n = n; this.P = Float64Array.from(p); this.S = new Float64Array(n); for (let i = 1; i < n; i++) this.S[i] = this.S[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]);
    if (p.S) this.S = p.S; this.len = this.S[n - 1]; this.kinds = o.k; const m = this.m = Math.ceil(this.len / STEP) + 1; this.X = new Float64Array(m); this.Z = new Float64Array(m); this.Y0 = new Float64Array(m); this.Y = new Float64Array(m); this.idx = new Int32Array(m);
    let j = 0; for (let i = 0; i < m; i++) { const s = Math.min(this.len, i * STEP); while (j < n - 2 && this.S[j + 1] < s) j++; this.idx[i] = j; const t = (s - this.S[j]) / Math.max(1e-9, this.S[j + 1] - this.S[j]); this.X[i] = lerp(p[j * 3], p[j * 3 + 3], t); this.Y0[i] = this.Y[i] = lerp(p[j * 3 + 1], p[j * 3 + 4], t); this.Z[i] = lerp(p[j * 3 + 2], p[j * 3 + 5], t); }
  }
  kind(s) { let k = this.kinds[0][1]; for (const q of this.kinds) if (q[0] <= s) k = q[1]; return k; }
  // point at s into o {x, y, z}; straight on past either end
  at(s, o) {
    const P = this.P, S = this.S; let j; if (s <= 0) j = 0; else if (s >= this.len) j = this.n - 2; else { j = this.idx[Math.floor(s / STEP)]; while (j < this.n - 2 && S[j + 1] < s) j++; }
    const t = (s - S[j]) / Math.max(1e-9, S[j + 1] - S[j]), a = j * 3; o.x = P[a] + (P[a + 3] - P[a]) * t; o.z = P[a + 2] + (P[a + 5] - P[a + 2]) * t;
    const f = clamp(s / STEP, 0, this.m - 1.0001), i = Math.floor(f), u = f - i; o.y = this.Y[i] + (this.Y[Math.min(i + 1, this.m - 1)] - this.Y[i]) * u; return o;
  }
  dir(s) { const a = this.at(clamp(s - 1, 0, this.len), {}), b = this.at(clamp(s + 1, 0, this.len), {}); return Math.atan2(-(b.z - a.z), b.x - a.x); }
  // where to put cross sections between samples a and b: every 4 m on the straight, every meter in a bend
  rows(a, b) { const R = []; for (let i = a; i <= b; i++) { R.push(i * STEP); if (i === b) break; const s = i * STEP; let e = Math.abs(this.dir(s) - this.dir(s + STEP)); if (e > Math.PI) e = 2 * Math.PI - e; if (e > 0.012) R.push(s + 1, s + 2, s + 3); } const o = {}; return R.filter((s) => s <= this.len + STEP).map((s) => { this.at(s, o); const h = this.dir(s); return { s, x: o.x, y: o.y, z: o.z, ux: Math.sin(h), uz: Math.cos(h) }; }); }
  // Fit heights to this year's ground. rail: railroad, res on its own bed, street flush with the paving
  settle(G, rail, blockY) {
    if (this.year === G.year) return; this.year = G.year; const W = G.world, m = this.m, y = this.Y, lift = rail ? 0.45 : 0.28, up = new Float64Array(m), snow = W.snowAt; W.snowAt = null;
    try {
      for (let i = 0; i < m; i++) {
        const x = this.X[i], z = this.Z[i], y0 = this.Y0[i], res = this.kind(i * STEP) === 'res', r = W.roadAt(x, z, y0 + 0.4), on = r && Math.abs(r.y - y0) < (res ? 0.9 : 2.2);
        if (!res) { y[i] = on ? r.y : W.groundY(x, z, y0 + 0.5); if (Math.abs(y[i] - y0) > 2.5) y[i] = y0; up[i] = 0; continue; }
        y[i] = on && !rail ? r.y + 0.015 - lift * 0 : y0 + lift; const g = W.terrain ? W.terrain.height(x, z) : W.groundY(x, z, y0 + 0.5); up[i] = on && !rail ? 0 : clamp(g + 0.3 - y[i], 0, 2.5);
      }
    } finally { W.snowAt = snow; }
    const w = rail ? 6 : 3, wide = Float64Array.from(up, (_, i) => { let b = 0; for (let k = -w; k <= w; k++) b = Math.max(b, up[clamp(i + k, 0, m - 1)]); return b; }); let any = false;
    for (let i = 0; i < m; i++) { let s = 0; for (let k = -w; k <= w; k++) s += wide[clamp(i + k, 0, m - 1)]; y[i] += s / (2 * w + 1); any ||= this.kind(i * STEP) === 'res'; }
    if (any) for (let q = 0; q < (rail ? 3 : 2); q++) { const c = y.slice(); for (let i = 1; i < m - 1; i++) if (this.kind(i * STEP) === 'res') y[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4; }
    if (blockY) { // meet the bridge at Brooks Street, then ease back
      const near = (x) => Math.min(sm((x - TODAY[0] + 260) / 260), sm((TODAY[1] + 260 - x) / 260)); for (let i = 0; i < m; i++) { const k = near(this.X[i]); if (k > 0) y[i] = lerp(y[i], blockY(clamp(this.X[i], TODAY[0], TODAY[1])), k); }
    }
  }
}
// The rail height that js/places/brooks.js uses around the underpass (same recipe, so both meet).
function blockHeight(G, block) {
  const y = G.year, T = block && block.tracks.find((t) => alive(t, y)); if (!T) return null; const W = G.world, snow = W.snowAt; W.snowAt = null;
  try {
    const gy = (x, z) => W.groundY(x, z), zc = T.z0.reduce((a, t) => a + (t[0] + t[1]) / 2, 0) / T.z0.length, xs = []; for (let x = 262; x <= 486; x += 4) xs.push(x);
    const st = W.nearestRoad ? W.nearestRoad(384, zc, 80, (r) => r.n === 'Brooks Street') : null, raw = (x) => Math.max(gy(x, zc - 3), gy(x, zc + 3)), a = raw(348), b = raw(412), h = xs.map((x) => (x < 348 || x > 412 ? raw(x) : lerp(a, b, (x - 348) / 64)));
    const sy = st ? st.y : -99, under = y >= block.underpass; return (x) => { let s = 0, n = 0; xs.forEach((q, i) => { const w = Math.exp(-(((q - x) / 26) ** 2)); s += w * h[i]; n += w; }); return Math.max(s / n + 0.28, under ? sy + 5.7 : -99) + 0.165; };
  } finally { W.snowAt = snow; }
}

// Fit every path in use this year to the ground. Both tracks.js and transit.js call it; the second call does nothing
export function settleAll(G, D) {
  if (D.settled === G.year) return; D.settled = G.year; const by = blockHeight(G, D.block); for (const l of D.lines) if (alive(l, G.year)) for (const t of l.tracks) D.path[t.path].settle(G, l.mode === 'rail', l.mode === 'rail' && !/freight|highland/.test(l.id) ? by : null); D.blockY = by;
}

// every stop sign of the year on one picture, so all of them are one material
function signSheet() {
  const W = 1024, H = 2048, SW = 340, SH = 62, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; let at = new Map();
  return { mat: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), clear() { at = new Map(); }, slot(txt, ratio, o) { let r = at.get(txt); if (r) return r; const n = at.size % 99, x = (n % 3) * SW, y = Math.floor(n / 3) * SH, w = Math.min(SW - 4, (SH - 4) * ratio), h = SH - 4; g.fillStyle = o.bg; g.fillRect(x, y, SW, SH); g.fillStyle = o.fg; g.textAlign = 'center'; g.textBaseline = 'middle'; let q = h * (ratio < 1.5 ? 0.42 : 0.66); do { g.font = `600 ${q}px "Helvetica Neue", Arial, sans-serif`; q -= 1.5; } while (g.measureText(txt).width > w * 0.92 && q > 8); g.fillText(txt, x + w / 2, y + h * 0.54); tex.needsUpdate = true; r = [(x + 1) / W, 1 - (y + h - 1) / H, (x + w - 1) / W, 1 - (y + 1) / H]; at.set(txt, r); return r; } };
}

// the granite blocks of roads.js, letter for letter
const SETTS = /* glsl */`
vec3 setts(vec2 p, vec2 fw, out float m, out vec2 tilt){ vec2 sz = vec2(.12, .22); float row = floor(p.x / sz.x); vec2 q = vec2(p.x / sz.x, p.y / sz.y + mod(row, 2.) * .5 + h11(row) * .2), id = floor(q), f = fract(q), w = fw / sz; float fade = 1. - smoothstep(.35, 1.1, max(w.x, w.y * .7));
m = (1. - bx(f.x, .06, .94, w.x) * bx(f.y, .04, .96, w.y)) * fade; tilt = (f - .5) * fade; float r = h21(id); vec3 c = mix(vec3(.20, .195, .19), vec3(.29, .27, .245), r * fade + .5 * (1. - fade)); return mix(c, vec3(.10, .09, .075), m * .85 + (1. - fade) * .18); }`;
const ACROSS = [-1.1, -0.86, -0.6, 0, 0.6, 0.86, 1.1];
function bedMat() { // aT: 0 stone bed with ties, 1 steel, 2 rails set in a street
  const m = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), {
    vPars: 'attribute float aT; varying vec2 vR; varying vec3 vP; flat varying float vT;', vMain: 'vR = uv; vP = position; vT = aT;',
    vEnd: '{ float d = -mvPosition.z; float k = smoothstep(40., 600., d) * .0066 + .0027; vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1. - k), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }',
    fPars: GLSL_NOISE + 'varying vec2 vR; varying vec3 vP; flat varying float vT; float rR, rM; vec2 rT = vec2(0.);' + SETTS,
    fColor: /* glsl */`{
      vec2 fw = max(fwidth(vR), vec2(1e-4)); float ax = abs(vR.x); vec4 n1 = texture2D(uNoise, vP.xz / 7.), n4 = texture2D(uNoise, vP.xz / .33); vec3 c; rR = .95; rM = 0.; float near = 1. - smoothstep(15., 70., length(vHaze));
      if (vT < .5) {
        c = mix(vec3(.25, .235, .21), vec3(.34, .325, .30), n1.g); if (uYear < 1960.) c *= vec3(.82, .78, .72); c *= .7 + .6 * mix(.5, n4.a * .5 + n4.b * .5, near);
        float tie = bx(fract(vR.y / .6), .3, .7, fw.y / .6) * bx(ax, -1., 1.27, fw.x); vec3 tc = uYear > 1985. ? vec3(.40, .385, .36) : vec3(.15, .115, .085); c = mix(c, tc * (.8 + .4 * n4.g), tie * .85); c *= 1. - .25 * bx(ax, -1., .35, .3);
        c = mix(c, vec3(.80, .84, .90), smoothstep(.3, .6, uSnow + (n1.r - .5) * .3) * .92);
      } else if (vT < 1.5) { c = mix(vec3(.36, .35, .34), vec3(.24, .15, .10), step(.036, ax) * .8); rR = .32; rM = .7; }
      else if (vT > 2.5) { float gr = smoothstep(.2, 1.1, ax - 1.75 + (n1.r - .5) * .8); c = mix(vec3(.27, .25, .215), mix(vec3(.17, .21, .075), vec3(.27, .28, .12), n1.g) * (.75 + .5 * mix(.5, n4.g, near)), gr); c = mix(c, vec3(.80, .84, .90), smoothstep(.25, .6, uSnow + (n1.r - .5) * .3) * .92); }
      else {
        // rails in a street. The blocks are the ones in roads.js, so the paving matches a block street and takes light the same way
        float g = ax - ${HALF.toFixed(4)}, rail = bx(g, -.005, .065, fw.x), slot = bx(g, -.05, -.005, fw.x), pav = uYear < 1960. && uSnow < .02 ? bx(ax, -1., 1.03, fw.x) : 0.; if (rail + slot + pav < .02) discard;
        vec4 n2 = texture2D(uNoise, vP.xz / 6.3); float m; vec3 st_ = setts(vR, fw, m, rT); st_ *= .8 + .35 * n2.g; st_ = mix(st_, vec3(.19, .155, .115), .35 * smoothstep(.5, .85, n2.b)); st_ *= 1. - .35 * bx(ax, .985, 1.03, fw.x);
        c = mix(st_, vec3(.05), slot); c = mix(c, vec3(.42, .41, .40), rail); rR = mix(.75, .3, rail); rM = rail * .7; rT *= 1. - max(rail, slot);
        if (pav < .5) { rT = vec2(0.); c = mix(uSnow > .02 ? vec3(.30, .29, .28) : vec3(.045), vec3(.40, .39, .385), rail / max(rail + slot, .001)); if (rail + slot < .35 + .3 * n4.a) discard; }
      }
      if (uConf > 0.) c = confTint(c, 1.); diffuseColor.rgb = c; }`,
    fRough: 'roughnessFactor = rR;', fNormal: 'if (vT > 1.5 && vT < 2.5) normal = normalize((viewMatrix * vec4(normalize(vec3(rT.x * .18, 1., rT.y * .18)), 0.)).xyz);', fSpec: 'if (vT > 1.5 && vT < 2.5) material.specularColor = mix(vec3(.05), material.specularColor, rM);',
  }, {}, 'transit-bed'); return m;
}

export async function init(G) {
  const D = await loadTransit(G), group = new THREE.Group(), bed = bedMat(), wire = new THREE.LineBasicMaterial({ color: 0x25272a }); group.name = 'transit tracks'; G.scene.add(group); (G.mirrorHide = G.mirrorHide || []).push(group); const sheet = signSheet(), poleMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.3 }), poleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.115, 1, 8).translate(0, 0.5, 0), poleMat, 2000); poleMesh.count = 0; poleMesh.frustumCulled = false; poleMesh.castShadow = true; poleMesh.name = 'trolley poles'; group.add(poleMesh);
  const T = { group, D, tiles: new Map(), stops: [], year: null, wire: WIRE }; let plan = null;
  const RADIUS = { low: 550, medium: 750, high: 1000 }[G.quality] || 800, q = {}, q2 = {};
  const free = () => { for (const g of T.tiles.values()) if (g) { group.remove(g); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); } T.tiles.clear(); sheet.clear(); T.redraw = true; };

  // no generated house may stand on the bed the railroad used before 1960
  if (G.world.exclude) { const l = D.lines.find((q3) => q3.id === 'rail-ba-1900'), P = l && D.path[l.tracks[0].path]; if (P) { const A = [], B = []; for (let i = 0; i < P.m; i += 6) if (P.X[i] > 1880 && P.X[i] < 2090) { const a = P.dir(i * STEP), nx = Math.sin(a), nz = Math.cos(a); A.push([P.X[i] + nx * 7, P.Z[i] + nz * 7]); B.unshift([P.X[i] - nx * 12, P.Z[i] - nz * 12]); } if (A.length > 1) G.world.exclude([...A, ...B].flat(), 1890, 1960); } }

  T.setYear = (y) => {
    if (T.year === y) return; T.year = y; free(); const used = new Map(), hash = new Map(), hk = (x, z) => Math.floor(x / 2) * 100003 + Math.floor(z / 2); plan = new Map();
    const tile = (x, z) => { const k = Math.floor(x / TILE) + '_' + Math.floor(z / TILE); let t = plan.get(k); if (!t) plan.set(k, t = { run: [], wire: [], stop: [], plat: [], low: [], portal: [] }); return t; };
    for (const l of D.lines) if (alive(l, y)) for (const t of l.tracks) { const u = used.get(t.path) || {}; u.rail ||= l.mode === 'rail'; u.track ||= /rail|streetcar|horsecar/.test(l.mode); u.wire ||= /streetcar|lightrail/.test(l.mode) ? 1 : l.mode === 'trackless' ? 2 : 0; u.main ||= l.mode === 'rail' && !/freight|highland/.test(l.id); used.set(t.path, u); }
    T.used = used; settleAll(G, D); const blockY = D.blockY;
    const taken = (x, z, y0) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of hash.get(hk(x + a * 2, z + b * 2)) || []) if (Math.hypot(p[0] - x, p[1] - z) < 0.5 && Math.abs(p[2] - y0) < 1.5) return true; return false; };
    const lay = (P, u, w) => { let run = null; const mine = []; for (let i = 0; i < P.m; i++) { const x = P.X[i], z = P.Z[i], out = !G.world.inBounds?.(x, z, 6) && G.world.inBounds, own = u.main && D.block && x > TODAY[0] - 2 && x < TODAY[1] + 2 && !G.world.tracksDrawn; mine.push([x, z, P.Y[i]]); if (out || own || taken(x, z, P.Y[i])) { run = null; continue; } const t = tile(x, z); if (!run || run.t !== t) { run = { t, P, a: i ? i - 1 : 0, b: i, rail: u.rail }; t[w].push(run); } run.b = i; } for (const p of mine) { const k = hk(p[0], p[1]); let l = hash.get(k); if (!l) hash.set(k, l = []); l.push(p); } };
    for (const [id, u] of used) if (u.track) lay(D.path[id], u, 'run'); for (const s of D.sidings) if (alive(s, y)) { s.path ||= new Path('siding', { p: s.p, k: [[0, 'res']] }); s.path.settle(G, true, s.main ? blockY : null); lay(s.path, { rail: true, main: s.main }, 'run'); }
    hash.clear(); for (const [id, u] of used) if (u.wire) { const n = (u.wire === 2); lay(D.path[id], u, 'wire'); if (n) for (const t of plan.values()) for (const r of t.wire) if (r.P === D.path[id]) r.two = true; }
    // stops: one post for all the lines that share a corner
    T.stops = []; for (const l of D.lines) if (alive(l, y) && l.ride !== false) l.tracks.forEach((t, ti) => t.stops.forEach((s) => { let o = l.mode === 'rail' ? null : T.stops.find((p) => p.mode !== 'rail' && Math.hypot(p.x - s.x, p.z - s.z) < 12); if (!o) { o = { n: s.n, x: s.x, z: s.z, mode: l.mode, res: D.path[t.path].kind(s.s) === 'res', h: D.path[t.path].dir(s.s), s: s.s, P: D.path[t.path], side: s.side || 1, lines: [] }; T.stops.push(o); tile(s.x, s.z).stop.push(o); } o.lines.push({ l, t, ti, s }); }));
    if (y >= 1975) for (const p of D.platforms) { const x = p.p[0], z = p.p[1]; if (x > 2050 && x < 2450 && z < -740) continue; tile(x, z).plat.push(p); }
    for (const p of D.portals) if (y >= p.from) tile(p.x, p.z).portal.push(p);
  };

  function build(t) {
    const g = new THREE.Group(), W = G.world, y = T.year, pos = [], nor = [], uv = [], aT = [], ix = [];
    let rows = null; const strip = (P, a, b, x0, x1, dy0, dy1, type, nx, ny, off = 0) => { let base = -1; if (!rows || rows.P !== P || rows.a !== a || rows.b !== b) rows = Object.assign(P.rows(a, b), { P, a, b }); const down = ny === 0 && nx > 0; /* every face looks out, so it is lit like the ground beside it */ for (const w of rows) { const n = pos.length / 3; for (const [e, d] of [[x0, dy0], [x1, dy1]]) { pos.push(w.x + w.ux * e, w.y + d, w.z + w.uz * e); nor.push(w.ux * nx, ny, w.uz * nx); uv.push(e - off, w.s); aT.push(type); } if (base >= 0) down ? ix.push(base, n, base + 1, base + 1, n, n + 1) : ix.push(base, base + 1, n, base + 1, n + 1, n); base = n; } };
    // the railroad stands on a bank down to the ground, and on a girder bridge where a street passes under
    let glass = null; const b = new Builder(1), stone = { c: 0x8a857b, r: 0.95, m: 0 }, girder = { c: y < 1960 ? 0x3a3f3b : 0x5a5f60, r: 0.7, m: 0.3 };
    const bank = (P, a, e, w, k) => {
      const N = [], under = []; for (let i = a; i <= e; i++) { const j = Math.min(i, P.m - 2), dx = P.X[j + 1] - P.X[Math.max(0, i - 1)], dz = P.Z[j + 1] - P.Z[Math.max(0, i - 1)], l = Math.hypot(dx, dz) || 1, q3 = W.roadAt(P.X[i], P.Z[i], P.Y[i] - 2); N.push([-dz / l, dx / l]); under.push(!!q3 && q3.y < P.Y[i] - 3.4 && q3.y > P.Y[i] - 11); }
      for (const sd of [1, -1]) { let base = -1; for (let i = a; i <= e; i++) { const [ux, uz] = N[i - a], x = P.X[i], z = P.Z[i], top = P.Y[i] - k; if (under[i - a]) { base = -1; continue; } let h = 0.85; for (let q3 = 0; q3 < 3; q3++) { const o = w + 1.5 * h; h = clamp(top - W.terrain.height(x + ux * sd * o, z + uz * sd * o) + 0.25, 0.6, 9); } let o = w + 1.5 * h; for (const f of [1.5, 1, 0.6, 0.3, 0.05]) { o = w + f * h; const q3 = h > 1.5 && (W.roadAt(x + ux * sd * o, z + uz * sd * o, top - 1.5) || W.roadAt(x + ux * sd * (w + f * h * 0.5), z + uz * sd * (w + f * h * 0.5), top - 1.5)); if (!q3 || q3.y > top - 1) break; } const n = pos.length / 3; /* steeper, like a wall, where a street runs close */ pos.push(x + ux * sd * w, top, z + uz * sd * w, x + ux * sd * o, top - h, z + uz * sd * o); for (let c = 0; c < 2; c++) { nor.push(ux * sd * 0.55, 0.83, uz * sd * 0.55); uv.push(sd * (c ? w + h : w + 0.2), i * STEP); aT.push(3); } if (base >= 0) sd > 0 ? ix.push(base, base + 1, n, base + 1, n + 1, n) : ix.push(base, n, base + 1, base + 1, n, n + 1); base = n; } }
      for (let i = a; i < e; i++) { const u = under[i - a], v = under[i - a + 1]; if (!u && !v) continue; const h = Math.atan2(-(P.Z[i + 1] - P.Z[i]), P.X[i + 1] - P.X[i]), M = new THREE.Matrix4().makeRotationY(h).setPosition((P.X[i] + P.X[i + 1]) / 2, (P.Y[i] + P.Y[i + 1]) / 2, (P.Z[i] + P.Z[i + 1]) / 2); b.at(M, () => { b.box(girder, [0, -0.45, 0], [STEP + 0.02, 0.5, 3.9]); b.both((s) => b.box(girder, [0, -0.1, s * 1.98], [STEP + 0.02, 1.3, 0.12])); if (u !== v) b.box(stone, [u ? STEP / 2 : -STEP / 2, -3.9, 0], [1.1, 6.5, 4.15]); }); }
    };
    for (const r of t.run) { // split a run where it changes between street and its own bed
      let a = r.a; while (a < r.b) { const res = r.P.kind((a + 0.5) * STEP) === 'res'; let b = a + 1; const cross = (i) => { if (!res || r.rail) return false; const q = W.roadAt(r.P.X[i], r.P.Z[i], r.P.Y[i] + 0.3); return !!q && Math.abs(q.y - r.P.Y[i]) < 0.35; }, c = cross(a) && cross(a + 1); while (b < r.b && (r.P.kind((b + 0.5) * STEP) === 'res') === res && (cross(b) && cross(b + 1)) === c) b++;
        if (res && !c) { const w = r.rail ? 1.75 : 1.65, k = 0.17; strip(r.P, a, b, -w, w, -k, -k, 0, 0, 1); if (r.rail) bank(r.P, a, b, w, k); else { strip(r.P, a, b, w, w + 1.3, -k, -k - 0.85, 0, 0.6, 0.8); strip(r.P, a, b, -w - 1.3, -w, -k - 0.85, -k, 0, -0.6, 0.8); } for (const s of [-1, 1]) { const e = s * (HALF + 0.035); strip(r.P, a, b, e - 0.035, e + 0.035, 0, 0, 1, 0, 1, e); for (const o of [-0.036, 0.036]) strip(r.P, a, b, e + o, e + o, -0.17, 0, 1, Math.sign(o), 0, e - 0.05); } }
        else for (let q = 0; q < 6; q++) strip(r.P, a, b, ACROSS[q], ACROSS[q + 1], 0.012, 0.012, 2, 0, 1); /* split across, so it can follow plowed snow */ a = b; }
    }
    if (ix.length) { const q3 = new THREE.BufferGeometry(); q3.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q3.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q3.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q3.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1)); q3.setIndex(ix); const m = new THREE.Mesh(q3, bed); m.receiveShadow = true; m.name = 'track beds'; g.userData.bed = m; g.add(m); }
    // ---- wire and poles
    const L = [], poles = [], iron = { c: y < 1960 ? 0x2f3b33 : 0x6d7378, r: 0.6, m: 0.3 }, far = (x, z, d) => poles.every((p) => Math.hypot(p[0] - x, p[1] - z) > d);
    for (const r of t.wire) {
      const P = r.P, two = r.two ? [-0.3, 0.3] : [0]; for (const e of two) { let l = null; for (const w of P.rows(r.a, r.b)) { const c = [w.x + w.ux * e, w.y + WIRE, w.z + w.uz * e]; if (l) L.push(...l, ...c); l = c; } }
      for (let i = Math.ceil(r.a / 9) * 9; i <= r.b; i += 9) {
        const s = i * STEP; if (s > P.len) break; const h = P.dir(s), rx = Math.sin(h), rz = Math.cos(h), res = P.kind(s) === 'res', x = P.X[i], z = P.Z[i], py = P.Y[i]; let spot = null; // right of travel is (sin h, cos h)
        for (const sd of res ? [1, -1] : [1]) { for (let d = res ? 2.3 : 2.1; d < (res ? 2.4 : 12); d += 0.6) if (!W.roadAt(x + rx * d * sd, z + rz * d * sd, py + 0.5)) { spot = [x + rx * (d + (res ? 0 : 0.35)) * sd, z + rz * (d + (res ? 0 : 0.35)) * sd]; break; } if (spot) break; }
        if (!spot || !far(spot[0], spot[1], 14) || W.hit(spot[0], spot[1], 0.25)) continue; const gy = Math.min(W.groundY(spot[0], spot[1], py + 0.5), py + 0.6); poles.push(spot); spot.push(gy - 0.3, py + 7);
        if (res) b.cyl(iron, [spot[0], py + 6.35, spot[1]], [x, py + 5.95, z], 0.035, 0.03, 5); else L.push(spot[0], py + 6.7, spot[1], x, py + WIRE + 0.08, z); L.push(x, py + 5.95, z, x, py + WIRE, z);
      }
    }
    // in a bend, pull-off wires from the nearest poles hold the contact wire over the track
    for (const r of t.wire) { const P = r.P; for (let i = r.a + 1; i < r.b; i += 2) { const s = i * STEP; let e = P.dir(Math.min(P.len, s + 5)) - P.dir(Math.max(0, s - 5)); e = Math.atan2(Math.sin(e), Math.cos(e)); if (Math.abs(e) < 0.13) continue; const h = P.dir(s), o = Math.sign(e), rx = Math.sin(h) * o, rz = Math.cos(h) * o; let b2 = null, bd = 30; for (const q3 of poles) { const dx = q3[0] - P.X[i], dz = q3[1] - P.Z[i], d = Math.hypot(dx, dz); if (d < bd && d > 2 && (dx * rx + dz * rz) / d > 0.45) { bd = d; b2 = q3; } } if (b2) L.push(b2[0], b2[3] - 0.35, b2[1], P.X[i], P.Y[i] + WIRE + 0.03, P.Z[i]); } }
    g.userData.poles = poles; // drawn by one shared mesh, see drawPoles
    if (L.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); const m = new THREE.LineSegments(lg, wire); m.name = 'wire'; g.add(m); }
    // ---- stops
    const plates = { p: [], n: [], u: [], i: [] }, plate = (txt, x, py, z, h, w, hh, o) => { const e = plates, t2 = sheet.slot(txt, w / hh, o); for (const s of [0, Math.PI]) { const a = h + s, ux = -Math.sin(a), uz = -Math.cos(a), nx = Math.cos(a), nz = -Math.sin(a), k = e.p.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { e.p.push(x + nx * 0.047 + ux * (u - 0.5) * w, py + v * hh, z + nz * 0.047 + uz * (u - 0.5) * w); e.n.push(nx, 0, nz); e.u.push(t2[0] + (t2[2] - t2[0]) * u, t2[1] + (t2[3] - t2[1]) * v); /* u runs left to right for a reader in front of each side */ } e.i.push(k, k + 1, k + 2, k, k + 2, k + 3); } };
    const slab = (cx, cz, h, L2, w, y0, y1, m) => { b.at(new THREE.Matrix4().makeRotationY(h).setPosition(cx, 0, cz), () => b.box(m, [0, (y0 + y1) / 2, 0], [L2, y1 - y0, w])); };
    for (const s of t.stop) {
      const h = s.h, rx = Math.sin(h) * s.side, rz = Math.cos(h) * s.side, pt = s.P.at(s.s, q); let x = s.x, z = s.z;
      if (s.mode === 'rail') { if (y < 1975 && !(x > TODAY[0] - 20 && x < TODAY[1] + 40)) slab(pt.x + rx * 3.1 - Math.cos(h) * 25, pt.z + rz * 3.1 + Math.sin(h) * 25, h, 60, 2.4, pt.y - 0.9, pt.y + 0.22, y < 1920 ? MAT.wood : { c: 0x8f8b82, r: 0.95, m: 0 }); continue; }
      for (let k = 0; k < 14 && W.roadAt(x, z, pt.y + 0.5); k++) { x += rx * 0.5; z += rz * 0.5; } if (W.hit(x, z, 0.3)) { x = s.x; z = s.z; } s.wx = x; s.wz = z; let gy = W.groundY(x, z, pt.y + 0.5);
      if (s.res && y < 1975 && y >= 1900) { slab(pt.x + rx * 2.35 - Math.cos(h) * 9, pt.z + rz * 2.35 + Math.sin(h) * 9, h, 26, 1.7, pt.y - 0.7, pt.y + 0.12, { c: 0x918b7d, r: 0.95, m: 0 }); x = pt.x + rx * 2.9; z = pt.z + rz * 2.9; gy = pt.y + 0.12; s.wx = x; s.wz = z; }
      if (s.res && y >= 1975) gy = Math.max(gy, pt.y + 0.05);
      const tram = /car|light/.test(s.mode), lh = y >= 1975 ? 2.7 : 2.3; if (y < 1890) { b.cyl({ c: 0xd8d2c0, r: 0.8, m: 0 }, [x, gy - 0.2, z], [x, gy + 1.5, z], 0.07, 0.06, 7); continue; }
      b.cyl(iron, [x, gy - 0.2, z], [x, gy + lh, z], 0.04, 0.04, 6); if (y < 1960) { b.cyl({ c: 0xe8e4d8, r: 0.8, m: 0 }, [x, gy + 1.3, z], [x, gy + 1.75, z], 0.055, 0.055, 7); plate(tram ? 'CAR STOP' : 'BUS STOP', x, gy + lh - 0.42, z, h, 0.62, 0.2, { bg: '#f1ede0', fg: '#22303a' }); }
      else plate(tram ? s.n : 'BUS', x, gy + lh - 0.52, z, h + (tram ? Math.PI / 2 : 0), tram ? 1.7 : 0.42, tram ? 0.3 : 0.42, tram ? { bg: '#1c5b41', fg: '#ffffff' } : { bg: '#f4f3ee', fg: '#20262a' });
      const every = Math.abs(Math.round(s.x * 7 + s.z * 3)) % 3 === 0; if (y >= 2000 && (tram || every)) { const cx = x - Math.cos(h) * 4 + rx * 0.9, cz = z + Math.sin(h) * 4 + rz * 0.9; if (!W.hit(cx, cz, 1.6) && !W.roadAt(cx + rx * 0.6, cz + rz * 0.6, pt.y + 0.5) && !W.roadAt(cx - rx * 0.5, cz - rz * 0.5, pt.y + 0.5)) { const sy = Math.max(W.groundY(cx, cz, pt.y + 0.5), s.res ? pt.y + 0.05 : -99); const hb = (glass ||= new Builder(0)), M = new THREE.Matrix4().makeRotationY(h + (s.side < 0 ? Math.PI : 0)).setPosition(cx, sy, cz); hb.at(M, () => { const f = { c: 0x4a5054, r: 0.5, m: 0.3 }; for (const a of [-1.75, 1.75]) for (const c of [-0.6, 0.6]) hb.box(f, [a, 1.15, c], [0.06, 2.3, 0.06]); hb.box(f, [0, 2.36, 0], [3.9, 0.08, 1.6]); hb.box(MAT.glass, [0, 1.25, 0.6], [3.4, 1.7, 0.02]); for (const a of [-1.75, 1.75]) hb.box(MAT.glass, [a, 1.25, 0.05], [0.02, 1.7, 1.0]); hb.box({ c: 0x9a8a6a, r: 0.7, m: 0 }, [0, 0.46, 0.35], [2.4, 0.06, 0.36]); for (const a of [-1, 1]) hb.box(f, [a, 0.22, 0.35], [0.05, 0.44, 0.3]); }); } }
    }
    if (plates.i.length) { const e = plates, pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(e.p, 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(e.n, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(e.u, 2)); pg.setIndex(e.i); const m = new THREE.Mesh(pg, sheet.mat); m.name = 'stop signs'; g.add(m); }
    for (const p of t.plat) { // light rail platforms, outlines from OpenStreetMap
      const v = []; let near = null, nd = 14, x = 0, z = 0; const n = p.p.length / 2; for (let i = 0; i < n; i++) { v.push([p.p[i * 2], p.p[i * 2 + 1]]); x += p.p[i * 2] / n; z += p.p[i * 2 + 1] / n; } for (const [id, u] of T.used) if (u.track) { const P = D.path[id]; for (let i = 0; i < P.m; i++) { const d = Math.hypot(P.X[i] - x, P.Z[i] - z); if (d < nd) { nd = d; near = [P, i, u]; } } } if (!near || near[2].rail) continue;
      const top = near[0].Y[near[1]] + 0.2, tri = THREE.ShapeUtils.triangulateShape(v.map((q3) => new THREE.Vector2(...q3)), []), m = { c: 0xa5a39b, r: 0.95, m: 0 }, yAt = (a, c) => { let by = top, bd = 1e9; const P = near[0]; for (let i = Math.max(0, near[1] - 20); i < Math.min(P.m, near[1] + 21); i++) { const d = (P.X[i] - a) ** 2 + (P.Z[i] - c) ** 2; if (d < bd) { bd = d; by = P.Y[i] + 0.2; } } return by; }, ys = v.map((q3) => yAt(...q3));
      b.add(m, { p: v.map((q3, i) => [q3[0], ys[i], q3[1]]), i: tri.flat() }); for (let i = 0; i < n; i++) { const j = (i + 1) % n; b.add(m, { p: [[v[i][0], ys[i] - 0.9, v[i][1]], [v[j][0], ys[j] - 0.9, v[j][1]], [v[j][0], ys[j], v[j][1]], [v[i][0], ys[i], v[i][1]]], i: [0, 1, 2, 0, 2, 3] }); }
    }
    for (const p of t.portal) { const gy = W.groundY(p.x, p.z), M = new THREE.Matrix4().makeRotationY(p.h).setPosition(p.x, gy, p.z), c = { c: 0x9b978c, r: 0.95, m: 0 }; b.at(M, () => { b.both((s) => b.box(c, [-4, 2.4, s * 4.4], [16, 6.2, 0.8])); b.box(c, [-5, 6, 0], [14, 1.2, 9.6]); b.box(MAT.dark, [-10, 2.4, 0], [0.4, 6.4, 8.2]); }); }
    b.mesh(g); if (glass) glass.mesh(g); g.traverse((o) => { if (o.isMesh && o.material !== bed) { o.castShadow = o.name !== 'stop signs' && !o.material.transparent; o.receiveShadow = true; o.userData.snow = true; } o.matrixAutoUpdate = false; }); return g;
  }

  let clock = 0; T.update = (all) => {
    if (T.year !== G.year) T.setYear(G.year); if (!plan) return; const c = G.camera.position, cx = c.x, cz = c.z; let best = null, bd = RADIUS;
    for (const k of plan.keys()) { const [a, b] = k.split('_').map(Number), d = Math.hypot(Math.max(a * TILE - cx, 0, cx - (a + 1) * TILE), Math.max(b * TILE - cz, 0, cz - (b + 1) * TILE)), have = T.tiles.get(k); if (have) { if (have.visible !== d < RADIUS * 1.3) T.redraw = true; have.visible = d < RADIUS * 1.3; if (d > RADIUS * 1.8) { group.remove(have); have.traverse((o) => o.geometry && o.geometry.dispose()); T.tiles.delete(k); } } else if (d < bd) { bd = d; best = k; } }
    if (best) { const g = build(plan.get(best)); T.tiles.set(best, g); group.add(g); T.redraw = true; if (all) T.update(all); } if (T.redraw) drawPoles();
  };
  const PM = new THREE.Matrix4(), drawPoles = () => { T.redraw = false; let n = 0; poleMat.color.setHex(T.year < 1960 ? 0x2f3b33 : 0x6d7378); for (const g of T.tiles.values()) if (g.visible) for (const p of g.userData.poles || []) if (!p.gone && n < 2000) poleMesh.setMatrixAt(n++, PM.makeScale(1, p[3] - p[2], 1).setPosition(p[0], p[2], p[1])); poleMesh.count = n; poleMesh.visible = n > 0; poleMesh.instanceMatrix.needsUpdate = true; };
  // Snow: the plow car clears the rails, so they show on top of what is left between them
  let snowT = null; const liftRails = () => { const W = G.world, on = G.snow && W.snowDepth, c = G.player; if (!on && !snowT) return; if (on && snowT && Math.hypot(snowT.x - c.x, snowT.z - c.z) < 12 && snowT.n > 3 && snowT.id === G.snow.id) return; const near = 170; if (!on) snowT = null; else if (snowT && snowT.id === G.snow.id && Math.hypot(snowT.x - c.x, snowT.z - c.z) < 12) snowT.n++; else snowT = { x: c.x, z: c.z, n: 0, id: G.snow.id };
    for (const g of T.tiles.values()) { const m = g.userData.bed; if (!m) continue; const p = m.geometry.attributes.position, t2 = m.geometry.attributes.aT; const base = (g.userData.y0 ||= p.array.slice()); let ch = false; for (let i = 0; i < p.count; i++) { if (t2.getX(i) !== 2) continue; const x = p.getX(i), z = p.getZ(i); let y2 = base[i * 3 + 1]; const far = on ? Math.hypot(x - c.x, z - c.z) : 999; if (far < near) { let d = W.snowDepth(x, z); if (far < 60) { const m2 = i ^ 1, dx = p.getX(m2) - x, dz = p.getZ(m2) - z, k = 0.15 / (Math.hypot(dx, dz) || 1); d = Math.max(d, W.snowDepth(x + dx * k, z + dz * k), W.snowDepth(x - dx * k, z - dz * k)); } y2 += d + 0.02; } if (Math.abs(p.getY(i) - y2) > 0.002) { p.setY(i, y2); ch = true; } } if (ch) p.needsUpdate = true; }
  };
  // street furniture has its own utility poles; where one stands within 4 m, the wire hangs from that one
  const yieldPoles = () => {
    const F = G.furniture && G.furniture.items && G.furniture.items(); if (!F) return; const P = F.filter((o) => /^pole/.test(o.n || '')); if (!P.length) return;
    for (const g of T.tiles.values()) for (const p of g.userData.poles || []) if (!p.gone && P.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < 4)) p.gone = T.redraw = true; if (T.redraw) drawPoles();
  };
  // bare ground under track beds, so no grass grows between the rails. Done again whenever terrain.js repaints
  let seen = -1; const bare = () => {
    const t = G.world.terrain, tex = t && t.coverTex; if (!tex || !t.cover || tex.version === seen || !T.used) return; const c = t.cover.getContext('2d'), k = 1 / t.cs; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.strokeStyle = 'rgb(150,0,170)'; c.lineCap = 'butt'; c.lineJoin = 'round';
    const line = (P, w) => { c.lineWidth = w * k; let on = false; c.beginPath(); for (let i = 0; i < P.m; i++) { if (P.kind(i * STEP) !== 'res') { on = false; continue; } const x = (P.X[i] - t.x0) * k, y = (P.Z[i] - t.z0) * k; if (on) c.lineTo(x, y); else c.moveTo(x, y); on = true; } c.stroke(); };
    for (const [id, u] of T.used) if (u.track) line(D.path[id], u.rail ? 5.2 : 4.2); for (const s of D.sidings) if (alive(s, T.year) && s.path) line(s.path, 4.6); c.restore(); tex.needsUpdate = true; t.coverData = null; seen = tex.version;
  };
  let slow = 0;
  T.settled = () => { const n = T.tiles.size; T.update(true); return T.tiles.size === n; };
  T.setYear(G.year); G.hooks.year.push(function tracks(y) { T.setYear(y); }); G.hooks.frame.push(function tracks(dt) { if ((clock += dt) > 0.12) { clock = 0; T.update(); bare(); if (++slow % 8 === 0) yieldPoles(); if (slow % 6 === 3) G.safe ? G.safe('rails in snow', liftRails) : liftRails(); } }); G.tracks = T; return T;
}
export default { id: 'tracks', init };
