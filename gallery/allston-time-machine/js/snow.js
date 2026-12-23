// Snow. Any storm in data/snow.json can lie over any year, at its real depth.
//
// G.setSnow(id | null)               pick a record, or clear the snow. Also ?snow=<id>
// G.setSnowWeather('storm'|'after')  still falling, or the clear morning after (the default). Also ?snowweather=
// G.snow        {id, title, kind, inches (the headline number), depth (inches on the ground), depthM, estimated, basis}
// G.world.groundY(x, z)    includes what the snow holds you up on: packed snow all of it, loose snow about a third
// G.world.snowDepth(x, z)  meters of snow lying at a point      G.world.snowSink(x, z)  how far you sink into it
// G.world.grip(x, z)       1 dry ground .. 0.2 ice
//
// The snow is a surface of its own. js/snow-worker.js works out its height around the player on three
// grids (0.2, 0.8 and 3.2 m); one set of patches draws it. Past those grids the ground is only colored white.
import * as THREE from 'three';
import { U, GLSL_NOISE, LIFE_PARS, LIFE_KILL, patch } from './shared.js';
import { FROM, TO } from './config.js';

const { min, max, abs, floor, hypot, PI, sin, cos } = Math, INCH = 0.0254, N = 512, TN = 64, NT = N / TN, PN = 32;
const CELL = [0.2, 0.8, 3.2], mod = (a, n) => ((a % n) + n) % n, clamp = (v, a, b) => min(b, max(a, v)), ss = THREE.MathUtils.smoothstep;
const seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);

// Depth to show, in inches. A "day" record is that day's fall, shown as it fell. A storm or a depth record uses
// the measured depth. If nobody wrote the depth down it is estimated: Boston's measured storms (1940, 1958, 1960,
// 1969, 1997, 2003) left 0.6 to 1.0 of their total on the ground, about three quarters on average.
export function depthOf(s) {
  if (s.kind === 'day') return { depth: s.inches, estimated: true, basis: 'one day\'s snowfall, before it settled' };
  if (s.depth != null) return { depth: s.depth, estimated: s.c !== 'd', basis: s.c === 'd' ? 'measured on the ground' : 'reported, not confirmed' };
  return { depth: Math.round(s.inches * 0.75), estimated: true, basis: 'estimated as three quarters of the snowfall' };
}
const dayOf = (d) => { const [, m, q] = String(d).match(/^\d+-(\d+)-(\d+)/) || [0, 2, 15]; return (+m - 1) * 30.4 + +q; };
const freezes = (s) => { const d = dayOf(s.dates); return d < 60; };       // January and February: the river freezes

const u = { // shared by everything that draws snow
  uS0: { value: null }, uS1: { value: null }, uS2: { value: null }, uSR: { value: new THREE.Vector3() }, uSC: { value: new THREE.Vector2() }, uSG: { value: 0 }, uSD: { value: 0 }, uCapD: { value: 0 }, uSDirt: { value: new THREE.Color(0.3, 0.24, 0.17) }, uGleam: { value: 1 }, uBlow: { value: 0 },
};
const TAP = /* glsl */`
uniform sampler2D uS0, uS1, uS2; uniform vec3 uSR; uniform vec2 uSC; uniform float uSG, uSD;
vec4 snowTap(vec2 p){ // height of the top, depth, packed, dirt
  vec2 q = abs(p - uSC); float d = max(q.x, q.y); vec3 w = 1. - smoothstep(uSR * .8, max(uSR, vec3(1e-3)), vec3(d));
  if (w.x > .999) return texture2D(uS0, p / ${(N * CELL[0]).toFixed(1)});
  vec4 r = vec4(-9., 0., 0., 0.); if (w.z > 0.) r = mix(r, texture2D(uS2, p / ${(N * CELL[2]).toFixed(1)}), w.z);
  if (w.y > 0.) r = mix(r, texture2D(uS1, p / ${(N * CELL[1]).toFixed(1)}), w.y);
  if (w.x > 0.) r = mix(r, texture2D(uS0, p / ${(N * CELL[0]).toFixed(1)}), w.x); return r; }
`;
const LOOK = /* glsl */`
uniform float uGleam, uBlow; uniform vec3 uSDirt;
const vec3 SNOW = vec3(.82, .86, .92);
// a few crystals face you at any moment; they fade in and out slowly as you move, and never blink
vec3 gleam(vec3 w, float dist){ vec3 v = normalize(cameraPosition - w), h = normalize(v + uSunW); vec2 g = w.xz * 42.; vec2 id = floor(g); vec3 r = h23(id); vec2 f = fract(g) - .3 - .4 * r.xy; float near_ = smoothstep(16., 5., dist) * smoothstep(.12, .03, max(fwidth(g.x), fwidth(g.y)) * .12);
  vec3 n = normalize(vec3(r.x - .5, .55, r.y - .5)); float a = smoothstep(.93, .995, dot(n, h)); return vec3(1., .97, .9) * a * step(.55, r.z) * smoothstep(.34, .1, length(f)) * near_ * uGleam * .55; }
`;

