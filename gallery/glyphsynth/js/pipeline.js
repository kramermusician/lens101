// The synth pipeline: text outlines -> modifier stack -> a list of drawable items.
// An item is { geom, m, clips }:
//   geom  = shared shape { id, base: closed contours (filled region), lines: [{pts, closed}], bbox }
//   m     = similarity transform (local -> world points)
//   clips = closed polygons in world space the item is cut to (kaleidoscope wedges)
// Copies share geom, so Droste and kaleidoscope copies are cheap; real booleans happen only
// when the result needs them (rings around welded copies, and the export compiler).
import {
  I, mul, translate, rotate, scaleM, about, reflectLine, apply, det, mscale,
  transformPts, bboxOf, boolean, offsetRegion, clipLines, cleanPolys, wedgePolygon, rdp,
} from './geom.js';
import { mulberry32, hashStr } from './state.js';

let nextId = 1;
const NO_CLIPS = Object.freeze([]); // shared, so unclipped items group under one clip when drawn
export function makeGeom(base, lines = []) {
  const bb = bboxOf(base.concat(lines.map(l => l.pts))) || { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 };
  return { id: nextId++, base, lines, bbox: bb };
}

// ---------- small LRU caches ----------
class LRU {
  constructor(n) { this.n = n; this.m = new Map(); }
  get(k) { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; }
  set(k, v) { this.m.set(k, v); if (this.m.size > this.n) this.m.delete(this.m.keys().next().value); return v; }
}
const baseCache = new LRU(6);
const ringCache = new LRU(400);
const bakeCache = new LRU(6);

export const MAX_DROSTE = 40;
export const DRAG_DROSTE = 12; // copies shown while dragging; full count on release

// world-space contours of an item, orientation kept (a mirror flips winding, so flip it back)
export function worldContours(contours, m) {
  const flip = det(m) < 0;
  return contours.map(c => { const t = transformPts(c, m); return flip ? t.reverse() : t; });
}

function baseItems(layout, s, page) {
  const key = layout.key + '|' + (s.weld ? 1 : 0);
  let geoms = baseCache.get(key);
  if (!geoms) {
    geoms = s.weld
      ? [makeGeom(boolean('union', layout.glyphs.flatMap(g => g.contours), [], 'nonzero'))]
      : layout.glyphs.map(g => makeGeom(g.contours));
    baseCache.set(key, geoms);
  }
  const m = translate(s.tx * page.w, s.ty * page.h);
  return geoms.filter(g => g.base.length).map(geom => ({ geom, m, clips: NO_CLIPS }));
}

// ---------- modifiers ----------
function bake(items, key, interactive) {
  const hit = bakeCache.get(key);
  if (hit) return { geom: hit, m: I(), clips: [] };
  const regions = []; const lines = [];
  for (const it of items) {
    let w = worldContours(it.geom.base, it.m);
    if (interactive) w = w.map(c => rdp(c, 0.25)).filter(c => c.length > 2); // lighter while dragging
    for (const c of it.clips) w = boolean('intersection', w, [c]);
    regions.push(...w);
    if (it.geom.lines.length) {
      const closedish = it.geom.lines.map(l => ({ pts: transformPts(l.pts, it.m), closed: l.closed }));
      if (!it.clips.length) lines.push(...closedish);
      else {
        // clipping turns rings into open pieces; close them back by repeating the first point
        const asOpen = closedish.map(l => l.closed ? l.pts.concat([l.pts[0]]) : l.pts);
        for (const p of clipLines(asOpen, it.clips)) lines.push({ pts: p, closed: false });
      }
    }
  }
  const base = cleanPolys(boolean('union', regions, [], 'nonzero'), 0.01);
  const geom = bakeCache.set(key, makeGeom(base, lines));
  return { geom, m: I(), clips: [] };
}

function ringGeom(geom, p, s, join, interactive) {
  const key = [geom.id, p.count, p.step, p.dir, s.toFixed(4), join, interactive ? 1 : 0].join('|');
  let g = ringCache.get(key);
  if (g) return g;
  const rings = [];
  const dirs = p.dir === 'both' ? [-1, 1] : p.dir === 'outside' ? [1] : [-1];
  for (const sign of dirs) {
    for (let i = 1; i <= p.count; i++) {
      const res = offsetRegion(geom.base, (sign * i * p.step) / s, join, interactive ? 0.12 / s : 0.02 / s);
      if (!res.length) break; // inset ran out of letter
      for (const c of res) rings.push({ pts: c, closed: true });
    }
  }
  g = makeGeom(geom.base, geom.lines.concat(rings));
  return ringCache.set(key, g);
}

function offsetMod(items, p, ctx, key) {
  const baking = ctx.weld && (items.length > 1 || items.some(it => it.clips.length));
  if (baking) items = [bake(items, key, ctx.interactive)];
  return items.map(it => ({ geom: ringGeom(it.geom, p, mscale(it.m), ctx.join, baking && ctx.interactive), m: it.m, clips: it.clips }));
}

function worldBBox(items) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) for (const [x, y] of corners(it)) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
function corners(it) {
  const b = it.geom.bbox;
  return [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => apply(it.m, x, y));
}

