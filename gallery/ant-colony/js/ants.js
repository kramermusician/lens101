// Individual ants. Each one senses only what is under and just ahead of her.
import { clamp, smooth, EX, EZ, FRONT, TW, TD, MIDDEN } from './world.js';
import { outdoors, speedOf } from './colony.js';
export const MAXA = 750;
const NAMES = 'Mabel Odette Pip Juno Fern Bruna Inez Tilly Wren Zadie Olive Dot Marta Hazel Nell Beatriz Suki Greta Lupe Ada Ximena Bibi Cleo Edda Fig Gilda Hana Iris Jo Kiki Lotte Minnie Nori Opal Petra Quill Rosa Saoirse Thea Una Vesna Willa Yuki Zora Anouk Birdie Coco Dilys Etta Flo'.split(' ');
const R = Math.random, gauss = () => (R() + R() + R() - 1.5) * 1.4, NZ = FRONT - .9;
const norm = a => { const l = Math.hypot(a.fx, a.fy, a.fz) || 1; a.fx /= l; a.fy /= l; a.fz /= l; };
let uid = 1;

export class Ants {
  constructor(S) { this.S = S; this.list = []; this.corpses = []; this.pend = 0; this.out = 0; this.diggers = 0; this.broodAt = {}; this.broodNode = -1; this.stat = {}; this.visit = new Map(); this.clock = 0; this.trips = 0; this.placeQueen(); }
  get rep() { return this.S.colony.pop / Math.max(1, this.list.length); }
  make(node, young) {
    const N = this.S.nest.nodes[node], a = { id: uid++, name: NAMES[R() * NAMES.length | 0], born: this.S.now - (young ? 0 : (3 + R() * 90) * 864e5), out: false, goal: 'idle', x: N.x, y: N.y, z: NZ, fx: 1, fy: 0, fz: 0, nx: 0, ny: 0, nz: 1, surf: null, node, path: [], s: 0, lane: (R() - .5) * .5, ox: 0, oy: 0, tx: 0, ty: 0, load: null, wait: R() * 6, t: 0, ph: R() * 6, mv: 0, drunk: 0, caf: 0, oleic: 0, dust: 0, dye: [0, 0, 0], dyeA: 0, hp: 1, size: .88 + R() * .24, trips: 0, carried: null, slip: 0, fall: 0 };
    this.spot(a, N); a.ox = a.tx; a.oy = a.ty; this.put(a, N); return a;
  }
  placeQueen() { const rooms = this.S.nest.rooms(), r = rooms[0] || this.S.nest.nodes[0]; this.queen = this.make(r.id); this.queen.isQueen = true; this.queen.name = 'the queen'; this.queen.size = 1.75; this.queen.home = r.id; this.broodNode = r.id; this.broodAt = { [r.id]: 1 }; }
  put(a, N) { a.x = N.x + a.ox; a.y = N.y + a.oy; a.z = NZ; }
  spot(a, N) { if (N.t === 'room') { const u = (R() * 2 - 1) * .82, q = Math.sqrt(1 - u * u); a.tx = u * N.rx * N.cp; a.ty = (a.brooding ? -.55 : (R() * 1.5 - .85)) * N.ry * q * .8; } else { a.tx = (R() - .5) * N.w; a.ty = (R() - .5) * N.w; } }
  sync() { // keep the visible ants in step with the census
    const c = this.S.colony, want = c.queen || c.pop ? Math.min(MAXA, Math.ceil(c.pop)) : 0, L = this.list; let n = 0;
    while (L.length < want && n++ < 60) { const rooms = this.S.nest.rooms(), young = c.callow > 0; if (young) c.callow -= 1; const N = young && this.broodNode >= 0 ? this.S.nest.nodes[this.broodNode] : rooms[R() * rooms.length | 0] || this.S.nest.nodes[0]; L.push(this.make(N.id, young)); }
    if (L.length >= want) c.callow = 0;
    n = 0; while (L.length > want && n++ < 60) { let i = L.findIndex(a => !a.out && !a.load); if (i < 0) i = 0; this.drop(L[i]); L.splice(i, 1); }
  }
  drop(a) { a.gone = true; if (a.cargo) { a.cargo.carried = null; a.cargo = null; } if (a.load && a.load.k === 'corpse' && a.load.ref) a.load.ref.by = null; }
  kill(a, cause) {
    if (a.gone || a.isQueen) return; this.drop(a); if (a.carried) { a.carried.cargo = null; a.carried = null; } const i = this.list.indexOf(a); if (i >= 0) this.list.splice(i, 1); this.S.colony.lose(Math.max(1, Math.round(this.rep)), cause);
    if (a.out) this.body(a.x, a.y, a.z, a); else this.pend = Math.min(12, this.pend + 1);
  }
  body(x, y, z, a) { this.corpses.push({ x, y, z, r: R() * 6, age: 0, size: a ? a.size : 1, dust: a ? a.dust : 0, dye: a ? a.dye : [0, 0, 0], dyeA: a ? a.dyeA : 0, by: null, done: false }); if (this.corpses.length > 160) this.corpses.shift(); }

