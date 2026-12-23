// One material draws every building. Walls carry their size in meters, and the shader works out
// clapboards, bricks, windows, doors and shopfronts from that, so nothing blurs when you walk up to it.
// Codes here must match js/buildings-gen.js.
import * as THREE from 'three';
import { U, GLSL_NOISE, LIFE_PARS, LIFE_KILL, patch } from './shared.js';
import { YEARS } from './config.js';

const srgb = (h) => new THREE.Color(h);
// house paint by year: what people painted wood with, and the trim that went with it
const PAINT = {
  1850: [0xf0ece0, 0xeee9d8, 0xe9e4d4, 0xf2efe6, 0xddd3b4, 0xd8c79a, 0xefeadc, 0xb9b3a2, 0xe6dfc8, 0x8f5a45, 0xf0ece0, 0xcfc4a4],
  1875: [0xc9b68c, 0xa8936a, 0x9a8a76, 0xb7a27c, 0x8c7a5c, 0xe2d9c0, 0x7c7a66, 0xb49a78, 0x8a6a54, 0xd3c6a2, 0x9aa08c, 0xe8e2d0],
  1900: [0x8a7a4e, 0x6f7858, 0x8b5a44, 0xc2a66a, 0x5e6a5c, 0xa88a5e, 0xd9cba6, 0x7a4e40, 0x9c9a80, 0xb89a72, 0x6e6a5e, 0xdfd8c2],
  1925: [0xe8e2cf, 0xb9b096, 0x8a8670, 0xd8c9a0, 0x7f7a6c, 0xa5a08c, 0xc7b184, 0x6c7564, 0x9a7a5c, 0xe5dfd0, 0xbcb7aa, 0x86705a],
  1950: [0xeeeae0, 0xd9d6c8, 0xb7bdb4, 0xe6dcb8, 0x9fae9f, 0xc8c0ac, 0xa9a49a, 0xe9e6df, 0xc9b48c, 0x8f9a9c, 0xf0ede4, 0xb49c84],
  1975: [0xe4dfd0, 0xc9bf9e, 0x9aa38c, 0xe2d49c, 0x8a7a60, 0xb5b8b4, 0xdedad0, 0xa88c66, 0x7d8a90, 0xd2c6b4, 0xe9e6dc, 0x9c6f56],
  2000: [0xe6e3da, 0xb8c0c4, 0xd9cfae, 0x9aa9a4, 0xc7bca4, 0xa4adb5, 0xefece4, 0xb0a48c, 0x8c9a86, 0xd5d3cc, 0xc9a98c, 0x8d959c],
  2025: [0xdfe0de, 0x7d8a94, 0xc8ccca, 0x5e6b74, 0xb9ae98, 0x8ea09a, 0xefeee9, 0x4c545a, 0xa9b4b8, 0xd8cdb2, 0x8a4f42, 0x6f7f6e],
};
const TRIM = {
  1850: [0xf4f1e8, 0xf2eee2, 0xefeadc, 0xf4f1e8], 1875: [0x5a4634, 0xe6dcc2, 0x6d5a44, 0x4a4a3c], 1900: [0x3f4a3a, 0xe9e0c8, 0x5a3228, 0xd8cba8],
  1925: [0xf0ebde, 0x4a5244, 0xefe9da, 0xe4dcc6], 1950: [0xf6f4ee, 0xf2efe6, 0xe9e6dc, 0xf6f4ee], 1975: [0xf2efe6, 0xeeeae0, 0x5c4a3a, 0xf2efe6],
  2000: [0xf5f4f0, 0xf3f1ea, 0xf5f4f0, 0xe6e3da], 2025: [0xf4f4f2, 0xf4f4f2, 0x2f3438, 0xf0efea],
};
const DOORS = [0x2f4a38, 0x5a2420, 0x24303c, 0x6b4a2c, 0x3a2c22, 0x7a2f26, 0x20383f, 0x8a6a3c];
export const facadeUniforms = {
  uPaint: { value: PAINT[2025].map(srgb) },
  uTrim: { value: TRIM[2025].map(srgb) },
  uDoor: { value: DOORS.map(srgb) },
  uNear: { value: new THREE.DataTexture(new Uint8Array(64 * 64), 64, 64, THREE.RedFormat) },   // which chunks have the detailed version
};
facadeUniforms.uNear.value.needsUpdate = true;
export function setFacadeYear(era) {
  const y = YEARS[era];
  PAINT[y].forEach((c, i) => facadeUniforms.uPaint.value[i].set(c));
  TRIM[y].forEach((c, i) => facadeUniforms.uTrim.value[i].set(c));
}

const V = /* glsl */`
attribute vec4 aInfo; attribute vec4 aCode; attribute vec4 aMisc;
varying vec2 vU; varying vec3 vN; varying vec3 vP; flat varying vec4 vI; flat varying vec4 vC; flat varying vec4 vM;
`;
const FAR = 'attribute vec2 aChunk; uniform sampler2D uNear;';
const FAR_KILL = 'if (texelFetch(uNear, ivec2(aChunk) , 0).r > .5) gl_Position = vec4(2., 2., 2., 1.);';

