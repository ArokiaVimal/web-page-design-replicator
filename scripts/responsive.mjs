#!/usr/bin/env node
// Finds how a captured page changes with the width of the screen: where it changes, and what changes there.
//   node responsive.mjs <capture-folder/page> [more pages] [--widths 1440,390,320]
// It opens the copy saved by capture.mjs (page.html and site.css) on this computer and visits no website.
// It reads the breakpoints from the page's own CSS, draws the page on both sides of each one, and compares every part.
// Writes responsive.json (used by build_kit.mjs, replicate.mjs and check_page.mjs) and RESPONSIVE.md (for people).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openChrome, sleep } from './chrome.mjs';

const args = process.argv.slice(2), wi = args.indexOf('--widths'), asked = wi < 0 ? [390, 320] : args.splice(wi, 2)[1].split(',').map(Number), dirs = args;
if (!dirs.length) { console.error('usage: node responsive.mjs <capture-folder/page> [more pages] [--widths 1440,390,320]'); process.exit(2); }
for (const d of dirs) for (const f of ['data.json', 'page.html', 'site.css']) if (!fs.existsSync(path.join(d, f))) { console.error(`${path.join(d, f)} is missing. Run capture.mjs on the page first.`); process.exit(2); }
const extractor = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'extract.js'), 'utf8');
// The saved copy must stay on this computer, so every web address leads nowhere.
const { cdp, run, done } = await openChrome({ flags: ['--host-resolver-rules=MAP * ~NOTFOUND', '--allow-file-access-from-files'] });
await cdp('Page.enable'); await cdp('Runtime.enable');

