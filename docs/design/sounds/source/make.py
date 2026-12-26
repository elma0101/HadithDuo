"""Button sounds of Siraj al-Hadith. Two sets, the same 8 roles. Mono 16-bit 44.1 kHz WAV. Run: python3 make.py"""
import numpy as np, wave, os
SR=44100; rng=np.random.default_rng(42)
def t(ms): return np.arange(int(SR*ms/1000))/SR
def modes(ms,parts,at=0,total=None):
    n=int(SR*(total or ms)/1000);o=np.zeros(n);x=t(ms);s=int(SR*at/1000)
    y=sum(a*np.sin(2*np.pi*f*x)*np.exp(-x*1000/d) for f,a,d in parts)
    y[:22]*=np.linspace(0,1,22);e=min(n,s+len(y));o[s:e]+=y[:e-s];return o
def noise(ms,lo,hi):
    n=int(SR*ms/1000);X=np.fft.rfft(rng.standard_normal(n));f=np.fft.rfftfreq(n,1/SR)
    X*=1/(1+(lo/np.maximum(f,1))**4)/(1+(f/hi)**4);y=np.fft.irfft(X,n);return y/np.abs(y).max()
def sweep(ms,a,b,width=.7):                     # noise whose colour moves from a to b Hz
    n=int(SR*ms/1000);k=12;o=np.zeros(n);c=np.linspace(0,n,k)
    for i in range(k):
        f=a*(b/a)**(i/(k-1));w=np.clip(1-np.abs(np.arange(n)-c[i])/(n/(k-1)),0,1);o+=noise(ms,f*(1-width/2),f*(1+width/2))*w
    return o
def env(n,up,shape=1.6): x=np.linspace(0,1,n);return np.where(x<up,x/up,((1-x)/(1-up)))**shape
def grains(ms,count,lo,hi):                     # the small cracks of paper
    n=int(SR*ms/1000);o=np.zeros(n)
    for p in np.sort(rng.uniform(.05,.8,count)):
        g=noise(6,lo,hi)*np.exp(-t(6)*1000/1.2);s=int(p*n);e=min(n,s+len(g));o[s:e]+=g[:e-s]*rng.uniform(.3,1)
    return o
def tick(total,a=.5): y=np.zeros(int(SR*total/1000));g=noise(5,900,5200)*np.exp(-t(5)*1000/.9);y[:len(g)]+=a*g;return y
def tone(ms,f0,f1,d,kind='tri',at=0,total=None):
    x=t(ms);f=f0*(f1/f0)**np.clip(x/(ms/1000),0,1);ph=2*np.pi*np.cumsum(f)/SR
    y=(2/np.pi*np.arcsin(np.sin(ph)) if kind=='tri' else np.sin(ph)+np.sin(3*ph)/5)*np.exp(-x*1000/d);y[:60]*=np.linspace(0,1,60)
    n=int(SR*(total or ms)/1000);o=np.zeros(n);s=int(SR*at/1000);e=min(n,s+len(y));o[s:e]+=y[:e-s];return o
W={
 'tap':   modes(80,[(760,1,13),(1590,.45,7),(2480,.2,4)])+tick(80,.35),
 'main':  modes(150,[(285,1,34),(520,.6,20),(1010,.3,9)])+tick(150,.3)+modes(60,[(690,.32,11),(1450,.14,6)],62,150),
 'tab':   (lambda n:noise(95,1500,5200)*env(n,.3)*.8+grains(95,5,2200,7000)*.45)(int(SR*.095)),
 'on':    modes(170,[(2350,.55,26),(3710,.3,16),(5230,.13,9)])+(lambda n:sweep(170,420,1700)*env(n,.55)*.55)(int(SR*.17)),
 'off':   modes(150,[(1480,.5,17),(2390,.22,10)])+(lambda n:sweep(150,1300,320)*env(n,.12)*.6)(int(SR*.15)),
 'open':  (lambda n:sweep(190,900,3200)*env(n,.6)*.8+grains(190,11,1800,6500)*.5)(int(SR*.19)),
 'back':  (lambda n:sweep(150,2800,800)*env(n,.15)*.8+grains(150,8,1500,5500)*.4)(int(SR*.15)),
 'key':   modes(45,[(1180,1,7),(2390,.4,4)])+tick(45,.4)}
P={
 'tap':   tone(60,620,500,16),
 'main':  tone(130,250,205,38,'sq')*.8+tone(70,500,470,16,'tri',55,130)*.5,
 'tab':   tone(60,430,560,18),
 'on':    tone(60,470,480,20)+0, 'off': tone(60,640,630,18)+0,
 'open':  tone(120,300,640,45), 'back': tone(110,600,290,40),
 'key':   tone(32,900,820,8)}
P['on']=tone(60,470,480,20,'tri',0,130)+tone(75,700,715,24,'tri',52,130)
P['off']=tone(60,640,630,18,'tri',0,125)+tone(70,420,410,22,'tri',50,125)
# loudness of each role, as the loudest 30 ms (dB full scale): the common ones are the quietest
LEVEL=dict(tap=-25,main=-21,tab=-28,on=-26,off=-28,open=-28,back=-29,key=-29)
def loud(y): k=int(SR*.03);p=np.convolve(np.pad(y**2,(k,k)),np.ones(k)/k,'valid').max();return 10*np.log10(p+1e-12)
for name,S in(('wood',W),('pixel',P)):
    for r,y in S.items():
        y=y-y.mean();fo=int(SR*.008);y[-fo:]*=np.linspace(1,0,fo);y=y*10**((LEVEL[r]-(3 if name=='pixel' else 0)-loud(y))/20)
        with wave.open(f'{name}/{r}.wav','wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes((np.clip(y,-1,1)*32767).astype('<i2').tobytes())
        Y=np.abs(np.fft.rfft(y));f=np.fft.rfftfreq(len(y),1/SR);print(f'{name:5} {r:5} {len(y)/SR*1000:4.0f} ms  peak {20*np.log10(np.abs(y).max()):6.1f} dB  loud {loud(y):6.1f}  centre {(Y*f).sum()/Y.sum():5.0f} Hz  {os.path.getsize(f"{name}/{r}.wav")} B')
