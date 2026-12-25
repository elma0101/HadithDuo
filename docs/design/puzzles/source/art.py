"""Pixel art for the session puzzles. 1 art px = 2 CSS px. Run: python3 art.py"""
import math, random
from PIL import Image
BAY=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]
hx=lambda s,a=255:tuple(int(s[i:i+2],16) for i in (1,3,5))+(a,)
INK='#1d1430'
def new(w,h):return Image.new('RGBA',(w,h))
def P(im,x,y,c,a=255):
    if 0<=x<im.width and 0<=y<im.height: im.putpixel((x,y),hx(c,a) if isinstance(c,str) else c)
def R(im,x,y,w,h,c,a=255):
    for j in range(h):
        for i in range(w):P(im,x+i,y+j,c,a)
def dith(x,y,t):return t>(BAY[y%4][x%4]+.5)/16
def inpoly(pts,x,y):
    c=False
    for i in range(len(pts)):
        (x1,y1),(x2,y2)=pts[i],pts[i-1]
        if (y1>y)!=(y2>y) and x<(x2-x1)*(y-y1)/(y2-y1)+x1:c=not c
    return c
def starpts(cx,cy,R_,r):return [(cx+math.cos(k*math.pi/8-math.pi/2)*(r if k%2 else R_),cy+math.sin(k*math.pi/8-math.pi/2)*(r if k%2 else R_)) for k in range(16)]

# ---------- the sky: one tall picture, night at the top, sunrise at the bottom
W,H=240,730
stops=[(0,'#11142c'),(150,'#171b3b'),(270,'#232a57'),(370,'#343b74'),(450,'#4c4a86'),(515,'#735690'),(565,'#a4658d'),(605,'#d47d78'),(640,'#f0a062'),(680,'#fbc56a'),(730,'#ffe08e')]
sky=new(W,H);rnd=random.Random(5)
N=26;ys=[i*730/ (N*2) for i in range(N*2+1)]
def col(y):
    y=max(0,min(729.9,y))
    for (a,c),(b,d) in zip(stops,stops[1:]):
        if a<=y<b:
            t=(y-a)/(b-a);p,q=hx(c),hx(d);return tuple(round(p[k]+(q[k]-p[k])*t) for k in range(3))+(255,)
SX,SY,SR=168,628,30
for y in range(H):
    for x in range(W):
        yy=y+ (W-x)*-.10 + 5*math.sin(x/38+y/60)+3*math.sin(x/17-y/33)
        d=math.hypot(x-SX,(y-SY)*1.15)
        if y>470: yy+=max(0,120-d)*.55
        k=730/52;b=yy/k;lo=math.floor(b);t=b-lo
        lv=lo+(1 if dith(x,y,(t-.25)*2) else 0)
        c=col((lv+.0)*k)
        # long soft streaks of high cloud near the dawn
        if 400<y<640:
            s=math.sin(yy/7.3+1.3*math.sin(x/46+y/19))+.55*math.sin(yy/3.1+x/29)
            if s>1.12: c=col(min(729,(lv+3)*k))
            elif s<-1.2: c=col((lv-3)*k)
        if d<SR: c=hx('#fff3c4') if d<SR-4 else hx('#ffe59a')
        sky.putpixel((x,y),c)
for i in range(190):
    y=int(rnd.random()**1.5*520);x=rnd.randrange(W);c=rnd.choice(['#6d76b8','#9aa2da','#d9dcf5','#fff0c8'])
    P(sky,x,y,c)
    if i%14==0:
        for dx,dy in((1,0),(-1,0),(0,1),(0,-1)):P(sky,x+dx,y+dy,'#6d76b8')
        P(sky,x,y,'#fff6dc')
# crescent
mx,my=47,47
for y in range(-13,14):
    for x in range(-13,14):
        if math.hypot(x,y)<12 and math.hypot(x-6,y+3)>=10.5:P(sky,mx+x,my+y,'#f7deA2'.lower() if x>-8 else '#fff1c9')
sky.convert('RGB').quantize(96,dither=0).save('sky.png')

