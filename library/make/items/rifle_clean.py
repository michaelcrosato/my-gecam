# Removes the hand-written graffiti (a film quote among it) from the rifle's textures and packs the model again. Ran once on library/items/rifle.glb; its unpacked textures (im0.png, im1.avif ...) lie in .work/rifle.
import cv2, numpy as np, json, os, struct, subprocess, sys
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../'); S=ROOT+'.work/rifle/'
def clean(src, polys, size_from=None, lift=26):
    im=cv2.imread(S+src); h,w=im.shape[:2]; area=np.zeros((h,w),np.uint8)
    for p in polys: cv2.fillPoly(area,[np.array([[x*w/960,y*h/960] for x,y in p],np.int32)],255)
    g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32); base=cv2.medianBlur(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),51).astype(np.float32)
    m=((g-base>lift)&(area>0)).astype(np.uint8)*255; m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((2,2),np.uint8)); m=cv2.dilate(m,np.ones((7,7),np.uint8))
    out=cv2.inpaint(im,m,5,cv2.INPAINT_TELEA); noise=np.random.default_rng(1).normal(0,2.2,(h,w,1)); k=(m>0)[...,None]; out=np.where(k,np.clip(out+noise,0,255),out).astype(np.uint8)
    cv2.imwrite(S+'clean_'+src,out); print(src,int((m>0).sum())); return m
m0=clean('im0.png',[[(120,170),(440,20),(425,165),(395,185),(390,285),(225,315),(120,315)],[(285,10),(440,10),(425,170),(285,130)],[(270,160),(395,150),(395,285),(270,285)],[(105,185),(225,185),(225,315),(105,315)]])
m3=clean('im3.png',[[(560,560),(640,500),(840,490),(840,600),(640,640),(560,640)]])
def rough(src,mask):
    im=cv2.imread(S+src); h,w=im.shape[:2]; m=cv2.resize(mask,(w,h),interpolation=cv2.INTER_NEAREST); cv2.imwrite(S+'clean_'+src,cv2.inpaint(im,m,3,cv2.INPAINT_TELEA))
for a,b in (('im2',m0),('im5',m3),('im1',m0),('im4',m3)):
    subprocess.run(['convert',S+a+'.avif',S+a+'.png'],check=True); rough(a+'.png',b)
for i in range(6): subprocess.run(['convert',S+f'clean_im{i}.png','-quality','62' if i in (0,3) else '58',S+f'new{i}.avif'],check=True)
f=ROOT+'library/items/rifle.glb'; b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); data=b[20+n+8:]
img={i['bufferView']:open(S+f'new{k}.avif','rb').read() for k,i in enumerate(j['images'])}
out=bytearray()
for k,v in enumerate(j['bufferViews']):
    e=v.get('extensions',{}).get('EXT_meshopt_compression'); t=e if e else v
    if t.get('buffer',0)!=0: continue
    d=img[k] if k in img else data[t.get('byteOffset',0):t.get('byteOffset',0)+t['byteLength']]
    while len(out)%8: out.append(0)
    t['byteOffset']=len(out); t['byteLength']=len(d); out+=d
while len(out)%4: out.append(0)
j['buffers'][0]['byteLength']=len(out); J=json.dumps(j,separators=(',',':')).encode(); J+=b' '*(-len(J)%4)
g=struct.pack('<4sII',b'glTF',2,12+8+len(J)+8+len(out))+struct.pack('<I4s',len(J),b'JSON')+J+struct.pack('<I4s',len(out),b'BIN\0')+bytes(out)
open(S+'rifle.glb','wb').write(g); print(len(b),'->',len(g))
