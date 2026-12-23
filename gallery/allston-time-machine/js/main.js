// Boot, the main loop, and window.G: the one object every module talks to. See DESIGN.md.
import './fetch.js';
import * as THREE from 'three';
import { YEARS, FEATURED, DEFAULT_START, MODES, PLACES, PLUGINS, QUALITY } from './config.js';
import { U } from './shared.js';
import { input, attachInput } from './input.js';
import { World, missing } from './world.js';
import { Sky } from './sky.js';

const Q = new URLSearchParams(location.search), num = (k) => (Q.has(k) && isFinite(+Q.get(k)) ? +Q.get(k) : undefined), rad = (d) => (d === undefined ? undefined : d * Math.PI / 180);
const say = (t) => { const e = document.getElementById('bootmsg'); if (e) e.textContent = t; };
// One line at the top of the screen for trouble the visitor should know about. ms = 0 keeps it there.
let noteT = 0; const note = (t, ms = 0) => { const e = document.getElementById('note'); if (!e) return; clearTimeout(noteT); e.textContent = t; e.hidden = !t; if (t && ms) noteT = setTimeout(() => { e.hidden = true; }, ms); };
const canvas = document.getElementById('view');
if (Q.get('shot') === '1') document.documentElement.classList.add('shot');

const G = window.G = {
  year: YEARS.includes(num('year')) ? num('year') : num('year') ? YEARS.reduce((a, b) => (Math.abs(b - num('year')) < Math.abs(a - num('year')) ? b : a)) : 2025,
  YEARS, FEATURED, THREE, hooks: { year: [], frame: [], ready: [], mode: [], time: [] }, modes: {}, places: {}, plugins: {}, snow: null, dressed: [], groundPatches: [], ready: false, dt: 0, t: 0, fps: 0, stats: {},
  player: { x: 0, y: 0, z: 0, h: 0, speed: 0, mode: null }, focus: new THREE.Vector3(), shadowSize: 60, input, shot: Q.get('shot') === '1', params: { pitch: rad(num('pitch')), alt: num('alt') }, tod: num('tod') ?? 15.6,
  get confidence() { return U.uConf.value > 0.5; }, set confidence(v) { U.uConf.value = v ? 1 : 0; },
};
// run a plug-in's code; a failure is logged and never stops the app
const bad = new Map();
G.safe = (name, fn, d) => { if ((bad.get(name) || 0) > 20) return d; try { return fn(); } catch (e) { const n = (bad.get(name) || 0) + 1; bad.set(name, n); if (n < 4 || n === 21) console.error((n === 21 ? 'Switched off after repeated errors: ' : 'Error in ') + name + ': ' + (e.stack || e)); return d; } };
const fire = (k, ...a) => { const l = G.hooks[k]; for (let i = 0; i < l.length; i++) G.safe(k + ' hook ' + (l[i].name || i), () => l[i](...a)); };
async function plug(list, what) { return (await Promise.all(list.map(async (p) => { try { const m = await import(new URL(p, import.meta.url).href); return { path: p, m: { ...m, ...(m.default && typeof m.default === 'object' ? {} : {}) }, d: m.default }; } catch (e) { console.error('Could not load ' + what + ' ' + p + ': ' + (e.stack || e)); return null; } }))).filter(Boolean); }

function pickQuality(gl) {
  const w = Q.get('q') || (() => { try { return localStorage.getItem('atm-quality'); } catch { return null; } })(); if (w && Object.hasOwn(QUALITY, w)) return w;
  const d = gl.getExtension('WEBGL_debug_renderer_info'), n = d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : ''; if (/SwiftShader|llvmpipe|Software/i.test(n) || matchMedia('(pointer: coarse)').matches) return 'low';
  if (/Apple M\d+ (Pro|Max|Ultra)|RTX|RX [67]\d{3}|Radeon Pro/i.test(n)) return 'high'; if (/Apple M|GTX|Radeon|Arc/i.test(n)) return 'medium'; return /Intel|Iris|UHD|Mali|Adreno/i.test(n) ? 'low' : 'medium';
}
G.setQuality = (q) => { try { localStorage.setItem('atm-quality', q); } catch {} const u = new URL(location.href); u.searchParams.delete('q'); const P = G.player; u.searchParams.set('year', G.year); u.searchParams.set('x', P.x.toFixed(1)); u.searchParams.set('z', P.z.toFixed(1)); u.searchParams.set('h', (P.h * 180 / Math.PI).toFixed(0)); u.searchParams.set('mode', P.mode); location.href = u.href; };

