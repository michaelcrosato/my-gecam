import { CanvasTexture, Color, Group, LinearFilter, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Vehicle } from '../contract.ts';
import type { GameRun } from '../core/game.ts';
import { Random } from '../core/random.ts';
import type { People, Person } from '../people/index.ts';
import type { Player } from '../action/player.ts';
import { FACE, type Ink, romText } from '../ui/lettering.ts';
import { DISPLAY } from '../ui/rom.ts';
import type { Vehicles } from '../vehicles/index.ts';
import { unnumbered } from '../core/link.ts';
import { WEARS } from '../vehicles/wear.ts';
import { expose, haunt, type Haunt } from './ghostly.ts';
import type { Mate, Round } from './round.ts';
import type { TrackShape } from './track.ts';

const { float, length, smoothstep, texture, uniform, uv, vec3, vec4 } = TSL as any;

/**
 * One frame of a player. On foot: feet, speed, heading and pitch in degrees, how low he is; in a vehicle: its place, speed, attitude as a quaternion times 100, the
 * angle of its front wheels. `area` counts how often he was put somewhere else: nobody slides there.
 */
const X = 0, V = 3, A = 6, D = 9, E = 10, FLAGS = 11, AREA = 12, SIZE = 13;
const F = { rides: 1, light: 2, aims: 4, flies: 8, down: 16, brakes: 32 } as const;
export const SHAPE: TrackShape = { pos: [X, X + 1, X + 2], vel: [V, V + 1, V + 2], angles: [A, A + 1], steps: [FLAGS], area: AREA, snap: 4, carry: (s) => !!(s[FLAGS] & F.rides), lead: [A, A + 1, A + 2, D] };
/** In something this page does not know: his name goes about without him. */
const ELSE = 'something else';
/** What he looks like: said once, and again when it changes. */
interface Look { as: string | null; ride: string | null; hand: string | null; torch: string | null; films: boolean }
/** What makes him another figure. What he holds does not: that changes in his hands. */
const figureOf = (l: Look): string => l.ride ?? l.as ?? '';
/** Kinds of things players carry about: weapons, lamps, cameras (`data.hold` in the library). */
const CARRIED = /^(pistol|long|ball|torch|club|camera)$/;
/** So many figures are kept for each player: on foot, in his car, and one more. */
const KEPT = 3;

interface Figure {
  readonly object: Object3D;
  /** Metres from what is sent of him up to where his name stands. */
  readonly tall: number;
  /** His name appears this far from the lens. */
  readonly from: number;
  /** Metres one sees of him from behind. */
  readonly size: number;
  /** `there`: whether he is, 0..1, while he comes and goes. `share`: how much of the picture's points are his. */
  show(s: readonly number[], dt: number, there: number, share: number): void;
  /** Not to be seen at the moment. */
  hide(): void;
  /** He holds something else. */
  holds?(look: Look): void;
  remove(): void;
}
/** What a ghost can be copied from: an aircraft, a boat, or the model of one. */
interface Craft { readonly object: Object3D; readonly craft?: { readonly root: Object3D }; readonly gone?: boolean }
const at = new Vector3(), speed = new Vector3(), turn = new Quaternion(), eye = new Vector3(), back = new Matrix4();
/** Lamps of a ghost and his name shine with the same strength whatever the light: a share of what the film can hold. */
const film = uniform(1), lit = uniform(0).onObjectUpdate(({ object }: any) => object.userData.lit ?? 0);
/** So much of a ghost is there. Far away more of him: what is a few lines high hides nothing, and half of it nobody would find. */
const HALF = 0.52, FAR = 0.9;

