# convert_craft.py - aircraft, helicopters, motorcycles into the node scheme. blender -b --factory-startup --python convert_craft.py -- --only all
# spin axes in three.js: propeller.rotation.z, rotor_main.rotation.y, rotor_tail.rotation.x, wheel_*.rotation.x; hinged surfaces: rotation.x (rudder: rotation.y)
import bpy,sys,os,re,json,math,numpy as np; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix
from convert_car import harvest,rot,bb,ROOT,TEX,comps; from cg_core import nz,rotm
YAW={'+y':0,'-y':180,'+x':90,'-x':-90}
box=lambda x0,x1,y0,y1,z0,z1: (lambda c,s: x0<=c[0]<=x1 and y0<=c[1]<=y1 and z0<=c[2]<=z1)
C=dict(
 aircraft_light=dict(slug='ac_cessna_tony',front='-y',scale=.80,kind='aircraft',drop='g1000|mech_intr|Cube\\.17[68]|wheel_pants_x',glass='glass|window',
   names=[(r'^prop','propeller'),(r'^aileron\.001','aileron_l'),(r'^aileron\.000','aileron_r'),(r'^flaps','flaps'),(r'^elvto','elevator'),(r'^rudder','rudder')],hinge=['aileron_l','aileron_r','flaps','elevator','rudder'],
   split=[('yoke',lambda n,m,c,s: 'collums' in m)],aero=dict(c=(-.165,.872,1.372),w=.475,tilt=4),eye=(-.245,.215,1.585),panelnode='instruments'),
 aircraft_light_b=dict(slug='ac_cessna_osm',front='+y',yaw=14.6,scale=.0088,kind='aircraft',glass='windows',split=[('propeller',lambda n,m,c,s: m=='xtra' and c[1]>3.2 and s[0]>.85 and s[1]<.45)]),
 jet_trainer=dict(slug='jet_t38',front='-x',scale=1.02,kind='aircraft',glass='transparent',thin=[('master|gears|_NONE|transponder|fuelctrl|hydrolic|fuelflow|intercom|egt|clock|tac|hsi|adi|seat',.30)],droprear=True,inst=dict(pat=r'_(asi|alt|vsi|tac|egt|fuel|fuelflow|aoa|accel|g|hsi|clock|nozzle|oil|cabin)\.png',front=True),eyefrom=dict(pat='_asi|_alt|_vsi',front=True,d=(0,-.66,.40))),
 heli_huey=dict(slug='heli_uh1n',front='-x',scale=1.0,kind='helicopter',glass='transparent',thin=[('DefaultWhite_texture',.36),('interior',.45),('vents',.2),('alt|asi|_ai|Turn|vsi|torque|Fuelflow',.6)],inst=dict(pat=r'_(asi|alt|vsi|torque|rad-alt|Fuelflow)\.png'),
   split=[('rotor_main',lambda n,m,c,s: 'mainrotor' in m and c[2]>1.2 and (s[0]>.35 or s[1]>.35)),('rotor_tail',lambda n,m,c,s: 'tailrotor' in m)],eyefrom=dict(pat='asi|alt.png|vsi|torque|_ai',d=(.44,-.74,.36))),
 fighter_twin=dict(slug='jet_mig29',front='-x',scale=.00979,kind='aircraft',glass='Glass',thinall=26000),
 fighter_single=dict(slug='jet_f2a',front='-y',scale=.965,kind='aircraft',glass='GLASS'),
 attack_jet=dict(slug='jet_a10',front='+y',scale=1.22,kind='aircraft',glass='glass|canopy|cockpitglass',thinall=26000),
 motorcycle_70s=dict(slug='moto_xs1',front='-y',scale=.24,kind='motorcycle',glass='acmat_19',lamps=[('lamp_head','acmat_12$')],bike=((.76,-.71),.37)),
 motorcycle_custom=dict(slug='moto_jawa',front='-x',scale=1.0,kind='motorcycle',glass='glass',bike=((.74,-.62),.32)),
)
# national / agency marks to remove: image index -> rectangles in the 1024-pixel grid of the stored image
MARKS=dict(jet_t38={0:[(95,714,152,761),(877,917,931,966)]},
 heli_uh1={17:[(330,649,372,692),(679,836,720,879),(51,753,94,781),(940,935,983,961),(834,609,862,644),(183,794,211,829)]},
 heli_uh1n={15:[(331,656,474,684),(572,842,715,870),(508,627,566,690),(480,813,539,877),(743,609,772,638),(270,794,298,823),(637,270,681,317),(675,456,720,502)]},
 jet_f2a={2:[(106,603,162,659),(631,603,687,659),(595,281,651,337),(35,339,75,379),(106,339,146,379),(866,580,922,626),(866,913,922,960)]},
 jet_mig21={4:[(219,181,343,305),(678,181,805,305),(143,691,270,815),(756,691,883,815)],0:[(867,844,913,890),(867,947,913,993)]})
