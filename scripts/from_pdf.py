#!/usr/bin/env python3
"""Measure a design saved as a PDF, for example a Figma export, and save it in the same form as capture.mjs.

  python3 from_pdf.py <design.pdf> <capture-folder> [--phone <phone-design.pdf>] [--width 1440] [--pages 1-3] [--font "Inter"]

Needs pdfplumber:  python3 -m venv <work>/pdfenv && <work>/pdfenv/bin/pip install pdfplumber
Pages narrower than 500px are treated as the phone design. Pages of the same kind are stacked top to bottom.
"""
import argparse
import datetime
import json
import logging
import re
import statistics
import sys
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote

try:
    import pdfplumber
except ImportError:
    sys.exit("pdfplumber is missing. Run: python3 -m venv pdfenv && pdfenv/bin/pip install pdfplumber")

logging.getLogger("pdfminer").setLevel(logging.ERROR)     # harmless notes about gradients and font boxes
WEIGHTS = [("extrabold", 800), ("ultrabold", 800), ("semibold", 600), ("demibold", 600), ("extralight", 200), ("black", 900), ("heavy", 900),
           ("bold", 700), ("medium", 500), ("light", 300), ("thin", 100)]


def hexcol(c):
    if c is None:
        return None
    c = list(c) if isinstance(c, (list, tuple)) else [c]
    if not all(isinstance(v, (int, float)) for v in c):
        return None
    if len(c) == 1:
        c = c * 3
    elif len(c) == 4:
        c = [(1 - min(1, v)) * (1 - c[3]) for v in c[:3]]
    return "#" + "".join("%02x" % max(0, min(255, round(v * 255))) for v in c[:3]) if len(c) == 3 else None


NAMED = {"font": None}


def font(name):
    name = re.sub(r"^[A-Z]{6}\+", "", name or "")
    if name.startswith("FigmaGlyphs"):      # Figma leaves the real font name and weight out of its PDFs
        return NAMED["font"] or "unknown-font", "400", "normal"
    low = name.lower().replace("-", "").replace(" ", "")
    weight = next((w for k, w in WEIGHTS if k in low), 400)
    return re.split(r"[-,]", name)[0], str(weight), "italic" if "italic" in low or "oblique" in low else "normal"


def scale_for(pdf, page, width):
    if width:
        return width / float(page.width)
    maker = " ".join(str(v) for v in (pdf.metadata or {}).values())
    if "figma" in maker.lower():
        return 1.0
    if re.search(r"skia|chrom", maker, re.I):
        return 96 / 72
    w = float(page.width)
    return 1.0 if w >= 1000 or 320 <= w <= 500 else 1440 / w


def shapes(page, k):
    out = []
    for o in page.rects + page.curves:
        fill = hexcol(o.get("non_stroking_color")) if o.get("fill") else None
        line = hexcol(o.get("stroking_color")) if o.get("stroke") and o.get("linewidth") else None
        if not fill and not line:
            continue
        x, y, w, h = o["x0"] * k, o["top"] * k, (o["x1"] - o["x0"]) * k, (o["bottom"] - o["top"]) * k
        pts = [p for p in (o.get("pts") or []) if abs(p[1] - o["top"]) < .6]
        r = round((min(p[0] for p in pts) - o["x0"]) * k) if pts and o["object_type"] == "curve" else 0
        out.append(dict(x=x, y=y, w=w, h=h, fill=fill, line=line, lw=round((o.get("linewidth") or 0) * k, 1), r=max(0, r)))
    return out


