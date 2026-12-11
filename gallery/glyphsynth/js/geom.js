// GlyphSynth geometry core: affine math, Bezier flattening, Clipper wrappers.
// Units: one world unit is one typographic point (1/72 inch), y grows downward.
// Clipper works on integers, so world points are multiplied by SCALE on the way in.
//
// ClipperLib is a classic script (vendor/clipper.js) that sets window.ClipperLib in the
// browser. The node tests set globalThis.ClipperLib before importing this file.

export const SCALE = 100; // 0.01 pt resolution
const CL = () => globalThis.ClipperLib;

// ---------- affine matrices [a, b, c, d, e, f] : x' = a x + c y + e, y' = b x + d y + f
export const I = () => [1, 0, 0, 1, 0, 0];
export function mul(m, n) { // m after n
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export const translate = (x, y) => [1, 0, 0, 1, x, y];
export const scaleM = (s) => [s, 0, 0, s, 0, 0];
export function rotate(rad) { const c = Math.cos(rad), s = Math.sin(rad); return [c, s, -s, c, 0, 0]; }
export function about(cx, cy, m) { return mul(translate(cx, cy), mul(m, translate(-cx, -cy))); }
export function reflectLine(cx, cy, angle) { // mirror across the line through (cx,cy) at angle
  const c = Math.cos(2 * angle), s = Math.sin(2 * angle);
  return about(cx, cy, [c, s, s, -c, 0, 0]);
}
export function apply(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
export const det = (m) => m[0] * m[3] - m[1] * m[2];
export const mscale = (m) => Math.sqrt(Math.abs(det(m)));
export function power(m, k) { let r = I(); for (let i = 0; i < k; i++) r = mul(m, r); return r; }

// ---------- contours: arrays of [x, y] (closed implicitly) ----------
export function transformPts(pts, m) {
  const out = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    out[i] = [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
  }
  return out;
}
export function bboxOf(contours) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of contours) for (const p of c) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
export function signedArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]);
  return a / 2;
}

// Flatten opentype.js path commands into closed polylines.
// tol is the max distance (pt) between the curve and its polyline (Wang's formula).
export function flattenCommands(cmds, tol = 0.05) {
  const out = []; let cur = null; let x = 0, y = 0, sx = 0, sy = 0;
  const close = () => { if (cur && cur.length > 2) out.push(dedupe(cur)); cur = null; };
  for (const c of cmds) {
    if (c.type === 'M') { close(); cur = [[c.x, c.y]]; x = sx = c.x; y = sy = c.y; }
    else if (c.type === 'L') { if (!cur) cur = [[x, y]]; cur.push([c.x, c.y]); x = c.x; y = c.y; }
    else if (c.type === 'Q') {
      if (!cur) cur = [[x, y]];
      const ddx = x - 2 * c.x1 + c.x, ddy = y - 2 * c.y1 + c.y;
      const n = Math.max(1, Math.min(64, Math.ceil(Math.sqrt(Math.hypot(ddx, ddy) / (4 * tol)))));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        cur.push([u * u * x + 2 * u * t * c.x1 + t * t * c.x, u * u * y + 2 * u * t * c.y1 + t * t * c.y]);
      }
      x = c.x; y = c.y;
    } else if (c.type === 'C') {
      if (!cur) cur = [[x, y]];
      const m1 = Math.hypot(x - 2 * c.x1 + c.x2, y - 2 * c.y1 + c.y2);
      const m2 = Math.hypot(c.x1 - 2 * c.x2 + c.x, c.y1 - 2 * c.y2 + c.y);
      const n = Math.max(1, Math.min(96, Math.ceil(Math.sqrt((3 * Math.max(m1, m2)) / (4 * tol)))));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
        cur.push([a * x + b * c.x1 + d * c.x2 + e * c.x, a * y + b * c.y1 + d * c.y2 + e * c.y]);
      }
      x = c.x; y = c.y;
    } else if (c.type === 'Z') { close(); x = sx; y = sy; }
  }
  close();
  return out;
}
function dedupe(pts) {
  const out = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.abs(q[0] - p[0]) > 1e-6 || Math.abs(q[1] - p[1]) > 1e-6) out.push(p); }
  const f = out[0], l = out[out.length - 1];
  if (out.length > 1 && Math.abs(f[0] - l[0]) < 1e-6 && Math.abs(f[1] - l[1]) < 1e-6) out.pop();
  return out;
}