# ---------- illuminated page frame, 9-slice, 14 art px corners, edges repeat every 8
S=36;f=new(S,S)
LAP,LAP2,GOLD,GL,GD='#28407f','#1d2f63','#dba143','#ffe2a0','#a56c24'
PAP='#f6e7c3'
def frame(name,band,band2,gold,gl,gem):
    f=new(S,S)
    R(f,0,0,S,S,INK);R(f,1,1,S-2,S-2,gold);R(f,2,2,S-4,S-4,band);R(f,7,7,S-14,S-14,gold);R(f,8,8,S-16,S-16,PAP)
    R(f,1,1,S-2,1,gl);R(f,1,1,1,S-2,gl)
    for i in range(8,S-8):
        P(f,i,8,'#d8bd88');P(f,8,i,'#d8bd88')
        if i%2:P(f,i,9,'#e9d4a4');P(f,9,i,'#e9d4a4')
    # edge ornament: a gold diamond, then a dot
    for k in range(-1,5):
        c=14+4+8*k
        for (a,b,cc) in((0,0,gem),(1,0,gold),(-1,0,gold),(0,1,gold),(0,-1,gold)):
            for u,v in((c+a,4+b),(c+a,S-5-b),(4+b,c+a),(S-5-b,c+a)):P(f,u,v,cc)
        for u,v in((c+4,4),(c+4,S-5),(4,c+4),(S-5,c+4)):P(f,u,v,gl)
    # corners: small squares with an eight-point star
    for ox,oy in((0,0),(S-13,0),(0,S-13),(S-13,S-13)):
        R(f,ox,oy,13,13,INK);R(f,ox+1,oy+1,11,11,gold);R(f,ox+2,oy+2,9,9,band2)
        pts=starpts(ox+6.5,oy+6.5,5.1,3.5)
        for y in range(13):
            for x in range(13):
                if inpoly(pts,ox+x+.5,oy+y+.5):P(f,ox+x,oy+y,gold)
        R(f,ox+5,oy+5,3,3,gl);P(f,ox+6,oy+6,gem)
    f.save(name)
frame('page.png',LAP,LAP2,GOLD,GL,'#c9543f')
frame('page-lit.png','#3a62b0','#2c4a90','#ffcb62','#fff6d2','#fff6d2')
# paper grain
g=new(64,64);rnd.seed(9)
R(g,0,0,64,64,PAP)
for _ in range(120):
    x,y=rnd.randrange(64),rnd.randrange(64);c=rnd.choice(['#efdcb1','#efdcb1','#fbf0d3'])
    for i in range(rnd.choice([1,2,3])):P(g,(x+i)%64,y,c)
g.save('paper.png')
# medallion on top of the page
def medal(name,a,b,c,d,gem):
    m=new(26,26);o=starpts(13,13,12.6,10.2);i1=starpts(13,13,11.4,9);i2=starpts(13,13,8.6,6.6);i3=starpts(13,13,5.4,3.6)
    for y in range(26):
        for x in range(26):
            q=(x+.5,y+.5)
            if inpoly(o,*q):P(m,x,y,INK)
            if inpoly(i1,*q):P(m,x,y,b if x+y<25 else a)
            if inpoly(i2,*q):P(m,x,y,c)
            if inpoly(i3,*q):P(m,x,y,a if x+y>23 else b)
    R(m,12,12,2,2,gem);m.save(name)
medal('medal.png',GOLD,GL,LAP,INK,'#c9543f')
# rosette that covers a hidden word (like the marks between verses)
def rosette(name,n,a,b,ring,mid):
    m=new(n,n);c=n/2
    o,i1,i2=starpts(c,c,c-.1,c*.8),starpts(c,c,c-1.2,c*.8-1),starpts(c,c,c*.52,c*.4)
    for y in range(n):
        for x in range(n):
            q=(x+.5,y+.5)
            if inpoly(o,*q):P(m,x,y,ring)
            if inpoly(i1,*q):P(m,x,y,b if x+y<n-2 else a)
            if inpoly(i2,*q):P(m,x,y,mid)
    m.save(name)
