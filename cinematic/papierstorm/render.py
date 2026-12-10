import cv2, numpy as np, math, sys, random
sys.path.insert(0,'/Users/ayoub7/Desktop/AYB-stock/cinematic')
from PIL import Image, ImageDraw, ImageFont
from tekst import tekst
cv2.setNumThreads(1)
W,H,FPS=1080,1920,30; F=1500.; CX,CY=560.,960.
PW,PH=420,594; N=84
T_STORM,T_FREEZE,T_REL=1.6,7.8,9.5
AV='/System/Library/Fonts/Avenir Next.ttc'
def tex(kind,seed,paid=False):
    r=random.Random(seed); im=Image.new('RGBA',(PW,PH),(250,247,240,255)); d=ImageDraw.Draw(im)
    f=lambda s,i=2: ImageFont.truetype(AV,s,index=i)
    d.text((34,30),'INVOICE',font=f(44,0),fill=(30,36,52)); d.text((36,86),f'No. 2026-{r.randint(101,489)}',font=f(20,5),fill=(110,112,120))
    for y in range(150,370,30):
        d.rectangle([36,y,36+r.randint(130,220),y+9],fill=(176,177,182)); d.rectangle([320,y,320+r.randint(40,62),y+9],fill=(176,177,182))
    d.line([36,392,384,392],fill=(60,64,78),width=3); d.text((36,404),'Total',font=f(26),fill=(30,36,52)); d.text((384,404),f'€ {r.randint(4,79)*100+r.randint(0,99):,}'.replace(',','.'),font=f(30,0),fill=(30,36,52),anchor='ra')
    L=Image.new('RGBA',(PW,170),(0,0,0,0)); s=ImageDraw.Draw(L)
    if not paid:
        t=['UNPAID','30 DAYS LATE','60 DAYS LATE'][kind]; ft=f([62,46,46][kind],0); w=s.textlength(t,font=ft)
        s.rounded_rectangle([PW/2-w/2-18,34,PW/2+w/2+18,130],10,outline=(196,30,34,235),width=7); s.text((PW/2,82),t,font=ft,fill=(196,30,34,235),anchor='mm'); L=L.rotate(13,resample=Image.BICUBIC); im.alpha_composite(L,(0,210))
    else:
        d.ellipse([125,205,295,375],fill=(214,166,62)); d.line([(168,292),(200,326),(256,256)],fill=(255,255,255),width=20,joint='curve')
    d.rectangle([0,0,PW-1,PH-1],outline=(0,0,0,0),width=2)
    a=np.array(im).astype(np.float32); a[...,:3]*=a[...,3:]/255; return cv2.cvtColor(a/255,cv2.COLOR_RGBA2BGRA)
