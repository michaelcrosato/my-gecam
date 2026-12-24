# cg_core.py - geometry kernel for the parametric vehicle generator (Blender Python + numpy, no other deps).
# Idea: every body panel is a region cut out of an ANALYTIC surface ("chart"), triangulated in 2-D with a constrained
# Delaunay and lifted to 3-D with exact normals. Low triangle count, but highlights run smoothly over the car.
# Axes while building: x = right, y = forward, z = up, metres. The glTF exporter turns that into +Y up, facing -Z.
import bpy, math, numpy as np
from mathutils import Vector, Matrix
from mathutils.geometry import delaunay_2d_cdt

def nz(a): return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def smooth(a,b,x): t=np.clip((np.asarray(x,float)-a)/(b-a),0,1); return t*t*(3-2*t)
def pchip(pts):
    """monotone cubic through (x,y) points, linear outside"""
    p=np.array(sorted(pts),float); xs,ys=p[:,0],p[:,1]
    if len(xs)==1: return lambda x: np.full(np.shape(x),ys[0])
    h=np.diff(xs); d=np.diff(ys)/h; m=np.zeros_like(ys)
    for i in range(1,len(xs)-1):
        if d[i-1]*d[i]>0: w1=2*h[i]+h[i-1]; w2=h[i]+2*h[i-1]; m[i]=(w1+w2)/(w1/d[i-1]+w2/d[i])
    m[0]=d[0] if len(xs)==2 else 1.5*d[0]-.5*m[1]; m[-1]=d[-1] if len(xs)==2 else 1.5*d[-1]-.5*m[-2]
    def f(x):
        x=np.asarray(x,float); i=np.clip(np.searchsorted(xs,x,side='right')-1,0,len(h)-1); t=(x-xs[i])/h[i]; tc=np.clip(t,0,1)
        y=(1+2*tc)*(1-tc)**2*ys[i]+tc*(1-tc)**2*h[i]*m[i]+tc*tc*(3-2*tc)*ys[i+1]+tc*tc*(tc-1)*h[i]*m[i+1]
        return y+np.where(t<0,(x-xs[0])*m[0],0)+np.where(t>1,(x-xs[-1])*m[-1],0)
    return f
def roundpoly(P,r=.02,n=3,closed=True):
    """fillet the corners of a 2-D polygon"""
    P=np.asarray(P,float); r=np.broadcast_to(np.asarray(r,float),len(P)); m=len(P); out=[]
    for i in range(m):
        if not closed and i in (0,m-1): out.append(P[i]); continue
        a,b,c=P[i-1],P[i],P[(i+1)%m]; u=a-b; w=c-b; lu,lw=np.linalg.norm(u),np.linalg.norm(w)
        if lu<1e-9 or lw<1e-9: continue
        u/=lu; w/=lw; ang=math.acos(max(-1,min(1,float(u@w))))
        if r[i]<1e-6 or ang>math.pi-.03: out.append(b); continue
        d=min(r[i]/math.tan(ang/2),.48*lu,.48*lw); A=b+u*d; C=b+w*d
        for k in range(n+1): t=k/n; out.append((1-t)**2*A+2*t*(1-t)*b+t*t*C)
    return np.array(out)
def resample(P,step,closed=False):
    """insert points so that no segment is longer than step (keeps the corners)"""
    P=np.asarray(P,float); Q=[]; m=len(P)
    for i in range(m if closed else m-1):
        a,b=P[i],P[(i+1)%m]; k=max(1,int(math.ceil(np.linalg.norm(b-a)/step-1e-6)))
        for j in range(k): Q.append(a+(b-a)*j/k)
    if not closed: Q.append(P[-1])
    return np.array(Q)
def inside(P,loop):
    P=np.asarray(P,float); a=np.asarray(loop,float); b=np.roll(a,-1,0); r=np.zeros(len(P),bool)
    for i in range(len(a)):
        c=((a[i,1]>P[:,1])!=(b[i,1]>P[:,1])); d=(b[i,1]-a[i,1]); d=d if abs(d)>1e-12 else 1e-12
        r^=c&(P[:,0]<(b[i,0]-a[i,0])*(P[:,1]-a[i,1])/d+a[i,0])
    return r
