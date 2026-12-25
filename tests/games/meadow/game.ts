import { game, THREE } from 'gecam';

/** An empty meadow. What stands on it comes from tests/filming.test.ts. */
export default game({
  title: 'MEADOW', camera: 'hi8', date: '1994-06-18 14:20', weather: 'hazy', controls: 'walk',
  assets: ['door_painted_worn', 'man_checked_shirt', 'woman_cardigan', 'garden_gnome', 'sedan_us', 'camping_tent', 'woman_red_blazer'],
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(400, 1, 400), new THREE.MeshStandardMaterial({ color: '#6b7a4a', roughness: 0.95 })), { at: [0, -0.5, 0], surface: 'grass' });
    const t = globalThis as any; g.player.walk({ at: [0, 0], facing: 0, ...(t.__walk ?? {}) }); return t.__scene?.(g, THREE) ?? {};
  },
  update(g, s) { (globalThis as any).__update?.(g, s); },
  autopilot(g, s, pad) { (globalThis as any).__pilot?.(g, s, pad); },
});
