import cv2,os,numpy as np
c=cv2.VideoCapture(os.path.expanduser('~/Desktop/AYB-stock/cinematic/eindframe.mp4')); i=465; Y=1426
a=np.clip((np.arange(1920-Y)-2)/10,0,1)[:,None,None]
while True:
    ok,f=c.read()
    if not ok: break
    z=f[Y:].astype(np.float32); col=np.concatenate([z[:,:120],z[:,-120:]],1).mean(1); col=cv2.GaussianBlur(col.reshape(-1,1,3),(1,61),0).reshape(-1,1,3)
    f[Y:]=np.clip(z*(1-a)+(col+np.random.normal(0,1,(1920-Y,1080,1)))*a,0,255); cv2.imwrite(f'out/{i:04d}.png',f); i+=1
