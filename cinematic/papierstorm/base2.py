import cv2
c=cv2.VideoCapture('slow96.mp4')
for i in range(291,465):
    c.set(1,round((4.4-0.25*(i/30-9.7))*96)); ok,f=c.read(); assert ok
    cv2.imwrite(f'base/{i:04d}.png',f,[cv2.IMWRITE_PNG_COMPRESSION,1])
