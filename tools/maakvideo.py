import subprocess, os, wave, sys
from PIL import Image, ImageDraw, ImageFont
W,H=1080,1920
STEM=os.path.expanduser('~/Desktop/AYB-stock/stemmen/ayb-agent-stem/spreek.py')
PY=os.path.expanduser('~/.ayb-stem/bin/python')
R=os.path.expanduser('~/Desktop/AYB-stock/reeksen/timmerman-werkplaats')
WD=sys.argv[1]; OUT=sys.argv[2]; os.makedirs(WD,exist_ok=True)
zinnen=[("Your phone keeps ringing while you're on the job.","Your phone keeps ringing\nwhile you're on the job."),
 ("Quotes pile up.","Quotes pile up."),
 ("Invoices get paid late.","Invoices get paid late."),
 ("Not anymore.","Not anymore."),
 ("AYB answers your calls, books the job, and sends the quote.","AYB answers your calls,\nbooks the job\nand sends the quote."),
 ("Done. Quote sent.","Done. Quote sent.")]
PAUZE=0.55; LEAD=0.4
clips=['01-expert-carpenter-prepares-to-work-on-a-project-in.mp4','03-carpenter-drilling-a-screw-into-a-wooden-frame.mp4',
 '05-carpenter-expertly-removing-crooked-nails-from-a-w.mp4','08-carpenter-in-white-gloves-expertly-hammering-and-r.mp4',
 '06-carpenter-uses-a-jigsaw-to-cut-a-perfect-circle-in.mp4','04-man-building-a-wooden-frame-using-a-power-drill.mp4']
# 1. stem per zin
tijden=[]; t=LEAD; parts=[]
for i,(z,_) in enumerate(zinnen):
    f=f"{WD}/z{i}.wav"; subprocess.run([PY,'-I',STEM,z,f],check=True,stderr=subprocess.DEVNULL)
    with wave.open(f) as w: d=w.getnframes()/w.getframerate(); sr=w.getframerate()
    tijden.append((t,t+d)); parts.append(f); t+=d+PAUZE
totaal=t+0.8
# audio samenvoegen met stiltes
lst=f"{WD}/a.txt"; sil=f"{WD}/sil.wav"; lead=f"{WD}/lead.wav"
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','lavfi','-i',f'anullsrc=r={sr}:cl=mono','-t',str(PAUZE),sil],check=True)
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','lavfi','-i',f'anullsrc=r={sr}:cl=mono','-t',str(LEAD),lead],check=True)
with open(lst,'w') as f:
    f.write(f"file '{lead}'\n")
    for p in parts: f.write(f"file '{p}'\nfile '{sil}'\n")
stem=f"{WD}/stem.wav"
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',lst,'-af','apad=pad_dur=1','-t',str(totaal),stem],check=True)
# 2. ondertitels als PNG
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',68)
caps=[]
for i,(_,c) in enumerate(zinnen):
    im=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(im)
    lines=c.split('\n'); y=1180
    for l in lines:
        bw=d.textlength(l,font=font); x=(W-bw)/2
        d.rounded_rectangle([x-24,y-10,x+bw+24,y+82],18,fill=(0,0,0,150))
        kleur=(240,190,60,255) if ('Done' in l or 'AYB' in l) else (255,255,255,255)
        d.text((x,y),l,font=font,fill=kleur); y+=100
    p=f"{WD}/c{i}.png"; im.save(p); caps.append(p)
# logo/label boven
im=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(im); f2=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',44)
d.text((60,110),"AYB  AI AGENT",font=f2,fill=(240,190,60,255)); im.save(f"{WD}/label.png")
# 3. clips verdelen over de duur
n=len(clips); seg=totaal/n
inputs=[]; fc=[]
for i,c in enumerate(clips):
    inputs+=['-ss','0.5','-t',f'{seg:.3f}','-i',f'{R}/{c}']
    fc.append(f"[{i}:v]scale=-2:{H},crop={W}:{H}:{"iw*0.27" if i==0 else "(iw-ow)/2"}:0,setsar=1,fps=30,eq=saturation=1.05:contrast=1.04[v{i}]")
fc.append(''.join(f'[v{i}]' for i in range(n))+f"concat=n={n}:v=1:a=0[bg]")
ai=n; inputs+=['-i',stem]
fc.append(f"[{ai}:a]asplit[a1][a2]")
fc.append(f"[a2]showwaves=s=900x160:mode=cline:colors=0xF0BE3C:rate=30,format=rgba,colorkey=black:0.1:0.1[wv]")
fc.append(f"[bg][wv]overlay=(W-w)/2:1560[b0]")
last='b0'; idx=ai+1
inputs+=['-loop','1','-t',f'{totaal:.3f}','-i',f"{WD}/label.png"]
fc.append(f"[{last}][{idx}:v]overlay=0:0[l0]"); last='l0'; idx+=1
for i,p in enumerate(caps):
    a,b=tijden[i]; b=(totaal if i==len(caps)-1 else b+PAUZE*0.8)
    inputs+=['-loop','1','-t',f'{totaal:.3f}','-i',p]
    fc.append(f"[{last}][{idx}:v]overlay=0:0:enable='between(t,{a:.2f},{b:.2f})'[k{i}]"); last=f'k{i}'; idx+=1
subprocess.run(['ffmpeg','-y','-loglevel','error',*inputs,'-filter_complex',';'.join(fc),'-map',f'[{last}]','-map','[a1]',
 '-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-preset','medium','-c:a','aac','-b:a','160k','-t',f'{totaal:.3f}','-movflags','+faststart',OUT],check=True)
print('klaar',OUT,round(totaal,1),'sec')
