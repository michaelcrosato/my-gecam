import { game, THREE } from 'gecam';
import { Buildings } from '../../../engine/src/place/buildings/system.ts';

type V = InstanceType<typeof THREE.Vector3>;
/** A bench for houses: builds one after the other in the same place and answers questions about them. tests/buildings.test.ts asks. */
export default game({
  title: 'HOMES TEST', controls: 'walk', date: '1994-05-20 14:05',
  build(g) {
    const sys = Buildings.get(g), up = (p: V, h: number) => p.clone().setY(p.y + h); let old: any = null;
    const clear = () => { if (!old) return; for (const h of Object.values(old.houses ?? {}) as any[]) { g.world.remove(h.object); sys.forget(h.object); } g.world.remove(old.object); sys.forget(old.object); old = null; };
    const kinds: Record<string, (o: object) => any> = {
      rowhouse: (o) => g.place.rowhouse(o), house: (o) => g.place.house(o), cabin: (o) => g.place.cabin(o), rooms: (o) => g.place.rooms(o), shop: (o) => g.place.shop(o), diner: (o) => g.place.diner(o), office: (o) => g.place.office(o),
      warehouse: (o) => g.place.warehouse(o), gardenCentre: (o) => g.place.gardenCentre(o), street: (o) => g.place.street(o), town: (o) => g.place.town(o), desertTown: (o) => g.place.desertTown(o),
    };
    const make = (kind: string, o: object = {}): any => { clear(); return (old = kinds[kind]({ at: [0, 0], ...o })); };
    const steps = (n: number) => { for (let i = 0; i < n; i++) (globalThis as any).gecam.session.engine.step(); };
    const shut = (h: any) => { for (const d of h.doors) { d.locked = false; d.close(0.01); } steps(9); };
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial()), { at: [300, 0, 300], surface: 'grass' }); g.player.walk({ at: [300, 300], facing: 0 });
    return {
      make, clear, steps, shut, up,
      /** What the place is made of, as one number: every vertex, and where everything stands. */
      print(h: any): string {
        let a = 7, n = 0; const mix = (v: number) => { a = Math.imul(a ^ Math.round(v * 1000), 16777619) >>> 0; n++; }, m = new THREE.Matrix4(), inv = h.object.matrixWorld.clone().invert();
        h.object.updateMatrixWorld(true);
        h.object.traverse((o: any) => { if (!o.isMesh || o.name === 'far') return; for (const e of m.multiplyMatrices(inv, o.matrixWorld).elements) mix(e); const p = o.geometry.attributes.position; mix(p.count); for (let i = 0; i < p.count; i += 11) { mix(p.getX(i)); mix(p.getY(i)); mix(p.getZ(i)); } });
        return `${n}:${a}`;
      },
      /** Rays through every shut doorway, from both sides: those that get through. */
      leaks(h: any, from = 40, to = 12): string[] {
        shut(h); let s = 1; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }, out: string[] = [], n = new THREE.Vector3(), t = new THREE.Vector3();
        for (const d of h.doors) for (const way of [1, -1]) {
          n.copy(d.sides[1]).sub(d.sides[0]).setY(0).normalize().multiplyScalar(way); t.set(-n.z, 0, n.x); let bad = 0, tried = 0, worst = '';
          for (let i = 0; i < from; i++) { const eye = d.position.clone().addScaledVector(n, -0.3 - 2.7 * r()).addScaledVector(t, (r() - 0.5) * 2.6).setY(d.position.y + 1 + 0.75 * r());
            for (let k = 0; k < to; k++) { const q = d.position.clone().addScaledVector(n, 0.25 + 2.2 * r()).addScaledVector(t, (r() - 0.5) * 2.4);
              for (const y of [1.62, 1.3, 0.95, 0.2]) { q.y = d.position.y + y; const e = eye.clone().sub(d.position).dot(n), f = q.clone().sub(d.position).dot(n), w = -e / (f - e), x = eye.clone().lerp(q, w).sub(d.position), u = x.dot(t); if (Math.abs(u) > d.width / 2 + 0.07) continue; tried++; if (g.world.sees(eye, q)) { bad++; worst = `${u.toFixed(3)} beside the middle, ${x.y.toFixed(2)} up`; } } } }
          if (bad) out.push(`${d.rooms.join('-')} ${way > 0 ? 'in' : 'out'}: ${bad} of ${tried}, last ${worst} (leaf ${d.width.toFixed(2)})`);
        }
        return out;
      },
    };
  },
  autopilot() {},
});