def text_blocks(page, k):
    words = page.extract_words(extra_attrs=["fontname", "size", "non_stroking_color"], keep_blank_chars=True, use_text_flow=False, x_tolerance=2, y_tolerance=2)
    lines = []
    for w in sorted(words, key=lambda w: (round(w["bottom"]), w["x0"])):
        fam, wt, st = font(w["fontname"])
        d = dict(x0=w["x0"] * k, x1=w["x1"] * k, y0=w["top"] * k, y1=w["bottom"] * k, text=w["text"].strip(), size=round(w["size"] * k, 1), fam=fam, wt=wt, st=st, col=hexcol(w["non_stroking_color"]) or "#000000")
        if not d["text"]:
            continue
        p = next((q for q in reversed(lines[-6:]) if abs(q["y1"] - d["y1"]) < 2 and (q["size"], q["fam"], q["wt"], q["col"]) == (d["size"], d["fam"], d["wt"], d["col"]) and 0 <= d["x0"] - q["x1"] < d["size"] * .6), None)
        if p:
            p["text"] += " " + d["text"]; p["x1"] = d["x1"]
        else:
            lines.append(d)
    blocks = []
    for l in sorted(lines, key=lambda l: (l["y0"], l["x0"])):
        for b in reversed(blocks[-60:]):
            q = b[-1]; gap = l["y1"] - q["y1"]
            same = (q["size"], q["fam"], q["wt"], q["col"]) == (l["size"], l["fam"], l["wt"], l["col"])
            lined = abs(q["x0"] - l["x0"]) < 3 or abs((q["x0"] + q["x1"]) - (l["x0"] + l["x1"])) < 8
            even = len(b) < 2 or abs(gap - (b[-1]["y1"] - b[-2]["y1"])) < 2
            if same and lined and even and 0 < gap < l["size"] * 1.9:
                b.append(l); break
        else:
            blocks.append([l])
    out = []
    for b in blocks:
        x0, x1 = min(l["x0"] for l in b), max(l["x1"] for l in b)
        centred = len(b) > 1 and max(l["x0"] for l in b) - x0 > 4 and all(abs((l["x0"] + l["x1"]) - (x0 + x1)) < 8 for l in b)
        lh = round(statistics.median(b[i + 1]["y1"] - b[i]["y1"] for i in range(len(b) - 1)) / b[0]["size"], 2) if len(b) > 1 else "normal"
        out.append(dict(x=x0, y=b[0]["y0"], w=x1 - x0, h=b[-1]["y1"] - b[0]["y0"], text=" ".join(l["text"] for l in b), lines=len(b), size=b[0]["size"], fam=b[0]["fam"], wt=b[0]["wt"], st=b[0]["st"], col=b[0]["col"], lh=lh, centred=centred))
    return out


class Tally:
    def __init__(self):
        self.d = {}

    def add(self, v, weight=1, sample=None):
        if v in (None, ""):
            return
        e = self.d.setdefault(v, dict(value=v, weight=0, count=0, samples=[]))
        e["weight"] += weight; e["count"] += 1
        if sample and len(e["samples"]) < 3 and sample not in e["samples"]:
            e["samples"].append(sample)

    def top(self, n):
        return [dict(e, weight=round(e["weight"])) for e in sorted(self.d.values(), key=lambda e: -e["weight"])[:n]]


def inside(a, b, slack=2):
    return a["x"] >= b["x"] - slack and a["y"] >= b["y"] - slack and a["x"] + a["w"] <= b["x"] + b["w"] + slack and a["y"] + a["h"] <= b["y"] + b["h"] + slack


