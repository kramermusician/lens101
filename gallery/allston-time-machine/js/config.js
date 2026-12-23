// Settings, featured places and the plug-in registry. To add a mode, a place or a plug-in,
// add the file and one line here. A module that fails to load logs an error and is skipped.

export const YEARS = [1850, 1875, 1900, 1925, 1950, 1975, 2000, 2025];

const rad = (deg) => deg * Math.PI / 180;

// h is a heading in radians: 0 faces east, PI/2 faces north (the same angle as Object3D.rotation.y
// for a model that faces +x). The URL parameter ?h= is the same angle in degrees.
export const FEATURED = [
  { id: 'oak-square', name: 'Oak Square', x: -148, z: -72, h: rad(45) },
  { id: 'brooks', name: 'Brooks Street', x: 290, z: -274, h: rad(82) },
  { id: 'stockyards', name: 'The Stockyards', x: 1907, z: -708, h: rad(110) },
  { id: 'boston-landing', name: 'Boston Landing', x: 1941, z: -752, h: rad(55) },
  { id: 'union-square', name: 'Union Square', x: 2375, z: -385, h: rad(20) },
  { id: 'brighton-center', name: 'Brighton Center', x: 1040, z: 93.4, h: rad(-9) },
  { id: 'harvard-stadium', name: 'Harvard Stadium', x: 3150, z: -1815, h: rad(11) },
  { id: 'river', name: 'The Charles River', x: 1740, z: -1404, h: rad(150) },
];
export const DEFAULT_START = 'oak-square';

// Paths are relative to this file.
export const MODES = [
  './modes/walk.js',
  './modes/bike.js',
  './modes/drive.js',
  './modes/heli.js',
  './modes/kayak.js',
  './modes/sail.js',
  './modes/transit.js',
];
export const PLACES = [
  './places/brooks.js',
  './places/stockyards.js',
  './places/boston-landing.js',
  './places/landmarks.js',
];
// Anything else that hooks into the app: snow, transit, traffic, people, furniture, the UI.
// A plug-in exports init(G), sync or async.
export const PLUGINS = [
  './river-traffic.js',
  './tracks.js',
  './transit.js',
  './snow.js',
  './traffic.js',
  './people.js',
  './furniture.js',
  './ui/index.js',
];

// near: radius of detailed buildings (m). far: how far the simple city is drawn. trees: detailed tree
// radius. shadow: size of the sharp shadow map. px: the most pixels per CSS pixel. mirror: size of the
// river reflection (0 = sky only). grass: number of grass tufts near the player.
export const QUALITY = {
  low: { near: 170, far: 2200, trees: 55, shadow: 1024, wide: 0, px: 1, mirror: 0, grass: 0, msaa: false },
  medium: { near: 260, far: 4500, trees: 60, shadow: 2048, wide: 1024, px: 1.25, mirror: 512, grass: 6000, msaa: true },
  high: { near: 340, far: 9000, trees: 80, shadow: 4096, wide: 2048, px: 1.5, mirror: 1024, grass: 15000, msaa: true },
};

// Air and light for each year. fog = haze density per meter, tint = haze color, sun and sky = light
// colors, soot = darkening of masonry, cloud = cloud cover 0..1.
export const MOODS = {
  1850: { fog: 0.00016, tint: 0xc3d3de, sun: 0xfff0d6, zenith: 0x2f62ab, soot: 0.0, cloud: 0.42 },
  1875: { fog: 0.00022, tint: 0xc9d2d4, sun: 0xffedd0, zenith: 0x3a68a8, soot: 0.12, cloud: 0.46 },
  1900: { fog: 0.00034, tint: 0xccccc2, sun: 0xffe6c2, zenith: 0x4a71a3, soot: 0.3, cloud: 0.5 },
  1925: { fog: 0.00036, tint: 0xcdcabd, sun: 0xffe4bd, zenith: 0x4c719e, soot: 0.38, cloud: 0.46 },
  1950: { fog: 0.0003, tint: 0xccd0cb, sun: 0xffe9c8, zenith: 0x4070ab, soot: 0.34, cloud: 0.4 },
  1975: { fog: 0.00032, tint: 0xd2cfc0, sun: 0xffe8bf, zenith: 0x4a74a5, soot: 0.24, cloud: 0.4 },
  2000: { fog: 0.0002, tint: 0xc6d3dc, sun: 0xfff1da, zenith: 0x3166b0, soot: 0.1, cloud: 0.38 },
  2025: { fog: 0.00016, tint: 0xc2d2df, sun: 0xfff4e2, zenith: 0x2a5fae, soot: 0.04, cloud: 0.36 },
};

export const SURFACES = ['dirt', 'macadam', 'cobble', 'asphalt'];
export const FOOTY = new Set(['footway', 'path', 'cycleway', 'pedestrian']);

// Sidewalk width by road kind (one side, meters). Zero means no sidewalk.
export function walkWidth(r) {
  if (r.b && FOOTY.has(r.k)) return 0;
  switch (r.k) {
    case 'primary': case 'secondary': return r.b ? 1.8 : 2.6;
    case 'tertiary': return r.b ? 1.6 : 2.2;
    case 'residential': case 'unclassified': case 'living_street': return r.b ? 1.5 : 1.8;
    default: return 0;
  }
}
// The part of [a, b) left when [c, d) is taken out, as a list of intervals.
export function minusLife(a, b, c, d) {
  const out = [];
  if (d <= a || c >= b) return [[a, b]];
  if (c > a) out.push([a, Math.min(b, c)]);
  if (d < b) out.push([Math.max(a, d), b]);
  return out;
}
// Village centers: streets here were paved and got sidewalks first. [x, z, radius]
export const VILLAGES = [[1062, 108, 420], [2375, -385, 330], [-138, -70, 170]];
// The first era (index into YEARS) in which a street has a raised, paved sidewalk. Before that it has
// a worn footpath in the grass.
export function walkEra(r, surfAt) {
  const m = (Math.floor(r.p.length / 6)) * 3, v = VILLAGES.some((c) => Math.hypot(r.p[m] - c[0], r.p[m + 2] - c[1]) < c[2]);
  let e = { primary: v ? 1 : 2, secondary: v ? 1 : 2, tertiary: v ? 2 : 3 }[r.k] ?? (v ? 2 : 3); while (e < YEARS.length - 1 && surfAt(YEARS[e]) === 0) e++; return e;
}
export const FROM = (v) => (v == null ? 0 : v);
export const TO = (v) => (v == null ? 9999 : v);
export const eraIndex = (y) => { let i = 0; for (let k = 0; k < YEARS.length; k++) if (YEARS[k] <= y) i = k; return i; };
