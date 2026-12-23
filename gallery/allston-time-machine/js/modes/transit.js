// Wait at a stop, get on, take a seat, look out, ask for a stop, get off. On foot it hands over to walk.js.
// Keys: F "I want this ride", then the player gets on when the doors open; on board, get off at the next stop.
// A second F takes it back. C another seat. V outside view. T brings the next vehicle, or goes to the nearest
// stop. L choose a line and start on board. The words are in about/text.json, the sign is drawn by js/ui/index.js.
import * as THREE from 'three';
import { h as el, json, fill } from '../ui/dom.js';
const { min, max, hypot, round, PI, cos, sin, atan2 } = Math, clamp = (v, a, b) => min(b, max(a, v));
const S = { state: 'foot', v: null, u: null, seat: 0, yaw: 0, pitch: 0, out: false, note: '', noteT: 0, near: null, c: 0, asked: false, want: null, focus: null, first: true, dist: 16 };
let X = null, veil = null; json('about/text.json').then((t) => { X = t && Object.assign(t.transit, { touch: t.touch }); });
const T3 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E1 = new THREE.Euler(0, 0, 0, 'YXZ');
const UI = (G) => { const u = G.plugins.ui; return u && u.sign ? u : null; }, touchy = (G) => !!(UI(G) && UI(G).touch), pick = (G, k) => (touchy(G) && X[k + 'Touch']) || X[k];
const mins = (t) => { const m = Math.max(1, round(t / 60)); return m === 1 ? X.minute : fill(X.minutes, { m }); };
// the name a passenger would use, from the sign on the front
function ride(T, R, st) { const to = st ? T.toward(R, st) : R.t.to, n = T.title(R), W = X.ride, k = R.l.mode; return /^\d+$/.test(n) ? fill(/loop/i.test(to) ? W.loop : W.number, { n, to }) : /^Green Line/.test(n) ? fill(W.green, { n: n.slice(-1), to }) : fill(W[k] || W.bus, { to }); }
// at most two lines: what comes, and what to press
function show(G, a, b, color, buttons) { const u = UI(G); if (!u) return; b = S.note || b; if (u.touch && a.length > 40) { if (S.want || S.note || S.asked) a = b; b = ''; } /* a long name takes both lines of a phone */ u.sign({ lines: [a, b], color, buttons }); }
function say(k, o, t = 5) { if (X) { S.note = fill(X[k], o || {}); S.noteT = t; } }
// one short fade (a quarter second by the clock, however slow the frames are) covers a jump in place or time
function blink() { if (!veil) { veil = el('div', { style: 'position:fixed;inset:0;background:#dfe6e6;opacity:0;pointer-events:none;z-index:2' }); document.body.append(veil); } if (veil.animate) veil.animate([{ opacity: 0.7 }, { opacity: 0 }], { duration: 250, easing: 'ease-out' }); }

const seats = () => { const h = S.u && S.u.hero; return h ? h.model.userData.seats.filter((q) => !q.taken) : []; };
function bestSeat() { const L = seats(); let b = 0, bs = -1e9; L.forEach((q, i) => { const s = (q.win ? 3 : 0) + (Math.abs(q.h || 0) < 0.3 ? 1.5 : 0) + (q.side === 1 ? 0.6 : 0) - Math.abs(q.x) * 0.08; if (s > bs) { bs = s; b = i; } }); return b; }
const seatYaw = (q) => (q && Math.abs(q.h || 0) < 0.3 ? -(q.side || 1) * 0.5 : 0);
function getOn(G, v, u) { S.state = 'ride'; S.v = v; S.u = u || v.units[0]; v.ride = S.u; v.wait = max(v.wait, 5); S.asked = false; S.want = S.focus = null; S.note = ''; G.transit.waiting = false; G.modes.walk.exit(G); G.transit.draw(0); S.seat = bestSeat(); S.yaw = seatYaw(seats()[S.seat]); S.pitch = -0.04; }
// step down on the door side, or beside the last stop if the vehicle has left the map
function getOff(G, at) {
  const v = S.v, P = G.player; if (!v) return; const W = G.world; let x, z; const y = v.y; if (at) { x = at.x; z = at.z; } else { const h = S.u && S.u.hero, D = h && h.model.userData.doors.filter((d) => d.side === v.side && d.part), d = D && D[0]; if (d) { d.part.updateWorldMatrix(true, false); T3.set(d.x, 0, d.side * (v.W / 2 + 1)).applyMatrix4(d.part.matrixWorld); x = T3.x; z = T3.z; } else { x = v.x + sin(v.h) * v.side * (v.W / 2 + 1); z = v.z + cos(v.h) * v.side * (v.W / 2 + 1); } }
  const s = G.transit.clearSpot(x, z, 1.5); P.x = s.x; P.z = s.z; P.y = W.groundY(s.x, s.z, y + 1.2); P.h = v.h - v.side * PI / 2; P.speed = 0; P.body = null; v.ride = null; S.v = S.u = null; S.state = 'foot'; S.near = null; G.modes.walk.enter(G, 'transit');
}
function door(G, v) { let b = null; const P = G.player; for (const u of v.units) { const a = v.pos(v.s - u.off - u.L / 2, {}), q = hypot(a.x - P.x, a.z - P.z); if (!b || q < b.d) b = { d: q, u }; } return b; }
function stand(G, st) { const P = G.player, W = G.world, g = W.groundY(st.x, st.z), s = G.transit.clearSpot(st.x, st.z); P.x = s.x; P.z = s.z; P.y = W.groundY(s.x, s.z, g + 1); P.body = null; G.modes.walk.enter(G, 'heli'); S.near = null; S.c = 0; }
// nobody waits with a nose against the car: step back from any vehicle that is closer than 1.5 m
function stepBack(G, dt) { const P = G.player, W = G.world; for (const v of G.transit.near(P.x, P.z, 4)) { if (Math.abs(v.y - P.y) > 3) continue; const a = {}; let bd = 99, bx = 0, bz = 0; for (let q = v.s + 1; q > v.s - v.L; q -= 1) { v.pos(q, a); const d = hypot(P.x - a.x, P.z - a.z); if (d < bd) { bd = d; bx = P.x - a.x; bz = P.z - a.z; } } const need = v.W / 2 + 1.5 - bd; if (need <= 0) continue; const k = min(need, dt * 4) / (bd || 1), x = P.x + bx * k, z = P.z + bz * k; if (!W.hit(x, z, 0.32, P.y + 0.1)) { P.x = x; P.z = z; } } }

