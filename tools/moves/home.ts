import * as THREE from 'three/webgpu';
import type { Move } from '../../engine/src/people/moves/index.ts';
import { block } from './stage.ts';

type At = [number, number, number];
/** What a home has, by the name a line of code uses for it, and which things of the library that takes: they are read before the stage is set. What one walks up to stands behind him, what he works at right before him. */
export const HOME: Record<string, readonly string[]> = {
  fridge: ['fridge'], cupboard: ['wall_cupboard'], drawers: ['kitchen_drawers'], wardrobe: ['wardrobe_old', 'opens:wardrobe_old'], window: ['sash_window'], curtains: ['curtains'], oven: ['electric_stove', 'opens:electric_stove'], lamp_switch: [], bell: [], phone: ['telephone'], worktop: [], board: ['chopping_board'], bowl: ['mixing_bowl'], pot: ['pot_steel'],
  stove: ['electric_stove'], sink: ['sink_cabinet'], basin: ['sink_pedestal'], mirror: [], bed: [], desk: [], cup: ['coffee_cup'], glass: ['drinking_glass'], plate: ['plate_dinner'], present: ['present_box'], paper: ['letter'], wallet: ['wallet'], pane: [], ironing: ['ironing_board'], bucket: ['bucket'],
};
/** Ids that have to be loaded for these names. */
export const homely = (names: Iterable<string>): string[] => [...names].flatMap((n) => (Object.hasOwn(HOME, n) ? HOME[n]! : []));
/** A chair with a back on his left, and a table before it: he sits down to it from the side, as one does. */
export function dining(put: (o: THREE.Object3D, at: At, name?: string) => THREE.Object3D): void {
  put(block(0.44, 0.46, 0.44, '#7a5030'), [0.72, 0, -0.2], 'chair'); put(block(0.42, 0.46, 0.04, '#7a5030'), [0.72, 0.46, -0.43]); put(block(0.84, 0.04, 0.6, '#6a4a30'), [0.72, 0.7, 0.4], 'table'); for (const x of [-0.38, 0.38]) for (const z of [-0.26, 0.26]) put(block(0.05, 0.7, 0.05, '#5a3d27'), [0.72 + x, 0, 0.4 + z]);
}
/** Puts them there. */
export function home(g: any, m: Move, used: ReadonlySet<string>, env: Record<string, unknown>, all: THREE.Object3D[], put: (o: THREE.Object3D, at: At, name?: string) => THREE.Object3D): void {
  const needs = new Set((m.needs ?? '').split(' ')), has = (n: string): boolean => used.has(n) || needs.has(n), add = (id: string, o: object, name?: string): THREE.Object3D => { const x = g.props.add(id, o); all.push(x); if (name) env[name] = x; return x; }, opens = (id: string, o: object, name: string): void => { const x = g.props.opens(id, { prompt: false, ...o }); all.push(x.object); env[name] = x; };
  const wall = (z: number): void => { put(block(3.4, 2.6, 0.12, '#9a948a'), [0, 0, z - 0.06]); };
  // ---- to walk up to
  if (used.has('fridge')) opens('fridge', { at: [0, -1.8], facing: 180 }, 'fridge'); if (used.has('drawers')) opens('kitchen_drawers', { at: [0, -1.7], facing: 180 }, 'drawers'); if (used.has('wardrobe')) opens('wardrobe_old', { at: [0, -1.9], facing: 180 }, 'wardrobe'); if (used.has('oven')) opens('electric_stove', { at: [0, -1.8], facing: 180 }, 'oven');
  if (used.has('cupboard')) { wall(-1.75); opens('wall_cupboard', { at: [0, -1.58], facing: 180 }, 'cupboard'); }
  if (used.has('curtains')) { wall(-1.9); opens('curtains', { at: [0, -1.8], facing: 180, open: needs.has('shut') ? 0 : 1 }, 'curtains'); }
  if (used.has('window')) { opens('sash_window', { at: [0, -1.7], facing: 180, width: 1, height: 1.3 }, 'window'); /* first: it hangs itself over the floor that is there */ for (const [w, h, x, y] of [[1.2, 2.6, -1.1, 0], [1.2, 2.6, 1.1, 0], [1, 0.85, 0, 0], [1, 0.45, 0, 2.15]] as const) put(block(w, h, 0.12, '#9a948a'), [x, y, -1.7]); }
  if (used.has('lamp_switch') || used.has('bell')) { wall(-1.5); const b = used.has('bell'), p = block(b ? 0.045 : 0.075, b ? 0.09 : 0.115, 0.012, '#d8d2c0'); p.add(block(b ? 0.022 : 0.02, b ? 0.022 : 0.03, 0.02, b ? '#b08a3a' : '#f0ece0').translateY(b ? 0.034 : 0.042)); put(p, [0.12, b ? 1.26 : 1.18, -1.494]); const at = new THREE.Object3D(); at.position.set(0.12, b ? 1.305 : 1.237, -1.474); g.scene.add(at); env[b ? 'bell' : 'lamp_switch'] = at; }
  // ---- on a table he goes to
  if (used.has('wallet')) add('wallet', { at: [0.05, -2.3], facing: 200 }, 'wallet'); // somebody has lost it
  const table = ['phone', 'cup', 'glass', 'paper', 'plate', 'present'].filter((n) => used.has(n) || (n === 'plate' && needs.has('plate')));
  if (table.length) { // on the table he sits at, or on one he goes to
    const sits = needs.has('seat'), y = sits ? 0.74 : 0.78, X = sits ? 0.72 : 0, Z = sits ? 0.3 : -1.38; if (!sits) put(block(1.1, y, 0.5, '#6a4a30'), [0, 0, -1.5]);
    const lay = (n: string, id: string, x: number, z = 0, facing = sits ? 0 : 180): void => { if (table.includes(n)) add(id, { at: [X + (sits ? -x : x), y, Z + (sits ? z : -z)], facing }, n); }; // x: to his right hand, z: further away
    lay('phone', 'telephone', 0.05); lay('cup', 'coffee_cup', table.includes('plate') ? 0.24 : 0.16, 0.04, sits ? 35 : 215); lay('glass', 'drinking_glass', table.includes('plate') ? 0.24 : 0.16, 0.04); lay('paper', 'letter', 0); lay('present', 'present_box', 0); lay('plate', 'plate_dinner', 0, -0.02);
  }
  // a picnic table he comes to from behind: the bench stands so close that nobody walks in between
  if (used.has('bench') && needs.has('table')) { env.bench = put(block(1.9, 0.05, 0.28, '#8a6a48'), [0, 0.37, 1.5]); put(block(1.9, 0.05, 0.66, '#8a6a48'), [0, 0.61, 2.28]); for (const x of [-0.7, 0.7]) { put(block(0.06, 0.37, 0.2, '#6b5036'), [x, 0, 1.5]); put(block(0.06, 0.61, 0.3, '#6b5036'), [x, 0, 2.28]); } }
  // ---- right before him
  const work = (h: number): void => { put(block(1.6, h, 0.6, '#5a3a28'), [0, 0, 0.56]); }; if (needs.has('worktop')) work(0.88);
  if (needs.has('board')) add('chopping_board', { at: [0.02, 0.88, 0.42], facing: 180 }); if (needs.has('bowl')) add('mixing_bowl', { at: [0.02, 0.88, 0.37], facing: 180 }); if (needs.has('stove')) add('electric_stove', { at: [0, 0.6], facing: 0 }); if (needs.has('pot')) add('pot_steel', { at: [-0.03, 0.9, 0.42], facing: 180 });
  if (needs.has('sink')) add('sink_cabinet', { at: [0, 0.52], facing: 0 }); if (needs.has('basin')) add('sink_pedestal', { at: [0, 0.52], facing: 0 }); if (needs.has('mirror')) put(block(0.6, 0.8, 0.02, '#a9b8bd'), [0, 1.15, needs.has('basin') ? 0.72 : 0.75]);
  if (needs.has('ironing')) add('ironing_board', { at: [0, 0.42], facing: 180 }); if (needs.has('bucket')) add('bucket', { at: [-0.66, 0.24], facing: 180 });
  if (needs.has('pane')) { put(block(0.06, 2.4, 0.08, '#c8c2b0'), [-0.75, 0, 0.62]); put(block(0.06, 2.4, 0.08, '#c8c2b0'), [0.75, 0, 0.62]); const glass = block(1.44, 1.5, 0.012, '#9fb4bb'); put(glass, [0, 0.7, 0.62]); }
}
