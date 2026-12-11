// Polyglot Word Web: finding routes between two or three words. Pure functions, no page code,
// so the same file runs in the browser and in node tests. A node is any object with
// .id, .rank and .links = [{n, rel}].
(function () {
'use strict';
var R = {};
var now = (typeof performance !== 'undefined' && performance.now) ? function () { return performance.now(); } : function () { return Date.now(); };
function pop(n) { return n.rank || 1e5; }

// breadth-first search: distance table {id: steps} from src to every word it can reach
R.bfs = function (src) {
  var d = {}, q = [src]; d[src.id] = 0;
  for (var i = 0; i < q.length; i++) q[i].links.forEach(function (l) { if (d[l.n.id] == null) { d[l.n.id] = d[q[i].id] + 1; q.push(l.n); } });
  return d;
};

// the same walk, also counting the shortest routes: ways[id] = how many shortest routes reach id from src
R.bfsCount = function (src) {
  var d = {}, ways = {}, q = [src]; d[src.id] = 0; ways[src.id] = 1;
  for (var i = 0; i < q.length; i++) {
    var u = q[i];
    for (var j = 0; j < u.links.length; j++) {
      var v = u.links[j].n;
      if (d[v.id] == null) { d[v.id] = d[u.id] + 1; ways[v.id] = ways[u.id]; q.push(v); }
      else if (d[v.id] === d[u.id] + 1) ways[v.id] += ways[u.id];
    }
  }
  return { d: d, ways: ways, order: q };
};

function finish(stats, t0, kind, ends) {
  stats.ms = now() - t0;
  R.last = { ms: stats.ms, passes: stats.passes, visited: stats.visited, kind: kind, ends: ends.map(function (n) { return n.id; }) };
  return stats;
}

// two words: every shortest route, counted and listed (up to 8, common words first)
R.computeBridge = function (nodes, a, b) {
  var t0 = now();
  var dA = R.bfs(a), dB = R.bfs(b), d = dA[b.id];
  var stats = { ms: 0, passes: 2, visited: Object.keys(dA).length + Object.keys(dB).length };
  if (d == null) { finish(stats, t0, 2, [a, b]); return { kind: 2, a: a, b: b, ends: [a, b], d: null, dA: dA, dB: dB, count: 0, paths: [], stats: stats }; }
  var ways = {}; ways[a.id] = 1;
  var layers = [];
  nodes.forEach(function (n) { if (dA[n.id] != null && dB[n.id] != null && dA[n.id] + dB[n.id] === d) (layers[dA[n.id]] = layers[dA[n.id]] || []).push(n); });
  for (var k = 1; k <= d; k++) layers[k].forEach(function (n) { ways[n.id] = 0; n.links.forEach(function (l) { if (dA[l.n.id] === k - 1 && ways[l.n.id]) ways[n.id] += ways[l.n.id]; }); });
  var paths = [];
  (function walk(n, acc) {
    if (paths.length >= 8) return;
    if (n === b) { paths.push(acc.concat(n)); return; }
    n.links.filter(function (l) { return dA[l.n.id] === dA[n.id] + 1 && dB[l.n.id] === dB[n.id] - 1; })
      .sort(function (x, y) { return pop(x.n) - pop(y.n); })
      .forEach(function (l) { walk(l.n, acc.concat(n)); });
  })(a, []);
  finish(stats, t0, 2, [a, b]);
  return { kind: 2, a: a, b: b, ends: [a, b], d: d, dA: dA, dB: dB, count: ways[b.id] || 0, paths: paths, stats: stats };
};

// every cheapest way to cost: T[v] = min over seeds m of (d(v, m) + seed cost of m).
// Dial's algorithm: unit edges, so costs are small whole numbers and a bucket per cost is enough.
function multiSource(seedCost, nodeById) {
  var cost = {}, buckets = [], ids = Object.keys(seedCost), i, c;
  for (i = 0; i < ids.length; i++) {
    c = seedCost[ids[i]]; cost[ids[i]] = c;
    (buckets[c] = buckets[c] || []).push(nodeById[ids[i]]);
  }
  for (c = 0; c < buckets.length; c++) {
    var b = buckets[c]; if (!b) continue;
    for (i = 0; i < b.length; i++) {
      var u = b[i];
      if (cost[u.id] !== c) continue; // stale entry: reached cheaper by another seed
      for (var j = 0; j < u.links.length; j++) {
        var v = u.links[j].n;
        if (cost[v.id] == null || cost[v.id] > c + 1) { cost[v.id] = c + 1; (buckets[c + 1] = buckets[c + 1] || []).push(v); }
      }
    }
  }
  return cost;
}

// legs from end X (distance table dX) to the meeting word m (distance table dm): up to `max`
// shortest routes, common words first
function legs(X, m, dX, dm, max) {
  var out = [];
  (function walk(v, acc) {
    if (out.length >= max) return;
    if (v === m) { out.push(acc.concat(v)); return; }
    v.links.filter(function (l) { return dX[l.n.id] === dX[v.id] + 1 && dm[l.n.id] === dm[v.id] - 1; })
      .sort(function (x, y) { return pop(x.n) - pop(y.n); })
      .forEach(function (l) { walk(l.n, acc.concat(v)); });
  })(X, []);
  return out;
}

// three words: the cheapest tree that joins them. S = fewest steps in all; a meeting word m is any
// word where dA + dB + dC is S; ways = wA[m] * wB[m] * wC[m] summed over the meeting words.
R.computeTriple = function (nodes, a, b, c) {
  var t0 = now(), ends = [a, b, c];
  var runs = ends.map(R.bfsCount);
  var dist = runs.map(function (r) { return r.d; }), ways = runs.map(function (r) { return r.ways; });
  var stats = { ms: 0, passes: 3, visited: runs[0].order.length + runs[1].order.length + runs[2].order.length };
  var pair = { ab: dist[0][b.id], ac: dist[0][c.id], bc: dist[1][c.id] };
  var web = { kind: 3, ends: ends, dist: dist, ways: ways, pair: pair, S: null, meets: [], count: 0, trees: [], line: null, T: null, apart: null, stats: stats };
  if (pair.ab == null || pair.ac == null || pair.bc == null) {
    web.apart = pair.ab != null ? 2 : pair.ac != null ? 1 : pair.bc != null ? 0 : 'all';
    finish(stats, t0, 3, ends);
    return web;
  }
  var S = Infinity, meets = [], i, v;
  for (i = 0; i < nodes.length; i++) {
    v = nodes[i];
    var x = dist[0][v.id], y = dist[1][v.id], z = dist[2][v.id];
    if (x == null || y == null || z == null) continue;
    var s = x + y + z;
    if (s < S) { S = s; meets = [v]; } else if (s === S) meets.push(v);
  }
  meets.sort(function (p, q) { return pop(p) - pop(q); });
  web.S = S; web.meets = meets;
  var count = 0;
  meets.forEach(function (m) { count += ways[0][m.id] * ways[1][m.id] * ways[2][m.id]; });
  web.count = count;

  // does one end lie on the way between the other two?
  var pd = function (p, q) { return p === q ? 0 : (p + q === 1 ? pair.ab : p + q === 2 ? pair.ac : pair.bc); };
  for (i = 0; i < 3; i++) {
    var j = (i + 1) % 3, k = (i + 2) % 3;
    if (j > k) { var t = j; j = k; k = t; }
    if (pd(j, i) + pd(i, k) === pd(j, k)) { web.line = { hub: i, left: j, right: k }; break; }
  }

  // list up to 8 trees: up to 3 per meeting word, round robin over the meeting words
  var perM = {};
  function treesOf(m) {
    if (perM[m.id]) return perM[m.id];
    var dm = R.bfs(m); stats.passes++; stats.visited += Object.keys(dm).length;
    var L = ends.map(function (e, ei) { return legs(e, m, dist[ei], dm, 3); });
    var combos = [], maxS = L[0].length + L[1].length + L[2].length;
    for (var s2 = 0; s2 <= maxS; s2++)
      for (var p = Math.min(s2, L[0].length - 1); p >= 0; p--)
        for (var q = Math.min(s2 - p, L[1].length - 1); q >= 0; q--) {
          var r = s2 - p - q;
          if (r >= 0 && r < L[2].length) combos.push([p, q, r]);
        }
    perM[m.id] = combos.slice(0, 3).map(function (cb) { return { m: m, legs: [L[0][cb[0]], L[1][cb[1]], L[2][cb[2]]] }; });
    return perM[m.id];
  }
  var trees = [];
  for (var round = 0; round < 3 && trees.length < 8; round++)
    for (i = 0; i < meets.length && trees.length < 8; i++) {
      var tl = treesOf(meets[i]);
      if (tl[round]) trees.push(tl[round]);
    }
  web.trees = trees;

  // T[i][v]: the fewest steps of a tree that joins all three words and passes through v while
  // reaching word i first: d(v, m) + the other two ends' distances to m, minimised over m
  var byId = {};
  nodes.forEach(function (n) { byId[n.id] = n; });
  web.T = [0, 1, 2].map(function (e) {
    var j2 = (e + 1) % 3, k2 = (e + 2) % 3, seeds = {};
    for (var q2 = 0; q2 < nodes.length; q2++) {
      var id = nodes[q2].id;
      if (dist[j2][id] != null && dist[k2][id] != null) seeds[id] = dist[j2][id] + dist[k2][id];
    }
    stats.passes++;
    return multiSource(seeds, byId);
  });
  finish(stats, t0, 3, ends);
  return web;
};

// is word v inside the drawn web, allowing k extra steps (the Detours buttons)?
R.inView = function (web, v, k) {
  if (web.kind === 2) {
    if (web.d == null) return false;
    var a = web.dA[v.id], b = web.dB[v.id];
    return a != null && b != null && a + b <= web.d + k;
  }
  if (web.S == null) return false;
  var best = Infinity;
  for (var i = 0; i < 3; i++) {
    var di = web.dist[i][v.id], t = web.T[i][v.id];
    if (di != null && t != null && di + t < best) best = di + t;
  }
  return best <= web.S + k;
};

function edgeKey(p, q) { return p.id < q.id ? p.id + '\u0001' + q.id : q.id + '\u0001' + p.id; }
R.edgeKey = edgeKey;

// the words and edges of route i (a path, or a tree of three legs)
R.routeOf = function (web, i) {
  var legsList, line, ids = {}, edges = {};
  if (web.kind === 2) {
    var p = web.paths[i]; if (!p) return null;
    legsList = [p]; line = p;
  } else {
    var t = web.trees[i]; if (!t) return null;
    legsList = t.legs; line = null;
    if (web.line) {
      var h = web.line;
      line = t.legs[h.left].concat(t.legs[h.right].slice(0, -1).reverse());
    }
  }
  legsList.forEach(function (leg) {
    leg.forEach(function (n, x) { ids[n.id] = 1; if (x) edges[edgeKey(leg[x - 1], n)] = 1; });
  });
  return { legs: legsList, line: line, ids: ids, edges: edges };
};

if (typeof window !== 'undefined') { window.PWWUI = window.PWWUI || {}; window.PWWUI.routes = R; }
if (typeof module !== 'undefined' && module.exports) module.exports = R;
})();
