import { type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import type { World } from '../world/index.ts';
import type { Layer } from './body.ts';
import type { Clip } from './clips.ts';
import type { Person } from './person.ts';

/**
 * From a quay onto a boat and back, or from one boat to another. Between the two lie a gap with water in it and a rail: no way on foot leads there, and nobody swims who only has to step across. So whoever is to go there walks to where it is narrow
 * and most on his way, turns square to it and steps over, one leg after the other. The recording is that of `climb_over_rail`, from where both feet stand before it to where both stand behind it: its way is made as long as the real one, and each foot
 * finds the floor of its own side. What lies on a deck is told in the space of that boat, which goes on rocking meanwhile.
 */
export interface Deck {
  readonly gone: boolean; readonly object: Object3D; readonly position: Vector3; readonly speed: number; readonly side: { readonly from: number; readonly to: number };
  half(z: number, of?: 'wide' | 'tall'): number; standing(x: number, z: number, out: Vector3): boolean;
}
/** A place, as seen from what it is on if that moves. */
interface Spot { on: Object3D | null; at: Vector3 }
/** One way across: from where to where he stands, and the top of the rail he gets over. */
export interface Gangway { from: Spot; to: Spot; rail: Spot; way: Vector3[] }
/** What of the body a step needs: see `over` in body.ts. */
interface Hands { /** Begins the recording at that second, so fast. */ begin(from: number, speed: number): { done: boolean; layer: Layer } | null; /** Turns him by so many degrees. */ turn(by: number, dt: number): void }

const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), r = [0, 0, 0], DEG = 180 / Math.PI, clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x), half = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180, smooth = (x: number): number => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };
/** The recording: the seconds in which both feet stand before the rail, the first one is down behind it, the second one is over it, and both stand there; how high the rail was; how far before it and behind it he stood, metres. */
export const STEP = { from: 1.3, lands: 2.55, over: 3, until: 3.7, high: 0.68, before: 0.47, behind: 0.34 } as const;
/** So wide a gap one steps over, and so high a rail, if there is no better place even one that much higher; so much higher or lower may the other floor be. */
const WIDE = 0.7, HIGH = 0.95, AT_MOST = 1.25, DEEP = 0.85, /** Further apart than this the two places do not get while he is on his way: then the boat has left. */ FAR = 2.3;
const real = (s: Spot, out: Vector3): Vector3 => (s.on ? s.on.localToWorld(out.copy(s.at)) : out.copy(s.at));

