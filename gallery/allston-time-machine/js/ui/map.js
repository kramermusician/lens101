// The minimap and the full map, drawn from the data for the current year.
import { h, alive, json, fill } from './dom.js';

const LAND = { park: '#d5e6c3', cemetery: '#c3d9b4', farm: '#efe8bf', pasture: '#e2ecc0', campus: '#ebe3ee', yard: '#e6ddd0', railyard: '#dcd8d4' };
export const KIND = { homes: '#eccb62', shops: '#dd8f85', public: '#86a9c4', work: '#a9aca6' };
const kindOf = (k) => (/^(house|triple|twofam|row)$/.test(k) ? 'homes' : /^(apt|shop|office)$/.test(k) ? 'shops' : /^(church|school|civic)$/.test(k) ? 'public' : 'work');
const WATER = '#a5cddd', MARSH = '#cfdcc0', INK = '#18211d';

export class Atlas {
  constructor(G) { this.G = G; this.cache = new Map(); this.rail = null; }
  get bounds() { const t = this.G.world.terrain; return t && isFinite(t.x1) ? [t.x0, t.z0, t.x1, t.z1] : [-1098, -2730, 5490, 1782]; }
  wantRail() { if (!this.rail) { this.rail = []; json((this.G.dataBase || 'data/') + 'transit.json').then((t) => { if (!t || !t.lines) return; this.rail = t.lines.filter((l) => /rail|streetcar|horsecar/.test(l.mode)).flatMap((l) => (l.p ? [l.p] : (l.tracks || []).map((k) => t.paths && t.paths[k.path] && t.paths[k.path].p)).filter(Boolean).map((p) => ({ from: l.from, to: l.to, p, s: l.p ? 2 : 3 }))); this.cache.clear(); this.dirty = true; }); } }
  layers() {
    const G = this.G, W = G.world, y = G.year, n = W.colliders ? W.colliders.size : 0, key = y, c = this.cache.get(key); if (c && c.n === n) return c;
    const ring = (P, p) => { P.moveTo(p[0], p[1]); for (let i = 2; i + 1 < p.length; i += 2) P.lineTo(p[i], p[i + 1]); P.closePath(); }, L = c || { fills: [], roads: [] };
    if (!c) {
      const by = {}; for (const a of W.land || []) if (LAND[a.k] && a.p && alive(a, y)) ring(by[a.k] || (by[a.k] = new Path2D()), a.p); for (const k in LAND) if (by[k]) L.fills.push([LAND[k], by[k]]);
      const w = (W.waterData || []).find((e) => alive(e, y)); if (w) { const m = new Path2D(), r = new Path2D(); (w.marsh || []).forEach((p) => ring(m, p)); (w.river || []).forEach((p) => ring(r, p)); (w.ponds || []).forEach((p) => p.p && ring(r, p.p)); L.fills.push([MARSH, m]); L.water = r; }
      const cls = {}; for (const r of W.roads || []) { if (!alive(r, y) || /footway|path|cycleway|service/.test(r.k)) continue; const q = Math.round((r.w || 7) / 3) * 3 || 6, P = cls[q] || (cls[q] = new Path2D()), p = r.p; P.moveTo(p[0], p[2]); for (let i = 3; i + 2 < p.length; i += 3) P.lineTo(p[i], p[i + 2]); } L.roads = Object.entries(cls).map(([w, p]) => [+w, p]);
      const R = L.rail = new Path2D(); for (const t of this.rail || []) if (alive(t, y)) { const p = t.p, s = t.s; R.moveTo(p[0], p[s - 1]); for (let i = s; i + s - 1 < p.length; i += s) R.lineTo(p[i], p[i + s - 1]); }
    }
    const B = {}; if (W.colliders) for (const l of W.colliders.values()) for (const o of l) if (o.k && o.k !== 'wall' && alive(o, y)) { const k = kindOf(o.k); ring(B[k] || (B[k] = new Path2D()), o.q); } L.homes = Object.entries(B).map(([k, p]) => [KIND[k], p]); L.n = n;
    this.cache.clear(); this.cache.set(key, L); return L;
  }
  // s = pixels per meter, (ox, oz) = world point at the top left
  draw(g, w, ht, s, ox, oz, houses = true) {
    const L = this.layers(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, w, ht); g.setTransform(s, 0, 0, s, -ox * s, -oz * s); g.lineJoin = g.lineCap = 'round';
    for (const [c, p] of L.fills) { g.fillStyle = c; g.fill(p); } if (L.water) { g.fillStyle = WATER; g.fill(L.water); g.strokeStyle = '#4f8aa3'; g.lineWidth = 1.2 / s; g.stroke(L.water); }
    for (const [w0, p] of L.roads) { g.strokeStyle = '#8d958f'; g.lineWidth = Math.max(w0, 1.6 / s) + 2 / s; g.stroke(p); } g.strokeStyle = '#fff'; for (const [w0, p] of L.roads) { g.lineWidth = Math.max(w0, 1.6 / s); g.stroke(p); }
    if (houses) for (const [c, p] of L.homes) { g.fillStyle = c; g.fill(p); if (s > 0.5) { g.strokeStyle = '#6b6a5c'; g.lineWidth = 0.7 / s; g.stroke(p); } }
    if (L.rail) { g.strokeStyle = '#b3261e'; g.lineWidth = 2.2 / s; g.setLineDash([9 / s, 5 / s]); g.stroke(L.rail); g.setLineDash([]); } g.setTransform(1, 0, 0, 1, 0, 0);
  }
  arrow(g, x, y, head, r) { g.save(); g.translate(x, y); g.rotate(-head); g.beginPath(); g.moveTo(r, 0); g.lineTo(-r * 0.8, r * 0.72); g.lineTo(-r * 0.4, 0); g.lineTo(-r * 0.8, -r * 0.72); g.closePath(); g.fillStyle = '#0a5c40'; g.strokeStyle = '#fff'; g.lineWidth = r * 0.5; g.stroke(); g.fill(); g.restore(); }
}

