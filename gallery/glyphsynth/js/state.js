// State: one plain object that fully describes a piece. It lives in the URL hash (#s=...),
// so a link reproduces the piece, and it is what undo/redo snapshots.

export const PAGES = {
  letter: { label: 'Letter 8.5 x 11 in', w: 612, h: 792 },
  'letter-wide': { label: 'Letter wide 11 x 8.5 in', w: 792, h: 612 },
  square: { label: 'Square 10 x 10 in (shirt)', w: 720, h: 720 },
  a4: { label: 'A4 210 x 297 mm', w: 595.28, h: 841.89 },
};

export const MOD_DEFAULTS = {
  offset: { count: 3, step: 7, dir: 'inside' },
  droste: { mode: 'linear', iter: 10, decay: 0.78, dx: 0.1, dy: 0.06, rot: 0, cx: 0.5, cy: 0.4, jitter: 0 },
  kaleido: { n: 8, fit: true, wedge: 45, rot: -90, cx: 0.5, cy: 0.5, mirror: true },
};

export function defaultState() {
  return {
    v: 1,
    name: 'untitled',
    text: 'GLYPH',
    font: 'titan', wght: 700,
    size: 140, tracking: 0, lineHeight: 1.05, align: 'center',
    weld: true,
    style: 'outline', stroke: 2, join: 'round', cap: 'round', ink: '#000000',
    page: 'letter', tx: 0.5, ty: 0.45,
    preview: 'paper',
    seed: 1234,
    stack: [{ id: 'm1', type: 'offset', on: true, p: { ...MOD_DEFAULTS.offset } }],
  };
}

// ---------- seeded randomness ----------
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------- validation: anything from a URL is untrusted ----------
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const pick = (v, opts, d) => (opts.includes(v) ? v : d);

export function sanitize(raw) {
  const d = defaultState();
  if (!raw || typeof raw !== 'object') return d;
  const s = {
    v: 1,
    name: String(raw.name ?? d.name).slice(0, 60),
    text: String(raw.text ?? d.text).slice(0, 200),
    font: typeof raw.font === 'string' ? raw.font.slice(0, 60) : d.font,
    wght: num(raw.wght, d.wght, 1, 1000),
    size: num(raw.size, d.size, 8, 600),
    tracking: num(raw.tracking, d.tracking, -400, 800),
    lineHeight: num(raw.lineHeight, d.lineHeight, 0.5, 3),
    align: pick(raw.align, ['left', 'center', 'right'], d.align),
    weld: raw.weld === undefined ? d.weld : !!raw.weld,
    style: pick(raw.style, ['outline', 'solid'], d.style),
    stroke: num(raw.stroke, d.stroke, 0.25, 20),
    join: pick(raw.join, ['round', 'miter', 'bevel'], d.join),
    cap: pick(raw.cap, ['round', 'butt', 'square'], d.cap),
    ink: /^#[0-9a-fA-F]{6}$/.test(raw.ink) ? raw.ink : d.ink,
    page: pick(raw.page, Object.keys(PAGES), d.page),
    tx: num(raw.tx, d.tx, -1, 2), ty: num(raw.ty, d.ty, -1, 2),
    preview: pick(raw.preview, ['paper', 'transparent'], d.preview),
    seed: Math.floor(num(raw.seed, d.seed, 0, 2 ** 31 - 1)),
    stack: [],
  };
  const stack = Array.isArray(raw.stack) ? raw.stack.slice(0, 12) : d.stack;
  stack.forEach((m, i) => {
    if (!m || !Object.hasOwn(MOD_DEFAULTS, m.type)) return; // own keys only: 'constructor' etc. must not pass
    s.stack.push({ id: typeof m.id === 'string' ? m.id.slice(0, 12) : 'm' + (i + 1), type: m.type, on: m.on !== false, p: sanitizeParams(m.type, m.p || {}) });
  });
  return s;
}

export function sanitizeParams(type, p) {
  const d = MOD_DEFAULTS[type];
  if (type === 'offset') return {
    count: Math.round(num(p.count, d.count, 1, 12)), step: num(p.step, d.step, 1, 60), dir: pick(p.dir, ['inside', 'outside', 'both'], d.dir),
  };
  if (type === 'droste') return {
    mode: pick(p.mode, ['linear', 'spiral'], d.mode), iter: Math.round(num(p.iter, d.iter, 1, 40)), decay: num(p.decay, d.decay, 0.3, 0.97),
    dx: num(p.dx, d.dx, -0.6, 0.6), dy: num(p.dy, d.dy, -0.6, 0.6), rot: num(p.rot, d.rot, -180, 180),
    cx: num(p.cx, d.cx, -1, 2), cy: num(p.cy, d.cy, -1, 2), jitter: num(p.jitter, d.jitter, 0, 45),
  };
  const mirror = p.mirror === undefined ? d.mirror : !!p.mirror;
  let n = Math.round(num(p.n, d.n, 2, 24));
  if (mirror && n % 2) n += 1; // flipped copies only close up into a ring with an even count
  return {
    n, fit: p.fit === undefined ? d.fit : !!p.fit, wedge: num(p.wedge, d.wedge, 15, 180),
    rot: num(p.rot, d.rot, -180, 180), cx: num(p.cx, d.cx, -1, 2), cy: num(p.cy, d.cy, -1, 2), mirror,
  };
}