def inpaint(a,r):
    """membrane fill: smooth surface through the pixels round the rectangle, plus the grain of the neighbourhood"""
    x0,y0,x1,y1=r; q=a[y0-1:y1+1,x0-1:x1+1].copy(); m=q[[0,-1]].reshape(-1,q.shape[2]).mean(0)*.5+q[:,[0,-1]].reshape(-1,q.shape[2]).mean(0)*.5; q[1:-1,1:-1]=m
    for _ in range(1200): q[1:-1,1:-1]=.25*(q[:-2,1:-1]+q[2:,1:-1]+q[1:-1,:-2]+q[1:-1,2:])
    q[1:-1,1:-1]+=np.random.default_rng(2).normal(0,.008,q[1:-1,1:-1].shape[:2])[...,None]; a[y0-1:y1+1,x0-1:x1+1]=q
def demark(slug):
    for i,R in MARKS.get(slug,{}).items():
        im=bpy.data.images.get('Image_%d'%i) or next((q for q in bpy.data.images if re.search(r'(^|_)%d(\.|$)'%i,q.name)),None)
        if im is None: print('NO IMAGE',slug,i,[q.name for q in bpy.data.images][:6]); continue
        w,h=im.size; a=np.array(im.pixels[:],np.float32).reshape(h,w,-1)[::-1].copy(); k=w/1024
        for r in R: inpaint(a,[int(v*k) for v in r])
        if slug=='heli_uh1n': m=(a[...,2]>a[...,0]+.16)&(a[...,2]>.3); a[m,:3]=a[m,:3].mean(1,keepdims=True)*.45   # service stripe to plain dark grey
        im.pixels.foreach_set(np.clip(a[::-1],0,1).ravel()); im.update(); im.pack(); print('DEMARKED',slug,im.name,len(R))
