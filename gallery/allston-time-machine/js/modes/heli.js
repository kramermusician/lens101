// Helicopter. W and S lean forward and back, A and D lean and turn, Space climbs, C descends, mouse
// looks around, V switches between the chase view and the cockpit. It keeps its momentum.
import * as THREE from 'three';

let S, ship;
function makeHelicopter() { // a light two-seat bubble helicopter, about 9 m long, facing +x
  const g = new THREE.Group(), M = (c, r = 0.5, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), add = (geo, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const red = M(0x9c2f24), grey = M(0x8d9296, 0.4, 0.6), dark = M(0x202327), glass = new THREE.MeshStandardMaterial({ color: 0x9fb6bf, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false });
  const rod = (a, b, r, m) => { const d = new THREE.Vector3().subVectors(b, a), l = d.length(), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 7), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); o.castShadow = true; g.add(o); }, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const pod = add(new THREE.SphereGeometry(0.95, 28, 20).scale(1.15, 1, 0.86), glass, 1.05, 1.35); pod.castShadow = false; add(new THREE.BoxGeometry(1.5, 0.16, 1.35), red, 0.9, 0.62); add(new THREE.BoxGeometry(0.5, 0.1, 1.2), dark, 0.55, 0.86); add(new THREE.BoxGeometry(0.12, 0.75, 1.2), dark, 0.28, 1.2); add(new THREE.BoxGeometry(0.28, 0.55, 0.5), dark, 1.75, 0.95);
  add(new THREE.BoxGeometry(0.95, 0.85, 0.75), grey, -0.35, 1.15); add(new THREE.CylinderGeometry(0.28, 0.28, 0.95, 14).rotateX(Math.PI / 2), red, -0.25, 1.85, 0); add(new THREE.CylinderGeometry(0.055, 0.075, 1.5, 10), grey, -0.1, 2.15);
  const t0 = [V(-0.7, 1.6, 0.3), V(-0.7, 1.6, -0.3), V(-0.7, 0.85, 0)], t1 = [V(-5.6, 1.75, 0.06), V(-5.6, 1.75, -0.06), V(-5.6, 1.6, 0)]; for (let i = 0; i < 3; i++) rod(t0[i], t1[i], 0.03, red); for (let k = 0; k < 9; k++) { const p = (i, u) => t0[i].clone().lerp(t1[i], u), a = k / 9, b = (k + 1) / 9; for (let i = 0; i < 3; i++) { rod(p(i, a), p((i + 1) % 3, b), 0.016, red); rod(p(i, a), p((i + 1) % 3, a), 0.016, red); } }
  for (const s of [-1, 1]) { rod(V(1.9, 0.08, s * 1.05), V(-1.3, 0.08, s * 1.05), 0.045, grey); rod(V(1.9, 0.08, s * 1.05), V(2.25, 0.25, s * 1.05), 0.045, grey); rod(V(1.2, 0.08, s * 1.05), V(0.9, 0.6, s * 0.45), 0.035, grey); rod(V(-0.6, 0.08, s * 1.05), V(-0.35, 0.75, s * 0.35), 0.035, grey); }
  const rotor = new THREE.Group(); rotor.position.set(-0.1, 2.92, 0); for (const a of [0, Math.PI]) { const b = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.035, 0.28).translate(2.6, 0, 0), dark); b.rotation.y = a; b.castShadow = true; rotor.add(b); } g.add(rotor); const disc = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x20262a, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false })); disc.position.copy(rotor.position); g.add(disc);
  const tail = new THREE.Group(); tail.position.set(-5.65, 1.75, 0.16); const tb = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.02), dark); tail.add(tb); g.add(tail); add(new THREE.BoxGeometry(0.5, 0.03, 1.3), red, -4.9, 1.7); g.userData = { rotor, tail, pod }; return g;
}
const mode = {
  id: 'heli', name: 'Helicopter', timeTraveler: (year) => year < 1946,
  enter(G, from) {
    const P = G.player; if (!ship) ship = makeHelicopter(); G.scene.add(ship); const g = G.world.groundY(P.x, P.z); S = { ...(S || { inside: false }), vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, lookH: 0, lookP: 0, cam: null };
    if (G.shot && G.params.alt !== undefined) P.y = g + G.params.alt; else if (P.y < g + 25) { P.y = Math.max(P.y, g) + (from ? 6 : 60); S.vy = from ? 9 : 0; } P.speed = 0;
  },
  exit(G) { G.scene.remove(ship); },
  update(dt, input, G) {
    const P = G.player, W = G.world; if (input.view) { S.inside = !S.inside; S.cam = null; } S.lookH -= input.lookX; S.lookP = Math.max(-1.2, Math.min(0.9, S.lookP + input.lookY)); if (!input.lookX && !input.lookY && P.speed > 6) { const k = Math.exp(-dt * 0.7); S.lookH *= k; S.lookP *= k; }
    const boost = input.run ? 1.7 : 1, ag = P.y - Math.max(W.groundY(P.x, P.z), W.waterY), tp = -input.y * 0.36, tr = input.x * 0.42; S.pitch += (tp - S.pitch) * Math.min(1, dt * 2.2); S.roll += (tr - S.roll) * Math.min(1, dt * 2.4); S.yaw += (-input.x * 0.85 - S.yaw) * Math.min(1, dt * 2.6); P.h += S.yaw * dt; 
    const c = Math.cos(P.h), s = Math.sin(P.h), fa = -Math.tan(S.pitch) * 24 * boost, sa = Math.tan(S.roll) * 5; S.vx += (c * fa + s * sa) * dt; S.vz += (-s * fa + c * sa) * dt; const dr = Math.exp(-dt * 0.2); S.vx *= dr; S.vz *= dr; const side = S.vx * s + S.vz * c, sk = 1 - Math.exp(-dt * 0.9); S.vx -= s * side * sk; S.vz -= c * side * sk;
    if (!input.y && !input.x) { const h = Math.exp(-dt * 0.35); S.vx *= h; S.vz *= h; } S.vy += (input.lift * 13 * boost - S.vy) * Math.min(1, dt * 1.5); P.x += S.vx * dt; P.z += S.vz * dt; P.y += S.vy * dt;
    const T = W.terrain, pad = 60; if (P.x < T.x0 + pad || P.x > T.x1 - pad) { P.x = Math.max(T.x0 + pad, Math.min(T.x1 - pad, P.x)); S.vx *= -0.2; } if (P.z < T.z0 + pad || P.z > T.z1 - pad) { P.z = Math.max(T.z0 + pad, Math.min(T.z1 - pad, P.z)); S.vz *= -0.2; }
    const hit = W.hit(P.x, P.z, 3.4); if (hit && P.y < hit.b.y1 + 3.5) { if (hit.b.y1 + 3.5 - P.y < 2.5) { P.y = hit.b.y1 + 3.5; S.vy = Math.max(0, S.vy); } else { P.x += hit.nx * hit.depth; P.z += hit.nz * hit.depth; const vn = S.vx * hit.nx + S.vz * hit.nz; if (vn < 0) { S.vx -= hit.nx * vn * 1.3; S.vz -= hit.nz * vn * 1.3; } } }
    const g = Math.max(W.groundY(P.x, P.z), W.waterY + 0.3); if (P.y < g) { P.y = g; S.vy = Math.max(0, S.vy); S.vx *= 0.9; S.vz *= 0.9; } if (P.y > 900) { P.y = 900; S.vy = Math.min(0, S.vy); }
    P.speed = Math.hypot(S.vx, S.vz); const bobY = Math.sin(performance.now() * 0.0011) * 0.12 * Math.min(1, ag / 5); ship.position.set(P.x, P.y + bobY, P.z); ship.rotation.set(0, 0, 0); ship.rotateY(P.h); ship.rotateZ(S.pitch); ship.rotateX(S.roll); ship.userData.rotor.rotation.y += dt * 31; ship.userData.tail.rotation.z += dt * 47; ship.userData.pod.visible = !S.inside;
  },
  camera(G) {
    const P = G.player, C = G.camera; if (G.shot) { ship.visible = false; const p = G.params.pitch ?? -0.5; C.position.set(P.x, P.y, P.z); C.lookAt(P.x + Math.cos(P.h) * Math.cos(p), P.y + Math.sin(p), P.z - Math.sin(P.h) * Math.cos(p)); }
    else if (S.inside) { const o = new THREE.Vector3(1.0, 1.55, -0.25).applyQuaternion(ship.quaternion); C.position.copy(ship.position).add(o); const h = P.h + S.lookH, p = S.lookP - 0.12; C.lookAt(C.position.x + Math.cos(h) * Math.cos(p), C.position.y + Math.sin(p), C.position.z - Math.sin(h) * Math.cos(p)); C.rotateZ(-S.roll * 0.5); }
    else { const h = P.h + S.lookH, p = -0.24 + S.lookP, d = 17, want = new THREE.Vector3(P.x - Math.cos(h) * Math.cos(p) * d, P.y + 2 - Math.sin(p) * d, P.z + Math.sin(h) * Math.cos(p) * d); const g = Math.max(G.world.groundY(want.x, want.z), G.world.waterY) + 1.2; if (want.y < g) want.y = g; if (!S.cam) S.cam = want.clone(); S.cam.lerp(want, 1 - Math.exp(-G.dt * 7)); C.position.copy(S.cam); C.lookAt(P.x + Math.cos(h) * 6, P.y + 1.6 + Math.sin(p) * 2, P.z - Math.sin(h) * 6); }
    const ag = Math.max(0, C.position.y - G.world.terrain.height(P.x, P.z)); G.shadowSize = Math.min(420, 70 + ag * 0.9); const L = Math.min(500, 40 + ag * 0.8); G.focus.set(P.x + Math.cos(P.h) * L, G.world.terrain.height(P.x, P.z), P.z - Math.sin(P.h) * L);
  },
};
export default mode;
