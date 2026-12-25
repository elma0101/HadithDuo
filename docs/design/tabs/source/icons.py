"""Pixel art for the tabs and the reader. 1 art px = 2 CSS px. Run: python3 art3.py"""
from PIL import Image
import math
hx=lambda s,a=255:tuple(int(s[i:i+2],16) for i in(1,3,5))+(a,)
INK='#1d1430'
def draw(rows,pal):
    w=max(map(len,rows));m=Image.new('RGBA',(w,len(rows)))
    for y,r in enumerate(rows):
        for x,k in enumerate(r):
            if k in pal:m.putpixel((x,y),hx(pal[k]))
    return m
def outline(m,c=INK):
    o=Image.new('RGBA',(m.width+2,m.height+2));o.paste(m,(1,1));s=o.copy()
    for y in range(o.height):
        for x in range(o.width):
            if not s.getpixel((x,y))[3] and any(0<=x+a<o.width and 0<=y+b<o.height and s.getpixel((x+a,y+b))[3] for a,b in((1,0),(-1,0),(0,1),(0,-1))):o.putpixel((x,y),hx(c))
    return o
# --- tab icons: lit and resting
PATH=['.........aa...','........aaaa..','.......aaaaaa.','........abba..','.........bb...','......cc......','.....cccc.....','......dd......','..cc..........','.cccc...cc....','..dd...cccc...','........dd....']
BOOK=['..............','.aaaaa..aaaaa.','aaaaaaaaaaaaaa','aabbbaccabbbaa','aaaaaaccaaaaaa','aabbbaccabbbaa','aaaaaaccaaaaaa','aabbbaccabbbaa','aaaaaaccaaaaaa','aaaaaaccaaaaaa','dddddaccaddddd','.....dddd.....']
LAMP=['......cc......','.....c..c.....','......cc......','.....cccc.....','....cccccc....','...cccccccc...','...daaaaaad...','...dabaabad...','...daaaaaad...','...dabbbbad...','...cccccccc...','....dddddd....']
lit={'a':'#ffe28a','b':'#b9742a','c':'#f0b34c','d':'#a5642a'};rest={'a':'#8f95cf','b':'#4c528f','c':'#6f76b8','d':'#4c528f'}
for n,r in(('path',PATH),('book',BOOK),('lamp',LAMP)):
    p=dict(lit)
    if n=='book':p={'a':'#fbeecb','b':'#b98d50','c':'#d8bd88','d':'#1f7f80'}
    outline(draw(r,p)).save(f'tab-{n}-on.png');outline(draw(r,rest)).save(f'tab-{n}.png')
# --- small cream icons
C={'#':'#fbeecb'}
icons={
'back':['....##....','.....##...','......##..','##########','##########','......##..','.....##...','....##....'],
'tune':['..##......','##..######','..##......','......##..','######..##','......##..','...##.....','###..#####','...##.....'],
'find':['.####....','#....#...','#....#...','#....#...','#....#...','.####....','....###..','.....###.','......##.'],
'play':['##......','####....','######..','########','########','######..','####....','##......']}
for n,r in icons.items():draw(r,C).save(f'i-{n}.png')
draw(icons['play'],{'#':INK}).save('i-play-ink.png')
draw(['####','#..#','#..#'] and ['.##.','#..#','#..#','####','####','####'] and ['..####..','.#....#.','.#....#.','########','########','###..###','###..###','########','########'],{'#':'#7a80b8'}).save('i-lock.png')
draw(['.....##','....##.','#..##..','####...','.##....'],{'#':'#7a4a1c'}).save('i-check.png')
# --- a lamp with a cool light: the protected day
src=Image.open('lamp-2.png').convert('RGBA');m=src.copy()
swap={'#ffd36b':'#eaf6ff','#f0a045':'#a9d2f2','#c9703a':'#6b94cf','#4a2415':'#2b3f73'}
sw={hx(k):hx(v) for k,v in swap.items()}
for y in range(m.height):
    for x in range(m.width):
        p=m.getpixel((x,y))
        if p in sw:m.putpixel((x,y),sw[p])
        elif 0<p[3]<255:m.putpixel((x,y),hx('#a9d2f2',p[3]))
m.save('lamp-safe.png')
# --- the small rosette between two passages of the reader
def ros(name,a,b,ring,mid,n=11):
    m=Image.new('RGBA',(n,n));c=n/2
    def st(R,r):
        return [(c+math.cos(k*math.pi/8-math.pi/2)*(r if k%2 else R),c+math.sin(k*math.pi/8-math.pi/2)*(r if k%2 else R)) for k in range(16)]
    def inn(p,x,y):
        o=False
        for i in range(len(p)):
            (x1,y1),(x2,y2)=p[i],p[i-1]
            if (y1>y)!=(y2>y) and x<(x2-x1)*(y-y1)/(y2-y1)+x1:o=not o
        return o
    A,B,C_=st(c,c*.78),st(c-1.1,c*.78-1),st(c*.45,c*.34)
    for y in range(n):
        for x in range(n):
            q=(x+.5,y+.5)
            if inn(A,*q):m.putpixel((x,y),hx(ring))
            if inn(B,*q):m.putpixel((x,y),hx(b if x+y<n-2 else a))
            if inn(C_,*q):m.putpixel((x,y),hx(mid))
    m.save(name)
ros('mark-on.png','#e2a640','#ffdf92','#7a4a1c','#28407f');ros('mark-off.png','#e6d3a2','#f0e0b6','#b98d50','#d8bd88')
# --- dark board for rows and the tab bar, 9-slice, corners cut by 3 px
def board(name,fill,line,inner):
    S=24;m=Image.new('RGBA',(S,S))
    cut=[4,2,1,1]
    inside=lambda x,y,k=0:all(0<=v<S for v in(x,y)) and (min(x,S-1-x)>=(cut[min(y,S-1-y)] if min(y,S-1-y)<4 else 0)+0)
    for y in range(S):
        for x in range(S):
            if inside(x,y):
                d=0;p=(x,y)
                while d<5 and all(inside(p[0]+a*(d+1),p[1]+b*(d+1)) for a,b in((1,0),(-1,0),(0,1),(0,-1))):d+=1
                m.putpixel((x,y),hx(INK if d==0 else line if d==1 else fill if d in(2,) else inner if d==3 else fill))
    m.save(name)
board('board.png','#1f2350','#8a6a3a','#2b3068')
# --- week lamps (16 x 14 grid) and a cream loudspeaker
outline(draw(LAMP,{'a':'#ffe28a','b':'#8a4a1c','c':'#f0b34c','d':'#a5642a'})).save('day-on.png')
outline(draw(LAMP,{'a':'#3b4080','b':'#23275a','c':'#5b61a3','d':'#444a88'})).save('day-off.png')
outline(draw(LAMP,{'a':'#eaf6ff','b':'#3f66a8','c':'#9cc4ea','d':'#5b86c0'})).save('day-safe.png')
s=Image.open('speak.png').convert('RGBA')
for y in range(s.height):
    for x in range(s.width):
        if s.getpixel((x,y))[3]:s.putpixel((x,y),hx('#fbeecb'))
s.save('i-speak.png')