export function minimap(G, atlas, T, open) {
  const cv = h('canvas'), el = h('button', { type: 'button', class: 'mini play', 'aria-label': T.menu.map, onclick: open }, cv), buf = document.createElement('canvas'), g = cv.getContext('2d'), SPAN = 420, WIDE = 1100; let at = null, last = 0, seen = '';
  el.tick = (now) => {
    if (now - last < 90 || !el.offsetWidth) return; last = now; const d = Math.min(2, devicePixelRatio), w = Math.round(cv.clientWidth * d); if (!w) return; if (cv.width !== w) cv.width = cv.height = w; const P = G.player, span = P.mode === 'heli' ? SPAN * 1.8 : SPAN, s = w / span, sig = [G.year, s.toFixed(3), G.world.colliders ? Math.floor(G.world.colliders.size / 60) : 0].join(), B = Math.round(Math.max(WIDE, span * 1.7) * s), half = B / s / 2;
    if (!at || sig !== seen || atlas.dirty || Math.max(Math.abs(P.x - at[0]), Math.abs(P.z - at[1])) > half - span / 2) { atlas.dirty = false; seen = sig; at = [P.x, P.z]; buf.width = buf.height = B; atlas.draw(buf.getContext('2d'), B, B, s, P.x - half, P.z - half); }
    g.clearRect(0, 0, w, w); g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, w, w); g.drawImage(buf, (at[0] - half - P.x) * s + w / 2, (at[1] - half - P.z) * s + w / 2); atlas.arrow(g, w / 2, w / 2, P.h, 9 * d);
    g.fillStyle = INK; g.font = `${15 * d}px Overpass, sans-serif`; g.textAlign = 'center'; g.fillText('N', w / 2, 15 * d);
  };
  return el;
}