/** On foot, in a body of the library that nobody in the game knows of. */
class Walker implements Figure {
  readonly object: Object3D; readonly tall: number; readonly from = 4; readonly size = 1.7;
  private p: Person; private look: Look; private lamp: Mesh; private g: GameRun; private h: Haunt;
  /** What he has had in his hands so far: however often he changes, nothing is made twice. */
  private things = new Map<string, Object3D>();
  constructor(g: GameRun, look: Look, id: string, h: Haunt, n: number) {
    this.g = g; this.look = look; this.h = h; const p = (this.p = (g.people as unknown as People).apart(id, `ghost ${n}`, new Random(n + 7))); this.object = p.object; this.tall = p.body.proto.height + 0.22;
    p.tint = h.tint; this.holds(look);
    // His lamp lights nothing here, but one sees it burn, and it blinds whoever he looks at.
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }) as any, o = (this.lamp = new Mesh(new PlaneGeometry(0.16, 0.16), m)); m.colorNode = vec4(0, 0, 0, 1); m.emissiveNode = vec3(2.6, 2.4, 2.05).mul(film); m.opacityNode = lit.mul(smoothstep(0.5, 0.12, length(uv().sub(0.5)))); o.name = 'lamp'; o.frustumCulled = false; o.userData.rays = o.userData.solid = false; g.scene.add(o);
  }
  /** Weapon, lamp or camcorder: in his hands at once, and as much of a ghost as he is. */
  holds(look: Look): void {
    const { p, g } = this, camera = look.films && !look.hand ? ['camcorder', 'camcorder_90s'].find((c) => holdable(g, c)) ?? null : null; this.look = look; p.hold(null); p.hold(null, 'left'); p.lull();
    for (const [what, hand] of [[look.hand ?? camera, 'right'], [look.torch, look.hand || camera ? 'left' : 'right']] as const) if (what) try {
      const had = this.things.get(what); had?.position.set(0, 0, 0); had?.quaternion.identity(); p.hold(had ?? what, hand); this.things.set(what, p.holding(hand)!);
    } catch { /* he has it, and here nobody can tell how to hold it */ }
    if (camera) p.act('film', { loop: true }); p.ghost = Math.max(0.001, p.ghost);
  }
  show(s: readonly number[], dt: number, there: number, share: number): void {
    const { p, look } = this, f = s[FLAGS]; p.ready = f & F.aims || (f & F.light && look.torch) ? 1 : look.hand ? 0.35 : 0;
    p.drive({ position: at.set(s[X], s[X + 1], s[X + 2]), heading: s[A], pitch: s[A + 1], velocity: speed.set(s[V], s[V + 1], s[V + 2]), crouch: s[D] > 0.5 ? 1 : 0, grounded: !(f & F.flies), aiming: !!(f & F.aims) }, dt); p.step(dt); p.frame(dt); p.breath = this.h.breath ?? 0; p.ghost = Math.max(0.001, share);
    const { lamp } = this, on = !!(f & F.light) && there > 0; lamp.visible = on; if (!on) return; const h = (s[A] * Math.PI) / 180, t = (s[A + 1] * Math.PI) / 180, e = this.g.engine.eye; speed.set(Math.sin(h) * Math.cos(t), Math.sin(t), -Math.cos(h) * Math.cos(t));
    p.eye(lamp.position).addScaledVector(speed, 0.24); lamp.quaternion.copy(e.quaternion); const k = Math.max(0, speed.dot(eye.subVectors(e.position, lamp.position).normalize())); lamp.userData.lit = there * (0.25 * k + 0.75 * k ** 6);
  }
  hide(): void { this.object.visible = this.lamp.visible = false; }
  remove(): void { this.lamp.removeFromParent(); this.p.remove(); free(this.object); free(this.lamp); }
}
/** Is there such a thing in this page, and can it be held? */
const holdable = (g: GameRun, id: string): boolean => { const { items } = g.assets.source; return Object.hasOwn(items, id) && !!items[id]!.data?.hold && g.assets.has(id); };
/** What a figure that will not come back holds on the card for himself: his joints, and shapes that are nobody else's. */
const free = (root: Object3D): void => root.traverse((o) => { const m = o as Mesh & { skeleton?: { dispose(): void } }; m.skeleton?.dispose(); if (m.isMesh && m.geometry instanceof PlaneGeometry) { m.geometry.dispose(); (m.material as MeshStandardMaterial).dispose(); } });

