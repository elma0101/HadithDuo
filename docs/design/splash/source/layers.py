"""Cuts the launch scene into moving layers. Nothing is redrawn: every character pixel is the original."""
import math, random, os
from PIL import Image, ImageDraw
src = Image.open('cloud-scene.png').convert('RGB'); W, H = src.size; S = src.load()
port = Image.open('splash-portrait.png').convert('RGB'); PX, PY = -6, 172        # scene offset in the portrait
TITLE = (6, 74, 210, 178)                            # no stars behind the title: next to Arabic letters they read as dots
_p = port.load(); _c = port.copy().load()
for y in range(TITLE[1], TITLE[3]):
    for x in range(TITLE[0], TITLE[2]):
        ring = sorted(sum(_c[x + a, y + b]) for a in range(-5, 6) for b in range(-3, 4) if 0 <= x + a < 216)
        if sum(_c[x, y]) > ring[len(ring) // 2] + 26:
            for d in (4, -4, 8, -8, 12, -12):          # same place in the 4 x 4 dither pattern
                if 0 <= x + d < 216 and sum(_c[x + d, y]) <= ring[len(ring) // 2] + 26: _p[x, y] = _c[x + d, y]; break
os.makedirs('out', exist_ok=True)
GAPS = {(167,94),(168,94),(128,109),(131,124),(132,124),(131,125),(132,125),(133,125),(84,58),(85,58),(85,60),(85,61),(88,79)}   # breaks in the drawn outline
GAPS |= {(x, y) for x in range(58, 66) for y in range(76, 80)}
dark = lambda x, y: sum(S[x, y]) < 62 or (x, y) in GAPS
def cut(x0, y0, x1, y1, inside, right=999):
    """Pixels enclosed by the black outline: everything a flood from the left, right and top can't reach."""
    seen, todo = set(), [(x0, y) for y in range(y0, y1)] + [(x1 - 1, y) for y in range(y0, min(y1, right))] + [(x, y0) for x in range(x0, x1)]
    while todo:
        x, y = todo.pop()
        if (x, y) in seen or not (x0 <= x < x1 and y0 <= y < y1) or dark(x, y): continue
        seen.add((x, y)); todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    rest = {(x, y) for x in range(x0, x1) for y in range(y0, y1)} - seen
    part, todo = set(), [inside]
    while todo:
        p = todo.pop()
        if p in part or p not in rest: continue
        part.add(p); x, y = p; todo += [(x + a, y + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
    return part
student = cut(125, 72, 184, 130, (165, 110))          # above the hips: this part sways
head = cut(58, 48, 92, 80, (72, 60))                  # the teacher's hood and face: this part nods
head = {p for p in head if not (p[1] > 75 and p[0] < 66)}
print(len(student), len(head))
student = {p for p in student if 126 <= p[0] <= 181}
teacher = cut(46, 48, 116, 131, (75, 100), 100)
lamp = Image.new('1', (W, H)); ImageDraw.Draw(lamp).polygon([(113,118),(113,101),(116,98),(116,93),(118,92),(121,92),(121,98),(124,101),(124,118)], fill=1)
lamp = {(x, y) for x in range(110, 127) for y in range(90, 120) if lamp.getpixel((x, y))}
mat = Image.new('1', (W, H)); ImageDraw.Draw(mat).polygon([(19,123),(22,120),(50,113),(112,113),(128,113),(181,127),(184,125),(191,125),(195,129),(207,134),(207,137),(136,163),(131,163)], fill=1)
hand = Image.new('1', (W, H)); ImageDraw.Draw(hand).polygon([(97,99),(103,101),(106,102),(109,104),(110,106),(110,110),(97,110)], fill=1)
teacher |= {(x, y) for x in range(96, 112) for y in range(98, 111) if hand.getpixel((x, y))}
group = {(x, y) for y in range(H) for x in range(W) if mat.getpixel((x, y))} | teacher | lamp | student
# trim the rug to its own edge: from below (and from above on the left), drop everything outside the drawn outline
warm = lambda c: c[0] > c[2] + 14 and sum(c) < 430
for x in range(18, 209):
    col = sorted(y for (a, y) in group if a == x)
    for run, stop in ((col[::-1], lambda c: sum(c) < 62 or (x > 100 and warm(c))), (col if x <= 52 else [], lambda c: sum(c) < 62)):
        k = next((k for k, y in enumerate(run[:6]) if stop(S[x, y])), 0)
        for y in run[:k]: group.discard((x, y))
def refill(im, off, part):
    """Hides a cut-out with the picture around it, mirrored inwards (only a few pixels are ever seen)."""
    p = im.load(); base = im.copy().load(); w, h = im.size; P = {(x + off[0], y + off[1]) for x, y in part}
    for x, y in P:
        if not (0 <= x < w and 0 <= y < h): continue
        best = None
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            for d in range(1, 120):
                q = (x + dx * d, y + dy * d)
                if q not in P:
                    r = (min(w - 1, max(0, x + dx * (2 * d - 1))), min(h - 1, max(0, y + dy * (2 * d - 1))))
                    if r in P: r = (min(w - 1, max(0, q[0])), min(h - 1, max(0, q[1])))
                    if r not in P and (best is None or d < best[0]): best = (d, r)
                    break
        if best: p[x, y] = base[best[1]]
    return im
refill(port, (PX, PY), group).save('out/splash-back.png')
refill(src.copy(), (0, 0), group).save('out/splash-back-wide.png')
def layer(part, name, fill=None):
    xs = [p[0] for p in part]; ys = [p[1] for p in part]; x0, y0 = min(xs), min(ys)
    im = Image.new('RGBA', (max(xs) - x0 + 1, max(ys) - y0 + 1)); f = fill.load() if fill else S
    for x, y in part: im.putpixel((x - x0, y - y0), tuple(f[x, y][:3]) + (255,))
    im.save(f'out/{name}.png'); print(name, 'at', (x0, y0), 'size', im.size)
under = refill(refill(src.copy(), (0, 0), student), (0, 0), head)     # the mat with everyone still on it, minus the moving parts
still = group - {p for p in student | head if p not in {(x, y) for y in range(H) for x in range(W) if mat.getpixel((x, y))} | lamp}
layer(still - {p for p in head}, 'splash-mat', under); layer(student, 'splash-student'); layer(head, 'splash-teacher-head')
# ---- clouds in front, seamless sideways (432 = two screens wide)
hx = lambda s: tuple(int(s[i:i+2], 16) for i in (1, 3, 5)) + (255,)
B = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]; th = lambda x, y: (B[y % 4][x % 4] + .5) / 16
def bank(name, h, tone, seed, rows, end):
    """Billows from back to front; each puff has a lit rim, a body and a shaded foot, like the clouds of the scene."""
    r = random.Random(seed); im = Image.new('RGBA', (432, h)); P = im.load()
    for base, lo, hi, gap in rows:
        x = r.uniform(0, 10); row = []
        while x < 428: rad = r.uniform(lo, hi) * (.75 + .35 * math.sin(x / 432 * 6 * math.pi + base)); row.append((x, base + r.uniform(-4, 4) - rad * .25, rad)); x += rad * r.uniform(*gap)
        r.shuffle(row)
        for cx, cy, rad in row:
            for y in range(max(0, int(cy - rad)), h):
                for xx in range(int(cx - rad * 1.15), int(cx + rad * 1.15) + 1):
                    d = math.hypot((xx - cx) / 1.12, y - cy)
                    if d > rad and y < cy + rad * .5: continue
                    if y >= cy + rad * .5 and abs(xx - cx) > rad * .9: continue
                    X = xx % 432; j = (th(X, y) - .5); up = (cy - y) / rad; side = (xx - cx) / rad; edge = rad - d
                    if edge < 1.6 and up > .35 and side > -.55: c = tone[0]
                    elif edge < 3.2 + 2 * side and up > .1: c = tone[1]
                    elif up + side * .35 + j * .3 > .05: c = tone[2]
                    elif up + side * .2 + j * .4 > -.55: c = tone[3]
                    else: c = tone[4]
                    P[X, y] = hx(c)
    for y in range(h):
        for x in range(432):
            t = (y - end[0]) / (end[1] - end[0])
            if P[x, y][3] and t > th(x, y): P[x, y] = hx('#14172b')
    im.save(f'out/{name}.png')
bank('splash-cloud-far', 110, ('#e6c08e', '#bd8f86', '#85657f', '#5d4c70', '#463e66'), 4, ((30, 14, 24, (.8, 1.3)), (44, 9, 16, (.9, 1.5)), (60, 12, 20, (.8, 1.3))), (64, 112))
bank('splash-cloud-near', 90, ('#b795a0', '#7f6a8c', '#544a76', '#3b3661', '#2b2b50'), 12, ((32, 16, 27, (.8, 1.3)), (48, 9, 17, (.9, 1.6)), (64, 13, 22, (.8, 1.3))), (52, 88))
# ---- button, 9-slice: 8 px corners, flat middle; 2 CSS px per art pixel
def button(name, down):
    im = Image.new('RGBA', (24, 26)); cut_ = lambda x, y, w, h: min(x, w - 1 - x) + min(y, h - 1 - y) < 4 and not (min(x, w-1-x) >= 2 and min(y, h-1-y) >= 2)
    top = 3 if down else 0; hh = 26 - top; edge = 1 if down else 4
    for y in range(hh):
        for x in range(24):
            if cut_(x, y, 24, hh): continue
            rim = x in (0, 23) or y in (0, hh - 1) or any(cut_(x + a, y + b, 24, hh) for a, b in ((1,0),(-1,0),(0,1),(0,-1)) if 0 <= x + a < 24 and 0 <= y + b < hh)
            fy = hh - 1 - edge
            c = '#1a141b' if rim else '#a86c24' if y >= fy else '#fff0bd' if y == 1 else '#ffdc8a' if y == 2 else '#dc9f3f' if y == fy - 1 else '#f6c15c'
            if not rim and y == 4 and 4 <= x <= 19 or not rim and y == fy - 3 and 4 <= x <= 19 or x in (4, 19) and 4 <= y <= fy - 3 and not rim: c = '#d9973a' if (x, y) not in ((4,4),(19,4),(4,fy-3),(19,fy-3)) else '#f6c15c'
            im.putpixel((x, y + top), hx(c))
    im.save(f'out/{name}.png')
button('button-gold', False); button('button-gold-down', True)
