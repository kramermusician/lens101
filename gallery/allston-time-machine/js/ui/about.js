// The About view. Drawn from about/process.json, about/text.json, about/links.json and the map data,
// so it grows by itself as the record grows. Used inside the app and by about/index.html.
import { h, json, link, mark, num, css, alive } from './dom.js';

const YEARS = [1850, 1875, 1900, 1925, 1950, 1975, 2000, 2025];
// A step counts as a correction when it says so (kind: "fix"), or when its words do.
const isFix = (s) => (s.kind ? s.kind === 'fix' : /\bwrong\b|disagreed|correction|sent both back|to be fixed|went back|settled|did not belong|had shown|had no river|request said/i.test(s.what || ''));
let counted = null;
export function countBuildings(tick = () => {}) {
  if (counted) return counted;
  return (counted = (async () => {
    const ix = await json('data/chunks/index.json'); if (!ix) return null;
    const N = Object.fromEntries(YEARS.map((y) => [y, { d: 0, i: 0, m: 0 }])), todo = ix.chunks.slice(), all = todo.length; let done = 0;
    await Promise.all(Array.from({ length: 10 }, async () => { while (todo.length) { const c = todo.pop(), j = await json(`data/chunks/${Array.isArray(c) ? c.join('_') : c.id || c}.json`); for (const b of (j && j.b) || []) for (const y of YEARS) if (alive(b, y)) N[y][N[y][b.c] === undefined ? 'm' : b.c]++; tick(++done / all); } }));
    return N;
  })());
}

function network(P, L, T, A) {
  const jobs = P.agents.map((a) => a.job), ix = new Map(jobs.map((j, i) => [j, i])), seen = new Set(), E = [];
  const add = (a, b) => { const i = ix.get(a), j = ix.get(b), k = i + '>' + j; if (i === undefined || j === undefined || i === j || seen.has(k)) return; seen.add(k); E.push([i, j]); };
  for (const l of (L && L.links) || []) add(l[0], l[1]); for (const a of P.agents) for (const n of a.needs || []) add(n, a.job);
  const dep = jobs.map(() => 0); for (let k = 0; k < jobs.length; k++) for (const [i, j] of E) if (dep[j] < dep[i] + 1 && dep[i] + 1 < jobs.length) dep[j] = dep[i] + 1;
  P.agents.forEach((a, i) => { if (!E.some((e) => e.includes(i))) dep[i] = Math.min(Math.max(0, (a.wave || 1) - 1), Math.max(...dep, 0)); });
  const cols = Array.from({ length: Math.max(...dep) + 1 }, () => []); dep.forEach((d, i) => cols[d].push(i));
  // order each column by where its neighbors sit, to keep the lines from crossing
  const pos = {}; const place = () => cols.forEach((c) => c.forEach((i, k) => { pos[i] = (k + 0.5) / c.length; })); place();
  for (let r = 0; r < 12; r++) { for (const c of cols) { const w = (i) => { const n = E.filter((e) => e.includes(i)).map((e) => pos[e[0] === i ? e[1] : e[0]]); return n.length ? n.reduce((a, b) => a + b) / n.length : pos[i]; }; const v = new Map(c.map((i) => [i, w(i)])); c.sort((a, b) => v.get(a) - v.get(b)); } place(); }
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('aria-hidden', 'true');
  const btn = jobs.map((j, i) => h('button', { type: 'button', text: j, 'aria-pressed': 'false', onclick: () => pick(i) })), paths = E.map(() => { const p = document.createElementNS(NS, 'path'); svg.append(p); return p; });
  const grid = h('div', { class: 'cols', style: `grid-template-columns:repeat(${cols.length},minmax(0,1fr))` }, cols.map((c) => h('div', { class: 'col' }, c.map((i) => btn[i])))), net = h('div', { class: 'net' }, svg, grid), who = h('div', { class: 'who', 'aria-live': 'polite' });
  const draw = () => { const o = net.getBoundingClientRect(); if (!o.width) return; E.forEach(([i, j], k) => { const a = btn[i].getBoundingClientRect(), b = btn[j].getBoundingClientRect(), x = a.right - o.left, y = a.top + a.height / 2 - o.top, u = b.left - o.left, v = b.top + b.height / 2 - o.top, m = Math.max(34, (u - x) * 0.5); paths[k].setAttribute('d', `M${x} ${y}C${x + m} ${y} ${u - m} ${v} ${u} ${v}`); }); };
  const jump = (i) => h('dd', {}, h('button', { type: 'button', text: jobs[i], onclick: () => { pick(i); btn[i].focus(); } }));
  let at = 0; function pick(i, first) {
    at = i;
    const a = P.agents[i], from = E.filter((e) => e[1] === i).map((e) => e[0]), to = E.filter((e) => e[0] === i).map((e) => e[1]);
    btn.forEach((b, k) => { b.setAttribute('aria-pressed', String(k === i)); b.className = from.includes(k) ? 'up' : to.includes(k) ? 'dn' : ''; }); E.forEach((e, k) => { paths[k].setAttribute('class', e[1] === i ? 'up' : e[0] === i ? 'dn' : ''); if (e.includes(i)) svg.append(paths[k]); });
    const row = (t, v) => [h('dt', { text: t }), h('dd', { text: v })];
    who.replaceChildren(h('h3', { text: a.job }), h('dl', {}, row(A.task, a.task || ''), row(A.result, a.result || A.noResult)), h('dl', {}, row(A.model, [a.model, a.profile].filter(Boolean).join(', ')), row(A.status, A[a.status] || a.status || ''), from.length ? [h('dt', { text: A.uses }), from.map(jump)] : null, to.length ? [h('dt', { text: A.gives }), to.map(jump)] : null, from.length || to.length ? null : h('dd', { text: A.alone })));
    if (!first) seat();
  }
  const small = matchMedia('(max-width: 860px)'), seat = () => { if (small.matches) btn[at].after(who); else if (who.previousSibling !== net) net.after(who); }; small.addEventListener('change', seat);
  new ResizeObserver(draw).observe(net); pick(Math.max(0, jobs.findIndex((j) => /fact-check/i.test(j))), true); queueMicrotask(seat); return [net, who];
}

