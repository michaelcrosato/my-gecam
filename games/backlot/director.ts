import { type Done, type Game, type Mood, type Person, Random, THREE } from 'gecam';
import { voiceOf } from './voices.ts';
import { type Move, MOVES } from 'gecam/people/moves/index.ts';
import { LINES } from './lines.ts';
import type { Lot, Spot } from './lot.ts';
import { ROLES, stageOf, wayOf } from './stage.ts';

/** Who may be cast for a part when the visitor wants to see somebody else: everyday people by sex; uniforms stay with their own. */
const POOL = {
  m: ['man_denim_jacket', 'man_checked_shirt', 'man_grey_jacket', 'man_heavy_coat', 'man_hoodie', 'man_balding', 'man_beige_sweater', 'man_track_jacket', 'man_blue_shirt', 'man_diamond_sweater', 'man_sports_jacket', 'man_dark_shirt', 'man_afro', 'man_red_top', 'grandfather', 'man_waistcoat', 'man_down_jacket', 'man_feed_cap', 'lumberjack', 'mechanic'],
  f: ['woman_brown_jacket', 'woman_cardigan', 'woman_long_hair', 'woman_pink_blouse', 'woman_leather_jacket', 'woman_blue_blouse', 'woman_long_cardigan', 'woman_short_blond', 'woman_navy_suit', 'woman_skirt_suit', 'woman_red_blazer', 'woman_party_curls', 'woman_party_blond', 'woman_wool_coat', 'woman_parka', 'nurse'],
  cop: ['police_patrol', 'police_vest', 'police_blue_shirt', 'police_detective', 'guard_woman', 'guard_old'], soldier: ['soldier_woodland', 'soldier_desert', 'soldier_olive', 'soldier_cap_woodland'],
} as const;
type Part = keyof typeof POOL;
const partOf = (id: string): Part | null => (/^creature/.test(id) ? null : /^(police|guard)/.test(id) ? 'cop' : /^(soldier|fighter)/.test(id) ? 'soldier' : /^(woman|nurse)/.test(id) ? 'f' : 'm');
export const MOODS: readonly Mood[] = ['calm', 'happy', 'angry', 'sad', 'tired', 'scared', 'drunk'];

/** A place before 'Action': metres to the left and ahead of the middle of the spot, as somebody sees it who looks the way the spot looks, and degrees he is turned to the right of that. */
export type Mark = readonly [left: number, ahead: number, turn?: number];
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
  /** They stay as they are at the end, for the next scene goes on from there. */ readonly stays?: boolean;
}
/** What a spot shows: who plays there, and the scenes in the order they come, round and round. */
export interface Programme { readonly cast: readonly string[]; readonly scenes: readonly Scene[]; readonly marks?: readonly Mark[]; /** Goes on whether somebody watches or not: a crowd, dancers. */ readonly goes?: boolean }

