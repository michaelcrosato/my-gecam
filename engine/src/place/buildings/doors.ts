import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../../contract.ts';
import { fail } from '../../core/errors.ts';
import { follows, numbered, type Shape, SHAPES, Tally } from '../../core/link.ts';
import { playersOf, presentOf, wearerOf } from '../../core/seats.ts';
import type { World } from '../../world/index.ts';
import type { Grip, Moving } from '../../world/moving.ts';
import type { Look } from './look.ts';
import { Builder, type V3 } from './mesh.ts';
import type { MeshStandardMaterial } from 'three/webgpu';

export const RAD = Math.PI / 180;
/** Plays a library sound if the game has it. */
export function sfx(g: Game, id: string, at: Vector3, gain = 1): void {
  const a = (g as any).assets;
  if (a.source.items[id] && a.has(id)) try { g.sound.play(id, { at, gain }); } catch { /* the sound part is missing */ }
}
/** Something from a part that may not exist. */
export function maybe(fn: () => void): void { try { fn(); } catch (e) { if (!/not built yet|there is no/.test(String((e as Error).message))) throw e; } }

export type DoorStyle = 'panel' | 'flush' | 'front' | 'glass' | 'screen' | 'boards' | 'metal';
export interface DoorSpec { style?: DoorStyle; color?: string; locked?: boolean; /** 0 shut .. 1 wide open. */ open?: number; /** Kicks it takes to burst it; 'never': nobody ever forces it. */ strength?: number | 'never'; hinge?: 'a' | 'b'; swing?: 'low' | 'high'; age?: number }

