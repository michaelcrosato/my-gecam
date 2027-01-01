import { type Done, type Game, type Mood, type Person, Random, THREE } from 'gecam';
import { voiceOf } from './voices.ts';
import { type Move, MOVES } from 'gecam/people/moves/index.ts';
import { LINES } from './lines.ts';
import type { Lot, Spot } from './lot.ts';
import { FAR } from './far.ts';
import { BEST, bound } from './homes.ts';
import { aimed } from './follow.ts';
import { begins, behindDoor, type Frame, frameOf, ROLES, stageOf, watches, wayOf } from './stage.ts';

/** Who may be cast for a part when the visitor wants to see somebody else: everyday people by sex; uniforms stay with their own. */
const POOL = {
  m: ['man_denim_jacket', 'man_checked_shirt', 'man_grey_jacket', 'man_heavy_coat', 'man_hoodie', 'man_balding', 'man_beige_sweater', 'man_track_jacket', 'man_blue_shirt', 'man_diamond_sweater', 'man_sports_jacket', 'man_dark_shirt', 'man_afro', 'man_red_top', 'grandfather', 'man_waistcoat', 'man_down_jacket', 'man_feed_cap', 'lumberjack', 'mechanic'],
  f: ['woman_brown_jacket', 'woman_cardigan', 'woman_long_hair', 'woman_pink_blouse', 'woman_leather_jacket', 'woman_blue_blouse', 'woman_long_cardigan', 'woman_short_blond', 'woman_navy_suit', 'woman_skirt_suit', 'woman_red_blazer', 'woman_party_curls', 'woman_party_blond', 'woman_wool_coat', 'woman_parka', 'nurse'],
  cop: ['police_patrol', 'police_vest', 'police_blue_shirt', 'police_detective', 'guard_woman', 'guard_old'], soldier: ['soldier_woodland', 'soldier_desert', 'soldier_olive', 'soldier_cap_woodland'],
} as const;
type Part = keyof typeof POOL;
const partOf = (id: string): Part | null => (/^creature/.test(id) ? null : /^(police|guard)/.test(id) ? 'cop' : /^(soldier|fighter)/.test(id) ? 'soldier' : /^(woman|nurse)/.test(id) ? 'f' : 'm');
export const MOODS: readonly Mood[] = ['calm', 'happy', 'angry', 'sad', 'tired', 'scared', 'drunk'];

/** A place before 'Action': metres to the left and ahead of the middle of the spot, as somebody sees it who looks the way the spot looks, and degrees he is turned to the right of that; metres above it for whoever stands on something else than the others. */
export type Mark = readonly [left: number, ahead: number, turn?: number, up?: number];
/** Something that happens at a spot: written by hand (a whole situation), or one movement of the catalogue by its own line of code. */
export interface Scene {
  /** What stands on the slate. */ readonly title: string;
  /** The movements to be seen in it, by their names in the catalogue, in the order they come: the first one is what it is about. */ readonly moves: string;
  /** What they do. `yield` waits, as in g.run. When it is over they go back to their marks. */
  play(t: Take): Generator<any, void, any>;
  /** How many of the spot's people it takes; the others stand by. */ readonly people?: number; readonly marks?: readonly Mark[];
  /** Who plays it, by library ids, where it matters: a policeman, a nurse. The same people play everything at a spot. */ readonly cast?: readonly (string | null)[];
  /** Before every take: things that have to lie where they belong again. */ ready?(t: Take): void;
  /** The line of code on the slate, where it is not that of the first movement. */ readonly code?: string;
  /** Seconds after which a take is over in any case. */ readonly most?: number;
  /** From where one sees it best, and what one looks at, if that is not what the spot says: to the left, ahead, up. */ readonly view?: Mark; readonly look?: Mark;
  /** They stay as they are at the end, for the next scene goes on from there. */ readonly stays?: boolean;
  /** Of one line of code: how many metres it takes them ahead. On a way they begin so that the middle of that lies before the visitor. */ readonly far?: number;
}
/** What a spot shows: who plays there, and the scenes in the order they come, round and round. */
export interface Programme { readonly cast: readonly string[]; readonly scenes: readonly Scene[]; readonly marks?: readonly Mark[]; /** Goes on whether somebody watches or not: a crowd, dancers. */ readonly goes?: boolean }