def main(name):
    c=C[name]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=ROOT+'downloads/models/%s/src.glb'%c['slug']); man=json.load(open(ROOT+'downloads/manifest.json'))[c['slug']]; demark(c['slug'])
    ms=[o for o in bpy.data.objects if o.type=='MESH']; tot=sum(len(o.data.polygons) for o in ms)
    for o in ms:
        k=1.; mn=' '.join(m.name for m in o.data.materials if m)
        for pat,r in c.get('thin',[]): k=r if re.search(pat,mn) else k
        if c.get('thinall') and tot>c['thinall']: k=c['thinall']/tot
        if k<1 and len(o.data.polygons)>120: bpy.context.view_layer.objects.active=o; m=o.modifiers.new('w','WELD'); m.merge_threshold=1e-5; m=o.modifiers.new('d','DECIMATE'); m.ratio=k; bpy.ops.object.modifier_apply(modifier='w'); bpy.ops.object.modifier_apply(modifier='d')
    L=[d for d in harvest() if not (c.get('drop') and re.search(c['drop'],d['name']+' '+d['mat'],re.I)) and d['mat']!='-']
    rot(L,rotm('Z',YAW[c['front']]+c.get('yaw',0)))
    for d in L: d['P']=d['P']*c['scale']
    lo,hi=bb(L); sh=np.array([0. if abs(lo[0]+hi[0])<.12*(hi[0]-lo[0]) and c['kind']!='motorcycle' else -(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,-lo[2]]) if name!='aircraft_light' else np.array([0,0,-lo[2]]); 
    if name=='aircraft_light_b': sh[0]=-(lo[0]+hi[0])/2
    rot(L,np.eye(3),sh); lo,hi=bb(L); G={}; piv={}; at={}; extra={}
    def put(n,d,m): (G.setdefault(n,[]).append(dict(name=d['name'],mat=d['mat'],P=d['P'][m],N=d['N'][m],U=d['U'][m])) if m.any() else None)
    # ---- live instrument needles: thin parts that start at the centre of a round dial
    inst=c.get('inst'); I=[]
    if inst or c.get('eyefrom'):
        ef=c['eyefrom']; Q=np.concatenate([d['P'].reshape(-1,3) for d in L if re.search(ef['pat'],d['mat'])]); 
        if ef.get('front'): Q=Q[Q[:,1]>(Q[:,1].min()+Q[:,1].max())/2]
        pc=(np.percentile(Q,2,axis=0)+np.percentile(Q,98,axis=0))/2; yp=pc[1]; e=pc+np.array(ef['d']); e[0]=pc[0]*0-abs(ef['d'][0]) if ef['d'][0] else 0.; at['at_eye_driver']=e; 
        if ef['d'][0]: at['at_eye_passenger']=e*[-1,1,1]
        if c.get('droprear'):   # second cockpit: keep shell and panel, drop its knobs and dials
            for d in L:
                if re.search(r'\.png|_NONE',d['mat']) and not re.search('seat|color|texture|panel',d['mat']): m=d['P'].mean((1))[:,1]>yp-.55; d['P'],d['N'],d['U']=d['P'][m],d['N'][m],d['U'][m]
            L=[d for d in L if len(d['P'])]
    for d in L:
        P=d['P']; un=np.ones(len(P),bool)
        if inst:
            r=re.search(inst['pat'],d['mat'])
            if r:
                q=comps(P,1e-5); ids=[i for i in set(q)]; B={i:(P[q==i].reshape(-1,3).min(0),P[q==i].reshape(-1,3).max(0)) for i in ids}
                dials=[(i,(l+h)/2,max(h[0]-l[0],h[2]-l[2])/2) for i,(l,h) in B.items() if (q==i).sum()>=10 and .035<h[0]-l[0]<.13 and .85<(h[0]-l[0])/max(1e-6,h[2]-l[2])<1.18]
                for i in ids:
                    l,h=B[i]; s=h-l; big=max(s[0],s[2]); 
                    if big<.010 or min(s[0],s[2])>.45*big or big>.07: continue
                    cc=(l+h)/2; best=[(np.hypot(*(cc-dc)[[0,2]]),dc,dr) for _,dc,dr in dials if abs(cc[1]-dc[1])<.02]
                    if not best: continue
                    dist,dc,dr=min(best,key=lambda t:t[0]); v=P[q==i].reshape(-1,3); rr=np.hypot(v[:,0]-dc[0],v[:,2]-dc[2])
                    if dist<.62*dr and rr.min()<.10*dr and rr.max()<1.02*dr and rr.max()>.35*dr:
                        n='needle_'+r.group(1).lower().replace('-','_'); k=1
                        while n in G: k+=1; n='needle_%s_%d'%(r.group(1).lower().replace('-','_'),k)
                        far=v[np.argmax(rr)]; ang=math.atan2(far[0]-dc[0],far[2]-dc[2]); m=q==i; put(n,d,m); un&=~m; piv[n]=np.array([dc[0],(l[1]+h[1])/2,dc[2]]); R=rotm('Y',-math.degrees(ang))
                        for g in G[n]: g['P']=(g['P']-piv[n])@R.T; g['N']=g['N']@R.T
                        extra[n]=dict(rest=-ang,note='rotation.z=0 points to 12 o clock'); I.append(n)
        nm=next((n for p,n in c.get('names',[]) if re.search(p,d['name'])),None)
        if nm: put(nm,d,un); continue
        if c.get('split') or c.get('bike'):
            q=comps(P,1e-4)
            for i in set(q):
                m=(q==i)&un; v=P[q==i].reshape(-1,3); l,h=v.min(0),v.max(0); cc,s=(l+h)/2,h-l
                for n,f in c.get('split',[]):
                    if f(d['name'],d['mat'],cc,s): n2=n+('_l' if cc[0]<0 else '_r') if n=='yoke' else n; put(n2,d,m); un&=~m; break
                if c.get('bike'):
                    (yf,yr),R0=c['bike']; ys=-(bbraw[0][1]+bbraw[1][1])/2 if False else 0
                    for n,yw in(('wheel_f',yf),('wheel_r',yr)):
                        yy=yw+sh[1]
                        if abs(cc[1]-yy)<.05 and abs(cc[2]-R0)<.06 and s[1]<.78 and .82<s[1]/max(s[2],1e-6)<1.2 and s[0]<.34 and (q==i).sum()>8 and un[q==i].any(): put(n,d,m); un&=~m
        for n,p in c.get('lamps',[]):
            if re.search(p,d['mat']): put(n,d,un); un&=False
        gl=c.get('glass') and re.search(c['glass'],d['mat']+' '+d['name']); put('glass' if gl else 'body',d,un)
    for n in list(G):
        P=np.concatenate([d['P'].reshape(-1,3) for d in G[n]]); l,h=P.min(0),P.max(0)
        if n in('propeller','rotor_main','rotor_tail') or n.startswith(('wheel_','yoke')): piv[n]=(l+h)/2
        elif n in c.get('hinge',[]): f=P[P[:,1]>h[1]-.05]; piv[n]=np.array([(l[0]+h[0])/2,h[1]-.01,f[:,2].mean()])
        if n in piv and not n.startswith('needle_'):
            for d in G[n]: d['P']=d['P']-piv[n]
    if name=='heli_huey' and 'rotor_main' in piv: pass
    if c.get('eye'): at['at_eye_driver']=np.array(c['eye'])+[0,0,sh[2]]; at['at_eye_passenger']=at['at_eye_driver']*[-1,1,1]
    at['at_nose']=np.array([0,hi[1]+.05,(lo[2]+hi[2])*.4]); at['at_tail']=np.array([0,lo[1],hi[2]*.6]); at['at_chase']=np.array([0,lo[1]-6,hi[2]+1.5]) if c['kind']!='motorcycle' else np.array([0,lo[1]-2.5,1.5])
    if c['kind']!='motorcycle': at['at_wing_l']=np.array([lo[0],0,(lo[2]+hi[2])/2]); at['at_wing_r']=np.array([hi[0],0,(lo[2]+hi[2])/2])
    else: at['at_eye_driver']=np.array([0,-.12,1.42])
    # ---- replacement steam-gauge panel
    quads=[]
    if c.get('aero'):
        a=c['aero']; t=math.radians(a['tilt']); n=np.array([0,-math.cos(t),math.sin(t)]); up=np.array([0,math.sin(t),math.cos(t)]); rx=np.array([1.,0,0]); w=a['w']; h=w/2; o=np.array(a['c'])+[0,0,sh[2]]; J=json.load(open(TEX+'gauges.json'))['aero']; quads.append(('gauges','gauges_aero.png',o,rx,up,n,w,h)); Rg=np.stack([rx,-n,up],1)
        for k,g in J.items():
            p=o+rx*(g['c'][0]-.5)*w+up*(g['c'][1]-.5)*h+n*.002; r0=g['r']*h; ln=r0*.92
            if k in('attitude','heading'): quads.append(('disc_'+k,'horizon.png' if k=='attitude' else 'compass.png',p,rx,up,n,r0*2*.98,'disc')); continue
            W_=.0016; tri=np.array([[(-W_,0,-ln*.2),(W_,0,-ln*.2),(W_*.5,0,ln)],[(-W_,0,-ln*.2),(W_*.5,0,ln),(-W_*.5,0,ln)]]); 
            if k=='turn': tri=np.concatenate([[[(-ln*.8,0,-.0012),(ln*.8,0,-.0012),(ln*.8,0,.0012)],[(-ln*.8,0,-.0012),(ln*.8,0,.0012),(-ln*.8,0,.0012)]],[[(-ln*.10,0,-ln*.10),(ln*.10,0,-ln*.10),(0,0,ln*.28)]]])
            G['needle_'+k]=[dict(name=k,mat='needle',P=tri+np.array([0,-.0008*(2 if k=='altitude' else 1),0]),N=np.tile([0,-1.,0],(len(tri),3,1)),U=np.zeros((len(tri),3,2)))]; piv['needle_'+k]=p; extra['needle_'+k]=dict(a0=math.radians(g['a0']),a1=math.radians(g['a1']),v0=g['v0'],v1=g['v1'],unit=g['unit'],frame=Rg)
    old=list(bpy.context.scene.objects); root=bpy.data.objects.new(name,None); bpy.context.scene.collection.objects.link(root); made=[]; nm_=None
    def mat_(m):
        if m=='needle':
            q=bpy.data.materials.get('needle') or bpy.data.materials.new('needle'); q.use_nodes=True; b=q.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(.9,.88,.8,1); b.inputs['Roughness'].default_value=.5; return q
        return bpy.data.materials[m]
    def mesh(n,V,N,U,MI,ms):
        key=np.concatenate([np.round(V,5),np.round(N,3),np.round(U,5),np.repeat(MI,3)[:,None]],1); _,fi,iv=np.unique(key,axis=0,return_index=True,return_inverse=True); T=iv.reshape(-1,3); ok=(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2]); T=T[ok]; M_=np.array(MI)[ok]; me=bpy.data.meshes.new(n); me.from_pydata(V[fi].tolist(),[],T.tolist()); [me.materials.append(x) for x in ms]; me.polygons.foreach_set('material_index',M_); me.polygons.foreach_set('use_smooth',[True]*len(T)); ul=me.uv_layers.new(name='UVMap'); li=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',li); ul.data.foreach_set('uv',U[fi][li].ravel()); me.normals_split_custom_set_from_vertices(N[fi].tolist()); me.update(); return me
    def add(n,me,p,frame=None):
        par=root
        if frame is not None: e=bpy.data.objects.new('pivot_'+n.replace('needle_','').replace('disc_','')+'__n',None); bpy.context.scene.collection.objects.link(e); e.location=p; e.rotation_mode='QUATERNION'; e.rotation_quaternion=Matrix(np.array(frame).tolist()).to_quaternion(); e.parent=root; made.append((e,e.name[:-3])); par=e; p=(0,0,0)
        o=bpy.data.objects.new(n+'__n',me); bpy.context.scene.collection.objects.link(o); o.parent=par; o.location=p; made.append((o,n)); return o
    for n,l in G.items():
        ms=[];MI=[]
        for d in l: m=mat_(d['mat']); (ms.append(m) if m not in ms else None); MI+= [ms.index(m)]*len(d['P'])
        if n.startswith('lamp_'): ms=[x.copy() for x in ms]; [setattr(x,'name',n) for x in ms]
        x=extra.get(n,{}); o=add(n,mesh(n,np.concatenate([d['P'].reshape(-1,3) for d in l]),np.concatenate([d['N'].reshape(-1,3) for d in l]),np.concatenate([d['U'].reshape(-1,2) for d in l]),np.array(MI),ms),piv.get(n,(0,0,0)),x.get('frame'))
        for a,b in x.items(): (o.__setitem__(a,b) if a!='frame' else None)
        if 'rest' in x: o.rotation_euler=(0,-x['rest'],0)
        if 'a0' in x: o.rotation_euler=(0,-x['a0'],0)
        if n=='lamp_head': o['emit']=[1,.86,.66]
    for n,tex,o_,rx,up,nn,w,h in quads:
        m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(TEX+tex); t.image.pack(); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.4
        if h=='disc':
            a=np.linspace(0,2*math.pi,33); P=np.array([[(0,0,0),(w/2*math.cos(a[i]),0,w/2*math.sin(a[i])),(w/2*math.cos(a[i+1]),0,w/2*math.sin(a[i+1]))] for i in range(32)]); ky=.25 if 'attitude' in n else .5; U=np.stack([.5+P[...,0]/w*(.5 if 'attitude' in n else 1),.5+P[...,2]/w*ky*2*(1 if ky==.5 else .5)],-1); ob=add(n,mesh(n,P.reshape(-1,3),np.tile([0,-1.,0],(96,1)),U.reshape(-1,2),np.zeros(32,int),[m]),o_-nn*.0008,np.stack([rx,-nn,up],1)); ob['use']='attitude: rotation.z=roll, material.map.offset.y += pitch_deg*0.0078' if 'attitude' in n else 'rotation.z = heading in radians'
        else: q=[o_-rx*w/2-up*h/2,o_+rx*w/2-up*h/2,o_+rx*w/2+up*h/2,o_-rx*w/2+up*h/2]; uv=[(0,0),(1,0),(1,1),(0,1)]; tr=[0,1,2,0,2,3]; add(n,mesh(n,np.array([q[i] for i in tr]),np.tile(nn,(6,1)),np.array([uv[i] for i in tr],float),np.zeros(2,int),[m]),(0,0,0))
    for a,p in at.items(): e=bpy.data.objects.new(a+'__n',None); e.location=p; e.parent=root; bpy.context.scene.collection.objects.link(e); made.append((e,a))
    for o in old: bpy.data.objects.remove(o)
    root.name=name
    for o,n in made: o.name=n; (setattr(o.data,'name',n) if o.type=='MESH' else None)
    s=(hi-lo).round(2).tolist(); root['vehicle']=json.dumps(dict(name=name,kind=c['kind'],length=s[1],width=s[0],height=s[2],licence=man['licence'],author=man['author'],source=man['source'],title=man['name'],modified='re-oriented, scaled, re-grouped, decimated, instruments made live')); out=ROOT+'glb/raw/%s.glb'%name
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False); print('CRAFT',name,'LxWxH',s[1],s[0],s[2],'tris',sum(len(d['P']) for l in G.values() for d in l),{n:sum(len(d['P']) for d in l) for n,l in G.items()},'eye',np.round(at.get('at_eye_driver',np.zeros(3)),2).tolist())
if __name__=='__main__':
    a=sys.argv[sys.argv.index('--')+1:]; o=a[1]
    for n in (C if o=='all' else o.split(',')):
        try: main(n)
        except Exception as e: import traceback; print('FAILED',n,e); traceback.print_exc()
