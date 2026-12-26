import { game, type Game, type Person, THREE } from 'gecam';
import { blobBody } from 'gecam/people/blobs.ts';
import { type Prototype, softPerson } from 'gecam/people/load.ts';
import { asBlobs } from './make.ts';

/**
 * People made of blobs beside the mesh people they come from, in every light and at everything they do: the left one is the mesh, the right one the blobs. By itself it is a show
 * reel, six seconds a scene. From the command line: --set only=lamp, --set man=man_checked_shirt,woman=woman_long_hair, --set alone=yes (without the mesh people)
 * Whoever has no .blobs file yet is turned into blobs on the spot: he looks no better than his mesh then, and must look no worse.
 */
const LENGTH = 6, ask = (g: Game, name: string) => g.args[name] ?? new URLSearchParams(globalThis.location?.search ?? '').get(name);
const block = (g: Game, material: string, [w, h, d]: [number, number, number], at: [number, number, number], metres = 2) => { const q = new THREE.BoxGeometry(w, h, d), uv = q.attributes.uv, S = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * S[i >> 2][0], uv.getY(i) * S[i >> 2][1]); return g.world.add(new THREE.Mesh(q, g.props.material(material, { metres })), { at }); };

/** Puts two of everybody into the library of this run: `man as mesh` and `man as blobs`. */
function twins(g: Game, id: string): () => boolean {
  const A = (g as any).assets, item = A.source.items[id], put = (as: string, p: Prototype) => { A.source.items[`${id} as ${as}`] = { ...item, id: `${id} as ${as}` }; A.ready.set(`${id} as ${as}`, p); }, have = A.get(id, 'person') as Prototype;
  if (!have.blobs) { put('mesh', have); put('blobs', softPerson(item, blobBody(asBlobs(have), id))); return () => true; }
  put('blobs', have); let ready = false; A.source.items[`${id} the model`] = { ...item, id: `${id} the model`, files: { model: item.files.model } }; void A.load(`${id} the model`).then((p: Prototype) => { put('mesh', p); ready = true; }); return () => ready;
}

interface Stage { g: Game; who: Record<string, string>; pair(x: number, z: number, o?: { facing?: number; id?: string; wide?: number }): Person[]; one(id: string, x: number, z: number, facing?: number): Person; film(from: [number, number, number], to: [number, number, number]): void; time(t: string, weather?: string): void }
const NIGHT = '1994-10-21 23:30', DAY = '1994-09-18 15:10';
const SCENES: Record<string, (s: Stage) => { remove?(): void }[] | void> = {
  day(s) { s.time(DAY); const p = s.pair(0, -2); s.film([0, 1.5, 1.4], [0, 1, -2]); return p; },
  talk(s) { s.time(DAY); const p = s.pair(0, -2, { wide: 0.42 }); for (const q of p) { q.lookAt([0, 1.6, 2]); s.g.after(0.4, () => void q.say('Nobody told us anything. We heard the bang, and then the lights went out.', { over: true })); } s.film([0, 1.62, -0.75], [0, 1.52, -2]); return p; },
  lamp(s) { s.time(NIGHT); const p = s.pair(0, -2, { id: 'woman' }), l = s.g.light.lamp({ kind: 'spot', lm: 9000, kelvin: 2050, angle: 130, at: [1.6, 5.4, -0.8], look: [0.2, 0, -2] }); s.film([-0.4, 1.5, 1.3], [0, 1, -2]); return [...p, { remove: () => l.removeFromParent() }]; },
  torch(s) { s.time(NIGHT); s.g.cam.lamp = true; const p = s.pair(0, -2.4); for (const q of p) q.lookAt([0, 1.6, 2]); s.film([0, 1.6, 1.2], [0, 1.1, -2.4]); return [...p, { remove: () => { s.g.cam.lamp = false; } }]; },
  headlights(s) { s.time(NIGHT); const p = s.pair(0, -2.5), l = [-0.7, 0.7].map((x) => s.g.light.lamp({ kind: 'headlamp', lm: 1100, kelvin: 3100, at: [x - 1.5, 0.66, 12], look: [x - 1, 0.5, -4] })); p.forEach((q, i) => void q.goTo([i ? 1.6 : -1, 2])); s.film([0.6, 1.3, 3.4], [0, 0.9, -2]); return [...p, { remove: () => l.forEach((x) => x.removeFromParent()) }]; },
  walk(s) { s.time(DAY); const p = [s.one('man as mesh', -4, -3.4, 90), s.one('man as blobs', -4.4, -2, 90)]; p.forEach((q) => void q.goTo([5, q.position.z])); s.film([0.4, 1.4, 1.6], [0, 0.95, -2.6]); return p; },
  run(s) { s.time(DAY); const p = [s.one('woman as mesh', -7.5, -3.6, 90), s.one('woman as blobs', -8, -2.2, 90)]; p.forEach((q) => void q.goTo([9, q.position.z], { run: true })); s.film([0.4, 1.4, 2.4], [0, 0.95, -2.6]); return p; },
  sit(s) { s.time('1994-09-18 17:20'); const c = [-0.6, 0.6].map((x) => s.g.props.add('chair_school', { at: [x, -2.4], facing: 180 })), p = s.pair(0, -1.2); p.forEach((q, i) => void q.sit(c[i])); p[1].hold('radio'); p[0].hold('radio'); s.film([0.3, 1.3, 0.9], [0, 0.75, -2.3]); return [...p, ...c.map((x) => ({ remove: () => x.removeFromParent() }))]; },
  hidden(s) { s.time(DAY); const car = s.g.vehicles.add('sedan_us', { at: [-2, -1.6], facing: 95 }), p = [s.one('man as blobs', -2.4, -3.2, 170), s.one('woman as blobs', -0.9, -3.4, 200), s.one('man as blobs', 1.95, -5.4, 190)], w = [block(s.g, 'brick_yellow', [1.4, 2.6, 0.2], [0.8, 1.3, -3.8]), block(s.g, 'brick_yellow', [1.4, 2.6, 0.2], [3.1, 1.3, -3.8]), block(s.g, 'concrete_boards', [3.7, 0.3, 0.24], [1.95, 2.72, -3.8])]; p[2].goTo([2, 0]); s.film([0.2, 1.6, 3.4], [0.2, 1, -3]); return [...p, { remove: () => car.remove() }, ...w.map((m) => ({ remove: () => s.g.world.remove(m) }))]; },
  far(s) { s.time(DAY); const p = [1.6, 3.4, 6, 10, 16, 25].map((d, i) => s.one(`${i % 2 ? 'woman' : 'man'} as blobs`, [-0.55, 0.75, -1.3, 1.5, -2.6, 2.4][i], 1.6 - d, 180 + i * 17 - 40)); s.film([0, 1.6, 1.6], [0, 1.15, -6]); return p; },
  fog(s) { s.time('1994-10-21 08:10', 'fog'); const p = [2.6, 5, 8, 12, 17, 23].map((d, i) => s.one(`${i % 2 ? 'woman' : 'man'} as blobs`, [-0.8, 0.9, -1.8, 2, -3.2, 3][i], 1.6 - d, 180)); p[3].goTo([0.4, 0]); s.film([0, 1.6, 1.6], [0, 1.15, -6]); return p; },
  crowd(s) { s.time(DAY); const c = s.g.people.crowd({ area: { from: [-9, -26], to: [9, -1] }, count: 70, doing: 'walk', ids: ['man', 'woman'].map((n) => `${s.who[n]} as blobs`) }); s.film([0, 1.7, 1.6], [0, 1.1, -7]); return [{ remove: () => c.removeFromParent() }]; },
  fight(s) { s.time(DAY); const p = s.pair(0, -3); p[1].hold('pistol'); p[1].aimAt([-6, 1.4, -1]); const from = new THREE.Vector3(0, 1.4, 4); p.forEach((q, i) => s.g.after(1.5 + i * 1.1, () => q.hit(500, from, q.joint('chest').getWorldPosition(new THREE.Vector3())))); s.film([0.5, 1.5, 1.6], [0, 0.8, -3]); return p; },
};