/** One spot with its people: who plays, where, and what the visitor wants to see of it. */
export class Take {
  readonly g: Game; readonly lot: Lot; readonly spot: Spot; readonly programme: Programme; readonly all: Person[]; readonly rng: Random; scene: Scene; n = 0; mood: Mood = 'calm'; readonly keep: Record<string, any> = {}; readonly things: THREE.Object3D[] = [];
  constructor(g: Game, lot: Lot, spot: Spot, programme: Programme, all: Person[]) { this.g = g; this.lot = lot; this.spot = spot; this.programme = programme; this.all = all; this.ids = programme.cast; this.scene = programme.scenes[0]!; this.rng = (g.rng as any).fork(`take ${spot.key}`); }
  get a(): Person { return this.all[0]!; } get b(): Person { return this.all[1]!; } get c(): Person { return this.all[2]!; } get d(): Person { return this.all[3]!; }
  /** Who they are, by the names of the library. */ ids: readonly string[];
  /** Whose part is which: in one line of code a creature has the last one, for whoever asks how two shake hands does not want to see it done by an ape. */
  order(): number[] { const k = this.all.map((_, i) => i), wild = (i: number): number => Number(/creature/.test(this.ids[i] ?? '')); return this.scene.far === undefined || !this.ids.some((_, i) => wild(i)) ? k : k.sort((a, b) => wild(a) - wild(b) || a - b); }
  /** The people in the order of their parts. */ get parts(): Person[] { return this.order().map((i) => this.all[i]!); }
  /** Those of them who have something to do in this scene. */ get players(): Person[] { return this.parts.slice(0, this.scene.people ?? this.all.length); }
  /** What belongs to the spot: seat, table, door, car, wall ... */ get with(): Record<string, any> { return this.spot.with; }
  /** A place by its distance from the middle of the spot: to the left, ahead, up. */
  at(left: number, ahead: number, up = 0): THREE.Vector3 { const h = (this.spot.facing * Math.PI) / 180, s = Math.sin(h), c = Math.cos(h); return new THREE.Vector3(this.spot.at.x + s * ahead - c * left, this.spot.at.y + up, this.spot.at.z - c * ahead - s * left); }
  /** A heading, so many degrees to the right of the way the spot looks. */ turn(deg: number): number { return this.spot.facing + deg; }
  private readonly frames = new Map<Scene, Frame | null>();
  /** Where one line of code is played so that the visitor sees it best; null: as the spot lies. */
  get frame(): Frame | null { const s = this.scene; let f = this.frames.get(s); if (f === undefined) this.frames.set(s, (f = frameOf(this.g, this.spot, s))); return f; }
  /** Where the i-th of them stands before a take, and which way he looks. */
  mark(who: number): { at: THREE.Vector3; facing: number } {
    const i = this.order().indexOf(who), m = this.marked(i), { door } = this.with; if (i >= (this.scene.people ?? 9) || this.scene.far === undefined) return m; if (this.scene.moves === 'turn_and_walk') return { at: m.at, facing: m.facing + 180 }; // he has his back to where he goes
    if (door && behindDoor(this)) { const p = door.position as THREE.Vector3, at = new THREE.Vector3(2 * p.x - m.at.x, m.at.y, 2 * p.z - m.at.z); return { at, facing: m.facing + 180 }; } return m;
  }
  private marked(i: number): { at: THREE.Vector3; facing: number } {
    const stands = this.programme.marks?.[i]; if (i >= (this.scene.people ?? this.all.length)) return stands?.[3] !== undefined ? { at: this.at(stands[0], stands[1], stands[3]), facing: this.turn(stands[2] ?? 0) } /* in deep water nobody looks on who does not have to be in it */ : this.clears(i, this.aside(i));
    const m = this.scene.marks?.[i] ?? stands; if (m) return { at: this.at(m[0], m[1], m[3]), facing: this.turn(m[2] ?? 0) }; const way = this.frame ? null : wayOf(this.spot), k = i - (Math.min(this.scene.people ?? this.all.length, 3) - 1) / 2;
    if (way) return { at: (begins(this.spot, way, this.scene) ?? way.from.clone()).addScaledVector(new THREE.Vector3(-way.dir.z, 0, way.dir.x), k * 0.9), facing: (Math.atan2(way.dir.x, -way.dir.z) * 180) / Math.PI };
    const f = this.frame; if (f) { const a = (f.facing * Math.PI) / 180, on = i % 2 ? -0.25 : 0; return { at: new THREE.Vector3(f.at.x + Math.cos(a) * k * 1.15 + Math.sin(a) * on, f.at.y, f.at.z + Math.sin(a) * k * 1.15 - Math.cos(a) * on), facing: f.facing + k * 14 }; }
    return { at: this.at(-k * 1.15, i % 2 ? -0.25 : 0), facing: this.turn(k * 14) };
  }
  private readonly cleared = new Map<Scene, ({ at: THREE.Vector3; facing: number } | undefined)[]>();
  /**
   * Whoever only looks on while one line of code is shown stands in nobody's way and not before the visitor's lens: not where somebody goes along or sits down, nor between him and them, nor right beside the camcorder. Where the spot would put him it may well be so,
   * for there he does not know yet what is to be seen.
   */
  private clears(i: number, m: { at: THREE.Vector3; facing: number }): { at: THREE.Vector3; facing: number } {
    if (this.scene.far === undefined) return m; let l = this.cleared.get(this.scene); if (!l) this.cleared.set(this.scene, (l = [])); if (l[i]) return l[i]!;
    const { spot: s, g } = this, w = g.world as any, view = watches(g, s, this.scene), far = this.scene.far, who: THREE.Vector3[] = []; for (let k = 0; k < Math.min(this.scene.people ?? 1, this.all.length || 1); k++) { const q = this.mark(this.order()[k]!), a = (q.facing * Math.PI) / 180; who.push(q.at); if (Math.abs(far) >= 1.2) for (const u of [0.5, 1]) who.push(new THREE.Vector3(q.at.x + Math.sin(a) * far * u, q.at.y, q.at.z - Math.cos(a) * far * u)); }
    const seat = s.with.seat ?? s.with.bench ?? s.with.bed, act = MOVES[this.scene.moves]; if (act && bound(s, act) && seat?.position) who.push(seat.position); const mid = who.reduce((v, q) => v.add(q), new THREE.Vector3()).divideScalar(who.length), aim = Math.atan2(mid.x - view.x, mid.z - view.z), deg = (p: THREE.Vector3, a: number): number => Math.abs(((((Math.atan2(p.x - view.x, p.z - view.z) - a) * 180) / Math.PI + 540) % 360) - 180);
    const bad = (p: THREE.Vector3): boolean => { const near = Math.hypot(p.x - view.x, p.z - view.z); return near < 1 || (near < 2.4 && deg(p, aim) < 80) || who.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1.3 || (near < Math.hypot(q.x - view.x, q.z - view.z) + 0.6 && deg(p, Math.atan2(q.x - view.x, q.z - view.z)) < 27)) || l.some((q, k) => !!q && k !== i && q.at.distanceTo(p) < 0.8); };
    if (!bad(m.at)) return (l[i] = m); let best = m, least = 1e9; const eye = view.clone().setY(view.y + 1.6), at = new THREE.Vector3(), chest = mid.clone().setY(s.at.y + 1);
    for (let k = 0; k < 24; k++) for (const r of [2, 2.7, 3.5, 4.5]) { const a = (k / 24) * Math.PI * 2; at.set(mid.x + Math.sin(a) * r, s.at.y, mid.z + Math.cos(a) * r); const cost = at.distanceTo(m.at) * 0.25 + r * 0.2 + (deg(at, aim) < 36 && w.sees(eye, at.clone().setY(at.y + 1.5)) ? 0.8 : 0); if (cost >= least || bad(at)) continue; const e = w.ground(at.x, at.z, at.y + 0.5); if (e.none || Math.abs(e.y - s.at.y) > 0.25 || !(w.roomy?.(at.clone().setY(e.y)) ?? true) || !w.sees(chest, at.clone().setY(e.y + 1.2))) continue; least = cost; best = { at: at.clone().setY(e.y), facing: (Math.atan2(mid.x - at.x, -(mid.z - at.z)) * 180) / Math.PI }; }
    return (l[i] = best);
  }
  private readonly asides: ({ at: THREE.Vector3; facing: number } | undefined)[] = [];
  /** Whoever has nothing to do in this scene watches from the side, where he is in nobody's way and not before the visitor's lens. */
  private aside(i: number): { at: THREE.Vector3; facing: number } {
    const old = this.asides[i]; if (old) return old; const { at, view } = this.spot, w = this.g.world, ux = at.x - view.x, uz = at.z - view.z, l = Math.hypot(ux, uz) || 1, from = new THREE.Vector3(at.x, at.y + 1, at.z), to = new THREE.Vector3(); let best: THREE.Vector3 | null = null;
    for (const wide of [0.85, 0.54 /* the camcorder sees 25 degrees to either side, and he is as wide as he is */, 0]) for (const far of [2.3, 2.9, 1.8, 3.6, 1.4, 4.4, 5.3]) for (const side of i % 2 ? [1, -1] : [-1, 1]) for (const back of [0.5, 0, 1.1, -0.6]) { if (best || Math.atan2(far, l + back) < wide) continue; /* out of the picture altogether, if there is room */ to.set(at.x - (uz / l) * side * (far + (i > 2 ? 0.8 : 0)) + (ux / l) * back, at.y, at.z + (ux / l) * side * (far + (i > 2 ? 0.8 : 0)) + (uz / l) * back); const g = w.ground(to.x, to.z, at.y + 0.5); if (best || g.none || Math.abs(g.y - at.y) > 0.25 || this.asides.some((q) => q && q.at.distanceTo(to) < 0.8)) continue; if (w.sees(from, to.clone().setY(g.y + 1)) && ![[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]].some(([x, z]) => w.ray(to.clone().add(new THREE.Vector3(x, 0, z)).setY(g.y + 1.5), new THREE.Vector3(0, -1, 0), 1.2, { people: false }))) best = to.clone().setY(g.y); }
    const p = best ?? this.at(i % 2 ? 1.4 : -1.4, -0.6); return (this.asides[i] = { at: p, facing: (Math.atan2(at.x - p.x, -(at.z - p.z)) * 180) / Math.PI });
  }
  /** A thing of the library for this spot; it is taken away with it. */
  /** Solid where it is now: a scene puts its things elsewhere from take to take, and people climbed over boxes that were long gone. */
  prop(id: string, o: object = {}): THREE.Object3D { const p = this.g.props.add(id as any, { moves: true, ...o } as any); this.things.push(p); return p; }
  /** All of them at once: `yield* t.both(a.act('x'), b.act('y'))`. */
  *both(...all: Done[]): Generator<any, void, any> { for (const d of all) yield d; }
}
/** Has everybody come to rest again? */
const idle = (p: Person): boolean => !p.alive || ((p as any).busy === 'stand' && !(p as any).over) || !!(p as any).seated;

