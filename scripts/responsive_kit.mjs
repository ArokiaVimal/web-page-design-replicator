// Turns the responsive.json files of the captured pages into kit parts: token blocks, DESIGN.md text and style guide rows.
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; }, r1 = n => Math.round(n * 10) / 10;
// A value at any width. Between two widths that were drawn, a page can only slide, so draw a straight line.
export const valueAt = (at, w) => {
  if (at[w] !== undefined) return num(at[w]);
  const ws = Object.keys(at).map(Number).sort((a, b) => a - b), lo = ws.filter(x => x < w).pop(), hi = ws.find(x => x > w);
  if (lo === undefined || hi === undefined) return num(at[lo ?? hi]);
  const a = num(at[lo]), b = num(at[hi]); return a === null || b === null ? a ?? b : r1(a + (b - a) * (w - lo) / (hi - lo));
};
const lineAt = (at, w) => valueAt(Object.fromEntries(Object.entries(at).filter(x => /\/\d/.test(x[1])).map(([k, v]) => [k, v.split('/')[1]])), w);

export function summary(pages, kit) {
  const done = pages.filter(p => p.responsive); if (!done.length) return null;
  const R = done.map(p => p.responsive), wide = Math.max(...R.map(r => r.wide)), first = f => f.split(',')[0].trim().toLowerCase(), edges = [...new Set(R.flatMap(r => r.breakpoints))].sort((a, b) => b - a);
  const best = l => l.sort((a, b) => b.count - a.count)[0];
  // Follow each role of the type scale through the widths, using the parts that carry it on the widest layout.
  const roles = {}; for (const [role, t] of Object.entries(kit.scale)) { const hit = best(R.flatMap(r => r.text.filter(x => first(x.family) === first(t.family) && Math.abs(x.size - t.size) < .6 && x.weight === String(t.weight) && (t.lineHeight === 'normal' || x.line === 'normal' || Math.abs(x.line / x.size - t.lineHeight) < .03)))); if (hit) roles[role] = hit.at; }
  const pads = R.flatMap(r => r.sectionPadding), votes = {}; for (const p of pads) votes[p.top] = (votes[p.top] || 0) + p.count;
  const main = Number(Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0]) || null, pad = main && best(pads.filter(p => p.top === main)), side = best(R.flatMap(r => r.sidePadding || []));
  return { wide, breakpoints: edges.map(e => ({ below: e, pages: R.filter(r => r.breakpoints.includes(e)).length, kinds: R.reduce((a, r) => a + (r.changes.find(c => c.below === e)?.parts.length || 0), 0) })), of: R.length, roles, sectionPadding: pad ? pad.at : null, gutter: side ? side.at : null, variables: Object.assign({}, ...R.map(r => r.variables)), changes: edges.map(e => ({ below: e, parts: R.flatMap(r => (r.changes.find(c => c.below === e)?.parts || []).map(p => ({ ...p, url: r.url }))) })), fluid: [...new Set(R.flatMap(r => r.fluid))], sideways: R.filter(r => r.sideways.length).map(r => `${r.url} at ${r.sideways.join(', ')}px`), check: R.reduce((a, r) => [a[0] + r.match.checked - r.match.off.length, a[1] + r.match.checked], [0, 0]) };
}

// One block for each breakpoint where a token changes, widest first. Each says only what is new since the block above it.
export function tokenBlocks(s, kit) {
  const now = {}, wide = s.wide; for (const [r, at] of Object.entries(s.roles)) { now[r + '-size'] = kit.scale[r].size + 'px'; now[r + '-line'] = kit.scale[r].lineHeight === 'normal' ? 'normal' : String(kit.scale[r].lineHeight); }
  if (s.sectionPadding) now['section-pad'] = valueAt(s.sectionPadding, wide) + 'px'; if (s.gutter) now.gutter = valueAt(s.gutter, wide) + 'px';
  const start = { ...now }, edges = s.breakpoints.map(b => b.below), blocks = [];
  edges.forEach((e, i) => {
    const hi = e - 1, lo = edges[i + 1] || 320, next = {};
    const slide = (at, f) => { const a = f(at, hi), b = f(at, lo); return a === null ? null : b !== null && Math.abs(a - b) > 1 ? `clamp(${b}px, calc(${b}px + ${r1(a - b)} * (100vw - ${lo}px) / ${hi - lo}), ${a}px)` : a + 'px'; };
    for (const [r, at] of Object.entries(s.roles)) { const v = slide(at, valueAt), size = valueAt(at, hi), l = lineAt(at, hi); if (v) next[r + '-size'] = v; if (l) { const x = Math.round(l / size * 100) / 100, old = parseFloat(now[r + '-line']); next[r + '-line'] = Math.abs(x - old) < .015 ? now[r + '-line'] : String(x); } }
    if (s.sectionPadding) next['section-pad'] = slide(s.sectionPadding, valueAt); if (s.gutter) next.gutter = slide(s.gutter, valueAt);
    const diff = Object.entries(next).filter(([k, v]) => v && now[k] !== v); if (!diff.length) return; Object.assign(now, Object.fromEntries(diff));
    blocks.push(`@media (max-width: ${hi}px) {\n  :root {\n${diff.map(([k, v]) => `    --${k}: ${v};`).join('\n')}\n  }\n}`);
  });
  return { start, css: blocks.join('\n') + (blocks.length ? '\n' : '') };
}

