import { Box3, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Facing, Game, Place, Surface } from '../contract.ts';
import { choose, fail, options } from '../core/errors.ts';
import { follows, goneFrom, numbered, type Shape, SHAPES, Tally, unnumbered } from '../core/link.ts';
import { presentOf } from '../core/seats.ts';
import type { Lamp } from '../light/lamps.ts';
import { Look } from '../place/buildings/look.ts';
import type { V3 } from '../place/buildings/mesh.ts';
import type { Grip, Moving } from '../world/moving.ts';
import { takeApart } from './apart.ts';
import { Craft } from './craft.ts';
import { BUILT, type Haft, type Leaf, type Wanted, type Word } from './furniture.ts';
import type { Prefab } from './load.ts';
import { type Plan, plan } from './stands.ts';
import { ALSO, TAKEN } from './taken.ts';

/** Everything `g.props.opens` knows, by name. */
export const FURNITURE = { ...BUILT, ...TAKEN };
const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x)), smooth = (x: number): number => { x = clamp(x, 0, 1); return x * x * x * (10 + x * (6 * x - 15)); };
const vec = (v: V3): Vector3 => new Vector3(v[0], v[1], v[2]);
type Noise = 'take' | 'open' | 'close' | 'locked' | 'slide shut' | 'stop';
interface Place3 { readonly at: Vector3; readonly facing: number; readonly hand: 'left' | 'right' }

/** What a button says to a player who stands before it. */
const SAYS: Record<Word, readonly [open: string, close: string]> = {
  fridge: ['Open the fridge', 'Close the fridge'], freezer: ['Open the freezer', 'Close the freezer'], cupboard: ['Open the cupboard', 'Close the cupboard'], drawer: ['Open the drawer', 'Close the drawer'], oven: ['Open the oven', 'Close the oven'], washer: ['Open the washing machine', 'Close the washing machine'],
  window: ['Open the window', 'Close the window'], curtain: ['Open the curtain', 'Close the curtain'], locker: ['Open the locker', 'Close the locker'], lid: ['Open the lid', 'Close the lid'], flap: ['Open the flap', 'Close the flap'], gate: ['Open the big door', 'Close the big door'], box: ['Open the box', 'Close the box'], switch: ['Switch the power on', 'Switch the power off'], flag: ['Raise the flag', 'Lower the flag'],
};
/** What it turns or is pushed together about. */
const pivotOf = (l: Leaf): V3 => l.swing?.at ?? [l.squeeze?.at ?? 0, 0, 0];
let unseen: MeshBasicMaterial | null = null;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), m4 = new Matrix4(), q4 = new Quaternion(), box = new Box3();

