import * as THREE from 'three/webgpu';
import { type Move, MOVES } from '../../engine/src/people/moves/index.ts';

/** Who and what a line of code of the catalogue may name, and where it stands on the empty stage. Shared by the strips made in Node, the pictures made in the browser, and the tests. */
export const CASTING: Record<string, { id: string; at: [number, number]; facing: number; name: string }> = {
  joe: { id: 'man_denim_jacket', at: [0, 0], facing: 180, name: 'Joe' }, june: { id: 'woman_brown_jacket', at: [1.3, -0.6], facing: 200, name: 'June' }, walt: { id: 'man_heavy_coat', at: [-1.5, -0.8], facing: 160, name: 'Walt' },
  ruiz: { id: 'police_patrol', at: [-1.6, 1.4], facing: 20, name: 'Ruiz' }, kowal: { id: 'police_vest', at: [-0.4, 1.8], facing: 10, name: 'Kowal' }, dale: { id: 'man_hoodie', at: [0.3, -0.9], facing: 180, name: 'Dale' }, creature: { id: 'creature_ape', at: [0, -6], facing: 180, name: 'It' },
};
export const codeOf = (name: string, m: Move = MOVES[name]!): string => m.code ?? (/partner/.test(m.needs ?? '') ? `yield june.act('${name}', { with: joe })` : `yield joe.act('${name}')`);
/** The names a line uses. */
export const namesIn = (code: string): string[] => [...new Set([...code.matchAll(/\b([a-z]\w*)\b(?!\s*:)(?=[.),;\]}\s]|$)/g)].map((m) => m[1]!))];
/** Makes a sequence of a line of code: `yield` waits, as in g.run. */
export function sequence(code: string, env: Record<string, unknown>): () => Generator {
  const keys = Object.keys(env), Made = Object.getPrototypeOf(function* () {}).constructor as new (...a: string[]) => (...a: unknown[]) => Generator, fn = new Made(...keys, `${code};`); return () => fn(...keys.map((k) => env[k]));
}
/** Simple things for the bare stage: right sizes, no looks. */
export const block = (w: number, h: number, d: number, color: string): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color }));
/** Puts what a movement needs on the bare stage, and gives it its name for the line of code. */
export function furnish(g: any, m: Move, used: ReadonlySet<string>, env: Record<string, unknown>): THREE.Object3D[] {
  const all: THREE.Object3D[] = [], needs = new Set((m.needs ?? '').split(' ')), put = (o: THREE.Object3D, at: [number, number, number], name?: string): THREE.Object3D => { g.world.add(o, { at }); all.push(o); if (name) env[name] = o; return o; }, wants = (n: string): boolean => needs.has(n) || used.has(n);
  if (used.has('chair') || (needs.has('seat') && !used.has('stool') && !used.has('sofa') && !used.has('bench'))) put(block(0.46, 0.46, 0.46, '#7a5030'), used.has('chair') ? [-0.9, 0, -0.9] : [0, 0, -0.55], 'chair');
  if (used.has('stool')) put(block(0.34, 0.72, 0.34, '#7a5030'), [-0.8, 0, -0.8], 'stool'); if (used.has('sofa') || used.has('bench')) { const s = put(block(1.8, 0.44, 0.7, '#5b4a6a'), [-0.9, 0, -1]); env.sofa = env.bench = s; } if (wants('bed')) put(block(1.4, 0.5, 2, '#8a8f9a'), [-1.3, 0, -0.6], 'bed');
  if (wants('table')) put(block(1.1, 0.74, 0.6, '#6a4a30'), [0, 0, 0.62], 'table'); if (wants('counter')) put(block(2.2, 1.05, 0.5, '#5a3a28'), [0, 0, 0.72], 'counter'); if (wants('rail')) put(block(2, 1.0, 0.08, '#555555'), [0, 0, 0.7], 'rail'); if (wants('wall') || wants('window')) put(block(4, 2.6, 0.15, '#8a8578'), [0, 0, needs.has('wall') && m.leans ? -0.55 : 0.75], 'wall');
  if (wants('stairs')) { for (let i = 0; i < 6; i++) put(block(1.4, 0.17 * (i + 1), 0.3, '#777777'), [0, 0, 1 + i * 0.3]); put(block(1.4, 1.02, 1.2, '#777777'), [0, 0, 3.4]); env.stairs = { top: new THREE.Vector3(0, 1.02, 3.3), foot: new THREE.Vector3(0, 0, 0.3) }; }
  if (used.has('box')) put(block(0.42, 0.34, 0.34, '#a07a4a'), [0.1, 0, 0.75], 'box'); g.props = { add: (id: string, o: { at?: [number, number] } = {}) => { const b = block(0.24, 0.2, 0.2, '#806040'); b.name = id; if (o.at) put(b, [o.at[0], 0, o.at[1]]); else g.scene.add(b); return b; } }; return all;
}
