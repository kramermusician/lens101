// LoopGrid Web drums: the Finger Drum Looper pads inside LoopGrid.
//
// The pads are sixteen synthesized drum sounds played from the keyboard. A
// drum pattern is a list of hits, each stored as a beat number inside a loop
// of 1, 2, 4 or 8 bars. Nothing is recorded as audio: every lap, the
// scheduler below asks Web Audio to play each hit at an exact time.
//
// Those times come from the same clock as the camera loops (the sample
// position counted in worklet.js), so drums and loops cannot drift apart.
// Starting a pattern on an empty grid sets the tempo and the master loop
// length, and every camera take after that snaps to it.
//
// This file loads after looper.js and uses its globals: app, now(), flash(),
// pushClick(), outLatencySamples(), pmod() and $().

const DPADS = [
  { k: 'Digit3', l: '3', s: 'tomL', n: 'Tom low', g: 'tom' }, { k: 'Digit4', l: '4', s: 'tomM', n: 'Tom mid', g: 'tom' },
  { k: 'Digit7', l: '7', s: 'tomH', n: 'Tom high', g: 'tom' }, { k: 'Digit8', l: '8', s: 'cow', n: 'Cowbell', g: 'cym' },
  { k: 'KeyE', l: 'E', s: 'rim', n: 'Rimshot', g: 'snr' }, { k: 'KeyR', l: 'R', s: 'clap', n: 'Clap', g: 'snr' },
  { k: 'KeyU', l: 'U', s: 'crash', n: 'Crash', g: 'cym' }, { k: 'KeyI', l: 'I', s: 'ride', n: 'Ride', g: 'cym' },
  { k: 'KeyD', l: 'D', s: 'snare2', n: 'Snare 2', g: 'snr' }, { k: 'KeyF', l: 'F', s: 'snare', n: 'Snare', g: 'snr' },
  { k: 'KeyJ', l: 'J', s: 'chat', n: 'Closed hat', g: 'hat' }, { k: 'KeyK', l: 'K', s: 'ohat', n: 'Open hat', g: 'hat' },
  { k: 'KeyC', l: 'C', s: 'kick2', n: 'Kick 2', g: 'kick' }, { k: 'KeyV', l: 'V', s: 'kick', n: 'Kick', g: 'kick' },
  { k: 'KeyM', l: 'M', s: 'phat', n: 'Pedal hat', g: 'hat' }, { k: 'Comma', l: ',', s: 'shaker', n: 'Shaker', g: 'cym' },
];
const DPADKEY = {};
DPADS.forEach((p, i) => { DPADKEY[p.k] = i; });
const DGC = { kick: '#e0533d', snr: '#efab2c', hat: '#23a085', tom: '#4d7cc7', cym: '#9d6fca' };
const DKITS = [
  { name: 'Studio', lp: 15000, drive: 1.3, metal: false,
    kick: [150, 50, .06, .34, .55], kick2: [110, 45, .04, .2, .35], snare: [195, .09, .2, 1800, .75], snare2: [260, .05, .11, 3000, .5],
    toms: [95, 140, 200, .38], hatF: 7500, ohat: .42, crash: 1.7, rideF: 5200, cow: 560, clap: .16, rim: 1700 },
  { name: '808', lp: 18000, drive: 1.6, metal: true,
    kick: [115, 44, .07, .95, .15], kick2: [160, 52, .03, .35, .2], snare: [235, .07, .17, 1400, .6], snare2: [330, .04, .09, 2400, .55],
    toms: [90, 130, 175, .55], hatF: 7000, ohat: .5, crash: 1.4, rideF: 6200, cow: 540, clap: .22, rim: 1900 },
  { name: 'Dusty', lp: 5200, drive: 3.2, metal: false,
    kick: [120, 47, .05, .42, .35], kick2: [85, 40, .05, .3, .2], snare: [175, .08, .26, 1100, .85], snare2: [220, .05, .13, 1600, .55],
    toms: [85, 120, 165, .3], hatF: 5500, ohat: .32, crash: 1.1, rideF: 4200, cow: 500, clap: .2, rim: 1300 },
];
const DRUM_LOOKAHEAD_SEC = 0.15;