rosette('rosette.png',16,'#e2a640','#ffdf92','#7a4a1c',LAP)
rosette('pip-on.png',13,'#f0b34c','#ffe9b0',INK,'#fff6d8')
rosette('pip-off.png',13,'#39407c','#4c548f',INK,'#2a2f60')
rosette('seal.png',18,'#e8a83f','#ffe7a6','#6d3d14','#fff6d8')

# ---------- scroll: two rollers and paper between them
def roller(name,w,cap):
    m=new(10,28)
    for y in range(28):
        end=min(y,27-y)
        if end<5:
            xs=(3,6) if end==0 else (2,7) if end in(1,2,3) else (1,8)
            for x in range(xs[0],xs[1]+1):
                edge=x in xs or end==0 or end==4
                P(m,x,y,INK if edge else cap[0 if x<4 else 1 if x<6 else 2])
        else:
            for x in range(10):P(m,x,y,INK if x in(0,9) else w[x-1])
    m.save(name)
roller('roller.png',['#7a4630','#a9653f','#d39358','#ecbd80','#d39358','#a9653f','#7a4630','#5a3126'],['#fff0b8','#f0b850','#a86d28'])
roller('roller-lit.png',['#b87829','#dfa03f','#ffcb62','#fff3c4','#ffd987','#f0b34c','#cc8a30','#96601f'],['#ffffff','#ffe08a','#d8962f'])
roller('roller-dim.png',['#3b3768','#4d4980','#625e98','#7a77af','#625e98','#4d4980','#3b3768','#2d2a55'],['#8f8cc0','#6a67a0','#45427a'])
def sheet(name,p,l,d,d2):
    m=new(28,22);R(m,0,0,28,22,INK);R(m,0,1,28,20,p);R(m,0,1,28,1,l);R(m,0,19,28,1,d);R(m,0,20,28,1,d2)
    for y in range(2,19):
        for x in range(6):
            t=1-(x+.5)/6
            for X in(x,27-x):
                if dith(X,y,t*.95):P(m,X,y,d)
    m.save(name)
sheet('sheet.png',PAP,'#fffaea','#e3c994','#c7a46a')
sheet('sheet-lit.png','#fff3cb','#ffffff','#ffdf92','#f3bc55')
sheet('sheet-dim.png','#a7a0cc','#bcb6dc','#8c85b8','#6f6aa0')

# ---------- cartouche for the loose words
IND=[7,5,4,3,2,2,1,1,0]
def cart(name,p,l,d,d2,line):
    w,h=30,26;m=new(w,h)
    ind=lambda y:IND[min(min(y,h-3-y),8)] if min(y,h-3-y)>=0 else 99
    body=lambda x,y:0<=y<h-2 and ind(y)<=x<w-ind(y)
    for y in range(h):
        for x in range(w):
            if body(x,y):
                e=not(body(x-1,y) and body(x+1,y) and body(x,y-1) and body(x,y+1))
                P(m,x,y,INK if e else p)
            elif body(x,y-2) :P(m,x,y,INK)
            elif body(x,y-1):P(m,x,y,INK)
    ins=lambda x,y,k:all(body(x+i,y+j) for i in(-k,0,k) for j in(-k,0,k))
    for y in range(h):
        for x in range(w):
            if ins(x,y,1) and not ins(x,y,2):
                P(m,x,y,l if y<h/2 else d)
            if ins(x,y,3) and not ins(x,y,4):P(m,x,y,line)
    # thickness under the card
    for x in range(8,w-8):P(m,x,h-3,d2);P(m,x,h-2,d2);P(m,x,h-1,INK)
    for x in list(range(3,8))+list(range(w-8,w-3)):
        ys=[y for y in range(h) if body(x,y)]
        if ys:
            b=ys[-1];P(m,x,b,d2);P(m,x,b+1,d2 if x not in(3,w-4) else INK);P(m,x,b+2,INK)
    m.save(name)
