"""The day strip of the time sheet: 24 hours, 12 art px each, drawn twice so it can slide past midnight. Run: python3 art5.py"""
from PIL import Image
hx=lambda s:tuple(int(s[i:i+2],16) for i in(1,3,5))
K=[(0,'#14162f','#262c60'),(4,'#191c40','#403d80'),(5.5,'#3a3a80','#c9718a'),(6.5,'#5a5aa6','#f6a95c'),(8.5,'#6f93d2','#f6dfae'),(12,'#5a97d6','#bfe3ec'),(15.5,'#6c93d0','#f3dba6'),(17.5,'#6a5aa6','#f29a58'),(18.7,'#443f86','#c2607f'),(20,'#1f2350','#54498a'),(24,'#14162f','#262c60')]
B=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];HW,H=12,40;W=24*HW
def col(h,v):
    for a,b in zip(K,K[1:]):
        if a[0]<=h<=b[0]:
            t=(h-a[0])/(b[0]-a[0]);top=[p+(q-p)*t for p,q in zip(hx(a[1]),hx(b[1]))];bot=[p+(q-p)*t for p,q in zip(hx(a[2]),hx(b[2]))]
            return [p+(q-p)*v for p,q in zip(top,bot)]
m=Image.new('RGB',(W*2,H));S=22
for x in range(W):
    for y in range(H):
        d=(B[y%4][x%4]+.5)/16
        c=tuple(min(255,int(int(p/S+d)*S)) for p in col(x/HW,y/(H-1)));m.putpixel((x,y),c);m.putpixel((x+W,y),c)
for h,y in((.6,6),(1.7,17),(2.4,9),(3.3,20),(20.6,13),(21.3,5),(22.2,19),(23.1,10),(23.7,22),(.1,14)):
    for o in(0,W):m.putpixel((int(h*HW)+o,y),(251,238,203))
m.save('day-strip.png')