def segdist(P,A,B):
    P=P[:,None,:]; d=B-A; t=np.clip(((P-A)*d).sum(-1)/np.maximum((d*d).sum(-1),1e-12),0,1); return np.linalg.norm(P-(A+d*t[...,None]),axis=-1).min(1)
def area(l): l=np.asarray(l); a,b=l,np.roll(l,-1,0); return .5*float((a[:,0]*b[:,1]-b[:,0]*a[:,1]).sum())

def cdt(outer,holes=(),pts=None,lines=(),dmin=.03):
    """constrained Delaunay of a region; returns 2-D verts and triangles"""
    V=[];E=[]
    def add(l,closed):
        k=len(V); V.extend(map(tuple,l)); m=len(l); E.extend((k+i,k+(i+1)%m) for i in range(m if closed else m-1))
    add(outer,True)
    for h in holes: add(h,True)
    for l in lines: add(l,False)
    if pts is not None and len(pts):
        A=np.array(V)[[e[0] for e in E]]; B=np.array(V)[[e[1] for e in E]]; k=inside(pts,outer)
        for h in holes: k&=~inside(pts,h)
        pts=pts[k]
        if len(pts): pts=pts[segdist(pts,A,B)>dmin]; V.extend(map(tuple,pts))
    v,e,f,*_=delaunay_2d_cdt([Vector(p) for p in V],E,[],0,1e-7)
    v=np.array([tuple(p) for p in v]); T=np.array([t for t in f if len(t)==3],int); c=v[T].mean(1); k=inside(c,outer)
    for h in holes: k&=~inside(c,h)
    T=T[k]; a=v[T]; ar=np.abs((a[:,1,0]-a[:,0,0])*(a[:,2,1]-a[:,0,1])-(a[:,2,0]-a[:,0,0])*(a[:,1,1]-a[:,0,1])); return v,T[ar>1e-9]

class Mesh:
    """collects geometry per node and material, then makes Blender objects"""
    def __init__(s): s.d={}; s.origin={}; s.rot={}
    def add(s,node,mat,V,N,T,mirror=False,uv=None):
        V=np.asarray(V,float).reshape(-1,3); N=nz(np.asarray(N,float).reshape(-1,3)); T=np.asarray(T,int).reshape(-1,3)
        if not len(T): return
        a=V[T]; g=np.cross(a[:,1]-a[:,0],a[:,2]-a[:,0]); fl=(g*N[T].mean(1)).sum(-1)<0; T=T.copy(); T[fl]=T[fl][:,::-1]
        s.d.setdefault(node,[]).append((mat,V,N,T,uv))
        if mirror:
            f=np.array([-1,1,1]); s.d[node].append((mat,V*f,N*f,T[:,::-1],uv))
    def tris(s,node=None): return sum(len(p[3]) for k,l in s.d.items() if node in (None,k) for p in l)
    def build(s,mats,parent=None):
        O={}
        for node,l in s.d.items():
            names=[]; V=[];N=[];T=[];M=[];UV=[]; k=0; has=any(p[4] is not None for p in l)
            if node.startswith('lamp_') or any(p[0].startswith('lens') for p in l): l=[(a,v,n,t,uv if uv is not None else np.stack([(v[:,0]+v[:,1])*25,v[:,2]*25],1)) for a,v,n,t,uv in l]; has=True   # lamps without UVs get a box projection
            for mat,v,n,t,uv in l:
                if mat not in names: names.append(mat)
                V.append(v);N.append(n);T.append(t+k);M+= [names.index(mat)]*len(t);k+=len(v); UV.append(uv if uv is not None else np.zeros((len(v),2)))
            V=np.concatenate(V);N=np.concatenate(N);T=np.concatenate(T); o0=np.array(s.origin.get(node,(0,0,0)),float); R=s.rot.get(node)
            V=V-o0
            if R is not None: R=np.array(R)[:3,:3]; V=V@R; N=N@R   # local axes = columns of R
            me=bpy.data.meshes.new(node); me.from_pydata(V.tolist(),[],T.tolist())
            for m in names:
                if node.startswith('lamp_') and m.startswith('lens'): k=node if len(names)==1 else node+'_'+m; mats.setdefault(k,None); mats[k]=mats[k] or mats[m].copy(); mats[k].name=k; m=k   # every lamp has its own material, so it can be lit alone
                me.materials.append(mats[m])
            me.polygons.foreach_set('material_index',M); me.polygons.foreach_set('use_smooth',[True]*len(T))
            if has:
                U=np.concatenate(UV); L=me.uv_layers.new(name='UVMap'); li=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',li); L.data.foreach_set('uv',U[li].ravel())
            me.normals_split_custom_set_from_vertices(N.tolist()); me.update()
            o=bpy.data.objects.new(node,me); bpy.context.scene.collection.objects.link(o)
            if R is not None: o.rotation_mode='QUATERNION'; o.rotation_quaternion=Matrix(R.tolist()).to_quaternion()
            o.location=o0
            if parent: o.parent=parent
            O[node]=o
        return O

