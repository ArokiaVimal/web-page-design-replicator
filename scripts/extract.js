// Measures the visual design of the page it runs in and returns plain JSON.
// Runs inside the page: capture.mjs injects it, or paste it into any browser tool that can run JavaScript.
// It reads computed styles (what the browser really drew), so it works for any framework or build tool.
(() => {
  const W = innerWidth, round = n => Math.round(n * 10) / 10;
  const cvs = document.createElement('canvas'); cvs.width = cvs.height = 1;
  const ctx = cvs.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  // Any CSS colour (rgb, oklch, color-mix...) to #rrggbb or #rrggbbaa; null when fully transparent.
  const hex = c => {
    if (!c || c === 'transparent' || c === 'none') return null;
    if (cache.has(c)) return cache.get(c);
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    // Low-alpha pixels lose precision on the canvas, so take rgba() numbers directly when they are there.
    const m = c.match(/^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:[,/ ]+([\d.]+))?\)$/);
    const p = m ? [+m[1], +m[2], +m[3], Math.round((m[4] === undefined ? 1 : +m[4]) * 255)] : [...d];
    const h = n => n.toString(16).padStart(2, '0');
    const out = p[3] === 0 ? null : '#' + h(p[0]) + h(p[1]) + h(p[2]) + (p[3] < 255 ? h(p[3]) : '');
    cache.set(c, out); return out;
  };
  window.__skHex = hex;      // capture.mjs uses it to convert hover colours
  const px = v => { const n = parseFloat(v); return isNaN(n) ? 0 : round(n); };
  const tally = () => { const m = new Map(); return { add(k, n = 1, s) { if (k === null || k === undefined || k === '') return; const e = m.get(k) || { value: k, weight: 0, count: 0, samples: [] }; e.weight += n; e.count++; if (s && e.samples.length < 3 && !e.samples.includes(s)) e.samples.push(s); m.set(k, e); }, top(n) { return [...m.values()].sort((a, b) => b.weight - a.weight).slice(0, n).map(e => ({ ...e, weight: Math.round(e.weight) })); } }; };
  const label = el => { const t = el.tagName.toLowerCase(), c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return t + (el.id ? '#' + el.id : '') + (c ? '.' + c : ''); };
  const words = (el, n = 70) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const consent = el => /cookie|consent|gdpr|onetrust|cmp-/i.test((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : ''));

  const widget = el => /chat|intercom|drift-|crisp|siq|hubspot-messages|launcher|livechat|zopim/i.test((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : ''));

  // Text drawn smaller or larger with a transform sits inside a product picture; its size is not part of the type scale.
  const scaled = x => { const o = x.offsetWidth; return o > 20 && Math.abs(x.getBoundingClientRect().width / o - 1) > .05; };
  const all = [];
  const walk = root => {
    for (const el of root.querySelectorAll('*')) {
      if (/^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|HEAD|BR)$/.test(el.tagName)) continue;
      if (el.ownerSVGElement) continue;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      if (el.shadowRoot) walk(el.shadowRoot);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0 || r.width < 2 || r.height < 2) continue;
      if (r.right < 0 || r.left > W || r.bottom + scrollY < 0) continue;       // parked off-canvas
      if (el.closest('[data-sk-skip]')) continue;
      if ((s.position === 'fixed' || s.position === 'sticky') && (consent(el) || (s.position === 'fixed' && widget(el)))) { el.setAttribute('data-sk-skip', ''); continue; }
      all.push({ el, s, r, y: r.top + scrollY });
    }
  };
  walk(document);

  const bg = tally(), text = tally(), border = tally(), grad = tally(), radius = tally(), shadow = tally(), space = tally(), gap = tally(), motion = tally(), icons = tally(), imgs = tally();
  const type = new Map(), buttons = new Map(), inputs = new Map(), cards = new Map(), links = tally(), widths = tally(), grids = [];
  const pad = s => [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(px);
  const fam = s => s.fontFamily.replace(/["']/g, '').replace(/\s*,\s*/g, ', ');
  const rad = (s, r) => { const v = s.borderTopLeftRadius; return v.includes('%') ? v : (px(v) >= Math.min(r.width, r.height) / 2 && px(v) > 0 ? 'pill' : px(v) + 'px'); };
  const bord = s => px(s.borderTopWidth) && s.borderTopStyle !== 'none' && hex(s.borderTopColor) ? `${px(s.borderTopWidth)}px ${s.borderTopStyle} ${hex(s.borderTopColor)}` : null;
  const typeOf = s => ({ family: fam(s), size: px(s.fontSize), weight: s.fontWeight, lineHeight: s.lineHeight === 'normal' ? 'normal' : Math.round(parseFloat(s.lineHeight) / parseFloat(s.fontSize) * 100) / 100, letterSpacing: s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing), transform: s.textTransform, style: s.fontStyle });
  const put = (map, key, make, el, attr) => { let e = map.get(key); if (!e) { e = { ...make(), count: 0, samples: [] }; map.set(key, e); el.setAttribute(attr, map.size - 1); e.id = map.size - 1; } e.count++; const t = words(el, 40) || el.value || el.getAttribute('aria-label'); if (t && e.samples.length < 4 && !e.samples.includes(t)) e.samples.push(t); return e; };

  for (const { el, s, r } of all) {
    const area = Math.min(r.width, W) * r.height, tag = el.tagName.toLowerCase(), b = hex(s.backgroundColor);
    if (b) bg.add(b, area, label(el));
    if (s.backgroundImage.includes('gradient')) grad.add(s.backgroundImage, area, label(el));
    const bo = bord(s); if (bo) border.add(hex(s.borderTopColor), 2 * (r.width + r.height), label(el));
    if (s.boxShadow !== 'none') shadow.add(s.boxShadow, 1, label(el));
    if ((b || bo || s.boxShadow !== 'none' || tag === 'img') && px(s.borderTopLeftRadius)) radius.add(rad(s, r), 1, label(el));
    for (const v of [s.paddingTop, s.paddingBottom, s.marginTop, s.marginBottom]) if (px(v) > 0 && px(v) <= 240) space.add(px(v));
    if (/flex|grid/.test(s.display) && el.children.length > 1) for (const v of new Set([s.rowGap, s.columnGap])) if (px(v) > 0) gap.add(px(v));
    if (s.transitionDuration !== '0s' && s.transitionProperty !== 'none') motion.add(`${s.transitionProperty.split(',').slice(0, 4).join(',')} ${s.transitionDuration.split(',')[0]} ${s.transitionTimingFunction.split(/,(?![^(]*\))/)[0]}`, 1, label(el));

    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
    if (own && !scaled(el)) {
      const c = hex(s.webkitTextFillColor || s.color) || hex(s.color); text.add(c, own.length, own.slice(0, 40));
      const t = typeOf(s), k = JSON.stringify(t); let e = type.get(k);
      if (!e) { e = { ...t, chars: 0, count: 0, tags: {}, colors: {}, samples: [], id: type.size }; type.set(k, e); el.setAttribute('data-sk-type', e.id); }
      e.chars += own.length; e.count++;
      const role = el.closest('h1,h2,h3,h4,h5,h6,button,label,nav,li,blockquote,figcaption,p,a'); const rn = el.closest('nav,footer,header') && !/^H\d$/.test((role || el).tagName) ? 'nav' : role ? role.tagName.toLowerCase() : tag;
      e.tags[rn] = (e.tags[rn] || 0) + 1; e.colors[c] = (e.colors[c] || 0) + own.length;
      if (e.samples.length < 3) e.samples.push(own.slice(0, 60));
    }

    const inline = s.display === 'inline';
    const isBtn = !/^(accept|reject|allow|decline)( all| cookies| additional)/i.test(words(el)) && (tag === 'button' || tag === 'a' || el.getAttribute('role') === 'button' || (tag === 'input' && /submit|button/.test(el.type)));
    if (isBtn && (b || bo) && !inline && r.height >= 24 && r.height <= 90 && r.width >= 40 && r.width <= 520 && (words(el) || el.value) && words(el).length < 60) {
      const d = { bg: b, color: hex(s.color), border: bo, radius: rad(s, r), radiusPx: px(s.borderTopLeftRadius), padding: pad(s), height: round(r.height), shadow: s.boxShadow === 'none' ? null : s.boxShadow, gradient: s.backgroundImage.includes('gradient') ? s.backgroundImage : null, type: typeOf(s) };
      put(buttons, JSON.stringify([d.bg, d.color, d.border, d.radius, d.type.size, d.type.weight, Math.round(d.height / 6)]), () => ({ ...d, inHeader: !!el.closest('header,nav') }), el, 'data-sk-btn');
    } else if (tag === 'a' && own && !b) links.add(`${hex(s.color)} | underline: ${s.textDecorationLine.includes('underline') ? 'yes' : 'no'}`, own.length, own.slice(0, 30));

    if (/^(input|select|textarea)$/.test(tag) && !/submit|button|hidden|checkbox|radio|range/.test(el.type) && r.height > 20) {
      const d = { tag, bg: b, color: hex(s.color), border: bo, borderBottom: px(s.borderBottomWidth) ? `${px(s.borderBottomWidth)}px ${hex(s.borderBottomColor)}` : null, radius: rad(s, r), padding: pad(s), height: round(r.height), type: typeOf(s) };
      put(inputs, JSON.stringify([d.bg, d.border, d.radius, Math.round(d.height / 4)]), () => d, el, 'data-sk-input');
    }
    if (!isBtn && r.width >= 140 && r.width <= W * (px(s.borderTopLeftRadius) >= 8 ? .92 : .7) && r.height >= 90 && r.height < 900 && el.children.length && words(el) && (bo || s.boxShadow !== 'none' || (b && px(s.borderTopLeftRadius))) && Math.max(...pad(s)) >= 8) {
      const d = { bg: b, border: bo, radius: rad(s, r), shadow: s.boxShadow === 'none' ? null : s.boxShadow, padding: pad(s), width: round(r.width), height: round(r.height) };
      put(cards, JSON.stringify([d.bg, d.border, d.radius, d.shadow, d.padding[0], d.padding[3]]), () => d, el, 'data-sk-card');
    }
    if (tag === 'svg' && r.width <= 96) { const p = el.querySelector('path,circle,line,rect,polyline'); const ps = p && getComputedStyle(p); icons.add(`${Math.round(r.width)}x${Math.round(r.height)} ${ps && ps.stroke !== 'none' ? 'outline ' + px(ps.strokeWidth) + 'px' : 'filled'}`); }
    if (/^(img|video|picture)$/.test(tag) && r.width > 96) imgs.add(`ratio ${(r.width / r.height).toFixed(2)}, radius ${rad(s, r)}, fit ${s.objectFit}`, 1, `${Math.round(r.width)}x${Math.round(r.height)}`);

    // A centred block narrower than the screen is a content column.
    if (r.width < W - 8 && r.width > W * .4 && r.height > 60 && Math.abs((r.left + r.right) / 2 - document.documentElement.clientWidth / 2) < 3 && /block|flex|grid/.test(s.display))
      widths.add(round(r.width - px(s.paddingLeft) - px(s.paddingRight)), 1, `${label(el)} max-width:${s.maxWidth} side padding:${px(s.paddingLeft)}`);
    if (/flex|grid/.test(s.display) && el.children.length > 1 && r.width > W * .4 && r.height > 80) {
      const k = [...el.children].map(c => c.getBoundingClientRect()).filter(c => c.width > 60 && c.height > 40);
      const row = k.filter(c => Math.abs(c.top - (k[0] || {}).top) < 8);
      if (row.length > 1) grids.push({ el: label(el), display: s.display, columns: row.length, items: k.length, itemWidth: round(row[0].width), widths: row.slice(0, 6).map(c => Math.round(c.width)), gapX: px(s.columnGap) || round(row[1].left - row[0].right), gapY: px(s.rowGap), align: s.alignItems, sample: words(el, 40) });
    }
  }

  // Bands: go down through single-child wrappers until the page splits into stacked full-width blocks.
  const cov = el => { const r = el.getBoundingClientRect(); return r.width >= W * .9 && r.height >= 60; };
  const split = (el, depth = 0) => {
    const kids = [...el.children].filter(c => { const s = getComputedStyle(c); return (cov(c) || c.hasAttribute('data-from')) && s.display !== 'none' && s.visibility !== 'hidden' && s.position !== 'fixed' && !c.closest('[data-sk-skip]'); });
    if (depth > 8 || !kids.length || el.hasAttribute('data-from')) return [el];
    const tall = el.getBoundingClientRect().height, sum = kids.reduce((a, c) => a + c.getBoundingClientRect().height, 0);
    const big = tall > innerHeight * 1.6;
    if (/^(SECTION|HEADER|FOOTER|NAV)$/.test(el.tagName) && !big) return [el];
    if (kids.length === 1 && !big) return [el];
    if (sum < tall * .6 && !el.querySelector('[data-from]')) return [el];
    return kids.flatMap(k => split(k, depth + 1));
  };
  const visibleBg = el => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e), h = hex(s.backgroundColor); if (s.backgroundImage !== 'none') return s.backgroundImage.includes('gradient') ? s.backgroundImage.slice(0, 200) : 'image over ' + (h || 'transparent'); if (h && h.length === 7) return h; } return '#ffffff'; };
  const inner = el => { const E = el.getBoundingClientRect(), L = [...el.querySelectorAll('*')].filter(x => /^(H[1-6]|P|A|IMG|svg|BUTTON|INPUT|VIDEO|LI|FIGURE|CANVAS)$/.test(x.tagName) || hex(getComputedStyle(x).backgroundColor) && x.getBoundingClientRect().width < E.width - 4).map(x => x.getBoundingClientRect()).filter(r => r.width > 8 && r.height > 8 && r.left >= 0 && r.right <= W + 1 && r.top >= E.top - 1 && r.bottom <= E.bottom + 1); return L.length ? { top: Math.min(...L.map(r => r.top)), bottom: Math.max(...L.map(r => r.bottom)), left: Math.min(...L.map(r => r.left)), right: Math.max(...L.map(r => r.right)) } : null; };
  // Everything visible in a section, in reading order, placed relative to the section's top left corner.
  const partsOf = el => {
    const E = el.getBoundingClientRect(), out = [];
    const inPicture = x => !!x.closest('[aria-hidden=true],[inert],[role=img],figure svg') || scaled(x);
    const put = (kind, x, r, more) => out.push({ kind, ...(inPicture(x) ? { inPicture: true } : {}), x: Math.round(r.left - E.left), y: Math.round(r.top - E.top), w: Math.round(r.width), h: Math.round(r.height), ...more });
    const go = x => {
      if (out.length >= 90 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(x.tagName) || x.closest('[data-sk-skip]')) return;
      const s = getComputedStyle(x), r = x.getBoundingClientRect();
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return;
      if (s.display !== 'contents' && (r.right <= 0 || r.left >= W || r.bottom + scrollY <= 0)) return;
      const tag = x.tagName.toLowerCase(), shown = r.width >= 4 && r.height >= 4, b = hex(s.backgroundColor), bo = bord(s), own = [...x.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (shown && /^(img|video|svg|iframe|canvas)$/.test(tag)) { put(r.width < 65 && r.height < 65 ? 'icon' : tag === 'video' || tag === 'iframe' ? 'video' : 'image', x, r, { radius: rad(s, r), fit: s.objectFit, src: x.currentSrc || x.src || null, alt: x.alt || null }); return; }
      if (shown && /^(input|select|textarea)$/.test(tag)) { put('field', x, r, { text: x.placeholder || (x.labels && x.labels[0] && words(x.labels[0])) || x.name || '' }); return; }
      const t = { size: px(s.fontSize), family: fam(s).split(',')[0], weight: s.fontWeight, line: typeOf(s).lineHeight, color: hex(s.color), align: s.textAlign };
      if (shown && (tag === 'button' || tag === 'a' || x.getAttribute('role') === 'button') && words(x) && r.height < 90 && (b || bo) && !x.querySelector('h1,h2,h3,p')) { put('button', x, r, { ...t, text: words(x, 200), bg: b, border: bo, radius: rad(s, r) }); return; }
      if (shown && s.backgroundImage.includes('url(') && r.width > 64) put('background image', x, r, { src: (s.backgroundImage.match(/url\("?([^")]+)/) || [])[1] });
      // A heading is one piece of copy even when every word is wrapped for an animation.
      if (shown && /^h[1-6]$/.test(tag) && !own && words(x)) { const f = [...x.querySelectorAll('*')].find(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) || x, q = getComputedStyle(f); put(tag, x, r, { size: px(q.fontSize), family: fam(q).split(',')[0], weight: q.fontWeight, line: typeOf(q).lineHeight, color: hex(q.color), align: s.textAlign, text: words(x, 600), chars: words(x, 5000).length, lines: Math.max(1, Math.round(r.height / (parseFloat(q.lineHeight) || px(q.fontSize) * 1.2))) }); for (const i of x.querySelectorAll('img')) go(i); return; }
      if (own && shown) { put(/^h[1-6]$/.test(tag) ? tag : x.closest('h1,h2,h3,h4,h5,h6') ? x.closest('h1,h2,h3,h4,h5,h6').tagName.toLowerCase() : tag === 'a' ? 'link' : 'text', x, r, { ...t, text: words(x, 600), chars: words(x, 5000).length, lines: Math.max(1, Math.round((r.height - px(s.paddingTop) - px(s.paddingBottom)) / (parseFloat(s.lineHeight) || px(s.fontSize) * 1.2))) }); for (const i of x.querySelectorAll('img')) go(i); return; }
      if (x !== el && shown && r.width > 100 && r.height > 60 && (b || bo || s.boxShadow !== 'none' || s.backgroundImage.includes('gradient'))) put('box', x, r, { bg: s.backgroundImage.includes('gradient') ? s.backgroundImage.slice(0, 160) : b, border: bo, radius: rad(s, r), shadow: s.boxShadow === 'none' ? null : s.boxShadow });
      for (const c of (x.shadowRoot || x).children) go(c);
    };
    go(el); return out;
  };
  const sections = [...new Set(split(document.body))].slice(0, 40).map((el, i) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el), h = el.querySelector('h1,h2,h3'), c = inner(el);
    let g = grids.length ? [el, ...el.querySelectorAll('*')].map(x => { const xs = getComputedStyle(x); if (!/flex|grid/.test(xs.display) || x.children.length < 2) return 0; const k = [...x.children].map(q => q.getBoundingClientRect()).filter(q => q.width > 100 && q.height > 60); return k.filter(q => Math.abs(q.top - (k[0] || {}).top) < 8).length; }) : [0];
    return { i, from: el.getAttribute('data-from'), parts: partsOf(el), el: label(el), tag: el.tagName.toLowerCase(), y: Math.round(r.top + scrollY), height: Math.round(r.height), background: visibleBg(el), heading: h ? words(h, 90) : null, headingTag: h ? h.tagName.toLowerCase() : null, align: h ? getComputedStyle(h).textAlign : null, padding: pad(s), contentGapTop: c ? Math.round(c.top - r.top) : null, contentGapBottom: c ? Math.round(r.bottom - c.bottom) : null, contentLeft: c ? Math.round(c.left) : null, contentWidth: c ? Math.round(c.right - c.left) : null, columns: Math.max(1, ...g.filter(n => n <= 6)), strip: Math.max(...g) > 6, images: el.querySelectorAll('img,video,picture').length, buttons: [...el.querySelectorAll('[data-sk-btn],button,a')].filter(b => hex(getComputedStyle(b).backgroundColor) && words(b)).slice(0, 4).map(b => words(b, 30)), form: !!el.querySelector('form,input:not([type=hidden])') };
  });

  const vars = {}, media = new Set(), faces = []; let blocked = 0;
  const rules = list => { for (const x of list) { if (x.type === 1 && /(^|,)\s*(:root|html|body|:host)\b/.test(x.selectorText)) for (const p of x.style) if (p.startsWith('--')) vars[p] = x.style.getPropertyValue(p).trim(); if (x.type === 5) faces.push(x.cssText); if (x.type === 4) media.add(x.conditionText); if (x.cssRules && x.type !== 1) rules(x.cssRules); } };
  for (const sh of document.styleSheets) { try { rules(sh.cssRules); } catch (e) { blocked++; } }

  const hd = document.querySelector('header,[role=banner],nav'), hs = hd && getComputedStyle(hd), body = getComputedStyle(document.body);
  return {
    meta: { url: location.href, title: document.title, lang: document.documentElement.lang, viewport: [W, innerHeight], scrollWidth: document.documentElement.scrollWidth, pageHeight: document.documentElement.scrollHeight, elements: all.length, themeColor: (document.querySelector('meta[name=theme-color]') || {}).content || null, generator: (document.querySelector('meta[name=generator]') || {}).content || null, blockedStylesheets: blocked, textLength: document.body.innerText.length },
    body: { background: hex(body.backgroundColor) || '#ffffff', color: hex(body.color), type: typeOf(body), smoothing: body.webkitFontSmoothing || 'auto' },
    header: hd ? { el: label(hd), height: round(hd.getBoundingClientRect().height), position: hs.position, background: hex(hs.backgroundColor) || 'transparent' } : null,
    colors: { backgrounds: bg.top(24), text: text.top(20), borders: border.top(12), gradients: grad.top(10) },
    type: [...type.values()].sort((a, b) => b.chars - a.chars).slice(0, 40),
    buttons: [...buttons.values()].sort((a, b) => b.count - a.count).slice(0, 14), inputs: [...inputs.values()].slice(0, 6), cards: [...cards.values()].sort((a, b) => b.count - a.count).slice(0, 12), links: links.top(6),
    layout: { widths: widths.top(8), grids: grids.slice(0, 30), sections },
    spacing: space.top(24), gaps: gap.top(12), radii: radius.top(10), shadows: shadow.top(10), motion: motion.top(10), icons: icons.top(8), images: imgs.top(8),
    css: { variables: vars, media: [...media].slice(0, 60), fontFaces: faces.slice(0, 80), loadedFonts: [...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family.replace(/["']/g, '')} ${f.weight} ${f.style}`) },
    logo: (() => { const e = document.querySelector('header img, header svg, [class*=logo] img, [class*=logo] svg, img[alt*=logo i]'); return e ? { tag: e.tagName.toLowerCase(), src: e.currentSrc || e.src || null, size: [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)] } : null; })()
  };
})()
