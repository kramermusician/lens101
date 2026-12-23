// Driving. A buggy or a carriage in the horse years, then cars whose weight, power and brakes suit their time.
// W and S (or up and down) go and slow, A and D steer, Space brakes hard, E is the horn or bell, X changes the vehicle, V the view.
// Walls and other vehicles stop you; people are never touched, because the vehicle holds back by itself.
import * as THREE from 'three';
import { FLEET, MAKE } from '../models/road.js';
import { KU, drop } from '../models/kit.js';
import { U } from '../shared.js';
import { streetsOf } from '../traffic.js';

const { PI, sin, cos, tan, atan, abs, min, max, hypot, sign, atan2, sqrt, ceil } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), G9 = 9.81;
export const GRIP = { dirt: 0.55, macadam: 0.65, cobble: 0.58, asphalt: 0.85, grass: 0.42 };

// ------------------------------------------------------------------ a body that rolls over the ground (cars, rigs, bicycles, the horse)
export class Rig {
  constructor(G, L, w, wb) { this.G = G; this.W = G.world; Object.assign(this, { L, w, wb, x: 0, y: 0, z: 0, h: 0, v: 0, steer: 0, pitch: 0, roll: 0, dist: 0, slope: 0, bump: 0, curb: 0, held: false, r: w / 2 }); this.n = max(1, ceil((L - w) / (w * 0.85)) + 1); }
  // the push that frees this pose, or null. solid = also edges, water and the end of the map
  block(x, z, h, y) {
    const W = this.W, T = this.G.traffic, c = cos(h), s = sin(h); let b = null; const rails = T && T.trainAt && !T.trainAt(this.x, this.z, this.r, this.y); for (let i = 0; i < this.n; i++) { const o = this.n === 1 ? 0 : -this.L / 2 + this.r + (this.L - this.w) * i / (this.n - 1), px = x + c * o, pz = z - s * o; let q = W.hit(px, pz, this.r + 0.04, y + 0.25); if (q && (!b || q.depth > b.depth)) b = { nx: q.nx, nz: q.nz, depth: q.depth, k: 'wall' }; if (T) { q = T.hit(px, pz, this.r + 0.08, y); if (q && (!b || q.depth > b.depth)) b = { nx: q.nx, nz: q.nz, depth: q.depth, k: 'vehicle', o: q.o }; if (rails) { q = T.trainAt(px, pz, this.r + 0.3, y); if (q && (!b || q.depth > b.depth)) b = { ...q, k: 'train' }; } } for (const m of this.G.moving || []) { const dx = px - m.x, dz = pz - m.z, d = hypot(dx, dz), e = m.r + this.r - d; if (e > 0 && (!b || e > b.depth)) b = { nx: dx / (d || 1), nz: dz / (d || 1), depth: e, k: 'vehicle' }; } } return b;
  }
  ground(x, z, y) { const W = this.W, g = W.groundY(x, z, y + 0.6); return W.snowSink ? g + max(0, W.snowSink(x, z) - 0.08) : g; } // wheels ride on packed snow, never deep in a bank
  bad(x, z, h, y) { const W = this.W, c = cos(h), s = sin(h); for (const o of [this.L / 2, -this.L / 2]) { const px = x + c * o, pz = z - s * o; if (!W.inBounds(px, pz, 6)) return 'edge'; const g = this.ground(px, pz, y); if (W.isWater(px, pz) && g < W.waterY + 0.35) return 'water'; const base = this.y + sin(this.pitch) * o; if (g - base > 0.9 || base - g > 1.3) return 'drop'; } return null; }
  place(x, z, h, y) { this.x = x; this.z = z; this.h = h; this.pitch = 0; this.y = y ?? this.W.groundY(x, z); const c = cos(h), s = sin(h), q = this.wb / 2, a = this.ground(x + c * q, z - s * q, this.y), b = this.ground(x - c * q, z + s * q, this.y); this.y = (a + b) / 2; this.pitch = atan2(a - b, 2 * q); this.v = 0; }
  // roll for dt seconds at the present speed and steering angle
  move(dt, yawMax = 9) {
    this.bump = 0; this.hitKind = null; let left = abs(this.v) * dt; const dir = sign(this.v) || 1, n = max(1, ceil(left / 0.18)), ds = left / n;
    for (let i = 0; i < n && ds > 0; i++) {
      const k = clamp(tan(this.steer) / this.wb, -yawMax, yawMax), h0 = this.h; let h = h0 + dir * ds * k, hm = (h + h0) / 2, x = this.x + cos(hm) * ds * dir, z = this.z - sin(hm) * ds * dir, ok = true, b, first = null; for (let t = 0; t < 4 && (b = this.block(x, z, h, this.y)); t++) { first = first || b; x += b.nx * (b.depth + 0.004); z += b.nz * (b.depth + 0.004); } if (b && this.block(x, z, h, this.y)) { ok = false; h = h0; }
      if (ok && hypot(x - this.x, z - this.z) > ds * 1.6 + 0.12) { const cur = this.block(this.x, this.z, this.h, this.y); if (!cur) ok = false; } // a push that would throw us is a stop
      const why = ok ? this.bad(x, z, h, this.y) : null; if (why && !this.bad(this.x, this.z, this.h, this.y)) { ok = false; this.hitKind = why; }
      if (first) { const f = abs(first.nx * cos(hm) - first.nz * sin(hm)); this.hitKind = first.k; this.bump = max(this.bump, abs(this.v) * f); this.v *= clamp(1 - f * 1.6, 0, 0.985); if (abs(this.v) < 0.05 || f > 0.6) { this.v = 0; if (!ok) break; } } if (!ok) { if (!first) this.bump = abs(this.v); this.v = 0; break; }
      this.dist += ds * dir; this.x = x; this.z = z; this.h = h; this.settle(ds); if (this.v === 0) break;
    } if (n && !ds) this.settle(0.02); this.h = wrap(this.h);
  }
  settle(ds) { const c = cos(this.h), s = sin(this.h), q = this.wb / 2, a = this.ground(this.x + c * q, this.z - s * q, this.y + sin(this.pitch) * q), b = this.ground(this.x - c * q, this.z + s * q, this.y - sin(this.pitch) * q), y = (a + b) / 2, k = 1 - Math.exp(-ds * 7), p = atan2(a - b, 2 * q), jump = abs(a - (this.pa ?? a)); if (jump > 0.08 && jump < 0.4 && ds < 0.3) this.curb = min(1, jump * 5); this.pa = a; this.y = abs(y - this.y) > 1.5 ? y : this.y + (y - this.y) * k; this.pitch += (p - this.pitch) * k; const e = this.w * 0.45, l = this.ground(this.x - s * e, this.z - c * e, this.y), r = this.ground(this.x + s * e, this.z + c * e, this.y); this.roll += (clamp(atan2(l - r, 2 * e), -0.25, 0.25) - this.roll) * k * 0.7; this.slope = sin(this.pitch); }
  // hold back for people ahead (or behind, in reverse). Returns the highest safe speed
  care() { const Q = this.G.people; if (!Q || !Q.enabled) return Infinity; const back = this.v < 0, h = back ? this.h + PI : this.h, d = Q.ahead(this.x, this.z, h, this.w / 2 + 0.25, this.L / 2 + 4 + this.v * this.v / 7, this.y) - this.L / 2; return d === Infinity ? d : sqrt(max(0, 2 * 7 * (d - 1.0))); }
  surface() { const r = this.W.roadAt(this.x, this.z, this.y + 0.6), t = r ? r.surface : 'grass', sn = this.G.snow, T = this.G.traffic; return { name: r ? r.surface : 'grass or bare ground', grip: GRIP[t] * (this.W.grip ? clamp(this.W.grip(this.x, this.z), 0.12, 1) : sn ? (T ? T.snow.grip : 0.32) * (r ? 1.15 : 1) : 1), deep: this.W.snowDepth ? clamp(this.W.snowDepth(this.x, this.z) || 0, 0, 0.6) : sn ? 0.12 : 0, rough: { asphalt: 0.05, macadam: 0.3, cobble: 0.9, dirt: 0.6, grass: 0.8 }[t], kind: t }; }
}
// put a vehicle in the right-hand lane near the player, clear of everything
export function onRoad(G, rig, ok) {
  const P = G.player, S = streetsOf(G), l = S.laneNear(P.x, P.z, P.h, 400, ok); if (!l) { const s = G.world.freeSpot(P.x, P.z, rig.L / 2); rig.place(s.x, s.z, P.h); return null; } const e = l.e, u = S.offset(e, l.dir, 0), free = (s) => { const q = S.at(e, s), x = q.x - q.dz * u, z = q.z + q.dx * u, h = atan2(-q.dz, q.dx) + (l.dir ? PI : 0); return rig.block(x, z, h, q.y) || (G.people && G.people.hit(x, z, rig.L / 2, q.y)) ? null : { x, z, h, y: q.y }; };
  const m = min(rig.L * 0.6, e.len / 2), s0 = clamp(l.s, m, e.len - m); for (let d = 0; d < 60; d += 2) for (const g of [1, -1]) { const s = s0 + d * g; if (s < m - 0.01 || s > e.len - m + 0.01) continue; const q = free(s); if (q) { rig.place(q.x, q.z, q.h, q.y); return l; } } rig.place(l.x, l.z, l.h, l.y); return l;
}
// step out to the right-hand side, toward the curb
export function stepOff(G, rig) { const P = G.player; for (const g of [1, -1]) for (const o of [0, -1, 1]) { const d = (rig.w / 2 + 0.75) * g, x = rig.x + sin(rig.h) * d + cos(rig.h) * o, z = rig.z + cos(rig.h) * d - sin(rig.h) * o; if (!G.world.hit(x, z, 0.4, rig.y + 0.2) && !(G.traffic && G.traffic.hit(x, z, 0.4, rig.y))) { P.x = x; P.z = z; P.y = rig.y; P.h = rig.h; return; } } }

