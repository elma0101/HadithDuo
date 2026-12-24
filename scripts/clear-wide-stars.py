"""Paints out the stars that public/cloud-scene.png has behind and beside the wide splash title.

The wide splash sky (public/splash/splash-back-wide.png) is the original scene without its
characters; a few painted stars sit where the title goes. Each is replaced by a patch of sky
from further along the same colour band, so the bands and the dithering continue. Running it again
changes nothing.

Run: python3 scripts/clear-wide-stars.py && npx tsx scripts/splash-frame.ts   (needs Pillow)
"""
import statistics
from pathlib import Path

from PIL import Image

FILE = Path(__file__).resolve().parent.parent / 'public' / 'splash' / 'splash-back-wide.png'
# Art pixels: the title's place on wide screens, with a margin (WIDE_LAYOUT in splashAnimation.ts).
X0, Y0, X1, Y1 = 104, 8, 242, 58


def main() -> None:
    im = Image.open(FILE).convert('RGB')
    grey = im.convert('L')

    def over(x: int, y: int) -> float:
        return grey.getpixel((x, y)) - statistics.median(
            grey.getpixel((x + i, y + j)) for i in range(-5, 6) for j in range(-5, 6))

    # Bright cores, and the pale specks high in the sky (lower down, the sunset's own bands vary as much).
    peaks = [(x, y) for y in range(Y0, Y1) for x in range(X0, X1) if over(x, y) > (28 if y < 41 else 68)]
    star = {(x, y) for px, py in peaks for x in range(px - 4, px + 5) for y in range(py - 4, py + 5)}
    out = im.copy()
    for x, y in star:
        # The colour bands climb about 1 px every 4: step back along them.
        n = next(n for n in range(3, 12) if (x - 4 * n, y + n) not in star)
        out.putpixel((x, y), im.getpixel((x - 4 * n, y + n)))
    if star:
        out.save(FILE, optimize=True)
    print(f'{len(peaks)} star pixels found, {len(star)} painted out')


if __name__ == '__main__':
    main()
