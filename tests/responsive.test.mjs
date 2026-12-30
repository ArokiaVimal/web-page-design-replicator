// node --test tests/*.test.mjs     needs Node 22+ and Chrome. Everything runs on this computer.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCapture } from '../scripts/load.mjs';
import { valueAt } from '../scripts/responsive_kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'replicator-test-')), read = f => fs.readFileSync(f, 'utf8');
const node = (script, ...args) => new Promise(ok => { const p = spawn(process.execPath, [path.join(here, '../scripts', script), ...args]); let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('close', code => ok({ code, out })); });
let visits = 0, srv, dir, log, r;
before(async () => {
  // A site that answers the first visit and refuses every later one.
  srv = http.createServer((q, a) => { const f = q.url === '/' ? 'sample.html' : q.url.slice(1).split('?')[0]; if (f === 'sample.html' && q.headers['sec-fetch-dest'] === 'document' && ++visits > 1) { a.statusCode = 403; return a.end('<title>403: Forbidden</title>Forbidden'); } if (!['sample.html', 'base.css', 'page.css'].includes(f)) { a.statusCode = 404; return a.end(); } a.setHeader('Content-Type', f.endsWith('css') ? 'text/css' : 'text/html'); a.end(read(path.join(here, f))); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${srv.address().port}/`;
  log = (await node('capture.mjs', path.join(tmp, 'capture'), url, url + 'sample.html')).out; dir = path.join(tmp, 'capture', fs.readdirSync(path.join(tmp, 'capture'))[0]);
  const run = await node('responsive.mjs', dir); assert.equal(run.code, 0, run.out); r = JSON.parse(read(path.join(dir, 'responsive.json')));
}, { timeout: 120000 });
after(() => { srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a refusal is reported, not saved, and not repeated', () => {
  const d = JSON.parse(read(path.join(dir, 'data.json')));
  assert.match(log, /BLOCKED: the site answered 403 at 768px/); assert.match(log, /SKIPPED/); assert.equal(visits, 2);
  assert.deepEqual(Object.keys(d.views), ['1440']); assert.ok(!fs.existsSync(path.join(dir, 'shots', '390-top.jpg')));
});
test('breakpoints are the ones that change this page', () => { assert.deepEqual(r.breakpoints, [1024, 768]); });
test('sizes, columns and hidden parts are followed through the widths', () => {
  const h1 = r.text.find(t => t.tag === 'h1').at; assert.equal(h1[1440], '56/62'); assert.equal(h1[768], '56/62'); assert.equal(h1[767], '32/38');
  assert.deepEqual([1440, 1023, 767].map(w => r.variables['--pad'][w]), ['80px', '60px', '40px']);
  const at = e => r.changes.find(c => c.below === e).parts, cards = e => at(e).find(p => p.part === 'div.cards' && p.what === 'columns');
  assert.equal(cards(1024).from + cards(1024).to, '32'); assert.equal(cards(768).to, '1');
  assert.ok(at(1024).some(p => p.part === 'nav.links' && p.to === 'hidden')); assert.ok(at(1024).some(p => p.part === 'button.menu' && p.to === 'shown'));
  assert.ok(at(768).some(p => p.part === 'table.facts' && p.what === 'layout' && p.to === 'block'), 'a table inside a figure is not a picture');
});
test('the copy agrees with the live measurement', () => { assert.equal(r.match.off.length, 0); assert.ok(r.match.checked >= 5); });
test('refused sizes are filled from the copy and marked', () => { const p = loadCapture(dir); assert.equal(p.views[390].meta.source, 'saved copy'); assert.equal(p.views[1440].meta.source, undefined); });
test('refusals saved by older versions are dropped', () => {
  const old = path.join(tmp, 'old'); fs.mkdirSync(old); fs.writeFileSync(path.join(old, 'data.json'), JSON.stringify({ views: { 1440: { meta: { status: 200 } }, 390: { meta: { status: 403 } } } }));
  const p = loadCapture(old); assert.deepEqual(Object.keys(p.views), ['1440']); assert.deepEqual(p.blocked, { 390: 403 });
});
test('a width between two drawn widths lies on a line', () => { assert.equal(valueAt({ 320: '30/36', 400: '40/46' }, 360), 35); });
test('the kit changes at the same widths, and the checker finds invented ones', { timeout: 120000 }, async () => {
  const kit = path.join(tmp, 'kit'), made = await node('build_kit.mjs', path.join(tmp, 'capture'), kit); assert.equal(made.code, 0, made.out);
  const css = read(path.join(kit, 'tokens.css')); assert.match(css, /max-width: 1023px\)[\s\S]*--section-pad: 60px/); assert.match(css, /max-width: 767px\)[\s\S]*--section-pad: 40px/); assert.match(css, /--gutter: 20px/);
  const notes = read(path.join(kit, 'DESIGN.md')); assert.match(notes, /## Responsive behaviour/); assert.match(read(path.join(kit, 'style-guide.html')), /Responsive behaviour/);
  // A second pass replaces the section instead of adding another.
  assert.equal((await node('build_kit.mjs', '--responsive', path.join(tmp, 'capture'), kit)).code, 0); assert.equal(read(path.join(kit, 'DESIGN.md')).split('## Responsive behaviour').length, 2); assert.equal(read(path.join(kit, 'tokens.css')).split('max-width: 767px').length, 2);
  const site = read(path.join(here, 'sample.html')).replace(/<link.*page\.css">/, `<style>${read(path.join(here, 'base.css'))}${read(path.join(here, 'page.css'))}</style>`), good = path.join(tmp, 'good.html'), bad = path.join(tmp, 'bad.html');
  fs.writeFileSync(good, site.replace('@media (max-width: 599px) { .not-on-this-page { display: none } }', '')); fs.writeFileSync(bad, site.replaceAll('767px', '900px'));
  const a = await node('check_page.mjs', path.join(kit, 'kit.json'), good); assert.equal(a.code, 0, a.out);
  const b = await node('check_page.mjs', path.join(kit, 'kit.json'), bad); assert.equal(b.code, 1); assert.match(b.out, /changes below 901px/); assert.match(b.out, /is 32px at .*px; the site's 56px text is 56px there/);
});
