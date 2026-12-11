// GlyphSynth app: state, docks, modifier stack UI, canvas view, export.
import * as opentype from '../vendor/opentype.module.js';
import { GIFEncoder } from '../vendor/gifenc.esm.js';
import { FONTS, customFonts, initOpentype, loadFont, getLoadedFont, addCustomFont, axesOf, layoutText } from './text.js';
import { evaluate, MOD_TYPES, drosteTransform, kaleidoGeometry } from './pipeline.js';
import { drawItems, checker } from './render.js';
import { PAGES, MOD_DEFAULTS, defaultState, sanitize, sanitizeParams, encode, readHash, History, randomPiece, roundInPlace } from './state.js';
import { buildSVG, buildPNG, buildGIF, preflight, MM, rasterSize } from './export.js';

initOpentype(opentype);
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

let state = defaultState();
const history = new History();
let selectedMod = null;
const view = { zoom: 1, px: 0, py: 0, fitted: false };
let interactiveUntil = 0;
let pointerActive = false;

const page = () => PAGES[state.page];

// ---------------- layout cache ----------------
const layouts = new Map();
let lastLayout = { key: 'none', glyphs: [], w: 0, h: 0 };
function currentLayout() {
  const font = getLoadedFont(state.font);
  if (!font) { ensureFont(state.font); return lastLayout; }
  const axes = axesOf(font);
  const wght = axes.some(a => a.tag === 'wght') ? state.wght : 0;
  const key = [state.font, wght, state.size, state.tracking, state.lineHeight, state.align, state.text].join('|');
  let L = layouts.get(key);
  if (!L) {
    L = layoutText(font, state);
    L.key = key;
    layouts.set(key, L);
    if (layouts.size > 30) layouts.delete(layouts.keys().next().value);
  }
  lastLayout = L;
  return L;
}
const fontWaits = new Map();
function ensureFont(id) {
  if (fontWaits.has(id)) return fontWaits.get(id);
  const p = loadFont(id).then(() => { syncWeight(); render(); }).catch(err => toast(String(err.message || err)));
  fontWaits.set(id, p);
  return p;
}

// ---------------- commits, undo, URL ----------------
let hashTimer = 0;
function commit() {
  roundInPlace(state);
  if (history.commit(state)) {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(writeHash, 150);
  }
  updateUndo();
}
function writeHash() {
  const url = location.pathname + location.search + '#s=' + encode(state);
  history_replace(url);
}
function history_replace(url) { try { window.history.replaceState(null, '', url); } catch (e) { /* file:// */ } }
function setState(next, { record = true } = {}) {
  state = sanitize(next);
  fontFallback(true);
  if (selectedMod && !state.stack.find(m => m.id === selectedMod)) selectedMod = null;
  syncUI();
  if (record) commit(); else { writeHash(); updateUndo(); }
  render();
}
function updateUndo() {
  $('#undo').disabled = !history.past.length;
  $('#redo').disabled = !history.future.length;
}
function undo() { const s = history.undo(); if (s) { state = sanitize(s); syncUI(); writeHash(); updateUndo(); render(); } }
function redo() { const s = history.redo(); if (s) { state = sanitize(s); syncUI(); writeHash(); updateUndo(); render(); } }

// A link can name a font this browser does not have (someone's own file, or a typo): use Titan One.
function fontFallback(tell) {
  if (getLoadedFont(state.font) || FONTS.find(f => f.id === state.font)) return;
  if (tell) toast(state.font.startsWith('custom:') ? 'This piece used a font from someone\'s computer. Showing Titan One instead.' : 'Unknown font in this link. Showing Titan One instead.');
  state.font = 'titan';
}

// live edits (slider drags, typing) draw in light mode; commit happens on change/release
let typingTimer = 0;
function live(fn, { commitAfter = 0 } = {}) {
  fn();
  interactiveUntil = performance.now() + 220;
  render();
  setTimeout(render, 240);
  if (commitAfter) { clearTimeout(typingTimer); typingTimer = setTimeout(commit, commitAfter); }
}

