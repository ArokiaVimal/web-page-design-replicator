#!/usr/bin/env node
// Opens pages in headless Chrome and saves measurements, screenshots and stylesheets. No npm packages needed.
//   node capture.mjs <out-folder> <url> [more urls] [--widths 1440,768,390] [--fonts] [--sign-in] [--scheme light|dark]
// --sign-in opens a visible window so the user can sign in; create the file it names to continue.
// Needs Node 22+ and Chrome, Chromium, Edge or Brave (set CHROME_PATH if it is not found).
// It identifies itself as headless Chrome and gives up if a site refuses it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openChrome, sleep } from './chrome.mjs';

const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const flag = n => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const widths = (opt('--widths') || '1440,768,390').split(',').map(Number), wantFonts = flag('--fonts'), signIn = flag('--sign-in');
const scheme = opt('--scheme') || 'light';      // never inherit the computer's own dark mode
const [out, ...urls] = args;
if (!out || !urls.length) { console.error('usage: node capture.mjs <out-folder> <url> [more urls] [--widths 1440,768,390] [--fonts]'); process.exit(2); }
const extractor = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'extract.js'), 'utf8');
const { cdp, run, on, done } = await openChrome({ visible: signIn });

let sheets = [], status = 0, fonts = new Map();
on.push(d => {
  if (d.method === 'CSS.styleSheetAdded') sheets.push(d.params.header);
  if (d.method === 'Network.responseReceived') { const { type, response: r } = d.params; if (type === 'Document' && !status) status = r.status; if (type === 'Font') fonts.set(r.url, r.mimeType); }
});
for (const m of ['Page', 'DOM', 'CSS', 'Network', 'Runtime']) await cdp(m + '.enable');

await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });

const shoot = async (file, clip) => { const r = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 78, captureBeyondViewport: !!clip, ...(clip ? { clip } : {}) }, 60000); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
const isLocal = u => !/^[a-z]+:\/\//i.test(u) && fs.existsSync(u);
const slug = u => { const p = new URL(u); return ((p.hostname || 'local') + p.pathname).replace(/^www\./, '').replace(/\.html?$/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(-60); };
let ok = 0; const index = [], refused = new Set();
if (signIn) {
  // The user signs in by hand in this window. The temporary profile, cookies included, is deleted at the end.
  fs.mkdirSync(out, { recursive: true }); const go = path.resolve(out, 'continue'); fs.rmSync(go, { force: true });
  await cdp('Page.navigate', { url: urls[0] }, 45000);
  console.log(`WAITING: sign in in the Chrome window, then create this file to continue: ${go}`);
  for (let i = 0; i < 1200 && !fs.existsSync(go); i++) await sleep(500);
  if (!fs.existsSync(go)) { console.error('No one continued within 10 minutes.'); await done(1); }
  fs.rmSync(go, { force: true });
}

for (let u of urls) {
  u = isLocal(u) ? pathToFileURL(path.resolve(u)).href : /^[a-z]+:\/\//i.test(u) ? u : 'https://' + u;
  if (refused.has(new URL(u).host)) { console.log(`SKIPPED ${u}: this site has just refused a visit.`); continue; }
  const dir = path.join(out, slug(u)); fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  const result = { url: u, status: 0, captured: new Date().toISOString(), scheme, views: {} };
  try {
    for (const w of widths) {
      const mobile = w < 600; sheets = []; status = 0;
      await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile });
      const nav = await cdp('Page.navigate', { url: u }, 45000); if (nav.errorText) throw new Error(nav.errorText);
      for (let i = 0; i < 60; i++) { await sleep(250); if (await run('document.readyState') === 'complete') break; }
      // A refusal is an answer. Keep the sizes already measured, ask for nothing more, and never save the refusal as a measurement.
      if (status >= 400 && Object.keys(result.views).length) { result.blocked = { from: w, status }; refused.add(new URL(u).host); console.log(`BLOCKED: the site answered ${status} at ${w}px, so ${widths.filter(x => !result.views[x]).join(' and ')}px were not measured. Run responsive.mjs on this capture to see the smaller sizes, or measure them in the user's own browser. Do not retry.`); break; }
      await sleep(1200);
      // Scroll once so lazy images and reveal animations finish, then go back to the top.
      await run(`(async()=>{const H=Math.min(document.documentElement.scrollHeight,30000);for(let y=0;y<H;y+=innerHeight*.8){scrollTo({top:y,behavior:'instant'});await new Promise(r=>setTimeout(r,130))}const late=Date.now()+4000;while(Date.now()<late&&[...document.images].some(i=>!i.complete))await new Promise(r=>setTimeout(r,150));scrollTo({top:0,behavior:'instant'});await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,4000))]);await new Promise(r=>setTimeout(r,500));let was='';for(let i=0;i<9;i++){const t=document.body.innerText;if(t===was)break;was=t;await new Promise(r=>setTimeout(r,450))}})()`, 60000);
      const data = await run(extractor, 60000);
      result.status = result.status || status; data.meta.status = status;

      if (w === widths[0]) {
        // The real font file drawn, not just the first name in the CSS list.
        const { root } = await cdp('DOM.getDocument', { depth: 0 });
        const node = async sel => { try { return (await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: sel })).nodeId || 0; } catch { return 0; } };
        for (const t of data.type.slice(0, 20)) { const n = await node(`[data-sk-type="${t.id}"]`); if (n) { const f = (await cdp('CSS.getPlatformFontsForNode', { nodeId: n })).fonts.sort((a, b) => b.glyphCount - a.glyphCount)[0]; if (f) t.rendered = `${f.familyName}${f.isCustomFont ? '' : ' (system font)'}`; } }
        // Hover and focus states: ask Chrome to force the state, then compare computed styles.
        await run(`(()=>{const s=document.createElement('style');s.id='sk-still';s.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';document.head.append(s)})()`);
        const read = sel => run(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const s=getComputedStyle(e);const H=c=>window.__skHex(c)||'transparent';return{background:H(s.backgroundColor),backgroundImage:s.backgroundImage,color:H(s.color),borderColor:H(s.borderTopColor),boxShadow:s.boxShadow,transform:s.transform,textDecoration:s.textDecorationLine,opacity:s.opacity,outline:s.outlineStyle==='none'?'none':s.outlineWidth+' '+s.outlineStyle+' '+H(s.outlineColor)}})()`);
        const states = async (list, attr, names) => { for (const b of list.slice(0, 10)) { const sel = `[${attr}="${b.id}"]`, n = await node(sel); if (!n) continue; const base = await read(sel); for (const st of names) { await cdp('CSS.forcePseudoState', { nodeId: n, forcedPseudoClasses: st === 'focus' ? ['focus', 'focus-visible'] : [st] }); const v = await read(sel); b[st] = base && v ? Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== base[k])) : {}; } await cdp('CSS.forcePseudoState', { nodeId: n, forcedPseudoClasses: [] }); } };
        await states(data.buttons, 'data-sk-btn', ['hover', 'focus']); await states(data.inputs, 'data-sk-input', ['focus']); await states(data.cards, 'data-sk-card', ['hover']);
        await run(`document.getElementById('sk-still').remove()`);
        let css = ''; for (const h of sheets) { try { css += `\n/* ==== ${h.sourceURL || 'inline'} ==== */\n` + (await cdp('CSS.getStyleSheetText', { styleSheetId: h.styleSheetId })).text; } catch {} }
        fs.writeFileSync(path.join(dir, 'site.css'), css);
        const paint = () => run(`[...document.querySelectorAll('body,body *')].slice(0,600).map(e=>getComputedStyle(e).backgroundColor).join()`), theme = value => cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
        const one = await paint(); await theme(scheme === 'light' ? 'dark' : 'light'); await sleep(200); const two = await paint(); await theme(scheme);
        // Counters that animate can be caught halfway. The page source usually holds the final figure.
        const odd = await run(`(async()=>{try{const h=await(await fetch(location.href)).text();return [...new Set(document.body.innerText.match(/\\b\\d{1,3}(?:,\\d{3})+\\b|\\b\\d{4,}\\b/g)||[])].filter(n=>!h.includes(n)&&!h.includes(n.replace(/,/g,''))).slice(0,10)}catch{return[]}})()`);
        if (odd.length) { result.checkNumbers = odd; console.log(`CHECK NUMBERS: ${odd.join(', ')} are on the page but not in its source. They may be counters caught mid-count, so confirm them before use.`); }
        if (one !== two) { result.otherScheme = true; console.log(`NOTE: this site also has a dark theme. This is the ${scheme} one; use --scheme ${scheme === 'light' ? 'dark' : 'light'} for the other.`); }
        // The page after its scripts ran: many sites add the header and footer that way.
        fs.writeFileSync(path.join(dir, 'page.html'), await run(`(()=>{const c=document.documentElement.cloneNode(true);c.querySelectorAll('script,noscript,#sk-still').forEach(e=>e.remove());for(const e of c.querySelectorAll('*'))for(const a of [...e.attributes])if(a.name.startsWith('data-sk-'))e.removeAttribute(a.name);return '<!doctype html>\\n'+c.outerHTML})()`));
      }
      // Hide consent banners in pictures only. They are never clicked.
      await run(`document.querySelectorAll('[data-sk-skip]').forEach(e=>e.style.setProperty('display','none','important'))`);
      const H = Math.min(data.meta.pageHeight, 14000);
      await shoot(path.join(dir, 'shots', `${w}-top.jpg`)); await shoot(path.join(dir, 'shots', `${w}-full.jpg`), { x: 0, y: 0, width: w, height: H, scale: w > 1000 ? .5 : 1 });
      if (w === widths[0]) for (const s of data.layout.sections.slice(0, 30)) if (s.height > 8) await shoot(path.join(dir, 'shots', `section-${String(s.i).padStart(2, '0')}.jpg`), { x: 0, y: s.y, width: w, height: Math.min(s.height, 1600), scale: .75 });
      result.views[w] = data;
      console.log(`${u}  ${w}px  status ${status || 'file'}  ${data.meta.elements} elements  ${data.layout.sections.length} sections`);
    }
    // Long pages are unreadable as one tall picture, so lay each one out in columns.
    for (const w of widths.filter(x => result.views[x])) {
      const full = path.join(dir, 'shots', `${w}-full.jpg`), k = w > 1000 ? .5 : 1, W = w * k, H = Math.min(result.views[w].meta.pageHeight, 14000) * k, cols = Math.max(1, Math.min(w < 600 ? 7 : 4, Math.ceil(H / 1500))), h = Math.ceil(H / cols), tmp = path.join(dir, 'sheet.html');
      fs.writeFileSync(tmp, `<body style="margin:0;display:flex;gap:16px;background:#f0f">${Array.from({ length: cols }, (_, i) => `<div style="flex:none;width:${W}px;height:${h}px;background:url(shots/${w}-full.jpg) 0 ${-i * h}px no-repeat #fff"></div>`).join('')}<img src="shots/${w}-full.jpg" hidden>`);
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false }); await cdp('Page.navigate', { url: pathToFileURL(path.resolve(tmp)).href }); await sleep(500);
      await shoot(path.join(dir, 'shots', `${w}-sheet.jpg`), { x: 0, y: 0, width: (W + 16) * cols - 16, height: h, scale: 1 }); fs.rmSync(tmp);
    }
    result.fonts = [...fonts].map(([url, mime]) => ({ url, mime })).filter(f => !f.url.startsWith('data:'));
    const first = result.views[widths[0]].meta;
    if (result.status >= 400 || first.textLength < 200 || /just a moment|access denied|attention required|are you a robot/i.test(first.title)) result.warning = `This may be a block page, a sign-in page or an empty shell (status ${result.status}, "${first.title}", ${first.textLength} characters of text). Look at shots/ before trusting the numbers.`;
    if (result.warning) console.log('WARNING:', result.warning);
    if (wantFonts) { fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true }); for (const f of result.fonts) { try { const r = await fetch(f.url, { headers: { referer: u } }); if (r.ok) fs.writeFileSync(path.join(dir, 'fonts', decodeURIComponent(new URL(f.url).pathname.split('/').pop()).replace(/[^\w.-]/g, '_')), Buffer.from(await r.arrayBuffer())); } catch {} } }
    fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(result, null, 1)); index.push(path.basename(dir)); ok++;
  } catch (e) { console.error(`FAILED ${u}: ${e.message}`); }
  fonts = new Map();
}
console.log(ok ? `Saved ${ok} page(s) in ${out}: ${index.join(', ')}` : 'Nothing was captured.');
await done(ok ? 0 : 1);
