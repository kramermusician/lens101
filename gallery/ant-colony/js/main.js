import { World, clamp, EX, EZ, DEPTH, MIDDEN } from './world.js';
import { Nest } from './nest.js';
import { Colony, outdoors } from './colony.js';
import { Ants } from './ants.js';
import { Things, KINDS } from './things.js';
import { View } from './view.js';
import { UI, sound } from './ui.js';
const KEY = 'ant-colony-v1', OPT = 'ant-colony-opts', PAST = 'ant-colony-past', $ = s => document.querySelector(s), MAXPACE = 12;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// One shared state object. Colony time = real time + offset; the start time never changes.
const S = { now: Date.now(), moistDeep: .4, floodY: -DEPTH - 1, storeNode: 0, pick: null, ride: false };
S.addMound = v => { const w = S.world; w.mound = Math.min(2.3, w.mound + v); if (w.mound - (S.ms || 0) > .025) { S.ms = w.mound; w.shape(); S.nest.nodes[0].y = w.height(EX, EZ); } };
let view, ui, offset = 0, acc = 0, mt = 0, slow = 0, plants = 0, last = 0, ready = false, busy = false, saveT = 0;

const G = {
  W: 1, lastW: 1, opt: Object.assign({ hold: false, scent: true, dof: true, snd: false }, read(OPT, {})),
  speed(v) { if (v) this.lastW = v; this.W = v; ui.sync(); this.save(); },
  set(k, v) { this.opt[k] = v; if (view) { view.scent = this.opt.scent; view.dof = this.opt.dof; } write(OPT, this.opt); },
  past: () => read(PAST, []),
  found(o) { // a new start time
    if (ready) { const c = S.colony, p = read(PAST, []); p.push({ name: c.name, species: c.species, start: c.start, age: (S.now - c.start) / 1000, peak: c.peak, born: c.born }); write(PAST, p.slice(-40)); }
    ready = true; const seed = (Math.random() * 1e9) | 0; offset = 0; S.now = Date.now(); build({ seed, colony: { ...o, seed, start: S.now, now: S.now } }); G.W = 1; S.colony.say(`${S.colony.name} is founded.`, 'good'); ui.sync(); this.save(true); ui.cam('all');
  },
  skip(sec) { if (busy || !S.colony || S.colony.dead) return; const c = S.colony, a = { pop: c.pop, born: c.born, died: c.died, t: S.now }; catchUp(sec); offset += sec * 1000; S.now = Date.now() + offset; settle(); ui.report(sec, a, sec > 1e5 ? 'A week later' : 'A day later'); this.save(); },
  save(force) { if (!ready || !S.colony) return; const ok = write(KEY, { v: 1, saved: Date.now(), offset, W: G.W, moistDeep: S.moistDeep, seed: S.world.seed, world: S.world.save(), nest: S.nest.save(), colony: S.colony.save(), things: S.things.save(), corpses: S.ants.corpses.map(b => ({ ...b, by: null })), plants: view.td.map(t => +t.h.toFixed(2)) }); if (!ok && !this.warned) { this.warned = 1; S.colony.say('This browser is not letting the colony be saved.', 'bad'); } },
};