// ---------------- left dock ----------------
function buildFontSelect() {
  const sel = $('#font');
  sel.innerHTML = '';
  for (const f of FONTS) { const o = new Option(f.name, f.id); o.title = f.kind; sel.append(o); }
  for (const f of customFonts) sel.append(new Option(`${f.name} (your file)`, f.id));
}
function buildPageSelect() {
  const sel = $('[data-k=page]');
  for (const [k, p] of Object.entries(PAGES)) sel.append(new Option(p.label, k));
}
function fmt(k, v) {
  if (k === 'lineHeight') return Number(v).toFixed(2);
  if (k === 'tracking') return (v > 0 ? '+' : '') + v;
  if (k === 'stroke') return Number(v).toFixed(2).replace(/0$/, '');
  return String(Math.round(v * 100) / 100);
}
function syncUI() {
  $('#name').value = state.name === 'untitled' ? '' : state.name;
  if (document.activeElement !== $('#text')) $('#text').value = state.text;
  buildFontSelect();
  $('#font').value = state.font;
  const fd = FONTS.find(f => f.id === state.font);
  $('#fontKind').textContent = fd ? fd.kind[0].toUpperCase() + fd.kind.slice(1) + '. Or drop a .ttf, .otf, .woff or .woff2 file anywhere.' : 'Your font file. It stays on this computer.';
  for (const el of $$('.dock.left [data-k]')) {
    const k = el.dataset.k;
    if (el.type === 'checkbox') el.checked = !!state[k];
    else el.value = state[k];
    const out = el.parentElement.querySelector('output');
    if (out) out.textContent = fmt(k, state[k]) + (out.dataset.unit || '');
  }
  for (const seg of $$('.dock.left [data-seg]')) {
    for (const b of $$('button', seg)) b.setAttribute('aria-pressed', String(b.dataset.v === state[seg.dataset.seg]));
  }
  for (const b of $$('[data-preview]')) b.setAttribute('aria-checked', String(b.dataset.preview === state.preview));
  $('#seed').value = state.seed;
  syncWeight();
  syncStrokeHint();
  buildStack();
}
function syncWeight() {
  const font = getLoadedFont(state.font);
  const ax = font ? axesOf(font).find(a => a.tag === 'wght') : null;
  const row = $('#wghtRow');
  row.hidden = !ax;
  if (ax) {
    const inp = $('input', row);
    inp.min = ax.min; inp.max = ax.max; inp.value = Math.min(ax.max, Math.max(ax.min, state.wght));
    $('output', row).textContent = inp.value;
  }
}
function syncStrokeHint() {
  const mm = state.stroke / MM;
  $('#strokeLabel').textContent = state.style === 'outline' ? 'Line width' : 'Channel width';
  $('#strokeHint').textContent = `${mm.toFixed(2)} mm` + (state.style === 'outline' ? ' on paper.' : ' (the gap each ring cuts into a solid letter).') +
    (state.style === 'outline' && mm < 1.5 ? ' For vinyl cutting use 1.5 mm (4.25 pt) or more.' : '');
}

function bindLeftDock() {
  $('#text').addEventListener('input', e => live(() => { state.text = e.target.value; }, { commitAfter: 600 }));
  $('#text').addEventListener('change', commit);
  $('#name').addEventListener('change', e => { state.name = e.target.value.trim().slice(0, 60) || 'untitled'; commit(); });
  $('#font').addEventListener('change', async e => {
    state.font = e.target.value;
    await ensureFont(state.font);
    syncWeight(); commit(); render();
  });
  for (const el of $$('.dock.left [data-k]')) {
    const k = el.dataset.k;
    const read = () => (el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value);
    el.addEventListener('input', () => live(() => {
      state[k] = read();
      const out = el.parentElement.querySelector('output');
      if (out) out.textContent = fmt(k, state[k]) + (out.dataset.unit || '');
      if (k === 'stroke') syncStrokeHint();
    }));
    el.addEventListener('change', () => { state[k] = read(); if (k === 'page') fitView(); commit(); render(); });
  }
  for (const seg of $$('.dock.left [data-seg]')) {
    seg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      state[seg.dataset.seg] = b.dataset.v;
      for (const x of $$('button', seg)) x.setAttribute('aria-pressed', String(x === b));
      syncStrokeHint(); commit(); render();
    });
  }
  $('#fitBtn').addEventListener('click', () => { fitTextToPage(); syncUI(); commit(); render(); });
}
function fitTextToPage() {
  const L = currentLayout();
  if (!L.w) return;
  const hasK = state.stack.some(m => m.on && m.type === 'kaleido');
  const target = page().w * (hasK ? 0.42 : 0.8);
  const ratio = target / L.w;
  state.size = Math.max(12, Math.min(400, Math.round(state.size * ratio)));
}