# ------------------------------------------------------------------ charts: 2-D coordinates -> surface point + normal
class Chart:
    h=.012
    def P0(s,A): raise NotImplementedError
    def N(s,A):
        A=np.asarray(A,float); e=s.h; u=s.P0(A+[e,0])-s.P0(A-[e,0]); v=s.P0(A+[0,e])-s.P0(A-[0,e]); return s.sgn*nz(np.cross(u,v))
    def P(s,A,off=0.):
        A=np.asarray(A,float).reshape(-1,2); p=s.P0(A); return p+s.N(A)*np.asarray(off).reshape(-1,1) if np.any(off) else p
class Cap(Chart):
    """z = T(x,y)"""
    sgn=1.
    def __init__(s,T): s.T=T
    def P0(s,A): return np.stack([A[:,0],A[:,1],s.T(A[:,0],A[:,1])],1)
class Shell(Chart):
    """A closed 'belt' round the vehicle, right half: u = metres along the plan outline from front centre to rear centre,
    q = v*Hs with v 0..1 from the lower edge to the (sharp) upper edge, where it meets the cap T(x,y).
    W(v,y) scales the width, dF(v)/dR(v) push the front/rear end outwards (negative = inwards) with height."""
    sgn=-1.
    def __init__(s,yF,yR,hw,rF,rR,bowF,bowR,zb,T,W=lambda v,y:1.,dF=lambda v:0.*v,dR=lambda v:0.*v,rad=lambda s,u:.03,Hs=.7,step=.12,cstep=11):
        s.yF,s.yR,s.W,s.dF,s.dR,s.T,s.Hs=yF,yR,W,dF,dR,T,Hs; s.zbf=zb; s.rad=rad
        def end(ye,bow,sg,r):
            wc=float(hw(ye-sg*bow)); f=lambda x: ye-sg*bow*(x/wc)**2; A=np.array([wc-r,f(wc-r)]); yb=ye-sg*(bow+r); B=np.array([float(hw(yb)),yb])
            tA=nz(np.array([1.,(f(wc-r+1e-4)-f(wc-r-1e-4))/2e-4])); tB=nz(np.array([float(hw(yb+sg*1e-4)-hw(yb)),sg*1e-4]))
            M=np.array([tA,-tB]).T; k=np.linalg.solve(M,B-A); K=A+tA*k[0]; t=np.linspace(0,1,40)[:,None]; c=.5523
            Bz=(1-t)**3*A+3*t*(1-t)**2*(A+c*(K-A))+3*t*t*(1-t)*(B+c*(K-B))+t**3*B; x=np.linspace(0,wc-r,120)[:,None]
            return np.concatenate([np.concatenate([x,f(x)],1)[:-1],Bz]),len(x)-1
        F,nf=end(yF,bowF,1,rF); R,nr=end(yR,bowR,-1,rR); y=np.linspace(F[-1,1],R[-1,1],500)[1:-1]; D=np.stack([hw(y),y],1)
        C=np.concatenate([F,D,R[::-1]]); S=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]); s.S,s.X0,s.Y0=S,C[:,0],C[:,1]; s.L=S[-1]
        s.uF=(S[nf],S[len(F)-1]); s.uR=(S[len(C)-len(R)],S[len(C)-1-nr])       # corner ranges in u
        def seg(a,b,st): return np.linspace(a,b,max(2,int(math.ceil((b-a)/st-1e-6))+1))
        nc=lambda: int(math.ceil(90/cstep))+1
        s.U=np.unique(np.round(np.concatenate([seg(0,s.uF[0],step),np.linspace(*s.uF,nc()),seg(s.uF[1],s.uR[0],step),np.linspace(*s.uR,nc()),seg(s.uR[1],s.L,step)]),5))
    def base(s,u):
        u=np.asarray(u,float); sg=np.where(u<0,-1.,1.); a=np.abs(u); o=a>s.L; a=np.where(o,2*s.L-a,a); sg=np.where(o,-sg,sg); return sg*np.interp(a,s.S,s.X0),np.interp(a,s.S,s.Y0)
    def xy(s,u,v):
        X,Y=s.base(u); t=(Y-s.yR)/(s.yF-s.yR); a=s.yF+s.dF(v); b=s.yR-s.dR(v); y=b+t*(a-b); return X*s.W(v,y),y
    def zb(s,u): X,Y=s.base(u); return s.zbf(np.abs(X),Y)
    def K(s,u): u=np.asarray(u,float); x,y=s.xy(u,np.ones_like(u)); return np.stack([x,y,s.T(x,y)],1)
    def P0(s,A):
        u,v=A[:,0],A[:,1]/s.Hs; x,y=s.xy(u,v); z0=s.zb(u); zk=s.K(u)[:,2]; return np.stack([x,y,z0+v*(zk-z0)],1)
    def vA(s,u):
        u=np.asarray(u,float); d=np.linalg.norm(s.P0(np.stack([u,np.full_like(u,s.Hs)],1))-s.P0(np.stack([u,np.full_like(u,.9*s.Hs)],1)),axis=1)/.1; return 1-s.rad(s,u)/d
    def fillet(s,U,n=4):
        """rounded edge between belt and cap: returns points, normals [len(U)][n+1]"""
        U=np.asarray(U,float); a=np.stack([U,s.vA(U)*s.Hs],1); A=s.P0(a); nA=s.N(a); K=s.K(U); e=.01; t=nz(s.K(U+e)[:,:2]-s.K(U-e)[:,:2]); inn=np.stack([t[:,1],-t[:,0]],1)
        c=np.abs(K[:,:2]); inn*=np.sign((inn*(np.array([0,(s.yF+s.yR)/2])-K[:,:2])).sum(1))[:,None]; r=s.rad(s,U)[:,None]; B=K[:,:2]+inn*r; B=np.stack([B[:,0],B[:,1],s.T(B[:,0],B[:,1])],1)
        nB=Cap(s.T).N(B[:,:2]); t=np.linspace(0,1,n+1)[None,:,None]; P=(1-t)**2*A[:,None]+2*t*(1-t)*K[:,None]+t*t*B[:,None]; N=nz((1-t)*nA[:,None]+t*nB[:,None]); return P,N,B
    def u_at_x(s,x,end='F'):   # u on the front/rear face at half-width x
        if end=='F': k=s.S<=s.uF[1]; return float(np.interp(x,s.X0[k],s.S[k]))
        k=s.S>=s.uR[0]; return float(np.interp(-x,-s.X0[k],s.S[k]))
    def uq(s,y,z):
        """side panel: real (y,z) -> chart (u,q)"""
        y=np.atleast_1d(np.asarray(y,float)); z=np.atleast_1d(np.asarray(z,float)); v=np.full_like(y,.5); k=(s.S>=s.uF[0])&(s.S<=s.uR[1])
        for _ in range(8):
            a=s.yF+s.dF(v); b=s.yR-s.dR(v); Y=s.yR+(y-b)/(a-b)*(s.yF-s.yR); u=np.interp(-Y,-s.Y0[k],s.S[k]); z0=s.zb(u); zk=s.K(u)[:,2]; v=(z-z0)/(zk-z0)
        return np.stack([u,v*s.Hs],1)
    def q_at(s,u,z): u=np.atleast_1d(np.asarray(u,float)); z0=s.zb(u); return (np.asarray(z,float)-z0)/(s.K(u)[:,2]-z0)*s.Hs