// ---------- code that runs inside the page
// Breakpoints that matter: a width rule counts only if it styles something that is on this page.
const findEdges = `(() => {
  const edges = {}, containers = new Set(), fluid = new Set(), em = 16;
  const px = (n, u) => +n * (u === 'px' ? 1 : em);
  // An edge is the first width of the wider layout, so "max-width: 767px" and "min-width: 48rem" are both 768.
  const cut = q => { const out = [];
    for (const m of q.matchAll(/(min|max)-width:\\s*([\\d.]+)(px|em|rem)/g)) out.push(m[1] === 'min' ? Math.ceil(px(m[2], m[3]) - .001) : Math.floor(px(m[2], m[3]) + .001) + 1);
    for (const m of q.matchAll(/width\\s*(<=|>=|<|>)\\s*([\\d.]+)(px|em|rem)/g)) { const v = px(m[2], m[3]); out.push(m[1] === '>=' || m[1] === '<' ? Math.ceil(v - .001) : Math.floor(v + .001) + 1); }
    for (const m of q.matchAll(/([\\d.]+)(px|em|rem)\\s*(<=|<)\\s*width/g)) { const v = px(m[1], m[2]); out.push(m[3] === '<=' ? Math.ceil(v - .001) : Math.floor(v + .001) + 1); }
    return out; };
  const hit = sel => { try { return !!document.querySelector(sel.replace(/::?(before|after|hover|focus-visible|focus-within|focus|active|visited|placeholder|marker|selection|backdrop|-webkit-[\\w-]+|-moz-[\\w-]+)(\\([^)]*\\))?/g, '') || '*'); } catch { return false; } };
  const walk = (list, at) => { for (const r of list) {
    if (r.type === 1) { if (at.length && hit(r.selectorText)) for (const e of at) { const x = edges[e] ||= { rules: 0, sample: [] }; x.rules++; if (x.sample.length < 4) x.sample.push(r.selectorText.slice(0, 70)); }
      if (/clamp\\(|\\d(vw|cqw|cqi|vi)\\b/.test(r.cssText) && hit(r.selectorText)) for (const p of r.style) { const v = r.style.getPropertyValue(p); if (/clamp\\(|\\d(vw|cqw|cqi|vi)\\b/.test(v) && fluid.size < 40) fluid.add(r.selectorText.slice(0, 60) + ' { ' + p + ': ' + v.trim().slice(0, 90) + ' }'); }
      continue; }
    if (r.constructor.name === 'CSSContainerRule') containers.add(r.conditionText || r.containerQuery || '');
    if (r.cssRules) walk(r.cssRules, r.type === 4 ? at.concat(cut(r.conditionText)) : at); } };
  for (const s of document.styleSheets) try { walk(s.cssRules, []); } catch {}
  return { edges, containers: [...containers].filter(Boolean), fluid: [...fluid] };
})()`;
// Number every part once. The saved copy runs no scripts, so the same number is the same part at every width.
const number = `window.__parts = [...document.querySelectorAll('body, body *')].filter(e => !e.ownerSVGElement && !/^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE|BR|SOURCE|TRACK)$/.test(e.tagName)); window.__parts.length`;
const look = `(() => {
  const W = innerWidth, off = new Set(), n = v => Math.round(parseFloat(v) * 10) / 10, label = e => { const c = typeof e.className === 'string' ? e.className.trim().split(/\\s+/)[0] : ''; return e.tagName.toLowerCase() + (c ? '.' + c : ''); };
  const consent = e => /cookie|consent|gdpr|onetrust|cmp-/i.test((e.id || '') + ' ' + (typeof e.className === 'string' ? e.className : ''));
  const cols = (e, s) => { if (/grid/.test(s.display)) return s.gridTemplateColumns === 'none' ? 1 : s.gridTemplateColumns.split(' ').length; if (/flex/.test(s.display) && !s.flexDirection.startsWith('column')) { const k = [...e.children].map(c => c.getBoundingClientRect()).filter(r => r.width > 100 && r.height > 60); const row = k.filter(r => Math.abs(r.top - k[0].top) < 8).length; return row && row <= 8 ? row : null; } return null; };
  const parts = window.__parts.map((e, i) => {
    const s = getComputedStyle(e), up = e.parentElement && off.has(e.parentElement);
    if (up || s.display === 'none' || (s.position === 'fixed' && consent(e))) { off.add(e); return up ? null : { gone: true }; }
    const r = e.getBoundingClientRect(), own = [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim());
    const slight = s.clipPath !== 'none' && r.width <= 2 || r.width <= 1 && r.height <= 1;       // kept for screen readers only
    return { gone: slight || undefined, x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), display: s.display.replace('inline-', ''), columns: cols(e, s), direction: /flex/.test(s.display) ? s.flexDirection : null, text: own ? n(s.fontSize) + '/' + (s.lineHeight === 'normal' ? 'normal' : n(s.lineHeight)) : null, pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(n).join(' '), gap: /flex|grid/.test(s.display) ? [s.rowGap, s.columnGap].map(v => n(v) || 0).join(' ') : null, radius: n(s.borderTopLeftRadius) || 0, position: s.position, align: s.textAlign, order: s.order };
  });
  const vars = {}, root = getComputedStyle(document.documentElement);
  for (const v of window.__vars) vars[v] = root.getPropertyValue(v).trim();
  return { parts, vars, scroll: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
})()`;
const about = `(() => { const names = new Set(); const walk = l => { for (const r of l) { if (r.style && /(^|,)\\s*(:root|html|body|:host)\\b/.test(r.selectorText || '')) for (const p of r.style) if (p.startsWith('--')) names.add(p); if (r.cssRules) walk(r.cssRules); } }; for (const s of document.styleSheets) try { walk(s.cssRules); } catch {} window.__vars = [...names];
  const label = e => { const c = typeof e.className === 'string' ? e.className.trim().split(/\\s+/)[0] : ''; return e.tagName.toLowerCase() + (c ? '.' + c : ''); }, words = (e, k) => (e.innerText || e.value || '').replace(/\\s+/g, ' ').trim().slice(0, k);
  return window.__parts.map(e => { const sec = e.closest('header,nav,footer,section,article,main'), h = sec && sec.querySelector('h1,h2,h3'), t = getComputedStyle(e); return { label: label(e), tag: e.tagName.toLowerCase(), words: words(e, 50), where: sec ? /^(HEADER|NAV|FOOTER)$/.test(sec.tagName) ? sec.tagName.toLowerCase() : h && (words(h, 60) || h.textContent.trim().slice(0, 60)) || label(sec) : 'page', family: t.fontFamily.replace(/["']/g, '').replace(/\\s*,\\s*/g, ', '), weight: t.fontWeight, tracking: t.letterSpacing === 'normal' ? 0 : Math.round(parseFloat(t.letterSpacing) * 10) / 10, picture: !!e.closest('[aria-hidden=true],[inert],[role=img],figure:not(:has(table))') }; }); })()`;

const names = { gone: 'shown', display: 'layout', columns: 'columns', direction: 'direction', text: 'text size/line', pad: 'padding', gap: 'gap (rows columns)', radius: 'corners', position: 'position', align: 'text align', order: 'order' };
const mode = l => { const m = {}; for (const x of l) if (x !== undefined && x !== null) m[x] = (m[x] || 0) + 1; const t = Object.entries(m).sort((a, b) => b[1] - a[1])[0]; return t && t[0]; };

