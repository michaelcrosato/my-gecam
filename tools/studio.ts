import { game, THREE, type Person, type Vehicle } from 'gecam';

/** Photographs library things one by one for `gecam look`. The list is filled in by the tool. */
const THINGS: { id: string; kind: string }[] = [/* THINGS */];
export default game({
  title: 'STUDIO', camera: 'betacam', faces: 'shown', date: '1994-06-18 10:40', weather: 'hazy', controls: 'walk',
  build(g) {
    const grey = new THREE.MeshStandardMaterial({ color: '#77766f', roughness: 0.95 }), white = new THREE.MeshStandardMaterial({ color: '#d8d4c8', roughness: 0.7 }), red = new THREE.MeshStandardMaterial({ color: '#b03020', roughness: 0.7 });
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(4000, 400).rotateX(-Math.PI / 2), grey), { at: [0, 0, 0], surface: 'concrete' });
    /** Striped so that sizes can be read: bands of 20 cm on the rod, 10 cm on the ruler. */
    const rod = (x: number, z: number, small: boolean) => { const n = small ? 3 : 9, l = small ? 0.1 : 0.2; for (let i = 0; i < n; i++) { const b = new THREE.Mesh(small ? new THREE.BoxGeometry(l, 0.01, 0.03) : new THREE.CylinderGeometry(0.02, 0.02, l, 10), i % 2 ? white : red); g.world.add(b, { at: small ? [x + i * l, 0.006, z] : [x, l * (i + 0.5), z], solid: false }); } };
    const sets = THINGS.map(({ id, kind }, i) => {
      const x = i * 60, size = new THREE.Vector3(1, 1.8, 0.6), centre = new THREE.Vector3(x, 0.9, 0);
      let what: THREE.Object3D | Person | Vehicle | null = null;
      if (kind === 'person') what = g.people.add(id, { at: [x, 0], facing: 205 });
      else if (kind === 'vehicle' || kind === 'aircraft') what = g.vehicles.add(id, { at: [x, 0], facing: 215 });
      else if (kind === 'picture') what = g.props.picture(id, { at: [x, 0], facing: 180, lit: false });
      else if (kind === 'material') { const m = g.props.material(id), t = (m.userData.metres as number) ?? 2, wall = new THREE.PlaneGeometry(3, 2.4), floor = new THREE.PlaneGeometry(3, 2).rotateX(-Math.PI / 2); for (const [p, w, h] of [[wall, 3, 2.4], [floor, 3, 2]] as const) for (let k = 0; k < 4; k++) p.attributes.uv.setXY(k, (p.attributes.uv.getX(k) * w) / t, (p.attributes.uv.getY(k) * h) / t); g.world.add(new THREE.Mesh(wall, m), { at: [x, 1.2, -1], solid: false }); g.world.add(new THREE.Mesh(floor, m), { at: [x, 0.01, 0], solid: false }); size.set(3, 2.4, 2); centre.set(x, 1.1, -0.4); }
      else what = g.props.add(id, { at: [x, 0], facing: 158, solid: false });
      if (what && kind !== 'material') { const o = 'object' in what && !(what as any).isObject3D ? (what as Person).object : (what as THREE.Object3D); o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); b.getSize(size); b.getCenter(centre); }
      const small = size.y < 0.6 && Math.max(size.x, size.z) < 1.2;
      if (kind !== 'material') rod(small ? x - 0.15 : x - size.x / 2 - 0.25, small ? size.z / 2 + 0.07 : 0, small);
      return { id, size, centre };
    });
    return {
      size: (i: number) => sets[i].size.toArray(),
      show(i: number) {
        const { size, centre } = sets[i], r = Math.max(size.y * 1.22, Math.hypot(size.x, size.z) * 0.92, 0.12), d = (r / 2 / Math.tan((g.cam.fov * Math.PI) / 360)) * 1.12 + Math.min(size.x, size.z) / 2;
        g.cam.cut(() => g.cam.tripod([centre.x + d * 0.12, centre.y + Math.min(d * 0.22, 1.2 + size.y * 0.3), centre.z + d], centre.clone()));
        g.cam.focus(d);
      },
    };
  },
  autopilot() {},
});
