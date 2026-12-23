// Streets: surfaces that change with the year, curbs, sidewalks, painted lines, crosswalks and
// bridges. Built in 500 m tiles around the player. All years live in the same geometry; the shader
// shows the right one.
import * as THREE from 'three';
import { GLSL_NOISE, LIFE_PARS, LIFE_KILL, patch } from './shared.js';
import { YEARS, SURFACES, FOOTY, FROM, TO, walkWidth, minusLife, walkEra } from './config.js';

const TILE = 500, G = 30, CURB = 0.14, EASE = [0, 0.12, 0.4, 0.8, 1.3, 2], BEND = 1.3;   // EASE, BEND: how a sidewalk ends at a corner
const RANK = { footway: 0, path: 0, cycleway: 0, pedestrian: 0, service: 1, living_street: 2, residential: 2, unclassified: 2, tertiary: 3, secondary: 4, primary: 5, trunk: 6, motorway: 7 };

function material() {
  return patch(new THREE.MeshStandardMaterial(), {
    vPars: LIFE_PARS + `uniform float uEra, uSnow; attribute vec4 aRoad; attribute vec2 aEnds; attribute vec2 aSurf;
      varying vec2 vR; varying vec2 vE; varying vec3 vP; varying vec3 vNN; flat varying vec4 vK; flat varying vec2 vS;`,
    vMain: `if (aRoad.x > .5 && aRoad.x < 3.5 && uEra < aRoad.w - .5) transformed.y -= aEnds.x * .88; if (uSnow > 0. && aRoad.x > .5 && aRoad.x < 3.5) transformed.y -= .13 * uSnow; /* snow.js: keeps corner pieces of sidewalk under the snow */ vR = uv; vE = aEnds; vP = position; vNN = normal; vK = aRoad; vS = aSurf;`,
    // pull streets a hair toward the eye so coarse far ground never covers them
    vEnd: `{ float d = -mvPosition.z; float k = aRoad.x < 4.5 ? smoothstep(40., 600., d) * .006 + .0002 + aRoad.y * .00025 : 0.; vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1. - k), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }` + LIFE_KILL,
    fPars: GLSL_NOISE + /* glsl */`
      varying vec2 vR; varying vec2 vE; varying vec3 vP; varying vec3 vNN; flat varying vec4 vK; flat varying vec2 vS;
      float rR; vec3 rN; float rS;
      vec3 setts(vec2 p, vec2 fw, out float m, out vec2 tilt){ vec2 sz = vec2(.12, .22); float row = floor(p.x / sz.x); vec2 q = vec2(p.x / sz.x, p.y / sz.y + mod(row, 2.) * .5 + h11(row) * .2), id = floor(q), f = fract(q), w = fw / sz; float fade = 1. - smoothstep(.35, 1.1, max(w.x, w.y * .7));
        m = (1. - bx(f.x, .06, .94, w.x) * bx(f.y, .04, .96, w.y)) * fade; tilt = (f - .5) * fade; float r = h21(id); vec3 c = mix(vec3(.20, .195, .19), vec3(.29, .27, .245), r * fade + .5 * (1. - fade)); return mix(c, vec3(.10, .09, .075), m * .85 + (1. - fade) * .18); }`,
    fColor: /* glsl */`{
      float part = vK.x, rank = vK.y, oneway = vK.z, cross_ = vK.w, hw = vS.y * .01;
      float code = mod(floor(vS.x / pow(4., uEra)), 4.);
      vec2 p = vR, fw = max(fwidth(vR), vec2(1e-4)), w = vP.xz; float dist = length(vHaze), nearK = 1. - smoothstep(12., 60., dist);
      vec4 n1 = texture2D(uNoise, w / 41.), n2 = texture2D(uNoise, w / 6.3), n3 = texture2D(uNoise, w / 1.1), n4 = texture2D(uNoise, w / .31);
      vec3 c; rR = .95; rN = normalize(vNN); rS = .03; float ax = abs(p.x), bed = 0.; vec2 tilt = vec2(0.);
      bool walkIn = uEra > cross_ - .5; if (part > .5 && part < 3.5) cross_ = 0.; else walkIn = true;
      vec3 vergeC = mix(vec3(.12, .16, .045), vec3(.21, .225, .08), n3.g * .5 + n2.g * .5) * (.75 + .5 * mix(.5, n4.b, nearK));
      if (part < .5) {
        // farm roads were narrower than today's: grass creeps in from the sides, except at corners
        float open_ = 1. - smoothstep(3., 13., min(vE.x, vE.y)), hwE = uEra < 1.5 ? mix(min(hw, (uEra < .5 ? 2.5 : 2.9) + rank * .28), hw + 1.2, max(open_, cross_)) : hw;
        float gut = (1. - cross_) * smoothstep(hw - .9, hw, ax);
        if (code < .5) { // packed dirt with wheel ruts
          float rut = (1. - cross_) * exp(-pow((abs(ax - min(hw, hwE) * .36) - .72) / .17, 2.)) * smoothstep(.25, .6, n2.g + .2);
          c = mix(vec3(.27, .205, .14), vec3(.38, .305, .22), n2.b * .5 + n1.g * .5); c *= 1. - .3 * rut; c *= .78 + .44 * mix(.5, n4.a * .5 + n3.b * .5, nearK);
          float gr = smoothstep(hwE - .7, hwE + .3, ax + (n2.r - .5) * 1.1 + (n3.g - .5) * .5) * (1. - cross_); c = mix(c, vergeC, gr * .95); c = mix(c, vec3(.17, .125, .085), smoothstep(.62, .85, n1.b) * .55);
        } else if (code < 1.5) { // macadam: rolled broken stone
          float st_ = n4.a * .5 + n4.b * .5; c = mix(vec3(.29, .275, .25), vec3(.38, .36, .325), n2.b * .6 + n1.r * .4); c *= .74 + .52 * mix(.5, st_, nearK); c = mix(c, vec3(.31, .25, .185), gut * .6 + .25 * smoothstep(.5, .9, n1.b)); if (uEra < 1.5) c = mix(c, vergeC, smoothstep(hwE - .3, hwE + .3, ax + (n2.r - .5) * .9) * (1. - cross_) * .95);
        } else if (code < 2.5) { float m; c = setts(p, fw, m, tilt); c *= .8 + .35 * n2.g; c = mix(c, vec3(.19, .155, .115), .35 * smoothstep(.5, .85, n2.b)); rR = .75; rS = .05; }
        else { // asphalt
          float age = h11(floor(vS.y) + rank * 3.); vec3 a = uEra < 4.5 ? vec3(.17, .165, .16) : vec3(.125, .125, .128); c = a * (.86 + .3 * n1.g) * mix(1., .72 + .56 * (n4.a * .6 + n4.b * .4), nearK * .8);
          float lane = (1. - cross_) * exp(-pow((abs(ax - hw * .5) - .8) / .35, 2.)); c *= 1. + .10 * lane; c = mix(c, c * .72, exp(-pow((ax - hw * .5) / .3, 2.)) * .35 * (1. - cross_));
          vec2 cell = floor(vec2(p.x / 2.4, p.y / 4.5)); float pt = step(.86, h21(cell + rank)) * (1. - cross_); vec2 pf = abs(fract(vec2(p.x / 2.4, p.y / 4.5)) - .5); c = mix(c, vec3(.085, .085, .088) * (.9 + .3 * n4.a), pt * step(max(pf.x, pf.y), .42 + .06 * n3.r));
          float crack = abs(n2.b - .5) * 2.; crack = smoothstep(.035, .0, crack) * smoothstep(.45, .6, n1.r) * nearK; c *= 1. - .55 * crack;
          c *= 1. - .22 * gut;
          // paint
          float yr = uYear, wear = .55 + .45 * smoothstep(.2, .55, n3.b * .6 + n2.g * .4), e0 = vE.x, e1 = vE.y, ends = min(e0, e1); vec3 white = vec3(.62, .62, .58), yellow = vec3(.62, .40, .05); float pa = 0.; vec3 pc = white;
          if (rank > 2.5 && rank < 7.5 && cross_ < .5 && yr >= 1925.) {
            float open = rank > 5.5 ? 1. : st(ends, 5.2, .1);
            if (oneway < .5) { vec3 cc = yr > 1971. || (yr > 1935. && yr < 1949.) ? yellow : white; float ln = rank > 3.5 && yr > 1960. ? bx(ax, .06, .17, fw.x) : bx(ax, -1., .06, fw.x) * (rank > 3.5 ? 1. : step(fract(p.y / 9.), .4)); if (hw > 2.7) { pa = ln * open; pc = cc; } }
            else if (hw > 3.) { pa = bx(ax, -1., .06, fw.x) * bx(fract(p.y / 12.), 0., .28, fw.y / 12.) * open; }
            if (yr > 1960. && hw > 4.4 && oneway < .5) { float q = bx(ax, 3.3, 3.42, fw.x) * bx(fract(p.y / 12.), 0., .28, fw.y / 12.) * step(6.2, hw) * open; q = max(q, bx(ax, hw - 2.3, hw - 2.2, fw.x) * open * (rank < 5.5 ? 1. : 0.)); if (q > pa) { pa = q; pc = white; } }
            if (rank > 5.5 && yr > 1955.) { float q = bx(ax, hw - .6, hw - .47, fw.x); if (q > pa) { pa = q; pc = p.x < 0. && oneway > .5 ? yellow : white; } }
          }
          if (rank > 1.5 && rank < 5.5 && cross_ < .5 && yr >= 1950.) {
            float cw = bx(ends, 1.0, 3.9, fw.y), pat; if (yr < 1990.) pat = max(bx(ends, 1., 1.2, fw.y), bx(ends, 3.7, 3.9, fw.y)); else pat = bx(fract(p.x / 1.1 + .25), 0., .45, fw.x / 1.1);
            float q = cw * pat * (rank > 2.5 || h11(floor(vS.y)) > .4 || yr > 1990. ? 1. : 0.) * step(ax, hw - .3); if (q > pa) { pa = q; pc = white; }
            float side = e1 < e0 ? step(p.x, 0.) : step(0., p.x); if (oneway > .5) side = e1 < e0 ? 1. : 0.; q = bx(ends, 4.7, 5.05, fw.y) * side * step(ax, hw - .2); if (q > pa) { pa = q; pc = white; }
          }
          c = mix(c, pc, pa * wear * .88); rR = mix(.93, .7, pa); rS = .035;
          float mh = length(vec2(p.x - hw * .35, fract(p.y / 47.) * 47. - 20.)); if (rank > 1.5 && hw > 2.5 && cross_ < .5) { float disk = 1. - st(mh, .34, fw.y); c = mix(c, vec3(.075, .07, .065) * (.8 + .5 * step(.5, fract(p.x * 14.)) * step(.5, fract(p.y * 14.))), disk); }
        }
        bed = 1.;
      } else if (part < 1.5) { // sidewalk: p.x is the distance from the curb
        float kerb = 1. - st(p.x, .16, fw.x);
        vec3 grass = vergeC;
        if (!walkIn) { float path_ = smoothstep(.75, .2, abs(p.x - hw * .55) + (n2.g - .5) * .5); c = mix(grass, mix(vec3(.27, .21, .145), vec3(.35, .28, .20), n3.b), path_); }
        else if (uEra < 1.5) { c = mix(vec3(.29, .235, .17), vec3(.36, .31, .24), n3.b) * (.8 + .4 * mix(.5, n4.a, nearK)); if (rank > 3.5) { vec2 q = vec2(p.y / .1 + .5 * mod(floor(p.x / .2), 2.) * 2., p.x / .2); vec2 f = fract(q); c = vec3(.255, .13, .095) * (.7 + .6 * h21(floor(q))) * (1. - .5 * (1. - bx(f.x, .06, .94, fw.y / .1) * bx(f.y, .04, .96, fw.x / .2)) * (1. - smoothstep(.03, .1, fw.y))); } }
        else { float k = h11(floor(vS.y) + rank); bool br = uEra < 3.5 && k < .35;
          if (br) { vec2 q = vec2(p.y / .1, p.x / .2 + .5 * mod(floor(p.y / .1), 2.)); vec2 f = fract(q); float fd = 1. - smoothstep(.03, .1, max(fw.x, fw.y)); c = vec3(.27, .14, .105) * mix(1., .7 + .6 * h21(floor(q)), fd) * (1. - .5 * (1. - bx(f.x, .06, .94, fw.y / .1) * bx(f.y, .04, .96, fw.x / .2)) * fd); }
          else { float sl = 1.5; vec2 id = vec2(floor(p.y / sl), floor(p.x / 1.6)); float j = min(abs(fract(p.y / sl + .5) - .5) * sl, 9.); c = vec3(.41, .40, .37) * (.86 + .2 * h21(id + floor(vS.y))) * (.9 + .2 * n2.b); c *= mix(1., .82 + .36 * (n4.a * .5 + n3.a * .5), nearK * .6); c *= 1. - .5 * bx(j, -1., .009, fw.y); c = mix(c, c * .72, smoothstep(.6, .85, n2.r) * .5);
            if (uEra > 4.5 && h21(id + 3.) > .93) c = vec3(.15) * (.85 + .3 * n4.a); } rR = .9; }
        if (rank < 2.5 && walkIn) { float strip = smoothstep(.0, .12, p.x - .16) * (1. - smoothstep(.0, .12, p.x - .62)); if (h11(floor(vS.y) * 1.7) > .45) c = mix(c, grass * .9, strip * .9); }
        vec3 gran = vec3(.40, .39, .38) * (.8 + .4 * n4.a) * (1. - .5 * bx(fract(p.y / 2.), 0., .006, fw.y / 2.)); if (walkIn) c = mix(c, gran, kerb);
      } else if (part < 2.5) { if (!walkIn) rN = vec3(0., 1., 0.); c = !walkIn ? vergeC * 1.25 : vec3(.33, .325, .315) * (.75 + .4 * n4.a); c *= .8; }
      else if (part < 3.5) { c = mix(vec3(.12, .165, .045), vec3(.185, .21, .075), n3.g); }
      else if (part < 4.5) { // paths
        if (code < .5) { c = mix(vec3(.30, .24, .165), vec3(.38, .32, .235), n2.b) * (.8 + .4 * mix(.5, n4.a, nearK)); float gr = smoothstep(hw - .7, hw, ax + (n3.g - .5) * .7); c = mix(c, mix(vec3(.12, .16, .045), vec3(.2, .22, .08), n3.g), gr); } else c = uYear > 1990. && h11(floor(vS.y)) < .4 ? vec3(.38, .37, .345) * (.88 + .2 * n2.b) : vec3(.15, .15, .15) * (.85 + .35 * n1.g) * (.8 + .4 * mix(.5, n4.a, nearK)); }
      else if (part < 5.5) { // bridge masonry and concrete
        if (uEra < 3.5) { vec2 sz = vec2(.9, .42), q = vec2(p.y / sz.x + .5 * mod(floor(p.x / sz.y), 2.), p.x / sz.y), f = fract(q); c = vec3(.31, .295, .27) * (.75 + .5 * h21(floor(q))); c *= 1. - .5 * (1. - bx(f.x, .02, .98, fw.y / sz.x) * bx(f.y, .04, .96, fw.x / sz.y)); }
        else { c = vec3(.40, .39, .365) * (.8 + .3 * n2.b); c *= 1. - .35 * smoothstep(.55, .9, texture2D(uNoise, vec2(p.y / 3., p.x / 20.)).b); } }
      else { c = vec3(.13, .16, .15) * (.85 + .3 * n3.g); rR = .55; }
      float sn = smoothstep(.3, .6, uSnow * smoothstep(.3, .8, vNN.y) + (n2.g - .5) * .3); float cleared = part < .5 && uEra > 2.5 ? .35 + .4 * smoothstep(.35, .7, n2.b) : .95;
      if (uSnow > 0. && part < .5 && uEra > 4.5 && rank > 2.5) { cleared = .62 * smoothstep(.42, .8, n2.b + .25 * n1.g + .3 * smoothstep(hw - 2.6, hw - 1., ax)); c *= mix(1., .58, uSnow); rR = mix(rR, .42, uSnow); rS = .05; } // snow.js: plowed and salted, wet with slush
      if (uConf > 0. && part < 4.5) c = confTint(c, 1.);
      diffuseColor.rgb = max(c, vec3(0.));
      vec2 b = bed * nearK * vec2(texture2D(uNoise, w / .31 + vec2(.02, 0.)).b - n4.b, texture2D(uNoise, w / .31 + vec2(0., .02)).b - n4.b) * (code < 1.5 ? 1.1 : .35);
      rN = normalize(rN - vec3(b.x, 0., b.y) + vec3(tilt.x * .18, 0., tilt.y * .18));
    }`,
    fRough: 'roughnessFactor = rR;', fNormal: 'normal = normalize((viewMatrix * vec4(rN, 0.)).xyz);', fSpec: 'material.specularColor = vec3(rS);',
  }, {}, 'roads');
}