TEX=[[tex(k,10*k+j) for j in range(5)] for k in range(3)]; PAID=[[tex(k,10*k+j,True) for j in range(5)] for k in range(3)]
back=TEX[0][0].copy(); m=back[...,3:]; back[...,:3]=np.array([.90,.93,.95])*m
SMALL=lambda t: cv2.resize(t,(PW//2,PH//2),interpolation=cv2.INTER_AREA)
TEXS=[[SMALL(t) for t in k] for k in TEX]; PAIDS=[[SMALL(t) for t in k] for k in PAID]; backS=SMALL(back)
def ease(x): x=min(1,max(0,x)); return x*x*(3-2*x)
def stormtime(t):
    """geintegreerde stormsnelheid; staat stil vanaf T_FREEZE"""
    def I(u): return 0.55*u+0.5*0.27*u*u
    u=max(0,t-T_STORM); uf=T_FREEZE-T_STORM
    if u<=uf: return I(u)
    v=0.55+0.27*uf; e=t-T_FREEZE; return I(uf)+v*0.10*(1-math.exp(-e/0.10))+0.035*e
def Rm(ax,ay,az):
    cx,sx,cy,sy,cz,sz=math.cos(ax),math.sin(ax),math.cos(ay),math.sin(ay),math.cos(az),math.sin(az)
    return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
ZD=2350.
def unproj(x,y,z): return np.array([(x-CX)*z/F,(y-CY)*z/F,z])
SR=Rm(-1.08,0,0)@Rm(0,0,-0.30)      # vlak op het bureau
def pose(p,t):
    s=stormtime(t); u=s*p['w']
    th=p['th']+u*1.15; r=p['r']*(1+.12*math.sin(u*.9+p['b'])); z0=ZD
    pos=np.array([r*math.cos(th),p['y']+90*math.sin(u*1.3+p['b']),z0+r*.95*math.sin(th)])
    if p['near']: pos=np.array([620*math.cos(th),p['y']*.75,1120+230*math.sin(th)])
    R=Rm(p['a'][0]+p['av'][0]*u,p['a'][1]+p['av'][1]*u,p['a'][2]+p['av'][2]*u); curl=p['c']*(1+.5*math.sin(u*3+p['b'])); flat=0.
    k=ease((t-p['t0'])/1.25)
    if k<1:
        st=unproj(*p['px'],2500); pos=st*(1-k)+pos*k; pos[1]-=260*math.sin(math.pi*k)*(1-k)
    q=(t-p['land'])/0.85
    if q>0:
        e=ease(q); rk=p['rank']; tgt=unproj(590+p['jit'][0],1575+p['jit'][1]-rk*1.25,2450-rk*.4)
        pos=pos*(1-e)+tgt*e; pos[1]-=330*math.sin(math.pi*e)*(1-e*.4)
        T=SR@Rm(0,0,p['jit'][2]); M=R*(1-e)+T*e; U,_,Vt=np.linalg.svd(M); R=U@np.diag([1,1,np.linalg.det(U@Vt)])@Vt; curl*=(1-e); flat=e
    return pos,R,curl,k,flat
rng=random.Random(8); P=[]
for i in range(N):
    near=i%14==5
    P.append(dict(th=rng.uniform(0,6.283),r=rng.uniform(330,1050),y=rng.uniform(-900,640),w=rng.uniform(.75,1.25),near=near,
      a=[rng.uniform(0,6.283) for _ in range(3)],av=[rng.uniform(-1.5,1.5),rng.uniform(-1.3,1.3),rng.uniform(-.7,.7)],b=rng.uniform(0,6.283),c=rng.uniform(35,85),
      t0=T_STORM+4.6*(i/N)**0.62+rng.uniform(0,.15),kind=0 if i<N*.34 else (1 if i<N*.67 else 2),v=i%5,
      px=rng.choice([(905,1180),(905,1430),(965,1640),(620,1180)]),jit=(rng.uniform(-5,5),rng.uniform(-3,3),rng.uniform(-.03,.03))))
UF=stormtime(T_FREEZE+.5)
for i,p in enumerate(P):      # in het bevroren beeld: persoon vrij, facturen leesbaar, dichte vellen aan de rand
    for _ in range(400):
        u=UF*p['w']
        if p['near']: p['th']=rng.choice([0,math.pi])+rng.uniform(-.3,.3)-u*1.15; p['y']=rng.choice([-1,1])*rng.uniform(350,900)
        else: p['th']=rng.uniform(0,6.283); p['y']=rng.uniform(-900,560)
        p['a']=[rng.uniform(0,6.283) for _ in range(3)]
        pos,R,_,_,_=pose(dict(p,t0=-9,land=99),T_FREEZE+.5)
        x=pos[0]*F/pos[2]+CX; y=pos[1]*F/pos[2]+CY; n=R@np.array([0,0,1.]); rad=250*F/pos[2]
        behind=pos[2]>ZD+170
        vrij=behind or math.hypot((x-270)/(240+rad),(y-900)/(270+rad))>1
        if vrij and (i%4==0 or (n[2]>.55 and R[1,1]>.35)): break
order=list(range(N)); rng.shuffle(order)
for k,i in enumerate(order): P[i]['land']=T_REL+0.15+2.35*(k/N)**0.85; P[i]['rank']=k
NS=14
def gold(p,x,t):
    xs=-150+(t-(T_FREEZE+.55))/1.0*(W+300); return min(1,max(0,(xs-x)/130))
SUN=np.array([.62,-.18,.76]); SUN/=np.linalg.norm(SUN)
def draw(p,t,dark):
    """-> (z, x0,y0, premult BGRA-roi) of None"""
    if t<p['t0']: return None
    pos,R,curl,k,flat=pose(p,t)
    vs=np.linspace(0,1,NS+1); rows=[]
    for v in vs:
        b=curl*math.sin(math.pi*v); rows.append([R@np.array([sx*PW/2,(v-.5)*PH,b])+pos for sx in(-1,1)])
    rows=np.array(rows); z=rows[...,2]
    if z.min()<350: return None
    pr=np.stack([rows[...,0]*F/z+CX,rows[...,1]*F/z+CY],-1)
    x0,y0=np.floor(pr.min((0,1))-4).astype(int); x1,y1=np.ceil(pr.max((0,1))+4).astype(int)
    blur=0
    if pos[2]<1500: blur=int(7+(1500-pos[2])/32)
    x0-=blur*2;y0-=blur*2;x1+=blur*2;y1+=blur*2
    x0,y0,x1,y1=max(x0,-60),max(y0,-60),min(x1,W+60),min(y1,H+60)
    if x1-x0<3 or y1-y0<3: return None
    w,h=x1-x0,y1-y0; acc=np.zeros((h,w,4),np.float32)
    xm=pr[...,0].mean(); g=gold(p,xm,t); small=F*PW/pos[2]<300
    T=TEXS if small else TEX; tw,tht=(PW//2,PH//2) if small else (PW,PH)
    fr=T[p['kind']][p['v']]
    if g>0: fr=fr*(1-g)+(PAIDS if small else PAID)[p['kind']][p['v']]*g
    bk=backS if small else back
    if flat>.5:g*=1
    for j in range(NS):
        q=pr[j:j+2]; dst=np.float32([q[0,0],q[0,1],q[1,1],q[1,0]])-np.float32([x0,y0])
        e1=rows[j,1]-rows[j,0]; e2=rows[j+1,0]-rows[j,0]; n=np.cross(e1,e2); n/=np.linalg.norm(n)+1e-9
        view=float(n@(rows[j:j+2].mean((0,1)))); front=view>0
        l=float(n@SUN); lit=.40+.52*abs(l)+(.16*max(0,l) if True else 0)
        tint=np.array([.70,.86,1.0])*lit*1.02+np.array([.10,.07,.04])
        if flat>0: tint=tint*(1-flat)+np.array([.66,.76,.86])*flat
        col=np.append(tint*dark,1).astype(np.float32)
        a,b=j*tht/NS,(j+1)*tht/NS; pad=1.0 if j<NS-1 else 0
        ia,ib=int(a),int(min(tht,math.ceil(b)+1)); st=(fr if front else bk)[ia:ib]
        srcq=np.float32([[0,a-ia],[tw,a-ia],[tw,b-ia],[0,b-ia]])
        if abs(cv2.contourArea(dst))<6: continue
        bx0,by0=np.maximum(np.floor(dst.min(0)).astype(int)-2,0); bx1,by1=np.minimum(np.ceil(dst.max(0)).astype(int)+3,(w,h))
        if bx1-bx0<1 or by1-by0<1: continue
        dst=dst-np.float32([bx0,by0]); bw,bh=int(bx1-bx0),int(by1-by0)
        Mx=cv2.getPerspectiveTransform(srcq,dst)
        wi=cv2.warpPerspective(st,Mx,(bw,bh),flags=cv2.INTER_LINEAR)
        mk=np.zeros((bh,bw),np.uint8); cv2.fillConvexPoly(mk,np.int32(np.round(dst*16)),255,cv2.LINE_AA,4); mk=(mk/255.).astype(np.float32)[...,None]
        al=wi[...,3:4]; wi=np.where(al>.02,wi/np.maximum(al,.02),0)*mk*(al>.02); wi=wi*col
        sub=acc[by0:by1,bx0:bx1]; sub*=1-wi[...,3:]; sub+=wi
    if g>0 and g<1: acc[...,:3]+=acc[...,3:]*np.array([.12,.40,.62],np.float32)*math.sin(math.pi*g)*.8
    if blur: acc=cv2.GaussianBlur(acc,(0,0),blur*.55)
    fade=min(1,(t-p['t0'])/.12)
    return pos[2],x0,y0,acc*fade
def over(C,it):
    _,x0,y0,a=it; X0,Y0=max(0,x0),max(0,y0); X1,Y1=min(W,x0+a.shape[1]),min(H,y0+a.shape[0])
    if X1<=X0 or Y1<=Y0: return
    s=a[Y0-y0:Y1-y0,X0-x0:X1-x0]; d=C[Y0:Y1,X0:X1]; d*=(1-s[...,3:]); d+=s
yy,xx=np.mgrid[0:H,0:W].astype(np.float32); vig=(1-.34*np.clip(((xx-W/2)/(W/2))**2*.6+((yy-H/2)/(H/2))**2*.7,0,1.3))[...,None]
TXT=[(0.35,2.35,'The job is done.'),(2.7,4.7,'The invoice\nis sent.'),(5.1,7.6,'But nobody\npays.'),(10.1,12.2,'AYB follows up\nevery invoice.'),(12.6,15.2,'You do\nyour work.')]
def frame(i):
    t=i/FPS; base=cv2.imread(f'base/{i:04d}.png').astype(np.float32)/255; mk=cv2.GaussianBlur(cv2.imread(f'mask/{i:04d}.png',0),(0,0),1.6).astype(np.float32)[...,None]/255
    st=ease((t-2.5)/5)*(1-ease((t-T_REL)/1.6)); warm=ease((t-T_REL)/2.5)
    B=base*(1-.42*st); g=B.mean(2,keepdims=True); B=B*(1-.38*st)+g*.38*st; B=B*(1+.10*warm)
    subs=5 if t<T_FREEZE+.15 or t>T_REL else 1; tot=np.zeros_like(B)
    for s in range(subs):
        ts=t+(s/subs)*.55/FPS if subs>1 else t
        D=[draw(p,ts,1-.22*st) for p in P]; items=[d for d in D if d is not None]; landed=[(p['rank']) for p in P if ts>p['land']+.85]
        bk=sorted([d for d in items if d[0]>ZD+170],key=lambda d:-d[0]); 
        C=np.dstack([B,np.ones((H,W),np.float32)])
        for d in bk: over(C,d)
        C[...,:3]=C[...,:3]*(1-mk)+B*mk
        if landed or ts>T_REL+.9:   # schaduw onder de stapel
            k=min(1,len(landed)/14)*.62; sh=np.zeros((H//4,W//4),np.float32); cv2.ellipse(sh,(600//4,1600//4),(195//4,75//4),-8,0,360,1.,-1); sh=cv2.resize(cv2.GaussianBlur(sh,(0,0),7),(W,H))[...,None]; C[...,:3]*=1-k*sh
        fl=[]; stack=[]
        for p,d in zip(P,D):
            if d is None: continue
            if ts>p['land']+.8: stack.append((p['rank'],d))
            elif d[0]<=ZD+170: fl.append(d)
        for _,d in sorted(stack,key=lambda a:a[0]): over(C,d)
        for d in sorted(fl,key=lambda d:-d[0]): over(C,d)
        tot+=C[...,:3]/subs
    if T_FREEZE+.35<t<T_REL+.2:    # gouden lichtlijn die door de bevroren storm trekt
        x=-150+(t-(T_FREEZE+.55))*(W+300); line=np.exp(-((xx-x-(yy-H/2)*.10)/5)**2)*.95+np.exp(-((xx-x-(yy-H/2)*.10)/70)**2)*.34; tot+=line[...,None]*np.array([.42,.78,1.],np.float32)
    tot*=vig; tot+=np.random.default_rng(i).normal(0,.011,(H//2,W//2,1)).repeat(2,0).repeat(2,1)
    if i<10: tot*=i/10
    im=Image.fromarray((np.clip(tot,0,1)*255).astype(np.uint8)[...,::-1].copy())
    for a,b,s in TXT:
        if a<t<b: im=tekst(im,s,alpha=ease(min((t-a)/.3,(b-t)/.3,1)),maat=104,kleur=(245,205,120) if 'AYB' in s else (255,255,255))
    if i>=453: im=Image.blend(im,Image.new('RGB',(W,H)),(i-452)/12)
    im.save(f'out/{i:04d}.png',compress_level=1)
if __name__=='__main__':
    for i in eval(sys.argv[1]): (__import__('os').path.exists(f'out/{i:04d}.png') or frame(i))
