// Paddling. The boat fits the year: a rowboat, then a canvas canoe, a folding kayak, a fiberglass kayak and
// a plastic one. Q and E (or J and L) pull the left and right blade by hand. W, A, S and D do it for you.
// Leaning (C, or steering at speed) edges the hull and carves a turn. Shift pulls harder, Space holds water.
import * as THREE from 'three';
import { drop } from '../models/kit.js';
import { makeBoat, paddleCraft, PADDLE_DRIVE } from '../models/boats.js';
import { riverOf, moveHull, refloat } from '../river-traffic.js';

const { PI, sin, cos, abs, min, max, hypot, sign, atan2, sqrt } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), RD = 0.4;
const CRAFT = { // mass with paddler kg, c1 c2 drag, side drag, blade grip, blade speed m/s, arm m, stroke s, edge = how well leaning turns it
  rowboat: { m: 190, c1: 9, c2: 13, side: 420, grip: 74, vb: 2.5, arm: 1.5, dur: 1.75, edge: 0.05, row: true }, canoe: { m: 118, c1: 5, c2: 8.5, side: 260, grip: 52, vb: 2.45, arm: 0.62, dur: 1.25, edge: 0.32, single: true },
  folding: { m: 122, c1: 5, c2: 7.5, side: 300, grip: 50, vb: 2.5, arm: 0.72, dur: 1.15, edge: 0.3 }, fiberglass: { m: 98, c1: 5, c2: 9.5, side: 150, grip: 52, vb: 2.5, arm: 0.72, dur: 1.0, edge: 0.6 }, reckayak: { m: 105, c1: 5, c2: 8.5, side: 210, grip: 52, vb: 2.5, arm: 0.74, dur: 1.05, edge: 0.42 },
};
export class KayakSim {
  constructor(id, L) { this.id = id; this.p = CRAFT[id]; this.L = L; Object.assign(this, { x: 0, z: 0, h: 0, vx: 0, vz: 0, r: 0, lean: 0, speed: 0, stroke: null, rest: 1, last: -1, count: 0, oars: { [-1]: null, 1: null }, splash: null, u: 0 }); }
  // c: {left, right (blade by hand), fwd -1..1, turn -1..1 (+ right), run, brake, lean -1..1}
  step(dt, c, cur = [0, 0]) { const n = Math.ceil(dt / 0.0125); this.splash = null; for (let i = 0; i < n; i++) this.sub(dt / n, c, cur); }
  start(side, pow, rev, sweep) { const k = { side, p: 0, pow, rev, sweep: sweep || 0, in: false }; if (this.p.row) this.oars[side] = k; else this.stroke = k; this.last = side; this.count++; return k; }
  choose(c) { // which blade goes next
    const f = c.fwd || 0, t = c.turn || 0, run = c.run ? 1.35 : 1;
    if (this.p.row) { for (const s of [1, -1]) { if (this.oars[s]) continue; const o = this.oars[-s]; let w = 0; if (s > 0 ? c.right : c.left) w = c.fwd < -0.1 ? -1 : 1; else if (abs(f) > 0.1) w = f * (1 - max(0, t * s) * 0.85); else if (abs(t) > 0.1) w = -t * s * 0.8; if (abs(w) > 0.08 && (!o || o.p < 0.03 || (c.left !== c.right && (c.left || c.right)))) this.start(s, abs(w) * run, w < 0); } return; }
    if (this.stroke) return; const L = c.left, R = c.right; if (L || R) { const s = L && R ? -this.last : R ? 1 : -1; this.start(s, run, f < -0.1, 0.35); return; }
    if (abs(f) > 0.1) { if (this.p.single) { const s = abs(t) > 0.3 ? (f > 0 ? -sign(t) : sign(t)) : this.count % 7 === 6 ? -this.last : this.last; this.start(s, abs(f) * run, f < 0, abs(t) > 0.3 ? 0.9 : -1); } else { const s = -this.last, want = -t * s * sign(f); this.start(s, abs(f) * run * (1 + 0.35 * want), f < 0, want * 0.9); } }
    else if (abs(t) > 0.1) { const fast = abs(this.u) > 0.75; if (fast) this.start(-sign(t), 0.55 * run, false, 1.3); else { const s = -this.last; this.start(s, 0.75, s === sign(t), 1.1); } }
  }
  blade(k, u, dt, dur) { // force along the hull and turning moment for one blade
    const P = this.p, D = P.row ? RD : PADDLE_DRIVE; k.p += dt / dur; if (k.p >= D) { if (k.in) { this.splash = { side: k.side, k: k.pow }; k.in = false; } return [0, 0]; } k.in = true; const q = k.p / D, dir = k.rev ? -1 : 1, slip = max(0, P.vb * sqrt(k.pow) - u * dir), F = min(P.row ? 230 : 150, P.grip * slip * slip) * sin(PI * q) * (P.row ? 0.5 : 1) * dir; const arm = k.sweep < -0.5 ? 0.05 : P.arm * (1 + 0.8 * max(0, k.sweep)) * (1 - 0.6 * max(0, -k.sweep)); return [F * (1 - 0.3 * max(0, k.sweep)), F * arm * k.side];
  }
  sub(dt, c, cur) {
    const P = this.p, ch = cos(this.h), sh = sin(this.h), wx = this.vx - cur[0], wz = this.vz - cur[1]; let u = wx * ch - wz * sh, v = wx * sh + wz * ch, F = 0, M = 0; this.choose(c); const dur = P.dur * (c.run ? 0.86 : 1);
    if (P.row) { for (const s of [1, -1]) { const k = this.oars[s]; if (!k) continue; const [f, m] = this.blade(k, u, dt, dur); F += f; M += m; if (k.p >= 1) this.oars[s] = null; } } else if (this.stroke) { const [f, m] = this.blade(this.stroke, u, dt, dur); F += f; M += m; if (this.stroke.p >= 1) this.stroke = null; }
    const busy = P.row ? this.oars[1] || this.oars[-1] : this.stroke; this.rest += ((busy ? 0 : 1) - this.rest) * min(1, dt * (busy ? 9 : 3));
    const want = clamp((c.lean || 0) + (abs(u) > 0.6 && !(c.left || c.right) ? (c.turn || 0) * 0.75 : 0), -1, 1); this.lean += (want - this.lean) * min(1, dt * 4);
    const uh = 1.25 * sqrt(this.L * 0.92), w = min(1.6, abs(u) / uh); F -= u * (P.c1 + P.c2 * abs(u)) + sign(u) * P.m * 0.28 * w ** 6 + (c.brake ? u * 95 : 0); const S = -v * (25 + P.side * abs(v));
    const du = F / P.m * dt; u += du; v += clamp(S / P.m * dt, -abs(v), abs(v));
    // turning: blade, edged hull, and the water holding the ends. + = left
    const I = P.m * this.L * this.L / 14, edge = -this.lean * P.edge * u * abs(u) * P.m * 0.42, brake = c.brake && abs(c.turn || 0) > 0.1 ? -c.turn * u * 60 : 0; this.r += (M + edge + brake) / I * dt; const kr = (28 + 46 * abs(u)) * (1 - 0.45 * abs(this.lean)) * (this.L / 3.7) ** 2.4, kq = 95 * (this.L / 3.7) ** 3; this.r /= 1 + (kr + kq * abs(this.r)) / I * dt;
    this.vx = cur[0] + u * ch + v * sh; this.vz = cur[1] - u * sh + v * ch; this.u = u; this.v = v; this.speed = hypot(u, v);
  }
  look() { if (this.p.row) { const a = this.oars[-1], b = this.oars[1], f = (k) => (k ? (k.rev ? 1 - k.p * (1 - 1e-3) : k.p) : 0.75); this.rl = (this.rl ?? 1) + ((a ? 0 : 1) - (this.rl ?? 1)) * 0.16; this.rr = (this.rr ?? 1) + ((b ? 0 : 1) - (this.rr ?? 1)) * 0.16; return { pl: f(a), pr: f(b), restL: this.rl, restR: this.rr }; } const k = this.stroke; if (k) this.lastK = k; const q = this.lastK; return { p: k ? k.p : 0.999, side: q ? q.side : 1, rev: q ? q.rev : false, rest: this.rest }; }
}