// A place may own what stands in its corridor (trees, sidewalks, roads, walls, lamps...) and may set the height
// of the ground it covers. corridor is one ring [x, z, ...] or a list of rings.
function dress(m, patch) {
  if (m.corridor && m.owns) for (const p of typeof m.corridor[0] === 'number' ? [m.corridor] : m.corridor) G.dressed.push({ poly: Array.from(p.poly || p).flat(), owns: m.owns });
  if (patch && !G.groundPatches.includes(patch)) G.groundPatches.push(patch);
}

async function boot() {
  const t0 = performance.now(), probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) { document.getElementById('boot').innerHTML = '<b>This page needs WebGL 2</b><p>Your browser cannot draw 3D here. Try a current version of Chrome, Edge, Firefox or Safari on a computer.</p>'; return; }
  G.quality = pickQuality(probe); probe.getExtension('WEBGL_lose_context')?.loseContext(); const q = G.q = { ...QUALITY[G.quality] };
  const r = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.msaa, powerPreference: 'high-performance', preserveDrawingBuffer: G.shot }); r.setPixelRatio(Math.min(devicePixelRatio, Math.max(0.25, num('px') ?? q.px))); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92; r.info.autoReset = false;
  const scene = G.scene = new THREE.Scene(), cam = G.camera = new THREE.PerspectiveCamera(62, 1, 0.12, 14000); scene.add(cam); const size = () => { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 1 ? 74 : 62; cam.updateProjectionMatrix(); }; size(); addEventListener('resize', size); attachInput(canvas);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); console.error('The graphics card dropped the page. Reload to continue.'); note('The 3D view stopped. Please reload the page.'); });
  canvas.addEventListener('webglcontextrestored', () => { note(''); if (G.ready) { G.sky.set(G.tod, G.year); G.sky.touch(); } });   // the light from the sky has to be drawn again
  G.world = new World(G, scene, q, 'data/'); G.sky = new Sky(r, scene, q); G.dataBase = G.world.base;

  const start = FEATURED.find((f) => f.id === Q.get('start')) || FEATURED.find((f) => f.id === DEFAULT_START), P = G.player; P.x = num('x') ?? start.x; P.z = num('z') ?? start.z; P.h = rad(num('h')) ?? start.h; cam.position.set(P.x, 60, P.z);
  const [modes, places, plugs] = await Promise.all([plug(MODES, 'mode'), plug(PLACES, 'place'), plug(PLUGINS, 'plug-in')]);
  for (const o of modes) { const m = o.d && o.d.id ? o.d : o.m; if (!m.id || !m.update || !m.camera) console.error('Not a mode (needs id, update, camera): ' + o.path); else G.modes[m.id] = m; }
  // a place may clear generated buildings before they load, by exporting prepare(G)
  // or simply by exporting footprints: [{poly, from, to}]
  for (const o of places) for (const f of (!o.m.prepare && o.m.footprints) || []) G.safe('footprint ' + o.path, () => G.world.exclude(f.poly, f.from, f.to));
  for (const o of places) { const f = o.m.prepare || (o.d && o.d.prepare); if (f) await Promise.resolve(G.safe('prepare ' + o.path, () => f(G))).catch((e) => console.error(o.path, e)); }
  for (const o of places) dress(o.m.corridor ? o.m : o.d || {}, o.m.groundPatch || o.d?.groundPatch);
  await G.world.load(say); { const T = G.world.terrain, fit = (v, a, b) => Math.max(a + 25, Math.min(b - 25, v)); P.x = fit(P.x, T.x0, T.x1); P.z = fit(P.z, T.z0, T.z1); P.h = Math.atan2(Math.sin(P.h), Math.cos(P.h)); } G.world.setYear(G.year); G.sky.set(G.tod, G.year); say('Raising the houses');

  G.setMode = (id) => { const m = Object.hasOwn(G.modes, id) && G.modes[id]; if (!m) { console.error('No such mode: ' + id); return false; } const old = P.mode; if (old && G.modes[old].exit) G.safe('exit ' + old, () => G.modes[old].exit(G)); P.mode = id; G.safe('enter ' + id, () => m.enter && m.enter(G, old)); fire('mode', id, old); return true; };
  G.setTime = (h) => { G.tod = ((h % 24) + 24) % 24; G.sky.set(G.tod, G.year); fire('time', G.tod); };
  let changing = Promise.resolve();
  G.setYear = (y) => { const job = changing.then(async () => {
    if (!YEARS.includes(+y)) throw new Error('Not a year in the list: ' + y); y = +y; const a = performance.now(); if (y !== G.year) { G.year = y; G.world.setYear(y); G.sky.set(G.tod, y); G.sky.touch(); } for (const f of G.hooks.year) await Promise.resolve(G.safe('year hook ' + (f.name || ''), () => f(y))).catch((e) => console.error('year hook failed: ' + (e.stack || e)));
    // step out of anything that now stands here
    if (P.mode === 'walk' || G.modes[P.mode]?.onFoot) { if (G.world.hit(P.x, P.z, 0.4, P.y) || G.world.isWater(P.x, P.z)) { const s = G.world.freeSpot(P.x, P.z, 0.5); P.x = s.x; P.z = s.z; P.y = G.world.groundY(s.x, s.z); } } G.stats.yearMs = Math.round(performance.now() - a); return y; }); changing = job.catch(() => {}); return job; };   // a failed change is told to its caller only
  G.go = (id) => { const f = typeof id === 'string' ? FEATURED.find((k) => k.id === id) : id; if (!f) return false; P.x = f.x; P.z = f.z; if (f.h !== undefined) P.h = f.h; P.y = G.world.groundY(P.x, P.z); const m = P.mode; P.mode = null; G.setMode(m); return true; };
  G.whenSettled = () => new Promise((ok) => { const a = performance.now(), f = () => (G.world.settled(P.x, P.z) || performance.now() - a > 20000 ? ok() : setTimeout(f, 60)); f(); });

  G.setMode(Object.hasOwn(G.modes, Q.get('mode') || '') ? Q.get('mode') : 'walk');
  loop.last = performance.now(); requestAnimationFrame(loop); await G.whenSettled(); if (P.mode === 'walk') { const s = G.world.freeSpot(P.x, P.z, 0.4); P.x = s.x; P.z = s.z; P.y = G.world.groundY(s.x, s.z); }
  G.ready = true; G.stats.readyMs = Math.round(performance.now() - t0); document.getElementById('boot')?.classList.add('gone'); fire('ready');
  // places and plug-ins come in after the first view, so a slow one cannot hold up the page
  const add = async (o, what) => { try { const f = what === 'place' ? o.m.build || o.d?.build : o.m.init || o.d?.init || (typeof o.d === 'function' ? o.d : null); if (!f) throw new Error(what === 'place' ? 'needs build(G)' : 'needs init(G)'); const p = await f(G), id = o.m.id || o.d?.id || o.path.split('/').pop().replace('.js', ''); if (what === 'place') { if (p && p.group) scene.add(p.group); if (p && p.groundPatch) dress({}, (x, z, y) => p.groundPatch(x, z, y)); if (p && p.setYear) { await p.setYear(G.year); G.hooks.year.push(Object.defineProperty((y) => p.setYear(y), 'name', { value: id })); } G.places[id] = p; G.sky.touch(); } else G.plugins[id] = p || true; } catch (e) { console.error('Could not start ' + what + ' ' + o.path + ': ' + (e.stack || e)); } };
  await Promise.all([...places.map((o) => add(o, 'place')), ...plugs.map((o) => add(o, 'plug-in'))]); G.allReady = true; const noUi = !G.shot && (!G.plugins.ui || G.plugins.ui.off); if ((!G.plugins.ui || noUi) && document.getElementById('bar')) bar();
  if (noUi) note('Part of this page did not load. Please reload it.'); else if (G.world.buildings.none) note('The houses did not load. Please reload the page.', 20000); else if (missing.has('water.json')) note('The river did not load. Please reload the page.', 20000);
  let told = false; setInterval(() => { if (!told && !noUi && G.world.buildings.lost.size) { told = true; note('Some houses did not load. The page tries again when you go near them.', 12000); } }, 3000);
}

