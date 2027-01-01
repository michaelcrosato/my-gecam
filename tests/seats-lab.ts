// Several players in a real run without a browser: the engine's own session, players, hands, cameras, people, cars and effects. No picture is taken and no sound is made; what the
// screens were told is written down.
import { stage } from './vehicles-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds, which Node cannot
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { MODELS } from '../engine/src/camera/models.ts';
import { fail, options } from '../engine/src/core/errors.ts';
import { game } from '../engine/src/core/game.ts';
import type { Link } from '../engine/src/core/link.ts';
import { Random } from '../engine/src/core/random.ts';
import { Scripts } from '../engine/src/core/script.ts';
import type { SeatPlan } from '../engine/src/core/seats.ts';
import { Session } from '../engine/src/core/session.ts';
import { Settings } from '../engine/src/core/settings.ts';
import { memory, Store } from '../engine/src/core/store.ts';
import { PARTS, quiet } from '../engine/src/parts.ts';
import { Blind } from '../engine/src/render/blind.ts';
import { all, load as arms, loaded } from './action-lab.ts';
import { bodies, clips, index, load as folk } from './people-lab.ts';

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), DT = 1 / 60;
export const slab = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial()); m.position.set(x, y, z); return m; };
/** Reads bodies, movements, guns and cars, once for each file of tests. */
export const load = async (): Promise<void> => { await arms(); await folk(); };

/** Aircraft are built, not loaded: what they need are their names, and somebody who draws their paint. */
const planes = JSON.parse(fs.readFileSync(new URL('../library/index/aircraft.json', import.meta.url), 'utf8')) as Record<string, object>;
const glass = (): any => Object.assign(new Blind(MODELS.vhs), { blind: false, settings: { exposure: 0.01 }, lighting: { width: 720, height: 540, motion: { format: 'rgba16float', width: 720, height: 540, depthOrArrayLayers: 1, dimension: '2d' } } });
/** Stands in for the engine: its clock, its order of systems and its lists, and a view that takes no picture. */
export class Bench {
  low = false; weak = false; flashes = 1; lighten(low: boolean): void { this.low = low; } canvas = null; scene = new THREE.Scene(); rng = new Random(1); time = 0; tick = 0; scripts = new Scripts(); extra: unknown[] = []; lamps = { found: [] }; air = { density: 0, height: 100, base: 0 }; wet = 0; heat = 0; fade = 1; still: ((dt: number) => void) | null = null;
  sky = { keyLux: [9e4, 9e4, 9e4], keyDir: V(0.3, 0.8, 0.5), backdrop: null, flash: 0, drift: [0, 0] }; light = quiet(); due = false; device = { queue: { onSubmittedWorkDone: async () => {} } };
  eye = { position: V(0, 1.6, 0), quaternion: new THREE.Quaternion() };
  view: any = glass(); faces = 'blocks';
  /** As the engine divides its screen; nothing is taken with these either. */
  panes: any[] = [{ view: this.view, eye: this.eye, at: [0, 0, 1, 1], peg: null }];
  divide = (n: number): any[] => (this.panes = Array.from({ length: n === 3 ? 4 : n }, (_, i) => (i ? { view: glass(), eye: { position: V(0, 1.6, 0), quaternion: new THREE.Quaternion() }, at: [0, 0, 1, 1], peg: null } : this.panes[0])));
  systems = new Map<string, any>(); private order = new Map<string, number>();
  use(name: string, s: any, order = 11): any { this.systems.get(name)?.end?.(); this.systems.set(name, s); this.order.set(name, order); this.systems = new Map([...this.systems].sort((a, b) => this.order.get(a[0])! - this.order.get(b[0])!)); return s; }
  private off: AbortSignal | null = null; idle = async (): Promise<void> => {};
  reset(seed: number, off: AbortSignal | null = null): void { this.off = off; for (const s of [...this.systems.values()].reverse()) s.end?.(); this.systems.clear(); this.scripts = new Scripts(); this.scene = new THREE.Scene(); this.extra.length = 0; this.panes = this.panes.slice(0, 1); this.rng = new Random(seed); this.time = this.tick = 0; this.eye.position.set(0, 1.6, 0); this.eye.quaternion.identity(); this.still = null; }
  step(): void { if (this.still) return this.still(DT); this.time += DT; this.tick++; this.scripts.step(DT); for (const s of this.systems.values()) s.step?.(DT); this.scene.updateMatrixWorld(); }
  picture(): void { for (const s of this.systems.values()) s.frame?.(DT); this.scene.updateMatrixWorld(); if (this.panes.length > 1) for (const p of this.panes) for (const s of this.systems.values()) { s.through?.(p.view, p.eye, DT); void s.unseen?.(p.view); } this.view.index++; }
  /** A world is opened in one go here: nobody watches. */
  first = async (): Promise<void> => this.step(); opened(): void {} leave(): void {} relieve(): void {} /** How often it was asked for a first picture. */ warmed = 0;
  warmUp = async (): Promise<void> => { this.warmed++; };
  async piecemeal(next: () => IteratorResult<unknown, unknown>, between?: () => Promise<void>): Promise<unknown> { for (;;) { const r = next(); if (r.done) return r.value; await between?.(); this.off?.throwIfAborted(); } }
}

