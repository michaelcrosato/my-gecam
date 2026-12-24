# gauges.py - draws 80s/90s instrument clusters and number plates (PIL). usage: python gauges.py outdir
# Every cluster is 512x192; gauge centres/radii/angles are written to gauges.json so that the needles sit exactly right.
import sys,os,json,math,random
from PIL import Image,ImageDraw,ImageFont,ImageFilter
SS=4
def font(sz,bold=True):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/liberation/LiberationSansNarrow-Bold.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f,sz)
    return ImageFont.load_default()
def dial(d,cx,cy,r,a0,a1,vals,minor,col,red=None,lab=None,fs=.20,labels=True,sub=None):
    """a0,a1 in degrees counter-clockwise from 12 o'clock (three.js rotation.z convention)"""
    p=lambda a,q: (cx-math.sin(math.radians(a))*q,cy-math.cos(math.radians(a))*q); n=len(vals)-1; f=font(int(r*fs))
    if red: 
        for i in range(24): a=red[0]+(red[1]-red[0])*i/24; b=red[0]+(red[1]-red[0])*(i+1)/24; d.line([p(a,r*.95),p(b,r*.95)],fill=(200,30,20),width=int(r*.07))
    for i in range(n*minor+1):
        a=a0+(a1-a0)*i/(n*minor); M=i%minor==0; d.line([p(a,r*.98),p(a,r*(.82 if M else .90))],fill=col,width=int(r*(.030 if M else .014)))
        if M and labels and vals[i//minor] is not None: x,y=p(a,r*.66); d.text((x,y),str(vals[i//minor]),font=f,fill=col,anchor='mm')
    if lab: d.text((cx,cy+r*.36),lab,font=font(int(r*.13)),fill=col,anchor='mm')
    if sub: d.text((cx,cy-r*.32),sub,font=font(int(r*.12)),fill=col,anchor='mm')
def cluster(style):
    W,H=512*SS,192*SS; bg=(9,9,10); im=Image.new('RGB',(W,H),bg); d=ImageDraw.Draw(im); G={}
    def add(k,cx,cy,r,a0,a1,v0,v1,unit): G[k]=dict(c=[cx/W,1-cy/H],r=r/H,a0=a0,a1=a1,v0=v0,v1=v1,unit=unit)
    def ring(cx,cy,r,c=(60,60,62)): d.ellipse([cx-r,cy-r,cx+r,cy+r],outline=c,width=int(r*.03))
    white=(226,226,214); 
    if style in('jp','sport'):
        col=white if style=='jp' else (240,150,40); c1=(152*SS,98*SS); c2=(330*SS,98*SS); r=80*SS
        for c in(c1,c2): ring(*c,r*1.04)
        dial(d,*c1,r,130,-130,[0,1,2,3,4,5,6,7,8],5,col,red=(-97.5+0,-130),lab='x1000 r/min'); dial(d,*c2,r,130,-130,[0,20,40,60,80,100,120,140,160,180],4,col,lab='km/h',fs=.165)
        add('tach',*c1,r,130,-130,0,8000,'rpm'); add('speed',*c2,r,130,-130,0,180,'km/h')
        for (cx,cy,k,a,b) in((44*SS,58*SS,'temp','C','H'),(44*SS,136*SS,'fuel','E','F')):
            q=34*SS; ring(cx,cy,q*1.05); dial(d,cx,cy,q,60,-60,[a,None,b],2,col,fs=.34,lab=k.upper()); add(k,cx,cy,q,60,-60,0,1,'')
        d.rectangle([330*SS-34*SS,138*SS,330*SS+34*SS,152*SS],fill=(25,25,26)); d.text((330*SS,145*SS),'0 8 4 6 1 7',font=font(11*SS),fill=white,anchor='mm'); wx=452*SS
    elif style=='us':
        col=(232,232,220); c=(256*SS,120*SS); r=104*SS   # wide shallow speedometer arc in the middle, small gauges beside it
        d.rounded_rectangle([140*SS,8*SS,372*SS,182*SS],8*SS,outline=(70,70,72),width=2*SS); dial(d,*c,r,80,-80,[0,10,20,30,40,50,60,70,80,85],2,col,fs=.125,lab='MPH'); add('speed',*c,r,80,-80,0,85,'mph')
        for i,(cx,cy,k,a,b) in enumerate(((62*SS,62*SS,'fuel','E','F'),(62*SS,140*SS,'temp','C','H'))): q=44*SS; dial(d,cx,cy,q,60,-60,[a,None,b],3,col,fs=.30,lab=k.upper()); d.rounded_rectangle([cx-52*SS,cy-46*SS,cx+52*SS,cy+28*SS],5*SS,outline=(70,70,72),width=SS); add(k,cx,cy,q,60,-60,0,1,'')
        d.rectangle([216*SS,146*SS,296*SS,162*SS],fill=(24,24,25)); d.text((256*SS,154*SS),'0 6 3 1 2 8',font=font(12*SS),fill=col,anchor='mm'); wx=440*SS
    elif style=='eu':
        col=white; c1=(170*SS,98*SS); c2=(345*SS,98*SS); r=78*SS
        dial(d,*c1,r,125,-125,[0,20,40,60,80,100,120,140,160,180,200],2,col,lab='km/h',fs=.155); dial(d,*c2,r,125,-125,[0,1,2,3,4,5,6,7],4,col,red=(-89.3,-125),lab='1/min x 1000'); add('speed',*c1,r,125,-125,0,200,'km/h'); add('tach',*c2,r,125,-125,0,7000,'rpm')
        for(cx,cy,k,a,b) in((46*SS,60*SS,'fuel','0','1'),(46*SS,140*SS,'temp','C','H')): q=36*SS; dial(d,cx,cy,q,55,-55,[a,None,b],2,col,fs=.34,lab=k.upper()); add(k,cx,cy,q,55,-55,0,1,'')
        d.rectangle([136*SS,138*SS,204*SS,152*SS],fill=(25,25,26)); d.text((170*SS,145*SS),'1 2 7 5 0 3',font=font(11*SS),fill=white,anchor='mm'); wx=462*SS
    elif style=='race':
        col=(236,236,228); c=(256*SS,98*SS); r=84*SS; ring(*c,r*1.05,(120,120,122)); dial(d,*c,r,150,-120,[0,1,2,3,4,5,6,7,8,9],2,col,red=(-90,-120),lab='RPM x1000'); add('tach',*c,r,150,-120,0,9000,'rpm')
        for(cx,cy,k,a,b,l) in((62*SS,54*SS,'fuel','0','15','FUEL PSI'),(62*SS,142*SS,'temp','100','280','WATER F'),(450*SS,54*SS,'oilp','0','100','OIL PSI'),(450*SS,142*SS,'oilt','140','340','OIL F')): q=40*SS; ring(cx,cy,q*1.06,(120,120,122)); dial(d,cx,cy,q,125,-125,[a,None,None,b],3,col,fs=.24,lab=l); add(k,cx,cy,q,125,-125,0,1,'')
        wx=None
    if wx: # warning lamps (dark until lit)
        for i,(t,c) in enumerate((('BRAKE',(70,12,10)),('OIL',(70,12,10)),('BATT',(70,12,10)),('BELT',(70,12,10)),('HI-BEAM',(10,20,70)))): y=(24+i*32)*SS; d.rounded_rectangle([wx-30*SS,y,wx+30*SS,y+20*SS],3*SS,fill=(16,15,15)); d.text((wx,y+10*SS),t,font=font(11*SS),fill=c,anchor='mm')
    return im.resize((512,192),Image.LANCZOS),G
def aero():
    """light-aircraft panel, 768x384: the six basic flight instruments plus engine dials"""
    W,H=768*SS,384*SS; im=Image.new('RGB',(W,H),(34,35,37)); d=ImageDraw.Draw(im); G={}; col=(232,232,222); R=78*SS; X=[100*SS,270*SS,440*SS]; Y=[98*SS,276*SS]
    def add(k,cx,cy,r,a0,a1,v0,v1,unit): G[k]=dict(c=[cx/W,1-cy/H],r=r/H,a0=a0,a1=a1,v0=v0,v1=v1,unit=unit)
    def face(cx,cy,r): d.ellipse([cx-r*1.10,cy-r*1.10,cx+r*1.10,cy+r*1.10],fill=(14,14,15),outline=(70,70,72),width=int(r*.04)); [d.ellipse([cx+sx*r*1.02-4*SS,cy+sy*r*1.02-4*SS,cx+sx*r*1.02+4*SS,cy+sy*r*1.02+4*SS],fill=(90,90,92)) for sx in(-1,1) for sy in(-1,1)]; d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=(8,8,9))
    for x in X:
        for y in Y: face(x,y,R)
    x,y=X[0],Y[0]; dial(d,x,y,R,-20,-330,[None,40,60,80,100,120,140,160,180,200],2,col,lab='KNOTS',fs=.17); add('airspeed',x,y,R,-20,-330,20,200,'kt'); [d.arc([x-R*.93,y-R*.93,x+R*.93,y+R*.93],a,b,fill=c,width=int(R*.06)) for a,b,c in((-35,95,(40,140,60)),(95,150,(210,180,40)))]
    x,y=X[1],Y[0]; add('attitude',x,y,R,0,0,0,0,'')
    x,y=X[2],Y[0]; dial(d,x,y,R,0,-324,[0,1,2,3,4,5,6,7,8,9],5,col,lab='ALT x100 FT',fs=.20); add('altitude',x,y,R,0,-360,0,1000,'ft'); add('altitude_k',x,y,R*.62,0,-360,0,10000,'ft')
    x,y=X[0],Y[1]; d.text((x,y+R*.45),'2 MIN',font=font(int(R*.14)),fill=col,anchor='mm'); [d.line([(x+sx*R*.72,y+k*R*.0+0),(x+sx*R*.92,y)],fill=col,width=3*SS) for sx in(-1,1) for k in(0,)]; [d.line([(x+sx*R*.66,y+R*.26),(x+sx*R*.84,y+R*.34)],fill=col,width=3*SS) for sx in(-1,1)]; d.rounded_rectangle([x-R*.34,y+R*.58,x+R*.34,y+R*.74],4*SS,fill=(200,200,190)); d.ellipse([x-R*.07,y+R*.59,x+R*.07,y+R*.73],fill=(10,10,10)); add('turn',x,y,R,20,-20,-1,1,'std rate')
    x,y=X[1],Y[1]; add('heading',x,y,R,0,-360,0,360,'deg')
    x,y=X[2],Y[1]; dial(d,x,y,R,90,90-172,[0,5,10,15,20],5,col,fs=.17); dial(d,x,y,R,90,90+172,[None,5,10,15,20],5,col,fs=.17); d.text((x+R*.12,y),'x100 FPM',font=font(int(R*.12)),fill=col,anchor='mm'); add('vspeed',x,y,R,262,-82,-2000,2000,'ft/min')
    # engine: tachometer and four small ones
    x,y=640*SS,98*SS; face(x,y,R); dial(d,x,y,R,120,-120,[0,5,10,15,20,25,30,35],5,col,red=(-65,-68),lab='RPM x100',fs=.19); d.arc([x-R*.93,y-R*.93,x+R*.93,y+R*.93],-50,-26,fill=(40,140,60),width=int(R*.06)); add('rpm',x,y,R,120,-120,0,3500,'rpm')
    for i,(k,l) in enumerate((('fuel_l','FUEL L'),('fuel_r','FUEL R'),('oil_t','OIL T'),('oil_p','OIL P'))): x,y=(598+84*(i%2))*SS,(232+84*(i//2))*SS; q=35*SS; face(x,y,q); dial(d,x,y,q,60,-60,['E' if i<2 else 'C',None,'F' if i<2 else 'H'],3,col,lab=l,fs=.30); add(k,x,y,q,60,-60,0,1,'')
    # horizon strip (scroll map.offset.y for pitch) and compass card
    hz=Image.new('RGB',(256*2,512*2)); e=ImageDraw.Draw(hz); e.rectangle([0,0,512,512],fill=(58,110,168)); e.rectangle([0,512,512,1024],fill=(98,62,34)); e.line([(0,512),(512,512)],fill=(240,240,240),width=8)
    for a in range(-40,41,5):
        if a: y=512-a*8; w=90 if a%10==0 else 45; e.line([(256-w,y),(256+w,y)],fill=(240,240,240),width=4); (e.text((256+w+34,y),str(abs(a)),font=font(30),fill=(240,240,240),anchor='mm') if a%10==0 else None)
    cd=Image.new('RGB',(1024,1024),(8,8,9)); e=ImageDraw.Draw(cd)
    for i in range(72):
        a=math.radians(i*5); r1=500; r0=500-(50 if i%2==0 else 28); e.line([(512+math.sin(a)*r0,512-math.cos(a)*r0),(512+math.sin(a)*r1,512-math.cos(a)*r1)],fill=col,width=7)
        if i%6==0: t=Image.new('RGBA',(160,110),(0,0,0,0)); ImageDraw.Draw(t).text((80,55),{0:'N',90:'E',180:'S',270:'W'}.get(i*5,str(i//2)),font=font(84),fill=col+(255,),anchor='mm'); t=t.rotate(-i*5,expand=True,resample=Image.BICUBIC); cd.paste(t,(int(512+math.sin(a)*370-t.width/2),int(512-math.cos(a)*370-t.height/2)),t)
    return im.resize((768,384),Image.LANCZOS),hz.resize((256,512),Image.LANCZOS),cd.resize((256,256),Image.LANCZOS),G
def lenses(o):
    """small tileable lens textures (UV 1 = 40 mm) and one sealed-beam headlamp picture (UV 0..1 per lamp)"""
    import random; rnd=random.Random(4); W,H=192,128; im=Image.new('RGB',(W,H)); px=im.load()
    for y in range(H):
        for x in range(W):
            u,v=(x+.5)/W*2-1,(y+.5)/H*2-1; r=math.hypot(u*.95,v*1.05); base=.30+.50*max(0,1-r)**.7+.22*math.exp(-((u+.25)**2+(v+.35)**2)/.10)-.30*math.exp(-(u*u*9+v*v*16)); rib=(.90 if (x//6)%2 else 1.05)*(1.10 if abs(v)<.03 or abs(abs(v)-.5)<.02 else 1); edge=min(1,(1-abs(u))*14,(1-abs(v))*10); c=max(0,min(1,base*rib))*(.35+.65*edge); px[x,y]=tuple(int(255*min(1,c*k)) for k in(.97,.99,1.0))
    im.filter(ImageFilter.GaussianBlur(.7)).save(f'{o}/lens_head.png',optimize=True)
    for n,c,k in(('red',(176,10,12),.55),('amber',(222,104,8),.5),('white',(214,216,218),.35),('blue',(14,44,190),.5)):
        S=64; im=Image.new('RGB',(S,S)); px=im.load()
        for y in range(S):
            for x in range(S): a=abs((x%16)-7.5)/8; b=abs((y%16)-7.5)/8; f=1-k*max(a,b)**1.5+(.35*k if (x%16 in(6,7) and y%16 in(5,6)) else 0); px[x,y]=tuple(int(max(0,min(255,q*f))) for q in c)
        im.quantize(32).convert('RGB').save(f'{o}/lens_{n}.png',optimize=True)
def plate(fmt,txt):
    w,h={'us':(256,128),'jp':(256,128),'eu':(384,82)}[fmt]; S=4; im=Image.new('RGB',(w*S,h*S),(226,226,218)); d=ImageDraw.Draw(im)
    if fmt=='us': d.rounded_rectangle([3*S,3*S,(w-3)*S,(h-3)*S],10*S,outline=(30,40,110),width=2*S); d.text((w*S/2,h*S*.56),txt,font=font(54*S),fill=(24,34,104),anchor='mm'); d.text((w*S/2,16*S),'LIBERTY COUNTY',font=font(14*S),fill=(150,30,30),anchor='mm'); [d.ellipse([x*S-5*S,y*S-5*S,x*S+5*S,y*S+5*S],fill=(90,90,90)) for x in(36,220) for y in(12,)]
    elif fmt=='jp': d.text((w*S/2,24*S),'55  3 4',font=font(26*S),fill=(20,80,50),anchor='mm'); d.text((w*S/2+10*S,82*S),txt,font=font(74*S),fill=(20,80,50),anchor='mm')
    else: d.text((w*S/2,h*S/2),txt,font=font(62*S),fill=(15,15,15),anchor='mm')
    return im.resize((w,h),Image.LANCZOS)
if __name__=='__main__':
    o=sys.argv[1]; os.makedirs(o,exist_ok=True); J={}
    for s in('jp','us','eu','sport','race'): im,G=cluster(s); im.quantize(64).convert('RGB').save(f'{o}/gauges_{s}.png',optimize=True); J[s]=G
    im,hz,cd,G=aero(); im.quantize(128).convert('RGB').save(f'{o}/gauges_aero.png',optimize=True); hz.save(f'{o}/horizon.png',optimize=True); cd.quantize(32).convert('RGB').save(f'{o}/compass.png',optimize=True); J['aero']=G
    json.dump(J,open(o+'/gauges.json','w'),indent=1)
    lenses(o)
    for f,t in(('us','4KD 719'),('jp','28-46'),('eu','F428 KTX')): plate(f,t).quantize(32).convert('RGB').save(f'{o}/plate_{f}.png',optimize=True)
    print(J.keys())
