#!/usr/bin/env python3
"""Android notification small icon (Phase 4 §4), generated from resources/icon.png.

Android draws the status-bar icon from its alpha channel only, so this keeps the gold
word «حديث» as white on transparent (alpha = how gold each pixel is) and drops the dark
background and the thin ring, which would be unreadable at 24 dp.

    python3 scripts/notification-icon.py      # needs Pillow; output is committed
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "resources" / "icon.png"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
NAME = "ic_stat_hadithduo.png"
SIZES = {"mdpi": 24, "hdpi": 36, "xhdpi": 48, "xxhdpi": 72, "xxxhdpi": 96}
# The word, inside the ring (source pixels).
WORD_BOX = (190, 350, 835, 650)
# Only pixels inside the ring count (its inner edge is about 346 px from the centre).
CENTRE, INSIDE_RING = 512, 336
BACKGROUND = (0x14, 0x17, 0x2B)
GOLD = (0xF2, 0xB8, 0x57)


def goldness(rgb: tuple[int, int, int]) -> int:
    """0 for the navy background, 255 for full gold (projection onto background→gold)."""
    num = sum((c - b) * (g - b) for c, b, g in zip(rgb, BACKGROUND, GOLD))
    den = sum((g - b) ** 2 for b, g in zip(BACKGROUND, GOLD))
    return max(0, min(255, round(255 * num / den)))


def main() -> None:
    src = Image.open(SOURCE).convert("RGB").crop(WORD_BOX)
    pixels = src.get_flattened_data() if hasattr(src, "get_flattened_data") else src.getdata()
    x0, y0 = WORD_BOX[:2]
    alpha = Image.new("L", src.size)
    alpha.putdata(
        [
            goldness(p) if (x0 + i % src.width - CENTRE) ** 2 + (y0 + i // src.width - CENTRE) ** 2 < INSIDE_RING**2 else 0
            for i, p in enumerate(pixels)
        ]
    )
    word = Image.new("RGBA", src.size, (255, 255, 255, 0))
    word.putalpha(alpha)
    # Square canvas with a small margin, word centred.
    side = round(max(src.size) * 1.08)
    canvas = Image.new("RGBA", (side, side), (255, 255, 255, 0))
    canvas.paste(word, ((side - src.width) // 2, (side - src.height) // 2), word)
    for density, px in SIZES.items():
        out = RES / f"drawable-{density}" / NAME
        out.parent.mkdir(parents=True, exist_ok=True)
        canvas.resize((px, px), Image.LANCZOS).save(out, optimize=True)
        print(out.relative_to(ROOT))


if __name__ == "__main__":
    main()
