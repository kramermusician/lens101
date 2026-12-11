// Polyglot Word Web: the page. Loads data/<lang>.js on demand (script tags, so file:// works),
// builds the search index, draws the panel and the map. Language-specific parts are in lang-*.js.
(function () {
'use strict';
var P = window.PWWUI, esc = P.esc, fold = P.fold, meanings = P.meanings, num = P.num, R = P.routes;
// picker order; a language whose js/lang-<xx>.js did not load is left out rather than breaking the page
var ORDER = ['en', 'fr', 'es', 'ko', 'zh', 'ja', 'sr', 'el'].filter(function (c) { return P.langs[c]; });
document.querySelectorAll('#langs button').forEach(function (b) { if (ORDER.indexOf(b.getAttribute('data-l')) < 0) b.style.display = 'none'; });
var NUM_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
// every number the layout uses, in one place; the About page prints these, so they cannot go stale
var FORCE = { rep: { local: 2600, all: 900 }, len: { local: 105, all: 46 }, spring: .09, pull: { local: .02, all: .012 }, cell: { local: 400, all: 240 },
  damp: .82, cap: 30, cool: .985, stop: .012, warm: { local: 160, all: 60 }, floor: .12, reheat: .35, colPull: .004, aim: .05,
  stepPx: 190, minSpan: 500, labelAllMax: 120 };
// About table: languages whose adjectives conjugate like verbs count them in the verbs column
// (a language file can say so with adjVerbs: true), and languages with no forms show a dash (noForms: true)
function adjVerbs(c) { var Lg = P.langs[c]; return Lg.adjVerbs != null ? !!Lg.adjVerbs : c === 'ko'; }
function noForms(c) { var Lg = P.langs[c]; return Lg.noForms != null ? !!Lg.noForms : c === 'zh'; }
// "French, Spanish and Korean"
function andList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
var LATIN_FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif';

// ---------- settings that outlive the page ----------
function load(k) { try { return localStorage.getItem('pww.' + k); } catch (e) { return null; } }
function save(k, v) { try { localStorage.setItem('pww.' + k, v); } catch (e) {} }

var params = new URLSearchParams(location.search);
// dev only: ?data=/some/folder/ points the page at other data files (fixtures)
var DATA = params.get('data') || 'data/';
if (DATA && !/\/$/.test(DATA)) DATA += '/';

var POS_LABEL = { verb: 'verb', noun: 'noun', adj: 'adjective', adv: 'adverb', expr: 'expression' };
var REL_LABEL = { near: 'close in meaning', opposite: 'opposite', family: 'same family', theme: 'same topic' };
var REL_ORDER = ['near', 'opposite', 'family', 'theme'];
var css = getComputedStyle(document.documentElement);
function cv(n) { return css.getPropertyValue('--' + n).trim(); }
var POS_COLOR = { verb: cv('verb'), noun: cv('noun'), adj: cv('adj'), adv: cv('adv'), expr: cv('expr') };
var REL_COLOR = { near: cv('near'), opposite: cv('opposite'), family: cv('family'), theme: cv('theme') };
P.POS_COLOR = POS_COLOR;

// ---------- loading ----------
// S[code] = {status: loading | ok | missing | empty, D, byId, INDEX, allWarm, waiting}
var S = {};
function addScript(src, ok, fail) {
  var s = document.createElement('script');
  s.src = src; s.charset = 'utf-8';
  s.onload = ok; s.onerror = fail;
  document.head.appendChild(s);
}
function ensure(code, cb) {
  var st = S[code];
  if (st && st.status !== 'loading') { if (cb) cb(st); return; }
  if (st) { if (cb) st.waiting.push(cb); return; }
  st = S[code] = { status: 'loading', waiting: cb ? [cb] : [] };
  function done() { var w = st.waiting; st.waiting = []; w.forEach(function (f) { f(st); }); }
  addScript(DATA + code + '.js?v=202612111226', function () { prepare(code, st); done(); }, function () { st.status = 'missing'; done(); });
}
function prepare(code, st) {
  var D = window.PWW && window.PWW[code], Lg = P.langs[code];
  if (!D || !D.nodes) { st.status = 'missing'; return; }
  if (!D.nodes.length || (D.meta && D.meta.authored === 0)) { st.status = 'empty'; st.D = D; return; }
  D.meta = D.meta || {};
  var byId = {}, INDEX = [];
  // start the dots spread over an area that grows with the word count, so the first layout steps are cheap
  var SPREAD = Math.max(900, Math.sqrt(D.nodes.length) * 48);
  D.nodes.forEach(function (n) { byId[n.id] = n; n.links = []; n.x = (Math.random() - .5) * SPREAD; n.y = (Math.random() - .5) * SPREAD; n.vx = 0; n.vy = 0; });
  D.edges = D.edges || [];
  D.edges.forEach(function (e) {
    var a = byId[e[0]], b = byId[e[1]];
    if (!a || !b) return;
    a.links.push({ n: b, rel: e[2], out: true });
    b.links.push({ n: a, rel: e[2], out: false });
  });
  // search index: the word, its forms (and romanization or pinyin), then each English meaning
  D.nodes.forEach(function (n) {
    Lg.keys(n, function (e) { if (e.k) { e.n = n; INDEX.push(e); } });
    if (Lg.glossSearch !== false) meanings(n.g).forEach(function (m, i) { INDEX.push({ k: m, n: n, how: 2, pos: i }); });
  });
  st.status = 'ok'; st.D = D; st.byId = byId; st.INDEX = INDEX;
  addCrossKeys(code);
}
// a language can ask (crossSearch: true) to be found by the same word's spelling in the other languages:
// typing 你好 in English finds hello. Runs once cross.js and the language are both loaded.
function addCrossKeys(code) {
  var st = S[code], Lg = P.langs[code];
  if (!CROSS || !st || st.status !== 'ok' || !Lg || !Lg.crossSearch || st.crossKeyed) return;
  st.crossKeyed = true;
  var own = {};
  st.INDEX.forEach(function (e) { if (e.how < 2) (own[e.n.id] = own[e.n.id] || {})[e.k] = 1; });
  st.D.nodes.forEach(function (n) {
    var list = CROSS[code + ':' + n.id], have = own[n.id] || {};
    if (!list) return;
    list.forEach(function (p) {
      var head = p[1].split('|')[0], k = fold(head);
      if (!k || have[k]) return;
      have[k] = 1;
      st.INDEX.push({ k: k, n: n, how: 1, pen: .3, via: (P.langs[p[0]] ? P.langs[p[0]].en : p[0]) + ': ' + head });
    });
  });
  if (code === lang) INDEX = st.INDEX;
}

// cross.js: the same concept across languages
var CROSS = null; // {"fr:maison|n": [["es","casa|n"], ...]}
addScript(DATA + 'cross.js?v=202612111226', function () {
  var C = window.PWW && window.PWW.cross;
  if (!C || !C.groups) return;
  CROSS = {};
  C.groups.forEach(function (g) {
    (g.ids || []).forEach(function (a) {
      var list = CROSS[a] = CROSS[a] || [];
      g.ids.forEach(function (b) {
        if (b.slice(0, 3) === a.slice(0, 3)) return;
        var c = b.indexOf(':'), pair = [b.slice(0, c), b.slice(c + 1)];
        if (!list.some(function (p) { return p[0] === pair[0] && p[1] === pair[1]; })) list.push(pair);
      });
    });
  });
  Object.keys(S).forEach(addCrossKeys);
  if (current) renderPanel();
}, function () { CROSS = null; });
P.crossOf = function (code, id) { return CROSS ? (CROSS[code + ':' + id] || []).slice() : []; };
P.crossReady = function () { return !!CROSS; };

// ---------- current language ----------
var lang = null, L = null, ST = null, D = null, byId = {}, INDEX = [];
var current = null, history = [], token = 0;
var panel = document.getElementById('panel');
var box = document.getElementById('search');

// Korean romanization and Chinese pinyin: one on/off button beside the head word, remembered per language
function secOn() { if (L && L.toggleCycle) return !!L.toggleState(); return load('sec.' + lang) !== '0'; }
function applySec() {
  document.body.classList.toggle('nosec', !!(L && L.toggle) && !secOn());
  var b = document.getElementById('secToggle');
  if (b && L && L.toggle) { b.textContent = L.toggleText ? L.toggleText(secOn()) : L.toggle + (secOn() ? ' on' : ' off'); b.className = secOn() ? 'on' : ''; b.title = L.toggleTitle ? L.toggleTitle(secOn()) : (secOn() ? 'Hide ' : 'Show ') + L.toggle.toLowerCase(); }
}
function toggleSec() {
  if (L && L.toggleCycle) { if (L.onToggle) L.onToggle(); applySec(); }
  else { save('sec.' + lang, secOn() ? '0' : '1'); applySec(); if (L && L.onToggle) L.onToggle(secOn()); }
  if (mode === 'bridge' && bridge) renderWebPanel(true); else if (current) renderPanel(true);
}

function setUrlLang(code) {
  try {
    var p = new URLSearchParams(location.search);
    p.set('lang', code); p.delete('q');
    history_.replaceState(null, '', location.pathname + '?' + p.toString() + location.hash);
  } catch (e) {}
}
var history_ = window.history;

// switch language; then open: {id} a word id, {q} the best match for typed text, {about} the About view
function setLang(code, then) {
  then = then || {};
  if (ORDER.indexOf(code) < 0) code = ORDER[0];
  var my = ++token;
  lang = code; L = P.langs[code]; save('lang', code);
  document.querySelectorAll('#langs button').forEach(function (b) { b.className = b.getAttribute('data-l') === code ? 'on' : ''; });
  document.documentElement.lang = L.htmlLang;
  document.body.className = 'lang-' + code;
  setUrlLang(code);
  // clear the old web off the screen right away
  current = null; history = []; view = []; bridge = null; if (mode === 'bridge') mode = 'local'; viewEdges = []; hover = null; drag = null; D = null; byId = {}; INDEX = [];
  document.getElementById('back').disabled = true;
  box.placeholder = L.placeholder; box.value = ''; sug.style.display = 'none';
  if (!S[code] || S[code].status === 'loading') panel.innerHTML = '<p class="empty">Loading ' + esc(L.name) + '&hellip;</p>';
  document.getElementById('stats').textContent = '';
  applySec();
  ensure(code, function (st) {
    if (my !== token) return;
    activate(st, then);
  });
  if (my === token && !D) ST = S[code];
}
function activate(st, then) {
  ST = st;
  D = st.status === 'ok' ? st.D : null;
  // first visit: English opens first, and French stands in when English is not built
  if (!D && then.fallback) { var fb = then.fallback; then.fallback = null; setLang(fb, then); return; }
  byId = st.byId || {}; INDEX = st.INDEX || [];
  started = false; camTo = null;
  box.disabled = !D; document.getElementById('random').disabled = !D;
  applySec();
  legend();
  if (!D) {
    panel.innerHTML = notBuiltHtml(st);
    document.getElementById('depthWrap').style.display = 'none';
    if (then.about) showAbout(true);
    return;
  }
  document.getElementById('stats').textContent = num(D.meta.nodes || D.nodes.length) + ' words · ' + num(D.meta.links || D.edges.length) + ' links';
  var ids = then.ids || (then.id ? [then.id] : []);
  if (ids.length >= 2) {
    var hn = ids.map(function (i) { return byId[i]; });
    if (hn.every(Boolean)) { modeButtons(); startWeb(hn, true, then.sel); return; }
  }
  var pw = then.q && parseWords(then.q);
  if (pw && !pw.msg && pw.nodes.length >= 2 && pw.nodes.every(Boolean)) { startWeb(pw.nodes, true); return; }
  var start = ids.length ? byId[ids[0]] : null;
  if (!start && then.q) { var hit = find(then.q)[0]; if (hit) start = hit.n; }
  if (start) go(start, true);
  else { renderPanel(); mode = 'all'; setMode('all'); }
  if (then.about) showAbout(true);
  else if (!start && !aboutOn) box.focus();
}
function notBuiltHtml(st) {
  return '<p class="empty">' + L.en + ' (' + esc(L.name) + ') is not built yet.' +
    (st.status === 'empty' ? ' Its data file is there, but no words have been written for it so far.' : ' Its data file, <code>data/' + lang + '.js</code>, is not in the folder.') +
    '<br><br>When its words are ready, <code>python3 langs/' + lang + '/build/build_data.py</code> makes the file, and this page picks it up the next time it opens.<br><br>' +
    ORDER.filter(function (c) { return c !== lang; }).map(function (c) { return '<span class="chip" data-switch="' + c + '">' + esc(P.langs[c].name) + '</span>'; }).join(' ') + '</p>';
}

// ---------- search ----------
function find(q) {
  var t0 = Date.now();
  var raw = String(q || '');
  q = fold(raw);
  if (L.strip) q = q.replace(L.strip, '');
  if (!q) return [];
  var qs = { '': q, n: q.replace(/[\s\-'’·.]/g, '') };
  if (L.query) Object.keys(L.query).forEach(function (m) { qs[m] = L.query[m](raw); });
  var han = /\p{Script=Han}/u.test(qs.n);
  var best = {};
  function add(e, score) {
    var b = best[e.n.id];
    if (!b || score < b.s) best[e.n.id] = { e: e, s: score };
  }
  var wordStart = new RegExp('(^|[ \'-])' + P.reEsc(q));
  INDEX.forEach(function (e) {
    // common words first inside each tier: tie runs from 0 (very common) up to .9
    var f = e.n.f || 0, tie = e.n.rank ? Math.min(.5, e.n.rank / 1000) : .9 / (1 + Math.log(1 + f));
    if (e.how < 2) {
      // the word itself, one of its forms, then words that start with what was typed
      var k = qs[e.m || ''], pen = e.pen || 0;
      if (!k) return;
      if (e.k === k) add(e, e.how + pen + tie);
      else if (e.k.indexOf(k) === 0) add(e, 4 + e.how + pen + tie);
      else if (e.sub && han && e.k.indexOf(k) > 0) add(e, 8 + tie);
    } else {
      // English: a whole meaning ("house"), then a meaning that starts with it, then a word inside one
      if (e.k === q) add(e, 2 + Math.min(e.pos, 2) * .25 + tie * .5);
      else if (q.length > 1 && e.k.indexOf(q) === 0) add(e, 6 + tie);
      else if (q.length > 2 && wordStart.test(e.k)) add(e, 7 + tie);
    }
  });
  var hits = Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return a.s - b.s; });
  // find.exact: did anything match the whole word, a form or a whole English meaning (not just a prefix)
  find.exact = !!hits.length && hits[0].s < 4;
  find.ms = Date.now() - t0;
  return hits.slice(0, 14).map(function (h) { return h.e; });
}

// ---------- panel ----------
function small(n, Lg) { var s = (Lg || L).small ? (Lg || L).small(n) : ''; return s ? '<small class="sec sm">' + esc(s) + '</small>' : ''; }
function relRow(l) {
  var n = l.n;
  return '<div class="rel" data-id="' + esc(n.id) + '" style="border-left-color:' + REL_COLOR[l.rel] + '">' +
    '<b style="color:' + POS_COLOR[n.pos] + '">' + esc(L.display(n)) + '</b>' + small(n) +
    '<span class="g">' + esc(n.g || '') + '</span>' +
    '<span class="k" style="color:' + REL_COLOR[l.rel] + '">' + (REL_LABEL[l.rel] || esc(l.rel)) + '</span></div>';
}
function byKind(list) {
  return list.map(function (l, i) { return { l: l, i: i }; }).sort(function (a, b) {
    var ka = REL_ORDER.indexOf(a.l.rel), kb = REL_ORDER.indexOf(b.l.rel);
    return (ka - kb) || (a.i - b.i);
  }).map(function (x) { return x.l; });
}
function crossHtml(n) {
  if (!CROSS) return '';
  var list = CROSS[lang + ':' + n.id];
  if (!list || !list.length) return '';
  var want = {};
  var xorder = ORDER.filter(function (c) { return c !== lang; });
  if (lang !== 'en' && xorder.indexOf('en') >= 0) xorder = xorder.filter(function (c) { return c !== 'en'; }).concat('en');
  var chips = xorder.map(function (c) {
    return list.filter(function (p) { return p[0] === c; }).map(function (p) {
      var st = S[p[0]], Lg = P.langs[p[0]], m, word, sm = '';
      if (st && st.status === 'ok') {
        m = st.byId[p[1]];
        if (!m) return '';
        word = Lg.display(m); sm = small(m, Lg);
      } else {
        if (st && st.status !== 'loading') return '';
        want[p[0]] = 1;
        word = p[1].split('|')[0];
      }
      return '<span class="xchip" data-xl="' + p[0] + '" data-xid="' + esc(p[1]) + '" title="' + esc(Lg.en) + '"><i>' + esc(Lg.name) + '</i><b class="w-' + p[0] + '">' + esc(word) + '</b>' + sm + '</span>';
    }).join('');
  }).join('');
  // load the other languages in the background so their pinyin and romanization can show
  Object.keys(want).forEach(function (c) { ensure(c, function () { if (current === n) renderPanel(true); }); });
  return chips ? '<div class="cross"><span class="xlabel">Same word in</span>' + chips + '</div>' : '';
}
function renderPanel(keepScroll) {
  var n = current;
  if (!D) return;
  if (mode === 'bridge' && bridge) { renderWebPanel(keepScroll); return; }
  if (!n) {
    panel.innerHTML = '<p class="empty">' + L.emptyHtml + '<br><br>Press <kbd>/</kbd> to jump to the box.</p>';
    return;
  }
  var top = panel.scrollTop;
  var color = POS_COLOR[n.pos];
  var h = L.head ? L.head(n, color) : '<h2 style="color:' + color + '">' + esc(L.display(n)) + '</h2>';
  if (L.toggle) h = '<div class="headrow"><div>' + h + '</div><button id="secToggle"></button></div>';
  h += '<div class="gloss">' + esc(n.g || 'No meaning written yet.') + '</div><div class="tags">';
  h += '<span class="tag">' + L.posTag(n, POS_LABEL[n.pos] || n.pos) + '</span>';
  L.tags(n).forEach(function (t) { h += /^<span/.test(t) ? t : '<span class="tag">' + t + '</span>'; });
  h += '<span class="tag">' + n.links.length + ' link' + (n.links.length === 1 ? '' : 's') + '</span></div>';
  h += crossHtml(n);

  if (n.ex && n.ex.t) h += L.exHtml(n);
  if (L.bodyTop) h += L.bodyTop(n);

  var own = n.rel ? n.rel.map(function (r) { return { n: byId[r[0]], rel: r[1] }; }).filter(function (l) { return l.n; }) : [];
  var ownIds = {};
  own.forEach(function (l) { ownIds[l.n.id] = 1; });
  var others = n.links.filter(function (l) { return !ownIds[l.n.id]; });
  if (own.length) {
    h += '<h3>Related words</h3>' + byKind(own).map(relRow).join('');
    if (others.length) {
      h += '<h3>Also linked from</h3><div class="also">' + others.map(function (l) {
        return '<span class="chip" data-id="' + esc(l.n.id) + '" title="' + esc((l.n.g || '') + ' · ' + (REL_LABEL[l.rel] || l.rel)) + '" style="color:' + POS_COLOR[l.n.pos] + '">' + esc(L.display(l.n)) + '</span>';
      }).join('') + '</div>';
    }
  } else if (others.length) {
    h += '<h3>Linked words</h3>' + byKind(others).map(relRow).join('');
  } else {
    h += '<p class="note">No links yet.</p>';
  }
  h += L.body(n);
  panel.innerHTML = h;
  applySec();
  if (P.speak) P.speak.decorate(panel, n, lang, L);
  panel.scrollTop = keepScroll ? top : 0;
}
panel.addEventListener('click', function (ev) {
  if (ev.target.id === 'secToggle') { toggleSec(); return; }
  var cp = ev.target.closest('[data-copy]');
  if (cp) { copyWords(cp); return; }
  var rc = ev.target.closest('.route[data-route]');
  if (rc && mode === 'bridge' && bridge && +rc.getAttribute('data-route') !== bridge.sel) { selectRoute(+rc.getAttribute('data-route')); return; }
  if (P.speak && P.speak.handle(ev, current, lang, L)) return;
  var x = ev.target.closest('[data-xl]');
  if (x) { jump(x.getAttribute('data-xl'), x.getAttribute('data-xid')); return; }
  var s = ev.target.closest('[data-switch]');
  if (s) { setLang(s.getAttribute('data-switch')); return; }
  var t = ev.target.closest('[data-id]');
  if (t) go(byId[t.getAttribute('data-id')]);
});
panel.addEventListener('keydown', function (ev) {
  var rc = ev.target.classList && ev.target.classList.contains('route') ? ev.target : null;
  if (!rc || (ev.key !== 'Enter' && ev.key !== ' ') || !(mode === 'bridge' && bridge)) return;
  var i = +rc.getAttribute('data-route');
  ev.preventDefault();
  if (i !== bridge.sel) selectRoute(i, { focus: true });
});
// resting the pointer on a word in the panel lights its dot on the map
panel.addEventListener('mouseover', function (ev) {
  var t = ev.target.closest('[data-id]');
  if (t && mode === 'bridge' && bridge) hover = byId[t.getAttribute('data-id')] || null;
});
panel.addEventListener('mouseout', function (ev) {
  if (mode === 'bridge' && bridge && ev.target.closest('[data-id]')) hover = null;
});
// open a word in another language (or this one)
function jump(code, id) {
  if (code === lang && D) { go(byId[id]); return; }
  setLang(code, { id: id });
}

function go(n, noHistory) {
  if (!n) return;
  showAbout(false);
  // opened from a web: back returns to that web and the route that was shown
  if (!noHistory) { if (mode === 'bridge' && bridge) history.push({ web: bridge.ends.slice(), sel: bridge.sel }); else if (current && current !== n) history.push(current); }
  current = n;
  if (mode === 'bridge') { bridge = null; mode = 'local'; modeButtons(); }
  document.getElementById('back').disabled = !history.length;
  try { location.hash = lang + ':' + encodeURIComponent(n.id); } catch (e) {}
  renderPanel();
  buildView(true);
}
// Back from a web returns to the word (or the web) you were on; back from a word opened in a web returns to that web
document.getElementById('back').onclick = function () { var p = history.pop(); if (p && p.web) startWeb(p.web, true, p.sel); else if (p) go(p, true); };
document.getElementById('random').onclick = function () {
  if (D) go(D.nodes[Math.floor(Math.random() * D.nodes.length)]);
};
document.querySelectorAll('#langs button').forEach(function (b) {
  b.onclick = function () { var c = b.getAttribute('data-l'); if (c !== lang || !D) setLang(c); };
});

// ---------- search box ----------
var sug = document.getElementById('suggest'), sel = 0, results = [];
function showSuggest() {
  if (!D) { sug.style.display = 'none'; return; }
  var pw = parseWords(box.value);
  if (pw) { showBridgeSuggest(pw); return; }
  results = find(box.value);
  var addRow = ADD.can && box.value.trim() && !find.exact ? '<div class="addRow" data-add="1">' + ADD.label(box.value.trim()) + '</div>' : '';
  if (!results.length) { sug.style.display = box.value.trim() ? 'block' : 'none'; sug.innerHTML = box.value.trim() ? '<div><small>Not in the web yet.</small></div>' + addRow : ''; return; }
  sel = Math.min(sel, results.length - 1);
  sug.innerHTML = addRow + results.map(function (e, i) {
    var via = e.via ? esc(e.via) : e.how === 1 ? L.via(e) : e.how === 2 ? 'English' : '';
    return '<div data-i="' + i + '" class="' + (i === sel ? 'on' : '') + '"><b style="color:' + POS_COLOR[e.n.pos] + '">' + esc(L.display(e.n)) + '</b>' + small(e.n) + '<small>' + esc(e.n.g || '') + '</small>' + (via ? '<span class="via">' + via + '</span>' : '') + '</div>';
  }).join('');
  sug.style.display = 'block';
}
// ---------- two or three words: "dream, improvise, jazz" ----------
// A comma splits the box into words, unless the whole text is itself a word (Greek καλά, ευχαριστώ).
// Each part is trimmed and never split on spaces, so give up and you're welcome stay whole.
function parseWords(v) {
  if (v.indexOf(',') < 0) return null;
  find(v); if (find.exact) return null;
  var parts = v.split(',').map(function (x) { return x.trim(); }), last = parts.length - 1;
  var res = { parts: parts, nodes: [], exact: [], msg: '' };
  if (parts.length > 3) { res.msg = 'Up to three words.'; return res; }
  if (!parts[0] || parts.slice(0, last).some(function (x) { return !x; })) return null;
  if (!parts[last]) { res.msg = last === 1 ? 'Type a second word after the comma to connect the two.' : 'Type a third word after the comma.'; return res; }
  parts.forEach(function (x) { var h = find(x); res.nodes.push(h[0] && h[0].n); res.exact.push(find.exact); });
  if (res.nodes.every(Boolean)) {
    for (var i = 0; i < res.nodes.length && !res.msg; i++)
      for (var j = i + 1; j < res.nodes.length && !res.msg; j++)
        if (res.nodes[i] === res.nodes[j]) res.msg = parts.length === 2 ? 'Both open ' + L.display(res.nodes[i]) + '. Pick different words.' : 'Two of the words open ' + L.display(res.nodes[i]) + '. Pick three different words.';
  }
  return res;
}
function showBridgeSuggest(pw) {
  results = [];
  var h = '', ok = pw.nodes.length && pw.nodes.every(Boolean);
  if (pw.msg) h = '<div><small>' + esc(pw.msg) + '</small></div>';
  else if (ok) {
    h = '<div class="on bridgeRow" data-bridge="1"><span class="via">connect</span>' + pw.nodes.map(function (n, i) {
      return (i ? '<span class="via">' + (i === pw.nodes.length - 1 ? 'and' : ',') + '</span>' : '') +
        '<b style="color:' + POS_COLOR[n.pos] + '">' + esc(L.display(n)) + '</b><small>' + esc(n.g || '') + '</small>';
    }).join('') + '</div>';
    var inexact = pw.parts.filter(function (x, i) { return !pw.exact[i]; });
    if (inexact.length) h += '<div><small>Closest match' + (inexact.length > 1 ? 'es' : '') + ' for ' + esc(andList(inexact)) + '; ' + (ADD.can ? 'add the exact word below, or type it another way.' : 'type it another way to pick a different word.') + '</small></div>';
  } else h = '<div><small>' + esc(andList(pw.parts.filter(function (x, i) { return !pw.nodes[i]; }))) + ' not in the web yet.</small></div>';
  if (ADD.can && !pw.msg) pw.parts.forEach(function (x, i) { if (x && pw.nodes.length && !pw.exact[i]) h += '<div class="addRow" data-addq="' + esc(x) + '">' + ADD.label(x) + '</div>'; });
  sug.innerHTML = h; sug.style.display = 'block';
  showBridgeSuggest.last = pw;
}
box.addEventListener('input', function () { sel = 0; showSuggest(); });
box.addEventListener('focus', function () { if (box.value) showSuggest(); });
box.addEventListener('keydown', function (ev) {
  if (ev.isComposing) return;
  if (ev.key === 'ArrowDown') { sel = Math.min(sel + 1, results.length - 1); showSuggest(); ev.preventDefault(); }
  else if (ev.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); showSuggest(); ev.preventDefault(); }
  else if (ev.key === 'Enter' && parseWords(box.value)) { var pw = parseWords(box.value); if (!pw.msg && pw.nodes.every(Boolean)) { sug.style.display = 'none'; box.blur(); startWeb(pw.nodes); } }
  else if (ev.key === 'Enter') { if (results[sel]) pick(results[sel].n); else if (!results.length && ADD.can && box.value.trim()) ADD.start(box.value.trim()); }
  else if (ev.key === 'Escape') { sug.style.display = 'none'; box.blur(); }
});
sug.addEventListener('mousedown', function (ev) {
  if (ev.target.closest('[data-add]')) { ADD.start(box.value.trim()); ev.preventDefault(); return; }
  var aq = ev.target.closest('[data-addq]');
  if (aq) { ADD.start(aq.getAttribute('data-addq')); ev.preventDefault(); return; }
  if (ev.target.closest('[data-bridge]')) { var pw = showBridgeSuggest.last; sug.style.display = 'none'; box.blur(); startWeb(pw.nodes); ev.preventDefault(); return; }
  var t = ev.target.closest('[data-i]');
  if (t) { pick(results[+t.getAttribute('data-i')].n); ev.preventDefault(); }
});
function pick(n) { sug.style.display = 'none'; box.value = ''; box.blur(); go(n); }
document.addEventListener('keydown', function (ev) {
  if (ev.key === '/' && document.activeElement !== box) { box.focus(); ev.preventDefault(); }
  else if (ev.key === 'Escape' && aboutOn) showAbout(false);
  else if (mode === 'bridge' && bridge && routeCount() > 1 && document.activeElement !== box && !aboutOn && !ev.metaKey && !ev.ctrlKey && !ev.altKey &&
           !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement && document.activeElement.tagName) || '')) {
    var key = ev.key;
    if (key === 'ArrowDown' || key === 'j') { selectRoute(bridge.sel + 1, { scroll: true }); if (key !== 'j') ev.preventDefault(); }
    else if (key === 'ArrowUp' || key === 'k') { selectRoute(bridge.sel - 1, { scroll: true }); if (key !== 'k') ev.preventDefault(); }
    else if (/^[1-8]$/.test(key)) selectRoute(+key - 1, { scroll: true });
  }
});
document.addEventListener('mousedown', function (ev) { if (!ev.target.closest('#searchWrap')) sug.style.display = 'none'; });

