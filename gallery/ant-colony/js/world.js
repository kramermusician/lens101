// Ground, fluids, chemistry and climate. No graphics in here. Units: cm, seconds, mg, degrees C.
export const TW = 90, TD = 50, DEPTH = 34, CELL = 0.5, GW = 180, GD = 100, NC = GW * GD;
export const X0 = -TW / 2, Z0 = -TD / 2, FRONT = TD / 2;
export const EX = -6, EZ = 23.4;            // nest entrance
export const MIDDEN = { x: 33, z: 12 };     // where the dead are taken
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function RNG(seed) {                 // mulberry32
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function noise2(seed) {
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi); return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v); };
}

// Everything that can lie on the ground. `life` is the half-life in hours of colony time (0 = stays until used).
export const FIELDS = {
  trail: {}, alarm: {}, water: {}, snow: {}, moist: {},
  sugar: { sol: 1 }, honey: {}, cola: { sol: 1, life: 240 }, vinegar: { sol: 1, life: 3 }, boric: { sol: 1, life: 900 },
  alcohol: { sol: 1, life: .3 }, coffee: { sol: 1, life: 60 }, dyeR: { sol: 1, life: 900 }, dyeG: { sol: 1, life: 900 }, dyeB: { sol: 1, life: 900 },
  cinnamon: { life: 140, wash: 1 }, de: { life: 500, wash: 1 }, oleic: { life: 5 }, heat: {},
};
const SOL = Object.keys(FIELDS).filter(k => FIELDS[k].sol);

export const WEATHER = {
  sun: { name: 'Sun', cloud: .12, rain: 0, dT: 2, wind: .15 },
  cloud: { name: 'Cloud', cloud: .75, rain: 0, dT: -1, wind: .3 },
  rain: { name: 'Rain', cloud: .9, rain: .45, dT: -3, wind: .35 },
  storm: { name: 'Storm', cloud: 1, rain: 1, dT: -4, wind: 1 },
  snow: { name: 'Snow', cloud: .85, rain: 0, snow: 1, dT: -2, wind: .25 },
};

