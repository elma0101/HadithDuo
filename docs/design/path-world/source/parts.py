"""Pixel stars, road stones and the night edge. 1 art px = 2 CSS px."""
import math, os
from PIL import Image
hx = lambda s: tuple(int(s[i:i+2], 16) for i in (1, 3, 5)) + (255,)
INK = '#14122a'; BAY = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]
def poly(R, r, cx, cy):
    pts = [(cx + math.cos(k * math.pi / 8 - math.pi / 2) * (r if k % 2 else R), cy + math.sin(k * math.pi / 8 - math.pi / 2) * (r if k % 2 else R)) for k in range(16)]
    def inside(x, y):
        c = False
        for i in range(16):
            (x1, y1), (x2, y2) = pts[i], pts[i - 1]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
        return c
    return inside
W, HH, CX, CY = 44, 46, 21.5, 20.5
shape = [[poly(18.6, 14.8, CX, CY)(x, y) for x in range(W)] for y in range(HH)]
S = lambda x, y: 0 <= x < W and 0 <= y < HH and shape[y][x]
near = ((1,0),(-1,0),(0,1),(0,-1))
def star(face, light, shade, edge, dots=None):
    f, b = Image.new('RGBA', (W, HH)), Image.new('RGBA', (W, HH))
    body = lambda x, y: any(S(x, y - d) for d in range(5))
    for y in range(HH):
        for x in range(W):
            if body(x, y): b.putpixel((x, y), hx(edge))
            elif any(body(x + i, y + j) for i, j in near): b.putpixel((x, y), hx(INK))
            if S(x, y):
                rim = not all(S(x + i, y + j) for i, j in near)
                c = face
                if rim: c = light if (x - CX) - (y - CY) > 4 else shade if (x - CX) - (y - CY) < -10 else face
                elif dots and not all(S(x + 2 * i, y + 2 * j) for i, j in near) and (x + y) % 4 < 2: c = dots
                f.putpixel((x, y), hx(c))
    return f, b
SET = {'learned': ('#f6c15c', '#ffe6a3', '#dc9f3f', '#a86c24'), 'current': ('#ffdf8f', '#fff6d2', '#f2bf5f', '#c08a3a'),
       'mastered': ('#ffe9a8', '#fffbe6', '#f3cd74', '#b87d2c'), 'locked': ('#434a86', '#6168a8', '#383e74', '#262b57'),
       'coming-soon': ('#2f3566', '#3f467c', '#282d58', '#1f2347', '#6168a8')}
CROWN = ['1000010000100','1100111001100','1110111011100','1111111111100','1111111111100','0111111111000','0000000000000','1111111111100']
os.makedirs('out', exist_ok=True)
for n, c in SET.items():
    f, b = star(*c)
    if n == 'mastered':
        for j, row in enumerate(CROWN):
            for i, v in enumerate(row):
                if v == '1': f.putpixel((16 + i, 7 + j), hx('#8a5418'))
    f.save(f'out/star-{n}-face.png'); b.save(f'out/star-{n}-base.png')
halo = Image.new('RGBA', (54, 54)); a, z = poly(24.5, 20.5, 26.5, 26.5), poly(22.4, 18.5, 26.5, 26.5)
for y in range(54):
    for x in range(54):
        if a(x, y) and not z(x, y): halo.putpixel((x, y), hx('#ffdf8f'))
halo.save('out/star-halo.png')
ST = ['..oooooo..','.ollllllo.','ollmmmmmdo','ommmmmmmdo','odmmmmmddo','.oddddddo.','..oooooo..']
for n, m in (('lit', dict(o=INK, l='#fff0bd', m='#f6c15c', d='#b87d2c')), ('dark', dict(o=INK, l='#7d84b8', m='#565c94', d='#3b4175'))):
    s = Image.new('RGBA', (10, 7))
    for y, r in enumerate(ST):
        for x, k in enumerate(r):
            if k != '.': s.putpixel((x, y), hx(m[k]))
    s.save(f'out/stone-{n}.png')
e = Image.new('RGBA', (4, 16))
for y in range(16):
    for x in range(4):
        if (y + .5) / 16 > (BAY[y % 4][x] + .5) / 16: e.putpixel((x, y), (15, 18, 42, 255))
e.save('out/night-edge.png')
