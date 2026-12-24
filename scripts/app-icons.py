#!/usr/bin/env python3
"""Every app icon, drawn from one piece of pixel art: the lantern (السراج).

    python3 scripts/app-icons.py      # needs Pillow; the output is committed

The lantern is drawn on a 64 x 64 grid. Nothing here reads another picture, so the
icons can always be made again. Change the drawing only with the owner's approval.
"""
import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
IOS = ROOT / "ios/App/App/Assets.xcassets/AppIcon.appiconset"
WEB = ROOT / "public/icons"
G = 64  # the grid of the drawing
INK, FACE = "#1d1430", "#4a2415"
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
BRASS = ["#5d3420", "#8a5230", "#b9783a", "#e2a648", "#ffd987", "#ffefbe"]
DUSK = ["#1b1f45", "#2b2f63", "#4a4585", "#80588f", "#c9737f", "#f0a062"]
GLASS = ["#fff6cf", "#ffeba6", "#ffd36b", "#f7ab45", "#df7f35"]
STARS = [(6, 7), (57, 9), (9, 24), (56, 27), (48, 5), (14, 13)]


def rgba(s):
    return tuple(int(s[i : i + 2], 16) for i in (1, 3, 5)) + (255,)


def put(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), rgba(c))


def dither(x, y, t):
    return t > (BAYER[y % 4][x % 4] + 0.5) / 16


def ramp(colors, t, x, y, soft=0.5):
    t = max(0, min(0.9999, t)) * (len(colors) - 1)
    i = int(t)
    return colors[i + 1] if dither(x, y, (t - i - 0.5) / soft + 0.5) else colors[i]


def dusk(size=G, ox=0, oy=0):
    """The evening glow. ox, oy: where the 64 grid starts inside a larger picture."""
    im = Image.new("RGBA", (size, size))
    for y in range(size):
        for x in range(size):
            u, v = x - ox, y - oy
            put(im, x, y, ramp(DUSK, 1 - min(1, math.hypot(u + 0.5 - 32, v + 0.5 - 37) / 54), u, v))
    for x, y in STARS:
        put(im, x + ox, y + oy, "#ffe9b0")
    for a, b in STARS[:2]:
        for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            put(im, a + i + ox, b + j + oy, "#a58ac0")
    return im


def lantern():
    f = Image.new("RGBA", (G, G))

    def brass(y, h, light=0.0):  # one row of metal, lit from the right
        for x in range(32 - h, 32 + h):
            u = (x + 0.5 - 32) / h
            t = 0.47 + 0.33 * u - 0.42 * max(0, abs(u - 0.5) - 0.16) + light + (0.12 if u < -0.8 else 0)
            put(f, x, y, BRASS[max(0, min(5, int(max(0, t) * 7 + (0.5 if dither(x, y, 0.5) else 0))))])

    for y in range(3, 11):  # ring
        for x in range(26, 38):
            if 2.2 < math.hypot(x + 0.5 - 32, y + 0.5 - 7.5) < 4.8:
                put(f, x, y, "#ffd987" if x > 31 else "#b9783a")
    for y, h in enumerate((3, 4, 5, 7, 9, 11, 12, 14, 15, 16, 17), 11):
        brass(y, h, 0.05)
    for y, light in ((22, 0.22), (23, 0.05), (24, -0.18)):
        brass(y, 20, light)
    for y in range(25, 50):  # glass
        w = round(17 + 2.6 * math.sin((y - 25) / 24 * math.pi))
        for x in range(32 - w, 32 + w):
            d = math.hypot((x + 0.5 - 32) / 21, (y + 0.5 - 38) / 17)
            put(f, x, y, ramp(GLASS, d * 1.02, x, y, 0.6))
        for side in (-1, 1):
            for k, c in enumerate(("#b9783a", "#e2a648" if side > 0 else "#8a5230", "#7a4526")):
                put(f, 32 + w - 1 - k if side > 0 else 32 - w + k, y, c)
    for y, light in ((50, 0.22), (51, 0.05), (52, -0.18)):
        brass(y, 20, light)
    for y, h in ((53, 14), (54, 15), (55, 17), (56, 18)):
        brass(y, h, -0.02)
    for side in (-1, 1):  # eyes and cheeks
        ex = 32 + side * 8 - (1 if side > 0 else 2)
        for y in range(34, 40):
            for x in range(ex - 1, ex + 3):
                if not (y in (34, 39) and x in (ex - 1, ex + 2)):
                    put(f, x, y, FACE)
        for x, y in ((ex + 1, 35), (ex + 1, 36), (ex, 35)):
            put(f, x, y, "#fff6d8")
        for x in range(3):
            for y in range(2):
                put(f, 32 + side * 13 - 2 + x, 41 + y, "#f59a63")
    for x, y in ((28, 41), (29, 41), (34, 41), (35, 41), (29, 42), (30, 42), (31, 42), (32, 42), (33, 42), (34, 42), (30, 43), (33, 43)):
        put(f, x, y, FACE)
    for x in (31, 32):
        put(f, x, 43, "#e0634f")
    s = f.copy()  # dark outline
    for y in range(G):
        for x in range(G):
            if not s.getpixel((x, y))[3] and any(
                0 <= x + a < G and 0 <= y + b < G and s.getpixel((x + a, y + b))[3] for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))
            ):
                put(f, x, y, INK)
    return f