const drum = {
  mode: false,        // letter keys are pads
  running: false,     // the pattern clock is live
  rec: false,         // pad hits are written into the pattern
  counting: false,    // one-bar count-in before the pattern starts
  muted: false,
  bpm: 90, bars: 2, kit: 0, q: 0.25, count: true,
  events: [],         // { p: pad index, b: beat in the pattern, v: velocity, take, skip }
  take: 0,
  origin: 0,          // clock position of the pattern's first downbeat
  barS: null,         // samples per bar; while set, it is LoopGrid's beat grid
  horizon: 0,         // everything before this position is already scheduled
  bus: null, shaper: null, lp: null, noise: null, choke: null,
  padEls: [], timers: [],
};

function drumBeat() { return drum.barS / 4; }
function drumCounting() { return drum.counting; }

// ---------- sounds (ported from Finger Drum Looper) ----------

function dCurve(k) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); }
  return c;
}
function dEnv(g, t, peak, a, dec) {
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(.0001, t + a + dec);
}
function dOsc(type, f, t, dur, out, peak, f2, sw, a = .001) {
  const c = app.ctx, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + sw);
  dEnv(g, t, peak, a, dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + a + dur + .05);
}
function dNoise(t, dur, out, peak, ft, fr, q = 1, a = .001) {
  const c = app.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = drum.noise; f.type = ft; f.frequency.value = fr; f.Q.value = q;
  dEnv(g, t, peak, a, dur); s.connect(f); f.connect(g); g.connect(out);
  s.start(t, Math.random() * .8); s.stop(t + a + dur + .05);
}
function dMetal(t, dur, out, peak, hp) {
  const c = app.ctx, f = c.createBiquadFilter(), g = c.createGain();
  f.type = 'highpass'; f.frequency.value = hp; dEnv(g, t, peak, .001, dur);
  f.connect(g); g.connect(out);
  [205.3, 304.4, 369.6, 522.7, 540, 800].forEach((fr) => {
    const o = c.createOscillator(); o.type = 'square'; o.frequency.value = fr; o.connect(f); o.start(t); o.stop(t + dur + .05);
  });
}
function dHat(t, dur, o, peak, K) { if (K.metal) dMetal(t, dur, o, peak * .35, K.hatF); else dNoise(t, dur, o, peak, 'highpass', K.hatF); }
function dChoke(t) { if (drum.choke) { drum.choke.gain.setTargetAtTime(0, t, .012); drum.choke = null; } }

