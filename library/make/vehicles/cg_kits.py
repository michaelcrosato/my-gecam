# cg_kits.py - what turns a plain car into a police car, taxi, touring car ...
from cg_core import *
def doorloop(s,a,b,z0=None,z1=None):
    """region of the body side between stations a and b, from sill to belt, as chart loop"""
    sh=s.sh; st=s.st; n=10; z0=z0 if z0 is not None else -1; ya,yb=st(a),st(b); z=np.linspace(s.S['sill']+.0,s.S['z_belt']-.03,n); A=sh.uq(np.full(n,ya),z); B=sh.uq(np.full(n,yb),z); A[0,1]=B[0,1]=-.01; A[-1,1]=B[-1,1]=sh.Hs*1.2; return np.vstack([A,B[::-1]])
def text_quads(M,node,mat,txt,P,right,up,h,sp=.62,n=None):
    """block lettering from boxes (race numbers, POLICE, TAXI): 5x7 dots merged into strokes"""
    F={'0':'01110 11011 11011 11011 11011 11011 01110','1':'00110 01110 00110 00110 00110 00110 01111','2':'11110 00011 00011 01110 11000 11000 11111','3':'11110 00011 00011 01110 00011 00011 11110','4':'11011 11011 11011 11111 00011 00011 00011','5':'11111 11000 11000 11110 00011 00011 11110','6':'01110 11000 11000 11110 11011 11011 01110','7':'11111 00011 00011 00110 00110 01100 01100','8':'01110 11011 11011 01110 11011 11011 01110','9':'01110 11011 11011 01111 00011 00011 01110',
     'A':'01110 11011 11011 11111 11011 11011 11011','C':'01111 11000 11000 11000 11000 11000 01111','E':'11111 11000 11000 11110 11000 11000 11111','I':'01110 01110 01110 01110 01110 01110 01110','L':'11000 11000 11000 11000 11000 11000 11111','O':'01110 11011 11011 11011 11011 11011 01110','P':'11110 11011 11011 11110 11000 11000 11000','T':'11111 00110 00110 00110 00110 00110 00110','X':'11011 11011 01110 00110 01110 11011 11011','F':'11111 11000 11000 11110 11000 11000 11000','R':'11110 11011 11011 11110 11110 11011 11011','B':'11110 11011 11011 11110 11011 11011 11110','U':'11011 11011 11011 11011 11011 11011 01110','S':'01111 11000 11000 01110 00011 00011 11110','M':'10001 11011 11111 11111 10101 10001 10001','N':'10001 11001 11101 11111 10111 10011 10001',' ':'00000 '*7}
    d=h/7; w=sp*h; x0=-(len(txt)*w)/2+w*.1; n=np.cross(right,up) if n is None else np.asarray(n,float)
    for ch in txt:
        rows=F[ch].split(); cell=w*.82/5
        for j,r in enumerate(rows):
            i=0
            while i<5:
                if r[i]=='1':
                    k=i
                    while k<5 and r[k]=='1': k+=1
                    a,b=x0+i*cell,x0+k*cell; t,u=h/2-j*d,h/2-(j+1)*d; yield a,b,u,t; i=k
                else: i+=1
        x0+=w
def label(s,node,mat,txt,sta,z,h,sp=.62,off=.0022,sides=(1,-1)):
    """text on both body sides, readable from outside, lying on the curved surface"""
    sh=s.sh
    for sd in sides:
        for a,b,z0,z1 in text_quads(None,None,None,txt,None,(1,0,0),(0,0,1),h,sp):
            # right side of the car: text runs from front to back = +u ; left side: from back to front
            y=[s.st(sta)-(c) if sd<0 else s.st(sta)+c for c in(a,b)]; y=[s.st(sta)+(-c if sd>0 else c)*-1*(1) for c in(a,b)] if False else [s.st(sta)+(c if sd>0 else -c) for c in(a,b)]
            q=sh.uq([y[0],y[1],y[1],y[0]],[z+z0,z+z0,z+z1,z+z1]); P=sh.P(q,off); N=sh.N(q)
            if sd<0: P=P*[-1,1,1]; N=N*[-1,1,1]
            s.M.add(node,mat,P,N,[(0,1,2),(0,2,3)])