function bar() { // minimal controls until the real UI plug-in takes over
  const b = document.getElementById('bar'), sel = (list, val, on) => { const s = document.createElement('select'); for (const [v, t] of list) s.add(new Option(t, v, false, String(v) === String(val))); s.onchange = () => { on(s.value); s.blur(); canvas.focus(); }; b.append(s); return s; };
  sel(YEARS.map((y) => [y, y]), G.year, (v) => G.setYear(+v)); sel(FEATURED.map((f) => [f.id, f.name]), Q.get('start') || DEFAULT_START, (v) => G.go(v)); const m = sel(Object.values(G.modes).map((k) => [k.id, k.name || k.id]), G.player.mode, (v) => G.setMode(v)); G.hooks.mode.push((id) => { m.value = id; }); sel([6, 8, 10, 12, 14, 15.6, 17, 18.5, 19.6, 21].map((h) => [h, `${Math.floor(h)}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`]), G.tod, (v) => G.setTime(+v));
}

// Lamp light on walls. Lamps come from the furniture plug-in and from any place with lamps(): [{x, y, z, r, s, col}].
let lampT = 0, FURN = {}; import('./models/furniture.js').then((m) => { FURN = m.FURN; }).catch(() => {});
function lampLight(dt) {
  if (G.sky.lampOn === 0) { U.uLampN.value = 0; return; } if ((lampT -= dt) > 0) return; lampT = 0.12; const L = [];
  for (const o of G.furniture ? G.furniture.items() : []) { const l = FURN[o.n]?.lamp; if (l) L.push({ x: o.x + o.dx * l.x, y: o.y + l.y, z: o.z + o.dz * l.x, r: l.r, s: l.s, col: l.col }); }
  for (const p of Object.values(G.places)) if (p && p.lamps) L.push(...p.lamps()); G.sky.lamps(L, G.camera.position.x, G.camera.position.z);
}

