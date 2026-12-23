// On foot. First person, or third person with V. WASD to move, Shift to run, Space to jump.
import * as THREE from 'three';

const EYE = 1.66, R = 0.32;
let S, body;
function makeBody() { // a plain figure in a coat, for the third person view
  const g = new THREE.Group(), m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }), add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const coat = m(0x3c4a52), dark = m(0x26282c), skin = m(0xa9765a), leg = new THREE.CapsuleGeometry(0.075, 0.62, 3, 8).translate(0, -0.38, 0), arm = new THREE.CapsuleGeometry(0.052, 0.5, 3, 8).translate(0, -0.27, 0);
  g.userData.legs = [add(leg, dark, 0, 0.86, 0.09), add(leg, dark, 0, 0.86, -0.09)]; add(new THREE.CapsuleGeometry(0.17, 0.42, 4, 12).scale(0.8, 1, 1.15), coat, 0, 1.13, 0); g.userData.arms = [add(arm, coat, 0, 1.38, 0.25), add(arm, coat, 0, 1.38, -0.25)]; add(new THREE.SphereGeometry(0.108, 16, 12).scale(1, 1.18, 0.92), skin, 0.01, 1.6, 0); add(new THREE.SphereGeometry(0.117, 16, 10, 0, 6.3, 0, 1.7), dark, -0.012, 1.635, 0); return g;
}
const mode = {
  id: 'walk', name: 'Walk',
  enter(G, from) {
    const P = G.player; S = S || { third: false }; Object.assign(S, { pitch: G.shot ? (G.params.pitch ?? 0) : 0, vy: 0, bob: 0, vx: 0, vz: 0, air: false, eye: 0 });
    const s = G.world.freeSpot(P.x, P.z, R + 0.05); P.x = s.x; P.z = s.z; P.y = G.world.groundY(s.x, s.z, from === 'heli' || !from ? undefined : P.y + 1); P.speed = 0; S.base = P.y; S.bx = P.x; S.bz = P.z; if (!body) body = makeBody(); body.visible = S.third; G.scene.add(body);
  },
  exit(G) { G.scene.remove(body); },
  update(dt, input, G) {
    const P = G.player, W = G.world; if (input.view) S.third = !S.third; P.h -= input.lookX; S.pitch = Math.max(-1.35, Math.min(1.35, S.pitch + input.lookY));
    const wading = W.isWater(P.x, P.z) && P.y < W.waterY + 0.2, top = (input.run ? 5.6 : 1.9) * (wading ? 0.4 : 1), f = input.y, r = input.x, l = Math.max(1, Math.hypot(f, r)), c = Math.cos(P.h), s = Math.sin(P.h);
    const tx = (c * f + s * r) / l * top, tz = (-s * f + c * r) / l * top, k = 1 - Math.exp(-dt * (S.air ? 2 : 11)); S.vx += (tx - S.vx) * k; S.vz += (tz - S.vz) * k;
    if (Math.hypot(P.x - S.bx, P.z - S.bz) > 8 || (!S.air && Math.abs(P.y - S.base) > 0.5)) { S.base = P.y; S.bx = P.x; S.bz = P.z; }   // moved by a link or a year change
    const dist = Math.hypot(S.vx, S.vz) * dt, n = Math.max(1, Math.ceil(dist / 0.12));
    for (let i = 0; i < n; i++) {
      const ox = P.x, oz = P.z; let x = ox + S.vx * dt / n, z = oz + S.vz * dt / n; for (let t = 0; t < 4; t++) { const h = W.hit(x, z, R, P.y + 0.1); if (!h) break; x += h.nx * (h.depth + 0.001); z += h.nz * (h.depth + 0.001); }
      const g = this.floor(W, x, z, P.y); // too tall to step onto, too steep to climb, or off the map
      // no stepping, sliding or jumping off the side of a bridge, a high bank or a raised street
      if (this.drop(W, x, z, g)) { if (!this.drop(W, x, oz)) z = oz; else if (!this.drop(W, ox, z)) x = ox; else break; if (W.hit(x, z, R * 0.6, P.y + 0.1)) break; P.x = x; P.z = z; continue; }
      if (!W.inBounds(x, z, 4) || (!S.air && g - P.y > 0.5) || W.hit(x, z, R * 0.6, P.y + 0.1)) break; P.x = x; P.z = z; if (!S.air && Math.abs(g - P.y) < 0.75) P.y += (g - P.y) * Math.min(1, dt * 22 / n + 0.12);
    }
    const g = this.floor(W, P.x, P.z, P.y); if (!S.air && input.jump) { S.vy = 3.6; S.air = true; } if (!S.air && P.y - g > 0.75) { S.air = true; S.vy = 0; }
    if (S.air) { S.vy -= 9.8 * dt; P.y += S.vy * dt; if (P.y <= g) { P.y = g; S.air = false; S.vy = 0; } } else if (P.y < g) P.y = Math.min(g, P.y + dt * 6); else P.y = Math.max(g, P.y - dt * 6);
    if (!S.air) { S.base = P.y; S.bx = P.x; S.bz = P.z; }   // the last footing, which a jump is measured from
    P.speed = Math.hypot(S.vx, S.vz); S.bob += P.speed * dt; body.visible = S.third; if (S.third) { const a = Math.sin(S.bob * 3.6) * Math.min(0.6, P.speed * 0.28), u = body.userData; u.legs[0].rotation.z = a; u.legs[1].rotation.z = -a; u.arms[0].rotation.z = -a * 0.8; u.arms[1].rotation.z = a * 0.8; if (P.speed > 0.2) { const want = Math.atan2(-S.vz, S.vx); let d = want - body.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); body.rotation.y += d * Math.min(1, dt * 10); } body.position.set(P.x, P.y, P.z); }
  },
  drop(W, x, z, g = this.floor(W, x, z, S.base)) { const d = S.base - g; if (d < 1.2) return false; if (d > 2.2) return true; const r = W.roadsys.at(S.bx, S.bz, W.year, S.base + 0.4); return W.isWater(x, z) || !!(r && r.road.b && Math.abs(r.y - S.base) < 1); },
  floor(W, x, z, y) { let g = W.groundY(x, z, y + 0.4); const s = W.standY(x, z, y); if (s !== null && s > g) g = s; return W.isWater(x, z) ? Math.max(g, W.waterY - 1.1) : g; },
  camera(G) {
    const P = G.player, C = G.camera, cp = Math.cos(S.pitch), dx = Math.cos(P.h) * cp, dy = Math.sin(S.pitch), dz = -Math.sin(P.h) * cp; const bob = S.third || G.shot ? 0 : Math.sin(S.bob * 7.2) * 0.018 * Math.min(1, P.speed / 1.5);
    if (S.third) { let d = 4.2; const ex = P.x, ey = P.y + 1.55, ez = P.z; for (let t = 0.4; t <= 4.2; t += 0.2) { const x = ex - dx * t, z = ez - dz * t, y = ey - dy * t + 0.35; if (G.world.hit(x, z, 0.2, y) || G.world.groundY(x, z, y + 0.5) > y - 0.15) { d = t - 0.25; break; } } C.position.set(ex - dx * d, ey - dy * d + 0.35, ez - dz * d); C.lookAt(ex + dx * 3, ey + dy * 3, ez + dz * 3); }
    else { C.position.set(P.x, P.y + EYE + bob, P.z); C.lookAt(P.x + dx, P.y + EYE + bob + dy, P.z + dz); }
    G.shadowSize = 62; G.focus.set(P.x + Math.cos(P.h) * 38, P.y, P.z - Math.sin(P.h) * 38);
  },
};
export default mode;