function drumVoice(s, t, vel) {
  const c = app.ctx, K = DKITS[drum.kit], o = c.createGain();
  o.gain.value = vel; o.connect(drum.bus);
  if (s === 'kick' || s === 'kick2') { const [a, b, sw, dec, cl] = K[s]; dOsc('sine', a, t, dec, o, 1, b, sw); if (cl) dNoise(t, .012, o, cl, 'highpass', 2500); }
  else if (s === 'snare' || s === 'snare2') { const [tone, td, nd, nf, nm] = K[s]; dOsc('triangle', tone, t, td, o, .55, tone * .72, td); dNoise(t, nd, o, nm, 'highpass', nf); }
  else if (s === 'clap') { for (let i = 0; i < 4; i++) dNoise(t + i * .011, i < 3 ? .02 : K.clap, o, .85, 'bandpass', 1150, 1.4); }
  else if (s === 'rim') { dOsc('square', K.rim, t, .022, o, .3); dNoise(t, .014, o, .45, 'bandpass', 3400, 2); }
  else if (s === 'chat') { dChoke(t); dHat(t, .045, o, .45, K); }
  else if (s === 'phat') { dChoke(t); dNoise(t, .07, o, .3, 'bandpass', K.hatF * .85, 1.2, .008); }
  else if (s === 'ohat') { dChoke(t); const g = c.createGain(); g.connect(o); dHat(t, K.ohat, g, .4, K); drum.choke = g; }
  else if (s === 'crash') { dNoise(t, K.crash, o, .38, 'highpass', 4800); dNoise(t, K.crash * .6, o, .25, 'bandpass', 8000, .8); if (K.metal) dMetal(t, K.crash * .8, o, .06, 5000); }
  else if (s === 'ride') { dNoise(t, 1, o, .16, 'bandpass', K.rideF, 2.5); dOsc('triangle', K.rideF * .62, t, .5, o, .07); dOsc('sine', K.rideF * .93, t, .35, o, .05); }
  else if (s === 'cow') {
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = K.cow * 1.5; f.Q.value = 1.6; f.connect(o);
    dOsc('square', K.cow, t, .28, f, .35); dOsc('square', K.cow * 1.48, t, .28, f, .35);
  }
  else if (s === 'shaker') { dNoise(t, .06, o, .35, 'highpass', 6200, 1, .018); }
  else { const i = { tomL: 0, tomM: 1, tomH: 2 }[s], f = K.toms[i]; dOsc('sine', f, t, K.toms[3], o, .9, f * .62, K.toms[3]); dNoise(t, .03, o, .14, 'lowpass', 2200); }
}

function drumApplyKit() {
  if (!drum.shaper) return;
  const K = DKITS[drum.kit];
  drum.shaper.curve = dCurve(K.drive);
  drum.lp.frequency.value = K.lp;
}

// ---------- setup ----------

// Called once from start() in looper.js, after the audio graph exists. The
// drums join app.master, so they are heard and land in the performance file.
function initDrums() {
  const c = app.ctx;
  drum.bus = c.createGain(); drum.bus.gain.value = .75;
  drum.shaper = c.createWaveShaper();
  drum.lp = c.createBiquadFilter(); drum.lp.type = 'lowpass';
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4;
  drum.bus.connect(drum.shaper); drum.shaper.connect(drum.lp); drum.lp.connect(comp); comp.connect(app.master);
  drum.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
  const d = drum.noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  try {
    const s = JSON.parse(localStorage.getItem('loopgrid-web-drums') || '{}');
    if (s.bpm >= 40 && s.bpm <= 240) drum.bpm = s.bpm;
    if ([1, 2, 4, 8].includes(s.bars)) drum.bars = s.bars;
    if (DKITS[s.kit]) drum.kit = s.kit;
    if (typeof s.q === 'number') drum.q = s.q;
    if (typeof s.count === 'boolean') drum.count = s.count;
  } catch (_) { /* private window */ }
  drumApplyKit();
  buildDrumUi();
  setInterval(drumSched, 25);
}
function drumSave() {
  try {
    localStorage.setItem('loopgrid-web-drums', JSON.stringify({ bpm: drum.bpm, bars: drum.bars, kit: drum.kit, q: drum.q, count: drum.count }));
  } catch (_) { /* private window */ }
}

// ---------- the pattern clock ----------

// Every 25 ms, schedule each hit that falls in the next 150 ms. Web Audio
// starts each sound on its exact sample, so timer jitter is never heard.
function drumSched() {
  if (!drum.running || !drum.barS) return;
  const p = now();
  if (p == null) return;
  const to = p + Math.round(DRUM_LOOKAHEAD_SEC * app.sr);
  let a = Math.max(drum.horizon, drum.origin, p);
  drum.horizon = Math.max(drum.horizon, to);
  if (to <= a) return;
  const L = drum.bars * drum.barS, beat = drumBeat(), tol = 0.006 * app.sr;
  let base = drum.origin + Math.floor((a - drum.origin) / L) * L;
  while (base < to) {
    for (const e of drum.events) {
      const pos = base + e.b * beat;
      if (pos < a || pos >= to) continue;
      if (e.skip && Math.abs(pos - e.skip) < tol) { e.skip = 0; continue; }
      if (drum.muted) continue;
      const t = app.t0 + pos / app.sr;
      drumVoice(DPADS[e.p].s, t, e.v);
      padFlashAt(e.p, t);
    }
    base += L;
  }
}