cart('word.png',PAP,'#fffaea','#e3c994','#b98d50','#d9b06a')
cart('word-lit.png','#fff3cb','#ffffff','#ffdf92','#d8962f','#f0b34c')
cart('word-dim.png','#a7a0cc','#bcb6dc','#8c85b8','#5d588f','#8780b4')

# ---------- stone step: a lit tread on top, a carved face under it
def slab(name,top,topl,face,face2,line,out=INK):
    w,h=32,28;m=new(w,h);R(m,0,0,w,h,out);R(m,1,1,w-2,6,top);R(m,1,1,w-2,1,topl);R(m,1,7,w-2,1,out if out!=INK else '#6b4a3c');R(m,1,8,w-2,h-9,face);R(m,1,h-3,w-2,2,face2)
    for y in range(8,h-3):
        for x in(1,2,3,w-4,w-3,w-2):
            if dith(x,y,.45):P(m,x,y,face2)
    for x,y in((4,3),(9,4),(w-7,3),(w-11,5)):P(m,x,y,face);P(m,x+1,y,face)
    R(m,4,10,1,3,line);R(m,4,10,3,1,line);R(m,w-5,10,1,3,line);R(m,w-7,10,3,1,line)
    R(m,4,h-7,1,3,line);R(m,4,h-5,3,1,line);R(m,w-5,h-7,1,3,line);R(m,w-7,h-5,3,1,line)
    m.save(name)
slab('step.png','#f3dcab','#fff3d2','#dcb983','#b98d5c','#a97c4c')
slab('step-lit.png','#fff6d8','#ffffff','#ffdc8c','#f0b34c','#c98727')
slab('step-dim.png','#a9a2d0','#c3bde4','#8882b6','#645f96','#645f96')
m=new(32,28)
for y in range(28):
    for x in range(32):
        e=x in(0,31) or y in(0,27) or y==7
        if e:
            if (x+y)%4<2:P(m,x,y,'#a4aae6',220)
        else:P(m,x,y,'#5a63ad',95 if y<7 else 60)
m.save('step-ghost.png')
# ring and hook for the thread
def ring(name,a,b,c):
    m=new(11,11)
    for y in range(11):
        for x in range(11):
            d=math.hypot(x-5,y-5)
            if d<5.4:P(m,x,y,INK)
            if d<4.4:P(m,x,y,a if x+y<9 else b)
            if d<2.1:P(m,x,y,c)
    m.save(name)
ring('ring.png','#ffe9b0','#e2a640','#7a4a1c');ring('ring-off.png','#8f95cf','#5f66a5','#2a2f60')
# rug under the student and the lantern
rw,rh=112,24;m=new(rw,rh)
for y in range(rh-3):
    sk=round((rh-4-y)*.75)
    for x in range(sk,rw-sk):
        u=min(x-sk,rw-sk-1-x);v=min(y,rh-4-y)
        c='#8c3f46'
        if u<1 or v<1:c=INK
        elif u<3 or v<2:c='#e2b061'
        elif u<7 or v<4:c='#2f4a80' if (x//2+y)%4 else '#e2b061'
        elif u<8 or v<5:c='#e2b061'
        elif abs((x-rw/2+.5))%16+abs(y-10)*1.6<5.5:c='#d98f58' if abs((x-rw/2+.5))%16+abs(y-10)*1.6>2.6 else '#ffe2a0'
        P(m,x,y,c)
for x in range(0,rw):
    ys=[y for y in range(rh) if m.getpixel((x,y))[3]]
    if ys:
        P(m,x,ys[-1]+1,'#5b2a3a');P(m,x,ys[-1]+2,INK)
m.save('rug.png')
# lantern light: rings of dithered glow
for k,(r,a) in enumerate(((34,.5),(48,.62),(66,.75))):
    n=r*2;m=new(n,n)
    for y in range(n):
        for x in range(n):
            t=(1-math.hypot(x+.5-r,y+.5-r)/r)*a*1.5
            if t>0 and dith(x,y,t):P(m,x,y,'#ffd27a',110)
    m.save(f'glow-{k+1}.png')
