// Drawing items onto a 2D canvas. Used by the live view and by the PNG/GIF exporters,
// so what you see is what you export.
import { mscale, strokeLines, rdp } from './geom.js';

const pathCache = new WeakMap(); // geom -> { all: Map(level -> Path2D), solid: Map(key -> Path2D) }
const BASE_TOL = 0.04; // the flattening tolerance text is built with (points)

function addContour(path, pts, closed = true) {
  if (pts.length < 2) return;
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
  if (closed) path.closePath();
}
function entry(geom) {
  let e = pathCache.get(geom);
  if (!e) { e = { all: new Map(), solid: new Map() }; pathCache.set(geom, e); }
  return e;
}
// Level of detail: level 0 is full detail; each level doubles the simplify tolerance.
export function lodLevel(tolLocal) {
  return tolLocal <= BASE_TOL * 2 ? 0 : Math.min(12, Math.floor(Math.log2(tolLocal / BASE_TOL)));
}
const simp = (pts, level, closed) => (level ? rdp(pts, BASE_TOL * 2 ** level, closed) : pts);
// every contour and line, for outline drawing
export function outlinePath(geom, level = 0) {
  const e = entry(geom);
  let p = e.all.get(level);
  if (!p) {
    p = new Path2D();
    for (const c of geom.base) addContour(p, simp(c, level, true), true);
    for (const l of geom.lines) addContour(p, simp(l.pts, level, l.closed), l.closed);
    e.all.set(level, p);
  }
  return p;
}
// solid style: the filled letter, with every ring turned into a channel of stroke width.
// Filled even-odd, a channel inside the letter cuts it and a channel outside adds a line.
export function solidContours(geom, half, join, cap) {
  const rings = geom.lines.length ? strokeLines(geom.lines, half, join, cap) : [];
  return geom.base.concat(rings);
}
function solidPath(geom, half, join, cap, level) {
  const e = entry(geom);
  const key = (geom.lines.length ? half.toPrecision(4) : '0') + join + cap + '|' + level;
  let p = e.solid.get(key);
  if (!p) {
    p = new Path2D();
    for (const c of solidContours(geom, half, join, cap)) addContour(p, simp(c, level, true), true);
    if (e.solid.size > 40) e.solid.clear();
    e.solid.set(key, p);
  }
  return p;
}

// ctx must already carry the world -> pixel transform (base). Draws ink only.
// Items that share one clips array (all copies inside one kaleidoscope wedge) are drawn under a
// single clip, because building an anti-aliased clip mask is the slow part of a frame.
export function drawItems(ctx, items, s, base, pxTol = 0.3) {
  const px = Math.hypot(base[0], base[1]); // pixels per point
  ctx.fillStyle = s.ink; ctx.strokeStyle = s.ink;
  ctx.lineJoin = s.join; ctx.lineCap = s.cap; ctx.miterLimit = 2;
  let open = false, cur = null;
  for (const it of items) {
    if (!open || it.clips !== cur) {
      if (open) ctx.restore();
      ctx.save(); open = true; cur = it.clips;
      ctx.setTransform(...base);
      for (const c of it.clips) { const cp = new Path2D(); addContour(cp, c, true); ctx.clip(cp); }
    }
    ctx.setTransform(...mulDom(base, it.m));
    const sc = mscale(it.m);
    const level = lodLevel(pxTol / (px * sc));
    if (s.style === 'outline') {
      ctx.lineWidth = s.stroke / sc;
      ctx.stroke(outlinePath(it.geom, level));
    } else {
      ctx.fill(solidPath(it.geom, s.stroke / sc / 2, s.join, s.cap, level), 'evenodd');
    }
  }
  if (open) ctx.restore();
}
// base is [a,b,c,d,e,f] (world -> pixels); returns base * m
function mulDom(b, m) {
  return [
    b[0] * m[0] + b[2] * m[1], b[1] * m[0] + b[3] * m[1],
    b[0] * m[2] + b[2] * m[3], b[1] * m[2] + b[3] * m[3],
    b[0] * m[4] + b[2] * m[5] + b[4], b[1] * m[4] + b[3] * m[5] + b[5],
  ];
}

export function checker(ctx, x, y, w, h, size = 10) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#d9d9d9';
  for (let j = 0; j * size < h; j++) for (let i = (j % 2); i * size < w; i += 2) ctx.fillRect(x + i * size, y + j * size, size, size);
  ctx.restore();
}
