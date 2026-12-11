// Export compiler: PNG (transparent, with DPI), SVG (closed filled paths, welded), GIF (1-bit alpha).
import { boolean, strokeLines, islands, bboxOf, signedArea, mscale, cleanPolys, offsetRegion } from './geom.js';
import { worldContours } from './pipeline.js';
import { solidContours, drawItems } from './render.js';

export const MM = 72 / 25.4; // points per millimetre

// ---------- vector ink: every item turned into filled world-space polygons ----------
const inkCache = new WeakMap(); // geom -> Map(key -> local polygons)
function localInk(geom, s, sc) {
  let m = inkCache.get(geom);
  if (!m) { m = new Map(); inkCache.set(geom, m); }
  const half = s.stroke / sc / 2;
  const key = s.style + half.toPrecision(5) + s.join + s.cap;
  let v = m.get(key);
  if (!v) {
    if (s.style === 'outline') {
      const lines = geom.base.map(pts => ({ pts, closed: true })).concat(geom.lines);
      v = boolean('union', strokeLines(lines, half, s.join, s.cap), [], 'nonzero');
    } else {
      v = boolean('union', solidContours(geom, half, s.join, s.cap), [], 'evenodd');
    }
    m.set(key, v);
  }
  return v;
}

// Returns { parts: [[contours] per item], welded: contours|null }
// page = {w, h}: ink is cut to the page, like the canvas view and the PNG.
export function vectorInk(items, s, weld = true, page = null) {
  const parts = [];
  const sheet = page ? [[[0, 0], [page.w, 0], [page.w, page.h], [0, page.h]]] : null;
  for (const it of items) {
    let w = worldContours(localInk(it.geom, s, mscale(it.m)), it.m);
    for (const c of it.clips) { if (!w.length) break; w = boolean('intersection', w, [c]); }
    if (sheet && w.length) w = boolean('intersection', w, sheet);
    if (w.length) parts.push(w);
  }
  const welded = weld ? boolean('union', parts.flat(), [], 'nonzero', 'nonzero', true) : null;
  return { parts, welded };
}

// Cricut pre-flight: drop islands (and fill pinholes) smaller than minMM across.
export function pruneSpecks(contours, minMM) {
  const lim = minMM * MM;
  let specks = 0, pinholes = 0;
  const kept = [];
  for (const isl of islands(contours)) {
    const bb = bboxOf([isl.outer]);
    if (Math.max(bb.w, bb.h) < lim) { specks++; continue; }
    kept.push(isl.outer);
    for (const h of isl.holes) {
      const hb = bboxOf([h]);
      if (Math.max(hb.w, hb.h) < lim) { pinholes++; continue; }
      kept.push(h);
    }
  }
  return { contours: kept, specks, pinholes };
}

// Share of the ink thinner than floorMM: shrink by half the floor, grow back, compare areas.
// Whatever does not come back is a part a vinyl weeder would tear.
export function thinShare(contours, floorMM = 1.5) {
  if (!contours.length) return 0;
  const half = (floorMM * MM) / 2;
  const area = (cs) => Math.abs(cs.reduce((t, c) => t + signedArea(c), 0));
  const ink = area(contours);
  const kept = area(offsetRegion(offsetRegion(contours, -half, 'round', 0.05), half, 'round', 0.05));
  return ink ? Math.max(0, (ink - kept) / ink) : 0;
}

// thinnest stroke warning, used by the export panel
export function preflight(s) {
  const notes = [];
  const mm = s.stroke / MM;
  if (s.style === 'outline' && mm < 1.5) notes.push(`Lines are ${mm.toFixed(2)} mm wide. Fine for printing; for vinyl, 1.5 mm or more weeds cleanly.`);
  return notes;
}

const f2 = (n) => (Math.round(n * 100) / 100).toString();
function pathData(contours) {
  return contours.map(c => 'M' + c.map(p => f2(p[0]) + ' ' + f2(p[1])).join('L') + 'Z').join('');
}

