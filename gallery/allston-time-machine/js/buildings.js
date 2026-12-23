// Loads and unloads buildings. A simple version of the whole city streams in once, in 500 m tiles.
// The chunks near the player get a detailed version, and the simple one steps aside for it.
import * as THREE from 'three';
import { makeFacadeMaterial, makeFacadeDepth, facadeUniforms } from './facades.js';

export class Buildings {
  constructor(world, q) {
    this.w = world; this.q = q; this.group = new THREE.Group(); this.group.name = 'buildings'; this.near = new Map(); this.far = new Map(); this.pend = new Set(); this.excl = []; this.lost = new Map(); this.planted = new Set(); this.gen = 0; this.ready = false; this.farLeft = 1;
    this.farMat = makeFacadeMaterial(true); this.nearMat = makeFacadeMaterial(false); this.farDepth = makeFacadeDepth(true); this.nearDepth = makeFacadeDepth(false);
  }
  async load(base, roads, terrain) {
    const ix = await fetch(base + 'chunks/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!ix) { console.warn('data/chunks/index.json is not there yet: no buildings'); this.farLeft = 0; this.none = true; return; }
    this.size = ix.size || 250; const list = ix.chunks.map((c) => (typeof c === 'string' ? c : c.id || c.join('_'))); this.ids = new Set(list);
    let ox = 1e9, oz = 1e9; for (const id of list) { const [a, b] = id.split('_').map(Number); ox = Math.min(ox, a); oz = Math.min(oz, b); } this.ox = ox; this.oz = oz;
    this.groups = new Map(); for (const id of list) { const [a, b] = id.split('_').map(Number), k = Math.floor(a * this.size / 500) + '_' + Math.floor(b * this.size / 500); let g = this.groups.get(k); if (!g) this.groups.set(k, g = []); g.push(id); }
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)), abs = new URL(base, location.href).href, rd = roads.map((r) => ({ n: r.n, k: r.k, w: r.w, p: r.p, b: r.b }));
    this.workers = []; for (let i = 0; i < n; i++) { const w = new Worker(new URL('./buildings-worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => this.message(e.data); w.onerror = (e) => console.error('building worker failed: ' + e.message); w.postMessage({ op: 'init', base: abs, roads: rd, ox, oz, size: this.size, excl: this.excl, terrain: { x0: terrain.x0, z0: terrain.z0, cell: terrain.cell, w: terrain.w, h: terrain.h, H: terrain.graded, H2: terrain.gradedOld === terrain.graded ? null : terrain.gradedOld, pike: terrain.pikeYear } }); w.load = 0; this.workers.push(w); }
    this.todo = [...this.groups.keys()]; this.farLeft = this.todo.length; this.ready = true;
  }
  worker(id) { const [a, b] = id.split('_').map(Number); return this.workers[Math.abs(Math.floor(a * this.size / 500) * 7 + Math.floor(b * this.size / 500) * 3) % this.workers.length]; }
  exclude(poly, from, to) { // [x, z, ...]
    const e = { poly: Array.from(poly), from: from ?? 0, to: to ?? 9999 }; this.excl.push(e); if (!this.ready) return;
    for (const w of this.workers) w.postMessage({ op: 'exclude', e });
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let i = 0; i < poly.length; i += 2) { a0 = Math.min(a0, poly[i]); a1 = Math.max(a1, poly[i]); b0 = Math.min(b0, poly[i + 1]); b1 = Math.max(b1, poly[i + 1]); }
    for (let i = Math.floor((a0 - 60) / 500); i <= Math.floor((a1 + 60) / 500); i++) for (let j = Math.floor((b0 - 60) / 500); j <= Math.floor((b1 + 60) / 500); j++) { const k = i + '_' + j; if (this.far.has(k) && !this.todo.includes(k)) { this.todo.push(k); this.farLeft++; } }
    this.gen++; for (const [id, n] of this.near) { const [a, b] = id.split('_').map(Number), s = this.size; if (a * s < a1 + 60 && (a + 1) * s > a0 - 60 && b * s < b1 + 60 && (b + 1) * s > b0 - 60 && n.mesh !== undefined) { this.pend.add(id); this.worker(id).postMessage({ op: 'near', id, gen: this.gen }); } }
  }
  geometry(G) {
    const g = new THREE.BufferGeometry(), A = (n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm)); A('position', G.P, 3); A('normal', G.N, 4, true); A('uv', G.T, 2); A('aLife', G.L, 2); A('aInfo', G.A, 4); A('aCode', G.C, 4); A('aMisc', G.X, 4); A('aChunk', G.K, 2); g.setIndex(new THREE.BufferAttribute(G.I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
  // Rewrites a mesh's index list: only what stands this year, without the chunks that have a detailed version, and
  // without small parts when far away. The shader still checks the year, so nothing is ever shown wrongly.
  pick(o) {
    const u = o.userData, { runs, all, ids } = u, y = this.w.year, I = o.geometry.index; let n = 0;
    for (let i = 0; i < runs.length; i += 5) { if (y < runs[i + 2] || y >= runs[i + 3]) continue; if (ids) { const t = runs[i + 4]; if (u.plain && t & 1 || this.near.has(ids[t >> 1])) continue; } I.array.set(all.subarray(runs[i], runs[i] + runs[i + 1]), n); n += runs[i + 1]; }
    I.clearUpdateRanges(); if (n) I.addUpdateRange(0, n); I.needsUpdate = true; o.geometry.setDrawRange(0, n); u.empty = n === 0;
  }
  setYear() { for (const o of this.far.values()) if (o) this.pick(o); for (const n of this.near.values()) if (n.mesh) { this.pick(n.mesh); n.mesh.visible = !n.mesh.userData.empty; } }
  message(m) {
    if (m.op === 'warn') { console.warn(m.text); return; }
    const mk = (far) => { if (!m.G.P.length) return null; const o = new THREE.Mesh(this.geometry(m.G), far ? this.farMat : this.nearMat); o.customDepthMaterial = far ? this.farDepth : this.nearDepth; o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; o.userData = { runs: Int32Array.from(m.runs), all: m.G.I.slice(), ids: far ? m.ids : null }; this.pick(o); return o; };
    if (m.op === 'lost') { this.pend.delete(m.id); this.lost.set(m.id, performance.now()); return; }
    if (m.op === 'far') {
      const old = this.far.get(m.key); if (old) { this.group.remove(old); old.geometry.dispose(); } const o = mk(true); if (o) { o.name = 'far ' + m.key; this.group.add(o); } this.far.set(m.key, o); this.farLeft--; this.busy--;
      const trees = []; for (const id in m.info) { const f = m.info[id]; if (f.lost) { this.lost.set(id, performance.now()); continue; } this.lost.delete(id); this.w.setColliders(id, f.hits); if (!this.planted.has(id)) { this.planted.add(id); trees.push(...f.trees); } } this.w.onTile(m.key, trees, this.farLeft === 0);
    } else if (m.op === 'near') {
      this.pend.delete(m.id); if (m.gen < this.gen && this.near.has(m.id) && this.near.get(m.id).gen > m.gen) return; if (!this.want || !this.want(m.id)) return; this.drop(m.id); const o = mk(false); if (o) { o.name = 'near ' + m.id; this.group.add(o); } this.near.set(m.id, { mesh: o, gen: m.gen }); this.w.stands.set(m.id, m.stand); this.w.bushes.set(m.id, m.bush); this.mark(m.id, 1); this.w.onNear();
    }
  }
  mark(id, v) { const [a, b] = id.split('_').map(Number), t = facadeUniforms.uNear.value; t.image.data[(b - this.oz) * 64 + a - this.ox] = v * 255; t.needsUpdate = true; const f = this.far.get(Math.floor(a * this.size / 500) + '_' + Math.floor(b * this.size / 500)); if (f) this.pick(f); }
  drop(id) { const n = this.near.get(id); if (!n) return; if (n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); } this.near.delete(id); this.w.stands.delete(id); this.w.bushes.delete(id); this.mark(id, 0); }
  stream(x, z, high) {
    if (!this.ready) return; const s = this.size, R = this.R = high > 160 ? 0 : this.q.near, dist = (id, k) => { const [a, b] = id.split('_').map(Number); return Math.hypot(Math.max(a * k - x, 0, x - (a + 1) * k), Math.max(b * k - z, 0, z - (b + 1) * k)); };
    this.busy = this.busy || 0; while (this.todo.length && this.busy < this.workers.length * 2) { let bi = 0, bd = 1e9; this.todo.forEach((k, i) => { const d = dist(k, 500); if (d < bd) { bd = d; bi = i; } }); const k = this.todo.splice(bi, 1)[0]; this.busy++; this.worker(this.groups.get(k)[0]).postMessage({ op: 'far', key: k, ids: this.groups.get(k) }); }
    // chunks that never arrived are asked for again when the player is near
    for (const [id, t] of this.lost) if (performance.now() - t > 8000 && dist(id, s) < this.q.near + 400) { this.lost.delete(id); const [a, b] = id.split('_').map(Number), k = Math.floor(a * s / 500) + '_' + Math.floor(b * s / 500); if (!this.todo.includes(k)) { this.todo.push(k); this.farLeft++; } }
    this.want = (id) => R > 0 && dist(id, s) < R + 80; for (const id of [...this.near.keys()]) if (!this.want(id)) this.drop(id);
    if (R > 0 && this.pend.size < this.workers.length) { let best = null, bd = R; const c = Math.ceil(R / s), ci = Math.floor(x / s), cj = Math.floor(z / s); for (let i = ci - c; i <= ci + c; i++) for (let j = cj - c; j <= cj + c; j++) { const id = i + '_' + j; if (!this.ids.has(id) || this.near.has(id) || this.pend.has(id) || this.lost.has(id)) continue; const d = dist(id, s); if (d < bd) { bd = d; best = id; } } if (best) { this.pend.add(best); this.worker(best).postMessage({ op: 'near', id: best, gen: this.gen }); } }
    for (const [k, m] of this.far) if (m) { const d = Math.hypot(dist(k, 500), high * 0.7), plain = d > (m.userData.plain ? 1000 : 1100); if (plain !== !!m.userData.plain) { m.userData.plain = plain; this.pick(m); } m.visible = d < this.q.far && !m.userData.empty; }
  }
  nearReady(x, z, r) { if (!this.ready) return this.farLeft === 0; if (this.R === 0) return this.far.has(Math.floor(x / 500) + '_' + Math.floor(z / 500)) || this.farLeft === 0; if (this.pend.size) return false; const s = this.size; for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const id = Math.floor((x + dx) / s) + '_' + Math.floor((z + dz) / s); if (this.ids.has(id) && !this.near.has(id) && !this.lost.has(id)) return false; } return true; }
}
