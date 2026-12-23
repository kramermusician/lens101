// The ground. Elevation is resampled to a fine grid, graded to fit the roads, and drawn by a set of
// identical patches that read their height from a texture. A year change repaints the ground cover
// and reshapes the river bank; the geometry never changes.
import * as THREE from 'three';
import { U, GLSL_NOISE, patch } from './shared.js';
import { FROM, TO, walkWidth, FOOTY, eraIndex, YEARS } from './config.js';

const PN = 32;            // quads per patch side
const alive = (o, y) => FROM(o.from) <= y && y < TO(o.to);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Terrain {
  async load(base, fineCell = 2) {
    const m = await fetch(base + 'terrain.json').then((r) => { if (!r.ok) throw new Error('terrain.json ' + r.status); return r.json(); });
    const raw = new Uint16Array(await fetch(base + 'terrain.bin').then((r) => r.arrayBuffer()));
    if (raw.length < m.w * m.h) throw new Error('terrain.bin is shorter than terrain.json says');
    this.meta = m; this.waterY = m.waterY;
    let f = Math.min(fineCell, m.cell);
    while ((m.w - 1) * m.cell / f + 1 > 4096 || (m.h - 1) * m.cell / f + 1 > 4096) f *= 1.5;
    this.x0 = m.x0; this.z0 = m.z0; this.cell = f;
    this.w = Math.floor((m.w - 1) * m.cell / f) + 1; this.h = Math.floor((m.h - 1) * m.cell / f) + 1;
    this.x1 = this.x0 + (this.w - 1) * f; this.z1 = this.z0 + (this.h - 1) * f;
    this.base = this.upsample(raw, m, f); this.old = null;
    try { // optional: {until, i0, j0, w, h, scale}, int8 differences on the grid of terrain.bin
      const o = await fetch(base + 'terrain_old.json').then((r) => (r.ok ? r.json() : null)); if (o) { const d = new Int8Array(await fetch(base + 'terrain_old.bin').then((r) => r.arrayBuffer())), e = raw.slice(0, m.w * m.h); for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) e[(j + o.j0) * m.w + i + o.i0] += Math.round(d[j * o.w + i] * o.scale / m.scale); this.old = { until: o.until, base: this.upsample(e, m, f) }; }
    } catch (e) { console.warn('terrain_old: ' + e.message); }
    this.graded = this.base;
    this.H = this.base.slice();
  }

  // Catmull-Rom in x, then in z
  upsample(raw, m, f) {
    const W = this.w, H = this.h, sw = m.w, sh = m.h;
    const wts = (n, sn) => {
      const idx = new Int32Array(n * 4), w = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const p = i * f / m.cell, j = Math.min(sn - 1, Math.floor(p)), t = p - j;
        const k = [-0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, 0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3];
        for (let c = 0; c < 4; c++) { idx[i * 4 + c] = Math.min(sn - 1, Math.max(0, j + c - 1)); w[i * 4 + c] = k[c]; }
      }
      return [idx, w];
    };
    const [ix, wx] = wts(W, sw), [iz, wz] = wts(H, sh);
    const tmp = new Float32Array(W * sh);
    for (let r = 0; r < sh; r++) for (let i = 0; i < W; i++) {
      const o = i * 4;
      tmp[r * W + i] = m.offset + m.scale * (raw[r * sw + ix[o]] * wx[o] + raw[r * sw + ix[o + 1]] * wx[o + 1] + raw[r * sw + ix[o + 2]] * wx[o + 2] + raw[r * sw + ix[o + 3]] * wx[o + 3]);
    }
    const out = new Float32Array(W * H);
    for (let j = 0; j < H; j++) {
      const o = j * 4, a = iz[o] * W, b = iz[o + 1] * W, c = iz[o + 2] * W, d = iz[o + 3] * W;
      for (let i = 0; i < W; i++) out[j * W + i] = tmp[a + i] * wz[o] + tmp[b + i] * wz[o + 1] + tmp[c + i] * wz[o + 2] + tmp[d + i] * wz[o + 3];
    }
    return out;
  }

  // Cut and fill: the ground meets each road at the road's height and eases back over a few meters.
  // The elevation is from today. terrain_old holds the difference for the years before the Turnpike
  // was cut, so there are two graded grounds: `graded` is today, `gradedOld` is before `pikeYear`.
  grade(roads) {
    const Y = this.pikeYear = this.old ? this.old.until : 0, seen = (f) => (r) => YEARS.some((y) => f(y) && alive(r, y));
    this.graded = this.gradeOver(this.base, roads.filter(seen((y) => y >= Y))); this.gradedOld = this.old ? this.gradeOver(this.old.base, roads.filter(seen((y) => y < Y))) : this.graded; this.H.set(this.graded);
  }
  gradedFor(year) { return year < this.pikeYear ? this.gradedOld : this.graded; }
  raster(p, R, fn) { // fn(cell, distance, position along the piece 0..1, piece start index, side)
    const { w: W, h: H, cell: f, x0, z0 } = this;
    for (let i = 0; i + 5 < p.length; i += 3) {
      const ax = p[i], az = p[i + 2], dx = p[i + 3] - ax, dz = p[i + 5] - az, l2 = dx * dx + dz * dz || 1e-6;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, ax + dx) - R - x0) / f)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, ax + dx) + R - x0) / f)), j0 = Math.max(0, Math.ceil((Math.min(az, az + dz) - R - z0) / f)), j1 = Math.min(H - 1, Math.floor((Math.max(az, az + dz) + R - z0) / f));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const px = x0 + k * f - ax, pz = z0 + j * f - az, u = Math.max(0, Math.min(1, (px * dx + pz * dz) / l2)), ex = px - dx * u, ez = pz - dz * u, d = Math.sqrt(ex * ex + ez * ez); if (d <= R) fn(j * W + k, d, u, i, dx * pz - dz * px > 0 ? 1 : -1); }
    }
  }
  gradeOver(B, roads) {
    const n = B.length, top = new Float32Array(n), sum = new Float32Array(n), mx = new Float32Array(n);
    for (const r of roads) {
      if (r.b) continue; const foot = FOOTY.has(r.k), hw = r.w / 2 + walkWidth(r) + (foot ? 0.2 : 0.7), R = hw + (foot ? 2.5 : 6), p = r.p, k = foot ? 0.25 : 1;
      this.raster(p, R, (q, d, u, i) => { const w = 1 - smooth(hw, R, d); if (w <= 0) return; const s = w * w * w * w / (0.6 + d * d * 0.12) * k; top[q] += s * (p[i + 1] + (p[i + 4] - p[i + 1]) * u); sum[q] += s; if (w > mx[q]) mx[q] = w; });
    }
    const g = new Float32Array(n); for (let q = 0; q < n; q++) g[q] = mx[q] > 0 ? B[q] + (top[q] / sum[q] - 0.05 - B[q]) * mx[q] : B[q];
    // pavement always wins: where streets of different heights meet, the ground ducks under the lower one
    for (const r of roads) { if (r.b) continue; const foot = FOOTY.has(r.k), hw = r.w / 2 + walkWidth(r) + (foot ? 0.6 : 1.5), p = r.p; this.raster(p, hw + 5, (q, d, u, i) => { const y = p[i + 1] + (p[i + 4] - p[i + 1]) * u - 0.06 + Math.max(0, d - hw) * 0.9; if (g[q] > y) g[q] = y; }); }
    return g;
  }

  height(x, z) { return this.heightIn(this.H, x, z); }
  heightIn(A, x, z) {
    const { w: W, h: H, cell: f } = this;
    let fx = (x - this.x0) / f, fz = (z - this.z0) / f;
    fx = fx < 0 ? 0 : fx > W - 1.001 ? W - 1.001 : fx; fz = fz < 0 ? 0 : fz > H - 1.001 ? H - 1.001 : fz;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, q = j * W + i;
    return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + W] * (1 - u) + A[q + W + 1] * u) * v;
  }

  // River shape for one year. polys = list of rings [x,z,...] (or null to use the elevation as it is).
  setRiver(polys, year) {
    const { w: W, h: H, cell: f, x0, z0, waterY: wy } = this;
    this.H.set(this.gradedFor(year));
    const S = 2, mw = Math.ceil(W / S), mh = Math.ceil(H / S), A = this.H;
    if (polys && polys.length) {
      const cv = this.riverCv || (this.riverCv = document.createElement('canvas'));
      cv.width = mw; cv.height = mh;
      const c = cv.getContext('2d', { willReadFrequently: true });
      c.fillStyle = '#000'; c.fillRect(0, 0, mw, mh);
      c.filter = 'blur(2px)'; c.fillStyle = '#fff';
      c.beginPath();
      for (const ring of polys) {
        for (let i = 0; i < ring.length; i += 2) { const px = (ring[i] - x0) / f / S + 0.5, pz = (ring[i + 1] - z0) / f / S + 0.5; if (i) c.lineTo(px, pz); else c.moveTo(px, pz); }
        c.closePath();
      }
      c.fill('evenodd'); c.filter = 'none';
      const d = c.getImageData(0, 0, mw, mh).data;
      const m = (i, j) => d[(Math.min(mh - 1, j) * mw + Math.min(mw - 1, i)) * 4] / 255;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const q = j * W + i, a = i >> 1, b = j >> 1;
        let v;
        const c0 = d[(b * mw + a) * 4], u = (i & 1) * 0.5, t = (j & 1) * 0.5;
        if (u || t) v = (m(a, b) * (1 - u) + m(a + 1, b) * u) * (1 - t) + (m(a, b + 1) * (1 - u) + m(a + 1, b + 1) * u) * t; else v = c0 / 255;
        if (v < 0.004) { if (A[q] < wy + 0.3) A[q] = wy + 0.3 + (A[q] + 1) * 0.02; continue; }
        const bank = wy + (0.5 - v) * 4.4;
        A[q] = v >= 0.5 ? bank : bank < A[q] ? A[q] + (bank - A[q]) * smooth(0, 0.5, v) : Math.max(A[q], wy + 0.15);
      }
    }
    if (this.tex) this.tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- picture
  build(scene, far) {
    const t = this.tex = new THREE.DataTexture(this.H, this.w, this.h, THREE.RedFormat, THREE.FloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    this.cover = document.createElement('canvas');
    this.cs = Math.max(2, (this.x1 - this.x0) / 4096);
    this.cover.width = Math.round((this.x1 - this.x0) / this.cs); this.cover.height = Math.round((this.z1 - this.z0) / this.cs);
    const ct = this.coverTex = new THREE.CanvasTexture(this.cover);
    ct.anisotropy = 8; ct.generateMipmaps = true; ct.minFilter = THREE.LinearMipmapLinearFilter; ct.flipY = false;
    // a small picture that tints the farm fields; plain gray means no change
    this.tint = document.createElement('canvas'); this.tint.width = 2048; this.tint.height = Math.round(2048 * this.cover.height / this.cover.width);
    this.tintTex = new THREE.CanvasTexture(this.tint); this.tintTex.flipY = false; this.tintTex.anisotropy = 4;
    this.uniforms = {
      uTint: { value: this.tintTex }, uH: { value: t }, uCover: { value: ct },
      uGrid: { value: new THREE.Vector4(this.x0, this.z0, this.cell, 0) },
      uDim: { value: new THREE.Vector4(this.w, this.h, this.x1 - this.x0, this.z1 - this.z0) },
      uWaterY: { value: this.waterY },
    };
    // patch: a grid with a skirt
    const P = [], I = [], n = PN + 3;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = Math.min(PN, Math.max(0, i - 1)), b = Math.min(PN, Math.max(0, j - 1));
      P.push(a / PN, (i === 0 || j === 0 || i === n - 1 || j === n - 1) ? -1 : 0, b / PN);
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; I.push(a, c, b, b, c, d); }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(I);
    this.patches = new THREE.InstancedBufferAttribute(new Float32Array(600 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPatch', this.patches);
    const mat = this.mat = patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
      vPars: `attribute vec3 aPatch; uniform sampler2D uH; uniform vec4 uGrid, uDim; varying vec3 vW;
        float hAt(vec2 p){ return texture2D(uH, ((p - uGrid.xy) / uGrid.z + .5) / uDim.xy).r; }`,
      vNormal: `vec2 wp = aPatch.xy + position.xz * aPatch.z; float e = max(uGrid.z, aPatch.z / ${PN}.);
        objectNormal = normalize(vec3(hAt(wp - vec2(e, 0.)) - hAt(wp + vec2(e, 0.)), 2. * e, hAt(wp - vec2(0., e)) - hAt(wp + vec2(0., e))));`,
      vMain: `transformed = vec3(wp.x, hAt(wp) + position.y * aPatch.z * .06, wp.y); vW = transformed;`,
      fPars: GLSL_NOISE + `varying vec3 vW; uniform sampler2D uCover, uTint; uniform vec4 uGrid, uDim; uniform float uWaterY; float gRough; vec2 gBump;`,
      fColor: /* glsl */`{
        vec2 p = vW.xz;
        vec4 n1 = texture2D(uNoise, p / 170.), n2 = texture2D(uNoise, p.yx / 23. + .3), n3 = texture2D(uNoise, p / 3.1), n4 = texture2D(uNoise, p / .83), n5 = texture2D(uNoise, p.yx / .37 + .4);
        vec3 k = texture2D(uCover, (p - uGrid.xy) / uDim.zw).rgb;
        float out1 = step(uDim.z, abs(p.x - uGrid.x - uDim.z * .5) * 2.) + step(uDim.w, abs(p.y - uGrid.y - uDim.w * .5) * 2.);
        if (out1 > .5) k = vec3(.25, .45, .1);
        float edge = (n2.g - .5) * .55 + (n3.g - .5) * .35;
        vec3 q = smoothstep(.32, .68, k + edge * (1. - abs(k * 2. - 1.))); q.r = smoothstep(.40, .56, k.r + (n3.g - .5) * .10); if (uEra > 2.5) q.b = smoothstep(.36, .60, k.b + (n3.r - .5) * .16);
        float marsh = min(q.g, q.b), hard = q.r, rough1 = q.g * (1. - marsh), dirt = q.b * (1. - marsh);
        float dist = length(vHaze), nearK = 1. - smoothstep(25., 90., dist);
        float clump = n3.b * .3 + n4.b * .3 + n5.b * .4;
        vec3 lawn = mix(vec3(.105, .165, .042), vec3(.175, .235, .062), n1.g * .5 + n2.r * .5);
        lawn = mix(lawn, vec3(.24, .235, .095), smoothstep(.62, .95, n2.b * .7 + n1.b * .3) * .6);
        vec3 mead = mix(vec3(.145, .185, .055), vec3(.30, .27, .11), smoothstep(.2, .85, n1.b * .55 + n2.g * .45));
        mead = mix(mead, vec3(.085, .13, .035), smoothstep(.6, .9, n2.r) * .5);
        vec3 reed = mix(vec3(.21, .20, .075), vec3(.33, .27, .12), n2.g); reed = mix(reed, vec3(.12, .155, .05), smoothstep(.5, .75, n1.r));
        vec3 soil = mix(vec3(.23, .175, .12), vec3(.34, .275, .20), n2.b * .5 + n3.g * .5);
        soil = mix(soil, vec3(.15, .115, .08), smoothstep(.65, .9, n2.g) * .5);
        vec3 lot = uEra < 2.5 ? mix(vec3(.27, .235, .19), vec3(.36, .32, .26), n3.g) : mix(vec3(.135, .135, .135), vec3(.21, .207, .20), n2.g * .6 + n3.g * .4);
        vec3 c = mix(lawn, mead, rough1); c *= mix(vec3(1.), texture2D(uTint, (p - uGrid.xy) / uDim.zw).rgb * 2., step(out1, .5)); c = mix(c, soil, dirt); c = mix(c, lot, hard); c = mix(c, reed, marsh);
        float green = (1. - hard) * (1. - dirt);
        c *= mix(1., mix(.45, 1.5, clump), nearK * mix(.45, .8, green));
        // pebbles and grit up close
        float grit = n4.a; c *= mix(1., .72 + .56 * grit, nearK * .5 * (1. - green));
        // bare bank by the water
        float bank = 1. - smoothstep(.12, .75 + n2.g * .5, vW.y - uWaterY); vec3 mud = vec3(.16, .135, .095);
        c = mix(c, mud * (.8 + .4 * n3.g), bank * .85);
        float sn = smoothstep(.25, .6, uSnow + (n2.g - .5) * .35); c = mix(c, vec3(.82, .86, .92) * (.93 + .1 * n2.r), sn);
        diffuseColor.rgb = c; gRough = mix(1., .92, hard);
        gBump = (vec2(texture2D(uNoise, p / 3.1 + vec2(.012, 0.)).b - n3.b, texture2D(uNoise, p / 3.1 + vec2(0., .012)).b - n3.b) * 1.6 + vec2(texture2D(uNoise, p / .83 + vec2(.012, 0.)).g - n4.g, texture2D(uNoise, p / .83 + vec2(0., .012)).g - n4.g) * 1.3) * nearK * (1. - sn * .7);
      }`,
      fRough: 'roughnessFactor = gRough;',
      fNormal: 'normal = normalize(normal - (viewMatrix * vec4(gBump.x, 0., gBump.y, 0.)).xyz);',
      fSpec: 'material.specularColor *= .4;',
    }, this.uniforms, 'terrain');
    // three replaces fog_vertex with the haze varying, so vHaze is ready for the color code
    const mesh = this.mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    this.far = far;
    this.frustum = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.box = new THREE.Box3();
  }

  // choose patches: small near the camera, large far away
  update(cam) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pm);
    const S = PN * this.cell, arr = this.patches.array; let n = 0;
    const cx = cam.position.x, cz = cam.position.z, cy = Math.max(0, cam.position.y - this.height(cx, cz));
    const visit = (x, z, s) => {
      const dx = Math.max(x - cx, 0, cx - x - s), dz = Math.max(z - cz, 0, cz - z - s), d = Math.hypot(dx, dz, cy * 0.8);
      if (d > this.far) return;
      this.box.min.set(x, -8, z); this.box.max.set(x + s, 90, z + s);
      if (!this.frustum.intersectsBox(this.box)) return;
      if (s > S * 1.01 && d < s * 1.35) { const h = s / 2; visit(x, z, h); visit(x + h, z, h); visit(x, z + h, h); visit(x + h, z + h, h); return; }
      if (n < 600) { arr[n * 3] = x; arr[n * 3 + 1] = z; arr[n * 3 + 2] = s; n++; }
    };
    const R = S * 32;   // 2048 m roots
    for (let i = -3; i < 5; i++) for (let j = -3; j < 4; j++) visit(this.x0 + i * R, this.z0 + j * R, R);
    this.mesh.geometry.instanceCount = n; this.patches.needsUpdate = true;
  }

  // ---------------------------------------------------------------- ground cover
  // red = paved or packed, green = rough grass, blue = bare soil, green + blue = salt marsh
  // parcels: {q: [x, z, ...], k: kind, from, to, rows: [[ax, az, bx, bz], ...]}
  tints(year, parcels) {
    const none = !parcels || year > 1905; if (none && this.plain) return; this.plain = none;
    const c = this.tint.getContext('2d'), k = this.tint.width / (this.x1 - this.x0); c.fillStyle = '#808080'; c.fillRect(0, 0, this.tint.width, this.tint.height);
    if (!none) for (const a of parcels) { if (!alive(a, year)) continue; c.fillStyle = a.tint; c.beginPath(); for (let i = 0; i < a.q.length; i += 2) c.lineTo((a.q[i] - this.x0) * k, (a.q[i + 1] - this.z0) * k); c.fill(); }
    this.tintTex.needsUpdate = true;
  }
  paint(year, land, roads, marsh, footprints, parcels) {
    const c = this.cover.getContext('2d'), k = 1 / this.cs, X = (x) => (x - this.x0) * k, Z = (z) => (z - this.z0) * k;
    const path = (p) => { for (let i = 0; i < p.length; i += 2) { if (i) c.lineTo(X(p[i]), Z(p[i + 1])); else c.moveTo(X(p[i]), Z(p[i + 1])); } c.closePath(); };
    const era = eraIndex(year);
    c.globalAlpha = 1;
    c.fillStyle = ['#00f000', '#00e000', '#00b000', '#007800', '#005000', '#007400', '#007000', '#007000'][era];
    c.fillRect(0, 0, this.cover.width, this.cover.height);
    if (parcels && era < 3) for (const a of parcels) {
      if (!alive(a, year) || a.k === 'pasture') continue; c.fillStyle = { hay: '#00d000', mown: '#006000', plowed: '#0040e0', garden: '#0050a0', orchard: '#00a800', }[a.k]; c.beginPath(); path(a.q); c.fill();
      if (a.rows) { c.strokeStyle = a.k === 'garden' ? '#00a000' : '#0020ff'; c.lineWidth = Math.max(1, 1.8 * k); c.beginPath(); for (const w of a.rows) { c.moveTo(X(w[0]), Z(w[1])); c.lineTo(X(w[2]), Z(w[3])); } c.stroke(); }
    }
    // yards around buildings are worn, and later paved
    if (footprints) { // boxes, because twenty thousand outlined shapes take seconds
      const L = footprints(year), m = era < 2 ? 5 : 9; c.fillStyle = era < 2 ? '#002800' : '#000000'; for (const o of L) c.fillRect(X(o.bb[0] - m), Z(o.bb[1] - m), (o.bb[2] - o.bb[0] + 2 * m) * k, (o.bb[3] - o.bb[1] + 2 * m) * k);
      c.globalAlpha = 0.6; c.fillStyle = era < 3 ? '#003090' : era < 5 ? '#200060' : '#500030'; for (const o of L) c.fillRect(X(o.bb[0] - 1.5), Z(o.bb[1] - 1.5), (o.bb[2] - o.bb[0] + 3) * k, (o.bb[3] - o.bb[1] + 3) * k); c.globalAlpha = 1;
    }
    // Working ground around shops, garages, works and big apartment houses: yard dirt at first, then cinders and
    // packed dirt, then paving, with weeds along the edge. Outlines here, since these stand at every angle.
    if (footprints) {
      const all = footprints(year), busy = new Set(), at = (o) => [Math.floor((o.bb[0] + o.bb[2]) / 100), Math.floor((o.bb[1] + o.bb[3]) / 100)]; for (const o of all) if (o.k === 'shop' || o.k === 'industrial') { const [i, j] = at(o); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) busy.add((i + a) * 100003 + j + b); }
      const L = all.filter((o) => { const A = (o.bb[2] - o.bb[0]) * (o.bb[3] - o.bb[1]); if (o.k === 'shop' || o.k === 'industrial' || (o.k === 'garage' && A > 130) || (o.k === 'apt' && A > 420)) return true; if (A < 200 || /^(house|twofam|triple|row|church|barn|garage)$/.test(o.k || '')) return false; const [i, j] = at(o); return era > 2 && busy.has(i * 100003 + j); }); // schools and halls among shops had paved yards
      const ring = (m, col, a = 1) => { c.globalAlpha = a; c.fillStyle = c.strokeStyle = col; c.lineWidth = 2 * m * k; c.lineJoin = 'bevel'; for (let i = 0; i < L.length; i += 40) { c.beginPath(); for (const o of L.slice(i, i + 40)) path(o.q); c.stroke(); c.fill('nonzero'); } c.globalAlpha = 1; };
      ring(era < 3 ? 9 : 16.5, '#00b000', 0.8); ring(era < 3 ? 7 : 15, ['#0018a0', '#0010b0', '#1000c8', '#3000d0', '#900060', '#e00000', '#ff0000', '#ff0000'][era]);
    }
    const FILL = { park: '#000000', cemetery: '#000800', pasture: '#00ff00', farm: '#00c840', yard: '#4000c0', marsh: '#00ffff', railyard: '#3000ff', parking: '#ff0000', campus: '#000000' };
    const order = { pasture: 0, farm: 1, marsh: 2, park: 3, cemetery: 3, campus: 3, yard: 4, railyard: 4, parking: 5 };
    for (const a of (land || []).filter((q) => alive(q, year) && !(era < 2 && (q.k === 'park' || q.k === 'campus'))).sort((p, q) => (order[p.k] ?? 3) - (order[q.k] ?? 3))) {
      c.fillStyle = FILL[a.k] || '#000000'; c.beginPath(); path(a.p); c.fill();
    }
    if (marsh) { c.fillStyle = '#00ffff'; for (const p of marsh) { c.beginPath(); path(p); c.fill(); } }
    c.lineCap = 'round'; c.lineJoin = 'round';
    const groups = new Map();
    for (const r of roads) {
      if (r.b || !alive(r, year)) continue;
      const s = r.surfAt(year), foot = FOOTY.has(r.k), col = s === 0 ? '#1000ff' : '#ff0000', w = Math.round((r.w + (foot ? -0.6 : walkWidth(r) * 2 * (era < (r.we || 0) ? 0 : 1) - (era < 2 && !foot ? Math.max(0, r.w - 5 - 0.56 * r.rank) : 0))) * 2) / 2, key = col + w;
      let g = groups.get(key); if (!g) groups.set(key, g = { col, w, r: [] }); g.r.push(r);
    }
    for (const g of groups.values()) {
      c.strokeStyle = g.col; c.lineWidth = Math.max(1, g.w * k); c.beginPath();
      for (const r of g.r) for (let i = 0; i < r.p.length; i += 3) { if (i) c.lineTo(X(r.p[i]), Z(r.p[i + 2])); else c.moveTo(X(r.p[i]), Z(r.p[i + 2])); }
      c.stroke();
    }
    this.coverTex.needsUpdate = true;
    this.coverData = null;
  }
  // ground cover at a point, 0..1 each: {hard, rough, soil}
  coverAt(x, z) {
    if (!this.coverData) this.coverData = this.cover.getContext('2d').getImageData(0, 0, this.cover.width, this.cover.height).data;
    const i = Math.min(this.cover.width - 1, Math.max(0, ((x - this.x0) / this.cs) | 0)), j = Math.min(this.cover.height - 1, Math.max(0, ((z - this.z0) / this.cs) | 0)), q = (j * this.cover.width + i) * 4;
    return { hard: this.coverData[q] / 255, rough: this.coverData[q + 1] / 255, soil: this.coverData[q + 2] / 255 };
  }
}