def lightbar(s,y,z,w=1.12,style='bar',cols=('lens_red','lens_blue')):
    """full-width roof bar: red left, blue right, clear middle (loudspeaker)"""
    M=s.M; rbox(M,'lightbar','trim',(0,y,z+.018),(w+.03,.27,.030),.008,1)
    for sd,nm,m in((-1,'lamp_beacon_l',cols[0]),(1,'lamp_beacon_r',cols[1])): rbox(M,nm,m,(sd*w*.325,y,z+.085),(w*.35,.25,.105),.022,1); s.at['at_beacon_'+nm[-1]]=[np.array([sd*w*.325,y,z+.09])]
    rbox(M,'lightbar','lens_white' if style=='bar' else 'brightwork',(0,y,z+.080),(w*.29,.24,.095),.018,1)
    for x in(-w*.40,w*.40): box(M,'lightbar','brightwork',(x,y,z-.004),(.03,.20,.03))
def apply(s):
    S=s.S; M=s.M; st=s.st; K=S.get('kit',[]); g=s.g
    if S.get('twotone'):   # broad light band low on the body, as on American pickups
        sh=s.sh; u=np.linspace(sh.uF[1]*.9,sh.L-.0,30); s.regions.append((np.vstack([np.stack([u,np.full(30,.20*sh.Hs)],1),np.stack([u,np.full(30,.545*sh.Hs)],1)[::-1]]),'paint2'))
    if S.get('spoiler')=='lip':   # low boot spoiler that follows the plan curve of the tail
        n=15; w=float(s.hw(s.sR+.10))*.86; X=np.linspace(-w,w,n); k=np.abs(X)/w; y=s.sR+.045+.12*k**3; z=np.array([float(s.T(abs(x),q)) for x,q in zip(X,y)]); h=.050*(1-k**6)+.004; o=np.ones(n)
        P=np.stack([np.stack([X,y+.085,z+.001],1),np.stack([X,y+.012,z+h],1),np.stack([X,y-.018,z+h-.004],1),np.stack([X,y-.012,z+.0],1)],1); N=np.stack([np.tile([0,.50,.86],(n,1)),np.tile([0,.25,.97],(n,1)),np.tile([0,-.98,.2],(n,1)),np.tile([0,-1.,0],(n,1))],1); gridmesh(M,'body','paint',P,N); box(M,'lamp_brake','lens_red',(0,y[n//2]-.0195,z[n//2]+.026),(.28,.005,.016),faces='yZz'); s.at['at_brake_top']=[np.array([0,y[n//2]-.03,z[n//2]+.03])]
    if S.get('wing')=='gt':   # body-coloured boot wing on two feet
        y=s.sR+.10; w=1.40; X=np.linspace(-w/2,w/2,13); z=np.array([float(s.T(abs(x),y)) for x in X]); k=(np.abs(X)/(w/2)); top=float(s.T(0,y))+.115; Z=top-.105*np.clip((k-.80)/.20,0,1)**2; o=np.ones(13); P=np.stack([np.stack([X,o*(y+.10),Z-.004],1),np.stack([X,o*(y+.02),Z+.012],1),np.stack([X,o*(y-.10),Z+.022],1),np.stack([X,o*(y-.105),Z+.008],1),np.stack([X,o*(y),Z-.010],1)],1); n_=[(0,.7,.3),(0,.1,1),(0,-.2,.98),(0,-1,-.1),(0,0,-1)]; gridmesh(M,'body','paint',P,np.tile(np.array(n_,float)[None],(13,1,1)),False,True)
        for x in(-.40,.40): rbox(M,'body','paint',(x,y-.01,float(s.T(abs(x),y))+.05),(.05,.12,.12),.015,1)
        box(M,'lamp_brake','lens_red',(0,y-.107,top+.014),(.30,.005,.014),faces='yZz')
    elif S.get('wing'):
        y=s.sR+.02; z=float(s.T(0,y))+.16; w=1.36; pr=roundpoly([(-.12,-.010),(.12,.012),(.12,.024),(0,.030),(-.12,.004)],.006,1); X=np.linspace(-w/2,w/2,2); extrude(M,'body','paint' if S.get('bare') else 'paint2',pr,(-w/2,y,z),(0,1,0),(0,0,1),(1,0,0),w)
        for x in(-w/2,w/2): box(M,'body','paint' if S.get('bare') else 'paint2',(x,y,z-.02),(.008,.28,.12))
        for x in(-.42,.42): box(M,'body','trim',(x,y,z-.085),(.012,.12,.17))
    if 'police' in K:
        a,b=S['door_front'],S['pillars']['B']; s.regions.append((doorloop(s,S['door_front'],S['door_rear']-.02),'paint2')); ro=st(S['pillars']['B']-.10); zr=float(s.Tr(0,ro)); jp=S.get('policekit')=='jp'; lightbar(s,ro,zr+.015,1.0 if jp else 1.12,cols=('lens_red','lens_red') if jp else ('lens_red','lens_blue'))
        label(s,'body','paint','POLICE',(a+b)/2,.695,.125,.72); 
        # push bar, spotlight, aerials
        y=s.yF+.085
        for x in(-.30,.30) if not jp else (): rbox(M,'body','trim',(x,y,.60),(.045,.030,.50),.010,1); box(M,'body','trim',(x,y-.05,.44),(.03,.10,.05))
        for z in(.50,.78) if not jp else (): rbox(M,'body','trim',(0,y+.004,z),(.62,.022,.045),.008,1)
        A=g.P([[g.uF[1]+.02,.05*g.Hs]],.03)[0]*[-1,1,1]+[-.05,.05,.055]
        if not jp: lathe(M,'body','chrome',[(.0,-.10),(.045,-.085),(.068,-.03),(.070,.0)][::-1],A,'y',14); lathe(M,'lamp_spot','lens_head',[(.066,.0),(0,.004)],A,'y',14); s.at['at_spot']=[A+[0,.02,0]]
        for x,yy,h in((.38,st(S['roofe']-.25),.62),(-.30,s.sR+.35,.85)): z=float(s.Tr(abs(x),yy)) if yy>st(S['blb']) else float(s.T(abs(x),yy)); tube(M,'body','trim',[(x,yy,z-.01),(x,yy-.02,z+h*.5),(x,yy-.06,z+h)],[.005,.0025,.0015],5)
    if 'taxi' in K and S.get('taxiband'):
        sh=s.sh; u=np.linspace(0,sh.L,50); s.regions.append((np.vstack([np.stack([u,np.full(50,.30*sh.Hs)],1),np.stack([u,np.full(50,.62*sh.Hs)],1)[::-1]]),'paint2')); S['paint2']=S['taxiband']
    if 'taxi' in K:
        ro=st(S['pillars']['B']-.15); z=float(s.Tr(0,ro)); rbox(M,'lamp_sign','sign',(0,ro,z+.085),(.46,.16,.13),.022,1); s.at['at_sign']=[np.array([0,ro,z+.09])]; box(M,'body','trim',(0,ro,z+.012),(.40,.12,.03))
        for sg in(1,-1):
            for a,b,z0,z1 in text_quads(None,None,None,'TAXI',None,None,None,.085,.72,(0,sg,0)): x0,x1=(-a,-b) if sg>0 else (a,b); M.add('body','gap',[(x0,ro+sg*.082,z+.085+z0),(x1,ro+sg*.082,z+.085+z0),(x1,ro+sg*.082,z+.085+z1),(x0,ro+sg*.082,z+.085+z1)],[(0,sg,0)]*4,[(0,1,2),(0,2,3)])
        sh=s.sh; n=30 if not S.get('taxiband') else 0; a0,a1=S['axF']+.42,S['axF']+S['WB']-.42; w=(a1-a0)/max(1,n)
        for i in range(n):
            for j in(0,1):
                if (i+j)%2: 
                    z=.60+j*.036; q=sh.uq([st(a0+i*w),st(a0+(i+1)*w)]*1+[st(a0+(i+1)*w),st(a0+i*w)],[z,z,z+.036,z+.036]); M.add('body','gap',sh.P(q,.0125),sh.N(q),[(0,1,2),(0,2,3)],True)
        label(s,'body','gap','TAXI',(S['door_front']+S['pillars']['B'])/2,.80,.11,.72)
    if 'race' in K:
        n=S['number']; sta=(S['door_front']+S['door_rear'])/2; z=.60; sh=s.sh; bare=S.get('bare',False)   # bare: the engine paints stripes, sponsors and numbers
        if bare: pass
        elif 'stock' not in K: q=[(sta+.27*math.cos(a),z+.205*math.sin(a)) for a in np.linspace(0,2*math.pi,25)[:-1]]; l=sh.uq([st(a) for a,_ in q],[b for _,b in q]); s.regions.append((l,'white')); label(s,'body','gap',n,sta,z,.27,.62)
        else: label(s,'body','white',n,sta,.60,.42,.66)
        # stripe along the body and over bonnet / roof
        u=np.linspace(sh.uF[1]*.4,sh.L-.05,40); z0,z1=(.20,.36) if 'stock' not in K else (.10,.30); (lambda r: None if bare else s.regions.append(r))((np.vstack([np.stack([u,np.full(40,z0*sh.Hs)],1),np.stack([u,np.full(40,z1*sh.Hs)],1)[::-1]]),'paint2'))
        yF,yR=s.sF,s.sR; (lambda r: None if bare else s.capreg.append(r))((np.array([(.16,yF+.1),(.34,yF+.1),(.34,yR-.1),(.16,yR-.1)]),'paint2'))
        # roll cage
        W=S['wroof']-.05; zt=S['z_ws']-.06; yb=st(S['pillars']['B'])-.08; ya=st(S['wst'])-.02; wb=S['W']/2-.20; zf=S['sill']+.10; r=.019; m='white' if 'stock' in K else 'brightwork'
        hoop=[(-wb,yb,zf),(-wb,yb,.80),(-W,yb,zt),(W,yb,zt),(wb,yb,.80),(wb,yb,zf)]; tube(M,'interior',m,resample(hoop,.3),r,6)
        for sg in(-1,1):
            tube(M,'interior',m,resample([(sg*W,yb,zt),(sg*W,ya,zt),(sg*(wb+.02),st(S['cowl'])-.12,S['z_cowl']-.05),(sg*wb,st(S['cowl'])-.10,zf)],.35),r,6); tube(M,'interior',m,[(sg*W*.9,yb,zt-.02),(sg*(wb-.15),st(S['blb'])+.05,S['z_deck']-.10)],r,6); tube(M,'interior',m,[(sg*wb,yb,.52),(sg*wb,st(S['cowl'])-.12,.42)],r,6)
        tube(M,'interior',m,[(-wb,yb,zf+.05),(W*.95,yb,zt-.03)],r,6)
        if 'stock' in K:
            y=s.sR+.015; X=np.linspace(-.74,.74,7); z=np.array([float(s.T(abs(x),y)) for x in X]); A=np.stack([X,0*X+y,z-.005],1); B=np.stack([X,0*X+y-.05,z+.15],1); n1=np.tile([0,.95,.3],(7,1)); strip(M,'body','paint' if bare else 'paint2',A,B,n1,n1); strip(M,'body','trim',A-[0,.004,0],B-[0,.004,0],-n1,-n1)
            for x0 in(.14,.42): pass
            sh=s.sh; l=s.rectF(0,.52,.27,.36,.02); s.recess(l,.05,'trim','dark')   # radiator opening
            # window net
            q=g.uq([st(S['cowl']+.30)],[S['z_belt']+.1]); 
            # painted-on lamps and grille, sponsor blocks (fictional)
            for x0,x1,z0,z1,m in((.46,.76,.52,.62,'white'),(0,.40,.47,.585,'gap')): l=s.rectF(x0,x1,z0,z1,.012); patch(M,sh,'body',m,l,off=.002,step=(.1,.08),dmin=.03)
            for x0,x1,m in((.42,.74,'lens_red'),): l=s.rectF(x0,x1,.60,.70,.012,'R'); patch(M,sh,'body',m,l,off=.002,step=(.1,.08),dmin=.03)
            if not bare: label(s,'body','white','PISTON',4.45,.62,.13,.66)
    if 'bus' in K:
        sh=s.sh; H=g.Hs; W=S['W']/2; L=S['L']
        for a,b,m in((.70,.80,'paint2'),(.84,.875,'paint2')): u=np.linspace(0,sh.L,50); s.regions.append((np.vstack([np.stack([u,np.full(50,a*sh.Hs)],1),np.stack([u,np.full(50,b*sh.Hs)],1)[::-1]]),m))
        # doors: right side only, tall dark glass leaves
        for a,b in((.62,1.66),(6.62,7.72)):
            for i in(0,1):
                y0,y1=st(a+(b-a)*(i/2)+.03),st(a+(b-a)*((i+1)/2)-.03); l=sh.uq([y0,y1,y1,y0],[.52,.52,1.24,1.24]); l=roundpoly(l,.03,2); patch(M,sh,'body','glass_dark',l,off=.004,step=(.2,.3),mirror=False); bead(M,sh,'body','rubber',l,.03,.012,closed=True,mirror=False,prof=LIGHT)
            ribbon(M,sh,'body','gap',sh.uq([st(a),st(a)],[.36,1.28]),.012,.0015,mirror=False); ribbon(M,sh,'body','gap',sh.uq([st(b),st(b)],[.36,1.28]),.012,.0015,mirror=False)
        # destination sign, cab roof markers, roof hatches, fluorescent tubes, seats, poles
        u1=g.uF[0]+.02; l=roundpoly([(0,.80*H),(u1,.80*H),(u1,.925*H),(0,.925*H)],[0,.02,.02,0],2); patch(M,g,'body','gap',l,off=.003,step=(.2,.2)); yy=g.P([[0,.8625*H]],.008)[0]
        for a,b,z0,z1 in text_quads(None,None,None,'42 CENTRAL',None,None,None,.125,.80,(0,1,0)): M.add('lamp_sign','lens_amber',[(-a,yy[1],yy[2]+z0),(-b,yy[1],yy[2]+z0),(-b,yy[1],yy[2]+z1),(-a,yy[1],yy[2]+z1)],[(0,1,0)]*4,[(0,1,2),(0,2,3)])
        s.at['at_sign']=[yy]; 
        for x in(-.9,-.15,0,.15,.9): p=g.P([[abs(x),.985*g.vA(np.array([abs(x)]))[0]*H]],.01)[0]; rbox(M,'lamp_marker','lens_amber',(math.copysign(p[0],x) if x else 0,p[1],p[2]+.01),(.09,.03,.035),.008,1)
        for a in(3.2,8.4): rbox(M,'body','paint',(0,st(a),S['H']+.03),(.75,.75,.08),.03,1)
        zf=.80; zr=S['H']-.16
        for x in(-.62,.62):
            for i in range(7): y=st(1.75+i*1.36); box(M,'lamp_cabin','lens_white',(x,y-.55,zr),(.10,1.15,.03),faces='zxXyY')
        s.at['at_cabin_1']=[np.array([0,st(3.),zr-.1])]; s.at['at_cabin_2']=[np.array([0,st(6.),zr-.1])]; s.at['at_cabin_3']=[np.array([0,st(9.),zr-.1])]
        for i in range(12):
            a=2.0+i*.76
            for sg in(-1,1):
                if a>L-.7 or (sg>0 and 6.3<a<8.0): continue
                x=sg*(W-.55); rbox(M,'interior','cloth',(x,st(a),zf+.42),(.86,.42,.08),.03,1); rbox(M,'interior','cloth',(x,st(a+.23),zf+.72),(.86,.07,.56),.03,1,rotm('X',9)); box(M,'interior','brightwork',(x,st(a+.05),zf+.19),(.5,.05,.38),faces='xXyY')
            if i%2==0: [tube(M,'interior','brightwork',[(sg*.42,st(a+.2),zf+.9),(sg*.42,st(a+.2),zr+.02)],.017,6,caps=False) for sg in(-1,1)]
        for x in(-.42,.42): tube(M,'interior','brightwork',[(x,st(1.7),zr-.14),(x,st(L-.6),zr-.14)],.016,6)
        s.at['at_cam_cabin']=[np.array([.2,st(1.75),2.35])]
    if 'fire' in K:
        sh=s.sh; W=S['W']/2; L=S['L']; u=np.linspace(0,sh.L,40); s.regions.append((np.vstack([np.stack([u,np.full(40,.44*sh.Hs)],1),np.stack([u,np.full(40,.52*sh.Hs)],1)[::-1]]),'paint2'))
        zt=2.36; a0,a1=3.55,L-.18; z0=1.385; w=W*.985
        # pump panel between cab and body
        ya,yb=st(2.86),st(3.50); rbox(M,'body','alu',(0,(ya+yb)/2,(z0+2.05)/2),(2*w-.06,ya-yb,2.05-z0),.015,1)
        for i in range(4):
            for j in range(2): x=w-.028; y=ya-.10-i*.145; z=1.86-j*.20; lathe(M,'body','chrome',[(.052,0),(.052,.012),(.044,.014)],(x,y,z),'x',14,mirror=True); lathe(M,'body','white',[(.044,.010),(0,.010)],(x,y,z),'x',14,mirror=True)
        for i in range(3): y=ya-.14-i*.19; lathe(M,'body','chrome',[(.065,0),(.065,.10),(.045,.115),(0,.115)],(w-.03,y,1.50),'x',12,mirror=True)
        # body: compartments with roll-up doors, hose bed, ladders
        rbox(M,'body','paint',(0,(st(a0)+st(a1))/2,(z0+zt)/2),(2*w,a1-a0,zt-z0),.03,2)
        for a,b in((3.68,4.75),(4.85,7.10),(7.20,8.10)):
            rbox(M,'body','brightwork',(w+.003,(st(a)+st(b))/2,1.86),(.012,b-a,.80),.004,1,mirror=True); n=14
            for i in range(n): box(M,'body','alu',(w+.011,(st(a)+st(b))/2,1.50+.74*(i+.5)/n),(.006,b-a-.06,.74/n-.010),mirror=True,faces='XzZ')
        box(M,'body','bed',(0,(st(a0+.2)+st(a1-.1))/2,zt+.002),(1.5,a1-a0-.4,.01),faces='Z')
        for i in range(9): x=-.62+i*.155; tube(M,'body','paint2' if i%2 else 'sign',resample([(x,st(a0+.3),zt+.05),(x,st(a1-.15),zt+.05)],1.),.055,6)
        for dx,z in((0,zt+.02),):
            x=w-.16
            for q in(-.17,.17): rbox(M,'body','alu',(x+q*0+.0,(st(a0+.1)+st(a1-.1))/2,z+.10+q+.12),(.035,a1-a0-.3,.07),.01,1,mirror=True)
            for i in range(13): tube(M,'body','alu',[(x,st(a0+.3+i*.33),z+.07),(x,st(a0+.3+i*.33),z+.38)],.014,5,mirror=True,caps=False)
        # tailboard, grab rails, roof bar, siren
        rbox(M,'body','alu',(0,s.sR-.12,.62),(2.2,.30,.05),.015,1); [tube(M,'body','chrome',[(x,s.sR-.04,1.0),(x,s.sR-.04,2.2)],.016,6,mirror=True) for x in(.95,)]
        ro=st(1.0); zr=float(s.Tr(0,ro)); lightbar(s,ro,zr+.02,1.55); s.at['at_siren']=[np.array([.55,s.yF-.10,.72])]; lathe(M,'body','chrome',[(.02,-.16),(.07,-.12),(.10,-.02),(.10,0)][::-1],(.55,s.yF-.06,.76),'y',14); lathe(M,'body','trim',[(.095,-.01),(0,-.01)],(.55,s.yF-.06,.76),'y',14)
        for x in(-.8,.8): rbox(M,'lamp_beacon_'+('l' if x<0 else 'r'),'lens_red' if x<0 else 'lens_blue',(x,s.sR+.18,zt+.10),(.16,.16,.16),.05,1)
        label(s,'body','white','FIRE',3.9,1.17,.24,.72); label(s,'body','white','17',1.08,1.16,.17,.66)
    if 'ambulance' in K:
        sh=s.sh; u=np.linspace(0,sh.L,40); s.regions.append((np.vstack([np.stack([u,np.full(40,.44*sh.Hs)],1),np.stack([u,np.full(40,.62*sh.Hs)],1)[::-1]]),'paint2')); y0,y1=st(1.75),st(S['L']-.18); z=S['H']-.09
        rbox(M,'body','paint',(0,(y0+y1)/2,z+.19),(1.62,y0-y1,.46),.11,2,taper=lambda u,v: v*np.stack([1-.05*np.clip(u[:,2],-1,1),1-.015*np.clip(u[:,2],-1,1),np.ones(len(v))],1)); lightbar(s,y0-.30,z+.43,1.25)
        for x in(-.62,.62): nm='lamp_beacon_'+('l' if x<0 else 'r'); m='lens_red' if x<0 else 'lens_blue'; rbox(M,nm,m,(x,y1-.015,z+.24),(.22,.05,.12),.015,1); [rbox(M,nm,m,(math.copysign(.80,x),yy,z+.24),(.05,.20,.11),.015,1) for yy in(y0-.35,y1+.35)]
        label(s,'body','paint','AMBULANCE',3.45,.80,.135,.70)
