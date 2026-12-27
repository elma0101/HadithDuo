"""Two small icons for the rooms. 1 art px = 2 CSS px. Run: python3 art7.py"""
from PIL import Image
I={'i-share':['......##...','......###..','..########.','.##########','.#########.','##....###..','#.....##...','#..........'],
'i-people':['...##......','..####..##.','..####.####','...##..####','..####..##.','.######....','.######.###','.######.###']}
for n,r in I.items():
    m=Image.new('RGBA',(max(map(len,r)),len(r)))
    for y,s in enumerate(r):
        for x,k in enumerate(s):
            if k=='#':m.putpixel((x,y),(251,238,203,255))
    m.save(n+'.png')
