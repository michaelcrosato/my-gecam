import { game, THREE } from 'gecam';

/**
 * Kinds of ground side by side, as a game lays them itself: plain meshes that only say what they are. Small things lie on them round the lens by themselves.
 * `--set of=house` puts a house with its garden there instead. Film it from anywhere: the squares are 4 m wide, from the left: lawn, gravel, earth, fallen leaves, mud, sand, snow, street, pavement.
 */
const KINDS = [['grass', 'lawn_mown'], ['gravel', 'gravel_yard'], ['dirt', '#6b5641'], ['leaves', '#5d4630'], ['mud', '#33261a'], ['sand', 'sand_packed'], ['snow', '#e4e8ee'], ['asphalt', 'asphalt_cracked'], ['concrete', 'pavement_slabs']] as const;
export default game({
  title: 'GROUND', camera: 'betacam', date: '1994-10-08 14:20', weather: 'broken', controls: 'walk', credits: ['Written and built for the test bench'],
  build(g) {
    if (g.args.of === 'house') { const it = g.place.house({ at: [0, 0], ...(g.args.o ? JSON.parse(g.args.o) : {}) }); g.player.walk({ at: [Number(g.args.x ?? 0), Number(g.args.z ?? 14)], facing: 0 }); g.cam.held('hand'); return { it }; }
    const sheet = (w: number, d: number) => { const q = new THREE.PlaneGeometry(w, d, 1, 1).rotateX(-Math.PI / 2), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 2, u.getY(i) * d / 2); return q; };
    KINDS.forEach(([surface, look], i) => { const m = look.startsWith('#') ? new THREE.MeshStandardMaterial({ color: look, roughness: 0.95 }) : g.props.material(look); g.world.add(new THREE.Mesh(sheet(4, 12), m), { at: [(i - 4) * 4, 0, -4], surface }); });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(36, 2.6, 0.3), new THREE.MeshStandardMaterial({ color: '#8d8474', roughness: 0.9 })); g.world.add(wall, { at: [0, 1.3, -9.4], surface: 'concrete' });
    const patch = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1c1109, roughness: 0.95 })); g.world.add(patch, { at: [-15.4, 0.025, -3], solid: false, surface: 'mud' });
    g.player.walk({ at: [0, 1.4], facing: 0 }); g.cam.held('hand'); return {};
  },
  autopilot(g, _s, pad) { pad.walkTo(new THREE.Vector3(Math.min(15, g.time * 1.4 - 14), 0, -2)); },
});