/** One door, drawer, lid, window or curtain of something that opens. Whoever has a hand on it moves it (`amount`); `open` and `close` do it as by an unseen one; left alone it does what such a thing does. */
export class OpenPart implements Moving {
  readonly kind: Word; readonly name: string; readonly of: Opening;
  /** Turns or slides: hang on it what goes along. */
  readonly object: Object3D;
  readonly seconds: number;
  /** Heavy or wide: takes both hands. */
  readonly both: boolean;
  /** Metres its handle moves from shut to as far as it goes. */
  readonly travel: number;
  /** Falls open by itself once it is past its highest: whoever cannot follow it with the hand lets go. */
  readonly falls: boolean;
  /** What is behind it, or in it: origin in the middle of its floor, +X right, +Z to the front. What hangs here is lit, seen and taken along. */
  readonly inside: Object3D | null = null;
  /** Width, height and depth of that. */
  readonly room = new Vector3();
  hand: unknown = null;
  locked: boolean;
  /** What stops people and bullets. */
  readonly solid: Mesh | null = null;
  /** Its handle, for whoever looks for it. */
  readonly knob = new Object3D();
  private readonly leaf: Leaf; private readonly g: Game;
  private now = 0; private was = 0; private speed = 0; private shake = 0; private busy = false; private carried = false;
  private task: { from: number; to: number; t: number; seconds: number; said: boolean } | null = null;
  constructor(g: Game, of: Opening, leaf: Leaf, object: Object3D, o: Wanted) {
    this.g = g; this.of = of; this.leaf = leaf; this.object = object; this.name = leaf.name; this.kind = leaf.word; this.seconds = leaf.seconds; this.both = !!leaf.haft2; this.locked = !!o.locked; this.falls = leaf.rests === 'lid' && Math.abs(leaf.swing?.degrees ?? 0) + (leaf.swing?.lean ?? 0) > 95;
    this.knob.name = `${leaf.name} handle`; this.knob.position.copy(vec(leaf.haft.at)).sub(object.position); object.add(this.knob);
    if (leaf.solid) { const [lo, hi] = leaf.solid, w = hi[0] - lo[0], h = hi[1] - lo[1], t = hi[2] - lo[2]; unseen ??= new MeshBasicMaterial(); this.solid = new Mesh(new BoxGeometry(w, h, t).translate((lo[0] + hi[0]) / 2 - object.position.x, (lo[1] + hi[1]) / 2 - object.position.y, (lo[2] + hi[2]) / 2 - object.position.z), unseen); this.solid.visible = false; this.solid.userData['part'] = this; this.solid.name = `solid ${leaf.name}`; object.add(this.solid); }
    if (leaf.inside) { const { at, room, along } = leaf.inside, i = (this.inside = new Object3D()); i.name = `${leaf.name} inside`; i.position.copy(vec(at)); if (along) { i.position.sub(object.position); object.add(i); } else of.object.add(i); this.room.set(...room); }
    this.at(1, leaf.haft.at, a); this.travel = a.distanceTo(vec(leaf.haft.at)); object.userData['part'] = this;
  }
  get amount(): number { return this.now; }
  set amount(x: number) { x = clamp(+x || 0, 0, 1); if (x === this.now) return; this.now = x; this.pose(); this.wakes(); }
  get isOpen(): boolean { return this.now > 0.5; }
  /** Its handle now, in the world. */
  get position(): Vector3 { this.object.updateWorldMatrix(true, false); return this.spot.setFromMatrixPosition(m4.multiplyMatrices(this.object.matrixWorld, this.knob.matrix.compose(this.knob.position, this.knob.quaternion, this.knob.scale))); }
  private readonly spot = new Vector3();

  // ---- where it is
  /** Where a point of the shut leaf is when it is so far open, in the space of the whole. */
  private at(amount: number, p: V3, out: Vector3): Vector3 { this.moved(amount, m4); return out.set(...p).applyMatrix4(m4); }
  private moved(amount: number, out: Matrix4): Matrix4 {
    const { swing, slide, squeeze } = this.leaf; if (swing) { a.set(...swing.at); out.makeRotationFromQuaternion(q4.setFromAxisAngle(b.set(...swing.axis).normalize(), swing.degrees * RAD * amount)); c.copy(a).applyMatrix4(out); return out.setPosition(a.x - c.x, a.y - c.y, a.z - c.z); }
    if (squeeze) { const k = 1 - (1 - squeeze.to) * amount; return out.makeScale(k, 1, 1 + 0.55 * amount).setPosition(squeeze.at * (1 - k), 0, 0); }
    return out.makeTranslation((slide?.[0] ?? 0) * amount, (slide?.[1] ?? 0) * amount, (slide?.[2] ?? 0) * amount);
  }
  private pose(): void {
    const { swing, slide, squeeze } = this.leaf, o = this.object, home = this.home, s = this.now + (this.shake > 0 ? Math.sin(this.shake * 70) * this.shake * 0.006 : 0);
    if (swing) o.quaternion.setFromAxisAngle(a.set(...swing.axis).normalize(), swing.degrees * RAD * s); else if (slide) o.position.set(home.x + slide[0] * s, home.y + slide[1] * s, home.z + slide[2] * s); else if (squeeze) o.scale.set(1 - (1 - squeeze.to) * s, 1, 1 + 0.55 * s);
    this.leaf.also?.(this.of.object, s); this.of.lit();
  }
  private get home(): Vector3 { return (this.start ??= this.object.position.clone()); }
  private start: Vector3 | null = null;

