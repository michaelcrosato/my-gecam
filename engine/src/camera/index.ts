import { Box3, type BufferGeometry, type InstancedMesh, Matrix4, type Mesh, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { CamPart, Game, Inset, Person, Place, PlayerPart, Route, Target, Vehicle } from '../contract.ts';
import { choose, fail, options } from '../core/errors.ts';
import { driverOf, looksOf, playersOf, plays, shared, turnOf } from '../core/seats.ts';
import { tongue } from '../core/tongue.ts';
import { type Eye } from '../engine.ts';
import { watched } from '../input/sets.ts';
import { LIGHT_QUALITY } from '../light/lighting.ts';
import { spans } from '../light/bvh/shapes.ts';
import { Lamp } from '../light/lamps.ts';
import { Blind } from '../render/blind.ts';
import { View } from '../render/view.ts';
import { HIDES, type Hides } from './faces.ts';
import { Fingers } from './fingers.ts';
import { bendOf, shareOf, type Slopes, slopes, straighten, widest } from './frame.ts';
import { Group, Party } from './group.ts';
import { Dropped, type Eyes, FILM, Held, Helicopter, type Holder, Mounted, Operator, placeOf, Stand, Trackside, type Turned, Walker } from './holders.ts';
import { type CameraId, type CameraModel, checked } from './models.ts';
import { HOLDS, type HoldId } from './motion.ts';
import { rate, type Shot } from './shot.ts';

export interface StampSpec { style: 'camcorder' | 'dashcam' | 'cctv' | 'bodycam'; corner?: 'tl' | 'tr' | 'bl' | 'br'; lines?: () => string[] }
/** Lumens and beam of the lamp each kind of camera carries. */
/** Degrees across that a camera on chest or head sees. */
const WORN = 70;
const TOP_LAMP: Record<string, [lm: number, angle: number, kelvin: number]> = { hi8: [300, 50, 3150], vhs: [340, 54, 3200], betacam: [800, 60, 3300], film16: [600, 52, 3200], film16color: [600, 52, 3200] };
const _at = new Vector3(), _size = new Vector3(), _back = new Quaternion(), _spot = new Vector3(), _way = new Matrix4(), _own = new Matrix4(), _box = new Box3(), _car = new Box3();
/** The parts of a body that are looked at when somebody asks whether any of it can be seen: those that stick out. */
const PARTS = ['head', 'chest', 'hips', 'leftUpperArm', 'rightUpperArm', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot'] as const;
/** How far a shape reaches, and many of it, as their corners and places are now: three.js measures both once. By what each was known then. */
const measured = new WeakMap<BufferGeometry | InstancedMesh, number>();
function boxOf(m: Mesh): Box3 {
  const g = m.geometry, n = spans(g), im = m as InstancedMesh; if (!g.boundingBox || measured.get(g) !== n) { g.computeBoundingBox(); measured.set(g, n); } /* the first time always: somebody may have measured it before its corners moved */ if (!im.isInstancedMesh) return g.boundingBox!;
  const k = (im.instanceMatrix.version * 65537 + im.count) * 8191 + n; if (!im.boundingBox || measured.get(im) !== k) { im.computeBoundingBox(); measured.set(im, k); } return im.boundingBox!;
}
/** How far a thing reaches in its own space. Its parts may move, come and go, so it is measured again when somebody asks; one of many parts not each time: a ship of four hundred once in a second. What is asked only to draw something over it has measures of its own: pictures are not taken in every run, and no rule may hear of them. */
type Extents = WeakMap<Object3D, { box: Box3; at: number; rest: number }>;
const extents: Extents = new WeakMap(), drawn: Extents = new WeakMap();
function extentOf(o: Object3D, tick: number, known: Extents): Box3 {
  let e = known.get(o); if (e && tick >= e.at && tick < e.at + e.rest) return e.box; if (!e) known.set(o, (e = { box: new Box3(), at: 0, rest: 1 })); const b = e.box.makeEmpty(); let n = 0; o.updateWorldMatrix(true, true); const own = _own.copy(o.matrixWorld).invert();
  const walk = (x: Object3D): void => { if (x !== o && !x.visible) return; /* itself it may be hidden until nobody looks: as large as it will be. What hangs in a hidden part is not drawn either */ const m = x as Mesh; if (m.isMesh && m.geometry?.attributes.position) { n++; const box = boxOf(m); if (!box.isEmpty()) b.union(_box.copy(box).applyMatrix4(_way.multiplyMatrices(own, m.matrixWorld))); } for (const c of x.children) walk(c); }; walk(o); if (b.isEmpty()) b.makeEmpty().expandByPoint(_spot.set(0, 0, 0)); e.at = tick; e.rest = Math.ceil(Math.max(1, n) / 8); return b;
}
const isTarget = (x: any): x is Target => !!x && !Array.isArray(x) && !(x instanceof Vector3) && (x.isObject3D || x.position instanceof Vector3);

/** A place that is a thing: what stands there goes along with it. */
const ridden = (at: Place, up: number): { o: Object3D; up: number } | null => ((at as Object3D | null)?.isObject3D ? { o: at as Object3D, up } : null);
const STILL = { yaw: 0, pitch: 0 };
/** A thing does not hide its own middle. */
const itself = (x: unknown): readonly unknown[] | undefined => (isTarget(x) && typeof (x as unknown as Vector3).x !== 'number' ? [x, (x as { object?: unknown }).object, seatOf(x)] : undefined);
/** What the camera asks of cars (vehicles/index.ts). */
interface Cabins { cabin?(p: Vector3): object | null; shows(car: object, from: Vector3, to: Vector3): boolean }
/** What somebody sits in, or steers. */
const seatOf = (x: any): unknown => x.riding ?? x.vehicle?.object;

/** Shared by the main camera and by insets: who holds it, and what it points at. */
class Rig {
  private hands: Holder | null = null;
  get holder(): Holder | null { return this.hands; }
  /** A camera that somebody turns himself (`steer`): he does so at his own device, and the rules ask through his lens as well. @internal */
  get steered(): Eyes | null { return (this.hands as Stand | null)?.steered ?? null; }
  steers(v: Eyes | null): void { if (v) (this.hands as Stand | null)?.steers?.(v); }
  /** A game may put one of its own here. Whoever waits for a walk of the one before goes on: it will not come to its end any more. */
  set holder(h: Holder | null) { if (h !== this.hands) this.cuts(); this.hands = h; }
  readonly view: View;
  readonly eye: Eye;
  protected g: Game;
  protected zoomTo = 1;
  /** The lens of the present mount, as a zoom: 1 the machine's own, less a wider one screwed on for a narrow cabin. The zoom comes back to it. */
  rest = 1;
  protected seed = 1;
  constructor(g: Game, view: View, eye: Eye) { this.g = g; this.view = view; this.eye = eye; }
  /** The game has set the zoom itself. */
  protected byHand = false;
  /** Height of the sun: sine of its altitude, below 0 at night. */
  private get sun(): number { const s = this.g.engine.sky as any; return this.g.sky.night ? -1 : s.keyDir.y; }
  /** Another camera takes over. */
  protected set(h: Holder): void { this.byHand = false; this.view.electronics.outlook = false; h.shake = this.holder?.shake ?? (this.g as any).shake ?? 1; this.holder = h; this.zoomTo = this.rest = 1; }
  protected cuts(): void { if (this.holder instanceof Walker) this.holder.done = true; }
  /**
   * Whoever writes a place in numbers hangs a camera into its wall now and then, and all it ever shows is grey. Looked at once for each stand, as soon as it has turned to what it looks at, and said in the report of `play` and `shot`.
   * What is within half a metre and stands still is in its way for good; people, vehicles and what it films do not count.
   */
  protected blocked(dt: number): void {
    const h = this.holder; if (h !== this.looked.of) this.looked = { of: h, for: 0 }; if (!(h instanceof Stand) || this.looked.for < 0 || (this.looked.for += dt) < 0.4) return; this.looked.for = -1; const { notes, world } = this.g as unknown as { notes?: Set<string>; world: Game['world'] }, at = this.eye.position; if (!notes || typeof world.ray !== 'function') return;
    const free = (z: number): ReturnType<typeof world.ray> => world.ray(at, _at.set(0, 0, z).applyQuaternion(this.eye.quaternion), 0.5, { people: false, vehicles: false, ignore: h.films }), hit = free(-1); if (!hit) return; const n = (x: number): number => +x.toFixed(2);
    notes.add(`the camera at [${n(at.x)}, ${n(at.y)}, ${n(at.z)}] looks at something solid ${n(hit.distance)} m before its lens (${hit.object?.name ? `"${hit.object.name}", ` : ''}${hit.surface}), and sees nothing else. ${free(1) ? 'It hangs inside of it' : 'Behind it there is room'}: move it, or let it look elsewhere.`);
  }
  private looked: { of: Holder | null; for: number } = { of: null, for: 0 };
  protected target(x: Target | Place | readonly Target[], where: string): Target | Vector3 {
    if (isTarget(x)) return this.together(x) ?? x;
    if (Array.isArray(x) && x.some(isTarget)) { const all = x as unknown as readonly Target[]; if (!all.every(isTarget)) fail(where, 'one of them is missing', 'pass people, vehicles or objects that are there: g.players, or [dale, norm, hank].'); return this.together(all.find((t) => this.together(t))) ?? (new Group(() => all) as unknown as Target); }
    if (x === null) fail(where, 'the target is null: the player has no body to film', "give him one: g.player.walk({ as: 'man_checked_shirt' }).");
    if (Array.isArray(x) || (x as any) instanceof Vector3) return this.g.world.point(x as Place);
    fail(where, `the target is ${x === undefined ? 'missing' : typeof x}`, 'pass a person, a vehicle, a three.js object or a place like [3, 1.5, -8].');
  }
  /** Where several share one picture, whoever films one of them films them all: a player, his body, what he drives. */
  private together(x: unknown): Target | null { if (!x || !shared(this.g) || !(plays(this.g, x) || driverOf(this.g, x))) return null; return (this.players ??= new Group(() => playersOf(this.g) as unknown as readonly Target[])) as unknown as Target; }
  private players: Group | null = null;
  mount(on: Vehicle | Object3D, at: string | [number, number, number], o: { look?: [number, number]; fov?: number; stiff?: number } = {}): void {
    const v = options('cam.mount', o, { look: ['array', [0, 0]], fov: 'positive?', stiff: ['number', 0.6] }), car = (on as any)?.isObject3D || !(on as any)?.controls ? null : (on as Vehicle), man = !car && typeof (on as any)?.joint === 'function' ? (on as unknown as Person) : null;
    if (man) fail('cam.mount', `${man.name} is a person, not a vehicle`, `hang it on a joint, a person's front is +Z: g.cam.mount(${man.name.toLowerCase()}.joint('head'), [0, 0.12, 0.15], { look: [180, 0] }).`);
    if (!on || (!car && !(on as any).isObject3D)) fail('cam.mount', 'there is nothing to mount on', 'pass a vehicle from g.vehicles.add() or a three.js object first.');
    if (v.look.length !== 2 || ![...v.look].every(Number.isFinite)) fail('cam.mount', `look is ${JSON.stringify(v.look)}`, 'give degrees to the right and up: { look: [180, 0] } looks back.'); if (v.fov >= 170) fail('cam.mount', `a lens that takes in ${v.fov} degrees`, 'below 170; 90 is very wide already.');
    let base = car ? car.object : (on as Object3D), where = new Vector3();
    if (typeof at === 'string') { if (!car) fail('cam.mount', `"${at}" is a mount name, but this is not a vehicle`, 'give the point in the object\'s own space instead: [x, y, z].'); base = car.mount(at); }
    else { const p = (at as unknown as Vector3)?.isVector3 ? (at as unknown as Vector3).toArray() : at; if (!Array.isArray(p) || p.length !== 3 || ![...p].every(Number.isFinite)) fail('cam.mount', `the place is ${JSON.stringify(p)}`, "give three numbers in the object's own space, metres to the right, up and back: [0, 1.2, -2]."); where.fromArray(p); }
    const h = new Mounted(base, where, v.look, Math.min(1, Math.max(0, v.stiff)), () => ({ rpm: car?.rpm ?? 0, load: car ? Math.abs(car.controls.throttle) : 0, rough: car ? Math.min(3, Math.abs(car.speed) / 45 + Math.max(0, Math.abs(car.speed) - 50) / 80) : 0 }), this.seed++);
    h.upright = car?.object ?? null; this.set(h); this.view.electronics.outlook = !!car;
    const fov = v.fov ?? (typeof at === 'string' ? (base.userData.fov as number | undefined) : undefined); // some mounts bring a lens of their own
    if (fov) { this.motor(Math.tan((this.view.model.lens.fov * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360)); this.rest = this.view.electronics.zoom = this.zoomTo; if (v.fov) this.by = this.g.time; }
  }
  /** Somebody unseen walks along these places with the camera and looks at something, or where he goes. */
  along(way: readonly Place[], look: Target | Place | readonly Place[] | null = null, o: { seconds?: number; hold?: string; height?: number; stress?: number } = {}): Walker {
    const q = options('cam.along', o as any, { seconds: 'positive?', hold: ['hand|shoulder|chest|head|crane', 'hand'], height: 'positive?', stress: ['number', 0] }), crane = q.hold === 'crane'; if (!Array.isArray(way) || way.length < 2 || typeof way[0] === 'number') fail('cam.along', 'the way needs at least two places', "for example g.cam.along([[22, 82], [17, 85], [10, 90]], tent, { seconds: 12, height: 1.9 }); for a camera that stands still use cam.tripod.");
    if (Array.isArray(look) && !look.length) fail('cam.along', 'the list of what it looks at is empty', 'give places that it looks at one after the other, or null: then it looks where it goes.');
    const aims = Array.isArray(look) && typeof look[0] !== 'number' && look.every((x: unknown) => Array.isArray(x) || (x as Vector3)?.isVector3 || (x as Object3D)?.isObject3D) ? (look as unknown as readonly Place[]).map((p) => this.g.world.point(p)) : null;
    const h = new Walker(this.g, way.map((p) => (crane && Array.isArray(p) && p.length === 2 ? this.above(p as Place, q.height, 1.5, 'cam.along') : this.g.world.point(p))), look === null ? null : aims ?? this.target(look as Target | Place, 'cam.along'), { ...q, hold: q.hold as HoldId | 'crane' }, this.seed++); this.set(h); return h;
  }
  tripod(at: Place, look: Target | Place, o: { height?: number } = {}): void { const v = options('cam.tripod', o, { height: 'number?' }); this.set(new Stand(this.above(at, v.height, 1.5, 'cam.tripod'), this.target(look, 'cam.tripod'), { human: true, on: ridden(at, v.height ?? 1.5), sees: () => 0.75 * Math.tan((this.fov * Math.PI) / 360) }, this.seed++)); } // by the 4:3 picture that the rules go by (`inFrame`), not by this window: it has to point the same way on every screen
  wall(at: Place, look: Place | Target, o: { pan?: number; tilt?: number; height?: number; steer?: boolean } = {}): Turned {
    const v = options('cam.wall', o, { pan: 'number?', tilt: 'number?', height: 'number?', steer: ['boolean', false] }), stand = this.above(at, v.height, 2.8, 'cam.wall'), on = ridden(at, v.height ?? 2.8), to = this.target(look, 'cam.wall'), of = (p: Vector3): string => [p.x, p.y, p.z].map((n) => n.toFixed(2)).join();
    const key = `${on ? `on ${on.o.id}` : of(stand)} ${to instanceof Vector3 ? of(to) : ''}`, left = this.turned.get(key) ?? { right: 0, up: 0 }; this.turned.set(key, left); const n = [...this.turned.keys()].indexOf(key); // the same number on every copy of a shared world
    if (v.tilt !== undefined && !v.steer) fail('cam.wall', '`tilt` is for a camera that the player turns', 'add steer: true, or leave it out: by itself it swings from side to side only.');
    if (v.steer && !this.own('look')) fail('cam.wall', 'the player has nothing to turn it with: these controls have no action "look"', "add it in game(): actions: { look: { type: 'look', pad: 'rightStick', mouse: true, label: 'Turn the camera' } }.");
    let read = -1; const turns = (): { yaw: number; pitch: number } => { const { tick } = this.g.engine; if (!(this.g.time > 0) /* a world that is being built has nobody at the buttons yet */ || read === tick /* in the step of a cut it is asked twice */) return STILL; read = tick; return (this.g.input as any).look('look'); };
    const steer = v.steer ? { his: true, n, look: turns, pan: Math.abs(v.pan ?? 60), tilt: Math.abs(v.tilt ?? 20), left } : { his: false, n, look: () => STILL, pan: 180, tilt: 90, left };
    this.set(new Stand(stand, to, { human: false, sweep: v.pan ?? 0, steer, on }, this.seed++)); return left;
  }
  /** Where the player has left each of the cameras he turns, by where they hang: whoever switches back to one finds it as it was. */
  private turned = new Map<string, Turned>();
  /** Where a camera stands: so high over the ground there, or, with three numbers, exactly at that point of the world. */
  private above(at: Place, height: number | undefined, usual: number, where: string): Vector3 {
    const p = this.g.world.point(at), flat = (Array.isArray(at) && at.length === 2) || !!ridden(at, 0); if (flat) { p.y += height ?? usual; return p; } if (height !== undefined) fail(where, 'the height is said twice', `three numbers are a point in the world, whatever the ground does there; for ${height} m over the ground give two: ${where}([${[p.x, p.z].map((n) => +n.toFixed(2)).join(', ')}], ..., { height: ${height} }).`); return p;
  }
  film(who: Target | readonly Target[] | null, o: { style?: string; distance?: number; side?: string; mic?: boolean } = {}): void {
    const v = options('cam.film', o as any, { style: ['cops|news|home|documentary|sports|sneak', 'documentary'], distance: 'positive?', side: 'behind|front|any?', mic: ['boolean', true] });
    let two = Array.isArray(who) && typeof who[0] !== 'number' ? (who as unknown as Target[]) : null; if (two && two.length === 1) [who, two] = [two[0]!, null]; if (two && (two.length < 2 || new Set(two).size < two.length)) fail('cam.film', two.length ? 'it is the same person twice' : 'the list is empty', 'one, or several who belong into one picture: g.cam.film([dale, norm]), g.cam.film(g.players).');
    // Two are filmed as two who talk; more of them, and those who play, are all kept in the picture wherever they go.
    if (two && (two.length > 2 || (shared(this.g) && two.some((x) => plays(this.g, x))))) { who = this.target(two, 'cam.film') as Target; two = null; }
    const t = this.target((two ? two[0] : who) as Target, 'cam.film'), mate = two ? this.target(two[1], 'cam.film') : null; if (mate instanceof Vector3) fail('cam.film', 'the second subject is a fixed place', 'film two people, or somebody and a thing; to show a place use g.cam.attend(place).');
    if (t instanceof Vector3) fail('cam.film', 'the subject is a fixed place', 'film a person, a vehicle or an object; for a place use cam.tripod.');
    if ((looksOf(this.g)[0]?.cam as unknown) === this) /* the one that is heard (`lens` in sound/index.ts): a second picture, or somebody else's, takes the microphone from nobody */ (this.g.sound as any).wears = v.mic && /^(?:cops|news|documentary)$/.test(v.style) && /^(?:betacam|film16color)$/.test(this.view.model.id) && typeof (t as any).say === 'function' ? t : null; // the sound man's wireless microphone
    const style = { ...FILM[v.style], ...(v.distance ? { distance: v.distance } : {}), ...(v.side ? { side: v.side } : {}) }, now = this.holder;
    if (t instanceof Group) { if (!this.cutting && now instanceof Party && now.films(t, style.hold)) now.change(style); else this.set(new Party(this.g, t, style, this.seed++, this.g.rng.fork('operator' + this.seed), () => { this.late = true; })); return; }
    if (!this.cutting && now instanceof Operator && now.films(t, style.hold)) { now.change(style); now.with(mate as Target | null); return; } // the same man walks to where he can film it that way
    const man = new Operator(this.g, t, style, this.seed++, this.g.rng.fork('operator' + this.seed), () => { this.late = true; }); man.with(mate as Target | null); this.set(man);
  }
  helicopter(who: Target | readonly Target[], o: { height?: number; distance?: number } = {}): void { const v = options('cam.helicopter', o, { height: ['positive', 90], distance: ['positive', 140] }), t = this.target(who, 'cam.helicopter'); this.set(new Helicopter(this.g, t instanceof Vector3 ? { position: t } : t, v, this.g.rng.fork('heli'))); }
  trackside(road: Route | { route: Route }, who: Target | readonly Target[] | (() => Target), o: { every?: number } = {}): void {
    const v = options('cam.trackside', o, { every: ['positive', 160] }), route = ((road as any)?.route ?? road) as Route; if (typeof route?.at !== 'function' || typeof (route as any).nearest !== 'function') fail('cam.trackside', 'the first thing is no road', 'pass the road, then the car: g.cam.trackside(track.route, car).');
    const one = typeof who === 'function' ? null : this.target(who, 'cam.trackside');
    this.set(new Trackside(this.g, route, one ? () => one as Target : (who as () => Target), v.every, this.g.rng.fork('trackside'), () => { this.late = true; })); }
  protected cutting = false;
  /** The programme has gone over to another camera in this step: cut as soon as that one is in place. */
  protected late = false;
  attend(what: Target | Place, o: { seconds?: number; shot?: 'wide' | 'medium' | 'close'; delay?: number } = {}): void {
    const v = options('cam.attend', o, { seconds: ['positive', 3], shot: ['wide|medium|close', 'medium'], delay: ['number', 0.3] }), t = this.target(what, 'cam.attend');
    this.holder?.attend?.(t, { seconds: v.seconds, delay: v.delay, shot: v.shot === 'close' ? 2 : v.shot === 'medium' ? 1 : 0 });
  }
  cut(change: () => void): void { const was = this.holder; this.cutting = true; try { change(); } finally { this.cutting = false; } if (this.holder === was) this.holder?.fresh?.(); this.holder?.step(1 / 60, this.eye); this.over(); }
  /** The other shot begins: with the lens where it belongs, not on its way there. */
  protected over(): void { this.view.electronics.zoom = this.wanted; this.view.cut(); }
  /** The longest lens there is: the machine's own zoom, or what the man on the tower or in the helicopter has brought. */
  private get longest(): number { return Math.max(1, this.view.model.lens.zoom, this.holder?.tele ?? 0); }
  private get wanted(): number { return Math.min((this.byHand ? null : this.holder?.wantsZoom) ?? this.zoomTo, this.longest); }
  zoom(times: number, o: { snap?: boolean } = {}): void {
    if (!(times > 0) || !Number.isFinite(times)) fail('cam.zoom', `the zoom is ${times}`, '1 is the widest, 8 is eight times closer.');
    // Below 1 is a wide converter screwed on the front; its distortion comes with it.
    this.motor(times); this.by = this.g.time;
    if (o.snap) this.view.electronics.zoom = this.zoomTo;
  }
  /** Degrees the lens takes in across a 4:3 picture. How much of that is seen depends on the window: `sees`. */
  get fov(): number { return (2 * Math.atan(Math.tan((this.view.model.lens.fov * Math.PI) / 360) / this.view.electronics.zoom) * 180) / Math.PI; }
  /** Half of what is in the picture across and down, one metre away. */
  get sees(): Slopes { return slopes(this.view.shape, (this.fov * Math.PI) / 180); }
  /** The same for the largest 4:3 part in its middle, which every window shows: there the light is metered. */
  get middle(): Slopes { const a = (this.fov * Math.PI) / 180, { aspect, whole } = this.view.shape, x = Math.tan(a / 2) * (whole ? 1 : shareOf(aspect, a)); return { x, y: x * 0.75 }; }
  /** When the game itself last moved the zoom, and whether it still has its hand on it. */
  private by = -99;
  get handed(): boolean { return this.g.time - this.by < 1.5; }
  /** Where the zoom motor is going. */
  get zooming(): number { return this.zoomTo; }
  motor(times: number): void { this.zoomTo = Math.min(Math.max(times, 0.55), this.longest); this.byHand = true; } // whoever films leaves the lens alone until somebody else takes over
  /** Where the zoom stands at this moment; and the one of somebody at another machine, by his own word. @internal */
  get zoomed(): number { return this.view.electronics.zoom; }
  stands(times: number): void { this.view.electronics.zoom = this.zoomTo = Math.min(Math.max(times, 0.5), 100); this.byHand = true; }
  private ring = 0;
  /** Betacam and film have no autofocus: whoever films turns the ring, on his subject, or on what the middle of the picture shows. */
  private pull(dt: number): void {
    const e = this.view.electronics, m = this.view.model; if (m.electronics.afSeconds > 0 || !(m.lens.zoom > 6) || e.manual.focus !== undefined) return;
    const p = this.holder?.subject; if (p) this.ring = p.distanceTo(this.eye.position); else if (this.g.engine.tick % 6 === 0 || !this.ring) this.ring = this.g.world.ray(this.eye.position, new Vector3(0, 0, -1).applyQuaternion(this.eye.quaternion), 120)?.distance ?? 120;
    e.turn(this.ring, dt);
  }
  /** Has the player that ring in his own hands? */
  private own(action: string): boolean { return !!(this.g.input as any)?.actionNames?.().includes(action); }
  /** And he works the iris: for whom he films. Home camcorders, dashcams and security cameras are left to their light meter. */
  private expose(): void {
    const e = this.view.electronics, m = this.view.model, p = this.holder?.face; e.spot = null; e.wheel = m.electronics.afSeconds === 0 && m.lens.zoom > 6 && !this.own('whiteBalance') && (this.sun > 0.09 && ((this.g as any).made?.get('sound')?.room?.roof ?? 0) < 0.5 ? 'day' : true); if (!p || m.electronics.afSeconds > 0 || !(m.lens.zoom > 6) || e.manual.exposure !== undefined) return;
    const v = new Vector3(p.x, p.y + 0.03, p.z).sub(this.eye.position).applyQuaternion(this.eye.quaternion.clone().invert()), far = -v.z; if (far < 0.4) return; // face and neck
    const { x: tx, y: ty } = this.middle; e.spot = { x: v.x / far / tx, y: -v.y / far / ty, w: 0.13 / far / tx, h: 0.19 / far / ty };
  }
  /** A car knows how large it is. What it has of its own to be drawn comes and goes with the distance, and only while pictures are taken. */
  private extent(t: { half?: unknown }, o: Object3D, draws = false): Box3 { const h = t.half; if (!Array.isArray(h) || h.length !== 3) { const mark = o.userData.vehicle ? o.children.find((x) => x.name === 'size') : null; /* asked about as `car.object`: that says it, too (car.ts) */ return mark ? boxOf(mark as Mesh) : extentOf(o, this.g.engine.tick, draws ? drawn : extents); } _car.min.set(-h[0], 0, -h[2]); _car.max.set(h[0], 2 * h[1], h[2]); return _car; }
  /** What a game asks about, as one point: a place, somebody's head, the middle of a thing. */
  protected spot(x: Place | Target, where: string): Vector3 {
    if (typeof (x as Vector3 | null)?.x === 'number') return x as Vector3; if (Array.isArray(x)) return this.g.world.point(x as Place);
    if (!isTarget(x)) fail(where, `${x === null ? 'null' : `something of the kind "${typeof x}"`} is no place`, `give a place, [x, z], [x, y, z] or a Vector3, a person or a thing: g.${where}(dale).`);
    const t = x as any, man = typeof t.joint === 'function' ? t : typeof t.figure?.joint === 'function' ? t.figure : null; if (man) return man.joint('head').getWorldPosition(_spot); if (t.head?.isVector3) return t.head;
    const o = (t.isObject3D ? t : t.object?.isObject3D ? t.object : null) as Object3D | null; if (!o) return t.position; const b = this.extent(t, o, where === 'cam.onScreen'); o.updateWorldMatrix(true, false); return b.getCenter(_spot).applyMatrix4(o.matrixWorld);
  }
  /** Goes through the places at which any of somebody, or of a thing, would show. */
  protected any(x: Target, sees: (p: Vector3, own: readonly unknown[]) => boolean): boolean {
    const t = x as any, man = typeof t.joint === 'function' ? t : typeof t.figure?.joint === 'function' ? t.figure : null, o = (t.isObject3D ? t : t.object?.isObject3D ? t.object : null) as Object3D | null, own = [t, o, seatOf(t)];
    if (man) { for (const j of PARTS) if (sees(man.joint(j).getWorldPosition(_spot), own)) return true; _spot.y = man.joint('head').getWorldPosition(_spot).y + 0.2; return sees(_spot, own); }
    if (!o) return (t.head?.isVector3 && (sees(t.head, own) || sees(_spot.copy(t.head).lerp(t.position, 0.5), own))) || sees(t.position, own); const b = this.extent(t, o); o.updateWorldMatrix(true, false);
    for (let i = -1; i < 8; i++) { b.getCenter(_spot); if (i >= 0) _spot.set(_spot.x + (i & 1 ? 0.48 : -0.48) * (b.max.x - b.min.x), _spot.y + (i & 2 ? 0.48 : -0.48) * (b.max.y - b.min.y), _spot.z + (i & 4 ? 0.48 : -0.48) * (b.max.z - b.min.z)); if (sees(_spot.applyMatrix4(o.matrixWorld), own)) return true; }
    // The edges and the middle of something large may each have a post of a fence in front of them, and most of it shows in between: then it is looked at where no fence has its posts, all over its largest side.
    const s = b.getSize(_size), far = b.getCenter(_spot).applyMatrix4(o.matrixWorld).distanceTo(this.eye.position); if (s.length() * o.matrixWorld.getMaxScaleOnAxis() < far * 0.12) return false; const thin = s.x <= s.y && s.x <= s.z ? 0 : s.y <= s.z ? 1 : 2;
    for (let i = 1; i <= 14; i++) { const u = (0.5 + i * 0.7548776662) % 1, w = (0.5 + i * 0.569840291) % 1; b.getCenter(_spot); for (let k = 0, first = true; k < 3; k++) if (k !== thin) { _spot.setComponent(k, b.min.getComponent(k) + (first ? u : w) * s.getComponent(k)); first = false; } if (sees(_spot.applyMatrix4(o.matrixWorld), own)) return true; } return false;
  }
  /** Where a point is in a picture that takes in so much: 0..1 across and down. `own`: what does not stand in the way, the thing itself. */
  protected framed(p: Vector3, s: Slopes, bend: number, seen = true, own?: readonly unknown[]): { x: number; y: number; size: number } | null {
    const q = _at.copy(p).sub(this.eye.position).applyQuaternion(_back.copy(this.eye.quaternion).invert());
    if (q.z > -0.05) return null;
    const u = q.x / -q.z / s.x, v = q.y / -q.z / s.y, k = straighten(u, v, s.x / s.y, bend), x = 0.5 + (u * k) / 2, y = 0.5 - (v * k) / 2;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    if (seen && !this.clear(p, own)) return null;
    return { x, y, size: k / (-q.z * s.y * 2) }; // share of the picture height that one metre fills there
  }
  /**
   * Is there nothing solid between the lens and that place? Whoever sits in a car is seen through its windows, and a lens in a car looks out through them: of these two cars the panels count, and not the boxes round which people walk. An
   * aircraft has only such boxes, and those only while it stands among people: whoever looks out of it sees what he sees in the air.
   */
  protected clear(p: Vector3, own?: readonly unknown[], seat = own?.[2]): boolean {
    const eye = this.eye.position, W = this.g.world, cars = (this.g as any).made?.get?.('vehicles') as Cabins | undefined; let on = (this.holder as unknown as { on?: Object3D } | null)?.on ?? null; while (on && on.userData?.vehicle !== true) on = on.parent;
    if (cars?.cabin && (this.g.engine.tick !== this.cabin.tick || !eye.equals(this.cabin.from))) { this.cabin.tick = this.g.engine.tick; this.cabin.from.copy(eye); this.cabin.car = cars.cabin(eye); } const mine = cars?.cabin ? this.cabin.car : null, plain = !on && !mine; if (plain && !seat && W.sees(eye, p, own)) return true; // as a rule
    const his = cars?.cabin?.(p) ?? null; if (plain && !his) return !!seat && W.sees(eye, p, own); const past = (c: object | null): boolean => !c || !!own?.some((x) => x !== seat && (x === c || (!!x && x === (c as { object?: unknown }).object))) /* the thing itself is not in its own way, asked about as `car.object` either; what somebody sits in is */ || cars!.shows(c, eye, p);
    return W.sees(eye, p, [...(own ?? []), on, mine, his].filter(Boolean)) && past(mine) && (his === mine || past(his));
  }
  /** Out of which car this lens looked when it was last asked about, in that step and from there. */
  private readonly cabin = { tick: -1, from: new Vector3(), car: null as object | null };
  protected lens(dt: number): void {
    this.pull(dt); this.expose(); const e = this.view.electronics, k = Math.log(this.wanted / e.zoom), max = 0.9 * dt; // a servo zoom: about a second per doubling
    e.zoom *= Math.exp(Math.max(-max, Math.min(max, k * 6 * dt)));
  }
}

class InsetRig extends Rig implements Inset {
  on = true;
  mirrored = false;
  constructor(g: Game, view: View, eye: Eye) { super(g, view, eye); }
  get texture(): GPUTexture { return this.view.recorder.picture; }
  private up = false;
  /** Asked once for every picture: whether it is up. When it comes on, its light meter has not seen the place yet, and what it has recorded is black or white: a vision mixer puts it up a few pictures later. A cut from one place to another while it is up leaves it there. */
  get shown(): boolean { return (this.up = this.on && !!this.holder && (this.up || !this.view.settling)); }
  /** Is anything of it to be seen? In every window it is 4:3, and a bent one takes in a little more. */
  maySee(p: Vector3, o: { seen?: boolean } = {}, own?: readonly unknown[]): boolean { if (!this.on || !this.holder) return false; const a = (this.fov * Math.PI) / 180, t = Math.tan(a / 2) * (1 + 1.25 * bendOf(this.view.model.lens, a)); return this.framed(p, { x: t, y: t * 0.75 }, 0, o.seen, own) !== null; }
  run(dt: number): void { if (!this.on) return this.cuts(); if (!this.holder) return; this.holder.step(dt, this.eye); if (this.late) { this.late = false; this.over(); } this.lens(dt); this.blocked(dt); }
}

/** The recording camera: what the player sees is what it sees. */
export class Cam extends Rig implements CamPart {
  stampSpec: StampSpec | null = null;
  readonly insets: InsetRig[] = [];
  private top: Lamp | null = null;
  private infra: Lamp;
  private night = false;
  private damage = 0;
  private damageLeft = 0;
  private focusOn: number | Target | null = null;
  constructor(g: Game) {
    super(g, g.engine.view, g.engine.eye);
    this.infra = new Lamp({ kind: 'spot', lm: 26, kelvin: 6500, angle: 64, soft: 1, radius: 0.02 });
    this.infra.on = false;
    g.scene.add(this.infra);
    this.view.electronics.swap(this.view.model);
    this.view.electronics.manual = {};
    this.view.electronics.zoom = 1;
    this.view.electronics.bias = 0;
    this.view.electronics.outlook = this.view.whole = false;
    this.view.electronics.damage = 0;
    this.view.electronics.sensitivity = 1;
    this.view.recorder.night = 0;
    this.view.recorder.setInset(null);
  }
  /** Every window shows all of the 4:3 picture. */
  get whole(): boolean { return this.view.whole; }
  set whole(on: boolean) { this.view.whole = !!on; }
  get position() { return this.eye.position; }
  get quaternion() { return this.eye.quaternion; }

  use(model: CameraId | CameraModel): void { this.view.setModel(checked('cam.use', model)); if (this.top) { const { lm, angle, tint } = this.ownLamp(); this.top.lm = lm; this.top.angle = angle; this.top.tint.copy(tint); } } // another machine has another lamp; the game may have the old one in its hands, so that one becomes it
  held(how: HoldId): void {
    choose('cam.held', 'way of holding', how, HOLDS);
    if (watched((this.g as any).spec?.controls)) fail('g.cam', "nobody plays this scene (controls: 'none'), so no player holds the camera", "say in build() who films it: a cameraman, g.cam.film(gene, { style: 'news' }), or somebody with a tripod, g.cam.tripod([x, z], gene).");
    const lifted = this.holder instanceof Dropped && !this.cutting; this.set(new Held(this.g, how, this.seed++, this.carrier));
    // What is strapped to a body is a small camera with a wide lens, whatever tape it records to: arms and gun belong into the picture. A machine that is wider by itself stays as it is.
    const own = this.view.model.lens.fov, wide = (how === 'chest' || how === 'head') && own < WORN ? Math.tan((own * Math.PI) / 360) / Math.tan((WORN * Math.PI) / 360) : 1; if (wide !== 1 || this.rest !== 1) { this.motor(wide); this.rest = this.view.electronics.zoom = this.zoomTo; }
    if (lifted) this.lift = { p: this.eye.position.clone(), q: this.eye.quaternion.clone(), t: 0 }; }
  protected set(h: Holder): void { this.lift = null; super.set(h); }
  /** Picked up from the floor: hands and picture need a moment to come up. */
  private lift: { p: Vector3; q: Quaternion; t: number } | null = null;
  drop(o: { push?: [number, number, number] } = {}): void {
    const v = options('cam.drop', o, { push: 'array?' }); if (v.push && (v.push.length !== 3 || !v.push.every(Number.isFinite))) fail('cam.drop', `push is ${JSON.stringify(v.push)}`, 'give three numbers, metres a second to the east, up and south: { push: [0, 1, -2] }.');
    const p = v.push ? new Vector3().fromArray(v.push) : ((this.g.player as unknown as { velocity: Vector3 }).velocity ?? new Vector3()).clone().multiplyScalar(0.7).add(new Vector3(0, 0.4, 0));
    if (this.holder instanceof Dropped) return; this.lift = null; this.set(new Dropped(this.g, this.eye, p, this.g.rng.fork('drop' + this.seed++), (s) => { if (s > 1) this.glitch(Math.min(0.8, s / 7), 0.12 + s * 0.05); }, this.carrier));
  }
  /** Where several share this camera, whoever takes it up is the one for whom the game runs right now. */
  private get carrier(): PlayerPart | null { return shared(this.g) ? turnOf(this.g) : null; }
  get dropped(): boolean { return this.holder instanceof Dropped; }
  get capped(): boolean { return this.cap; }
  set capped(on: boolean) { this.cap = on; this.view.electronics.sensitivity = on ? 1e-7 : this.night ? 5 : 1; }
  private cap = false;
  focus(on: number | Target | null): void { if (typeof on === 'number' && !(on > 0)) fail('cam.focus', `the distance is ${on}`, 'give metres above 0, a target, or null for autofocus.'); this.focusOn = on === null || typeof on === 'number' ? on : ((t) => (t instanceof Vector3 ? { position: t } : t))(this.target(on as Target, 'cam.focus')); if (on === null) this.view.electronics.manual.focus = undefined; }
  get exposure(): number { return this.view.electronics.bias; }
  set exposure(stops: number) { if (!(Math.abs(stops) <= 4)) fail('cam.exposure', `the correction is ${stops}`, 'give stops from -4 to 4: 1 lets in twice the light, -1 half, 0 leaves it to the camera.'); this.view.electronics.bias = stops; }
  get balance(): number | null { return this.view.electronics.manual.kelvin ?? null; }
  set balance(k: number | null) { if (k !== null && !(k >= 1800 && k <= 12000)) fail('cam.balance', `the white balance is ${k}`, 'give kelvin from 1800 to 12000 (3200 is set for bulbs, 5600 for daylight), or null for the automatic one.'); this.view.electronics.manual.kelvin = k ?? undefined; }
  private seats: (() => void)[] = [];
  private seat = 0;
  views(on: Vehicle | Object3D, list: readonly (string | [number, number, number] | (() => void))[]): void {
    if (!Array.isArray(list) || !list.length) fail('cam.views', 'there are no views to step through', "list mounts and functions: g.cam.views(car, ['driver', 'bumper', () => g.cam.helicopter(car)]).");
    for (const x of list) if (typeof x === 'string') { if (!(on as any)?.controls) fail('cam.views', `"${x}" is a mount name, but this is not a vehicle`, "give points in the object's own space instead: [x, y, z]."); (on as Vehicle).mount(x); } // a misspelt one is found now, not when a player first presses the button
    this.seats = list.map((x) => (typeof x === 'function' ? x : () => this.mount(on, x))); this.seat = 0; this.cut(this.seats[0]);
  }
  get faces(): Hides { return this.g.engine.faces; }
  set faces(how: Hides) { choose('cam.faces', 'way to hide faces', how, HIDES); this.g.engine.faces = how; }
  get lamp(): boolean { return !!this.top?.on; }
  set lamp(on: boolean) {
    if (!this.top) this.g.scene.add((this.top = this.ownLamp()));
    this.top.on = on;
  }
  /** What is screwed on top of this machine. */
  private ownLamp(): Lamp { const [lm, angle, kelvin] = TOP_LAMP[this.view.model.id] ?? [300, 50, 3200]; return new Lamp({ kind: 'spot', lm, angle, kelvin, soft: 0.85, radius: 0.025 }); }
  /** The lamp itself, to dim it or let it flicker as the battery runs down. */
  get lampObject(): Lamp { if (!this.top) { this.lamp = false; } return this.top!; }
  get nightShot(): boolean { return this.night; }
  /** The step in which night shot was last switched: when the game does it, the player's fingers do not do it again. */
  nightAt = -1;
  set nightShot(on: boolean) { this.nightAt = this.g.engine.tick; this.night = on; this.infra.on = on; this.view.recorder.night = on ? 1 : 0; this.view.electronics.sensitivity = this.cap ? 1e-7 : on ? 5 : 1; }
  /** Infra-red light is for the one camera that sees it. */
  unseen(view: unknown): Object3D[] { return (this.night || this.infra.shine > 0.01 /* with soft flashes it fades for a while */) && view !== this.view ? [this.infra] : []; }
  shake(strength: number): void { if (!Number.isFinite(strength)) fail('cam.shake', `the strength is ${strength}`, 'give a number: 0.2 is a bump, 1 a hard hit.'); this.holder?.hit(Math.min(6, strength)); }
  glitch(strength: number, seconds = 0.4): void { const s = Math.min(1, strength); if (!(s > 0) || !(seconds > 0)) return; if (s < this.damage) return void (this.next = { s, seconds, at: this.g.time }); this.damageLeft = s > this.damage ? seconds : Math.max(this.damageLeft, seconds); this.damage = s; }
  /** The latest weaker trouble: takes over when the stronger one is through. */
  private next: { s: number; seconds: number; at: number } | null = null;
  stamp(style: StampSpec['style'] | null, o: { corner?: 'tl' | 'tr' | 'bl' | 'br'; lines?: () => string[] } = {}): void {
    if (style === null) { this.stampSpec = null; return; }
    if (!['camcorder', 'dashcam', 'cctv', 'bodycam'].includes(style)) choose('cam.stamp', 'stamp style', style, { camcorder: 1, dashcam: 1, cctv: 1, bodycam: 1 });
    this.stampSpec = { style, ...options('cam.stamp', o, { corner: 'tl|tr|bl|br?', lines: 'function?' }) };
    void this.g.ui;
  }
  inset(o: { corner?: 'tl' | 'tr' | 'bl' | 'br'; size?: number; border?: boolean } = {}): Inset {
    if (this.view.model.film) fail('cam.inset', 'film has no picture in picture', "record on tape (camera: 'betacam'), or cut between cameras: g.cam.cut(() => ...).");
    const v = options('cam.inset', o, { corner: 'tl|tr|bl|br?', size: ['positive', 0.36], border: ['boolean', true] }), e = this.g.engine;
    if (this.insets.length >= 1) fail('cam.inset', 'there is already a second picture', 'keep the handle from the first cam.inset() call and move that camera instead.');
    // In a pane of a divided screen there is neither room nor time for it: the handle works, and nothing is shown.
    if (e.panes?.length > 1 || (this.view as unknown as Blind).blind) { const rig = new InsetRig(this.g, new Blind(this.view.model) as unknown as View, { position: new Vector3(), quaternion: new Quaternion() }); this.insets.push(rig); return rig; }
    const eye = { position: new Vector3(), quaternion: new Quaternion() }, [w, h] = e.hand ? [192, 132] : [288, 196], { value: view, free } = e.gpu.owned(() => new View(e.renderer, e.gpu, this.view.model, w, h, { ...LIGHT_QUALITY[e.hand ? 'phone' : 'low'], cacheCells: 1 << 15 })), rig = new InsetRig(this.g, view, eye);
    const extra = { view, eye, every: 2, get on() { return rig.on && !!rig.holder; } }; e.extra.push(extra as any);
    this.insets.push(rig); this.free = () => { const i = e.extra.indexOf(extra as any); if (i >= 0) e.extra.splice(i, 1); this.view.recorder.dropInset(view.recorder.picture); void e.device.queue.onSubmittedWorkDone().catch(() => {}).then(() => { free(); view.gbuffer.dispose(); }); };
    this.view.recorder.setInset({ texture: view.recorder.picture, corner: () => {
      const c = v.corner ?? ((this.stampSpec?.corner ?? { camcorder: 'bl', cctv: 'bl', dashcam: 'br', bodycam: 'tr' }[this.stampSpec?.style ?? 'dashcam']) === 'bl' ? 'br' : 'bl');
      return this.g.demo && tongue.dir === 'rtl' ? (`${c[0]}${c[1] === 'l' ? 'r' : 'l'}` as typeof c) : c; // on the title the menu stands where lines begin: at the right in Arabic, and there it would lie on it
    }, size: v.size, border: v.border, on: () => rig.on && !!rig.holder, shown: () => rig.shown, mirrored: () => rig.mirrored });
    return rig;
  }
  /** The rules of a game ask here, and so it is the same picture in every window: 4:3. Or whoever has a wider one would find people sooner, and no run could be played again on another screen. */
  inFrame(p: Place | Target, o: { seen?: boolean } = {}): { x: number; y: number; size: number } | null {
    const t = Math.tan((this.fov * Math.PI) / 360); return this.framed(this.spot(p, 'cam.inFrame'), { x: t, y: t * 0.75 }, 0, o.seen, itself(p));
  }
  onScreen(p: Place | Target, o: { seen?: boolean } = {}): { x: number; y: number; size: number } | null { return this.framed(this.spot(p, 'cam.onScreen'), this.sees, bendOf(this.view.model.lens, (this.fov * Math.PI) / 180), o.seen, itself(p)); }
  /** Whoever comes, goes or is put somewhere else because nobody sees it asks here. One frame for all windows, as `inFrame` is, but the largest there is: or things would come out of nothing at the sides of a wide one. The second picture in the corner counts as well. */
  maySee(p: Place | Target, o: { seen?: boolean } = {}): boolean {
    const one = (q: Vector3, own?: readonly unknown[]): boolean => { if (this.framed(q, this.most, 0, o.seen, own)) return true; for (const i of this.insets) if (i.maySee(q, o, own)) return true; return false; };
    return isTarget(p) && typeof (p as unknown as Vector3).x !== 'number' ? this.any(p, one) : one(this.spot(p, 'cam.maySee'));
  }
  /** Half of that frame, one metre away; a bent picture takes in a little more than a straight one. */
  get most(): Slopes { const fov = (this.fov * Math.PI) / 180, { x, y } = widest(fov, this.view.whole), k = 1 + 1.25 * bendOf(this.view.model.lens, fov); return { x: x * k, y: y * k }; }

  /** Whoever a game has asked about in the last seconds: where he was in the picture, and how much he moves in it. */
  private tracks = new Map<Target, { x: number; y: number; asked: number; moves: number }>();
  /** Whose head and face it is about: his own, or those of the body a player wears or of the figure that stands for him. */
  private bodyOf(t: Target): Person | null { const p = t as unknown as { joint?: unknown; figure?: Person | null }; return typeof p.joint === 'function' ? (t as Person) : typeof p.figure?.joint === 'function' ? p.figure : null; }
  private headOf(t: Target): Vector3 { const own = (t as unknown as { head?: Vector3 }).head; return this.bodyOf(t)?.joint('head').getWorldPosition(new Vector3()) ?? (own?.isVector3 ? own.clone() : placeOf(t, new Vector3()).add(new Vector3(0, 0.6, 0))); }
  shot(who: Target): Shot {
    const t = isTarget(who) ? who : this.target(who, 'cam.shot'); /* one of several who share this picture is asked about as himself, though he is never filmed alone */ if (t instanceof Vector3) fail('cam.shot', 'that is a place', 'pass a person, a vehicle or an object; for a place use cam.inFrame(point).');
    const man = this.bodyOf(t), human = !!man || !!(t as unknown as { head?: Vector3 }).head?.isVector3, head = this.headOf(t), f = this.inFrame(head, { seen: false }), k = this.tracks.get(t) ?? { x: f?.x ?? 0.5, y: f?.y ?? 0.5, asked: 0, moves: 0.2 }; k.asked = this.g.time; this.tracks.set(t, k);
    const h = ((man?.heading ?? 0) * Math.PI) / 180, to = this.eye.position.clone().sub(head).setY(0).normalize(), made = (this.g as any).made as Map<string, any> | undefined, me = this.g.player, all = playersOf(this.g);
    return rate({ seen: !!f && this.clear(head, [t, (t as Person).object, seatOf(t), man, man?.object, me, me.person, ...(all.length > 1 ? all.flatMap((p) => [p, p.person, p.double]) : [])].filter(Boolean), seatOf(t) ?? null), x: f?.x ?? 0, y: f?.y ?? 0, size: (f?.size ?? 0) * (human ? 1.75 : 1), face: man ? Math.sin(h) * to.x - Math.cos(h) * to.z : 0.5, steady: 1 - Math.min(1, k.moves / 0.9), lux: (this.lamp || me.torch.on ? 4 : 0) + (made?.get('people')?.lightAt?.(head) ?? (this.g.sky.night ? 1 : 500)) });
  }
  private follow(dt: number): void {
    for (const [t, k] of this.tracks) {
      if (this.g.time - k.asked > 4) { this.tracks.delete(t); continue; }
      const f = this.inFrame(this.headOf(t), { seen: false }), v = f ? Math.min(2, Math.hypot(f.x - k.x, f.y - k.y) / dt) : 2; k.moves += (v - k.moves) * Math.min(1, dt * 4); if (f) { k.x = f.x; k.y = f.y; }
    }
  }

  /** The run is over, or another camera system takes over: the second picture is not taken any more, and gives its memory on the graphics card back once nobody draws with it; its lamps go out. */
  end(): void { this.cuts(); const { free } = this; this.free = null; free?.(); this.infra.removeFromParent(); this.top?.removeFromParent(); }
  private free: (() => void) | null = null;

  private fingers = new Fingers(this.g, this);
  /** What it is focused on by hand: metres, a thing, or null for autofocus. */
  get focused(): number | Target | null { return this.focusOn; }
  step(dt: number): void {
    const e = this.view.electronics;
    if (this.seats.length > 1 && (shared(this.g) ? playersOf(this.g) : [turnOf(this.g)]).some((p) => { const i = p?.input ?? this.g.input; return !p?.out && i.actionNames().includes('camera') && i.pressed('camera'); })) { this.seat = (this.seat + 1) % this.seats.length; this.cut(this.seats[this.seat]); }
    if (!this.holder) this.held('hand');
    this.holder!.step(dt, this.eye); if (this.late) { this.late = false; this.over(); }
    if (this.lift) { const l = this.lift, k = Math.min(1, (l.t += dt) / 1.1), s = k * k * (3 - 2 * k); this.eye.position.lerpVectors(l.p, this.eye.position, s); this.eye.quaternion.copy(l.q.clone().slerp(this.eye.quaternion, s)); if (k >= 1) this.lift = null; }
    this.fingers.step(dt); this.lens(dt); this.blocked(dt);
    for (const i of this.insets) i.run(dt);
    this.follow(dt);
    if (this.focusOn !== null) e.manual.focus = typeof this.focusOn === 'number' ? this.focusOn : Math.max(0.3, placeOf(this.focusOn, new Vector3()).distanceTo(this.eye.position));
    for (const [l, up] of [[this.top, 0.09], [this.infra, 0.02]] as const) if (l?.on) { l.position.set(0, up, 0).applyQuaternion(this.eye.quaternion).add(this.eye.position); l.quaternion.copy(this.eye.quaternion); }
    if (this.damageLeft > 0) { this.damageLeft -= dt; e.damage = this.damage * (this.g.engine.flashes < 1 ? 0.4 : 1); if (this.damageLeft <= 0) { this.damage = e.damage = 0; const n = this.next; this.next = null; if (n && this.g.time - n.at < n.seconds) this.glitch(n.s, n.at + n.seconds - this.g.time); } }
  }
}
void Object3D;