def flat(color="#ffffff"):
    """One flat colour with the face cut out: Android uses only its shape."""
    src, m = lantern(), Image.new("RGBA", (G, G))
    for y in range(G):
        for x in range(G):
            p = src.getpixel((x, y))
            if p[3] and p not in (rgba(INK), rgba(FACE)) and y not in (25, 49):
                put(m, x, y, color)
    return m


SMALL = """
...........##...........
..........#..#..........
...........##...........
..........####..........
........########........
......############......
.....##############.....
....################....
........................
.....##############.....
....################....
....################....
....###..######..###....
....###..######..###....
....###..######..###....
....################....
....######.##.######....
....#######..#######....
.....##############.....
........................
....################....
......############......
.....##############.....
........................
""".split()


def small():
    """The status bar icon: its own 24 x 24 drawing, simpler than the logo."""
    m = Image.new("RGBA", (24, 24), (255, 255, 255, 0))
    for y, row in enumerate(SMALL):
        for x, c in enumerate(row):
            if c == "#":
                put(m, x, y, "#ffffff")
    return m


def scaled(im, px):
    """Whole art pixels when they fit, otherwise a clean reduction from a large copy."""
    if px % im.width == 0:
        return im.resize((px, px), Image.NEAREST)
    return im.resize((im.width * 16,) * 2, Image.NEAREST).resize((px, px), Image.LANCZOS)


def shaped(im, px, radius):
    big = Image.new("L", (px * 4, px * 4))
    r = radius * 4
    for y in range(px * 4):
        for x in range(px * 4):
            dx, dy = max(r - x - 0.5, x + 0.5 - (px * 4 - r), 0), max(r - y - 0.5, y + 0.5 - (px * 4 - r), 0)
            if dx * dx + dy * dy <= r * r:
                big.putpixel((x, y), 255)
    out = scaled(im, px).convert("RGBA")
    out.putalpha(big.resize((px, px), Image.LANCZOS))
    return out


def save(im, path, solid=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    (im.convert("RGB") if solid else im).save(path)


def centred(art, size=108):
    """The 64 grid inside Android's 108 dp layer. The lantern stays in the 66 dp safe circle."""
    out = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    out.paste(art, (22, 24))
    return out


def main():
    fg, bg = lantern(), dusk()
    icon = bg.copy()
    icon.alpha_composite(fg)
    grey = fg.convert("LA").convert("RGBA")

    save(scaled(icon, 1024), ROOT / "resources/icon.png", solid=True)
    # iPhone: normal, dark (iOS draws its own dark background) and tinted
    save(scaled(icon, 1024), IOS / "AppIcon-512@2x.png", solid=True)
    save(scaled(fg, 1024), IOS / "AppIcon-dark.png")
    save(scaled(grey, 1024), IOS / "AppIcon-tinted.png")
    # Android: three layers of 108 dp, then the plain pictures some screens still use
    layers = {
        "ic_launcher_background": dusk(108, 22, 24),
        "ic_launcher_foreground": centred(fg),
        "ic_launcher_monochrome": centred(flat()),
    }
    for density, k in {"ldpi": 0.75, "mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
        for name, layer in layers.items():
            save(scaled(layer, round(108 * k)), RES / f"mipmap-{density}" / f"{name}.png", solid=name.endswith("background"))
        px = round(48 * k)
        save(shaped(icon, px, px * 0.2), RES / f"mipmap-{density}/ic_launcher.png")
        save(shaped(icon, px, px / 2), RES / f"mipmap-{density}/ic_launcher_round.png")
        if density != "ldpi":
            save(scaled(small(), round(24 * k)), RES / f"drawable-{density}/ic_stat_hadithduo.png")
    # Web: at 16 px only the face stays readable
    save(scaled(icon, 180), WEB / "apple-touch-icon.png", solid=True)
    save(shaped(icon, 32, 7), WEB / "favicon-32.png")
    save(shaped(icon.crop((12, 19, 52, 59)), 16, 3), WEB / "favicon-16.png")
    save(scaled(icon, 512), ROOT / "store/play-icon-512.png", solid=True)


if __name__ == "__main__":
    main()