const FRAG = /* glsl */`
varying vec2 vU; varying vec3 vN; varying vec3 vP; flat varying vec4 vI; flat varying vec4 vC; flat varying vec4 vM;
uniform vec3 uPaint[12]; uniform vec3 uTrim[4]; uniform vec3 uDoor[8];
float gR, gSpec, gAO; vec3 gN, gGlow; bool gPert; float gSill = 0.;

vec3 brickColor(float s){ return s < .3 ? vec3(.28, .11, .075) : s < .55 ? vec3(.33, .145, .095) : s < .75 ? vec3(.25, .09, .065) : s < .9 ? vec3(.40, .22, .13) : vec3(.52, .40, .26); }
vec4 brick(vec2 p, vec2 fw, float s){      // rgb, a = mortar
  vec2 sz = vec2(.205, .068); float row = floor(p.y / sz.y); vec2 q = vec2(p.x / sz.x + mod(row, 2.) * .5, p.y / sz.y);
  vec2 id = floor(q), f = fract(q); vec2 w = fw / sz;
  float fade = 1. - smoothstep(.35, 1.1, max(w.x * .7, w.y));
  float m = 1. - bx(f.x, .035, .965, w.x) * bx(f.y, .085, .915, w.y);
  float r = h21(id + s * 31.);
  vec3 c = brickColor(s); c *= mix(1., .68 + .62 * r, fade); c = mix(c, c.grb * vec3(1.5, .55, .8), step(.93, r) * .35 * fade);
  vec3 mc = mix(vec3(.34, .29, .24), vec3(.20, .17, .145), uSoot);
  return vec4(mix(c, mc, m * fade * .85 + (1. - fade) * .16), m * fade);
}
vec3 stonework(vec2 p, vec2 fw, float s, vec2 sz, vec3 base){
  float row = floor(p.y / sz.y); float off = h11(row + s * 7.) * .7; vec2 q = vec2(p.x / sz.x + off, p.y / sz.y);
  vec2 id = floor(q), f = fract(q), w = fw / sz; float fade = 1. - smoothstep(.4, 1.2, max(w.x, w.y));
  float m = 1. - bx(f.x, .03, .97, w.x) * bx(f.y, .05, .95, w.y);
  vec3 c = base * mix(1., .75 + .5 * h21(id + s), fade);
  return mix(c, base * 1.25, m * fade * .5);
}
// wood siding; nW is tilted so each board catches the light
vec3 siding(vec2 p, vec2 fw, float e, vec3 c, float s, inout vec3 nW, float worn){
  float t = fract(p.y / e), w = fw.y / e, fade = 1. - smoothstep(.3, 1., w);
  float row = floor(p.y / e);
  float lip = 1. - smoothstep(0., .16 + w, t);
  nW = normalize(nW + vec3(0., -.13 * fade, 0.));
  c *= 1. - lip * .5 * fade - (1. - fade) * .05;
  float bl = 3.2; float bj = fract(p.x / bl + h11(row + s * 13.)); c *= 1. - .35 * fade * bx(bj, 0., .0022, fw.x / bl);
  c *= 1. + (h21(vec2(row, floor(p.x / bl + h11(row + s * 13.)))) - .5) * .10 * fade;
  float g = texture2D(uNoise, vec2(p.x * .35, p.y * 5.)).a; c *= 1. - worn * .22 * g * fade;
  return c;
}
vec3 shingles(vec2 p, vec2 fw, vec2 sz, vec3 c, float s, inout vec3 nW, float vary){
  float row = floor(p.y / sz.y); float q = p.x / sz.x + h11(row + s) ; float id = floor(q), f = fract(q), t = fract(p.y / sz.y);
  vec2 w = fw / sz; float fade = 1. - smoothstep(.35, 1.1, max(w.x * .7, w.y));
  c *= mix(1., 1. - vary * .5 + vary * h21(vec2(id, row) + s), fade);
  c *= 1. - fade * (.42 * (1. - smoothstep(0., .14 + w.y, t)) + .35 * (1. - bx(f, .03, .97, w.x)));
  nW = normalize(nW + vec3(0., -.08 * fade, 0.));
  return c;
}
vec3 gPane;
void glassy(vec2 g, vec2 cell, float seed, float curtainOdds, vec2 fw){ // what you see through a pane: g in 0..1
  float r = h21(cell + seed * 91.), r2 = h21(cell * 1.7 + seed * 37. + 5.);
  vec3 c = vec3(.012, .013, .015) + .02 * r2 * smoothstep(.2, 1., 1. - g.y);
  float drop = mix(.15, .95, r2 * r2);
  if (r < curtainOdds * .55) { float sh = step(1. - drop, g.y); vec3 k = mix(vec3(.52, .48, .38), vec3(.42, .42, .40), r2); c = mix(c, k * (.55 + .2 * g.y), sh); }
  else if (r < curtainOdds) { float x = abs(g.x - .5) * 2.; float w = .45 + .2 * r2; float fold = .8 + .2 * sin(g.x * 90.) * (1. - smoothstep(.002, .01, fw.x)); c = mix(c, vec3(.50, .48, .44) * fold * .7, smoothstep(w - .05, w + .05, x + (1. - g.y) * .15)); }
  gSpec = .13; gR = .06;
  float lit = step(h21(cell + seed * 17. + 3.), uEra < 1.5 ? .5 : .6);
  vec3 lamp = uEra < 2.5 ? vec3(1., .55, .2) : uEra < 6.5 ? vec3(1., .68, .36) : mix(vec3(1., .72, .42), vec3(.85, .9, 1.), step(.8, r2));
  gGlow += (c * 2.2 + .10) * lamp * lit * uNight * (uEra < .5 ? .6 : uEra < 1.5 ? .8 : 1.) * 2.1;
  gPane = c;
}
`;
// written as one function so the building code can be read top to bottom
const WALL = /* glsl */`
{
  float mat = vC.x, sty = vC.y, seed = vI.w / 65535., L = vI.x * .01, topV = vI.y * .01, FH = max(vI.z * .001, .1);
  float door = vC.z, nb = vC.w, floors = vM.x, pal = vM.w;
  vec2 p = vU, fw = max(fwidth(vU), vec2(1e-4));
  vec3 nW = normalize(vN), n0 = nW; gR = .85; gSpec = .035; gAO = 1.; gGlow = vec3(0.); gPert = false;
  vec3 col = vec3(.5);
  float s1 = h11(seed * 977. + 1.), s2 = h11(seed * 577. + 9.), s3 = h11(seed * 331. + 4.);
  vec3 trim = uTrim[int(floor(s2 * 3.99))];
  vec3 paint = uPaint[int(floor(h11(seed * 733. + uEra * .37) * 11.99))];
  if (uEra < .5) trim = uTrim[0];
  vec4 nz = texture2D(uNoise, vP.xz / 9. + vP.y / 7.), nz2 = texture2D(uNoise, vec2(p.x / 6., p.y / 2.3) + seed);
  float worn = clamp(s3 * .8 + uSoot * .6, 0., 1.);
  // vinyl and aluminum siding arrive about 1960; before that the same house shows painted wood
  if (mat == 5. && uYear < 1960.) mat = s1 < .25 ? 1. : 0.;
  if (mat < 9.5 && p.y < 0.) { mat = 10.; sty = 0.; }
  bool wood = mat < 1.5 || mat == 5.;
  bool wall = mat < 9.5;

  if (mat == 0.) col = siding(p, fw, .112, paint, seed, nW, worn);
  else if (mat == 1.) { vec3 b = uEra < 1.5 || s1 < .45 ? vec3(.27, .20, .135) * (.7 + .6 * s2) : paint * .8; col = shingles(p, fw, vec2(.16, .14), b, seed, nW, .5); }
  else if (mat == 2.) { vec4 b = brick(p, fw, s1); col = b.rgb; gR = .9; nW = normalize(nW + vec3(0., (b.a) * .12, 0.)); }
  else if (mat == 3.) col = stonework(p, fw, seed, vec2(.62, .32), mix(vec3(.36, .34, .31), vec3(.42, .35, .26), s1));
  else if (mat == 4.) { col = mix(vec3(.62, .57, .46), vec3(.55, .50, .42), s1) * (.92 + .16 * nz2.a); }
  else if (mat == 5.) { vec3 b = uPaint[int(floor(s1 * 11.99))]; b = mix(b, vec3(dot(b, vec3(.33))), .35); col = siding(p, fw, .2 , b, seed, nW, 0.); gR = .6; }
  else if (mat == 6.) { col = mix(vec3(.42, .41, .39), vec3(.52, .50, .46), s1) * (.88 + .2 * nz2.b); float pj = min(abs(fract(p.y / FH) - .02) * FH, abs(fract(p.x / 3. + .5) - .5) * 3.); col *= 1. - .3 * bx(pj, -1., .012, fw.y); }
  else if (mat == 7.) col = vec3(.10, .12, .13);
  else if (mat == 8.) { vec3 b = s1 < .5 ? vec3(.30, .33, .35) : s1 < .75 ? vec3(.52, .50, .45) : vec3(.16, .17, .18); float r = abs(fract(p.x / .3) - .5); col = b * (.88 + .18 * smoothstep(.3, .45, r) * (1. - smoothstep(.1, .4, fw.x / .3))); gR = .5; }
  else if (mat == 10.) { if (s1 < .6 || uEra < 3.) col = stonework(p, fw, seed, vec2(.55, .30), vec3(.27, .26, .245)); else col = vec3(.40, .39, .36) * (.85 + .25 * nz2.b); }
  else if (mat == 11.) { col = trim; gR = .6; }
  else if (mat == 12.) {
    if (uEra < 3.5 && s2 < .45) { vec3 b = mix(vec3(.105, .11, .125), vec3(.135, .115, .125), s1); col = shingles(p, fw, vec2(.28, .2), b, seed, nW, .35); gR = .55; gSpec = .05; }
    else if (uEra < 2.5) col = shingles(p, fw, vec2(.14, .14), mix(vec3(.19, .155, .12), vec3(.21, .20, .185), s1), seed, nW, .6);
    else { vec3 b = s1 < .4 ? vec3(.105, .105, .11) : s1 < .6 ? vec3(.155, .125, .10) : s1 < .75 ? vec3(.085, .105, .09) : s1 < .88 ? vec3(.17, .165, .16) : vec3(.15, .085, .07); col = shingles(p, fw, vec2(.33, .14), b, seed, nW, .3); col *= .9 + .25 * nz2.a; gR = .95; }
    col *= .86 + .3 * nz.g; col = mix(col, col * vec3(.7, .8, .55), smoothstep(.68, .95, nz.r) * .5);
  }
  else if (mat == 13.) { vec3 b = uEra < 5.5 ? vec3(.10, .098, .095) : s1 < .35 ? vec3(.52, .52, .50) : s1 < .7 ? vec3(.24, .235, .225) : vec3(.10, .10, .105); col = b * (.75 + .45 * nz.g) * (.9 + .2 * nz2.a); gR = .95; }
  else if (mat == 14.) { // balusters, cut out of a flat panel
    float k = abs(fract(p.x / .125) - .5) * .125, w = fw.x; float a = bx(k, -1., .019, w) ; float rail = bx(p.y, 0., .055, fw.y);
    a = mix(a, .32, smoothstep(.05, .12, w)); a = max(a, rail); if (a < .5 * (smoothstep(.05, .12, w) > .5 ? h21(gl_FragCoord.xy) * 1.6 + .2 : 1.)) discard;
    col = trim * .95; nW = normalize(nW); gR = .6; }
  else if (mat == 15.) { float k = fract(p.x / .09); col = mix(vec3(.30, .28, .25), trim * .55, s3) * (.85 + .3 * h11(floor(p.x / .09) + seed)); col *= 1. - .5 * bx(k, 0., .06, fw.x / .09) * (1. - smoothstep(.02, .06, fw.x)); }
  else if (mat == 16.) { col = mix(trim, vec3(.42, .52, .52), step(.5, s1) * .7) * .8; col *= 1. - .25 * bx(fract(p.x / .09), 0., .08, fw.x / .09) * (1. - smoothstep(.02, .06, fw.x)); }
  else if (mat == 17.) { vec4 b = brick(p, fw, s1 * .5); col = b.rgb * (1. - .45 * smoothstep(-.9, 0., p.y - topV)); }
  else if (mat == 19.) { vec3 b = h11(seed * 91. + uEra) < .5 ? uDoor[int(floor(h11(seed * 51. + uEra * 3.) * 7.99))] : trim; col = b * .9; float e = min(min(p.x, L - p.x), min(p.y, topV - p.y)); col = mix(col * 1.7 + .03, col, st(e, .06, fw.x)); gR = .45; }
  else if (mat == 20.) { float k = fract(p.x / .45); vec3 a = uDoor[int(floor(h11(seed * 13. + uEra) * 7.99))] * 1.3; col = uEra < 5.5 ? mix(a, vec3(.70, .66, .56), bx(k, .5, 1., fw.x / .45)) : a; col *= .9 + .15 * nz2.b; }
  else if (mat == 21.) { float k = fract(p.x / .2); vec3 b = s1 < .45 ? vec3(.26, .075, .05) : vec3(.24, .21, .175); col = b * (.75 + .5 * h11(floor(p.x / .2) + seed)) * (.85 + .3 * texture2D(uNoise, vec2(p.x * 3., p.y * .3)).a); col *= 1. - .6 * bx(k, 0., .05, fw.x / .2) * (1. - smoothstep(.04, .1, fw.x)); }
  else if (mat == 22.) { // front walk
    if (uEra < 1.5) col = vec3(.30, .25, .19) * (.8 + .4 * nz2.b); else if (uEra < 3. || s1 < .3) col = brick(p.yx, fw.yx, .2).rgb * .9; else { col = vec3(.40, .39, .365) * (.85 + .25 * nz2.b); col *= 1. - .4 * bx(abs(fract(p.y / 1.2) - .5) * 1.2, -1., .01, fw.y); } }
  else if (mat == 23.) { col = vec3(.03); gR = .5; }
  else if (mat == 26.) { float ed = 1.25 - abs(p.x); vec3 turf = mix(vec3(.10, .15, .04), vec3(.18, .22, .07), nz2.b); if (uEra < 4.5 || s1 < .2) { float tr = bx(abs(abs(p.x) - .72), -1., .3 + .1 * nz2.a, .06); col = mix(turf, mix(vec3(.30, .27, .23), vec3(.22, .20, .17), nz2.g), tr); } else { col = (s1 < .75 ? vec3(.135, .135, .137) : vec3(.38, .37, .35)) * (.8 + .4 * texture2D(uNoise, vP.xz / 1.3).b); } col = mix(turf, col, smoothstep(.0, .12, ed + (nz2.b - .5) * .15)); gR = .95; }
  else if (mat == 27.) { // dry stone wall
    vec2 q = p * vec2(1. / .36, 1. / .19); q.x += h11(floor(q.y) + 3.) * .8; q += (texture2D(uNoise, p / 1.7).rg - .5) * .5; vec2 id = floor(q), f = fract(q); float e = min(min(f.x, 1. - f.x) * .36, min(f.y, 1. - f.y) * .19), fd = 1. - smoothstep(.05, .2, max(fw.x, fw.y)); float r = h21(id + seed); col = mix(vec3(.25, .24, .225), vec3(.36, .34, .305), r * fd + .5 * (1. - fd)) * (.8 + .4 * texture2D(uNoise, p / .7).b); col *= mix(1., smoothstep(-.005, .035, e) * .8 + .2, fd); col = mix(col, vec3(.30, .33, .22), smoothstep(.6, .85, nz2.r) * .5); nW = normalize(nW + fd * vec3((f.x - .5) * .5, (f.y - .5) * .7, (f.x - .5) * .5)); }
  else if (mat == 28.) { col = mix(vec3(.25, .235, .21), vec3(.36, .33, .29), s1) * (.75 + .5 * texture2D(uNoise, vec2(p.x * .5, p.y * 9.)).b); }
  else if (mat == 25.) { float k = .5; vec2 q = p / .09; vec2 f = abs(fract(vec2(q.x + q.y, q.x - q.y) * .5) - .5); k = max(bx(f.x, -1., .16, fw.x * 5.), bx(f.y, -1., .16, fw.x * 5.)); col = mix(vec3(.02), trim * .75, mix(k, .55, smoothstep(.03, .08, fw.x))); }

  // soot and rain streaks, dirt near the ground
  if (wall || mat == 10.) {
    float streak = texture2D(uNoise, vec2(p.x / 1.7, p.y / 14.) + seed).b;
    col *= 1. - uSoot * (mat > 1.5 && mat < 4.5 ? .62 : .22) * (.55 + .45 * streak);
    col *= 1. - (.10 + .12 * worn) * smoothstep(.45, .9, streak);
    col *= .94 + .12 * nz.r;
  }

  // ---------------------------------------------------------------- openings
  float under = topV - p.y;
  if (wall && topV > 0.) gAO *= mix(.62, 1., smoothstep(.0, .9, under));
  if (wall && mat != 10.) gAO *= mix(.72, 1., smoothstep(-.1, .8, p.y));
  if (sty > .5 && nb > .5) {
    vec3 Vw = normalize(vP - cameraPosition); vec3 T = normalize(vec3(n0.z, 0., -n0.x) + vec3(1e-5, 0., 0.));
    float vn = max(-dot(Vw, n0), .08); vec2 slide = vec2(dot(Vw, T), Vw.y) / vn;      // shift per meter of depth
    float cw = L / nb, iu = floor(p.x / cw), cu = p.x - (iu + .5) * cw, fl = floor(p.y / FH), cv = p.y - fl * FH;
    float hw = .45, sill = .85, head = min(2.25, FH - .35), dep = .1, muX = 1., muY = 0., cas = .11; bool sash = true, on = fl >= 0. && fl < floors && iu >= 0. && iu < nb;
    float curt = .62, arch = 0.; bool isDoor = false; float lintel = 0.;
    // panes per sash follow the glass people could buy
    float by = vM.z * 1. + 1700.;  float pane = by < 1860. ? 3. : by < 1885. ? 2. : 1.; if (uYear > 1985. && s2 < .7) pane = 1.;
    muX = pane; muY = pane > 2.5 ? 2. : 1.;
    if (sty == 1. || sty == 2. || sty == 14. || sty == 11.) { hw = min(.46, cw * .5 - .16); if (sty == 2. && h21(vec2(iu, fl) + seed * 71.) < .28) on = false; if (sty == 2. && h21(vec2(iu, fl) + seed * 21.) < .2) { sill = 1.25; hw *= .7; } }
    else if (sty == 3.) { hw = min(.85, cw * .5 - .3); muX = 2. * 1.; muY = 1.; }
    else if (sty == 4.) { hw = min(1.6, cw * .5 - .35); sill = 1.; head = FH - .5; muX = 6.; muY = 5.; sash = false; curt = 0.; }
    else if (sty == 5.) { hw = min(.55, cw * .5 - .4); sill = 1.6; head = min(topV - 1., 6.5); arch = 1.; muX = 3.; muY = 9.; sash = false; curt = 0.; on = fl >= 0. && iu >= 0. && iu < nb; cv = p.y; fl = 0.; }
    else if (sty == 6.) { hw = min(2., cw * .5 - .35); sill = .9; head = FH - .45; muX = 4.; muY = 3.; curt = .4; }
    else if (sty == 7.) { hw = cw * .5 - .03; sill = .95; head = FH - .55; muX = 1.; muY = 1.; sash = false; curt = .35; cas = .04; }
    else if (sty == 8.) { hw = cw * .5 - .035; sill = .12; head = FH - .12; sash = false; muX = 1.; muY = 1.; curt = .3; cas = .035; dep = .03; }
    else if (sty == 9.) { on = fl == 0.; isDoor = true; hw = min(cw * .5 - .15, 1.35); sill = 0.; head = min(2.15, topV - .2); }
    else if (sty == 10.) { hw = .4; sill = 1.4; head = 2.2; muX = 3.; muY = 2.; sash = false; on = on && h21(vec2(iu, fl) + seed) < .5; }
    else if (sty == 12.) { hw = min(.42, cw * .5 - .15); sill = .35; head = min(1.7, topV - .5); on = head > sill + .5 && (nb < 1.5 || topV * (1. - (abs((iu + .5) * cw - L * .5) + hw + .12) / (L * .5)) > head); cv = p.y; }
    else if (sty == 13.) { hw = .35; sill = -.55; head = -.2; muX = 3.; muY = 1.; sash = false; on = iu >= 0. && iu < nb && h11(iu + seed * 9.) < .6; cv = p.y; cas = .05; }
    bool shop = sty == 11. && fl == 0.;
    if ((sty == 14. || (fl == 0. && sty != 9.)) && iu == door && on && !shop) { isDoor = true; hw = min(.50, cw * .5 - .12); sill = 0.; head = 2.2; dep = .14; }
    if (shop) {
      // shopfront: bulkhead, plate glass, transom, recessed door in the middle bay
      float sb = max(1., floor(L / 4.6 + .5)), sw = L / sb, si = floor(p.x / sw), su = p.x - (si + .5) * sw; float hh = min(FH - .75, 3.);
      float dx = abs(su) - .5; bool dr = dx < 0.;
      vec3 fr = uEra < 4.5 ? uDoor[int(floor(h11(seed * 17. + si + uEra) * 7.99))] * .8 : uEra < 6.5 ? vec3(.38, .38, .37) : vec3(.05);
      col = fr; gR = .5; nW = n0;
      float gx = min(abs(su) - .56, sw * .5 - .14 - abs(su)), gy = min(p.y - .55, hh - p.y);
      vec2 q = p + slide * .06;
      if (dr) { float d = .8; vec2 q2 = p + slide * d; float su2 = q2.x - (si + .5) * sw; col = vec3(.06); gAO = .45;
        if (abs(su2) < .46 && q2.y > .06 && q2.y < 2.2) { col = fr * .7; if (abs(su2) < .33 && q2.y > .8 && q2.y < 2.05) { vec2 g = vec2(su2 / .66 + .5, (q2.y - .8) / 1.25); glassy(g, vec2(si, 77.), seed, 0., fw); col = gPane; } }
        else if (q2.y < .06) col = vec3(.28, .26, .23) * .6; }
      else if (gx > 0. && gy > 0. && si >= 0.) {
        float mull = 1. - bx(abs(gx), .0, .03, fw.x); float tr = bx(p.y, hh - .62, hh - .56, fw.y);
        // goods in the window, two meters back
        vec2 g = p + slide * 1.6; vec3 back = mix(vec3(.10, .085, .065), vec3(.20, .19, .17), h11(si + seed * 5. + uEra)); 
        float shelf = bx(fract(g.y / .55), .0, .08, fw.y * 2.); float item = h21(floor(vec2(g.x / .28, g.y / .55)) + seed);
        vec3 hue = h23(floor(vec2(g.x / .28, g.y / .55)) + seed); vec3 good = mix(back, mix(vec3(dot(hue, vec3(.33))), hue, .28) * vec3(.24, .20, .155), step(.45, item) * step(fract(g.y / .55), .25 + .55 * item));
        col = good * (g.y > .2 && g.y < 2.3 ? .55 : .2) * (1. - .5 * shelf); gSpec = .10; gR = .05; gGlow += (good + .05) * vec3(1., .75, .45) * uNight * 1.4;
        col = mix(col, fr, clamp(tr, 0., 1.)); if (tr > .5) { gSpec = .035; gR = .5; }
      } else { gAO *= .9; float pn = bx(p.y, .12, .45, fw.y) * step(.0, abs(su) - .6); col *= 1. - .25 * pn; }
      float dk = uEra > 2.5 ? 1. : 1.; col *= dk;
    } else if (on && hw > .16) {
      float y0 = sill, y1 = head; float ax = abs(cu);
      float topA = arch > .5 ? y1 - pow(clamp(ax / hw, 0., 1.), 1.7) * hw * 1.5 : y1;
      float inX = hw - ax, inY = min(cv - y0, topA - cv), inside = min(inX, inY);
      bool masonry = mat >= 2. && mat <= 4.;
      float cw2 = masonry ? 0. : cas;
      // casing, sill, lintel
      if (inside < 0.) {
        if (sty != 8. && sty != 13.) {
          float o = max(-inX, max(y0 - cv, cv - topA));
          float ca = st(-o, -cw2, fw.x) * (cw2 > 0. ? 1. : 0.);
          if (ca > 0.) { col = mix(col, trim, ca); if (ca > .5) { nW = n0; gR = .6; gAO *= .97; } }
          float sl = bx(ax, -1., hw + .13, fw.x) * bx(cv, y0 - .10, y0, fw.y); vec3 sc = masonry ? vec3(.47, .44, .38) * (1. - uSoot * .5) : trim * 1.05;
          if (uSnow > 0. && !isDoor) gSill = uSnow * bx(ax, -1., hw + .1, fw.x) * bx(cv, y0 - .02, y0 + .035 + .05 * nz2.b, fw.y);
          if (!isDoor) { col = mix(col, sc, sl); if (sl > .5) nW = normalize(n0 + vec3(0., .35, 0.)); col *= 1. - .38 * bx(ax, -1., hw + .13, fw.x) * bx(cv, y0 - .20, y0 - .10, fw.y * 2.); }
          if (masonry && arch < .5) { float li = bx(ax, -1., hw + .16, fw.x) * bx(cv, y1, y1 + .2, fw.y); vec3 lc = s2 < .6 ? vec3(.47, .44, .38) * (1. - uSoot * .5) : brick(vec2(cv, cu), fw.yx, s1).rgb * .85; col = mix(col, lc, li); if (li > .5) nW = n0; }
          if (!masonry) { float hd = bx(ax, -1., hw + .15, fw.x) * bx(cv, topA + .11, topA + .17, fw.y); col = mix(col, trim * 1.08, hd); col *= 1. - .3 * bx(ax, -1., hw + .15, fw.x) * bx(cv, topA + .04, topA + .11, fw.y * 1.5) * .6; }
          // shutters
          float shOdds = uEra < 1.5 ? .7 : uEra < 3.5 ? .3 : uEra < 5.5 ? .32 : .15;
          if (wood && !isDoor && sty == 1. && h11(seed * 41. + 2.) < shOdds && cw > hw * 4. + .35) {
            float sx = ax - hw - .06, shw = hw * .92; float a = bx(sx, 0., shw, fw.x) * bx(cv, y0, y1, fw.y);
            if (a > .01) { vec3 k = uDoor[int(floor(h11(seed * 19. + floor(uEra * .5)) * 2.99))] * .9; float lv = fract(cv / .045); k *= 1. - .45 * (1. - smoothstep(0., .5, lv)) * (1. - smoothstep(.01, .03, fw.y)); float rl = max(bx(abs(sx - shw * .5), shw * .5 - .05, 9., fw.x), bx(abs(cv - (y0 + y1) * .5), -1., .05, fw.y)); col = mix(col, mix(k, uDoor[0] * .8, rl * .5), a); if (a > .5) { nW = n0; gR = .55; } }
          }
        }
      } else {
        vec2 q = vec2(cu, cv) + slide * dep; float qx = hw - abs(q.x), topQ = arch > .5 ? y1 - pow(clamp(abs(q.x) / hw, 0., 1.), 1.7) * hw * 1.5 : y1, qy = min(q.y - y0, topQ - q.y);
        nW = n0;
        if (min(qx, qy) < 0.) { // the side of the opening
          col = masonry ? col * .75 : trim * .8; if (q.y > topQ) { gAO *= .4; } else if (q.y < y0) { col = trim * 1.05; nW = vec3(0., 1., 0.); } else { nW = T * -sign(q.x) ; gAO *= .75; } 
        } else if (isDoor && sty == 9.) {
          float rr = h11(iu + seed * 5.); vec3 dc = uEra < 4.5 ? uDoor[int(floor(rr * 7.99))] : mix(trim, vec3(.35, .34, .32), step(.7, rr));
          float py = fract((q.y - y0) / .52), px = fract((q.x + hw) / .62); float e = min(min(px, 1. - px) * .62, min(py, 1. - py) * .52);
          col = dc * (.9 + .1 * st(e, .06, fw.x)); col *= 1. - .4 * bx(e, .05, .062, fw.x); if (uEra > 3.5) col *= 1. - .5 * bx(py, 0., .02, fw.y * 2.);
        } else if (isDoor) {
          vec3 dc = uDoor[int(floor(h11(seed * 7. + floor(uEra * .4) + fl) * 7.99))]; float dw = hw;
          vec2 d = vec2(q.x, q.y - y0); float tr = 1.98;
          if (d.y > tr) { glassy(vec2(d.x / dw * .5 + .5, .5), vec2(iu, fl + 40.), seed, .1, fw); col = gPane; if (d.y < tr + .05) { col = trim; gSpec = .035; gR = .6; } }
          else {
            col = dc; gR = .4; vec2 pn = vec2(abs(d.x), d.y); bool lite = s3 > .35 && uEra > .5;
            float e1 = min(min(pn.x - .06, dw - .1 - pn.x), min(pn.y - .22, .92 - pn.y)), e2 = lite ? min(dw - .12 - pn.x, min(pn.y - 1.08, 1.84 - pn.y)) : min(min(pn.x - .06, dw - .1 - pn.x), min(pn.y - 1.08, 1.84 - pn.y));
            col *= 1. - .45 * bx(e1, 0., .018, fw.x); col *= 1. + .12 * st(e1, .03, fw.x);
            if (lite && e2 > 0.) { glassy(vec2(d.x / dw * .5 + .5, (d.y - 1.08) / .76), vec2(iu, fl + 20.), seed, .7, fw); col = gPane; } else if (!lite) { col *= 1. - .45 * bx(e2, 0., .018, fw.x); }
            float kb = length(vec2(d.x - dw + .09, d.y - 1.0)); if (kb < .03) { col = vec3(.45, .33, .12); gR = .25; gSpec = .4; }
          }
        } else { // window: frame, sash bars, glass
          float H2 = y1 - y0; vec2 g = vec2(q.x / hw * .5 + .5, (q.y - y0) / H2);
          vec3 fr = sty == 4. || sty == 7. || sty == 8. ? (uEra < 4.5 ? vec3(.10, .12, .10) : vec3(.12)) : (uEra > 5.5 && s1 < .5 ? vec3(.80) : trim);
          float fe = min(qx, qy); float b = 1. - st(fe, .045, fw.x);
          if (sash) { b = max(b, bx(abs(g.y - .5) * H2, -1., .024, fw.y)); }
          float half_ = sash ? H2 * .5 : H2; float gy = sash ? fract(g.y * 2.) : g.y;
          float bars = sash ? .012 : .014; if (sty == 3.) b = max(b, bx(abs(q.x), -1., .06, fw.x));
          if (muX > 1.5 && !(sty == 3.)) { float k = abs(fract(g.x * muX + .5) - .5) * 2. * hw / muX; b = max(b, bx(k, -1., bars, fw.x) * step(.5 / muX, min(g.x, 1. - g.x))); }
          if (muY > 1.5) { float k = abs(fract(gy * muY + .5) - .5) * half_ / muY; b = max(b, bx(k, -1., bars, fw.y) * step(.5 / muY, min(gy, 1. - gy))); }
          glassy(g, vec2(iu, fl), seed, curt, fw); if (sty == 5.) { gPane = h23(floor(g * vec2(5., 16.)) + seed) * vec3(.10, .06, .12); }
          if (sash && g.y < .5) { gPane *= .85; }
          float sh = smoothstep(0., .22, topQ - q.y) ; b = clamp(b, 0., 1.);
          col = mix(gPane, fr * (.55 + .45 * sh), b); gSpec = mix(gSpec, .035, b); gR = mix(gR, .6, b); gGlow *= 1. - b; gAO *= .6 + .4 * sh;
        }
      }
    }
  }
  // snow on anything that faces up
  if (mat == 12. || mat == 13. || mat == 15. || mat == 22. || mat == 26. || mat == 20. || (uSnow > 0. && mat > 9.5)) { float sn = smoothstep(.2, .55, uSnow * smoothstep(.25, .7, n0.y) + (nz.g - .5) * .2); col = mix(col, vec3(.84, .88, .94), sn); gR = mix(gR, .9, sn); }
  if (gSill > 0.) { col = mix(col, vec3(.84, .88, .94), gSill); gR = mix(gR, .9, gSill); gGlow *= 1. - gSill; } // snow.js: snow on window sills
  if (uConf > 0.) { col = confTint(col, vM.y); gGlow *= 1. - uConf; }
  diffuseColor.rgb = max(col, vec3(0.)); gN = nW;
}`;

