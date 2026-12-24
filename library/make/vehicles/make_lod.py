# make_lod.py -- --in glb/raw/x.glb --out glb/raw/x_lod.glb [--tris 4200] : traffic version. Same names for wheels, glass and lamps; everything else merged, untextured parts share one vertex-coloured material
import sys,os,re,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy,numpy as np
def main(inp,out,tris):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=inp); bpy.context.view_layer.update(); S=bpy.context.scene; objs={o.name:o for o in S.objects}
    root=next(o for o in S.objects if o.parent is None and o.type=='EMPTY'); extras={k:root[k] for k in root.keys()}; keep=re.compile(r'^(wheel_..|glass.*|lamp_(head|tail|brake|reverse|indicator_[lr]|beacon_[lr]|sign|cabin|pods))$'); drop=re.compile(r'^(needle|gauges|steering_wheel|radio_display|mirror_|lamp_spot|lamp_marker|disc_)')
    def bake(o): M=o.matrix_world.copy(); o.parent=None; o.matrix_world=M
    at={o.name:o.matrix_world.translation.copy() for o in S.objects if o.name.startswith('at_')}; em={o.name:list(o['emit']) for o in S.objects if 'emit' in o}
    groups={}
    for n,o in list(objs.items()):
        if o.type!='MESH' or drop.match(n): continue
        t=n if keep.match(n) else 'body'; t='glass' if t.startswith('glass') else t; o.data=o.data.copy(); bake(o); groups.setdefault(t,[]).append(o)
    for o in list(S.objects):
        if not any(o in l for l in groups.values()): bpy.data.objects.remove(o)
    misc=bpy.data.materials.new('misc'); misc.use_nodes=True; nt=misc.node_tree; b=nt.nodes['Principled BSDF']; ca=nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name='Col'; nt.links.new(ca.outputs['Color'],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.5; b.inputs['Metallic'].default_value=0.
    def plain(m):
        if not m or not m.use_nodes: return None
        p=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not p or p.inputs['Base Color'].is_linked or p.inputs['Alpha'].default_value<.99: return None
        c=p.inputs['Base Color'].default_value; return [c[0],c[1],c[2],1.]
    total=0; made={}; wb={}
    for t,l in groups.items():
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in l]; bpy.context.view_layer.objects.active=l[0]; (bpy.ops.object.join() if len(l)>1 else None); o=bpy.context.view_layer.objects.active; made[t]=o; me=o.data
        n=len(me.polygons); piv=None
        if t.startswith('wheel_'): V_=np.array([o.matrix_world@x.co for x in me.vertices]); wb[t]=(V_.min(0),V_.max(0))
        if t.startswith('wheel_'): target=150
        elif t=='body': target=tris
        elif t=='glass': target=max(90,int(n*.35))
        else: target=max(12,int(n*.35))
        if t.startswith('lamp_'): o.modifiers.new('d','DECIMATE').ratio=min(1,target/max(1,n))
        else:
            m=o.modifiers.new('w','WELD'); m.merge_threshold=.004 if t!='glass' else .0005; m=o.modifiers.new('d','DECIMATE'); m.ratio=min(1,target/max(1,n)); m.use_symmetry=False
        dg=bpy.context.evaluated_depsgraph_get(); me2=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=me2; me=me2; me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.update()
        if t.startswith('wheel_') and all(plain(m) for m in me.materials if m):   # untextured wheel: build a clean cheap one instead of decimating spokes
            v=np.array([x.co for x in l[0].data.vertices]) if False else None; lo=np.array(wb[t][0]); hi=np.array(wb[t][1]); R_=(hi[2]-lo[2])/2; w=(hi[0]-lo[0])/2; c=(lo+hi)/2; sd=1 if c[0]>0 else -1; N_=14; V=[];F=[];CC=[]; prof=[(R_*.62,-w,0),(R_*.97,-w*.8,0),(R_*.97,w*.8,0),(R_*.62,w,0),(R_*.60,w*.45,1),(R_*.18,w*.62,1),(0,w*.62,1)]
            for r_,a_,_ in prof:
                for i in range(N_): q=2*np.pi*i/N_; V.append((sd*a_,r_*np.cos(q),r_*np.sin(q)))
            for j in range(len(prof)-1):
                for i in range(N_): a,b=j*N_+i,j*N_+(i+1)%N_; f=(a,a+N_,b+N_,b) if sd>0 else (b,b+N_,a+N_,a); F.append(f); CC.append((.02,.02,.021,1) if prof[j+1][2]==0 else (.30,.31,.32,1))
            me=bpy.data.meshes.new(t); me.from_pydata(V,[],F); me.validate(); me.materials.append(misc); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.update(); o.data=me; o.matrix_world=__import__('mathutils').Matrix.Translation(c.tolist()); me.set_sharp_from_angle(angle=.75); col=me.color_attributes.new('Col','BYTE_COLOR','CORNER'); C=np.ones((len(me.loops),4)); 
            for p in me.polygons:
                for li in p.loop_indices: C[li]=CC[p.index] if p.index<len(CC) else (.3,.3,.3,1)
            col.data.foreach_set('color',C.ravel().astype(np.float32)); me.color_attributes.active_color=col; total+=len(me.polygons)*2; continue
        if 'custom_normal' in me.attributes: me.attributes.remove(me.attributes['custom_normal'])
        me.set_sharp_from_angle(angle=.75)
        if t=='body' or t.startswith('wheel_'):
            col=me.color_attributes.new('Col','BYTE_COLOR','CORNER'); P=[plain(m) if m and m.name.split('.')[0] not in('paint',) else None for m in me.materials]; C=np.ones((len(me.loops),4)); idx=len(me.materials); me.materials.append(misc)
            for p in me.polygons:
                c=P[p.material_index] if p.material_index<len(P) else None
                if c: 
                    for li in p.loop_indices: C[li]=c
                    p.material_index=idx
            col.data.foreach_set('color',C.ravel().astype(np.float32)); me.color_attributes.active_color=col; me.color_attributes.render_color_index=0
            used={p.material_index for p in me.polygons}; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.material_slot_remove_unused()
            if t.startswith('wheel_'): bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY',center='BOUNDS')
        total+=len(me.polygons)
    r=bpy.data.objects.new('ROOT_',None); S.collection.objects.link(r); [r.__setitem__(k,v) for k,v in extras.items() if not k.startswith('_')]; r['lod']=1
    for t,o in made.items(): o.parent=r; o.name=t; o.data.name=t; (o.__setitem__('emit',em[t]) if t in em else None)
    for n,p in at.items():
        if re.match(r'at_(head|tail|brake|beacon|sign|exhaust|cabin)',n): e=bpy.data.objects.new(n,None); e.location=p; e.parent=r; S.collection.objects.link(e)
    r.name=os.path.basename(out)[:-4]; bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_vertex_color='MATERIAL'); print('LOD',os.path.basename(out),'tris',total)
a=sys.argv[sys.argv.index('--')+1:]; A=dict(zip([x.lstrip('-') for x in a[::2]],a[1::2]))
for n in A['names'].split(','): main(A['dir']+'/'+n+'.glb',A['dir']+'/'+n+'_lod.glb',int(A.get('tris','4200')))
