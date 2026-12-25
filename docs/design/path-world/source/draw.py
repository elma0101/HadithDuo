"""Pixel journey behind the path. 1 art px = 2 CSS px; 240 px wide and seamless sideways."""
import math, random, json
from PIL import Image
W, TOP = 240, 70                       # TOP: art rows above road y=0
L = json.loads(open('layout.json').read())
ay = lambda css: int(round(css / 2)) + TOP
B = [0] + [ay(v['y']) for v in L['volumes'][1:]] + [ay(L['height']) + 60]
H = B[-1]
hx = lambda s: tuple(int(s[i:i+2], 16) for i in (1, 3, 5))
im = Image.new('RGB', (W, H)); P = im.load()
BAY = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]
th = lambda x, y: (BAY[y % 4][x % 4] + .5) / 16
def put(x, y, c):
    if 0 <= y < H: P[int(x) % W, int(y)] = hx(c) if isinstance(c, str) else c
def ramp(stops, t, x, y):              # dithered steps between flat colours, never a smooth gradient
    t = max(0, min(.9999, t)) * (len(stops) - 1); i = int(t)
    f = t - i; f = max(0, min(1, (f - .25) * 2))
    return stops[i + 1] if f > th(x, y) else stops[i]
def rect(x, y, w, h, c):
    for j in range(h):
        for i in range(w): put(x + i, y + j, c)
def wrapd(a, b): d = abs(a - b) % W; return min(d, W - d)

SKY = ['#2f3763', '#272d57', '#20264c', '#1c2145', '#1c2145', '#20254c', '#292d58']
for y in range(H):
    for x in range(W): put(x, y, ramp(SKY, y / (B[1] + 40), x, y))

stars = [(120 + (s['x'] - 50) / 100 * 195, ay(s['y'])) for s in L['stars']]
free = lambda i: -1 if stars[i][0] > 121 else 1          # side with no star
def spot(i, off=66, dy=0): return int(120 + free(i) * off), stars[i][1] + dy

# ---------- volume 1: night above the clouds
R = random.Random(7)
for _ in range(150):
    x, y = R.randrange(W), R.randrange(8, B[1] - 60)
    c = R.choice(['#4a5288', '#5d659c', '#5d659c', '#8f95c4']); put(x, y, c)
for _ in range(15):
    x, y = R.randrange(W), R.randrange(20, B[1] - 90); put(x, y, '#fbe9b0')
    for a, b in ((1,0),(-1,0),(0,1),(0,-1)): put(x+a, y+b, '#7b7a9c')
mx, my = 44, stars[1][1] - 34
for y in range(-15, 16):
    for x in range(-15, 16):
        d = math.hypot(x, y); e = math.hypot(x - 6, y + 3)
        if d <= 11.5 and e > 9.5: put(mx + x, my + y, '#fbe6b4' if x < -5 or y > 5 else '#e6c98d')
        elif d <= 15 and e > 9.5 and th(mx+x, my+y) > .72: put(mx + x, my + y, '#3a4070')
