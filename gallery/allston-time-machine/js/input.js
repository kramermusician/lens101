// Keyboard, mouse, touch and gamepad, reduced to one plain state object that every mode reads.
// Keys: WASD or arrows, Shift, Space, C, F (use), V. E and Q are free for modes (the kayak paddles with them), mouse to look (click to capture, or drag).
const held = new Set(), hits = new Set();
const typing = (e) => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);

export const input = {
  x: 0, y: 0,            // left/right and back/forward, -1..1
  lookX: 0, lookY: 0,    // look change this frame in radians (right and up are positive)
  lift: 0,               // Space up, C down
  run: false, jump: false, use: false, view: false, brake: false,
  zoom: 0,               // wheel
  touch: false, locked: false,
  sensitivity: 0.0022,
  held: (...c) => c.some((k) => held.has(k)),
  hit: (...c) => c.some((k) => hits.has(k)),   // pressed since the last frame
  update() {
    const k = this.held;
    let x = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    let y = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    let lift = (k('Space') ? 1 : 0) - (k('KeyC') ? 1 : 0);
    let run = k('ShiftLeft', 'ShiftRight'), jump = this.hit('Space'), use = this.hit('KeyF'), view = this.hit('KeyV');
    let lx = acc.lx, ly = acc.ly;
    if (stick.on) { x = stick.x; y = stick.y; run = run || Math.hypot(stick.x, stick.y) > 0.95; }
    if (touchLift) lift = touchLift;
    for (const g of (navigator.getGamepads ? navigator.getGamepads() : [])) {
      if (!g || !g.connected) continue;
      const dz = (v) => (Math.abs(v || 0) > 0.14 ? v : 0), b = (i) => !!(g.buttons[i] && g.buttons[i].pressed);
      const edge = (i) => { const n = b(i), w = pad[i]; pad[i] = n; return n && !w; };
      x += dz(g.axes[0]); y -= dz(g.axes[1]);
      lx += dz(g.axes[2]) * 0.04; ly -= dz(g.axes[3]) * 0.03;
      lift += (g.buttons[7]?.value || 0) - (g.buttons[6]?.value || 0);
      run = run || b(10) || b(1); jump = edge(0) || jump; use = edge(2) || use; view = edge(3) || view;
    }
    const c = (v) => Math.max(-1, Math.min(1, v));
    Object.assign(this, { x: c(x), y: c(y), lift: c(lift), run, jump, use, view, brake: k('Space'), lookX: lx, lookY: ly, zoom: acc.zoom });
    acc.lx = acc.ly = acc.zoom = 0;
  },
  endFrame() { hits.clear(); },
  setLift(v) { touchLift = v; },   // for on-screen up and down buttons
};
const acc = { lx: 0, ly: 0, zoom: 0 }, pad = {}, stick = { on: false, x: 0, y: 0, id: -1, sx: 0, sy: 0 };
let touchLift = 0;

export function attachInput(el) {
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.altKey) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!held.has(e.code)) hits.add(e.code);
    held.add(e.code);
  });
  // a Mac sends no key-up for keys let go while Command is down
  addEventListener('keyup', (e) => { if (e.key === 'Meta') held.clear(); else held.delete(e.code); });
  addEventListener('blur', () => held.clear());
  let drag = null, moved = 0;
  el.addEventListener('pointerdown', (e) => {
    el.focus({ preventScroll: true });
    if (e.pointerType === 'touch') {
      input.touch = true;
      el.setPointerCapture(e.pointerId);
      if (e.clientX < innerWidth * 0.4 && !stick.on) Object.assign(stick, { on: true, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: 0, y: 0 });
      else drag = { id: e.pointerId, x: e.clientX, y: e.clientY, k: 2.2 };
      return;
    }
    if (input.locked) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, k: 1.6 }; moved = 0;
  });
  addEventListener('pointermove', (e) => {
    if (input.locked && e.pointerType !== 'touch') { acc.lx += e.movementX * input.sensitivity; acc.ly -= e.movementY * input.sensitivity; return; }
    if (stick.on && e.pointerId === stick.id) {
      const dx = (e.clientX - stick.sx) / 60, dy = (e.clientY - stick.sy) / 60, l = Math.max(1, Math.hypot(dx, dy));
      stick.x = dx / l; stick.y = -dy / l; return;
    }
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      acc.lx += dx * input.sensitivity * drag.k;
      acc.ly -= dy * input.sensitivity * drag.k;
    }
  });
  const up = (e) => {
    if (stick.on && e.pointerId === stick.id) Object.assign(stick, { on: false, x: 0, y: 0 });
    if (drag && e.pointerId === drag.id) {
      drag = null;
      if (e.pointerType === 'mouse' && moved < 4 && e.type === 'pointerup' && el.requestPointerLock) { const p = el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); }
    }
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  document.addEventListener('pointerlockchange', () => { input.locked = document.pointerLockElement === el; });
  el.addEventListener('wheel', (e) => { acc.zoom += e.deltaY * 0.001; e.preventDefault(); }, { passive: false });
  // a visitor who zoomed the page over a panel can pinch back out over the view; at normal size two fingers steer and look
  const vv = window.visualViewport; if (vv) vv.addEventListener('resize', () => { el.style.touchAction = vv.scale > 1.02 ? 'pinch-zoom' : 'none'; });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
