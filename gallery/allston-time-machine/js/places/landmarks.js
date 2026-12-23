// The landmarks of Allston Brighton, lost and standing. A plain version of every one is always there;
// the detailed version of a cluster is built when the player comes near and dropped again far away.
import * as THREE from 'three';
import { YEARS, eraIndex } from '../config.js';
import { LKit } from './landmarks/_lib.js';
import oaksquare from './landmarks/oaksquare.js';
import brightoncenter from './landmarks/brightoncenter.js';
import hill from './landmarks/hill.js';
import union from './landmarks/union.js';
import harvard from './landmarks/harvard.js';
import commave from './landmarks/commave.js';
import riverside from './landmarks/riverside.js';
import south from './landmarks/south.js';

export const id = 'landmarks';
export const footprints = [];
const SITES = [...oaksquare, ...brightoncenter, ...hill, ...union, ...harvard, ...commave, ...riverside, ...south]; // {id, x, z, r, parts: [(kit, defs) => ...]}
const NEAR = 260, DROP = 480, wait = () => new Promise((ok) => setTimeout(ok)); // meters beyond a site's own radius
let data = null;
async function load() { if (!data) { const L = (await fetch(new URL('../../data/places/landmarks.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('landmarks.json ' + r.status); return r.json(); })).landmarks; data = {}; for (const d of L) { data[d.id] = d; footprints.push(...d.clear); } } return data; }

export async function prepare(G) { await load(); for (const f of footprints) G.world.exclude?.(f.poly, f.from, f.to); }

// Many small meshes joined into one per material. A year or a hidden site only rewrites the index list.
class Merged {
  constructor(list, name) { // list: [{mesh, mask, layer, site}]
    this.group = new THREE.Group(); this.group.name = name; this.parts = [];
    // userData.snow: the snow builder caps roofs, ledges, steps, walls and benches; ground stays in its own unmarked mesh
    for (const kind of ['core', 'fine', 'cover', 'clear', 'core ground', 'fine ground']) {
      const [layer, low] = kind.split(' '), L = list.filter((o) => o.layer === layer && !!low === (!!o.ground && (layer === 'core' || layer === 'fine'))); if (!L.length) continue; const g = new THREE.BufferGeometry(); let nv = 0, ni = 0; for (const o of L) { o.v0 = nv; nv += o.mesh.geometry.attributes.position.count; o.i0 = ni; ni += o.mesh.geometry.index.count; }
      for (const k of Object.keys(L[0].mesh.geometry.attributes)) { const a = L[0].mesh.geometry.attributes[k], out = new a.array.constructor(nv * a.itemSize); for (const o of L) out.set(o.mesh.geometry.attributes[k].array, o.v0 * a.itemSize); g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize, a.normalized)); }
      const all = new Uint32Array(ni); for (const o of L) { const s = o.mesh.geometry.index.array; for (let i = 0; i < s.length; i++) all[o.i0 + i] = s[i] + o.v0; }
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(ni), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); const m = new THREE.Mesh(g, L[0].mesh.material); m.name = name + ' ' + kind; const snow = !low && (layer === 'core' || layer === 'fine') && !/far/.test(name); m.userData.snow = snow; m.castShadow = kind === 'core'; m.receiveShadow = true; m.renderOrder = layer === 'clear' ? 2 : 0; m.raycast = () => {}; m.matrixAutoUpdate = false; this.group.add(m);
      this.parts.push({ m, layer, snow, all, runs: L.map((o) => ({ mask: o.mask, site: o.site, a: o.i0, n: o.mesh.geometry.index.count })), live: false, tris: 0 }); for (const o of L) o.mesh.geometry.dispose();
    }
  }
  show(year, hide) {
    const b = 1 << eraIndex(year); for (const p of this.parts) {
      const R = p.runs.filter((r) => r.mask & b && !(hide && hide.has(r.site))), n = R.reduce((s, r) => s + r.n, 0), sig = R.map((r) => r.a).join(); if (sig === p.sig) continue; p.sig = sig;
      if (p.snow) this.renew(p, n); // the snow builder reads the whole index of a mesh once, so a new year needs a new mesh with only that year's triangles
      const I = p.m.geometry.index; let k = 0; for (const r of R) { I.array.set(p.all.subarray(r.a, r.a + r.n), k); k += r.n; } I.needsUpdate = true; p.m.geometry.setDrawRange(0, n); p.tris = n / 3; p.live = n > 0; p.m.visible = p.live;
    }
  }
  renew(p, n) {
    const o = p.m, g = new THREE.BufferGeometry(); for (const k in o.geometry.attributes) g.setAttribute(k, o.geometry.attributes[k]); g.setIndex(new THREE.BufferAttribute(new Uint32Array(n), 1)); g.boundingBox = o.geometry.boundingBox; g.boundingSphere = o.geometry.boundingSphere;
    const m = new THREE.Mesh(g, o.material); m.name = o.name; m.castShadow = o.castShadow; m.receiveShadow = true; m.renderOrder = o.renderOrder; m.raycast = o.raycast; m.matrixAutoUpdate = false; m.userData.snow = n > 0; this.group.remove(o); this.group.add(m); o.geometry.dispose(); p.m = m;
  }
  detail(cam, d) { for (const p of this.parts) if (p.layer === 'fine') p.m.visible = p.live && p.m.geometry.boundingBox.distanceToPoint(cam) < d; }
  dispose() { for (const p of this.parts) p.m.geometry.dispose(); }
  stats() { let draws = 0, tris = 0; for (const p of this.parts) if (p.m.visible) { draws++; tris += p.tris; } return { draws, tris }; }
}

export async function build(G) {
  const defs = await load(), W = G.world, base = new Map(), group = new THREE.Group(); group.name = 'landmarks';
  const bare = (x, z) => W.groundY(x, z) - (W.snowAt ? W.snowAt(x, z) || 0 : 0);
  // the kit sees a quiet copy of G: near versions add no colliders and no second info card
  const facade = (far) => Object.assign(Object.create(G), { hooks: { frame: [] }, world: { groundY: bare, waterY: W.waterY, isWater: (x, z) => W.isWater(x, z), addCollider: (c) => far && W.addCollider?.(c), addStand: (...a) => far && W.addStand?.(...a), trees: far ? W.trees : null } });
  const start = (far, name) => { const k = new LKit(facade(far), name, far); k.defs = defs; k.base = base; if (!far) k.proxy = () => {}; return k; };
  const list = (k) => k.meshes.map((o) => ({ mesh: o.g, mask: o.mask, layer: o.layer, site: o.g.name.split(' ')[1].split('~')[0], ground: /~g /.test(o.g.name) }));
  let t = performance.now(); const breathe = async (ms) => { if (performance.now() - t > ms) { await wait(); t = performance.now(); } };

  const fk = start(true, 'landmarks'); for (const s of SITES) { fk.area = s.id; for (const f of s.parts) { try { f(fk, defs); } catch (e) { console.error('Landmark site ' + s.id + ': ' + (e.stack || e)); } await breathe(12); } } fk.finish(); await wait();
  const far = new Merged(list(fk), 'landmarks far'); group.add(far.group); const near = new Map(), hide = new Set(); let year = G.year ?? YEARS[7], busy = null, tick = 0;

  // generated trees that would stand inside a landmark, or on the green at Oak Square, make way for ours
  const inside = (q, x, z) => { let c = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if ((q[i + 1] > z) !== (q[j + 1] > z) && x < (q[j] - q[i]) * (z - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; };
  const GREEN = [-139, -106, -139, -85, -98, -79, -86, -88, -86, -101, -97, -112, -128, -110], seen = new WeakSet();
  const box = (q) => { const X = q.filter((_, i) => !(i % 2)), Z = q.filter((_, i) => i % 2); return [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)]; };
  const CLEAR = [{ poly: GREEN }, ...Object.values(defs).filter((d) => d.solid !== undefined).flatMap((d) => d.clear)].map((f) => ({ q: f.poly, b: box(f.poly), from: f.from ?? -1e9, to: f.to ?? 1e9 }));
  // a tree lives only in the years when no landmark stands on its spot
  function thin() {
    const T = W.trees; if (!T?.tiles) return;
    for (const [key, trees] of [...T.tiles]) {
      if (seen.has(trees) || /lm/.test(key)) continue; let changed = false; const keep = [];
      for (const t of trees) {
        let { from, to } = t; for (const c of CLEAR) if (t.x > c.b[0] && t.x < c.b[1] && t.z > c.b[2] && t.z < c.b[3] && inside(c.q, t.x, t.z) && c.from < to && c.to > from) { if (c.from > from) to = c.from; else from = c.to; }
        if (from === t.from && to === t.to) keep.push(t); else { changed = true; if (from < to) keep.push({ ...t, from, to }); }
      }
      if (changed) { T.tiles.set(key, keep); T.add(key, [], bare); if (!keep.length && T.far.has(key)) { T.group.remove(T.far.get(key)); T.far.delete(key); } T.last.x = 1e9; } seen.add(T.tiles.get(key));
    }
  }

  async function raise(s) { const k = start(false, 'near'); k.area = s.id; for (const f of s.parts) { try { f(k, defs); } catch (e) { console.error('Landmark site ' + s.id + ': ' + (e.stack || e)); } await breathe(6); } k.finish(); await wait(); const m = new Merged(list(k), 'landmarks ' + s.id); m.show(year); near.set(s.id, m); group.add(m.group); hide.add(s.id); far.show(year, hide); G.sky?.touch?.(); }
  const gap = (s, p) => Math.hypot(s.x - p.x, s.z - p.z) - s.r;
  function check() {
    const p = G.camera.position; for (const m of near.values()) m.detail(p, 150);
    for (const s of SITES) if (near.has(s.id) && gap(s, p) > DROP) { const m = near.get(s.id); group.remove(m.group); m.dispose(); near.delete(s.id); hide.delete(s.id); far.show(year, hide); }
    if (!busy) { const s = SITES.filter((o) => !near.has(o.id) && gap(o, p) < NEAR).sort((a, b) => gap(a, p) - gap(b, p))[0]; if (s) busy = raise(s).catch((e) => console.error('Landmark site ' + s.id + ': ' + (e.stack || e))).finally(() => { busy = null; }); }
  }
  G.hooks?.frame?.push(function landmarks() { if (++tick % 12 === 0) check(); if (tick % 60 === 1) thin(); });
  thin(); const api = { group, footprints, sites: SITES, near,
    setYear(y) { year = y; far.show(y, hide); for (const m of near.values()) m.show(y); for (const p of fk.proxies) { const on = p.from <= y && y < p.to; if (on && !p.g.parent) group.add(p.g); else if (!on && p.g.parent) group.remove(p.g); } },
    stats() { const a = far.stats(); let draws = a.draws, tris = a.tris; const sites = {}; for (const [n, m] of near) { const b = m.stats(); draws += b.draws; tris += b.tris; sites[n] = Math.round(b.tris); } return { draws, tris: Math.round(tris), far: Math.round(a.tris), sites }; },
    async settle() { thin(); for (let i = 0; i < 40; i++) { check(); if (!busy) break; await busy; } } };
  api.setYear(year); if (G.camera) await api.settle(); return api;
}