# ------------------------------------------------------------------ things you can do on a chart
def grid(loop,su,sq):
    lo,hi=np.min(loop,0),np.max(loop,0); a=np.arange(math.floor(lo[0]/su),math.ceil(hi[0]/su)+1)*su; b=np.arange(math.floor(lo[1]/sq),math.ceil(hi[1]/sq)+1)*sq; g=np.stack(np.meshgrid(a,b),-1).reshape(-1,2); return g
def patch(M,ch,node,mat,loop,holes=(),pts=None,step=(.12,.09),off=0.,flip=False,regions=(),lines=(),mirror=True,dmin=None,uvf=None):
    """fill a region of a chart. regions = [(loop,material)] recolour parts (two-tone paint, black panels)"""
    pts=grid(loop,*step) if pts is None else pts; v,T=cdt(loop,holes,pts,[np.vstack([r[0],r[0][:1]]) for r in regions]+list(lines),dmin or .35*min(step)); P=ch.P(v,off); N=ch.N(v)*(-1 if flip else 1); c=v[T].mean(1); rest=np.ones(len(T),bool); uv=uvf(v) if uvf else None
    for l,m in regions: k=inside(c,l)&rest; rest&=~k; sub(M,node,m,P,N,T[k],mirror,uv)
    sub(M,node,mat,P,N,T[rest],mirror,uv)