  // ---- by code
  private runs(to: number, seconds: number): Done {
    this.speed = 0; const mine = (this.task = Math.abs(to - this.now) < 0.004 || this.of.gone ? null : { from: this.now, to, t: 0, seconds: Math.max(0.05, seconds), said: false }), self = this; this.wakes(); return { get done() { return !mine || self.task !== mine; } };
  }
  /** Opens it over some seconds; `share` 1 is as far as it goes. A locked one only rattles. */
  open(seconds = this.seconds, share = 1): Done {
    if (!(seconds >= 0) || !(share >= 0 && share <= 1)) fail(`${this.of.kind}.${this.name}.open`, `it is to take ${seconds} seconds and open to ${share}`, `give seconds and a share from 0 to 1: part.open(1.2, 0.5).`);
    if (this.locked) { this.noise('locked'); this.g.log(`${this.of.kind}: the ${this.name} is locked and stays shut (set part.locked = false first)`); return { done: true }; }
    if (this.hand) return { done: true }; if (share > this.now) this.noise('open'); return this.runs(share, seconds);
  }
  close(seconds = this.seconds * 0.85): Done { if (!(seconds >= 0)) fail(`${this.of.kind}.${this.name}.close`, `it is to take ${seconds} seconds`, 'give a number of seconds: part.close(1).'); return this.hand ? { done: true } : this.runs(0, seconds); }
  toggle(): Done { return this.now > 0.12 ? this.close() : this.open(); }

