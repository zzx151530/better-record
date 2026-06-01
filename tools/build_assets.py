# -*- coding: utf-8 -*-
"""Build self-hosted fonts (woff2) + PNG app icons for Better Record (BR).

- Downloads Bricolage Grotesque (700/800) and Hanken Grotesk (400/500/600)
  woff2 files (latin subset only) from Google Fonts, writes fonts/fonts.css
  with @font-face blocks rewritten to local relative paths.
- Renders the BR app icon (sage-green bg, white "BR", Bricolage 800) to PNGs:
  icon-192, icon-512, icon-512-maskable (with safe padding), apple-touch-icon-180.
"""
import os
import re
import io
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS_DIR = os.path.join(ROOT, "fonts")
os.makedirs(FONTS_DIR, exist_ok=True)

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")


def http_get(url, binary=False):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    return data if binary else data.decode("utf-8")


# 请求「变量字体」（一个文件覆盖整个 weight 区间），@font-face 用 weight 范围描述，
# 浏览器按 CSS font-weight 在轴上取对应字重 → 700/800、400/500/600 才真正有粗细区分。
FAMILIES = [
    ("Bricolage Grotesque", "bricolage",
     "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,200..800&display=swap"),
    ("Hanken Grotesk", "hanken",
     "https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@100..900&display=swap"),
]

BLOCK_RE = re.compile(r"/\*\s*([\w-]+)\s*\*/\s*(@font-face\s*\{[^}]*\})", re.S)
FAMILY_RE = re.compile(r"font-family:\s*'([^']+)'")
WEIGHT_RE = re.compile(r"font-weight:\s*([0-9 ]+);")
URL_RE = re.compile(r"src:\s*url\(([^)]+)\)\s*format\('woff2'\)")


def slugify_weight(w):
    return w.strip().replace(" ", "-")


def build_fonts():
    # 清掉旧的 woff2，避免遗留 5 个静态文件与新变量文件混淆
    for old in os.listdir(FONTS_DIR):
        if old.endswith('.woff2'):
            os.remove(os.path.join(FONTS_DIR, old))
    css_out = ["/* Self-hosted variable fonts for Better Record. Latin subset only;",
               "   CJK characters fall back to the family stack (PingFang SC...). */", ""]
    bricolage_files = []  # (weight, path)
    for fam_name, slug, css_url in FAMILIES:
        print(f"[fonts] fetching CSS: {fam_name}")
        css = http_get(css_url)
        blocks = BLOCK_RE.findall(css)
        kept = 0
        seen_weights = set()
        for subset, block in blocks:
            if subset != "latin":
                continue
            m_w = WEIGHT_RE.search(block)
            m_u = URL_RE.search(block)
            if not (m_w and m_u):
                continue
            weight = m_w.group(1).strip()
            url = m_u.group(1)
            if weight in seen_weights:
                continue
            seen_weights.add(weight)
            # 变量字体（weight 为区间，如 "200 800"）用 -var 名称
            fname = f"{slug}-var.woff2" if ' ' in weight else f"{slug}-{slugify_weight(weight)}.woff2"
            fpath = os.path.join(FONTS_DIR, fname)
            print(f"[fonts]   downloading {fam_name} {weight} -> {fname}")
            data = http_get(url, binary=True)
            with open(fpath, "wb") as fh:
                fh.write(data)
            # rewrite src url to local relative path
            new_block = re.sub(r"src:\s*url\([^)]+\)\s*format\('woff2'\)",
                               f"src: url('./{fname}') format('woff2')", block)
            css_out.append(f"/* {fam_name} {weight} (latin) */")
            css_out.append(new_block)
            css_out.append("")
            kept += 1
            if slug == "bricolage":
                bricolage_files.append((weight, fpath))
        print(f"[fonts]   kept {kept} latin face(s) for {fam_name}")
    with open(os.path.join(FONTS_DIR, "fonts.css"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(css_out))
    print("[fonts] wrote fonts/fonts.css")
    return bricolage_files


def get_icon_ttf(bricolage_files):
    """Convert the heaviest Bricolage woff2 -> static TTF (wght=800) for PIL."""
    from fontTools.ttLib import TTFont
    # prefer a face whose weight contains 800
    pick = None
    for weight, path in bricolage_files:
        if "800" in weight:
            pick = path
            break
    if pick is None and bricolage_files:
        pick = bricolage_files[-1][1]
    if pick is None:
        raise RuntimeError("No Bricolage woff2 downloaded for icon rendering")
    print(f"[icon] using {os.path.basename(pick)} for letterform")
    font = TTFont(pick)  # brotli enables woff2 read
    if "fvar" in font:
        from fontTools.varLib import instancer
        axes = {a.axisTag: a.defaultValue for a in font["fvar"].axes}
        if "wght" in axes:
            axes["wght"] = 800
        if "opsz" in axes:
            axes["opsz"] = max(a.maxValue for a in font["fvar"].axes if a.axisTag == "opsz")
        print(f"[icon] instancing variable font at {axes}")
        instancer.instantiateVariableFont(font, axes, inplace=True)
    ttf_path = os.path.join(ROOT, "tools", "bricolage-icon.ttf")
    font.flavor = None
    font.save(ttf_path)
    print(f"[icon] saved {ttf_path}")
    return ttf_path


def render_icons(ttf_path):
    from PIL import Image, ImageDraw, ImageFont
    GREEN = (94, 139, 126, 255)   # #5E8B7E
    WHITE = (255, 255, 255, 255)

    def draw_icon(size, padding_ratio=0.0):
        img = Image.new("RGBA", (size, size), GREEN)
        d = ImageDraw.Draw(img)
        text = "BR"
        # usable area (maskable safe zone uses padding)
        usable = size * (1 - 2 * padding_ratio)
        # binary-search font size so text width ~ 78% of usable
        target_w = usable * 0.78
        lo, hi, best = 4, size, 8
        while lo <= hi:
            mid = (lo + hi) // 2
            f = ImageFont.truetype(ttf_path, mid)
            bbox = d.textbbox((0, 0), text, font=f)
            w = bbox[2] - bbox[0]
            h = bbox[3] - bbox[1]
            if w <= target_w and h <= usable * 0.62:
                best = mid
                lo = mid + 1
            else:
                hi = mid - 1
        f = ImageFont.truetype(ttf_path, best)
        bbox = d.textbbox((0, 0), text, font=f)
        w = bbox[2] - bbox[0]
        h = bbox[3] - bbox[1]
        x = (size - w) / 2 - bbox[0]
        y = (size - h) / 2 - bbox[1]
        d.text((x, y), text, font=f, fill=WHITE)
        return img

    outputs = [
        ("icon-192.png", 192, 0.0),
        ("icon-512.png", 512, 0.0),
        ("icon-192-maskable.png", 192, 0.14),   # safe zone for maskable
        ("icon-512-maskable.png", 512, 0.14),
        ("apple-touch-icon.png", 180, 0.0),
    ]
    for name, size, pad in outputs:
        img = draw_icon(size, pad)
        out = os.path.join(ROOT, name)
        img.save(out, "PNG")
        print(f"[icon] wrote {name} ({size}x{size}, pad={pad})")
    # also a favicon for browser tabs
    draw_icon(64, 0.0).save(os.path.join(ROOT, "favicon.png"), "PNG")
    print("[icon] wrote favicon.png (64x64)")


def main():
    bricolage_files = build_fonts()
    ttf = get_icon_ttf(bricolage_files)
    render_icons(ttf)
    print("\n[done] assets built.")
    print("Fonts in fonts/:", sorted(os.listdir(FONTS_DIR)))


if __name__ == "__main__":
    main()
