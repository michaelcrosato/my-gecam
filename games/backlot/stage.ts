import { type Game, THREE } from 'gecam';
import { MOVES } from 'gecam/people/moves/index.ts';
import { FAR } from './far.ts';
import { bound } from './homes.ts';
import { clear, type Lot, type Spot } from './lot.ts';
import type { Scene, Take } from './director.ts';

/** The names that a line of the catalogue uses, by the order in which the people of a spot take them. */
export const ROLES = ['joe', 'june', 'walt', 'ruiz', 'kowal', 'dale', 'creature'] as const;
const RAD = Math.PI / 180;

/** The people of a spot, and what belongs to it, by the names of the bare stage in tools/moves/stage.ts: so a line of code of the catalogue runs here as it stands. */
export function stageOf(t: Take, roles: readonly string[]): Record<string, any> {
  const { spot: s, parts: all, g } = t, own = t.frame, at0 = own?.at ?? s.at, facing = own?.facing ?? s.facing, w = s.with, first = (...n: string[]): any => { for (const k of n) if (w[k]) return w[k]; return undefined; }, out: Record<string, any> = { ...w, g };
  roles.forEach((r, i) => { out[r] = all[i] ?? all[0]; });
  const wide = w.seat && ((w.seat.userData as { size?: number[] }).size?.[0] ?? 0) > 1.2 ? w.seat : undefined; // on one side of a long bench there is room for two
  Object.assign(out, { chair: first('seat', 'chair', 'step'), chair2: first('seat2', 'chair2') ?? wide, stool: first('stool', 'seat'), sofa: first('seat', 'bench', 'bed'), bench: first('bench', 'seat'), bed: first('bed', 'edge', 'stretcher', 'mat', 'bench'), table: first('table', 'counter', 'desk', 'bench', 'box'), counter: first('counter', 'table', 'rail', 'bench', 'sill'), rail: first('rail', 'fence', 'counter', 'sill', 'car'), wall: first('wall', 'fence', 'rail', 'bag'), window: first('window', 'sill'), door: first('door'), car: first('car', 'cart'), box: first('box', 'crate'), stairs: w.foot && w.head ? { foot: place(w.foot), top: place(w.head) } : undefined });
  const m = t.scene.far !== undefined ? MOVES[t.scene.moves] : undefined, through = !!w.door && /\b(door|house)\b/.test(m?.needs ?? '') ? (behindDoor(t) ? 1 : -1) : 0; /* on the bare stage the door is behind whoever goes through it, here he looks at it */
  const way = own ? null : wayOf(s), home = way && begins(s, way, t.scene); out.at = (x: number, z: number, y = 0): THREE.Vector3 => { // on the bare stage the lens stands to the south and everybody walks away from it to the north; here they walk the way this spot has
    if (way && Math.abs(z) >= 2.5 && Math.abs(x) < 1.2) { const v = home ? home.clone().addScaledVector(way.dir, Math.min(way.long - home.clone().sub(way.from).dot(way.dir), Math.abs(z))) : way.from.clone().addScaledVector(way.dir, Math.min(way.long, Math.abs(z) + 1)); v.y += y; return Object.assign(v, { along: true }); }
    if (way && home) return new THREE.Vector3(home.x + way.dir.x * z + way.dir.z * x, home.y + y, home.z + way.dir.z * z - way.dir.x * x);
    if (through) { x *= through; z *= through; }
    if (own && (t.scene.far ?? 0) >= 1.2 && Math.abs(z) >= 2.5 && Math.abs(x) < 1.2) z = Math.abs(z); else if (own && (t.scene.far ?? 0) >= 1.2 && Math.abs(z) >= 2.5) { z = Math.abs(z); const h = facing * RAD, side = Math.cos(h) * (s.view.x - at0.x) + Math.sin(h) * (s.view.z - at0.z); x = side > 0 ? Math.abs(x) : -Math.abs(x); /* aside as well: then away from him, and not into his lens */ } // across the visitor's picture, whichever way it is on the bare stage
    const f = facing * RAD, sin = Math.sin(f), cos = Math.cos(f); return new THREE.Vector3(at0.x + sin * z - cos * x, at0.y + y, at0.z - cos * z - sin * x);
  };
  // On the bare stage everybody looks to the south: here he looks the way there is to go, or the way the spot looks.
  const at = out.at as (x: number, z: number, y?: number) => THREE.Vector3, ahead = way ? (Math.atan2(way.dir.x, -way.dir.z) * 180) / Math.PI : facing, turn = (out.turn = (deg: number, h = ahead): number => h + deg - 180);
  /** What the spot has of its own by that name. `real`: a thing, not only a mark where one is; `works`: one that opens, burns or turns by `userData.work`. */
  out.own = (name: string, real = false, works = false): any => (w[name] && !(real && w[name].userData?.mark) && !(works && typeof w[name].userData?.work !== 'function') ? w[name] : undefined);
  /** What a line sets up itself: turned as the spot is, and upon the table there is, be it higher or lower than that of the bare stage. The next take begins without it. */
  out.add = (id: string, o: any = {}): THREE.Object3D => {
    const p = o.at, on = p?.isVector3 && !o.on && p.y > s.at.y + 0.2 ? g.world.ground(p.x, p.z, p.y + 0.3) : null, up = on && !on.none && Math.abs(on.y - p.y) < 0.3 ? p.clone().setY(on.y) : p, f = o.facing ?? 180, x = t.prop(id, { ...o, ...(up ? { at: up } : {}), ...(o.on || typeof f !== 'number' ? {} : { facing: turn(f, p?.along || own ? ahead : s.facing) }) }); x.userData.ofLine = true; return x;
  };
  /** Where the wall of this spot is, so far to the left of its middle. */
  out.wallAt = (x = 0): THREE.Vector3 => { const f = s.facing * RAD, hit = g.world.ray(at(x, 0, 1.2), new THREE.Vector3(Math.sin(f), 0, -Math.cos(f)), 3.2, { people: false }); return hit ? hit.point.clone().setY(s.at.y) : at(x, 0.675); };
  return out;
}
/** A door that is pulled has to swing towards whoever comes: at one that opens away from this side he comes from the other. */
export const behindDoor = (t: Take): boolean => { const d = t.with.door, m = t.scene.far !== undefined ? MOVES[t.scene.moves] : undefined; return !!d?.towards && !!m?.order && /\bpulls a door\b/.test(m.about) && !d.towards(t.spot.at); };
const place = (o: THREE.Object3D | THREE.Vector3): THREE.Vector3 => ((o as THREE.Vector3).isVector3 ? (o as THREE.Vector3).clone() : (o as THREE.Object3D).getWorldPosition(new THREE.Vector3()));
/** The way there is to walk at a spot, if it has one. */
export function wayOf(s: Spot): { from: THREE.Vector3; dir: THREE.Vector3; long: number } | null { if (!s.with.from || !s.with.to) return null; const from = place(s.with.from), dir = place(s.with.to).sub(from), long = dir.length(); return long > 2 ? { from, dir: dir.divideScalar(long), long } : null; }
/** Where on a way somebody begins one line of code: half of what it takes him ahead (`far`; less than nothing: back) before the place the visitor looks at, and never where he does not see him set out. What he needs and the spot has of its own (a trunk to leap over) lies as far before him as the line says. */
export function begins(s: Spot, way: { from: THREE.Vector3; dir: THREE.Vector3; long: number }, scene: { readonly far?: number; readonly code?: string; readonly moves: string }): THREE.Vector3 | null {
  if (scene.far === undefined) return null; const along = (p: THREE.Vector3): number => Math.max(0, Math.min(way.long, p.clone().sub(way.from).dot(way.dir))), at = (d: number): THREE.Vector3 => way.from.clone().addScaledVector(way.dir, Math.max(0, d));
  for (const [, name, z] of (scene.code ?? '').matchAll(/const (\w+) = g\.props\.add\([^)]*?at: \[\s*-?[\d.]+\s*,\s*(?:-?[\d.]+\s*,\s*)?(-?[\d.]+)/g)) { const o = s.with[name!] as THREE.Object3D | undefined; if (o?.isObject3D && !o.userData.mark) return at(along(place(o)) - Math.abs(+z!)); }
  const mid = along(s.look), most = way.long - (FAR[scene.moves]?.[1] ?? 0); let half = /'bicycle/.test(scene.code ?? '') ? 0.4 /* the bicycle stands beside him, and he gets on first */ : Math.max(-4.2, Math.min(4.2, scene.far / 2)); while (Math.abs(half) > 0.3 && Math.abs(round(bearing(s.view, at(Math.min(mid - half, most))) - bearing(s.view, s.look))) > 27) half -= Math.sign(half) * 0.2; // he sees him set out
  return at(Math.min(mid - half, most));
}
/** Where the visitor stands for one line of code: where one looks at the spot from, and some steps farther back for whoever goes far across his picture, or stands right before him. */
export function watches(g: Game, s: Spot, scene: { readonly far?: number }): THREE.Vector3 {
  const far = Math.abs(scene.far ?? 0), back = s.view.clone().sub(s.at).setY(0), w = g.world as any, near = back.length(), want = Math.max(3.3, far >= 4.5 ? far * 1.35 : 0); let best = s.view; if (scene.far === undefined || wayOf(s)) return best;
  if (near > 5 && far < 1.2) { const v = s.at.clone().addScaledVector(back.clone().normalize(), 4), e = w.ground(v.x, v.z, s.view.y + 0.6); return !e.none && Math.abs(e.y - s.view.y) < 0.4 && (w.roomy?.(v.setY(e.y)) ?? true) && w.sees(v.clone().setY(v.y + 1.6), s.at.clone().setY(s.at.y + 0.5)) ? v : best; } if (near >= want) return best; /* a gesture is not to be seen from across the street */ back.normalize(); const all = [[0, 1], [0, 0.3], ...(far >= 4.5 ? [[Math.min(4, far / 2), 0.9], [-Math.min(4, far / 2), 0.9]] : [])].map(([x, y]) => new THREE.Vector3(s.at.x + back.z * x!, s.at.y + y!, s.at.z - back.x * x!)); /* from head to foot, and from one end to the other: no car, no sign and no box is to be before them */
  for (let d = Math.min(0.5, want - near); d <= 4 && near + d <= want + 0.01; d += Math.max(0.05, Math.min(0.5, want - near - d))) { const v = s.view.clone().addScaledVector(back, d), e = w.ground(v.x, v.z, s.view.y + 0.6); if (e.none || Math.abs(e.y - s.view.y) > 0.3 || !(w.roomy?.(v.setY(e.y)) ?? true) || !all.every((q) => w.sees(v.clone().setY(v.y + 1.6), q))) break; best = v; } return best;
}
/** Where one line of code is played, and which way whoever does it looks, degrees. */
export interface Frame { readonly at: THREE.Vector3; readonly facing: number }
const bearing = (a: THREE.Vector3, b: THREE.Vector3): number => (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI, round = (deg: number): number => ((deg + 540) % 360) - 180, ahead = (deg: number): THREE.Vector3 => new THREE.Vector3(Math.sin(deg * RAD), 0, -Math.cos(deg * RAD));
/** What is done to something that stands in front of somebody, a stove, a shelf, a bench, a bag, wherever there is one. */
const AT_IT = /^(work|fix|search|browse|reach_high|put_low|look_closely|look_at|taste|salt|flip_burgers|polish_glass|iron|use|push|hang_washing|order_drink|pay|money|punch|jab|kick|kick_low|kick_side|hook|uppercut|combo|body_blow|backfist|shove|write_on_board|pray|kneel_pray|mourn)$/;
/** What is aimed at something farther off: a board, a target, the water. */
const AIMED = /^(throw_dart|aim|aim_kneeling|fire_once|reload|ready_stance|fish)$/;
/** What one does before a mirror. */
const VAIN = /^(comb_hair|put_on_\w+|take_off_hat|touch_face|rub_face|fix_hair|tug_cuffs|straighten_tie|button_coat|zip_up|stand_vain|brush_front|turn_up_collar|dust_off|look_at|look_closely|rub_chin|smell_armpit)$/, MIRRORS = /^(hall_mirror|dresser|basin|gym_mirror)$/;
/**
 * What needs nothing of the spot it is played at is shown to the visitor: a gesture towards him and not towards the wall, and what goes along goes across his picture, half of it on this side of the middle and half on the other, as far as there is room. Null: as the spot lies,
 * for whatever is about something that stands there, for the situations that were written for it, and where it lies well as it is.
 */
export function frameOf(g: Game, s: Spot, scene: Scene): Frame | null {
  const name = scene.moves, m = MOVES[name], way = wayOf(s); if (scene.far === undefined || !m || bound(s, m) || (AT_IT.test(name) && s.free[1] < 1.3) || AIMED.test(name) || (VAIN.test(name) && MIRRORS.test(s.key))) return null;
  if (way) { if (Math.abs(scene.far) >= 1.2) return null; const at = begins(s, way, scene)!, to = bearing(at, s.view), off = round(bearing(way.from, way.from.clone().add(way.dir)) - to); return Math.abs(off) <= 60 ? null : { at, facing: to + (off < 0 ? -22 : 22) }; } // a way is for walking; who only shows something on it turns to the visitor
  const [, , right, left] = m.duet ? [0, 0, 0, 0] : FAR[name] ?? [0, 0, 0, 0], far = scene.far, side = right - left, seen = watches(g, s, scene), to = bearing(s.at, s.view), off = round(s.facing - to), room = (deg: number, most: number): boolean => most < 0.1 || clear(g.world, s.at, ahead(deg), most + 0.5) >= most;
  if (name === 'flee' && room(to + 180, 7)) return { at: s.at.clone().addScaledVector(ahead(to), 1.5), facing: to }; // from the visitor, of all people
  if (Math.abs(far) >= 1.2 && Math.abs(far) >= Math.abs(side)) {
    const wide = Math.min(4.2, Math.max(0.6, Math.hypot(seen.x - s.at.x, seen.z - s.at.z) * 0.5)) /* he is to see him set out */, half = Math.max(-wide, Math.min(wide, far / 2)), on = Math.max(-half, far - half), back = Math.max(half, half - far);
    for (const deg of [...(Math.abs(off) > 65 && Math.abs(off) < 115 ? [off] : []), 90, -90, 75, -75, 105, -105, 60, -60, 120, -120]) if (room(to + deg, on) && room(to + deg + 180, back)) return { at: s.at.clone().addScaledVector(ahead(to + deg), -half), facing: to + deg };
    return null;
  }
  const deg = Math.abs(off) <= 60 ? off : off < 0 ? -22 : 22, shift = Math.abs(side) >= 1.2 ? -side / 2 : 0; if (!shift && deg === off) return null; if (shift && !(room(to + deg + 90, Math.max(right + shift, 0)) && room(to + deg - 90, Math.max(left - shift, 0)))) return null;
  return { at: s.at.clone().addScaledVector(ahead(to + deg + 90), shift), facing: to + deg };
}
export type { Lot };
