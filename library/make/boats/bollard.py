# blender -b --factory-startup --python bollard.py -- <raw folder of library/make/models>/tv/4bb0c24f0454468d9731600223801e3b : cuts the scanned bollard out of the quay it stands on.
# "Rusty ship bollard" by orphanrtg (CC-BY-4.0, https://sketchfab.com/3d-models/4bb0c24f0454468d9731600223801e3b), mirrored in the TexVerse data set as glbs/glbs_8k/000-003/<id>_8192.glb.
# Kept: the bollard with rope and chain and the iron plate under it; the plate gets a rim. Its rope leads to +z, the side of the water. Writes bollard.glb there; meta.json says that this is the file to take.
import bpy, bmesh, json, math, sys
from mathutils import Matrix, Vector
d = sys.argv[sys.argv.index('--') + 1]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=d + '/model.glb'); o = next(o for o in bpy.context.scene.objects if o.type == 'MESH'); bpy.context.view_layer.objects.active = o; o.select_set(True); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix.Identity(4)
b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); X, Y = (-.228, .433), (-.268, .498)
for v, n in (((X[0], 0, 0), (-1, 0, 0)), ((X[1], 0, 0), (1, 0, 0)), ((0, Y[0], 0), (0, -1, 0)), ((0, Y[1], 0), (0, 1, 0))): bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=v, plane_no=n, clear_outer=True)
bmesh.ops.delete(b, geom=[v for v in b.verts if v.co.z < .005], context='VERTS')
uv = b.loops.layers.uv.active; hole = [e for e in b.edges if e.is_boundary and min(v.co.z for v in e.verts) > .2] # the camera never saw the underside of the nose
one = hole[0].verts[0].link_loops[0][uv].uv.copy() # one colour of the rust beside it is enough there
for f in bmesh.ops.holes_fill(b, edges=hole, sides=0)['faces']:
    for l in f.loops: l[uv].uv = one
side = lambda e: any(all(abs(v.co[k] - c) < .006 for v in e.verts) for k, cs in ((0, X), (1, Y)) for c in cs); rim = [e for e in b.edges if e.is_boundary and max(v.co.z for v in e.verts) < .055 and side(e)]
new = bmesh.ops.extrude_edge_only(b, edges=rim)['geom']; low = {v for v in new if isinstance(v, bmesh.types.BMVert)}
for v in low: v.co.z = .002
b.to_mesh(o.data); b.free(); o.data.transform(Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Translation((-(X[0] + X[1]) / 2, -(Y[0] + Y[1]) / 2, -.002))); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, 3000 / sum(len(p.vertices) - 2 for p in o.data.polygons)); bpy.ops.object.modifier_apply(modifier='d')
for p in o.data.polygons: p.use_smooth = True
bpy.ops.export_scene.gltf(filepath=d + '/bollard.glb', export_format='GLB', use_selection=True, export_yup=True, export_image_format='AUTO'); m = json.load(open(d + '/meta.json')); m.update(main='bollard.glb', author='orphanrtg'); json.dump(m, open(d + '/meta.json', 'w')); print('BOLLARD', sum(len(p.vertices) - 2 for p in o.data.polygons), 'triangles', [round(x, 3) for x in o.dimensions])
