// English: search keys, panel and the Help line (data shape in SPEC.md, "English").
// Built for ESL students who write in English: forms, word family, collocations, patterns and a
// Watch out line sit in the panel, and a Help button shows each word in the student's own language
// (through the same "Same word in" links) under English words, on route chips and on the map.
(function () {
'use strict';
var P = window.PWWUI, esc = P.esc, fold = P.fold;

// ---------- a few small lookups ----------
var POSL = { verb: 'v', noun: 'n', adj: 'a', adv: 'd', expr: 'x' };
var HEADS = null;
function headSet() {
  if (HEADS) return HEADS;
  HEADS = {};
  var D = window.PWW && window.PWW.en;
  (D && D.nodes || []).forEach(function (n) { HEADS[n.id] = 1; });
  return HEADS;
}
function altsOf(s) { return P.alts(s); }
function formsOf(n) {
  var seen = {}, out = [];
  function add(v) { if (v && v !== n.w && !seen[v]) { seen[v] = 1; out.push(v); } }
  if (n.c) ['s', 'past', 'pp', 'ing'].forEach(function (k) { altsOf(n.c[k]).forEach(add); });
  altsOf(n.pl).forEach(add);
  (n.cmp || []).forEach(function (v) { altsOf(v).forEach(add); });
  return out;
}
function allForms(n) {
  var out = [n.w].concat(formsOf(n)).concat(n.br || []);
  return out.filter(function (v, i) { return v && out.indexOf(v) === i; });
}

// ---------- the Help line ----------
var HELP_ORDER = ['', 'zh', 'ko', 'ja', 'es', 'fr', 'sr', 'el'];
var HELP_NAME = { zh: '中文', ko: '한국어', ja: '日本語', es: 'Español', fr: 'Français', sr: 'Српски', el: 'Ελληνικά' };
var HELP_EN = { zh: 'Chinese', ko: 'Korean', ja: 'Japanese', es: 'Spanish', fr: 'French', sr: 'Serbian', el: 'Greek' };
var HELP_KEY = 'pww.help.en';
function helpState() {
  try { var v = localStorage.getItem(HELP_KEY) || ''; return HELP_ORDER.indexOf(v) >= 0 ? v : ''; } catch (e) { return ''; }
}
function helpWord(n) {
  var code = helpState();
  if (!code || !document.body.classList.contains('lang-en')) return '';
  var list = P.crossOf ? P.crossOf('en', n.id) : [];
  for (var i = 0; i < list.length; i++) if (list[i][0] === code) return String(list[i][1]).split('|')[0];
  return '';
}

// ---------- the example sentence: the word and its forms lit up ----------
function markRe(n) {
  var fs = allForms(n).sort(function (a, b) { return b.length - a.length; });
  return fs.map(function (f) { return { f: f, parts: f.split(' ') }; });
}
function markText(n, raw) {
  var text = esc(raw || ''), fs = markRe(n), phr = n.phr || (n.pos === 'verb' && n.w.indexOf(' ') > 0);
  if (phr) {
    // a phrasal verb may be split: "give it up", "picked the phone up" (up to 3 words between)
    var seen = {};
    fs.forEach(function (x) {
      if (x.parts.length < 2) return;
      var verb = x.parts.slice(0, -1).join(' '), part = x.parts[x.parts.length - 1];
      if (seen[x.f]) return; seen[x.f] = 1;
      var re = new RegExp('(^|[^\\p{L}\'])(' + P.reEsc(verb) + ')((?:\\s+[\\p{L}\']+){0,3}?)(\\s+)(' + P.reEsc(part) + ')(?![\\p{L}\'])', 'giu');
      text = text.replace(re, function (m, a, v, mid, sp, p) { return a + '<mark>' + v + '</mark>' + mid + sp + '<mark>' + p + '</mark>'; });
    });
    return text;
  }
  var src = fs.map(function (x) { return P.reEsc(x.f).replace(/ /g, '\\s+'); }).join('|');
  var re2 = new RegExp('(^|[^\\p{L}\'])(' + src + ')(?![\\p{L}\'])', 'giu');
  return text.replace(re2, function (m, a, w) { return a + '<mark>' + w + '</mark>'; });
}
function exHtml(n) {
  var ref = n.ex.tag ? '<div class="ref">' + (P.EX_TAG[n.ex.tag] || esc(n.ex.tag)) + (n.ex.ref ? ' · ' + esc(n.ex.ref) : '') + '</div>' : '';
  return '<div class="ex"><div class="t">' + markText(n, n.ex.t) + '</div>' + ref + '</div>';
}

// ---------- the panel under the example ----------
var PAT_TEXT = {
  'noun': 'W something', 'to do': 'W to do something', 'doing': 'W doing something', 'that': 'W that ...',
  'wh': 'W what, where or how ...', 'sb to do': 'W someone to do something', 'sb do': 'W someone do something',
  'sb sth': 'W someone something', 'sth to sb': 'W something to someone'
};
function patHtml(n) {
  if (!n.pat || !n.pat.length) return '';
  var rows = n.pat.map(function (p) {
    var t = PAT_TEXT[p] || (p.indexOf('prep:') === 0 ? 'W ' + p.slice(5) + ' something' : p);
    return '<li>' + esc(t).replace(/^W/, '<span class="en-w">' + esc(n.w) + '</span>') + '</li>';
  });
  return '<h3>Patterns</h3><ul class="en-pat">' + rows.join('') + '</ul>';
}
function cell(v) { return v ? esc(v) : '&mdash;'; }
function formsHtml(n) {
  var h = '', c = n.c;
  if (n.pos === 'verb' && c) {
    h = '<table><tr><th>base</th><th>he, she, it</th><th>past</th><th>past participle</th><th>-ing</th></tr>' +
        '<tr><td>' + esc(n.w) + '</td><td>' + cell(c.s) + '</td><td>' + cell(c.past) + '</td><td>' + cell(c.pp) + '</td><td>' + cell(c.ing) + '</td></tr></table>';
  } else if (n.pos === 'noun') {
    var pl = n.pl ? esc(n.pl) : (n.cnt === 'u' ? 'no plural' : n.cnt === 'p' ? 'plural only' : '');
    if (pl) h = '<table><tr><th>singular</th><th>plural</th></tr><tr><td>' + esc(n.w) + '</td><td' + (n.pl ? '' : ' class="none"') + '>' + pl + '</td></tr></table>';
  } else if (n.pos === 'adj' && n.cmp) {
    h = '<table><tr><th>base</th><th>comparative</th><th>superlative</th></tr><tr><td>' + esc(n.w) + '</td><td>' + esc(n.cmp[0]) + '</td><td>' + esc(n.cmp[1]) + '</td></tr></table>';
  }
  if (n.br && n.br.length) h += '<p class="note en-br">British spelling: ' + n.br.map(esc).join(', ') + '</p>';
  return h ? '<h3>Forms</h3><div class="en-forms">' + h + '</div>' : '';
}
var FAM_COLS = [['n', 'noun'], ['v', 'verb'], ['a', 'adjective'], ['d', 'adverb']];
function famHtml(n) {
  if (!n.fam || !n.fam.length) return '';
  var cols = { n: [], v: [], a: [], d: [] }, heads = headSet(), me = POSL[n.pos];
  if (cols[me]) cols[me].push('<span class="en-fam-on">' + esc(n.w) + '</span>');
  n.fam.forEach(function (x) {
    var id = x[0] + '|' + x[1];
    if (!cols[x[1]]) return;
    cols[x[1]].push(heads[id] ? '<span class="chip" data-id="' + esc(id) + '">' + esc(x[0]) + '</span>' : '<span class="en-fam-word">' + esc(x[0]) + '</span>');
  });
  var h = '<h3>Word family</h3><div class="en-fam">';
  FAM_COLS.forEach(function (c) {
    h += '<div><i>' + c[1] + '</i>' + (cols[c[0]].length ? cols[c[0]].join('') : '<span class="en-fam-none">&mdash;</span>') + '</div>';
  });
  return h + '</div>';
}
function colHtml(n) {
  if (!n.col || !n.col.length) return '';
  return '<h3>Goes with</h3><ul class="en-col">' + n.col.map(function (s) { return '<li>' + markText(n, s) + '</li>'; }).join('') + '</ul>';
}
function errHtml(n) {
  if (!n.err) return '';
  return '<h3>Watch out</h3><div class="en-err"><div class="no"><span>Not:</span> ' + esc(n.err.no) + '</div><div class="yes"><span>Say:</span> ' + esc(n.err.yes) + '</div>' +
         (n.err.why ? '<div class="why">' + esc(n.err.why) + '</div>' : '') + '</div>';
}

// ---------- search words ----------
function say(right) { return String(right).split(' / ').join(' or '); }
function via(e) {
  if (!e.kind) return e.via ? esc(e.via) : '';
  var w = e.n.w;
  if (e.kind === 'form') return 'a form of ' + esc(w) + ': ' + esc(e.form);
  if (e.kind === 'family') return 'in the family of ' + esc(w);
  if (e.kind === 'british') return 'British spelling of ' + esc(w);
  if (e.mk === 'upl') return esc(e.form) + ': ' + esc(w) + ' has no plural. Say some ' + esc(w) + '.';
  return esc(e.form) + ' is not a word. Say ' + esc(say(e.right)) + '.';
}

// ---------- the CSS this file needs, so index.html stays as it is ----------
if (!document.getElementById('css-en')) {
  var st = document.createElement('style');
  st.id = 'css-en';
  st.textContent =
    '.en-ipa { display: block; color: var(--dim); font-size: 15px; margin: -4px 0 6px; }' +
    '.en-forms table { border-collapse: collapse; background: var(--panel2); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }' +
    '.en-forms th { font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); text-align: left; padding: 6px 12px 2px; }' +
    '.en-forms td { padding: 2px 12px 8px; font-size: 16px; }' +
    '.en-forms td.none { color: var(--dim); }' +
    '.en-br { margin: 6px 0 0; }' +
    '.en-fam { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }' +
    '.en-fam > div { background: var(--panel2); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px 8px; display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }' +
    '.en-fam i { font-style: normal; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); }' +
    '.en-fam-on { color: var(--accent); border-bottom: 2px solid var(--accent); }' +
    '.en-fam-word, .en-fam-none { color: var(--dim); }' +
    '.en-col, .en-pat { margin: 0; padding-left: 18px; line-height: 1.6; }' +
    '.en-col mark { background: none; color: var(--accent); }' +
    '.en-w { color: var(--accent); }' +
    '.en-err { background: var(--panel2); border: 1px solid var(--line); border-radius: 8px; padding: 9px 12px; line-height: 1.5; }' +
    '.en-err span { display: inline-block; min-width: 38px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; }' +
    '.en-err .no span { color: #d98a8a; }' +
    '.en-err .yes span { color: #8fc98d; }' +
    '.en-err .why { color: var(--dim); margin-top: 4px; }' +
    '.en-lv { color: var(--accent); }' +
    '.en-try { color: var(--accent); }';
  document.head.appendChild(st);
}

P.langs.en = {
  code: 'en', name: 'English', en: 'English', htmlLang: 'en',
  placeholder: 'English word, any form, or a word in your language',
  strip: /^(to |the |a |an )/,
  glossSearch: false, crossSearch: true, writeHint: true, adjVerbs: false, noForms: false,
  display: function (n) { return n.w; },
  keys: function (n, push) {
    var heads = headSet();
    push({ k: fold(n.w), how: 0 });
    formsOf(n).forEach(function (v) { push({ k: fold(v), how: 1, form: v, kind: 'form' }); });
    (n.fam || []).forEach(function (x) {
      if (!heads[x[0] + '|' + x[1]]) push({ k: fold(x[0]), how: 1, pen: .5, kind: 'family' });
    });
    (n.br || []).forEach(function (v) { push({ k: fold(v), how: 1, kind: 'british' }); });
    (n.mk || []).forEach(function (m) { push({ k: fold(m[0]), how: 1, pen: 1, kind: 'mistake', mk: m[2], form: m[0], right: m[1] }); });
  },
  via: via,
  emptyHtml: 'Type an English word in the box. Any form works: <span class="en-try">went</span> finds go, <span class="en-try">children</span> finds child.<br><br>' +
    'A common mistake works too: <span class="en-try">informations</span> shows the right word and why.<br><br>' +
    'Or type a word in your own language, such as <span class="en-try">决定</span>, <span class="en-try">결정하다</span> or <span class="en-try">decidir</span>.',
  head: function (n, color) {
    return '<h2 style="color:' + color + '">' + esc(n.w) + '</h2>' + (n.ipa ? '<span class="en-ipa">/' + esc(n.ipa) + '/</span>' : '');
  },
  posTag: function (n, label) {
    if (n.pos === 'noun') {
      return n.cnt === 'u' ? 'noun, uncountable' : n.cnt === 'p' ? 'noun, plural only' : n.cnt === 'cu' ? 'noun, countable and uncountable' : label;
    }
    if (n.pos === 'verb') return n.phr ? 'phrasal verb' : n.c && n.c.irr ? 'verb, irregular' : label;
    return label;
  },
  tags: function (n) {
    var t = [];
    if (n.lv) t.push('level ' + esc(n.lv));
    if (n.acad) t.push('academic');
    if (n.reg) t.push(esc(n.reg));
    return t;
  },
  exHtml: exHtml,
  bodyTop: function (n) { return formsHtml(n) + famHtml(n) + colHtml(n) + patHtml(n) + errHtml(n); },
  body: function () { return ''; },
  formsCount: function (n) { return formsOf(n).length; },

  // Help line: Off, 中文, 한국어, 日本語, Español, Français, Српски, Ελληνικά, Off ...
  toggle: 'Help', toggleCycle: true,
  toggleState: helpState,
  onToggle: function () {
    var i = HELP_ORDER.indexOf(helpState()), next = HELP_ORDER[(i + 1) % HELP_ORDER.length];
    try { localStorage.setItem(HELP_KEY, next); } catch (e) {}
  },
  toggleText: function () { var s = helpState(); return s ? 'Help: ' + HELP_NAME[s] : 'Help off'; },
  toggleTitle: function () {
    var s = helpState();
    return s ? 'Showing each word in ' + HELP_EN[s] + ' under the English word. Click for the next language.'
             : 'Show each word in your language under the English word. Click to choose.';
  },
  small: function (n) { return helpWord(n); },
  ruby: function (n) {
    var h = helpWord(n);
    return h ? '<ruby>' + esc(n.w) + '<rt class="sec">' + esc(h) + '</rt></ruby>' : esc(n.w);
  },
  reading: function (n) { var h = helpWord(n); return h ? [{ t: n.w, r: h }] : null; },
  readingIsSec: true,

  about: {
    find: function (t) {
      return 'Type an English word (' + t('decide') + ', ' + t('music') + ') or any form of it: ' + t('went') + ' finds go and ' + t('children') + ' finds child. ' +
        'British spelling works (' + t('colour') + '), and so does a common mistake: ' + t('informations') + ' finds information and tells you why it is wrong. ' +
        'Type a word in your own language and the English word comes up: ' + t('决定') + ', ' + t('결정하다') + ', ' + t('decidir') + '. ' +
        'Type two or three words to see how they connect: ' + t('music, practice, decide') + '.';
    },
    forms: 'every verb with he, she, it, past, past participle and -ing (a phrasal verb keeps its particle: gave up); every noun with its plural, or a note that it has none; adjectives with comparative and superlative; the word family, words that go with it, patterns and one common mistake for many words',
    words: 'The list is 1,000 words that learners meet and use between levels A1 and B2, with a slice of academic words and the phrasal verbs and linking words that essays need. It is chosen by level and by how common each word is.',
    sources: function (D) {
      var m = D.meta || {}, chk = m.check;
      return 'No one typed the forms. They come from the tags in English Wiktionary' +
        (chk && chk[1] ? ', and ' + P.num(chk[0]) + ' of ' + P.num(chk[1]) + ' agree with AGID, a second, independent database of English inflections' : '') +
        '. A small rule generator makes a third vote, and where the sources disagree the Wiktionary form is used and the case is listed for review. The common mistakes (goed, childs, informations) are made by the build too: it takes the regular form of an irregular word, or the plural of an uncountable noun, and keeps it only when it is not a real word.' +
        ' Levels come from the CEFR-J list. The definitions, word families, collocations, patterns and watch-out lines were written for learners at B1 in plain words, then checked by the build against the CEFR-J and NGSL word lists.' +
        (m.mistakes ? ' The page knows ' + P.num(m.mistakes) + ' mistake spellings and ' + P.num(m.british || 0) + ' British spellings.' : '');
    },
    credits: 'Levels: the CEFR-J Wordlist Version 1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies (retrieved from cefr-j.org; Octanove C1/C2 profile, CC BY-SA 4.0). Frequency lists: the New General Service List and New Academic Word List 1.2 by Browne, Culligan and Phillips (CC BY-SA 4.0); OpenSubtitles 2018 via Hermit Dave\'s FrequencyWords (CC BY-SA 4.0). Forms, pronunciation and spellings: English Wiktionary through kaikki.org and wiktextract (CC BY-SA 4.0). Cross-check: AGID by Kevin Atkinson (permissive license). Word families: Open English WordNet 2024 (CC BY 4.0).'
  }
};
})();