def sub(M,node,mat,P,N,T,mirror=False,uv=None):
    if len(T): u,i=np.unique(T,return_inverse=True); M.add(node,mat,P[u],N[u],i.reshape(-1,3),mirror,None if uv is None else uv[u])
def strip(M,node,mat,A,B,NA,NB,closed=False,mirror=False):
    n=len(A); T=[]
    for i in range(n if closed else n-1): j=(i+1)%n; T+=[(i,j,n+j),(i,n+j,n+i)]
    M.add(node,mat,np.concatenate([A,B]),np.concatenate([NA,NB]),T,mirror)
def gridmesh(M,node,mat,P,N,closedu=False,closedv=False,mirror=False,uv=None):
    P=np.asarray(P,float);N=np.asarray(N,float); a,b=P.shape[:2]; T=[]
    for i in range(a if closedu else a-1):
        for j in range(b if closedv else b-1): i2,j2=(i+1)%a,(j+1)%b; T+=[(i*b+j,i2*b+j,i2*b+j2),(i*b+j,i2*b+j2,i*b+j2)]
    M.add(node,mat,P.reshape(-1,3),N.reshape(-1,3),T,mirror,uv)
def wall(M,ch,node,mat,loop,o0,o1,mirror=True,inward=True,closed=True):
    """edge of a cut-out: from offset o0 to o1, facing the middle of the hole"""
    l,closed=opened(loop,ch,closed); A=ch.P(l,o0); B=ch.P(l,o1); c=ch.P(np.asarray(loop,float),o0).mean(0); t=(np.roll(A,-1,0)-np.roll(A,1,0)) if closed else np.gradient(A,axis=0); n=nz(np.cross(t,ch.N(l)))
    s=np.sign(((c-A)*n).sum(1).sum()) or 1; n=n*s*(1 if inward else -1); m=len(l)
    for i in range(m if closed else m-1):   # flat shaded: own normals per segment
        j=(i+1)%m; k=nz(np.cross(A[j]-A[i],B[i]-A[i])); k=k*np.sign(k@(n[i]+n[j]) or 1); M.add(node,mat,[A[i],A[j],B[j],B[i]],[k]*4,[(0,1,2),(0,2,3)],mirror)
def ribbon(M,ch,node,mat,line,w=.005,off=.0015,closed=False,mirror=True,step=.12):
    """thin flat band along a line: shut lines, stripes"""
    l=resample(line,step,closed); t=(np.roll(l,-1,0)-np.roll(l,1,0)) if closed else np.gradient(l,axis=0); t=nz(t); n=np.stack([-t[:,1],t[:,0]],1)*w/2
    a,b=l+n,l-n; strip(M,node,mat,ch.P(a,off),ch.P(b,off),ch.N(a),ch.N(b),closed,mirror)
