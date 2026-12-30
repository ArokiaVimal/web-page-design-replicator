// Starts a Chrome-type browser and talks to it. Shared by capture.mjs and responsive.mjs. No npm packages needed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
const places = () => [process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'];

export async function openChrome({ visible = false, flags = [] } = {}) {
  if (typeof WebSocket === 'undefined') { console.error('This needs Node 22 or newer. Without it, use another route in references/sources.md.'); process.exit(3); }
  const bin = places().find(p => p && fs.existsSync(p));
  if (!bin) { console.error('No Chrome-type browser found. Set CHROME_PATH, or use another route in references/sources.md.'); process.exit(3); }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'style-kit-'));
  const chrome = spawn(bin, [...(visible ? [] : ['--headless=new']), '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', ...flags, 'about:blank'], { stdio: 'ignore' });
  let ws; const done = async code => { try { ws && ws.close(); } catch {} chrome.kill(); await sleep(300); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch {} process.exit(code); };
  let port; for (let i = 0; i < 80 && !port; i++) { await sleep(150); try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
  if (!port) { console.error('Chrome did not start.'); await done(3); }
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = new Map(), on = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); if (w) d.error ? w[1](new Error(d.error.message)) : w[0](d.result); } else on.forEach(f => f(d)); };
  const cdp = (method, params = {}, limit = 30000) => new Promise((ok, no) => { const n = ++id; wait.set(n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => { if (wait.delete(n)) no(new Error(method + ' timed out')); }, limit); });
  const run = async (code, limit) => { const r = await cdp('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }, limit); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text); return r.result.value; };
  return { cdp, run, on, done };
}
