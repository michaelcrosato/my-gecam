# Rocketbox avatar FBX -> neutral raw dump (json+bin) on the canonical skeleton. Pure read; no Blender export involved.
#   blender -b --factory-startup -noaudio --python rb_extract_avatar.py -- OUTDIR AVATAR_DIR [AVATAR_DIR...]
import bpy, sys, os, json, glob, numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from canon import *
# blendshapes worth shipping: 14 visemes + a small expression set. name in file -> output name
SHAPES=[('AA_VI_01_PP','viseme_PP'),('AA_VI_02_FF','viseme_FF'),('AA_VI_03_TH','viseme_TH'),('AA_VI_04_DD','viseme_DD'),('AA_VI_05_KK','viseme_kk'),
 ('AA_VI_06_CH','viseme_CH'),('AA_VI_07_SS','viseme_SS'),('AA_VI_08_nn','viseme_nn'),('AA_VI_09_RR','viseme_RR'),('AA_VI_10_aa','viseme_aa'),
 ('AA_VI_11_E','viseme_E'),('AA_VI_12_I','viseme_ih'),('AA_VI_13_O','viseme_oh'),('AA_VI_14_U','viseme_ou'),
 ('AK_09_EyeBlinkLeft','blinkLeft'),('AK_10_EyeBlinkRight','blinkRight'),('AU_05_UpperLidRaiser','eyesWide'),('AU_44_Squint','eyesSquint'),
 ('AK_03_BrowInnerUp','browInnerUp'),('AU_02_OuterBrowRaiser','browOuterUp'),('AU_04_BrowLowerer','browDown'),
 ('AK_25_JawOpen','jawOpen'),('AU_12_LipCornerPuller','smile'),('AU_15_LipCornerDepressor','frown'),('AU_20_LipStretcher','mouthStretch'),
 ('AU_09_NoseWrinkler','noseSneer'),('AU_10_UpperLipRaiser','upperLipUp'),('AU_24_LipPressor','lipPress')]