FINE=[(-1,0,-1,.2),(-.9,.75,-.8,.6),(-.45,1,-.15,1),(.45,1,.15,1),(.9,.75,.8,.6),(1,0,1,.2)]; LIGHT=[(-1,0,-1,.45),(0,1,0,1),(1,0,1,.45)]; FLAT=[(-1,0,-1,.3),(-.7,1,-.35,1),(.7,1,.35,1),(1,0,1,.3)]
def opened(loop,ch,closed=True):
    """a closed loop that touches the centre line becomes an open line, so that no trim runs down the middle"""
    l=np.asarray(loop,float); L=getattr(ch,'L',1e9); on=(np.abs(l[:,0])<1e-6)|(np.abs(l[:,0]-L)<1e-6)
    if not closed or on.sum()<2: return l,closed
    n=len(l); k=next(i for i in range(n) if on[i] and not on[(i+1)%n]); l=np.roll(l,-k,0); on=np.roll(on,-k); e=next(i for i in range(1,n) if on[i]); return l[:e+1],False
def bead(M,ch,node,mat,line,w=.03,h=.012,off=0.,closed=False,mirror=True,step=.14,prof=FINE,caps=True):
    """raised moulding: rub strips, chrome trims, drip rails, seals"""
    line,closed=opened(line,ch,closed); caps=caps and not (len(line) and getattr(ch,'L',None) and abs(line[0][0])<1e-6)
    l=resample(line,step,closed); t=nz((np.roll(l,-1,0)-np.roll(l,1,0)) if closed else np.gradient(l,axis=0)); n=np.stack([-t[:,1],t[:,0]],1); pr=np.array(prof,float)
    Nc=ch.N(l); P=[];NN=[]
    for a,b,na,nb in pr:
        q=l+n*a*w/2; P.append(ch.P(q,off+b*h)); side=nz(ch.P(l+n*.004)-ch.P(l-n*.004)); NN.append(side*na+Nc*nb)
    P=np.stack(P,1);NN=np.stack(NN,1); gridmesh(M,node,mat,P,NN,closed,False,mirror)
    if caps and not closed:
        for e,sg in ((0,-1),(-1,1)):
            d=nz(P[1 if e==0 else -2]-P[e])*-1; k=len(pr); M.add(node,mat,P[e],np.repeat(nz(d.mean(0,keepdims=True)),k,0),[(0,i,i+1) for i in range(1,k-1)],mirror)
def sweep_ring(M,sh,node,mat,sec,U,mirror=True,cap_end=True,zref=None):
    """bumper: closed section [(outward offset, z)] swept along the outline of a Shell"""
    U=np.asarray(U,float); sec=np.asarray(sec,float); zc=sec[:,1].mean() if zref is None else zref; q=np.concatenate([sh.q_at(np.array([u]),zc) for u in U]); A=np.stack([U,q],1); p=sh.P0(A)[:,:2]
    e=.02; t=nz(sh.P0(np.stack([U+e,q],1))[:,:2]-sh.P0(np.stack([U-e,q],1))[:,:2]); n=np.stack([-t[:,1],t[:,0]],1); n=n*np.where((n*(p-np.array([0,(sh.yF+sh.yR)/2]))).sum(1)<0,-1,1)[:,None]
    P=np.stack([np.concatenate([p+n*o,np.full((len(U),1),z)],1) for o,z in sec],1); s2=np.roll(sec,-1,0)-np.roll(sec,1,0); m=nz(np.stack([s2[:,1],-s2[:,0]],1));
    if area(sec)<0: m=-m
    N=np.stack([np.concatenate([n*a,np.full((len(U),1),b)],1) for a,b in m],1); gridmesh(M,node,mat,P,N,False,True,mirror)
    if cap_end:
        v,T=cdt(sec); c=P[-1]; d=nz(np.append(t[-1],0)[None])*1.; M.add(node,mat,c,np.repeat(d,len(c),0),T if len(v)==len(c) else [(0,i,i+1) for i in range(1,len(c)-1)],mirror)
    return P

