import numpy as np, wave, cv2
SR=48000; D=18.3; n=int(D*SR); t=np.arange(n)/SR; rg=np.random.default_rng(4)
def band(x,a,b):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); X*=1/(1+np.exp(-(f-a)/(a*.15+5)))*1/(1+np.exp((f-b)/(b*.12+5))); return np.fft.irfft(X,len(x))
def env(pts): return np.interp(t,*zip(*pts))
out=np.zeros((n,2))
def add(x,at,g,pan=0.):
    i=int(at*SR); m=min(len(x),n-i)
    if m>0: out[i:i+m,0]+=x[:m]*g*np.sqrt((1-pan)/2); out[i:i+m,1]+=x[:m]*g*np.sqrt((1+pan)/2)
storm=env([(0,0),(1.6,.05),(4,.35),(7.75,1),(7.86,0),(D,0)])
for c in (0,1):
    w=band(rg.normal(size=n),180,1500); w/=w.std(); out[:,c]+=w*storm*(1+.35*np.sin(2*np.pi*.45*t+c))*.075
    out[:,c]+=.018*band(rg.normal(size=n),60,400)/band(rg.normal(size=n),60,400).std()*env([(0,0),(.5,1),(16,1),(18,0),(D,0)])*.5
out+=(np.sin(2*np.pi*(38*t+ .9*t**2/2))*storm**1.5*.16)[:,None]
def flap(d):
    m=int(d*SR); x=band(rg.normal(size=m),900,7500); x/=x.std(); u=np.arange(m)/m; return x*np.sin(np.pi*u)**1.5*(.5+.5*np.sin(2*np.pi*rg.uniform(14,26)*np.arange(m)/SR)**2)
for k in range(84): add(flap(rg.uniform(.12,.3)),1.6+4.6*(k/84)**.62,.05,rg.uniform(-.8,.8))
for k in range(60):
    x=2.6+5.1*(k/60)**.6; add(flap(rg.uniform(.1,.25)),min(x,7.5),.045,rg.uniform(-.9,.9))
hit=np.arange(int(1.8*SR))/SR; add(np.sin(2*np.pi*(52*hit+6*np.exp(-hit*9)))*np.exp(-hit*3.2),7.8,.42)       # klap: alles staat stil
for j,f in enumerate((587.3,880,1174.7,1760)): add(np.sin(2*np.pi*f*hit)*np.exp(-hit*2.6)*np.minimum(1,hit/.02),8.35+j*.16,.07,-.6+j*.4)
for k in range(84):
    m=int(.07*SR); x=band(rg.normal(size=m),300,4500); x/=x.std(); add(x*np.exp(-np.arange(m)/SR*60),9.65+2.35*(k/84)**.85+.8,.05,rg.uniform(-.2,.3))
pad=sum(np.sin(2*np.pi*f*t+p)*(1+.2*np.sin(2*np.pi*.2*t+p)) for f,p in ((146.8,0),(220,1),(293.7,2),(370,3),(440,4)))
out+=(pad*.022*env([(0,0),(8.6,0),(11,1),(16.8,1),(18.2,0),(D,0)]))[:,None]
low=sum(np.sin(2*np.pi*f*t) for f in (73.4,110,174.6)); out+=(low*.03*env([(0,0),(1,.8),(7.7,1),(7.85,0),(D,0)]))[:,None]
for i,at in enumerate((.55,2.95,5.35,10.25,12.85),1):
    w=wave.open(f'v{i}.wav'); x=np.frombuffer(w.readframes(w.getnframes()),np.int16)/32768.; x=x/np.abs(x).max()
    a,b=int(at*SR),int(at*SR)+len(x); out[max(0,a-4000):b+4000]*=.6; add(x,at,1.05)
out=np.tanh(out*.95)
w=wave.open('mix.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out*32000).astype(np.int16).tobytes())
# eindbeeld zonder figuurtje (Boss koos "geen figuurtje")
import os; c=cv2.VideoCapture(os.path.expanduser('~/Desktop/AYB-stock/cinematic/eindframe.mp4')); i=465
A=cv2.GaussianBlur(np.pad(np.ones((420,1080),np.float32),((40,0),(0,0))),(0,0),12)[...,None]
while True:
    ok,f=c.read()
    if not ok: break
    z=f[1440:1900].astype(np.float32); side=np.concatenate([z[:,:150],z[:,-150:]],1).mean((1,2),keepdims=False)
    col=np.concatenate([z[:,:150],z[:,-150:]],1).mean(1,keepdims=True); col=cv2.GaussianBlur(col,(1,61),0).reshape(-1,1,3)
    f[1440:1900]=np.clip(z*(1-A)+(col+np.random.normal(0,1,(460,1080,1)))*A,0,255); cv2.imwrite(f'out/{i:04d}.png',f,[1,1]); i+=1
print('tot',i)