/** A car: the same model as it stands in the library, all in one, its wheels turning. */
class Rolling implements Figure {
  readonly object = new Group(); readonly tall: number; readonly from = 14; readonly size = 1.8;
  private wheels: { hub: Group; front: boolean; r: number }[] = [];
  private lamps: { head: Mesh[]; tail: Mesh[] } = { head: [], tail: [] };
  private rolled = 0;
  constructor(g: GameRun, look: string, h: Haunt) {
    const kit = (g.vehicles as unknown as Vehicles).fleet.kit(look), { object } = this; object.name = 'ghost'; if (!kit) { this.tall = 1.6; return; }
    const P = kit.model.parts, d = kit.data, T = kit.model.tex, metal = new MeshStandardMaterial({ map: T.paint ?? null, color: 0x909090 }), rest = new MeshStandardMaterial({ map: T.color ?? null }), add = (name: string, m: MeshStandardMaterial, to: Object3D = object): Mesh | null => { const geo = P.get(name); if (!geo) return null; const o = new Mesh(geo, m); to.add(o); return o; };
    add('paint', metal); add('shell', rest);
    for (const [k, w] of Object.entries(d.wheels as unknown as Record<string, [number, number, number] | undefined>)) { if (!w || !/^[fr][lr]?$/.test(k)) continue; const hub = new Group(), side = new Group(), name = k[0] === 'r' && P.has('wheel_rear') ? 'wheel_rear' : 'wheel'; hub.position.set(...w); hub.rotation.order = 'YXZ'; if (k[1] === 'r') side.rotation.y = Math.PI; hub.add(side); add(name, rest, side); object.add(hub); this.wheels.push({ hub, front: k[0] === 'f', r: Math.max(0.2, w[1]) }); }
    for (const [name, of] of [['lamp_head', this.lamps.head], ['lamp_tail', this.lamps.tail], ['lamp_brake', this.lamps.tail]] as const) { const o = add(name, new MeshStandardMaterial()); if (o) of.push(o); }
    this.tall = d.body.hi[1] + 0.5; g.scene.add(object); haunt(object, h, 3.2);
    // Nobody sees his colours, but where his lamps are everybody does.
    for (const [list, [r, y, b]] of [[this.lamps.head, [1, 0.93, 0.8]], [this.lamps.tail, [1, 0.08, 0.05]]] as const) for (const o of list) { const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }) as any; m.colorNode = vec4(0, 0, 0, 1); m.emissiveNode = vec3(r, y, b).mul(film); m.opacityNode = lit; o.material = m; o.visible = true; o.userData.rays = o.userData.solid = false; }
  }
  show(s: readonly number[], dt: number): void {
    const o = this.object, f = s[FLAGS]; o.position.set(s[X], s[X + 1], s[X + 2]); o.quaternion.copy(turn.set(s[A], s[A + 1], s[A + 2], s[D]).normalize());
    const v = -(speed.set(s[V], s[V + 1], s[V + 2]).applyQuaternion(turn.invert()).z); this.rolled += v * dt;
    for (const w of this.wheels) w.hub.rotation.set(-this.rolled / w.r, w.front ? (-s[E] * Math.PI) / 180 : 0, 0);
    for (const m of this.lamps.head) m.userData.lit = f & F.light ? 0.75 : 0; for (const m of this.lamps.tail) m.userData.lit = f & F.brakes ? 0.95 : f & F.light ? 0.4 : 0;
  }
  hide(): void { this.object.visible = false; }
  remove(): void { this.object.removeFromParent(); }
}

/** An aircraft or a boat: a copy of one that is here, see `Ghosts.craft`. */
class Flying implements Figure {
  readonly object: Object3D; readonly tall: number; readonly from = 30; readonly size = 4;
  constructor(g: GameRun, own: Craft, h: Haunt) {
    const from = own.object, out = (this.object = new Group()); out.name = 'ghost'; this.tall = 2.6; from.updateWorldMatrix(true, true); back.copy(from.matrixWorld).invert();
    // As it stands at this moment, every piece where it is: rudders and flaps of a ghost do not move, and his propeller is a disc that nobody sees anyway.
    const walk = (o: Object3D): void => { if (!o.visible) return; const m = o as Mesh; if (m.isMesh && !(m as any).isInstancedMesh && !(m as any).isSkinnedMesh) { const c = new Mesh(m.geometry, m.material); c.matrixAutoUpdate = false; c.matrix.multiplyMatrices(back, m.matrixWorld); out.add(c); } o.children.forEach(walk); };
    walk(own.craft?.root ?? own.object); g.scene.add(out); haunt(out, h, 7);
  }
  show(s: readonly number[]): void { this.object.position.set(s[X], s[X + 1], s[X + 2]); this.object.quaternion.set(s[A], s[A + 1], s[A + 2], s[D]).normalize(); }
  hide(): void { this.object.visible = false; }
  remove(): void { this.object.removeFromParent(); }
}

