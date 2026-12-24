#!/usr/bin/env python3
"""
Launch splash images from the pixel scene (public/cloud-scene.png, 344 x 192).

The scene is landscape; phones are portrait. This keeps the teacher, the lantern and the
student at full width and extends the picture with the same pixel style: the sky darkens
upward into night with a few stars, and the clouds fade downward into the app's navy.

The living splash (docs/design/splash) draws its layers over a sky picture made from this
composition (public/splash/splash-back.png, cut by docs/design/splash/source/layers.py). Its
first frame, public/splash/splash-still.png and splash-still-wide.png, is drawn by
scripts/splash-frame.ts; the launch images are made from those, so the change from the phone's
launch image to the living scene shows nothing.

Outputs (scaled by whole pixels then resampled to each size):
  src/logic/splashPortrait.generated.ts          the portrait size, the scene offset and the star list
  android/app/src/main/res/drawable*/splash.png  native launch background (same sizes as before
                                                 for landscape; phone ratio for portrait)
  ios/App/App/Assets.xcassets/Splash.imageset    Default@*.png, 2732 x 2732 (aspect fill: the portrait strip
                                                 sits in the middle on a navy square)

Run: npx tsx scripts/splash-frame.ts && python3 scripts/splash-images.py   (needs Pillow; deterministic)
"""
from __future__ import annotations

import random
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'public' / 'cloud-scene.png'
NAVY = (20, 23, 43)  # #14172b, the app background and native splash colour
STAR = (235, 228, 205)
STAR_BRIGHT = (255, 248, 220)

# Portrait composition, in source pixels (9 : 19.5, a common phone ratio).
CROP_X = 6          # keeps the teacher (x 22) to the student's mat (x 205) with margins
WIDTH = 216
HEIGHT = 468
SCENE_TOP = 172     # rows above: extended sky
FADE_ROWS = 64      # rows below the scene that fade the clouds into navy

BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))  # type: ignore[return-value]


def dithered(t: float, x: int, y: int, steps: int) -> float:
    """Quantizes t to `steps` bands with ordered dithering (pixel-art gradients)."""
    level = t * steps
    base = int(level)
    frac = level - base
    if frac > (BAYER4[y % 4][x % 4] + 0.5) / 16:
        base += 1
    return min(base, steps) / steps


STARS: list[tuple[int, int, bool]] = []  # (x, y, bright) of the stars added to the sky