// ------------------------------------------------------------------ sounds, made on the spot
let ac; export function sound(kind) { // silent unless the interface has sound on; unset counts as on
  if (!(window.G?.sound ?? true)) return;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); const t = ac.currentTime, out = ac.createGain(); out.gain.value = 0.16; out.connect(ac.destination); const tone = (type, f0, f1, a, d, g) => { const o = ac.createOscillator(), v = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t + a); o.frequency.linearRampToValueAtTime(f1, t + a + d); v.gain.setValueAtTime(0, t + a); v.gain.linearRampToValueAtTime(g, t + a + 0.015); v.gain.setValueAtTime(g, t + a + d * 0.7); v.gain.linearRampToValueAtTime(0, t + a + d); o.connect(v); v.connect(out); o.start(t + a); o.stop(t + a + d + 0.05); }, ring = (f, a, g) => { for (const [m, k] of [[1, 1], [2.76, 0.4], [5.4, 0.18]]) { const o = ac.createOscillator(), v = ac.createGain(); o.frequency.value = f * m; v.gain.setValueAtTime(g * k, t + a); v.gain.exponentialRampToValueAtTime(0.0005, t + a + 0.9 / Math.sqrt(m)); o.connect(v); v.connect(out); o.start(t + a); o.stop(t + a + 1); } };
    if (kind === 'bell') { ring(1900, 0, 0.6); ring(1900, 0.16, 0.6); } else if (kind === 'harness') for (let i = 0; i < 5; i++) ring(2500 + (i % 3) * 330, i * 0.09, 0.22); else if (kind === 'bulb') { tone('sawtooth', 250, 225, 0, 0.22, 0.3); tone('sawtooth', 250, 220, 0.3, 0.28, 0.3); } else if (kind === 'klaxon') { tone('sawtooth', 210, 520, 0, 0.24, 0.26); tone('sawtooth', 520, 260, 0.24, 0.34, 0.26); } else { const [a, b] = kind === 'horn1950' ? [311, 392] : kind === 'horn1975' ? [349, 440] : [415, 494]; tone('square', a, a, 0, 0.4, 0.13); tone('square', b, b, 0, 0.4, 0.13); tone('sawtooth', a, a, 0, 0.4, 0.1); } } catch {}
}
// a soft pool of lamplight on the road ahead
export class LampPool {
  constructor(len, wide, color, k) { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); for (const x of [24, 40]) { const r = g.createRadialGradient(x, 104, 2, x, 62, 66); r.addColorStop(0, 'rgba(255,255,255,.8)'); r.addColorStop(0.45, 'rgba(255,255,255,.34)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 128); } const f = g.createLinearGradient(0, 0, 0, 128); f.addColorStop(0, 'rgba(0,0,0,1)'); f.addColorStop(0.3, 'rgba(0,0,0,0)'); f.addColorStop(0.9, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = f; g.fillRect(0, 0, 64, 128); const s = g.createLinearGradient(0, 0, 64, 0); s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.3, 'rgba(0,0,0,0)'); s.addColorStop(0.7, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)'); g.fillStyle = s; g.fillRect(0, 0, 64, 128);
    this.len = len; this.wide = wide; this.k = k; this.geo = new THREE.PlaneGeometry(1, 1, 8, 14); this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; }
  update(W, x, y, z, h, front) { const on = clamp((U.uNight.value - 0.25) * 1.6, 0, 1); this.mesh.visible = on > 0.02; if (!this.mesh.visible) return; this.mesh.material.opacity = on * this.k; const p = this.geo.attributes.position, c = cos(h), s = sin(h); for (let i = 0, j = 0; j <= 14; j++) for (let q = 0; q <= 8; q++, i++) { const a = front + (1 - j / 14) * this.len, b = (q / 8 - 0.5) * this.wide * (0.55 + 0.75 * (1 - j / 14)), px = x + c * a + s * b, pz = z - s * a + c * b; p.setXYZ(i, px, W.groundY(px, pz, y + 1.5) + 0.05, pz); } p.needsUpdate = true; }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.map.dispose(); this.mesh.material.dispose(); }
}
// chase camera that stays out of walls and out of the ground
export function chase(G, S, rig, up, back) {
  const C = G.camera, W = G.world, h = rig.h + S.lookH + (S.rear || 0), p = clamp(-0.16 + S.lookP, -1.1, 0.5), ey = rig.y + up, dx = cos(h) * cos(p), dy = sin(p), dz = -sin(h) * cos(p); let d = back; for (let t = 1.2; t <= back; t += 0.3) { const x = rig.x - dx * t, z = rig.z - dz * t, y = ey - dy * t; if (W.hit(x, z, 0.25, y - 0.4) || W.groundY(x, z, y + 0.8) > y - 0.35) { d = max(1.2, t - 0.3); break; } } S.cd = S.cd === undefined || G.shot ? d : d < S.cd ? d : S.cd + (d - S.cd) * min(1, (G.dt || 0.016) * 2.5); C.position.set(rig.x - dx * S.cd, ey - dy * S.cd, rig.z - dz * S.cd); C.lookAt(rig.x + dx * 3, ey + dy * 3 - 0.15, rig.z + dz * 3); G.shadowSize = 55; G.focus.set(rig.x + cos(h) * 28, rig.y, rig.z - sin(h) * 28);
}
export function lookAround(S, input, dt, moving) { S.lookH -= input.lookX; S.lookP = clamp(S.lookP + input.lookY, -1.2, 1.1); if (input.lookX || input.lookY) S.idle = 0; else S.idle += dt; if (S.idle > 1.6 && moving) { const k = Math.exp(-dt * 2); S.lookH = wrap(S.lookH) * k; S.lookP *= k; } if (input.zoom) S.back = clamp(S.back * (1 + input.zoom), 0.6, 2.4); }

