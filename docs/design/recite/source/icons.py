"""Extra pixel art for the recitation and result screens. 1 art px = 2 CSS px."""
import math,sys
sys.argv=['x'];import importlib.util
from PIL import Image
BAY=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]]
hx=lambda s,a=255:tuple(int(s[i:i+2],16) for i in(1,3,5))+(a,)
INK='#1d1430'
def P(m,x,y,c,a=255):
    if 0<=x<m.width and 0<=y<m.height:m.putpixel((x,y),hx(c,a))
dith=lambda x,y,t:t>(BAY[y%4][x%4]+.5)/16
def outline(m):
    s=m.copy()
    for y in range(m.height):
        for x in range(m.width):
            if s.getpixel((x,y))[3]<255 and any(0<=x+a<m.width and 0<=y+b<m.height and s.getpixel((x+a,y+b))[3]==255 for a,b in((1,0),(-1,0),(0,1),(0,-1))):P(m,x,y,INK)
BR=['#5d3420','#8a5230','#b9783a','#e2a648','#ffd987'];DB=['#2d2a55','#3b3768','#4d4980','#625e98','#7a77af']
GL=[['#4a4a86','#3b3b73','#30305f'],['#c9743a','#8e4a38','#5c3440'],['#ffd36b','#f0a045','#c9703a'],['#fffbe0','#ffe28a','#ffbe4d']]
def lamp(k,dim=False):
    W,H=30,34;m=Image.new('RGBA',(W,H));c=15;br=DB if dim else BR;gl=['#55528c','#454278','#383566'] if dim else GL[k]
    if k==3 and not dim:                                       # rays
        for i in range(12):
            a=i*math.pi/6
            for r in(13.2,14.2):P(m,int(c+math.cos(a)*r),int(19+math.sin(a)*r),'#ffe9a8')
    if k>=1 and not dim:
        R=[0,9,12,13.5][k]
        for y in range(H):
            for x in range(W):
                t=(1-math.hypot(x+.5-c,y+.5-19)/R)*1.3
                if t>0 and dith(x,y,t):P(m,x,y,'#ffd27a',90)
    row=lambda y,h,l=0:[P(m,x,y,br[max(0,min(4,int((x-c+h)/(2*h)*3.2+l+(.5 if dith(x,y,.5) else 0))))]) for x in range(c-h,c+h)]
    for x,y in((14,5),(15,5),(13,6),(16,6),(13,7),(16,7),(14,8),(15,8)):P(m,x,y,br[3])
    for y,h in((9,1),(10,3),(11,4),(12,6),(13,7)):row(y,h,.4)
    row(14,8,1.2);row(15,8,-.3)
    for y in range(16,26):
        for x in range(c-7,c+7):
            d=math.hypot((x+.5-c)/7.5,(y+.5-21)/6)
            P(m,x,y,gl[0] if d<.55 or(d<.75 and dith(x,y,.5)) else gl[1] if d<1.05 else gl[2])
        P(m,c-7,y,br[1]);P(m,c+6,y,br[2])
    row(26,8,1);row(27,8,-.3);row(28,5);row(29,6)
    e='#2d2a55' if dim or k==0 else '#4a2415'                  # small sleepy or open eyes
    for s in(-3,2):
        if k<=0 or dim:P(m,c+s,21,e);P(m,c+s+1,21,e) if s<0 else P(m,c+s-0+1,21,e)
        else:P(m,c+s,20,e);P(m,c+s,21,e)
    if k>=2 and not dim:P(m,c-1,23,e);P(m,c,23,e)
    outline(m);return m
for k in range(4):lamp(k).save(f'lamp-{k}.png')
lamp(3,True).save('lamp-no.png')
def icon(name,rows,pal):
    m=Image.new('RGBA',(len(rows[0]),len(rows)))
    for y,r in enumerate(rows):
        for x,k in enumerate(r):
            if k in pal:P(m,x,y,pal[k])
    m.save(name)
MIC=['...####...','..#oo##...'.replace('o','#'),'..######..','..######..','..######..','..######..','#.######.#','#.######.#','#..####..#','.#......#.','..######..','....##....','....##....','..######..']
MIC=[r[:10] for r in MIC];MIC[1]='..######..'
icon('mic.png',MIC,{'#':INK})
SPK=['....#.....','...##..#..','..###...#.','######.#.#','######..##'[:10],'######.#.#','..###...#.','...##..#..','....#.....']
icon('speak.png',[r.ljust(10,'.') for r in SPK],{'#':'#7a4a1c'})
icon('stop.png',['########']*8,{'#':INK})
icon('again.png',['..#####.#','.#.....##','#.....###','#........','#.......#','#.......#','.#.....#.','..#####..'],{'#':'#fbeecb'})
icon('close.png',['##....##','###..###','.######.','..####..','..####..','.######.','###..###','##....##'],{'#':'#fbeecb'})
