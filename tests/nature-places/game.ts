import { game, THREE } from 'gecam';

type P2 = [number, number];
/**
 * Any land the test asks for: it sets globalThis.land = { forest: { size: 90 } } before the game begins, or calls `make` later. The player waits on
 * a slab far away until he is sent somewhere. tests/nature-places.test.ts asks the questions.
 */
export default game({
  title: 'PLACES', controls: 'walk', date: '1994-10-21 13:00', weather: 'clear', camera: 'betacam', assets: ['alaska_valley'], // a real country: its colours come from a picture taken from space
  build(g) {
    const W = g.world as any, kinds: Record<string, (o: any) => any> = {
      forest: (o) => g.place.forest(o), park: (o) => g.place.park(o), countryside: (o) => g.place.countryside(o), desert: (o) => g.place.desert(o), shore: (o) => g.place.shore(o), wilderness: (o) => g.place.wilderness(o),
      trees: (o) => g.place.trees(o), cabin: (o) => g.place.cabin(o), road: (o) => g.place.countryRoad(o),
    }, all: Record<string, any> = {};
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(24, 1, 24), new THREE.MeshStandardMaterial({ color: '#6f6a60' })), { at: [900, -0.5, 900], surface: 'concrete' }); g.player.walk({ at: [900, 900], facing: 0 }); g.cam.held('shoulder');
    const make = (list: Record<string, any>) => { for (const [k, o] of Object.entries(list)) all[k] = kinds[k]({ ...o, ...(o.within ? { within: all[o.within] } : {}) }); return Object.keys(all); }; make((globalThis as any).land ?? {});
    return {
      all, make,
      /** What there is of everything a place may leave behind. */
      count() { let meshes = 0; g.scene.traverse((o: any) => { if (o.isMesh) meshes++; }); return { things: g.scene.children.length, meshes, solid: W.solids.length, moving: W.moving.length, claims: W.claims.length, ends: W.ends.length, told: W.onClaim.length, haze: g.sky.haze, still: (g.engine as any).rays.stats.still }; },
      /** Somebody walks straight away from the middle, round what stands in his way, until nothing goes any more. */
      walkOut(kind: string, heading: number, from: number) {
        const p = all[kind], a = (heading * Math.PI) / 180, x = Math.sin(a), z = -Math.cos(a), b = { position: g.world.point([x * from, z * from]).clone(), velocity: new THREE.Vector3(), radius: 0.27, height: 1.78 }, was = b.position.clone(); let least = 99, sunk = 0, side = 0, at = 0;
        for (let i = 0; i < 9000; i++) {
          const s = side > i ? 0.9 : 0, v = 4.5; b.velocity.x = (x * (1 - s) - z * s) * v; b.velocity.z = (z * (1 - s) + x * s) * v; b.velocity.y -= 9.81 / 60; g.world.walk(b, 1 / 60); const l = p.toEnd(b.position); least = Math.min(least, l); sunk = Math.max(sunk, g.world.ground(b.position.x, b.position.z, b.position.y + 2).y - b.position.y);
          if (i % 30 === 29) { if (b.position.distanceTo(was) < 0.3) { if (l < 0.7) { at = i; break; } side = i + 40; } was.copy(b.position); }
        }
        const out = new THREE.Vector3(x, 0, z), low = b.position.clone().setY(g.world.ground(b.position.x, b.position.z).y + 0.7), wall = g.world.ray(low, out, 6, { people: false });
        return { least, left: p.toEnd(b.position), sunk, at, y: b.position.y, wall: wall ? wall.distance : null };
      },
      /** Trunks of the wood, as numbers to compare. */
      print: () => { let h = 7; for (const t of all.forest.trees) for (const v of [t.position.x, t.position.z, t.radius]) h = Math.imul(h ^ Math.round(v * 1000), 16777619) >>> 0; return `${all.forest.trees.length}:${h}`; },
      send: (at: P2 | [number, number, number], facing = 0) => { g.player.warp(at, facing); },
      crowns: (r: number) => { const m = new THREE.Matrix4(); let n = 0; g.scene.traverseVisible((o: any) => { if (o.isInstancedMesh && o.name === 'crowns') for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); if (Math.hypot(m.elements[12] - g.player.position.x, m.elements[14] - g.player.position.z) < r) n++; } }); return n; },
      /** Falling leaves: how many are seen, and how many of them under something solid. */
      leaves: () => { const life = g.scene.getObjectByName('life'), im = life?.children[0] as any, m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(); let seen = 0, under = 0; for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); if (Math.hypot(m.elements[0], m.elements[1], m.elements[2]) < 1e-6) continue; p.set(m.elements[12], m.elements[13], m.elements[14]); seen++; if (g.world.ray(p, up, 14, { people: false })) under++; } return { seen, under }; },
      onRoad: (near: number, far: number) => { const r = all.road.route; let on = 0, beside = 0; for (const t of all.forest.trees) { const q = r.nearest(t.position); if (q.distance < 2 || q.distance > r.length - 2) continue; const s = Math.abs(q.side); if (s < near) on++; else if (s < far) beside++; } return { on, beside }; },
      sill: () => { const d = all.cabin.spots.door; return [1.2, 2.2].map((o) => { const a = all.cabin.door().sides, out = a[all.cabin.roomAt(a[0]) ? 1 : 0].clone().sub(d).setY(0).normalize(); return d.y - g.world.ground(d.x + out.x * o, d.z + out.z * o, d.y + 1).y; }); },
    };
  },
  autopilot() {},
});