const mode = {
  id: 'transit', name: 'Ride transit', S,
  get onFoot() { return S.state === 'foot'; },
  get riding() { return S.state === 'ride' ? S.v : null; },
  enter(G, from) { S.want = S.focus = null; S.state = 'foot'; S.v = S.u = null; S.near = null; S.c = 0; G.player.body = null; G.modes.walk.enter(G, from); },
  exit(G) { if (S.state === 'ride') getOff(G); G.modes.walk.exit(G); if (G.transit) G.transit.waiting = false; G.player.transit = null; S.note = ''; S.want = S.focus = null; const u = UI(G); if (u) u.sign(null); },
  // r comes from G.transit.next(): go to that stop and wait there
  takeMeThere(G, r) { const q = G.transit.runs.find((R) => R.l.id === r.id && R.ti === (r.ti || 0) && !R.plow), st = q && q.stops.find((s) => s.i === r.k); if (!st) return false; if (G.player.mode !== 'transit') G.setMode('transit'); if (S.state === 'ride') getOff(G); blink(); stand(G, st); S.want = null; S.focus = { R: q, st }; const h = q.P.dir(st.s); G.player.h = h + PI * 0.75 * (st.side || 1); return true; },
  // what Travel calls a ride that G.transit.next() found
  nameOf(G, r) { const R = G.transit.runs.find((q) => q.l.id === r.id && q.ti === (r.ti || 0) && !q.plow), n = R && X ? ride(G.transit, R, R.stops.find((q) => q.i === r.k)) : ''; return n && n[0].toUpperCase() + n.slice(1); },
  // start on board: {id, ti, k} from G.transit.listLines()
  startAboard(G, r) {
    if (G.player.mode !== 'transit') G.setMode('transit'); if (S.state === 'ride') getOff(G); const v = G.transit.board(r.id, r.ti || 0, r.k || 0); if (!v) { say('noRide', { year: G.year }); return false; }
    blink(); const P = G.player; P.x = v.x; P.z = v.z; P.y = v.y; G.camera.position.set(v.x, v.y + 2, v.z); getOn(G, v); return true;
  },
  update(dt, input, G) {
    const T = G.transit; if (S.noteT > 0) S.noteT -= dt; else S.note = ''; if (!T || !X) { G.modes.walk.update(dt, input, G); if (X) show(G, X.loading, '', '', []); return; }
    if (S.first) { S.first = false; const q = new URLSearchParams(location.search); if (q.get('line')) { const l = T.listLines().find((o) => o.id === q.get('line') || o.name === q.get('line')); if (l) { const t = l.tracks[+q.get('dir') || 0] || l.tracks[0]; this.startAboard(G, { id: l.id, ti: t.ti, k: +q.get('stop') || 0 }); return; } } }
    if (input.hit('KeyL')) this.choose(G); const go = input.use || input.hit('KeyE'); if (S.state === 'ride') this.ride(dt, input, G, go); else this.walk(dt, input, G, go);
  },
  walk(dt, input, G, go) {
    const P = G.player, T = G.transit; G.modes.walk.update(dt, input, G); S.c -= dt; if (S.focus && (hypot(S.focus.st.x - P.x, S.focus.st.z - P.z) > 45 || !T.runs.includes(S.focus.R))) S.focus = S.want = null;
    if (!S.near || S.c <= 0) { S.c = 0.25; const all = T.stopsNear(P.x, P.z, 6000), at = all[0], here = at ? all.filter((q) => q.d < max(35, at.d + 25)) : []; if ((T.waiting = !!at && at.d < 40)) for (const q of here) if (!S.focus || q.R === S.focus.R) T.flag(q.R, q.st); S.near = { at, list: at ? T.coming(here.map((q) => [q.R, q.st])) : [] }; }
    const { at, list } = S.near; if (!at) { show(G, fill(X.none, { year: G.year }), '', '', []); P.transit = null; return; } if (at.d < 40) stepBack(G, dt);
    // the ride on the sign: the one chosen, or the next to come
    let e = (S.focus && list.find((q) => q.R === S.focus.R && q.st === S.focus.st)) || list[0]; const far = at.d > 40; let open = null, od = 45;
    if (!far) for (const v of T.vehicles) if (v.state === 'stop' && !v.end && !v.out && v.doors > 0.4 && !v.R.plow && v.R.l.ride !== false && !v.hidden && (!S.want || v.R === S.want.R) && list.some((q) => q.R === v.R && q.st === v.at)) { const d = door(G, v); if (d && d.d < od) { od = d.d; open = { v, u: d.u }; } }
    if (open) e = { R: open.v.R, st: open.v.at, v: open.v, t: 0 }; if (open && (go || S.want)) { getOn(G, open.v, open.u); return; }
    const l = e.R.l, name = ride(T, e.R, e.st), soon = e.t <= 15; let a, b;
    if (far) { a = fill(X.far, { n: round(at.d / 10) * 10 }); b = touchy(G) ? X.farTouch : X.farKey; if (input.hit('KeyT') || go) { blink(); stand(G, at.st); return; } }
    else {
      if (go) { S.want = S.want ? null : { R: e.R, st: e.st }; S.focus = S.want ? { R: e.R, st: e.st } : S.focus; S.note = ''; S.c = 0; }
      if (input.hit('KeyT') && !soon && !open) { blink(); S.focus = { R: e.R, st: e.st }; const v = T.bring(e.R, e.st); P.h = atan2(-(v.z - P.z), v.x - P.x); S.c = 0; S.note = ''; }
      a = fill(open ? X.here : e.t < 45 ? X.coming : X.wait, { ride: name, n: mins(e.t) }); if (!touchy(G) && a.length + e.st.n.length < 62) a = e.st.n + '. ' + a; b = pick(G, S.want ? 'want' : open ? 'board' : soon ? 'askNear' : 'ask');
    }
    const B = X.touch; P.transit = { state: open ? 'boarding' : 'waiting', want: !!S.want, line: T.title(e.R), ride: name, full: l.name, color: l.color, vehicle: e.v ? e.v.plain : '', to: T.toward(e.R, e.st), stop: at.st.n, next: e.t / 60, headway: l.headway, c: l.c, prompt: b, message: a + ' ' + b }; show(G, a, b, l.color, [far ? null : S.want ? B.cancel : B.board, far || !soon ? B.skip : null, null]);
  },
  ride(dt, input, G, go) {
    const P = G.player, T = G.transit, v = S.v, R = v.R, l = R.l; if (v.gone || !T.vehicles.includes(v)) { getOff(G); return; }
    if (v.hidden) { const g = R.t.gaps.find((q) => v.s > q[0] && v.s - v.L < q[1]), to = g && g[1] + v.L + 1.5; blink(); if (g && to < R.P.len - 5) { T.shift(v, to, 2, to); while (R.stops[v.k] && R.stops[v.k].s < v.s) v.k++; say('skipped', {}, 6); } else { getOff(G, R.stops.filter((q) => q.s < v.s).at(-1) || R.stops.at(-1)); say('ended', {}, 7); return; } }
    S.yaw -= input.lookX; S.pitch = clamp(S.pitch + input.lookY, -1.2, 1.2); if (S.yaw > PI) S.yaw -= 2 * PI; if (S.yaw < -PI) S.yaw += 2 * PI; if (input.view) S.out = !S.out; if (S.out && input.zoom) S.dist = clamp(S.dist * (1 + Math.sign(input.zoom) * 0.12), 8, 60);
    if (input.hit('KeyC')) { const L = seats(); if (L.length > 1) { S.seat = (S.seat + 1) % L.length; S.yaw = seatYaw(L[S.seat]); } }
    const stopped = v.state === 'stop' && v.doors > 0.35, st = R.stops[v.k], last = v.k >= R.stops.length - 1;
    if (stopped && (go || S.asked)) { const n = v.at ? v.at.n : ''; getOff(G); if (n) say('at', { stop: n }, 6); return; }
    if (go) { S.note = ''; if (S.asked) { S.asked = false; } else { const near = R.stops.findIndex((q) => q.s > v.s + v.v * v.v / (1.4 * R.drive[2]) + 1); if (near >= 0) { v.k = near; v.ask = true; S.asked = true; } } }
    if (v.end > 2 || (!st && v.s > R.P.len - 30)) { const q = R.stops.at(-1); blink(); getOff(G, q); say('ended', {}, 7); return; }
    P.x = v.x; P.y = v.y; P.z = v.z; P.h = v.h + S.yaw; P.speed = v.v; const cur = st || R.stops.at(-1), name = ride(T, R, cur), stuck = !stopped && v.v < 0.1 && v.still > 3, B = X.touch;
    const a = stopped ? fill(X.at, { stop: v.at ? v.at.n : '' }) : stuck ? fill(X.blocked, { ride: name }) : st ? fill(X.next, { stop: cur.n }) : X.last, b = pick(G, stopped ? 'now' : S.asked ? 'leaving' : 'leave');
    P.transit = { state: stopped ? 'stopped' : 'riding', asked: S.asked, line: T.title(R), ride: name, full: l.name, color: l.color, vehicle: v.plain, to: v.to, next: cur.n, headway: l.headway, c: l.c, prompt: b, message: S.note }; show(G, a, b, l.color, [S.asked && !stopped ? B.cancel : B.off, null, B.seat]);
  },
  camera(G) {
    if (S.state !== 'ride' || !S.v) return G.modes.walk.camera(G); const C = G.camera, v = S.v, W = G.world, L = seats(), q = L[S.seat] || L[0], hero = S.u.hero; G.shadowSize = 62;
    if (!S.out && hero && q) {
      q.part.updateWorldMatrix(true, false); q.part.matrixWorld.decompose(C.position, Q1, T3); C.position.set(q.x + cos(q.h || 0) * 0.06, q.y + 0.74, q.z - sin(q.h || 0) * 0.06).applyMatrix4(q.part.matrixWorld); E1.set(S.pitch, (q.h || 0) + S.yaw - PI / 2, 0); C.quaternion.copy(Q1).multiply(Q2.setFromEuler(E1));
    } else { const a = v.h + S.yaw, d = S.dist + v.units[0].L * 0.4, p = clamp(0.3 - S.pitch, 0.06, 1.3), c = v.pos(v.s - S.u.off - S.u.L / 2, {}); let k = 1; for (; k > 0.3; k -= 0.1) { const x = c.x - cos(a) * cos(p) * d * k, z = c.z + sin(a) * cos(p) * d * k, y = c.y + 1.6 + sin(p) * d * k; if (!W.hit(x, z, 0.4, y)) break; } const x = c.x - cos(a) * cos(p) * d * k, z = c.z + sin(a) * cos(p) * d * k; C.position.set(x, max(c.y + 1.6 + sin(p) * d * k, W.groundY(x, z, c.y + 1) + 0.6), z); C.lookAt(c.x, c.y + 1.6, c.z); }
    G.focus.set(v.x + cos(v.h + S.yaw) * 34, v.y, v.z - sin(v.h + S.yaw) * 34);
  },
  // a small sheet: line and direction, then the stop
  choose(G) {
    const u = UI(G); if (!u || !X) return; const opts = G.transit.listLines().flatMap((l) => l.tracks.map((t) => ({ l, t }))); if (!opts.length) return; const a = el('select', { id: 'atm-line' }), b = el('select', { id: 'atm-stop' }), at = (o) => G.transit.runs.find((R) => R.l.id === o.l.id && R.ti === o.t.ti && !R.plow);
    opts.forEach((o, i) => { const n = ride(G.transit, at(o), null); a.add(new Option(n[0].toUpperCase() + n.slice(1), i)); }); const list = () => { b.replaceChildren(); for (const s of opts[+a.value].t.stops) b.add(new Option(s.n, s.k)); }; a.onchange = list; list();
    u.open('lines', [el('label', {}, X.line, a), el('label', {}, X.stop, b), el('button', { type: 'button', class: 'big', text: X.start, onclick: () => { const o = opts[+a.value], k = +b.value; u.close(); this.startAboard(G, { id: o.l.id, ti: o.t.ti, k }); } })]);
  },
};
export default mode;
