// Sailing. A real but forgiving model: apparent wind, a sail that stalls and luffs, a centerboard that
// slips a little, heel, tacks and gybes. It never capsizes, and you can always turn out of irons.
//
// A / D steer. With auto-trim on (the default) that is all you need. T switches it off; then W pulls the
// sheet in and S lets it out. S with auto-trim lets the sail go, to slow down. W or Shift paddles when the
// boat is slow. Space leans out. R lowers or raises the mast. V changes the view.
import * as THREE from 'three';
import { drop } from '../models/kit.js';
import { makeBoat, sailCraft, BOATS } from '../models/boats.js';
import { riverOf, moveHull, refloat } from '../river-traffic.js';

const { PI, sin, cos, abs, min, max, hypot, sign, atan2, sqrt, tanh } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), DEG = 180 / PI;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Lift and drag of a soft sail against the angle between wind and boom
const CL = (a) => { a = max(0, a); const pre = 1.5 * sin(min(1, a / 0.42) * PI / 2), post = 1.05 * sin(2 * a), k = ss(0.42, 0.8, a); return (pre * (1 - k) + post * k) * ss(0.07, 0.25, a); };
const CD = (a) => { a = max(0, a); const l = CL(a); return 0.07 + 0.11 * l * l * (1 - ss(0.42, 0.8, a)) + 1.25 * sin(a) ** 2 * ss(0.3, 0.8, a); };