// ---------- the web between two or three words ----------
// The search itself is in js/routes.js (pure functions, also tested from node). This part keeps the
// current web in `bridge` (bridge.sel is the route the panel shows) and draws it.
function routeCount() { return !bridge ? 0 : bridge.kind === 3 ? bridge.trees.length : bridge.paths.length; }
function webHash() {
  var B = bridge;
  return lang + ':' + B.ends.map(function (n) { return encodeURIComponent(n.id); }).join('~') + (B.sel ? '@' + (B.sel + 1) : '');
}
// a hash is lang:id, lang:id~id, lang:id~id~id, with an optional @n (the route shown, counted from 1);
// a bare id is an old French Word Web link
function parseHash(raw) {
  if (raw === 'about') return { about: true };
  var m = /^([a-z]{2}):(.+)$/.exec(raw);
  function dec(x) { try { return decodeURIComponent(x); } catch (e) { return x; } }
  if (m) {
    if (ORDER.indexOf(m[1]) < 0) return null;
    var rest = m[2], sel = 0, sm = /@(\d+)$/.exec(rest);
    if (sm) { sel = Math.max(0, +sm[1] - 1); rest = rest.slice(0, sm.index); }
    return { lang: m[1], ids: rest.split('~').map(dec), sel: sel };
  }
  return raw ? { lang: 'fr', ids: [dec(raw)], sel: 0 } : null;
}
function startWeb(ends, noHistory, sel) {
  showAbout(false);
  if (!noHistory) { if (mode === 'bridge' && bridge) history.push({ web: bridge.ends.slice(), sel: bridge.sel }); else if (current) history.push(current); }
  document.getElementById('back').disabled = !history.length;
  bridge = ends.length === 3 ? R.computeTriple(D.nodes, ends[0], ends[1], ends[2]) : R.computeBridge(D.nodes, ends[0], ends[1]);
  bridge.sel = sel != null && sel >= 0 && sel < routeCount() ? sel : 0;
  current = ends[0]; mode = 'bridge';
  try { location.hash = webHash(); } catch (e) {}
  modeButtons();
  renderWebPanel();
  buildView(true);
}
function startBridge(a, b, noHistory) { startWeb([a, b], noHistory); }
// show another listed route: no new browser history entry, no camera move
function selectRoute(i, opts) {
  if (!(mode === 'bridge' && bridge) || !routeCount()) return;
  bridge.sel = Math.max(0, Math.min(routeCount() - 1, i));
  markTiers();
  renderWebPanel(true);
  try { history_.replaceState(null, '', location.pathname + location.search + '#' + webHash()); } catch (e) {}
  var card = panel.querySelector('.route[data-route="' + bridge.sel + '"]');
  if (card && opts && opts.focus) card.focus();
  if (card && opts && opts.scroll && card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
}
// edge tiers, for drawing: 3 the shown route, 2 any listed route, 1 (two words) any shortest-route edge, 0 the rest.
// viewEdges is sorted by tier so the shown route is drawn last, on top.
var onSel = {}, onListed = {};
function bridgeEdge(e) { var B = bridge; return B.kind === 2 && B.d != null && inBridge(e.a) && inBridge(e.b) && Math.abs(B.dA[e.a.id] - B.dA[e.b.id]) === 1; }
function inBridge(n) { var B = bridge; return B.dA[n.id] != null && B.dB[n.id] != null && B.dA[n.id] + B.dB[n.id] === B.d; }
function markTiers() {
  onSel = {}; onListed = {};
  if (!(mode === 'bridge' && bridge)) return;
  var B = bridge, listed = {}, i, ro, k;
  for (i = 0; i < routeCount(); i++) {
    ro = R.routeOf(B, i);
    for (k in ro.edges) listed[k] = 1;
    for (k in ro.ids) onListed[k] = 1;
    if (i === B.sel) { onSel = ro.ids; var selEdges = ro.edges; }
  }
  viewEdges.forEach(function (e) {
    var key = R.edgeKey(e.a, e.b);
    e.tier = selEdges && selEdges[key] ? 3 : listed[key] ? 2 : bridgeEdge(e) ? 1 : 0;
  });
  viewEdges.sort(function (x, y) { return x.tier - y.tier; });
}

// ---------- the panel for a web ----------
function readingsOn() { return !!L.reading && (!L.readingIsSec || secOn()); }
function wordHtml(n) { return readingsOn() && L.ruby ? L.ruby(n) : esc(L.display(n)); }
function chipHtml(n, open, extra) {
  return '<span class="chip' + (extra ? ' ' + extra : '') + '" data-id="' + esc(n.id) + '" title="' + esc((n.g || '') + ' · ' + (open ? 'Click to open' : 'Click to show this route')) + '" style="color:' + POS_COLOR[n.pos] + '">' + wordHtml(n) + '</span>';
}
function rowHtml(n, next, label) {
  var rel = '', ry = readingsOn() && L.ruby, sm;
  if (next) n.links.forEach(function (l) { if (l.n === next) rel = l.rel; });
  sm = ry ? (L.rubySmall ? '<small class="sec sm">' + esc(L.rubySmall(n)) + '</small>' : '') : small(n);
  return '<div class="rel" data-id="' + esc(n.id) + '" style="border-left-color:' + (rel ? REL_COLOR[rel] : 'var(--accent)') + '"><b style="color:' + POS_COLOR[n.pos] + '">' + wordHtml(n) + '</b>' + sm + '<span class="g">' + esc(n.g || '') + '</span>' +
    (rel ? '<span class="k" style="color:' + REL_COLOR[rel] + '">' + REL_LABEL[rel] + ' &darr;</span>' : label ? '<span class="k" style="color:var(--accent)">' + label + '</span>' : '') + '</div>';
}
// the words of the shown route in order, no repeats
function selWords() {
  var ro = bridge && R.routeOf(bridge, bridge.sel), seen = {}, out = [];
  if (!ro) return out;
  (ro.line ? [ro.line] : ro.legs).forEach(function (leg) { leg.forEach(function (n) { if (!seen[n.id]) { seen[n.id] = 1; out.push(n); } }); });
  return out;
}
function copyWords(btn) {
  var text = selWords().map(function (n) { return L.display(n); }).join(', ');
  function done() { btn.textContent = 'Copied'; setTimeout(function () { if (btn.isConnected) btn.textContent = 'Copy'; }, 1500); }
  function fallback() {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove(); done();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
}
function renderWebPanel(keepScroll) {
  var B = bridge, ends = B.ends, three = B.kind === 3, top = panel.scrollTop, sel = B.sel, h, i;
  h = '<h2>' + ends.map(function (n) { return '<span style="color:' + POS_COLOR[n.pos] + '">' + wordHtml(n) + '</span>'; }).join(' <span class="bridgeAmp">&harr;</span> ') + '</h2>';
  if (L.toggle) h = '<div class="headrow"><div>' + h + '</div><button id="secToggle"></button></div>';
  h += '<div class="gloss">' + ends.map(function (n) { return esc((n.g || '').split(',')[0]); }).join(' &harr; ') + '</div>';
  var joined = three ? B.S != null : B.d != null;
  if (!joined) {
    var msg = !three ? 'These two are not connected in this web.' : typeof B.apart === 'number' ? esc(L.display(ends[B.apart])) + ' is not connected to the other two in this web.' : 'These three are not connected in this web.';
    panel.innerHTML = h + '<p class="note">' + msg + '</p>'; applySec(); panel.scrollTop = 0; return;
  }
  if (!three) {
    h += '<div class="tags"><span class="tag">' + B.d + ' step' + (B.d === 1 ? '' : 's') + ' apart</span><span class="tag">' + num(B.count) + ' shortest route' + (B.count === 1 ? '' : 's') + '</span></div>';
    h += '<h3>Shortest route' + (B.paths.length > 1 ? 's' : '') + (B.count > B.paths.length ? ' (first ' + B.paths.length + ', common words first)' : '') + '</h3>';
  } else {
    h += '<div class="tags"><span class="tag">' + B.S + ' step' + (B.S === 1 ? '' : 's') + ' in all</span><span class="tag">' + num(B.count) + ' way' + (B.count === 1 ? '' : 's') + ' to join them</span></div>';
    h += '<div class="cross"><span class="xlabel">They meet at</span>' + B.meets.slice(0, 6).map(function (n) { return chipHtml(n, true); }).join('') + (B.meets.length > 6 ? '<span class="note">and ' + num(B.meets.length - 6) + ' more</span>' : '') + '</div>';
    if (B.line) h += '<p class="note">' + esc(L.display(ends[B.line.hub])) + ' lies on the way from ' + esc(L.display(ends[B.line.left])) + ' to ' + esc(L.display(ends[B.line.right])) + '.</p>';
    h += '<h3>Way' + (B.trees.length > 1 ? 's' : '') + ' to join the three' + (B.count > B.trees.length ? ' (first ' + B.trees.length + ', common words first)' : '') + '</h3>';
  }
  var cnt = routeCount(), arrow = '<span class="arrow">&rarr;</span>';
  for (i = 0; i < cnt; i++) {
    var ro = R.routeOf(B, i), on = i === sel, body;
    if (!three) body = ro.line.map(function (n) { return chipHtml(n, on); }).join(arrow);
    else if (B.line) body = ro.line.map(function (n) { return chipHtml(n, on, n === B.trees[i].m ? 'meet' : ''); }).join(arrow);
    else {
      var m = B.trees[i].m;
      body = ro.legs.map(function (leg) {
        return leg.length < 2 ? '' : '<div class="leg">' + leg.map(function (n) { return chipHtml(n, on, n === m ? 'meet' : ''); }).join(arrow) + '</div>';
      }).join('');
    }
    h += '<div class="route' + (on ? ' on' : '') + '" data-route="' + i + '" role="button" tabindex="0">' + body + '</div>';
  }
  h += '<p class="note">' + (cnt > 1 ? 'Tap a route to show it. Tap a word in the shown route to open it.' : 'Tap a word to open it.') + '</p>';
  var cur = R.routeOf(B, sel);
  if (!three) {
    h += '<h3>' + (cnt > 1 ? 'Route ' + (sel + 1) + ', word by word' : 'The route, word by word') + '</h3>';
    cur.line.forEach(function (n, x) { h += rowHtml(n, cur.line[x + 1]); });
  } else if (B.line) {
    h += '<h3>Way ' + (sel + 1) + ', word by word</h3>';
    cur.line.forEach(function (n, x) { h += rowHtml(n, cur.line[x + 1], n === B.trees[sel].m ? 'meeting word' : ''); });
  } else {
    h += '<h3>Way ' + (sel + 1) + ', leg by leg</h3>';
    cur.legs.forEach(function (leg, x) {
      if (leg.length < 2) return;
      h += '<div class="legHead">From ' + esc(L.display(ends[x])) + '</div>';
      leg.slice(0, -1).forEach(function (n, y) { h += rowHtml(n, leg[y + 1]); });
    });
    h += rowHtml(B.trees[sel].m, null, 'meeting word');
  }
  var words = selWords();
  h += '<div class="wordsLine"><span>' + esc(words.map(function (n) { return L.display(n); }).join(', ')) + '</span><button data-copy="1" title="Copy these words">Copy</button></div>';
  if (L.writeHint) {
    var X = ends[0], Y;
    if (three) Y = B.trees[sel].m; else Y = B.d >= 2 ? B.paths[sel][Math.floor(B.paths[sel].length / 2)] : ends[1];
    if (Y === X || (!three && B.d < 2)) Y = ends[1];
    h += '<p class="note">Try one sentence that uses ' + esc(L.display(X)) + ' and ' + esc(L.display(Y)) + '.</p>';
  }
  h += '<p class="note">Detours, top left, add the words on routes one or two steps longer.</p>';
  panel.innerHTML = h;
  applySec();
  panel.scrollTop = keepScroll ? top : 0;
}
function modeButtons() {
  document.getElementById('modeLocal').className = mode === 'local' ? 'on' : '';
  document.getElementById('modeAll').className = mode === 'all' ? 'on' : '';
}

// ---------- graph ----------
var canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
var W = 0, H = 0, DPR = 1;
var cam = { x: 0, y: 0, k: 1 }, camTo = null;
var mode = 'local', depth = 2;
var bridge = null, detour = 0, bridgeLayout = 'col'; // bridge: the current web, from routes.js (kind 2 or 3, plus sel)
var view = [], viewEdges = [], inView = {}, level = {};
var alpha = 1, hover = null, drag = null, moved = false, started = false;

function resize() {
  var r = canvas.parentNode.getBoundingClientRect();
  DPR = window.devicePixelRatio || 1; W = r.width; H = r.height;
  canvas.width = W * DPR; canvas.height = H * DPR;
}
window.addEventListener('resize', function () { resize(); });

function buildView(recenter) {
  inView = {}; level = {}; view = [];
  if (!D) { viewEdges = []; return; }
  if (mode === 'bridge' && bridge) {
    var B = bridge, three = B.kind === 3, ln = B.line, cols = {}, A0, A1, SP, bt;
    D.nodes.forEach(function (n) { n.pin = false; if (R.inView(B, n, detour)) { inView[n.id] = 1; view.push(n); } });
    // words on the listed routes keep their order inside a column, so strands do not cross
    var order = {}, o = 0, ri;
    for (ri = 0; ri < routeCount(); ri++) {
      var rr = R.routeOf(B, ri);
      (rr.line ? [rr.line] : rr.legs).forEach(function (leg) { leg.forEach(function (n) { if (order[n.id] == null) order[n.id] = o++; }); });
    }
    var rankOf = function (n) { return order[n.id] == null ? 1e6 + (n.rank || 0) : order[n.id]; };
    if (three && B.S == null) {
      bridgeLayout = 'col'; // not joined: nothing to lay out
    } else if (!three || ln) {
      // two words, or three in a line: one column per step between the outer two words
      var dA, dB, dd, ea, eb, hub = null;
      if (!three) { dA = B.dA; dB = B.dB; dd = B.d; ea = B.a; eb = B.b; }
      else { ea = B.ends[ln.left]; eb = B.ends[ln.right]; hub = B.ends[ln.hub]; dA = B.dist[ln.left]; dB = B.dist[ln.right]; dd = B.S; }
      SP = Math.max(FORCE.minSpan, FORCE.stepPx * (dd || 1));
      view.forEach(function (n) {
        var a = dA[n.id], b = dB[n.id];
        // spread each word along the line from the first word (left) to the second (right)
        n.bt = -SP / 2 + SP * a / (a + b);
        (cols[n.bt] = cols[n.bt] || []).push(n);
      });
      Object.keys(cols).forEach(function (k) {
        var c = cols[k].sort(function (x, y) { return rankOf(x) - rankOf(y); });
        if (hub && c.indexOf(hub) >= 0) {
          // the middle word sits on the line; the words of its column go above and below it
          c = c.filter(function (n) { return n !== hub; });
          var g2 = Math.max(60, Math.min(150, 520 / (c.length + 1)));
          c.forEach(function (n, i) { n.x = n.bt; n.y = ((i >> 1) + 1) * g2 * (i % 2 ? 1 : -1); n.vx = n.vy = 0; });
          hub.x = hub.bt; hub.y = 0; hub.vx = hub.vy = 0; hub.pin = true;
          return;
        }
        var gap = Math.max(60, Math.min(150, 520 / c.length));
        c.forEach(function (n, i) { n.x = n.bt; n.y = (i - (c.length - 1) / 2) * gap; n.vx = n.vy = 0; });
      });
      ea.x = -SP / 2; ea.y = 0; eb.x = SP / 2; eb.y = 0; ea.pin = eb.pin = true;
      bridgeLayout = 'col';
    } else {
      // three words, no one between the others: a triangle whose sides are stepPx per step
      bridgeLayout = 'tri';
      var px = FORCE.stepPx, AB = px * B.pair.ab, AC = px * B.pair.ac, BC = px * B.pair.bc;
      var cxA = AB ? (AC * AC + AB * AB - BC * BC) / (2 * AB) : 0;
      var hh = Math.max(Math.sqrt(Math.max(0, AC * AC - cxA * cxA)), 260, .45 * AB);
      var P3 = [[-AB / 2, 0], [AB / 2, 0], [-AB / 2 + cxA, hh]];
      var mx = (P3[0][0] + P3[1][0] + P3[2][0]) / 3, my = (P3[0][1] + P3[1][1] + P3[2][1]) / 3;
      P3 = P3.map(function (q) { return [q[0] - mx, q[1] - my]; });
      B.ends.forEach(function (e, i) { e.x = P3[i][0]; e.y = P3[i][1]; e.vx = e.vy = 0; e.pin = true; });
      var groups = {};
      view.forEach(function (n) {
        if (n.pin) return;
        var sw = 0, ax = 0, ay = 0, key = '';
        for (var i = 0; i < 3; i++) { var di = B.dist[i][n.id]; sw += 1 / di; ax += P3[i][0] / di; ay += P3[i][1] / di; key += di + ','; }
        n.ax = ax / sw; n.ay = ay / sw;
        (groups[key] = groups[key] || []).push(n);
      });
      Object.keys(groups).forEach(function (k) {
        var g = groups[k].sort(function (x, y) { return rankOf(x) - rankOf(y); });
        g.forEach(function (n, i) {
          n.ax += (i - (g.length - 1) / 2) * 70;
          n.x = n.ax + (Math.random() - .5) * 20; n.y = n.ay + (Math.random() - .5) * 20; n.vx = n.vy = 0;
        });
      });
    }
  } else if (mode === 'all' || !current) {
    D.nodes.forEach(function (n) { inView[n.id] = 1; view.push(n); });
  } else {
    var q = [current]; inView[current.id] = 1; level[current.id] = 0;
    while (q.length) {
      var n = q.shift(); view.push(n);
      if (level[n.id] >= depth) continue;
      n.links.forEach(function (l) {
        if (!inView[l.n.id]) { inView[l.n.id] = 1; level[l.n.id] = level[n.id] + 1; q.push(l.n); }
      });
    }
    // start new arrivals near whoever brought them in, so the web unfolds instead of exploding
    view.forEach(function (n) {
      if (n === current) return;
      if (!n.placed) { n.x = current.x + (Math.random() - .5) * 160; n.y = current.y + (Math.random() - .5) * 160; }
    });
  }
  view.forEach(function (n) { n.placed = true; });
  viewEdges = D.edges.filter(function (e) { return inView[e[0]] && inView[e[1]]; }).map(function (e) { return { a: byId[e[0]], b: byId[e[1]], rel: e[2] }; });
  if (mode === 'bridge' && bridge) markTiers();
  alpha = 1;
  // settle most of the layout before the first frame, then let it finish on screen
  var warm = mode === 'all' ? (ST.allWarm ? 0 : FORCE.warm.all) : FORCE.warm.local;
  if (mode === 'all') ST.allWarm = true;
  for (var w = 0; w < warm; w++) step();
  alpha = Math.max(alpha, FORCE.floor);
  document.getElementById('depthWrap').style.display = mode === 'local' && current ? 'flex' : 'none';
  document.getElementById('detourWrap').style.display = mode === 'bridge' ? 'flex' : 'none';
  if (mode === 'bridge') { camTo = { x: 0, y: 0, k: fitAll(), follow: 0 }; if (!started) { cam.x = 0; cam.y = 0; cam.k = camTo.k; started = true; } return; }
  if (recenter && current) camTo = { x: current.x, y: current.y, k: mode === 'all' ? Math.max(cam.k, 1.1) : fitZoom(), follow: 70 };
  else if (mode === 'all' && !current) camTo = { x: 0, y: 0, k: fitAll(), follow: 0 };
  if (!started && camTo) { cam.x = camTo.x; cam.y = camTo.y; cam.k = camTo.k; started = true; }
}

function step() {
  var n = view.length, i, j, a, b, dx, dy, d2, d, f;
  var M = mode === 'all' ? 'all' : 'local';
  var rep = FORCE.rep[M], len = FORCE.len[M], spring = FORCE.spring, damp = FORCE.damp, cap = FORCE.cap;
  // dots only push each other inside CELL px (400 around a word, 240 in the whole web), so sort them
  // into cells of that size and compare neighbours only
  var CELL = FORCE.cell[M], CUT = CELL * CELL;
  var grid = {}, keys = [], key, cell, other, ci, k;
  for (i = 0; i < n; i++) {
    a = view[i]; a.gx = Math.floor(a.x / CELL); a.gy = Math.floor(a.y / CELL);
    key = a.gx + ',' + a.gy;
    if (!grid[key]) { grid[key] = []; keys.push(key); }
    grid[key].push(a);
  }
  var NB = [[0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  for (ci = 0; ci < keys.length; ci++) {
    cell = grid[keys[ci]];
    for (k = 0; k < 5; k++) {
      other = k ? grid[(cell[0].gx + NB[k][0]) + ',' + (cell[0].gy + NB[k][1])] : cell;
      if (!other) continue;
      for (i = 0; i < cell.length; i++) {
        a = cell[i];
        for (j = k ? 0 : i + 1; j < other.length; j++) {
          b = other[j];
          dx = a.x - b.x; dy = a.y - b.y; d2 = dx * dx + dy * dy;
          if (d2 > CUT) continue;
          if (d2 < 1) { dx = Math.random() - .5; dy = Math.random() - .5; d2 = 1; }
          f = rep / d2 * alpha;
          a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
        }
      }
    }
  }
  for (i = 0; i < viewEdges.length; i++) {
    a = viewEdges[i].a; b = viewEdges[i].b;
    dx = b.x - a.x; dy = b.y - a.y; d = Math.sqrt(dx * dx + dy * dy) || 1;
    f = (d - len) / d * spring * alpha;
    a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
  }
  var g = FORCE.pull[M], cx = mode === 'local' && current ? current.x : 0, cy = mode === 'local' && current ? current.y : 0;
  var br = mode === 'bridge' && bridge;
  for (i = 0; i < n; i++) {
    a = view[i];
    if (br) {
      if (a.pin) { a.vx = a.vy = 0; continue; }
      if (bridgeLayout === 'tri') { a.vx += (a.ax - a.x) * FORCE.aim * alpha; a.vy += (a.ay - a.y) * FORCE.aim * alpha; }
      else { a.vx = 0; a.x = a.bt; a.vy += (0 - a.y) * FORCE.colPull * alpha; }
    } else { a.vx += (cx - a.x) * g * alpha; a.vy += (cy - a.y) * g * alpha; }
    if (a === drag) { a.vx = a.vy = 0; continue; }
    a.vx *= damp; a.vy *= damp;
    a.x += Math.max(-cap, Math.min(cap, a.vx)); a.y += Math.max(-cap, Math.min(cap, a.vy));
  }
  alpha *= FORCE.cool;
}
function fitAll() {
  var far = 200;
  view.forEach(function (n) { var d = Math.max(Math.abs(n.x), Math.abs(n.y)); if (d > far) far = d; });
  return Math.max(.12, .47 * Math.min(W, H) / far);
}
function fitZoom() {
  // zoom so the whole local neighbourhood fits around the open word
  if (!current) return .32;
  var far = 60;
  view.forEach(function (n) { var d = Math.sqrt((n.x - current.x) * (n.x - current.x) + (n.y - current.y) * (n.y - current.y)); if (d > far) far = d; });
  return Math.max(.3, Math.min(1.35, .43 * Math.min(W, H) / far));
}
function tick() {
  if (alpha > FORCE.stop && view.length) step();
  if (camTo) {
    if (camTo.follow > 0 && current) { camTo.x = current.x; camTo.y = current.y; camTo.follow--; }
    cam.x += (camTo.x - cam.x) * .14; cam.y += (camTo.y - cam.y) * .14; cam.k += (camTo.k - cam.k) * .14;
    if (camTo.follow <= 0 && Math.abs(camTo.x - cam.x) < .5 && Math.abs(camTo.k - cam.k) < .005) camTo = null;
  }
  draw();
  requestAnimationFrame(tick);
}

function isEnd(n) { return mode === 'bridge' && bridge && bridge.ends.indexOf(n) >= 0; }
function radius(n) { return (n === current || isEnd(n) ? 9 : 3.5 + Math.min(7, Math.sqrt(n.links.length) * 1.5)); }
// where each piece of a word's reading sits above it: each piece is centred over its own part of the
// word, then a left-to-right sweep keeps neighbours 2 px apart, and the whole line is re-centred if it grew
function readingLayout(n, wordFont, rFont) {
  var parts = L.reading(n) || [], text = parts.map(function (q) { return q.r || ''; }).join('');
  var key = wordFont + '|' + rFont + '|' + text;
  if (n._rl && n._rl.key === key) return n._rl;
  var pre = 0, items = [], whole;
  ctx.font = wordFont;
  whole = ctx.measureText(parts.map(function (q) { return q.t; }).join('')).width;
  parts.forEach(function (q) {
    ctx.font = wordFont; var wt = ctx.measureText(q.t).width;
    if (q.r) { ctx.font = rFont; var wr = ctx.measureText(q.r).width; items.push({ r: q.r, tone: q.tone, wr: wr, left: -whole / 2 + pre + wt / 2 - wr / 2 }); }
    pre += wt;
  });
  var grew = false, prevRight = -1e9;
  items.forEach(function (it) {
    if (it.left < prevRight + 2) { it.left = prevRight + 2; grew = true; }
    prevRight = it.left + it.wr;
  });
  if (grew && items.length) {
    var shift = -(items[0].left + prevRight) / 2;
    items.forEach(function (it) { it.left += shift; });
  }
  n._rl = { key: key, segs: items.map(function (it) { return { x: it.left + it.wr / 2, r: it.r, color: it.tone ? cv('t' + it.tone) : '#9a9faa' }; }) };
  return n._rl;
}
function sx(x) { return (x - cam.x) * cam.k + W / 2; }
function sy(y) { return (y - cam.y) * cam.k + H / 2; }

function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!D) {
    if (L && ST) {
      ctx.globalAlpha = 1; ctx.fillStyle = '#9a9faa'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '600 22px ' + (L.font || LATIN_FONT);
      ctx.fillText(L.name, W / 2, H / 2 - 16);
      ctx.font = '14px ' + LATIN_FONT;
      ctx.fillText(ST.status === 'loading' ? 'loading' : 'not built yet', W / 2, H / 2 + 14);
    }
    return;
  }
  var font = L.font || LATIN_FONT;
  var focus = hover || (mode === 'all' ? current : null), near = null, i, e, n;
  if (focus) { near = {}; near[focus.id] = 1; focus.links.forEach(function (l) { near[l.n.id] = 1; }); }
  ctx.lineWidth = 1;
  var bm = mode === 'bridge' && bridge, ACC = cv('accent');
  for (i = 0; i < viewEdges.length; i++) {
    e = viewEdges[i];
    var lit = near && (e.a === focus || e.b === focus), t = e.tier | 0;
    ctx.beginPath(); ctx.moveTo(sx(e.a.x), sy(e.a.y)); ctx.lineTo(sx(e.b.x), sy(e.b.y));
    if (bm && !near) {
      if (t === 3) { ctx.globalAlpha = .22; ctx.strokeStyle = ACC; ctx.lineWidth = 9; ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = 4; }
      else { ctx.globalAlpha = t === 2 ? .55 : t === 1 ? .4 : .18; ctx.lineWidth = t === 2 ? 1.8 : t === 1 ? 1.5 : 1; }
      ctx.strokeStyle = REL_COLOR[e.rel];
    } else {
      ctx.globalAlpha = near ? (lit ? .95 : .07) : (mode === 'all' ? .22 : .4);
      ctx.strokeStyle = REL_COLOR[e.rel];
      ctx.lineWidth = lit ? 2 : bm && t >= 1 ? 3 : 1;
    }
    ctx.stroke();
  }
  var labelAll = mode === 'local' ? view.length < 140 || cam.k > 1.2 : cam.k > 1.5;
  var showReadings = bm && readingsOn(), labelsB = view.length <= FORCE.labelAllMax || cam.k > 1.5;
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (i = 0; i < view.length; i++) {
    n = view[i];
    var x = sx(n.x), y = sy(n.y);
    if (x < -60 || y < -30 || x > W + 60 || y > H + 30) continue;
    var r = radius(n) * Math.max(.55, Math.min(1.3, cam.k));
    var dimmed = near && !near[n.id];
    ctx.globalAlpha = dimmed ? .16 : 1;
    ctx.fillStyle = POS_COLOR[n.pos];
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    var endB = isEnd(n);
    if (n === current || endB) { ctx.strokeStyle = endB ? ACC : '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 6.2832); ctx.stroke(); }
    var show = bm ? (labelsB || endB || onListed[n.id] || n === hover || (near && near[n.id]))
      : n === current || n === hover || (near && near[n.id]) || (labelAll && !dimmed) || (mode === 'all' && !near && n.links.length >= 9 && cam.k > .55);
    if (show) {
      var big = n === current || n === hover || endB, wf = (big ? '600 15px ' : '12px ') + font, dy = 0;
      ctx.font = wf;
      ctx.fillStyle = bm ? (endB || onSel[n.id] ? '#ffffff' : '#9a9faa') : big ? '#ffffff' : '#d5d2c8';
      if (showReadings) {
        var rf = (big ? 11 : 10) + 'px ' + font, rl = readingLayout(n, wf, rf);
        if (rl.segs.length) {
          ctx.font = rf;
          rl.segs.forEach(function (sg) { ctx.fillStyle = sg.color; ctx.fillText(sg.r, x + sg.x, y + r + 3); });
          dy = big ? 13 : 12;
          ctx.font = wf; ctx.fillStyle = endB || onSel[n.id] ? '#ffffff' : '#9a9faa';
        }
      }
      ctx.fillText(L.display(n), x, y + r + 3 + dy);
      if (n === hover && n.g) { ctx.font = '12px ' + LATIN_FONT; ctx.fillStyle = '#9a9faa'; ctx.fillText(n.g, x, y + r + 21 + dy); }
    }
  }
  ctx.globalAlpha = 1;
}

function nodeAt(px, py) {
  var best = null, bd = 1e9;
  for (var i = 0; i < view.length; i++) {
    var n = view[i], dx = sx(n.x) - px, dy = sy(n.y) - py, d = dx * dx + dy * dy, r = radius(n) + 7;
    if (d < r * r && d < bd) { bd = d; best = n; }
  }
  return best;
}
function pt(ev) { var r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
var pan = null;
canvas.addEventListener('pointerdown', function (ev) {
  var p = pt(ev); moved = false; camTo = null;
  drag = nodeAt(p.x, p.y);
  if (!drag) pan = { x: p.x, y: p.y, cx: cam.x, cy: cam.y };
  canvas.setPointerCapture(ev.pointerId); canvas.classList.add('grabbing');
});
canvas.addEventListener('pointermove', function (ev) {
  var p = pt(ev);
  if (drag) { drag.x = (p.x - W / 2) / cam.k + cam.x; drag.y = (p.y - H / 2) / cam.k + cam.y; alpha = Math.max(alpha, FORCE.reheat); moved = true; }
  else if (pan) { cam.x = pan.cx - (p.x - pan.x) / cam.k; cam.y = pan.cy - (p.y - pan.y) / cam.k; if (Math.abs(p.x - pan.x) + Math.abs(p.y - pan.y) > 3) moved = true; }
  else { hover = nodeAt(p.x, p.y); canvas.style.cursor = hover ? 'pointer' : ''; }
});
canvas.addEventListener('pointerup', function () {
  if (drag && !moved) go(drag);
  drag = null; pan = null; canvas.classList.remove('grabbing');
});
canvas.addEventListener('pointerleave', function () { hover = null; });
canvas.addEventListener('wheel', function (ev) {
  ev.preventDefault(); camTo = null;
  var p = pt(ev), wx = (p.x - W / 2) / cam.k + cam.x, wy = (p.y - H / 2) / cam.k + cam.y;
  cam.k = Math.max(.12, Math.min(4, cam.k * Math.exp(-ev.deltaY * .0016)));
  cam.x = wx - (p.x - W / 2) / cam.k; cam.y = wy - (p.y - H / 2) / cam.k;
}, { passive: false });

function setMode(m) {
  if (mode === 'bridge' && m !== 'bridge') { bridge = null; if (current) { try { location.hash = lang + ':' + encodeURIComponent(current.id); } catch (e) {} renderPanel(); } }
  mode = m;
  document.getElementById('modeLocal').className = m === 'local' ? 'on' : '';
  document.getElementById('modeAll').className = m === 'all' ? 'on' : '';
  if (!D) return;
  buildView(true);
  if (m === 'all') camTo = { x: current ? current.x : 0, y: current ? current.y : 0, k: current ? .9 : fitAll(), follow: current ? 90 : 0 };
}
document.getElementById('modeLocal').onclick = function () { setMode('local'); };
document.getElementById('modeAll').onclick = function () { setMode('all'); };
document.querySelectorAll('#detourWrap button').forEach(function (b) {
  b.onclick = function () {
    detour = +b.getAttribute('data-d');
    document.querySelectorAll('#detourWrap button').forEach(function (x) { x.className = x === b ? 'on' : ''; });
    if (bridge) buildView(true);
  };
});
document.querySelectorAll('#depthWrap button').forEach(function (b) {
  b.onclick = function () {
    depth = +b.getAttribute('data-d');
    document.querySelectorAll('#depthWrap button').forEach(function (x) { x.className = x === b ? 'on' : ''; });
    buildView(true);
  };
});

function legend() {
  document.getElementById('legend').style.display = D ? '' : 'none';
  document.getElementById('legend').innerHTML =
    Object.keys(POS_LABEL).map(function (p) { return '<span><i style="background:' + POS_COLOR[p] + '"></i>' + POS_LABEL[p] + '</span>'; }).join('') + '<br>' +
    Object.keys(REL_LABEL).map(function (r) { return '<span><u style="border-color:' + REL_COLOR[r] + '"></u>' + REL_LABEL[r] + '</span>'; }).join('');
}

// ---------- about page ----------
// Every number on it is counted from the data when it opens, so it stays right after a rebuild.
// Opening it loads the languages not opened yet, and it fills in as they arrive.
var aboutView = document.getElementById('aboutView'), aboutOn = false;
function counts(code) {
  var st = S[code];
  if (!st || st.status !== 'ok') return null;
  var D2 = st.D, Lg = P.langs[code], c = { words: D2.nodes.length, links: D2.edges.length, forms: 0, ex: 0, pop: 0, news: 0, pos: {}, rel: {}, keys: st.INDEX.length };
  D2.nodes.forEach(function (n) {
    c.pos[n.pos] = (c.pos[n.pos] || 0) + 1;
    c.forms += Lg.formsCount(n);
    if (n.ex && n.ex.t) { c.ex++; if (n.ex.tag === 'pop') c.pop++; if (n.ex.tag === 'news') c.news++; }
  });
  D2.edges.forEach(function (e) { c.rel[e[2]] = (c.rel[e[2]] || 0) + 1; });
  return c;
}
function tt(code) { return function (q, label) { return '<span class="try" data-l="' + code + '" data-q="' + esc(q) + '">' + esc(label || q) + '</span>'; }; }
// what js/about-code.js needs to print live numbers and real source on the About page
function aboutCtx() {
  return {
    FORCE: FORCE, R: R, last: R.last || null,
    counts: ORDER.map(function (c) { return [c, counts(c)]; }),
    lang: lang, langName: L && L.en,
    fns: { bfs: R.bfs, find: find, prepare: prepare, step: step, nodeAt: nodeAt, radius: radius, sx: sx, sy: sy, readingLayout: readingLayout, markTiers: markTiers },
    esc: esc, num: num, tt: tt, findMs: find.ms
  };
}
function aboutHtml() {
  var C = {}, tot = { words: 0, links: 0, forms: 0, ex: 0, pop: 0, news: 0, pos: {}, rel: {} };
  ORDER.forEach(function (c) {
    var x = C[c] = counts(c);
    if (!x) return;
    ['words', 'links', 'forms', 'ex', 'pop', 'news'].forEach(function (k) { tot[k] += x[k]; });
    Object.keys(x.pos).forEach(function (k) { tot.pos[k] = (tot.pos[k] || 0) + x.pos[k]; });
    Object.keys(x.rel).forEach(function (k) { tot.rel[k] = (tot.rel[k] || 0) + x.rel[k]; });
  });
  function status(c) {
    var st = S[c];
    return !st || st.status === 'loading' ? 'loading' : st.status === 'ok' ? '' : 'not built yet';
  }
  function card(n, label) { return '<div class="num"><b>' + num(n) + '</b><small>' + label + '</small></div>'; }

  var h = '<div class="col">';
  h += '<h2>Polyglot <span>Word Web</span></h2>';
  h += '<p class="lede">A map of words in ' + andList(ORDER.map(function (c) { return P.langs[c].en; })) + ' that you can walk through, one link at a time. It runs from the files in its own folder and never touches the internet.</p>';
  h += '<p><button id="aboutClose">&larr; Back to the web</button></p>';
  h += '<div class="nums">' + card(tot.words, 'words') + card(tot.links, 'links between them') + card(tot.forms, 'verb forms and endings you can search') + card(tot.ex, 'example sentences') + '</div>';
  h += '<table class="langtab"><tr><th></th><th>words</th><th>links</th><th>verbs</th><th>forms</th><th>examples</th></tr>';
  ORDER.forEach(function (c) {
    var x = C[c], Lg = P.langs[c];
    h += '<tr><td><span class="try" data-l="' + c + '" data-q="">' + esc(Lg.name) + '</span> <small>' + Lg.en + '</small></td>' +
      (x ? '<td>' + num(x.words) + '</td><td>' + num(x.links) + '</td><td>' + num((x.pos.verb || 0) + (adjVerbs(c) ? (x.pos.adj || 0) : 0)) + '</td><td>' + (noForms(c) ? '&mdash;' : num(x.forms)) + '</td><td>' + num(x.ex) + '</td>'
         : '<td colspan="5" class="soft">' + status(c) + '</td>') + '</tr>';
  });
  h += '</table>';

  h += '<h3>How to use it</h3>';
  h += '<h4>1. Pick a language</h4>';
  h += '<p>The buttons at the top switch between ' + andList(ORDER.map(function (c) { return esc(P.langs[c].name); })) + '. Each language has its own web; the page remembers the one you used last. When a word has a match in the other languages, a Same word in row under its meaning shows them, and clicking one takes you there.</p>';
  h += '<h4>2. Find a word</h4>';
  ORDER.forEach(function (c) { var Lg = P.langs[c]; h += '<p><span class="lname">' + Lg.en + '.</span> ' + Lg.about.find(tt(c)) + '</p>'; });
  h += '<p>The list under the box puts the most common words first. Arrow keys move through it and Enter opens the top one. Press <kbd>/</kbd> from anywhere to jump to the box. Click any example above to try it.</p>';
  h += '<h4>3. Read the word</h4>';
  h += '<p>The panel on the right shows the meaning, one example sentence with its English and the open word lit up in it, the related words grouped by how they are related, and the forms:</p><ul>';
  ORDER.forEach(function (c) { var Lg = P.langs[c]; h += '<li><span class="lname">' + Lg.en + ':</span> ' + Lg.about.forms + '.</li>'; });
  var tg = ORDER.filter(function (c) { return P.langs[c].toggle && !P.langs[c].toggleText; });
  var tgNames = []; tg.forEach(function (c) { var t = P.langs[c].toggle.toLowerCase(); if (tgNames.indexOf(t) < 0) tgNames.push(t); });
  h += '</ul><p>' + (tg.length ? 'In ' + andList(tg.map(function (c) { return P.langs[c].en; })) + ' a button beside the word hides the ' + andList(tgNames).replace(/ and /, ' or ') + ', for when you want to read the script on its own. ' : '') + 'A small label under a sentence means it refers to something real, such as a film, a singer or a festival.</p>';
  if (P.TONE_LABEL) h += '<p class="key"><span>Chinese tone colors:</span>' + [1, 2, 3, 4, 5].map(function (t) { return '<span class="t' + t + '">' + P.TONE_LABEL[t] + '</span>'; }).join('') + '</p>';
  h += '<h4>4. Follow a link</h4>';
  h += '<p>Each related word says how it is related. Click one and it becomes the open word. The arrow button takes you back, and Random drops you somewhere new.</p>';
  h += '<p class="key">' + REL_ORDER.map(function (r) { return '<span><u style="border-color:' + REL_COLOR[r] + '"></u>' + REL_LABEL[r] + ' (' + num(tot.rel[r] || 0) + ')</span>'; }).join('') + '</p>';
  h += '<h4>5. Look at the map</h4>';
  h += '<p>Every dot is a word and every line is a link. A bigger dot has more links. Around this word shows the open word and its neighbors, 1 to 3 steps out. Whole web shows every word of the language at once. Click a dot to open it, drag a dot to move it, drag the background to slide the map, scroll to zoom. Rest the pointer on a dot to light up its links.</p>';
  h += '<p class="key">' + Object.keys(POS_LABEL).map(function (p) { return '<span><i style="background:' + POS_COLOR[p] + '"></i>' + POS_LABEL[p] + ' (' + num(tot.pos[p] || 0) + ')</span>'; }).join('') + '</p>';

  h += '<h4>6. Connect two or three words</h4>';
  h += '<p>Type two or three words with commas between them, such as <code>dream, improvise, jazz</code>, and press Enter. The map shows the words that join them, one column per step for two words, or a triangle for three. The panel on the right lists the shortest routes. Click any route, or press <kbd>1</kbd> to <kbd>8</kbd>, <kbd>j</kbd> and <kbd>k</kbd> or the arrow keys, and the map and the panel show that route. Detours 0, 1 or 2 add words that are one or two steps off the shortest way.</p>';
  h += '<p>In Chinese routes, each character has its pinyin above it. In Japanese routes, each kanji has its furigana above it. Both also show on the map labels.</p>';

  h += '<h3>Behind the scenes</h3>';
  h += '<p>The page is <code>index.html</code> and a few script files in <code>js/</code>, with no libraries: <code>app.js</code> for the search, panel and map, <code>routes.js</code> for finding routes between words, <code>about-code.js</code> for the coding part of this page, and one file per language for what is special about it. The words live in one data file per language in <code>data/</code>. A build script writes each data file, so nobody edits them by hand. The page loads a language the first time you pick it.</p>';
  h += '<div class="pipe"><div><b>langs/xx/entries</b>one entry per word: meaning, links, example sentence</div><span>&rarr;</span><div><b>build_data.py</b>merges, makes every form, checks</div><span>&rarr;</span><div><b>data/xx.js</b>one list of words, one list of links</div><span>&rarr;</span><div><b>index.html</b>search, panel and map</div></div>';
  ORDER.forEach(function (c) {
    var Lg = P.langs[c], st = S[c];
    h += '<h4>' + Lg.en + ' <small class="soft">' + esc(Lg.name) + '</small></h4>';
    h += '<p>' + Lg.about.words + '</p>';
    h += '<p>' + (st && st.status === 'ok' ? Lg.about.sources(st.D) : Lg.about.sources({ meta: {} })) + '</p>';
    if (st && st.status === 'ok' && st.D.meta.built) h += '<p class="soft">Data built ' + esc(st.D.meta.built) + '.</p>';
    else if (status(c)) h += '<p class="soft">' + Lg.en + ' is ' + status(c) + '.</p>';
  });
  h += '<h4>Who wrote the meanings</h4>';
  h += '<p>The meanings, the links and the ' + num(tot.ex) + ' example sentences were written by Claude, in batches of 200 words, each batch by its own agent working from one written spec. A checker script rejects a batch until every word has a meaning, 3 or 4 valid links and a sentence. ' + num(tot.pop) + ' sentences lean on pop culture and ' + num(tot.news) + ' on recent events. No native speaker has reviewed them yet, so treat a strange one as a possible mistake. The forms are different: no one wrote those, the build makes them, as each language above explains.</p>';
  h += '<h4>Same word in other languages</h4>';
  h += '<p>' + (CROSS ? 'A separate build step, <code>build/build_cross.py</code>, matches words across the languages by their English meaning and part of speech, then applies a short list of hand fixes. It writes <code>data/cross.js</code>, which the page reads for the Same word in row.' : 'A separate build step, <code>build/build_cross.py</code>, will match words across the languages by their English meaning and part of speech. Its file, <code>data/cross.js</code>, is not there yet, so the Same word in row is hidden.') + '</p>';
  h += '<h4>What the build checks</h4>';
  h += '<p>Each word gets an id made of its spelling and its part of speech, so a verb and a noun with the same spelling are two dots. The build removes doubled links, then walks the web to make sure every word can be reached from every other one. An unreachable group is reported as an island and has to be bridged before the build counts as clean.</p>';
  h += '<h4>How search works</h4>';
  h += '<p>When a language opens, the page builds an index of keys for it: every word, every form, the romanization or pinyin, and every English meaning. Accents, tone marks and capitals are stripped from the keys and from what you type, and for Korean romanization and pinyin the spaces and hyphens are too. Typed Hangul is split into its letters, so a half-typed syllable already matches. An exact match on the word wins, then a form, then an exact English meaning, then anything that starts with your letters. Inside each group the more common word comes first.</p>';
  h += '<h4>How the map arranges itself</h4>';
  h += '<p>Nothing places the dots by hand. Every dot pushes the dots near it away, every link pulls its two ends together like a spring, and a weak pull toward the middle keeps the web from drifting off. The page runs those three forces many times a second and slows them down until the picture settles. To keep thousands of dots fast, the map is cut into squares and a dot only pushes against dots in its own square and the ones beside it. Steps out is a walk from the open word, one ring of neighbors at a time.</p>';
  if (P.aboutCode) h += P.aboutCode(aboutCtx());
  h += '<h4>Credits</h4>';
  h += '<p class="soft">' + ORDER.map(function (c) { var Lg = P.langs[c]; return Lg.about.credits ? Lg.en + '. ' + Lg.about.credits : ''; }).filter(function (x) { return x; }).join(' ') + '</p>';
  h += '</div>';
  return h;
}
function renderAbout() { var top = aboutView.scrollTop; aboutView.innerHTML = aboutHtml(); aboutView.scrollTop = top; }
function showAbout(on) {
  if (on === aboutOn) return;
  aboutOn = on;
  if (on) {
    renderAbout();
    ORDER.forEach(function (c) { ensure(c, function () { if (aboutOn) renderAbout(); }); });
  }
  aboutView.className = on ? 'on' : '';
  document.getElementById('about').className = on ? 'on' : '';
  if (on) { aboutView.scrollTop = 0; sug.style.display = 'none'; }
}
document.getElementById('about').onclick = function () { showAbout(!aboutOn); };
aboutView.addEventListener('click', function (ev) {
  if (ev.target.id === 'aboutClose') { showAbout(false); return; }
  var t = ev.target.closest('.try');
  if (!t) return;
  var c = t.getAttribute('data-l'), q = t.getAttribute('data-q');
  if (c !== lang || !D) { showAbout(false); setLang(c, { q: q }); return; }
  var pw = q && parseWords(q);
  if (pw && !pw.msg && pw.nodes.length >= 2 && pw.nodes.every(Boolean)) { startWeb(pw.nodes); return; }
  var hit = q && find(q)[0];
  if (hit) go(hit.n); else showAbout(false);
});

// ---------- Add with Claude ----------
// Only when the page is served by server.py (run.sh): a word with no exact match gets a button that
// queues a job; Claude adds the word to every language and rebuilds. Opened from file://, no button.
var ADD = { can: false, timer: null };
var addBar = document.getElementById('addStatus');
ADD.label = function (q) { return '<span class="plus">+</span> Add <b>' + esc(q) + '</b> to all ' + NUM_WORD[ORDER.length] + ' languages with Claude'; };
ADD.start = function (q) { return; // read-only gallery copy

  sug.style.display = 'none'; box.blur();
  fetch('api/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: q, lang: lang }) })
    .then(function (r) { return r.json(); })
    .then(function (d) { if (d.error) { ADD.show([{ status: 'failed', q: q, note: d.error }]); return; } box.value = ''; ADD.poll(); })
    .catch(function () { ADD.show([{ status: 'failed', q: q, note: 'The server did not answer. Is run.sh running?' }]); });
};
ADD.seen = function () { try { return JSON.parse(load('addSeen') || '[]'); } catch (e) { return []; } };
ADD.dismiss = function (id) { var s = ADD.seen(); s.push(id); save('addSeen', JSON.stringify(s.slice(-50))); ADD.poll(); };
ADD.show = function (jobs) {
  var seen = ADD.seen();
  jobs = jobs.filter(function (j) { return !j.id || seen.indexOf(j.id) < 0; });
  if (!jobs.length) { addBar.style.display = 'none'; return; }
  addBar.innerHTML = jobs.slice(0, 3).map(function (j) {
    var x = j.id ? ' <button data-dismiss="' + esc(j.id) + '" title="Hide">&times;</button>' : '';
    if (j.status === 'queued') return '<div>Waiting to add <b>' + esc(j.q) + '</b> (another word is being added first)</div>';
    if (j.status === 'running') return '<div class="busy">Claude is adding <b>' + esc(j.q) + '</b> to all ' + NUM_WORD[ORDER.length] + ' languages. This takes several minutes; you can keep exploring.</div>';
    if (j.status === 'done') {
      var r = j.result || {}, o = r.open || {};
      return '<div class="ok"><b>' + esc(j.q) + '</b> ' + (r.status === 'exists' ? 'was already in the web.' : 'is in the web now.') + ' ' + esc(r.note || '') +
        (o.lang && o.id ? ' <button data-open="' + esc(o.lang) + '" data-oid="' + esc(o.id) + '">Open it</button>' : '') + x + '</div>';
    }
    return '<div class="bad">Could not add <b>' + esc(j.q) + '</b>. ' + esc(j.note || '') + x + '</div>';
  }).join('');
  addBar.style.display = 'block';
};
ADD.poll = function () {
  clearTimeout(ADD.timer);
  fetch('api/jobs').then(function (r) { return r.json(); }).then(function (d) {
    var jobs = d.jobs || [];
    // show running and queued jobs, and those that finished in the last day
    var day = Date.now() - 864e5;
    ADD.show(jobs.filter(function (j) { return j.status === 'queued' || j.status === 'running' || new Date(j.finished || j.created).getTime() > day; }));
    if (jobs.some(function (j) { return j.status === 'queued' || j.status === 'running'; })) ADD.timer = setTimeout(ADD.poll, 5000);
  }).catch(function () {});
};
addBar.addEventListener('click', function (ev) {
  var d = ev.target.closest('[data-dismiss]');
  if (d) { ADD.dismiss(d.getAttribute('data-dismiss')); return; }
  var o = ev.target.closest('[data-open]');
  if (o) {
    var c = o.getAttribute('data-open'), id = o.getAttribute('data-oid');
    // reload so every data file and cross.js is read fresh
    var search = '?lang=' + encodeURIComponent(c), hash = '#' + c + ':' + encodeURIComponent(id);
    if (search === location.search) { location.hash = hash; location.reload(); }
    else location.href = location.pathname + search + hash;
  }
});
if (false) { // read-only gallery copy: Add with Claude removed
  fetch('api/ping').then(function (r) { return r.json(); }).then(function (d) { ADD.can = !!(d && d.ok && d.claude); if (ADD.can) ADD.poll(); }).catch(function () {});
}

// ---------- start ----------
resize();
var startLang = params.get('lang'), wantAbout = location.hash === '#about';
var then0 = { ids: null, sel: 0, q: params.get('q'), about: wantAbout, fallback: null };
if (!wantAbout && location.hash.length > 1) {
  var ph = parseHash(location.hash.slice(1));
  if (ph && ph.lang && (!startLang || startLang === ph.lang)) { startLang = ph.lang; then0.ids = ph.ids; then0.sel = ph.sel; }
}
if (ORDER.indexOf(startLang) < 0) startLang = load('lang');
if (ORDER.indexOf(startLang) < 0) {
  // first visit: English first, French if English is not built
  if (ORDER.indexOf('en') >= 0) { startLang = 'en'; then0.fallback = ORDER.indexOf('fr') >= 0 ? 'fr' : ORDER[1] || ORDER[0]; }
  else startLang = ORDER.indexOf('fr') >= 0 ? 'fr' : ORDER[0];
}
setLang(startLang, then0);
function selRouteIds() { var ro = bridge && R.routeOf(bridge, bridge.sel); return ro ? selWords().map(function (n) { return n.id; }) : []; }
window.PWWdebug = {
  about: showAbout, go: go, find: find, setLang: setLang, jump: jump,
  byId: function () { return byId; }, S: S, bridge: function () { return bridge; }, startBridge: startBridge,
  startWeb: startWeb, selectRoute: selectRoute, parseHash: parseHash, parseWords: parseWords, readingLayout: readingLayout, readingsOn: readingsOn,
  routes: R, addCrossKeys: addCrossKeys,
  state: function () {
    var B = bridge, first = B && (B.kind === 3 ? B.trees[0] && B.trees[0].legs : B.paths[0] && [B.paths[0]]);
    return { lang: lang, status: ST && ST.status, current: current && current.id, view: view.length, edges: viewEdges.length, mode: mode,
      bridge: B && { a: B.ends[0].id, b: B.ends[1].id, d: B.kind === 3 ? B.S : B.d, count: B.count, path: B.kind === 2 && B.paths[0] ? B.paths[0].map(function (n) { return n.id; }) : first ? first[0].map(function (n) { return n.id; }) : undefined },
      web: B && { kind: B.kind, ends: B.ends.map(function (n) { return n.id; }), d: B.kind === 2 ? B.d : undefined, S: B.kind === 3 ? B.S : undefined, count: B.count, sel: B.sel, route: selRouteIds(), line: !!B.line },
      history: history.length, cross: !!CROSS, sec: document.body.classList.contains('nosec'),
      tier3: viewEdges.filter(function (e) { return e.tier === 3; }).map(function (e) { return R.edgeKey(e.a, e.b); }).sort() };
  }
};
requestAnimationFrame(tick);
})();