// ---------- Clipper conversion ----------
export function toCL(contours) {
  return contours.map(c => c.map(p => ({ X: Math.round(p[0] * SCALE), Y: Math.round(p[1] * SCALE) })));
}
export function fromCL(paths) {
  return paths.filter(p => p.length > 2).map(p => p.map(q => [q.X / SCALE, q.Y / SCALE]));
}
function fillType(rule) { const L = CL(); return rule === 'evenodd' ? L.PolyFillType.pftEvenOdd : L.PolyFillType.pftNonZero; }

// Boolean of closed regions. op: 'union' | 'intersection' | 'difference' | 'xor'
export function boolean(op, subj, clip = [], rule = 'nonzero', clipRule = 'nonzero', strict = false) {
  const L = CL();
  const c = new L.Clipper();
  if (strict) c.StrictlySimple = true;
  c.AddPaths(toCL(subj), L.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(toCL(clip), L.PolyType.ptClip, true);
  const sol = new L.Paths();
  const ct = { union: L.ClipType.ctUnion, intersection: L.ClipType.ctIntersection, difference: L.ClipType.ctDifference, xor: L.ClipType.ctXor }[op];
  c.Execute(ct, sol, fillType(rule), fillType(clipRule));
  return fromCL(sol);
}
export const normalize = (contours, rule = 'nonzero') => boolean('union', contours, [], rule);

// Clip open polylines by closed clip regions (all intersected). Returns open polylines.
export function clipLines(lines, clips) {
  const L = CL();
  let cur = lines;
  for (const clip of clips) {
    if (!cur.length) break;
    const c = new L.Clipper();
    for (const ln of cur) c.AddPath(toCL([ln])[0], L.PolyType.ptSubject, false);
    c.AddPaths(toCL([clip]), L.PolyType.ptClip, true);
    const tree = new L.PolyTree();
    c.Execute(L.ClipType.ctIntersection, tree, L.PolyFillType.pftNonZero, L.PolyFillType.pftNonZero);
    cur = L.Clipper.OpenPathsFromPolyTree(tree).filter(p => p.length > 1).map(p => p.map(q => [q.X / SCALE, q.Y / SCALE]));
  }
  return cur;
}

function joinType(join) { const L = CL(); return join === 'miter' ? L.JoinType.jtMiter : join === 'bevel' ? L.JoinType.jtSquare : L.JoinType.jtRound; }
function endOpen(cap) { const L = CL(); return cap === 'butt' ? L.EndType.etOpenButt : cap === 'square' ? L.EndType.etOpenSquare : L.EndType.etOpenRound; }

// Grow (d > 0) or shrink (d < 0) a closed region by d points.
export function offsetRegion(contours, d, join = 'round', arcTol = 0.02) {
  const L = CL();
  const co = new L.ClipperOffset(2, Math.max(0.002, arcTol) * SCALE);
  co.AddPaths(toCL(contours), joinType(join), L.EndType.etClosedPolygon);
  const sol = new L.Paths();
  co.Execute(sol, d * SCALE);
  return fromCL(sol);
}

// Turn lines into filled outlines (stroke to path). lines: [{pts, closed}]; half = half the stroke width.
export function strokeLines(lines, half, join = 'round', cap = 'round') {
  const L = CL();
  if (!lines.length || half <= 0) return [];
  const co = new L.ClipperOffset(2, Math.max(0.005, Math.min(0.05, half / 8)) * SCALE);
  const closed = lines.filter(l => l.closed).map(l => l.pts);
  const open = lines.filter(l => !l.closed).map(l => l.pts);
  if (closed.length) co.AddPaths(toCL(closed), joinType(join), L.EndType.etClosedLine);
  if (open.length) co.AddPaths(toCL(open), joinType(join), endOpen(cap));
  const sol = new L.Paths();
  co.Execute(sol, half * SCALE);
  return fromCL(sol);
}

// Island tree for export: [{outer, holes:[...]}] using a PolyTree (outer + its direct holes).
export function islands(contours, strict = true) {
  const L = CL();
  const c = new L.Clipper();
  if (strict) c.StrictlySimple = true;
  c.AddPaths(toCL(contours), L.PolyType.ptSubject, true);
  const tree = new L.PolyTree();
  c.Execute(L.ClipType.ctUnion, tree, L.PolyFillType.pftNonZero, L.PolyFillType.pftNonZero);
  const out = [];
  const conv = (p) => p.map(q => [q.X / SCALE, q.Y / SCALE]);
  const walk = (node) => {
    for (const ch of node.Childs()) {
      if (!ch.IsHole()) {
        const isl = { outer: conv(ch.Contour()), holes: [] };
        for (const h of ch.Childs()) { isl.holes.push(conv(h.Contour())); walk(h); }
        out.push(isl);
      }
    }
  };
  walk(tree);
  return out;
}

export function cleanPolys(contours, dist = 0.02) {
  const L = CL();
  return fromCL(L.Clipper.CleanPolygons(toCL(contours), dist * SCALE));
}

// A wedge (pie slice) from apex c, start angle a0, sweep al (radians, <= PI), radius R.
// grow pushes every edge outward by that many points so neighbouring mirrored copies overlap
// a hair and do not leave a seam.
export function wedgePolygon(cx, cy, a0, al, R, grow = 0) {
  const bis = a0 + al / 2;
  const back = grow > 0 ? grow / Math.max(0.05, Math.sin(al / 2)) : 0;
  const ax = cx - Math.cos(bis) * back, ay = cy - Math.sin(bis) * back;
  const pts = [[ax, ay]];
  const n = Math.max(4, Math.ceil(al / (Math.PI / 32)));
  // the arc is pushed out by `grow` too, and the side edges stay parallel to the true edges
  for (let i = 0; i <= n; i++) {
    const a = a0 + (al * i) / n;
    pts.push([ax + Math.cos(a) * (R + back), ay + Math.sin(a) * (R + back)]);
  }
  return pts;
}

// Ramer-Douglas-Peucker on a polyline (closed: treat as a loop split at its two farthest-apart
// points). Used for drawing small copies with fewer points; exports keep full detail.
export function rdp(pts, tol, closed = true) {
  const n = pts.length;
  if (n < 4 || tol <= 0) return pts;
  if (closed) {
    let far = 0, best = -1;
    for (let i = 1; i < n; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > best) { best = d; far = i; } }
    const a = rdpOpen(pts.slice(0, far + 1), tol), b = rdpOpen(pts.slice(far).concat([pts[0]]), tol);
    const out = a.concat(b.slice(1, -1));
    return out.length >= 3 ? out : pts;
  }
  return rdpOpen(pts, tol);
}
function rdpOpen(pts, tol) {
  const n = pts.length;
  if (n < 3) return pts;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]]; const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = pts[a][0], ay = pts[a][1], dx = pts[b][0] - ax, dy = pts[b][1] - ay;
    const L = dx * dx + dy * dy;
    let idx = -1, best = t2;
    for (let i = a + 1; i < b; i++) {
      let px = pts[i][0] - ax, py = pts[i][1] - ay, d;
      if (L === 0) d = px * px + py * py;
      else { const c = px * dy - py * dx; d = (c * c) / L; }
      if (d > best) { best = d; idx = i; }
    }
    if (idx >= 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}
