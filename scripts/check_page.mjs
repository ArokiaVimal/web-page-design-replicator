#!/usr/bin/env node
// Compares a page you built with a kit and lists every value that is not part of the site's design.
//   node check_page.mjs <kit.json> <page.html or url> [--shots <folder>]
// When the kit knows the site's breakpoints, the page is opened on both sides of each one.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const args = process.argv.slice(2), si = args.indexOf('--shots'), keep = si < 0 ? null : args.splice(si, 2)[1], [kitFile, page] = args;
if (!kitFile || !page) { console.error('usage: node check_page.mjs <kit.json> <page.html or url> [--shots <folder>]'); process.exit(2); }
const kit = JSON.parse(fs.readFileSync(kitFile)), tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'style-check-'));
const spots = kit.responsive ? [...new Set([1440, ...kit.responsive.breakpoints.filter(b => b.pages > 1 || b.kinds > 3).flatMap(b => [b.below, b.below - 1]), 768, 390, 320])].filter(w => w <= 1440).sort((a, b) => b - a) : [1440, 768, 390];
const run = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'capture.mjs'), tmp, page, '--scheme', kit.scheme || 'light', '--widths', spots.join(',')], { encoding: 'utf8' });
if (run.status) { console.error(run.stdout + run.stderr); process.exit(1); }
const made = run.stdout.trim().split('\n').pop().split(': ').pop().trim(), data = JSON.parse(fs.readFileSync(path.join(tmp, made, 'data.json')));
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), near = (a, b) => Math.max(...rgb(a).map((v, i) => Math.abs(v - rgb(b)[i]))) <= 6;
const ok = { fonts: [], colors: [], ...kit.allow };        // choices made on purpose, such as a substitute font
const allowed = [...kit.palette, ...ok.colors, ...Object.values(kit.colors).map(c => c.value), '#ffffff', '#000000'], notes = [], bad = [];
const views = Object.entries(data.views).sort((a, b) => b[0] - a[0]), v = views[0][1], where = e => e.samples && e.samples[0] ? ` (${e.samples[0].slice(0, 50)})` : '';
for (const [kind, list] of Object.entries({ background: v.colors.backgrounds, text: v.colors.text, border: v.colors.borders })) for (const e of list) if (!allowed.some(a => near(a, e.value))) bad.push(`${kind} colour ${e.value} is not on the site${where(e)}`);
const fam = f => f.split(',')[0].trim().toLowerCase(), okFam = new Set([...kit.families.map(f => f.css), ...ok.fonts].map(fam)), odd = {};
for (const t of v.type) { if (!okFam.has(fam(t.family))) (odd[t.family.split(',')[0]] ||= []).push(t.samples[0]); if (t.rendered && /system font/.test(t.rendered) && !kit.families.some(f => /system font/.test(f.rendered || ''))) bad.push(`"${t.samples[0]}" falls back to ${t.rendered}: the font file did not load`); }
for (const [f, s] of Object.entries(odd)) bad.push(`font "${f}" is not used on the site (${s.length} text style(s), such as "${s[0]}")`);
for (const [w, x] of views) { for (const t of x.type) if (!kit.sizes.some(s => Math.abs(s - t.size) <= 1)) bad.push(`text size ${t.size}px at ${w}px is not in the scale (${t.samples[0]})`); if (x.meta.scrollWidth > +w + 1) bad.push(`page scrolls sideways at ${w}px: content is ${x.meta.scrollWidth}px wide`); }
// Size and font can each be right while the pair is one the site never uses, such as Bold where it uses SemiBold.
if (kit.styles) for (const t of v.type) if (t.size >= 20 && t.chars > 3) { if (ok.fonts.map(fam).includes(fam(t.family))) continue; const same = kit.styles.filter(k => Math.abs(k.size - t.size) <= 1), hit = same.some(k => k.family.toLowerCase() === fam(t.family) && k.weight === t.weight); if (same.length && !hit) notes.push(`"${t.samples[0]}" is ${t.size}px ${t.family.split(',')[0]} ${t.weight}; at that size the site uses ${[...new Set(same.map(k => `${k.family} ${k.weight}`))].slice(0, 4).join(', ')}`); }
if (kit.smoothing && v.body.smoothing !== kit.smoothing) notes.push(`font smoothing is ${v.body.smoothing}; the site uses ${kit.smoothing}, so text weight will look different`);
const rad = new Set(kit.radii.map(r => r.value)); for (const r of v.radii) if (!rad.has(r.value)) bad.push(`corner radius ${r.value} is not on the site${where(r)}`);
const okW = kit.layout.widths.map(w => w.width), main = v.layout.widths[0]; if (main && okW.length && !okW.some(w => Math.abs(w - main.value) <= 24)) notes.push(`main content column is ${main.value}px; the site uses ${okW.slice(0, 3).join(', ')}px`);
const pad = v.layout.sections.filter(s => !/header|footer|nav/.test(s.tag)).flatMap(s => [s.contentGapTop, s.contentGapBottom]).filter(n => n >= 24 && n <= 240).sort((a, b) => a - b), mine = pad[Math.floor(pad.length / 2)], theirs = Object.values(kit.layout.sectionPadding).pop();
if (mine && theirs && Math.abs(mine - theirs) > theirs * .35) notes.push(`typical space above and below sections is ${mine}px; the site uses about ${theirs}px`);
if (kit.responsive) {
  // The page should change where the site changes, and its headings should follow the same steps down.
  const css = fs.readFileSync(path.join(tmp, made, 'site.css'), 'utf8'), theirsAt = kit.responsive.breakpoints.map(b => b.below), mineAt = new Set(); for (const m of css.matchAll(/@media[^{]*?(min|max)-width:\s*([\d.]+)(px|em|rem)/g)) { const n = m[2] * (m[3] === 'px' ? 1 : 16); mineAt.add(m[1] === 'min' ? Math.ceil(n) : Math.floor(n + .001) + 1); }
  for (const e of mineAt) if (!theirsAt.includes(e)) bad.push(`the page changes below ${e}px; the site changes below ${[...theirsAt].sort((a, b) => a - b).join(', ')}px`);
  const steps = Object.values(kit.responsive.roles), size = x => parseFloat(x), top = views[0][0];
  for (const t of v.type.filter(t => t.tags.h1 || t.tags.h2)) { const same = steps.filter(r => r[top] && Math.abs(size(r[top]) - t.size) <= 1); if (!same.length) continue;
    for (const [w, x] of views.slice(1)) { const mine = x.type.find(q => q.samples.some(z => t.samples.includes(z))), want = same.map(r => size(r[w])).filter(Number.isFinite); if (mine && want.length && !want.some(n => Math.abs(n - mine.size) <= 1)) bad.push(`"${t.samples[0].slice(0, 40)}" is ${mine.size}px at ${w}px; the site's ${t.size}px text is ${[...new Set(want)].join(' or ')}px there`); } }
}
// Say a fault once, with every width that shows it.
const byText = new Map(); for (const b of new Set(bad)) { const k = b.replace(/ at (\d+)px/, ' at @'), w = (b.match(/ at (\d+)px/) || [])[1]; byText.set(k, [...(byText.get(k) || []), ...(w ? [w] : [])]); }
const uniq = [...byText].map(([k, w]) => k.replace('@', w.join(', ') + 'px'));
console.log(uniq.length ? `${uniq.length} value(s) do not match ${kit.name}:\n- ${uniq.join('\n- ')}` : `Every colour, font, text size and corner matches ${kit.name}.`);
if (notes.length) console.log(`Worth a look:\n- ${notes.join('\n- ')}`);
console.log('This checks values, not looks. Compare the -top and -sheet images with the original\'s before you call it done.');
console.log(`Screenshots: ${path.join(tmp, made, 'shots')}`);
process.exit(uniq.length ? 1 : 0);