// ------------------------------------------------------------------ what each vehicle can do. Our estimates from typical figures for its class (inferred)
// m kg, kw, top m/s, brk = best braking in g, lock = steering radians, horn. go and fast = horse pace in m/s
const SPEC = {
  buggy: { go: 3.4, fast: 5.6, horn: 'harness', turn: 0.5 }, carriage: { go: 3.1, fast: 4.6, horn: 'harness', turn: 0.5 }, farmWagon: { go: 1.6, fast: 2.4, horn: 'harness', turn: 0.5 }, sleigh: { go: 3.6, fast: 6.2, horn: 'harness', turn: 0.45 }, runabout: { m: 480, kw: 4.4, top: 9, brk: 0.2, horn: 'bulb', rate: 1.6 },
  modelT: { m: 780, kw: 15, top: 18, brk: 0.24, horn: 'klaxon', rate: 1.5 }, sedan1920s: { m: 1200, kw: 26, top: 23, brk: 0.34, horn: 'klaxon', rate: 1.3 }, stakeTruck: { m: 2300, kw: 26, top: 17, brk: 0.26, horn: 'klaxon', rate: 1 }, sedan1949: { m: 1560, kw: 67, top: 36, brk: 0.55, horn: 'horn1950', rate: 1.2 }, pickup1950: { m: 1650, kw: 66, top: 34, brk: 0.5, horn: 'horn1950', rate: 1.2 },
  sedan1975: { m: 2000, kw: 112, top: 46, brk: 0.68, horn: 'horn1975', rate: 1.6 }, compact1975: { m: 1500, kw: 78, top: 42, brk: 0.7, horn: 'horn1975', rate: 1.7 }, wagon1975: { m: 2250, kw: 118, top: 45, brk: 0.64, horn: 'horn1975', rate: 1.5 }, sedan1998: { m: 1450, kw: 100, top: 50, brk: 0.86, horn: 'horn', rate: 2 }, minivan1998: { m: 1800, kw: 118, top: 47, brk: 0.8, horn: 'horn', rate: 1.8 }, crossover: { m: 1680, kw: 150, top: 52, brk: 0.95, horn: 'horn', rate: 2 }, electricSedan: { m: 1800, kw: 220, top: 58, brk: 0.98, horn: 'horn', rate: 2.1 }, van: { m: 2700, kw: 150, top: 44, brk: 0.8, horn: 'horn', rate: 1.6 },
};
export class DriveSim {
  constructor(G, id, u) { this.id = id; this.p = SPEC[id] || SPEC.sedan1998; this.u = u; this.horse = !!this.p.go; this.rig = new Rig(G, u.length, u.width, this.horse ? u.length * 0.5 : u.length * 0.58); this.lock = min(u.maxSteer || 0.6, this.p.turn || 0.62); this.a = 0; }
  // c: {go -1..1, turn -1..1 (+ right), brake, run}
  step(dt, c) { for (let r = min(dt, 0.4); r > 1e-6;) { const h = min(r, 0.0334); this.sub(h, c); r -= h; } }
  sub(dt, c) {
    const R = this.rig, p = this.p, s = R.surface(), g = s.grip * G9, v = R.v, av = abs(v); let a = 0; this.surf = s; const safe = R.care();
    if (this.horse) { const climb = clamp(1 - max(0, R.slope) * 3.6, 0.35, 1), top = (c.run ? p.fast : p.go) * climb * (s.kind === 'grass' ? 0.7 : 1) * (this.id === 'sleigh' ? (R.G.snow ? 1 : 0.35) : R.G.snow ? 0.6 : 1), want = c.brake ? 0 : c.go > 0.1 ? top * c.go : c.go < -0.1 ? (v > 0.1 ? 0 : -0.55) : v > 1.6 ? 1.5 : 0; const up = v < 0 || want < 0 ? 0.8 : 0.95 * climb, dn = c.brake ? 2.4 : c.go < -0.1 ? 1.8 : 0.7; a = clamp((want - v) * 2, -dn, up); }
    else { const drag = p.kw * 1000 / (p.m * p.top ** 3), roll = av > 0.02 ? 0.12 + s.rough * 0.12 : 0, push = min(p.kw * 1000 * 0.85 / (p.m * max(av, 2.5)), g * 0.5), stop = max(min(p.brk * G9, g * 0.95), abs(R.slope) * G9 + 0.09 * G9); if (c.go > 0.05) a += v < -0.2 ? stop * c.go : push * c.go; else if (c.go < -0.05) { if (v > 0.2) a -= stop * -c.go; else a -= v > -min(5, p.top * 0.3) ? push * 0.6 * -c.go : 0; } a -= sign(v) * (roll + drag * v * v) + G9 * R.slope; if (!c.go && av > 0.3) a -= sign(v) * 0.35; // engine drag
      if (c.brake) { a = -sign(v) * stop - G9 * R.slope; } if (av < 0.35 && !c.go && abs(a) < 4) { a = 0; R.v *= max(0, 1 - dt * 8); } if (c.brake && av < stop * dt * 1.2) { a = 0; R.v = 0; } }
    const v1 = R.v + a * dt; R.v = R.v * v1 < 0 && abs(c.go) < 0.05 ? 0 : v1; this.held = false; if (abs(R.v) > safe) { R.v = sign(R.v) * safe; this.held = true; } this.a += (a - this.a) * min(1, dt * 6);
    const lim = min(this.lock, atan(R.wb * (this.horse ? 1.5 : min(g * 0.72, 5.5)) / max(0.6, v * v))), want = -clamp(c.turn, -1, 1) * lim, rate = (this.horse ? 0.75 : p.rate) * (abs(want) < abs(R.steer) ? 1.6 : 1); R.steer += clamp(want - R.steer, -rate * dt, rate * dt); R.move(dt);
  }
}

