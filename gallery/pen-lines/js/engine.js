/* Pen Lines engine: image field -> open polylines for a pen plotter (Cricut pen mode).
   Pure functions, no DOM. A path is a flat array [x0,y0,x1,y1,...] in work pixels,
   where the image covers 0..w by 0..h. Works in a browser (window.PenEngine) and in node. */
(function (root) {
  'use strict';
  var E = {};
  var PI = Math.PI, TAU = PI * 2;

  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  E.rng = rng;

  /* ---------- field ---------- */

  function boxBlur(g, w, h, r) {
    r = Math.round(r);
    if (r < 1) return g;
    var tmp = new Float32Array(g.length), a = g, b = tmp, pass, x, y, acc, i, n = 2 * r + 1;
    for (pass = 0; pass < 2; pass++) {
      for (y = 0; y < h; y++) {
        acc = 0;
        for (i = -r; i <= r; i++) acc += a[y * w + Math.min(w - 1, Math.max(0, i))];
        for (x = 0; x < w; x++) {
          b[y * w + x] = acc / n;
          acc += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
        }
      }
      for (x = 0; x < w; x++) {
        acc = 0;
        for (i = -r; i <= r; i++) acc += b[Math.min(h - 1, Math.max(0, i)) * w + x];
        for (y = 0; y < h; y++) {
          a[y * w + x] = acc / n;
          acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
        }
      }
    }
    return a;
  }

  /* rgba: Uint8ClampedArray. Transparent pixels count as white paper. */
  E.prep = function (rgba, w, h, o) {
    o = o || {};
    var g = new Float32Array(w * h), i, p, a, v;
    var c = o.contrast == null ? 1 : o.contrast, br = o.brightness || 0, gm = o.gamma || 1;
    for (i = 0, p = 0; i < g.length; i++, p += 4) {
      a = rgba[p + 3] / 255;
      v = ((0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255) * a + (1 - a);
      v = (v - 0.5) * c + 0.5 + br;
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      if (gm !== 1) v = Math.pow(v, gm);
      g[i] = o.invert ? 1 - v : v;
    }
    if (o.blur) boxBlur(g, w, h, o.blur);
    return { w: w, h: h, g: g };
  };

  function dark(f, x, y) {
    var w = f.w, h = f.h;
    if (x < 0 || y < 0 || x > w || y > h) return 0;
    x -= 0.5; y -= 0.5;
    if (x < 0) x = 0; else if (x > w - 1) x = w - 1;
    if (y < 0) y = 0; else if (y > h - 1) y = h - 1;
    var x0 = x | 0, y0 = y | 0, x1 = x0 + 1 < w ? x0 + 1 : x0, y1 = y0 + 1 < h ? y0 + 1 : y0;
    var fx = x - x0, fy = y - y0, g = f.g;
    return 1 - ((g[y0 * w + x0] * (1 - fx) + g[y0 * w + x1] * fx) * (1 - fy) +
                (g[y1 * w + x0] * (1 - fx) + g[y1 * w + x1] * fx) * fy);
  }
  E.dark = dark;

  function inside(f, x, y) { return x >= 0 && y >= 0 && x <= f.w && y <= f.h; }

  function scanlines(f, angleDeg, spacing, cb) {
    var a = angleDeg * PI / 180, dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
    var cx = f.w / 2, cy = f.h / 2, R = Math.hypot(f.w, f.h) / 2, n = Math.ceil(R / spacing), i;
    for (i = -n; i <= n; i++) {
      cb(cx + nx * i * spacing - dx * R, cy + ny * i * spacing - dy * R, dx, dy, nx, ny, 2 * R);
    }
  }

  /* ---------- wave lines ---------- */
  E.waves = function (f, o) {
    var out = [], sp = Math.max(1.5, o.spacing), wl = Math.max(1, o.wavelength), st = Math.min(1, wl / 10);
    var A = o.amplitude * sp * 0.5, fm = o.fm || 0, cut = o.cutoff || 0;
    scanlines(f, o.angle || 0, sp, function (ox, oy, dx, dy, nx, ny, len) {
      var cur = null, ph = 0, t, x, y, D, s;
      for (t = 0; t <= len; t += st) {
        x = ox + dx * t; y = oy + dy * t;
        if (!inside(f, x, y)) { if (cur) { out.push(cur); cur = null; } continue; }
        D = dark(f, x, y);
        ph += (TAU / wl) * (1 + fm * D * 3) * st;
        if (D < cut) { if (cur) { out.push(cur); cur = null; } continue; }
        s = Math.sin(ph) * A * D;
        if (!cur) cur = [];
        cur.push(x + nx * s, y + ny * s);
      }
      if (cur) out.push(cur);
    });
    return out;
  };

  /* ---------- hatch ---------- */
  E.hatch = function (f, o) {
    var out = [], L = Math.max(1, o.layers | 0), k;
    for (k = 0; k < L; k++) {
      (function (k) {
        var th = (o.bias || 0) + (k + 0.6) / (L + 0.6) * (o.range == null ? 1 : o.range);
        scanlines(f, (o.angle || 0) + k * (o.delta == null ? 45 : o.delta), Math.max(1.5, o.spacing),
          function (ox, oy, dx, dy, nx, ny, len) {
            var sx = 0, sy = 0, ex = 0, ey = 0, on = false, t, x, y;
            for (t = 0; t <= len; t += 0.75) {
              x = ox + dx * t; y = oy + dy * t;
              if (inside(f, x, y) && dark(f, x, y) > th) {
                if (!on) { on = true; sx = x; sy = y; }
                ex = x; ey = y;
              } else if (on) { on = false; out.push([sx, sy, ex, ey]); }
            }
            if (on) out.push([sx, sy, ex, ey]);
          });
      })(k);
    }
    return out;
  };

  /* ---------- halftone dots ---------- */
  E.dots = function (f, o) {
    var out = [], sp = Math.max(2, o.spacing), a = (o.angle || 0) * PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    var cx = f.w / 2, cy = f.h / 2, R = Math.hypot(f.w, f.h) / 2, rowH = o.hex ? sp * 0.866 : sp;
    var nr = Math.ceil(R / rowH), nc = Math.ceil(R / sp) + 1, i, j, u, v, x, y, D, r, p, k, n, shape = o.shape || 'circle';
    var pitch = Math.max(0.4, o.pitch || 1), minR = o.minR == null ? 0.5 : o.minR, th, turns, sa2, ca2;
    for (j = -nr; j <= nr; j++) {
      for (i = -nc; i <= nc; i++) {
        u = i * sp + (o.hex && (j & 1) ? sp / 2 : 0); v = j * rowH;
        x = cx + u * ca - v * sa; y = cy + u * sa + v * ca;
        if (!inside(f, x, y)) continue;
        D = dark(f, x, y);
        r = sp * 0.5 * (o.size == null ? 1 : o.size) * Math.sqrt(D);
        if (r < minR) continue;
        p = [];
        if (shape === 'spiral') {
          turns = r / pitch; n = Math.max(6, Math.ceil(turns * 14));
          for (k = 0; k <= n; k++) { th = k / n * turns * TAU; p.push(x + Math.cos(th) * r * k / n, y + Math.sin(th) * r * k / n); }
        } else if (shape === 'dash') {
          sa2 = Math.sin(a + PI / 4); ca2 = Math.cos(a + PI / 4);
          p.push(x - ca2 * r, y - sa2 * r, x + ca2 * r, y + sa2 * r);
        } else if (shape === 'cross') {
          out.push([x - ca * r, y - sa * r, x + ca * r, y + sa * r]);
          p.push(x + sa * r, y - ca * r, x - sa * r, y + ca * r);
        } else if (shape === 'diamond') {
          for (k = 0; k <= 4; k++) { th = a + k * PI / 2; p.push(x + Math.cos(th) * r, y + Math.sin(th) * r); }
        } else {
          n = Math.max(8, Math.ceil(TAU * r / 1.2));
          for (k = 0; k <= n; k++) { th = k / n * TAU; p.push(x + Math.cos(th) * r, y + Math.sin(th) * r); }
        }
        out.push(p);
      }
    }
    return out;
  };

  /* ---------- one spiral ---------- */
  E.spiral = function (f, o) {
    var out = [], sp = Math.max(1.5, o.spacing), wl = Math.max(1, o.wavelength), st = Math.min(1, wl / 10);
    var cx = f.w * (o.cx == null ? 0.5 : o.cx), cy = f.h * (o.cy == null ? 0.5 : o.cy);
    var maxR = Math.max(Math.hypot(cx, cy), Math.hypot(f.w - cx, cy), Math.hypot(cx, f.h - cy), Math.hypot(f.w - cx, f.h - cy));
    var A = o.amplitude * sp * 0.5, cut = o.cutoff || 0, th = 0, r = 0, ph = 0, cur = null, x, y, D, rr, guard = 0;
    while (r < maxR && guard++ < 4e6) {
      r = sp * th / TAU;
      x = cx + Math.cos(th) * r; y = cy + Math.sin(th) * r;
      th += st / Math.max(r, 1);
      ph += TAU / wl * st;
      if (!inside(f, x, y)) { if (cur) { out.push(cur); cur = null; } continue; }
      D = dark(f, x, y);
      if (D < cut) { if (cur) { out.push(cur); cur = null; } continue; }
      rr = r + Math.sin(ph) * A * D;
      if (!cur) cur = [];
      cur.push(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr);
    }
    if (cur) out.push(cur);
    return out;
  };

  /* ---------- nearest-neighbour grid ---------- */
  function Grid(xs, ys, n) {
    var i, minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (i = 0; i < n; i++) {
      if (xs[i] < minx) minx = xs[i]; if (xs[i] > maxx) maxx = xs[i];
      if (ys[i] < miny) miny = ys[i]; if (ys[i] > maxy) maxy = ys[i];
    }
    if (!n) { minx = miny = 0; maxx = maxy = 1; }
    var area = Math.max(1, (maxx - minx) * (maxy - miny));
    this.c = Math.max(0.5, Math.sqrt(area / Math.max(1, n)) * 1.5);
    this.minx = minx; this.miny = miny;
    this.cols = Math.floor((maxx - minx) / this.c) + 1; this.rows = Math.floor((maxy - miny) / this.c) + 1;
    this.b = new Array(this.cols * this.rows); this.xs = xs; this.ys = ys; this.alive = n;
    for (i = 0; i < n; i++) {
      var k = this.key(xs[i], ys[i]);
      (this.b[k] || (this.b[k] = [])).push(i);
    }
  }
  Grid.prototype.key = function (x, y) {
    return Math.floor((y - this.miny) / this.c) * this.cols + Math.floor((x - this.minx) / this.c);
  };
  Grid.prototype.kill = function (i) {
    var b = this.b[this.key(this.xs[i], this.ys[i])], j = b.indexOf(i);
    if (j >= 0) { b[j] = b[b.length - 1]; b.pop(); this.alive--; }
  };
  Grid.prototype.nearest = function (x, y) {
    if (this.alive <= 0) return -1;
    var gx = Math.min(this.cols - 1, Math.max(0, Math.floor((x - this.minx) / this.c)));
    var gy = Math.min(this.rows - 1, Math.max(0, Math.floor((y - this.miny) / this.c)));
    var best = -1, bd = Infinity, r, maxR = Math.max(this.cols, this.rows), xx, yy, b, i, j, d, self = this;
    function cell(xx, yy) {
      if (xx < 0 || yy < 0 || xx >= self.cols || yy >= self.rows) return;
      b = self.b[yy * self.cols + xx]; if (!b) return;
      for (i = 0; i < b.length; i++) {
        j = b[i]; d = (self.xs[j] - x) * (self.xs[j] - x) + (self.ys[j] - y) * (self.ys[j] - y);
        if (d < bd) { bd = d; best = j; }
      }
    }
    for (r = 0; r <= maxR; r++) {
      if (r === 0) cell(gx, gy);
      else {
        for (xx = gx - r; xx <= gx + r; xx++) { cell(xx, gy - r); cell(xx, gy + r); }
        for (yy = gy - r + 1; yy <= gy + r - 1; yy++) { cell(gx - r, yy); cell(gx + r, yy); }
      }
      if (best >= 0 && (r * this.c) * (r * this.c) >= bd) break;
    }
    return best;
  };

  /* ---------- scribble: weighted points joined into one line ---------- */
  E.scribble = function (f, o) {
    var rnd = rng(o.seed || 1), n = Math.max(10, o.points | 0), gm = o.gamma || 1;
    var xs = new Float32Array(n), ys = new Float32Array(n), c = 0, tries = 0, x, y, i, j, k;
    while (c < n && tries++ < n * 400) {
      x = rnd() * f.w; y = rnd() * f.h;
      if (rnd() < Math.pow(dark(f, x, y), gm)) { xs[c] = x; ys[c] = y; c++; }
    }
    n = c;
    if (n < 2) return [];
    if (o.style === 'dots') {
      var out = [], r = Math.max(0.3, o.dotR || 1), p, th;
      for (i = 0; i < n; i++) {
        p = [];
        for (k = 0; k <= 8; k++) { th = k / 8 * TAU; p.push(xs[i] + Math.cos(th) * r, ys[i] + Math.sin(th) * r); }
        out.push(p);
      }
      return out;
    }
    var g = new Grid(xs, ys, n), ord = new Int32Array(n), cur = 0;
    // start at the top-left-most point
    for (i = 1; i < n; i++) if (xs[i] + ys[i] < xs[cur] + ys[cur]) cur = i;
    for (i = 0; i < n; i++) { ord[i] = cur; g.kill(cur); if (i < n - 1) cur = g.nearest(xs[cur], ys[cur]); }
    function d(a, b) { return Math.hypot(xs[ord[a]] - xs[ord[b]], ys[ord[a]] - ys[ord[b]]); }
    var W = 60, pass, lo, hi, t;
    for (pass = 0; pass < 3; pass++) {
      for (i = 0; i < n - 3; i++) {
        for (j = i + 2; j < Math.min(n - 1, i + W); j++) {
          if (d(i, i + 1) + d(j, j + 1) > d(i, j) + d(i + 1, j + 1) + 1e-6) {
            lo = i + 1; hi = j;
            while (lo < hi) { t = ord[lo]; ord[lo] = ord[hi]; ord[hi] = t; lo++; hi--; }
          }
        }
      }
    }
    // the greedy tour leaves a few long jumps; lift the pen over them unless one line is wanted
    var mean = 0, res = [], path = [xs[ord[0]], ys[ord[0]]];
    for (i = 0; i < n - 1; i++) mean += d(i, i + 1);
    mean /= (n - 1);
    for (i = 1; i < n; i++) {
      if (!o.single && d(i - 1, i) > mean * 4.5) { res.push(path); path = []; }
      path.push(xs[ord[i]], ys[ord[i]]);
    }
    res.push(path);
    return res.filter(function (q) { return q.length >= 4; }).map(function (q) { return o.curvy && q.length >= 6 ? chaikin(chaikin(q)) : q; });
  };

  function chaikin(p) {
    var n = p.length / 2, out = [p[0], p[1]], i;
    for (i = 0; i < n - 1; i++) {
      out.push(p[2 * i] * 0.75 + p[2 * i + 2] * 0.25, p[2 * i + 1] * 0.75 + p[2 * i + 3] * 0.25,
               p[2 * i] * 0.25 + p[2 * i + 2] * 0.75, p[2 * i + 1] * 0.25 + p[2 * i + 3] * 0.75);
    }
    out.push(p[2 * n - 2], p[2 * n - 1]);
    return out;
  }

  /* ---------- flow lines ---------- */
  E.flow = function (f, o) {
    var w = f.w, h = f.h, sm = { w: w, h: h, g: boxBlur(new Float32Array(f.g), w, h, Math.max(1, o.soften || 3)) };
    var rnd = rng(o.seed || 1), sp = Math.max(2, o.spacing), out = [], maxLen = Math.max(4, o.length), cut = o.cutoff || 0.08;
    var fb = (o.angle || 0) * PI / 180, fbx = Math.cos(fb), fby = Math.sin(fb), across = !!o.across, x, y, sx, sy;
    function dir(x, y, px, py) {
      var gx = dark(sm, x + 1.5, y) - dark(sm, x - 1.5, y), gy = dark(sm, x, y + 1.5) - dark(sm, x, y - 1.5);
      var m = Math.hypot(gx, gy), vx, vy;
      if (m < 0.004) { vx = fbx; vy = fby; }
      else if (across) { vx = gx / m; vy = gy / m; }
      else { vx = -gy / m; vy = gx / m; }
      if (vx * px + vy * py < 0) { vx = -vx; vy = -vy; }
      return [vx, vy];
    }
    function trace(x, y, sgn) {
      var p = [], v = dir(x, y, fbx * sgn, fby * sgn), i;
      for (i = 0; i < maxLen; i++) {
        x += v[0]; y += v[1];
        if (!inside(f, x, y) || dark(f, x, y) < cut) break;
        p.push(x, y);
        v = dir(x, y, v[0], v[1]);
      }
      return p;
    }
    for (sy = sp / 2; sy < h; sy += sp) {
      for (sx = sp / 2; sx < w; sx += sp) {
        x = sx + (rnd() - 0.5) * sp; y = sy + (rnd() - 0.5) * sp;
        if (rnd() > dark(f, x, y) * (o.density == null ? 1 : o.density)) continue;
        var a = trace(x, y, 1), b = trace(x, y, -1), p = [], i;
        for (i = b.length - 2; i >= 0; i -= 2) p.push(b[i], b[i + 1]);
        p.push(x, y);
        for (i = 0; i < a.length; i++) p.push(a[i]);
        if (p.length >= 4) out.push(p);
      }
    }
    return out;
  };

  /* ---------- contours (marching squares) ---------- */
  E.contours = function (f, o) {
    var w = f.w, h = f.h, W = w + 2, H = h + 2, v = new Float32Array(W * H).fill(1), x, y, li, out = [];
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) v[(y + 1) * W + x + 1] = f.g[y * w + x];
    var N = W * H, levels = Math.max(1, o.levels | 0), lo = o.lo == null ? 0.15 : o.lo, hi = o.hi == null ? 0.85 : o.hi;
    var px = new Float32Array(2 * N), py = new Float32Array(2 * N), e1 = new Int32Array(2 * N), e2 = new Int32Array(2 * N);
    for (li = 0; li < levels; li++) {
      var L = levels === 1 ? (o.level == null ? 0.5 : o.level) : lo + (hi - lo) * li / (levels - 1);
      var sa = [], sb = [];
      e1.fill(0); e2.fill(0);
      var seg = function (a, b) {
        var s = sa.length + 1; sa.push(a); sb.push(b);
        if (!e1[a]) e1[a] = s; else e2[a] = s;
        if (!e1[b]) e1[b] = s; else e2[b] = s;
      };
      for (y = 0; y < H - 1; y++) {
        for (x = 0; x < W - 1; x++) {
          var i = y * W + x, tl = v[i], tr = v[i + 1], bl = v[i + W], brr = v[i + W + 1];
          var c = (tl < L ? 8 : 0) | (tr < L ? 4 : 0) | (brr < L ? 2 : 0) | (bl < L ? 1 : 0);
          if (c === 0 || c === 15) continue;
          var T = i, B = i + W, Lf = N + i, R = N + i + 1;
          // edge points (set every time; cheap and idempotent)
          if ((tl < L) !== (tr < L)) { px[T] = x + (L - tl) / (tr - tl); py[T] = y; }
          if ((bl < L) !== (brr < L)) { px[B] = x + (L - bl) / (brr - bl); py[B] = y + 1; }
          if ((tl < L) !== (bl < L)) { px[Lf] = x; py[Lf] = y + (L - tl) / (bl - tl); }
          if ((tr < L) !== (brr < L)) { px[R] = x + 1; py[R] = y + (L - tr) / (brr - tr); }
          switch (c) {
            case 1: case 14: seg(Lf, B); break;
            case 2: case 13: seg(B, R); break;
            case 3: case 12: seg(Lf, R); break;
            case 4: case 11: seg(T, R); break;
            case 6: case 9: seg(T, B); break;
            case 7: case 8: seg(T, Lf); break;
            case 5: seg(T, Lf); seg(B, R); break;
            case 10: seg(T, R); seg(Lf, B); break;
          }
        }
      }
      var used = new Uint8Array(sa.length), s, e, nx2, path, start;
      for (s = 0; s < sa.length; s++) {
        if (used[s]) continue;
        used[s] = 1; start = sa[s]; e = sb[s];
        path = [px[start] - 0.5, py[start] - 0.5, px[e] - 0.5, py[e] - 0.5];
        for (;;) {
          nx2 = e1[e] - 1; if (nx2 < 0 || used[nx2]) nx2 = e2[e] - 1;
          if (nx2 < 0 || used[nx2]) break;
          used[nx2] = 1; e = sa[nx2] === e ? sb[nx2] : sa[nx2];
          path.push(px[e] - 0.5, py[e] - 0.5);
        }
        out.push(path);
      }
    }
    return out;
  };

  /* ---------- centerline (thin, then trace the skeleton) ---------- */
  var DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [-1, -1, 0, 1, 1, 1, 0, -1]; // N NE E SE S SW W NW

  function thin(bin, w, h) {
    var pts = [], i, x, y;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) if (bin[y * w + x]) pts.push(y * w + x);
    var changed = true, step, del, keep, p, p2, p3, p4, p5, p6, p7, p8, p9, Bc, A;
    while (changed) {
      changed = false;
      for (step = 0; step < 2; step++) {
        del = []; keep = [];
        for (i = 0; i < pts.length; i++) {
          p = pts[i];
          p2 = bin[p - w]; p3 = bin[p - w + 1]; p4 = bin[p + 1]; p5 = bin[p + w + 1];
          p6 = bin[p + w]; p7 = bin[p + w - 1]; p8 = bin[p - 1]; p9 = bin[p - w - 1];
          Bc = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (Bc >= 2 && Bc <= 6) {
            A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
            if (A === 1 && (step === 0 ? (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0) : (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0))) {
              del.push(p); continue;
            }
          }
          keep.push(p);
        }
        for (i = 0; i < del.length; i++) bin[del[i]] = 0;
        if (del.length) changed = true;
        pts = keep;
      }
    }
    return pts;
  }

  E.centerline = function (f, o) {
    var w = f.w + 2, h = f.h + 2, bin = new Uint8Array(w * h), x, y, i, k, th = 1 - (o.threshold == null ? 0.5 : o.threshold);
    for (y = 0; y < f.h; y++) for (x = 0; x < f.w; x++) if (1 - f.g[y * f.w + x] > th) bin[(y + 1) * w + x + 1] = 1;
    var pts = thin(bin, w, h);
    // neighbour mask per pixel: a diagonal link is dropped when an orthogonal step reaches the same pixel
    var nb = new Uint8Array(w * h), deg = new Uint8Array(w * h), p, q, m, d;
    for (i = 0; i < pts.length; i++) {
      p = pts[i]; m = 0; d = 0;
      for (k = 0; k < 8; k++) {
        q = p + DX[k] + DY[k] * w;
        if (!bin[q]) continue;
        if ((k & 1) && (bin[p + DX[k]] || bin[p + DY[k] * w])) continue;
        m |= 1 << k; d++;
      }
      nb[p] = m; deg[p] = d;
    }
    // cluster touching junction pixels so a crossing is one point
    var cl = new Int32Array(w * h).fill(-1), cxs = [], cys = [], stack, cnt, sx, sy, c;
    for (i = 0; i < pts.length; i++) {
      p = pts[i];
      if (deg[p] < 3 || cl[p] >= 0) continue;
      c = cxs.length; stack = [p]; cl[p] = c; cnt = 0; sx = 0; sy = 0;
      while (stack.length) {
        q = stack.pop(); cnt++; sx += q % w; sy += (q / w) | 0;
        for (k = 0; k < 8; k++) {
          if (!(nb[q] & (1 << k))) continue;
          m = q + DX[k] + DY[k] * w;
          if (deg[m] >= 3 && cl[m] < 0) { cl[m] = c; stack.push(m); }
        }
      }
      cxs.push(sx / cnt); cys.push(sy / cnt);
    }
    var vis = new Uint8Array(w * h), raw = []; // raw: {p:[...], a:endKind, b:endKind, ca, cb}
    function pt(arr, p) { arr.push(p % w - 0.5, ((p / w) | 0) - 0.5); } // undo the 1px pad, pixel centre
    function walk(p, k) {
      var path = [], prev = p, cur = p + DX[k] + DY[k] * w, kk, nxt, guard = 0;
      vis[p] |= 1 << k; vis[cur] |= 1 << ((k + 4) & 7);
      if (cl[p] >= 0) path.push(cxs[cl[p]] - 0.5, cys[cl[p]] - 0.5); else pt(path, p);
      while (deg[cur] === 2 && cur !== p && guard++ < 1e7) {
        pt(path, cur);
        for (kk = 0; kk < 8; kk++) {
          if (!(nb[cur] & (1 << kk))) continue;
          nxt = cur + DX[kk] + DY[kk] * w;
          if (nxt !== prev) break;
        }
        if (kk === 8) break;
        vis[cur] |= 1 << kk; vis[nxt] |= 1 << ((kk + 4) & 7);
        prev = cur; cur = nxt;
      }
      if (cl[cur] >= 0) path.push(cxs[cl[cur]] - 0.5, cys[cl[cur]] - 0.5); else pt(path, cur);
      raw.push({ p: path, ca: cl[p], cb: cl[cur], da: deg[p], db: deg[cur] });
    }
    for (i = 0; i < pts.length; i++) {
      p = pts[i];
      if (deg[p] === 2) continue;
      for (k = 0; k < 8; k++) {
        if (!(nb[p] & (1 << k)) || (vis[p] & (1 << k))) continue;
        q = p + DX[k] + DY[k] * w;
        if (cl[p] >= 0 && cl[q] === cl[p]) { vis[p] |= 1 << k; vis[q] |= 1 << ((k + 4) & 7); continue; }
        walk(p, k);
      }
    }
    for (i = 0; i < pts.length; i++) { // closed loops with no junction
      p = pts[i];
      if (deg[p] !== 2 || vis[p]) continue;
      for (k = 0; k < 8; k++) if (nb[p] & (1 << k)) break;
      walk(p, k);
    }
    // trim stray hairs: a short branch that ends in the open
    var spur = o.spur || 0, paths = [], ends = [], r;
    function plen(a) { var s = 0, j; for (j = 2; j < a.length; j += 2) s += Math.hypot(a[j] - a[j - 2], a[j + 1] - a[j - 1]); return s; }
    for (i = 0; i < raw.length; i++) {
      r = raw[i];
      if (spur && ((r.da === 1 && r.cb >= 0) || (r.db === 1 && r.ca >= 0)) && plen(r.p) < spur) continue;
      paths.push(r.p); ends.push([r.ca, r.cb]);
    }
    if (o.join === false) return paths;
    // at each crossing, pair up the branches that run straightest through it
    var byC = {}, link = new Int32Array(paths.length * 2).fill(-1), e, list, a, b, best, bi, bj, dt, dirs;
    for (i = 0; i < paths.length; i++) for (e = 0; e < 2; e++) {
      if (ends[i][e] >= 0 && !(ends[i][0] === ends[i][1] && e === 1 && paths[i].length <= 4)) (byC[ends[i][e]] || (byC[ends[i][e]] = [])).push(i * 2 + e);
    }
    function endDir(id) { // unit vector pointing out of the path at that end
      var pp = paths[id >> 1], n = pp.length / 2, back = Math.min(n - 1, 6), ax, ay, bx, by, mm;
      if (id & 1) { ax = pp[2 * (n - 1 - back)]; ay = pp[2 * (n - 1 - back) + 1]; bx = pp[2 * n - 2]; by = pp[2 * n - 1]; }
      else { ax = pp[2 * back]; ay = pp[2 * back + 1]; bx = pp[0]; by = pp[1]; }
      mm = Math.hypot(bx - ax, by - ay) || 1;
      return [(bx - ax) / mm, (by - ay) / mm];
    }
    for (c in byC) {
      list = byC[c]; dirs = list.map(endDir);
      var free = list.map(function () { return true; }), minDot = list.length === 2 ? 2 : (o.bend == null ? -0.5 : o.bend);
      for (;;) {
        best = minDot; bi = -1;
        for (a = 0; a < list.length; a++) if (free[a]) for (b = a + 1; b < list.length; b++) if (free[b] && (list[a] >> 1) !== (list[b] >> 1)) {
          dt = dirs[a][0] * dirs[b][0] + dirs[a][1] * dirs[b][1];
          if (dt < best) { best = dt; bi = a; bj = b; }
        }
        if (bi < 0) break;
        free[bi] = free[bj] = false; link[list[bi]] = list[bj]; link[list[bj]] = list[bi];
      }
    }
    var done = new Uint8Array(paths.length), out = [], id, chain, guard;
    function append(chain, pp, rev) {
      var n = pp.length / 2, j, s = chain.length ? 1 : 0;
      if (rev) for (j = n - 1 - s; j >= 0; j--) chain.push(pp[2 * j], pp[2 * j + 1]);
      else for (j = s; j < n; j++) chain.push(pp[2 * j], pp[2 * j + 1]);
    }
    function run(startId) { // startId: the end we enter the first path from
      chain = []; id = startId; guard = 0;
      while (id >= 0 && !done[id >> 1] && guard++ < 1e6) {
        done[id >> 1] = 1;
        append(chain, paths[id >> 1], (id & 1) === 1);
        id = link[id ^ 1];
      }
      out.push(chain);
    }
    for (i = 0; i < paths.length; i++) { // open chains first, from their loose ends
      if (done[i]) continue;
      if (link[2 * i] < 0) run(2 * i); else if (link[2 * i + 1] < 0) run(2 * i + 1);
    }
    for (i = 0; i < paths.length; i++) if (!done[i]) run(2 * i); // rings
    return out;
  };

  /* ---------- tidy: smooth, simplify, filter, order ---------- */
  function smooth(p, iters) {
    var n = p.length / 2, closed, it, q, i, a, b;
    if (n < 3) return p;
    closed = Math.abs(p[0] - p[2 * n - 2]) < 1e-6 && Math.abs(p[1] - p[2 * n - 1]) < 1e-6;
    for (it = 0; it < iters; it++) {
      q = p.slice();
      for (i = closed ? 0 : 1; i < (closed ? n - 1 : n - 1); i++) {
        a = i === 0 ? n - 2 : i - 1; b = i + 1;
        q[2 * i] = (p[2 * a] + 2 * p[2 * i] + p[2 * b]) / 4;
        q[2 * i + 1] = (p[2 * a + 1] + 2 * p[2 * i + 1] + p[2 * b + 1]) / 4;
      }
      if (closed) { q[2 * n - 2] = q[0]; q[2 * n - 1] = q[1]; }
      p = q;
    }
    return p;
  }

  function rdp(p, eps) {
    var n = p.length / 2;
    if (n < 3 || eps <= 0) return p;
    var keep = new Uint8Array(n), st = [0, n - 1], a, b, i, md, mi, ax, ay, bx, by, dx, dy, L, d, t, out = [];
    keep[0] = keep[n - 1] = 1;
    while (st.length) {
      b = st.pop(); a = st.pop();
      ax = p[2 * a]; ay = p[2 * a + 1]; bx = p[2 * b]; by = p[2 * b + 1]; dx = bx - ax; dy = by - ay; L = dx * dx + dy * dy;
      md = 0; mi = -1;
      for (i = a + 1; i < b; i++) {
        if (L < 1e-12) d = Math.hypot(p[2 * i] - ax, p[2 * i + 1] - ay);
        else {
          t = ((p[2 * i] - ax) * dx + (p[2 * i + 1] - ay) * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
          d = Math.hypot(p[2 * i] - ax - t * dx, p[2 * i + 1] - ay - t * dy);
        }
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps) { keep[mi] = 1; st.push(a, mi, mi, b); }
    }
    for (i = 0; i < n; i++) if (keep[i]) out.push(p[2 * i], p[2 * i + 1]);
    return out;
  }

  function pathLen(p) {
    var s = 0, i;
    for (i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    return s;
  }
  E.pathLen = pathLen;

  function order(paths) {
    var n = paths.length;
    if (n < 2) return paths;
    var xs = new Float32Array(2 * n), ys = new Float32Array(2 * n), i, p, m;
    for (i = 0; i < n; i++) {
      p = paths[i]; m = p.length;
      xs[2 * i] = p[0]; ys[2 * i] = p[1]; xs[2 * i + 1] = p[m - 2]; ys[2 * i + 1] = p[m - 1];
    }
    var g = new Grid(xs, ys, 2 * n), out = [], x = 0, y = 0, id, q, j;
    for (i = 0; i < n; i++) {
      id = g.nearest(x, y);
      if (id < 0) break;
      g.kill(id); g.kill(id ^ 1);
      p = paths[id >> 1];
      if (id & 1) { q = new Array(p.length); for (j = 0; j < p.length; j += 2) { q[j] = p[p.length - 2 - j]; q[j + 1] = p[p.length - 1 - j]; } p = q; }
      out.push(p); x = p[p.length - 2]; y = p[p.length - 1];
    }
    return out;
  }

  E.tidy = function (paths, f, o) {
    o = o || {};
    var out = [], i, j, p, minLen = o.minLen || 0;
    for (i = 0; i < paths.length; i++) {
      p = paths[i];
      if (p.length < 4) continue;
      if (o.smooth) p = smooth(p, o.smooth);
      if (o.simplify) p = rdp(p, o.simplify);
      for (j = 0; j < p.length; j += 2) {
        p[j] = p[j] < 0 ? 0 : p[j] > f.w ? f.w : p[j];
        p[j + 1] = p[j + 1] < 0 ? 0 : p[j + 1] > f.h ? f.h : p[j + 1];
      }
      if (p.length < 4 || pathLen(p) < Math.max(minLen, 0.01)) continue;
      out.push(p);
    }
    return o.order === false ? out : order(out);
  };

  E.stats = function (paths) {
    var pts = 0, draw = 0, travel = 0, i, p, lx = 0, ly = 0;
    for (i = 0; i < paths.length; i++) {
      p = paths[i]; pts += p.length / 2; draw += pathLen(p);
      travel += Math.hypot(p[0] - lx, p[1] - ly); lx = p[p.length - 2]; ly = p[p.length - 1];
    }
    return { paths: paths.length, points: pts, draw: draw, travel: travel };
  };

  /* ---------- writers ---------- */
  function num(v) { return (Math.round(v * 100) / 100).toString(); }

  /* widthIn: finished width in inches. 72 units per inch, with width and height stated in inches,
     so the size is the same whichever way the importing program reads units.
     All strokes go in one compound path: one layer in Design Space, every subpath left open. */
  E.toSVG = function (paths, f, o) {
    var s = o.widthIn * 72 / f.w, W = o.widthIn * 72, H = f.h * s, d = [], i, j, p, n, seg;
    for (i = 0; i < paths.length; i++) {
      p = paths[i]; n = p.length;
      seg = 'M' + num(p[0] * s) + ' ' + num(p[1] * s);
      for (j = 2; j < n; j += 2) seg += 'L' + num(p[j] * s) + ' ' + num(p[j + 1] * s);
      if (o.retrace) for (j = n - 4; j >= 0; j -= 2) seg += 'L' + num(p[j] * s) + ' ' + num(p[j + 1] * s);
      d.push(seg);
    }
    var sw = num((o.penMm || 0.4) / 25.4 * 72);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + num(o.widthIn) + 'in" height="' + num(H / 72) + 'in" viewBox="0 0 ' + num(W) + ' ' + num(H) + '">\n' +
      '<title>' + (o.title || 'Pen Lines') + '</title>\n' +
      '<path fill="none" stroke="' + (o.color || '#000000') + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round" d="' + d.join('') + '"/>\n' +
      '</svg>\n';
  };

  /* DXF R12, inches, y up. One POLYLINE per stroke. */
  E.toDXF = function (paths, f, o) {
    var s = o.widthIn / f.w, H = f.h * s, out = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '1', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'], i, j, p;
    for (i = 0; i < paths.length; i++) {
      p = paths[i];
      out.push('0', 'POLYLINE', '8', 'PEN', '66', '1', '70', '0');
      for (j = 0; j < p.length; j += 2) out.push('0', 'VERTEX', '8', 'PEN', '10', (p[j] * s).toFixed(4), '20', (H - p[j + 1] * s).toFixed(4));
      out.push('0', 'SEQEND');
    }
    out.push('0', 'ENDSEC', '0', 'EOF');
    return out.join('\n') + '\n';
  };

  E.run = function (mode, f, o) { return E[mode](f, o); };

  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  else root.PenEngine = E;
})(typeof window !== 'undefined' ? window : this);
