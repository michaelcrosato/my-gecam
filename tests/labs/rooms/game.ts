import { game, THREE } from 'gecam';

/**
 * Six rooms, seen three ways: by daylight, by their own lamps, by a torch alone. For looking at, and for `gecam shot --at`:
 * daylight from 0 s, lamps from 12 s, torch from 24 s, two seconds for every room.
 */
export default game({
  title: 'ROOMS', camera: 'vhs', controls: 'walk', date: '1990-11-24 14:10',
  build(g) {
    const homes = [
      g.place.house({ at: [0, 0], state: 'lived_in', street: false, garden: false, cars: 0, lights: 'on' }),
      g.place.rowhouse({ at: [120, 0], street: false, cars: 0, lights: 'on' }),
    ];
    const torch = g.light.lamp({ kind: 'spot', lm: 130, angle: 54, soft: 0.8, kelvin: 3000, radius: 0.02 });
    torch.on = false; g.scene.add(torch);
    const rooms: [number, string][] = [[0, 'living'], [0, 'kitchen'], [0, 'bedroom'], [0, 'child'], [1, 'living'], [1, 'kitchen']];
    const eye = new THREE.Vector3(), to = new THREE.Vector3();
    const show = (k: number) => {
      // Stand in a free corner, at eye height, and look across the room.
      const [h, name] = rooms[k], r = homes[h].rooms[name], c = r.min.clone().add(r.max).multiplyScalar(0.5);
      eye.copy(homes[h].spots[`${name}_corner`]).setY(r.min.y + 1.55); to.set(c.x * 1.6 - eye.x * 0.6, r.min.y + 0.75, c.z * 1.6 - eye.z * 0.6);
      g.cam.cut(() => g.cam.tripod(eye.clone(), to.clone()));
      torch.position.copy(eye).add(new THREE.Vector3(0.1, -0.12, 0)); torch.lookAt(eye.clone().multiplyScalar(2).sub(to));
    };
    show(0);
    g.run(function* () {
      for (let k = 1; k < 18; k++) {
        yield 2;
        if (k === 6) g.sky.time = '1990-11-24 21:40';
        if (k === 12) { torch.on = true; for (const h of homes) h.lights(false); }
        show(k % 6);
      }
    });
    return {};
  },
  autopilot() {},
});
