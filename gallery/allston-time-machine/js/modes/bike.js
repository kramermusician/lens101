// Riding the machine of the year: a velocipede, a safety bicycle, a cruiser, a ten-speed, a share bike. In 1850 there were
// no pedal bicycles here, so you ride a horse. You cannot fall: on a steep hill you get off and push, at walking pace.
// W pedals, S brakes, A and D lean and turn, Shift pedals hard, E rings the bell, Q and R change gear, X changes the machine, V the view.
import * as THREE from 'three';
import { BIKES, MAKE } from '../models/road.js';
import { drop } from '../models/kit.js';
import { Rig, onRoad, stepOff, sound, chase, lookAround, LampPool } from './drive.js';

const { PI, tan, atan, abs, min, max, sign, sin, cos, sqrt } = Math, clamp = (v, a, b) => min(b, max(a, v)), G9 = 9.81;
// dev = meters per turn of the pedals in each gear; brk = braking in g; fixed = pedals always turn; roll = rolling resistance factor. Typical figures (inferred)
const SPEC = {
  velocipede: { dev: [2.9], brk: 0.13, fixed: true, roll: 3.2, m: 100, note: 'Pedals on the front wheel and hard tires. No gears, and the brake is weak.' }, highWheeler: { dev: [4.1], brk: 0.1, fixed: true, roll: 1.6, m: 92, late: 1877, note: 'It stops badly, so slow down early. This machine came about two years after 1875.' }, safety: { dev: [5], brk: 0.2, fixed: true, roll: 1.2, m: 90, note: 'Two equal wheels and a chain. One gear, and the pedals always turn.' }, safetyStep: { dev: [4.7], brk: 0.2, fixed: true, roll: 1.2, m: 88, note: 'The low frame leaves room for a skirt. One gear.' },
  roadster: { dev: [5.1], brk: 0.3, roll: 1, m: 95, note: 'One gear. Stop pedaling and it coasts.' }, cruiser: { dev: [4.9], brk: 0.34, roll: 1.25, m: 98, note: 'Heavy, with fat tires and one gear.' }, threeSpeed: { dev: [3.9, 5.2, 6.9], brk: 0.38, roll: 0.95, m: 93, note: 'Three gears in the rear hub.' }, tenSpeed: { dev: [3.2, 3.8, 4.5, 5.2, 6, 6.8, 7.6, 8.4], brk: 0.48, roll: 0.75, m: 86, note: 'Low handlebars, light frame, many gears.' }, hybrid: { dev: [2, 2.6, 3.3, 4.1, 5, 6, 7, 8], brk: 0.58, roll: 0.9, m: 88, note: 'Low gears make hills easy.' },
  shareBike: { dev: [2.6, 3.4, 4.4, 5.6], brk: 0.5, roll: 1.1, m: 104, note: 'A shared bicycle: heavy, steady, with low gears.' }, cityBike: { dev: [2.6, 3.4, 4.4, 5.6, 7], brk: 0.62, roll: 0.95, m: 102, assist: 230, note: 'An electric motor helps you up to 32 km/h.' }, saddleHorse: { horse: true, brk: 0.24, m: 500, go: 3.7, fast: 7, note: '' },
};
const RES = { asphalt: 0.006, macadam: 0.013, cobble: 0.02, dirt: 0.022, grass: 0.045 };
export class BikeSim {
  constructor(G, id, u) { this.id = id; this.p = SPEC[id] || SPEC.hybrid; this.horse = !!this.p.horse; this.rig = new Rig(G, u.length, this.horse ? 0.7 : 0.6, this.horse ? 1.35 : u.length * 0.6); this.lean = 0; this.pedal = 0; this.gear = this.p.dev ? this.p.dev.length >> 1 : 0; this.auto = true; this.pushing = false; this.work = 0; }
  step(dt, c) { for (let r = min(dt, 0.4); r > 1e-6;) { const h = min(r, 0.0334); this.sub(h, c); r -= h; } }
  sub(dt, c) {
    const R = this.rig, p = this.p, s = R.surface(), v = max(0, R.v), snow = !!R.G.snow, g = s.grip * G9; this.surf = s; this.pushing = false; let a = 0; const go = max(0, c.go), stop = max(c.brake ? 1 : 0, -min(0, c.go)); const safe = R.care();
    if (this.horse) { const climb = clamp(1 - max(0, R.slope) * 2.8, 0.4, 1), want = stop && v > 0.1 ? 0 : stop ? -0.6 : go > 0.1 ? (c.run ? p.fast : p.go) * go * climb * (snow ? 0.6 : 1) : v > 1.9 ? 1.7 : 0; a = clamp((want - R.v) * 2.2, stop ? -p.brk * G9 : -0.9, c.run ? 1.8 : 1.3); R.v += a * dt; if (abs(R.v) < 0.04 && !want) R.v = 0; }
    else {
      const res = (RES[s.kind] * p.roll + min(0.09, s.deep * 0.25)) * G9 + (v > 0 ? 0.36 * v * v / p.m : 0), P = go * (c.run ? 330 : 135), leg = (c.run ? 620 : 330) * go, force = (d) => (v / d > 2.05 ? 0 : min(P / max(v, 0.8), leg * 0.17 * 2 * PI / d * 0.95)); if (this.auto && p.dev.length > 1) { let b = 0, bf = -1; p.dev.forEach((d, i) => { const f = force(d) - (abs(i - this.gear) > 1 ? 3 : 0) - (i === this.gear ? 0 : 1.5) - max(0, v / d - 1.5) * 60; if (f > bf) { bf = f; b = i; } }); if (go) this.gear = b; else { const t = v / 1.3; this.gear = p.dev.reduce((q, d, i) => (abs(d - t) < abs(p.dev[q] - t) ? i : q), 0); } }
      let F = force(p.dev[this.gear]); if (p.assist && go && v < 8.9) F += min(p.assist * go / max(v, 1), 70); a = F / p.m - (v > 0.01 ? res : 0) - G9 * R.slope; if (p.fixed && !go && v > 0.3) a -= 0.25; if (stop) a -= max(min(p.brk * G9, g * 0.9), max(0, -R.slope) * G9 + 0.08 * G9) * stop; if (v < 0.5 && go && a < 0.6) a = max(a, 0.6);
      R.v = max(0, v + a * dt); if (R.v < 0.25 && !go) R.v = 0; if (stop && R.v < p.brk * G9 * dt) R.v = 0; const walk = 1.25 * go; if (go > 0.2 && R.v < walk && R.slope > 0.02) { R.v = min(walk, v + 0.9 * dt); this.pushing = v < 1.35 && R.slope > 0.05; } if (stop && v < 0.05 && !go) R.v = -0.5 * stop; // walk it backward
      this.work = go && !this.pushing ? 1 : 0; }
    this.held = false; if (abs(R.v) > safe) { R.v = sign(R.v) * safe; this.held = true; } const lat = min(g * 0.62, this.horse ? 2.6 : 4), lim = min(this.horse ? 0.7 : 0.62, atan(R.wb * lat / max(0.5, R.v * R.v))), want = -clamp(c.turn, -1, 1) * lim; R.steer += clamp(want - R.steer, -dt * 2, dt * 2) * (abs(R.v) > 6 ? 0.7 : 1); const d0 = R.dist; R.move(dt);
    const turn = R.v * R.v * tan(R.steer) / R.wb; this.lean += (clamp(atan(turn / G9), -0.62, 0.62) * (this.horse ? 0.25 : 1) - this.lean) * min(1, dt * 7); if (this.horse || p.fixed || this.work) this.pedal += R.dist - d0;
  }
}