// Heading: 0 east, PI/2 north. Right is +. World velocity is (vx, vz). Wind and current are world vectors.
export class SailSim {
  constructor(phys, L) { this.p = phys; this.L = L; Object.assign(this, { x: 0, z: 0, h: 0, vx: 0, vz: 0, r: 0, heel: 0, heelV: 0, boom: -0.3, sheet: 0.5, hike: 0, alpha: 0, speed: 0, irons: false, ironT: 0, raise: 1, seat: 0, twa: 0, awa: 0.5, aws: 0, tws: 0, event: null, drive: 0, steer: 0, power: 0 }); }
  forces(awa, aws, b) { // sail force in the boat frame for a boom angle (signed, + = right)
    const s = b < 0 ? 1 : -1; let w = awa * s; if (w < -0.6) w += 2 * PI; const a = max(0, w - abs(b)), q = 0.6 * aws * aws * this.p.A * this.raise * cos(this.heel) ** 2, cl = CL(a), cd = CD(a);
    return [q * (cl * s * sin(awa) - cd * cos(awa)), q * (-cl * s * cos(awa) - cd * sin(awa)), a];
  }
  best(awa, aws) { // the boom angle with the most drive that the crew can still hold up
    const s = this.boom < 0 ? -1 : 1, lim = 0.42 * (this.p.mass + this.p.crew) * 9.81 * 0.33 * this.p.B + this.p.crew * 9.81 * this.p.B * 0.5; let b = 0.24, f0 = -1e9; for (let i = 0; i <= 22; i++) { const q = 0.24 + i / 22 * 1.27, f = this.forces(awa, aws, s * q), v = f[0] - 1.2 * max(0, abs(f[1]) * (this.p.ce + 0.4) - lim) / 3; if (v > f0 + 1e-6) { f0 = v; b = q; } } return b;
  }
  step(dt, c, W, cur = { x: 0, z: 0 }) {
    const n = Math.ceil(dt / 0.0125); for (let i = 0; i < n; i++) this.sub(dt / n, c, W, cur);
  }
  sub(dt, c, W, cur) { // turns forces into velocity; the caller moves the hull with vx, vz, r
    const P = this.p, ch = cos(this.h), sh = sin(this.h), m = P.mass + P.crew, wx = this.vx - cur.x, wz = this.vz - cur.z; let u = wx * ch - wz * sh, v = wx * sh + wz * ch;
    const ax = W.x - this.vx, az = W.z - this.vz, af = ax * ch - az * sh, ar = ax * sh + az * ch, aws = this.aws = hypot(ax, az), awa = this.awa = aws > 0.05 ? atan2(-ar, -af) : this.awa; this.tws = hypot(W.x, W.z); this.twa = this.tws > 0.05 ? atan2(-(W.x * sh + W.z * ch), -(W.x * ch - W.z * sh)) : this.twa;
    // the sheet
    if (c.auto) { const t = (c.ease || 0) > 0.1 ? 1.5 : this.best(awa, aws); this.sheet += clamp(t - this.sheet, -1.3 * dt, 1.6 * dt); } else this.sheet = clamp(this.sheet + ((c.ease || 0) - (c.pull || 0)) * 0.75 * dt, 0.2, 1.51);
    // the boom swings to the side away from the wind; sailing dead downwind it stays until the wind gets behind it
    let sd = sign(this.boom) || -1; const lee = awa > 0 ? -1 : 1; if (lee !== sd && (abs(awa) < PI - 0.24)) sd = lee; let aim = abs(awa); if (lee !== sd) aim = 1.51; const want = sd * min(this.sheet, aim, 1.51), old = this.boom; const rate = 0.6 + 3.6 * min(1, aws / 4); this.boom += clamp(want - this.boom, -rate * dt, rate * dt); if (this.boom === 0) this.boom = 1e-4 * sd;
    if (sign(old) !== sign(this.boom) && aws > 0.7) this.event = abs(awa) > PI / 2 ? 'gybe' : 'tack';
    const [sf, sr, alpha] = this.forces(awa, aws, this.boom); this.alpha = alpha; const hq = 0.6 * aws * aws * 1.1; // wind on hull and crew
    let F = sf + hq * (aws ? af / aws : 0), S = sr + hq * 1.4 * (aws ? ar / aws : 0); this.power = this.raise > 0.5 ? ss(0.08, 0.24, alpha) : 0; this.drive = sf;
    // water: centerboard, hull, waves
    const V = hypot(u, v), up = cos(this.heel); if (V > 1e-3) {
      const e = [u / V, v / V], lam = Math.asin(clamp(abs(v) / V, 0, 1)), cl = 0.95 * tanh(4.4 * lam) * (1 - 0.75 * ss(0.5, 1.4, lam)), cd = 0.01 + 0.09 * cl * cl, q = 500 * P.board * V * V * up; let n0 = e[1], n1 = -e[0]; if (n1 * v > 0) { n0 = -n0; n1 = -n1; } F += q * (cl * n0 - cd * e[0]); S += q * (cl * n1 - cd * e[1]);
      S -= 500 * this.L * 0.17 * v * abs(v); const uh = 1.25 * sqrt(P.lwl), k = min(1.7, abs(u) / uh); F -= sign(u) * m * (0.014 * abs(u) + 0.036 * u * u + 0.3 * k ** 5) + m * 0.03 * u * abs(this.r) ;
    }
    if (c.paddle) { const tip = 0.95; if (abs(u) < tip) F += c.paddle * 75 * (1 - max(0, u) / tip); }
    u += F / m * dt; v += clamp(S / m * dt, -0.5, 0.5); const damp = Math.exp(-0.25 * dt); v *= damp; if (V > 1e-3 && !c.paddle && this.raise < 0.01 && aws < 0.05) { const V2 = hypot(u, v); if (V2 > V) { u *= V / V2; v *= V / V2; } }
    // the rudder needs moving water. When there is none, wagging it still turns the boat slowly
    const steer = this.steer += clamp((c.steer || 0) - this.steer, -4 * dt, 4 * dt), scull = 0.3 * (1 - ss(0.35, 1.1, abs(u))); const rt = -steer * (u / (1.6 * this.L) * (c.ease > 0.1 ? 0.9 : 1) + scull) ; this.r += (clamp(rt, -1.1, 1.1) - this.r) * min(1, dt / 0.32);
    // heel: sail against ballast, hull shape and the crew leaning out
    const M = sr * (P.ce + 0.35) * cos(this.heel), cap = P.crew * 9.81 * P.B * 0.5, need = clamp(0.72 * M / cap, -1, 1), hk = c.autoHike === false ? (c.hike ? sign(M || 1) : 0.25 * sign(M || 1)) : need; this.hike += clamp(hk - this.hike, -1.5 * dt, 1.5 * dt); const sw = abs(this.hike) < 0.25 ? 0.25 * sign(this.boom) : this.hike; this.seat += clamp(sw - this.seat, -1.6 * dt, 1.6 * dt); const net = M - this.hike * cap * 0.92, K = m * 9.81 * 0.33 * P.B, tgt = 0.75 * tanh(net / K / 0.75), wn = 3.2; this.heelV += (wn * wn * (tgt - this.heel) - 2 * 0.75 * wn * this.heelV) * dt; this.heel = clamp(this.heel + this.heelV * dt, -0.8, 0.8);
    this.vx = cur.x + u * ch + v * sh; this.vz = cur.z - u * sh + v * ch; this.u = u; this.v = v; this.speed = hypot(u, v);
    const stuck = abs(this.twa) < 0.62 && u < 0.45 && this.raise > 0.9 && this.tws > 0.5; this.ironT = stuck ? this.ironT + dt : max(0, this.ironT - 3 * dt); this.irons = this.ironT > 1.6;
  }
  look(t) { const s = this.boom < 0 ? -1 : 1, k = this.power, big = ss(0.25, 0.02, this.alpha); return { b: this.boom, bj: s * clamp(abs(this.boom) * 0.75 + 0.16, 0.2, 1.1), fill: s * (0.12 + 0.88 * k) * min(1, this.aws / 2.2), luff: (1 - k) * clamp(this.aws / 5, 0.05, 1) * (0.4 + 0.6 * big), t, raise: this.raise, hike: this.seat, tiller: this.steer, vane: this.awa }; }
}
export function pointOfSail(twa, irons) { const a = abs(twa) * DEG; return irons ? 'in irons' : a < 38 ? 'no-go zone' : a < 58 ? 'close-hauled' : a < 80 ? 'close reach' : a < 102 ? 'beam reach' : a < 155 ? 'broad reach' : 'running'; }