// Enter. On a stopped pattern it starts the clock and records; on a running
// one it turns recording on or off while the pattern keeps looping.
function drumRecord() {
  const p = now();
  if (p == null) return flash('Audio is not running yet');
  if (!drum.running) { if (!drumStart(p)) return; }
  else {
    drum.rec = !drum.rec;
    if (drum.rec) drum.take++;
    flash(drum.rec ? 'Drums recording: play the pads' : 'Drum recording off. The pattern keeps looping.');
  }
  if (drum.rec && !drum.mode) setDrumMode(true, true);
  drumUi();
}

function drumStart(p) {
  const sr = app.sr;
  if (app.masterLength != null) {
    // Camera loops are already running: fit the drum grid onto them.
    if (app.bpm) {
      const n = Math.max(1, Math.round(app.masterLength / (240 / app.bpm * sr)));
      drum.barS = app.masterLength / n;
    } else {
      // Free mode has no tempo, so read the first loop as a whole number of
      // bars (or a half or quarter bar) that lands between 70 and 140 BPM.
      const bpmOf = (k) => 240 * sr * k / app.masterLength;
      let k = 1;
      while (bpmOf(k) < 70) k *= 2;
      while (bpmOf(k) >= 140 && k > 0.25) k /= 2;
      drum.barS = app.masterLength / k;
      app.bpm = Math.round(bpmOf(k) * 10) / 10;
      app.beatOrigin = app.masterStart;
    }
    drum.origin = app.masterStart;
    drum.counting = false;
    flash('Drums recording at ' + app.bpm + ' BPM, ' + drum.bars + (drum.bars > 1 ? ' bars' : ' bar') + ': play the pads');
  } else {
    if (app.state !== 'idle') { flash('Close or discard the camera take first'); return false; }
    if (!app.bpm) app.bpm = drum.bpm;
    drum.barS = Math.round(240 / app.bpm * sr);
    const t = p + Math.round(0.08 * sr);
    app.beatOrigin = t;
    drum.origin = drum.count ? t + drum.barS : t;
    drum.counting = drum.count;
    app.masterLength = drum.bars * drum.barS;
    app.masterStart = drum.origin;
    app.click = true;
    flash((drum.count ? 'One bar of count-in, then play: ' : 'Play: ') + drum.bars + (drum.bars > 1 ? ' bars' : ' bar') + ' at ' + app.bpm + ' BPM');
  }
  drum.running = true; drum.rec = true; drum.take++; drum.horizon = p;
  pushClick();
  return true;
}

// Called every frame from tick() in looper.js.
function drumTick(p) {
  if (drum.counting && p >= drum.origin) {
    drum.counting = false;
    app.beatOrigin = drum.origin;
    pushClick();
  }
}

function padDown(i, accent) {
  const c = app.ctx;
  if (!c) return;
  const vel = accent ? 1 : .72;
  drumVoice(DPADS[i].s, c.currentTime, vel);
  padFlash(i);
  if (!(drum.running && drum.rec)) return;
  // A click scheduled at position q is heard one output latency later, so a
  // hit played right on the click arrives at q + latency. Take it back off.
  const p = now() - outLatencySamples();
  const beat = drumBeat(), len = drum.bars * 4;
  const raw = (p - drum.origin) / beat;
  if (raw <= -0.25) return;                    // still inside the count-in
  const pos = raw < 0 ? raw : raw % len;
  let b = Math.max(0, pos);
  if (drum.q) b = Math.round(pos / drum.q) * drum.q;
  b = Math.max(0, b);
  // If the grid slot is still ahead, the scheduler would play this hit again
  // a moment after the live one. Mark that one pass to stay silent.
  const ahead = (b - pos) * beat;
  const skip = ahead > 0.002 * app.sr ? p + ahead : 0;
  if (b >= len - 1e-6) b = 0;
  drum.events.push({ p: i, b: +b.toFixed(5), v: vel, take: drum.take, skip });
  drumUi();
}