  // ---- for hands (world/moving.ts)
  private planned: Plan | null = null; private planned2: Plan | null = null;
  /** Where he stands for it, and with which hand: worked out when somebody first asks (stands.ts). */
  private get plan(): Plan { return this.planFor(false); }
  private planFor(shut: boolean): Plan {
    const lid = this.falls && this.travel > 0.9, old = lid && shut ? this.planned2 : this.planned; if (old) return old; const { leaf } = this, { solid } = leaf, v = new Vector3(), [x0, z0, x1, z1] = this.of.plan, corners = (amount: number): number[] | null => {
      if (!solid || !leaf.swing) { if (!solid || !leaf.slide) return null; this.at(amount, solid[0], v); return v.y > 1.55 ? null : [v.x, v.z, v.x + solid[1][0] - solid[0][0], v.z, v.x + solid[1][0] - solid[0][0], v.z + solid[1][2] - solid[0][2], v.x, v.z + solid[1][2] - solid[0][2]]; }
      const all: number[][] = []; let low = 9; for (let i = 0; i < 8; i++) { this.at(amount, [solid[i & 1]![0], solid[(i >> 1) & 1]![1], solid[i >> 2]![2]], v); low = Math.min(low, v.y); all.push([v.x, v.z]); } if (low > 1.55) return null;
      if (Math.abs(leaf.swing.axis[1]) > 0.9) return [0, 1, 5, 4].flatMap((i) => all[i]!); const xs = all.map((p) => p[0]!), zs = all.map((p) => p[1]!), [a0, a1, b0, b1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; return [a0, b0, a1, b0, a1, b1, a0, b1];
    };
    const q = plan({ hold: (amount, second, out) => this.at(lid ? (shut ? 1 - amount * 0.45 : amount * 0.45) : amount, (second ? leaf.haft2! : leaf.haft).at, out), foot: corners, anywhere: lid && shut, body: [x0, z0, x1, z1], far: this.travel > 0.9 && !lid, both: this.both, ...(leaf.swing && Math.abs(leaf.swing.axis[1]) > 0.9 ? { door: [leaf.swing.at[0], leaf.swing.at[2], (leaf.swing.at[0] + leaf.haft.at[0]) / 2, leaf.haft.at[2]] as const } : {}), hand: leaf.swing && Math.abs(leaf.swing.axis[1]) > 0.9 ? undefined : leaf.hand }, new Vector3()); if (lid && shut) this.planned2 = q; else this.planned = q; return q;
  }
  private get natural(): 'left' | 'right' { return this.leaf.slide && this.travel > 1.5 ? 'right' : this.plan.hand; }
  /** Somebody behind it, where it can be opened from there as well. */
  private behind(from: Vector3): boolean { return !!this.leaf.through && this.of.object.worldToLocal(c.copy(from)).z < 0; }
  /** Where to stand: `amount` open. What swings far or slides away he goes along with, so ask again as it moves. */
  stand(from: Vector3, shut = false, amount = shut ? this.now : 0): Place3 {
    const { leaf } = this, { slide } = leaf, root = this.of.object, p = new Vector3(), far = this.behind(from), { natural: hand } = this; root.updateWorldMatrix(true, false); let turn: number;
    if (slide && this.travel > 1.5) { // a wall of a door: he walks beside it and pushes, his face where it goes
      const way = Math.sign(slide[0]) * (shut ? -1 : 1); this.at(amount, (far ? leaf.through! : leaf).haft.at, p); p.x -= way * 0.38; p.z += far ? -0.36 : 0.36; turn = way * (far ? Math.PI - 1.15 : 1.15);
    } else { const q = this.planFor(shut), k = clamp((amount - q.from) / (1 - q.from), 0, 1); p.set(q.x0 + (q.x1 - q.x0) * k, 0, q.z0 + (q.z1 - q.z0) * k); ({ turn } = q); }
    p.y = 0; const look = d.set(Math.sin(turn), 0, -Math.cos(turn)).transformDirection(root.matrixWorld); p.applyMatrix4(root.matrixWorld); const facing = ((Math.atan2(look.x, -look.z) / RAD) + 360) % 360; p.y = this.g.world.ground(p.x, p.z, root.matrixWorld.elements[13] + 0.6).y; return { at: p, facing, hand };
  }
  grip(from: Vector3, out: Grip, amount = this.now): Grip { return this.held((this.behind(from) ? this.leaf.through! : this.leaf).haft, this.natural, from, out, amount); }
  /** Where the other hand goes: if it takes both, its own place; else beside the first. */
  grip2(from: Vector3, out: Grip, amount = this.now): Grip { const { haft, haft2 } = this.behind(from) ? this.leaf.through! : this.leaf, other = this.natural === 'left' ? 'right' : 'left'; return this.held(haft2 ?? { ...haft, at: [haft.at[0] + (haft.along?.[0] ?? 0) * 0.12 * (other === 'left' ? -1 : 1), haft.at[1] + (haft.along?.[1] ?? 1) * 0.12, haft.at[2]] }, other, from, out, amount); }
  private held(h: Haft, hand: 'left' | 'right', from: Vector3, out: Grip, amount: number): Grip {
    const root = this.of.object, k = hand === 'right' ? 1 : -1, [at, F, P] = [out.at, out.fingers, out.palm], leaf = this.moved(amount, new Matrix4()); root.updateWorldMatrix(true, false); leaf.premultiply(root.matrixWorld); at.set(...h.at).applyMatrix4(leaf); out.shape = h.shape;
    const face = c.set(...(h.out ?? [0, 0, 1])).transformDirection(leaf), elbow = d.set(from.x, at.y > from.y + 1.25 ? at.y - 0.25 : from.y + 1.02, from.z), side = a.set(-(at.z - from.z), 0, at.x - from.x).normalize(); elbow.addScaledVector(side, 0.2 * k); // his right is where this hand's elbow is
    if (h.shape === 'pull' || h.shape === 'flat') { // fingertips hook in behind an edge, or the hand lies on it
      if (h.into) F.set(...h.into).transformDirection(leaf); else F.set(0, 1, 0).addScaledVector(side, -0.25 * k); P.copy(face).multiplyScalar(h.shape === 'flat' ? -1 : 1); F.addScaledVector(P, -F.dot(P)).normalize(); return out;
    }
    if (h.shape === 'knob') { F.subVectors(at, elbow).normalize().lerp(b.copy(face).negate(), 0.5).normalize(); P.set(0, -0.75, 0).addScaledVector(side, -0.65 * k); P.addScaledVector(F, -P.dot(F)).normalize(); return out; }
    // Round a bar: the fingers go on where the forearm comes from, over it or behind it; the thumb along it.
    const bar = b.set(...(h.along ?? [0, 1, 0])).transformDirection(leaf), up = Math.abs(bar.y) > 0.6; F.subVectors(at, elbow); if (up) F.addScaledVector(side, -0.45 * k * F.length()); else if (h.under) F.y -= 0.25; F.addScaledVector(bar, -F.dot(bar)).normalize(); if (F.dot(face) > -0.25) F.addScaledVector(face, -0.6 - F.dot(face)).addScaledVector(bar, -F.dot(bar)).normalize();
    const thumb = bar.multiplyScalar(up ? Math.sign(bar.y) : Math.sign(bar.dot(side)) * (h.under ? 1 : -1) * k || 1); P.crossVectors(thumb, F).multiplyScalar(k).normalize(); return out;
  }
  /** Lets it be heard. */
  noise(what: 'take' | 'open' | 'close' | 'locked'): void { this.says(what); }
  private says(x: Noise, gain = 1): void { this.did.add([x, Math.round(gain * 100) / 100]); this.heard(x, gain); }
  private heard(x: Noise, gain: number): void {
    const s = this.leaf.sounds, p = this.position.clone(), play = (id: string | undefined, k = 1, rate = 1): void => { if (id) sfx(this.g, id, p, gain * k, rate); };
    if (x === 'locked') { this.shake = 0.5; this.busy = true; this.of.wakes(); play(s.locked ?? 'door_handle', 0.8); return; } if (x === 'take') { play(s.take ?? 'cloth_move', 0.5); return; } if (x === 'open') { play(s.open); return; }
    if (x === 'slide shut') { play(s.slides); return; } const [id, k = 1, rate = 1] = x === 'close' ? s.close : s.stop ?? s.close; play(id, k, rate);
  }

  // ---- on another copy of the run (core/link.ts): it is told how far each part is, as degrees of a door are
  static readonly SHAPE: Shape = SHAPES.door;
  take(): number[] { return [this.now * 100]; }
  give(n: readonly number[]): void { this.task = null; this.speed = 0; const x = clamp(n[0]! / 100, 0, 1); if (x !== this.now) { this.now = x; this.pose(); } }
  private readonly did = new Tally<[Noise, number]>();
  facts() { return { did: this.did.facts(), locked: this.locked ? 1 : 0 }; }
  learn(f: ReturnType<OpenPart['facts']>): void { for (const [x, gain] of this.did.learn(f.did)) this.heard(x, gain); this.locked = !!f.locked; }

  // ---- by itself
  private wakes(): void { this.busy = true; this.of.wakes(); }
  /** True as long as something goes on. */
  step(dt: number): boolean {
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 1.5); this.pose(); } if (follows(this.g)) return this.shake > 0; if (!this.busy) return false;
    if (this.hand) { this.speed += ((this.now - this.was) / dt - this.speed) * 0.3; this.was = this.now; this.task = null; this.carried = true; return true; } this.was = this.now;
    if (this.carried) { this.carried = false; if (this.falls && this.speed > 0.1 && this.now > 0.15) this.speed = Math.max(this.speed, this.over); }
    if (this.task) { this.runsOn(this.task, dt); return true; } return (this.busy = this.drifts(dt) || this.shake > 0);
  }
  private runsOn(t: NonNullable<OpenPart['task']>, dt: number): void {
    const next = Math.min(1, t.t + dt / t.seconds), x = t.from + (t.to - t.from) * smooth(next); if (t.to > t.from && this.of.meets(this, x)) return; // it waits for whoever stands in its way, and he steps back
    const { sounds } = this.leaf, left = (1 - next) * t.seconds; if (!t.to && !t.said && sounds.slides && left <= (sounds.home ?? 1)) { t.said = true; if (t.seconds > (sounds.home ?? 1) * 0.8) this.says('slide shut'); else t.said = false; }
    t.t = next; this.now = x; this.pose(); if (next < 1) return; this.task = null; if (!t.to) { if (!t.said) this.says('close'); this.now = 0; this.pose(); } else if (t.to > 0.97 && this.leaf.sounds.stop) this.says('stop', 0.6);
  }
  /** How fast a lid has to be thrown up from where it is to get over its highest point: nobody lets go of one with less, or it would come down on his head. */
  private get over(): number { const { degrees, lean = 0, heavy = 15 } = this.leaf.swing!, w = Math.abs(degrees) * RAD, x = w * this.now + lean * RAD; return x > Math.PI / 2 ? 0 : (Math.sqrt(2 * heavy * (1 - Math.sin(x))) / w) * 1.25 + 0.05; }
  /** Nobody has a hand on it: it goes on as fast as it was, and then its weight, its seal or its spring have their way. */
  private drifts(dt: number): boolean {
    const { rests, swing } = this.leaf, x = this.now, was = this.speed; let v = this.speed, pull = 0;
    if (rests === 'lid') { const w = Math.abs(swing!.degrees) * RAD, lean = (swing!.lean ?? 0) * RAD; pull = (-(swing!.heavy ?? 15) * Math.cos(w * x + lean)) / w; if (x <= 0 && pull < 0) pull = 0; if (x >= 1 && pull > 0) pull = 0; v *= Math.exp(-dt * 0.9); } else if (rests === 'spring') { pull = x > 0 ? -26 * x - 5 : 0; v *= Math.exp(-dt * 5); } else { v *= Math.exp(-dt * (rests === 'shuts' ? 2.6 : 5)); if (rests === 'shuts' && x > 0 && x < 0.075) pull = -3.4; }
    v += pull * dt; let n = x + v * dt; if (n <= 0) { n = 0; if (x > 0 || was < -0.02) { const hard = clamp(-v * 0.7, 0.12, 1.2); if (x > 0) this.says('close', rests === 'lid' ? 0.35 + hard * 0.8 : 0.5 + hard * 0.5); v = rests === 'lid' && v < -0.7 ? -v * 0.22 : 0; } } else if (n >= 1) { n = 1; if (v > 0.25) { this.says('stop', clamp(v * 0.5, 0.2, 1)); v *= -0.22; } else v = 0; }
    if (Math.abs(v) < 0.004 && !pull) v = 0; this.speed = v; if (n !== x) { this.now = n; this.pose(); } return v !== 0 || (pull !== 0 && n > 0 && n < 1);
  }
  /** How deep somebody who plays would be in it at that amount, metres; 0 is nobody. */
  deep(amount: number, p: Vector3): number {
    const s = this.leaf.solid; if (!s) return 0; box.min.set(...s[0]); box.max.set(...s[1]); this.moved(amount, m4); c.copy(p).applyMatrix4(m4.invert()); if (c.y > box.max.y || c.y + 1.7 < box.min.y) return 0;
    const dx = Math.max(box.min.x - c.x, 0, c.x - box.max.x), dz = Math.max(box.min.z - c.z, 0, c.z - box.max.z); return Math.max(0, 0.29 - Math.hypot(dx, dz));
  }
  /** Its thing has been taken away: nobody waits for it any longer. */
  end(): void { this.task = null; this.speed = 0; this.busy = false; this.hand = null; }
}