def compose() -> Image.Image:
    src = Image.open(SOURCE).convert('RGB')
    scene = src.crop((CROP_X, 0, CROP_X + WIDTH, src.height))
    out = Image.new('RGB', (WIDTH, HEIGHT), NAVY)
    out.paste(scene, (0, SCENE_TOP))
    px = out.load()
    sp = scene.load()

    # Sky: each column continues the scene's top row, darkening into night. The row is
    # averaged over its neighbours first, so a star on it does not become a streak.
    top = [sp[x, 0] for x in range(WIDTH)]
    sky = []
    for x in range(WIDTH):
        near = sorted(top[max(0, x - 14): x + 15], key=sum)
        mid = near[len(near) // 4: len(near) - len(near) // 4] or near
        sky.append(tuple(round(sum(c[i] for c in mid) / len(mid)) for i in range(3)))
    # Higher up the sky is one colour (no vertical bands); it takes on each column's own
    # colour only in the last rows above the scene.
    flat = tuple(round(sum(c[i] for c in sky) / len(sky)) for i in range(3))
    blend_rows = 28
    for y in range(SCENE_TOP):
        t = 1 - y / SCENE_TOP  # 1 at the top of the screen, 0 at the scene
        u = max(0.0, (y - (SCENE_TOP - blend_rows)) / blend_rows)
        for x in range(WIDTH):
            col = mix(flat, sky[x], dithered(u, x, y, 4))
            base = col if y < SCENE_TOP - 2 else sp[x, 0]
            px[x, y] = mix(base, NAVY, dithered(t ** 1.15, x, y, 6))

    # Stars, denser and brighter higher up; deterministic.
    rng = random.Random(42)
    STARS.clear()
    for _ in range(46):
        x = rng.randrange(2, WIDTH - 2)
        y = int(rng.random() ** 1.6 * (SCENE_TOP - 12))
        bright = rng.random() < 0.25
        STARS.append((x, y, bright))
        px[x, y] = STAR_BRIGHT if bright else mix(STAR, px[x, y], 0.35)
        if bright and rng.random() < 0.5:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                px[x + dx, y + dy] = mix(STAR, px[x + dx, y + dy], 0.55)

    # Clouds: mirror the last rows of the scene and fade them into navy.
    bottom = SCENE_TOP + scene.height
    for i in range(min(FADE_ROWS, HEIGHT - bottom)):
        y = bottom + i
        # Ping-pong over the last 18 rows: clouds only, never the mat above them.
        k = i % 34
        mirror = scene.height - 1 - (k if k < 18 else 34 - k)
        t = (i + 1) / FADE_ROWS
        for x in range(WIDTH):
            px[x, y] = mix(sp[x, mirror], NAVY, dithered(t ** 0.8, x, y, 6))
    return out


def scaled_cover(img: Image.Image, width: int, height: int) -> Image.Image:
    """Whole-pixel upscale (nearest), then cover-crop to the exact size, centred."""
    factor = max(1, -(-max(width / img.width, height / img.height) // 1))
    big = img.resize((int(img.width * factor), int(img.height * factor)), Image.NEAREST)
    scale = max(width / big.width, height / big.height)
    if scale != 1:
        big = big.resize((round(big.width * scale), round(big.height * scale)), Image.NEAREST)
    left = (big.width - width) // 2
    top = (big.height - height) // 2
    return big.crop((left, top, left + width, top + height))


def write_layout() -> None:
    """Where the scene and the stars sit in the portrait picture, for the animation."""
    stars = ',\n'.join(f'  {{ x: {x}, y: {y}, bright: {str(b).lower()} }}' for x, y, b in STARS)
    (ROOT / 'src' / 'logic' / 'splashPortrait.generated.ts').write_text(
        '// Generated by scripts/splash-images.py — do not edit.\n'
        '/** Size of the portrait splash pictures (public/splash/), in art pixels. */\n'
        f'export const PORTRAIT_WIDTH = {WIDTH};\n'
        f'export const PORTRAIT_HEIGHT = {HEIGHT};\n'
        '/** Where the original scene (public/cloud-scene.png) sits inside it. */\n'
        f'export const PORTRAIT_SCENE_X = {-CROP_X};\n'
        f'export const PORTRAIT_SCENE_Y = {SCENE_TOP};\n'
        '/** Stars added to the extended sky. */\n'
        f'export const PORTRAIT_STARS: readonly {{ x: number; y: number; bright: boolean }}[] = [\n{stars},\n];\n',
        encoding='utf-8',
    )


def main() -> None:
    compose()  # places the stars of the extended sky
    write_layout()
    portrait = Image.open(ROOT / 'public' / 'splash' / 'splash-still.png').convert('RGB')
    landscape = Image.open(ROOT / 'public' / 'splash' / 'splash-still-wide.png').convert('RGB')
    assert portrait.size == (WIDTH, HEIGHT), portrait.size

    res = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
    for path in sorted(res.glob('drawable*/splash.png')):
        w, h = Image.open(path).size
        if 'land' in path.parent.name:
            img = scaled_cover(landscape, w, h)
        else:
            # Portrait (and the default): the phone ratio, so stretching to the window
            # barely distorts the pixels on today's phones.
            img = scaled_cover(portrait, w, round(w * HEIGHT / WIDTH))
        img.save(path, optimize=True)
        print(path.relative_to(ROOT), img.size)

    ios = ROOT / 'ios' / 'App' / 'App' / 'Assets.xcassets' / 'Splash.imageset'
    for path in sorted(ios.glob('Default@*.png')):  # the files Contents.json names
        square = Image.new('RGB', (2732, 2732), NAVY)
        strip = scaled_cover(portrait, round(2732 * WIDTH / HEIGHT), 2732)
        square.paste(strip, ((2732 - strip.width) // 2, 0))
        square.save(path, optimize=True)
        print(path.relative_to(ROOT), square.size)


if __name__ == '__main__':
    main()