function build(o) { // from scratch or from a save
  S.pick = null; S.ride = false; if (S.things) S.things.clear(); S.world = new World(o.seed); S.floodY = -DEPTH - 1; S.moistDeep = o.moistDeep ?? .4; if (o.world) S.world.load(o.world); S.ms = S.world.mound; S.world.onAuto = () => ui && ui.sync();
  S.nest = new Nest(o.seed, S.world.height(EX, EZ)); if (o.nest) S.nest.load(o.nest); else S.nest.start(o.colony.pop < 100 ? 1 : o.colony.pop < 400 ? 5 : 13);
  S.colony = o.nest ? new Colony(o.colony) : Colony.fresh(o.colony); S.colony.now = S.now; S.ants = new Ants(S); for (let i = 0; i < 16; i++) S.ants.sync(); S.ants.corpses = o.corpses || []; S.ants.think(); S.ants.broodAt = { [S.ants.broodNode]: 1 }; S.ants.queen.node = S.ants.broodNode; S.ants.spot(S.ants.queen, S.nest.nodes[S.ants.broodNode]); S.ants.queen.ox = S.ants.queen.tx; S.ants.queen.oy = 0;
  if (view) { if (S.things.hf) S.things.terrain(); view.shape(); view.species(); view.nV = -1; view.td.forEach((t, i) => { t.h = o.plants ? o.plants[i] ?? .85 : .85; t.cr = 1; }); view.plant(); view.brood(); S.world.climate(1, (S.now - S.colony.start) / 1000); }
  if (S.things && o.things) S.things.restore(o.things); if (ui) { S.colony.onLog = () => ui.logs(); ui.logs(); ui.select(null); }
}
// Coarse simulation for time nobody was watching
function catchUp(sec) {
  const c = S.colony, w = S.world, t0 = S.now, dt = clamp(sec / 1500, 60, 1e6), n = Math.max(1, Math.round(sec / dt)), step = sec / n; w.alarm.fill(0); const spot = S.things.list;
  for (let i = 0; i < n; i++) {
    S.now = t0 + (i + 1) * step * 1000; c.now = S.now; w.climate(step, (S.now - c.start) / 1000); w.touch(); w.fields(step, step); under(step); S.things.live(step); if (i % 10 === 0) view.growPlants(step * 10); if (c.dead) continue;
    const F = outdoors(c, w) * c.pop, sp = c.sp.speed; let sweet = 0; if (w.has('sugar') || w.has('honey')) sweet = w.total('sugar') + w.total('honey'); const foods = spot.filter(t => t.food && t.left > .006); let parts = foods.length + (sweet > 5 ? 1 : 0);
    for (const t of foods) { t.known = clamp((t.known || 0) + F * step / 4e4); const d = Math.hypot(t.x - EX, t.z - EZ), need = (c.want * t.food.c + c.wantP * t.food.p) / (t.food.c + t.food.p + .01), m = Math.min(t.food.c + t.food.p, F / parts * step / (d * 2 / sp + 60 / Math.max(.15, t.access)) * 1.5 * t.known * need), f = t.food.c / (t.food.c + t.food.p + .01), mm = Math.min(m, c.cap); t.food.c -= mm * f; t.food.p -= mm * (1 - f); c.store({ m: mm, c: f, p: 1 - f }, 1); }
    if (sweet > 5) { const m = Math.min(sweet, F / parts * step / 90 * 1.5 * c.want), q = m / sweet, b = w.total('boric') * q; for (const k of ['sugar', 'honey', 'boric', 'cola', 'dyeR', 'dyeG', 'dyeB']) for (let j = 0; j < w[k].length; j++) w[k][j] *= 1 - q; c.store({ m, c: .9, p: 0, tox: b * .12 }, 1); }
    c.step(step, w.soilT(S.nest.nodes[S.ants.broodNode]?.y ?? -10)); S.ants.think(); if (S.nest.job && w.soilT(-8) > 8) { S.nest.dig(step / 3600 * c.pop * .02 * c.sp.dig); S.addMound(step / 3600 * c.pop * 3e-5); }
    for (const b of S.ants.corpses) b.age += step / 86400;
  }
}
function settle() { // bring the visible ants back in line afterwards
  const A = S.ants, L = A.list; for (const a of L) A.drop(a); A.list = []; S.pick = null; S.ride = false; for (let i = 0; i < 16; i++) A.sync(); A.corpses = A.corpses.filter(b => b.age < 25 && !b.by); const n = Math.min(40, Math.round(S.colony.died - (S.lastDied || 0)) / 6 | 0); for (let i = 0; i < n; i++) { const x = MIDDEN.x + (Math.random() - .5) * 5, z = MIDDEN.z + (Math.random() - .5) * 5; A.body(x, S.world.height(x, z), z); A.corpses[A.corpses.length - 1].done = true; A.corpses[A.corpses.length - 1].age = Math.random() * 9; } S.lastDied = S.colony.died; A.think(); A.broodAt = { [A.broodNode]: 1 }; const N = S.nest.nodes[A.broodNode]; A.queen.node = A.broodNode; A.queen.path = []; A.queen.seg = null; A.spot(A.queen, N); A.queen.ox = A.queen.tx; A.queen.oy = 0; A.put(A.queen, N); view.bt = 9;
}
function under(dt) { const w = S.world; let m = 0; for (let i = 0; i < w.moist.length; i += 37) m += w.moist[i]; m /= Math.ceil(w.moist.length / 37); S.moistDeep += (m - S.moistDeep) * (1 - Math.exp(-dt / 36000)); S.floodY = -DEPTH - 1 + w.flood * 40; }

