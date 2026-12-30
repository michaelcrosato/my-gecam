"""An FBX file with a moving skeleton -> BVH, without its body; one file for each recording in it. safe.sh 6 blender -b --factory-startup -P fbx2bvh.py -- <in.fbx> <out>      writes <out>.bvh, or <out>_<recording>.bvh if there are several"""
import bpy, sys, re
src, out = sys.argv[sys.argv.index('--') + 1:][:2]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=src, use_anim=True, ignore_leaf_bones=True)
arms = [o for o in bpy.data.objects if o.type == 'ARMATURE']; print('FPS', bpy.context.scene.render.fps / bpy.context.scene.render.fps_base, 'SKELETONS', [(o.name, len(o.data.bones)) for o in arms])
for o in [o for o in bpy.data.objects if o.type == 'MESH']: bpy.data.objects.remove(o)
o = max(arms, key=lambda x: len(x.data.bones)); bpy.context.view_layer.objects.active = o; o.select_set(True); all_ = [a for a in bpy.data.actions if a.frame_range[1] - a.frame_range[0] > 20 and any(s.identifier.startswith('OB') for s in a.slots)]
for a in all_:
    if len(all_) > 1 or not o.animation_data.action: o.animation_data_create(); o.animation_data.action = a; o.animation_data.action_slot = next(s for s in a.slots if s.identifier.startswith('OB'))
    f0, f1 = map(int, a.frame_range); f = out + ('_' + re.sub(r'\W+', '', a.name) if len(all_) > 1 else '') + '.bvh'; bpy.ops.export_anim.bvh(filepath=f, frame_start=f0, frame_end=f1, rotate_mode='NATIVE', root_transform_only=False, global_scale=1.0); print('WROTE', f, f1 - f0, 'pictures')