/**
 * His name, in the letters the camera itself writes with, as high as a small line of it wherever he is, and below it a bar in his seat's colour: tape cannot hold coloured letters. Something
 * solid in front of him hides it as well.
 */
class Tag {
  readonly mesh: Mesh;
  private wide: number; private lines: number;
  constructor(g: GameRun, name: string, color: string) {
    const tape = g.engine.view.model.tape, label = [...name.replace(/\s+/g, ' ').trim()].slice(0, 16).join('') || '?', high = 54, pen = new OffscreenCanvas(8, 8).getContext('2d')! as unknown as Ink; pen.font = `700 32px ${FACE.broadcast}`; // on film as its subtitles are
    const width = Math.ceil(tape ? [...label].length * DISPLAY.w * 2.25 + 12 : pen.measureText(label).width + 16), canvas = new OffscreenCanvas(width, high), c = canvas.getContext('2d')! as unknown as Ink;
    if (tape) romText(c, { rom: DISPLAY, dx: 2, dy: 2 }, label, 6, 3); else { c.font = pen.font; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 8; c.strokeStyle = '#100b07'; c.fillStyle = '#fff6e2'; c.strokeText(label, 8, 21); c.fillText(label, 8, 21); }
    c.fillStyle = '#050505'; c.fillRect(4, 42, width - 8, 11); c.fillStyle = color; c.fillRect(6, 44, width - 12, 7);
    const t = new CanvasTexture(canvas as unknown as HTMLCanvasElement); t.colorSpace = SRGBColorSpace; t.generateMipmaps = false; t.minFilter = LinearFilter; const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }) as any, p = texture(t, uv());
    m.colorNode = vec4(0, 0, 0, 1); m.emissiveNode = p.rgb.mul(tape ? 0.9 : 1.5).mul(film); m.opacityNode = p.a.mul(lit).mul(float(0.92));
    this.wide = width / high; this.lines = tape ? 30 : 34; this.mesh = new Mesh(new PlaneGeometry(1, 1), m); this.mesh.name = 'name'; this.mesh.frustumCulled = false; this.mesh.userData.rays = this.mesh.userData.solid = false; g.scene.add(this.mesh);
  }
  show(g: GameRun, p: Vector3, from: number, there: number): void {
    const e = g.engine.eye, far = e.position.distanceTo(p), high = 2 * far * Math.tan((g.engine.view.settings?.fov ?? 0.9) / 2) * 0.75 * (this.lines / 480); // so many lines of the picture
    this.mesh.position.copy(p).setY(p.y + high * 0.5); this.mesh.quaternion.copy(e.quaternion); this.mesh.scale.set(high * this.wide, high, 1);
    const k = Math.min(1, Math.max(0, (far - from) / (from * 0.4))) * Math.min(1, Math.max(0, (900 - far) / 300)); this.mesh.userData.lit = k * there; this.mesh.visible = k * there > 0.02;
  }
  remove(): void { this.mesh.removeFromParent(); }
}

interface Shown {
  look: Look; figure: Figure | null; tag: Tag; haunt: Haunt; there: number;
  /** Everything he has been so far: he may get into his car and out of it again. */ kept: Map<string, Figure | null>;
  /** What he says he looks like now, until there is time for it; and when somebody was last built for him. */ next: Look | null; built: number;
  /** He has not said yet what he looks like. */ guess: boolean;
}