export class World {
  constructor(seed) {
    this.seed = seed;
    for (const k in FIELDS) this[k] = new Float32Array(NC);
    this.moist.fill(.35);
    this.H = new Float32Array((GW + 1) * (GD + 1)); this.HB = new Float32Array(this.H.length); this.HC = new Float32Array(NC);
    this.mound = .5;                       // height of the crater rim, grows with digging
    this.base = 24; this.weather = 'sun'; this.wind = .2; this.auto = false; this.autoT = 0;
    this.air = 25; this.top = 24; this.deep = 21; this.hour = 10; this.day = 1; this.light = 1;
    this.cloudNow = .12; this.rainNow = 0; this.snowNow = 0; this.flood = 0; this.acc = 0; this.flip = 0;
    const n = noise2(seed % 9973 + 1);
    for (let j = 0; j <= GD; j++) for (let i = 0; i <= GW; i++) {
      const x = X0 + i * CELL, z = Z0 + j * CELL;
      const calm = smooth(4, 16, Math.hypot(x - EX, z - EZ));
      this.HB[j * (GW + 1) + i] = ((n(x * .07 + 40, z * .07 + 40) - .5) * 3.2 + (n(x * .2, z * .2) - .5) * .9) * (.25 + .75 * calm) + (n(x * .9, z * .9) - .5) * .14;
    }
    this.shape();
  }
  shape() {
    const A = this.mound;
    for (let j = 0; j <= GD; j++) for (let i = 0; i <= GW; i++) {
      const x = X0 + i * CELL, z = Z0 + j * CELL, r = Math.hypot(x - EX, z - EZ), k = j * (GW + 1) + i, w = 1.5 + A * .55;
      let m = r < 14 ? A * Math.exp(-(((r - 2.1) / w) ** 2)) : 0;
      if (r < 1.3) m -= (1 - r / 1.3) * .5;
      this.H[k] = this.HB[k] + m;
    }
    for (let j = 0; j < GD; j++) for (let i = 0; i < GW; i++) { const k = j * (GW + 1) + i; this.HC[j * GW + i] = (this.H[k] + this.H[k + 1] + this.H[k + GW + 1] + this.H[k + GW + 2]) / 4; }
    this.shapeV = (this.shapeV || 0) + 1;
  }
  height(x, z) {
    const u = clamp((x - X0) / CELL, 0, GW - .001), v = clamp((z - Z0) / CELL, 0, GD - .001), i = u | 0, j = v | 0, k = j * (GW + 1) + i, a = u - i, b = v - j, H = this.H;
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + GW + 1] * (1 - a) + H[k + GW + 2] * a) * b;
  }
  idx(x, z) { return clamp((z - Z0) / CELL | 0, 0, GD - 1) * GW + clamp((x - X0) / CELL | 0, 0, GW - 1); }
  tempAt(k) { return this.air + (this.sunny || 0) + this.heat[k]; }
  soilT(y) { const d = Math.max(0, -y); return this.deep + (this.top - this.deep) * Math.exp(-d / 10); }
  each(x, z, r, fn) {
    const i0 = clamp((x - r - X0) / CELL | 0, 0, GW - 1), i1 = clamp((x + r - X0) / CELL | 0, 0, GW - 1), j0 = clamp((z - r - Z0) / CELL | 0, 0, GD - 1), j1 = clamp((z + r - Z0) / CELL | 0, 0, GD - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(X0 + (i + .5) * CELL - x, Z0 + (j + .5) * CELL - z); if (d < r) fn(j * GW + i, 1 - d / r); }
  }
  add(field, x, z, r, amt, max = 1e9) { const F = this[field]; this.each(x, z, Math.max(r, .4), (k, f) => { F[k] = Math.min(max, F[k] + amt * (.35 + .65 * f)); }); }

  // --- climate -----------------------------------------------------------
  climate(dt, ageSec) {
    const h = dt / 3600;
    this.hour = (10 + ageSec / 3600) % 24; this.day = 1 + Math.floor((ageSec / 3600 + 10) / 24);
    if (this.auto) { this.autoT -= h; if (this.autoT <= 0) { this.autoT = 4 + Math.random() * 14; const r = Math.random(); this.weather = this.air < 1 ? (r < .45 ? 'snow' : r < .7 ? 'cloud' : 'sun') : r < .48 ? 'sun' : r < .72 ? 'cloud' : r < .92 ? 'rain' : 'storm'; this.wind = WEATHER[this.weather].wind * (.6 + Math.random() * .8); this.onAuto && this.onAuto(); } }
    const w = WEATHER[this.weather], sun = Math.sin((this.hour - 6) / 12 * Math.PI);
    this.light = smooth(-.12, .35, sun);
    const goal = this.base + w.dT + (sun > 0 ? sun * 3 : -3.5);
    const a = 1 - Math.exp(-h * 3), f = 1 - Math.exp(-dt / 400);
    this.air += (goal - this.air) * Math.max(a, 1 - Math.exp(-dt / 500));
    this.sunny = this.light * (1 - w.cloud) * 5;
    this.top += (this.air + this.sunny * .6 - this.top) * (1 - Math.exp(-h / 2.5));
    this.deep += (this.base - 2 - this.deep) * (1 - Math.exp(-h / 100));
    this.cloudNow += (w.cloud - this.cloudNow) * f; this.rainNow += ((w.rain || 0) - this.rainNow) * f; this.snowNow += ((w.snow || 0) - this.snowNow) * f;
    // ground water creeps up in long rain, then drains
    const wet = this.air > 0 ? this.rainNow : 0;
    this.flood = clamp(this.flood + h * (wet > .7 ? .035 * wet : wet > .3 ? .006 : 0), 0, .8) * Math.exp(-h / (wet > .3 ? 60 : 9));
  }
  // --- chemistry and water ------------------------------------------------
  // dt in colony seconds, mdt in "ant seconds" (trails fade on ant time so they stay readable in time-lapse)
  fields(dt, mdt) {
    const h = dt / 3600, T = this.air, warm = clamp((T + 5) / 25, .1, 2.6), W = this.water, S = this.snow, M = this.moist, HT = this.heat;
    const dry = 1 - Math.exp(-h * (1.6 + warm * 2.2)), rain = this.rainNow > .03 && T > 0 ? this.rainNow : 0, snowing = this.snowNow > .05 ? this.snowNow : 0;
    const pool = .30 * rain, fill = 1 - Math.exp(-h * 9); const heatK = Math.exp(-dt / 420), melt = h * .5, mk = 1 - Math.exp(-h / 5);
    const moistGoal = rain ? .95 : clamp(.36 - (T - 22) * .012, .06, .5);
    const tk = Math.exp(-mdt / 520), ak = Math.exp(-mdt / 45), A = this.alarm, TR = this.trail, V = this.vinegar, C = this.cinnamon, K = this.coffee;
    let wet = 0;
    for (let i = 0; i < NC; i++) {
      HT[i] *= heatK; const t = T + this.sunny + HT[i];
      if (rain && t > 0 && W[i] < pool) W[i] += (pool - W[i]) * fill;
      if (snowing && t < 2.5) S[i] = Math.min(1.6, S[i] + snowing * h * .28);
      if (S[i] > 0 && t > 1) { const q = Math.min(S[i], melt * (t - 1) * .25); S[i] -= q; W[i] += q * .12; }
      if (W[i] > 0) { if (t > 0) { W[i] *= 1 - dry * (HT[i] > 8 ? 1 : .8); } if (W[i] < .0015 && !rain) W[i] = 0; else wet++; if (M[i] < .98) M[i] += (1 - M[i]) * .5 * dry; }
      M[i] += (moistGoal - HT[i] * .01 - M[i]) * mk; if (M[i] < 0) M[i] = 0;
      if (TR[i]) { TR[i] *= tk; const b = V[i] + C[i] + K[i] * .3; if (b > .05) TR[i] *= Math.exp(-mdt * b * .5); if (TR[i] < .004) TR[i] = 0; }
      if (A[i]) { A[i] *= ak; if (A[i] < .004) A[i] = 0; }
    }
    this.wet = wet;
    for (const k in FIELDS) { const life = FIELDS[k].life; if (!life) continue; const F = this[k]; let r = h / life * .69 * (k === 'alcohol' || k === 'vinegar' ? warm : 1); if (FIELDS[k].wash) r += rain * h * .5; const q = Math.exp(-r); if (q > .999999) continue; for (let i = 0; i < NC; i++) if (F[i]) { F[i] *= q; if (F[i] < .002) F[i] = 0; } }
    // alarm spreads through the air
    if (mdt > 0) { this.flip ^= 1; const q = clamp(mdt * .9, 0, .2); for (let j = 1; j < GD - 1; j++) for (let i = 1; i < GW - 1; i++) { const k = j * GW + i; const s = A[k - 1] + A[k + 1] + A[k - GW] + A[k + GW]; if (s > .01) A[k] += (s / 4 - A[k]) * q; } }
    if (wet && T > -1) { const n = dt > 5 ? 4 : 2; for (let i = 0; i < n; i++) this.flow(); }
    // water that reaches the entrance pours in
    let inflow = 0; this.each(EX, EZ - .3, 1, k => { if (W[k] > .4) { inflow += (W[k] - .3) * .4; W[k] *= .7; } });
    if (inflow && !rain) this.flood = Math.min(.8, this.flood + inflow * .012);
  }
  flow() {
    const W = this.water, HC = this.HC; this.flip ^= 1; const f = this.flip, sols = SOL.filter(s => this.has(s)).map(s => this[s]);
    for (let q = 0; q < NC; q++) {
      const k = f ? q : NC - 1 - q; let w = W[k]; if (w < .035) continue;
      const i = k % GW, j = (k / GW) | 0;
      for (let d = 0; d < 4; d++) {
        const n = d === 0 ? (i > 0 ? k - 1 : -1) : d === 1 ? (i < GW - 1 ? k + 1 : -1) : d === 2 ? (j > 0 ? k - GW : -1) : (j < GD - 1 ? k + GW : -1);
        if (n < 0) continue; const diff = HC[k] + w - HC[n] - W[n]; if (diff < .012) continue;
        const m = Math.min((w - .03) * .3, diff * .22); if (m <= 0) continue; const r = m / w;
        W[k] -= m; W[n] += m; w -= m; for (const s of sols) { const t = s[k] * r; s[k] -= t; s[n] += t; }
        if (w < .035) break;
      }
    }
  }
  has(k) { // refreshed now and then so empty fields cost nothing
    this._h ||= {}; const e = this._h[k]; if (e && e.n-- > 0) return e.v; const F = this[k]; let v = false; for (let i = 0; i < NC; i++) if (F[i] > .001) { v = true; break; } this._h[k] = { v, n: 8 }; return v;
  }
  touch() { this._h = {}; }
  sweet(k) { return this.sugar[k] + this.honey[k]; }
  repel(k) { const w = this.water[k], t = this.air + this.sunny + this.heat[k]; return this.vinegar[k] * 1.1 + this.cinnamon[k] * .9 + this.coffee[k] * .25 + this.de[k] * .25 + this.alcohol[k] * .35 + (w > .16 ? (w - .16) * 5 : 0) + (t > 44 ? (t - 44) * .12 : 0) + this.snow[k] * .5; }
  total(k) { let s = 0; const F = this[k]; for (let i = 0; i < NC; i++) s += F[i]; return s; }

  save() {
    const o = { base: this.base, weather: this.weather, wind: this.wind, auto: this.auto, autoT: this.autoT, air: this.air, top: this.top, deep: this.deep, flood: this.flood, mound: this.mound, cloudNow: this.cloudNow, rainNow: this.rainNow, snowNow: this.snowNow, f: {} };
    for (const k in FIELDS) { // sparse: [start, values...] runs, 3 significant digits
      const F = this[k], out = []; let run = null;
      for (let i = 0; i < NC; i++) { if (k === 'moist') { if (i % 4 === 0) (run ||= (out.push([0]), out[0])).push(+F[i].toFixed(2)); continue; } if (F[i] > .003) { if (!run) out.push(run = [i]); run.push(+F[i].toPrecision(3)); } else run = null; }
      if (out.length) o.f[k] = out;
    } return o;
  }
  load(o) {
    for (const k in o) if (k !== 'f') this[k] = o[k];
    for (const k in o.f) if (this[k]) { this[k].fill(0); for (const r of o.f[k]) for (let q = 1; q < r.length; q++) { if (k === 'moist') this[k].fill(r[q], (q - 1) * 4, q * 4); else this[k][r[0] + q - 1] = r[q]; } }
    this.shape(); this.touch();
  }
}