# ------------------------------------------------------------------ free-standing solids
def rbox(M,node,mat,c,size,r=.01,n=2,R=None,mirror=False,taper=None,uv=False):
    """rounded box. taper=f(local unit coords Nx3 in -1..1, points)->points for shaping seats etc."""
    c=np.asarray(c,float); h=np.asarray(size,float)/2; r=min(r,.98*h.min()); a=np.concatenate([np.linspace(-1,-1,1),[]])
    ks=[math.sin(math.pi/2*i/n) for i in range(n+1)]; V=[];N=[];T=[]; k0=0
    for ax in range(3):
        b,d=[(1,2),(2,0),(0,1)][ax]
        def coords(hh): i=hh-r; th=np.linspace(-math.pi/4,0,n+1); lo=[-hh+r+r*math.sin(t)*1 for t in np.linspace(-math.pi/4,0,n+1)]; return lo+[-x for x in lo[::-1]]
        for sg in (-1,1):
            cb,cd=coords(h[b]),coords(h[d]); G=np.array([[x,y] for x in cb for y in cd]); q=np.zeros((len(G),3)); inner=np.stack([np.clip(G[:,0],-h[b]+r,h[b]-r),np.clip(G[:,1],-h[d]+r,h[d]-r)],1); e=(G-inner)/r
            w=np.sqrt(np.maximum(0,1-(e**2).sum(1))); nn=np.zeros_like(q); nn[:,b]=e[:,0]; nn[:,d]=e[:,1]; nn[:,ax]=sg*w; nn=nz(nn); q[:,b]=inner[:,0]; q[:,d]=inner[:,1]; q[:,ax]=sg*(h[ax]-r); q=q+nn*r
            m1,m2=len(cb),len(cd); V.append(q);N.append(nn)
            for i in range(m1-1):
                for j in range(m2-1): s=k0+i*m2+j; T+=[(s,s+m2,s+m2+1),(s,s+m2+1,s+1)]
            k0+=len(q)
    V=np.concatenate(V);N=np.concatenate(N)
    if taper is not None:
        e=1e-3; V2=taper(V/h,V); A=nz(np.cross(N,np.where(np.abs(N[:,:1])<.7,[[1.,0,0]],[[0,1.,0]]))); B=np.cross(N,A); pa=taper((V+A*e)/h,V+A*e)-taper((V-A*e)/h,V-A*e); pb=taper((V+B*e)/h,V+B*e)-taper((V-B*e)/h,V-B*e); n2=nz(np.cross(pa,pb)); N=n2*np.sign((n2*N).sum(1,keepdims=True)+1e-9); V=V2
    if R is not None: R=np.asarray(R)[:3,:3]; V=V@R.T; N=N@R.T
    M.add(node,mat,V+c,N,T,mirror)
def box(M,node,mat,c,size,R=None,mirror=False,faces='xXyYzZ'):
    h=np.asarray(size,float)/2; c=np.asarray(c,float)
    for i,f in enumerate('xXyYzZ'):
        if f not in faces: continue
        ax=i//2; sg=1 if i%2 else -1; b,d=(ax+1)%3,(ax+2)%3; V=np.zeros((4,3)); V[:,ax]=sg*h[ax]; V[:,b]=np.array([-1,1,1,-1])*h[b]; V[:,d]=np.array([-1,-1,1,1])*h[d]; n=np.zeros(3); n[ax]=sg
        if R is not None: Q=np.asarray(R)[:3,:3]; V=V@Q.T; n=Q@n
        M.add(node,mat,V+c,[n]*4,[(0,1,2),(0,2,3)],mirror)
