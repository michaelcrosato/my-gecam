# cg_interior.py - cockpit and cabin for cargen. Pivots: steering_wheel and needle_* turn with plain rotation.z in three.js.
from cg_core import *
import json,os
TEX=os.path.join(os.path.dirname(os.path.abspath(__file__)),'tex/')
def seat(M,x,y,z,mat='cloth',mat2='interior',w=.50,recl=20,head=True,bolster=.35,h=.60):
    """y,z = hip point. cushion, back and headrest with a bit of upholstery shape"""
    def cush(u,v): q=v.copy(); q[:,2]+=.022*np.clip(u[:,1],-1,1)+bolster*.05*np.abs(np.clip(u[:,0],-1,1))**3*(u[:,2]>0)-.010*(1-np.abs(u[:,1]).clip(0,1)**2)*(u[:,2]>0); return q
    rbox(M,'interior',mat2,(x,y+.10,z-.13),(w,.52,.15),.045,2,taper=cush); rbox(M,'interior',mat,(x,y+.115,z-.060),(w*.62,.45,.030),.014,1,taper=lambda u,v: v+np.stack([0*v[:,0],0*v[:,0],.020*u[:,1]],1))
    R=rotm('X',recl)
    def back(u,v): q=v.copy(); t=np.clip(u[:,2],-1,1); q[:,0]*=1-.14*np.clip(t,0,1)**2; q[:,1]+=.05*bolster*np.abs(np.clip(u[:,0],-1,1))**3*(u[:,1]>0)+.012*np.sin(t*2.2); return q
    c=np.array([x,y-.16,z-.10]); o=R@np.array([0,0,h/2+.02]); rbox(M,'interior',mat2,c+o,(w,.13,h),.045,2,R,taper=back); o=R@np.array([0,.062,h/2+.01]); rbox(M,'interior',mat,c+o,(w*.56,.022,h*.80),.010,1,R)
    if head:
        o=R@np.array([0,.01,h+.145]); rbox(M,'interior',mat,c+o,(.27,.085,.17),.035,2,R)
        for dx in(-.06,.06): a=c+R@np.array([dx,0,h-.02]); tube(M,'interior','brightwork',[a,a+R@np.array([0,0,.10])],.006,5)
def steering(M,style,R=.190,r=.0125,mat='wheelrim'):
    """in local axes: wheel plane = XZ, driver on the -Y side (glTF: XY plane, driver on +Z)"""
    n='steering_wheel'; a=np.linspace(0,2*math.pi,33)[:-1]; tube(M,n,mat,np.stack([R*np.sin(a),0*a,R*np.cos(a)],1),r,8,closed=True); d=.030
    def spoke(ang,w0,w1,m=mat,t=.014,r0=.03): # angle clockwise from 12 as the driver sees it
        A=math.radians(ang); u=np.array([math.sin(A),0,math.cos(A)]); v=np.array([math.cos(A),0,-math.sin(A)]); P=[u*r0-v*w0/2+[0,d-.012,0],u*r0+v*w0/2+[0,d-.012,0],u*(R-.004)+v*w1/2,u*(R-.004)-v*w1/2]; B=[p+np.array([0,t,0]) for p in P]; N=np.array([0,-1.,0]); M.add(n,m,P,[N]*4,[(0,1,2),(0,2,3)]); M.add(n,m,B,[-N]*4,[(0,1,2),(0,2,3)])
        for i,j in((1,2),(3,0)): s=nz((np.cross(P[j]-P[i],B[i]-P[i]))[None])[0]; s=s*np.sign(s@((P[i]+P[j])/2-sum(P)/4)); M.add(n,m,[P[i],P[j],B[j],B[i]],[s]*4,[(0,1,2),(0,2,3)])
    if style=='us': [spoke(q,.075,.05) for q in(100,-100)]; rbox(M,n,mat,(0,d-.022,-.012),(.20,.05,.105),.022,2); rbox(M,n,'chrome',(0,d-.049,-.010),(.035,.004,.035),.002,1)
    elif style=='jp': [spoke(q,.060,.042) for q in(97,-97)]; [spoke(q,.05,.036) for q in(150,-150)]; rbox(M,n,mat,(0,d-.022,-.018),(.165,.05,.135),.024,2); box(M,n,'gap',(0,d-.0475,.002),(.085,.002,.026),faces='y')
    elif style=='eu': [spoke(q,.055,.045) for q in(90,-90)]; [spoke(q,.045,.036) for q in(155,-155)]; rbox(M,n,mat,(0,d-.022,-.012),(.17,.05,.12),.02,2)
    else: # three-spoke sport wheel: bare spokes, round horn button
        [spoke(q,.045,.050,'brightwork' if style=='race' else 'trim',.006) for q in(90,-90,180)]; lathe(M,n,'trim',[(.052,.030),(.050,.004),(.036,-.004),(0,-.006)][::-1],(0,0,0),'y',20); box(M,n,'chrome',(0,-.0075,0),(.026,.002,.026),faces='y')
