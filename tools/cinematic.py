import subprocess, os, wave, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W,H=1080,1920; FPS=30
STEM=os.path.expanduser('~/Desktop/AYB-stock/stemmen/ayb-agent-stem/spreek.py')
PY=os.path.expanduser('~/.ayb-stem/bin/python')
R=os.path.expanduser('~/Desktop/AYB-stock/reeksen/timmerman-werkplaats')
WD=sys.argv[1]; OUT=sys.argv[2]; os.makedirs(WD,exist_ok=True)
AV='/System/Library/Fonts/Avenir Next.ttc'
zinnen=["Your phone keeps ringing while you're on the job.","Quotes pile up.","Invoices get paid late.","Not anymore.",
        "AYB answers your calls, books the job, and sends the quote.","Done. Quote sent."]
caps=["Your phone keeps ringing\nwhile you're on the job.","Quotes pile up.","Invoices get paid late.","Not anymore.",
      "AYB answers your calls,\nbooks the job, sends the quote.",None]
PAUZE=0.6; LEAD=0.8
clips=[('01-expert-carpenter-prepares-to-work-on-a-project-in.mp4',0.43,0.3),('03-carpenter-drilling-a-screw-into-a-wooden-frame.mp4',0.5,0.5),
 ('05-carpenter-expertly-removing-crooked-nails-from-a-w.mp4',0.5,0.5),('08-carpenter-in-white-gloves-expertly-hammering-and-r.mp4',0.5,0.5),
 ('06-carpenter-uses-a-jigsaw-to-cut-a-perfect-circle-in.mp4',0.5,0.5)]
tijden=[]; t=LEAD; parts=[]; sr=22050
for i,z in enumerate(zinnen):
    f=f"{WD}/z{i}.wav"
    if not os.path.exists(f): subprocess.run([PY,'-I',STEM,z,f],check=True,stderr=subprocess.DEVNULL)
    with wave.open(f) as w: d=w.getnframes()/w.getframerate(); sr=w.getframerate()
    tijden.append((t,t+d)); parts.append(f); t+=d+(PAUZE if i<len(zinnen)-1 else 0)
EIND_START=tijden[-1][0]-0.5   # eindbeeld komt net voor "Done. Quote sent."
totaal=t+2.2
def run(a): subprocess.run(['ffmpeg','-y','-loglevel','error',*a],check=True)
run(['-f','lavfi','-i',f'anullsrc=r={sr}:cl=mono','-t',str(PAUZE),f'{WD}/sil.wav'])
run(['-f','lavfi','-i',f'anullsrc=r={sr}:cl=mono','-t',str(LEAD),f'{WD}/lead.wav'])
with open(f'{WD}/a.txt','w') as f:
    f.write(f"file '{WD}/lead.wav'\n")
    for i,p in enumerate(parts):
        f.write(f"file '{p}'\n")
        if i<len(parts)-1: f.write(f"file '{WD}/sil.wav'\n")
stem=f'{WD}/stem.wav'
run(['-f','concat','-safe','0','-i',f'{WD}/a.txt','-af',f'apad,atrim=0:{totaal:.3f},afade=t=out:st={totaal-0.6:.2f}:d=0.6',stem])
# tekst-PNG's: klein, elegant, schaduw, geen blokken
fnt=ImageFont.truetype(AV,54,index=5)  # Avenir Next Medium
def tekst_png(txt,path,y0=1330,kleur=(255,255,255,255),font=fnt,spacing=78):
    im=Image.new('RGBA',(W,H),(0,0,0,0)); sh=Image.new('RGBA',(W,H),(0,0,0,0))
    d=ImageDraw.Draw(im); ds=ImageDraw.Draw(sh); y=y0
    for l in txt.split('\n'):
        bw=d.textlength(l,font=font); x=(W-bw)/2
        ds.text((x,y+3),l,font=font,fill=(0,0,0,200))
        parts=l.split('AYB')
        if len(parts)>1:
            d.text((x,y),parts[0],font=font,fill=kleur); x2=x+d.textlength(parts[0],font=font)
            d.text((x2,y),'AYB',font=font,fill=(232,184,72,255)); x3=x2+d.textlength('AYB',font=font)
            d.text((x3,y),parts[1],font=font,fill=kleur)
        else: d.text((x,y),l,font=font,fill=kleur)
        y+=spacing
    sh=sh.filter(ImageFilter.GaussianBlur(8)); out=Image.alpha_composite(sh,im); out.save(path)
cap_png=[]
for i,c in enumerate(caps):
    if c: p=f'{WD}/c{i}.png'; tekst_png(c,p); cap_png.append((i,p))