/** One spot with its people: who plays, where, and what the visitor wants to see of it. */
export class Take {
  readonly g: Game; readonly lot: Lot; readonly spot: Spot; readonly programme: Programme; readonly all: Person[]; readonly rng: Random; scene: Scene; n = 0; mood: Mood = 'calm'; readonly keep: Record<string, any> = {}; readonly things: THREE.Object3D[] = [];
  constructor(g: Game, lot: Lot, spot: Spot, programme: Programme, all: Person[]) { this.g = g; this.lot = lot; this.spot = spot; this.programme = programme; this.all = all; this.scene = programme.scenes[0]!; this.rng = (g.rng as any).fork(`take ${spot.key}`); }
  get a(): Person { return this.all[0]!; } get b(): Person { return this.all[1]!; } get c(): Person { return this.all[2]!; } get d(): Person { return this.all[3]!; }
  /** What belongs to the spot: seat, table, door, car, wall ... */ get with(): Record<string, any> { return this.spot.with; }
  /** A place by its distance from the middle of the spot: to the left, ahead, up. */
  at(left: number, ahead: number, up = 0): THREE.Vector3 { const h = (this.spot.facing * Math.PI) / 180, s = Math.sin(h), c = Math.cos(h); return new THREE.Vector3(this.spot.at.x + s * ahead - c * left, this.spot.at.y + up, this.spot.at.z - c * ahead - s * left); }
  /** A heading, so many degrees to the right of the way the spot looks. */ turn(deg: number): number { return this.spot.facing + deg; }
  /** Where the i-th of them stands before a take, and which way he looks. */
  mark(i: number): { at: THREE.Vector3; facing: number } {
    if (i >= (this.scene.people ?? this.all.length)) return this.aside(i);
    const m = this.scene.marks?.[i] ?? this.programme.marks?.[i]; if (m) return { at: this.at(m[0], m[1]), facing: this.turn(m[2] ?? 0) }; const way = wayOf(this.spot), k = i - (Math.min(this.scene.people ?? this.all.length, 3) - 1) / 2;
    if (way) return { at: way.from.clone().addScaledVector(new THREE.Vector3(-way.dir.z, 0, way.dir.x), k * 0.9), facing: (Math.atan2(way.dir.x, -way.dir.z) * 180) / Math.PI }; return { at: this.at(-k * 1.15, i % 2 ? -0.25 : 0), facing: this.turn(k * 14) };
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
const tidy = (t: Take): void => { for (const o of t.things.filter((x) => x.userData.ofLine)) { t.g.world.remove(o); t.things.splice(t.things.indexOf(o), 1); } const d = t.with.door; if (d?.frame && 'locked' in d) { d.locked = false; if (d.angle > 1) d.close(0.4); } /* the scene before may have locked it */ };
/** A movement of the catalogue as a scene: its own line of code, run here. */
export function lineScene(name: string): Scene {
  const m: Move = MOVES[name]!, code = m.code ?? (/partner/.test(m.needs ?? '') ? `june.act('${name}', { with: joe })` : `joe.act('${name}')`), roles = ROLES.filter((r) => new RegExp(`\\b${r}\\b`).test(code)), order = roles.length ? roles : ['joe'];
  return { title: words(name), moves: name, people: order.length, code, most: 26, ready: tidy, *play(t) {
    const g = t.g, began = g.time, who = t.all.slice(0, order.length); yield* LINES[name]!(stageOf(t, order)); // a line that does not wait for its end, or goes round for ever: until they stand still again, but not for ever
    const rounds = who.some((p) => p.doing); /* he has been told to do it for good, and stands still in between */ yield () => g.time - began > 1.2 && ((!rounds && who.every(idle)) || g.time - began > (rounds ? 24 : m.stance || m.stays || m.loops || m.gait ? 9 : 16)); yield 0.5;
  } };
}
/** 'walk_against_wind' is 'Walk against wind'. */
export const words = (name: string): string => { const s = name.replaceAll('_', ' '); return s[0]!.toUpperCase() + s.slice(1); };

type State = 'marks' | 'action' | 'back';
/** A spot with its people, while the visitor is near enough to see them. */
export class Live {
  readonly take: Take; state: State = 'marks'; /** Seconds in this state; of this take seen by the visitor; and how long it went on. */ since = 0; seen = 0; long = 0; asked = false; token = 0; at = 0; /** When its people came. */ born = 0;
  constructor(take: Take) { this.take = take; }
}

/** The ape was made for lamplight and is nearly black in the shade of a building: here his pelt is dyed a lighter brown. */
const PELT = new THREE.Vector4(3.4, 2.5, 1.75, 0.8);
/**
 * Runs the lot: puts people onto their marks where nobody sees it, lets the spots near the visitor play, take after take and scene after scene, sends everybody back to one, and does what he asks for: once more, slower, the next one, somebody else, another mood.
 * No more than a dozen real people are there at a time; spots he cannot see are empty.
 */
export class Director {
  readonly g: Game; readonly lot: Lot; readonly programmes: Record<string, Programme>; readonly live = new Map<string, Live>(); /** What the visitor stands before. */ current: Live | null = null; only: string | null; private lookIn = 0; private readonly casts = new Map<string, string[]>(); private readonly moods = new Map<string, Mood>(); private readonly wish = new Map<string, number>();
  /** Movements the visitor has on tape: seen from beginning to end. */ readonly filmed = new Set<string>(); on: ((what: 'action' | 'cut' | 'taken', l: Live, moves: readonly string[]) => void) | null = null; most = 12; /** A film crew's tempo: seconds of rest between two takes. */ rest = 3.2;
  constructor(g: Game, lot: Lot, programmes: Record<string, Programme>, only: string | null = null) {
    this.g = g; this.lot = lot; this.programmes = programmes; this.only = only; const all = Object.keys(programmes).map((k) => lot.spots[k]!).filter(Boolean), keep = (a: string, b: string): void => { for (const [x, y] of [[a, b], [b, a]] as const) { let l = this.before.get(x); if (!l) this.before.set(x, (l = new Set())); l.add(y); } };
    for (const s of all) { const dx = s.at.x - s.view.x, dz = s.at.z - s.view.z, long = dx * dx + dz * dz || 1; for (const q of all) { if (q === s || Math.abs(q.at.y - s.at.y) > 1.6) continue; const u = ((q.at.x - s.view.x) * dx + (q.at.z - s.view.z) * dz) / long; if (u > 0.05 && u < 0.85 && Math.hypot(s.view.x + dx * u - q.at.x, s.view.z + dz * u - q.at.z) < 0.7 + u * 0.8) keep(s.key, q.key); } }
  }
  /** Tests want to know what went wrong in a scene; a visitor does not. */ strict = false;
  /** Is nothing to be played there for now? A car it needs may be away. */ closed: (key: string) => boolean = () => false;
  /** Spots whose people would stand in the picture of each other: never both at a time. */
  private readonly before = new Map<string, Set<string>>();
  /** At which spot, and as which of its scenes, a movement is to be seen: where it is what the scene is about before where it only happens as well. */
  where(move: string): { spot: string; scene: number } | null {
    let best: { spot: string; scene: number } | null = null, least = 9; for (const [spot, p] of Object.entries(this.programmes)) for (const [scene, s] of p.scenes.entries()) { const l = s.moves.split(' '), dark = this.lot.spots[spot]?.set === 'wood' && !/^(wild|fear)$/.test(MOVES[move]?.set ?? '') ? 1 : 0, k = (l[0] === move ? 0 : l.includes(move) ? 2 : 9) + dark; if (k < least) { least = k; best = { spot, scene }; } } return best; // by day rather than at midnight
  }

  step(dt: number): void {
    const g = this.g, me = g.player.position; if ((this.lookIn -= dt) <= 0) { this.lookIn = 0.3; this.choose(me); }
    let best: Live | null = null, most = 0.12; for (const l of this.live.values()) { const s = l.take.spot, d = Math.hypot(s.at.x - me.x, s.at.z - me.z), v = Math.abs(s.at.y - me.y) < 3.4 ? g.cam.inFrame(s.look) ?? g.cam.inFrame(l.take.a.position.clone().setY(s.at.y + 1.1)) : null, k = v ? (1.15 - Math.min(1, Math.hypot(v.x, v.y) * 0.8)) * Math.max(0, 1 - d / 14) + (l === this.current ? 0.08 : 0) : 0; if (k > most) { most = k; best = l; } this.run(l, dt, d, !!v); } this.current = best;
  }
  /** Who is there, and who not: the nearest first, as long as there are people for it, and none that is in another's way. */
  private choose(me: THREE.Vector3): void {
    const far = (s: Spot): number => Math.hypot(s.at.x - me.x, s.at.z - me.z) + Math.abs(s.at.y - me.y) * 2, here = this.lot.near(me), want = new Set<string>(), list = Object.keys(this.programmes).filter((k) => this.lot.spots[k] && (!this.only || k === this.only)).map((k) => this.lot.spots[k]!).map((s) => ({ s, d: far(s) + (s.indoors && s.set !== here && this.lot.sets[s.set]?.inside ? 14 : 0) + (this.live.has(s.key) ? -3 : 0) })).sort((a, b) => a.d - b.d); let n = 0;
    for (const { s, d } of list) { if (d > (this.live.has(s.key) ? 32 : 25)) break; const many = this.programmes[s.key]!.cast.length; if (n + many > this.most || (!this.live.has(s.key) && this.closed(s.key)) || s.near.some((k) => want.has(k)) || [...(this.before.get(s.key) ?? [])].some((k) => want.has(k))) continue; want.add(s.key); n += many; }
    for (const [k, l] of this.live) if (!want.has(k) && (far(l.take.spot) > 36 || !l.take.all.some((p) => [0.1, 1, 1.7].some((up) => this.g.cam.maySee(p.position.clone().setY(p.position.y + up)))))) this.strike(k);
    for (const k of want) if (!this.live.has(k)) { const s = this.lot.spots[k]!, open = far(s) < 17 && this.g.time > 0.5 && !this.only && new Take(this.g, this.lot, s, this.programmes[k]!, this.programmes[k]!.cast as any).all.some((_, i, a) => { const t = new Take(this.g, this.lot, s, this.programmes[k]!, a as any); return this.g.cam.maySee(t.mark(i).at.setY(s.at.y + 1)); }); if (open || s.near.some((q) => this.live.has(q))) continue; this.dress(k); } // nobody appears out of nothing before his eyes
  }
  /** Brings the people of a spot onto their marks. */
  dress(key: string): Live {
    const s = this.lot.spots[key]!, p = this.programmes[key]!, ids = this.casts.get(key) ?? p.cast, all: Person[] = ids.map(() => null as any), t = new Take(this.g, this.lot, s, p, all), l = new Live(t); l.born = this.g.time; l.at = this.wish.get(key) ?? 0; t.scene = p.scenes[l.at % p.scenes.length]!; t.mood = this.moods.get(key) ?? 'calm';
    ids.forEach((id, i) => { const m = t.mark(i); all[i] = this.g.people.add(id as any, { at: m.at, facing: m.facing, voice: voiceOf(p.cast[i]!) } as any); if (id === 'creature_ape') (all[i] as any).object.traverse((o: THREE.Object3D) => { o.userData.hair = PELT; }); }); /* whoever stands in for somebody has the voice of the part */ this.live.set(key, l); (makesRoom(t), t.scene.ready?.(t)); return l;
  }
  /** Sends them home. */
  strike(key: string): void { const l = this.live.get(key); if (!l) return; l.token++; this.wish.set(key, l.at); this.live.delete(key); for (const p of l.take.all) { (p as any).ride?.(null, 'driver', { climbs: false }); p.remove(); } for (const o of l.take.things) this.g.world.remove(o); if (this.current === l) this.current = null; }

  private run(l: Live, dt: number, d: number, seen: boolean): void {
    l.since += dt; const { spot, programme } = l.take, t = l.take;
    if (l.state === 'action') { l.long += dt; if (seen && d < 18) l.seen += dt; if (l.since > (t.scene.most ?? 40)) this.cut(l); return; }
    if (l.state === 'back') { const there = t.all.every((p, i) => !p.alive || (!(p as any).cycling && (p as any).busy !== 'walk') || (!(p as any).cycling && Math.hypot(p.position.x - t.mark(i).at.x, p.position.z - t.mark(i).at.z) < 0.5)); if (!there && l.since < 13) return; t.all.forEach((p, i) => { if (p.alive && !(p as any).seated) p.face(t.mark(i).facing); }); l.state = 'marks'; l.since = 0; (makesRoom(t), t.scene.ready?.(t)); return; }
    const near = d < (spot.indoors ? 10 : 14), pause = l.asked ? 0.2 : programme.goes ? 0.6 : t.n ? this.rest : 0.8; if (l.since < pause || this.g.time - l.born < 0.6 || (!near && !programme.goes && !this.only) || (!seen && !l.asked && !this.only && !programme.goes)) return; this.action(l);
  }
  /** And ... action. */
  action(l: Live): void {
    const { take: t } = l, { g } = this; t.n++; l.state = 'action'; l.since = l.seen = l.long = 0; l.asked = false; const token = ++l.token; for (const p of t.all) { p.mood = t.mood; p.lookAt(null); } this.on?.('action', l, []);
    const self = this, own = t.scene.play(t); g.run(function* () { let v: any; for (;;) { if (l.token !== token) return; let r: IteratorResult<any, void>; try { r = own.next(v); } catch (e) { if (self.strict) throw e; console.error(`${t.spot.key}: ${t.scene.title}:`, e); break; } if (r.done) break; v = yield r.value; } if (l.token === token) self.cut(l); }); // a scene that breaks is cut, and nobody else at the studio hears of it
  }
  /** It is in the can: back to one, and the next scene. */
  cut(l: Live): void {
    if (l.state !== 'action') return; const t = l.take, was = t.scene; l.token++; if (l.long > 0.8 && l.seen / l.long > 0.6) { const all = was.moves.split(' '); this.on?.('taken', l, all); for (const m of all) this.filmed.add(m); } this.on?.('cut', l, []); // on the visitor's tape, if he has held the camera on it for most of the time
    l.at = (l.at + 1) % t.programme.scenes.length; this.home(l, was.stays); 
  }
  /** The take is over for him: what he was told to do for good, or whom he was afraid of; and what he let fall is cleared away. */
  private over(p: Person): void { if (p.doing) p.doing = null; const q = p as unknown as { mind: object | null; peace(): void; loose: Map<THREE.Object3D, { remove(): void }> }; if (q.mind) q.peace(); for (const [o, body] of q.loose) if (o.parent === this.g.scene) { body.remove(); this.g.world.remove(o); } q.loose.clear(); }
  /** Everybody lets go of what he has and walks back to his mark. */
  private home(l: Live, stays = false): void {
    const t = l.take; t.scene = t.programme.scenes[l.at]!; t.n = 0; l.state = stays ? 'marks' : 'back'; l.since = 0; if (stays) return;
    t.all.forEach((p, i) => { if (!p.alive) return; const m = t.mark(i); this.over(p); p.gait(null); (p as any).crouch = false; (p as any).ready = 0; p.hold(null, 'right'); p.hold(null, 'left'); if ((p as any).riding) return void p.ride(null as any); if ((p as any).cycling) { const off = p.ride(null as any); return void this.g.run(function* () { yield off; if (p.alive) p.goTo(m.at, { near: 0.25 }); }); } if (Math.hypot(p.position.x - m.at.x, p.position.z - m.at.z) > 0.45 || (p as any).seated || (p as any).busy !== 'stand') p.goTo(m.at, { near: 0.25 }); });
  }
  /** Stops what is going on, for something the visitor has asked for: with a cut, as in a film. */
  private jump(l: Live): void { l.token++; const t = l.take; t.scene = t.programme.scenes[l.at]!; t.all.forEach((p, i) => { const m = t.mark(i); (p as any).ride?.(null, 'driver', { climbs: false }); this.over(p); p.stop(); p.gait(null); p.hold(null, 'right'); p.hold(null, 'left'); (p as any).body.cut?.(); p.position.copy(m.at); p.heading = m.facing; }); (makesRoom(t), t.scene.ready?.(t)); l.state = 'marks'; l.since = 0; l.asked = true; }
  /** Once more, from the start, at once. */
  again(l = this.current): void { if (!l) return; if (l.state !== 'action') l.at = (l.at + l.take.programme.scenes.length - (l.take.n ? 0 : 1)) % l.take.programme.scenes.length; this.jump(l); }
  /** The next scene of this spot, or a certain one. */
  next(l = this.current, at?: number): void { if (!l) return; const n = l.take.programme.scenes.length; l.at = at ?? (l.at + (l.state === 'action' ? 1 : 0)) % n; l.take.n = 0; this.jump(l); }
  /** Somebody else plays it. */
  recast(l = this.current): void {
    if (!l) return; const key = l.take.spot.key, used = new Set<string>([...this.live.values()].flatMap((x) => x.take.all.map((p) => (p as any).id as string))), ids = l.take.all.map((p) => { const id = (p as any).id as string, part = partOf(id); if (!part) return id; const pool = POOL[part].filter((q) => !used.has(q)), pick = pool.length ? pool[Math.floor((this.g.rng as any).next() * pool.length)]! : id; used.add(pick); return pick; });
    this.casts.set(key, ids); this.wish.set(key, l.state === 'action' ? l.at : (l.at + l.take.programme.scenes.length - 1) % l.take.programme.scenes.length); const at = this.wish.get(key)!; this.strike(key); this.wish.set(key, at); const q = this.dress(key); q.asked = true; this.current = q;
  }
  /** In another mood. */
  feel(l = this.current): Mood | null { if (!l) return null; const m = MOODS[(MOODS.indexOf(l.take.mood) + 1) % MOODS.length]!; this.moods.set(l.take.spot.key, m); l.take.mood = m; for (const p of l.take.all) p.mood = m; this.again(l); return m; }
}