def needle(M,name,L,mat='needle'):
    w=.0022; P=[(-w,0,-L*.18),(w,0,-L*.18),(w*.45,0,L*.93),(-w*.45,0,L*.93)]; M.add(name,mat,P,[(0,-1,0)]*4,[(0,1,2),(0,2,3)]); a=np.linspace(0,2*math.pi,9)[:-1]; q=max(.0045,L*.11); M.add(name,'trim',[(q*math.cos(t),-.0012,q*math.sin(t)) for t in a],[(0,-1,0)]*8,[(0,i,i+1) for i in range(1,7)])
def build(s):
    S=s.S; M=s.M; st=s.st; c=st(S['cowl']); zc=S['z_cowl']; g=s.g; I=dict(seats='bucket',wheel='us',gauges='us',hpz=.52,hpy=S['cowl']+.90,floor=S['sill']+.07,dashdrop=0.,rear=True,binw=.46,tilt=24,cloth='cloth',xs=.36); I.update(S['interior'] if isinstance(S['interior'],dict) else {})
    sd=1 if S['rhd'] else -1; xs=sd*I['xs']; hy,hz=st(I['hpy']),I['hpz']; eye=np.array([xs,hy-.10,hz+.63]); wc=np.array([xs,hy+I.get('reach',.395),hz+I.get('wheelz',.335)]); W=float(s.gw(c-.2)); Wi=W-.035; bow=S['gbow']; zf=I['floor']; zd=zc-.012-I['dashdrop']; s.eye=eye
    # ---- dash: one section swept across the car, front edge follows the glass
    xw=float(g.base(g.uF[0])[0]); sec=roundpoly([(-.012,0),(-.27,-.010),(-.315,-.045),(-.285,-.085),(-.265,-.27),(-.19,-.36),(-.02,-.40)],[0,.05,.022,.02,.05,.05,0],3,False); X=np.linspace(-Wi,Wi,17); P=[]; dn=np.gradient(sec,axis=0); nn=nz(np.stack([dn[:,1],-dn[:,0]],1)); k=smooth(-.33,-.01,sec[:,0])
    for x in X: b=bow*min(1.4,abs(x)/xw)**2+.015; P.append(np.stack([np.full(len(sec),x),c+sec[:,0]-b*k-(.012 if abs(x)>Wi-.03 else 0),zd+sec[:,1]],1))
    P=np.array(P); N=np.stack([np.zeros(len(sec)),nn[:,0],nn[:,1]],1); N*=np.sign(N[1,2]) or 1; gridmesh(M,'interior','dash',P,np.repeat(N[None],len(X),0)); yf=c-.275; zz=lambda f: zd-f
    # defroster slot, demister grille line
    for x0,x1 in((-.42,-.06),(.06,.42)): M.add('interior','gap',[(x0,c-.075-bow*.1,zd+.003),(x1,c-.075-bow*.1,zd+.003),(x1,c-.055-bow*.1,zd+.003),(x0,c-.055-bow*.1,zd+.003)],[(0,0,1)]*4,[(0,1,2),(0,2,3)])
    def vent(x,z,w=.13,h=.055,y=yf-.004,n=4):
        rbox(M,'interior','trim',(x,y+.012,z),(w+.016,.03,h+.016),.006,1); box(M,'interior','gap',(x,y-.0035,z),(w,.002,h),faces='y'); T=rotm('X',-28)
        for i in range(n): box(M,'interior','trim',(x,y-.004,z-h/2+h*(i+.5)/n),(w-.004,.009,.0025),T,faces='yZz')
    vent(-Wi+.105,zz(.135)); vent(Wi-.105,zz(.135))
    # centre stack
    xc=0.; yb=yf-.030; rbox(M,'interior','dash',(xc,yb+.055,zz(.205)),(.30,.11,.29),.012,1); vent(xc-.068,zz(.105),.115,.048,yb-.003); vent(xc+.068,zz(.105),.115,.048,yb-.003)
    rbox(M,'interior','trim',(xc,yb-.002,zz(.185)),(.215,.012,.062),.003,1); box(M,'interior','gap',(xc,yb-.0092,zz(.176)),(.105,.002,.020),faces='y'); M.add('radio_display','lens_radio',[(xc-.048,yb-.0105,zz(.183)),(xc+.048,yb-.0105,zz(.183)),(xc+.048,yb-.0105,zz(.169)),(xc-.048,yb-.0105,zz(.169))],[(0,-1,0)]*4,[(0,1,2),(0,2,3)])
    for dx in(-.088,.088): lathe(M,'interior','brightwork',[(0,-.022),(.010,-.022),(.012,-.0),][::1],(xc+dx,yb-.006,zz(.185)),'y',10)
    for i in range(6): box(M,'interior','trim',(xc-.05+.02*i,yb-.012,zz(.203)),(.016,.008,.009),faces='yZz')
    rbox(M,'interior','trim',(xc,yb-.001,zz(.262)),(.225,.010,.058),.003,1)
    for i,f in enumerate((.25,.274)): box(M,'interior','gap',(xc-.01,yb-.0068,zz(f)),(.14,.002,.004),faces='y'); box(M,'interior','brightwork',(xc-.05+.06*i,yb-.013,zz(f)),(.010,.012,.010),faces='yZzxX')
    # glove box outline
    gx0,gx1=(-sd*.20,-sd*(Wi-.06)); z0,z1=zz(.255),zz(.165); 
    for a,b in(((gx0,z0),(gx1,z0)),((gx1,z0),(gx1,z1)),((gx1,z1),(gx0,z1)),((gx0,z1),(gx0,z0))): p,q=np.array(a),np.array(b); d=nz((q-p)[None])[0]*.0025; e=np.array([-d[1],d[0]]); f=lambda t: (t[0],yf+.0035-.10*(zz(.165)-t[1])*-.12-.004,t[1]); M.add('interior','gap',[f(p-e),f(q-e),f(q+e),f(p+e)],[(0,-1,0)]*4,[(0,1,2),(0,2,3)])
    # ---- instrument binnacle
    J=json.load(open(TEX+'gauges.json'))[I['gauges']]; gw,gh=.350,.350*192/512; bw,bh=I['binw'],.205; zb=zd-.040; tl=math.radians(14); yh=yf-.112
    out=roundpoly([(-bw/2,-bh/2),(bw/2,-bh/2),(bw/2-.012,bh/2),(-bw/2+.012,bh/2)],[.02,.02,.035,.035],4); inn=roundpoly([(-gw/2-.012,-gh/2-.012),(gw/2+.012,-gh/2-.012),(gw/2+.012,gh/2+.014),(-gw/2-.012,gh/2+.014)],.012,3); Q=lambda p,y: np.stack([xs+p[:,0],y+p[:,1]*-.10,zb+p[:,1]],1)
    def rn(p): e=np.roll(p,-1,0)-np.roll(p,1,0); return nz(np.stack([e[:,1],0*e[:,0],-e[:,0]],1))
    strip(M,'interior','dash',Q(out,yh),Q(out,yf+.13),rn(out),rn(out),True); v,T=cdt(out,[inn]); M.add('interior','trim',Q(v,yh),[(0,-1,0)]*len(v),T); strip(M,'interior','gap',Q(inn,yh),Q(inn,yh+.045),-rn(inn),-rn(inn),True)
    gy=yh+.036; o=np.array([xs,gy,zb]); up=np.array([0,math.sin(tl),math.cos(tl)]); nrm=np.array([0,-math.cos(tl),math.sin(tl)]); rx=np.array([1.,0,0]); G=[o-rx*gw/2-up*gh/2,o+rx*gw/2-up*gh/2,o+rx*gw/2+up*gh/2,o-rx*gw/2+up*gh/2]; quad(M,'gauges','gauges',G,nrm); s.S.setdefault('tex',{})['gauges']=TEX+'gauges_%s.png'%I['gauges']
    s.pivots=[]; Rg=np.stack([rx,-nrm,up],1); s.gauge={}
    for k,d in J.items(): p=o+rx*(d['c'][0]-.5)*gw+up*(d['c'][1]-.5)*gh+nrm*.003; m=Mesh(); needle(m,'needle_'+k,d['r']*gh); s.pivots.append(('pivot_'+k,p,Rg,m,dict(a0=math.radians(d['a0']),a1=math.radians(d['a1']),v0=d['v0'],v1=d['v1'],unit=d['unit']))); s.gauge[k]=d
    # ---- steering
    a=math.radians(I['tilt']); ax=np.array([0,-math.cos(a),math.sin(a)]); Rs=np.array([[1,0,0],[0,math.cos(a),math.sin(a)],[0,-math.sin(a),math.cos(a)]]); m=Mesh(); steering(m,I['wheel'],R=I.get('wheelR',.190),r=.0115 if I['wheel']=='us' else .0135); s.pivots.append(('pivot_steering',wc,Rs,m,dict(lock=math.radians(450))))
    tube(M,'interior','trim',[wc-ax*.035,wc-ax*.20,wc-ax*.36],[.040,.046,.048],10); 
    for e in(-1,1): b=wc-ax*.085; tube(M,'interior','trim',[b+[e*.03,0,0],b+[e*.115,-.012,.018],b+[e*.165,-.016,.022]],[.006,.005,.008],6)
    # ---- mirror, visors
    zt=S['z_ws']; ym=st(S['wst'])+.045; pm=np.array([0,ym,zt-.085-I.get('mirdrop',0)]); yaw=math.atan2(xs,abs(ym-hy)+.3)*.5; Rm=rotm('Z',-math.degrees(yaw) if sd<0 else -math.degrees(yaw)); rbox(M,'interior','trim',pm,(.245,.030,.068),.012,1,Rm); w,h=.112,.027; F=[np.array([x,-.0165,z]) for x,z in((-w,-h),(w,-h),(w,h),(-w,h))]; quad(M,'mirror_in','mirror',[pm+Rm@f for f in F],Rm@np.array([0,-1.,0])); tube(M,'interior','trim',[pm+[0,.01,.02],[0,ym+.03,zt-.01]],.008,6)
    for x in(-.36,.36): rbox(M,'interior','headliner',(x,st(S['wst'])-.055,zt-.030),(.36,.13,.018),.008,1,rotm('X',-8))
    # ---- seats, floor, cards
    seat(M,xs,hy,hz,I['cloth'],bolster=I.get('bolster',.35)); (seat(M,-xs,hy,hz,I['cloth'],bolster=I.get('bolster',.35)) if I.get('passenger',True) else None)
    yR=hy-1.02 if not I.get('reary') else st(I['reary'])
    if I['rear']:
        w=2*W-.22; rbox(M,'interior',I['cloth'],(0,yR+.08,hz-.10),(w,.50,.16),.05,2); Rr=rotm('X',22); rbox(M,'interior',I['cloth'],np.array([0,yR-.19,hz-.08])+Rr@np.array([0,0,.30]),(w,.13,.58),.05,2,Rr); 
        zs=S['z_deck']-.03; y1=yR-.38; y2=st(S['blb'])+.03
        if y1>y2+.05: quad(M,'interior','interior2',[(-W+.04,y1,zs),(W-.04,y1,zs),(W-.08,y2,zs+.005),(-W+.08,y2,zs+.005)],(0,0,1))
    yb0=st(S['blb'])+.02; wf=S['W']/2-.11; quad(M,'interior','interior2',[(-wf,c-.02,zf),(wf,c-.02,zf),(wf,yb0,zf),(-wf,yb0,zf)],(0,0,1)); quad(M,'interior','interior2',[(-wf,c+.0,zf),(wf,c+.0,zf),(wf,c+.0,zd-.02),(-wf,c+.0,zd-.02)],(0,-1,0)); quad(M,'interior','interior2',[(-wf,yb0,zf),(wf,yb0,zf),(wf,yb0,S['z_deck']-.03),(-wf,yb0,S['z_deck']-.03)],(0,1,0))
    rbox(M,'interior','interior',(0,hy+.05,zf+.09),(.20,.95,.18),.03,1); a=np.array([0,hy+.32,zf+.17]); tube(M,'interior','brightwork',[a,a+[0,-.03,.17]],.007,6); rbox(M,'interior','trim',a+[0,-.035,.19],(.045,.045,.055),.018,1)
    sh=s.sh; y0,y1=c-.03,yb0+.05; zl=zf-.02; yy=np.linspace(y0,y1,14); zt_=np.array([float(s.T(s.hw(y)*.95,y)) for y in yy])-.012; lo=sh.uq(yy,np.full(14,zl)); hi=sh.uq(yy,zt_); loop=np.vstack([lo,hi[::-1]]); off=-.065; patch(M,sh,'interior','interior2',loop,step=(.30,.2),off=off,flip=True,dmin=.05)
    A=sh.P(hi,off); B=A.copy(); G_=g.P(g.uq(yy,zt_+.03),-.020); B[:,0]=G_[:,0]; B[:,2]=G_[:,2]; strip(M,'interior','interior',A,B,np.tile([-.3,0,1.],(14,1)),np.tile([-.3,0,1.],(14,1)),mirror=True)
    for yq,l in((hy+.12,.55),)+(((yR+.15,.42),) if S['doors']==4 else ()):
        x=float(sh.P(sh.uq(yq,.70),off)[0,0]); rbox(M,'interior','interior',(x-.030,yq,hz+.145),(.055,l,.06),.018,1,mirror=True); rbox(M,'interior','brightwork',(x-.010,yq+l*.5,hz+.26),(.012,.09,.022),.004,1,mirror=True)
    # ---- camera mounts and lights (empties)
    at=s.at; at['at_eye_driver']=[eye]; at['at_eye_passenger']=[eye*[-1,1,1]]; at['at_cam_dash']=[np.array([0,c-.17,zd+.075])]; at['at_cam_cabin']=[np.array([-xs*.25,hy-.42,hz+.66])]; at['at_cam_bonnet']=[np.array([0,st(S['cowl'])+.28,float(s.T(0,c+.28))+.10])]; at['at_cam_bumper']=[np.array([0,s.yF+.04,.55])]; at['at_dome']=[np.array([0,hy-.15,S['H']-.075])]
