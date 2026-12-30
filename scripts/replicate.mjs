#!/usr/bin/env node
// Rebuild a page's layout with new content.
//   node replicate.mjs blueprint <capture-folder/page> <out-folder>     write BLUEPRINT.md and content.json
//   node replicate.mjs check <capture-folder/page> <new-page.html or url> [--shots <folder>]     compare layouts, find leftovers
// In the new page, mark each section with the number it came from: <section data-from="3">.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCapture } from './load.mjs';
const args = process.argv.slice(2), si = args.indexOf('--shots'), keep = si < 0 ? null : args.splice(si, 2)[1], [mode, src, target] = args;
if (!['blueprint', 'check'].includes(mode) || !src || !target) { console.error('usage: node replicate.mjs blueprint|check <capture-folder/page> <out-folder or new page>'); process.exit(2); }
const orig = loadCapture(src), ws = orig.widths, big = ws[0], small = ws[ws.length - 1], solo = big === small;
const secs = orig.views[big].layout.sections, phone = orig.views[small].layout.sections, cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' '), norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const isText = p => /^(h[1-6]|text|link|button)$/.test(p.kind) && p.text;

if (mode === 'blueprint') {
  fs.mkdirSync(target, { recursive: true });
  let inside = 0; const slots = [], small1 = new Map(); for (const s of solo ? [] : phone) for (const p of s.parts) if (isText(p) && !small1.has(p.text)) small1.set(p.text, p);
  const md = secs.map(s => {
    const before = secs[secs.indexOf(s) - 1], gap = before ? s.y - before.y - before.height : 0, n = {}, rows = s.parts.filter(p => p.kind !== 'icon' || p.w >= 12).map(p => {
      const k = p.kind.replace(' ', '-'); n[k] = (n[k] || 0) + 1; const id = `s${s.i}-${k}-${n[k]}`, m = small1.get(p.text);
      if (p.inPicture && !/image|video/.test(p.kind)) inside++; else if (isText(p) || p.kind === 'field') slots.push({ id, section: s.i, kind: p.kind, original: p.text, length: p.chars || (p.text || '').length, lines: p.lines, new: '' });
      else if (/image|video/.test(p.kind) && p.w > 64) slots.push({ id, section: s.i, kind: p.kind, original: p.alt || '(no description)', size: `${p.w}x${p.h}`, new: '' });
      const look = isText(p) ? `${p.size}px ${p.family} ${p.weight}, line ${p.line}, ${p.color}${p.align !== 'start' && p.align !== 'left' ? ', ' + p.align : ''}${p.bg ? `, fill ${p.bg}` : ''}${p.border ? `, border ${p.border}` : ''}${p.radius && p.radius !== '0px' ? `, corners ${p.radius}` : ''}` : [p.bg && `fill ${p.bg}`, p.border && `border ${p.border}`, p.radius && p.radius !== '0px' && `corners ${p.radius}`, p.shadow && 'shadow'].filter(Boolean).join(', ');
      return `| ${[id, `${p.x}, ${p.y}`, `${p.w} x ${p.h}`, look, isText(p) ? `${p.inPicture ? '(inside a product picture) ' : ''}${(p.text || '').slice(0, 60)}${p.text.length > 60 ? '...' : ''} (${p.chars || p.text.length} characters${p.lines > 1 ? `, ${p.lines} lines` : ''})` : p.alt || '', m ? `${m.size}px, ${m.w} wide` : isText(p) ? (solo ? 'not supplied' : 'not shown or changed') : ''].map(cell).join(' | ')} |`;
    });
    return `## Section ${s.i}: ${s.heading || s.el}\n\nStarts ${s.y}px down the page${gap > 4 ? `, after an empty gap of ${gap}px` : ''}. Background ${s.background}. ${s.height}px tall. Space above content ${s.contentGapTop}px, below ${s.contentGapBottom}px. ${s.columns} column(s). Picture: \`shots/section-${String(s.i).padStart(2, '0')}.jpg\`\n\n${rows.length ? `| Part | Position (x, y) | Size | Look | Original content | On a phone |\n|---|---|---|---|---|---|\n${rows.join('\n')}\n` : 'Nothing measurable inside: look at the picture.\n'}${s.parts.length >= 90 ? '\nThis section holds more parts than are listed. Use the picture for the rest.\n' : ''}`;
  }).join('\n');
  fs.writeFileSync(path.join(target, 'BLUEPRINT.md'), `# Blueprint of ${orig.url}\n\nMeasured on a ${big}px wide screen. Positions are in pixels from the top left corner of each section. ${solo ? 'There is no phone version to measure, so design one from this and tell the user it is new.' : `Phone figures are at ${small}px${orig.views[small].meta.source ? ', drawn from the saved copy because the site did not give this size. Use the sizes and columns, not the heights' : ''}.`}\n\nWhole page: ${orig.views[big].meta.pageHeight}px tall, ${secs.length} sections.${solo ? '' : ` On a phone: ${orig.views[small].meta.pageHeight}px tall.`}\n\n${md}`);
  const file = path.join(target, 'content.json'); if (fs.existsSync(file)) fs.renameSync(file, file.replace('.json', '.previous.json'));
  fs.writeFileSync(file, JSON.stringify({ source: orig.url, note: 'Fill in "new" for each item. Stay near the original length so the layout holds. Use "REMOVE" to drop a part.', slots }, null, 1));
  console.log(`Blueprint: ${secs.length} sections, ${slots.length} pieces of content to replace (${slots.filter(s => /image|video/.test(s.kind)).length} pictures or videos). ${inside} labels inside product pictures are left out: redraw those pictures as a whole.`);
} else {
  const tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'replicate-')), run = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'capture.mjs'), tmp, target, '--widths', (solo && big > 500 ? [big, 390] : ws).join(','), '--scheme', orig.scheme || 'light'], { encoding: 'utf8' });
  if (run.status) { console.error(run.stdout + run.stderr); process.exit(1); }
  const dir = path.join(tmp, run.stdout.trim().split('\n').pop().split(': ').pop().trim()), mine = loadCapture(dir), left = [], shape = [];
  // Leftovers: words and pictures that belong to the original.
  const said = new Map(); for (const s of secs.concat(phone)) for (const p of s.parts) if (isText(p) && norm(p.text).split(' ').length >= 4) said.set(norm(p.text), p.text);
  const host = (() => { try { return new URL(orig.url).hostname.split('.').slice(-2).join('.'); } catch { return ''; } })(), pics = new Set(secs.flatMap(s => s.parts.map(p => p.src)).filter(Boolean)), seen = new Set();
  for (const v of Object.values(mine.views)) for (const s of v.layout.sections) for (const p of s.parts) {
    if (isText(p) && said.has(norm(p.text)) && !seen.has(p.text)) { seen.add(p.text); left.push(`text from the original: "${p.text.slice(0, 80)}"`); }
    if (p.src && !p.src.startsWith('data:') && !seen.has(p.src) && (pics.has(p.src) || (host && (() => { try { return new URL(p.src).hostname.endsWith(host); } catch { return false; } })()))) { seen.add(p.src); left.push(`picture from the original: ${p.src.slice(0, 110)}`); }
  }
  if (solo && mine.views[390] && mine.views[390].meta.scrollWidth > 391) shape.push('page scrolls sideways at 390px');
  for (const w of ws) {
    const A = orig.views[w].layout.sections, B = mine.views[w].layout.sections, tagged = B.filter(s => s.from !== null);
    if (w === big) {
      const used = new Set(tagged.map(s => +s.from)); for (const s of A) if (!used.has(s.i)) shape.push(`section ${s.i} (${s.heading || s.el}) is not in the new page`);
      const order = tagged.map(s => +s.from); if (order.some((n, i) => i && n < order[i - 1])) shape.push('sections are in a different order: ' + order.join(', '));
      for (const b of tagged) { const a = A.find(s => s.i === +b.from); if (!a) continue; const at = `section ${a.i} (${a.heading || a.el})`, h = Math.round((b.height / a.height - 1) * 100);
        if (Math.abs(h) > 15) shape.push(`${at} is ${b.height}px tall, original ${a.height}px (${h > 0 ? '+' : ''}${h}%)`);
        if (a.columns !== b.columns && !a.strip) shape.push(`${at} has ${b.columns} column(s), original ${a.columns}`);
        if (a.contentWidth && b.contentWidth && Math.abs(a.contentWidth - b.contentWidth) > 60) shape.push(`${at} content is ${b.contentWidth}px wide, original ${a.contentWidth}px`);
        for (const k of ['contentGapTop', 'contentGapBottom']) if (a[k] !== null && a[k] >= 0 && a[k] < 300 && b[k] !== null && Math.abs(a[k] - b[k]) > 24) shape.push(`${at} space ${k === 'contentGapTop' ? 'above' : 'below'} content is ${b[k]}px, original ${a[k]}px`);
        const first = s => s.parts.find(p => /^h[1-3]$/.test(p.kind)), x = first(a), y = first(b); if (x && y) { if (Math.abs(x.size - y.size) > 1) shape.push(`${at} heading is ${y.size}px, original ${x.size}px`); const mid = p => p.x + p.w / 2; if (Math.abs(x.x - y.x) > 40 && Math.abs(mid(x) - mid(y)) > 40) shape.push(`${at} heading starts at ${y.x}px, original ${x.x}px`); } }
    } else {
      // The same section should stack and resize the way the original does at this size.
      for (const b of tagged) { const a = A.find(s => s.i === +b.from) || {}, o = secs.find(s => s.i === +b.from); if (!o) continue; const same = orig.views[w].meta.source ? orig.views[w].layout.sections.find(s => s.el === o.el && s.heading === o.heading) : A.length === secs.length ? a : A.find(s => s.el === o.el && s.heading === o.heading); if (!same) continue; const at = `at ${w}px, section ${o.i} (${o.heading || o.el})`;
        if (same.columns !== b.columns && !same.strip) shape.push(`${at} has ${b.columns} column(s), original ${same.columns}`);
        const head = s => s.parts.find(p => /^h[1-3]$/.test(p.kind)), x = head(same), y = head(b); if (x && y && Math.abs(x.size - y.size) > 1) shape.push(`${at} heading is ${y.size}px, original ${x.size}px`); }
      // Heights drawn from the saved copy leave out pictures, so only a live measurement can judge the length of the page.
      const a = orig.views[w].meta.pageHeight, b = mine.views[w].meta.pageHeight; if (w === small && !orig.views[w].meta.source && Math.abs(b / a - 1) > .2) shape.push(`on a phone the page is ${b}px tall, original ${a}px`); }
    if (mine.views[w].meta.scrollWidth > w + 1) shape.push(`page scrolls sideways at ${w}px`);
    if (w === big && !tagged.length) shape.push('no section has a data-from number, so sections could not be compared');
  }
  console.log(left.length ? `Still from the original (${left.length}):\n- ${left.join('\n- ')}` : 'No text or pictures left over from the original.');
  console.log(shape.length ? `Layout differences (${shape.length}):\n- ${shape.join('\n- ')}` : 'Layout matches the original section by section.');
  console.log(`Compare these pictures in pairs:\n  ${path.join(src, 'shots')}\n  ${path.join(dir, 'shots')}`);
  process.exit(left.length || shape.length ? 1 : 0);
}
