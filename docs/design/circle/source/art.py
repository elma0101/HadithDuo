"""Pixel art of the circle: 12 emblems, their medallion, the steps of the first three, the tab icon. 1 art px = 2 CSS px. Run: python3 art6.py"""
from PIL import Image
hx=lambda s,a=255:tuple(int(s[i:i+2],16) for i in(1,3,5))+(a,)
P={'k':'#1d1430','c':'#fbeecb','g':'#f6c15c','G':'#ffe2a0','o':'#dba143','d':'#9a5a20','v':'#6a5f9e','V':'#a7a0cc','b':'#3f4aa0','B':'#7f8fd8','t':'#2f7c7a','T':'#6cc0b0','r':'#a3473c','R':'#d97b5a','s':'#b98d50','p':'#f6e7c3','w':'#fffae8','n':'#57508a'}
def draw(rows,pal=P):
    w=max(map(len,rows));m=Image.new('RGBA',(w,len(rows)))
    for y,r in enumerate(rows):
        for x,k in enumerate(r):
            if k in pal:m.putpixel((x,y),hx(pal[k]))
    return m
E={
'lantern':['.......oo.......','......o..o......','.......oo.......','.....kkkkkk.....','....koGGGGok....','...kooooooook...','....kwGGGGwk....','....kGgwwgGk....','....kGwwwwGk....','....kGgwwgGk....','....kGGggGGk....','...kooooooook...','....kddddddk....','.....kkkkkk.....'],
'star':['.......kk.......','......kGGk......','.kkkk.kGGk.kkkk.','.kGGGkGwwGkGGGk.','.kGwwGGwwGGwwGk.','..kGwwwwwwwwGk..','.kkGGwwooowGGkk.','kGGwwwoggowwwGGk','kGGwwwoggowwwggk','.kkGGwwooowGgkk.','..kGwwwwwwwwgk..','.kGwwGGwwGGwwgk.','.kGGGkGwwgkgggk.','.kkkk.kggk.kkkk.','......kggk......','.......kk.......'],
'moon':['.....kkkkk......','...kkGGGGk......','..kGGwwGk.......','.kGwwGGk........','.kGwGGk.....k...','kGwwGGk....kGk..','kGwGGgk...kGwGk.','kGwGGgk....kGk..','kGwGGggk....k...','kGwwGGggk.....kk','.kGwGGGggkkkkkgk','.kGGwGGGggggggk.','..kgGGGGGGgggk..','...kkggggggkk...','.....kkkkkk.....'],
'book':['................','.kkkkkk..kkkkkk.','kpwwwwpkkpwwwwpk','kwppppwppwppppwk','kwpsspwppwpsspwk','kwppppwppwppppwk','kwpsssspppssspwk','kwppppwppwppppwk','kwpsspwppwpsspwk','kwppppwppwppppwk','kswwwwpssppwwwsk','kTkkkkssssskkkTk','kttttttkkttttttk','.kkkkkk..kkkkkk.'],
'pen':['............kkk.','...........kwVk.','..........kwwVk.','.........kwwVvk.','........kwwVvk..','.......kwVwvk...','......kwVwvk....','.....kwVwvk.....','....kwVvvk......','....kVvkk.......','...kok..........','..kokk..........','.kkkkbbbbk......','.kBBBBBBBbk.....','.kBbbbbbbbk.....','..kkkkkkkk......'],
'palm':['..kkkk...kkkk...','.kTTTtk.kTTTtk..','kTtktTtktTtktTk.','ktk.ktTtTtk.ktk.','kkkktTTtTTtkkkk.','.kTTTtTgTtTTTk..','kTtkktgogtkktTk.','ktk..kdokk..ktk.','.k...kdsk....k..','.....kdok.......','.....kdsk.......','.....kdok.......','....kddsk.......','..kkkddokkkk....','.kggGGGGGGggk...','..kkkkkkkkkk....'],
'mountain':['............kkk.','......k....kGwGk','.....kwk...kwwwk','....kwwVk..kGwGk','....kwVVk...kkk.','...kwVVvkk......','...kVVvvkwk.....','..kBVVvkwwVk....','..kBBvvkwVVvk...','.kBBbvvVVVvvvk..','.kBbbvVBVvvvbk..','kBBbbbBBbvvbbbk.','kBbbbBBbbbvbbbk.','kbbbbbbbbbbbbbk.','kkkkkkkkkkkkkkk.'],
'gate':['.......kk.......','......kook......','.....kookok.....','....kooggook....','...koogkkgook...','..koogkGGkgook..','..kogkGwwGkgok..','..kogkGwwGkgok..','..kogkGwwGkgok..','..kogkGGGGkgok..','..kogkGGGGkgok..','..kogkgGGgkgok..','..kogkggggkgok..','.kkogkkkkkkgokk.','.kddddddddddddk.','.kkkkkkkkkkkkkk.'],
'jug':['.....kkk........','....kGggk.......','.....kgk........','....kRRrk.kkk...','....kRrkkRRRk...','.kk.kRrkk.kkRk..','kRRkkRrk....kRk.','.kRRkRrk....kRk.','..kRRRRrk..kRk..','...kRwRRrkkRk...','..kRwRRRrrk.....','..kgggggggk.....','..kRRRRRrrk.....','...kRRRrrk......','....kRrrk.......','...kdddddk......'],
'sun':['.......kk.......','..kk..kGGk..kk..','.kGgk.kggk.kgGk.','.kgggkkkkkkgggk.','..kgkGGGGGGkgk..','...kGGwwwGGgk...','.kkkGwwwwGGgkkk.','kGgkGwwwGGGgkgGk','kggkGwwGGGGgkggk','.kkkGGGGGGggkkk.','...kGGGGGGggk...','..kgkgggggggkgk.','.kgggkkkkkkgggk.','.kGgk.kggk.kgGk.','..kk..kGGk..kk..','.......kk.......'],
'boat':['.......k........','......kwk.......','......kwwk......','......kwpwk.....','......kwppwk....','......kwpppwk...','......kwppppwk..','......kwpppppwk.','......kkkkkkkkk.','.kkk..kdk....kk.','.kRRkkkdkkkkkRk.','..kRRRRRRRRRRk..','..krrrrrrrrrrk..','.BBkrrrrrrrrkBB.','BwBBkkkkkkkkBBwB','.BBwBBwBBwBBBB..'],
'flower':['.....kkkk.......','....kRwRrk......','.kkkkRRRrkkkk...','kRwRrkRrkRwRrk..','kRRRrkggkRRRrk..','.kRrkgGGgkRrk...','..kkkgGGgkkk....','.kRRkkggkkRrk...','kRwRrkttkRwRrk..','kRRRrkttkRRRrk..','.kkkkkttkkkkk...','..kkk.kttkkk....','.kTTTkkttkTTk...','..kttTkttTttk...','...kkkkttkkk....','......kkkk......']}
for n,r in E.items():
    m=draw(r);o=Image.new('RGBA',(16,16));o.paste(m,((16-m.width)//2,(16-m.height)//2),m);o.save(f'em-{n}.png')
# the medallion: an octagon board with a rim (plain, lit for the learner, gold for the first)
def medallion(name,rim,face,edge):
    S=26;m=Image.new('RGBA',(S,S));cut=6
    def d(x,y):
        a,b=min(x,S-1-x),min(y,S-1-y);return min(a,b,(a+b-cut))
    for y in range(S):
        for x in range(S):
            k=d(x,y)
            if k<0:continue
            m.putpixel((x,y),hx('#1d1430' if k==0 else rim if k in(1,) else edge if k==2 else face))
    m.save(name+'.png')
medallion('av','#8f95cf','#2b3068','#1f2350');medallion('av-me','#f6c15c','#4a3a63','#38230f');medallion('av-gold','#ffe2a0','#6a4a2a','#b9742a')
# three carved steps, with a niche for the number
def block(name,h,top,face,shade,rim):
    W=54;m=Image.new('RGBA',(W,h))
    for y in range(h):
        for x in range(W):
            c='#1d1430' if x in(0,W-1) or y in(0,) else rim if y==1 else top if y<=4 else '#1d1430' if y==5 else shade if x>=W-4 else face
            if 5<y and (y-6)%9==8 and x not in(0,W-1):c=shade
            if 5<y and (x+((y-6)//9)*9)%18==0 and 0<x<W-1 and (y-6)%9<8:c=shade
            m.putpixel((x,y),hx(c))
    # niche: a small pointed arch
    cx=W//2
    for y in range(9,29):
        half=9 if y>=16 else [2,4,6,7,8,8,9][y-9]
        for x in range(cx-half-1,cx+half+1):
            e=x in(cx-half-1,cx+half) or y==28 or y==9
            m.putpixel((x,y),hx(rim if e else '#241a45'))
    m.save(name+'.png')
block('podium-1',58,'#ffe2a0','#dba143','#b9742a','#fff3cb');block('podium-2',44,'#c9c3e4','#8a80b8','#6a5f9e','#e4e0f4');block('podium-3',34,'#d9b98a','#a87a4c','#825833','#f0d8ae')
# the tab: three lamps together
T=['.......##.......','......####......','.....#....#.....','.....#.oo.#.....','.##..#.oo.#..##.','####.######.####','#..#..####..#..#','#oo#........#oo#','#oo#..####..#oo#','####.######.####','.##..######..##.','................','.##############.','..############..']
for n,a,b in(('tab-circle','#8f95cf','#1f2350'),('tab-circle-on','#f6c15c','#ffe2a0')):draw(T,{'#':a,'o':b}).save(n+'.png')