const pair = (at, w) => { const v = valueAt(at, w), l = lineAt(at, w); return v === null ? '' : l ? `${v}/${l}` : v; };
export const columns = s => [s.wide, ...s.breakpoints.filter(b => b.kinds > 3 || b.pages > 1).map(b => b.below - 1), 390, 320].filter((w, i, a) => a.indexOf(w) === i).sort((a, b) => b - a);
export const rows = s => { const w = columns(s); return [...Object.entries(s.roles).map(([r, at]) => [r, ...w.map(x => pair(at, x))]), ...(s.sectionPadding ? [['space above a section', ...w.map(x => valueAt(s.sectionPadding, x))]] : []), ...(s.gutter ? [['side gutter', ...w.map(x => valueAt(s.gutter, x))]] : [])]; };
// Layout changes only: what stacks, hides or turns. Sizes are in the table above them.
export const layout = (c, max = 18) => { const seen = new Map(); for (const p of c.parts) { if (!['columns', 'shown', 'direction', 'layout'].includes(p.what) || p.what === 'layout' && !/table|none|grid/.test(p.from + p.to)) continue; const k = p.part + p.what + p.from + p.to, x = seen.get(k); if (x) x.count += p.count; else seen.set(k, { ...p }); } return [...seen.values()].sort((a, b) => b.area - a.area).slice(0, max); };

export const markdown = s => { const cell = x => String(x ?? '').replace(/\|/g, '\\|'), T = (h, r) => `| ${h.join(' | ')} |\n|${h.map(() => '---').join('|')}|\n${r.map(x => `| ${x.map(cell).join(' | ')} |`).join('\n')}\n`, w = columns(s);
  return `<!-- responsive:start -->\n## Responsive behaviour\n\nRead from the site's own CSS and drawn from the saved pages at both sides of every breakpoint. ${s.check[1] ? `At ${s.wide}px, ${s.check[0]} of ${s.check[1]} text sizes are the same as on the live site.` : ''} Follow this for a new page: change at the same widths and in the same way.\n\n### Where the layout changes\n\n${T(['Below', 'Pages that change', 'Kinds of change'], s.breakpoints.map(b => [b.below + 'px', `${b.pages} of ${s.of}`, b.kinds]))}\n### Sizes at each width\n\nText is size/line height.\n\n${T(['Role', ...w.map(x => x + 'px')], rows(s))}\n### What moves, stacks or hides\n\n${s.changes.map(c => { const l = layout(c); return l.length ? `**Below ${c.below}px**\n\n${T(['Part', 'What', 'Wider', 'Narrower', 'Times'], l.map(p => [p.part, p.what, p.from, p.to, p.count]))}` : ''; }).filter(Boolean).join('\n')}\n### Sizes that slide with the width\n\n${s.fluid.length ? s.fluid.slice(0, 20).map(f => '- `' + f + '`').join('\n') : 'None.'}\n\nSideways scrolling: ${s.sideways.join('; ') || 'none at any width tested'}.\n<!-- responsive:end -->`; };

export function guide(s, esc) { const w = columns(s), td = 'style="padding:8px 14px 8px 0;border-top:1px solid #8884;text-align:left;white-space:nowrap"', table = (h, r) => `<div style="overflow-x:auto"><table class="m" style="border-collapse:collapse;margin:14px 0 26px;opacity:1"><tr>${h.map(x => `<th ${td}>${esc(x)}</th>`).join('')}</tr>${r.map(x => `<tr>${x.map(y => `<td ${td}>${esc(y ?? '')}</td>`).join('')}</tr>`).join('')}</table></div>`;
  return `<h2>Responsive behaviour</h2><p class="m">Resize this page: the type samples above follow the same breakpoints as the site.</p>${table(['Role', ...w.map(x => x + 'px')], rows(s))}${s.changes.map(c => { const l = layout(c, 10); return l.length ? `<p class="m" style="opacity:1"><b>Below ${c.below}px</b></p>${table(['Part', 'What', 'Wider', 'Narrower'], l.map(p => [p.part.replace(/\.(?:_?\w{5,8}_)/, '.'), p.what, p.from, p.to]))}` : ''; }).join('')}`; }