argv=sys.argv[sys.argv.index('--')+1:]; OUT=argv.pop(0); os.makedirs(OUT,exist_ok=True)
for d in argv:
    name=os.path.basename(os.path.normpath(d))
    fbx=(glob.glob(d+'/Export/*_facial.fbx')+glob.glob(d+'/Export/*.fbx'))[0]
    dst=f'{OUT}/{name}'
    if os.path.exists(dst+'.json') and os.path.getmtime(dst+'.json')>max(os.path.getmtime(fbx),os.path.getmtime(__file__)): print('SKIP',name); continue
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=fbx)
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
    AW=np.array(arm.matrix_world)
    bind={}; pos={}
    for b in arm.data.bones:
        if b.name in B2C:
            M=AW@np.array(b.matrix_local); bind[B2C[b.name]]=BL2GL@orth(M); pos[B2C[b.name]]=BL2GL@M[:3,3]
    JN=[c for b,c,p in ALL if c in pos]; JI={c:i for i,c in enumerate(JN)}   # some avatars lack bones: index what is there
    missing=[c for b,c,p in ALL if c not in pos]
    O=canon_O(bind); N={c:bind[c]@O[c].T for c in bind}
    tex={os.path.basename(p).lower():os.path.abspath(p) for p in glob.glob(d+'/Textures/*')}
    prims=[]; blob=[]; off=0; targets=[]
    def put(a):
        global off
        b=np.ascontiguousarray(a).tobytes(); o=off; blob.append(b); off+=len(b); return o
    top=0
    for o in [o for o in bpy.data.objects if o.type=='MESH']:
        me=o.data; me.calc_loop_triangles(); MW=np.array(o.matrix_world); R=orth(MW)
        nv=len(me.vertices); co=np.empty(nv*3,np.float32); me.vertices.foreach_get('co',co); co=co.reshape(-1,3).astype(float)
        P=((MW[:3,:3]@co.T).T+MW[:3,3])@BL2GL.T; top=max(top,P[:,1].max())
        nl=len(me.loops); lv=np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',lv)
        cn=np.empty(nl*3,np.float32); me.corner_normals.foreach_get('vector',cn); cn=(cn.reshape(-1,3)@R.T)@BL2GL.T
        uv=np.empty(nl*2,np.float32); me.uv_layers[0].uv.foreach_get('vector',uv); uv=uv.reshape(-1,2); uv=np.stack([uv[:,0],1-uv[:,1]],1)
        nt=len(me.loop_triangles); tl=np.empty(nt*3,np.int32); me.loop_triangles.foreach_get('loops',tl); tm=np.empty(nt,np.int32); me.loop_triangles.foreach_get('material_index',tm)
        gi={g.index:JI[B2C[g.name]] for g in o.vertex_groups if g.name in B2C}
        Jt=np.zeros((nv,4),np.uint8); Wt=np.zeros((nv,4),np.float32)
        for v in me.vertices:
            w=sorted(((g.weight,gi[g.group]) for g in v.groups if g.group in gi and g.weight>1e-4),reverse=True)[:4]
            s=sum(x[0] for x in w) or 1
            for k,(a,j) in enumerate(w): Wt[v.index,k]=a/s; Jt[v.index,k]=j
        D={}
        if me.shape_keys:
            kb=me.shape_keys.key_blocks; base=np.empty(nv*3,np.float32); kb[0].data.foreach_get('co',base)
            for src,dstn in SHAPES:
                if src in kb:
                    a=np.empty(nv*3,np.float32); kb[src].data.foreach_get('co',a)
                    D[dstn]=((MW[:3,:3]@(a-base).reshape(-1,3).astype(float).T).T@BL2GL.T).astype(np.float32)
        for mi,mat in enumerate(me.materials):
            lo=tl.reshape(-1,3)[tm==mi].reshape(-1)
            if not len(lo): continue
            key=np.concatenate([lv[lo][:,None].astype(np.float64),np.round(cn[lo]*127),np.round(uv[lo]*8192)],1)
            u,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
            L=lo[first]; V=lv[L]
            imgs={}
            for n in (mat.node_tree.nodes if mat.node_tree else []):
                if n.type=='TEX_IMAGE' and n.image:
                    b=os.path.basename(n.image.filepath.replace('\\','/')).lower()
                    k='color' if 'color' in b else 'normal' if 'normal' in b else 'specular' if 'spec' in b else b
                    imgs[k]=tex.get(b)
            # the FBX sometimes omits a map that exists on disk
            stem=None
            for k in ('color','normal','specular'):
                if imgs.get(k): stem=os.path.basename(imgs[k]).lower().rsplit('_',1)[0]; break
            if stem:
                for k in ('color','normal','specular'):
                    if not imgs.get(k): imgs[k]=tex.get(f'{stem}_{k}.tga')
            pr=dict(material=mat.name,nv=len(L),ni=len(lo),images=imgs,
                    pos=put(P[V].astype(np.float32)),nrm=put(cn[L].astype(np.float32)),uv=put(uv[L].astype(np.float32)),
                    joints=put(Jt[V]),weights=put(Wt[V]),idx=put(inv.astype(np.uint32)),targets={})
            for t,dl in D.items():
                a=dl[V]
                if np.abs(a).max()>1e-4: pr['targets'][t]=put(a)
            prims.append(pr)
    lum=lambda f: None
    js=dict(name=name,source=os.path.basename(fbx),height=float(top),hipHeight=float(pos['hips'][1]),
            joints=[dict(name=c,parent=PARENT[c],pos=[float(x) for x in pos[c]],N=[float(x) for x in q_from_m(N[c])]) for c in JN if c in pos],prims=prims)
    open(dst+'.bin','wb').write(b''.join(blob)); json.dump(js,open(dst+'.json','w'))
    print('OK',name,'missing bones',missing,'h',round(top,3),'prims',[(p['material'],p['ni']//3,p['nv'],len(p['targets'])) for p in prims],'MB',round(off/1e6,2),'miss',[ (p['material'],k) for p in prims for k in ('color','normal','specular') if not p['images'].get(k)])