// ---------------- modifier stack (right dock) ----------------
const PARAMS = {
  offset: [
    { k: 'dir', label: 'Rings go', type: 'seg', opts: [['inside', 'Inside'], ['outside', 'Outside'], ['both', 'Both']] },
    { k: 'count', label: 'Rings', type: 'range', min: 1, max: 12, step: 1 },
    { k: 'step', label: 'Gap', type: 'range', min: 1, max: 40, step: 0.5, unit: ' pt' },
  ],
  droste: [
    { k: 'mode', label: 'Path', type: 'seg', opts: [['linear', 'Linear'], ['spiral', 'Spiral']] },
    { k: 'iter', label: 'Copies', type: 'range', min: 1, max: 40, step: 1 },
    { k: 'decay', label: 'Scale each', type: 'range', min: 0.3, max: 0.97, step: 0.01, f: v => '×' + v.toFixed(2) },
    { k: 'dx', label: 'Step across', type: 'range', min: -0.5, max: 0.5, step: 0.005, show: p => p.mode === 'linear', f: v => Math.round(v * 100) + '%' },
    { k: 'dy', label: 'Step down', type: 'range', min: -0.5, max: 0.5, step: 0.005, show: p => p.mode === 'linear', f: v => Math.round(v * 100) + '%' },
    { k: 'rot', label: 'Turn each', type: 'range', min: -60, max: 60, step: 0.5, unit: '°' },
    { k: 'jitter', label: 'Wobble', type: 'range', min: 0, max: 20, step: 0.5, unit: '°' },
  ],
  kaleido: [
    { k: 'n', label: 'Mirrors', type: 'range', min: 2, max: 24, step: 1 },
    { k: 'fit', label: 'Wedge fills the circle', type: 'check' },
    { k: 'wedge', label: 'Wedge', type: 'range', min: 15, max: 180, step: 1, unit: '°', show: p => !p.fit },
    { k: 'rot', label: 'Slice angle', type: 'range', min: -180, max: 180, step: 1, unit: '°' },
    { k: 'mirror', label: 'Flip every other copy', type: 'check' },
  ],
};
const HANDLE_NOTE = {
  droste: 'Drag the blue ring on the page to move the zoom centre; drag the arrow tip to set the step.',
  kaleido: 'Drag the clay ring on the page to move the mirror centre.',
  offset: '',
};