// ---------- URL hash ----------
// Numbers are kept to 4 decimals in the live state too, so a link rebuilds the exact piece.
export function roundInPlace(o) {
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (typeof v === 'number' && !Number.isInteger(v)) o[k] = Math.round(v * 10000) / 10000;
    else if (v && typeof v === 'object') roundInPlace(v);
  }
  return o;
}
function round(o) {
  return JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 10000) / 10000 : v)));
}
export function encode(state) {
  const json = JSON.stringify(round(state));
  const bytes = new TextEncoder().encode(json);
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decode(str) {
  try {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return sanitize(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (e) { return null; }
}
export function readHash() {
  const m = /[#&]s=([A-Za-z0-9_-]+)/.exec(location.hash);
  return m ? decode(m[1]) : null;
}

// ---------- undo / redo ----------
export class History {
  constructor(limit = 120) { this.past = []; this.future = []; this.limit = limit; this.cur = null; }
  reset(state) { this.past = []; this.future = []; this.cur = JSON.stringify(state); }
  commit(state) {
    const s = JSON.stringify(state);
    if (s === this.cur) return false;
    if (this.cur !== null) this.past.push(this.cur);
    if (this.past.length > this.limit) this.past.shift();
    this.cur = s; this.future = [];
    return true;
  }
  undo() { if (!this.past.length) return null; this.future.push(this.cur); this.cur = this.past.pop(); return JSON.parse(this.cur); }
  redo() { if (!this.future.length) return null; this.past.push(this.cur); this.cur = this.future.pop(); return JSON.parse(this.cur); }
}

// ---------- the dice: a coherent, printable random piece from a seed ----------
// Keeps line weights and ring gaps in a range that prints and cuts. Text and page stay.
export function randomPiece(base, seed, fontIds) {
  const r = mulberry32(seed);
  const between = (a, b) => a + (b - a) * r();
  const chance = (p) => r() < p;
  const one = (arr) => arr[Math.floor(r() * arr.length)];
  const s = JSON.parse(JSON.stringify(base));
  s.seed = seed;
  s.font = one(fontIds);
  s.wght = Math.round(between(500, 900) / 50) * 50;
  s.style = chance(0.7) ? 'outline' : 'solid';
  s.stroke = Math.round(between(1, s.style === 'outline' ? 3.5 : 2.5) * 4) / 4;
  s.join = chance(0.7) ? 'round' : 'miter';
  s.tracking = Math.round(between(-90, 80));
  s.weld = true;
  s.tx = 0.5; s.ty = Math.round(between(0.32, 0.55) * 100) / 100;
  const stack = []; let id = 1;
  if (chance(0.75)) stack.push({ id: 'm' + id++, type: 'offset', on: true, p: { count: Math.round(between(1, 4)), step: Math.round(Math.max(s.stroke * 2.6, between(4, 10)) * 2) / 2, dir: one(['inside', 'inside', 'outside', 'both']) } });
  const tail = [];
  if (chance(0.55)) {
    const spiral = chance(0.5);
    if (spiral) s.ty = Math.round(between(0.2, 0.3) * 100) / 100; // keep the word clear of the vanishing point
    tail.push({ id: 'm' + id++, type: 'droste', on: true, p: {
      mode: spiral ? 'spiral' : 'linear', iter: Math.round(between(6, spiral ? 26 : 14)),
      decay: Math.round(between(spiral ? 0.8 : 0.65, spiral ? 0.92 : 0.85) * 100) / 100,
      dx: Math.round(between(-0.15, 0.15) * 100) / 100, dy: Math.round(between(0.03, 0.12) * 100) / 100,
      rot: spiral ? Math.round(between(6, 24)) * (chance(0.5) ? 1 : -1) : (chance(0.3) ? Math.round(between(-10, 10)) : 0),
      cx: 0.5, cy: spiral ? 0.55 : s.ty, jitter: chance(0.25) ? Math.round(between(2, 10)) : 0,
    } });
  }
  if (chance(0.45)) {
    const n = one([4, 6, 6, 8, 8, 10, 12]);
    tail.push({ id: 'm' + id++, type: 'kaleido', on: true, p: { n, fit: true, wedge: 360 / n, rot: Math.round(between(-120, -60)), cx: 0.5, cy: 0.5, mirror: true } });
    s.ty = Math.round(between(0.3, 0.42) * 100) / 100;
  }
  if (tail.length === 2 && chance(0.5)) tail.reverse();
  s.stack = stack.concat(tail);
  return s;
}