  step(h, scale) {
    const S = this.S, c = S.colony, w = S.world; this.clock += h; this.scale = scale;
    this.F = outdoors(c, w); let out = 0, dig = 0; const L = this.list; for (const a of L) { if (a.out) out++; if (a.goal === 'dig') dig++; } this.out = out; this.diggers = dig;
    c.recruit = clamp(c.recruit * Math.exp(-h / 260)); c.caf *= Math.exp(-h * scale / 14400);
    this.alarmIn = w.alarm[w.idx(EX, EZ - 1)] > .12; this.homeT = w.soilT(-10);
    for (let i = L.length - 1; i >= 0; i--) { const a = L[i]; if (a) this.one(a, h); }
    this.one(this.queen, h);
    for (const b of this.corpses) if (!b.by) b.age += h * scale / 86400;
    if (this.corpses.length && this.corpses[0].age > 25) this.corpses.shift();
  }
  one(a, h) {
    const hs = h * this.scale; if (a.dyeA > 0) a.dyeA = Math.max(0, a.dyeA - hs / 160000); if (a.drunk > 0) a.drunk = Math.max(0, a.drunk - hs / 900); if (a.caf > 0) a.caf = Math.max(0, a.caf - hs / 5400); if (a.oleic > 0) a.oleic = Math.max(0, a.oleic - hs / 7200);
    if (a.carried) { const b = a.carried; if (b.gone || !b.out) { a.carried = null; } else { a.x = b.x + b.fx * .55 * b.size; a.y = b.y + b.fy * .5 + .22; a.z = b.z + b.fz * .55 * b.size; a.fx = -b.fx; a.fy = -b.fy; a.fz = -b.fz; a.nx = b.nx; a.ny = b.ny; a.nz = b.nz; a.mv = 0; a.surf = null; return; } }
    if (a.dust > 0 && !a.isQueen) { a.hp -= Math.min(.02, a.dust * hs / 12000); }
    if (a.hp <= 0) return this.kill(a, a.hurt || 'harm'); if (a.hp < 1 && !a.dust) a.hp = Math.min(1, a.hp + h / 400);
    if (a.out) this.outside(a, h); else this.inside(a, h);
  }
  // ------------------------------------------------------------- in the nest
  inside(a, h) {
    const S = this.S, nest = S.nest, w = S.world, N = nest.nodes[a.node], T = w.soilT(a.y); a.surf = null; a.nx = 0; a.ny = 0; a.nz = 1;
    const v = S.colony.sp.speed * speedOf(S.colony.sp, T) * (a.isQueen ? .28 : .62) * (S.colony.caf > .1 ? 1.25 : 1), fl = S.floodY;
    if (a.y < fl) { a.hp -= h / 260; a.hurt = 'drowning'; if (a.isQueen) a.hp = 1; if (a.goal !== 'fleeUp') { const dry = nest.rooms().filter(n => n.y - n.ry > fl + .4).sort((p, q) => p.y - q.y)[0]; a.goal = 'fleeUp'; a.wait = 0; this.go(a, dry ? dry.id : 0); } }
    if (a.wait > 0) { a.wait -= h; a.mv = a.goal === 'dig' && a.face ? .35 : 0; if (a.wait <= 0 && a.face) this.bite(a); return; }
    if (a.path.length) return this.walkTunnel(a, h * v);
    // wander inside the chamber until arrival at the chosen spot
    const dx = a.tx - a.ox, dy = a.ty - a.oy, d = Math.hypot(dx, dy); if (d > .08) { const q = Math.min(d, h * v * .7); a.ox += dx / d * q; a.oy += dy / d * q; this.face(a, dx / d, dy / d, h); a.mv = v * .7; a.ph += q; this.put(a, N); return; }
    a.mv = 0; this.arrive(a, N); if (!a.path.length && a.wait <= 0) this.decide(a, N);
  }
  face(a, fx, fy, h) { const k = Math.min(1, h * 14); a.fx += (fx - a.fx) * k; a.fy += (fy - a.fy) * k; a.fz = 0; norm(a); }
  go(a, id) { if (a.seg) { // finish or reverse the current tunnel first
      const g = a.seg, back = g.from, fwd = g.to, pa = this.S.nest.path(back, id), pb = this.S.nest.path(fwd, id); if (pa.length && pa[0] === fwd) { a.path = pa; } else { a.path = pb[0] === back ? pb : [back, ...pa]; if (pb[0] === back || pa[0] !== fwd) { a.seg = { from: fwd, to: back }; a.s = g.L - a.s; a.node = fwd; if (a.path[0] !== back) a.path.unshift(back); } } return; }
    a.path = this.S.nest.path(a.node, id); }
  walkTunnel(a, d) {
    const nest = this.S.nest; if (!a.seg) { a.seg = { from: a.node, to: a.path[0] }; a.s = 0; }
    const A = nest.nodes[a.seg.from], B = nest.nodes[a.seg.to], down = B.p === A.id, E = down ? B : A, P = E.pts; a.seg.L = E.len; const max = down && E.prog < 1 ? Math.max(.05, E.prog * E.len - .35) : E.len;
    a.s = Math.min(max, a.s + d); a.ph += d; a.mv = 2; const u = clamp((down ? a.s : E.len - a.s) / E.len, 0, 1) * (P.length - 1), i = Math.min(P.length - 2, u | 0), f = u - i, p = P[i], q = P[i + 1] || p; let tx = q[0] - p[0], ty = q[1] - p[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const px = p[0] + (q[0] - p[0]) * f, py = p[1] + (q[1] - p[1]) * f, lane = a.lane * E.w * 1.1, bl = Math.min(1, a.s / 1.2);
    const X = px - ty * lane, Y = py + tx * lane; a.x = A.x + a.ox + (X - A.x - a.ox) * bl; a.y = A.y + a.oy + (Y - A.y - a.oy) * bl; if (bl >= 1) { a.x = X; a.y = Y; }
    a.z = NZ; this.face(a, down ? tx : -tx, down ? ty : -ty, .05);
    if (a.s >= max - 1e-4) {
      if (down && E.prog < 1) { a.face = E.id; a.wait = 3 + R() * 5; return; }
      a.node = B.id; a.path.shift(); a.seg = null; a.ox = a.x - B.x; a.oy = a.y - B.y; if (!a.path.length) this.spot(a, B); else { a.ox = 0; a.oy = 0; if (B.t === 'room') { a.ox = a.x - B.x; a.oy = a.y - B.y; } }
      if (B.t === 'door' && (a.goal === 'out' || a.goal === 'dump' || a.goal === 'bury' || a.goal === 'alarm')) this.emerge(a);
    }
  }
  bite(a) { // take a mouthful of soil
    const S = this.S, J = S.nest.job; a.face = null; if (!J) { a.goal = 'idle'; this.turnBack(a); return; }
    const m = S.world.soilT(J.y), soft = clamp(.4 + S.moistDeep, .35, 1.3); if (S.nest.dig(.035 * S.colony.sp.dig * soft * this.scale * Math.max(1, this.rep) * (m > 5 ? 1 : .2))) S.colony.say(J.t === 'room' ? 'Diggers have opened a new chamber.' : 'Diggers have finished a new tunnel.', 'good');
    S.colony.dug++; S.addMound(.00006 * this.scale * Math.max(1, this.rep)); a.load = { k: 'dirt' }; a.goal = 'dump'; this.turnBack(a, 0);
  }
  turnBack(a, to = a.node) { if (a.seg) { const g = a.seg; a.s = Math.max(0, g.L - a.s); a.seg = { from: g.to, to: g.from, L: g.L }; a.node = g.to; a.path = [g.from, ...this.S.nest.path(g.from, to)]; } else this.go(a, to); }
  arrive(a, N) {
    const c = this.S.colony; if (a.goal === 'store' && a.load) { a.load = null; a.goal = 'idle'; a.wait = 3 + R() * 6; }
    else if (a.goal === 'moveBrood') { if (a.load) { const t = a.load.n; this.broodAt[N.id] = (this.broodAt[N.id] || 0) + t; a.load = null; a.goal = 'idle'; } else { const have = this.broodAt[N.id] || 0, n = Math.min(have, Math.max(.012, 1 / Math.max(20, c.brood)) * Math.max(1, this.scale * .15)); if (n > 0 && this.broodNode >= 0 && this.broodNode !== N.id) { this.broodAt[N.id] = have - n; if (this.broodAt[N.id] < .004) delete this.broodAt[N.id]; a.load = { k: 'brood', n }; this.go(a, this.broodNode); } else a.goal = 'idle'; } }
    else if (a.goal === 'dig' && N === this.S.nest.job && N.prog >= 1) { a.face = N.id; a.wait = 3 + R() * 5; }
    else if (a.goal === 'fleeUp') { a.goal = 'idle'; a.wait = 2; }
  }
  decide(a, N) {
    const S = this.S, c = S.colony, nest = S.nest, n = this.list.length, cold = this.homeT < 8; a.goal = 'idle';
    if (a.isQueen) { if (N.id !== this.broodNode && this.broodNode >= 0 && R() < .5) this.go(a, this.broodNode); else { this.spot(a, N); a.ty = -N.ry * (.1 + R() * .25); a.wait = 8 + R() * 25; } return; }
    if (this.alarmIn && R() < .7) { a.goal = 'alarm'; return this.go(a, 0); }
    if (this.pend > 0 && R() < .2) { this.pend--; a.load = { k: 'corpse', size: 1 }; a.goal = 'bury'; return this.go(a, 0); }
    if (this.out < this.F * n && R() < .55) { a.goal = 'out'; return this.go(a, 0); }
    if (!cold && nest.job && this.diggers < Math.min(26, Math.max(4, n * .09)) && R() < .5) { a.goal = 'dig'; return this.go(a, nest.job.id); }
    const from = Object.keys(this.broodAt).find(k => +k !== this.broodNode && this.broodAt[k] > 0); if (from !== undefined && R() < .5) { a.goal = 'moveBrood'; return this.go(a, +from); }
    const rooms = nest.rooms(); a.brooding = false;
    if (rooms.length && (R() < (cold ? .5 : .22) || N.t !== 'room')) { const r = R(), t = cold || r < .5 ? this.broodNode : rooms[R() * rooms.length | 0].id; if (t >= 0) { a.brooding = t === this.broodNode; a.wait = 0; this.go(a, t); if (a.path.length) return; } }
    a.brooding = N.id === this.broodNode && R() < .6; this.spot(a, N); a.wait = (cold ? 20 : 3) + R() * 16;
  }
  emerge(a) { a.out = true; a.seg = null; a.path = []; a.surf = null; const th = Math.PI + (R() * 1.0 - .5) * Math.PI; a.x = EX + (R() - .5) * .5; a.z = EZ - .3; a.y = this.S.world.height(a.x, a.z); a.fx = Math.sin(th); a.fz = Math.cos(th); a.fy = 0; a.nx = 0; a.ny = 1; a.nz = 0; a.t = 0; a.t2 = a.goal === 'dump' ? 1.2 + R() * 2.4 : 70 + R() * 170; a.sniff = 0; a.head = Math.atan2(a.fz, a.fx); a.climb = 0; if (a.goal === 'out') a.goal = 'search'; }
  enter(a) {
    const S = this.S, c = S.colony; a.out = false; a.surf = null; a.node = 0; a.seg = null; a.ox = 0; a.oy = 0; a.path = []; a.wait = 0; a.y = S.nest.nodes[0].y; a.x = EX; a.face = null;
    if (a.cargo) { a.cargo.carried = null; a.cargo = null; }
    if (a.load && a.load.k === 'food') { c.store(a.load, this.scale * this.rep); a.trips++; this.trips++; c.recruit = clamp(c.recruit + 2.2 / Math.max(30, this.list.length)); a.goal = 'store'; const rooms = S.nest.rooms(), q = S.storeNode ?? (rooms[0] && rooms[0].id); this.go(a, q >= 0 ? q : 0); }
    else { a.load = null; a.goal = 'idle'; const rooms = S.nest.rooms(); if (rooms.length) this.go(a, rooms[R() * rooms.length | 0].id); }
  }
  // ------------------------------------------------------------- on the surface
  outside(a, h) {
    const S = this.S, w = S.world, c = S.colony, sp = c.sp, k = w.idx(a.x, a.z), onGround = !a.surf, T = w.tempAt(k), th = S.things;
    if (a.fall) { a.fall += h * 160; a.y -= a.fall * h; a.mv = 1; const g = w.height(a.x, a.z); if (a.y <= g) { a.y = g; a.fall = 0; a.surf = null; a.nx = 0; a.ny = 1; a.nz = 0; a.fy = 0; norm(a); a.wait = .4; } return; }
    if (onGround) this.touch(a, k, h, T); if (a.gone) return;
    if (a.wait > 0) { a.wait -= h; a.mv = a.feeding ? .12 : 0; if (a.wait <= 0 && a.feeding) this.fill(a); return; }
    if (a.drunk > .75) { a.mv = 0; return; }
    a.t += h; let v = sp.speed * speedOf(sp, T) * a.size; if (a.load) v *= .8; if (a.cargo) v *= .55; if (a.caf > .05) v *= 1.6; if (a.drunk) v *= 1 - a.drunk * .7;
    const al = w.alarm[k]; if (al > .1) { v *= 1.55; if (a.goal === 'search' && R() < h * .5) a.t2 = Math.max(a.t2, a.t + 20); }
    if (onGround) v *= 1 - .8 * clamp(w.honey[k] * .16) - .55 * clamp(w.snow[k]); v = Math.max(v, .05);
    // leave: too long out, bad weather, or the larder is full
    if (a.goal === 'search' || a.goal === 'alarm') { if (a.t > a.t2 || (this.F < .02 && R() < h * .3) || (w.rainNow > .3 && w.air > 0 && R() < h * .05)) a.goal = 'home'; else this.lookAround(a, h, k); if (a.wait > 0) return; }
    if (a.goal === 'home' && !a.load && !a.cargo && a.t > a.t2 + 400) { a.x += (EX - a.x) * h * .1; a.z += (EZ - a.z) * h * .1; if (a.surf) { a.surf = null; a.fall = 1; } }
    if (a.surf) this.onThing(a, v * h, h); else this.onGround(a, v * h, h, k);
    a.ph += v * h; a.mv = v;
  }
  touch(a, k, h, T) { // chemistry underfoot
    const w = this.S.world, hs = h * this.scale;
    if (w.alcohol[k] > .15) a.drunk = Math.min(1.5, a.drunk + h * w.alcohol[k] * .22);
    if (w.coffee[k] > .2 && R() < h) a.caf = 1;
    if (w.de[k] > .1) { a.dust = Math.min(1, a.dust + h * .35 * Math.min(1.5, w.de[k])); a.hurt = 'dust'; }
    if (w.oleic[k] > .12) { if (!a.oleic) this.S.colony.once('oleic' + (this.S.now / 36e5 | 0), `${a.name} smells dead. Her sisters will carry her to the graveyard, alive and kicking.`, 'fun'); a.oleic = 1; }
    if (w.vinegar[k] > .5) { a.hp -= h * w.vinegar[k] * .01; a.hurt = 'vinegar'; }
    if (T > 46) { a.hp -= h * (T - 46) * .012; a.hurt = 'heat'; } if (T < -4) { a.hp -= Math.min(.01, hs * .00002 * (-4 - T)); a.hurt = 'cold'; }
    if (w.water[k] > .3) { a.hp -= h * .03; a.hurt = 'drowning'; a.wetT = 1; } if (w.honey[k] > 7 && !a.feeding) { a.hp -= h * .0015; a.hurt = 'honey'; }
    if (a.dust > 0 && w.water[k] > .02) a.dust = Math.max(0, a.dust - h * .3);
  }
  lookAround(a, h, k) {
    const S = this.S, w = S.world, c = S.colony; a.sniff -= h; if (a.sniff > 0) return; a.sniff = .35 + R() * .3; a.aim = null;
    // sweet puddle or honey right here
    if (!a.surf && !a.load) { const s = w.sweet(k); if (s > .4 && w.vinegar[k] < .3 && w.cinnamon[k] < .4 && (c.want > .02 || R() < .02)) { a.wait = 4 + R() * 8; a.feeding = { cell: k }; return; } }
    if (!a.surf && T_hot(w, k) && w.water[k] > .03 && w.water[k] < .16 && R() < .1) { a.wait = 3; a.drinking = 1; return; }
    // bodies and sisters who smell like bodies
    if (!a.load && !a.cargo && !a.surf && a.goal === 'search') {
      for (const b of this.corpses) if (!b.by && !b.done && b.age > .004 && Math.abs(b.x - a.x) < 1.6 && Math.abs(b.z - a.z) < 1.6 && R() < .4) { b.by = a; a.load = { k: 'corpse', ref: b, size: b.size }; a.goal = 'bury'; return; }
      if (w.has('oleic') || this.anyOleic) for (const b of this.list) if (b.oleic > .05 && b !== a && b.out && !b.carried && !b.cargo && !b.surf && !a.oleic && Math.abs(b.x - a.x) < 1.8 && Math.abs(b.z - a.z) < 1.8 && Math.hypot(b.x - MIDDEN.x, b.z - MIDDEN.z) > 5) { b.carried = a; a.cargo = b; a.goal = 'bury'; return; }
    }
    // food she can smell: things, then puddles
    let best = null, bd = 1e9; if (c.want + c.wantP > .05) for (const t of S.things.list) { if (!t.food || t.held || t.left < .01) continue; const need = Math.max(c.want * (t.food.c > 5 ? 1 : 0), c.wantP * (t.food.p > 5 ? 1 : 0)); if (need < .04) continue; const d = Math.hypot(t.x - a.x, t.y - a.y, t.z - a.z); if (d < 15 * (.45 + .55 * t.access) && d < bd && R() < .35 + need) { bd = d; best = t; } }
    if (!best && c.want > .03) for (let i = 0; i < 5; i++) { const an = R() * 6.28, r = R() * 7, x = a.x + Math.cos(an) * r, z = a.z + Math.sin(an) * r; if (Math.abs(x) > 44 || Math.abs(z) > 24.4) continue; if (w.sweet(w.idx(x, z)) > .4) { a.aim = { x, y: w.height(x, z), z }; a.aimT = 3; break; } }
    if (best) { a.aim = { x: best.x, y: best.y, z: best.z, id: best.id }; }
  }
  fill(a) {
    const S = this.S, w = S.world, c = S.colony, f = a.feeding; a.feeding = null; const cap = 1.5 * a.size * a.size, m = cap * this.scale * Math.max(1, this.rep);
    if (f.cell !== undefined) {
      const k = f.cell, s = w.sweet(k); if (s < .15) return; const q = Math.min(1, m / s), got = Math.min(cap, s / (this.scale * Math.max(1, this.rep))); const dy = Math.max(w.dyeR[k], w.dyeG[k], w.dyeB[k]);
      a.load = { k: 'food', m: got, c: .9, p: 0, col: w.honey[k] > w.sugar[k] ? [.95, .6, .12] : [.95, .9, .75], tox: Math.min(w.boric[k], m) * .12 / Math.max(1, this.scale), caf: w.coffee[k] > .1, dye: dy > .05 ? [w.dyeR[k] / dy, w.dyeG[k] / dy, w.dyeB[k] / dy] : null, dyeA: dy > .05 ? 1 : 0 };
      if (w.boric[k] > .01) c.once('borax' + (S.now / 864e5 | 0), 'Workers are drinking the borax syrup and carrying it home.', 'bad');
      if (dy > .05) { a.dye = a.load.dye.slice(); a.dyeA = 1; c.once('dye' + a.dye.map(Math.round).join(''), 'Look at their abdomens. The dyed syrup shows through the skin.', 'fun'); }
      for (const n of ['sugar', 'honey', 'boric', 'cola', 'dyeR', 'dyeG', 'dyeB']) w[n][k] *= 1 - q; this.found(a, 'puddle', w.honey[k] > .3 ? 'honey' : 'a sweet puddle');
      if (w.alcohol[k] > .15) a.drunk = Math.min(1.3, a.drunk + .7);
    } else {
      const t = f.thing; if (!t || t.gone || !t.food || t.left < .005) return; const tot = t.food.c + t.food.p, got = Math.min(cap, tot / (this.scale * Math.max(1, this.rep))), wc = t.food.c * c.want + 1e-6, wp = t.food.p * c.wantP * 3 + 1e-6, fc = clamp(wc / (wc + wp), t.food.c / tot * .3, 1 - t.food.p / tot * .3);
      const take = got * this.scale * Math.max(1, this.rep); t.food.c = Math.max(0, t.food.c - take * fc); t.food.p = Math.max(0, t.food.p - take * (1 - fc)); a.load = { k: 'food', m: got, c: fc, p: 1 - fc, col: t.kind.crumb || [.9, .85, .7] }; this.found(a, 't' + t.key + (S.now / 864e5 | 0), t.kind.the);
    }
    a.goal = 'home'; a.fx = -a.fx; a.fz = -a.fz; a.fy = -a.fy; a.aim = null;
  }
  found(a, key, what) { this.S.colony.once('f' + key + (key === 'puddle' ? this.S.now / 216e5 | 0 : ''), `${a.name} found ${what} and is laying a trail home.`, 'good'); }

  onGround(a, d, h, k) {
    const S = this.S, w = S.world, home = a.goal === 'home', al = w.alarm[k]; let hx = Math.cos(a.head = Math.atan2(a.fz, a.fx)), hz = Math.sin(a.head), turn = gauss() * (a.caf ? .5 : 1) * Math.sqrt(h) * (a.goal === 'search' ? 1.5 : .8);
    const dE = Math.hypot(a.x - EX, a.z - EZ);
    if (home && dE < 1.1) return this.enter(a);
    let gx = 0, gz = 0;
    if (home) { gx = EX - a.x; gz = EZ - .2 - a.z; } else if (a.goal === 'bury') { gx = MIDDEN.x - a.x; gz = MIDDEN.z - a.z; if (Math.hypot(gx, gz) < 1.4 + (a.id % 5) * .5) return this.bury(a); }
    else if (a.aim) { gx = a.aim.x - a.x; gz = a.aim.z - a.z; if (Math.hypot(gx, gz) < .4) a.aim = null; }
    const steer = (x, z, g) => { const t = Math.atan2(z, x); let q = t - a.head; q = Math.atan2(Math.sin(q), Math.cos(q)); turn += clamp(q * g * h, -.5, .5); };
    if (gx || gz) steer(gx, gz, a.aim ? 7 : 4.5);
    else if (a.goal === 'search') { // follow scent with two antennae and a nose
      const sm = (o) => { const x = a.x + Math.cos(a.head + o) * 1.15, z = a.z + Math.sin(a.head + o) * 1.15; if (Math.abs(x) > 44.5 || Math.abs(z) > 24.5) return 0; return w.trail[w.idx(x, z)]; }, l = sm(-.65), m = sm(0), r = sm(.65), s = l + m + r;
      if (s > .06) { a.on = 1; if (l > m && l > r) turn -= h * 6.5 * (.4 + (l - r) / s); else if (r > m) turn += h * 6.5 * (.4 + (r - l) / s); turn *= .8; steer(a.x - EX, a.z - EZ, 1.1); a.t2 += h * .4; } else { a.on = 0; if (dE < 9) steer(a.x - EX, a.z - EZ, .9); }
    } else if (a.goal === 'dump') { steer(a.x - EX, a.z - EZ - .5, 2); if (dE > a.t2) { a.load = null; a.goal = 'home'; a.wait = .5; a.head += 3; a.fx = -a.fx; a.fz = -a.fz; return; } }
    if (al > .08) turn += gauss() * al * 5 * Math.sqrt(h); if (a.drunk) turn += Math.sin(a.t * 2 + a.id) * a.drunk * 5 * h + gauss() * a.drunk * 1.6 * Math.sqrt(h);
    // things she would rather not step in
    const rk = w.repel(k), ah = x => w.repel(w.idx(a.x + Math.cos(a.head + x) * .9, a.z + Math.sin(a.head + x) * .9));
    const f = ah(0); if (f > .14 && f > rk * .9 && !(a.aim && f < .3)) { const l = ah(-.9), r = ah(.9); turn = (l < r ? -1 : 1) * (1.2 + R()) * Math.min(1, h * 12); a.aim = null; if (f > rk + .1) d *= .3; a.blk = (a.blk || 0) + h; if (a.blk > 14 && !a.load) { a.goal = 'home'; } if (a.blk > 5) { turn = gauss() * 1.4; if (R() < .3) d *= 3.2; if (a.blk > 9) a.blk = 0; } } else if (a.blk) a.blk = Math.max(0, a.blk - h * .4);
    a.head += turn; hx = Math.cos(a.head); hz = Math.sin(a.head);
    // is there something to climb?
    if (S.things.near(a.x, a.z, 1.2)) {
      const y = w.height(a.x, a.z), ins = S.things.inside(a.x, y + .12, a.z); if (ins) { const ox = a.x - ins.x || .1, oz = a.z - ins.z || .1, l = Math.hypot(ox, oz); a.x += ox / l * d * 1.6; a.z += oz / l * d * 1.6; a.fx = ox / l; a.fz = oz / l; a.y = w.height(a.x, a.z); this.clampG(a); return; }
      const hit = S.things.ray(a.x, y + .12, a.z, hx, 0, hz, d + .3); if (hit) {
        const t = hit.thing, food = t.food && t.left > .01 && a.goal === 'search', want = (a.aim && (a.aim.id === t.id || a.aim.y > y + 1)) || food; if (food && !a.load && t.access > .02 && R() < .55 && (S.colony.want * t.food.c + S.colony.wantP * t.food.p) / (t.food.c + t.food.p) > .03) { a.feeding = { thing: t }; a.wait = (5 + R() * 9) / clamp(t.access, .15, 1); a.fx = hx; a.fz = hz; return; }
        if (want || R() < (a.goal === 'search' ? .35 : .5)) { this.attach(a, hit, y + .12, hx, hz); a.climb = 0; a.climbMax = want ? 60 : 12 + R() * 30; return; } a.head += (R() < .5 ? -1 : 1) * (1.2 + R()); a.fx = Math.cos(a.head); a.fz = Math.sin(a.head); return;
      }
    }
    a.x += hx * d; a.z += hz * d; const y = w.height(a.x, a.z), e = .3; a.y = y + Math.min(.12, w.snow[k] * .12); let nx = (w.height(a.x - e, a.z) - w.height(a.x + e, a.z)) / (2 * e), nz = (w.height(a.x, a.z - e) - w.height(a.x, a.z + e)) / (2 * e); const nl = Math.hypot(nx, 1, nz); a.nx = nx / nl; a.ny = 1 / nl; a.nz = nz / nl; const dp = hx * a.nx + hz * a.nz; a.fx = hx - a.nx * dp; a.fy = -a.ny * dp; a.fz = hz - a.nz * dp; norm(a); this.clampG(a);
    // scent laid on the way home with food
    if (home && a.load && a.load.k === 'food') w.trail[k] = Math.min(1.4, w.trail[k] + h * .22 * (a.caf ? 1.6 : 1));
    // sisters meet and touch antennae
    if (dE > 2) { const o = this.visit.get(k); if (o && o.a !== a && this.clock - o.t < .15 && !o.a.gone) { const ex = a.x - o.a.x, ez = a.z - o.a.z, l = Math.hypot(ex, ez); if (l < .42) { const q = Math.min(.08, (.42 - l) * .5), s = l > .01 ? 1 / l : 0; a.x += (s ? ex * s : hz) * q; a.z += (s ? ez * s : -hx) * q; } } if (o && o.a !== a && this.clock - o.t < .15 && !o.a.gone && R() < .06) { a.wait = .35 + R() * .5; o.a.wait = Math.max(o.a.wait, .4); } this.visit.set(k, { a, t: this.clock }); if (this.visit.size > 4000) this.visit.clear(); }
  }
  clampG(a) { const mx = TW / 2 - .6, mz = TD / 2 - .55; if (a.x > mx || a.x < -mx) { a.x = clamp(a.x, -mx, mx); a.fx = -a.fx; } if (a.z > mz || a.z < -mz) { a.z = clamp(a.z, -mz, mz); a.fz = -a.fz; } }
  bury(a) { if (a.load) { const b = a.load.ref; if (b) { b.by = null; b.x = a.x; b.z = a.z; b.y = this.S.world.height(a.x, a.z); b.done = true; } else { this.body(a.x, this.S.world.height(a.x, a.z), a.z, null); this.corpses[this.corpses.length - 1].done = true; } a.load = null; this.S.colony.once('grave', 'The colony has started a graveyard on the far side, well away from the nest.', ''); } if (a.cargo) { const b = a.cargo; b.carried = null; b.wait = 1.5; b.y = this.S.world.height(b.x, b.z); b.nx = 0; b.ny = 1; b.nz = 0; b.goal = 'home'; a.cargo = null; } a.goal = 'home'; a.wait = .4; }

  attach(a, hit, y, hx, hz) { a.surf = hit.thing; a.nx = hit.nx; a.ny = hit.ny; a.nz = hit.nz; a.x += hx * hit.t + hit.nx * .02; a.z += hz * hit.t + hit.nz * .02; a.y = y + hit.ny * .02; const p = a.ny; a.fx = hx * .35 - a.nx * p; a.fy = 1 - a.ny * p; a.fz = hz * .35 - a.nz * p; this.tangent(a); }
  tangent(a) { const d = a.fx * a.nx + a.fy * a.ny + a.fz * a.nz; a.fx -= a.nx * d; a.fy -= a.ny * d; a.fz -= a.nz * d; if (Math.hypot(a.fx, a.fy, a.fz) < .05) { a.fx = a.ny + .1; a.fy = -a.nx; a.fz = .2; const e = a.fx * a.nx + a.fy * a.ny + a.fz * a.nz; a.fx -= a.nx * e; a.fy -= a.ny * e; a.fz -= a.nz * e; } norm(a); }
  onThing(a, d, h) { // walk on any surface, at any angle
    const S = this.S, th = S.things, w = S.world, t = a.surf; a.climb += h; if (t.gone) { a.surf = null; a.fall = 1; return; }
    if (a.goal === 'search' && t.food && !a.load && t.left > .01 && !a.feeding && a.climb > 1 && R() < h * (.25 + .5 * t.access) && t.access > .02 && (S.colony.want * t.food.c + S.colony.wantP * t.food.p) / (t.food.c + t.food.p + 1) > .03) { a.feeding = { thing: t }; a.wait = (5 + R() * 10) / clamp(t.access, .15, 1); return; }
    let gx = 0, gy = 0, gz = 0; const down = a.goal !== 'search' && a.goal !== 'alarm' || a.climb > a.climbMax;
    if (down) { const q = a.goal === 'bury' ? MIDDEN : { x: EX, z: EZ }; gx = q.x - a.x; gz = q.z - a.z; const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l; gy = -1.3; } else if (a.aim && a.aim.id !== t.id) { gx = a.aim.x - a.x; gy = (a.aim.y - a.y) * 1.6 + .5; gz = a.aim.z - a.z; const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; }
    const g = Math.min(1, h * (down ? 3.5 : 3)), j = gauss() * 1.3 * Math.sqrt(h), sx = a.ny * a.fz - a.nz * a.fy, sy = a.nz * a.fx - a.nx * a.fz, sz = a.nx * a.fy - a.ny * a.fx; a.fx += gx * g + sx * j; a.fy += gy * g + sy * j; a.fz += gz * g + sz * j; this.tangent(a);
    const E = .22, ox = a.x + a.nx * E, oy = a.y + a.ny * E, oz = a.z + a.nz * E;
    let hit = th.ray(ox, oy, oz, a.fx, a.fy, a.fz, d + .22); // wall ahead
    if (hit && hit.nx * a.fx + hit.ny * a.fy + hit.nz * a.fz < -.2) { const ux = a.nx, uy = a.ny, uz = a.nz; a.x = ox + a.fx * hit.t; a.y = oy + a.fy * hit.t; a.z = oz + a.fz * hit.t; a.surf = hit.thing; a.nx = hit.nx; a.ny = hit.ny; a.nz = hit.nz; a.fx += ux; a.fy += uy; a.fz += uz; this.tangent(a); }
    else {
      const px = ox + a.fx * d, py = oy + a.fy * d, pz = oz + a.fz * d; hit = th.ray(px, py, pz, -a.nx, -a.ny, -a.nz, E + .3);
      if (hit) { a.x = px - a.nx * hit.t; a.y = py - a.ny * hit.t; a.z = pz - a.nz * hit.t; a.surf = hit.thing; const s = .55; a.nx += (hit.nx - a.nx) * s; a.ny += (hit.ny - a.ny) * s; a.nz += (hit.nz - a.nz) * s; const l = Math.hypot(a.nx, a.ny, a.nz) || 1; a.nx /= l; a.ny /= l; a.nz /= l; this.tangent(a); }
      else { // over the edge
        const qx = a.x + a.fx * (d + .12) - a.nx * .14, qy = a.y + a.fy * (d + .12) - a.ny * .14, qz = a.z + a.fz * (d + .12) - a.nz * .14; hit = th.ray(qx, qy, qz, -a.fx, -a.fy, -a.fz, .6);
        if (hit) { const ux = a.nx, uy = a.ny, uz = a.nz; a.x = qx - a.fx * hit.t; a.y = qy - a.fy * hit.t; a.z = qz - a.fz * hit.t; a.nx = hit.nx; a.ny = hit.ny; a.nz = hit.nz; a.surf = hit.thing; a.fx = -ux; a.fy = -uy; a.fz = -uz; this.tangent(a); } else { a.lost = (a.lost || 0) + 1; if (a.lost > 3) { a.lost = 0; a.surf = null; a.fall = 1; return; } a.fx = -a.fx; a.fy = -a.fy; a.fz = -a.fz; }
      }
    }
    if (hit) a.lost = 0; const gh = w.height(a.x, a.z); if (a.y < gh + .2 && a.climb > .4 && (a.fy < -.15 || a.y < gh)) { a.surf = null; a.y = gh; const nx = a.nx, nz = a.nz, l = Math.hypot(nx, nz) || 1; a.x += nx / l * .25; a.z += nz / l * .25; a.fx = nx / l + gx * .4; a.fz = nz / l + gz * .4; a.fy = 0; norm(a); a.climb = 0; a.nx = 0; a.ny = 1; a.nz = 0; if (down && a.goal === 'search') { a.aim = null; a.sniff = 4; } }
    if (Math.abs(a.x) > 60 || Math.abs(a.z) > 40 || a.y < -8 || !isFinite(a.x + a.y + a.z)) { a.x = EX; a.z = EZ - 4; a.y = 0; a.surf = null; a.fx = 1; a.fy = a.fz = 0; }
    if (a.goal === 'home' && a.load && a.load.k === 'food') { const k = w.idx(a.x, a.z); w.trail[k] = Math.min(1.4, w.trail[k] + h * .22); }
  }
  // move ants that are standing on an object the player moved
  carry(t, fn) { for (const a of this.list) if (a.surf === t) fn(a); }
  squash(t, hits) { let n = 0; for (const a of this.list.slice()) if (a.out && !a.surf && hits(a)) { if (R() < .75) { this.kill(a, 'squashed'); n++; } } if (n) { this.S.world.add('alarm', t.x, t.z, 6, .8, 1.5); this.S.colony.say(n === 1 ? 'One worker was under that.' : `${n} workers were under that.`, 'bad'); } }
  think() { // slow decisions the colony makes together
    const S = this.S, nest = S.nest, w = S.world, c = S.colony, rooms = nest.rooms(); this.anyOleic = this.list.some(a => a.oleic > .05); if (!rooms.length) return;
    let best = null, bs = -1e9; for (const r of rooms) { const T = w.soilT(r.y); let s = -Math.abs(T - 28) - (r.y - r.ry < S.floodY + .3 ? 60 : 0) + r.rx * .4 + (r.id === this.broodNode ? 1.4 : 0) - r.cp * -1; if (s > bs) { bs = s; best = r; } }
    if (best.id !== this.broodNode) { if (this.broodNode >= 0 && c.brood > 5) c.once('mv' + (S.now / 432e5 | 0), w.soilT(nest.nodes[this.broodNode].y) > 28 ? 'Too warm. Nurses are carrying the brood deeper.' : S.floodY > -30 ? 'Water in the lower nest. The brood is being carried up.' : 'Nurses are moving the brood to a more comfortable chamber.', ''); this.broodNode = best.id; }
    const others = rooms.filter(r => r.id !== this.broodNode).sort((a, b) => b.rx * b.ry - a.rx * a.ry); S.storeNode = others[0] ? others[0].id : this.broodNode;
    if (!nest.job && w.soilT(-8) > 9 && c.pop > 8 && nest.area < 40 + c.pop * .42 && nest.nodes.length < 60) nest.job = nest.plan();
  }
}
const T_hot = (w, k) => w.tempAt(k) > 26;
export function describe(a, S) {
  if (a.isQueen) return S.colony.queen ? 'Laying eggs. She will never leave.' : 'Gone.';
  if (a.carried) return 'Being carried to the graveyard. She disagrees.'; if (a.drunk > .75) return 'Passed out.'; if (a.drunk > .2) return 'Tipsy.'; if (a.feeding) return a.feeding.cell !== undefined ? 'Drinking' : `Feeding on ${a.feeding.thing.kind.the}`;
  if (!a.out) return { dig: 'Digging', dump: 'Carrying soil out', store: 'Bringing food to the larder', moveBrood: a.load ? 'Moving a larva' : 'Going to fetch the brood', out: 'Heading outside', fleeUp: 'Escaping the water', alarm: 'Rushing out to defend' }[a.goal] || (a.brooding ? 'Tending the brood' : 'Resting');
  if (a.goal === 'bury') return a.cargo ? 'Carrying a sister who smells dead' : 'Carrying a body to the graveyard'; if (a.load && a.load.k === 'dirt') return 'Dumping a grain of soil'; if (a.goal === 'home') return a.load ? 'Carrying food home, laying a trail' : 'Heading home';
  return a.surf ? `Exploring ${a.surf.kind.the}` : a.aim ? 'On the scent of something' : a.on ? 'Following a trail' : 'Scouting';
}
