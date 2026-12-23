// Small helpers shared by the interface: elements, text, years.
export const h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
};
export const HERE = new URL('../../', import.meta.url).href;
export const json = (u, d = null) => fetch(new URL(u, HERE)).then((r) => (r.ok ? r.json() : d)).catch(() => d);
export const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
export const alive = (o, y) => (o.from ?? -1e9) <= y && y < (o.to ?? 1e9);
export const num = (n) => Number(n).toLocaleString('en-US');
export const link = (url, text) => (/^https?:\/\//.test(url || '') ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: text || url }) : h('span', { text: text || '' }));
export const mark = (c, T) => h('span', { class: 'mk ' + (T.sure[c] ? c : 'm'), text: T.sure[c] || T.sure.m });
export const roll = (YEARS) => { const s = h('div', {}, YEARS.map((y) => h('span', { text: y }))), e = h('div', { class: 'roll', 'aria-hidden': 'true' }, s); e.show = (y) => { s.style.transform = `translateY(${-Math.max(0, YEARS.indexOf(y))}em)`; }; return e; };
export const css = () => new Promise((ok) => { const href = new URL('css/ui.css', HERE).href; if ([...document.styleSheets].some((s) => s.href === href)) return ok(); const l = h('link', { rel: 'stylesheet', href }); l.onload = l.onerror = ok; document.head.append(l); });
const day = { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' };
// "2003-02-17/18" and "1997-03-31/04-01" in plain words
export function dates(s) { const [a, b] = String(s).split('/'), d = new Date(a + 'T00:00Z'); if (isNaN(d)) return s; if (!b) return d.toLocaleDateString('en-US', day); const m = d.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }), y = a.slice(0, 4), p = b.split('-'); if (p.length === 1) return `${m} ${d.getUTCDate()} to ${+b}, ${y}`; const e = new Date(`${y}-${p.slice(-2).join('-')}T00:00Z`); return isNaN(e) ? s : `${m} ${d.getUTCDate()} to ${e.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}, ${y}`; }
