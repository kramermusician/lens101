// The nest: a branching set of tunnels and chambers behind the glass, dug a mouthful at a time.
import { EX, X0, DEPTH, RNG, clamp, lerp } from './world.js';
export const NW = 360, NH = 152, NCELL = .25, NY0 = -DEPTH, NTOP = NY0 + NH * NCELL;
const STEP = .4;
export class Nest {
  constructor(seed, topY) {
    this.rng = RNG(seed ^ 0x5bd1e995); this.grid = new Uint8Array(NW * NH); this.v = 1; this.nodes = [];
    this.nodes.push({ id: 0, x: EX, y: topY, p: -1, t: 'door', pts: [[EX, topY]], len: 0, w: .55, prog: 1, cp: 1, rx: 0, ry: 0, kids: 0 });
    this.job = null;
  }
  node(x, y, p, t, o = {}) { // tunnel from parent, slightly wandering
    const P = this.nodes[p], r = this.rng, L = Math.hypot(x - P.x, y - P.y), n = Math.max(3, Math.round(L / STEP)), pts = [], a1 = (r() - .5) * L * .22, a2 = (r() - .5) * L * .12, f = 1 + r() * 1.5, nx = -(y - P.y) / L, ny = (x - P.x) / L;
    for (let i = 0; i <= n; i++) { const u = i / n, s = Math.sin(u * Math.PI) * a1 + Math.sin(u * Math.PI * 2 * f) * Math.sin(u * Math.PI) * a2; pts.push([lerp(P.x, x, u) + nx * s, lerp(P.y, y, u) + ny * s]); }
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const N = { id: this.nodes.length, x, y, p, t, pts, len, w: o.w || .42 + r() * .14, prog: 0, cp: t === 'room' ? 0 : 1, rx: o.rx || 0, ry: o.ry || 0, kids: 0, role: o.role }; P.kids++; this.nodes.push(N); return N;
  }
  stamp(x, y, r) {
    const G = this.grid, i0 = Math.max(0, (x - r - .6 - X0) / NCELL | 0), i1 = Math.min(NW - 1, (x + r + .6 - X0) / NCELL + 1 | 0), j0 = Math.max(0, (y - r - .6 - NY0) / NCELL | 0), j1 = Math.min(NH - 1, (y + r + .6 - NY0) / NCELL + 1 | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(X0 + (i + .5) * NCELL - x, NY0 + (j + .5) * NCELL - y), v = clamp(.5 + (r - d) * .8) * 255 | 0, k = j * NW + i; if (v > G[k]) G[k] = v; }
    this.v++;
  }
  carve(N) { // redraw what has been dug of one node
    const n = Math.floor(N.prog * (N.pts.length - 1) + 1e-6), from = N._n || 0;
    for (let i = from; i <= n; i++) this.stamp(N.pts[i][0], N.pts[i][1], N.w * (.92 + .16 * Math.sin(i * 1.7 + N.id))); N._n = n;
    if (N.t === 'room' && N.prog >= 1 && N.cp > 0) { const R = N.rx * N.cp; for (let u = -R; u <= R + .01; u += .3) { const q = Math.sqrt(Math.max(0, 1 - (u / (N.rx * 1.02)) ** 2)), h = N.ry * q; this.stamp(N.x + u, N.y + (1 - q) * -.1, Math.max(.3, h)); } }
  }
  redraw() { this.grid.fill(0); for (const N of this.nodes) { N._n = 0; this.carve(N); } this.stamp(EX, this.nodes[0].y + .8, .7); }
  get area() { let a = 0; for (const N of this.nodes) a += N.len * N.prog * N.w * 2 + (N.t === 'room' ? N.rx * N.ry * 3 * N.cp : 0); return a; }
  clear(x, y, rx, ry, skip) {
    for (const N of this.nodes) { if (N.t === 'room' && Math.abs(N.x - x) < N.rx + rx + 1.1 && Math.abs(N.y - y) < N.ry + ry + 1.2 && N.id !== skip) return false; if (N.id === skip) continue; for (const p of N.pts) if (Math.abs(p[0] - x) < rx + .9 && Math.abs(p[1] - y) < ry + .9) return false; } return true;
  }
  plan() {
    const r = this.rng, ok = this.nodes.filter(N => N.prog >= 1 && N.cp >= 1 && N.t !== 'door' && N.kids < 3); if (!ok.length) return null;
    for (let t = 0; t < 60; t++) {
      const P = ok[(r() * r() * ok.length) | 0], room = P.t === 'room' ? r() < .3 : r() < .62;
      const side = r() < .5 ? -1 : 1, ang = room ? r() * .7 + .08 : .55 + r() * 1.0, L = 4.5 + r() * 7, x0 = P.t === 'room' ? P.x : P.x, x = x0 + side * Math.cos(ang) * L * (room ? 1.35 : 1), y = P.y - Math.sin(ang) * L;
      const rx = room ? 2 + r() * 2.4 : .3, ry = room ? .75 + r() * .55 : .3;
      if (Math.abs(x) > 42 - rx || y < NY0 + 2.2 + ry || y > -3.6) continue; if (!this.clear(x, y, rx, ry, P.id)) continue;
      let bad = false; const n = 8; for (let i = 3; i < n && !bad; i++) if (!this.clear(lerp(P.x, x, i / n), lerp(P.y, y, i / n), .1, .1, P.id)) bad = true; if (bad) continue;
      return this.node(x, y, P.id, room ? 'room' : 'fork', { rx, ry });
    } return null;
  }
  // one mouthful of soil. Returns true when a node is finished.
  dig(cm) {
    const N = this.job; if (!N) return false;
    if (N.prog < 1) { const a = Math.floor(N.prog * (N.pts.length - 1)); N.prog = Math.min(1, N.prog + cm / N.len); if (Math.floor(N.prog * (N.pts.length - 1) + 1e-6) !== a) this.carve(N); }
    else { const a = N.cp; N.cp = Math.min(1, N.cp + cm / (N.rx * N.ry * 5)); if ((a * 24 | 0) !== (N.cp * 24 | 0) || N.cp >= 1) this.carve(N); }
    if (N.prog >= 1 && N.cp >= 1) { this.job = null; return true; } return false;
  }
  start(n) { // a colony that already has a home
    const a = this.node(EX + (this.rng() - .5) * 2, -6.2, 0, 'fork', { w: .55 }); a.prog = 1;
    const q = this.node(a.x + (this.rng() < .5 ? -5.5 : 5.5), -10.5, a.id, 'room', { rx: 2.8, ry: 1.05 }); q.prog = q.cp = 1;
    for (let i = 0; i < n; i++) { const N = this.plan(); if (N) N.prog = N.cp = 1; } this.redraw();
  }
  rooms() { return this.nodes.filter(N => N.t === 'room' && N.prog >= 1 && N.cp > .35); }
  path(a, b) { // node ids to walk through, b included
    if (a === b) return []; const up = [], seen = new Map(); let n = a, i = 0; while (n >= 0) { seen.set(n, i++); n = this.nodes[n].p; }
    n = b; while (!seen.has(n)) { up.push(n); n = this.nodes[n].p; } const out = []; let m = a; while (m !== n) { m = this.nodes[m].p; out.push(m); } return out.concat(up.reverse());
  }
  save() { return { job: this.job ? this.job.id : -1, nodes: this.nodes.map(N => ({ ...N, _n: undefined, pts: N.pts.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]) })) }; }
  load(o) { this.nodes = o.nodes; this.job = o.job >= 0 ? this.nodes[o.job] : null; for (let i = 0; i < 500; i++) this.rng(); for (let i = 0; i < this.nodes.length; i++) this.rng(); this.redraw(); }
}