/** What a line has set up is cleared away before the next take. */
/** A single line of code has the middle of its spot to itself: what a written scene has made and left there is taken away; the next written scene makes it anew. */
const makesRoom = (t: Take): void => {
  if (t.scene.ready !== tidy) return; const { at } = t.spot; for (const [k, o] of Object.entries(t.keep) as [string, THREE.Object3D][]) { const i = t.things.indexOf(o); if (i < 0 || o.parent !== t.g.scene || o.position.y > at.y + 1.2 || Math.hypot(o.position.x - at.x, o.position.z - at.z) > 1.5) continue; t.g.world.remove(o); t.things.splice(i, 1); delete t.keep[k]; }
};
const tidy = (t: Take): void => { for (const p of t.all as any[]) if (p?.hat && !/^(put_on|take_off|tip_hat)/.test(t.scene.moves)) { p.hat.removeFromParent(); p.hat = null; } /* a head or a hat from the scene before */ const crowd = t.keep.passers as THREE.Object3D | undefined; if (crowd?.parent && MOVES[t.scene.moves]?.set !== 'crowd') { t.g.world.remove(crowd); t.things.splice(t.things.indexOf(crowd), 1); delete t.keep.passers; } for (const o of t.things.filter((x) => x.userData.ofLine)) { t.g.world.remove(o); t.things.splice(t.things.indexOf(o), 1); } const d = t.with.door; if (d?.frame && 'locked' in d) { d.locked = false; if (d.angle > 1) d.close(0.4); } /* the scene before may have locked it */ };
/** How far ahead a line of code takes whoever does it: to the farthest place it names, or as far as the recording goes; less than nothing: back. */
const travels = (name: string, line: string): number => {
  const code = line.replace(/\b(?:facing|lookAt|pointAt|aimAt|reach)(?:: |\()\[[^\]]*\]/g, ''), back = code !== line && /goTo\(\[[^,\]]*, (-[\d.]+)\], \{ *\}?/.exec(code) /* he goes backwards, and says which way he looks */; if (back) return +back[1]!;
  return MOVES[name]?.duet && !/\bto: \[/.test(code) ? 0 : Math.max(FAR[name]?.[1] ?? 0, ...[...code.matchAll(/(?:\[|position\.set\()\s*-?[\d.]+\s*,\s*(-?[\d.]+)\s*(?:,\s*(-?[\d.]+)\s*)?[\])]/g)].map((q) => Math.abs(+(q[2] ?? q[1])!))) - (FAR[name]?.[0] ?? 0);
};
/** A movement of the catalogue as a scene: its own line of code, run here. */
export function lineScene(name: string): Scene {
  const m: Move = MOVES[name]!, code = m.code ?? (/partner/.test(m.needs ?? '') ? `june.act('${name}', { with: joe })` : `joe.act('${name}')`), roles = ROLES.filter((r) => new RegExp(`\\b${r}\\b`).test(code)), order = roles.length ? roles : ['joe'];
  return { title: words(name), moves: name, people: order.length, code, most: 26, ...(m.water === 'out' ? { marks: [[0, 0.4]] as const } : {}) /* out of the water gets who is in it */, ready: tidy, far: travels(name, code), *play(t) {
    const g = t.g, began = g.time, who = t.players; yield* LINES[name]!(stageOf(t, order)); // a line that does not wait for its end, or goes round for ever: until they stand still again, but not for ever
    const rounds = who.some((p) => p.doing); /* he has been told to do it for good, and stands still in between */ yield () => g.time - began > 1.2 && ((!rounds && who.every(idle)) || g.time - began > (rounds ? 24 : m.stance || m.stays || m.loops || m.gait ? 9 : 16)); yield 0.5;
  } };
}
/** 'walk_against_wind' is 'Walk against wind'. */
export const words = (name: string): string => { const s = name.replaceAll('_', ' '); return s[0]!.toUpperCase() + s.slice(1); };

type State = 'marks' | 'action' | 'back';
/** A spot with its people, while the visitor is near enough to see them. */
export class Live {
  readonly take: Take; state: State = 'marks'; /** Seconds in this state; of this take seen by the visitor; and how long it went on. */ since = 0; seen = 0; long = 0; asked = false; token = 0; at = 0; /** When its people came. */ born = 0; /** What they are doing, step by step. */ own: Generator<any, void, any> | null = null; /** The lamps about, as they burned before the take. */ lit: readonly (readonly [lamp: any, on: boolean, flicker: number, level: number])[] = [];
  constructor(take: Take) { this.take = take; }
}

/** What is done at the wheel of a car, and so best seen through the window beside it. */
const AT_WHEEL = /^(drum_on_wheel|road_rage|sing_in_car|hotwire)$/;
/** In this step of its scene the title meets its creatures: the first of them comes on two seconds later. */
const DOUBLES = 480;
/** Beside the car, by the driver's window, where there is room to stand. */
function atWheel(g: Game, s: Spot, parked?: { at: THREE.Vector3; facing: number }): { view: THREE.Vector3; look: THREE.Vector3 } | null {
  const own = s.with.car as { position: THREE.Vector3; heading: number } | undefined; if (own?.heading === undefined) return null; const car = parked ? { position: parked.at, heading: parked.facing } : own; /* the scene before may have driven it away: it stands there again as this one begins */ const h = (car.heading * Math.PI) / 180, on = (ahead: number, left: number, up: number): THREE.Vector3 => new THREE.Vector3(car.position.x + Math.sin(h) * ahead - Math.cos(h) * left, s.at.y + up, car.position.z - Math.cos(h) * ahead - Math.sin(h) * left);
  for (const left of [1, -1]) for (const ahead of [0.95, 0.5, 1.4]) { const view = on(ahead, left * 1.85, 0), e = g.world.ground(view.x, view.z, s.at.y + 0.6); if (!e.none && Math.abs(e.y - s.at.y) < 0.3 && ((g.world as any).roomy?.(view.setY(e.y)) ?? true)) return { view, look: on(0.1, 0.35, 1.12) }; } return null;
}
/** The ape was made for lamplight and is nearly black in the shade of a building: here his pelt is dyed a lighter brown. */
const PELT = new THREE.Vector4(3.4, 2.5, 1.75, 0.8), pelt = (p: Person, id: string): void => { if (id === 'creature_ape') (p as any).object.traverse((o: THREE.Object3D) => { o.userData.hair = PELT; }); };
/**
 * Runs the lot: puts people onto their marks where nobody sees it, lets the spots near the visitor play, take after take and scene after scene, sends everybody back to one, and does what he asks for: once more, slower, the next one, somebody else, another mood.
 * No more than a dozen real people are there at a time; spots he cannot see are empty.
 */
export class Director {
  readonly g: Game; readonly lot: Lot; readonly programmes: Record<string, Programme>; readonly live = new Map<string, Live>(); /** What the visitor stands before. */ current: Live | null = null; only: string | null; private lookIn = 0; private readonly casts = new Map<string, string[]>(); private readonly moods = new Map<string, Mood>(); private readonly wish = new Map<string, number>();
  /** Movements the visitor has on tape: seen from beginning to end. */ readonly filmed = new Set<string>(); on: ((what: 'action' | 'cut' | 'taken' | 'missed', l: Live, moves: readonly string[]) => void) | null = null; most = 12; /** A film crew's tempo: seconds of rest between two takes. */ rest = 3.2;
  constructor(g: Game, lot: Lot, programmes: Record<string, Programme>, only: string | null = null) {
    this.g = g; this.lot = lot; this.programmes = programmes; this.only = only; for (const s of Object.values(lot.spots)) { for (const car of [s.with.car, s.with.police] as any[]) if (car?.place) this.parked.set(car, { at: car.position.clone(), facing: car.heading }); for (const o of Object.values(s.with) as THREE.Object3D[]) if (o?.isObject3D && !this.belongs.has(o)) this.belongs.set(o, { in: o.parent, at: o.position.clone(), turned: o.quaternion.clone(), seen: o.visible }); } const all = Object.keys(programmes).map((k) => lot.spots[k]!).filter(Boolean), keep = (a: string, b: string): void => { for (const [x, y] of [[a, b], [b, a]] as const) { let l = this.before.get(x); if (!l) this.before.set(x, (l = new Set())); l.add(y); } };
    for (const s of all) { const dx = s.at.x - s.view.x, dz = s.at.z - s.view.z, long = dx * dx + dz * dz || 1; for (const q of all) { if (q === s || Math.abs(q.at.y - s.at.y) > 1.6) continue; const u = ((q.at.x - s.view.x) * dx + (q.at.z - s.view.z) * dz) / long; if (u > 0.05 && u < 0.85 && Math.hypot(s.view.x + dx * u - q.at.x, s.view.z + dz * u - q.at.z) < 0.7 + u * 0.8) keep(s.key, q.key); } }
  }
  /** Where the things of the spots belong: the telephone on its table, the board on its nails. */
  private readonly belongs = new Map<THREE.Object3D, { in: THREE.Object3D | null; at: THREE.Vector3; turned: THREE.Quaternion; seen: boolean }>();
  /** Before every take they are there again: a scene that was broken off in the middle leaves the receiver where he dropped it, and the next one who was to phone went looking for it there. Doors and cars have ways of their own. */
  private puts(s: Spot): void {
    for (const [k, o] of Object.entries(s.with)) { const was = (o as THREE.Object3D)?.isObject3D && k !== 'door' ? this.belongs.get(o as THREE.Object3D) : null; if (!was) continue; const q = o as THREE.Object3D; if (q.parent === was.in && q.position.distanceToSquared(was.at) < 1e-6 && q.quaternion.angleTo(was.turned) < 0.002) continue; if (q.parent !== was.in) (was.in ?? this.g.scene).add(q); q.position.copy(was.at); q.quaternion.copy(was.turned); q.visible = was.seen; q.updateWorldMatrix(true, true); }
  }
  /** Nobody begins a take: they all clap just now. */ quiet = false;
  /** Tests want to know what went wrong in a scene; a visitor does not. */ strict = false;
  /** Is nothing to be played there for now? A car it needs may be away. */ closed: (key: string) => boolean = () => false;
  /** Spots whose people would stand in the picture of each other: never both at a time. */
  private readonly before = new Map<string, Set<string>>();
  /** Where one sees a scene best, and what one looks at there: for one line of code whoever does it, where he begins. */
  seat(key: string, scene: number): { view: THREE.Vector3; look: THREE.Vector3 } {
    const s = this.lot.spots[key]!, p = this.programmes[key], sc = p?.scenes[scene], m = sc && MOVES[sc.moves.split(' ')[0]!]; if (!p || !sc || !m) return s; if (AT_WHEEL.test(sc.moves.split(' ')[0]!)) return atWheel(this.g, s, this.parked.get(s.with.car as any)) ?? s; const t = new Take(this.g, this.lot, s, p, p.cast as any); if (sc.view) { const v = t.at(sc.view[0], sc.view[1]), e = this.g.world.ground(v.x, v.z, s.at.y + 0.7); return { view: e.none ? v : v.setY(e.y), look: sc.look ? t.at(sc.look[0], sc.look[1], sc.look[2] ?? 1) : s.look }; } if (sc.far === undefined) return s;
    const at = new THREE.Vector3(), many = Math.min(sc.people ?? 1, p.cast.length), way = wayOf(s), w = this.g.world as any; t.scene = sc; for (const i of t.order().slice(0, many)) at.addScaledVector(t.mark(i).at, 1 / many); let view = watches(this.g, s, sc);
    if (way && !/'bicycle/.test(sc.code ?? '')) { const on = (q: THREE.Vector3): number => q.clone().sub(way.from).dot(way.dir), by = on(at) + Math.min(5, Math.max(0, sc.far)) / 2 - on(s.look); if (Math.abs(by) >= 1.2) { const v = view.clone().addScaledVector(way.dir, by), e = w.ground(v.x, v.z, s.view.y + 0.6); if (!e.none && Math.abs(e.y - s.view.y) < 0.3 && (w.roomy?.(v) ?? true) && w.sees(v.clone().setY(v.y + 1.6), s.look.clone().addScaledVector(way.dir, by))) view = v.setY(e.y); } }
    const eye = view.clone().setY(view.y + 1.62), aim = aimed(eye, at.x, at.z, at.y + 1.77, at.y), h = Math.atan2(s.look.x - eye.x, -(s.look.z - eye.z)) * (180 / Math.PI), off = ((aim.heading - h + 540) % 360) - 180, turn = ((bound(s, m) ? (Math.abs(off) < 14 ? h : aim.heading - off * 0.38) : aim.heading) * Math.PI) / 180, far = Math.max(0.8, Math.hypot(at.x - eye.x, at.z - eye.z)); // himself, and what he does it to
    return { view, look: new THREE.Vector3(eye.x + Math.sin(turn) * far, eye.y + Math.tan((aim.pitch * Math.PI) / 180) * far, eye.z - Math.cos(turn) * far) };
  }
  /** What the visitor has asked for, and from where he sees it: until he walks away it is played again and again, and nobody of another spot comes to stand in his picture. */
  private asked: { key: string; view: THREE.Vector3; aim: number; far: number } | null = null; /** At which spot that is. */ get holds(): string | null { return this.asked?.key ?? null; }
  /** Would somebody there stand right beside his lens, or between it and what he has asked for? */
  private inWay(p: THREE.Vector3, near: number, wide: number): boolean { const a = this.asked; if (!a) return false; const x = p.x - a.view.x, z = p.z - a.view.z, d = Math.hypot(x, z), off = Math.abs((((Math.atan2(x, z) - a.aim) * 180) / Math.PI + 540) % 360 - 180); return Math.abs(p.y - a.view.y) < 2.4 && (d < near || (d < a.far && off < wide)); }
  /** The visitor asks to see this, and is taken there with a cut: whoever plays elsewhere and would stand in his picture has gone home meanwhile. Says from where he sees it. */
  show(key: string, scene: number): { view: THREE.Vector3; look: THREE.Vector3 } {
    const seat = this.seat(key, scene), { view } = seat, s = this.lot.spots[key]!; this.asked = { key, view: view.clone(), aim: Math.atan2(s.at.x - view.x, s.at.z - view.z), far: Math.hypot(s.at.x - view.x, s.at.z - view.z) + 1.5 };
    for (const [k, l] of [...this.live]) if (k !== key && (s.near.includes(k) || this.before.get(key)?.has(k) || this.inWay(l.take.spot.at, 4, 45) || l.take.all.some((p) => this.inWay(p.position, 1.4, 40)))) this.strike(k); this.next(this.live.get(key) ?? this.dress(key), scene); return seat;
  }
  /** At which spot, and as which of its scenes, a movement is to be seen: where a scene was written about it, and the less else happens in it the better; then by its own line of code; then where it only happens as well. */
  where(move: string): { readonly spot: string; readonly scene: number } | null { let w = this.found.get(move); if (w === undefined) this.found.set(move, (w = this.sought(move))); return w; }
  private readonly found = new Map<string, { readonly spot: string; readonly scene: number } | null>(); // the scenes stay as they are but for `narrows`, and the autopilot asks in every step
  /** Nothing but this scene is played there from now on; whoever asks where something is to be seen is told anew. */
  narrows(spot: string, scene: number): void { const p = this.programmes[spot]!; this.programmes[spot] = { ...p, scenes: [p.scenes[scene]!] }; this.found.clear(); }
  private sought(move: string): { spot: string; scene: number } | null {
    let best: { spot: string; scene: number } | null = null, least = 9; for (const [spot, p] of Object.entries(this.programmes)) for (const [scene, s] of p.scenes.entries()) { const l = s.moves.split(' '); if (!l.includes(move)) continue; const dark = this.lot.spots[spot]?.set === 'wood' && MOVES[move]?.set !== 'wild' ? 1 : 0, k = (l[0] !== move ? 2 : s.far !== undefined ? 0.5 : 0) + (l.length - 1) * 0.02 + dark - (s.far !== undefined && BEST[move] === spot ? 0.2 : 0); if (k < least) { least = k; best = { spot, scene }; } } return best; // by day rather than at midnight
  }

  step(dt: number): void {
    if (this.steps <= DOUBLES + 180) this.doubles(this.steps++); const g = this.g, me = g.player.position; if ((this.lookIn -= dt) <= 0) { this.lookIn = 0.3; this.choose(me); }
    let best: Live | null = null, most = 0.12; for (const l of this.live.values()) { const s = l.take.spot, d = Math.hypot(s.at.x - me.x, s.at.z - me.z), v = Math.abs(s.at.y - me.y) < 3.4 ? g.cam.inFrame(s.look) ?? g.cam.inFrame(l.take.a.position.clone().setY(s.at.y + 1.1)) : null, k = v ? (1.15 - Math.min(1, Math.hypot(v.x, v.y) * 0.8)) * Math.max(0, 1 - d / 14) + (l === this.current ? 0.08 : 0) : 0; if (k > most) { most = k; best = l; } this.run(l, dt, d, !!v || this.follows(l, d)); } this.current = best;
  }
  /** He has gone with somebody who plays in it, away from where it began: that is filming it as well. */
  private follows(l: Live, d: number): boolean { return l.state === 'action' && d < 18 && l.take.players.some((p) => p !== l.take.a && p.alive && !!this.g.cam.inFrame(p.position.clone().setY(p.position.y + 1.1))); }
  private steps = 0; private readonly hidden: Person[] = [];
  /**
   * Creatures are full models with fur, and the card builds four shaders for one. It did so when the show cut to the ape, and the whole lot stood still for a third of a second. So a double of each is there for three seconds, hidden, in
   * nobody's list and in nobody's way, and the card makes ready beside the game: in a run at its beginning, on the title shortly before the first of them comes on, for by then they are unpacked.
   */
  private doubles(step: number): void {
    const g = this.g as any, at = g.demo ? DOUBLES : 0; if (step === at + 180) for (const p of this.hidden.splice(0)) p.remove(); if (step !== at || g.round) return; const { items } = g.assets.source;
    for (const id of new Set(Object.entries(this.programmes).flatMap(([k, p]) => (!this.only || k === this.only ? p.cast : [])))) if (items[id] && !items[id].files.blobs) { const p = g.people.apart(id, `double of ${id}`, g.rng.fork(`double of ${id}`)) as Person; pelt(p, id); p.object.visible = false; this.hidden.push(p); }
  }
  /** Who is there, and who not: the nearest first, as long as there are people for it, and none that is in another's way. */
  private choose(me: THREE.Vector3): void {
    if (this.asked && Math.hypot(me.x - this.asked.view.x, me.z - this.asked.view.z) > 2) this.asked = null; // he goes on
    const far = (s: Spot): number => Math.hypot(s.at.x - me.x, s.at.z - me.z) + Math.abs(s.at.y - me.y) * 2, here = this.lot.near(me), want = new Set<string>(), list = Object.keys(this.programmes).filter((k) => this.lot.spots[k] && (!this.only || k === this.only)).map((k) => this.lot.spots[k]!).map((s) => ({ s, d: far(s) + (s.indoors && s.set !== here && this.lot.sets[s.set]?.inside ? 14 : 0) + (this.live.has(s.key) ? -3 : 0) })).sort((a, b) => a.d - b.d); let n = 0;
    for (const { s, d } of list) { if (d > (this.live.has(s.key) ? 32 : 25)) break; const many = this.programmes[s.key]!.cast.length; if (n + many > this.most || (!this.live.has(s.key) && this.closed(s.key)) || s.near.some((k) => want.has(k)) || (this.asked && s.key !== this.asked.key && this.inWay(s.at, 4, 45)) || [...(this.before.get(s.key) ?? [])].some((k) => want.has(k))) continue; want.add(s.key); n += many; }
    for (const [k, l] of this.live) if (!want.has(k) && (far(l.take.spot) > 36 || !l.take.all.some((p) => [0.1, 1, 1.7].some((up) => this.g.cam.maySee(p.position.clone().setY(p.position.y + up)))))) this.strike(k);
    for (const k of want) if (!this.live.has(k)) { const s = this.lot.spots[k]!, open = far(s) < 17 && this.g.time > 0.5 && !this.only && new Take(this.g, this.lot, s, this.programmes[k]!, this.programmes[k]!.cast as any).all.some((_, i, a) => { const t = new Take(this.g, this.lot, s, this.programmes[k]!, a as any); return this.g.cam.maySee(t.mark(i).at.setY(s.at.y + 1)); }); if (open || s.near.some((q) => this.live.has(q))) continue; this.dress(k); } // nobody appears out of nothing before his eyes
  }
  /** Brings the people of a spot onto their marks. */
  dress(key: string): Live {
    const s = this.lot.spots[key]!, p = this.programmes[key]!, ids = this.casts.get(key) ?? p.cast, all: Person[] = ids.map(() => null as any), t = new Take(this.g, this.lot, s, p, all), l = new Live(t); t.ids = ids; l.born = this.g.time; l.at = this.wish.get(key) ?? 0; t.scene = p.scenes[l.at % p.scenes.length]!; t.mood = this.moods.get(key) ?? 'calm';
    ids.forEach((id, i) => { const m = t.mark(i); all[i] = this.g.people.add(id as any, { at: m.at, facing: m.facing, voice: voiceOf(p.cast[i]!) } as any); pelt(all[i]!, id); }); /* whoever stands in for somebody has the voice of the part */ this.live.set(key, l); (this.puts(t.spot), makesRoom(t), t.scene.ready?.(t)); return l;
  }
  /** Sends them home. */
  strike(key: string): void { const l = this.live.get(key); if (!l) return; l.token++; this.wish.set(key, l.at); this.live.delete(key); for (const p of l.take.all) (p as any).ride?.(null, 'driver', { climbs: false }); this.undo(l); for (const p of l.take.all) p.remove(); for (const o of l.take.things) this.g.world.remove(o); if (this.current === l) this.current = null; }

  private run(l: Live, dt: number, d: number, seen: boolean): void {
    l.since += dt; const { spot, programme } = l.take, t = l.take;
    if (l.state === 'action') { l.long += dt; if (seen && d < 18) l.seen += dt; if (l.since > (t.scene.most ?? 40)) this.cut(l); return; }
    if (l.state === 'back') { const there = t.all.every((p, i) => !p.alive || (!(p as any).cycling && (p as any).busy !== 'walk') || (!(p as any).cycling && Math.hypot(p.position.x - t.mark(i).at.x, p.position.z - t.mark(i).at.z) < 0.5)); if (!there && l.since < 13) return; t.all.forEach((p, i) => { if (p.alive && !(p as any).seated) p.face(t.mark(i).facing); }); l.state = 'marks'; l.since = 0; (this.puts(t.spot), makesRoom(t), t.scene.ready?.(t)); return; }
    const near = d < (spot.indoors ? 10 : 14), pause = l.asked ? 0.2 : programme.goes ? 0.6 : t.n ? this.rest : 0.8; if (this.quiet || l.since < pause || this.g.time - l.born < 0.6 || (!near && !programme.goes && !this.only) || (!seen && !l.asked && !this.only && !programme.goes) || this.cars(l).some(([car]) => this.lent.has(car)) || (spot.with.aboard && this.closed(spot.key))) return; this.action(l);
  }
  /** And ... action. */
  action(l: Live): void {
    const { take: t } = l, { g } = this; t.n++; l.state = 'action'; l.since = l.seen = l.long = 0; l.asked = false; const token = ++l.token; for (const p of t.all) { p.mood = t.mood; p.lookAt(null); } this.on?.('action', l, []);
    this.winds(l, 1); const self = this, own = (l.own = t.scene.play(t)); if (t.scene.far === undefined) l.lit = this.lamps(l); g.run(function* () { let v: any; for (;;) { if (l.token !== token) return; let r: IteratorResult<any, void>; try { r = own.next(v); } catch (e) { if (self.strict) throw e; console.error(`${t.spot.key}: ${t.scene.title}:`, e); break; } if (r.done) break; v = yield r.value; } if (l.token === token) self.cut(l); }); // a scene that breaks is cut, and nobody else at the studio hears of it
  }
  /** Whoever is seen at the wheel has the window down: glass throws back the sky. */
  private winds(l: Live, down: 0 | 1): void { if (AT_WHEEL.test(l.take.scene.moves.split(' ')[0]!)) { const car = l.take.with.car as any, d = car?.doors?.length ? car.door('driver') : null; if (d?.pane) d.wind?.(down, 0.7); } }
  /** All lamps within reach of a spot. */
  private lamps(l: Live): Live['lit'] { const { at } = l.take.spot, p = new THREE.Vector3(), all: [any, boolean, number, number][] = []; this.g.scene.traverse((o: any) => { if (o.isLamp && o.getWorldPosition(p).distanceTo(at) < 9) all.push([o, o.on, o.flicker, o.level]); }); return all; }
  /** Broken off in the middle: the lights are as they were before, the car stands where it stood and is shut, and what the scene wanted to put in order at its end it does now. */
  private undo(l: Live): void {
    const { own } = l; l.own = null; this.winds(l, 0); if (l.state === 'action') { try { own?.return(undefined); } catch (e) { console.error(`${l.take.spot.key}: ${l.take.scene.title}:`, e); } for (const [o, on, flicker, level] of l.lit) { o.on = on; o.flicker = flicker; o.level = level; } } l.lit = [];
    for (const [car, at] of this.cars(l)) { if (this.lent.has(car)) continue; if (car.position.distanceTo(at.at) > 0.15 || Math.abs(car.heading - at.facing) > 2) { car.driver = null; car.reversing = false; car.controls = { steer: 0, throttle: 0, brake: 1 }; car.place(at.at, at.facing); car.parked = true; } if (l.state === 'action') for (const d of car.doors ?? []) if (d.isOpen) d.close(0.3); }
  }
  /** Cars the visitor has taken: until such a one stands at its place again nobody plays with it, and it stays where he drives it and leaves it (motorpool.ts). */ readonly lent = new Set<object>();
  /** Where the cars of the spots stand. */ private readonly parked = new Map<object, { at: THREE.Vector3; facing: number }>();
  /** The visitor asks for something that needs them: with the cut they are there again, unless he sits in one. */
  private fetches(l: Live): void { for (const [car] of this.cars(l)) if ((this.g.player as any).vehicle !== car) this.lent.delete(car); }
  private cars(l: Live): [any, { at: THREE.Vector3; facing: number }][] { return Object.values(l.take.with).flatMap((o) => { const at = this.parked.get(o as object); return at ? [[o, at] as [any, typeof at]] : []; }); }
  /** Is this what the visitor has asked for? Then he sees it once more, and not what comes next. */
  private stays(l: Live): boolean { return this.asked?.key === l.take.spot.key; }
  /** It is in the can: back to one, and the next scene. */
  cut(l: Live): void {
    if (l.state !== 'action') return; const t = l.take, was = t.scene; l.token++; this.winds(l, 0); if (l.long > 0.8 && l.seen / l.long > 0.6) { const all = was.moves.split(' '); this.on?.('taken', l, all); for (const m of all) this.filmed.add(m); } else if (l.seen > 1.5) this.on?.('missed', l, was.moves.split(' ')); this.on?.('cut', l, []); // on the visitor's tape, if he has held the camera on it for most of the time
    const again = this.stays(l); if (!again) l.at = (l.at + 1) % t.programme.scenes.length; this.home(l, !again && was.stays, again);
  }
  /** The take is over for him, and with it everything it asked of him: what he was told to do for good, whom he was afraid of, led away, followed or asked, the cuffs, a hand held out, his way to walk and what he has in his hands; and what he let fall is cleared away. */
  private over(p: Person): void {
    const q = p as unknown as { mind: object | null; peace(): void; habitEnds(): void; loose: Map<THREE.Object3D, { remove(): void }>; crouch: boolean; ready: number; cuffed: boolean; wounded: boolean }, people = this.g.people as unknown as { squads: { members: readonly Person[]; release(p: Person): void }[]; police: { escorts: { by: Person; who: Person; stop(): void }[]; arrests: { by?: Person; who: Person; remove?(): void; stop?(): void }[] } };
    for (const s of [...people.squads]) if (s.members.includes(p)) s.release(p); for (const e of people.police.escorts) if (e.by === p || e.who === p) e.stop(); for (const a of people.police.arrests) if (a.by === p || a.who === p) (a.remove ?? a.stop)?.call(a); if (q.mind) q.peace(); q.habitEnds(); if (q.cuffed) q.cuffed = false; if (q.wounded) p.help(null);
    for (const hand of ['right', 'left'] as const) { p.reach(null, hand); p.hold(null, hand); } p.aimAt(null); p.gait(null); q.crouch = false; q.ready = 0; for (const [o, body] of q.loose) if (o.parent === this.g.scene) { body.remove(); this.g.world.remove(o); } q.loose.clear();
  }
  /** Everybody lets go of what he has and walks back to his mark. */
  private home(l: Live, stays = false, again = false): void {
    const t = l.take; t.scene = t.programme.scenes[l.at]!; if (!again) t.n = 0; l.state = stays ? 'marks' : 'back'; l.since = 0; if (stays) return; if (t.all.some((p) => !p.alive)) return this.anew(l);
    t.all.forEach((p, i) => { if (!p.alive) return; const m = t.mark(i); this.over(p); if ((p as any).riding) return void p.ride(null as any); if ((p as any).cycling) { const off = p.ride(null as any); return void this.g.run(function* () { yield off; if (p.alive) p.goTo(m.at, { near: 0.25 }); }); } if (Math.hypot(p.position.x - m.at.x, p.position.z - m.at.z) > 0.45 || (p as any).seated || (p as any).busy !== 'stand') p.goTo(m.at, { near: 0.25 }); });
  }
  /** Stops what is going on, for something the visitor has asked for: with a cut, as in a film. */
  private jump(l: Live): void { this.fetches(l); if (l.take.all.some((p) => !p.alive)) return this.anew(l, true); l.token++; const t = l.take; t.all.forEach((p) => (p as any).ride?.(null, 'driver', { climbs: false })); this.undo(l); t.scene = t.programme.scenes[l.at]!; t.all.forEach((p, i) => { const m = t.mark(i), q = p as unknown as { rising: number }; this.over(p); p.stop(); if (q.rising > 0) { q.rising = 0; p.stop(); } /* this is a cut: whoever lay or sat stands there */ (p as any).body.startsAfresh(); p.position.copy(m.at); p.heading = m.facing; }); (this.puts(t.spot), makesRoom(t), t.scene.ready?.(t)); l.state = 'marks'; l.since = 0; l.asked = true; }
  /** Somebody died in it: as films do it, he stands there again for the next one. */
  private anew(l: Live, asked = false): void { const key = l.take.spot.key, at = l.at, was = this.current === l; this.strike(key); this.wish.set(key, at); const q = this.dress(key); q.asked = asked; if (was) this.current = q; }
  /** Once more, from the start, at once. */
  again(l = this.current): void { if (!l) return; if (l.state !== 'action') l.at = (l.at + l.take.programme.scenes.length - (l.take.n ? 0 : 1)) % l.take.programme.scenes.length; this.jump(l); }
  /** The next scene of this spot, or a certain one. */
  next(l = this.current, at?: number): void { if (!l) return; const n = l.take.programme.scenes.length; l.at = at ?? (l.at + (l.state === 'action' || (this.stays(l) && l.take.n > 0) ? 1 : 0)) % n; l.take.n = 0; this.jump(l); }
  /** Somebody else plays it. */
  recast(l = this.current): void {
    if (!l) return; this.fetches(l); const key = l.take.spot.key, used = new Set<string>([...this.live.values()].flatMap((x) => x.take.all.map((p) => (p as any).id as string))), ids = l.take.all.map((p) => { const id = (p as any).id as string, part = partOf(id); if (!part) return id; const pool = POOL[part].filter((q) => !used.has(q)), pick = pool.length ? pool[Math.floor((this.g.rng as any).next() * pool.length)]! : id; used.add(pick); return pick; });
    this.casts.set(key, ids); this.wish.set(key, l.state === 'action' || this.stays(l) ? l.at : (l.at + l.take.programme.scenes.length - 1) % l.take.programme.scenes.length); const at = this.wish.get(key)!; this.strike(key); this.wish.set(key, at); const q = this.dress(key); q.asked = true; this.current = q;
  }
  /** In another mood. */
  feel(l = this.current): Mood | null { if (!l) return null; const m = MOODS[(MOODS.indexOf(l.take.mood) + 1) % MOODS.length]!; this.moods.set(l.take.spot.key, m); l.take.mood = m; for (const p of l.take.all) p.mood = m; this.again(l); return m; }
}