/** Is this paint dark? On it hands leave a darker spot, on pale paint a grey one. */
const dim = (c: string): boolean => { const [r, g, b] = [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2); return 0.21 * r! + 0.72 * g! + 0.07 * b! < 0.16; };
/** Draws a door leaf: hinge at x = 0, reaching to x = w, standing on y = 0, middle of its thickness at z = 0. */
export function leaf(b: Builder, look: Look, style: DoorStyle, w: number, h: number, color: string, age: number): void {
  const T = style === 'front' || style === 'metal' ? 0.044 : 0.036, t = T / 2, m = style === 'boards' && look.has('planks_paint_worn') ? look.tile('planks_paint_worn', { age, tint: color }) : age > 0.92 && look.has('wood_paint_peeling') && style !== 'metal' ? look.tile('wood_paint_peeling', { age, tint: '#cfc8b8' }) : look.paint(color, { rough: style === 'metal' ? 0.45 : 0.5, age: 0.25 + age * 0.75 });
  const slab = (x0: number, y0: number, x1: number, y1: number, d = t, faces = 'xXyYzZ') => b.box(m, x0, y0, -d, x1, y1, d, faces, 'y');
  /** A sunk panel with sloping edges on both faces. */
  const sunk = (x0: number, y0: number, x1: number, y1: number) => {
    const e = 0.022, d = t - 0.012;
    for (const s of [1, -1]) {
      const q = (p: V3[]) => b.quad(m, s > 0 ? p : [...p].reverse(), [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]], [0.82, 0.82, 0.82, 0.82]);
      q([[x0, y0, t * s], [x1, y0, t * s], [x1 - e, y0 + e, d * s], [x0 + e, y0 + e, d * s]]); q([[x1, y0, t * s], [x1, y1, t * s], [x1 - e, y1 - e, d * s], [x1 - e, y0 + e, d * s]]);
      q([[x1, y1, t * s], [x0, y1, t * s], [x0 + e, y1 - e, d * s], [x1 - e, y1 - e, d * s]]); q([[x0, y1, t * s], [x0, y0, t * s], [x0 + e, y0 + e, d * s], [x0 + e, y1 - e, d * s]]);
      b.quad(m, s > 0 ? [[x0 + e, y0 + e, d], [x1 - e, y0 + e, d], [x1 - e, y1 - e, d], [x0 + e, y1 - e, d]] : [[x1 - e, y0 + e, -d], [x0 + e, y0 + e, -d], [x0 + e, y1 - e, -d], [x1 - e, y1 - e, -d]], [[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]]);
    }
  };
  if (style === 'flush' || style === 'metal' || style === 'boards') {
    slab(0, 0, w, h);
    if (style === 'boards') for (const y of [0.2, h * 0.5, h - 0.35]) b.box(m, 0.03, y, t, w - 0.03, y + 0.12, t + 0.02, undefined, 'x', 0.8);
  } else {
    const S = 0.105, top = 0.115, foot = 0.21, lock = 0.9, rows: [number, number, number][] = style === 'glass' || style === 'screen' ? [[foot, lock - 0.1, 1]] : style === 'front' ? [[foot, 0.78, 2], [0.92, 1.42, 2]] : [[foot, 0.82, 2], [1.0, 1.52, 2], [1.62, h - top, 2]];
    slab(0, 0, S, h); slab(w - S, 0, w, h); slab(S, 0, w - S, foot, t, 'yYzZ'); slab(S, h - top, w - S, h, t, 'yYzZ');
    let y = foot;
    for (const [y0, y1, n] of rows) {
      if (y0 > y) slab(S, y, w - S, y0, t, 'yYzZ');
      const mid = n === 2 ? 0.09 : 0, pw = (w - 2 * S - mid) / n;
      for (let i = 0; i < n; i++) { const x = S + i * (pw + mid); sunk(x, y0, x + pw, y1); if (i) slab(x - mid, y0, x, y1, t, 'xXzZ'); }
      y = y1;
    }
    if (y < h - top) {
      if (style === 'panel') slab(S, y, w - S, h - top, t, 'yYzZ');
      else { // lights: a pane of glass, on front doors small and high up
        const y0 = y + 0.1, pane = look.glass(0.25);
        slab(S, y, w - S, y0, t, 'yYzZ');
        b.quad(pane, [[S, y0, 0], [w - S, y0, 0], [w - S, h - top, 0], [S, h - top, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        const c = style === 'glass' ? 2 : 3, r = style === 'glass' ? 3 : 1;
        for (let i = 1; i < c; i++) { const x = S + ((w - 2 * S) * i) / c; slab(x - 0.011, y0, x + 0.011, h - top, 0.012); }
        for (let i = 1; i < r; i++) { const q = y0 + ((h - top - y0) * i) / r; slab(S, q - 0.011, w - S, q + 0.011, 0.012); }
      }
    }
  }
  const metal = age > 0.6 ? look.paint('#6a5a40', { rough: 0.5, metal: 1 }) : style === 'metal' ? look.steel : look.brass;
  for (const s of [1, -1]) { // knobs with their plates
    b.block(metal, w - 0.06, 0.9, (t + 0.002) * s, 0.045, 0.16, 0.004);
    b.with(new Object3D().matrix.clone().makeRotationX((Math.PI / 2) * s).setPosition(w - 0.06, 0.98, t * s), () => b.lathe(metal, 0, 0, 0, [[0.012, 0], [0.011, 0.025], [0.024, 0.036], [0.029, 0.05], [0.024, 0.062], [0, 0.066]], 12));
  }
  for (const y of [0.22, h - 0.25]) b.bar(metal, [[-0.004, y - 0.045, t + 0.002], [-0.004, y + 0.045, t + 0.002]], 0.007, 6);
  // Hands leave their mark round the knob, shoes and hoovers at the foot: on both faces, the more the older it is.
  const wide = style === 'glass' || style === 'screen' ? 0.1 : 0.23 /* beside a pane only the wood is worn */, mix = (k: number): number => (grip ? grip.at[0] + (grip.at[2] - grip.at[0]) * k : 0), grip = age > 0.2 && look.worn('handle'), foot = age > 0.35 && style !== 'screen' && look.worn('kicks'); if (grip) b.tinted(dim(color) ? 0.55 : 1.9 - age, () => { for (const s of [1, -1]) b.with(new Object3D().matrix.clone().makeRotationY(s > 0 ? 0 : Math.PI), () => { b.card(grip.material, s * (w - wide / 2), 0.98 - 0.2, t + 0.0035, wide, 0.4, wide < 0.2 ? [mix(0.28), grip.at[1], mix(0.72), grip.at[3]] : grip.at); if (foot) b.card(foot.material, (s * w) / 2, 0.012, t + 0.0035, w * 0.86, 0.3, foot.at); }); });
}

/** What a kick leaves at the lock of a door that has held: along its edge the leaf is torn open to the pale wood, and slivers stand out of it. The same on both faces. */
const TORN: readonly [y: number, wide: number][] = [[0.66, 0], [0.75, 0.011], [0.81, 0.007], [0.88, 0.021], [0.95, 0.014], [1.03, 0.027], [1.1, 0.012], [1.18, 0.017], [1.31, 0]];
const SLIVERS: readonly [y: number, long: number, out: number][] = [[0.77, 0.12, 0.012], [0.84, 0.08, 0.024], [0.885, 0.13, 0.01], [0.94, 0.07, 0.03], [0.985, 0.12, 0.016], [1.05, -0.09, 0.022], [1.09, 0.1, 0.012], [1.14, -0.07, 0.026], [1.19, 0.09, 0.014]];
function split(b: Builder, look: Look, w: number, t: number): void {
  const raw = look.paint('#b57f45', { rough: 0.95 }), gap = look.paint('#17120d', { rough: 1 }), uv = [[0, 0], [0.02, 0], [0.02, 0.1], [0, 0.1]] as [number, number][];
  for (const s of [1, -1]) {
    const z = (t + 0.0016) * s; TORN.slice(1).forEach(([y, wide], i) => { const [y0, w0] = TORN[i]!, q: V3[] = [[w - w0, y0, z], [w + 0.001, y0, z], [w + 0.001, y, z], [w - wide, y, z]]; b.quad(raw, s > 0 ? q : [q[1]!, q[0]!, q[3]!, q[2]!], uv); });
    b.bar(gap, TORN.map(([y, wide]) => [w - wide - 0.003, y, z] as V3), 0.003, 4);
    for (const [y, long, out] of SLIVERS) b.bar(raw, [[w - 0.016, y, t * s], [w - 0.004 + out * 0.4, y + long, (t + out) * s]], 0.0042, 3);
  }
  b.quad(raw, [[w + 0.0015, 0.74, t], [w + 0.0015, 0.74, -t], [w + 0.0015, 1.22, -t], [w + 0.0015, 1.22, t]], uv);
}

interface Body { readonly position: Vector3 }
type Noise = 'take' | 'open' | 'creak' | 'close' | 'slam' | 'try' | 'knock' | 'kick' | 'burst' | 'slam in';
const NOISES = { open: 'door_open_wood', creak: 'door_open_creak', close: 'door_close_wood', slam: 'door_slam' } as const;
let hidden: MeshBasicMaterial | null = null;
const V1 = new Vector3(), V2 = new Vector3();
/** From the middle of a door to where one stands on either side: furniture keeps clear of a body there. */
export const SIDE = 0.64;
/** A real door: swings, creaks, is solid where it is, can be locked, knocked at and kicked in. */
export class Door implements Moving {
  readonly kind = 'door';
  /** Who has a hand on it: then it goes with that hand and does nothing by itself. */
  hand: unknown = null;
  readonly seconds = 1;
  /** Turn and move nothing here yourself; use open(), close(). */
  readonly object = new Group();
  /** Middle of the doorway on the floor, in the world. */
  readonly position = new Vector3();
  /** Standing places a step away on either side. */
  readonly sides: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  /** Names of the rooms it joins; 'outside' for the open air. */
  readonly rooms: [string, string];
  readonly width: number;
  /** What stops people and bullets. */
  readonly solid: Object3D;
  broken = false;
  private bolt = false;
  private hold = 1;
  private full = 1;
  /** Degrees it stands open now. */
  angle = 0;
  /** What stands behind it opens no further than this. */
  max = 96;
  private g: Game;
  private rest: number;
  private way: number;
  private from = 0;
  private to = 0;
  private t = 1;
  /** Seconds that the swing it is in takes. */ private takes = 1;
  private burst = 0;
  /** Degrees by which kicks have already pushed the leaf out of its frame, seconds since the last one, and what they have left at the lock. */
  private sprung = 0; private struck = -1; private scars: Object3D | null = null; private readonly scar: () => Object3D;
  private knob = new Object3D();
  private rattle = 0;
  private toHigh: boolean;
  /** What it offers whoever stands before it. */
  readonly uses: readonly { remove(): void }[];

  constructor(g: Game, o: { root: Object3D; at: V3; yaw: number; way: number; width: number; height: number; rooms: [string, string]; look: Look; spec: DoorSpec; across: V3; high: boolean }) {
    this.g = g; this.rooms = o.rooms; this.toHigh = o.high; this.width = o.width; this.rest = o.yaw; this.way = o.way;
    const s = o.spec, w = o.width - 0.006, h = o.height - 0.012, b = new Builder();
    this.bolt = !!s.locked; this.strength = s.strength ?? 1;
    this.scar = () => { const c = new Builder(), all = new Group(); split(c, o.look, w, s.style === 'front' || s.style === 'metal' ? 0.022 : 0.018); for (const [, group] of c.meshes()) for (const m of [...group.children]) { m.userData.solid = false; all.add(m); } all.visible = false; this.object.add(all); return all; };
    leaf(b, o.look, s.style ?? 'panel', w, h, s.color ?? '#d6cfbf', s.age ?? 0.3);
    for (const [, group] of b.meshes()) for (const m of [...group.children]) this.object.add(m);
    hidden ??= new MeshBasicMaterial();
    const solid = new Mesh(new BoxGeometry(w, h + 0.02, 0.045).translate(w / 2, h / 2 - 0.01, 0), hidden); // down to the floor: nothing is seen under it
    solid.visible = false; solid.userData.door = this; this.solid = solid;
    this.object.add(solid);
    this.knob.position.set(w - 0.06, 0.98, 0); this.object.add(this.knob);
    this.object.position.set(o.at[0], o.at[1] + 0.008, o.at[2]);
    this.object.name = 'door'; let done = 0; this.object.userData.work = (n: number) => { if (n >= 1 && done < 1) this.kick(); done = n; }; // what a movement does to it (Act.works): one kick
    o.root.add(this.object);
    this.angle = this.from = this.to = s.locked ? 0 : (s.open ?? 0) * 92; if (s.locked) this.scars = this.scar(); // made with the house, and not in the moment of the kick
    this.pose();
    this.object.updateWorldMatrix(true, true);
    g.world.add(solid, { solid: 'mesh', moves: true, surface: s.style === 'metal' ? 'metal' : 'wood' }); numbered(g, 'door', this); (g.world as World).doors.add(this);
    const mid = new Vector3(o.at[0] + Math.cos(o.yaw) * (o.width / 2), o.at[1], o.at[2] - Math.sin(o.yaw) * (o.width / 2)), n = new Vector3(...o.across);
    this.position.copy(o.root.localToWorld(mid.clone()));
    this.sides[0].copy(o.root.localToWorld(mid.clone().addScaledVector(n, -SIDE))); this.sides[1].copy(o.root.localToWorld(mid.clone().addScaledVector(n, SIDE)));
    const at = this.position.clone().setY(this.position.y + 1), can = () => !this.moving; // shut doors are used at their middle: the knob of a wide one is out of sight for who stands close
    /** One that stands ajar is opened, not shut, from either side: that is what somebody before it wants. Walking on pushes it open as well, where it does not open towards him. */
    const ajar = () => this.angle < 45; // from there on one walks through
    this.uses = [g.player.usable(at, { weak: true, label: 'Open the door', use: (who: Body = g.player) => void this.open(this.towards(who.position) ? 0.6 : 1.1), reach: 1.9, when: () => can() && ajar() && !this.locked }),
      g.player.usable(this.knob, { weak: true, gaze: 0.9, label: 'Close the door', use: () => void this.close(), reach: 1.7, when: () => can() && !ajar() && !this.broken }),
      ...['Kick the door in', 'Kick it again'].map((label, again) => g.player.usable(at, { weak: true, label, use: () => void this.kick(), reach: 1.8, when: () => can() && this.angle < 8 && this.locked && this.strength > 0 && this.strength < this.full === !!again })),
      g.player.usable(at, { weak: true, label: 'Locked', use: () => this.try(), reach: 1.8, when: () => can() && this.angle < 8 && this.locked && this.strength <= 0 })];
  }
  /** The leaf on the plan when it stands open as wide as it goes: from its hinge to its edge. */
  get reach(): readonly [number, number, number, number] { const h = this.object.position, a = this.rest + this.way * this.max * RAD; return [h.x, h.z, h.x + Math.cos(a) * this.width, h.z - Math.sin(a) * this.width]; }
  /** Does it swing into the room on the high side (south or east) of its wall? */
  sweeps(high: boolean): boolean { return this.toHigh === high; }
  get moving(): boolean { return this.t < 1; }
  /** Locking a door that stands open shuts it first: at once while the place is being built, later as by a hand. One that was kicked in is mended then. */
  get locked(): boolean { return this.bolt; }
  set locked(on: boolean) {
    this.bolt = !!on; if (!on) return; this.sprung = 0; if (this.scars) this.scars.visible = false; else if (this.g.time === 0) this.scars = this.scar();
    if (this.broken) { this.broken = false; this.hold = this.full; } this.burst = 0;
    if (this.g.time === 0) { this.angle = this.from = this.to = 0; this.t = 1; this.pose(); this.object.updateWorldMatrix(true, true); } else if (this.angle > 0.5 ? this.to > 0 || this.t >= 1 : this.t < 1 && this.to > 0) this.close(0.6);
  }
  /** Kicks it still takes to burst it. 'never' for a door nobody ever forces; it reads as 0. */
  get strength(): number { return this.hold; }
  set strength(n: number | 'never') {
    if (n !== 'never' && !(typeof n === 'number' && n >= 0)) fail('door.strength', `"${String(n)}" is no strength for a door`, "give the kicks it takes to burst it, 1 to 5 for a house, or 'never'.");
    this.hold = this.full = n === 'never' ? 0 : n;
  }
  get isOpen(): boolean { return this.angle > 50; }
  // ---- for a hand on its knob (world/moving.ts, people/passage.ts)
  /** Where it comes to rest if nobody touches it: it may be falling shut right now. 0 shut .. 1. */
  get aims(): number { return (this.t < 1 ? this.to : this.angle) / this.max; }
  /** 0 shut .. 1 as wide as it goes. */
  get amount(): number { return this.angle / this.max; }
  set amount(v: number) { this.waits = 0; this.gives = this.heedless = false; this.back.clear(); this.sprung = 0; this.angle = this.from = this.to = Math.min(1, Math.max(0, v)) * this.max; this.t = 1; this.still = 0; this.pose(); }
  /** Swings on by itself to so many degrees after a hand has let go. */
  coast(to: number, seconds: number): void { this.hand = null; this.go(Math.min(this.max, Math.max(0, to)), seconds); }
  noise(what: 'take' | 'open' | 'close' | 'locked'): void { this.rings(what === 'locked' ? 'try' : what); }
  /** From the hinge along the shut leaf to its lock, in the world; and the way it opens, square to it. */
  get frame(): { hinge: Vector3; along: Vector3; into: Vector3 } {
    const q = this.object.parent!, hinge = q.localToWorld(this.object.position.clone()), a = this.rest, along = new Vector3(Math.cos(a), 0, -Math.sin(a)).transformDirection(q.matrixWorld), b = a + this.way * Math.PI / 2, into = new Vector3(Math.cos(b), 0, -Math.sin(b)).transformDirection(q.matrixWorld); return { hinge, along, into };
  }
  /** Beside its swing where it comes towards him, on the side of the lock; else right before it. */
  stand(from: Vector3): { at: Vector3; facing: number; hand: 'left' | 'right' } {
    const { along, into } = this.frame, near = this.towards(from), side = near ? 1 : -1, at = this.position.clone().addScaledVector(into, side * (near ? 0.7 : 0.55)).addScaledVector(along, near ? this.width * 0.32 : this.width * 0.1); at.y = this.position.y; const fx = -into.x * side, fz = -into.z * side, right = along.x * -fz + along.z * fx > 0; // is the lock to his right, as he faces it?
    return { at, facing: Math.atan2(fx, -fz) / RAD, hand: near ? (right ? 'left' : 'right') : right ? 'right' : 'left' };
  }
  /** Where one stands with the knob within reach of his arm while the leaf is that far open, and which way he is turned: beyond its end where it swings on his side, so that it never touches him; else before the doorway while it is shut, and in it when it stands open. `near`: he is on the side it swings to (`towards`). */
  within(near: boolean, amount: number, hand: 'left' | 'right'): { at: Vector3; facing: number } {
    const { hinge, along, into } = this.frame, y = this.position.y, place = (x: number, z: number): Vector3 => hinge.clone().addScaledVector(along, x).addScaledVector(into, z).setY(y), a = amount * this.max * RAD, far = this.width - 0.066, k = place(Math.cos(a) * far, Math.sin(a) * far);
    const w = this.width, right = (along.x * into.z - along.z * into.x) * (near ? 1 : -1) > 0, lock = (hand === 'right') === right /* with the hand on the side of the lock: he pushes it shut */, k3 = amount * amount * (3 - 2 * amount), at = near ? (lock ? place(w * 0.7, 0.46).lerp(place(Math.cos(1.62) * (w + 0.26), Math.sin(1.62) * (w + 0.26)), k3) : place(Math.cos(0.52 + amount * 0.74) * (w + 0.24), Math.sin(0.52 + amount * 0.74) * (w + 0.24))) : place(w * 0.7, -0.44).lerp(place(w * 0.42, far * 0.55), k3), u = Math.min(1, amount * 1.6), straight = near ? into.clone().negate() : into, line = k.sub(at).setY(0).normalize(), h = Math.atan2(line.x, -line.z) + (hand === 'left' ? 0.32 : -0.32), f = new Vector3(Math.sin(h), 0, -Math.cos(h)).multiplyScalar(u).addScaledVector(straight, 1 - u + 0.02);
    return { at, facing: Math.atan2(f.x, -f.z) / RAD };
  }
  /** Where somebody stands who holds it open for others: at the end of the open leaf, out of their way, half turned to them. `next`: where he goes from here on his way there, round the end of the leaf; a door that opens away from him leads him through the doorway first. */
  holds(from: Vector3, amount = 1): { at: Vector3; facing: number; away: boolean; next(p: Vector3): Vector3 } {
    const { hinge, along, into } = this.frame, y = this.position.y, on = (a: number, r: number): Vector3 => hinge.clone().addScaledVector(along, Math.cos(a) * r).addScaledVector(into, Math.sin(a) * r).setY(y), a = amount * this.max * RAD, c = Math.cos(a), n = Math.sin(a), far = Math.hypot(this.width + 0.3, 0.2), end = a + Math.atan2(0.2, this.width + 0.3), at = on(end, far), f = into.clone().multiplyScalar(-0.8 * c - 0.6 * n).addScaledVector(along, 0.8 * n - 0.6 * c); let through = this.towards(from); const away = !through;
    const next = (p: Vector3): Vector3 => { const x = (p.x - hinge.x) * along.x + (p.z - hinge.z) * along.z, z = (p.x - hinge.x) * into.x + (p.z - hinge.z) * into.z; if (!through) { if (z < this.width + 0.12) return on(Math.PI / 2, z + 0.4).addScaledVector(along, this.width * 0.62); through = true; } const now = Math.atan2(z, x); return Math.abs(end - now) < 0.45 ? at : on(now + Math.sign(end - now) * 0.4, far); };
    return { at, facing: Math.atan2(f.x, -f.z) / RAD, away, next };
  }
  grip(from: Vector3, out: Grip, amount = this.amount): Grip {
    const { hinge, along, into } = this.frame, a = amount * this.max * RAD, c = Math.cos(a), n = Math.sin(a), ux = along.x * c + into.x * n, uz = along.z * c + into.z * n, nx = -along.x * n + into.x * c, nz = -along.z * n + into.z * c; // the leaf as it stands, and the way out of the face that opened first
    const far = this.width - 0.066, kx = hinge.x + ux * far, kz = hinge.z + uz * far, s = (out.face ??= (from.x - hinge.x) * nx + (from.z - hinge.z) * nz >= 0 ? 1 : -1); out.at.set(kx + nx * s * 0.075, hinge.y + 0.98, kz + nz * s * 0.075); out.palm.set(-nx * s, -0.12, -nz * s); out.fingers.set(-nx * s * 0.35 - ux * 0.12, 0.5, -nz * s * 0.35 - uz * 0.12); out.shape = 'knob'; return out;
  }
  private pose(): void {
    const t = this.struck, bends = t < 0 ? 0 : Math.max(-0.6, Math.exp(-t * 8) * Math.sin(t * 34) * 6.5); // the leaf gives under the boot and springs back against its frame
    this.object.rotation.y = this.rest + this.way * (this.angle + this.sprung + bends) * RAD + Math.sin(this.rattle * 60) * this.rattle * 0.02;
  }
  private go(to: number, seconds: number): Done {
    this.waits = 0; this.gives = this.heedless = false; this.back.clear(); this.sprung = 0; this.from = this.angle; this.to = to; this.takes = Math.max(0.05, seconds); this.t = this.gone || Math.abs(to - this.angle) < 0.5 ? 1 : 0;
    const self = this;
    return { get done() { return self.t >= 1; } };
  }
  /** Its house has been taken away: nobody waits for it any longer. */
  end(): void { this.gone = true; this.t = 1; (this.g.world as World).doors.delete(this); }
  private gone = false;
  /** Opens it over some seconds; `share` 1 is wide open. A locked door only rattles. */
  open(seconds = 1.1, share = 1): Done {
    timed('open', seconds); if (!Number.isFinite(share)) fail('door.open', `the share is ${share}`, 'give 0 for shut to 1 for wide open: door.open(1.2, 0.5).');
    if (this.locked) { this.try(); this.g.log(`door.open(): it is locked and stays shut (set door.locked = false first, or kick() it)`); return { done: true }; }
    this.rings(seconds > 1.6 ? 'creak' : 'open');
    return this.go(this.max * share, seconds);
  }
  close(seconds = 0.9): Done { timed('close', seconds); this.rings(seconds < 0.35 ? 'slam' : 'close'); return this.go(0, seconds); }
  toggle(): Done { return this.angle > 8 ? this.close() : this.open(); }
  /** Rattles the handle of a locked door. */
  try(): void { this.rings('try'); }
  knock(): void { this.rings('knock'); }
  /** One kick. True when the door has burst open. */
  kick(): boolean {
    if ((this.strength <= 0 && this.locked) || (this.locked && (this.hold = Math.max(0, this.hold - 1)) > 0)) { this.rings('kick'); return false; }
    this.rings('burst'); if (this.locked) this.broken = true;
    this.locked = false; this.burst = 1;
    this.rings('slam in');
    this.go(this.max, 0.22);
    return true;
  }
  // ---- on another copy of the run (core/link.ts)
  /** Degrees it stands open. */
  static readonly SHAPE: Shape = SHAPES.door;
  take(): number[] { return [this.angle]; }
  give(n: readonly number[]): void { if (n[0]! > 1) this.sprung = 0; this.angle = this.from = this.to = Math.max(0, n[0]!); this.t = 1; this.burst = 0; this.pose(); }
  /** What was heard of it, in this order. */
  private readonly did = new Tally<Noise>();
  facts() { return { did: this.did.facts(), locked: this.bolt ? 1 : 0, broken: this.broken ? 1 : 0, holds: this.hold }; }
  learn(f: ReturnType<Door['facts']>): void { for (const x of this.did.learn(f.did)) this.heard(x); this.bolt = !!f.locked; this.broken = !!f.broken; this.hold = f.holds; }
  private rings(x: Noise): void { this.did.add(x); this.heard(x); }
  private heard(x: Noise): void {
    const p = this.position; if (x === 'take') { sfx(this.g, 'door_handle', p, 0.35); return; } if (x === 'try') { this.rattle = 0.5; sfx(this.g, 'door_handle', p); return; } if (x === 'knock') { sfx(this.g, 'knock_door', p); maybe(() => this.g.sound.contact('hit', 'wood', p, 0.5)); return; }
    if (x === 'kick' || x === 'burst') { this.g.cam.shake(x === 'kick' && this.full ? 1.8 : 1.1); sfx(this.g, 'knock_pound', p, 1.4); maybe(() => this.g.sound.contact('hit', 'wood', p, 1)); if (x === 'kick') { this.rattle = 0.5; if (this.full) this.scarred(); return; } const at = this.object.localToWorld(new Vector3(this.width - 0.03, 1, 0)); maybe(() => { this.g.fx.burst('splinters', at, { size: 0.5 }); this.g.fx.burst('dust', at, { size: 0.6 }); }); return; }
    if (x === 'slam in') { sfx(this.g, 'door_slam', p, 1.5); return; } sfx(this.g, NOISES[x], p);
  }

  /** It has held, but not without a trace: it stands two fingers wide out of its frame, the wood at the lock is torn, and chips of it lie on the ground. */
  private scarred(): void {
    this.sprung = Math.min(5.4, this.sprung + 3.2); this.struck = 0; (this.scars ??= this.scar()).visible = true; this.pose(); this.object.updateWorldMatrix(true, true);
    const at = this.object.localToWorld(new Vector3(this.width - 0.02, 0.97, 0)); maybe(() => { this.g.fx.burst('splinters', at, { size: 0.4 }); this.g.fx.burst('dust', at, { size: 0.45 }); });
  }
  step(dt: number): void {
    if (this.struck >= 0) { this.struck += dt; if (this.struck > 0.7) this.struck = -1; this.pose(); }
    if (this.rattle > 0) { this.rattle = Math.max(0, this.rattle - dt * 1.6); this.pose(); }
    if (this.hand) return;
    if (follows(this.g)) { for (const me of playersOf(this.g) as readonly any[]) this.leads(me, dt); return; } // it stands where it is said to stand
    if (this.t >= 1) { this.giveWay(dt); return; }
    const opens = this.to > this.from && !this.burst, inWay = opens && !this.heedless && this.retreat();
    const t = Math.min(1, this.t + dt / this.takes), e = this.burst ? t : t * t * (3 - 2 * t), next = this.from + (this.to - this.from) * e;
    if (!this.burst && !this.heedless) { // it pushes whoever stands there aside, slowly, and never pins anybody to the wall
      const touch = this.blocked(next);
      if (touch === 2 || (this.gives && inWay)) {
        if (!opens) return; // shutting: it waits until the doorway is free
        // Its edge may be what he cannot get past: it goes back a little and waits until he is out of its swing. Against somebody behind it, or with no room to step back to, it comes to rest.
        if (inWay && this.waits > 1.4 && this.angle < 45) { this.heedless = true; this.gives = false; this.back.clear(); this.from = this.angle; this.t = 0; return; }
        this.gives = inWay && (this.waits += dt) < 1.5; if (inWay && touch) this.angle = Math.max(0, this.angle - 110 * dt);
        this.from = this.angle; this.t = this.gives ? 0 : 1; if (!this.gives) this.to = this.angle; this.pose(); return;
      }
      this.gives = false;
      if (touch === 1) { this.t = Math.min(1, this.t + (dt / this.takes) * 0.35); const k = this.t * this.t * (3 - 2 * this.t); this.angle = this.from + (this.to - this.from) * k; this.pose(); return; }
    }
    this.t = t; this.angle = next;
    if (t >= 1 && this.burst) { this.burst = 0; this.from = this.angle; this.to = this.max - 9; this.t = 0; this.takes = 0.5; } // bounces off the wall behind
    this.pose();
  }
  /** Where a point is, seen from the hinge: how far away, and at which degree of opening the leaf would point at it. */
  private seen(p: Vector3): { far: number; deg: number } | null {
    const h = this.object.getWorldPosition(V1), q = this.object.parent!; if (p.y < h.y - 1.6 || p.y > h.y + 2) return null;
    V2.copy(p); q.worldToLocal(V2).sub(this.object.position); const d = (Math.atan2(-V2.z, V2.x) - this.rest) * this.way / RAD;
    return { far: Math.hypot(V2.x, V2.z), deg: ((((d + 90) % 360) + 360) % 360) - 90 };
  }
  /** An open leaf gives way to whoever walks against it, to either side: nobody is ever shut in behind a door. But who can get round its edge is led there, or it would fall shut before his nose. */
  private giveWay(dt: number): void {
    if (this.angle < 2) return; const g = this.g as any, was = this.angle;
    const push = (p: Vector3) => {
      const s = this.seen(p), r = 0.312; if (!s || s.far < r + 0.01 || s.far > this.width + r) return; // right at the hinge nobody moves it
      const reach = Math.min(this.width, s.far), half = s.far <= this.width ? Math.asin(r / s.far) : Math.acos(Math.min(1, (s.far * s.far + reach * reach - r * r) / (2 * s.far * reach))), off = this.angle - s.deg, need = half / RAD - Math.abs(off); if (need <= 0) return;
      const max = 300 * dt; this.angle = Math.max(0, Math.min(this.max, this.angle + (off >= 0 ? 1 : -1) * Math.min(max, need)));
    };
    for (const me of playersOf(g) as readonly any[]) if (!me.vehicle && me.started && !this.leads(me, dt)) push(me.position);
    for (const p of (g.made?.get('people')?.all ?? []) as { position: Vector3; alive: boolean; trip?: unknown }[]) if (!wearerOf(g, p) && p.alive && p.trip && Math.abs(p.position.x - this.position.x) < 1.6 && Math.abs(p.position.z - this.position.z) < 1.6) push(p.position);
    if (this.angle === was) { this.still += dt; return; }
    if (this.still > 0.6) sfx(this.g, 'door_open_wood', this.position, 0.35); else if (this.angle < 1 && was >= 1) sfx(this.g, 'door_close_wood', this.position, 0.6);
    this.still = 0; if (this.angle < 1) this.angle = 0; this.from = this.to = this.angle; this.pose();
  }
  private still = 9;
  /**
   * Behind an open leaf one sees nothing but wood, and it looks like a shut door. Whoever walks at it there goes along it and round its edge, and it stays as it is. Who has no room to do so pushes it,
   * and so does who only brushes it, or does not get on. Somebody at another machine is led there; here it only waits for him.
   */
  private leads(me: any, dt: number): boolean {
    const s = this.angle > 45 && !me.vehicle && me.started ? this.seen(me.position) : null, far = !!me.far, w = far ? me.velocity : me.goes, l = w ? Math.hypot(w.x, w.z) : 0, was = this.led.get(me), off = s ? (s.deg - this.angle) * RAD : 0;
    if (!s || l < 0.3 || off <= 0 || off > 2.1 || s.far * Math.cos(off) > this.width + 0.12 || s.far * Math.sin(off) > 0.42) { this.led.delete(me); return false; }
    const h = this.object.getWorldPosition(V1), e = V2.set(1, 0, 0).transformDirection(this.object.matrixWorld), ex = e.x, ez = e.z, hx = h.x, hz = h.z, side = Math.sign((me.position.x - hx) * -ez + (me.position.z - hz) * ex) || 1, into = -(w.x * -ez + w.z * ex) * side / l; // how squarely he walks at it
    if (into < 0.5) { this.led.delete(me); return false; }
    const now = was ?? { free: this.roomAt(new Vector3(hx + ex * (this.width + 0.36) - ez * side * 0.12, me.position.y, hz + ez * (this.width + 0.36) + ex * side * 0.12), me.position), x: me.position.x, z: me.position.z, hangs: 0 }; this.led.set(me, now);
    if (Math.hypot(me.position.x - now.x, me.position.z - now.z) > 0.08) { now.x = me.position.x; now.z = me.position.z; now.hangs = 0; } else now.hangs += dt; if (!now.free || now.hangs > 0.7) return false;
    if (!far && !me.frozen) { const v = Math.min(2.3, Math.max(1, l)); me.velocity.x = ex * v; me.velocity.z = ez * v; } return true;
  }
  /** Whom it leads: whether there is room beyond its edge, where he has got to, and how long he has not got any further. */
  private readonly led = new Map<unknown, { free: boolean; x: number; z: number; hangs: number }>();
  /** Pulling a door open one takes a step back, out of its swing; who does not would be swept into the corner behind it. True as long as he is in its way. Whoever hides behind it stays there. */
  private retreat(): boolean { let any = false; for (const me of playersOf(this.g)) if (this.stepsBack(me)) any = true; return any; }
  private stepsBack(me: any): boolean {
    if (me.vehicle || !me.started || me.frozen || !this.towards(me.position)) { this.back.delete(me); return false; }
    const s = this.seen(me.position), R = this.width + 0.33, inside = !!s && s.deg > -12 && s.deg < this.max - 6 && s.far < R - 0.05;
    let to = this.back.get(me); if (!to) {
      if (!inside) return false;
      // straight away from the hinge if there is room, else to the nearest free place round the leaf
      const h = this.object.getWorldPosition(new Vector3()), base = this.rest + Math.atan2(-this.object.parent!.matrixWorld.elements[2], this.object.parent!.matrixWorld.elements[0]), at = (deg: number) => { const a = base + this.way * deg * RAD; return new Vector3(h.x + Math.cos(a) * R, me.position.y, h.z - Math.sin(a) * R); };
      const from = Math.max(8, Math.min(86, s!.deg)), list = Array.from({ length: 13 }, (_, i) => from + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 13).filter((d) => d > 2 && d < 92).map(at);
      to = list.find((q) => this.roomAt(q, me.position)); if (!to) return false; this.back.set(me, to);
    }
    const x = to.x - me.position.x, z = to.z - me.position.z, l = Math.hypot(x, z), v = Math.min(2.3, l * 9) / (l || 1); me.velocity.x = x * v; me.velocity.z = z * v; // as a step: the legs move, and walls still stop him
    return inside;
  }
  private readonly back = new Map<unknown, Vector3>();
  /** How long somebody has been in its way, and whether it is waiting for him to get out of it. */
  private waits = 0;
  /** He was asked to step back and could not, for there is no room: now it opens all the same, past him. Before that a small bathroom could hold somebody for ever who stood behind its door. */
  private heedless = false;
  private gives = false;
  /** Room for a body there, and nothing between. */
  private roomAt(p: Vector3, from: Vector3): boolean {
    const w = this.g.world, d = V1.subVectors(p, from).setY(0), l = d.length(); d.divideScalar(l || 1);
    for (const h of [0.35, 0.9, 1.5]) if (w.ray(V2.copy(from).setY(from.y + h), d, l + 0.27, { ignore: [this.solid], people: false })) return false;
    const b = { position: p.clone(), velocity: new Vector3(), radius: 0.27, height: 1.78 }; for (let i = 0; i < 2; i++) w.walk(b, 1 / 60);
    return Math.hypot(b.position.x - p.x, b.position.z - p.z) < 0.03 && Math.abs(b.position.y - p.y) < 0.2;
  }
  /** Does this way lead through the doorway within the next two metres? */
  crossed(from: Vector3, way: readonly Vector3[]): boolean {
    const [s, t] = this.sides, P = this.position; let nx = t.x - s.x, nz = t.z - s.z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    let a = from, left = 2; for (const b of way) {
      const p = (a.x - P.x) * nx + (a.z - P.z) * nz, q = (b.x - P.x) * nx + (b.z - P.z) * nz;
      if (p * q < 0 || (q === 0 && p !== 0)) { const k = p / (p - q), x = a.x + (b.x - a.x) * k - P.x, z = a.z + (b.z - a.z) * k - P.z; if (Math.abs(z * nx - x * nz) < this.width / 2 + 0.15 && Math.abs(a.y - P.y) < 1.2) return true; }
      if ((left -= Math.hypot(b.x - a.x, b.z - a.z)) < 0) return false; a = b;
    }
    return false;
  }
  /** Does it swing towards somebody standing there? One pulls it open with a quick step back. */
  towards(p: Vector3): boolean { const at = (k: number) => Math.hypot(this.sides[k].x - p.x, this.sides[k].z - p.z); return (at(1) < at(0)) === this.toHigh; }
  /** 0 free, 1 the leaf touches somebody who plays, 2 it would squeeze them. */
  private blocked(next: number): 0 | 1 | 2 { let most: 0 | 1 | 2 = 0; for (const me of presentOf(this.g)) { const b = me.vehicle ? 0 : this.meets(me.position, next); if (b > most) most = b; } return most; }
  private meets(me: Vector3, next: number): 0 | 1 | 2 {
    const sign = Math.sign(next - this.angle) * this.way, p = new Vector3().copy(me); if (!sign) return 0; // the last bit of the way, too small to count
    this.object.worldToLocal(p);
    if (p.y < -1.6 || p.y > 2 || p.x < -0.05 || p.x > this.width + 0.2 || -p.z * sign < -0.02 || -p.z * sign > 0.31) return 0;
    if (-p.z * sign < 0.2 || p.x < 0.36) return 2;
    // It pushes only as long as there is room behind them: nobody is ever squeezed against a wall.
    const w = this.g.world, from = new Vector3(), push = new Vector3(0, 0, -sign).transformDirection(this.object.matrixWorld).setY(0).normalize(), dir = new Vector3();
    for (const a of [0, 0.7, -0.7]) for (const h of [0.45, 1.2]) if (w.ray(from.copy(me).setY(me.y + h), dir.set(push.x * Math.cos(a) + push.z * Math.sin(a), 0, push.z * Math.cos(a) - push.x * Math.sin(a)), 0.4, { ignore: [this.solid], people: false })) return 2;
    return 1;
  }
}
/** Else its leaf would be nowhere, and whoever waits for it would wait for ever. */
function timed(what: string, seconds: number): void { if (!Number.isFinite(seconds)) fail(`door.${what}`, `it is to take ${seconds} seconds`, `give a number of seconds: door.${what}(1.2).`); }
export type { MeshStandardMaterial };