export function fullMap(G, atlas, T, { close, go, facts, spans }) {
  const M = T.map, cv = h('canvas'), g = cv.getContext('2d'), Tch = matchMedia('(pointer: coarse)').matches; let s = 0.16, cx = G.player.x, cz = G.player.z, raf = 0;
  const when = (f) => { const p = spans[f.id], y = G.year; return p && p.from && y < p.from ? fill(M.before, { y: p.from }) : p && p.to && y >= p.to ? fill(M.after, { y: p.to }) : ''; };
  const btn = (t, f) => h('button', { type: 'button', text: t, onclick: f }), plot = h('div', { class: 'plot', role: 'img', 'aria-label': fill(M.title, { year: G.year }) }, cv);
  const F = (G.FEATURED || []), side = h('div', { class: 'side' }, h('h3', { style: 'font:500 26px/1.2 var(--roll)', text: M.places }), h('ul', {}, F.map((f) => h('li', {}, h('button', { type: 'button', class: 'row', onclick: () => go(f) }, f.name, when(f) ? h('small', { text: when(f) }) : null)))), h('p', { class: 'soft', style: 'margin-top:16px;font-size:16px', text: Tch ? M.helpTouch : M.help }), h('ul', { class: 'key' }, Object.keys(KIND).map((k) => h('li', { style: '--k:' + KIND[k], text: M[k] })), h('li', { style: '--k:#b3261e', text: M.rail })));
  const title = h('h2', { text: fill(M.title, { year: G.year }) }), el = h('div', { class: 'full', role: 'dialog', 'aria-modal': 'true', 'aria-label': title.textContent }, h('header', {}, title, h('button', { type: 'button', class: 'x', text: T.menu.close, onclick: close })), plot, side), zoom = (k, px = plot.clientWidth / 2, py = plot.clientHeight / 2) => { const wx = cx + (px - plot.clientWidth / 2) / s, wz = cz + (py - plot.clientHeight / 2) / s; s = Math.max(fit(), Math.min(2.4, s * k)); cx = wx - (px - plot.clientWidth / 2) / s; cz = wz - (py - plot.clientHeight / 2) / s; paint(); };
  plot.append(h('div', { class: 'zoom' }, btn(M.in, () => zoom(1.6)), btn(M.out, () => zoom(1 / 1.6)), btn(M.me, () => { cx = G.player.x; cz = G.player.z; s = Math.max(s, 0.45); paint(); })));
  const b = atlas.bounds, fit = () => Math.max(plot.clientWidth / (b[2] - b[0]), plot.clientHeight / (b[3] - b[1])) || 0.1;
  const paint = () => { if (!raf) raf = requestAnimationFrame(render); };
  function render() {
    raf = 0; const W = plot.clientWidth, H = plot.clientHeight; if (!W) return; const d = Math.min(2, devicePixelRatio), w = Math.round(W * d), q = Math.round(H * d); if (cv.width !== w || cv.height !== q) { cv.width = w; cv.height = q; } s = Math.max(s, fit()); cx = Math.max(b[0] + W / 2 / s, Math.min(b[2] - W / 2 / s, cx)); cz = Math.max(b[1] + H / 2 / s, Math.min(b[3] - H / 2 / s, cz));
    atlas.draw(g, w, q, s * d, cx - W / 2 / s, cz - H / 2 / s); const X = (x) => (x - cx) * s * d + w / 2, Z = (z) => (z - cz) * s * d + q / 2; g.font = `500 ${17 * d}px Overpass, sans-serif`; g.lineJoin = 'round'; g.textBaseline = 'middle'; const used = [];
    const put = (t, x, y, sq) => { const tw = g.measureText(t).width; let lx = x + 14 * d; if (lx + tw > w - 6 * d) lx = x - 11 * d - tw; const r = [lx - 4, y - 11 * d, lx + tw + 4, y + 11 * d]; if (used.some((u) => u[0] < r[2] && u[2] > r[0] && u[1] < r[3] && u[3] > r[1])) return; used.push(r); if (sq) { g.fillStyle = INK; g.fillRect(x - 5 * d, y - 5 * d, 10 * d, 10 * d); } else { g.beginPath(); g.arc(x, y, 4 * d, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2 * d; g.strokeStyle = INK; g.stroke(); } g.lineWidth = 5 * d; g.strokeStyle = 'rgba(255,255,255,.94)'; g.strokeText(t, lx, y); g.fillStyle = INK; g.fillText(t, lx, y); };
    for (const f of F) put(f.name, X(f.x), Z(f.z), true); if (s > 0.55) { g.font = `${15 * d}px Overpass, sans-serif`; for (const f of facts()) { const x = X(f.x), y = Z(f.z); if (x > 0 && y > 0 && x < w && y < q) put(f.title.split(/[(,;]/)[0].trim(), x, y); } } atlas.arrow(g, X(G.player.x), Z(G.player.z), G.player.h, 12 * d);
  }
  const pts = new Map(); let moved = 0, pinch = 0;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); if (pts.size === 1) moved = 0; });
  cv.addEventListener('pointermove', (e) => { const o = pts.get(e.pointerId); if (!o) return; const n = [e.offsetX, e.offsetY]; pts.set(e.pointerId, n); if (pts.size === 2) { const [a, b2] = [...pts.values()], l = Math.hypot(a[0] - b2[0], a[1] - b2[1]); if (pinch) zoom(l / pinch, (a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2); pinch = l; moved = 99; return; } moved += Math.abs(n[0] - o[0]) + Math.abs(n[1] - o[1]); if (moved > 5) { cx -= (n[0] - o[0]) / s; cz -= (n[1] - o[1]) / s; paint(); } });
  const up = (e) => { if (!pts.delete(e.pointerId)) return; pinch = 0; if (e.type === 'pointerup' && moved <= 5) { const x = cx + (e.offsetX - plot.clientWidth / 2) / s, z = cz + (e.offsetY - plot.clientHeight / 2) / s, f = F.find((k) => Math.hypot(k.x - x, k.z - z) * s < 16); go(f || { x, z }); } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0016), e.offsetX, e.offsetY); }, { passive: false });
  const ro = new ResizeObserver(paint); ro.observe(plot); if (document.fonts) Promise.all(['500 17px Overpass', '15px Overpass'].map((f) => document.fonts.load(f))).then(paint); atlas.wantRail(); const iv = setInterval(() => { if (atlas.dirty) { atlas.dirty = false; paint(); } }, 300);
  el.repaint = () => { title.textContent = fill(M.title, { year: G.year }); paint(); }; el.gone = () => { ro.disconnect(); clearInterval(iv); }; return el;
}