function drumUndo() {
  if (!drum.events.length) return flash('No drum take to undo');
  const m = Math.max(...drum.events.map((e) => e.take));
  drum.events = drum.events.filter((e) => e.take !== m);
  flash('Last drum take removed');
  drumUi();
}

function drumClear() {
  drum.events = []; drum.rec = false; drum.running = false; drum.counting = false;
  if (!app.loops.length) {
    drum.barS = null;
    app.masterLength = null;
    if (app.state === 'armed') app.state = 'idle';
  }
  pushClick();
  flash('Drums cleared');
  drumUi();
}

function drumToggleMute() {
  drum.muted = !drum.muted;
  flash(drum.muted ? 'Drum pattern muted. The pads still sound.' : 'Drum pattern on');
  drumUi();
}

function drumSetBpm(v) {
  v = Math.round(Math.min(240, Math.max(40, Number(v) || 90)));
  if (app.loops.length) { flash('The tempo is locked while camera loops exist'); return drumUi(); }
  if (app.state !== 'idle' && app.state !== 'armed') { flash('Finish the camera take first'); return drumUi(); }
  drum.bpm = v;
  if (drum.running) {
    // Keep the playhead on the same beat while the grid stretches under it.
    const p = now(), pb = (p - drum.origin) / drumBeat();
    app.bpm = v;
    drum.barS = Math.round(240 / v * app.sr);
    drum.origin = Math.round(p - pb * drumBeat());
    app.beatOrigin = drum.counting ? drum.origin - drum.barS : drum.origin;
    app.masterLength = drum.bars * drum.barS;
    app.masterStart = drum.origin;
    drum.horizon = p;
    pushClick();
  } else if (app.bpm) {
    app.bpm = v;
    pushClick();
  }
  drumSave(); drumUi();
}

function drumSetBars(n) {
  const old = drum.bars;
  if (n === old) return;
  if (n > old) {
    const add = [];
    for (let r = 1; r < n / old; r++) for (const e of drum.events) add.push({ ...e, b: e.b + r * old * 4, skip: 0 });
    drum.events.push(...add);
  } else {
    drum.events = drum.events.filter((e) => e.b < n * 4);
  }
  drum.bars = n;
  if (drum.running && drum.barS && !app.loops.length) app.masterLength = n * drum.barS;
  drumSave(); drumUi();
}

function drumSetKit(i) {
  drum.kit = (i + DKITS.length) % DKITS.length;
  drumApplyKit(); drumSave(); drumUi();
  flash('Kit: ' + DKITS[drum.kit].name);
}

function setDrumMode(on, quiet) {
  drum.mode = on;
  $('#drums').classList.toggle('hidden', !on);
  if (!quiet) flash(on ? 'Drum mode: the letter keys are pads. Space still loops the camera.' : 'Loop mode: the keys are LoopGrid commands again');
  drumUi();
}