let S = null, boat = null;
const scrap = () => { if (boat) drop(boat, [boat.userData.hull.geo, boat.userData.hull.lidGeo]); boat = null; };   // hulls are cached
const HELP = { rowboat: 'You row with your back to the bow. Hold W to row. Q and E pull one oar each.', canoe: 'Hold W to paddle. Q and E paddle on the left or the right.', kayak: 'Hold W to paddle. Q and E pull the left and right blade.' };
const eyeOf = () => { const H = boat.userData.hull; return new THREE.Vector3(S.id === 'rowboat' ? 0.1 : H.sx !== undefined ? H.sx + 0.06 : -1.32, H.seat + 0.84, 0); };
const mode = {
  id: 'kayak', name: 'Kayak', timeTraveler: () => false, keys: 'W S paddle, A D turn, Q E left and right blade, Shift harder, Space hold water, C lean, V view',
  enter(G) {
    const R = riverOf(G), P = G.player, id = paddleCraft(G.year), prev = S; scrap(); boat = makeBoat(id, { year: G.year, seed: 5 }); G.scene.add(boat); const u = boat.userData;
    S = { sim: new KayakSim(id, u.length), id, L: u.length, B: u.beam, third: prev ? prev.third : true, lookH: 0, lookP: 0, cam: null, year: G.year, trail: 0, dist: 5.2, note: HELP[id] || HELP.kayak, noteT: 9, bob: 0 };
    const s = S.sim, spot = R.nearest(P.x, P.z, 7) || { x: P.x, z: P.z }; s.x = spot.x; s.z = spot.z; s.h = P.h; if (!R.empty && spot.x !== P.x) { const a = R.along(s.x, s.z).p, d = atan2(-a.tz, a.tx); s.h = abs(wrap(P.h - d)) < PI / 2 ? d : d + PI; } refloat(R, s, S.L, S.B); this.sync(G, 0);
  },
  exit(G) { scrap(); delete G.player.kayak; },
  update(dt, input, G) {
    const R = riverOf(G); if (S.year !== G.year) { const s = S.sim; Object.assign(G.player, { x: s.x, z: s.z, h: s.h }); this.enter(G); } const s = S.sim; if (R.refloatPlayer) { R.refloatPlayer = false; refloat(R, s, S.L, S.B); }
    if (input.view) { S.third = !S.third; S.cam = null; } S.lookH -= input.lookX; S.lookP = clamp(S.lookP + input.lookY, -1.1, 1); if (!input.lookX && !input.lookY && s.speed > 0.5) { S.idle = (S.idle || 0) + dt; if (S.idle > 2.5) { const k = Math.exp(-dt * 0.9); S.lookH = wrap(S.lookH) * k; S.lookP *= k; } } else S.idle = 0; if (input.zoom) S.dist = clamp(S.dist * (1 + input.zoom), 3, 20); S.noteT -= dt;
    const c = R.current(s.x, s.z); s.step(dt, { left: input.held('KeyQ', 'KeyJ'), right: input.held('KeyE', 'KeyL'), fwd: input.y, turn: input.x, run: input.run, brake: input.held('Space'), lean: input.held('KeyC') ? sign(input.x) : 0 }, c); const t = moveHull(R, s, S.L, S.B, dt);
    if (t && S.noteT < 0) { S.note = { shore: 'You touched the bank. Turn away and paddle.', ice: 'Ice on both sides. Stay in the open channel.', pier: 'Careful, a bridge pier.', boat: 'Another boat. Give it room.' }[t] || ''; S.noteT = 3; }
    const F = R.surface, ch = cos(s.h), sh = sin(s.h); if (F) { S.trail += s.speed * dt; if (S.trail > 0.4) { S.trail = 0; F.ring(s.x + ch * S.L * 0.42, s.z - sh * S.L * 0.42, min(0.32, 0.17 * s.speed), 0.08, 3); } if (s.splash) { const q = s.splash, out = q.side * (s.p.row ? 1.9 : S.B / 2 + 0.38), at = s.p.row ? -1.5 : boat.userData.hull.sx !== undefined ? boat.userData.hull.sx - 0.1 : -1.1, x = s.x + ch * at + sh * out, z = s.z - sh * at + ch * out; F.ring(x, z, 0.34 * q.k, 0.07, 2.8); F.ring(x, z, 0.2 * q.k, 0.01, 2.2); F.foam(x, z, 0.32 * q.k, 0.17, 1.2); } }
    this.sync(G, dt);
  },
  sync(G, dt) {
    const s = S.sim, P = G.player, wy = G.world.waterY, t = G.t || 0; P.x = s.x; P.z = s.z; P.h = s.h; P.y = wy; P.speed = s.speed; boat.position.set(s.x, wy + 0.012 * sin(t * 1.6), s.z); boat.rotation.set(s.lean * (s.p.row ? 0.06 : 0.24) + 0.014 * sin(t * 1.9), s.h, 0.008 * sin(t * 1.7), 'YXZ'); boat.userData.update({ ...s.look(), t, fp: !S.third, eye: eyeOf(), look: clamp(-wrap(S.lookH), -1, 1) * 0.6 });
    P.kayak = Object.assign(P.kayak || {}, { boat: boat.userData.label, c: boat.userData.c, note: boat.userData.note, tip: S.noteT > 0 ? S.note : '', lean: +s.lean.toFixed(2) });
  },
  camera(G) {
    if (G.shot) this.sync(G, 0); const C = G.camera, s = S.sim, wy = G.world.waterY, h = s.h + S.lookH;
    if (S.third) { const p = -0.27 + S.lookP * 0.8, d = S.dist * (1 + S.L / 14), k = new THREE.Vector3(s.x - cos(h) * cos(p) * d, wy + 0.9 - sin(p) * d, s.z + sin(h) * cos(p) * d); k.y = max(k.y, wy + 0.35, G.world.groundY(k.x, k.z) + 0.5); if (!S.cam || S.cam.distanceTo(k) > 40) S.cam = k.clone(); S.cam.lerp(k, 1 - Math.exp(-(G.dt || 0.016) * 5)); C.position.copy(S.cam); C.lookAt(s.x + cos(h) * 2.2, wy + 0.75 + S.lookP * 2, s.z - sin(h) * 2.2); }
    else { const e = eyeOf().applyQuaternion(boat.quaternion).add(boat.position), p = clamp(S.lookP - 0.1, -1.3, 1.2); C.position.copy(e); C.lookAt(e.x + cos(h) * cos(p), e.y + sin(p), e.z - sin(h) * cos(p)); C.rotateZ(-s.lean * 0.1); }
    if (G.focus) { G.shadowSize = 34; G.focus.set(s.x + cos(h) * 7, wy, s.z - sin(h) * 7); }
  },
};
export const kayakState = () => S;
export default mode;
