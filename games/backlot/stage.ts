import { THREE } from 'gecam';
import type { Lot, Spot } from './lot.ts';
import type { Take } from './director.ts';

/** The names that a line of the catalogue uses, by the order in which the people of a spot take them. */
export const ROLES = ['joe', 'june', 'walt', 'ruiz', 'kowal', 'dale', 'creature'] as const;
const RAD = Math.PI / 180;

/** The people of a spot, and what belongs to it, by the names of the bare stage in tools/moves/stage.ts: so a line of code of the catalogue runs here as it stands. */
export function stageOf(t: Take, roles: readonly string[]): Record<string, any> {
  const { spot: s, all, g } = t, w = s.with, first = (...n: string[]): any => { for (const k of n) if (w[k]) return w[k]; return undefined; }, out: Record<string, any> = { g };
  roles.forEach((r, i) => { out[r] = all[i] ?? all[0]; });
  Object.assign(out, { chair: first('seat', 'chair', 'step'), stool: first('stool', 'seat'), sofa: first('seat', 'bench', 'bed'), bench: first('bench', 'seat'), bed: first('bed', 'edge', 'stretcher', 'mat', 'bench'), table: first('table', 'counter', 'desk', 'bench', 'box'), counter: first('counter', 'table', 'rail', 'bench', 'sill'), rail: first('rail', 'fence', 'counter', 'sill', 'car'), wall: first('wall', 'fence', 'rail', 'bag'), window: first('window', 'sill'), door: first('door'), car: first('car', 'cart'), box: first('box', 'crate'), stairs: w.foot && w.head ? { foot: place(w.foot), top: place(w.head) } : undefined });
  const way = wayOf(s); out.at = (x: number, z: number, y = 0): THREE.Vector3 => { // on the bare stage the lens stands to the south and everybody walks away from it to the north; here they walk the way this spot has
    if (way && Math.abs(z) >= 2.5 && Math.abs(x) < 1.2) { const v = way.from.clone().addScaledVector(way.dir, Math.min(way.long, Math.abs(z) + 1)); v.y += y; return v; }
    const f = s.facing * RAD, sin = Math.sin(f), cos = Math.cos(f); return new THREE.Vector3(s.at.x + sin * z - cos * x, s.at.y + y, s.at.z - cos * z - sin * x);
  };
  return out;
}
const place = (o: THREE.Object3D | THREE.Vector3): THREE.Vector3 => ((o as THREE.Vector3).isVector3 ? (o as THREE.Vector3).clone() : (o as THREE.Object3D).getWorldPosition(new THREE.Vector3()));
/** The way there is to walk at a spot, if it has one. */
export function wayOf(s: Spot): { from: THREE.Vector3; dir: THREE.Vector3; long: number } | null { if (!s.with.from || !s.with.to) return null; const from = place(s.with.from), dir = place(s.with.to).sub(from), long = dir.length(); return long > 2 ? { from, dir: dir.divideScalar(long), long } : null; }
/** Does a spot have what a movement needs? */
export function has(s: Spot, needs: string): boolean {
  const w = s.with, any = (...n: string[]): boolean => n.some((k) => !!w[k]); return needs.split(' ').filter(Boolean).every((n) => (({ seat: any('seat', 'step'), table: any('table', 'counter', 'desk'), counter: any('counter', 'table', 'rail'), rail: any('rail', 'fence', 'counter', 'sill'), wall: any('wall', 'fence', 'rail'), door: any('door'), car: any('car', 'cart'), stairs: any('foot'), window: any('window', 'sill'), bed: any('bed', 'edge', 'seat', 'stretcher'), house: false, ladder: any('ladder'), fence: any('fence', 'wall') }) as Record<string, boolean>)[n] ?? true);
}
export type { Lot };