// One <path> per island (outer edge plus its holes), fill-rule evenodd, no strokes.
export function buildSVG(items, s, page, opt = {}) {
  const weld = opt.weld !== false;
  const { parts, welded } = vectorInk(items, s, weld, page);
  let report = { specks: 0, pinholes: 0, islands: 0, paths: 0 };
  let groups;
  if (weld) {
    let contours = welded;
    if (opt.minMM > 0) { const r = pruneSpecks(contours, opt.minMM); contours = r.contours; report.specks = r.specks; report.pinholes = r.pinholes; }
    groups = islands(contours).map(isl => [isl.outer, ...isl.holes]);
    if (opt.thinCheck !== false) report.thin = thinShare(contours, Math.max(opt.minMM || 0, 1.5));
  } else {
    groups = parts.map(p => cleanPolys(p, 0.005));
  }
  report.islands = groups.length;
  const wIn = page.w / 72, hIn = page.h / 72;
  const body = groups.filter(g => g.length && g[0].length > 2).map(g => `<path d="${pathData(g)}"/>`);
  report.paths = body.length;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${f2(wIn)}in" height="${f2(hIn)}in" viewBox="0 0 ${f2(page.w)} ${f2(page.h)}">
<title>${escapeXml(s.name || 'GlyphSynth')} - GlyphSynth</title>
<g id="ink" fill="${s.ink}" fill-rule="evenodd" stroke="none">
${body.join('\n')}
</g>
</svg>
`;
  return { svg, report };
}
const escapeXml = (t) => String(t).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

// ---------- raster ----------
export const MAX_PX = 8000;
export function rasterSize(page, dpi) {
  let k = dpi / 72;
  const big = Math.max(page.w, page.h) * k;
  if (big > MAX_PX) k *= MAX_PX / big;
  return { w: Math.round(page.w * k), h: Math.round(page.h * k), k, dpi: k * 72 };
}
// Draw to an offscreen canvas with a fully transparent background.
export function rasterize(items, s, page, dpi, crisp = false, inkOverride = null) {
  const { w, h, k, dpi: realDpi } = rasterSize(page, dpi);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const base = [k, 0, 0, k, 0, 0];
  ctx.setTransform(...base);
  drawItems(ctx, items, inkOverride ? { ...s, ink: inkOverride } : s, base, 0.2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (crisp) {
    const img = ctx.getImageData(0, 0, w, h); const d = img.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 128 ? 255 : 0;
    ctx.putImageData(img, 0, 0);
  }
  return { canvas: cv, w, h, dpi: realDpi };
}

// PNG with a pHYs chunk so print apps size it right.
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xFFFFFFFF; for (const b of bytes) c = crcTable[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export function withDpi(png, dpi) {
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); // 'pHYs'
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const ihdrEnd = 8 + 25; // signature + IHDR chunk
  const out = new Uint8Array(png.length + 21);
  out.set(png.subarray(0, ihdrEnd), 0); out.set(chunk, ihdrEnd); out.set(png.subarray(ihdrEnd), ihdrEnd + 21);
  return out;
}
export async function buildPNG(items, s, page, dpi, crisp) {
  const r = rasterize(items, s, page, dpi, crisp);
  const blob = await new Promise(res => r.canvas.toBlob(res, 'image/png'));
  const bytes = withDpi(new Uint8Array(await blob.arrayBuffer()), r.dpi);
  return { bytes, w: r.w, h: r.h, dpi: r.dpi };
}

// GIF: two colours, index 0 transparent, index 1 black. Alpha is thresholded at 50%.
export function buildGIF(GIFEncoder, items, s, page, dpi) {
  const r = rasterize(items, s, page, dpi, false, '#000000');
  const d = r.canvas.getContext('2d').getImageData(0, 0, r.w, r.h).data;
  const index = new Uint8Array(r.w * r.h);
  for (let i = 0, j = 3; i < index.length; i++, j += 4) index[i] = d[j] >= 128 ? 1 : 0;
  const gif = GIFEncoder();
  gif.writeFrame(index, r.w, r.h, { palette: [[255, 255, 255], [0, 0, 0]], transparent: true, transparentIndex: 0 });
  gif.finish();
  return { bytes: gif.bytes(), w: r.w, h: r.h };
}

export { signedArea };