/** The other players of a ghost race in this copy's world, and what this one's player tells the others. */
export class Ghosts {
  private g: GameRun; private round: Round;
  private all = new Map<number, Shown>();
  /** What was said last of how he looks; somebody has asked since; and when that was last answered, and looked at at all. By the round's clock: the world of whoever is done stands still, and he is still seen. */
  private said = ''; private asked = false; private answered = -Infinity; private looked = -Infinity;
  private was = { at: new Vector3(NaN, 0, 0), t: 0, area: 0, rides: null as Vehicle | null, q: new Quaternion() };
  constructor(g: GameRun, round: Round) {
    this.g = g; this.round = round; round.follow(SHAPE, SIZE); const mine = this.read(this.look());
    // All of them stand there before the first picture, or their shaders would be built in the middle of the race. They look as the player himself does, or as `body` says of each, until they say otherwise.
    for (const p of round.players) if (p.id !== round.me) this.all.set(p.id, this.make(p, this.player?.person ? mine : { ...mine, as: this.body(p.id) }));
    if (!mine.ride) this.rack = this.shelf(); g.engine.use('ghosts', this, 12); round.say({ k: 'who' }); this.tell();
  }
  /** Everything somebody here may take into his hands is drawn once with the first pictures, unseen: in the middle of the race the card would stop for it. */
  private rack: Group | null = null;
  private shelf(): Group | null {
    const { g } = this, all = Object.entries(g.assets.source.items).filter(([id, it]) => CARRIED.test(String(it.data?.hold)) && g.assets.has(id)), out = new Group(); if (!all.length) return null;
    for (const [id] of all) out.add(unnumbered(g, () => g.props.add(id, { solid: false, moves: false }))); out.name = 'ghosts of things'; g.scene.add(out); haunt(out, { share: 0, tint: new Color() }); return out;
  }
  private get player(): Player | null { return (this.g as any).made?.get('player') ?? null; }

  // ---- what this copy tells ---------------------------------------------------------------------------------------
  private look(): Look {
    const g = this.g, p = this.player, v = p?.vehicle as any, gun = (g as any).made?.get('weapons')?.current as { id: string } | null | undefined, holder = (g.cam as any).holder, torch = gun && /^torch/.test(gun.id) ? gun.id : p?.hasTorch && p.torch.at !== 'camera' ? 'torch' : null;
    return { as: (p?.person as unknown as Person | null)?.id ?? this.body(this.round.me), ride: v ? (v.flight ? `air ${v.id}` : 'helm' in v ? `sea ${v.id}` : (v.look as string)) : null, hand: gun && !/^torch/.test(gun.id) ? gun.id : null, torch, films: !v && !gun && !!holder?.own && g.engine.view.model.id !== 'cctv' };
  }
  /** Whose body somebody has who walks about without one: the game's choice, or an adult who is packed anyway, each player another one. */
  private body(n: number): string | null {
    const { items } = this.g.assets.source, own = this.g.spec.hub?.as; if (own) return own;
    const all = Object.keys(items).filter((id) => items[id].kind === 'person' && this.g.assets.has(id) && !items[id].data?.child && !items[id].data?.fur && !/creature/.test(id)); return all.length ? all[n % all.length]! : null;
  }
  /**
   * Says what he looks like when that is new, or when somebody has asked, but answers once a second at most. Every page asks when it begins: one that was loaded again, in the middle of the race or while it is
   * being counted down, has heard nothing of what was said before.
   */
  private tell(): void {
    const { now } = this.round; if (this.asked && !(now - this.answered < 1)) { this.asked = false; this.answered = now; this.said = ''; }
    const l = this.look(), said = JSON.stringify(l); if (said === this.said) return; this.said = said; this.round.say({ k: 'look', ...l });
  }