// The drum share of handleKey() in looper.js. Returns true when it took the key.
function drumKey(code, shift, repeat) {
  if (code === 'Backquote') { if (!repeat) setDrumMode(!drum.mode); return true; }
  if (code === 'Enter' || code === 'NumpadEnter') { if (!repeat) drumRecord(); return true; }
  if (code === 'Digit0') { if (!repeat) drumToggleMute(); return true; }
  if (code === 'ArrowLeft') { drumSetKit(drum.kit - 1); return true; }
  if (code === 'ArrowRight') { drumSetKit(drum.kit + 1); return true; }
  if (!drum.mode) return false;
  if (code in DPADKEY) { if (!repeat) padDown(DPADKEY[code], shift); return true; }
  if (code === 'Backspace' || code === 'Delete') { if (!repeat) { if (shift) drumClear(); else drumUndo(); } return true; }
  // A missed pad must not fire a LoopGrid command, so the other letters and
  // digits do nothing while drumming.
  if (/^(Key|Digit)/.test(code)) return true;
  return false;
}

// ---------- panel ----------

function padFlash(i) {
  const el = drum.padEls[i];
  if (!el) return;
  el.classList.add('on');
  clearTimeout(drum.timers[i]);
  drum.timers[i] = setTimeout(() => el.classList.remove('on'), 110);
}
function padFlashAt(i, t) { setTimeout(() => padFlash(i), Math.max(0, (t - app.ctx.currentTime) * 1000)); }

function buildDrumUi() {
  $('#pads').innerHTML = DPADS.map((p, i) =>
    '<button class="pad" data-i="' + i + '" style="--c:' + DGC[p.g] + '" aria-label="' + p.n + ' (key ' + p.l + ')">' +
    '<span class="k">' + p.l + '</span><span class="n">' + p.n + '</span></button>').join('');
  drum.padEls = [...document.querySelectorAll('#pads .pad')];
  $('#pads').addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.pad');
    if (!el) return;
    e.preventDefault();
    padDown(Number(el.dataset.i), e.shiftKey);
  });
  $('#d-bars').innerHTML = [1, 2, 4, 8].map((n) => '<button data-n="' + n + '">' + n + '</button>').join('');
  $('#d-bars').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { drumSetBars(Number(b.dataset.n)); b.blur(); } });
  $('#d-kit').innerHTML = DKITS.map((k, i) => '<option value="' + i + '">' + k.name + '</option>').join('');
  $('#d-kit').addEventListener('change', (e) => { drumSetKit(Number(e.target.value)); e.target.blur(); });
  $('#d-q').addEventListener('change', (e) => { drum.q = Number(e.target.value); drumSave(); e.target.blur(); });
  $('#d-bpm').addEventListener('change', (e) => { drumSetBpm(e.target.value); e.target.blur(); });
  const btn = (id, fn) => $(id).addEventListener('click', (e) => { fn(); e.currentTarget.blur(); });
  btn('#d-rec', drumRecord);
  btn('#d-undo', drumUndo);
  btn('#d-clear', drumClear);
  btn('#d-mute', drumToggleMute);
  btn('#d-tdn', () => drumSetBpm(drumShownBpm() - 1));
  btn('#d-tup', () => drumSetBpm(drumShownBpm() + 1));
  btn('#d-click', () => { app.click = !app.click; pushClick(); drumUi(); });
  btn('#d-count', () => { drum.count = !drum.count; drumSave(); drumUi(); });
  btn('#hud-d', () => setDrumMode(!drum.mode));
  // Click a dot on the strip to delete that hit.
  $('#d-tl').addEventListener('click', (e) => {
    const cv = $('#d-tl'), r = cv.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top, len = drum.bars * 4;
    let best = -1, bd = 10;
    drum.events.forEach((ev, i) => {
      const d = Math.hypot(tlX(ev.b, len, r.width) - mx, tlY(ev.p, r.height) - my);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) { drum.events.splice(best, 1); drumUi(); }
  });
  drumUi();
}

function drumShownBpm() { return Math.round(app.bpm || drum.bpm); }

