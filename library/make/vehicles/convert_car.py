# convert_car.py - turns a downloaded car GLB into our node scheme.
#   blender -b --factory-startup --python convert_car.py -- --slug dz_police80 --out glb/raw/x.glb [--cfg '{...}']
# Works on raw triangle corners, so original normals and UVs survive every split.
import bpy,sys,os,re,json,math,numpy as np; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix
from cg_core import nz,rotm
ROOT=os.environ['VEHICLE_WORK'].rstrip('/')+'/'; TEX=os.path.join(os.path.dirname(os.path.abspath(__file__)),'tex/')
EMIT=dict(lamp_head=[1,.86,.66],lamp_tail=[1,.03,.02],lamp_brake=[1,.03,.02],lamp_reverse=[1,.93,.8],lamp_indicator_l=[1,.42,.04],lamp_indicator_r=[1,.42,.04],lamp_beacon_l=[1,.03,.02],lamp_beacon_r=[.05,.15,1],lamp_spot=[1,.93,.8],lamp_sign=[1,.75,.3])
def harvest():
    """every mesh as triangle soup in world space"""
    bpy.context.view_layer.update(); L=[]
    for o in bpy.context.scene.objects:
        if o.type!='MESH' or not len(o.data.polygons): continue
        me=o.data; me.calc_loop_triangles(); n=len(me.loop_triangles); li=np.empty(n*3,int); me.loop_triangles.foreach_get('loops',li); mi=np.empty(n,int); me.loop_triangles.foreach_get('material_index',mi)
        co=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); vi=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',vi); cn=np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector',cn); cn=cn.reshape(-1,3)
        uv=np.zeros((len(me.loops),2)); 
        if me.uv_layers: u=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',u); uv=u.reshape(-1,2)
        M=np.array(o.matrix_world); P=co[vi[li]]@M[:3,:3].T+M[:3,3]; Ni=np.linalg.inv(M[:3,:3]).T; N=nz(cn[li]@Ni.T); P=P.reshape(-1,3,3);N=N.reshape(-1,3,3);U=uv[li].reshape(-1,3,2)
        if np.linalg.det(M[:3,:3])<0: P=P[:,::-1];N=N[:,::-1];U=U[:,::-1]
        for k in np.unique(mi): s=mi==k; m=me.materials[k] if len(me.materials) else None; L.append(dict(name=o.name,mat=m.name if m else '-',P=P[s],N=N[s],U=U[s]))
    return L
def rot(L,R,t=(0,0,0)): 
    for d in L: d['P']=d['P']@R.T+np.asarray(t); d['N']=d['N']@R.T
def bb(L): P=np.concatenate([d['P'].reshape(-1,3) for d in L]); return P.min(0),P.max(0)
IMG={}
def image_of(mat):
    if mat in IMG: return IMG[mat]
    m=bpy.data.materials.get(mat); r=None
    if m and m.use_nodes:
        b=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None); s=b and b.inputs['Base Color']; col=np.array(s.default_value[:3]) if s else np.ones(3)
        if s and s.is_linked:
            n=s.links[0].from_node; st=[n]
            while st:
                q=st.pop()
                if q.type=='TEX_IMAGE' and q.image: w,h=q.image.size; a=np.array(q.image.pixels[:],dtype=np.float32).reshape(h,w,-1); r=a[...,:3]; break
                st+= [l.from_node for i in q.inputs for l in i.links]
        if r is None: r=col.reshape(1,1,3)
    IMG[mat]=r; return r
def colour(d):
    """mean lens colour per triangle -> 'red','amber','clear','blue'"""
    a=image_of(d['mat']); T=len(d['P'])
    if a is None: return np.array(['clear']*T)
    h,w=a.shape[:2]; acc=0
    for b in((1/3,1/3,1/3),(.6,.2,.2),(.2,.6,.2),(.2,.2,.6)): uv=(d['U']*np.array(b)[None,:,None]).sum(1)%1; acc=acc+a[np.clip((uv[:,1]*h).astype(int),0,h-1),np.clip((uv[:,0]*w).astype(int),0,w-1)]
    c=acc/4; mx=c.max(1)+1e-4; s=c/mx[:,None]; sat=1-c.min(1)/mx; r=np.full(T,'clear',dtype=object); r[(sat>.45)&(s[:,0]>.95)&(s[:,1]<.42)]='red'; r[(sat>.45)&(s[:,0]>.95)&(s[:,1]>=.42)]='amber'; r[(sat>.40)&(s[:,2]>.95)]='blue'; return r