export async function about(box, { back } = {}) {
  const [T, P0, L, F, S, C, X] = await Promise.all(['about/text.json', 'about/process.json', 'about/links.json', 'data/facts.json', 'data/snow.json', 'data/credits.json', 'data/transit.json'].map((u) => json(u))), A = T.about, P = { requests: [], steps: [], agents: [], ...(P0 || {}) };
  const sec = (id, title, ...kids) => h('section', { id: 'about-' + id, class: id === 'questions' ? 'ask' : null }, h('div', { class: 'in' }, h('h2', { text: title }), kids)), p = (t) => h('p', { class: 'p', text: t });
  const bars = h('div', { class: 'bars' }, h('p', { text: A.counting })), tally = (l) => { const n = { d: 0, i: 0, m: 0 }; for (const o of l || []) n[n[o.c] === undefined ? 'm' : o.c]++; return n; };
  const rows = [[A.facts, F && F.facts], [A.lines, X && X.lines], [A.storms, S && S.storms]].filter((r) => r[1] && r[1].length).map(([t, l]) => { const n = tally(l); return h('tr', {}, h('td', { text: t }), ['d', 'i', 'm'].map((k) => h('td', { text: num(n[k]) }))); });
  const list = h('ol', { class: 'line' }, P.steps.map((s) => h('li', { class: isFix(s) ? 'fx' : null }, h('span', { class: 'st', text: s.n }), h('div', {}, h('p', { class: 'w' }, s.who || '', isFix(s) ? h('em', { text: A.fix }) : null), h('p', { class: 't', text: s.what })))));
  const only = h('button', { type: 'button', class: 'big alt', 'aria-pressed': 'false', text: A.onlyFix, style: 'margin-top:18px', onclick: () => { const on = only.getAttribute('aria-pressed') !== 'true'; only.setAttribute('aria-pressed', String(on)); only.textContent = on ? A.allSteps : A.onlyFix; for (const li of list.children) li.hidden = on && !li.classList.contains('fx'); } });
  const src = (C && C.sources) || [], fact = src.filter((s) => /nothing reproduced/i.test(s.license || '')), data = src.filter((s) => !fact.includes(s));
  const ids = ['asked', 'real', 'team', 'steps', 'weak', 'questions', 'credits'];
  const root = h('div', { class: 'atm-about', tabindex: '-1' },
    h('div', { class: 'top' }, h('div', { class: 'in' }, back ? h('button', { type: 'button', class: 'bk', text: A.back, onclick: back }) : h('a', { class: 'bk', href: '../', text: A.back }), h('h1', { text: A.title }), h('p', { class: 'lead', text: A.lead }))),
    h('nav', { 'aria-label': A.title }, h('div', { class: 'in' }, ids.map((i) => h('a', { href: '#about-' + i, text: A.nav[i], onclick: (e) => { e.preventDefault(); root.querySelector('#about-' + i).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } })))),
    sec('asked', A.asked, h('ol', { class: 'asked' }, P.requests.map((r) => h('li', { text: r })))),
    sec('real', A.real, p(A.realText), bars, h('ul', { class: 'legend' }, ['d', 'i', 'm'].map((k) => h('li', {}, mark(k, T), h('p', { text: T.sure[k + 'Text'] })))), p(A.realShape), p(A.countNote), rows.length ? [h('p', { class: 'p', style: 'margin-top:30px', text: A.realOther }), h('table', {}, h('thead', {}, h('tr', {}, h('th'), ['d', 'i', 'm'].map((k) => h('th', { text: T.sure[k] })))), h('tbody', {}, rows))] : null),
    sec('team', A.team, p(A.agentWord), p(A.teamText), P.agents.length ? network(P, L, T, A) : null),
    sec('steps', A.steps, p(A.stepsText), only, list),
    sec('weak', A.weak, h('ul', { class: 'weak' }, [...A.weakList, ...(P.weak || [])].map((w) => h('li', { text: w })))),
    sec('questions', A.questions, h('ol', {}, A.questionList.map((q) => h('li', { text: q })))),
    sec('credits', A.credits, p(A.creditsText), h('h3', { style: 'margin-top:28px', text: A.creditsData }), h('ul', { class: 'cred' }, data.map((s) => h('li', {}, h('div', {}, link(s.url, s.name), h('p', { class: 'soft', text: s.attribution || '' })), h('div', {}, h('p', { text: s.license }), h('p', { class: 'soft', text: s.used_for || '' }))))), h('h3', { text: A.creditsFacts }), h('ul', { class: 'cites' }, fact.map((s) => h('li', {}, link(s.url, s.name)))), p(A.fonts), p(A.three)));
  box.append(root);
  countBuildings((f) => { if (bars.children.length === 1) bars.firstChild.textContent = `${A.counting}: ${Math.round(f * 100)}%`; }).then((N) => {
    if (!N) { bars.remove(); return; } const top = Math.max(...YEARS.map((y) => N[y].d + N[y].i + N[y].m), 1);
    bars.replaceChildren(...YEARS.map((y) => { const n = N[y], s = n.d + n.i + n.m; return h('div', { role: 'img', 'aria-label': `${y}: ${num(s)} ${A.buildings}. ${['d', 'i', 'm'].map((k) => T.sure[k] + ' ' + num(n[k])).join(', ')}.`, title: ['d', 'i', 'm'].map((k) => T.sure[k] + ' ' + num(n[k])).join(', ') }, h('b', { text: y }), h('span', { class: 'b' }, ['d', 'i', 'm'].filter((k) => n[k]).map((k) => h('i', { class: k, style: `width:${n[k] / top * 100}%` }))), h('span', { class: 'n', text: num(s) })); }));
  });
  return root;
}
// about/index.html
export async function page() { await css(); document.body.style.margin = '0'; await about(document.body); }