function buildStack() {
  const ol = $('#stack');
  ol.innerHTML = '';
  if (!state.stack.length) {
    const li = document.createElement('li');
    li.className = 'empty'; li.textContent = 'No modifiers yet. Add one to start shaping the word.';
    ol.append(li);
    return;
  }
  state.stack.forEach((mod, idx) => ol.append(card(mod, idx)));
}
function card(mod, idx) {
  const li = document.createElement('li');
  li.className = 'card' + (mod.on ? '' : ' off') + (selectedMod === mod.id ? ' sel' : '');
  li.dataset.type = mod.type; li.dataset.id = mod.id;
  li.draggable = true;
  const head = document.createElement('header');
  head.innerHTML = `<span class="mname">${MOD_TYPES[mod.type].label}</span>
    <button data-act="up" title="Move up" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>&#8593;</button>
    <button data-act="down" title="Move down" aria-label="Move down" ${idx === state.stack.length - 1 ? 'disabled' : ''}>&#8595;</button>
    <button data-act="dup" title="Duplicate" aria-label="Duplicate">&#10697;</button>
    <button data-act="on" aria-pressed="${mod.on}" title="${mod.on ? 'Bypass (turn off)' : 'Turn back on'}">${mod.on ? 'On' : 'Off'}</button>
    <button data-act="del" title="Delete" aria-label="Delete">&#10005;</button>`;
  li.append(head);
  const body = document.createElement('div'); body.className = 'body';
  for (const P of PARAMS[mod.type]) {
    if (P.show && !P.show(mod.p)) continue;
    body.append(paramControl(mod, P));
  }
  if (HANDLE_NOTE[mod.type]) {
    const n = document.createElement('p'); n.className = 'hint'; n.textContent = HANDLE_NOTE[mod.type];
    body.append(n);
    const c = document.createElement('button'); c.className = 'small'; c.textContent = 'Centre on page';
    c.addEventListener('click', () => { mod.p.cx = 0.5; mod.p.cy = 0.5; commit(); render(); });
    body.append(c);
  }
  li.append(body);

  li.addEventListener('pointerdown', () => { if (selectedMod !== mod.id) { selectedMod = mod.id; for (const c of $$('.card')) c.classList.toggle('sel', c.dataset.id === mod.id); render(); } });
  head.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const i = state.stack.indexOf(mod);
    const act = b.dataset.act;
    if (act === 'up' && i > 0) state.stack.splice(i - 1, 0, state.stack.splice(i, 1)[0]);
    if (act === 'down' && i < state.stack.length - 1) state.stack.splice(i + 1, 0, state.stack.splice(i, 1)[0]);
    if (act === 'on') mod.on = !mod.on;
    if (act === 'del') { state.stack.splice(i, 1); if (selectedMod === mod.id) selectedMod = null; }
    if (act === 'dup') { const copy = JSON.parse(JSON.stringify(mod)); copy.id = newModId(); state.stack.splice(i + 1, 0, copy); }
    buildStack(); commit(); render();
  });
  // drag to reorder
  li.addEventListener('dragstart', e => { if (e.target.closest('.body')) { e.preventDefault(); return; } e.dataTransfer.setData('text/x-mod', mod.id); e.dataTransfer.effectAllowed = 'move'; });
  li.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-mod')) { e.preventDefault(); li.classList.add('dragover'); } });
  li.addEventListener('dragleave', () => li.classList.remove('dragover'));
  li.addEventListener('drop', e => {
    const id = e.dataTransfer.getData('text/x-mod'); li.classList.remove('dragover');
    if (!id || id === mod.id) return;
    e.preventDefault(); e.stopPropagation();
    const from = state.stack.findIndex(m => m.id === id);
    const [m] = state.stack.splice(from, 1);
    state.stack.splice(state.stack.indexOf(mod) + (from <= state.stack.indexOf(mod) ? 1 : 0), 0, m);
    buildStack(); commit(); render();
  });
  return li;
}
function paramControl(mod, P) {
  const wrap = document.createElement(P.type === 'check' ? 'label' : P.type === 'seg' ? 'div' : 'label');
  if (P.type === 'check') {
    wrap.className = 'check';
    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!mod.p[P.k];
    inp.addEventListener('change', () => { mod.p[P.k] = inp.checked; if (P.k === 'mirror' && inp.checked && mod.p.n % 2) mod.p.n += 1; buildStack(); commit(); render(); });
    wrap.append(inp, document.createTextNode(' ' + P.label));
    return wrap;
  }
  wrap.className = 'row' + (P.type === 'range' ? ' slider' : '');
  const lab = document.createElement('span'); lab.textContent = P.label; wrap.append(lab);
  if (P.type === 'seg') {
    const seg = document.createElement('div'); seg.className = 'seg small';
    for (const [v, t] of P.opts) {
      const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', String(mod.p[P.k] === v));
      b.addEventListener('click', () => {
        mod.p[P.k] = v;
        if (mod.type === 'droste' && P.k === 'mode' && v === 'spiral') { mod.p.cx = 0.5; mod.p.cy = 0.5; if (!mod.p.rot) mod.p.rot = 12; mod.p.decay = Math.max(mod.p.decay, 0.82); mod.p.iter = Math.max(mod.p.iter, 18); }
        buildStack(); commit(); render();
      });
      seg.append(b);
    }
    wrap.append(seg);
    return wrap;
  }
  const inp = document.createElement('input'); inp.type = 'range';
  inp.min = P.min; inp.max = P.max; inp.step = P.k === 'n' && mod.p.mirror ? 2 : P.step; inp.value = mod.p[P.k];
  inp.setAttribute('aria-label', P.label);
  const out = document.createElement('output');
  const show = v => (P.f ? P.f(v) : (Math.round(v * 100) / 100) + (P.unit || ''));
  out.textContent = show(mod.p[P.k]);
  inp.addEventListener('input', () => live(() => { mod.p[P.k] = Number(inp.value); out.textContent = show(mod.p[P.k]); }));
  inp.addEventListener('change', () => { mod.p[P.k] = Number(inp.value); commit(); render(); });
  wrap.append(inp, out);
  return wrap;
}
function newModId() {
  let n = 1; while (state.stack.some(m => m.id === 'm' + n)) n++;
  return 'm' + n;
}
function addModifier(type) {
  const p = { ...MOD_DEFAULTS[type] };
  if (type === 'droste') { p.cx = state.tx; p.cy = state.ty; }
  const mod = { id: newModId(), type, on: true, p: sanitizeParams(type, p) };
  state.stack.push(mod);
  selectedMod = mod.id;
  buildStack(); commit(); render();
  toast(MOD_TYPES[type].label + ' added at the bottom of the stack.');
}