for (const dir of dirs) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'))), wide = Math.max(...Object.keys(data.views).map(Number).filter(w => !(data.views[w].meta.status >= 400)));
  if (!Number.isFinite(wide)) { console.error(`${dir}: no size was measured, so there is nothing to compare.`); continue; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'responsive-')), file = path.join(tmp, 'page.html');
  const saved = fs.readFileSync(path.join(dir, 'page.html'), 'utf8'), css = inOrder(fs.readFileSync(path.join(dir, 'site.css'), 'utf8'), saved, data.url).replace(/<\/style/gi, '<\\/style'), fonts = path.join(dir, 'fonts');
  // site.css already holds every stylesheet of the page, inline ones included, so the originals come out.
  const html = saved.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<link\b[^>]*rel=["']?(?:stylesheet|preload|modulepreload|prefetch|preconnect)[^>]*>/gi, '').replace(/<(iframe|object|embed)\b/gi, '<$1 data-off ').replace(/<meta[^>]*(?:http-equiv)[^>]*>/gi, '');
  const local = css.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (m, u) => { const f = path.join(fonts, decodeURIComponent(u.split(/[?#]/)[0].split('/').pop()).replace(/[^\w.-]/g, '_')); return fs.existsSync(f) && fs.statSync(f).isFile() ? `url("${pathToFileURL(f).href}")` : m; });
  fs.writeFileSync(file, html.replace(/<\/head>/i, () => `<style>${local}</style></head>`));
  const size = async w => { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: w < 600 ? 844 : 900, deviceScaleFactor: 1, mobile: w < 600 }); await sleep(180); };
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: data.scheme || 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  await size(wide); await cdp('Page.navigate', { url: pathToFileURL(file).href }); for (let i = 0; i < 60; i++) { await sleep(150); if (await run('document.readyState') === 'complete') break; } await sleep(400);
  const match = compare(await run(extractor, 60000), data.views[wide]);
  const found = await run(findEdges), edges = Object.keys(found.edges).map(Number).filter(e => e > 320 && e <= wide).sort((a, b) => b - a);
  await run(number); const info = await run(about), tested = [...new Set([wide, ...edges.flatMap(e => [e, e - 1]), ...asked, ...Object.keys(data.views).map(Number)])].filter(w => w <= wide).sort((a, b) => b - a), seen = {}, views = {};
  for (const w of tested) { await size(w); seen[w] = await run(look, 60000); }

  // ---------- compare both sides of every breakpoint
  const changes = edges.map(e => {
    const A = seen[e].parts, B = seen[e - 1].parts, group = new Map();
    A.forEach((a, i) => { const b = B[i], m = info[i]; if (!a || !b || m.picture) return;
      for (const k of Object.keys(names)) { let x = a[k], y = b[k]; if (k === 'gone') { x = a.gone ? 'hidden' : 'shown'; y = b.gone ? 'hidden' : 'shown'; } else if (a.gone || b.gone) continue; if (x === y || x === null && y === null) continue;
        if (k === 'columns' && (x === null || y === null)) continue; if (k === 'gap' && (x === null || y === null)) continue; if (k === 'text' && (x === null || y === null)) continue; if (k === 'direction' && (x === null || y === null)) continue; if (k === 'align' && !a.text) continue;
        const key = [m.where, m.label, k, x, y].join('|'), g = group.get(key); if (g) { g.count++; g.area += (a.w || 0) * (a.h || 0); } else group.set(key, { where: m.where, part: m.label, words: m.words, what: names[k], from: String(x ?? 'none'), to: String(y ?? 'none'), count: 1, area: (a.w || b.w || 0) * (a.h || b.h || 0) }); } });
    const vars = {}; for (const v of Object.keys(seen[e].vars)) if (seen[e].vars[v] !== seen[e - 1].vars[v]) vars[v] = [seen[e].vars[v], seen[e - 1].vars[v]];
    return { below: e, rules: found.edges[e].rules, variables: vars, parts: [...group.values()].sort((a, b) => b.area - a.area) };
  }).filter(c => c.parts.length || Object.keys(c.variables).length);
  const real = changes.map(c => c.below);

  // The same measurements capture.mjs takes, for the sizes the site did not give and for just below each breakpoint.
  for (const w of new Set([...real.map(e => e - 1), 768, 390])) { if (w >= wide || (data.views[w] && !(data.views[w].meta.status >= 400))) continue; await size(w); await run(`scrollTo(0,0)`); const v = await run(extractor, 60000); v.meta.url = data.url; v.meta.source = 'saved copy'; if (w !== 768 && w !== 390 && !data.views[w]) v.layout.sections.forEach(s => { s.parts = []; }); views[w] = v; }

  // How each text style and section padding of the widest layout ends up at every tested width, followed part by part.
  const styles = {}, pads = {}, sides = {}, W = seen[wide].parts;
  W.forEach((a, i) => { if (!a) return; if (a.text) { const m = info[i], [s, l] = a.text.split('/'), k = [m.family, s, m.weight, l].join('|'); (styles[k] ||= []).push(i); } if (a.w >= Math.min(wide * .9, 1200) && !/^(header|footer|nav|button|a)$/.test(info[i].tag)) { const [top, right, , side] = a.pad.split(' ').map(Number); if (top > 23) (pads[top] ||= []).push(i); if (side > 7 && side === right) (sides[side] ||= []).push(i); } });
  const follow = (ids, f) => Object.fromEntries(tested.map(w => [w, mode(ids.map(i => seen[w].parts[i] && f(seen[w].parts[i])))]).filter(x => x[1] !== undefined));
  const text = Object.entries(styles).map(([k, ids]) => { const [family, s, weight, l] = k.split('|'); return { family, size: +s, weight, line: l === 'normal' ? l : +l, sample: (info[ids.find(i => info[i].words)] || {}).words || '', tag: mode(ids.map(i => info[i].tag)), count: ids.length, at: follow(ids, p => p.text) }; }).sort((a, b) => b.size - a.size);
  const sectionPadding = Object.entries(pads).map(([p, ids]) => ({ top: +p, count: ids.length, at: follow(ids, x => parseFloat(x.pad)) })).sort((a, b) => b.count - a.count);
  const sidePadding = Object.entries(sides).map(([p, ids]) => ({ side: +p, count: ids.length, at: follow(ids, x => Number(x.pad.split(' ')[3])) })).sort((a, b) => b.count - a.count);
  const left = w => { const l = seen[w].parts.filter((p, i) => p && !p.gone && p.text && /^(h[1-3]|p)$/.test(info[i].tag) && p.x > 0 && p.w > 60).map(p => p.x).sort((a, b) => a - b); return Number(mode(l)) || 0; };
  const variables = Object.fromEntries(Object.keys(seen[wide].vars).filter(v => new Set(tested.map(w => seen[w].vars[v])).size > 1).map(v => [v, Object.fromEntries(tested.map(w => [w, seen[w].vars[v]]))]));
  const out = { url: data.url, made: new Date().toISOString(), source: 'saved copy of the page', match, wide, tested, breakpoints: real, unused: edges.filter(e => !real.includes(e)), changes, variables, text, sectionPadding, sidePadding, leftEdge: Object.fromEntries(tested.map(w => [w, left(w)])), sideways: tested.filter(w => seen[w].scroll > w + 1), containers: found.containers, fluid: found.fluid, views };
  fs.writeFileSync(path.join(dir, 'responsive.json'), JSON.stringify(out, null, 1)); fs.writeFileSync(path.join(dir, 'RESPONSIVE.md'), write(out)); fs.rmSync(tmp, { recursive: true, force: true });
  if (match.off.length) console.log(`CHECK: ${match.off.length} of ${match.checked} text sizes differ from the live measurement at ${wide}px. ${match.off.slice(0, 3).join('; ')}`);
  console.log(`${data.url}: changes below ${real.join(', ') || 'no width'}${real.length ? 'px' : ''}. ${changes.reduce((a, c) => a + c.parts.length, 0)} kinds of change. ${out.sideways.length ? 'Scrolls sideways at ' + out.sideways.join(', ') + 'px.' : 'No sideways scrolling.'} Wrote ${path.join(dir, 'RESPONSIVE.md')}`);
}
await done(0);

// When two rules are equally strong the later stylesheet wins, so the sheets go back into the order the page links them.
function inOrder(css, html, base) {
  const full = u => { try { return new URL(u.replace(/&amp;/g, '&'), base).href; } catch { return u; } }, links = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]).filter(t => /rel=["']?stylesheet/i.test(t)).map(t => full((t.match(/href=["']?([^"' >]+)/i) || [])[1] || ''));
  const parts = css.split(/(?=\/\* ==== \S+ ==== \*\/)/), at = p => links.indexOf(full((p.match(/^\/\* ==== (\S+) ==== \*\//) || [])[1] || '')), linked = parts.filter(p => at(p) >= 0).sort((a, b) => at(a) - at(b));
  return parts.map(p => at(p) >= 0 ? linked.shift() : p).join('');
}
// The copy drawn at the captured width should give the text sizes capture.mjs measured on the site. If not, say so.
function compare(copy, live) {
  const sizes = new Map(); for (const t of live.type) for (const x of t.samples) if (x.length > 5 && !sizes.has(x)) sizes.set(x, t.size);
  const off = [], seen = new Set(); let same = 0; for (const t of copy.type) for (const x of t.samples) if (sizes.has(x) && !seen.has(x)) { seen.add(x); Math.abs(sizes.get(x) - t.size) <= .6 ? same++ : off.push(`"${x.slice(0, 40)}" is ${t.size}px in the copy and ${sizes.get(x)}px on the site`); }
  return { checked: same + off.length, off };
}

function write(o) {
  const cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' '), T = (h, rows) => rows.length ? `| ${h.join(' | ')} |\n|${h.map(() => '---').join('|')}|\n${rows.map(r => `| ${r.map(cell).join(' | ')} |`).join('\n')}\n` : 'None.\n';
  const cols = [o.wide, ...o.breakpoints.map(b => b - 1), 390, 320].filter((w, i, a) => o.tested.includes(w) && a.indexOf(w) === i).sort((a, b) => b - a);
  return `# How ${o.url} changes with the screen\n\nMeasured on the copy of the page saved by capture.mjs, drawn at ${o.tested.length} widths. Sizes, columns, spacing and what is hidden come from the page's own CSS. Pictures were not loaded and text may wrap differently if the font was not saved, so do not use heights from here. Changes made by the site's scripts are not included.\n\n${o.match.checked ? `Check: ${o.match.checked - o.match.off.length} of ${o.match.checked} text sizes at ${o.wide}px are the same as on the live page.${o.match.off.length ? ' Different: ' + o.match.off.slice(0, 8).join('; ') + '.' : ''}\n\n` : ''}## Where it changes\n\n${T(['Below', 'Layout rules in the CSS', 'Kinds of change seen'], o.changes.map(c => [c.below + 'px', c.rules, c.parts.length]))}\n${o.unused.length ? `The CSS also names ${o.unused.join(', ')}px, but nothing visible on this page changes there.\n\n` : ''}## Values that change\n\n${T(['CSS variable', ...cols.map(w => w + 'px')], Object.entries(o.variables).slice(0, 60).map(([v, at]) => [v, ...cols.map(w => at[w])]))}\n## Text sizes (size/line)\n\n${T(['Example', 'Used by', ...cols.map(w => w + 'px')], o.text.filter(t => new Set(Object.values(t.at)).size > 1).slice(0, 40).map(t => [t.sample.slice(0, 40), t.tag, ...cols.map(w => t.at[w])]))}\n## Space\n\n${T(['Measure', ...cols.map(w => w + 'px')], [['Left edge of the text', ...cols.map(w => o.leftEdge[w])], ...o.sectionPadding.slice(0, 6).map(p => [`Section padding of ${p.top}px (${p.count} sections)`, ...cols.map(w => p.at[w])])])}\n${o.changes.map(c => `## Below ${c.below}px\n\n${T(['Section', 'Part', 'What changes', 'Wider', 'Narrower', 'Times'], c.parts.slice(0, 60).map(p => [p.where, `${p.part}${p.words ? ` "${p.words.slice(0, 28)}"` : ''}`, p.what, p.from, p.to, p.count]))}${c.parts.length > 60 ? `\n${c.parts.length - 60} smaller changes are in responsive.json.\n` : ''}`).join('\n')}\n## Sizes that slide with the width\n\n${o.fluid.length ? o.fluid.map(f => '- `' + f + '`').join('\n') : 'None.'}\n${o.containers.length ? `\nThe page also has rules that follow the width of a block, not of the screen: ${o.containers.slice(0, 12).join('; ')}.\n` : ''}\n## Sideways scrolling\n\n${o.sideways.length ? `At ${o.sideways.join(', ')}px.` : 'None at any width tested.'}\n`;
}
