import cv2
def src(t):
    if t<6: return 0.6*t
    if t<8: return 3.6+0.4*(t-6)
    if t<9.7: return 4.4
    return 4.4+0.36*(t-9.7)
c=cv2.VideoCapture('slow96.mp4'); n=int(c.get(7)); k=-1; fr=None
for i in range(465):
    want=min(n-1,round(src(i/30)*96))
    while k<want:
        ok,f=c.read()
        if not ok: break
        fr=f; k+=1
    cv2.imwrite(f'base/{i:04d}.png',fr,[cv2.IMWRITE_PNG_COMPRESSION,1])
print(n,'klaar')
