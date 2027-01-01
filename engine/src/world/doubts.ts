import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { boxOf, type World } from './index.ts';

/** Things with a face that somebody has to see or get at: what they show or open lies on their +Z side. */
const FACES = /^(opens:|tv_|computer_|microwave|fridge|freezer|electric_stove|gas_stove|stove_|range_|wardrobe|dresser|chest_of|file_cabinet|locker|bookcase|sofa|loveseat|armchair|recliner|wingback|chair_|dining_chair|office_chair|folding_chair|church_pew|bench_|jukebox|arcade|atm$|phone_booth|payphone|cash_|wall_clock|grandfather_clock|picture_|sign_|washing_|vanity_|sink_|toilet|security_camera|radio$|hifi_|electrical_panel|electric_meter|photocopier|newspaper_box|vcr|cassette_recorder|boombox|piano_|fire_extinguisher_wall)/;
/** What belongs into a wall or right through it, or lies against it as a heap does. */
const SET_IN = /window|door|curtain|shutter|fireplace|gate|facade|letter_box|fuse_box|aircon|rug|stairs|fence|guardrail|pile|litter|rubble/;
const at = new Vector3(), to = new Vector3(), side = new Vector3(), centre = new Vector3(), half = new Vector3();
const cm = (m: number): string => `${Math.max(1, Math.round(m * 100))} cm`, place = (p: Vector3): string => `[${[p.x, p.y, p.z].map((v) => +v.toFixed(2)).join(', ')}]`;

/**
 * What whoever sees the first picture would ask about: things and people that stand in a wall, that look into one, or that can never get away. The most frequent mistake of all is a `facing` that is the wrong way
 * round: a screen nobody can read, a wardrobe with its doors to the wall. Only the tools ask (`play`, `shot`, `film` print it as a note): a finished game knows nothing of it, and no run is changed by it.
 */
export class Doubts {
  private readonly g: Game; private readonly w: World;
  /** What the game itself has put there and nobody has looked at yet. */
  private things: { id: string; o: Object3D }[] = [];
  private readonly seen = new WeakSet<object>(); private told = 0;
  constructor(g: Game, w: World) { this.g = g; this.w = w; }
  /** A thing or a picture from the library, or something that opens (`opens:fridge`). */
  thing(id: string, o: Object3D): void { this.things.push({ id, o }); }
  step(): void {
    const own = this.things.length ? new Set((this.g as unknown as { place?: { standing?: readonly { object?: Object3D }[] } }).place?.standing?.map((b) => b.object)) : null; for (const { id, o } of this.things) if (this.mine(o, own!)) { const s = this.about(id, o); if (s) this.tell(s); } this.things.length = 0;
    const g = this.g as unknown as { players?: readonly { position: Vector3; heading: number; started?: boolean; vehicle?: unknown }[]; made?: Map<string, { all?: readonly Somebody[] }> };
    const boats = ((g.made?.get('vehicles') as unknown as { boats?: readonly { holds(p: Vector3): boolean }[] } | undefined)?.boats ?? []), seas = [...(((this.g as unknown as { root?: object }).root ?? this.g) as { seas?: Iterable<{ wet(p: Vector3): boolean }> }).seas ?? []], aboard = (p: Vector3): boolean => boats.some((b) => b.holds(p)) || seas.some((s) => s.wet(p)) /* and who swims is not shut in either */; // a deck is small and has a rail round it: nobody is shut in there
    for (const p of g.made?.get('people')?.all ?? []) if (!this.seen.has(p) && !aboard(p.position)) { this.seen.add(p); if (p.vehicle || p.riding || p.afloat || p.alive === false) continue; const s = this.who(p.id ?? 'somebody', p.position, p.heading, !!(p.trip || p.deed || p.sits || (p as { minded?: unknown }).minded || /^creature/.test(p.id ?? '') /* what hunts in a wood stands between its trees, and comes out by itself */)); if (s) this.tell(s); }
    for (const p of g.players ?? []) if (p.started && !p.vehicle && !this.seen.has(p) && !aboard(p.position)) { this.seen.add(p); const s = this.who('the player', p.position, p.heading, false); if (s) this.tell(s); }
  }
  private tell(s: string): void { if (++this.told <= 8) (this.g as unknown as { notes?: Set<string> }).notes?.add(s); }
  /** Does it stand in the world, and not in a place that has furnished itself? */
  private mine(o: Object3D, places: ReadonlySet<unknown>): boolean { let n: Object3D = o; while (n.parent) { n = n.parent; if (n.userData.furnished || places.has(n)) return false; } return n === this.g.scene || (n as unknown as { isScene?: boolean }).isScene === true; }

