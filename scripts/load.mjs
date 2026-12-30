// Reads one captured page. Sizes the site refused are left out, and filled from responsive.json when responsive.mjs has run.
import fs from 'node:fs';
import path from 'node:path';
const read = f => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
export function loadCapture(dir) {
  const page = read(path.join(dir, 'data.json')), extra = read(path.join(dir, 'responsive.json')), all = Object.entries(page.views);
  const good = all.filter(([, v]) => !(v.meta.status >= 400));
  // A page that was refused at every size stays as it is: its own warning tells the user to look.
  if (good.length) for (const [w, v] of all) if (v.meta.status >= 400) { (page.blocked ||= {})[w] = v.meta.status; delete page.views[w]; }
  page.widths = all.map(([w]) => Number(w)).sort((a, b) => b - a);      // the sizes asked for; responsive.json adds more
  if (extra) for (const [w, v] of Object.entries(extra.views)) if (!page.views[w]) page.views[w] = v;
  page.widths = page.widths.filter(w => page.views[w]);
  if (extra) page.responsive = extra;
  return page;
}
