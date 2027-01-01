import * as THREE from 'three/webgpu';
import { carOn } from './cars.ts';
import { dining, home } from './home.ts';
import { Door } from '../../engine/src/place/buildings/doors.ts';
import { type Move, MOVES } from '../../engine/src/people/moves/index.ts';
import { sea } from '../../engine/src/place/nature/sea.ts';

/** Who and what a line of code of the catalogue may name, and where it stands on the empty stage. Shared by the strips made in Node, the pictures made in the browser, and the tests. */
export const CASTING: Record<string, { id: string; at: [number, number]; facing: number; name: string }> = {
  joe: { id: 'man_denim_jacket', at: [0, 0], facing: 180, name: 'Joe' }, june: { id: 'woman_brown_jacket', at: [1.3, -0.6], facing: 200, name: 'June' }, walt: { id: 'man_heavy_coat', at: [-1.5, -0.8], facing: 160, name: 'Walt' },
  ruiz: { id: 'police_patrol', at: [-1.6, 1.4], facing: 20, name: 'Ruiz' }, kowal: { id: 'police_vest', at: [-0.4, 1.8], facing: 10, name: 'Kowal' }, dale: { id: 'man_hoodie', at: [0.3, -0.9], facing: 180, name: 'Dale' }, creature: { id: 'creature_ape', at: [0, -6], facing: 180, name: 'It' },
};
export const codeOf = (name: string, m: Move = MOVES[name]!): string => m.code ?? (/partner/.test(m.needs ?? '') ? `yield june.act('${name}', { with: joe })` : `yield joe.act('${name}')`);
/** The names a line uses. */
export const namesIn = (code: string): string[] => [...new Set([...code.replace(/\s*\/\/ [^\n]*$/, '').replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''").matchAll(/(?<![.\w$])([a-z]\w*)\b(?!\s*:)(?=[.),;\]}\s]|$)/g)].map((m) => m[1]!).filter((w) => !/^(for|of|in|if|else|do|while|return|yield|const|let|new|true|false|null|void|typeof|undefined)$/.test(w)))];
/** Makes a sequence of a line of code: `yield` waits, as in g.run. */
export function sequence(code: string, env: Record<string, unknown>): () => Generator {
  const keys = Object.keys(env), Made = Object.getPrototypeOf(function* () {}).constructor as new (...a: string[]) => (...a: unknown[]) => Generator, fn = new Made(...keys, `${code};`); return () => fn(...keys.map((k) => env[k]));
}
/** Simple things for the bare stage: right sizes, no looks. */
export const block = (w: number, h: number, d: number, color: string): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color }));
/** Puts what a movement needs on the bare stage, and gives it its name for the line of code. */
export function furnish(g: any, m: Move, used: ReadonlySet<string>, env: Record<string, unknown>): THREE.Object3D[] {
  const all: THREE.Object3D[] = [], needs = new Set((m.needs ?? '').split(' ')), put = (o: THREE.Object3D, at: [number, number, number], name?: string): THREE.Object3D => { g.world.add(o, { at }); all.push(o); if (name) env[name] = o; return o; }, wants = (n: string): boolean => needs.has(n) || used.has(n);
  if (needs.has('water')) { // a basin two metres deep, the floor of the stage is its bed: a quay on the one side, 0.7 m over the water, and on the other a pontoon with a rail
    g.sky.wind ??= { speed: 3, heading: 0 }; g.sky.weather ??= 'clear'; g.engine.sky ??= {}; env.water = sea(g, { level: 2, waves: 0.1, area: { from: [-14, -14], to: [14, 14] } });
    if (wants('quay')) put(block(4, 2.7, 4, '#8a8578'), [0, 0, -3], 'quay'); if (wants('deck')) { put(block(4, 2.3, 3, '#7a6a52'), [0, 0, 3.9]); put(block(4, 0.62, 0.08, '#b9b3a0'), [0, 2.3, 2.46]); const o = new THREE.Object3D(); o.position.set(0, 2.3, 3.3); g.scene.add(o); env.deck = o; }
  }
  if (needs.has('seat') && needs.has('table') && !['chair', 'chair2', 'stool', 'sofa', 'bench'].some((n) => used.has(n))) dining(put); else if (used.has('chair') || (needs.has('seat') && !used.has('stool') && !used.has('sofa') && !used.has('bench'))) put(block(0.46, 0.46, 0.46, '#7a5030'), used.has('chair') ? [-0.9, 0, -0.9] : [0, 0, -0.55], 'chair');
  if (needs.has('weight_bench')) put(block(0.3, 0.46, 1.3, '#5a2a2a'), [0, 0, -0.95], 'weight_bench');
  if (used.has('chair2')) { // two who sit across a small table from each other
    for (const c of all.splice(0)) g.world.remove(c); /* beside him: nobody begins inside a chair */ put(block(0.46, 0.46, 0.46, '#7a5030'), [-1.2, 0, 0.3], 'chair').rotation.y = Math.PI; put(block(0.46, 0.46, 0.46, '#7a5030'), [-1.2, 0, -1.05], 'chair2'); put(block(0.6, 0.74, 0.5, '#6a4a30'), [-1.2, 0, -0.375], 'table');
  }
  if (used.has('stretcher')) put(block(2.1, 0.12, 0.56, '#8a8f7a'), [0.2, 0, -1.8], 'stretcher');
  if (used.has('stool')) put(block(0.34, 0.72, 0.34, '#7a5030'), [-0.8, 0, -0.8], 'stool'); if (used.has('sofa') || (used.has('bench') && !needs.has('table'))) { const s = put(block(1.8, 0.44, 0.7, '#5b4a6a'), [-0.9, 0, -1]); env.sofa = env.bench = s; } if (wants('bed')) put(block(1.4, 0.5, 2, '#8a8f9a'), [-1.3, 0, -0.6], 'bed');
  if (wants('table') && !used.has('chair2') && !used.has('bench') /* those are one: home.ts */ && !env['table']) put(block(1.1, 0.74, 0.6, '#6a4a30'), [0, 0, 0.62], 'table'); if (wants('counter')) put(block(2.2, 1.05, 0.5, '#5a3a28'), [0, 0, 0.72], 'counter'); if (wants('rail')) put(block(2, 1.0, 0.08, '#555555'), [0, 0, 0.7], 'rail'); if (wants('wall') && !used.has('window')) put(block(4, 2.6, 0.15, '#8a8578'), [0, 0, needs.has('wall') && m.leans ? -0.55 : m.backs ? -0.95 : 0.75], 'wall');
  if (wants('stairs') && m.tumbles) { // he stands at the top of them and has them before him
    const n = 11, rise = 0.17, run = 0.29, H = n * rise, joe = env.joe as { position: THREE.Vector3; object: THREE.Object3D } | undefined; put(block(1.6, H, 1.6, '#777777'), [0, 0, -0.45]); for (let i = 1; i < n; i++) { const s = block(1.6, H - i * rise, run, '#777777'); s.position.set(0, 0, 0.35 + (i - 0.5) * run); g.scene.add(s); all.push(s); }
    const L = Math.hypot(n * run, H), ramp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, L).translate(0, -0.05, 0).rotateX(Math.atan2(H, n * run)), new THREE.MeshStandardMaterial()); g.world.add(ramp, { at: [0, H / 2, 0.35 + (n * run) / 2] }); ramp.visible = false; if (joe) { joe.position.y = H; joe.object.position.y = H; }
  } else if (wants('stairs')) { // drawn as steps, walked on as a slope, like those of the engine's houses
    for (let i = 0; i < 6; i++) { const s = block(1.4, 0.17 * (i + 1), 0.3, '#777777'); s.position.set(0, 0, 1 + i * 0.3); g.scene.add(s); all.push(s); } put(block(1.4, 1.02, 3.6, '#777777'), [0, 0, 4.45]); const L = Math.hypot(1.8, 1.02), ramp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, L).translate(0, -0.05, 0).rotateX(-Math.atan2(1.02, 1.8)), new THREE.MeshStandardMaterial()); g.world.add(ramp, { at: [0, 0.51, 1.75] }); ramp.visible = false; g.world.flights.push({ of: ramp.parent ?? g.scene, foot: new THREE.Vector3(0, 0, 0.85), dir: new THREE.Vector3(0, 0, 1), wide: 1.4, run: 0.3, rise: 0.17, n: 6 }); env.stairs = { top: new THREE.Vector3(0, 1.02, 3.3), foot: new THREE.Vector3(0, 0, 0.3) }; }
  if (wants('door') && !needs.has('car')) { env.door = doorway(g, 0, m.at === 'moving' || used.has('door') ? -1.7 : 0.72, /\bpulls? a door|holds the door|throws a door shut/.test(m.about), all); }
  if (wants('house')) { const d = doorway(g, 0, -1.7, false, all), z = -1.7; Object.assign(d, { rooms: ['outside', 'hall'] }); env.house = { doors: [d], rooms: { hall: { at: new THREE.Vector3(0, 0, z - 2) } }, roomAt: (p: THREE.Vector3) => (p.z < z && p.z > z - 4 && Math.abs(p.x) < 2.5 ? 'hall' : null) }; } // a door in a wall, and one room behind it
  if (needs.has('car')) env.car = carOn(g, m.car ?? 'sedan_us', [0, -3.2], 90, all);
  if (used.has('box')) put(block(0.42, 0.34, 0.34, '#a07a4a'), [0.1, 0, 0.75], 'box'); home(g, m, used, env, all, put); return all;
}
/** A wall with a real door in it, 0.8 m wide, that opens away from the south side (or towards it: `towards`): right looks are the browser's business. */
export function doorway(g: any, x: number, z: number, towards: boolean, all: THREE.Object3D[], o: { hinge?: 'left' | 'right'; locked?: boolean } = {}): Door {
  const plain = (c: string) => new THREE.MeshStandardMaterial({ color: c }), look: any = { has: () => false, paint: (c: string) => plain(c), tile: () => plain('#887755'), steel: plain('#999999'), brass: plain('#b08a3a'), glass: () => plain('#aabbcc'), worn: () => null }, W = 0.82, H = 2.03, root = new THREE.Group(); root.position.set(x, 0, z); g.scene.add(root); g.player.usable ??= () => ({ remove() {} });
  for (const [w, h, X, Y] of [[1.6, 2.6, -W / 2 - 0.8, 0], [1.6, 2.6, W / 2 + 0.8, 0], [W, 0.57, 0, H]] as const) { const b = block(w, h, 0.12, '#9a948a'); g.world.add(b, { at: [x + X, Y, z] }); all.push(b); }
  // Seen from the south, looking north: a hinge on the left has the leaf reach to +x, one on the right to -x. Opening away means to the north.
  const left = o.hinge !== 'right', yaw = left ? 0 : Math.PI, north = !towards, way = left === north ? 1 : -1, d = new Door(g, { root, at: [left ? -W / 2 : W / 2, 0, 0], yaw, way, width: W, height: H, rooms: ['a', 'b'], look, spec: { style: 'panel', color: '#6a3a2a', locked: o.locked }, across: [0, 0, 1], high: !north }); (g.doors_ ??= []).push(d); const path = g.world.path.bind(g.world); g.world.path = (a: THREE.Vector3, b: THREE.Vector3, ...o: unknown[]) => ((a.z - z) * (b.z - z) < 0 && !d.locked ? [d.sides[a.z > z === d.sides[0].z > z ? 0 : 1].clone(), d.sides[a.z > z === d.sides[0].z > z ? 1 : 0].clone(), b.clone()] : path(a, b, ...o)); // in a house its own plan knows the ways through its doors (place/buildings/ways.ts)
  all.push(d.object); root.updateMatrixWorld(true); return d;
}
