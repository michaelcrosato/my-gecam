# Rocketbox animation FBX -> canonical raw clip (json+bin). World rotations are sampled at 30 fps and re-expressed on the canonical skeleton.
#   blender -b --factory-startup -noaudio --python extract_clip.py -- OUTDIR BINDS.json CLIP.fbx [...]
# BINDS.json comes from binds.py: the bind world rotations of the male and female template skeletons.
import bpy, sys, os, json, numpy as np, math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from canon import *
argv=sys.argv[sys.argv.index('--')+1:]; OUT=argv.pop(0); BINDS=json.load(open(argv.pop(0))); os.makedirs(OUT,exist_ok=True)
for f in argv:
    name=os.path.basename(f).replace('.max.fbx','').replace('.fbx','').replace(' ','_')
    dst=f'{OUT}/{name}'
    if os.path.exists(dst+'.json') and os.path.getmtime(dst+'.json')>max(os.path.getmtime(f),os.path.getmtime(__file__)): print('SKIP',name); continue
    sex='f' if name.startswith('f_') else 'm'
    bind={c:np.array(m) for c,m in BINDS[sex]['rot'].items()}; bpos={c:np.array(p) for c,p in BINDS[sex]['pos'].items()}
    O=canon_O(bind)
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=f)
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; helper=bpy.data.objects.get('MotionExtractionHelper')
    sc=bpy.context.scene; a,b=[int(round(x)) for x in bpy.data.actions[0].frame_range]; n=b-a+1
    body=[(bn,c) for bn,c,p in BODY if bn in arm.data.bones]; face=[(bn,c,p) for bn,c,p in FACE if bn in arm.data.bones]
    W=np.zeros((n,len(ALL),4,4)); H=np.zeros((n,4,4)); H[:]=np.eye(4)
    idx={c:i for i,(bn,c,p) in enumerate(ALL)}
    for k in range(n):
        sc.frame_set(a+k); dg=bpy.context.evaluated_depsgraph_get(); ea=arm.evaluated_get(dg); AW=np.array(ea.matrix_world)
        for bn,c,p in ALL:
            pb=ea.pose.bones.get(bn)
            if pb: W[k,idx[c]]=AW@np.array(pb.matrix)
        if helper: H[k]=np.array(helper.evaluated_get(dg).matrix_world)
    R=W[...,:3,:3]/np.linalg.norm(W[...,:3,:3],axis=-2,keepdims=True); R=BL2GL@R; T=W[...,:3,3]@BL2GL.T
    # root (extracted motion): ground position and heading. helper rest heading is -90 deg in Blender = canonical +Z
    hp=H[:,:3,3]@BL2GL.T; hr=H[:,:3,:3]/np.linalg.norm(H[:,:3,:3],axis=1,keepdims=True)
    yaw=np.unwrap(np.arctan2(hr[:,1,0],hr[:,0,0]))+math.pi/2 if helper else np.zeros(n)
    yaw=yaw-round(yaw[0]/(2*math.pi))*2*math.pi
    root=np.stack([hp[:,0],hp[:,2],yaw],1)
    c,s=np.cos(-yaw),np.sin(-yaw); Z=np.zeros(n); I=np.ones(n)
    IR=np.stack([np.stack([c,Z,s],-1),np.stack([Z,I,Z],-1),np.stack([-s,Z,c],-1)],-2)       # inverse root heading (about +Y)
    T=T-np.stack([hp[:,0],Z,hp[:,2]],1)[:,None]; T=np.einsum('nij,nbj->nbi',IR,T); R=np.einsum('nij,nbjk->nbik',IR,R)
    N={c:R[:,idx[c]]@O[c].T for bn,c in body}
    rot=[]
    for bn,c in body:
        p=PARENT[c]; L=N[c] if p is None else np.einsum('nji,njk->nik',N[p],N[c]); rot.append(q_from_m(L))
    rot=np.stack(rot,1)
    for i in range(1,n): 
        fl=np.sum(rot[i]*rot[i-1],-1)<0; rot[i][fl]*=-1
    # face: offset from the bind, in the parent's canonical frame
    fd=[]
    for bn,c,p in face:
        loc=np.einsum('nji,nj->ni',N[p],T[:,idx[c]]-T[:,idx[p]]); fd.append(loc-(bpos[c]-bpos[p]))
    fd=np.stack(fd,1)
    # joint speeds of the feet for contact detection are computed by the packer (it has FK)
    bl=[rot.astype(np.float32),T[:,idx['hips']].astype(np.float32),root.astype(np.float32),fd.astype(np.float32)]
    open(dst+'.bin','wb').write(b''.join(x.tobytes() for x in bl))
    json.dump(dict(name=name,source='rocketbox',fps=30,frames=n,sex=sex,bones=[c for bn,c in body],face=[c for bn,c,p in face],hipHeight=float(bpos['hips'][1])),open(dst+'.json','w'))
    print('OK',name,n,'root end',root[-1].round(3).tolist(),'face max mm',round(float(np.abs(fd-fd[0]).max()*1000),1))
