# blender -b --factory-startup --python shade.py -- <bake.glb> <out folder> <picture size> <rays> : how much of the sky each point of the pictures sees, once within a hand's breadth (ao) and once within
# two metres (occ). bake.glb is the boat with each piece of picture used once (kit.glb with bake=True); glass and lamps throw no shadow here.
import bpy, sys, numpy as np
f, out, size, rays = sys.argv[sys.argv.index('--') + 1:][:4]; size, rays = int(size), int(rays); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f); S = bpy.context.scene
for o in list(S.objects):
    if o.type == 'MESH' and all(m.name.split('.')[0] in ('glass', 'lamp') for m in o.data.materials): bpy.data.objects.remove(o)
ms = [o for o in S.objects if o.type == 'MESH']; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = rays; S.cycles.use_adaptive_sampling = False; w = bpy.data.worlds.new('w'); S.world = w; S.render.bake.margin = 0; S.render.bake.use_clear = True; sheets = sorted({m.name.split('.')[0] for o in ms for m in o.data.materials} - {'glass', 'lamp'}); idle = bpy.data.images.new('idle', 8, 8)
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
for m in bpy.data.materials: m.use_nodes = True; n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'to'; m.node_tree.nodes.active = n
for s in sheets:
    for name, d in (('ao', .14), ('occ', 2.0)):
        im = bpy.data.images.new(f'{s}{name}', size, size, float_buffer=True, alpha=False); w.light_settings.distance = d
        for m in bpy.data.materials: m.node_tree.nodes['to'].image = im if m.name.split('.')[0] == s else idle
        bpy.ops.object.bake(type='AO'); a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); np.save(f'{out}/{s}.{name}.npy', a.reshape(size, size, 4)[::-1, :, 0].astype(np.float16)); print('SHADED', s, name, float(a[::4].mean()))
