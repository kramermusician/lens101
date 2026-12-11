// Text to closed outlines with opentype.js. Fonts live in fonts/ (SIL OFL) or come from a dropped file.
import { flattenCommands, normalize, bboxOf, transformPts, translate } from './geom.js';

export const FONTS = [
  { id: 'titan', name: 'Titan One', kind: 'bold display', file: 'fonts/titanone/TitanOne-Regular.ttf' },
  { id: 'outfit', name: 'Outfit', kind: 'geometric sans, variable', file: 'fonts/outfit/Outfit-Variable.ttf' },
  { id: 'comfortaa', name: 'Comfortaa', kind: 'rounded monoline, variable', file: 'fonts/comfortaa/Comfortaa-Variable.ttf' },
  { id: 'dmserif', name: 'DM Serif Display', kind: 'serif', file: 'fonts/dmserifdisplay/DMSerifDisplay-Regular.ttf' },
  { id: 'bungee', name: 'Bungee', kind: 'block display', file: 'fonts/bungee/Bungee-Regular.ttf' },
  { id: 'pacifico', name: 'Pacifico', kind: 'script', file: 'fonts/pacifico/Pacifico-Regular.ttf' },
];

let opentype = null;
const loaded = new Map(); // id -> opentype Font
export const customFonts = []; // {id, name}

export async function initOpentype(mod) { opentype = mod; }

export async function loadFont(id) {
  if (loaded.has(id)) return loaded.get(id);
  const def = FONTS.find(f => f.id === id);
  if (!def) return null;
  const res = await fetch(def.file);
  if (!res.ok) throw new Error('Could not load ' + def.file);
  const font = opentype.parse(await res.arrayBuffer());
  loaded.set(id, font);
  return font;
}
export const getLoadedFont = (id) => loaded.get(id) || null;

// WOFF2 needs a decompressor (wawoff2, vendored). It is a classic emscripten script that reads
// a global Module object, so it is loaded only when someone drops a .woff2 file.
let woff2Ready = null;
function loadWoff2() {
  if (woff2Ready) return woff2Ready;
  woff2Ready = new Promise((resolve, reject) => {
    window.Module = { onRuntimeInitialized: () => resolve(window.Module) };
    const s = document.createElement('script');
    s.src = 'vendor/woff2-decompress.js';
    s.onerror = () => reject(new Error('WOFF2 decoder did not load'));
    document.head.appendChild(s);
  });
  return woff2Ready;
}

export async function addCustomFont(file) {
  let buf = await file.arrayBuffer();
  const sig = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
  if (sig === 'wOF2') {
    const M = await loadWoff2();
    const out = M.decompress(new Uint8Array(buf));
    if (!out) throw new Error('This WOFF2 file could not be read');
    buf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
  }
  const font = opentype.parse(buf);
  let name = '';
  try { name = font.getEnglishName('fontFamily') || ''; } catch (e) { name = ''; }
  name = String(name || file.name.replace(/\.[^.]+$/, '')).replace(/[^\w .-]/g, '').trim() || 'My font';
  // Regular and Bold files share a family name; give each dropped file its own id so caches never mix them.
  let id = 'custom:' + name.slice(0, 40), n = 2;
  while (loaded.has(id)) id = 'custom:' + name.slice(0, 36) + ' ' + n++;
  loaded.set(id, font);
  if (!customFonts.find(f => f.id === id)) customFonts.push({ id, name });
  return id;
}

export function axesOf(font) {
  const axes = font && font.tables && font.tables.fvar && font.tables.fvar.axes;
  return axes ? axes.map(a => ({ tag: a.tag, min: a.minValue, def: a.defaultValue, max: a.maxValue })) : [];
}

function toGlyphs(font, line) {
  // Full shaping can throw on GSUB lookups opentype.js does not support yet; fall back to one glyph per character.
  try { return font.stringToGlyphs(line, { features: { liga: true, rlig: true } }); }
  catch (e) { return Array.from(line).map(ch => font.charToGlyph(ch)); }
}

// Lay out text and return one entry per glyph: { contours } in points, centred on the text block.
// Each glyph is cleaned with a non-zero union, because variable fonts draw overlapping contours.
export function layoutText(font, s) {
  const size = s.size;
  const axes = axesOf(font);
  if (axes.length && font.variation) {
    const v = {};
    for (const a of axes) v[a.tag] = a.tag === 'wght' ? clamp(s.wght, a.min, a.max) : a.def;
    try { font.variation.set(v); } catch (e) { /* static instance */ }
  }
  const scale = size / font.unitsPerEm;
  const lines = String(s.text || '').split('\n');
  const lh = size * s.lineHeight;
  const track = (s.tracking / 1000) * size;
  const rows = [];
  lines.forEach((line, li) => {
    const glyphs = toGlyphs(font, line);
    let x = 0; const placed = [];
    glyphs.forEach((g, i) => {
      placed.push({ g, x });
      let adv = (g.advanceWidth || 0) * scale;
      if (i < glyphs.length - 1) {
        let k = 0; try { k = font.getKerningValue(g, glyphs[i + 1]) || 0; } catch (e) { k = 0; }
        adv += k * scale + track;
      }
      x += adv;
    });
    rows.push({ placed, width: x, y: li * lh });
  });
  const maxW = Math.max(0, ...rows.map(r => r.width));
  const out = [];
  for (const r of rows) {
    const dx = s.align === 'left' ? 0 : s.align === 'right' ? maxW - r.width : (maxW - r.width) / 2;
    for (const { g, x } of r.placed) {
      let cmds;
      try { cmds = g.getPath(dx + x, r.y, size, {}, font).commands; } catch (e) { cmds = []; }
      const raw = flattenCommands(cmds, 0.04);
      if (!raw.length) continue;
      const contours = normalize(raw, 'nonzero');
      if (contours.length) out.push({ contours });
    }
  }
  const bb = bboxOf(out.flatMap(g => g.contours));
  if (!bb) return { glyphs: [], w: 0, h: 0 };
  const m = translate(-(bb.x0 + bb.w / 2), -(bb.y0 + bb.h / 2));
  for (const g of out) g.contours = g.contours.map(c => transformPts(c, m));
  return { glyphs: out, w: bb.w, h: bb.h };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