  /** How far it is to a wall that way, up to `max`, for something `half` as wide to either side; Infinity if there is none. A wall is the same upright plane from the knees to the head of whoever stands there: no table is, no shelf, no door. */
  private wall(from: Vector3, dir: Vector3, max: number, own: readonly unknown[], half = 0.12): number {
    const floor = this.w.ground(from.x, from.z, from.y).y, top = Math.min(2.25, Math.max(1.35, from.y - floor + 0.55)); let first = Infinity; side.set(-dir.z, 0, dir.x);
    for (const h of [top, top - 0.55, top - 1.1]) { let there = false; for (const off of [-half, half]) { const x = this.w.solidRay(at.set(from.x, floor + h, from.z).addScaledVector(side, off), dir, max, own); if (!x || Math.abs(x.normal.y) > 0.2 || Math.abs(x.normal.dot(dir)) < 0.7 /* he only passes along it */ || this.w.moves(x.object!) || (first < Infinity && Math.abs(x.distance - first) > 0.12)) continue; first = Math.min(first, x.distance); there = true; } if (!there) return Infinity; }
    return first;
  }
  private about(id: string, o: Object3D): string | null {
    o.updateWorldMatrix(true, true); const box = boxOf(o); if (box.isEmpty()) return null; box.getCenter(centre); box.getSize(half).multiplyScalar(0.5); const m: Matrix4 = o.matrixWorld, k = Math.hypot(m.elements[0], m.elements[1], m.elements[2]) || 1, tall = half.y * 2 * k, wide = half.x * 2 * k, deep = half.z * 2 * k;
    if (Math.max(tall, wide, deep) < 0.2) return null; const mid = centre.clone().applyMatrix4(m), ahead = to.set(0, 0, 1).transformDirection(m).setY(0).normalize().clone(), right = new Vector3(-ahead.z, 0, ahead.x), back = ahead.clone().negate(), own = [o], name = id.replace(/^(opens:|picture_)/, ''), where = `${name} at ${place(o.getWorldPosition(new Vector3()))}`;
    // Looked at from as high as a chest: what stands on the floor may be lower than the edge of a table.
    const eye = mid.clone(); eye.y = Math.max(mid.y, mid.y - tall / 2 + 0.75);
    if (FACES.test(id) && tall > 0.12) {
      const front = eye.clone().addScaledVector(ahead, deep / 2 - 0.01), near = this.wall(front, ahead, 0.36, own), behind = near < 0.35 ? this.wall(eye.clone().addScaledVector(back, deep / 2 - 0.01), back, 0.8, own) : 0;
      if (behind === Infinity) { const now = ((Math.round(180 - (Math.atan2(ahead.x, ahead.z) * 180) / Math.PI) % 360) + 360) % 360; return `${where} looks into the wall ${cm(near)} before it, its back to the room. \`facing\` is where its front looks: facing: ${(now + 180) % 360} turns it round (it is ${now}).`; }
    }
    if (SET_IN.test(id) || deep < 0.06) return null;
    // A box of the game's own round it, which keeps people out of a piano, is no wall: it closes in on it from all four sides.
    const heart = new Vector3(mid.x, eye.y, mid.z); if ([ahead, back, right, right.clone().negate()].every((dir, i) => !!this.w.solidRay(heart, dir, (i < 2 ? deep : wide) / 2 + 0.4, own) && this.w.back)) return null;
    let most = 0; for (const dir of [ahead, back, right, right.clone().negate()]) { let l = 0; for (let i = 0; i < 8; i++) l = Math.max(l, 2 * at.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(m).sub(mid).dot(dir)); /* also of what leans or lies on its side */ const reach = l / 2 - Math.max(0.08, l * 0.12); if (reach > 0.02) { const d = this.wall(eye, dir, reach, own, Math.min(0.12, (Math.abs(dir.dot(right)) > 0.9 ? deep : wide) * 0.35)); if (d < Infinity) most = Math.max(most, l / 2 - d); } }
    return most ? `${where} stands ${cm(most)} deep in a wall. Move it that much, or see where the wall is: ./gecam look <the house>.` : null;
  }
  private who(name: string, p: Vector3, heading: number, busy: boolean): string | null {
    const eye = new Vector3(p.x, p.y + 1.05, p.z), a = (heading * Math.PI) / 180, where = `${name} at ${place(p)}`; if (this.w.beside(eye, 0.3) || this.w.inside(eye)) return `${where} is inside of something solid. Rooms and free places to stand: ./gecam look <the house>, or house.spots.`;
    const pent = (): boolean => { for (const d of this.w.doors) if (Math.hypot(d.position.x - p.x, d.position.z - p.z) < 1.4 && Math.abs(d.position.y - p.y) < 1) return false; return !this.w.roomy(p); };
    if (!busy && pent()) return `${where} cannot get away from there: it is shut in on all sides, as under a staircase or behind furniture.`;
    if (!busy) { const d = this.wall(eye, to.set(Math.sin(a), 0, -Math.cos(a)).clone(), 0.6, []); if (d < 0.45 && this.wall(eye, new Vector3(-Math.sin(a), 0, Math.cos(a)), 1.2, []) === Infinity) return `${where} stands with the face to a wall, ${cm(d)} before it. \`facing\` is where one looks: facing: ${(Math.round(heading) + 180) % 360} turns round.`; }
    return null;
  }
}
interface Somebody { readonly afloat?: unknown; readonly id?: string; readonly position: Vector3; readonly heading: number; readonly alive?: boolean; readonly vehicle?: unknown; readonly riding?: unknown; readonly trip?: unknown; readonly deed?: unknown; readonly sits?: unknown }
