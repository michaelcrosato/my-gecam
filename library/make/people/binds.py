# blender -b ... --python binds.py -- OUT.json MALE.fbx FEMALE.fbx [CHILD_M.fbx CHILD_F.fbx]
import bpy, sys, os, json, numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from canon import *
argv=sys.argv[sys.argv.index('--')+1:]; out={}
for k,f in zip(('m','f','cm','cf'),argv[1:]):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=f)
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; AW=np.array(arm.matrix_world); r={}; p={}
    for b in arm.data.bones:
        if b.name in B2C: M=AW@np.array(b.matrix_local); r[B2C[b.name]]=(BL2GL@orth(M)).tolist(); p[B2C[b.name]]=(BL2GL@M[:3,3]).tolist()
    out[k]=dict(rot=r,pos=p,parent={c:PARENT[c] for c in r})
json.dump(out,open(argv[0],'w')); print('binds',list(out))
