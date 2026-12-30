#!/usr/bin/env node
// Measure a page that is open in the user's own browser, through a browser extension or tool that can run JavaScript.
//   node from_browser.mjs listen <capture-folder>      start in the background; prints one line to run in the page
// The page sends its measurements straight to this computer. Run the line again at another window width to add that width.
// If the site blocks that, use the longer way, which saves a small file to the user's Downloads folder (ask them first):
//   node from_browser.mjs snippet                                  print the code to run in the page
//   node from_browser.mjs import <capture-folder> <file.json> ...  turn the saved files into a capture
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const [mode, out, ...files] = process.argv.slice(2);
const clean = () => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'extract.js'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).join('\n').replace(/;?\s*$/, '');
// Scroll through the page, measure it, hand the result over, and leave the page as it was.
const code = give => `(async()=>{const top=scrollY;for(let y=0;y<Math.min(document.documentElement.scrollHeight,30000);y+=innerHeight*.8){scrollTo(0,y);await new Promise(r=>setTimeout(r,120))}scrollTo(0,0);await new Promise(r=>setTimeout(r,1500));
const d=${clean()};
${give}
document.querySelectorAll('*').forEach(e=>[...e.attributes].forEach(t=>t.name.startsWith('data-sk-')&&e.removeAttribute(t.name)));scrollTo(0,top);
return 'measured at '+innerWidth+'px: '+d.meta.elements+' elements, '+d.layout.sections.length+' sections'})()`;
// The address may carry private details after the ?, so keep only the page itself.
const save = (views, out) => {
  const first = views[Math.max(...Object.keys(views))], u = new URL(first.meta.url), dir = path.join(out, (u.hostname + u.pathname).replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(-60));
  for (const v of Object.values(views)) v.meta.url = u.origin + u.pathname;
  fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ url: u.origin + u.pathname, status: 200, captured: new Date().toISOString(), scheme: 'light', source: 'browser', views, fonts: [] }, null, 1));
  fs.writeFileSync(path.join(dir, 'site.css'), first.css.fontFaces.join('\n') + '\n' + first.css.media.map(m => `@media ${m} {}`).join('\n'));
  console.log(`Saved ${dir} with widths ${Object.keys(views).join(', ')}. No pictures: take screenshots with the browser tool. Hover states were not measured.`);
};
if (mode === 'listen' && out) {
  // Only this computer can reach the helper, and only with the random key in the address.
  const key = crypto.randomBytes(12).toString('hex'), pages = {};
  const srv = http.createServer((q, r) => {
    r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (q.method === 'OPTIONS') return r.end();
    if (q.url !== '/' + key) { r.statusCode = 404; return r.end(); }
    if (q.method === 'GET') return r.end(code(`await fetch('http://127.0.0.1:${srv.address().port}/${key}',{method:'POST',body:JSON.stringify(d)});`));
    let b = ''; q.setEncoding('utf8'); q.on('data', c => { b += c; if (b.length > 2e7) q.destroy(); }); q.on('end', () => { try { const d = JSON.parse(b), id = d.meta.url.split(/[?#]/)[0]; (pages[id] ||= {})[d.meta.viewport[0]] = d; save(pages[id], out); r.end('ok'); } catch (e) { r.statusCode = 400; r.end(e.message); } });
  });
  srv.listen(0, '127.0.0.1', () => console.log(`READY. Run this in the page:\nawait eval(await (await fetch('http://127.0.0.1:${srv.address().port}/${key}')).text())\nThe helper stops by itself after 10 minutes.`));
  setTimeout(() => process.exit(0), 6e5);
} else if (mode === 'snippet') {
  console.log('await ' + code(`const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));a.download='page-design-'+innerWidth+'.json';a.click();`));
} else if (mode === 'import' && out && files.length) {
  const views = {}; for (const f of files) { const d = JSON.parse(fs.readFileSync(f)); if (!d.meta || !d.layout) { console.error(f + ' is not a page measurement.'); process.exit(1); } views[d.meta.viewport[0]] = d; }
  save(views, out);
} else { console.error('usage: node from_browser.mjs listen <capture-folder> | snippet | import <capture-folder> <file.json> ...'); process.exit(2); }