/** Something with doors, drawers or a lid that really open. */
export class Opening {
  readonly kind: string;
  /** Stands in the world; `g.world.remove(it)` takes all of it away. */
  readonly object: Group;
  /** Its doors and drawers, the main one first. */
  readonly parts: readonly OpenPart[];
  /** What lies loose in it, by plain names, for whoever takes it out: `joe.hold(fridge.things.milk)`. */
  readonly things: Record<string, Object3D> = {};
  gone = false;
  private readonly g: Game; private readonly wake: (o: Opening) => void; private readonly lamps: { lamp: Lamp; part: OpenPart }[] = []; private readonly uses: { remove(): void }[] = [];
  constructor(g: Game, kind: string, v: Wanted & { at?: Place; facing: Facing; on?: Object3D; prompt: boolean; open: number }, wake: (o: Opening) => void, prefab: (id: string) => Prefab) {
    this.g = g; this.kind = kind; this.wake = wake; const f = FURNITURE[kind]!, look = new Look(g), rng = g.rng.fork(`opens ${kind} ${v.seed}`), k = new Craft(look, rng, v.age), leaves = f.make(k, v), root = (this.object = k.made(kind)), like = f.like ? prefab(f.like) : null;
    if (like) { const picks = Object.fromEntries([...Object.entries(f.holes ?? {}).map(([n, pick]) => [n, { pick, pivot: [0, 0, 0] as V3 }] as const), ...leaves.map((l) => [l.name, { pick: l.pick, pivot: pivotOf(l) }] as const)]); for (const [name, shells] of takeApart(like, kind, picks, f.gone)) { if (name[0] === '-') continue; const to = name ? this.under(root, name, picks[name]!.pivot) : root, l = leaves.find((x) => x.name === name), { as } = l ?? {}; for (const s of shells) { const m = new Mesh(s.geometry, s.material); m.name = f.like!; if (as && l!.swing) m.quaternion.setFromAxisAngle(a.set(...l!.swing.axis).normalize(), -as * l!.swing.degrees * RAD); else if (as && l!.slide) m.position.set(-l!.slide[0] * as, -l!.slide[1] * as, -l!.slide[2] * as); to.add(m); } } }
    const groups = leaves.map((l) => this.under(root, l.name, pivotOf(l)));
    // What moves is solid by itself, the rest as it stands there.
    const off: Object3D[] = []; for (const q of groups) q.traverse((o) => { if ((o as Mesh).isMesh) { o.userData['solid'] = false; off.push(o); } }); const { at, facing, on } = v, high = f.hangs !== undefined && Array.isArray(at) && at.length === 2 && !on ? new Vector3(at[0], g.world.point(at).y + f.hangs, at[1]) : at;
    if (on) { if (high) root.position.copy(Array.isArray(high) ? new Vector3(high[0], high.length === 3 ? high[1] : f.hangs ?? 0, high[high.length - 1]) : high); on.updateWorldMatrix(true, false); const turn = typeof facing === 'number' ? facing : g.world.heading(on.worldToLocal(g.world.point(facing)), root.position); root.rotation.y = (180 - turn) * RAD; on.add(root); g.world.add(root, { solid: 'mesh', surface: f.surface }); } else g.world.add(root, { at: high ?? [0, 0], facing, solid: 'mesh', surface: f.surface });
    root.userData['opens'] = this; numbered(g, 'prop', root, { id: `opens:${kind}`, o: { age: v.age, color: v.color, width: v.width, height: v.height, seed: v.seed, empty: v.empty } });
    this.parts = leaves.map((l, i) => new OpenPart(g, this, l, groups[i]!, v)); for (const [i, p] of this.parts.entries()) { if (p.solid) g.world.add(p.solid, { solid: 'mesh', moves: true, surface: leaves[i]!.surface ?? f.surface }); numbered(g, 'door', p); }
    for (const [i, l] of leaves.entries()) if (l.lamp) { const lamp = g.light.lamp({ kind: 'bulb', lm: l.lamp.lm, kelvin: l.lamp.kelvin, radius: 0.02 }); lamp.position.set(...l.lamp.at); lamp.on = false; root.add(lamp); this.lamps.push({ lamp, part: this.parts[i]! }); }
    if (!v.empty) f.fill?.(this, (id, part, at, turn = 0, name = id, tilt = 0) => { if (!(g as unknown as { assets: { has(id: string): boolean } }).assets.has(id)) return new Object3D(); // not among what this game has loaded
      const own = part.endsWith('*'), leaf = this.parts.find((p) => p.name === (own ? part.slice(0, -1) : part)), holder = (own ? leaf?.object : leaf?.inside) ?? root, to: V3 = own ? [at[0] - holder.position.x, at[1] - holder.position.y, at[2] - holder.position.z] : at, o = unnumbered(g, () => g.props.add(id, { on: holder, at: to, facing: 180 - turn, tilt, solid: false })); this.things[name] = o; numbered(g, 'prop', o, { id, o: {} }); return o; });
    if (v.open) this.parts[0]!.amount = v.open; this.lit(); if (v.prompt) for (const p of this.parts) this.offers(p);
  }
  private under(root: Group, name: string, pivot: V3): Group { let q = root.children.find((x) => x.name === name) as Group | undefined; if (!q) { q = new Group(); q.name = name; q.position.set(...pivot); root.add(q); } return q; }
  private offers(p: OpenPart): void {
    const [open, close] = SAYS[p.kind], free = (): boolean => !p.hand && !this.gone, base = { weak: true, reach: 1.9, gaze: this.parts.length > 1 ? 0.86 : 0.6 };
    this.uses.push(this.g.player.usable(p.knob, { ...base, label: open, use: () => void p.open(), when: () => free() && p.amount < 0.12 && !p.locked }), this.g.player.usable(p.knob, { ...base, label: close, use: () => { p.noise('take'); void p.close(); }, when: () => free() && p.amount >= 0.12 }), this.g.player.usable(p.knob, { ...base, label: 'Locked', use: () => p.noise('locked'), when: () => free() && p.amount < 0.12 && p.locked }));
  }
  /** One of its parts by name; the main one without. */
  part(name?: string): OpenPart { return name === undefined ? this.parts[0]! : choose(`${this.kind}.part`, 'part', name, Object.fromEntries(this.parts.map((p) => [p.name, p]))); }
  /** What of it stands on the floor or in the way of a body, from above: x0, z0, x1, z1 in its own space. @internal */
  get plan(): readonly [number, number, number, number] {
    if (this.stands) return this.stands; const root = this.object, all = new Box3(), one = new Box3(), high = FURNITURE[this.kind]!.hangs ?? 0, inv = new Matrix4(), leaves = new Set(this.parts.map((p) => p.object)); root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert();
    const look = (o: Object3D): void => { if (leaves.has(o as Group)) return; const m = o as Mesh; if (m.isMesh && !m.name.startsWith('solid')) { m.geometry.boundingBox ?? m.geometry.computeBoundingBox(); one.copy(m.geometry.boundingBox!).applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld)); if (one.min.y + high < 1.5) all.union(one); } for (const x of o.children) look(x); }; look(root);
    const deep = FURNITURE[this.kind]!.before ?? 0; return (this.stands = all.isEmpty() ? [-0.5, -0.1, 0.5, deep] : [all.min.x, all.min.z, all.max.x, Math.max(all.max.z, deep)]);
  }
  private stands: readonly [number, number, number, number] | null = null;
  /** The main part: `fridge.part('freezer').open()` for another one. */
  open(seconds?: number, share?: number): Done { return this.parts[0]!.open(seconds, share); }
  /** Shuts whatever stands open. */
  close(seconds?: number): Done { const all = this.parts.filter((p) => p.amount > 0).map((p) => p.close(seconds)); return { get done() { return all.every((x) => x.done); } }; }
  get isOpen(): boolean { return this.parts.some((p) => p.isOpen); }
  /** Its lamps burn while their door is open. @internal */
  lit(): void { for (const { lamp, part } of this.lamps) lamp.on = part.amount > 0.012; }
  /** @internal */
  wakes(): void { this.wake(this); }
  /** Does somebody who plays stand where it is about to be? Then he makes a step back. @internal */
  meets(p: OpenPart, next: number): boolean {
    let any = false; for (const me of presentOf(this.g) as unknown as { position: Vector3; velocity: Vector3; vehicle: unknown; started: boolean; frozen: boolean }[]) {
      if (me.vehicle || me.started === false || !me.velocity) continue; d.copy(me.position); if (d.distanceToSquared(this.object.getWorldPosition(a)) > 16) continue; this.object.worldToLocal(d); const deep = p.deep(next, d); if (!deep || p.deep(p.amount, d) > deep + 0.01) continue; any = true;
      if (me.frozen) continue; const out = b.set(d.x * 0.35, 0, 1).normalize().transformDirection(this.object.matrixWorld); me.velocity.x = out.x * 1.5; me.velocity.z = out.z * 1.5;
    }
    if (!any) this.waits = 0; else if ((this.waits += 1 / 60) > 1.2) return false; return any; // there may be a wall behind him
  }
  private waits = 0;
  /** True as long as something moves. @internal */
  step(dt: number): boolean { let on = false; for (const p of this.parts) if (p.step(dt)) on = true; return on; }
  /** @internal */
  end(): void { if (this.gone) return; this.gone = true; for (const u of this.uses) u.remove(); for (const p of this.parts) { p.end(); goneFrom(this.g, p); } }
}