let S = null, car = null, pool = null;
const isHorse = (id) => !!(SPEC[id] && SPEC[id].go), choices = (G) => { const L = FLEET[G.year].drive.filter((k) => k !== 'sleigh' || G.snow); return G.snow && L.includes('sleigh') ? ['sleigh', ...L.filter((k) => k !== 'sleigh')] : L; };
const mode = {
  id: 'drive', name: 'Drive', keys: 'W S go and slow, A D steer, Space brake, F horn or bell, X change vehicle, Shift faster (horses), V view',
  timeTraveler: (y) => !isHorse(FLEET[y].drive[0]) && y < 1900,
  enter(G, from) { const o = S; S = { third: o ? o.third : true, lookH: 0, lookP: G.shot ? (G.params.pitch ?? 0) : 0, idle: 9, back: 1, pick: o && o.year === G.year ? o.pick : 0, year: G.year, snow: !!G.snow, noteT: 8, jolt: 0 }; this.build(G); onRoad(G, S.sim.rig); this.sync(G, 0); },
  build(G) { const L = choices(G), id = L[S.pick % L.length], old = S.sim && S.sim.rig; drop(car); pool?.dispose(); car = MAKE[id](THREE, { lod: 0, driver: true }); G.scene.add(car); const u = car.userData; S.sim = new DriveSim(G, id, u); S.id = id; S.list = L; if (old) S.sim.rig.place(old.x, old.z, old.h, old.y); S.people = []; car.traverse((q) => { if (q.userData.rig) S.people.push(q); }); pool = S.sim.horse ? new LampPool(7, 4.5, 0xffc070, 0.16) : new LampPool(G.year < 1940 ? 16 : 26, G.year < 1940 ? 6 : 9, G.year < 1940 ? 0xffd9a0 : G.year > 2010 ? 0xe8f0ff : 0xffe6bf, G.year < 1940 ? 0.5 : 0.85); G.scene.add(pool.mesh); G.player.body = { L: u.length, w: u.width, get rig() { return S.sim && S.sim.rig; } };
    S.note = u.label[0].toUpperCase() + u.label.slice(1) + (S.sim.horse ? '. Hold W for a trot, Shift to go faster. Horses need time to stop.' : G.year <= 1925 ? '. The brakes are weak. Slow down early.' : '. Drive on the right.'); S.noteT = 8; },
  exit(G) { drop(car); car = null; pool?.dispose(); pool = null; if (S && S.sim) stepOff(G, S.sim.rig); delete G.player.body; delete G.player.drive; },
  update(dt, input, G) {
    if (S.year !== G.year || S.snow !== !!G.snow) { const r = S.sim.rig; S.snow = !!G.snow; S.year = G.year; S.pick = 0; Object.assign(G.player, { x: r.x, z: r.z, h: r.h }); S.sim = null; this.build(G); onRoad(G, S.sim.rig); }
    if (input.view) { S.third = !S.third; S.cd = undefined; } if (input.hit('KeyX')) { S.pick++; this.build(G); const q = S.sim.rig; if (q.block(q.x, q.z, q.h, q.y)) { Object.assign(G.player, { x: q.x, z: q.z, h: q.h }); onRoad(G, q); } } if (input.use) { sound(S.sim.p.horn); G.people?.alert(S.sim.rig.x, S.sim.rig.z, S.sim.rig.h); }
    const m = S.sim, r = m.rig; m.step(dt, { go: input.y, turn: input.x, brake: input.held('Space') || input.brake, run: input.run }); S.rear = r.v < -0.8 && S.third ? PI * 0 : 0; lookAround(S, input, dt, abs(r.v) > 0.6); S.noteT -= dt; if (r.curb) { S.jolt = max(S.jolt, r.curb * min(1, abs(r.v) / 3)); r.curb = 0; } S.jolt *= Math.exp(-dt * 6);
    if (S.noteT < 0) { const w = r.hitKind && r.bump > 0.4 ? r.hitKind : m.held && abs(r.v) < 0.5 && input.y ? 'people' : null; if (w) { S.note = { train: 'A train is passing. Wait here.', wall: 'That is a wall. Back up with S.', vehicle: 'Another vehicle is in the way.', water: 'That is the river. Back up with S.', drop: 'Too steep to go on.', edge: 'This is the edge of the map.', people: 'Wait for the people ahead. A horn or a bell helps.' }[w] || ''; S.noteT = 3; } else S.note = ''; } this.sync(G, dt);
  },
  sync(G, dt) {
    const r = S.sim.rig, P = G.player, u = car.userData, t = G.t || 0, sh = min(1, abs(r.v) / 6) * (S.sim.surf ? S.sim.surf.rough : 0); P.x = r.x; P.y = r.y; P.z = r.z; P.h = r.h; P.speed = abs(r.v); car.position.set(r.x, r.y + sin(t * 23) * 0.006 * sh + S.jolt * 0.05 * sin(t * 31), r.z); const soft = S.sim.horse ? 0 : 1; car.rotation.set(r.roll + clamp(r.v * r.v * tan(r.steer) / r.wb * 0.0065, -0.06, 0.06) * soft + sin(t * 17) * 0.003 * sh, r.h, r.pitch + clamp(S.sim.a * 0.006, -0.035, 0.03) * soft, 'YZX'); u.drive({ dist: r.dist, speed: abs(r.v), steer: r.steer, t }); for (const q of S.people) q.visible = S.third; pool.update(G.world, r.x, r.y, r.z, r.h, u.length / 2 + (S.sim.horse ? -1 : 0.4)); if (!G.traffic) KU.uLamps.value = clamp((U.uNight.value - 0.25) * 2, 0, 1);
    P.drive = Object.assign(P.drive || {}, { vehicle: u.label, id: S.id, c: u.c, timeTraveler: !S.sim.horse && G.year < 1900, tip: S.noteT > 0 ? S.note : '', kmh: Math.round(abs(r.v) * 3.6), mph: Math.round(abs(r.v) * 2.237), reverse: r.v < -0.1, surface: S.sim.surf ? S.sim.surf.name : '', choices: S.list });
  },
  camera(G) {
    if (G.shot) this.sync(G, 0); const r = S.sim.rig, u = car.userData, C = G.camera; if (S.third) { chase(G, S, r, S.sim.horse ? 2.1 : max(1.35, u.height * 0.9), (u.length * 0.62 + 4.2) * S.back); return; }
    car.updateMatrixWorld(); const e = _v.set(...u.eye).applyMatrix4(car.matrixWorld), h = S.lookH, p = clamp(S.lookP - 0.07, -1.2, 1.1); C.position.copy(e); _q.setFromEuler(_e.set(0, h - PI / 2, 0, 'YXZ')); C.quaternion.copy(car.quaternion).multiply(_q).multiply(_q.setFromEuler(_e.set(p, 0, 0, 'YXZ'))); G.shadowSize = 48; G.focus.set(r.x + cos(r.h + h) * 30, r.y, r.z - sin(r.h + h) * 30);
  },
};
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
export const driveState = () => S;
export default mode;