// ---------------------------------------------------------------- the mode
let S = null, boat = null;
const sideName = (a) => (a > 0 ? 'right' : 'left');
function fit(G, x, z, h) { const m = boat.userData.hull.rig.mast[0]; const c = cos(h), s = sin(h); for (const d of [m, m + 1.6, m - 1.6]) if (G.river.clearance(x + c * d, z - s * d) < S.air) return true; return false; }
function tip(G, q) {
  const s = S.sim, a = abs(s.twa) * DEG, ws = sideName(s.twa); if (S.noteT > 0) return S.note;
  if (s.raise < 0.5) return G.river.clearance(s.x, s.z) < 99 || S.under ? 'The mast is down. Hold W to paddle under the bridge.' : 'The mast is down. Hold W to paddle, or press R to raise it.';
  if (s.irons) return `You are pointing into the wind. Hold ${s.steer < 0 || (s.steer === 0 && s.twa > 0) ? 'A' : 'D'} until the sail fills.`;
  if (a < 36) return S.auto || s.speed > 0.8 ? 'Too close to the wind. Turn away until the sail stops shaking.' : 'The sail cannot fill here. Turn away from the wind.';
  if (s.tws < 1.2) return 'Very little wind. Hold W to paddle.'; if (abs(s.heel) > 0.42) return S.auto ? 'A strong gust. Turn a little toward the wind to stand up again.' : 'You are leaning a lot. Let the sheet out with S.';
  if (!S.auto) { if (s.power < 0.35) return 'The sail is shaking. Pull the sheet in with W.'; if (s.alpha > 0.62 && a < 125) return 'The sail is too tight. Let it out with S.'; }
  if (q.gust > 0.75 && S.lastGust < 0.75) { S.lastGust = q.gust; S.say(`A gust from the ${ws}. The boat speeds up and leans.`, 3); } S.lastGust = q.gust;
  if (a > 165) return 'The wind is behind you. Turn slowly, or the boom swings across.'; if (a > 102) return 'Easy sailing with the wind behind your shoulder.'; if (a > 60) return 'This is the fastest way to sail. The wind comes from the side.'; return `Sailing toward the wind. To go straight into it, zigzag: turn through it to the other side.`;
}
const scrap = () => { if (boat) drop(boat, [boat.userData.hull.geo, boat.userData.hull.lidGeo]); boat = null; };   // hulls are cached
const mode = {
  id: 'sail', name: 'Sail', timeTraveler: () => false, keys: 'A D steer, T auto-trim, W S sheet, Shift paddle, Space lean out, R mast, V view',
  enter(G) {
    const R = riverOf(G), P = G.player, id = sailCraft(G.year), prev = S; scrap(); boat = makeBoat(id, { year: G.year, seed: 2 }); G.scene.add(boat); const u = boat.userData;
    S = { sim: new SailSim(u.phys, u.length), id, L: u.length, B: u.beam, air: u.top, auto: prev ? prev.auto : true, third: prev ? prev.third : true, lookH: 0, lookP: 0, cam: null, note: '', noteT: 0, trail: 0, lastGust: 0, down: false, year: G.year, dist: 7, say(t, d = 5) { this.note = t; this.noteT = d; } };
    const s = S.sim, spot = R.nearest(P.x, P.z, 14, (x, z) => R.clearance(x, z) === Infinity && !near(R, x, z, 14)) || { x: P.x, z: P.z }; s.x = spot.x; s.z = spot.z; s.h = P.h; if (!R.empty) { const a = R.along(s.x, s.z).p, d = atan2(-a.tz, a.tx); let h = abs(wrap(P.h - d)) < PI / 2 ? d : d + PI; const t = wrap(h - G.wind.from); if (abs(t) < 1) h = G.wind.from + (sign(t) || 1) * 1.05; s.h = h; }
    s.boom = wrap(G.wind.from - s.h) > 0 ? 0.4 : -0.4; s.vx = cos(s.h) * 0.8; s.vz = -sin(s.h) * 0.8; refloat(R, s, S.L, S.B, (x, z, h) => fit(G, x, z, h)); S.say(`${u.label}. Steer with A and D. The sail trims itself.`, 6); this.sync(G, 0);
  },
  exit(G) { scrap(); if (S) S.cam = null; delete G.player.sail; },
  update(dt, input, G) {
    const R = riverOf(G); if (S.year !== G.year) { const s = S.sim; G.player.x = s.x; G.player.z = s.z; G.player.h = s.h; this.enter(G); } const s = S.sim, W = G.wind;
    if (R.refloatPlayer) { R.refloatPlayer = false; refloat(R, s, S.L, S.B, (x, z, h) => s.raise > 0.15 && fit(G, x, z, h)); }
    if (input.view) { S.third = !S.third; S.cam = null; } if (input.hit('KeyT')) { S.auto = !S.auto; S.say(S.auto ? 'Auto-trim is on. Just steer.' : 'Auto-trim is off. W pulls the sail in, S lets it out.', 5); }
    S.lookH -= input.lookX; S.lookP = clamp(S.lookP + input.lookY, -0.9, 0.9); if (!input.lookX && !input.lookY && s.speed > 0.6) { S.idle = (S.idle || 0) + dt; if (S.idle > 2.5) { const k = Math.exp(-dt * 0.8); S.lookH = wrap(S.lookH) * k; S.lookP *= k; } } else S.idle = 0; if (input.zoom) S.dist = clamp(S.dist * (1 + input.zoom), 5, 26); S.noteT -= dt;
    const w = W.at(s.x, s.z), c = R.current(s.x, s.z), calm = s.speed < 0.95, pad = (input.run || (S.auto && input.y > 0.1) || (s.raise < 0.5 && input.y > 0.1)) && calm ? 1 : 0;
    // bridges: small unstayed masts come down on their own, a stayed mast needs R first
    const c0 = cos(s.h), s0 = sin(s.h), kind = boat.userData.mast; let ahead = 1e9; const vf = s.vx * c0 - s.vz * s0; for (let d = -3; d < 20; d += 1.5) if (R.clearance(s.x + c0 * d * (vf < -0.1 ? -1 : 1), s.z - s0 * d * (vf < -0.1 ? -1 : 1)) < S.air) { ahead = max(0, d); break; } S.under = ahead < 1.5;
    const clear = R.clearance(s.x, s.z), low = isFinite(clear) ? clear : 0;
    if (kind === 'lower' && !S.down && ahead < 17 && s.speed > 0.15) { S.down = true; S.auto_ = true; S.say('The mast will not fit under this bridge. You take it down and paddle through. Hold W.', 7); }
    if (kind === 'stop' && !S.down && ahead < 12 && !(S.warn > 0)) { S.warn = 8; S.say(`The mast is ${S.air.toFixed(1)} m tall and this bridge is too low. Turn back, or stop and press R to take it down.`, 7); } S.warn = (S.warn || 0) - dt;
    if (input.hit('KeyR')) { if (S.down) { if (near(R, s.x, s.z, 7)) S.say('Not under the bridge. Paddle clear first.', 3); else { S.down = false; S.say('The mast goes back up.', 3); } } else if (s.speed > 1.4 && kind === 'stop') S.say('Slow down first. Hold S to let the sail go.', 4); else { S.down = true; S.auto_ = false; S.say('The mast comes down. Hold W to paddle.', 5); } }
    if (S.down && S.auto_ && s.raise < 0.02 && !near(R, s.x, s.z, 16) && ahead > 19) { S.down = false; S.say('Clear of the bridge. The mast goes back up.', 4); } s.raise = clamp(s.raise + (S.down ? -dt / 2.4 : dt / 3), 0, 1);
    s.step(dt, { steer: input.x, auto: S.auto, pull: max(0, input.y), ease: max(0, -input.y, S.auto && kind === 'stop' && !S.down && ahead < 8 ? 1 : 0), hike: input.held('Space'), autoHike: S.auto || !input.held('Space') ? undefined : false, paddle: pad }, w, { x: c[0], z: c[1] });
    const touched = moveHull(R, s, S.L, S.B, dt, (x, z, h) => s.raise > 0.12 && fit(G, x, z, h)); if (touched === 'shore' && !(S.warn > 0)) { S.warn = 5; S.say('You touched the bank. Turn away from it, or hold W to push off.', 3); } if (touched === 'ice' && !(S.warn > 0)) { S.warn = 5; S.say('Ice on both sides. Stay in the open channel.', 3); }
    if (s.event) { S.say(s.event === 'tack' ? 'You tacked. The bow went through the wind and the boom changed sides.' : 'A gybe. The stern went through the wind and the boom swung across.', 4); s.event = null; }
    if (R.surface) { const F = R.surface; S.trail += s.speed * dt; if (S.trail > 0.42) { S.trail = 0; F.ring(s.x + c0 * S.L * 0.4, s.z - s0 * S.L * 0.4, min(0.5, 0.16 * s.speed), S.B * 0.2, 3.4); if (s.speed > 0.7) F.foam(s.x - c0 * S.L * 0.52, s.z + s0 * S.L * 0.52, min(0.3, 0.11 * s.speed), S.B * 0.28, 2.6); if (s.speed > 1.7) for (const q of [1, -1]) F.foam(s.x + c0 * S.L * 0.36 + s0 * q * 0.35, s.z - s0 * S.L * 0.36 + c0 * q * 0.35, 0.1 * s.speed, 0.16, 0.9); } }
    S.wind = w; this.sync(G, dt); G.player.sail.tip = tip(G, w);
  },
  sync(G, dt) {
    const s = S.sim, P = G.player, wy = G.world.waterY, t = G.t || 0, w = S.wind || G.wind.at(s.x, s.z); P.x = s.x; P.z = s.z; P.h = s.h; P.y = wy; P.speed = s.speed;
    boat.position.set(s.x, wy + 0.015 * sin(t * 1.4) + 0.02 * min(1, s.speed / 3), s.z); boat.rotation.set(s.heel + 0.012 * sin(t * 1.9), s.h, 0.012 * sin(t * 1.55) * (1 + s.speed * 0.4) + 0.012 * min(1.5, s.speed / 2), 'YXZ'); boat.userData.update({ ...s.look(t), fp: !S.third });
    const trim = s.raise < 0.5 ? 'mast down' : s.irons || s.power < 0.35 ? 'shaking' : s.alpha > 0.62 && abs(s.twa) * DEG < 125 ? 'too tight' : 'good';
    P.sail = Object.assign(P.sail || {}, { twa: Math.round(s.twa * DEG), awa: Math.round(s.awa * DEG), tws: +s.tws.toFixed(1), aws: +s.aws.toFixed(1), pointOfSail: pointOfSail(s.twa, s.irons), trim, sheet: +((s.sheet - 0.2) / 1.31).toFixed(2), auto: S.auto, heel: Math.round(s.heel * DEG), gust: +w.gust.toFixed(2), windFrom: G.wind.from, boat: boat.userData.label, c: boat.userData.c, mastUp: s.raise > 0.5, tip: (P.sail && P.sail.tip) || S.note });
  },
  camera(G) {
    if (G.shot) this.sync(G, 0); const C = G.camera, s = S.sim, wy = G.world.waterY, h = s.h + S.lookH;
    if (S.third) { const p = -0.2 + S.lookP * 0.8, d = S.dist * (1 + S.L / 11), k = new THREE.Vector3(s.x - cos(h) * cos(p) * d, wy + 1.6 - sin(p) * d, s.z + sin(h) * cos(p) * d); k.y = max(k.y, wy + 0.5, G.world.groundY(k.x, k.z) + 0.6); if (!S.cam || S.cam.distanceTo(k) > 40) S.cam = k.clone(); S.cam.lerp(k, 1 - Math.exp(-(G.dt || 0.016) * 4.5)); C.position.copy(S.cam); C.lookAt(s.x + cos(h) * 2.5, wy + 1.9 + S.lookP * 2, s.z - sin(h) * 2.5); }
    else { const H = boat.userData.hull, e = new THREE.Vector3(H.sit, H.S.sheer(0.3) + 0.75, -clamp(s.seat / 0.12, -1, 1) * H.S.w(0.3) * (0.6 + 0.45 * abs(s.seat))).applyQuaternion(boat.quaternion).add(boat.position), p = clamp(S.lookP + 0.02, -1.2, 1.2); C.position.copy(e); C.lookAt(e.x + cos(h) * cos(p), e.y + sin(p), e.z - sin(h) * cos(p)); C.rotateZ(-s.heel * 0.35 * cos(S.lookH)); }
    if (G.focus) { G.shadowSize = 50; G.focus.set(s.x + cos(h) * 12, wy, s.z - sin(h) * 12); }
  },
};
function near(R, x, z, r) { for (let k = 0; k < 8; k++) for (const q of [r * 0.4, r]) if (R.clearance(x + cos(k * PI / 4) * q, z + sin(k * PI / 4) * q) < 99) return true; return R.clearance(x, z) < 99; }
export const sailState = () => S;
export default mode;