function drumUi() {
  if (!drum.padEls.length) return;
  const on = (id, v) => $(id).classList.toggle('on', !!v);
  on('#d-rec', drum.rec);
  on('#d-mute', drum.muted);
  on('#d-click', app.click);
  on('#d-count', drum.count);
  document.querySelectorAll('#d-bars button').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === drum.bars));
  if (document.activeElement !== $('#d-bpm')) $('#d-bpm').value = drumShownBpm();
  $('#d-kit').value = String(drum.kit);
  const q = [...$('#d-q').options].find((o) => Math.abs(Number(o.value) - drum.q) < 1e-4);
  $('#d-q').value = q ? q.value : '0';
  const st = drum.counting ? 'COUNT-IN' : drum.rec ? '● REC' : drum.running ? (drum.muted ? 'MUTED' : 'LOOPING') : 'READY';
  $('#d-state').textContent = st + ' · ' + drum.events.length + ' hits';
  $('#d-state').dataset.state = drum.counting ? 'count' : drum.rec ? 'rec' : '';
  const hud = $('#hud-d');
  hud.classList.toggle('on', drum.mode);
  hud.classList.toggle('rec', drum.rec);
  hud.textContent = '` drums' + (drum.rec ? ' REC' : drum.running ? ' ' + drum.bars + (drum.bars > 1 ? ' bars' : ' bar') : '');
}

// ---------- the hit strip ----------

const TL_LEFT = 22, TL_TOP = 14;
function tlX(b, len, W) { return TL_LEFT + b / len * (W - TL_LEFT - 6); }
function tlY(i, H) { return TL_TOP + (i + .5) * (H - TL_TOP - 4) / DPADS.length; }

// Called every frame from draw() in looper.js.
function drawDrums(p) {
  if (!drum.mode) return;
  const cv = $('#d-tl');
  const W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !H) return;
  const d = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, W, H);
  const len = drum.bars * 4, laneH = (H - TL_TOP - 4) / DPADS.length;
  g.font = '600 9px ui-monospace, Menlo, monospace';
  g.textBaseline = 'middle';
  for (let i = 0; i < DPADS.length; i++) {
    g.globalAlpha = .1; g.fillStyle = DGC[DPADS[i].g];
    g.fillRect(TL_LEFT, tlY(i, H) - laneH / 2, W - TL_LEFT - 6, laneH - 1);
    if (laneH >= 9) { g.globalAlpha = .7; g.fillStyle = '#e8ecf1'; g.fillText(DPADS[i].l, 7, tlY(i, H)); }
  }
  for (let b = 0; b <= len; b++) {
    const bar = b % 4 === 0;
    if (len > 16 && !bar && W < 520) continue;
    g.globalAlpha = bar ? .55 : .2; g.strokeStyle = '#8b93a1'; g.lineWidth = bar ? 1.5 : 1;
    g.beginPath(); g.moveTo(tlX(b, len, W), TL_TOP - 2); g.lineTo(tlX(b, len, W), H - 3); g.stroke();
    if (bar && b < len) { g.globalAlpha = .8; g.fillStyle = '#8b93a1'; g.fillText(String(b / 4 + 1), tlX(b, len, W) + 4, 7); }
  }
  const r = Math.max(2.5, Math.min(5, laneH * .42));
  for (const e of drum.events) {
    g.fillStyle = DGC[DPADS[e.p].g]; g.globalAlpha = .5 + e.v * .5;
    g.beginPath(); g.arc(tlX(e.b, len, W), tlY(e.p, H), e.v > .9 ? r + 1.2 : r, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  if (drum.running && drum.barS && p != null) {
    const pb = (p - outLatencySamples() - drum.origin) / drumBeat();
    if (pb >= 0) {
      g.strokeStyle = drum.rec ? '#e6453f' : '#4ecdc4'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(tlX(pb % len, len, W), TL_TOP - 4); g.lineTo(tlX(pb % len, len, W), H - 2); g.stroke();
    } else {
      g.fillStyle = '#f0a33a'; g.font = '700 22px system-ui, sans-serif';
      g.fillText(String(Math.ceil(-pb)), W / 2, H / 2);
    }
  }
}