/** Where he can step across on his way there, if he stands on one side of such a gap and is to go to the other. `way`: how far he gets on foot. */
export function gangway(g: Game, p: Person, goal: Vector3, way: readonly Vector3[]): Gangway | null {
  const decks = ((g as unknown as { made?: Map<string, { boats?: readonly Deck[] }> }).made?.get('vehicles')?.boats ?? []).filter((q) => !q.gone); if (!decks.length) return null;
  const W = g.world as World, under = (x: Vector3): Deck | null => { const f = W.below(a.copy(x).setY(x.y + 0.5), 1.6); return (f?.moves && decks.find((q) => q.object === f.owner)) || null; }, here = under(p.position), there = under(goal); if (here === there) return null;
  if ([here, there].some((q) => q && Math.abs(q.speed) > 0.6)) return null; const deck = (there ?? here)!, inward = deck === there, o = deck.object, gets = (w: readonly Vector3[], to: Vector3): boolean => { const e = w[w.length - 1]; return !!e && Math.hypot(e.x - to.x, e.z - to.z) < 1 && Math.abs(e.y - to.y) < 0.6; }; o.updateWorldMatrix(true, false); if (gets(way, goal) && !overRail(W, deck, p.position, goal, [...way, goal] /* a way may end an arm's length before it, on this side of the rail */)) return null; // over a plank, or where the deck is level with the quay, he simply walks
  // Places along its sides and its stern, those first that cost him the least way.
  const me = o.worldToLocal(b.copy(p.position)).clone(), aim = o.worldToLocal(c.copy(goal)).clone(), list: { x: number; z: number; nx: number; nz: number; cost: number }[] = [], put = (x: number, z: number, nx: number, nz: number): void => { list.push({ x, z, nx, nz, cost: Math.hypot(me.x - x, me.z - z) + Math.hypot(aim.x - x, aim.z - z) }); };
  for (let z = deck.side.from + 0.7; z < deck.side.to - 0.3; z += 0.35) for (const s of [-1, 1]) put(s * deck.half(z), z, s, 0); { const w = deck.half(deck.side.to - 0.1) - 0.35; for (let x = -w; x <= w + 1e-6; x += Math.max(0.3, w / 2)) put(x, deck.side.to, 0, 1); }
  // Whoever comes the other way has his own place: two who meet on the rail would go through each other.
  const meet = people(g).flatMap((q) => { const w = q === p ? null : q.ganged, i = w && (w.to.on === o) !== inward && (w.to.on === o || w.from.on === o) ? w.rail.at : null; return i ? [i] : []; });
  let poor: Gangway | null = null; list.sort((m, n) => m.cost - n.cost); const steep: typeof list = []; for (const high of [HIGH, AT_MOST]) { let looked = 0; const these: typeof list = high === HIGH ? list : steep; if (high > HIGH && poor) break; for (const q of these) {
    const e: ReturnType<typeof across> = high === HIGH && meet.some((w) => Math.hypot(w.x - q.x, w.z - q.z) < 0.9) ? 'steep' : across(W, deck, q, high, inward); if (e === 'steep') steep.push(q); if (!e || e === 'steep') continue; const { land, on, rail } = e, from = inward ? land : on, to = inward ? on : land, start = real(from, new Vector3()), walk = start.distanceTo(p.position) < 0.35 ? [start] : W.path(p.position, start), last = walk[walk.length - 1];
    if (!last || Math.hypot(last.x - start.x, last.z - start.z) > 0.35 || Math.abs(last.y - start.y) > 0.5) { if (++looked > 4) break; continue; }
    // From there he has to get on as well: from the side deck of a cabin no way leads down into the cockpit.
    const g1 = { from, to, rail, way: walk }, there_ = real(to, new Vector3()); if (there_.distanceTo(goal) < 0.8 || gets(W.path(there_, goal), goal)) return g1; poor ??= g1; if (++looked > 6) break;
  } }
  return poor;
}
const people = (g: Game): readonly Person[] => (g as unknown as { made?: Map<string, { all?: readonly Person[] }> }).made?.get('people')?.all ?? [];
/** Is somebody else just getting over there, or does he stand where one would come down? */
export const taken = (g: Game, p: Person, q: Gangway): boolean => { real(q.to, a); real(q.rail, b); return people(g).some((o) => { if (o === p || !o.alive) return false; const w = o.ganged, x = o.position; return (!!w && o.astride && Math.hypot(real(w.rail, c).x - b.x, c.z - b.z) < 0.7) || (Math.hypot(x.x - a.x, x.z - a.z) < 0.4 && Math.abs(x.y - a.y) < 1); }); };
/** Does this way go over the side of the boat itself, with one foot on its rail? Not over a plank that lies on it, nor where the rail is no higher than the floor on both sides. */
function overRail(W: World, deck: Deck, from: Vector3, goal: Vector3, way: readonly Vector3[]): boolean {
  const o = deck.object, { side } = deck, out = (x: Vector3): boolean => { const l = o.worldToLocal(c.copy(x)); return l.z < side.from || l.z > side.to || Math.abs(l.x) > deck.half(l.z) - 0.03; }, x = new Vector3(), last = new Vector3(); let p = from, was = out(from); last.copy(from); for (const q of way) {
    const n = Math.ceil(p.distanceTo(q) / 0.1); for (let i = 1; i <= n; i++) { x.lerpVectors(p, q, i / n); const now = out(x); if (now === was) { last.copy(x); continue; } was = now; o.worldToLocal(c.copy(now ? last : x)); /* inside of it, as close to the side as he came */ const stern = c.z > side.to - 0.15, z = clamp(c.z, side.from, side.to), s = c.x < 0 ? -1 : 1, X = stern ? c.x : s * deck.half(z), Z = stern ? side.to : z, top = o.localToWorld(b.set(X, rim(W, deck, X, Z, stern ? 0 : s, stern ? 1 : 0), Z)).y, f = W.below(b.setY(top + 0.5), 0.7);
      if (!(f && f.owner !== o) && top - Math.min(from.y, goal.y) > 0.15) return true; last.copy(x); } p = q;
  } return false;
}
/** How high its side is there, in its own space. What a boat says of it goes by the corners of its model: where none of them lies the bulwark may be a good deal higher. */
function rim(W: World, deck: Deck, x: number, z: number, nx: number, nz: number): number {
  const o = deck.object, said = deck.half(nz ? deck.side.to - 0.1 : z, 'tall'); let top = said; for (const into of [0.03, 0.1]) { const f = W.below(o.localToWorld(d.set(x - nx * into, said + 1.1, z - nz * into)), 1.1); if (f?.owner === o) top = Math.max(top, o.worldToLocal(f.point).y); } return top;
}
/** Can one step across here? Firm ground beside the hull, no further off than a long step, with room to stand on both sides. `inward`: from the quay on board. 'steep': if only the rail were not higher than `high` over where he comes from. */
function across(W: World, deck: Deck, q: { x: number; z: number; nx: number; nz: number }, high: number, inward: boolean): { land: Spot; on: Spot; rail: Spot } | 'steep' | null {
  const o = deck.object, top = rim(W, deck, q.x, q.z, q.nx, q.nz), at = (out: number, y: number, v: Vector3): Vector3 => o.localToWorld(v.set(q.x + q.nx * out, y, q.z + q.nz * out)), firm = (out: number) => { const f = W.below(at(out, top + DEEP + 0.35, a), DEEP + AT_MOST + 0.65); return f && f.normal.y > 0.8 && f.owner !== o && !wet(W, f.point) ? f : null; };
  if (!firm(WIDE + 0.12)) return null; let gap = WIDE; while (gap > 0.05 && firm(gap - 0.05 + 0.02)) gap -= 0.05; const out = Math.max(STEP.before, gap + 0.22), f = firm(out); if (!f || !W.roomy(f.point)) return null;
  const on = new Vector3(), rail = at(0, top, new Vector3()); let steep = false;
  for (const deep of [0.45, 0.6, 0.34]) { const x = q.x - q.nx * deep, z = q.z - q.nz * deep; if (!deck.standing(x, z, on) || Math.hypot(on.x - x, on.z - z) > 0.12) continue; const y = o.localToWorld(b.copy(on)).y; const up = rail.y - (inward ? f.point.y : y), down = rail.y - (inward ? y : f.point.y); if (Math.abs(y - f.point.y) > DEEP || up > AT_MOST || down > AT_MOST + 0.25) continue; if (up > high) { steep = true; continue; } const own = f.moves ? f.owner : null; return { land: { on: own, at: own ? own.worldToLocal(f.point.clone()) : f.point.clone() }, on: { on: o, at: on.clone() }, rail: { on: o, at: new Vector3(q.x, top, q.z) } }; }
  return steep ? 'steep' : null;
}
/** Does one stand in water there, and not only on a low quay that a wave has just washed over? */
const wet = (W: World, x: Vector3): boolean => { for (const s of (W as unknown as { g: { seas?: Iterable<{ wet(p: Vector3): boolean }> } }).g.seas ?? []) if (s.wet(b.copy(x).setY(x.y + 0.3))) return true; return false; };