let frames = 0, ft = 0;
function loop(now) {
  requestAnimationFrame(loop); const dt = G.paused ? 0.0001 : Math.min(0.05, Math.max(0.0005, (now - loop.last) / 1000)); /* paused: the world all but stops, menus still draw */ loop.last = now; G.dt = dt; G.t += dt; U.uTime.value = G.t; G.sky.dome.material.uniforms.uDrift.value = G.t * 0.0006;
  frames++; ft += now - (loop.fl || now); loop.fl = now; if (ft > 500) { G.fps = Math.round(frames / ft * 1000); frames = 0; ft = 0; }
  const P = G.player, W = G.world, cam = G.camera, m = G.modes[P.mode]; input.update(); if (G.ready && !G.shot) G.safe('mode ' + P.mode, () => m.update(dt, input, G)); else if (P.mode !== 'heli') P.y = W.groundY(P.x, P.z);
  if (G.ready) { fire('frame', dt, G.t); G.safe('lamp light', () => lampLight(dt)); } G.safe('camera ' + P.mode, () => m.camera(G)); const high = cam.position.y - W.terrain.height(cam.position.x, cam.position.z), near = high > 40 ? 1.2 : high > 12 ? 0.5 : 0.12; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  W.stream(cam, dt); G.sky.follow(cam, G.focus, G.shadowSize); const R = G.renderer; R.info.reset(); G.water = W.water; W.water.un.uSunC.value.copy(G.sky.sun.color).multiplyScalar(G.sky.sun.intensity); const mc = W.water.mirror(R, cam, [W.water.mesh, W.water.ponds, W.roadsys.group, ...(G.mirrorHide || [])]); W.water.un.uMirOn.value = mc ? Math.min(1, Math.max(0, (60 - cam.position.y + W.waterY) / 25)) : 0; const b0 = R.info.render.calls; R.render(G.scene, cam); G.stats.calls = R.info.render.calls; G.stats.mirrorCalls = b0; G.stats.tris = R.info.render.triangles; input.endFrame();
}
boot().catch((e) => { console.error('Boot failed: ' + (e.stack || e)); say('Something went wrong while loading. Please reload the page.'); });