/** A screen that writes down what it is told. `offered` is the prompt of the last step. */
export class Paper {
  static all: Paper[] = [];
  readonly told: string[] = []; private last = -9; readonly n: number; private g: any;
  constructor(g: any) {
    this.g = g; this.n = Object.hasOwn(g, 'seat') ? g.seat.n : 0; Paper.all.push(this);
    return new Proxy(this, { get: (t: any, k) => (k in t || typeof k === 'symbol' ? t[k] : ['step', 'frame', 'end', 'then', 'foes'].includes(k) ? undefined : (...a: unknown[]) => { t.told.push(`${String(k)} ${a.filter((x) => typeof x !== 'object' && typeof x !== 'function').join(' ')}`.trim()); return { done: true }; }) });
  }
  /** A question stays until somebody answers it: `answer`. */
  ask(text: string): { done: boolean; value: string | null } { this.told.push(`ask ${text}`); return (this.lastAsked = this.open = { done: false, value: null }); }
  lastAsked: { done: boolean; value: string | null } | null = null;
  answer(id: string): boolean { const q = this.open; if (q) { q.value = id; q.done = true; this.open = null; } return !!q; }
  private open: { done: boolean; value: string | null } | null = null;
  offer(key: string, label: string, _held?: number, hand = false): void { if (!hand) this.own.set(key, this.g.engine.tick); this.last = this.g.engine.tick; this.now = label; }
  /** What the game itself offers, and not the player's hand. */ private own = new Map<string, number>(); offers(key: string): boolean { return this.g.engine.tick - (this.own.get(key) ?? -9) < 2; }
  private now: string | null = null;
  get offered(): string | null { return this.g.engine.tick - this.last < 2 ? this.now : null; }
}
class Skies { frozen = false; night = false; wet = 0; falling = 0; snowing = false; weather = 'clear'; glow = 0; moonlight = 9; haze = 0; heat = 0; light = 1; warmth = 1; speed = 1; wind = { speed: 2, heading: 40 }; time = '1994-06-18 16:20:00'; onLightning = null; sun = { altitude: 40, azimuth: 200 }; change(to: string): { done: boolean } { this.weather = to; return { done: true }; } backdrop(): void {} }
/** Nothing is heard here, but it is as strict as the real one: an option that it does not know, or a music where a sound belongs, stops the game in the browser, and so it does here. */
class Silence { constructor() { const off = new (quiet())() as any, asks = (where: string, kind: string, rules: Record<string, any>) => (id: string | null, o?: object): unknown => { options(where, o, rules); if (id !== null && (all[id] as any)?.kind !== kind) fail(where, `"${id}" is ${all[id] ? `a ${(all[id] as any).kind}` : 'not in the library'}, and a ${kind} is wanted`, `pick one: ./gecam find --kind ${kind}`); return off; }, play = asks('sound.play', 'sound', { at: 'point|object?', gain: ['number', 1], rate: ['positive', 1], loop: 'boolean?', far: 'positive?', take: 'number?', start: ['number', 0] }), music = asks('sound.music', 'music', { from: 'object?', gain: ['number', 1], over: 'boolean?', start: ['number', 0] }); return new Proxy(off, { get: (q, k) => (k === 'play' ? play : k === 'music' ? music : q[k]) }); } }
Object.assign(PARTS, { ui: Paper, sky: Skies, sound: Silence });

export interface Play { session: Session; run: any; bench: Bench; papers: Paper[]; go(seconds: number, each?: (t: number) => void): void; press(n: number, action: string, seconds?: number): void; hold(n: number, action: string, v: number | boolean | readonly [number, number]): void; /** Turns the head or the camera by so many radians, once. */ look(n: number, yaw: number): void; log(): string[] }
/** The engine's own session for a game that stands on a floor of concrete, 200 m wide, with everything loaded that Node can read. Nothing is built yet. */
export function sessionOf(spec: any): { s: Session; bench: Bench } {
  const { build, ...rest } = spec, cars = stage(1).assets as any, items = { ...cars.source.items, ...all, ...Object.fromEntries([...Object.entries(index), ...Object.entries(planes)].map(([id, it]) => [id, { id, ...it }])) }, bench = new Bench(), store = new Store('Lab', undefined, memory());
  const s = new (Session as any)(game({ title: 'Lab', controls: 'walk', autopilot() {}, build: (g: any) => { g.world.add(slab(0, -0.5, 0, 200, 1, 200), { surface: 'concrete' }); return build?.(g) ?? {}; }, ...rest }), { items, bytes: async () => new Uint8Array() }, bench, store, new Settings(store.part('prefs'))) as Session;
  for (const list of [cars.ready as Map<string, unknown>, loaded, clips, bodies]) for (const [k, v] of list) (s.assets as any).ready.set(k, v); for (const [id, it] of Object.entries(planes)) (s.assets as any).ready.set(id, { item: { id, ...it }, scene: (it as any).files?.model ? new THREE.Group() : null });
  return { s, bench };
}
/**
 * A game in one of its ways to play together, or alone. `auto`: the autopilot plays for everybody. Without it the
 * players do what `press` and `hold` say, by number.
 */
export async function play(spec: any, o: { way?: string; count?: number; seed?: number; plan?: Partial<SeatPlan>[]; auto?: boolean; link?: Link } = {}): Promise<Play> {
  const { s, bench } = sessionOf(spec); Paper.all = [];
  s.replays = false; s.asPlayer = true; s.sit(o.way ?? null, { count: o.count, plan: o.plan, link: o.link }); await s.begin(!!o.auto, o.seed ?? 1); const run = s.run as any;
  const input = (n: number): any => run.seats[n - 1].input;
  return {
    session: s, run, bench, papers: Paper.all, go(seconds, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(i / 60); s.step(); if (i % 2) bench.picture(); } },
    press: (n, action, seconds = 0) => input(n).bot.press(action, seconds), hold: (n, action, v) => { if (Array.isArray(v)) input(n).bot.vector(action, v[0], v[1]); else input(n).bot.set(action, v); }, look: (n, yaw) => input(n).bot.look('look', yaw, 0), log: () => run.journal.map(([t, w]: [number, string]) => `${t} ${w}`),
  };
}