// ---------------- canvas view ----------------
const cv = $('#view');
const ctx = cv.getContext('2d');
let dpr = 1;
function resize() {
  const r = cv.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.max(1, Math.round(r.width * dpr));
  cv.height = Math.max(1, Math.round(r.height * dpr));
  if (!view.fitted) fitView(); else render();
}
function fitView() {
  const r = cv.getBoundingClientRect();
  const p = page();
  const m = 36;
  view.zoom = Math.max(0.05, Math.min((r.width - 2 * m) / p.w, (r.height - 2 * m) / p.h));
  view.px = (r.width - p.w * view.zoom) / 2;
  view.py = (r.height - p.h * view.zoom) / 2;
  view.fitted = true;
  render();
}
function zoomAt(f, sx, sy) {
  const z = Math.max(0.05, Math.min(40, view.zoom * f));
  const k = z / view.zoom;
  view.px = sx - (sx - view.px) * k; view.py = sy - (sy - view.py) * k;
  view.zoom = z; render();
}
const toWorld = (sx, sy) => [(sx - view.px) / view.zoom, (sy - view.py) / view.zoom];
const toScreen = (x, y) => [x * view.zoom + view.px, y * view.zoom + view.py];

let rafPending = false;
function render() { if (!rafPending) { rafPending = true; requestAnimationFrame(frame); } }
let lastEval = null;
function frame() {
  rafPending = false;
  const interactive = pointerActive || performance.now() < interactiveUntil;
  const p = page();
  const L = currentLayout();
  const t0 = performance.now();
  const { items, notes } = evaluate(state, L, { page: p, interactive, clipGrow: 0.25 });
  lastEval = { items, notes };
  const W = cv.width, H = cv.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#e4dfd4'; ctx.fillRect(0, 0, W, H);
  const z = view.zoom * dpr;
  const ox = view.px * dpr, oy = view.py * dpr;
  // page: soft shadow, then paper white or checkerboard
  ctx.fillStyle = 'rgba(60,50,30,.10)'; ctx.fillRect(ox + 3, oy + 4, p.w * z, p.h * z);
  if (state.preview === 'paper') { ctx.fillStyle = '#ffffff'; ctx.fillRect(ox, oy, p.w * z, p.h * z); }
  else checker(ctx, ox, oy, p.w * z, p.h * z, 10 * dpr);
  // ink (artwork outside the page edge still shows, faintly clipped look comes from the page)
  const base = [z, 0, 0, z, ox, oy];
  ctx.save();
  ctx.beginPath(); ctx.rect(ox, oy, p.w * z, p.h * z); ctx.clip();
  ctx.setTransform(...base);
  drawItems(ctx, items, state, base, interactive ? 0.9 : 0.35);
  ctx.restore();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.strokeStyle = '#c9c0ae'; ctx.lineWidth = 1; ctx.strokeRect(ox - 0.5, oy - 0.5, p.w * z + 1, p.h * z + 1);
  drawHandles();
  const ms = performance.now() - t0;
  status(items.length, notes, ms, interactive);
}

