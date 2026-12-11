// Polyglot Word Web: the "How it works in code" part of the About page.
// Real source is printed with fn.toString() for short functions. Every number comes from ctx
// (the FORCE table, live counts, the last route search), so this text cannot drift from app.js.
(function () {
'use strict';
var P = window.PWWUI = window.PWWUI || {};

function pre(ctx, src) { return '<pre class="code">' + ctx.esc(src) + '</pre>'; }
function live(ctx, x) { return '<span class="live">' + ctx.esc(String(x)) + '</span>'; }
function count(ctx, code) {
  for (var i = 0; i < ctx.counts.length; i++) if (ctx.counts[i][0] === code) return ctx.counts[i][1];
  return null;
}
function code(s) { return '<code>' + s + '</code>'; }
// source text of a real function, trimmed
function src(f) { return String(f).replace(/^\s+|\s+$/g, ''); }

// three words that exist in the open language, for a try chip. Looked up at render time in the loaded data.
var WANT = ['dream', 'music', 'practice', 'success', 'friend', 'time', 'life', 'love', 'water'];
function sample(lang) {
  var D = window.PWW && window.PWW[lang];
  if (!D || !D.nodes) return null;
  var by = {}, out = [];
  D.nodes.forEach(function (n) {
    var g = String(n.g || '').split(/[,;]/)[0].replace(/^to /, '').trim().toLowerCase();
    if (lang === 'en') g = String(n.w || '').toLowerCase();
    if (!by[g] && n.pos === 'noun') by[g] = n;
  });
  WANT.forEach(function (g) { if (out.length < 3 && by[g]) out.push(by[g].w); });
  return out.length === 3 ? out : null;
}

function tryLine(ctx) {
  var s = sample(ctx.lang), h;
  if (ctx.last) {
    h = '<p>The last route search on this page, for ' + (ctx.last.kind === 3 ? 'three' : 'two') + ' words, took ' + live(ctx, ctx.last.ms.toFixed(1)) + ' ms. It made ' + live(ctx, ctx.last.passes) +
      ' passes over the web and visited ' + live(ctx, ctx.num(ctx.last.visited)) + ' words in all. These numbers are live and change with each search.</p>';
  } else {
    h = '<p>You have not made a search yet, so there is no live timing here. ' +
      (s ? 'Try ' + ctx.tt(ctx.lang)(s.join(', ')) + ' (click it to open that web), then come back to this page.' : 'Type two or three words separated by commas in the search box, then come back to this page.') + '</p>';
  }
  return h;
}

function aboutCode(ctx) {
  var F = ctx.FORCE, fns = ctx.fns, R = ctx.R, h = '';
  var fr = count(ctx, 'fr');
  var total = 0, links = 0;
  ctx.counts.forEach(function (c) { if (c[1]) { total += c[1].words; links += c[1].links; } });

  h += '<h3>How it works in code</h3>';
  h += '<p>This part is for reading the program itself. It is plain JavaScript with no libraries. Every code box below is the real source, copied from the running page, or a short sketch marked in short. The numbers in ' +
    '<span class="live">this color</span> are read from the running page when you open About.</p>';

  // 1
  h += '<h4>1. A web is two lists</h4>';
  h += '<p>Each language is one file, <code>data/&lt;code&gt;.js</code>. It sets <code>window.PWW.&lt;code&gt; = {meta, nodes, edges}</code>. A node is a word. It has an <code>id</code> made of the word and its part of speech (<code>word|pos</code>), the spelling <code>w</code>, <code>pos</code>, the English meaning <code>g</code>, a <code>rank</code> (lower is more common), related words <code>rel</code>, an example <code>ex</code>, and the forms of that language. An edge is a short list, <code>[idA, idB, kind]</code>, and kind is one of near, opposite, family or theme.</p>';
  h += '<p>A list of edges is hard to walk, so <code>prepare()</code> builds a lookup table, <code>byId</code>, and gives each node a <code>links</code> list. Each edge is added to both ends, with an <code>out</code> flag that remembers which end the edge started from. After that, the neighbors of any word are one list away. Right now the page holds ' +
    live(ctx, ctx.num(total)) + ' words and ' + live(ctx, ctx.num(links)) + ' links across the languages that have loaded.</p>';
  h += '<table class="langtab"><tr><th></th><th>words (nodes)</th><th>links (edges)</th></tr>' + ctx.counts.map(function (c) {
    var Lg = P.langs[c[0]];
    return '<tr><td>' + ctx.esc(Lg ? Lg.en : c[0]) + '</td>' + (c[1] ? '<td>' + live(ctx, ctx.num(c[1].words)) + '</td><td>' + live(ctx, ctx.num(c[1].links)) + '</td>' : '<td colspan="2" class="soft">not loaded yet</td>') + '</tr>';
  }).join('') + '</table>';

  // 2
  h += '<h4>2. Loading without a server</h4>';
  h += '<p>A page opened from a file cannot use <code>fetch</code>, because the browser blocks it. So <code>addScript()</code> adds a <code>&lt;script&gt;</code> tag for the data file instead. The data file runs when it arrives and sets the global variable. <code>ensure(code)</code> loads a language once. If a second call comes while the file is still loading, its callback waits in a queue. A language is always in one of four states: loading, ok, missing or empty.</p>';
  h += '<p>A language loads when you open it. The file <code>data/cross.js</code>, which links the same word across languages, loads once. The page turns its groups into a lookup from each word id to its partners in the other languages. That lookup draws the Same word in row.</p>';

  // 3
  h += '<h4>3. Search</h4>';
  var cur = count(ctx, ctx.lang);
  h += '<p>When a language loads, the page builds <code>INDEX</code>: one flat list of keys' + (cur && cur.keys ? ' (' + live(ctx, ctx.num(cur.keys)) + ' keys for ' + ctx.esc(ctx.langName || ctx.lang) + ' right now)' : '') + '. Each key is an object with <code>k</code> (the text to match), <code>n</code> (its node), <code>how</code> and an optional penalty <code>pen</code>. The value of <code>how</code> says what the key is: 0 the word itself, 1 a form or another spelling, 2 an English meaning.</p>';
  h += '<p><code>fold()</code> makes text comparable. It lowercases, splits each accented letter into the letter plus its accent mark (normal form NFD), and drops the marks. Keys and what you type both go through it.</p>';
  h += '<p><code>find()</code> scans every key and gives it a score. A lower score is better. The tiers are:</p><ul>' +
    '<li>An exact match on a word or a form scores how + pen + tie.</li>' +
    '<li>A key that starts with your text scores 4 + how + pen + tie.</li>' +
    '<li>For Han characters, a key that contains your text scores 8 + tie.</li>' +
    '<li>A whole English meaning scores 2 or more.</li>' +
    '<li>An English meaning that starts with your text scores 6 + tie.</li>' +
    '<li>An English meaning with a word that starts with your text scores 7 + tie.</li></ul>';
  h += '<p>The tie is the word rank divided by 1000, and at most .5, so a common word wins inside its tier. The best score per word is kept and the top 14 words show. When the best score is under 4, the page records that something matched exactly (<code>find.exact</code>). That is how the box decides whether to search for one word or treat your commas as a route.</p>';
  h += '<p>A plain scan of every key is fast enough here, so there is no search tree. ' + (ctx.findMs != null ? 'The last search took ' + live(ctx, ctx.findMs) + ' ms.' : 'It has not run yet.') + ' Simple code is a good choice when the data is small.</p>';

  // 4
  h += '<h4>4. A route between two words</h4>';
  h += '<p>To find the shortest route, the page uses breadth-first search (BFS). It keeps a queue of words. It takes the first word off the queue, looks at its links, and gives each new word a distance one more than its own. Because the queue is first in, first out, the web is explored one ring at a time: all words at distance 1, then all at 2, and so on. This is the real function, from <code>js/routes.js</code>:</p>';
  h += pre(ctx, src(R.bfs));
  h += '<p>The page runs it from both words. Call the tables <code>dA</code> and <code>dB</code>, and the shortest distance <code>d</code>. A word lies on some shortest route exactly when <code>dA + dB = d</code>. Those are the words the map keeps in view.</p>';
  h += '<p>Counting the routes uses dynamic programming. Sort the on-route words into layers by <code>dA</code>. Each word\'s count is the sum of its neighbors\' counts one layer back. The first word has count 1. The count of the second word is the number of shortest routes, and no route is listed to find it.</p>';
  h += '<p>Listing is a depth-first walk. From the first word, it steps only to a neighbor that is one step farther from A and one step closer to B. It tries common words first and stops after 8 routes. This is the idea in short:</p>';
  h += pre(ctx, 'walk(word, path):\n  if 8 routes found: stop\n  if word is B: save path\n  for each link, common words first:\n    if dA grows by 1 and dB shrinks by 1:\n      walk(neighbor, path + word)');
  h += '<p>The Detours buttons widen the picture. With detour k, a word stays in view when <code>dA + dB &lt;= d + k</code>.</p>';
  h += tryLine(ctx);

  // 5
  h += '<h4>5. Three words</h4>';
  h += '<p>Three words need a different shape. The smallest set of links that joins three words is a tree with at most one branching word, the meeting word. If no word branches, the tree is a line, and one of the three words sits in the middle.</p>';
  h += '<p>The page runs three BFS searches, one from each word, with a version that also counts routes (<code>bfsCount</code>). The meeting words are the words where <code>dA + dB + dC</code> is smallest. That smallest total is called S, the number of links in the best tree.</p>';
  h += '<p>The number of trees is a sum over the meeting words. Each meeting word adds <code>wA x wB x wC</code>, where each w is how many shortest routes reach the meeting word from that end. The three legs are chosen separately, so their counts multiply.</p>';
  h += '<p>The page lists trees in turn: up to 3 for each meeting word, rotating through the meeting words, 8 at most. To list the legs it runs one more BFS from each meeting word it uses, and walks from each end toward that word one step at a time, the same way the two-word walk does.</p>';
  h += '<p>Detours use three more searches, one for each end. Each search starts from every word at once, and each word starts with its own cost: the other two ends\' distances to it. Words are processed in buckets by cost. This is Dial\'s version of Dijkstra\'s algorithm, and it works here because every link costs exactly 1. Add the distance from the third end, take the smallest of the three results, and you have, for every word, the size of the smallest tree that joins the three and passes through it. A word stays in view when that size is at most <code>S + k</code>. With only two words the same idea comes down to <code>dA + dB &lt;= d + k</code>. In short:</p>';
  h += pre(ctx, 'cost[word] = start cost, for every word\nfor c = 0, 1, 2 ...:        // one bucket per cost\n  for each word in bucket[c]:\n    for each neighbor:\n      if c + 1 is cheaper, put it in bucket[c + 1]');

  // 6
  h += '<h4>6. How the web is drawn</h4>';
  h += '<p>The web is drawn on one <code>&lt;canvas&gt;</code>. The page sizes it by <code>devicePixelRatio</code> (DPR), so a sharp screen gets more pixels, and calls <code>setTransform(DPR, ...)</code> so the drawing code can still use ordinary screen units.</p>';
  h += '<p>The camera is three numbers, <code>{x, y, k}</code>: the point in the world at the center of the screen and the zoom. Each word has a world position. These two functions turn a world position into a screen position. The screen position is the offset from the camera, times the zoom, plus half the screen:</p>';
  h += pre(ctx, src(fns.sx) + '\n' + src(fns.sy));
  h += '<p>The page runs the same loop all the time. On every <code>requestAnimationFrame</code>, <code>tick()</code> does three things. In short:</p>';
  h += pre(ctx, 'if (alpha > ' + F.stop + ') step();            // one layout step\ncamera = camera + (target - camera) * 0.14;  // ease 14 percent of the way\ndraw();\nrequestAnimationFrame(tick);');
  h += '<p><code>draw()</code> paints the links first, sorted so the selected route is on top, then each word\'s dot and its label. A dot\'s size comes from <code>radius()</code>. A word with more links gets a bigger dot. The open word and the end words of a route get a set size and a ring. To find the dot under the pointer, <code>nodeAt()</code> checks every dot and keeps the nearest one within its radius plus 7 pixels:</p>';
  h += pre(ctx, src(fns.radius) + '\n\n' + src(fns.nodeAt));
  h += '<p>Zoom uses the mouse wheel. Each wheel event multiplies <code>k</code> by <code>e^(-deltaY x 0.0016)</code> and keeps it between .12 and 4. The page then moves the camera so the world point under the pointer stays under the pointer. That is why zoom feels like it grows from your cursor.</p>';

  // 7
  h += '<h4>7. The force layout</h4>';
  var steps = Math.round(Math.log(F.stop) / Math.log(F.cool));
  h += '<p>Nothing places the dots by hand. Each step of <code>step()</code> applies three forces, then moves the dots. A value called <code>alpha</code> scales every force. It starts at 1 and shrinks, so the picture settles.</p><ul>' +
    '<li>Repulsion. Nearby dots push each other apart. The code adds <code>dx * rep / d2</code> to the velocity, where d2 is the squared distance. The push has strength <code>rep / d</code>, so it falls off with distance. The number rep is ' + live(ctx, F.rep.local) + ' around one word and ' + live(ctx, F.rep.all) + ' in the whole web.</li>' +
    '<li>Link springs. Each link pulls its two ends toward a rest length of ' + live(ctx, F.len.local) + ' px (' + live(ctx, F.len.all) + ' px in the whole web), with stiffness ' + live(ctx, F.spring) + '.</li>' +
    '<li>A weak pull toward the center, ' + live(ctx, F.pull.local) + ' (' + live(ctx, F.pull.all) + ' in the whole web), so the web does not drift away.</li></ul>';
  h += '<p>In short, one step does this:</p>';
  h += pre(ctx, 'push apart:   v += (dx * ' + F.rep.local + ' / d2) * alpha\nsprings:      v += dx * (d - ' + F.len.local + ') / d * ' + F.spring + ' * alpha\ncenter pull:  v += (center - x) * ' + F.pull.local + ' * alpha\nv = v * ' + F.damp + '                 // friction\nx = x + clamp(v, -' + F.cap + ', ' + F.cap + ')   // a move is capped per axis\nalpha = alpha * ' + F.cool);
  h += '<p>Velocity is multiplied by ' + live(ctx, F.damp) + ' each step, and a single move is capped at ' + live(ctx, F.cap) + ' px per axis, so a dot cannot shoot off the screen. Alpha is multiplied by ' + live(ctx, F.cool) + ' each step. The layout stops when alpha falls to ' + live(ctx, F.stop) +
    ', which takes ln(' + F.stop + ') / ln(' + F.cool + ') = ' + live(ctx, steps) + ' steps. Before the first frame, ' + live(ctx, F.warm.local) + ' steps run in advance (' + live(ctx, F.warm.all) + ' the first time the whole web opens). After that alpha gets a floor of ' + live(ctx, F.floor) + ', and dragging a dot raises it to ' + live(ctx, F.reheat) + ' so the web reacts.</p>';
  h += '<h4>The spatial grid</h4>';
  h += '<p>Comparing every pair of dots costs about n squared. ' + (fr ? 'The whole French web has ' + live(ctx, ctx.num(fr.words)) + ' words, so that is ' + live(ctx, ctx.num(fr.words * (fr.words - 1) / 2)) + ' pairs, at every step. ' : '') + 'The fix is a grid. Dots only push each other inside a short range, so the page sorts them into cells of ' + live(ctx, F.cell.local) + ' px (' + live(ctx, F.cell.all) + ' px in the whole web). A pair further apart than one cell is skipped.</p>';
  h += '<p>Each cell is compared with itself and with 4 of its 8 neighbors: right, lower-left, below and lower-right. The other 4 neighbors do the same check from their side, so each pair of cells is checked once. The work drops from about n squared to about n times the number of dots in a cell and its neighbors.</p>';
  h += '<h4>Route mode</h4>';
  h += '<p>In a two-word route the layout is not free. Each word\'s x position is set by distance: <code>x = -SP/2 + SP * a / (a + b)</code>, where a and b are its distances from the two ends and <code>SP = max(minSpan, stepPx * d)</code>. Here minSpan is ' + live(ctx, F.minSpan) + ' px and stepPx is ' + live(ctx, F.stepPx) + ' px per step. That is why the words fall into columns, one per step. Only y floats, so the forces untangle each column.</p>';
  h += '<p>When one of three words lies on the way between the other two, the page uses the same columns, with the outer two words at the ends and the middle word fixed in its column on the center line.</p>';
  h += '<p>In a three-word route with no word in the middle, the ends sit on a triangle with sides close to proportional to their distances apart (a very flat triangle is made taller, so the words have room). Every other word is pulled, with strength ' + live(ctx, F.aim) + ', to a weighted average of the three corners, where each corner counts 1 divided by that word\'s distance from it. The push and the springs still apply. A word close to one end lands near that corner, and a meeting word that is not one of the ends lands inside the triangle.</p>';

  // 8
  h += '<h4>8. Readings: pinyin and furigana</h4>';
  h += '<p>A reading is small text over a word. In the panel and in route cards it is HTML: the <code>&lt;ruby&gt;</code> element holds the word, and a <code>&lt;rt&gt;</code> element inside it holds the reading, which the browser places above.</p>';
  h += '<p>Chinese gets one pinyin syllable per character, colored by tone. Japanese gets furigana, which is harder, because a word like 食べる mixes kanji and kana and the reading belongs only to the kanji. The code builds a regular expression from the word. Kana are kept as they are and each run of kanji becomes a capture group. For 食べる it builds <code>^(.+?)べる$</code>. Matched against the kana reading たべる, the group captures た, and た goes over 食. If a word does not match, the code falls back to putting the whole reading over the word.</p>';
  if (P.langs && P.langs.en) h += '<p>The English Help line uses the same ruby hook. The word in the student\'s own language comes from the cross-language map, so it is the same word that the Same word in row shows' + '.</p>';
  h += '<p>On the canvas there is no ruby element, so <code>readingLayout()</code> does the work. It measures each piece with <code>measureText</code>, centers each reading over its own part of the word, then pushes readings apart from left to right so they never overlap. If the line grew, it is centered again.</p>';
  return h;
}

P.aboutCode = aboutCode;
})();