  /** Where he is and what he does, 30 times a second. */
  state(): number[] | null {
    const g = this.g, p = this.player; if (!p || (p as any).mode === 'none') return null; const { was } = this, v = p.vehicle as any, t = g.engine.tick, at_ = v ? v.position : p.position, vel = v ? v.velocity : p.velocity;
    // Put somewhere else, into a car or out of one: there is no way in between.
    const far = at.copy(at_).sub(was.at).length(); if (v !== was.rides || far > 1.5 + (vel.length() + 3) * ((t - was.t) / 60) * 2) was.area = (was.area + 1) % 1000; was.at.copy(at_); was.t = t; was.rides = v; if (!(this.round.now - this.looked < 0.5)) { this.looked = this.round.now; this.tell(); }
    const moves = t !== this.stood; this.stood = t; const [vx, vy, vz] = moves ? [vel.x, vel.y, vel.z] : [0, 0, 0];
    if (!v) return [at_.x, at_.y, at_.z, vx, vy, vz, p.heading, p.pitch, 0, p.crouching ? 1 : 0, 0, (p.torch.on ? F.light : 0) | (p.aiming ? F.aims : 0) | (p.grounded ? 0 : F.flies) | (p.alive ? 0 : F.down), was.area];
    const q = turn.copy(v.object.quaternion); if (q.dot(was.q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); was.q.copy(q); // q and -q are the same attitude, but not the way between them
    return [at_.x, at_.y, at_.z, vx, vy, vz, q.x * 100, q.y * 100, q.z * 100, q.w * 100, v.steerAngle ?? 0, F.rides | (v.lights && v.lights !== 'off' ? F.light : 0) | (v.braking ? F.brakes : 0), was.area];
  }
  private stood = -1;

  // ---- what it shows of the others --------------------------------------------------------------------------------
  private make(who: Mate, look: Look): Shown {
    const h: Haunt = { share: 0, tint: new Color(who.color) }, figure = this.figure(look, h, who.id); return { look, haunt: h, figure, tag: new Tag(this.g, who.name, who.color), there: 0, kept: new Map([[figureOf(look), figure]]), next: null, built: -9, guess: true };
  }
  private figure(look: Look, h: Haunt, n: number): Figure | null {
    const g = this.g, items = g.assets.source.items; if (look.ride === 'air' || look.ride?.startsWith('sea ')) { const c = this.craft(look.ride); return c ? new Flying(g, c, h) : null; }
    if (look.ride) return look.ride === ELSE ? null : new Rolling(g, look.ride, h);
    const as = look.as && items[look.as]?.kind === 'person' && g.assets.has(look.as) ? look.as : this.body(n); return as ? new Walker(g, look, as, h, n) : null;
  }
  /** What a ghost in the air or on the water is a copy of: the aircraft the player flies himself, or one in his own world; a boat as it comes from the library, for on one that lies in his own world stands what he has put there, and it may not be drawn just now; that one only if the library has none. */
  private craft(ride: string): Craft | null {
    const { g } = this, { items } = g.assets.source, own = this.player?.vehicle as any, fleet = (g as any).made?.get('vehicles') as Vehicles | undefined; if (ride === 'air') return own?.flight ? own : (fleet?.flying as readonly Craft[] | undefined)?.find((a) => !a.gone) ?? null;
    const id = ride.slice(4); return Object.hasOwn(items, id) && items[id]!.kind === 'boat' && g.assets.has(id) ? { object: g.assets.get<{ scene: Object3D }>(id, 'boat').scene } : (fleet?.boats as readonly (Craft & Vehicle)[] | undefined)?.find((b) => b.id === id && !b.gone) ?? null;
  }
  /**
   * Another copy says what its player looks like, or asks. It is somebody else's page, and he can make it say anything: what counts is a person, a car or a thing for the hand that this page has.
   * It is done with the next picture, and nobody is built more often than every two seconds, whatever comes in.
   */
  heard(d: unknown, from: number): void {
    const m = d as Record<string, unknown>, s = this.all.get(from); if (m.k === 'who') this.asked = true; else if (m.k === 'look' && s) s.next = this.read(m);
  }
  private read(m: { [K in keyof Look]?: unknown }): Look {
    const { g } = this, { items } = g.assets.source, one = (v: unknown, kind: string): string | null => (typeof v === 'string' && Object.hasOwn(items, v) && items[v]!.kind === kind && g.assets.has(v) ? v : null), thing = (v: unknown): string | null => (typeof v === 'string' && holdable(g, v) ? v : null);
    const car = (v: string): string => { const [id, wear, more] = v.split('|'); return one(id, 'vehicle') && more === undefined && (wear === undefined || Object.hasOwn(WEARS, wear)) ? v : ELSE; };
    return { as: one(m.as, 'person'), ride: typeof m.ride !== 'string' ? null : m.ride.startsWith('air ') ? 'air' : m.ride.startsWith('sea ') ? (this.craft(m.ride) ? m.ride : ELSE) : car(m.ride), hand: thing(m.hand), torch: thing(m.torch), films: m.films === true };
  }
  private dress(s: Shown, n: number): void {
    const look = s.next!, key = figureOf(look); if (s.guess && key !== figureOf(s.look)) { s.figure?.remove(); s.figure = null; s.kept.clear(); } s.guess = false; // somebody he never was
    const had = s.kept.get(key); if (had === undefined && this.age - s.built < 2) return; s.next = null; if (JSON.stringify(look) === JSON.stringify(s.look)) return;
    s.look = look; s.figure?.hide(); if (had !== undefined) { s.figure = had; had?.holds?.(look); return; }
    if (s.kept.size >= KEPT) for (const [k, f] of s.kept) { f?.remove(); s.kept.delete(k); break; } // the one he has been first
    s.built = this.age; s.figure = null; try { s.figure = this.figure(look, s.haunt, n); } catch (e) { console.info(`Player ${n} cannot be shown as he says he looks.`, e); } s.kept.set(key, s.figure);
  }
  gone(id: number): void { const s = this.all.get(id); if (!s) return; for (const f of s.kept.values()) f?.remove(); s.tag.remove(); this.all.delete(id); }

  /** How much of him is shown, by how high he stands in the picture: half, and more from a tenth of it down. */
  private much(f: Figure | null, s: readonly number[]): number {
    if (!f) return HALF; const { eye: e, view } = this.g.engine, far = Math.hypot(s[X] - e.position.x, s[X + 1] - e.position.y, s[X + 2] - e.position.z), high = f.size / Math.max(0.1, 2 * far * Math.tan((view.settings?.fov ?? 0.9) / 2) * 0.75);
    return HALF + (FAR - HALF) * Math.min(1, Math.max(0, (0.1 - high) / 0.08));
  }

  private pictures = 0;
  /** Seconds of pictures. */
  private age = 0;
  frame(dt: number): void {
    this.age += dt; if (this.pictures++ < 3) return; // everything about them is built with the first ones, unseen
    this.rack?.removeFromParent(); this.rack = null; for (const [id, s] of this.all) if (s.next) this.dress(s, id);
    const { g, round } = this, light = g.engine.view.settings?.exposure ?? 1, seen = new Set<number>(), p = this.player, mine = p && (p as any).mode !== 'none' ? p.vehicle?.position ?? p.position : null; expose(light); film.value = 1 / Math.max(1e-6, light);
    for (const { who, s, quiet } of round.others()) {
      const o = this.all.get(who.id); if (!o) continue; seen.add(who.id); round.drawn(who.id, s[X], s[X + 1], s[X + 2]);
      // Whoever comes or goes does it softly. And nobody stands in the player's own body, where all of them begin: seen from outside that would be a man with six arms.
      o.there = Math.min(1, Math.max(0, o.there + (quiet > 1 || s[FLAGS] & F.down ? -dt : dt) * 2)); const f = o.figure, rides = o.look.ride ? 3 : 1, k = o.there * (mine ? Math.min(1, Math.max(0, (Math.hypot(s[X] - mine.x, s[X + 1] - mine.y, s[X + 2] - mine.z) / rides - 0.3) / 0.8)) : 1); o.haunt.share = k * this.much(f, s); o.haunt.breath = 1 / Math.max(1e-6, light); if (!!(s[FLAGS] & F.rides) !== !!o.look.ride) { f?.hide(); o.tag.mesh.visible = false; continue; } // his new looks are on their way
      if (f && k > 0) { f.object.visible = true; f.show(s, dt, k, o.haunt.share); } else f?.hide(); const tall = f?.tall ?? 1.9; o.tag.show(g, eye.set(s[X], s[X + 1] + (s[D] > 0.5 && !o.look.ride ? tall * 0.7 : tall), s[X + 2]), f?.from ?? 4, o.there);
    }
    for (const [id, o] of this.all) if (!seen.has(id)) { o.there = 0; o.figure?.hide(); o.tag.mesh.visible = false; }
    if (mine) round.drawn(round.me, mine.x, mine.y, mine.z);
  }
}
