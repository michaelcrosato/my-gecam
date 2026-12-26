import { game, THREE } from 'gecam';
import { Buildings } from '../../../engine/src/place/buildings/system.ts';
import { Things } from '../../../engine/src/place/buildings/things.ts';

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
      make, clear, steps, shut, up, sys,
      /** Something solid that the game itself puts somewhere: the middle of its underside, and its size. */
      box: (x: number, y: number, z: number, w: number, h: number, d: number) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial()), { at: [x, y, z], surface: 'wood' }),
      /** What the place is made of, as one number: every vertex, and where everything stands. */
      print(h: any): string {
        let a = 7, n = 0; const mix = (v: number) => { a = Math.imul(a ^ Math.round(v * 1000), 16777619) >>> 0; n++; }, m = new THREE.Matrix4(), inv = h.object.matrixWorld.clone().invert();
        h.object.updateMatrixWorld(true);
        h.object.traverse((o: any) => { if (!o.isMesh || o.name === 'far') return; for (const e of m.multiplyMatrices(inv, o.matrixWorld).elements) mix(e); const p = o.geometry.attributes.position; mix(p.count); for (let i = 0; i < p.count; i += 11) { mix(p.getX(i)); mix(p.getY(i)); mix(p.getZ(i)); } });
        return `${n}:${a}`;
      },
      open: (h: any) => { for (const d of h.doors) { d.locked = false; d.open(0.01); } steps(6); },
      /** A body like the player's walks along points. Returns how many metres it is short of the last one: 0 when it gets there. */
      walk(way: V[], speed = 1.6): number {
        const b = { position: way[0].clone(), velocity: new THREE.Vector3(), radius: 0.27, height: 1.78 }, end = way[way.length - 1], was = b.position.clone(); let i = 1, stuck = 0;
        for (let k = 0; k < 6000 && i < way.length && stuck < 45; k++) {
          const x = way[i].x - b.position.x, z = way[i].z - b.position.z, l = Math.hypot(x, z); if (l < (i < way.length - 1 ? 0.25 : 0.08)) { i++; continue; }
          b.velocity.x = (x / l) * speed; b.velocity.z = (z / l) * speed; b.velocity.y -= 9.8 / 60; g.world.walk(b, 1 / 60);
          stuck = b.position.distanceTo(was) < speed / 600 ? stuck + 1 : 0; was.copy(b.position);
        }
        return i >= way.length && Math.abs(b.position.y - end.y) < 0.4 ? 0 : Math.max(0.01, b.position.distanceTo(end));
      },
      /** Through every open door and up and down every flight, both ways: where a body does not get through. */
      passages(h: any, speeds = [1.6, 4]): string[] {
        const out: string[] = [], me = this as any, floor = (p: V) => p.clone().setY(g.world.ground(p.x, p.z, p.y + 0.35).y + 0.01), b = sys.all.find((q) => q.root === h.object)!, W = (x: number, y: number, z: number) => floor(h.object.localToWorld(new THREE.Vector3(x, y, z)));
        me.open(h);
        const go = (name: string, way: V[]) => { for (const v of speeds) for (const w of [way, [...way].reverse()]) { const short = me.walk(w, v); if (short) out.push(`${name} at ${v} m/s ${w === way ? '' : 'back '}ends ${short.toFixed(2)} m short`); } };
        for (const d of h.doors) go(d.rooms.join('-'), [floor(d.sides[0]), d.position.clone(), floor(d.sides[1])]);
        for (const s of b.plan.stairs) { const [x0, z0, x1, z1] = s.rect, x = (x0 + x1) / 2, z = (z0 + z1) / 2, y = b.plan.levels[s.level].y, t = b.plan.levels[s.level + 1].y, e = 0.35, [f, k] = s.up === 'n' ? [[x, z1 + e], [x, z0 - e]] : s.up === 's' ? [[x, z0 - e], [x, z1 + e]] : s.up === 'e' ? [[x0 - e, z], [x1 + e, z]] : [[x1 + e, z], [x0 - e, z]]; go('stairs', [W(f[0], y, f[1]), W(k[0], t, k[1])]); }
        return out;
      },
      /** From the door of every room to its `at`, by the way people are given, on foot; and from outside to every room, closet and hiding place. */
      reach(h: any): string[] {
        const out: string[] = [], me = this as any, flat = (p: V, q: V) => Math.hypot(p.x - q.x, p.z - q.z); me.open(h);
        const go = (name: string, from: V, to: V) => { const w = g.world.path(from, to) as V[], e = w[w.length - 1]; if (!e || flat(e, to) > 0.3) { out.push(`${name}: the way ends ${e ? flat(e, to).toFixed(2) : '?'} m short`); return; } const short = me.walk([from, ...w]); if (short) out.push(`${name}: a body stops ${short.toFixed(2)} m short`); };
        for (const [n, r] of Object.entries(h.rooms) as [string, any][]) for (const d of h.doors) if (d.rooms.includes(n) && !h.closets.some((c: any) => c.door === d)) go(`${n} from ${d.rooms.find((q: string) => q !== n)}`, d.sides[d.rooms[0] === n ? 0 : 1], r.at);
        for (const [n, r] of Object.entries(h.rooms) as [string, any][]) go(`${n} from the street`, h.spots.door, r.at);
        for (const c of h.closets) go(`closet in ${c.room}`, h.spots.entry, c.at); me.shut(h); for (const c of h.hides) if (c.kind !== 'closet') { const d = h.doors.find((q: any) => q.rooms.includes(c.room) && !h.closets.some((k: any) => k.door === q)); go(`${c.kind} in ${c.room}`, d ? d.sides[d.rooms[0] === c.room ? 0 : 1] : h.rooms[c.room].at, c.at); }
        return out;
      },
      /** Free floor round every room's `at`, and the width of the way through halls, in metres. */
      room(h: any): { free: Record<string, number>; halls: Record<string, number> } {
        const b = sys.all.find((q) => q.root === h.object)!, free: Record<string, number> = {}, halls: Record<string, number> = {}, up = new THREE.Vector3(), dir = new THREE.Vector3();
        me2(h); function me2(q: any): void { shut(q); }
        for (const [n, r] of Object.entries(h.rooms) as [string, any][]) { let least = 9; for (const y of [0.45, 0.8, 1.2]) for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, t = g.world.ray(up.copy(r.at).setY(r.at.y + y), dir.set(Math.sin(a), 0, Math.cos(a)), 3, { people: false }); least = Math.min(least, t?.distance ?? 3); } free[n] = Math.round(least * 100) / 100; }
        b.plan.rooms.forEach((r, i) => { if (r.type === 'hallway') halls[r.name] = Math.round((b.spaces![i] as any).width * 10) / 10; });
        return { free, halls };
      },
      /** Library things inside and where they stand: what makes a house the same house by day and by night. */
      things(h: any): string[] { const l: string[] = [], p = new THREE.Vector3(); for (const z of h.object.children) if (/^room /.test(z.name)) for (const o of z.children) if ((g as any).assets.source.items[o.name]?.kind === 'model') { h.object.worldToLocal(o.getWorldPosition(p)); l.push(`${o.name} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${o.rotation.y.toFixed(2)}`); } return l.sort(); },
      /** Everything a house must be able to do; what it cannot, in words. */
      faults(h: any): string[] {
        const me = this as any, out: string[] = [...me.passages(h), ...me.reach(h), ...me.leaks(h, 40, 4)], { free, halls } = me.room(h), b = sys.all.find((q) => q.root === h.object)!;
        for (const [n, w] of Object.entries(halls) as [string, number][]) if (w < 1 && n !== 'stairs') out.push(`${n}: the way through is only ${w} m wide`); // the flight of the row house fills its hall
        for (const [n, f] of Object.entries(free) as [string, number][]) { const i = b.names.indexOf(n), r = b.plan.rooms[i]; if (b.spaces![i]!.area > 9 && r.type !== 'hallway' && f < 0.45) out.push(`${n}: only ${f} m free round its place to stand`); }
        for (const c of h.closets) if (g.world.sees(up(c.door.sides[c.door.sides[0].distanceTo(c.at) < 0.2 ? 1 : 0], 1.6), up(c.at, 1.4))) out.push(`one sees through the shut closet in ${c.room}`);
        for (const c of h.hides) if (c.kind === 'behind the door' || c.kind === 'beside the door') { const k = c.door.rooms[0] === c.room ? 1 : 0; me.open(h); if (g.world.sees(up(c.door.sides[k], 1.6), up(c.at, 1.35), [c.door.solid])) out.push(`${c.kind} in ${c.room}: one is seen from outside`); }
        return out;
      },
      /** Looks from the rooms and doorways of a house whose doors are open, level and steeply down: those in which a room is left out that rays into the picture find. */
      dark(h: any, tries: number): string[] {
        (this as any).open(h); const walls = sys as any, b = walls.all.find((q: any) => q.root === h.object), R = g.rng.fork('dark'), view = g.engine.view as any, wide = Math.tan((view.model.lens.fov * Math.PI) / 360), out: string[] = [], at: V[] = [];
        for (const r of Object.values(h.rooms) as any[]) for (let i = 0; i < 3; i++) at.push(new THREE.Vector3(R.range(r.min.x + 0.35, r.max.x - 0.35), r.min.y + 1.35, R.range(r.min.z + 0.35, r.max.z - 0.35))); for (const d of h.doors) for (const k of [-0.4, 0, 0.4]) at.push(d.position.clone().addScaledVector(d.sides[1].clone().sub(d.sides[0]).setY(0).normalize(), k).setY(d.position.y + 1.35));
        const zone = (p: V): string | null => { const l = h.object.worldToLocal(p.clone()); let level = 0; b.plan.levels.forEach((q: any, i: number) => { if (l.y > q.y - 0.05) level = i; }); const room = b.plan.at(level, l.x, l.z); return room >= 0 ? b.zoneOf(room) : null; };
        for (const eye of at) for (let k = 0; k < tries; k++) {
          const yaw = R.range(0, Math.PI * 2), pitch = (R.range(-60, 10) * Math.PI) / 180, f = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), over = right.clone().cross(f), seen = new Set<string>(), miss = new Set<string>(); walls.look(b, eye, f, seen, view);
          for (let i = -4; i <= 4; i++) for (let j = -3; j <= 3; j++) { const dir = f.clone().addScaledVector(right, (wide * i) / 4).addScaledVector(over, (wide * 0.75 * j) / 3).normalize(), hit = g.world.ray(eye, dir, 25, { people: false }), z = hit && zone(hit.point.clone().addScaledVector(dir, -0.06)); if (z && !seen.has(z)) miss.add(z); }
          if (miss.size) out.push(`from ${eye.toArray().map((x: number) => x.toFixed(1)).join(' ')} towards ${((yaw * 180) / Math.PI).toFixed(0)}, ${((pitch * 180) / Math.PI).toFixed(0)} up: ${[...miss].join(', ')}`);
        }
        return out;
      },
      /** Builds a house and looks which pictures are hung in each of its rooms: how many there are, and those that hang twice in one. */
      pictures(kind: string, o: object): { all: number; twice: string[] } {
        const paint = Things.prototype.picture, rooms = new Map<object, string[]>(); let all = 0; const twice: string[] = []; Things.prototype.picture = function (this: Things, ...a: Parameters<typeof paint>) { const l = rooms.get(this) ?? []; rooms.set(this, l); const it = `${a[0]} ${a[1]}`; all++; if (l.includes(it)) twice.push(it); l.push(it); return paint.apply(this, a); };
        try { make(kind, o); } finally { Things.prototype.picture = paint; } return { all, twice };
      },
      /** From the middle of every flight, at the height of a lens, all round and upwards (downwards are the windows of the hall): where one looks past walls and floors out of the house. By what is drawn, not by what is solid. */
      gaps(h: any): string[] {
        shut(h); h.object.updateMatrixWorld(true); const b = sys.all.find((q) => q.root === h.object)!, drawn: any[] = [], out: string[] = [], ray = new THREE.Raycaster(), all = new THREE.Box3(), d = new THREE.Vector3(); h.object.traverseVisible((o: any) => { if (o.isMesh && o.name !== 'far' && !/^solid /.test(o.name)) drawn.push(o); });
        for (const r of Object.values(h.rooms) as any[]) all.expandByPoint(r.min).expandByPoint(r.max); all.expandByVector(new THREE.Vector3(0.45, 9, 0.45));
        for (const s of b.plan.stairs) { const [x0, z0, x1, z1] = s.rect, low = b.plan.levels[s.level].y, high = b.plan.levels[s.level + 1].y, bad: string[] = [];
          for (const u of [0.35, 0.5, 0.65, 0.8]) { const k = s.up === 's' || s.up === 'e' ? u : 1 - u, along = s.up === 'n' || s.up === 's', eye = h.object.localToWorld(new THREE.Vector3(along ? (x0 + x1) / 2 : x0 + (x1 - x0) * k, low + (high - low) * u + 1.35, along ? z0 + (z1 - z0) * k : (z0 + z1) / 2));
            for (let yaw = 0; yaw < 360; yaw += 15) for (const pitch of [0, 10, 20, 30]) { const a = (yaw * Math.PI) / 180, e = (pitch * Math.PI) / 180; ray.set(eye, d.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))); const hit = ray.intersectObjects(drawn, false)[0]; if (!hit || !all.containsPoint(hit.point)) bad.push(`${yaw}/${pitch} from ${eye.toArray().map((x: number) => x.toFixed(2)).join(' ')}${hit ? ` to ${hit.object.name} ${hit.point.toArray().map((x: number) => x.toFixed(2)).join(' ')}` : ''}`); } }
          if (bad.length) out.push(`${bad.length} of 384 looks, first ${bad.slice(0, 3).join('; ')}`); }
        return out;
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