def view(items, W, H, title, url, full):
    # Gradients and see-through colours are not stored as plain fills, so read the background from the drawn page.
    def ground(y0, y1):
        dot = lambda x, y: "#%02x%02x%02x" % full.getpixel((min(W - 1, x), min(full.height - 1, round(y))))
        a, b = dot(6, y0 + 8), dot(W - 7, y1 - 9)
        return a if max(abs(int(a[i:i + 2], 16) - int(b[i:i + 2], 16)) for i in (1, 3, 5)) < 6 else "gradient or picture, %s top left to %s bottom right" % (a, b)

    sh, tx, im = items["shapes"], items["text"], items["images"]
    page_bg = next((s["fill"] for s in sh if s["fill"] and s["w"] > W * .97 and s["h"] > H * .9), "#ffffff")
    bands = [s for s in sh if s["fill"] and s["w"] > W * .97 and 40 < s["h"] < H * .9]
    # Sections: edges of full-width bands, then wide empty strips between content.
    cuts = {0, round(H)} | {round(v) for b in bands for v in (b["y"], b["y"] + b["h"])}
    solid = sorted((o["y"], o["y"] + o["h"]) for o in tx + im + [s for s in sh if s["w"] < W * .97])
    end = 0
    for a, b in solid:
        if a - end > 90 and end:
            mid = round((a + end) / 2)
            if not any(abs(mid - c) < 60 for c in cuts):
                cuts.add(mid)
        end = max(end, b)
    edges = []
    for c in sorted(c for c in cuts if 0 <= c <= H):
        if not edges or c - edges[-1] > 24:
            edges.append(c)
    sizes = defaultdict(int)
    for t in tx:
        sizes[t["size"]] += len(t["text"])
    body = max((s for s in sizes if 12 <= s <= 24), key=lambda s: sizes[s], default=16)
    big = sorted({t["size"] for t in tx if t["size"] >= body * 1.25 and len(t["text"]) > 3}, reverse=True)
    level = {s: "h%d" % min(4, i + 1) for i, s in enumerate(big)}
    boxes = [s for s in sh if s["w"] < W * .97 and s["w"] > 24 and s["h"] > 16]
    btn, card, used = [], [], set()
    for s in boxes:
        has = [t for t in tx if inside(t, s)]
        if len(has) == 1 and has[0]["lines"] == 1 and 40 <= s["w"] <= 520 and 24 <= s["h"] <= 90 and has[0]["w"] < s["w"] - 8:
            btn.append((s, has[0])); used.add(id(has[0]))
        elif has and 140 <= s["w"] <= W * .92 and 90 <= s["h"] < 900:
            card.append((s, has))
    radius = lambda s: "pill" if s["r"] and s["r"] >= min(s["w"], s["h"]) / 2 - 1 else "%gpx" % s["r"]
    border = lambda s: "%gpx solid %s" % (s["lw"], s["line"]) if s["line"] else None
    ty = lambda t: dict(family=t["fam"], size=t["size"], weight=t["wt"], lineHeight=t["lh"], letterSpacing=0, transform="none", style=t["st"])
    bg, tc, bc, rad, space, gaps, wid = Tally(), Tally(), Tally(), Tally(), Tally(), Tally(), Tally()
    bg.add(page_bg, W * H, "page")
    for s in sh:
        bg.add(s["fill"], s["w"] * s["h"], "shape"); bc.add(s["line"], 2 * (s["w"] + s["h"]), "shape")
        if s["r"] and s in boxes:
            rad.add(radius(s))
    types = {}
    for t in tx:
        tc.add(t["col"], len(t["text"]), t["text"][:40])
        key = (t["fam"], t["size"], t["wt"], t["st"])
        e = types.setdefault(key, dict(ty(t), chars=0, count=0, tags={}, colors={}, samples=[], lh=[], rendered=t["fam"]))
        e["chars"] += len(t["text"]); e["count"] += 1
        tag = "button" if id(t) in used else level.get(t["size"], "p"); e["tags"][tag] = e["tags"].get(tag, 0) + 1
        e["colors"][t["col"]] = e["colors"].get(t["col"], 0) + len(t["text"])
        if t["lh"] != "normal":
            e["lh"].append(t["lh"])
        if len(e["samples"]) < 3:
            e["samples"].append(t["text"][:60])
    for e in types.values():
        e["lineHeight"] = statistics.median(e["lh"]) if e["lh"] else "normal"; del e["lh"]
    sections = []
    for i in range(len(edges) - 1):
        y0, y1 = edges[i], edges[i + 1]
        mine = lambda o: y0 - 2 <= o["y"] + o["h"] / 2 < y1
        T, I, B = [t for t in tx if mine(t)], [o for o in im if mine(o)], [s for s in boxes if mine(s)]
        parts = []
        btn_shapes = {id(s) for s, _ in btn}
        for s in B:
            if id(s) in btn_shapes:
                t = next(t for q, t in btn if q is s)
                parts.append(dict(kind="button", x=round(s["x"]), y=round(s["y"] - y0), w=round(s["w"]), h=round(s["h"]), size=t["size"], family=t["fam"], weight=t["wt"], line=t["lh"], color=t["col"], align="center", text=t["text"], bg=s["fill"], border=border(s), radius=radius(s)))
            elif s["w"] > 100 and s["h"] > 60:
                parts.append(dict(kind="box", x=round(s["x"]), y=round(s["y"] - y0), w=round(s["w"]), h=round(s["h"]), bg=s["fill"], border=border(s), radius=radius(s)))
        for o in I:
            parts.append(dict(kind="icon" if o["w"] < 65 and o["h"] < 65 else "image", x=round(o["x"]), y=round(o["y"] - y0), w=round(o["w"]), h=round(o["h"]), radius="0px"))
        for t in T:
            if id(t) not in used:
                mid = t["centred"] or (abs(t["x"] + t["w"] / 2 - W / 2) < 6 and t["w"] < W * .8)
                parts.append(dict(kind=level.get(t["size"], "text"), x=round(t["x"]), y=round(t["y"] - y0), w=round(t["w"]), h=round(t["h"]), size=t["size"], family=t["fam"], weight=t["wt"], line=t["lh"], color=t["col"], align="center" if mid else "left", text=t["text"][:600], chars=len(t["text"]), lines=t["lines"]))
        parts.sort(key=lambda p: (p["y"] // 12, p["x"]))
        every = T + I + [s for s in B]
        h = next((p for p in parts if re.match(r"h[1-3]", p["kind"])), None)
        rows = [p for p in parts if p["kind"] in ("box", "image") and p["w"] > 100 and p["h"] > 60]
        cols = max([len({q["x"] for q in rows if abs(q["y"] - p["y"]) < 8 and abs(q["w"] - p["w"]) < p["w"] * .25}) for p in rows] or [1])
        cx0, cx1 = (min(o["x"] for o in every), max(o["x"] + o["w"] for o in every)) if every else (None, None)
        top, bot = (min(o["y"] for o in every) - y0, y1 - max(o["y"] + o["h"] for o in every)) if every else (None, None)
        if every:
            wid.add(round(cx1 - cx0), 1, "section %d" % i)
            for v in (top, bot):
                if 4 <= v <= 240:
                    space.add(round(v))
        row = sorted({(q["x"], q["w"]) for q in rows if abs(q["y"] - rows[0]["y"]) < 8}) if rows else []
        for a, b in zip(row, row[1:]):
            if 0 < b[0] - a[0] - a[1] < 200:
                gaps.add(b[0] - a[0] - a[1])
        sections.append({"i": i, "from": None, "parts": parts[:90], "el": "band %d" % i, "tag": "section", "y": y0, "height": y1 - y0, "background": ground(y0, y1), "heading": h["text"][:90] if h else None, "headingTag": h["kind"] if h else None, "align": h["align"] if h else None, "padding": [0, 0, 0, 0], "contentGapTop": round(top) if top is not None else None, "contentGapBottom": round(bot) if bot is not None else None, "contentLeft": round(cx0) if cx0 is not None else None, "contentWidth": round(cx1 - cx0) if cx0 is not None else None, "columns": max(1, min(cols, 6)), "strip": cols > 6, "images": len(I), "buttons": [p["text"] for p in parts if p["kind"] == "button"][:4], "form": False})
    B = {}
    for s, t in btn:
        px, py = round((s["w"] - t["w"]) / 2, 1), round((s["h"] - t["h"]) / 2, 1)
        key = (s["fill"], t["col"], border(s), radius(s), t["size"], t["wt"], round(s["h"] / 6))
        e = B.setdefault(key, dict(bg=s["fill"], color=t["col"], border=border(s), radius=radius(s), radiusPx=s["r"], padding=[py, px, py, px], height=round(s["h"], 1), shadow=None, gradient=None, type=ty(t), count=0, samples=[], id=len(B)))
        e["count"] += 1; e["samples"] = (e["samples"] + [t["text"][:40]])[:4]
    C = {}
    for s, has in card:
        pl, pt = round(min(t["x"] for t in has) - s["x"]), round(min(t["y"] for t in has) - s["y"])
        for v in (pl, pt):
            space.add(v if 4 <= v <= 240 else None)
        e = C.setdefault((s["fill"], border(s), radius(s), pl), dict(bg=s["fill"], border=border(s), radius=radius(s), shadow=None, padding=[pt, pl, pt, pl], width=round(s["w"]), height=round(s["h"]), count=0, samples=[]))
        e["count"] += 1; e["samples"] = (e["samples"] + [has[0]["text"][:40]])[:4]
    main = max((t for t in tx if t["size"] == body), key=lambda t: len(t["text"]), default=None)
    bt = ty(main) if main else dict(family="sans-serif", size=16, weight="400", lineHeight=1.5, letterSpacing=0, transform="none", style="normal")
    return dict(meta=dict(url=url, title=title, lang="", viewport=[W, 900], scrollWidth=W, pageHeight=round(H), elements=len(sh) + len(tx) + len(im), blockedStylesheets=0, textLength=sum(len(t["text"]) for t in tx)),
                body=dict(background=page_bg, color=main["col"] if main else "#000000", type=bt, smoothing="auto"), header=None,
                colors=dict(backgrounds=bg.top(24), text=tc.top(20), borders=bc.top(12), gradients=[]), type=sorted(types.values(), key=lambda e: -e["chars"])[:40],
                buttons=sorted(B.values(), key=lambda e: -e["count"])[:14], inputs=[], cards=sorted(C.values(), key=lambda e: -e["count"])[:12], links=[],
                layout=dict(widths=wid.top(8), grids=[], sections=sections[:40]), spacing=space.top(24), gaps=gaps.top(12), radii=rad.top(10), shadows=[], motion=[], icons=[],
                images=[], css=dict(variables={}, media=[], fontFaces=[], loadedFonts=[]), logo=None)


def main():
    a = argparse.ArgumentParser(); a.add_argument("pdf"); a.add_argument("out"); a.add_argument("--phone"); a.add_argument("--width", type=float); a.add_argument("--pages"); a.add_argument("--font", help="font family, when the PDF hides it")
    a = a.parse_args(); NAMED["font"] = a.font
    name = re.sub(r"[^a-z0-9]+", "-", Path(a.pdf).stem.lower()).strip("-")[:60] or "design"
    out = Path(a.out) / name; (out / "shots").mkdir(parents=True, exist_ok=True)
    groups = {}
    for f, forced in [(a.pdf, None)] + ([(a.phone, "phone")] if a.phone else []):
        with pdfplumber.open(f) as pdf:
            pages = pdf.pages
            if a.pages and not forced:
                lo, _, hi = a.pages.partition("-"); pages = pages[int(lo) - 1:int(hi or lo)]
            for p in pages:
                k = scale_for(pdf, p, a.width if not forced else None); W, H = round(float(p.width) * k), float(p.height) * k
                W = next((s for s in (1440, 768, 390) if abs(s - W) <= 2), W)
                kind = forced or ("phone" if W <= 500 else "desktop"); g = groups.setdefault(kind, dict(W=W, H=0, shapes=[], text=[], images=[], pics=[]))
                for key, found in (("shapes", shapes(p, k)), ("text", text_blocks(p, k)), ("images", [dict(x=i["x0"] * k, y=i["top"] * k, w=(i["x1"] - i["x0"]) * k, h=(i["bottom"] - i["top"]) * k) for i in p.images])):
                    for o in found:
                        o["y"] += g["H"]
                        # A picture filling the whole page is a flat design, handled by the warning below.
                        g[key].append(o)
                g["pics"].append((g["H"], p.to_image(resolution=72 * k).original.convert("RGB"))); g["H"] += H
    views, url = {}, "file:///" + quote(Path(a.pdf).name)     # the name only, so kits do not carry private folder paths
    from PIL import Image
    for kind, g in sorted(groups.items()):
        W, H = g["W"], round(g["H"])
        full = Image.new("RGB", (W, H), "white")
        for y, pic in g["pics"]:
            full.paste(pic, (0, round(y)))
        v = view(g, W, H, Path(a.pdf).stem, url, full); views[str(W)] = v
        full.save(out / "shots" / ("%d-full.jpg" % W), quality=82); full.crop((0, 0, W, min(H, 900))).save(out / "shots" / ("%d-top.jpg" % W), quality=82)
        s = .5 if W > 1000 else 1; small = full.resize((round(W * s), round(H * s))); n = max(1, min(7 if W < 600 else 4, -(-small.height // 1500))); h = -(-small.height // n)
        sheet = Image.new("RGB", ((small.width + 16) * n - 16, h), "#ff00ff")
        for i in range(n):
            sheet.paste(small.crop((0, i * h, small.width, min(small.height, (i + 1) * h))), (i * (small.width + 16), 0))
        sheet.save(out / "shots" / ("%d-sheet.jpg" % W), quality=82)
        if kind == "desktop" or len(groups) == 1:
            for q in v["layout"]["sections"]:
                full.crop((0, q["y"], W, min(H, q["y"] + min(q["height"], 1600)))).resize((round(W * .75), max(1, round(min(q["height"], 1600) * .75)))).save(out / "shots" / ("section-%02d.jpg" % q["i"]), quality=82)
        print("%s: %dpx wide, %d sections, %d text blocks, %d pictures, %d buttons" % (kind, W, len(v["layout"]["sections"]), len(g["text"]), len(g["images"]), len(v["buttons"])))
    data = dict(url=url, status=0, captured=datetime.datetime.now(datetime.timezone.utc).isoformat(), scheme="light", source="pdf", views=views, fonts=[])
    if sum(v["meta"]["textLength"] for v in views.values()) < 100:
        data["warning"] = "Almost no text was found. The design is probably flattened to a picture or its text was turned into outlines, so sizes and fonts must be judged from the pictures in shots/."
        print("WARNING:", data["warning"])
    if any(t["family"] == "unknown-font" for v in views.values() for t in v["type"]):
        print("FONT HIDDEN: this PDF does not say which font it uses, or how bold each text is. Ask for the font name and run again with --font \"Name\", then set the weights by looking at shots/.")
    if "390" not in views and "phone" not in groups:
        print("NOTE: no phone design was supplied. The phone version will be designed from the desktop one.")
    (out / "data.json").write_text(json.dumps(data, indent=1)); print("Saved 1 page(s) in %s: %s" % (a.out, name))


if __name__ == "__main__":
    main()