export function drosteTransform(p, page) {
  const cx = p.cx * page.w, cy = p.cy * page.h;
  const core = about(cx, cy, mul(rotate((p.rot * Math.PI) / 180), scaleM(p.decay)));
  return p.mode === 'spiral' ? core : mul(translate(p.dx * page.w, p.dy * page.h), core);
}

function drosteMod(items, p, ctx, key, modId) {
  if (!items.length) return items;
  const T = drosteTransform(p, ctx.page);
  const n = ctx.interactive ? Math.min(p.iter, DRAG_DROSTE) : Math.min(p.iter, MAX_DROSTE);
  const rng = mulberry32((ctx.seed ^ hashStr(modId)) >>> 0);
  const wb = worldBBox(items);
  const out = [];
  let Tk = I();
  for (let k = 0; k <= n; k++) {
    const moved = new Map(); // one transformed clips array per source array, so copies stay grouped
    let Mk = Tk;
    if (k > 0 && p.jitter > 0) {
      const r = ((rng() * 2 - 1) * p.jitter * Math.PI) / 180;
      const [ccx, ccy] = apply(Tk, wb.cx, wb.cy);
      Mk = mul(about(ccx, ccy, rotate(r)), Tk);
    } else if (k > 0) rng();
    const sk = mscale(Mk);
    for (const it of items) {
      const b = it.geom.bbox;
      if (Math.max(b.w, b.h) * sk * mscale(it.m) < ctx.minSize) { ctx.notes.skipped++; continue; }
      let clips = NO_CLIPS;
      if (it.clips.length) {
        clips = moved.get(it.clips);
        if (!clips) { clips = it.clips.map(c => transformPts(c, Mk)); moved.set(it.clips, clips); }
      }
      out.push({ geom: it.geom, m: mul(Mk, it.m), clips });
    }
    Tk = mul(T, Tk);
  }
  if (ctx.interactive && p.iter > DRAG_DROSTE) ctx.notes.capped = true;
  return out;
}

export function kaleidoGeometry(p, page) {
  let N = Math.max(2, Math.round(p.n));
  if (p.mirror && N % 2) N += 1; // alternate flips need an even count to close the ring
  const step = (2 * Math.PI) / N;
  const al = p.fit ? step : Math.min(Math.PI, Math.max((15 * Math.PI) / 180, (p.wedge * Math.PI) / 180));
  const a0 = (p.rot * Math.PI) / 180 - al / 2;
  return { cx: p.cx * page.w, cy: p.cy * page.h, N, step, al, a0 };
}

function kaleidoMod(items, p, ctx) {
  const { cx, cy, N, step, al, a0 } = kaleidoGeometry(p, ctx.page);
  const R = Math.hypot(ctx.page.w, ctx.page.h) * 3;
  const W0 = wedgePolygon(cx, cy, a0, al, R, ctx.clipGrow);
  // quick reject: an item entirely outside either side edge of the wedge never shows
  const n1 = [Math.sin(a0), -Math.cos(a0)], n2 = [-Math.sin(a0 + al), Math.cos(a0 + al)];
  const outside = (it) => {
    const cs = corners(it);
    const side = (n) => cs.every(([x, y]) => (x - cx) * n[0] + (y - cy) * n[1] > ctx.clipGrow + 0.01);
    return side(n1) || side(n2);
  };
  const src = items.filter(it => !outside(it));
  const out = [];
  for (let k = 0; k < N; k++) {
    let Tk = about(cx, cy, rotate(k * step));
    if (p.mirror && k % 2 === 1) Tk = mul(Tk, reflectLine(cx, cy, a0 + al / 2));
    const clipK = transformPts(W0, Tk);
    const moved = new Map(); // items that shared a clips array keep sharing one, so drawing groups them
    for (const it of src) {
      let clips = moved.get(it.clips);
      if (!clips) { clips = it.clips.map(c => transformPts(c, Tk)).concat([clipK]); moved.set(it.clips, clips); }
      out.push({ geom: it.geom, m: mul(Tk, it.m), clips });
    }
  }
  return out;
}

export const MOD_TYPES = {
  offset: { label: 'Offset rings', fn: offsetMod },
  droste: { label: 'Droste zoom', fn: drosteMod },
  kaleido: { label: 'Kaleidoscope', fn: kaleidoMod },
};

// ctxIn: { page:{w,h}, interactive, clipGrow }
export function evaluate(state, layout, ctxIn) {
  const ctx = {
    ...ctxIn, weld: state.weld, join: state.join, seed: state.seed >>> 0,
    minSize: Math.max(2, state.style === 'outline' ? state.stroke * 2.5 : 2),
    notes: { skipped: 0, capped: false },
  };
  let items = baseItems(layout, state, ctx.page);
  let key = [layout.key, state.weld, state.tx, state.ty, ctx.page.w, ctx.page.h, ctx.interactive ? 1 : 0, state.seed, ctx.clipGrow, state.style, state.stroke, state.join].join('|');
  for (const mod of state.stack) {
    if (!mod.on || !Object.hasOwn(MOD_TYPES, mod.type)) continue;
    items = MOD_TYPES[mod.type].fn(items, mod.p, ctx, key, mod.id);
    key += '|' + mod.id + mod.type + JSON.stringify(mod.p);
  }
  return { items, notes: ctx.notes };
}