export function makeFacadeMaterial(far) {
  return patch(new THREE.MeshStandardMaterial({ side: THREE.FrontSide }), {
    vPars: LIFE_PARS + V + (far ? FAR : ''),
    vMain: 'vU = uv; vN = normal; vP = position; vI = aInfo; vC = aCode; vM = aMisc;',
    vEnd: LIFE_KILL + (far ? FAR_KILL : ''),
    fPars: GLSL_NOISE + FRAG,
    fColor: WALL,
    fRough: 'roughnessFactor = gR;',
    fNormal: 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);',
    fEmissive: 'totalEmissiveRadiance += gGlow;',
    fSpec: 'material.specularColor = vec3(gSpec);',
    fAO: 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.directDiffuse *= mix(1., gAO, .35); reflectedLight.indirectSpecular *= gSpec > .08 ? 1. : gAO;',
  }, facadeUniforms, far ? 'facade-far' : 'facade-near');
}
export function makeFacadeDepth(far) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  return patch(m, {
    vPars: LIFE_PARS + 'attribute vec4 aCode;' + (far ? FAR : ''),
    vEnd: LIFE_KILL + 'if (aCode.x == 14.) gl_Position = vec4(2., 2., 2., 1.);' + (far ? FAR_KILL : ''),
  }, facadeUniforms, far ? 'depth-far' : 'depth-near');
}