let S = null, bike = null, pool = null;
const choices = (G) => { const L = BIKES[G.year].ride.slice(); if (G.year === 1875) L.splice(1, 0, 'highWheeler'); return L; };
const mode = {
  id: 'bike', name: 'Bike', keys: 'W pedal, S brake, A D turn, Shift pedal hard, F bell, R Z gears up and down, X change machine, V view',
  timeTraveler: () => false, label: (y) => (y === 1850 ? 'Ride a horse' : 'Bike'),
  enter(G) { const o = S; S = { third: o ? o.third : true, lookH: 0, lookP: G.shot ? (G.params.pitch ?? 0) : 0, idle: 9, back: 1, pick: o && o.year === G.year ? o.pick : 0, year: G.year, snow: !!G.snow, noteT: 9, jolt: 0 }; this.build(G); onRoad(G, S.sim.rig, (e) => !e.svc); this.sync(G, 0); },
  build(G) { const L = choices(G), id = L[S.pick % L.length], old = S.sim && S.sim.rig; drop(bike); pool?.dispose(); bike = MAKE[id](THREE, { lod: 0, ...(id === 'saddleHorse' ? { year: G.year } : { rider: { winter: !!G.snow } }) }); G.scene.add(bike); const u = bike.userData; S.sim = new BikeSim(G, id, u); S.id = id; S.list = L; if (old) S.sim.rig.place(old.x, old.z, old.h, old.y); S.people = []; bike.traverse((q) => { if (q.userData.rig) S.people.push(q); }); pool = new LampPool(G.year < 1950 ? 7 : 10, 3.4, G.year > 2010 ? 0xe8f0ff : 0xffd9a0, S.sim.horse || G.year < 1890 ? 0 : 0.3); G.scene.add(pool.mesh); G.player.body = { L: u.length, w: S.sim.rig.w, get rig() { return S.sim && S.sim.rig; } };
    S.note = S.sim.horse ? (G.year === 1850 ? 'You ride a horse. There were no pedal bicycles here in 1850.' : 'You ride a horse.') + ' W trots, Shift goes faster, S slows down.' : u.label[0].toUpperCase() + u.label.slice(1) + '. ' + S.sim.p.note; S.noteT = 9; },
  exit(G) { drop(bike); bike = null; pool?.dispose(); pool = null; if (S && S.sim) stepOff(G, S.sim.rig); delete G.player.body; delete G.player.bike; },
  update(dt, input, G) {
    if (S.year !== G.year || S.snow !== !!G.snow) { const r = S.sim.rig; S.snow = !!G.snow; S.year = G.year; S.pick = 0; Object.assign(G.player, { x: r.x, z: r.z, h: r.h }); S.sim = null; this.build(G); onRoad(G, S.sim.rig, (e) => !e.svc); } const m = S.sim, r = m.rig; if (input.view) { S.third = !S.third; S.cd = undefined; } if (input.hit('KeyX')) { S.pick++; this.build(G); return; } if (input.use) { sound(m.horse ? 'harness' : 'bell'); G.people?.alert(r.x, r.z, r.h); }
    if (m.p.dev && m.p.dev.length > 1) { const g = (input.hit('KeyR') ? 1 : 0) - (input.hit('KeyZ') ? 1 : 0); if (g) { m.auto = false; m.gear = clamp(m.gear + g, 0, m.p.dev.length - 1); S.manual = 12; } if (!m.auto && (S.manual -= dt) < 0) m.auto = true; }
    m.step(dt, { go: input.y, turn: input.x, brake: input.held('Space') || input.brake, run: input.run }); lookAround(S, input, dt, abs(r.v) > 0.6); S.noteT -= dt; if (r.curb) { S.jolt = max(S.jolt, r.curb * min(1, abs(r.v) / 3)); r.curb = 0; } S.jolt *= Math.exp(-dt * 6);
    if (S.noteT < 0) { const w = m.pushing ? 'push' : r.hitKind && r.bump > 0.4 ? r.hitKind : m.held && abs(r.v) < 0.5 && input.y > 0 ? 'people' : null; if (w) { S.note = { push: 'Too steep to pedal, so you walk and push.', wall: 'That is a wall. S walks you back.', vehicle: 'A vehicle is in the way.', train: 'A train is passing. Wait here.', water: 'That is the river. S walks you back.', drop: 'Too steep to go on.', edge: 'This is the edge of the map.', people: 'Wait for the people ahead, or ring the bell.' }[w] || ''; S.noteT = 2.5; } else S.note = ''; } this.sync(G, dt);
  },
  sync(G, dt) {
    const m = S.sim, r = m.rig, P = G.player, u = bike.userData, t = G.t || 0, rough = m.surf ? m.surf.rough : 0, sh = min(1, abs(r.v) / 5) * rough, slow = m.horse ? 0 : clamp(1 - abs(r.v) / 2.2, 0, 1); P.x = r.x; P.y = r.y; P.z = r.z; P.h = r.h; P.speed = abs(r.v); const wob = slow * sin(t * 1.7) * 0.018 * (abs(r.v) > 0.1 ? 1 : 0.3); bike.position.set(r.x, r.y + sin(t * 29) * 0.005 * sh + S.jolt * 0.05 * abs(sin(t * 24)), r.z); bike.rotation.set(-m.lean + wob + r.roll * 0.25, r.h, r.pitch, 'YZX'); u.drive({ dist: m.pedal, speed: abs(r.v), steer: clamp(r.steer + wob * 1.5, -0.7, 0.7), t }); if (!m.horse) u.wheels.forEach((w) => { w.rotation.z = -r.dist / w.userData.r; }); for (const q of S.people) q.visible = S.third; pool.update(G.world, r.x, r.y, r.z, r.h, 1);
    P.bike = Object.assign(P.bike || {}, { vehicle: u.label, id: S.id, c: u.c, horse: m.horse, timeTraveler: !!(m.p.late && G.year < m.p.late), tip: S.noteT > 0 ? S.note : '', gear: m.p.dev && m.p.dev.length > 1 ? m.gear + 1 : 0, gears: m.p.dev ? m.p.dev.length : 0, pushing: m.pushing, kmh: Math.round(abs(r.v) * 3.6), mph: Math.round(abs(r.v) * 2.237), slope: +(r.slope * 100).toFixed(1), surface: m.surf ? m.surf.name : '', choices: S.list });
  },
  camera(G) {
    if (G.shot) this.sync(G, 0); const m = S.sim, r = m.rig, u = bike.userData, C = G.camera; if (S.third) { chase(G, S, r, m.horse ? 2.2 : 1.55, (m.horse ? 6 : 4.6) * S.back); return; }
    bike.updateMatrixWorld(); const e = _v.set(...u.eye).applyMatrix4(bike.matrixWorld), h = r.h + S.lookH, p = clamp(S.lookP - 0.1 + r.pitch * 0.7, -1.3, 1.1); C.position.copy(e); C.lookAt(e.x + cos(h) * cos(p), e.y + sin(p), e.z - sin(h) * cos(p)); C.rotateZ(m.lean * 0.45); G.shadowSize = 48; G.focus.set(r.x + cos(h) * 30, r.y, r.z - sin(h) * 30);
  },
};
const _v = new THREE.Vector3();
export const bikeState = () => S;
export default mode;