export default game({
  title: 'BLOBS', subtitle: 'Two ways of drawing people', camera: 'betacam', date: DAY, weather: 'broken', controls: 'walk', credits: ['Written and built for the test bench'],
  assets: ['man_checked_shirt', 'woman_long_hair', 'chair_school', 'radio', 'pistol', 'sedan_us', 'concrete_grey', 'brick_red', 'brick_yellow', 'concrete_boards'],
  build(g) {
    let turn = 0; // from the second scene on twins wear the same new clothes
    const names = Object.keys(SCENES).filter((n) => !ask(g, 'only') || n === ask(g, 'only')), who: Record<string, string> = { man: ask(g, 'man') ?? 'man_checked_shirt', woman: ask(g, 'woman') ?? 'woman_long_hair' }, ready = Object.values(who).map((id) => twins(g, id)), full = (id: string) => { const [n, ...rest] = id.split(' '); return [who[n] ?? n, ...rest].join(' '); };
    block(g, 'concrete_grey', [70, 0.4, 90], [0, -0.2, -20], 2.5); block(g, 'brick_red', [22, 6, 0.4], [0, 3, -30]);
    const s: Stage = {
      g, who, one: (id, x, z, facing = 180) => g.people.add(full(id), { at: [x, z], facing, ...(turn ? { seed: `${turn} ${id.split(' ')[0]}` } : {}), name: id.split(' ')[0] }),
      pair: (x, z, { facing = 180, id = 'man', wide = 0.6 } = {}) => (ask(g, 'alone') ? ['blobs'] : ['mesh', 'blobs']).map((as, i, l) => s.one(`${id} as ${as}`, x + (l.length > 1 ? (i ? wide : -wide) : 0), z, facing)),
      film: (from, to) => void g.cam.tripod(from, to), time: (t, weather = 'broken') => { g.sky.time = t; void g.sky.change(weather as any, 0); },
    };
    g.run(function* () { yield () => ready.every((r) => r()); for (const n of names) { let cast: { remove?(): void }[] = []; g.cam.cut(() => { cast = SCENES[n](s) ?? []; }); g.log(`scene ${n}`); yield LENGTH; cast.forEach((c) => c.remove?.()); turn++; } g.end({ won: true, title: 'END OF TAPE' }); });
    return { names };
  },
  autopilot() {},
});