def comps(P,tol=1e-4):
    """connected components of triangles"""
    k=np.round(P.reshape(-1,3)/tol).astype(np.int64); _,i=np.unique(k,axis=0,return_inverse=True); i=i.reshape(-1,3); par=np.arange(i.max()+1)
    def f(x):
        while par[x]!=x: par[x]=par[par[x]]; x=par[x]
        return x
    for a,b,c in i: ra,rb,rc=f(a),f(b),f(c); par[rb]=ra; par[f(rc)]=ra
    return np.array([f(a) for a in i[:,0]])
def main(slug,out,cfg):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=ROOT+'downloads/models/%s/src.glb'%slug); L=harvest(); man=json.load(open(ROOT+'downloads/manifest.json'))[slug]
    L=[d for d in L if not re.search(cfg.get('drop','^$'),d['name'],re.I)]
    # ---- axes and scale: inches, centimetres or metres are recognised from the overall length
    lo,hi=bb(L); s=hi-lo
    if s[0]>s[1]: rot(L,rotm('Z',90)); lo,hi=bb(L); s=hi-lo
    k=cfg.get('scale') or (1. if s[1]<20 else .0254 if s[1]<300 else .01); k*=cfg.get('resize',1.)
    nm=lambda d: d['name'].lower(); is_lens=lambda d: re.search(r'light|lens|lamp',d['mat'],re.I) or re.search(r'light.*glass|glass.*light|turn ?signal|turnsignal',d['name'],re.I)
    H=[d for d in L if re.search(r'head ?light|healight',nm(d))]; T=[d for d in L if re.search(r'tail|stop ?light|brake ?light|back ?light|reverse',nm(d))]
    front=cfg.get('front') or (1 if not H or not T or (np.mean(bb(H),0)[1]>np.mean(bb(T),0)[1]) else -1)
    if front<0: rot(L,rotm('Z',180))
    for d in L: d['P']=d['P']*k
    for d in L:
        for a,b in cfg.get('rename',[]): d['name']=re.sub(a,b,d['name'])
    W=[d for d in L if re.search(cfg.get('wheelre',r'^wheels?[_ ]|^wheel'),nm(d)) and not re.search('steer|arch|spare|well',nm(d))]; B=[d for d in L if d not in W]; lo,hi=bb([d for d in B if re.search('body|bumper',nm(d))] or B); zl=bb(W)[0][2] if W else bb(L)[0][2]; rot(L,np.eye(3),(-(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,-zl))
    G={}; at={}; info={}
    def put(node,mat,d,m=None): 
        m=np.ones(len(d['P']),bool) if m is None else m
        if m.any(): G.setdefault(node,[]).append((mat,d['P'][m],d['N'][m],d['U'][m]))
    # ---- wheels: quadrant, unsteer, centre
    cW=np.concatenate([d['P'].mean(1) for d in W]) if W else np.zeros((0,3)); ymid=(cW[:,1].min()+cW[:,1].max())/2 if len(cW) else 0; wh={}
    for d in W:
        c=d['P'].mean(1)
        for q,(sx,sy) in dict(wheel_fl=(-1,1),wheel_fr=(1,1),wheel_rl=(-1,-1),wheel_rr=(1,-1)).items(): m=(np.sign(c[:,0])==sx)&(np.sign(c[:,1]-ymid)==sy); (wh.setdefault(q,[]).append(dict(mat=d['mat'],P=d['P'][m],N=d['N'][m],U=d['U'][m])) if m.any() else None)
    for q,l in wh.items():
        lo,hi=bb(l); c=(lo+hi)/2; best=(9,0)
        for a in np.linspace(-45,45,181): R=rotm('Z',a); w=np.concatenate([(d['P'].reshape(-1,3)-c)@R.T[:, :1] for d in l]); best=min(best,(float(np.ptp(w)),a))
        a=best[1] if abs(best[1])>1.0 and best[0]<(hi-lo)[0]-.004 else 0.; R=rotm('Z',a)
        for d in l: d['P']=(d['P']-c)@R.T; d['N']=d['N']@R.T
        lo2,hi2=bb(l); c2=(lo2+hi2)/2; info[q]=dict(c=c+c2*0,yaw=a,R=float((hi2-lo2)[2]/2)); 
        for d in l: d['P']=d['P']-c2
        c=c+c2; c[2]=(hi2-lo2)[2]/2; info[q]['c']=c; G[q]=[(('wheel' if len(l)==1 else d['mat']),d['P'],d['N'],d['U']) for d in l]; at[q]=c
    # ---- everything else
    painted=re.compile(cfg.get('paint',r'body ?colou?r|^body$|bodycolor|_body$|taxi_old|saloon_body$|body_colou?r$'),re.I); glassre=re.compile(r'glass|window',re.I); intre=re.compile(r'interior|seats?|dashboard|door ?card|gearknob|gear_|steering_col|rear ?view|pedal|ROLLCAGE',re.I); yr=bb([d for d in L if d not in W]); y0,y1=yr[0][1],yr[1][1]; ztop=yr[1][2]
    dr=lambda n: (re.search(r'door|side ?mirror|doorcard|glass_door|door_glass',n) and (('fl' if re.search(r'(^|_)fl(_|$)|front_left|door_left|_left_|left',n) else 'fr' if re.search(r'(^|_)fr(_|$)|front_right|door_right|right',n) else 'rl' if re.search(r'(^|_)rl(_|$)',n) else 'rr' if re.search(r'(^|_)rr(_|$)',n) else None)) if not re.search(r'trunk|cargo|hood|tail',n) else None)
    for d in L:
        if d in W: continue
        n=nm(d); m=d['mat']; c=d['P'].mean(1); Nm=nz(d['N'].mean(1)); door=dr(n) if cfg.get('doors',True) else None
        if door and door[0]=='r' and re.search('mirror',n): door='f'+door[1]
        if re.search(r'steering_?wheel',n): put('steering_wheel',m,d); continue
        if re.search(r'number ?plate',m,re.I) : put('plate_front','plate',d,c[:,1]>0); put('plate_rear','plate',d,c[:,1]<=0); continue
        lens=is_lens(d) and not re.search(r'bottom|UCB_BOTTOM',m,re.I)
        if lens:
            col=colour(d); fr=c[:,1]>y1-.9; rr=c[:,1]<y0+1.0; topz=c[:,2]>ztop-.42; un=np.ones(len(c),bool)
            def give(node,mask): 
                nonlocal un; mask=mask&un; put(node,node,d,mask); un=un&~mask
            if re.search('search ?light',n): give('lamp_spot',un)
            if re.search('light ?bar|siren|beacon',n): give('lamp_beacon_l',(col=='red')|((col!='blue')&(c[:,0]<0))); give('lamp_beacon_r',un)
            if re.search('sign|taxi|checker',n) and not re.search('signal',n): give('lamp_sign',un)
            if re.search('turn ?signal',n) or re.search('indicator',n): give('lamp_indicator_l',c[:,0]<0); give('lamp_indicator_r',un)
            if re.search('reverse',n): give('lamp_reverse',un)
            if re.search('brake ?light',n): give('lamp_brake',un)
            if re.search('stop ?light',n): give('lamp_reverse',(col=='clear')&rr&(cfg.get('stopclear',False))); give('lamp_tail',un)
            if re.search('head ?light|healight',n) and fr.all(): am=col=='amber'; give('lamp_indicator_l',am&(c[:,0]<0)); give('lamp_indicator_r',am); give('lamp_head',un)
            # by colour and place
            give('lamp_beacon_l',topz&(col=='red')); give('lamp_beacon_r',topz&(col=='blue')); am=col=='amber'; give('lamp_indicator_l',am&(c[:,0]<0)); give('lamp_indicator_r',am); give('lamp_tail',rr&(col=='red')); give('lamp_reverse',rr&(col=='clear')); give('lamp_head',fr&(col=='clear')); give('lamp_tail',col=='red'); put('body','lens',d,un); continue
        if re.search('mirror',n) and not re.search('glass',n):
            back=Nm[:,1]<-.80
            if back.any():
                A=np.linalg.norm(np.cross(d['P'][:,1]-d['P'][:,0],d['P'][:,2]-d['P'][:,0]),axis=1)/2; q=np.round(np.einsum('ij,ij->i',c,Nm)/.006).astype(int); best=max(set(q[back]),key=lambda t:A[back&(q==t)].sum()); f=back&(np.abs(q-best)<=1); node='mirror_in' if re.search('rear ?view',n) else ('mirror_l' if c[f][:,0].mean()<0 else 'mirror_r'); 
                if A[f].sum()>.002: put(node,'mirror',d,f); at['at_'+node]=np.average(c[f],axis=0,weights=A[f]); d=dict(d,P=d['P'][~f],N=d['N'][~f],U=d['U'][~f])
                if not len(d['P']): continue
        gl=bool(re.search(r'glass',m,re.I)) and not lens; base='interior' if (intre.search(n) and not gl) else 'body'
        if gl:
            if door: put('glass_door_'+door,'glass',d)
            elif re.search(r'w[ie]+ndsh?ield|front_glass|glass_front|front_window',n): put('glass_windscreen','glass',d)
            else:   # one mesh for all windows: the pane facing forward is the windscreen
                f=(Nm[:,1]>.35)&(c[:,1]>0); f2=(Nm[:,1]<-.35)&(c[:,1]>0)&(np.abs(c[:,0])<.75) if cfg.get('glass2s') else f&False; put('glass_windscreen','glass',d,f|f2); put('glass','glass',d,~(f|f2))
            continue
        mm='paint' if painted.search(m) else ('interior' if base=='interior' and not re.search('UCB_BOTTOM',m) else m)
        if door and not re.search('trunk',n): put('door_'+door,mm,d)
        elif re.search(r'light ?bar',n): put('lightbar',mm,d)
        else: put(base,mm,d)
    # one shared red lens for tail and brake: the brake lamp is a copy lying 2 mm in front, to be shown only while braking
    overlay=[]
    if 'lamp_tail' in G and 'lamp_brake' not in G: G['lamp_brake']=[('lamp_brake',P+N*.002,N,U) for _,P,N,U in G['lamp_tail']]; overlay.append('lamp_brake')
    if 'lamp_brake' in G and 'lamp_tail' not in G: G['lamp_tail']=[('lamp_tail',P,N,U) for _,P,N,U in G['lamp_brake']]; G['lamp_brake']=[('lamp_brake',P+N*.002,N,U) for _,P,N,U in G['lamp_tail']]; overlay.append('lamp_brake')
    # ---- anchors
    for nd,a in(('lamp_head','head'),('lamp_tail','tail'),('lamp_brake','brake'),('lamp_reverse','reverse')):
        for sd,q in((-1,'l'),(1,'r')):
            P=np.concatenate([p.mean(1) for _,p,_,_ in G.get(nd,[])]) if nd in G else np.zeros((0,3)); P=P[np.sign(P[:,0])==sd]
            if len(P): at['at_%s_%s'%(a,q)]=(P.min(0)+P.max(0))/2
    for q in 'lr':
        for nd in('lamp_indicator_'+q,'lamp_beacon_'+q):
            if nd in G: P=np.concatenate([p.mean(1) for _,p,_,_ in G[nd]]); 
            else: continue
            if 'ind' in nd: 
                for e,mk in(('f',P[:,1]>0),('r',P[:,1]<=0)): 
                    if mk.any(): at['at_ind_%s%s'%(e,q)]=(P[mk].min(0)+P[mk].max(0))/2
            else: at['at_beacon_'+q]=(P.min(0)+P.max(0))/2
    ex=[d for d in L if 'exhaust' in nm(d)]
    if ex: P=np.concatenate([d['P'].reshape(-1,3) for d in ex]); q=P[P[:,1]<P[:,1].min()+.03]; at['at_exhaust']=q.mean(0)
    # ---- steering wheel: plane by PCA, pivot at the hub
    piv={}; eye=None
    if 'steering_wheel' in G:
        P=np.concatenate([p.reshape(-1,3) for _,p,_,_ in G['steering_wheel']]); lo,hi=P.min(0),P.max(0); c=(lo+hi)/2; w,V=np.linalg.eigh(np.cov((P-c).T)); 
        r=P[np.linalg.norm(P-c,axis=1)>.80*np.linalg.norm(P-c,axis=1).max()]; w,V=np.linalg.eigh(np.cov((r-r.mean(0)).T)); ax=V[:,0]; ax=ax*np.sign(-ax[1] if abs(ax[1])>.2 else ax[2]); X=np.array([1.,0,0]); Y=-ax; Y=nz((Y-X*(Y@X))[None])[0]; Z=np.cross(X,Y); R=np.stack([X,Y,Z],1); c=r.mean(0); c[0]=(r[:,0].min()+r[:,0].max())/2; piv['pivot_steering']=(c,R,'steering_wheel',dict(lock=7.85)); G['steering_wheel']=[(m,(p-c)@R,n@R,u) for m,p,n,u in G['steering_wheel']]
        eye=c+np.array(cfg.get('eye',[0,-.50,.29])); at['at_eye_driver']=eye; at['at_eye_passenger']=eye*[-1,1,1]; at['at_cam_cabin']=np.array([-c[0]*.25,eye[1]-.34,eye[2]+.0]); info['steer']=dict(c=c.round(3).tolist(),tilt=round(math.degrees(math.asin(ax[2])),1))
    if 'glass_windscreen' in G: P=np.concatenate([p.reshape(-1,3) for _,p,_,_ in G['glass_windscreen']]); at['at_cam_dash']=np.array([0,P[:,1].max()-.24,P[:,2].min()+.10]); at['at_cam_bonnet']=np.array([0,P[:,1].max()+.30,P[:,2].min()+.12])
    if 'at_eye_driver' not in at and cfg.get('eyeside') and 'glass_windscreen' in G: P=np.concatenate([p.reshape(-1,3) for _,p,_,_ in G['glass_windscreen']]); eye=np.array([.36*cfg['eyeside'],P[:,1].max()-1.22,P[:,2].min()+.24]); at['at_eye_driver']=eye; at['at_eye_passenger']=eye*[-1,1,1]
    at['at_cam_bumper']=np.array([0,y1+.05,.55]); at['at_plate_rear']=np.concatenate([p.mean(1) for _,p,_,_ in G['plate_rear']]).mean(0) if 'plate_rear' in G else None
    # ---- gauges: our own face and needles over the painted cluster
    gz=cfg.get('gauge'); J=json.load(open(TEX+'gauges.json')); needles={}
    if gz is not None or cfg.get('gaugeuv',True):
        style=(gz or {}).get('style','us'); fr=None
        for d in L:
            if re.search('dashboard|interior',nm(d)) and re.search('GEN4DR',d['mat']):
                u=d['U'].mean(1); u=u%1; v=1-u[:,1]; m=(u[:,0]>.637)&(u[:,0]<.84)&((v<.121)|((v>.215)&(v<.268))); 
                m&=(nz(d['N'].mean(1))[:,1]<-.4)
                if m.any(): P=d['P'][m].reshape(-1,3); n=nz(d['N'][m].mean((0,1))[None])[0]; fr=(P,n); info['clusterfaces']=int(m.sum())
        if gz and 'c' in gz: c=np.array(gz['c']); t=math.radians(gz.get('tilt',12)); n=np.array([0,-math.cos(t),math.sin(t)]); w=gz['w']
        elif fr is not None: P,n=fr; n[0]=0; n=nz(n[None])[0]; up=np.cross([1.,0,0],n)*-1; up=up*np.sign(up[2]); a=P[:,0]; b=P@up; c=np.array([(a.min()+a.max())/2,0,0]); d0=np.median(P@n); bm=(b.min()+b.max())/2; c=c+up*bm+n*d0; w=min(np.ptp(a),np.ptp(b)*512/192*1.0)*(gz or {}).get('k',1.) ; info['cluster']=dict(c=c.round(3).tolist(),w=round(float(np.ptp(a)),3),h=round(float(np.ptp(b)),3))
        elif gz and gz.get('ray') and 'steer' in info:   # look for the instrument recess: rays from the wheel towards the dash
            wx,wy,wz=info['steer']['c']; D=[d for d in L if re.search(r'dash|interior|steering_col',nm(d)) and not re.search(r'steering_?wheel|seat',nm(d))]; A=np.concatenate([d['P'] for d in D]); e1=A[:,1]-A[:,0]; e2=A[:,2]-A[:,0]; dv=np.array([0,1.,0]); pv=np.cross(np.broadcast_to(dv,e2.shape),e2); det=(e1*pv).sum(1); ok=np.abs(det)>1e-12
            def hit(x,z): 
                o=np.array([x,wy+.02,z]); tv=o-A[:,0]; u=(tv*pv).sum(1)/np.where(ok,det,1); qv=np.cross(tv,e1); v=(qv@dv)/np.where(ok,det,1); t=(e2*qv).sum(1)/np.where(ok,det,1); k=ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)&(t>0); 
                if not k.any(): return None
                i=np.argmin(np.where(k,t,9)); n=nz(np.cross(e1[i],e2[i])[None])[0]; return o+dv*t[i],n*np.sign(-n[1])
            H_=[hit(x,z) for x in np.arange(wx-.30,wx+.301,.012) for z in np.arange(wz-.12,wz+.22,.010)]; H_=[h for h in H_ if h]; best=None
            for dz in(.03,.05,.07,.09,.11):
                h=hit(wx+gz.get('dx',0),wz+dz)
                if not h or h[1][1]>-.6: continue
                q=np.array([p for p,n in H_ if abs((p-h[0])@h[1])<.012 and n@h[1]>.93]); w_,h_=np.ptp(q[:,0]),np.ptp(q[:,2])
                if .16<w_<.56 and .05<h_<.24 and (best is None or len(q)>best[0]): best=(len(q),q,h[1])
            if best: _,q,n=best; n[0]=0; n=nz(n[None])[0]; c=(q.min(0)+q.max(0))/2; c=c+n*(np.median(q@n)-c@n); w=min(np.ptp(q[:,0]),np.ptp(q[:,2])*512/192)*gz.get('k',1.); info['cluster']=dict(c=c.round(3).tolist(),w=round(float(np.ptp(q[:,0])),3),h=round(float(np.ptp(q[:,2])),3))
            else: c=None; info['cluster']='no recess found'
        else: c=None
        if c is not None:
            up=np.cross([1.,0,0],n)*-1; up=up*np.sign(up[2]); rx=np.array([1.,0,0]); h=w*192/512; o=c+n*.004; q=[o-rx*w/2-up*h/2,o+rx*w/2-up*h/2,o+rx*w/2+up*h/2,o-rx*w/2+up*h/2]; uv=[(0,0),(1,0),(1,1),(0,1)]; tri=[(0,1,2),(0,2,3)]; G['gauges']=[('gauges',np.array([[q[i] for i in t] for t in tri]),np.tile(n,(2,3,1)),np.array([[uv[i] for i in t] for t in tri],float))]; Rg=np.stack([rx,-n,up],1); info['gauge']=dict(c=c.round(3).tolist(),w=round(float(w),3))
            for kk,g in J[style].items(): p=o+rx*(g['c'][0]-.5)*w+up*(g['c'][1]-.5)*h+n*.0025; Ln=g['r']*h; ww=.0022*w/.35; T=np.array([[(-ww,0,-Ln*.18),(ww,0,-Ln*.18),(ww*.45,0,Ln*.93)],[(-ww,0,-Ln*.18),(ww*.45,0,Ln*.93),(-ww*.45,0,Ln*.93)]]); a=np.linspace(0,2*math.pi,9); r0=Ln*.11; hub=np.array([[(0,-.001,0),(r0*math.cos(a[i]),-.001,r0*math.sin(a[i])),(r0*math.cos(a[i+1]),-.001,r0*math.sin(a[i+1]))] for i in range(8)]); G['needle_'+kk]=[('needle',T,np.tile([0,-1.,0],(2,3,1)),np.zeros((2,3,2))),('needlehub',hub,np.tile([0,-1.,0],(8,3,1)),np.zeros((8,3,2)))]; piv['pivot_'+kk]=(p,Rg,'needle_'+kk,dict(a0=math.radians(g['a0']),a1=math.radians(g['a1']),v0=g['v0'],v1=g['v1'],unit=g['unit']))
            info['gstyle']=style
    # ---- write objects
    old=list(bpy.context.scene.objects); mats={}
    def getmat(nm):
        if nm in mats: return mats[nm]
        m=None
        if nm in('mirror','needle','needlehub','gauges'):
            m=bpy.data.materials.new(nm); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=dict(mirror=(.92,.93,.94,1),needle=(.9,.25,.03,1),needlehub=(.02,.02,.02,1),gauges=(1,1,1,1))[nm]; b.inputs['Metallic'].default_value=1. if nm=='mirror' else 0.; b.inputs['Roughness'].default_value=.02 if nm=='mirror' else .45
            if nm=='gauges': t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(TEX+'gauges_%s.png'%info['gstyle']); t.image.pack(); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
        mats[nm]=m; return m
    srcmat={}
    for d in L:
        key='wheel' if d in W else None
        srcmat.setdefault(d['mat'],d['mat'])
    def resolve(node,nm,P=None):
        """our material name -> Blender material, copied from the source material it stands for"""
        if nm in('mirror','needle','needlehub','gauges'): return getmat(nm)
        k=nm
        if k in mats: return mats[k]
        src=None
        if nm.startswith('lamp_') or nm=='lens': src=next(d['mat'] for d in L if is_lens(d) and not re.search('bottom',d['mat'],re.I)) if not cfg.get('lensmat') else cfg['lensmat']
        elif nm=='paint': src=next(d['mat'] for d in L if painted.search(d['mat']))
        elif nm=='plate': src=next(d['mat'] for d in L if re.search('number ?plate',d['mat'],re.I))
        elif nm=='glass': src=next(d['mat'] for d in L if re.search('glass',d['mat'],re.I) and not is_lens(d))
        elif nm=='wheel': src=next(d['mat'] for d in W)
        elif nm=='interior': src=next(d['mat'] for d in L if intre.search(nm_(d)) and not re.search('UCB_BOTTOM',d['mat']))
        else: src=nm
        m=bpy.data.materials[src].copy(); m.name=nm if nm not in bpy.data.materials else nm+'_'; m.name=nm; mats[k]=m; return m
    nm_=nm; made={}
    root=bpy.data.objects.new('vehicle',None); bpy.context.scene.collection.objects.link(root)
    hinge={}
    for q in('fl','fr','rl','rr'):
        if 'door_'+q in G: P=np.concatenate([p.reshape(-1,3) for _,p,_,_ in G['door_'+q]]); sx=-1 if q[1]=='l' else 1; f=P[P[:,1]>P[:,1].max()-.12]; hinge[q]=np.array([sx*np.abs(f[:,0]).max()-sx*.04,P[:,1].max()-.03,0])
    for node,l in G.items():
        o0=at.get(node,np.zeros(3)) if node.startswith('wheel_') else np.zeros(3); par=root
        m=re.match(r'(glass_)?door_(..)$',node)
        if m and m.group(2) in hinge: o0=hinge[m.group(2)]
        V=[];N=[];U=[];MI=[];ms=[]
        for mt,P,Nn,Uu in l:
            b=resolve(node,mt); 
            if b.name not in [x.name for x in ms]: ms.append(b)
            MI+= [[x.name for x in ms].index(b.name)]*len(P); V.append(P.reshape(-1,3));N.append(Nn.reshape(-1,3));U.append(Uu.reshape(-1,2))
        V=np.concatenate(V); N=np.concatenate(N); U=np.concatenate(U); 
        if m and m.group(2) in hinge: V=V-o0
        MI=np.array(MI); key=np.concatenate([np.round(V,5),np.round(N,3),np.round(U,5),np.repeat(MI,3)[:,None]],1); _,fi,iv=np.unique(key,axis=0,return_index=True,return_inverse=True); T=iv.reshape(-1,3); good=(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2]); T=T[good]; MI=MI[good]
        me=bpy.data.meshes.new(node); me.from_pydata(V[fi].tolist(),[],T.tolist()); [me.materials.append(x) for x in ms]; me.polygons.foreach_set('material_index',MI); me.polygons.foreach_set('use_smooth',[True]*len(T)); ul=me.uv_layers.new(name='UVMap'); li=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',li); ul.data.foreach_set('uv',U[fi][li].ravel()); me.normals_split_custom_set_from_vertices(N[fi].tolist()); me.update()
        o=bpy.data.objects.new(node+'__new',me); bpy.context.scene.collection.objects.link(o); o.location=o0; o.parent=root; made[node]=o
    for pn,(p,R,child,ex) in piv.items():
        e=bpy.data.objects.new(pn,None); bpy.context.scene.collection.objects.link(e); e.location=p; e.rotation_mode='QUATERNION'; e.rotation_quaternion=Matrix(R.tolist()).to_quaternion(); e.parent=root; made[child].parent=e; [made[child].__setitem__(a,b) for a,b in ex.items()]
        if child.startswith('needle'): made[child].rotation_euler=(0,-ex['a0'],0)
    for q,h in hinge.items():
        made['door_'+q]['open']=(-1.15 if q[1]=='l' else 1.15)
        if 'glass_door_'+q in made: g=made['glass_door_'+q]; g.parent=made['door_'+q]; g.location=(0,0,0)
    for nd,e in EMIT.items():
        if nd in made: made[nd]['emit']=e; (made[nd].__setitem__('overlay',True) if nd in overlay else None)
    for a,p in at.items():
        if a.startswith('at_') and p is not None: e=bpy.data.objects.new(a+'__new',None); e.location=p; e.parent=root; bpy.context.scene.collection.objects.link(e); made[a]=e
    for o in old: bpy.data.objects.remove(o)
    for a,o in made.items(): o.name=a; (setattr(o.data,'name',a) if o.type=='MESH' else None)
    allP=np.concatenate([d['P'].reshape(-1,3) for d in L]); wb=float(at['wheel_fr'][1]-at['wheel_rr'][1]) if 'wheel_fr' in at and 'wheel_rr' in at else 0
    meta=dict(name=os.path.basename(out)[:-4],kind='car',cockpit='steering_wheel' in G,live_gauges='gauges' in G,doors=any(k.startswith('door_') for k in G),length=round(float(np.ptp(allP[:,1])),3),width=round(float(np.ptp(allP[:,0])),3),height=round(float(allP[:,2].max()),3),wheelbase=round(wb,3),track=round(float(at['wheel_fr'][0]-at['wheel_fl'][0]),3) if 'wheel_fl' in at else 0,wheel_radius=round(float(np.mean([info[q]['R'] for q in wh])),3) if wh else 0,licence=man['licence'],author=man['author'],source=man['source'],title=man['name'],modified='re-oriented, scaled, re-grouped, lamps/gauges split')
    root['vehicle']=json.dumps(meta); root.name=meta['name']
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False)
    tr={k:sum(len(x[1]) for x in v) for k,v in G.items()}; print('CONV',slug,json.dumps(meta)); print('   tris',sum(tr.values()),{k:v for k,v in tr.items() if not k.startswith('needle')}); print('   info',{k:(v if k in('steer','gauge','cluster','clusterfaces','gstyle') else dict(yaw=round(v['yaw'],1),R=round(v['R'],3)) if isinstance(v,dict) and 'yaw' in v else v) for k,v in info.items()},'overlay',overlay)
if __name__=='__main__':
    a=sys.argv[sys.argv.index('--')+1:]; A=dict(zip([x.lstrip('-') for x in a[::2]],a[1::2])); main(A['slug'],A['out'],json.loads(A.get('cfg','{}')))