// the place kit draws hedges with its grass pattern: tell them from lawns by their color
function kitCodes(a) { const p = a.aP.array, c = a.aC && a.aC.array; if (!c) return p; const o = p.slice(); for (let i = 0; i < o.length; i += 4) if (o[i] === 7 && c[i] === 0x45 && c[i + 1] === 0x61 && c[i + 2] === 0x28) o[i] = 1; return o; }
const TOPS = 1200; // pieces of street furniture that carry snow at once
const KIT_FLAT = [7, 8, 11, 12, 14, 15, 17, 18, 19, 20, 21, 22, 25]; // place kit patterns that lie on the ground, are glass, or are drawn with holes
function snowMaterial(depthOnly, terrain) {
  const vPars = `attribute vec3 aPatch; attribute float aEdge; uniform vec3 uEye; uniform float uSplit; varying vec3 vW; varying vec4 vS;\n` + TAP;
  const vMain = /* glsl */`
    float size = aPatch.z; vec2 g = position.xz * ${PN}.; vec2 wp = aPatch.xy + position.xz * size; float ed = length(vec3(wp.x - uEye.x, uEye.y, wp.y - uEye.z)), rg = uSplit * size;
    float mk = smoothstep(.9, 1., ed / rg); wp -= fract(g * .5) * 2. * mk * size / ${PN}.; vS = snowTap(wp);
    float y_ = vS.x - vS.y * (1. - uSG); transformed = vec3(wp.x, y_ - aEdge * size * .015, wp.y); vW = transformed;`;
  const uni = { ...u, uEye: { value: new THREE.Vector3() }, uSplit: { value: 3.5 } };
  if (depthOnly) { const m = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), { vPars, vMain }, uni, 'snow-depth'); m.userData.u = uni; return m; }
  const m = patch(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
    vPars, vMain, vNormal: 'objectNormal = vec3(0., 1., 0.);', fPars: GLSL_NOISE + TAP + LOOK + 'varying vec3 vW; varying vec4 vS; vec3 sN; float sAO, sR, sGl;',
    fColor: /* glsl */`{
      vec2 p = vW.xz, k = p + vW.y * vec2(.62, .78); /* k: grain that does not stretch down a steep bank */ float dist = length(vHaze); vec4 s = snowTap(p); vec4 n1 = texture2D(uNoise, p / 7.3), n2 = texture2D(uNoise, k / 1.27), n3 = texture2D(uNoise, k.yx / .41 + .2);
      float dep = s.y * uSG; if (dep < .014 + .03 * n2.b * n3.g || s.x < -5.) discard;
      vec2 q = abs(p - uSC); float d = max(q.x, q.y), e = d < uSR.x * .9 ? .16 : d < uSR.y * .9 ? .6 : 2.4;
      float a = snowTap(p + vec2(e, 0.)).x, b = snowTap(p - vec2(e, 0.)).x, c = snowTap(p + vec2(0., e)).x, f = snowTap(p - vec2(0., e)).x;
      vec2 gr = clamp(vec2(a - b, c - f) / (2. * e), -2.2, 2.2); if (min(min(a, b), min(c, f)) < -5.) gr = vec2(0.); if (uBlow > 0.) gr *= .42 / max(.42, length(gr)); /* flat light of a storm: steep faces keep no dark side */ float hollow = clamp(((a + b + c + f) * .25 - s.x) / e, -.6, 1.2);
      float nk = 1. - smoothstep(8., 45., dist), pack = s.z, loose = 1. - pack;
      // wind ripples in loose snow; lumps, prints and tire marks in packed snow
      vec2 wr = vec2(p.x * .7 + p.y * .7, p.x * .7 - p.y * .7); float k0 = texture2D(uNoise, vec2(wr.x / 1.1, wr.y / 3.7)).g, k1 = texture2D(uNoise, vec2(wr.x / 1.1 + .02, wr.y / 3.7)).g;
      vec2 rip = vec2(.7, .7) * (k1 - k0) * .8 * loose; vec2 lump = vec2(texture2D(uNoise, k.yx / .41 + vec2(.2, .23)).g - n3.g, texture2D(uNoise, k.yx / .41 + vec2(.23, .2)).g - n3.g) * (.16 + .75 * pack) * smoothstep(22., 4., dist) + vec2(texture2D(uNoise, k / 1.27 + vec2(.02, 0.)).b - n2.b, texture2D(uNoise, k / 1.27 + vec2(0., .02)).b - n2.b) * (.45 + .7 * pack);
      sN = normalize(vec3(-gr.x, 1., -gr.y) - vec3((rip + lump).x, 0., (rip + lump).y) * nk);
      vec3 col = SNOW * (.95 + .08 * n1.r); col = mix(col, vec3(.70, .735, .79), pack * .55); float dirt = clamp(s.w * (.5 + .9 * n2.g) * (.75 + .5 * n3.b), 0., 1.); col = mix(col, uSDirt, dirt); col = mix(col, uSDirt * 1.1, (1. - smoothstep(.02, .07, dep)) * .45 * step(.05, s.w));
      sAO = clamp(1. - hollow * (uBlow > 0. ? .04 : .32), .7, 1.06); sR = mix(.92, .62, pack * .6 + dirt * .3); sGl = loose * (1. - dirt);
      // snow blowing along the ground in the storm
      if (uBlow > 0.) { float w = texture2D(uNoise, vec2(wr.x / 3. , wr.y / 26. ) + vec2(uTime * .045, uTime * .32)).g * texture2D(uNoise, vec2(wr.x / 9., wr.y / 40.) + vec2(.3, uTime * .21)).r; col = mix(col, vec3(.93, .95, .98), smoothstep(.22, .5, w) * uBlow * .8 * smoothstep(.41, .15, length(gr))); }
      if (uConf > 0.) col = confTint(col, 2.); diffuseColor.rgb = col; }`,
    fRough: 'roughnessFactor = sR;', fNormal: 'normal = normalize((viewMatrix * vec4(sN, 0.)).xyz);', fSpec: 'material.specularColor = vec3(.025);',
    fAO: 'reflectedLight.indirectDiffuse *= sAO; reflectedLight.directDiffuse += gleam(vW, length(vHaze)) * directLight.color * sGl; { float sl = dot(sN, uSunW); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(.05, .075, .11) * smoothstep(-.35, .15, sl) * (1. - smoothstep(.15, .6, sl)); }',
  }, uni, 'snow-top'); m.userData.u = uni; return m;
}
const UP = 'varying vec3 vW; varying vec3 vSn; varying float vH;', CAPF = {
  fPars: GLSL_NOISE + LOOK + UP + 'vec3 sN;',
  fColor: `{ if (vH < .008) discard; vec2 p = vW.xz + vW.y * vec2(.62, .78); float n2 = texture2D(uNoise, p / 1.9).g, n3 = texture2D(uNoise, p.yx / .5).b, nk = 1. - smoothstep(6., 40., length(vHaze)); sN = normalize(normalize(vSn) - vec3(texture2D(uNoise, p.yx / .5 + vec2(.03, 0.)).b - n3, 0., texture2D(uNoise, p.yx / .5 + vec2(0., .03)).b - n3) * .55 * nk - vec3(texture2D(uNoise, p / 1.9 + .02).g - n2) * .5); diffuseColor.rgb = SNOW * (.95 + .08 * n2); if (uConf > 0.) diffuseColor.rgb = confTint(diffuseColor.rgb, 2.); }`,
  fNormal: 'normal = normalize((viewMatrix * vec4(sN, 0.)).xyz);', fSpec: 'material.specularColor = vec3(.025);', fAO: 'reflectedLight.indirectDiffuse *= clamp(.7 + .3 * sN.y, .5, 1.);' };
function capMaterial(life, depthOnly) {
  const vPars = (life ? LIFE_PARS : '') + 'attribute vec3 aCap; uniform float uCapD, uSG;' + UP, vMain = `{ mat4 mw = modelMatrix;
#ifdef USE_BATCHING
mw = modelMatrix * batchingMatrix;
#endif
vec3 w0 = (mw * vec4(position, 1.)).xyz; float n_ = .84 + .2 * sin(w0.x * .9 + sin(w0.z * .7) * 1.3) * sin(w0.z * .8 + 1.); vH = min(uCapD * aCap.z * n_, aCap.y) * uSG; transformed.y += vH * aCap.x; vW = (mw * vec4(transformed, 1.)).xyz; vSn = mat3(mw) * normal; }`, vEnd = life ? LIFE_KILL : '';
  return depthOnly ? patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), { vPars, vMain, vEnd }, u, 'snow-cap-d' + life) : patch(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide }), { vPars, vMain, vEnd, ...CAPF }, u, 'snow-cap' + life);
}
// snow on parked cars: iSnow = meters of it. position.y is the metal, aCap.x says how much of the snow lifts this point
// part = how much of it is left: a moving car has lost most of its snow
const carMaterial = (part = 1) => patch(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide }), { vPars: 'attribute float aLift; uniform float uCapD, uSG;' + UP, vMain: `{ vH = uCapD * uSG * ${part.toFixed(2)}; transformed.y += vH * aLift; vW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; vSn = mat3(instanceMatrix) * normal; }`, ...CAPF }, u, 'snow-car' + part);
// snow on a bridge deck: aS = depth, packed, dirt
const deckMaterial = () => patch(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), { vPars: 'attribute vec3 aS; varying vec3 vS3; uniform float uSG;' + UP, vMain: '{ vS3 = aS; transformed.y -= aS.x * (1. - uSG); vH = aS.x * uSG; vW = transformed; vSn = normal; }', ...CAPF, fPars: CAPF.fPars + 'varying vec3 vS3;', fColor: CAPF.fColor.replace('vH < .008', 'vH < .012 + .02 * texture2D(uNoise, vW.xz / 1.27).b').replace('if (uConf', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.70, .735, .79), vS3.y * .55); diffuseColor.rgb = mix(diffuseColor.rgb, uSDirt, clamp(vS3.z * (.5 + .9 * n2) * (.75 + .5 * n3), 0., 1.)); if (uConf') }, u, 'snow-deck');

// A loaf of snow shaped by whatever is under it: the tops of a model, on a small grid
function loaf(root, L, W) {
  const nx = 22, nz = 10, H = new Float32Array(nx * nz).fill(0), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(); root.updateMatrixWorld(true);
  root.traverse((o) => { if (!o.isMesh || !o.visible) return; const g = o.geometry, p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count; for (let t = 0; t < n; t += 3) { const [a, b, c] = ix ? [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)] : [t, t + 1, t + 2]; A.fromBufferAttribute(p, a).applyMatrix4(o.matrixWorld); B.fromBufferAttribute(p, b).applyMatrix4(o.matrixWorld); C.fromBufferAttribute(p, c).applyMatrix4(o.matrixWorld);
    const gx = (x) => (x / L + 0.5) * (nx - 1), gz = (z) => (z / W + 0.5) * (nz - 1), x0 = max(0, Math.ceil(min(gx(A.x), gx(B.x), gx(C.x)))), x1 = min(nx - 1, floor(max(gx(A.x), gx(B.x), gx(C.x)))), z0 = max(0, Math.ceil(min(gz(A.z), gz(B.z), gz(C.z)))), z1 = min(nz - 1, floor(max(gz(A.z), gz(B.z), gz(C.z)))), D = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z); if (abs(D) < 1e-9) continue;
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const x = (i / (nx - 1) - 0.5) * L, z = (j / (nz - 1) - 0.5) * W, s = ((B.z - C.z) * (x - C.x) + (C.x - B.x) * (z - C.z)) / D, q = ((C.z - A.z) * (x - C.x) + (A.x - C.x) * (z - C.z)) / D, r = 1 - s - q; if (s < -0.02 || q < -0.02 || r < -0.02) continue; H[j * nx + i] = max(H[j * nx + i], s * A.y + q * B.y + r * C.y); } } });
  const at = (i, j) => H[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)], ok = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && at(i, j) > 0.45, P = [], LF = [], I = [], id = new Int32Array(nx * nz).fill(-1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (ok(i, j)) { let s = 0, n = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (ok(i + a, j + b)) { s += at(i + a, j + b); n++; } const edge = n < 9; id[j * nx + i] = P.length / 3; P.push((i / (nx - 1) - 0.5) * L * 0.98, max(at(i, j) + 0.01, s / n), (j / (nz - 1) - 0.5) * W * 0.97); LF.push(edge ? 0.62 : 1); }
  const nTop = P.length / 3, side = new Map(), foot = (k) => { if (!side.has(k)) { side.set(k, P.length / 3); P.push(P[k * 3], P[k * 3 + 1] - 0.05, P[k * 3 + 2]); LF.push(0); } return side.get(k); }, E = new Map();
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = id[j * nx + i], b = id[j * nx + i + 1], c = id[(j + 1) * nx + i], d = id[(j + 1) * nx + i + 1]; for (const t of [[a, c, b], [b, c, d]]) if (t.every((k) => k >= 0)) { I.push(...t); for (let k = 0; k < 3; k++) { const x = t[k], y = t[(k + 1) % 3], r = y + '_' + x; if (E.has(r)) E.delete(r); else E.set(x + '_' + y, [x, y]); } } }
  for (const [a, b] of E.values()) { const c = foot(a), d = foot(b); I.push(a, c, b, b, c, d); } if (!nTop || !I.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLift', new THREE.Float32BufferAttribute(LF, 1)); g.setIndex(I); { const q = g.attributes.position; for (let k = 0; k < q.count; k++) q.setY(k, q.getY(k) + LF[k] * 0.4); g.computeVertexNormals(); for (let k = 0; k < q.count; k++) q.setY(k, q.getY(k) - LF[k] * 0.4); } return g;
}

