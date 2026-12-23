// Who is alive, who is on the way, and what is in the larder. Times are colony time.
import { clamp, smooth } from './world.js';
export const SPECIES = {
  niger: { name: 'Black garden ant', latin: 'Lasius niger', color: [.034, .024, .019], gaster: [.022, .017, .015], size: .92, speed: 2.7, opt: 26, max: 42, prot: 1, dig: 1, note: 'Quick, sweet-toothed, happy in ordinary weather.' },
  harvester: { name: 'Red harvester ant', latin: 'Pogonomyrmex barbatus', color: [.42, .11, .035], gaster: [.30, .065, .025], size: 1.12, speed: 3.2, opt: 32, max: 48, prot: 1.1, dig: 1.35, note: 'Loves heat, digs deep, slow in the cold.' },
  carpenter: { name: 'Florida carpenter ant', latin: 'Camponotus floridanus', color: [.50, .20, .06], gaster: [.06, .035, .025], size: 1.28, speed: 3.0, opt: 29, max: 45, prot: 1, dig: .75, note: 'Big and two-toned. Most active after dark.' },
};
export const STAGE = { egg: 10, larva: 12, pupa: 11 };  // days at the ideal temperature
const pr = x => Math.floor(x + Math.random());
export class Colony {
  constructor(o) {
    Object.assign(this, { name: 'The Colony', species: 'niger', seed: 1, pop: 150, queen: true, carb: 0, prot: 0, tox: 0, hunger: 0, recruit: 0, eggs: [], larvae: [], pupae: [], born: 0, died: 0, fed: 0, dug: 0, log: [], causes: {}, peak: 0, lay: 0, dye: [0, 0, 0], dyeA: 0, seen: {}, caf: 0 }, o);
  }
  get sp() { return SPECIES[this.species]; }
  static fresh(o) {
    const c = new Colony(o), n = c.pop; c.carb = n * 9; c.prot = n * 1.6; c.peak = n;
    for (let i = 5; i >= 0; i--) { c.eggs.push({ n: Math.ceil(n * .03 + 1), d: i / 6 }); c.larvae.push({ n: Math.ceil(n * .03 + 1), d: i / 6 }); c.pupae.push({ n: Math.ceil(n * .025 + 1), d: i / 6 }); } return c;
  }
  count(k) { let s = 0; for (const b of this[k]) s += b.n; return s; }
  get brood() { return this.count('eggs') + this.count('larvae') + this.count('pupae'); }
  get cap() { return 60 + this.pop * 38; }
  get want() { return clamp(1.12 - this.carb / this.cap); }
  get wantP() { return clamp(1.1 - this.prot / (20 + this.pop * 5)); }
  say(text, kind = '') { this.log.push({ t: this.now || 0, text, kind }); if (this.log.length > 160) this.log.shift(); this.onLog && this.onLog(this.log[this.log.length - 1]); }
  once(key, text, kind) { if (this.seen[key]) return; this.seen[key] = 1; this.say(text, kind); }
  // T: brood chamber temperature, Tq: how warm the ants are on average. Returns worker deaths.
  step(dt, T) {
    const D = dt / 86400; if (D <= 0) return 0;
    const q10 = clamp(Math.pow(2, (T - 25) / 10), .12, 2.4), need = this.pop * .32 * q10 * D;
    // forage that arrives on its own: seeds on the wind, honeydew
    const wild = T > 9 ? D * Math.min(this.pop, 130) : 0; if (this.carb < this.cap) this.carb += wild * .26; if (this.want > 0) this.prot += wild * .05;
    const ate = Math.min(this.carb, need), short = need > 0 ? 1 - ate / need : 0;
    if (this.tox > 0) { const f = this.carb > 0 ? ate / this.carb : 1, d = this.tox * Math.min(1, f + D * .15); this.dose = (this.dose || 0) + d; this.tox -= d; if (this.tox < .01) this.tox = 0; }
    this.carb -= ate; this.dyeA *= Math.exp(-D / 3);
    this.hunger = clamp(this.hunger + (short > .05 ? short * D / 7 : -D / 1.5));
    if (this.hunger > .3) this.once('hungry' + Math.floor(this.now / 6e8), 'The larder is empty. Workers are going hungry.', 'bad');
    // brood
    const f = T < 13 ? 0 : clamp((T - 13) / 14, 0, 1.1) * (T > 33 ? clamp((38 - T) / 5) : 1), cook = T > 37 ? (T - 37) * .35 * D : 0, freeze = T < 2 ? (2 - T) * .03 * D : 0, loss = Math.min(1, cook + freeze);
    const lNeed = this.count('larvae') * .11 * f * D, lAte = Math.min(this.prot, lNeed); this.prot -= lAte; const lf = lNeed > 0 ? .25 + .75 * lAte / lNeed : 1;
    const grow = (src, days, rate, next) => { for (const b of src) { b.d += D * rate / days; if (loss) b.n = Math.max(0, b.n - pr(b.n * loss)); } while (src.length && (src[0].d >= 1 || src[0].n <= 0)) { const b = src.shift(); if (b.n > 0) next(b.n, b.d); } };
    let out = 0;
    grow(this.pupae, STAGE.pupa, f, n => { out += n; });
    grow(this.larvae, STAGE.larva, f * lf, n => this.pupae.push({ n, d: 0 }));
    grow(this.eggs, STAGE.egg, f, n => this.larvae.push({ n, d: 0 }));
    if (out) { this.pop += out; this.born += out; this.callow = (this.callow || 0) + out; this.once('firstborn', 'The first new workers have hatched since you founded the colony. They are pale and will darken.', 'good'); for (const m of [250, 500, 1000, 2000]) if (this.pop >= m && this.peak < m) this.say(`The colony has reached ${m} workers.`, 'good'); this.peak = Math.max(this.peak, this.pop); }
    if (this.queen && T > 12) {
      this.lay += D * Math.min(34, 2.5 + this.pop * .07) * clamp((T - 12) / 13) * (1 - this.hunger) * (.2 + .8 * clamp(this.prot / (4 + this.pop * .3))) * clamp((3200 - this.pop) / 900);
      if (this.lay >= 3) { const n = Math.floor(this.lay); this.lay -= n; this.eggs.push({ n, d: 0 }); }
    }
    // deaths
    let rate = .0052 * q10 + this.hunger ** 2 * .16 + (T < -1 ? (-1 - T) * .05 : 0) + (T > 40 ? (T - 40) * .4 : 0), cause = this.hunger > .35 ? 'hunger' : T < -1 ? 'cold' : T > 40 ? 'heat' : 'age';
    if (this.dose > 0) { const kill = Math.min(this.dose, this.pop * D * .9 + .02 * this.dose); this.dose -= kill; const n = pr(Math.min(this.pop, kill * 1.4)); if (n) { this.lose(n, 'bait'); this._d = (this._d || 0) + n; this.once('bait', 'Workers are dying of the borax they carried home.', 'bad'); } if (this.dose < .01) this.dose = 0; }
    const n = Math.min(this.pop, pr(this.pop * Math.min(1, rate * D))); if (n) this.lose(n, cause);
    const total = n + (this._d || 0); this._d = 0;
    if (this.pop <= 0 && !this.dead) { this.dead = true; this.queen = false; this.say('The last worker has died. The nest is quiet.', 'bad'); }
    return total;
  }
  lose(n, cause) { n = Math.min(n, this.pop); this.pop -= n; this.died += n; this.causes[cause] = (this.causes[cause] || 0) + n; }
  store(L, scale) {
    const n = L.m * scale; this.carb = Math.min(this.cap * 1.25, this.carb + n * (L.c || 0)); this.prot = Math.min(20 + this.pop * 8, this.prot + n * (L.p || 0)); this.fed += n; if (L.tox) this.tox += L.tox * scale;
    if (L.dye && L.dyeA > .05) { const k = clamp(.02 * scale, 0, .5); for (let i = 0; i < 3; i++) this.dye[i] += (L.dye[i] - this.dye[i]) * (this.dyeA < .1 ? 1 : k); this.dyeA = Math.min(1, this.dyeA + .01 * scale); }
    if (L.caf) this.caf = 1;
  }
  save() { const o = { ...this }; delete o.onLog; return o; }
}
// how much of the colony wants to be outside right now, 0..1
export function outdoors(c, w) {
  const T = w.air + w.sunny * .5, sp = c.sp, cold = smooth(7, 17, T), hot = 1 - smooth(sp.max - 7, sp.max, T), night = c.species === 'carpenter' ? 1.15 - .45 * w.light : .45 + .55 * w.light, rain = 1 - .9 * smooth(.1, .8, Math.max(w.rainNow, w.snowNow * .9));
  return clamp((.1 + .3 * Math.max(c.want, c.wantP * .7) + c.recruit * .3 * (.3 + c.want)) * cold * hot * night * rain, 0, .58);
}
export function speedOf(sp, T) { const o = sp.opt + 7; return T < 3 ? .03 : T > sp.max ? clamp(1.35 - (T - sp.max) * .12, .15, 2) : T < o ? .1 + .95 * Math.pow((T - 3) / (o - 3), 1.15) * 1.25 : 1.3; }