def cloud(cx, cy, w, tone, seed):
    r = random.Random(seed); a, b, c = tone; puffs = []; n = max(4, w // 11)
    for k in range(n):
        t = (k + .5) / n; puffs.append((cx + (t - .5) * w, cy - math.sin(t * math.pi) * w * .1, (.55 + .6 * math.sin(t * math.pi)) * w / n * 1.05 + r.uniform(0, 2.5)))
    lo = cy + 3
    for y in range(int(cy - w * .4), lo + 1):
        for x in range(int(cx - w * .75), int(cx + w * .75)):
            best = None
            for px, py, pr in puffs:
                d = math.hypot(x - px, (y - py) * 1.15)
                if d <= pr: best = max(best or -9, ((x - px) * .45 - (y - py)) / pr)
            if best is not None: put(x, y, a if best > .62 else b if best > -.05 + (th(x, y) - .5) * .3 else c)
    for x in range(int(cx - w * .42), int(cx + w * .42)):
        if r.random() < .6: put(x, lo + 1, c)
N1 = ('#565c94', '#3d4477', '#2f3563'); N2 = ('#6f6592', '#4b4877', '#373a68')
for i, w in ((0, 46), (2, 66), (3, 54), (4, 72), (5, 50), (6, 78), (7, 60), (8, 70)):
    x, y = spot(i, 78, 24); cloud(x, y, w, N1 if i < 5 else N2, i)
    if i % 2: cloud(120 - free(i) * 104, y + 26, 30, N1, i + 40)

# ---------- stacked landscape layers, painted from the top down
def peaks(y0, n, hmin, hmax, tone, seed, snow=None, wmul=1.25):
    lit, dark, haze = tone; r = random.Random(seed); ps = []
    for k in range(n): ps.append(((k + r.uniform(.2, .8)) * W / n, r.uniform(hmin, hmax)))
    ps.sort(key=lambda p: p[1]); wob = [r.uniform(-1.6, 1.6) for _ in range(400)]
    for px, h in ps:
        for d in range(int(h) + 60):
            half = d * wmul * .62 + wob[d] ; ridge = px + math.sin(d * .33 + px) * 2.2 + wob[d // 3]
            for x in range(int(px - half), int(px + half) + 1):
                right = x > ridge; y = int(y0 - h + d); c = lit if right else dark
                t = d / (h + 34)
                if t > .55 and (t - .55) * 1.9 > th(x, y): c = haze
                if snow and d < h * .4 + 3 * math.sin(x * .9) + 2 * math.sin(x * 2.3): c = snow[0] if right else snow[1]
                put(x, y, c)
    for y in range(int(y0) - 4, min(H, int(y0) + 260)):
        for x in range(W):
            if y > y0 + 2 * math.sin(x * 2 * math.pi / W * 3): put(x, y, haze)
def crest(y0, amp, seed, waves=(1, 2, 3)):
    r = random.Random(seed); ph = [(w, r.uniform(0, 6.28), amp * r.uniform(.6, 1) / (k + 1)) for k, w in enumerate(waves)]
    return [y0 + sum(a * math.sin(x * 2 * math.pi / W * w + p) for w, p, a in ph) for x in range(W)]
def hill(c, depth, stops, edge=None, ripple=None):
    for x in range(W):
        slope = c[(x + 2) % W] - c[x - 2]
        for y in range(int(c[x]), min(H, int(c[x]) + depth + 160)):
            d = y - int(c[x]); col = ramp(stops, d / depth, x, y)
            if edge and d < (3 if slope > .5 else 2 if slope > -.6 else 1): col = edge if d == 0 or slope > .2 else col
            if ripple and 8 < d < depth * .9 and (y + int(3 * math.sin(x * .11 + y * .05))) % 13 == 0 and (x + y * 3) % 29 < 13: col = ripple
            put(x, y, col)
def pine(x, y, s=1, tone=('#2f6066', '#214550', '#1a3442')):
    h = 11 + s * 5
    for d in range(h):
        half = ((d % 5) * .7 + d * .24) * (1 if s < 2 else 1.1)
        for i in range(-int(half), int(half) + 1): put(x + i, y - h + d, tone[0] if i > half * .3 else tone[1] if i > -half * .5 else tone[2])
    rect(x, y, 1, 2, '#3a2a38')
def rock(x, y, w, a, b):
    for d in range(w // 2):
        for i in range(-(w // 4 + d // 2), w // 4 + d // 2 + 2): put(x + i, y - w // 2 + d, a if i > 0 else b)

# volume 2: mountains before dawn
b = B[1]
cloud(20, b - 34, 120, N2, 91); cloud(150, b - 30, 150, N2, 92); cloud(236, b - 24, 90, N2, 93)
MT = [('#5a5f94', '#3f4577', '#3a3f70'), ('#4d5387', '#363c6b', '#343a68'), ('#474a7d', '#323661', '#343862'), ('#4c4a78', '#363660', '#3a3963'), ('#544c78', '#3c3860', '#403c66')]
SN = ('#d9d4e6', '#9a9cc6')
peaks(b + 72, 5, 46, 84, MT[0], 3, SN)
ys = [b + 156, b + 286, b + 418, b + 550, b + 668]
for k, y in enumerate(ys):
    peaks(y, 5 if k % 2 else 4, 28, 62 - k * 4, MT[min(4, k + 1)], 20 + k, SN if k < 2 else None, 1.5)
    r = random.Random(60 + k)
    for _ in range(9 + k * 3):
        x = r.randrange(W); yy = y + r.randrange(4, 34)
        if all(math.hypot(x - sx, (yy - 8 - sy)) > 33 for sx, sy in stars): pine(x, yy, r.choice([0, 1, 1, 2]))
    for _ in range(5): rock(r.randrange(W), y + r.randrange(24, 60), r.choice([6, 8, 10]), '#5c5f8d', '#3a3e6c')
# waterfall into a small lake
wx, wy = spot(14, 74, -30)
for d in range(48):
    for i in range(-3, 4): put(wx + i, wy + d, '#cfe0f0' if (i * 3 + d * 2) % 7 < 2 else '#7fa3c8' if i > -2 else '#56719e')
for d in range(-9, 10):
    half = int(30 * math.sqrt(1 - (d / 10) ** 2))
    for i in range(-half, half + 1): put(wx + i, wy + 52 + d, '#a8c6de' if (i + d * 5) % 23 < 5 and d % 3 == 0 else '#5b79a6' if d < -5 else '#46628f')
for k in (-34, -29, 31, 36): pine(wx + k, wy + 56 + abs(k) % 5, 1)
# hut with a lit window
def hut(x, y, wall=('#a9805f', '#7d5a4c'), roof=('#6b4452', '#4c3044')):
    for d in range(9):
        for i in range(-3 - d, 4 + d): put(x + i, y - 20 + d, roof[0] if i > 0 else roof[1])
    rect(x - 9, y - 11, 19, 12, wall[1]); rect(x + 1, y - 11, 9, 12, wall[0]); rect(x + 3, y - 8, 4, 4, '#ffd97a'); rect(x + 5, y - 8, 1, 4, '#c98f45'); rect(x - 6, y - 7, 5, 8, '#4a2f38')
    for i, j in ((2,-9),(8,-9),(2,-4),(8,-4),(9,-6)): put(x + i, y + j, '#e2a65a')
x, y = spot(17, 66, 22); hut(x, y); pine(x - 17, y + 2, 2); pine(x + 18, y + 3, 1)

# volume 3: dunes at first light
b = B[2]
D = [(['#74597a', '#64506f', '#58486a'], '#a27d8c'), (['#7d5d74', '#6b506b', '#5c4866'], '#b98a88'), (['#86616f', '#735468', '#624b64'], '#c99884'), (['#8c6469', '#785663', '#664d61'], '#d3a27f')]
step = 82
for k in range(10):
    s, e = D[min(3, k * 4 // 10)]; hill(crest(b - 22 + k * step, 13, 200 + k, (1, 2) if k % 2 else (1, 3)), step + 10, s, e, '#8d6a7c' if k < 4 else '#a07673')
def palm(x, y, h=22, lean=1):
    for d in range(h): put(x + int(lean * (d / h) ** 2 * 5), y - d, '#5f4048' if d % 4 else '#7f5850'); put(x + 1 + int(lean * (d / h) ** 2 * 5), y - d, '#8f6654')
    tx, ty = x + lean * 5, y - h
    for a, ln in ((-2.7, 11), (-2.1, 10), (-1.2, 10), (-.5, 11), (.15, 11), (3.0, 11)):
        for t in range(ln):
            px, py = tx + math.cos(a) * t, ty + math.sin(a) * t * .8 + (t / ln) ** 2 * 8; c = '#5b8a72' if math.cos(a) > 0 else '#3d6660'
            put(px, py, c); put(px, py + 1, '#3d6660' if math.cos(a) > 0 else '#2b4c50')
            if t > 3 and t % 2: put(px, py + 2, '#2b4c50')
    put(tx, ty + 2, '#d08c4a'); put(tx + 1, ty + 3, '#d08c4a')
def tent(x, y):
    for d in range(18):
        for i in range(-3 - int(d * 1.05), 4 + int(d * 1.05)):
            c = '#d8b183' if i > d * .25 else '#a67c67'
            if abs(i - d * .25) < 1: c = '#7d5850'
            if (i + 40) % 9 < 2 and i > d * .25: c = '#b5615a'
            put(x + i, y - 18 + d, c)
    for d in range(10):
        for i in range(-d // 3, d // 3 + 1): put(x + 2 + i, y - 10 + d, '#ffd97a' if d > 4 else '#8a5038')
def bush(x, y, a='#5b8a72', c='#33595a'):
    for i, j in ((0,-3),(-2,-2),(2,-2),(-3,-1),(-1,-1),(1,-1),(3,-1),(0,-1)): put(x + i, y + j, a if i > 0 else c)
for i, kind in ((21, 'palms'), (23, 'tent'), (25, 'oasis'), (27, 'palms'), (28, 'tent')):
    x, y = spot(i, 72, 34)
    if kind == 'oasis':
        for d in range(-7, 8):
            half = int(27 * math.sqrt(1 - (d / 8) ** 2))
            for q in range(-half, half + 1): put(x + q, y + d, '#b9cfd6' if (q + d * 7) % 19 < 4 and d % 3 == 0 else '#5f86a0' if d > -4 else '#466a88')
        palm(x - 20, y - 2, 25, -1); palm(x + 17, y - 4, 21, 1); palm(x - 9, y - 7, 18, 1)
        for q in (-28, -14, 12, 27): bush(x + q, y + 7)
    elif kind == 'tent': tent(x, y); palm(x + 24, y + 2, 20, 1) if x < 120 else palm(x - 24, y + 2, 20, -1)
    else: palm(x, y, 26, 1); palm(x - 11, y + 5, 18, -1); bush(x + 7, y + 2); bush(x - 18, y + 7)

# volume 4: gardens and a village at dawn
b = B[3]
G = [(['#6f7a68', '#5b6c64', '#4d6062'], '#b5a878'), (['#75826a', '#5f7164', '#506462'], '#cdb87c'), (['#7d8a6a', '#667864', '#556862'], '#dcc380')]
step = 84
for k in range(13):
    s, e = G[min(2, k // 4)]; hill(crest(b - 18 + k * step, 10, 300 + k, (1, 2) if k % 2 else (1, 3)), step + 8, s, e)
r = random.Random(5)
for _ in range(400):
    x, y = r.randrange(W), r.randrange(b + 20, H - 2); c = r.choice(['#8f9c72', '#8f9c72', '#4a5e5e', '#e6c98d', '#c98a86']); put(x, y, c); put(x + 1, y, c) if c[1] != 'e' else None
def tree(x, y, s=1):
    rad = 7 + s * 2; rect(x - 1, y - 5, 2, 6, '#5a3d42'); rect(x, y - 5, 1, 6, '#7f5850')
    for j in range(-rad, rad + 1):
        for i in range(-rad - 1, rad + 2):
            if (i / (rad + 1)) ** 2 + (j / rad) ** 2 <= 1 + .12 * math.sin(i * 2.1 + j * 1.7):
                l = i * .7 - j; put(x + i, y - 5 - rad + j, '#7fae78' if l > rad * .55 else '#4f8570' if l > -rad * .45 + (th(x+i, y+j) - .5) * 3 else '#34625f')
    if s: 
        for i, j in ((-4,-12),(2,-9),(5,-15),(-1,-17),(-6,-8)): put(x + i, y + j, '#f0b45c'); put(x + i, y + j + 1, '#c97a3f')
def house(x, y, w=22, h=17, door=True):
    rect(x - w // 2, y - h, w, h, '#a98468'); rect(x + 1, y - h, w // 2 - 1, h, '#d9b68a'); rect(x - w // 2 - 1, y - h - 2, w + 2, 2, '#ecd0a0'); rect(x - w // 2 - 1, y - h, w + 2, 1, '#86654f' )
    for q in range(0, w, 5): rect(x - w // 2 + q, y - h - 4, 2, 2, '#ecd0a0')
    for q in (-w // 2 + 3, w // 2 - 6): rect(x + q, y - h + 5, 3, 5, '#ffd97a'); put(x + q + 1, y - h + 4, '#ffd97a'); rect(x + q, y - h + 10, 3, 1, '#86654f')
    if door: rect(x - 2, y - 8, 4, 8, '#5f4048'); rect(x - 1, y - 9, 2, 1, '#5f4048')
def mosque(x, y):
    rect(x - 22, y - 20, 44, 20, '#b08c70'); rect(x + 2, y - 20, 20, 20, '#e0be92'); rect(x - 23, y - 22, 46, 2, '#f3dcae')
    for d in range(13):
        half = int(13 * math.sqrt(1 - ((12 - d) / 13) ** 2)) if d else 1
        for i in range(-half, half + 1): put(x + i, y - 35 + d, '#7fb0a4' if i > half * .3 else '#4f8683' if i > -half * .55 else '#386a6e')
    rect(x, y - 39, 1, 4, '#fbe08a'); put(x + 1, y - 40, '#fbe08a'); put(x - 1, y - 40, '#fbe08a')
    mxx = x + 29; rect(mxx - 4, y - 46, 8, 46, '#b08c70'); rect(mxx, y - 46, 4, 46, '#e0be92'); rect(mxx - 5, y - 47, 10, 2, '#f3dcae'); rect(mxx - 2, y - 55, 5, 8, '#c9a57c'); rect(mxx - 3, y - 56, 7, 1, '#f3dcae'); rect(mxx, y - 60, 1, 4, '#fbe08a'); rect(mxx - 1, y - 40, 2, 5, '#6b4452'); rect(mxx - 1, y - 26, 2, 5, '#6b4452')
    for q in (-14, 0, 14):
        rect(x + q - 3, y - 11, 6, 11, '#6b4452' if q else '#5f4048'); rect(x + q - 2, y - 13, 4, 2, '#6b4452'); rect(x + q - 2, y - 9, 4, 9, '#ffd97a' if q else '#e2a65a')
def lamp(x, y): rect(x, y - 14, 1, 14, '#5a3d42'); rect(x - 2, y - 19, 5, 5, '#c98f45'); rect(x - 1, y - 18, 3, 3, '#fff0b0'); rect(x - 1, y - 20, 3, 1, '#8f5d34')
for i, kind in ((30, 'gate'), (31, 'trees'), (32, 'houses'), (34, 'garden'), (35, 'houses'), (36, 'trees'), (37, 'houses'), (38, 'garden'), (41, 'mosque')):
    x, y = spot(i, 68, 32)
    if kind == 'trees': tree(x - 9, y, 1); tree(x + 12, y + 5, 0); bush(x + 24, y + 6, '#7fae78', '#34625f')
    if kind == 'houses': house(x - 11, y - 3, 20, 20); house(x + 11, y + 4, 24, 16); palm(x + (30 if x < 120 else -30), y + 6, 22, 1 if x < 120 else -1)
    if kind == 'garden':
        for d in range(-6, 7):
            half = int(20 * math.sqrt(1 - (d / 7) ** 2))
            for q in range(-half, half + 1): put(x + q, y + d, '#d5e2dc' if (q + d * 7) % 17 < 4 and d % 3 == 0 else '#6f9fae' if d > -3 else '#4e7d92')
        tree(x - 25, y + 4, 0); tree(x + 24, y + 2, 1); lamp(x, y - 8)
        for q in (-17, -8, 9, 17): put(x + q, y + 9, '#f0a59a'); put(x + q + 1, y + 9, '#f0a59a'); put(x + q, y + 10, '#4f8570')
    if kind == 'mosque': mosque(x + 2, y + 6); tree(x - 28, y + 10, 0); lamp(x - 14, y + 14)
    if kind == 'gate': lamp(x - 14, y); lamp(x + 14, y); bush(x, y + 1, '#7fae78', '#34625f'); tree(x + 28 * (1 if x > 120 else -1), y + 2, 0)

names = ['volume-1-night', 'volume-2-mountains', 'volume-3-dunes', 'volume-4-village']
import os
os.makedirs('out', exist_ok=True)
for k, n in enumerate(names):
    q = im.crop((0, B[k], W, B[k + 1])); q.quantize(64, dither=0).save(f'out/{n}.png'); print(n, q.size, os.path.getsize(f'out/{n}.png'), len(q.getcolors(9999)))
im.save('all.png')