// handles live in screen space
function handles() {
  const p = page(); const out = [];
  out.push({ kind: 'text', x: state.tx * p.w, y: state.ty * p.h, color: '#2d3640' });
  state.stack.forEach((mod, i) => {
    if (!mod.on) return;
    const sel = selectedMod === mod.id;
    if (mod.type === 'droste') {
      const cx = mod.p.cx * p.w, cy = mod.p.cy * p.h;
      out.push({ kind: 'droste-c', mod, i, x: cx, y: cy, color: '#3d6e8c', sel });
      if (mod.p.mode === 'linear' && sel) out.push({ kind: 'droste-v', mod, i, x: cx + mod.p.dx * p.w, y: cy + mod.p.dy * p.h, ax: cx, ay: cy, color: '#3d6e8c', sel });
    }
    if (mod.type === 'kaleido') {
      const g = kaleidoGeometry(mod.p, p);
      out.push({ kind: 'kaleido-c', mod, i, x: g.cx, y: g.cy, color: '#b0603f', sel, g });
    }
  });
  return out;
}
function drawHandles() {
  ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const h of handles()) {
    const [sx, sy] = toScreen(h.x, h.y);
    ctx.strokeStyle = h.color; ctx.fillStyle = h.color; ctx.lineWidth = 1.5;
    if (h.kind === 'text') {
      ctx.globalAlpha = 0.55; ctx.strokeRect(sx - 5, sy - 5, 10, 10);
      ctx.beginPath(); ctx.moveTo(sx - 9, sy); ctx.lineTo(sx + 9, sy); ctx.moveTo(sx, sy - 9); ctx.lineTo(sx, sy + 9); ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    if (h.kind === 'kaleido-c' && h.sel) {
      const g = h.g; const r = 2000;
      ctx.setLineDash([5, 5]); ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(g.a0) * r, sy + Math.sin(g.a0) * r);
      ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(g.a0 + g.al) * r, sy + Math.sin(g.a0 + g.al) * r); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    if (h.kind === 'droste-v') {
      const [ax, ay] = toScreen(h.ax, h.ay);
      ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(sx, sy); ctx.stroke();
      const a = Math.atan2(sy - ay, sx - ax);
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 10 * Math.cos(a - 0.4), sy - 10 * Math.sin(a - 0.4));
      ctx.lineTo(sx - 10 * Math.cos(a + 0.4), sy - 10 * Math.sin(a + 0.4)); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.fillStyle = '#fff'; ctx.globalAlpha = h.sel ? 1 : 0.8;
    ctx.beginPath(); ctx.arc(sx, sy, h.sel ? 9 : 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = h.color; ctx.font = '600 10px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(h.i + 1), sx, sy + 0.5);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
function hitHandle(sx, sy) {
  const hs = handles().filter(h => h.kind !== 'text');
  hs.sort((a, b) => (b.sel ? 1 : 0) - (a.sel ? 1 : 0));
  for (const h of hs) { const [x, y] = toScreen(h.x, h.y); if (Math.hypot(x - sx, y - sy) < 13) return h; }
  return null;
}

function status(n, notes, ms, interactive) {
  const parts = [`${n} piece${n === 1 ? '' : 's'}`];
  if (notes.skipped) parts.push(`${notes.skipped} tiny copies left out`);
  if (notes.capped) parts.push('fewer Droste copies while dragging');
  if (!getLoadedFont(state.font)) parts.push('loading font...');
  parts.push(`${Math.round(ms)} ms`);
  $('#status').textContent = parts.join(' · ');
}

// pointer: drag handles, drag the word, pan with space, middle button or two-finger scroll
let drag = null; let spaceDown = false;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
  const h = hitHandle(sx, sy);
  if (e.button === 1 || spaceDown || e.altKey) drag = { kind: 'pan', sx, sy, px: view.px, py: view.py };
  else if (h) {
    drag = { kind: h.kind, mod: h.mod, sx, sy };
    if (h.mod) { selectedMod = h.mod.id; for (const c of $$('.card')) c.classList.toggle('sel', c.dataset.id === h.mod.id); }
  } else drag = { kind: 'move', sx, sy, tx: state.tx, ty: state.ty };
  pointerActive = drag.kind !== 'pan';
  cv.classList.add('dragging');
  render();
});
cv.addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
  if (!drag) { cv.classList.toggle('onhandle', !!hitHandle(sx, sy)); return; }
  const p = page();
  if (drag.kind === 'pan') { view.px = drag.px + sx - drag.sx; view.py = drag.py + sy - drag.sy; render(); return; }
  const [wx, wy] = toWorld(sx, sy);
  if (drag.kind === 'move') {
    state.tx = drag.tx + (sx - drag.sx) / view.zoom / p.w;
    state.ty = drag.ty + (sy - drag.sy) / view.zoom / p.h;
  } else if (drag.kind === 'droste-c' || drag.kind === 'kaleido-c') {
    drag.mod.p.cx = wx / p.w; drag.mod.p.cy = wy / p.h;
  } else if (drag.kind === 'droste-v') {
    drag.mod.p.dx = clamp(wx / p.w - drag.mod.p.cx, -0.5, 0.5); drag.mod.p.dy = clamp(wy / p.h - drag.mod.p.cy, -0.5, 0.5);
  }
  render();
});
const endDrag = () => {
  if (!drag) return;
  const was = drag.kind; drag = null; pointerActive = false;
  cv.classList.remove('dragging');
  if (was !== 'pan') { state = sanitize(state); syncDrosteSliders(); commit(); }
  render();
};
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('dblclick', fitView);
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), sx, sy);
  else { view.px -= e.deltaX; view.py -= e.deltaY; render(); }
}, { passive: false });
function syncDrosteSliders() { buildStack(); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------- keyboard ----------------
window.addEventListener('keydown', e => {
  const ae = document.activeElement;
  const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.type !== 'range' && ae.type !== 'checkbox';
  const onCanvas = ae === document.body || ae === cv || !ae;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !inField) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !inField) { e.preventDefault(); redo(); }
  else if (e.code === 'Space' && onCanvas) { spaceDown = true; e.preventDefault(); } // buttons keep Space
  else if (e.key === 'Escape') { $('#addMenu').hidden = true; $('#addBtn').setAttribute('aria-expanded', 'false'); }
});
window.addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });

// ---------------- top + bottom bars ----------------
function bindBars() {
  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);
  for (const b of $$('[data-preview]')) b.addEventListener('click', () => { state.preview = b.dataset.preview; syncUI(); commit(); render(); });
  $('#copyLink').addEventListener('click', async () => {
    writeHash();
    try { await navigator.clipboard.writeText(location.href); toast('Link copied. It rebuilds this exact piece.'); }
    catch (e) { prompt('Copy this link:', location.href); }
  });
  $('#helpBtn').addEventListener('click', () => { const h = $('#help'); h.hidden = !h.hidden; $('#helpBtn').setAttribute('aria-expanded', String(!h.hidden)); });
  $('#zoomIn').addEventListener('click', () => { const r = cv.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); });
  $('#zoomOut').addEventListener('click', () => { const r = cv.getBoundingClientRect(); zoomAt(0.8, r.width / 2, r.height / 2); });
  $('#zoomFit').addEventListener('click', fitView);
  $('#addBtn').addEventListener('click', () => {
    const m = $('#addMenu'); m.hidden = !m.hidden; $('#addBtn').setAttribute('aria-expanded', String(!m.hidden));
    if (!m.hidden) $('button', m).focus();
  });
  for (const b of $$('[data-add]')) b.addEventListener('click', () => { $('#addMenu').hidden = true; $('#addBtn').setAttribute('aria-expanded', 'false'); addModifier(b.dataset.add); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.addwrap')) { $('#addMenu').hidden = true; $('#addBtn').setAttribute('aria-expanded', 'false'); } });
  $('#seed').addEventListener('change', e => { const v = Math.floor(Number(e.target.value)); if (Number.isFinite(v) && v >= 0) roll(v); });
  $('#dice').addEventListener('click', () => roll(Math.floor(Math.random() * 2147483647)));
  $('#exportBtn').addEventListener('click', openExport);
}
async function roll(seed) {
  const next = randomPiece(state, seed >>> 0, FONTS.map(f => f.id));
  state = sanitize(next);
  await ensureFont(state.font);
  fitTextToPage();
  selectedMod = null;
  syncUI(); commit(); render();
}

// ---------------- export ----------------
let fmtChoice = 'png';
const FMT_NOTE = {
  png: 'For printing and drawing apps. Black lines, see-through background (alpha 0), DPI saved in the file.',
  svg: 'For Cricut Design Space, Silhouette and laser cutters. Closed filled shapes only, no hairline strokes, sized in inches.',
  gif: 'For Cricut upload. Two colours: black ink and one transparent colour, so the background drops out cleanly.',
};
function openExport() {
  setFmt(fmtChoice);
  $('#expResult').textContent = '';
  $('#exportDlg').showModal();
}
function setFmt(f) {
  fmtChoice = f;
  for (const b of $$('[data-fmt] button')) b.setAttribute('aria-pressed', String(b.dataset.fmt === f));
  $('#fmtNote').textContent = FMT_NOTE[f];
  $('#dpiRow').hidden = f === 'svg';
  $('#crispRow').hidden = f !== 'png';
  $('#weldRow').hidden = f !== 'svg';
  $('#speckRow').hidden = f !== 'svg';
  const pf = $('#preflight'); pf.innerHTML = '';
  const notes = f === 'png' ? [] : preflight(state);
  if (f !== 'svg') {
    const rs = rasterSize(page(), Number($('#dpi').value));
    notes.unshift(`${rs.w} x ${rs.h} px at ${Math.round(rs.dpi)} DPI.`);
  }
  for (const n of notes) { const li = document.createElement('li'); li.textContent = n; pf.append(li); }
}
function fullItems() {
  return evaluate(state, currentLayout(), { page: page(), interactive: false, clipGrow: 0.05 }).items;
}
const slug = () => (state.name !== 'untitled' ? state.name : state.text.split('\n')[0] || 'glyphsynth').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'glyphsynth';
function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function makeExport(f) {
  const items = fullItems(); const p = page(); const dpi = Number($('#dpi').value);
  if (f === 'svg') {
    const { svg, report } = buildSVG(items, state, p, { weld: $('#expWeld').checked, minMM: $('#speck').checked ? Number($('#speckMM').value) : 0 });
    return { bytes: new TextEncoder().encode(svg), name: `${slug()}.svg`, type: 'image/svg+xml',
      msg: `${report.paths} filled shape${report.paths === 1 ? '' : 's'}` + (report.specks || report.pinholes ? `; removed ${report.specks} speck${report.specks === 1 ? '' : 's'} and ${report.pinholes} pinhole${report.pinholes === 1 ? '' : 's'}` : '') + '.' +
        (report.thin > 0.1 ? ` Vinyl check: ${Math.round(report.thin * 100)}% of the ink is thinner than 1.5 mm and may tear when weeding. For iron-on, try Solid, a line width of 4.5 pt or more, and a ring gap at least 3 times the line width. Fine as is for printing or a laser.` : report.thin !== undefined ? ' Vinyl check: line widths look weedable.' : '') };
  }
  if (f === 'png') {
    const r = await buildPNG(items, state, p, dpi, $('#crisp').checked);
    return { bytes: r.bytes, name: `${slug()}-${Math.round(r.dpi)}dpi.png`, type: 'image/png', msg: `${r.w} x ${r.h} px.` };
  }
  const r = buildGIF(GIFEncoder, items, state, p, dpi);
  return { bytes: r.bytes, name: `${slug()}-${dpi}dpi.gif`, type: 'image/gif', msg: `${r.w} x ${r.h} px, black on transparent.` };
}
function bindExport() {
  for (const b of $$('[data-fmt] button')) b.addEventListener('click', () => setFmt(b.dataset.fmt));
  $('#dpi').addEventListener('change', () => setFmt(fmtChoice));
  $('#doExport').addEventListener('click', async () => {
    const btn = $('#doExport'); btn.disabled = true;
    $('#expResult').textContent = 'Building...';
    await new Promise(r => setTimeout(r, 30));
    try {
      const out = await makeExport(fmtChoice);
      download(out.bytes, out.name, out.type);
      $('#expResult').textContent = `Saved ${out.name}: ${out.msg}`;
    } catch (err) {
      console.error(err);
      $('#expResult').textContent = 'Export failed: ' + (err.message || err);
    }
    btn.disabled = false;
  });
}

// ---------------- font drop ----------------
function bindDrop() {
  let depth = 0;
  const isFile = e => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
  window.addEventListener('dragenter', e => { if (isFile(e)) { depth++; $('#drop').hidden = false; } });
  window.addEventListener('dragleave', e => { if (isFile(e) && --depth <= 0) { depth = 0; $('#drop').hidden = true; } });
  window.addEventListener('dragover', e => { if (isFile(e)) e.preventDefault(); });
  window.addEventListener('drop', async e => {
    if (!isFile(e)) return;
    e.preventDefault(); depth = 0; $('#drop').hidden = true;
    const file = Array.from(e.dataTransfer.files).find(f => /\.(ttf|otf|woff2?)$/i.test(f.name));
    if (!file) { toast('That is not a font file. Use .ttf, .otf, .woff or .woff2.'); return; }
    try {
      const id = await addCustomFont(file);
      state.font = id; syncUI(); commit(); render();
      toast(`Using ${file.name}. It stays on this computer; links made now show Titan One to others.`);
    } catch (err) { toast('Could not read that font: ' + (err.message || err)); }
  });
}

let toastTimer = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}