/** He steps across. Like what he gets over on land (over.ts) it is asked once in each step. */
export class Across {
  /** From his first step on nothing pushes him. */ holds = true; /** And once the recording runs he has a foot on either side. */ get steps(): boolean { return this.holds && !!this.deed; } /** It ended in the middle of the recording. */ cut = false;
  private readonly p: Person; readonly q: Gangway; private readonly clip: Clip; private readonly hands: Hands; private deed: { done: boolean; layer: Layer } | null = null; /** The second of the recording he is at: his own clock, for he comes to the other side whatever else he is told meanwhile. */ private s: number = STEP.from; private t = 0; /** How fast the recording goes: over a low edge nobody takes his time. */ private readonly rate: number; private low = 0; private high = 0; private dirX = 0; private dirZ = -1; private readonly top = new Vector3(); private readonly last = new Vector3(); /** How much of his gait is still in him. */ private led: number;
  constructor(p: Person, clip: Clip, q: Gangway, hands: Hands) { this.p = p; this.clip = clip; this.q = q; this.hands = hands; this.last.copy(p.position); this.led = p.body.striding; this.places(); this.rate = this.top.y - Math.min(this.low, this.high) < 0.4 ? 1.35 : 1.1; }
  /** Where both floors and the rail are by now: into a and b, and how high. */
  private places(): number { for (const s of [this.q.from, this.q.to, this.q.rail]) s.on?.updateWorldMatrix(true, false); real(this.q.from, a); real(this.q.to, b); real(this.q.rail, this.top); this.low = a.y; this.high = b.y; const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; this.dirX = dx / l; this.dirZ = dz / l; return l; }
  /**
   * Metres before the rail (less than 0) and behind it at that second of the recording, as he goes here. He stands closer to it or further off than the one who was recorded: what is too much before it he makes up for before his first leg goes up, and what
   * is too much behind it he goes once the second one is over. In between his hips go as they went, or a leg would be dragged through the rail.
   */
  private along(t: number, near: number, far: number): number {
    const { clip } = this, z = (s: number): number => { clip.root(s, clip.hip, r); return r[1]!; }, z0 = z(STEP.from), z1 = z(STEP.until), { before: B, behind: H } = STEP, x = clamp((z(t) - z0) / (z1 - z0), 0, 1) * (B + H) - B;
    if (x < 0) return near < B ? (x * near) / B : x - (near - B) * (1 - smooth((t - STEP.from) / 0.35)); return far < H ? (x * far) / H : x + (far - H) * smooth((t - STEP.over) / (STEP.until - STEP.over));
  }
  /** Goes on by a step. False: he stands on the other side. */
  step(dt: number): boolean {
    if (!this.holds) return false; const { p } = this, x = p.position, l = this.places(), h = (Math.atan2(this.dirX, -this.dirZ) * 180) / Math.PI; this.t += dt; if (!p.alive || this.t > 8 || x.distanceTo(this.last) > 1.5 /* somebody has put him elsewhere */) { this.stop(); this.cut = true; return false; }
    if (l > FAR) { x.copy(this.s < STEP.lands ? a : b); this.stop(); this.cut = true; return false; } /* before his first foot is down over there he draws it back, after that he goes along */
    this.led = Math.max(0, this.led - dt / 0.25); p.body.led = this.led; if (!this.deed) { // square to it, with his toes at the edge
      const off = half(h - p.heading), k = Math.min(1, dt / Math.max(dt, 0.35 - this.t + dt)); this.hands.turn(clamp(off, -260 * dt, 260 * dt), dt); x.lerp(a, k); p.velocity.set(0, 0, 0); this.last.copy(x); if (Math.abs(off) > 6 || this.t < 0.35) return true; this.deed = this.hands.begin(STEP.from, this.rate); if (!this.deed) { this.stop(); return false; }
    }
    const L = this.deed.layer, t = (this.s += dt * this.rate), near = clamp((this.top.x - a.x) * this.dirX + (this.top.z - a.z) * this.dirZ, 0.1, l - 0.1), s = this.along(t, near, l - near), down = this.high < this.low, u = down ? smooth((t - 1.6) / (STEP.lands - 1.6)) : smooth((t - STEP.lands) / 0.7); // down he goes before his foot comes down there, and up over the foot that stands there
    x.set(a.x + this.dirX * (s + near), this.low + (this.high - this.low) * u, a.z + this.dirZ * (s + near)); p.velocity.set((x.x - this.last.x) / dt, 0, (x.z - this.last.z) / dt); this.last.copy(x);
    this.clip.root(t, this.clip.hip, r); /* astride of it he is turned sideways by sixty degrees: his legs are where they are only as seen from there */ this.hands.turn(clamp(half(h - r[2]! * DEG - p.heading), -200 * dt, 200 * dt), dt);
    const { top, dirX, dirZ } = this, lo = this.low, hi = this.high; p.body.over = { layer: L, by: 0, up: 0, high: (STEP.high * p.body.proto.hip * p.body.scale[1]) / this.clip.hip, real: clamp(top.y - lo, 0.04, AT_MOST) + 0.1, floor: (fx, fz) => lo + (hi - lo) * smooth(((fx - top.x) * dirX + (fz - top.z) * dirZ + 0.05) / 0.25) };
    if (t < STEP.until) return true; x.copy(b); this.stop(); return false;
  }
  stop(): void { if (this.holds) this.p.body.led = null; this.holds = false; if (this.p.body.over?.floor) this.p.body.over = null; }
}
