import * as THREE from 'three/webgpu';
import { type Move, MOVES } from '../../engine/src/people/moves/index.ts';

/** Who and what a line of code of the catalogue may name, and where it stands on the empty stage. Shared by the strips made in Node, the pictures made in the browser, and the tests. */
export const CASTING: Record<string, { id: string; at: [number, number]; facing: number; name: string }> = {
  joe: { id: 'man_denim_jacket', at: [0, 0], facing: 180, name: 'Joe' }, june: { id: 'woman_brown_jacket', at: [1.3, -0.6], facing: 200, name: 'June' }, walt: { id: 'man_heavy_coat', at: [-1.5, -0.8], facing: 160, name: 'Walt' },
  ruiz: { id: 'police_patrol', at: [-1.6, 1.4], facing: 20, name: 'Ruiz' }, kowal: { id: 'police_vest', at: [-0.4, 1.8], facing: 10, name: 'Kowal' }, dale: { id: 'man_hoodie', at: [0.3, -0.9], facing: 180, name: 'Dale' }, creature: { id: 'creature_ape', at: [0, -6], facing: 180, name: 'It' },
};
export const codeOf = (name: string, m: Move = MOVES[name]!): string => m.code ?? `yield joe.act('${name}'${/partner/.test(m.needs ?? '') ? ', { with: june }' : ''})`;
/** The names a line uses. */
export const namesIn = (code: string): string[] => [...new Set([...code.matchAll(/\b([a-z]\w*)\b(?!\s*:)(?=[.),;\]}\s]|$)/g)].map((m) => m[1]!))];
/** Makes a sequence of a line of code: `yield` waits, as in g.run. */
export function sequence(code: string, env: Record<string, unknown>): () => Generator {
  const keys = Object.keys(env), Made = Object.getPrototypeOf(function* () {}).constructor as new (...a: string[]) => (...a: unknown[]) => Generator, fn = new Made(...keys, `${code};`); return () => fn(...keys.map((k) => env[k]));
}
/** Simple things for the bare stage: right sizes, no looks. */
export const block = (w: number, h: number, d: number, color: string): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color }));
