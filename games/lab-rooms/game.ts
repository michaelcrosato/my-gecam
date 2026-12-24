import { game, THREE } from 'gecam';

/** Rooms by daylight, by their own lamps and by torch: the camera cuts from room to room. */
export default game({
  title: 'ROOMS', camera: 'vhs', date: '1990-11-24 14:10', weather: 'broken', controls: 'walk',
  build(g) {
    const home = g.place.rooms({
      plan: `
        LLLLLKKKK
        LLLLLKKKK
        LLLLLKKKK
        LLLLLKKKK
        HHHHHHHWW
        BBBBHHHWW
        BBBBCCCCC
        BBBBCCCCC
        BBBBCCCCC`,
      seed: 'one',
    });
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5c6340', roughness: 1 })), { at: [0, -0.4, 0], surface: 'grass' });
    const shots = ['living', 'kitchen', 'bedroom', 'child', 'bathroom', 'hallway'];
    const show = (name: string) => {
      const r = home.rooms[name], c = r.min.clone().add(r.max).multiplyScalar(0.5), eye = new THREE.Vector3(r.max.x - 0.5, r.min.y + 1.55, r.max.z - 0.45), to = new THREE.Vector3(r.min.x + 0.6, r.min.y + 0.75, r.min.z + 0.6);
      void c; g.cam.cut(() => g.cam.tripod([eye.x, eye.y, eye.z], [to.x, to.y, to.z]));
    };
    show(shots[0]);
    g.run(function* () { for (let i = 1; i < shots.length; i++) { yield 2; show(shots[i]); } });
    return { home };
  },
  autopilot() {},
});