// Bare twigs for the leafless trees, with a line of snow along each
function twigTexture() {
  const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const c = cv.getContext('2d'), r = seeded(21), L = [];
  const grow = (x, y, a, l, w, d) => { const q = 5; for (let i = 0; i < q; i++) { const X = x + sin(a) * l / q, Y = y - cos(a) * l / q; L.push([x, y, X, Y, w * (1 - i / q * 0.4)]); x = X; y = Y; a += (r() - 0.5) * 0.2; if (d && i > 0) grow(x, y, a + (i & 1 ? 1 : -1) * (0.45 + r() * 0.5), l * (0.42 + r() * 0.2), w * 0.62, d - 1); } };
  grow(n * 0.5, n * 0.99, 0, n * 0.9, 3.8, 3); c.lineCap = 'round'; for (const [a, b, d, e, w] of L) { c.strokeStyle = '#64564a'; c.lineWidth = max(1.15, w); c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); } for (const [a, b, d, e, w] of L) if (abs(d - a) > abs(e - b) * 0.35) { c.strokeStyle = '#dfe5ee'; c.lineWidth = max(0.7, w * 0.4); c.beginPath(); c.moveTo(a, b - w * 0.4); c.lineTo(d, e - w * 0.4); c.stroke(); }
  const d = c.getImageData(0, 0, n, n); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 130) { d.data[i] = 104; d.data[i + 1] = 92; d.data[i + 2] = 82; } const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), n, n, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function twigs(kind, detail) { // 10 m tree, same crown as js/trees.js
  const r = seeded(9 + kind), P = [], nn = [], T = [], I = [], V = (x, y, z) => new THREE.Vector3(x, y, z), n = detail ? 110 : 46, mid = V(0, kind === 1 ? 4.2 : 3.4, 0);
  for (let i = 0; i < n; i++) { const a = i * 2.39996, y = 1 - (i + 0.5) / n * 1.45, q = Math.sqrt(max(0, 1 - y * y)), k = 0.5 + 0.42 * r(), S = kind === 1 ? V(3.7, 3.6, 3.7) : V(3.2, 4.0, 3.2), e = V(cos(a) * q, y * 0.9 + 0.1, sin(a) * q).multiplyScalar(k).multiply(S).add(V(0, kind === 1 ? 6.0 : 5.4, 0)), d = e.clone().sub(mid).normalize().add(V((r() - 0.5) * 0.5, 0.25 + r() * 0.3, (r() - 0.5) * 0.5)).normalize(), s = detail ? 1.5 + r() * 0.8 : 2.1 + r() * 0.8, t = d.clone().cross(V(r() - 0.5, r() - 0.5, r() - 0.5)).normalize(), b0 = e.clone().addScaledVector(d, -s * 0.35), v = P.length / 3; for (const [w, h] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { const p = b0.clone().addScaledVector(t, w * s).addScaledVector(d, h * s); P.push(p.x, p.y, p.z); nn.push(0, 1, 0); T.push(w + 0.5, 1 - h); } I.push(v, v + 1, v + 2, v, v + 2, v + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); return g;
}

class Snow {
  constructor(G) {
    this.G = G; this.W = G.world; this.low = G.quality === 'low'; this.gen = 0; this.on = false; this.weather = 'after'; this.grow = 0; this.goal = 0; this.stamps = new Map(); this.busy = [0, 0]; this.caps = new Map(); this.capQ = []; this.capBusy = 0; this.capId = 1; this.stats = { tiles: 0, ms: 0, fillMs: 0 }; this.pathsOf = new Map(); this.nStand = 0;
    this.lv = CELL.map((c, k) => { const data = new Float32Array(N * N * 4), mk = () => { const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; }, tex = mk(), src = mk(); tex.needsUpdate = true; u['uS' + k].value = tex; return { c, k, data, tex, src, span: TN * c, slots: Array.from({ length: NT * NT }, () => ({ i: 1e9, j: 1e9, ok: false, gen: -1, ask: -1, dirty: false })), r: 0 }; });
    this.workers = [0, 1].map((n) => { const w = new Worker(new URL('./snow-worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => this.answer(n, e.data); w.onerror = (e) => console.error('snow worker failed: ' + (e.message || 'could not start')); return w; });
  }
  start() { // first snow: build what is only needed in winter
    if (this.mesh) return; const { G, W } = this, T = W.terrain, R = W.roads;
    const rd = R.map((r, i) => ({ i, p: r.p, s: r.s, len: r.s[r.s.length - 1], w: r.w, ww: r.ww, k: r.k, b: r.b ? 1 : 0, rank: r.rank, we: r.we, from: r.life[0], to: r.life[1] })); for (const w of this.workers) w.postMessage({ op: 'init', roads: rd, terrain: { x0: T.x0, z0: T.z0, cell: T.cell, w: T.w, h: T.h, waterY: W.waterY, H: null } });
    const P = [], E = [], I = [], n = PN + 3; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { P.push(clamp(i - 1, 0, PN) / PN, 0, clamp(j - 1, 0, PN) / PN); E.push(i === 0 || j === 0 || i === n - 1 || j === n - 1 ? 1 : 0); } for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(E, 1)); g.setIndex(I); this.pt = new THREE.InstancedBufferAttribute(new Float32Array(900), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPatch', this.pt);
    const m = this.mesh = new THREE.Mesh(g, snowMaterial(false)); m.name = 'snow'; m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = -5; if (!this.low) { m.castShadow = true; m.customDepthMaterial = snowMaterial(true); const wide = G.sky.wide; let c = 0; m.onBeforeShadow = (r, o, k, sc) => { c = g.instanceCount; g.instanceCount = wide && sc === wide.shadow.camera ? 0 : min(c, this.nearN || 0); }; m.onAfterShadow = () => { g.instanceCount = c; }; }
    this.split = this.low ? 2.2 : G.quality === 'medium' ? 2.8 : 3.5; this.small = this.low ? 16 : 8; for (const q of [m.material, m.customDepthMaterial]) if (q) q.userData.u.uSplit.value = this.split;
    this.group = new THREE.Group(); this.group.name = 'snow things'; this.group.add(m); G.scene.add(this.group); (G.mirrorHide || (G.mirrorHide = [])).push(this.group);
    this.capMat = [false, true].map((l) => capMaterial(l)); this.capDepth = [false, true].map((l) => capMaterial(l, true)); this.carMat = carMaterial(); this.goMat = carMaterial(0.3); this.deckMat = deckMaterial(); this.bridges = new Map(); this.cars = new Map(); this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.box = new THREE.Box3(); this.flakes(); this.trees();
  }
  trees() { // js/trees.js shows set.t instead of the leaves when its season is 'bare'
    const T = this.W.trees; if (!T || !T.sets) return; const mat = new THREE.MeshStandardMaterial({ map: twigTexture(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1 }); patch(mat, { fPars: GLSL_NOISE, fColor: 'float lod_ = max(0., log2(max(length(fwidth(vMapUv)), 1e-6) * 256.)); diffuseColor.a = min(1., diffuseColor.a * (1. + lod_ * .24));', fNormal: 'normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);', fSpec: 'material.specularColor = vec3(.01);', fAO: 'reflectedLight.directDiffuse *= .8;' }, {}, 'twigs');
    for (const s of T.sets) if (s.k < 2) { const m = new THREE.InstancedMesh(twigs(s.k, s.lod === 0), mat, 1); m.instanceMatrix = s.w.instanceMatrix; m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = s.lod === 0 && !this.low; if (m.castShadow) m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.4, side: THREE.DoubleSide }); m.receiveShadow = false; m.name = 'twigs'; T.group.add(m); s.t = m; }
  }
  flakes() {
    const n = { low: 5000, medium: 14000, high: 30000 }[this.G.quality] || 7000, g = new THREE.BufferGeometry(), r = seeded(3), p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { p[i * 3] = r(); p[i * 3 + 1] = r(); p[i * 3 + 2] = r(); s[i] = r(); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(s, 1));
    this.fu = { uOff: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uPx: { value: 900 }, uA: { value: 0 }, uT: U.uTime, uCol: { value: new THREE.Color(1, 1, 1) } }; this.nFlake = n;
    const m = this.flake = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.fu, vertexShader: `attribute float aR; uniform vec3 uOff, uC; uniform float uPx, uT; varying float vA; varying vec2 vD; void main(){ vec3 B = vec3(22., 13., 22.); vec3 k = 1. + vec3(.35, .5, .35) * (aR - .5); vec3 q = position * B + uOff * k + vec3(sin(uT * 1.3 + aR * 40.), 0., cos(uT * 1.1 + aR * 60.)) * .25; q = mod(q - uC + B * .5, B) - B * .5; vec4 v = viewMatrix * vec4(uC + q, 1.); float d = -v.z; gl_Position = projectionMatrix * v; float s = uPx * (.014 + .016 * aR) / max(d, .3); vec4 e = projectionMatrix * viewMatrix * vec4(uC + q + vec3(-.62, -.19, .59) * .1, 1.); vec2 w = e.xy / e.w - gl_Position.xy / gl_Position.w; w.x *= projectionMatrix[1][1] / projectionMatrix[0][0]; float l = length(w); vD = l > 1e-5 ? w / l * vec2(1., -1.) : vec2(1., 0.); gl_PointSize = clamp(s * 2.4, 4., 40.); vA = min(1., s * 2.4 / 4.) * smoothstep(.6, 2., d) * smoothstep(11., 8., length(q)); }`,
      fragmentShader: 'uniform float uA; uniform vec3 uCol; varying float vA; varying vec2 vD; void main(){ vec2 c = gl_PointCoord - .5; float r = length(vec2(dot(c, vD), dot(c, vec2(-vD.y, vD.x)) * 2.6)) * 2.; /* drawn out along the wind, as the eye sees it */ float a = smoothstep(1., .25, r) * vA * uA; if (a < .01) discard; gl_FragColor = vec4(uCol, a * .85);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.visible = false; m.renderOrder = 5; m.name = 'falling snow'; this.group.add(m);
  }

  // ---------------------------------------------------------------- choosing
  async set(id) {
    const G = this.G; if (!this.storms) this.storms = ((await fetch(this.W.base + 'snow.json').then((r) => r.json()).catch(() => null)) || {}).storms || [];
    const s = id ? this.storms.find((q) => q.id === id) : null; if (id && !s) { console.warn('No such snow record: ' + id); return G.snow; }
    if (!s) { if (!this.on) { G.snow = null; return null; } G.snow = null; this.goal = 0; this.fire(); await new Promise((ok) => { this.done = ok; }); return null; }
    const d = depthOf(s); this.storm = s; G.snow = { id: s.id, title: s.title, kind: s.kind, inches: s.inches ?? s.depth, depth: d.depth, depthM: d.depth * INCH, estimated: d.estimated, basis: d.basis, c: s.c, weather: this.weather };
    this.start(); const first = !this.on; if (first) { this.on = true; this.enter(); } this.goal = 1; this.state(first); this.light(); this.fire(); await this.settled(); return G.snow;
  }
  fire() { for (const f of this.G.hooks.snow) this.G.safe('snow hook', () => f(this.G.snow)); }
  settled() { return new Promise((ok) => { const a = performance.now(), f = () => (!this.on || (this.grow > 0.999 && this.lv.every((l) => l.full)) || performance.now() - a > 9000 ? ok() : setTimeout(f, 30)); f(); }); }
  setWeather(w) { if (w !== 'storm' && w !== 'after') return this.weather; const ch = w !== this.weather; this.weather = w; if (this.G.snow) this.G.snow.weather = w; if (ch && this.on) { this.state(false); this.light(); this.fire(); } return w; }
  enter() { // everything here is undone in leave()
    const { G, W } = this; W.snowAt = (x, z, road) => this.hold(x, z, road); this.group.visible = true; if (W.trees) { W.trees.season = 'bare'; W.trees.last.x = 1e9; } if (W.grass) { this.tufts = W.grass.mesh.geometry.instanceCount; W.grass.mesh.geometry.instanceCount = 0; }
    this.iceU = W.water.un.uSnowW; W.water.un.uSnowW = { value: 0 }; if (this.weather === 'after' && !new URLSearchParams(location.search).has('tod')) { this.tod = [G.tod, 9.1]; } }
  leave() {
    const { G, W } = this; this.on = false; W.snowAt = null; this.group.visible = false; U.uSnow.value = 0; U.uSnowDepth.value = 0; u.uSG.value = 0; if (W.trees) { W.trees.season = 'leaf'; W.trees.last.x = 1e9; } if (W.grass) W.grass.mesh.geometry.instanceCount = this.tufts; W.water.un.uSnowW = this.iceU; if (G.river && G.river.iced) G.river.iced = false;
    for (const c of this.caps.values()) this.dropCap(c); this.caps.clear(); this.capQ.length = 0; for (const c of this.cars.values()) c.mesh.visible = false; if (this.tops) this.tops.visible = false; for (const b of this.bridges.values()) this.dropBridge(b); this.bridges.clear(); this.stamps.clear(); G.sky.winter = null; if (this.tod && abs(G.tod - this.tod[1]) < 1e-6) G.tod = this.tod[0]; this.tod = null; this.lightOff(); for (const l of this.lv) { l.full = false; l.r = 0; for (const s of l.slots) { s.ok = false; s.gen = -1; s.ask = -1; s.i = 1e9; } } if (this.done) { this.done(); this.done = null; }
  }
  // ---------------------------------------------------------------- light
  light() {
    const { G } = this, s = this.storm, day = dayOf(s.dates), snowing = this.weather === 'storm'; if (this.tod && G.tod === this.tod[0]) G.tod = this.tod[1];
    G.sky.winter = { dec: -23.44 * cos(2 * PI * (day + 10) / 365), noon: 11.95,
      mood: (m) => (snowing ? { ...m, cloud: 1, fog: 0.0105, tint: 0xd3d8dd, zenith: 0x9aa3ac } : { ...m, cloud: 0.1, fog: m.fog * 0.75, tint: 0xc3d6e8 }),
      light: (sky, q) => { if (!snowing) { sky.sun.intensity *= 0.9; q.uZen.value.multiply(new THREE.Color(0.92, 0.97, 1.03)); return; } const lum = q.uHor.value.r * 0.3 + q.uHor.value.g * 0.5 + q.uHor.value.b * 0.2, gray = new THREE.Color(0.93, 0.98, 1.05).multiplyScalar(lum * 0.95); q.uZen.value.lerp(gray, 0.92); q.uHor.value.lerp(gray, 0.92); q.uGlow.value.multiplyScalar(0.05); q.uDisk.value.setRGB(0, 0, 0); q.uCloudLit.value.copy(gray); q.uCloudShade.value.copy(gray).multiplyScalar(0.93); sky.sun.intensity *= 0.05; sky.wide.color.copy(gray); } };
    G.sky.set(G.tod, G.year); G.sky.touch(); for (const f of G.hooks.time) G.safe('time hook', () => f(G.tod)); u.uGleam.value = snowing ? 0 : 1; u.uBlow.value = snowing ? 1 : 0; const old = G.year < 1940; u.uSDirt.value.setRGB(...(old ? [0.27, 0.20, 0.13] : [0.25, 0.245, 0.24]));
    if (!G.wind) return; const w = G.wind; if (snowing) { if (!this.wind0) this.wind0 = { base: w.base, speed: w.speed, set_: w.set_ }; w.set(PI * 0.26, 14); } else this.calm();
  }
  calm() { const w = this.G.wind; if (this.wind0 && w) { Object.assign(w, this.wind0); w.winter = undefined; } this.wind0 = null; }
  lightOff() { this.calm(); const G = this.G; this.flake.visible = false; G.sky.set(G.tod, G.year); G.sky.touch(); for (const f of G.hooks.time) G.safe('time hook', () => f(G.tod)); }

  // ---------------------------------------------------------------- the field
  rails() { // roads a streetcar ran along this year
    const y = this.G.year, set = []; if (y < 1889 || y > 1939) return set; const near = []; for (const l of this.transit || []) if ((l.mode === 'streetcar') && FROM(l.from) <= y && y < TO(l.to)) near.push(l.p); if (!near.length) return set;
    const cell = new Set(), k = (x, z) => floor(x / 12) * 100003 + floor(z / 12); for (const p of near) for (let i = 0; i + 3 < p.length; i += 2) { const L = hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), n = Math.ceil(L / 6) || 1; for (let t = 0; t <= n; t++) cell.add(k(p[i] + (p[i + 2] - p[i]) * t / n, p[i + 1] + (p[i + 3] - p[i + 1]) * t / n)); }
    this.W.roads.forEach((r, i) => { if (r.rank < 2 || r.b) return; const p = r.p, n = p.length / 3; let hit = 0, c = 0; for (let q = 0; q + 1 < n; q++) { const x = (p[q * 3] + p[q * 3 + 3]) / 2, z = (p[q * 3 + 2] + p[q * 3 + 5]) / 2; c++; let on = false; for (let a = -1; a < 2 && !on; a++) for (let b = -1; b < 2; b++) if (cell.has(k(x + a * 8, z + b * 8))) { on = true; break; } if (on) hit++; } if (c && hit / c > 0.7) set.push(i); }); return set;
  }
  async state(first) {
    const { G, W } = this, s = this.storm, H = W.terrain.H; this.depth = G.snow.depthM; const gen = ++this.gen, iced = freezes(s) && this.depth > 0.25; if (!this.transit && !this.asked) { this.asked = true; fetch(W.base + 'transit.json').then((r) => r.json()).then((d) => { this.transit = d.lines || []; if (this.on && G.year >= 1889 && G.year < 1940) this.state(false); }).catch(() => {}); }
    this.iced = iced; W.water.un.uSnowW.value = iced ? 1 : 0; if (G.river) { if (G.river.iced !== iced) G.river.iced = iced; const c = G.river.channel; this.chan = iced && c && c.points && c.points.length > 1 ? c : null; } else this.chan = null;
    const st = { gen, year: G.year, depth: this.depth, storm: this.weather === 'storm', iced, car: this.rails() }, ground = G.year + ':' + W.lastWater?.from; for (const w of this.workers) w.postMessage({ op: 'state', st, H: ground !== this.sentH ? H : null }); this.sentH = ground;
    u.uSD.value = this.depth; u.uCapD.value = this.depth * 0.68 * (this.weather === 'storm' ? 0.85 : 1); U.uSnowDepth.value = this.depth; this.pathsOf.clear(); this.seen = null; this.t0 = performance.now(); this.timing = true; if (first) this.stamps.clear(); this.places = null; this.busy = [0, 0]; for (const b of this.bridges.values()) b.old = true;
  }
  // paths from the steps of each house to the sidewalk
  ways(id) {
    let l = this.pathsOf.get(id); if (l) return l; l = []; const y = this.G.year, W = this.W, S = id === 'extra' ? W.extraStand : W.stands.get(id) || []; for (const s of S) { if (y < s[12] || y >= s[13] || abs(s[8] - s[10]) < 0.08) continue; const lo = s[10] < s[8] ? 4 : 0, hi = 4 - lo, x = (s[lo] + s[lo + 2]) / 2, z = (s[lo + 1] + s[lo + 3]) / 2, tx = (s[hi] + s[hi + 2]) / 2, tz = (s[hi + 1] + s[hi + 3]) / 2, r = this.road(x, z); if (!r) continue; const dx = r.x - x, dz = r.z - z, L = hypot(dx, dz), stop = r.hw + (r.ww ? r.ww * 0.5 : -0.4); if (L < stop) continue; const k = (L - stop) / L, h = abs(sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1; const w = h > 0.8 ? 0.3 : 0.42, d = h > 0.8 ? 0.3 : 0; l.push(tx, tz, x, z, 0.5, 0.02, x, z, x + dx * k, z + dz * k, w, d); } this.pathsOf.set(id, l); return l;
  }
  road(x, z) { const R = this.W.roadsys, y = this.G.year, seen = new Set(); let b = null, bd = 30; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) { const l = R.grid.get((floor(x / 30) + a) * 100003 + floor(z / 30) + c); if (!l) continue; for (let m = 0; m < l.length; m += 2) { const key = l[m] * 4096 + l[m + 1]; if (seen.has(key)) continue; seen.add(key); const r = R.roads[l[m]]; if (r.rank < 2 || r.rank > 5 || r.b || y < r.life[0] || y >= r.life[1]) continue; const p = r.p, i = l[m + 1] * 3, dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], t = clamp(((x - p[i]) * dx + (z - p[i + 2]) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), qx = p[i] + dx * t, qz = p[i + 2] + dz * t, d = hypot(x - qx, z - qz); if (d < bd) { bd = d; b = { x: qx, z: qz, hw: r.w / 2, ww: r.ww }; } } } return b; }
  ask(l, s, n) {
    const { W, G } = this, L = l.span, x0 = s.i * L, z0 = s.j * L, x1 = x0 + L, z1 = z0 + L, m = { op: 'tile', gen: this.gen, key: s.k, lv: l.k, i: s.i, j: s.j, cell: l.c, n: TN, sub: l.k === 0 || this.low ? 1 : 2 }, y = G.year;
    if (l.k < 2) {
      const seen = new Set(), A = m.walls = []; for (let a = floor((x0 - 5) / 32); a <= floor((x1 + 5) / 32); a++) for (let b = floor((z0 - 5) / 32); b <= floor((z1 + 5) / 32); b++) { const c = W.grid.get(a * 100003 + b); if (c) for (const o of c) { if (seen.has(o) || y < o.from || y >= o.to) continue; seen.add(o); if (o.bb[2] < x0 - 5 || o.bb[0] > x1 + 5 || o.bb[3] < z0 - 5 || o.bb[1] > z1 + 5) continue; A.push({ q: Array.from(o.q), bb: o.bb, low: o.k === 'wall' || hypot(o.bb[2] - o.bb[0], o.bb[3] - o.bb[1]) < 2 }); } }
      const P = m.paths = [], D = m.decks = [], cs = W.buildings.size || 250, add = (id, S) => { const w = this.ways(id); for (let i = 0; i < w.length; i += 6) if (max(w[i], w[i + 2]) > x0 - 1.5 && min(w[i], w[i + 2]) < x1 + 1.5 && max(w[i + 1], w[i + 3]) > z0 - 1.5 && min(w[i + 1], w[i + 3]) < z1 + 1.5) for (let k = 0; k < 6; k++) P.push(w[i + k]); if (S) for (const q of S) if (y >= q[12] && y < q[13] && q[0] > x0 - 12 && q[0] < x1 + 12 && q[1] > z0 - 12 && q[1] < z1 + 12) D.push(q); };
      for (let a = floor((x0 - 30) / cs); a <= floor((x1 + 30) / cs); a++) for (let b = floor((z0 - 30) / cs); b <= floor((z1 + 30) / cs); b++) if (W.stands.has(a + '_' + b)) add(a + '_' + b, W.stands.get(a + '_' + b)); if (W.extraStand.length) add('extra', W.extraStand);
    }
    if (W.pondRings && W.pondRings.length) m.ponds = W.pondRings.filter((p) => p.bb[2] > x0 && p.bb[0] < x1 && p.bb[3] > z0 && p.bb[1] < z1).map((p) => ({ ring: p.ring, y: p.y }));
    if (this.chan) { const c = this.chan.points, C = []; for (let i = 0; i + 1 < c.length; i++) { const a = c[i], b = c[i + 1], g = 30; if (max(a[0], b[0]) > x0 - g && min(a[0], b[0]) < x1 + g && max(a[1], b[1]) > z0 - g && min(a[1], b[1]) < z1 + g) C.push(a[0], a[1], b[0], b[1]); } if (C.length) { m.chan = C; m.chanW = this.chan.halfWidth; } }
    if (G.groundPatches.length) { const f = (x, z) => { for (const p of G.groundPatches) { const h = G.safe('groundPatch', () => p(x, z, y), null); if (h != null && isFinite(h)) return h; } return NaN; }; let any = false; for (let a = 0; a <= 4 && !any; a++) for (let b = 0; b <= 4; b++) if (!isNaN(f(x0 + L * a / 4, z0 + L * b / 4))) { any = true; break; } if (any) { m.patch = new Float32Array(TN * TN); for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) m.patch[j * TN + i] = f(x0 + (i + 0.5) * l.c, z0 + (j + 0.5) * l.c); } }
    s.ask = this.gen; s.dirty = false; this.busy[n]++; this.workers[n].postMessage(m);
  }
  answer(n, m) {
    if (m.op === 'cap') { if (typeof m.id === 'string') { this.gotTop(m); return; } this.capBusy--; this.gotCap(m); return; } if (m.op === 'bridge') { this.gotBridge(m); return; } this.busy[n] = max(0, this.busy[n] - 1); if (!m.d || m.gen !== this.gen || !this.on) return; const l = this.lv[m.lv], s = l.slots[m.key]; if (s.i !== m.i || s.j !== m.j) return;
    const tx = mod(m.i, NT) * TN, ty = mod(m.j, NT) * TN; for (let r = 0; r < TN; r++) l.data.set(m.d.subarray(r * TN * 4, (r + 1) * TN * 4), ((ty + r) * N + tx) * 4); s.ok = true; s.gen = m.gen; this.stats.tiles++; if (l.k === 0) { const q = this.stamps.get(m.i + ',' + m.j); if (q) for (let i = 0; i < q.length; i += 2) this.press(q[i], q[i + 1], false); } this.upload(l, tx, ty, TN, TN);
  }
  upload(l, x, y, w, h) { const b = this._b || (this._b = new THREE.Box2()), v = this._v || (this._v = new THREE.Vector2()); b.min.set(x, y); b.max.set(x + w, y + h); v.set(x, y); this.G.renderer.copyTextureToTexture(l.src, l.tex, b, v); }
  tiles(cx, cz) { // ask for what is missing, nearest first, and measure how far each grid is good
    let want = null; for (let k = 2; k >= 0; k--) { const l = this.lv[k], L = l.span, R = L * (NT / 2 - 1), i0 = floor((cx - R) / L), i1 = floor((cx + R) / L), j0 = floor((cz - R) / L), j1 = floor((cz + R) / L); let good = R, best = null, bd = 1e9, full = true; if (k === 0 && this.high > 45) { l.r = 0; l.full = true; continue; }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const n = mod(j, NT) * NT + mod(i, NT), s = l.slots[n]; if (s.i !== i || s.j !== j) { s.i = i; s.j = j; s.ok = false; s.gen = -1; s.ask = -1; } s.k = n; const d = max(i * L - cx, cx - (i + 1) * L, j * L - cz, cz - (j + 1) * L, 0); if (!s.ok) { good = min(good, d); full = false; } else if (s.gen !== this.gen) full = false; if ((s.gen !== this.gen || s.dirty) && (s.ask !== this.gen || s.dirty) && d < bd) { bd = d; best = s; } }
      l.r = good < l.r ? good : min(good, l.r + max(L * 0.12, good * 0.12)); l.full = full; if (best) { const pr = bd / R + (k === 2 ? -0.5 : 0); if (!want || pr < want.pr) want = { l, s: best, pr }; } } return want;
  }
  watch() { // walls, steps and hedges stream in: redo the snow around them
    const W = this.W, now = new Set([...W.colliders.keys()].filter((k) => k[0] === 'f').concat([...W.stands.keys()].map((k) => 's' + k))), old = this.seen; this.seen = now; if (W.extraStand.length + W.extra.length !== this.nStand) { this.nStand = W.extraStand.length + W.extra.length; this.pathsOf.delete('extra'); if (old) for (const l of this.lv) if (l.k < 2) for (const s of l.slots) s.dirty = s.ok; }
    if (!old) return; for (const k of now) if (!old.has(k)) { const f = k[0] === 'f', c = f ? 500 : W.buildings.size || 250, [a, b] = k.slice(1).split('_').map(Number); if (!f) this.pathsOf.delete(k.slice(1)); for (const l of this.lv) if (l.k < 2) for (const s of l.slots) if (s.ok && s.i * l.span < (a + 1) * c + 5 && (s.i + 1) * l.span > a * c - 5 && s.j * l.span < (b + 1) * c + 5 && (s.j + 1) * l.span > b * c - 5) s.dirty = true; }
  }

  // ---------------------------------------------------------------- questions
  read(x, z) { // [top, depth, packed, dirt] at a point, or null past the grids
    const o = this._o || (this._o = [0, 0, 0, 0]), d = max(abs(x - u.uSC.value.x), abs(z - u.uSC.value.y)); for (const l of this.lv) { if (d >= l.r * 0.9) continue; const fx = x / l.c - 0.5, fz = z / l.c - 0.5, i = floor(fx), j = floor(fz), a = fx - i, b = fz - j, D = l.data, i0 = mod(i, N), i1 = mod(i + 1, N), j0 = mod(j, N) * N, j1 = mod(j + 1, N) * N; for (let k = 0; k < 4; k++) o[k] = (D[(j0 + i0) * 4 + k] * (1 - a) + D[(j0 + i1) * 4 + k] * a) * (1 - b) + (D[(j1 + i0) * 4 + k] * (1 - a) + D[(j1 + i1) * 4 + k] * a) * b; return o; } return null;
  }
  parked(x, z) { const T = this.G.traffic; if (!T || !T.parked) return false; for (const p of T.parked) { const dx = x - p.x, dz = z - p.z; if (abs(dx) > 6 || abs(dz) > 6) continue; if (abs(dx * p.c - dz * p.sn) < p.L / 2 && abs(dx * p.sn + dz * p.c) < p.w / 2) return true; } return false; }
  hold(x, z, road) { // how much of the snow carries weight
    if (!this.on || !this.G.snow) return 0; const W = this.W, k = this.deckAt(x, z); if (k) return k[1] * (0.3 + 0.7 * ss(k[2], 0.1, 0.7)) * this.grow; if (!road && W.terrain.height(x, z) < W.waterY - 0.03) return 0; if (road && this.parked(x, z)) return 0.03; const r = this.read(x, z); if (!r) return road ? 0.04 : this.depth * 0.3; return r[1] * (0.3 + 0.7 * ss(r[2], 0.1, 0.7)) * this.grow;
  }
  depthAt(x, z) { if (!this.on || !this.G.snow) return 0; const r = this.deckAt(x, z) || this.read(x, z); return (r ? r[1] : this.depth * 0.8) * this.grow; }
  grip(x, z) { if (!this.on || !this.G.snow) return 1; const W = this.W; if (W.terrain.height(x, z) < W.waterY - 0.03) return 0.2; const r = this.read(x, z); if (!r) return 0.35; const d = r[1]; if (d < 0.02) return 0.62; return clamp(0.3 + 0.12 * (1 - r[2]) + 0.15 * r[3], 0.2, 0.62) * (d > 0.45 && r[2] < 0.4 ? 0.8 : 1); }
  // ---------------------------------------------------------------- bridges
  // The snow field follows the ground, so a deck above the ground gets its own strip
  decks() {
    const y = this.G.year, C = this.G.camera.position, R = this.W.roads; let n = 0; for (let i = 0; i < R.length; i++) { const r = R[i]; if (!r.b) continue; let b = this.bridges.get(i), p = r.p, live = r.rank >= 0 && y >= r.life[0] && y < r.life[1], d = 1e9; if (live) for (let k = 0; k < p.length; k += 3) d = min(d, hypot(p[k] - C.x, p[k + 2] - C.z)); if (!live || d > 900) { if (b) { this.dropBridge(b); this.bridges.delete(i); } continue; }
      if (b && !b.old && b.gen === this.gen) continue; if (n++ > 5) return; if (!b) this.bridges.set(i, b = { i }); b.gen = this.gen; b.old = false; this.workers[i & 1].postMessage({ op: 'bridge', i, gen: this.gen }); }
  }
  dropBridge(b) { if (b.mesh) { b.mesh.removeFromParent(); b.mesh.geometry.dispose(); b.mesh = null; } }
  gotBridge(m) {
    const b = this.bridges.get(m.i); if (!b || !this.on || m.gen !== this.gen) return; this.dropBridge(b); b.c = m.c; if (!m.c) return; const { d, ns, nu } = m.c, n = ns * nu, P = new Float32Array(n * 3), S = new Float32Array(n * 3), I = new Uint32Array((ns - 1) * (nu - 1) * 6), bb = b.bb = [1e9, 1e9, -1e9, -1e9]; let k = 0;
    for (let i = 0; i < n; i++) { const e = i * 6; P[i * 3] = d[e]; P[i * 3 + 1] = d[e + 2] + 0.012; P[i * 3 + 2] = d[e + 1]; S[i * 3] = d[e + 3]; S[i * 3 + 1] = d[e + 4]; S[i * 3 + 2] = d[e + 5]; bb[0] = min(bb[0], d[e]); bb[1] = min(bb[1], d[e + 1]); bb[2] = max(bb[2], d[e]); bb[3] = max(bb[3], d[e + 1]); }
    for (let a = 0; a < ns - 1; a++) for (let c = 0; c < nu - 1; c++) { const q = a * nu + c; I[k++] = q; I[k++] = q + 1; I[k++] = q + nu; I[k++] = q + 1; I[k++] = q + nu + 1; I[k++] = q + nu; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeVertexNormals(); { const q = g.attributes.normal; let s = 0; for (let i = 0; i < n; i++) s += q.getY(i); if (s < 0) for (let i = 0; i < q.array.length; i++) q.array[i] *= -1; } g.computeBoundingSphere();
    const o = b.mesh = new THREE.Mesh(g, this.deckMat); o.receiveShadow = true; o.matrixAutoUpdate = false; o.name = 'snow on a bridge'; this.group.add(o);
  }
  deckAt(x, z) { // [_, depth, packed] on a bridge deck, or null
    for (const b of this.bridges.values()) { if (!b.c || !b.mesh || x < b.bb[0] || z < b.bb[1] || x > b.bb[2] || z > b.bb[3]) continue; const { d, ns, nu } = b.c, c = (nu >> 1) * 6; let q = 0, qd = 1e9; for (let a = 0; a < ns; a++) { const e = a * nu * 6 + c, w = (d[e] - x) ** 2 + (d[e + 1] - z) ** 2; if (w < qd) { qd = w; q = a; } } let k = -1, kd = 0.3; for (let e = q * nu * 6, i = 0; i < nu; i++, e += 6) { const w = hypot(d[e] - x, d[e + 1] - z); if (w < kd + 0.35 && (k < 0 || w < kd)) { kd = w; k = e; } } if (k >= 0) return [0, d[k + 3], d[k + 4]]; } return null;
  }
  // ---------------------------------------------------------------- street furniture: one more batch, with the same places
  async furniture() {
    const F = this.G.furniture; if (this.low || !F || !F.items) return; if (!this.topQ) { const { FURN, geometryOf } = await (this.furn_ || (this.furn_ = import('./models/furniture.js'))); if (this.topQ) return; const L = this.topQ = new Map(); for (const n of Object.keys(FURN)) { const g = geometryOf(n, 0), a = g.attributes; if (!g.index) continue; L.set(n, null); } this.topN = L.size; let i = 0; for (const n of L.keys()) { const g = geometryOf(n, 0), a = g.attributes; this.workers[i++ & 1].postMessage({ op: 'cap', id: 'f:' + n, P: a.position.array, N: a.normal.array, norm: a.normal.normalized ? 1 / 127 : 1, I: g.index.array, L: null, C: null, thin: 0.018 }); } return; }
    if (!this.tops) return; const C = this.G.player.mode === 'heli' ? this.G.camera.position : this.G.player, L = F.items(), was = this.topAt || (this.topAt = { x: 1e9, z: 0 }); if (this.topL === L && this.topLen === L.length && hypot(C.x - was.x, C.z - was.z) < 5) return; this.topL = L; this.topLen = L.length; was.x = C.x; was.z = C.z;
    const T = this.tops, M = this._m || (this._m = new THREE.Matrix4()); let n = 0; for (const o of L) { const id = this.topId.get(o.n); if (id === undefined || n >= TOPS || hypot(o.x - C.x, o.z - C.z) > 90) continue; const s = o.sz || 1; M.set(o.dx, 0, -o.dz * s, o.x, 0, 1, (o.sh || 0) * s, o.y, o.dz, 0, o.dx * s, o.z, 0, 0, 0, 1); T.setGeometryIdAt(n, id); T.setMatrixAt(n, M); T.setVisibleAt(n, true); n++; } for (let i = n; i < (this.topUsed || 0); i++) T.setVisibleAt(i, false); this.topUsed = n; T.visible = n > 0;
  }
  gotTop(m) {
    this.topQ.set(m.id.slice(2), m.c || false); if (--this.topN > 0) return; let nv = 0, ni = 0; for (const c of this.topQ.values()) if (c) { nv += c.P.length / 3; ni += c.I.length; } if (!nv) return; const T = new THREE.BatchedMesh(TOPS, nv, ni, this.capMat[0]); this.topId = new Map(); let any = 0;
    for (const [n, c] of this.topQ) if (c) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(c.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(c.N, 4, true)); g.setAttribute('aCap', new THREE.BufferAttribute(c.C, 3)); g.setIndex(new THREE.BufferAttribute(c.I, 1)); this.topId.set(n, any = T.addGeometry(g)); } for (let i = 0; i < TOPS; i++) { T.addInstance(any); T.setVisibleAt(i, false); }
    T.sortObjects = false; T.frustumCulled = false; T.receiveShadow = true; T.castShadow = false; T.name = 'snow on furniture'; T.raycast = () => {}; this.group.add(T); this.tops = T; this.topL = null;
  }
  // footprints: the player leaves a trench in loose snow
  step() { const P = this.G.player, x = P.x, z = P.z; if (P.mode !== 'walk' || !this.on) return; const L = this.last || (this.last = { x: 1e9, z: 0 }); if (hypot(x - L.x, z - L.z) < 0.28) return; L.x = x; L.z = z; const s = this.lv[0].span, k = floor(x / s) + ',' + floor(z / s); let q = this.stamps.get(k); if (!q) { if (this.stamps.size > 400) this.stamps.delete(this.stamps.keys().next().value); this.stamps.set(k, q = []); } if (q.length < 1200) q.push(x, z); this.press(x, z, true); }
  press(x, z, up) { const l = this.lv[0], c = l.c, R = 0.3, i0 = Math.ceil((x - R) / c - 0.5), i1 = floor((x + R) / c - 0.5), j0 = Math.ceil((z - R) / c - 0.5), j1 = floor((z + R) / c - 0.5); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const s = l.slots[mod(floor(j / TN), NT) * NT + mod(floor(i / TN), NT)]; if (s.i !== floor(i / TN) || s.j !== floor(j / TN)) continue; const q = (mod(j, N) * N + mod(i, N)) * 4, D = l.data, d = hypot((i + 0.5) * c - x, (j + 0.5) * c - z), k = 1 - ss(d, 0.12, R); if (k <= 0 || D[q + 1] < 0.06 || D[q + 2] > 0.7) continue; const to = D[q + 1] * (0.3 + 0.7 * ss(D[q + 2], 0.1, 0.7)), h = D[q + 1] + (to - D[q + 1]) * k; D[q] += h - D[q + 1]; D[q + 1] = h; D[q + 2] = max(D[q + 2], 0.72 * k); if (up) this.upload(l, mod(i, N), mod(j, N), 1, 1); } }

  // ---------------------------------------------------------------- snow on things
  wantCap(mesh, life) { const old = this.caps.get(mesh), ver = !life && mesh.geometry.index ? mesh.geometry.index.version : 0; if (old && (old.ver === ver || life)) return; if (old) { this.dropCap(old); const i = this.capQ.indexOf(old); if (i >= 0) this.capQ.splice(i, 1); } /* a place rewrites its index list for each year */ const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal; if (!p || !n || !g.index || p.isInterleavedBufferAttribute || n.isInterleavedBufferAttribute || p.count > 400000) { this.caps.set(mesh, { mesh, ver, none: true }); return; } const c = { mesh, life, ver, id: this.capId++, geo: g }; this.caps.set(mesh, c); this.capQ.push(c); }
  sendCap() { if (this.capBusy > 1 || !this.capQ.length) return; const C = this.G.camera.position; let b = 0, bd = 1e9; this.capQ.forEach((c, i) => { const s = c.geo.boundingSphere || (c.geo.computeBoundingSphere(), c.geo.boundingSphere), d = hypot(s.center.x - C.x, s.center.z - C.z) - s.radius; if (d < bd) { bd = d; b = i; } }); const c = this.capQ.splice(b, 1)[0], a = c.geo.attributes, n = a.normal; if (!this.caps.has(c.mesh) || !a.position.array.length) return; this.capBusy++; this.workers[c.id & 1].postMessage({ op: 'cap', id: c.id, P: a.position.array, N: n.array, norm: n.normalized ? 1 / 127 : 1, I: c.geo.drawRange.count < c.geo.index.count ? c.geo.index.array.slice(0, c.geo.drawRange.count) : c.geo.index.array, L: c.life ? a.aLife.array : null, C: c.life ? a.aCode.array : a.aP ? kitCodes(a) : null, skip: a.aP ? KIT_FLAT : null }); }
  gotCap(m) {
    const c = [...this.caps.values()].find((q) => q.id === m.id); if (!c || !m.c || !this.on) return; const g = new THREE.BufferGeometry(), k = m.c; g.setAttribute('position', new THREE.BufferAttribute(k.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(k.N, 4, true)); g.setAttribute('aCap', new THREE.BufferAttribute(k.C, 3)); if (k.L) g.setAttribute('aLife', new THREE.BufferAttribute(k.L, 2)); g.setIndex(new THREE.BufferAttribute(k.I, 1)); g.computeBoundingSphere(); g.boundingSphere.radius += 1.2;
    const o = c.cap = new THREE.Mesh(g, this.capMat[c.life ? 1 : 0]); o.customDepthMaterial = this.capDepth[c.life ? 1 : 0]; o.receiveShadow = true; o.castShadow = this.G.quality === 'high'; o.matrixAutoUpdate = false; o.name = 'snow cap'; o.raycast = () => {}; c.mesh.add(o); o.updateMatrixWorld(true);
  }
  dropCap(c) { if (c.cap) { c.cap.removeFromParent(); c.cap.geometry.dispose(); } }
  things() { // find what needs a cap: buildings near by, farm walls, and hand-built meshes marked userData.snow
    if (this.low) return; const W = this.W, live = new Set(); for (const n of W.buildings.near.values()) if (n.mesh) { live.add(n.mesh); this.wantCap(n.mesh, true); } if (W.fields && W.fields.group.visible) for (const m of W.fields.tiles.values()) if (m) { live.add(m); this.wantCap(m, true); }
    const L = []; for (const p of [...Object.values(this.G.places), ...Object.values(this.G.plugins)]) { const g = p && p.group; if (g && g.traverse) g.traverse((o) => { if (o.isMesh && (o.userData.snow === true || (o.geometry.attributes.aP && / (core|fine)/.test(o.name) && o.visible)) && !o.isInstancedMesh && !o.isBatchedMesh && o.name !== 'snow cap' && !/far/.test(o.name)) L.push(o); }); } for (const o of L) { live.add(o); this.wantCap(o, false); }
    for (const [m, c] of this.caps) if (!live.has(m)) { this.dropCap(c); this.caps.delete(m); }
  }
  async parkedCars() { // the parked models keep their transforms in an instanced mesh; the snow on them borrows it
    if (this.low) return; const { MAKE } = await (this.road_ || (this.road_ = import('./models/road.js'))); if (!this.on) return; const L = [], T = this.G.traffic; if (T && T.kinds) for (const k in T.kinds) L.push([k.replace('|p', ''), T.kinds[k].T.mesh, !k.endsWith('|p')]); for (const p of Object.values(this.G.places)) if (p && p.group) for (const o of p.group.children[0] ? [p.group] : []) o.traverse((m) => { const q = m.isInstancedMesh && m.userData.snow === true && /parked (\w+)$/.exec(m.name); if (q && q[1] !== 'far') L.push([q[1], m]); });
    const live = new Set(L.map((q) => q[1])); for (const [m, c] of this.cars) if (!live.has(m)) { c.mesh.removeFromParent(); this.cars.delete(m); }
    for (const [k, m, go] of L) { if (this.cars.has(m)) continue; this.loaves = this.loaves || {}; if (this.loaves[k] === undefined) { const f = MAKE[k], r = f && this.G.safe('snow on ' + k, () => (typeof f === 'function' ? f : f[0])(THREE, { lod: 1, driver: false })); this.loaves[k] = r && r.userData.length && r.userData.width > 1.1 && !/horse|drove|sleigh|wagon|cart|buggy|carriage/i.test(k) ? loaf(r, r.userData.length, r.userData.width) : null; } if (!this.loaves[k]) continue; const o = new THREE.InstancedMesh(this.loaves[k], go ? this.goMat : this.carMat, 1); o.instanceMatrix = m.instanceMatrix; o.frustumCulled = false; o.receiveShadow = true; o.castShadow = false; o.count = 0; o.name = 'snow on ' + k; this.group.add(o); this.cars.set(m, { mesh: o, go }); }
  }

  // ---------------------------------------------------------------- every frame
  frame(dt) {
    if (!this.on) return; const t0 = performance.now(), { G, W } = this, cam = G.camera, C = cam.position; this.high = C.y - W.terrain.height(C.x, C.z);
    const fast = 1 / 0.9; this.grow = this.goal >= this.grow ? min(this.goal, this.grow + dt * fast) : max(this.goal, this.grow - dt * fast); /* stands still once it is there */ const e = ss(this.grow, 0, 1); if (e !== u.uSG.value) { u.uSG.value = e; const w = min(1, e * 1.4), was = U.uSnow.value; U.uSnow.value = w; if (w === 1 && was < 1) { G.sky.set(G.tod, G.year); G.sky.touch(); } } if (this.goal === 0 && this.grow === 0) { this.leave(); return; }
    if (this.year !== G.year) { this.year = G.year; if (this.goal) { this.state(false); this.light(); } }
    u.uSC.value.set(C.x, C.z); for (let n = 0; n < 6; n++) { const w = this.busy[0] <= this.busy[1] ? 0 : 1; if (this.busy[w] > 5) break; const q = this.tiles(C.x, C.z); if (!q) break; this.ask(q.l, q.s, w); } if (this.timing && this.lv.every((l) => l.full)) { this.timing = false; this.stats.fillMs = Math.round(performance.now() - this.t0); } u.uSR.value.set(this.lv[0].r, this.lv[1].r, this.lv[2].r);
    this.tick = (this.tick || 0) + 1; if (this.tick % 20 === 0) this.watch(); if (this.tick % 15 === 1) this.things(); if (this.tick % 30 === 5) this.parkedCars(); if (this.tick % 15 === 8) { this.furniture(); this.decks(); } this.sendCap(); for (const [m, c] of this.cars) { let v = m.visible, p = m.parent; while (v && p) { v = p.visible; p = p.parent; } c.mesh.count = m.count; c.mesh.visible = v && m.count > 0 && !(c.go && this.weather === 'storm'); }
    this.step(); this.patches(cam); const storm = this.weather === 'storm', f = this.flake; f.visible = storm && e > 0.3; if (f.visible) { const calm = this.still(), k = calm ? 0.35 : 1; f.geometry.setDrawRange(0, floor(this.nFlake * (calm ? 0.12 : 1))); const o = this.fu.uOff.value; o.x = (o.x - 6.2 * k * dt) % 1e4; o.z = (o.z + 5.9 * k * dt) % 1e4; o.y = (o.y - 1.9 * k * dt) % 1e4; this.fu.uC.value.copy(C); this.fu.uPx.value = G.renderer.domElement.height / (2 * Math.tan(cam.fov * PI / 360)); this.fu.uA.value = this.high > 60 ? 0.5 : 1; this.fu.uCol.value.copy(G.sky.wide.color).multiplyScalar(1.9); u.uBlow.value = calm ? 0.3 : 1; }
    this.stats.ms += (performance.now() - t0 - this.stats.ms) * 0.05;
  }
  still() { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return true; const e = document.getElementById('ui'); return !!e && e.classList.contains('still'); }
  patches(cam) { // small patches near the eye, each size twice the last
    const C = cam.position, a = this.pt.array, r2 = max(...this.lv.map((l) => l.r)), S = this.small, top = 512, hy = max(0, this.high - 2), y0 = -5, y1 = 80; for (const q of [this.mesh.material, this.mesh.customDepthMaterial]) if (q) q.userData.u.uEye.value.set(C.x, hy, C.z); this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm); const near = [], far = [];
    const visit = (x, z, s) => { const dx = max(x - C.x, 0, C.x - x - s), dz = max(z - C.z, 0, C.z - z - s); if (max(dx, dz) > r2) return; this.box.min.set(x, y0, z); this.box.max.set(x + s, y1, z + s); if (!this.fr.intersectsBox(this.box)) return; if (s > S && hypot(dx, dz, hy) < this.split * s / 2) { const h = s / 2; visit(x, z, h); visit(x + h, z, h); visit(x, z + h, h); visit(x + h, z + h, h); return; } (hypot(dx, dz) < 55 ? near : far).push(x, z, s); };
    const i0 = floor((C.x - r2) / top), i1 = floor((C.x + r2) / top), j0 = floor((C.z - r2) / top), j1 = floor((C.z + r2) / top); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) visit(i * top, j * top, top); const l = near.concat(far), n = min(300, l.length / 3); for (let i = 0; i < n * 3; i++) a[i] = l[i]; this.nearN = min(n, near.length / 3); this.mesh.geometry.instanceCount = n; this.pt.needsUpdate = true; this.mesh.visible = n > 0;
  }
}

export async function init(G) {
  G.hooks.snow = G.hooks.snow || []; const S = new Snow(G), W = G.world, Q = new URLSearchParams(location.search); let line = Promise.resolve();
  G.setSnow = (id) => (line = line.then(() => S.set(id || null)).catch((e) => { console.error('setSnow: ' + (e.stack || e)); return G.snow; })); G.setSnowWeather = (w) => S.setWeather(w);
  W.snowDepth = (x, z) => S.depthAt(x, z); W.snowSink = (x, z) => max(0, S.depthAt(x, z) - S.hold(x, z)); W.grip = (x, z) => S.grip(x, z);
  G.hooks.frame.push(function snowFrame(dt) { S.frame(dt); }); if (Q.get('snowweather') === 'storm' || Q.get('snowweather') === 'after') S.weather = Q.get('snowweather'); if (Q.get('snow')) await G.setSnow(Q.get('snow')); return S;
}
export default { id: 'snow', init };