/** All there are in a run: steps those in which something moves. */
export class Openings {
  readonly all: Opening[] = []; private readonly awake = new Set<Opening>(); private readonly g: Game; private readonly prefab: (id: string) => Prefab; private look = 0;
  constructor(g: Game, prefab: (id: string) => Prefab) { this.g = g; this.prefab = prefab; g.engine.use('openings', this, 4.6); }
  add(kind: string, o: OpensOptions = {}): Opening {
    if (Object.hasOwn(ALSO, kind)) kind = ALSO[kind]!; choose('props.opens', 'thing that opens', kind, FURNITURE, 'See ./gecam help props.');
    const v = options('props.opens', o, { at: 'point?', facing: ['number|point', 180], on: 'object?', open: ['number', 0], locked: ['boolean', false], empty: ['boolean', false], age: ['number', 0.4], color: 'color?', width: 'positive?', height: 'positive?', prompt: ['boolean', true], seed: ['string', ''] }), x = new Opening(this.g, kind, v, (q) => this.awake.add(q), this.prefab); this.all.push(x); return x;
  }
  step(dt: number): void {
    if (--this.look < 0) { this.look = 30; for (let i = this.all.length - 1; i >= 0; i--) { let top: Object3D = this.all[i]!.object; while (top.parent) top = top.parent; if (top !== this.g.scene) { const [x] = this.all.splice(i, 1); this.awake.delete(x!); x!.end(); } } } // taken away
    if (follows(this.g)) { for (const x of this.all) x.step(dt); return; } for (const x of this.awake) if (!x.step(dt)) this.awake.delete(x);
  }
}
export interface OpensOptions { at?: Place; facing?: Facing; on?: Object3D; open?: number; locked?: boolean; empty?: boolean; age?: number; color?: string; width?: number; height?: number; prompt?: boolean; seed?: string }
/** Plays a library sound if the game has it. */
function sfx(g: Game, id: string, at: Vector3, gain: number, rate: number): void { const s = (g as unknown as { assets: { source: { items: Record<string, unknown> }; has(id: string): boolean } }).assets; if (s.source.items[id] && s.has(id)) try { g.sound.play(id, { at, gain, rate }); } catch { /* a game without a sound part */ } }
export type { Surface };