# eindbeeld: AYB groot met letterafstand + "Done. Quote sent."
im=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(im)
big=ImageFont.truetype(AV,150,index=2); small=ImageFont.truetype(AV,46,index=5); tiny=ImageFont.truetype(AV,30,index=5)
def spaced(d,txt,y,font,fill,sp):
    w=sum(d.textlength(ch,font=font) for ch in txt)+sp*(len(txt)-1); x=(W-w)/2
    for ch in txt: d.text((x,y),ch,font=font,fill=fill); x+=d.textlength(ch,font=font)+sp
spaced(d,'AYB',700,big,(232,184,72,255),40)
spaced(d,'AI AGENT',890,tiny,(255,255,255,200),14)
im.save(f'{WD}/eind_logo.png')
tekst_png('Done. Quote sent.',f'{WD}/eind_done.png',y0=1250,font=small)
# beeld: clips met kleurgrading + trage zoom + overvloeiers
D=0.6; n=len(clips); B=EIND_START+D; L=(B+(n-1)*D)/n
ins=[]; fc=[]
grade="eq=contrast=1.10:saturation=0.88:gamma=0.96:brightness=-0.02,colorbalance=rs=-0.04:bs=0.05:rh=0.06:gh=0.02:bh=-0.05,vignette=PI/4.5"
for i,(c,cx,ss) in enumerate(clips):
    ins+=['-ss',str(ss),'-t',f'{L:.3f}','-i',f'{R}/{c}']
    zoom_in = i%2==0
    z = f"1.0+0.06*on/{int(L*FPS)}" if zoom_in else f"1.06-0.06*on/{int(L*FPS)}"
    fc.append(f"[{i}:v]fps={FPS},scale=-2:{H*1.0:.0f},crop={W}:{H}:iw*{cx}-{W}/2+({W}/2)*0+0*0:0,setsar=1,"
              f"zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={W}x{H}:fps={FPS},{grade},format=yuv420p[v{i}]")
prev='v0'; off=0
for i in range(1,n):
    off+=L-D
    fc.append(f"[{prev}][v{i}]xfade=transition=fade:duration={D}:offset={off:.3f}[x{i}]"); prev=f'x{i}'
# zwart eindbeeld
eindL=totaal-EIND_START
ins+=['-f','lavfi','-t',f'{eindL+D:.3f}','-i',f'color=c=0x0b0b0c:s={W}x{H}:r={FPS}']; ci=n
fc.append(f"[{ci}:v]format=yuv420p[zw]")
fc.append(f"[{prev}][zw]xfade=transition=fade:duration={D}:offset={EIND_START-D:.3f}[body]")
# golflijn op eindbeeld
ins+=['-i',stem]; ai=n+1
fc.append(f"[{ai}:a]asplit[a1][a2]")
fc.append(f"[a2]showwaves=s=760x140:mode=cline:colors=0xE8B848:draw=full:rate={FPS}:scale=sqrt,format=rgba,fade=t=in:st={EIND_START:.2f}:d=0.5:alpha=1[wv]")
fc.append(f"[body][wv]overlay=(W-w)/2:1060:enable='gte(t,{EIND_START:.2f})'[b0]")
last='b0'; idx=ai+1
def overlay_png(p,a,b,fi=0.35,fo=0.35):
    global last,idx
    ins.extend(['-loop','1','-t',f'{totaal:.3f}','-framerate',str(FPS),'-i',p])
    fc.append(f"[{idx}:v]format=rgba,fade=t=in:st={a:.2f}:d={fi}:alpha=1,fade=t=out:st={b-fo:.2f}:d={fo}:alpha=1[p{idx}]")
    fc.append(f"[{last}][p{idx}]overlay=0:0[o{idx}]"); last=f'o{idx}'; idx+=1
for i,p in cap_png:
    a,b=tijden[i]; overlay_png(p,a-0.1,min(b+0.35,EIND_START))
overlay_png(f'{WD}/eind_logo.png',EIND_START+0.2,totaal+1,fi=0.8)
overlay_png(f'{WD}/eind_done.png',tijden[-1][0],totaal+1)
fc.append(f"[{last}]noise=alls=5:allf=t,format=yuv420p,fade=t=in:st=0:d=0.6[vout]")
run([*ins,'-filter_complex',';'.join(fc),'-map','[vout]','-map','[a1]','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-preset','medium',
     '-c:a','aac','-b:a','192k','-t',f'{totaal:.3f}','-movflags','+faststart',OUT])
print('klaar',OUT,round(totaal,1),'sec, eindbeeld vanaf',round(EIND_START,1))