function frame(t) {
  requestAnimationFrame(frame); const real = (t - last) / 1000; last = t; if (busy || real <= 0) return; const dt = Math.min(real, .1);
  if (real > 4 && G.W) { const c = S.colony, a = { pop: c.pop, born: c.born, died: c.died, t: S.now }; busy = true; if (!c.dead) catchUp(real); S.now = Date.now() + offset; settle(); busy = false; if (real > 600) ui.report(real, a); return; } // tab was asleep
  const W = G.W, pace = Math.min(W, MAXPACE), scale = W ? W / pace : 1; offset += (W - 1) * real * 1000; S.now = Date.now() + offset; const c = S.colony, w = S.world; c.now = S.now;
  if (W) { mt += dt * pace; let n = 0; while (mt > .001 && n++ < 14) { const h = Math.min(.1, mt); mt -= h; S.ants.step(h, scale); }
    acc += real; if (acc > .066) { const s = acc * W, m = acc * pace; acc = 0; w.climate(s, (S.now - c.start) / 1000); w.fields(s, m); under(s); S.things.live(s); if (!c.dead) { const d = c.step(s, w.soilT(S.nest.nodes[S.ants.broodNode]?.y ?? -10)); S.ants.pend = Math.min(12, S.ants.pend + d); } S.ants.sync(); }
    slow += dt; if (slow > .7) { slow = 0; S.ants.think(); } plants += dt; if (plants > 1.5) { view.growPlants(plants * W); plants = 0; } }
  S.things.step(dt); ui.act(dt); if (ui.fly) { const f = ui.fly; f.t = Math.min(1, f.t + dt / 1.3); const k = f.t * f.t * (3 - 2 * f.t); view.cam.position.lerpVectors(f.a, f.b, k); view.ctl.target.lerpVectors(f.c, f.d, k); if (f.t >= 1) ui.fly = null; }
  view.frame(dt, G.opt.hold || W > 4000); // very fast time holds the light steady so days do not flicker
  ui.tt = (ui.tt || 0) + dt; if (ui.tt > .25) { ui.tt = 0; ui.tick(); sound.amb(w); } saveT += dt; if (saveT > 8) { saveT = 0; G.save(); }
  G.fps = (G.fps || 60) * .97 + .03 / real; // drop resolution if the machine is struggling
  if (t > 9000 && G.fps < 26 && view.dpr > .9 && t - (G.qt || 0) > 5000) { G.qt = t; view.dpr = Math.max(.9, view.dpr * .8); view.resize(); }
}
async function boot() {
  await Things.load(); const sv = read(KEY, null), good = sv && sv.colony && sv.colony.start; offset = good ? sv.offset : 0; const gap = good ? Math.max(0, (Date.now() - sv.saved) / 1000) : 0; if (good) { if (!sv.W) offset -= gap * 1000; S.now = sv.saved + sv.offset; }
  build(good ? sv : { seed: 7, colony: { pop: 220, seed: 7, name: 'The Colony', start: S.now } }); view = new View(S, $('#stage')); S.things = new Things(S, view.scene); S.things.init(); view.species(); if (good) { S.things.restore(sv.things); view.td.forEach((t, i) => t.h = sv.plants[i] ?? .85); view.plant(); G.W = sv.W; }
  view.scent = G.opt.scent; view.dof = G.opt.dof; ui = new UI(S, view, G); if (G.opt.snd) addEventListener('pointerdown', () => sound.on(G.opt.snd), { once: true });
  S.onImpact = (t, f) => { view.puff(t.x, S.world.height(t.x, t.z), t.z, t.kind.r * .6, Math.round(4 + f * 16)); sound.thud(clamp(f * 1.3, .1, 1), 60 + 160 / (1 + t.body.mass() * .02)); if (f > .3) S.world.add('alarm', t.x, t.z, t.kind.r + 2, .35 * f, 1); }; S.onThunder = () => sound.rumble();
  if (good && G.W && gap > 1) { const c = S.colony, a = { pop: c.pop, born: c.born, died: c.died, t: S.now }; S.lastDied = c.died; if (!c.dead) catchUp(gap); S.now = Date.now() + offset; settle(); if (gap > 120) ui.report(gap, a); if (G.W > 1 && gap > 120) G.W = 1; } S.lastDied = S.colony.died;
  ready = !!good; ui.sync(); ui.tick(); $('#hud').hidden = false; last = performance.now(); requestAnimationFrame(frame); setTimeout(() => $('#load').classList.add('off'), 250); if (!good) ui.fresh(false);
  addEventListener('pagehide', () => G.save()); document.addEventListener('visibilitychange', () => { if (document.hidden) G.save(); });
}
Object.assign(window, { ANT: { S, G, catchUp, get view() { return view; }, get ui() { return ui; } } });
boot().catch(e => { console.error(e); $('#load').innerHTML = '<p>The tank could not be set up. This needs a browser with WebGL 2.</p>'; });