export class Roads {
  constructor() { this.tiles = new Map(); this.covers = new Map(); this.group = new THREE.Group(); this.group.name = 'roads'; }
  async load(base) {
    const d = await fetch(base + 'roads.json').then((r) => { if (!r.ok) throw new Error('roads.json ' + r.status); return r.json(); });
    this.roads = (d.roads || []).filter((r) => r && r.p && r.p.length >= 6);
    this.grid = new Map(); this.byTile = new Map();
    const ends = new Map();
    this.roads.forEach((r, ri) => {
      r.idx = ri; r.w = r.w || 7; r.ww = walkWidth(r); r.rank = RANK[r.k] ?? 2; const p = r.p, n = p.length / 3;
      const surf = (r.surf && r.surf.length ? r.surf : [[1850, 'dirt'], [1925, 'asphalt']]).slice().sort((a, b) => a[0] - b[0]);
      r.surfAt = (y) => { let s = surf[0][1]; for (const q of surf) if (q[0] <= y) s = q[1]; return Math.max(0, SURFACES.indexOf(s)); };
      r.code = YEARS.reduce((a, y, i) => a + r.surfAt(y) * 4 ** i, 0);
      r.life = [FROM(r.from), TO(r.to)]; r.we = walkEra(r, r.surfAt);
      r.s = new Float32Array(n); for (let i = 1; i < n; i++) r.s[i] = r.s[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]);
      for (let i = 0; i < n - 1; i++) { const pad = r.w / 2 + r.ww + 1, a0 = Math.floor((Math.min(p[i * 3], p[i * 3 + 3]) - pad) / G), a1 = Math.floor((Math.max(p[i * 3], p[i * 3 + 3]) + pad) / G), b0 = Math.floor((Math.min(p[i * 3 + 2], p[i * 3 + 5]) - pad) / G), b1 = Math.floor((Math.max(p[i * 3 + 2], p[i * 3 + 5]) + pad) / G);
        for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const k = a * 100003 + b; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(ri, i); } }
      const m = (n >> 1) * 3, tk = Math.floor(p[m] / TILE) + '_' + Math.floor(p[m + 2] / TILE); let t = this.byTile.get(tk); if (!t) this.byTile.set(tk, t = []); t.push(r);
      for (const e of [0, n - 1]) { const k = p[e * 3].toFixed(1) + ',' + p[e * 3 + 2].toFixed(1); let l = ends.get(k); if (!l) ends.set(k, l = []); l.push({ r, e }); }
    });
    this.easeBridges();
    // point normals, shared where two pieces of one street meet
    for (const r of this.roads) {
      const p = r.p, n = p.length / 3; r.nx = new Float32Array(n); r.nz = new Float32Array(n);
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let ux = 0, uz = 0; for (const [c, d] of [[a, i], [i, b]]) { const dx = p[d * 3] - p[c * 3], dz = p[d * 3 + 2] - p[c * 3 + 2], l = Math.hypot(dx, dz); if (l > 1e-4) { ux += dx / l; uz += dz / l; } } const l = Math.hypot(ux, uz) || 1; r.nx[i] = -uz / l; r.nz[i] = ux / l; }
    }
    for (const l of ends.values()) if (l.length === 2 && l[0].r !== l[1].r) { const [a, b] = l, f = (a.e === 0) === (b.e === 0) ? -1 : 1; const ax = a.r.nx[a.e], az = a.r.nz[a.e], bx = b.r.nx[b.e] * f, bz = b.r.nz[b.e] * f, mx = ax + bx, mz = az + bz, q = Math.hypot(mx, mz); if (q > 1) { a.r.nx[a.e] = mx / q; a.r.nz[a.e] = mz / q; b.r.nx[b.e] = f * mx / q; b.r.nz[b.e] = f * mz / q; } }
    this.mat = material();
    return this.roads;
  }

  // nearest road surface under (x, z). yRef picks between a bridge and what runs below it.
  at(x, z, year, yRef, pad = 0) {
    const l = this.grid.get(Math.floor(x / G) * 100003 + Math.floor(z / G)); if (!l) return null; let best = null, bs = 1e9;
    for (let m = 0; m < l.length; m += 2) {
      const r = this.roads[l[m]]; if (year < r.life[0] || year >= r.life[1]) continue; const p = r.p, i = l[m + 1] * 3, ax = p[i], az = p[i + 2], dx = p[i + 3] - ax, dz = p[i + 5] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6))), ex = x - ax - dx * t, ez = z - az - dz * t, d = Math.sqrt(ex * ex + ez * ez), hw = r.w / 2;
      if (d > hw + (pad || r.ww)) continue; const y = p[i + 1] + (p[i + 4] - p[i + 1]) * t; if (yRef !== undefined && y > yRef + 1.6) continue;
      const s = (yRef === undefined ? -y * 3 * (r.b ? 1 : 0) : Math.abs(y - yRef) * 3) + (d > hw ? 6 : 0) + d * 0.2 - r.rank * 0.3; if (s < bs) { bs = s; best = { road: r, y, d, dir: Math.atan2(-dz, dx), surface: SURFACES[r.surfAt(year)], side: d > hw, cx: ax + dx * t, cz: az + dz * t, width: r.w }; }
    }
    return best;
  }
  // Every road whose driving surface covers a point, other than `self`: {key, list} or null.
  over(x, z, y, self, ux, uz, crossing) {
    const l = this.grid.get(Math.floor(x / G) * 100003 + Math.floor(z / G)); if (!l) return null; let out = null;
    for (let m = 0; m < l.length; m += 2) { const r = this.roads[l[m]]; if (r === self || r.rank < 2 || (out && out.includes(r))) continue; const p = r.p, i = l[m + 1] * 3, ax = p[i], az = p[i + 2], dx = p[i + 3] - ax, dz = p[i + 5] - az, L = Math.hypot(dx, dz) || 1e-6; if (crossing && Math.abs(ux * dz - uz * dx) / L < 0.36) continue; const t = ((x - ax) * dx + (z - az) * dz) / (L * L), c = Math.max(0, Math.min(1, t)), ex = x - ax - dx * c, ez = z - az - dz * c; if (ex * ex + ez * ez > (r.w / 2 - 0.05) ** 2) continue; if (Math.abs(p[i + 1] + (p[i + 4] - p[i + 1]) * c - y) > 2) continue; (out || (out = [])).push(r); }
    if (!out) return null; let top = self; for (const r of out) if (r.rank > top.rank || (r.rank === top.rank && r.w > top.w)) top = r; const code = top === self ? -1 : top.code, key = code + ' ' + out.map((r) => r.life.join('-')).sort().join(); let k = this.covers.get(key); if (!k) this.covers.set(key, k = { list: out.map((r) => r.life), code }); return k;
  }

  // The elevation data has humps and steps where streets meet river bridges. Within 45 m of such a joint no stretch
  // may be steeper than 6 percent: the two ends of a steep stretch are moved toward each other until that is true.
  easeBridges() {
    const node = new Map(), edges = [], get = (r, i) => { const p = r.p, k = p[i].toFixed(1) + ',' + p[i + 2].toFixed(1); let l = node.get(k); if (!l) node.set(k, l = []); let o = l.find((q) => Math.abs(q.y - p[i + 1]) < 0.6); if (!o) l.push(o = { y: p[i + 1], at: [], to: [], d: 1e9, b: 0 }); o.at.push([p, i + 1]); o.b |= r.b ? 1 : 2; return o; };
    for (const r of this.roads) { if (r.rank < 3 || FOOTY.has(r.k) || Math.hypot(r.p[0] - 383, r.p[2] + 840) < 300) continue; if (r.k === 'motorway') { get(r, 0); get(r, r.p.length - 3); continue; } let a = get(r, 0); for (let i = 3; i < r.p.length; i += 3) { const b = get(r, i), L = Math.hypot(r.p[i] - r.p[i - 3], r.p[i + 2] - r.p[i - 1]); if (a !== b && L > 0.05) { const e = { a, b, L }; edges.push(e); a.to.push(e); b.to.push(e); } a = b; } }
    // paths go along with the street at the points they share
    for (const r of this.roads) if (FOOTY.has(r.k)) for (let i = 0; i < r.p.length; i += 3) { const o = (node.get(r.p[i].toFixed(1) + ',' + r.p[i + 2].toFixed(1)) || []).find((q) => Math.abs(q.y - r.p[i + 1]) < 0.6); if (o) o.at.push([r.p, i + 1]); }
    const q = []; for (const l of node.values()) for (const o of l) if (o.b === 3) { o.d = 0; q.push(o); } while (q.length) { const o = q.shift(); for (const e of o.to) { const n = e.a === o ? e.b : e.a, d = o.d + e.L; if (d < 45 && d < n.d) { n.d = d; q.push(n); } } }
    const E = edges.filter((e) => e.a.d < 45 || e.b.d < 45); for (let k = 0; k < 4000; k++) { let worst = 0; for (const e of E) { const dy = e.b.y - e.a.y, x = Math.abs(dy) - e.L * 0.06; if (x <= 0) continue; worst = Math.max(worst, x); const wa = e.a.d < 45 ? 1 : 0, wb = e.b.d < 45 ? 1 : 0, m = Math.sign(dy) * x / (wa + wb); e.a.y += wa * m; e.b.y -= wb * m; } if (worst < 0.01) break; }
    for (const l of node.values()) for (const o of l) if (o.d < 45) for (const [p, i] of o.at) p[i] = o.y;
    // and a path that ends on such a street without sharing a point with it takes the street's height there
    const spots = []; for (const [k, l] of node) if (l.some((o) => o.d === 0)) spots.push(k.split(',').map(Number));
    for (const r of this.roads) if (FOOTY.has(r.k) && !r.b) for (let i = 0; i < r.p.length; i += 3) { const x = r.p[i], z = r.p[i + 2]; if (!spots.some((q) => Math.hypot(q[0] - x, q[1] - z) < 50)) continue; const l = this.grid.get(Math.floor(x / G) * 100003 + Math.floor(z / G)) || []; let best = 1.6, y = null;
      for (let m = 0; m < l.length; m += 2) { const s = this.roads[l[m]]; if (FOOTY.has(s.k)) continue; const p = s.p, j = l[m + 1] * 3, dx = p[j + 3] - p[j], dz = p[j + 5] - p[j + 2], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 2]) * dz) / (dx * dx + dz * dz || 1e-6))), h = p[j + 1] + (p[j + 4] - p[j + 1]) * t; if (Math.hypot(x - p[j] - dx * t, z - p[j + 2] - dz * t) < s.w / 2 && Math.abs(h - r.p[i + 1]) < best) { best = Math.abs(h - r.p[i + 1]); y = h; } } if (y !== null) r.p[i + 1] = y; }
  }

  // Where bridge piers stand. Shared by the drawing code and the boats.
  makePiers(terrain, waterY) {
    const out = []; for (const r of this.roads) { if (!r.b) continue; r.piers = []; const p = r.p, n = p.length / 3, len = r.s[n - 1], foot = FOOTY.has(r.k), th = foot ? 0.5 : 1.15, np = Math.floor(len / 24), o = r.w / 2 + r.ww + (foot ? 0.1 : 0.35);
      for (let k = 1; k <= np; k++) { const s = len * k / (np + 1); let i = 0; while (i < n - 2 && r.s[i + 1] < s) i++; const l = r.s[i + 1] - r.s[i] || 1e-6, t = (s - r.s[i]) / l, q = i * 3, ux = (p[q + 3] - p[q]) / l, uz = (p[q + 5] - p[q + 2]) / l, x = p[q] + (p[q + 3] - p[q]) * t, y = p[q + 1] + (p[q + 4] - p[q + 1]) * t, z = p[q + 2] + (p[q + 5] - p[q + 2]) * t, g = Math.min(terrain.heightIn(terrain.graded, x, z), terrain.heightIn(terrain.gradedOld, x, z)); if (y - th - g < 1.6 || this.at(x, z, 2025, y - 3)) continue; const e = { x, z, nx: -uz, nz: ux, a: o * 0.86, b: foot ? 0.35 : 0.8, y0: g < waterY + 3 ? waterY - 4 : g - 1.5, y1: y - th, from: r.from, to: r.to }; r.piers.push(e); out.push(e); } }
    return out;
  }
  clearance(x, z, year, waterY) {
    const l = this.grid.get(Math.floor(x / G) * 100003 + Math.floor(z / G)); let best = Infinity; if (!l) return best;
    for (let m = 0; m < l.length; m += 2) { const r = this.roads[l[m]]; if (!r.b || year < r.life[0] || year >= r.life[1]) continue; const p = r.p, i = l[m + 1] * 3, dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 2]) * dz) / (dx * dx + dz * dz || 1e-6))); if (Math.hypot(x - p[i] - dx * t, z - p[i + 2] - dz * t) > r.w / 2 + r.ww + 0.4) continue; best = Math.min(best, p[i + 1] + (p[i + 4] - p[i + 1]) * t - (FOOTY.has(r.k) ? 0.5 : 1.15) - waterY); }
    return best;
  }

  buildTile(key, ground, waterY, owned) {
    const list = this.byTile.get(key); if (!list) return null;
    const P = [], N = [], T = [], E = [], L = [], R = [], S = [], I = [];
    let cur, life, code = null;   // code: the surface of the bigger street, inside a crossing
    const v = (x, y, z, nx, ny, nz, u, s, e0, e1, part, x_) => { P.push(x, y, z); N.push(nx, ny, nz); T.push(u, s); E.push(Math.min(e0, 900), Math.min(e1, 900)); L.push(life[0], life[1]); R.push(part, cur.rank, cur.o ? 1 : 0, x_); S.push(code ?? cur.code, cur.w * 50); return P.length / 3 - 1; };
    const strip = (pts, f, flip) => { let a = -1, b = -1; for (const q of pts) { const [c, d] = f(q); if (a >= 0) flip ? I.push(a, b, c, b, d, c) : I.push(a, c, b, b, c, d); a = c; b = d; } };
    for (const r of list) {
      cur = r; const p = r.p, n = p.length / 3, len = r.s[n - 1], hw = r.w / 2, foot = FOOTY.has(r.k); if (len < 0.3) continue;
      const at = (s) => { let i = 0; while (i < n - 2 && r.s[i + 1] < s) i++; const l = r.s[i + 1] - r.s[i] || 1e-6, t = Math.max(0, Math.min(1, (s - r.s[i]) / l)), k = i * 3; const nx = r.nx[i] + (r.nx[i + 1] - r.nx[i]) * t, nz = r.nz[i] + (r.nz[i + 1] - r.nz[i]) * t, q = Math.hypot(nx, nz) || 1; return { s, x: p[k] + (p[k + 3] - p[k]) * t, y: p[k + 1] + (p[k + 4] - p[k + 1]) * t, z: p[k + 2] + (p[k + 5] - p[k + 2]) * t, nx: nx / q, nz: nz / q, ux: (p[k + 3] - p[k]) / l, uz: (p[k + 5] - p[k + 2]) / l }; };
      const span = (a, b) => { const o = [at(a)]; for (let i = 0; i < n; i++) if (r.s[i] > a + 0.05 && r.s[i] < b - 0.05) o.push(at(r.s[i])); o.push(at(b)); return o; };
      const runs = (off, crossing) => { // stretches with the same covering road
        const st = Math.max(2, Math.ceil(len / 0.8)), o = []; let last, a = 0; const test = (s) => { const q = at(s); return this.over(q.x + q.nx * off, q.z + q.nz * off, q.y, r, q.ux, q.uz, crossing); };
        for (let i = 0; i <= st; i++) { const s = len * i / st, k = test(s); if (i === 0) last = k; else if (k !== last) { let lo = len * (i - 1) / st, hi = s; for (let j = 0; j < 5; j++) { const m = (lo + hi) / 2; if (test(m) === last) lo = m; else hi = m; } o.push({ a, b: hi, k: last }); a = hi; last = k; } } o.push({ a, b: len, k: last }); return o; };
      life = r.life;
      // driving surface. side + is to the left of travel in map view; u runs from -hw to hw
      const cr = runs(0, true);   // a path stops where it crosses a street, and goes on behind it
      cr.forEach((c, i) => {
        if (foot && c.k) { let L = [r.life]; for (const k of c.k.list) L = L.flatMap(([a, b]) => minusLife(a, b, k[0], k[1])); for (const l of L) { life = l; strip(span(c.a, c.b), (q) => [v(q.x - q.nx * hw, q.y + 0.03, q.z - q.nz * hw, 0, 1, 0, -hw, q.s, 900, 900, 4, 0), v(q.x + q.nx * hw, q.y + 0.03, q.z + q.nz * hw, 0, 1, 0, hw, q.s, 900, 900, 4, 0)], true); } life = r.life; return; }
        const e0 = c.a > 0 ? 0 : 900, e1 = c.b < len ? 0 : 900, x_ = c.k ? 1 : 0;
        code = c.k && c.k.code >= 0 ? c.k.code : null; strip(span(c.a, c.b), (q) => { const da = c.k ? 0 : e0 + q.s - c.a, db = c.k ? 0 : e1 + c.b - q.s, y = q.y + (foot ? 0.03 : 0.0); return [v(q.x - q.nx * hw, y, q.z - q.nz * hw, 0, 1, 0, -hw, q.s, da, db, foot ? 4 : 0, x_), v(q.x + q.nx * hw, y, q.z + q.nz * hw, 0, 1, 0, hw, q.s, da, db, foot ? 4 : 0, x_)]; }, true); code = null;
      });
      // curbs and sidewalks
      if (r.ww > 0) for (const sg of [-1, 1]) runs(sg * (hw + 0.45), false).forEach((c, ci, all) => {
        let lives = [r.life]; if (c.k) for (const k of c.k.list) lives = lives.flatMap((L) => minusLife(L[0], L[1], k[0], k[1]));
        // An end at a cross street is rounded and comes down to the pavement, in the years when that street is there
        const beside = [all[ci - 1], all[ci + 1]].map((q) => (q && q.k ? q.k.list : [])), when = [...new Set(beside.flat(2))];
        lives = lives.flatMap(([a, b]) => { const t = [a, ...when.filter((y) => y > a && y < b).sort((x, y) => x - y), b], o = []; for (let i = 0; i < t.length - 1; i++) { const f = beside.map((l) => l.some((k) => k[0] <= t[i] && t[i] < k[1])), w = o[o.length - 1]; if (w && w[2] === f[0] && w[3] === f[1]) w[1] = t[i + 1]; else o.push([t[i], t[i + 1], ...f]); } return o; });
        for (const L0 of lives) {
          if (L0[1] <= L0[0]) continue; life = L0; const o = hw + r.ww, near = (off, s) => { const t = (m) => { const q = at(m); return !!this.over(q.x + q.nx * off * sg, q.z + q.nz * off * sg, q.y, r, q.ux, q.uz, false); }; for (let d = 0; d < 7; d += 0.3) for (const e of d ? [-1, 1] : [1]) { const m = s + d * e; if (m < 0.2 || m > len - 0.2) continue; if (t(m - 0.16) !== t(m + 0.16)) return m; } return s; }, cut = (s) => (s <= 0 || s >= len ? [s, s] : [near(hw + 0.02, s), near(o, s)]), A0 = cut(c.a), B0 = cut(c.b), mids = span(c.a, c.b).slice(1, -1), short = Math.min(1, Math.max(0.05, Math.min(B0[0] - A0[0], B0[1] - A0[1])) / 5);
          const edge = (f) => { const a1 = A0[f], b1 = Math.max(a1 + 0.05, B0[f]), da = L0[2] ? EASE : [0], db = L0[3] ? EASE : [0], lo = a1 + da[da.length - 1] * short, hi = b1 - db[db.length - 1] * short; return [...da.map((d) => a1 + d * short), ...mids.map((q) => Math.max(lo, Math.min(hi, q.s))), ...db.map((d) => b1 - d * short).reverse()].map((m) => { const d = Math.min(L0[2] ? (m - a1) / short : 9, L0[3] ? (b1 - m) / short : 9), t = Math.min(1, d / 2), k = d < BEND ? BEND - Math.sqrt(BEND * BEND - (BEND - d) ** 2) : 0; return { ...at(m), h: 0.012 + (CURB - 0.012) * t * t * (3 - 2 * t), hw: hw + k }; }); };
          const inn = edge(0), ext = edge(1), pts = inn.map((q, i) => ({ ...q, e: ext[i] }));
          strip(pts, (q) => [v(q.x + q.nx * q.hw * sg, q.y - 0.12, q.z + q.nz * q.hw * sg, -q.nx * sg, 0, -q.nz * sg, 0, q.s, 0, 9, 2, r.we), v(q.x + q.nx * q.hw * sg, q.y + q.h, q.z + q.nz * q.hw * sg, -q.nx * sg, 0, -q.nz * sg, CURB, q.s, q.h, 9, 2, r.we)], sg > 0);
          strip(pts, (q) => [v(q.x + q.nx * q.hw * sg, q.y + q.h, q.z + q.nz * q.hw * sg, 0, 1, 0, q.hw - hw, q.s, q.h, 9, 1, r.we), v(q.e.x + q.e.nx * o * sg, q.e.y + q.e.h + 0.02, q.e.z + q.e.nz * o * sg, 0, 1, 0, r.ww, q.e.s, q.e.h, 9, 1, r.we)], sg > 0);
          strip(ext, (q) => [v(q.x + q.nx * o * sg, q.y + q.h + 0.02, q.z + q.nz * o * sg, q.nx * sg * 0.5, 0.86, q.nz * sg * 0.5, 0, q.s, q.h, 9, 3, r.we), v(q.x + q.nx * (o + 0.5) * sg, q.y - 0.12, q.z + q.nz * (o + 0.5) * sg, q.nx * sg * 0.5, 0.86, q.nz * sg * 0.5, 0.5, q.s, 0, 9, 3, r.we)], sg > 0);
          // pavement in the rounded corners
          for (const f of [2, 3]) if (L0[f]) strip(f === 2 ? pts.slice(0, EASE.length - 1) : pts.slice(1 - EASE.length), (q) => [v(q.x + q.nx * (hw - 0.05) * sg, q.y + 0.004, q.z + q.nz * (hw - 0.05) * sg, 0, 1, 0, hw * 0.7, q.s, 900, 900, 0, 1), v(q.x + q.nx * (q.hw + 0.02) * sg, q.y + 0.004, q.z + q.nz * (q.hw + 0.02) * sg, 0, 1, 0, hw * 0.7, q.s, 900, 900, 0, 1)], sg > 0);
          // end caps, so a cut sidewalk is not hollow
          for (const [q, d, cap] of c.k ? [] : [[pts[0], -1, 2], [pts[pts.length - 1], 1, 3]]) { if (L0[cap]) continue; const a = v(q.x + q.nx * hw * sg, q.y - 0.1, q.z + q.nz * hw * sg, q.ux * d, 0, q.uz * d, 0, 0, 0, 9, 2, r.we), b = v(q.e.x + q.e.nx * o * sg, q.e.y - 0.1, q.e.z + q.e.nz * o * sg, q.ux * d, 0, q.uz * d, 1, 0, 0, 9, 2, r.we), e = v(q.x + q.nx * hw * sg, q.y + CURB, q.z + q.nz * hw * sg, q.ux * d, 0, q.uz * d, 0, 0.1, CURB, 9, 2, r.we), f = v(q.e.x + q.e.nx * o * sg, q.e.y + CURB + 0.02, q.e.z + q.e.nz * o * sg, q.ux * d, 0, q.uz * d, 1, 0.1, CURB, 9, 2, r.we); if (sg * d > 0) I.push(a, e, b, b, e, f); else I.push(a, b, e, b, f, e); }
        }
      });
      // a retaining wall where the ground falls away beside a raised street
      if (!r.b && !foot && ground) for (const sg of [-1, 1]) { const o = hw + r.ww + (r.ww ? 0.5 : 0), Q = []; for (let i = 0, m = Math.max(1, Math.ceil(len / 3)); i <= m; i++) { const q = at(len * i / m), x = q.x + q.nx * o * sg, z = q.z + q.nz * o * sg; Q.push({ ...q, px: x, pz: z, g: Math.min(ground(x, z), ground(x + q.nx * sg * 0.8, z + q.nz * sg * 0.8)) }); }
        life = r.life; const low = (q) => q.y - q.g > 0.45; for (let i = 0; i < Q.length - 1; i++) if (low(Q[i]) || low(Q[i + 1])) strip([Q[i], Q[i + 1]], (q) => [v(q.px, Math.min(q.g - 0.3, q.y - 0.1), q.pz, q.nx * sg, 0, q.nz * sg, 0, q.s, 9, 9, 5, 0), v(q.px, q.y - 0.02, q.pz, q.nx * sg, 0, q.nz * sg, q.y - q.g, q.s, 9, 9, 5, 0)], sg < 0); }
      life = r.life;
      if (r.b) this.deck(r, at, span, len, hw, foot, v, strip, I, ground, waterY);
    }
    if (owned) { // leave out what a hand-built place draws itself
      let n = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2], part = R[a * 4]; if (part < 5 && owned((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3, part > 0 && part < 4 ? 'sidewalks' : 'roads')) continue; I[n++] = a; I[n++] = b; I[n++] = c; } I.length = n;
    }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry(), A = (n, a, k, C, norm) => g.setAttribute(n, new THREE.BufferAttribute(new C(a), k, norm));
    A('position', P, 3, Float32Array); A('normal', N.map((q) => q * 127), 3, Int8Array, true); A('uv', T, 2, Float32Array); A('aEnds', E, 2, Float32Array); A('aLife', L, 2, Uint16Array); A('aRoad', R, 4, Uint8Array); A('aSurf', S, 2, Uint16Array); g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'roads ' + key; return m;
  }

  deck(r, at, span, len, hw, foot, v, strip, I, ground, waterY) {
    const o = hw + r.ww + (foot ? 0.1 : 0.35), th = foot ? 0.5 : 1.15, pts = span(0, len), H = foot ? 1.1 : 0.95, t = foot ? 0.08 : 0.3, part = foot ? 6 : 5;
    for (const sg of [-1, 1]) {
      const face = (o1, h1, o2, h2, nx, ny, u0, u1, flip) => strip(pts, (q) => [v(q.x + q.nx * o1 * sg, q.y + h1, q.z + q.nz * o1 * sg, q.nx * nx * sg, ny, q.nz * nx * sg, u0, q.s, 9, 9, part, 0), v(q.x + q.nx * o2 * sg, q.y + h2, q.z + q.nz * o2 * sg, q.nx * nx * sg, ny, q.nz * nx * sg, u1, q.s, 9, 9, part, 0)], flip ? sg < 0 : sg > 0);
      face(o, -th, o, H, 1, 0, 0, th + H, true); face(o - t, -0.05, o - t, H, -1, 0, 0, H, false); face(o - t, H, o, H, 0, 1, 0, t, false);
      if (r.ww <= 0) face(hw - 0.05, 0, o - t, 0, 0, 1, 0, 0.3, false);
    }
    strip(pts, (q) => [v(q.x - q.nx * o, q.y - th, q.z - q.nz * o, 0, -1, 0, 0, q.s, 9, 9, 6, 0), v(q.x + q.nx * o, q.y - th, q.z + q.nz * o, 0, -1, 0, o * 2, q.s, 9, 9, 6, 0)], false);
    for (const q of r.piers || []) { const { a, b, y0: g0, y1: top } = q, ux = q.nz, uz = -q.nx; const c = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([m, k]) => [q.x + q.nx * m + ux * k, q.z + q.nz * m + uz * k]); for (let j = 0; j < 4; j++) { const A = c[j], B = c[(j + 1) % 4]; let nx = B[1] - A[1], nz = A[0] - B[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; let f = 1; if (nx * ((A[0] + B[0]) / 2 - q.x) + nz * ((A[1] + B[1]) / 2 - q.z) < 0) { nx = -nx; nz = -nz; f = -1; } const k0 = v(A[0], g0, A[1], nx, 0, nz, 0, 0, 9, 9, 5, 0), k1 = v(B[0], g0, B[1], nx, 0, nz, 0, l, 9, 9, 5, 0), k2 = v(B[0], top, B[1], nx, 0, nz, top - g0, l, 9, 9, 5, 0), k3 = v(A[0], top, A[1], nx, 0, nz, top - g0, 0, 9, 9, 5, 0); if (f > 0) I.push(k0, k2, k1, k0, k3, k2); else I.push(k0, k1, k2, k0, k2, k3); } }
  }

  // build at most one tile per call; drop tiles far behind
  stream(x, z, radius, ground, waterY, owned) {
    let best = null, bd = 1e9; const n = Math.ceil(radius / TILE), ci = Math.floor(x / TILE), cj = Math.floor(z / TILE);
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const k = i + '_' + j; if (!this.byTile.has(k) || this.tiles.has(k)) continue; const d = Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE)); if (d < radius && d < bd) { bd = d; best = k; } }
    for (const [k, m] of this.tiles) { const [i, j] = k.split('_').map(Number), d = Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE)); if (m) m.visible = d < radius; if (d > radius + 900) { if (m) { this.group.remove(m); m.geometry.dispose(); } this.tiles.delete(k); } }
    if (!best) return false;
    const m = this.buildTile(best, ground, waterY, owned); this.tiles.set(best, m); if (m) this.group.add(m); return true;
  }
}