def lathe(M,node,mat,prof,c=(0,0,0),axis='x',n=28,a0=0.,a1=2*math.pi,mirror=False,smooth_=True,uvr=None):
    """profile [(r,a)] turned about an axis; (r,a) order decides which side is outside: normal = left of travel direction"""
    p=np.asarray(prof,float); full=abs(a1-a0-2*math.pi)<1e-6; th=np.linspace(a0,a1,n+1)[:n if full else n+1]; seg=np.diff(p,axis=0); ns=np.stack([seg[:,1],-seg[:,0]],1); ns=nz(ns); P=[];N=[]
    ex={'x':(1,2,0),'y':(0,2,1),'z':(0,1,2)}[axis]
    def ring(r,a,nr,na):
        V=np.zeros((len(th),3)); W=np.zeros_like(V); V[:,ex[0]]=r*np.cos(th); V[:,ex[1]]=r*np.sin(th); V[:,ex[2]]=a; W[:,ex[0]]=nr*np.cos(th); W[:,ex[1]]=nr*np.sin(th); W[:,ex[2]]=na; return V+np.asarray(c,float),W
    vn=np.zeros_like(p); vn[:-1]+=ns; vn[1:]+=ns; vn=nz(vn)
    for i in range(len(seg)):
        sharp=lambda j: (0<j<len(p)-1) and float(ns[j-1]@ns[j])<.75
        n0=ns[i] if (not smooth_ or sharp(i) or i==0) else vn[i]; n1=ns[i] if (not smooth_ or sharp(i+1) or i+1==len(p)-1) else vn[i+1]
        A,NA=ring(*p[i],*n0); B,NB=ring(*p[i+1],*n1); gridmesh(M,node,mat,np.stack([A,B],1),np.stack([NA,NB],1),full,False,mirror)
def tube(M,node,mat,path,r=.01,n=8,closed=False,mirror=False,caps=True,flat=1.):
    p=np.asarray(path,float); t=nz((np.roll(p,-1,0)-np.roll(p,1,0)) if closed else np.gradient(p,axis=0)); up=np.array([0,0,1.]) if abs(t[0,2])<.9 else np.array([1.,0,0]); P=[];N=[]; a=nz(np.cross(t[0],up)[None])[0]
    for i in range(len(p)):
        a=a-t[i]*(a@t[i]); a=a/np.linalg.norm(a); b=np.cross(t[i],a); th=np.arange(n)*2*math.pi/n; d=np.cos(th)[:,None]*a+np.sin(th)[:,None]*b*flat; P.append(p[i]+d*(r if np.isscalar(r) else r[i])); N.append(nz(np.cos(th)[:,None]*a+np.sin(th)[:,None]*b/flat))
    P=np.array(P);N=np.array(N); gridmesh(M,node,mat,P,N,closed,True,mirror)
    if caps and not closed:
        for e,sg in ((0,-1),(-1,1)): M.add(node,mat,P[e],[t[e]*sg]*n,[(0,i,i+1) for i in range(1,n-1)],mirror)
def quad(M,node,mat,P,n=None,uv=((0,0),(1,0),(1,1),(0,1)),mirror=False):
    P=np.asarray(P,float); n=nz(np.cross(P[1]-P[0],P[2]-P[0])[None])[0] if n is None else np.asarray(n,float); M.add(node,mat,P,[n]*4,[(0,1,2),(0,2,3)],mirror,np.asarray(uv,float))
def extrude(M,node,mat,poly,o,ax,ay,az,depth,mirror=False,front=True,back=True,r=0):
    """2-D polygon in the plane (ax,ay) at o, thickness depth along az"""
    poly=np.asarray(poly,float); o,ax,ay,az=[np.asarray(x,float) for x in (o,ax,ay,az)]; v,T=cdt(poly); F=o+v[:,:1]*ax+v[:,1:2]*ay
    if front: M.add(node,mat,F+az*depth,[az]*len(F),T,mirror)
    if back: M.add(node,mat,F,[-az]*len(F),T,mirror)
    q=o+poly[:,:1]*ax+poly[:,1:2]*ay; s=1 if area(poly)>0 else -1; e=np.roll(poly,-1,0)-poly; nn=nz(np.stack([e[:,1],-e[:,0]],1))*s; ang=np.abs((nn*np.roll(nn,1,0)).sum(1)); m=len(q)
    for i in range(m):
        j=(i+1)%m; n0=nn[i]; na=nz((nn[i]+nn[i-1])[None])[0] if (nn[i]@nn[i-1])>.8 else n0; nb=nz((nn[i]+nn[j])[None])[0] if (nn[i]@nn[j])>.8 else n0
        A,B=na[0]*ax+na[1]*ay,nb[0]*ax+nb[1]*ay; M.add(node,mat,[q[i],q[j],q[j]+az*depth,q[i]+az*depth],[A,B,B,A],[(0,1,2),(0,2,3)],mirror)
def rotm(ax,deg): return np.array(Matrix.Rotation(math.radians(deg),3,ax))