// ---------------- start ----------------
async function start() {
  buildPageSelect();
  bindLeftDock(); bindBars(); bindExport(); bindDrop();
  const fromUrl = readHash();
  if (fromUrl) state = fromUrl;
  fontFallback(!!fromUrl);
  history.reset(state);
  syncUI(); updateUndo();
  new ResizeObserver(resize).observe(cv);
  await ensureFont(state.font);
  render();
  window.addEventListener('hashchange', () => {
    const s = readHash();
    if (s && JSON.stringify(s) !== JSON.stringify(state)) { state = s; fontFallback(true); ensureFont(state.font); syncUI(); commit(); render(); }
  });
  // Preload the other bundled fonts quietly so switching is instant.
  setTimeout(() => FONTS.forEach(f => loadFont(f.id).catch(() => {})), 800);
}
start();

// test hook for headless checks
window.__gs = {
  get state() { return state; },
  setState: (s) => setState(s),
  ready: () => !!getLoadedFont(state.font),
  evaluate: () => { const r = evaluate(state, currentLayout(), { page: page(), interactive: false, clipGrow: 0.05 }); return { items: r.items.length, notes: r.notes }; },
  exportBytes: async (f, dpi = 300, opt = {}) => {
    if (opt.crisp !== undefined) $('#crisp').checked = opt.crisp;
    $('#dpi').value = String(dpi);
    const out = await makeExport(f);
    let bin = ''; const b = out.bytes; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return { name: out.name, msg: out.msg, b64: btoa(bin) };
  },
  benchFrame: (interactive = false) => { const t = performance.now(); pointerActive = interactive; frame(); ctx.getImageData(0, 0, 1, 1); pointerActive = false; return performance.now() - t; },
  roll, undo, redo, addModifier, fitView,
  history: () => ({ past: history.past.length, future: history.future.length }),
};
