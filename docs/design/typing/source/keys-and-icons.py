"""Pixel art for the letter keys, the first launch and the typing challenge. 1 art px = 2 CSS px. Run: python3 art4.py"""
from PIL import Image
hx=lambda s,a=255:tuple(int(s[i:i+2],16) for i in(1,3,5))+(a,)
INK='#1d1430';C={'#':'#fbeecb','g':'#f6c15c','d':'#b9742a','v':'#8f95cf'}
def draw(rows,pal=C):
    w=max(map(len,rows));m=Image.new('RGBA',(w,len(rows)))
    for y,r in enumerate(rows):
        for x,k in enumerate(r):
            if k in pal:m.putpixel((x,y),hx(pal[k]))
    return m
# keys: 9-slice, 3 at the sides and top, 5 at the bottom
def key(name,face,light,shade,lip,down=False):
    W,H=12,14;m=Image.new('RGBA',(W,H));top=2 if down else 0;lipn=1 if down else 3
    for y in range(top,H):
        for x in range(W):
            edge=min(x,W-1-x,y-top,H-1-y)
            if min(x,W-1-x)+min(y-top,H-1-y)<1:continue
            c=INK if edge==0 else lip if y>=H-1-lipn else light if y==top+1 else shade if y==H-2-lipn else face
            if min(x,W-1-x)==1 and min(y-top,H-1-y)==1:c=INK if y>H/2 else light
            m.putpixel((x,y),hx(c))
    m.save(name+'.png')
key('key','#f6e7c3','#fffae8','#e3c994','#b98d50');key('key-down','#ffe2a0','#fff3cb','#f0c66d','#b9742a',True)
key('key-shade','#a7a0cc','#bdb7dc','#8f87ba','#6a5f9e');key('key-lit','#fff3cb','#fffdf2','#ffe2a0','#dba143')
key('key-night','#343a7c','#57508a','#2b3068','#14172f');key('key-night-down','#474d92','#6a5f9e','#343a7c','#14172f',True)
I={
'i-erase':['....#######','...#.....##','..#..#.#..#','.#....#...#','..#..#.#..#','...#.....##','....#######'],
'i-phone':['###########','#.........#','#.#.#.#.#.#','#.........#','#.#.#.#.#.#','#.........#','#..#####..#','#.........#','###########'],
'i-sunrise':['.....g.....','.g...g...g.','..g.....g..','....ggg....','...ggggg...','g.ggggggg.g','..ggggggg..','###########','...........','..#######..'],
'i-sun':['.....g.....','.g...g...g.','..g.....g..','....ggg....','...ggggg...','gg.ggggg.gg','...ggggg...','....ggg....','..g.....g..','.g...g...g.','.....g.....'],
'i-moon':['...ggg.....','..ggg......','.ggg.....#.','.ggg....###','ggg......#.','ggg........','gggg.......','.gggg...g..','.ggggggggg.','..ggggggg..','....ggg....'],
'i-clock':['...#####...','..#.....#..','.#...g...#.','#....g....#','#....g....#','#....ggg..#','#.........#','#.........#','.#.......#.','..#.....#..','...#####...'],
'i-bell-off':['.....#.....','...#####...','..#.....#..','..#.....#..','..#.....#..','.#.......#.','.#.......#.','###########','...........','....###....'],
'i-again':['...####..#.','..#....#.#.','.#......##.','.#.....###.','.#.........','.#.........','.#......#..','..#....#...','...####....'],
}
for n,r in I.items():draw(r).save(n+'.png')
