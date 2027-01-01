import type { Object3D, Scene } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Game } from '../contract.ts';
import { everyone } from '../core/everyone.ts';
import type { GameRun } from '../core/game.ts';
import { numbered } from '../core/link.ts';

/** What was called, for the seats in a mask (bit 0: the first one; 0: everybody), with what. */
export type Tell = (what: string, seats: number, call: string, args: unknown[]) => void;
type Any = any;

/** Of the calls of each part the ones that somebody sees or hears. Whatever else a game calls has consequences that are told as such, or none. */
const SAID = {
  sound: new Set(['play', 'speak', 'music', 'ambience', 'contact', 'engine']),
  fx: new Set(['burst', 'stream', 'mark']),
  sky: new Set(['change', 'backdrop']),
  cam: new Set(['held', 'drop', 'mount', 'views', 'along', 'tripod', 'wall', 'film', 'attend', 'trackside', 'helicopter', 'zoom', 'focus', 'shake', 'glitch', 'stamp', 'use']),
  input: new Set(['rumble', 'hum', 'setMode']),
  ui: new Set(['goal', 'tell', 'caption', 'banner', 'subtitle', 'note', 'ask', 'list', 'answer']),
} as const;
/** Calls that hold a function or make a piece of the world: they have to be made on every copy, and so in `build`. Taking one away can be told. */
const HERE = { ui: new Set(['gauge', 'draw', 'race', 'targets']), props: new Set(['scatter', 'picture']), people: new Set(['crowd']) } as const;
/** What a game sets instead of calling it. */
const SETS = { sky: new Set(['time', 'frozen', 'speed', 'weather', 'glow', 'moonlight', 'haze', 'hazeTint', 'heat', 'wind']), cam: new Set(['faces', 'whole', 'capped', 'exposure', 'balance', 'lamp', 'nightShot']), fx: new Set(['lens']) } as const;

/**
 * A game's own code never gets the run itself in a shared world, but this view of it. Through it go the calls that only make somebody see or hear something, a sound, a cut, a flash: on the copy that
 * decides they are done here and told to the others, `tell`. So a game need not know that there are others, and what the engine does by itself, which every copy does for itself, is never told twice.
 * On all copies it gives a number to every mesh the game puts into the world and to every sound that goes on until it is stopped, and a name to every place it has built.
 */
export class Telling {
  readonly game: Game;
  /** What `g.place` has returned, in this order on every copy: roads and rooms have no number, but a way to them from here. */
  readonly built: object[] = [];
  private run: GameRun; private tell: Tell | null; /** The same, also while show() runs. */ private readonly tells: Tell | null;
  private parts = new Map<unknown, unknown>();

  /** The world stands and play has begun: what is built now is built on one copy only. */
  plays = false;
  private readonly lacks: (what: string) => void;

  /** `tell`: null on a copy that is told. `lacks`: takes down what players elsewhere miss. */
  constructor(run: GameRun, tell: Tell | null, lacks: (what: string) => void = () => {}) {
    this.run = run; this.tells = tell; this.tell = tell && ((...a) => { if (!this.quiet) tell(...a); }); this.lacks = (what) => { if (!this.quiet) lacks(what); }; /* also through what a game has put by, `const { cam } = g.player`: what it does with that in show() every copy does for itself */ const own: { [k: string]: () => unknown } = {
      place: () => this.part(run.place, (raw, k) => (...a: unknown[]) => { this.late('place', k); const b = raw[k](...a); if (b && typeof b === 'object' && !this.built.includes(b)) this.built.push(b); return b; }),
      world: () => this.part(run.world, (raw, k) => (k === 'add' ? (o: Object3D, ...a: unknown[]) => { const r = raw.add(o, ...a); numbered(run, 'mesh', o, a[0]); return r; } : null)),
      scene: () => this.scene,
      sound: () => this.sound, fx: () => this.said('fx', run.fx, 0),
      ...(tell ? { props: () => this.part(run.props as object, (raw, k) => (HERE.props.has(k as never) ? (...a: unknown[]) => { this.late('props', k); return raw[k](...a); } : null)), people: () => this.part(run.people as object, (raw, k) => (HERE.people.has(k as never) ? (...a: unknown[]) => { this.late('people', k); return raw[k](...a); } : null)), sky: () => this.said('sky', run.sky, 0), cam: () => this.theirs('cam'), ui: () => this.theirs('ui'), input: () => this.his((run.turn ?? run.seats[0]!).g.player as unknown as Player, 'input') } : {}),
    };
    const bound = new Map<PropertyKey, { of: unknown; fn: unknown }>(), near: { [k: string]: () => unknown } = { scene: () => this.scene, sound: () => this.far('sound', run.sound), fx: () => this.far('fx', run.fx), sky: () => this.far('sky', run.sky) }, all = (): typeof own => (this.quiet ? near : own);
    this.game = new Proxy(run, {
      get(_, k) { if (typeof k === 'string' && Object.hasOwn(all(), k)) return all()[k]!(); const v = (run as Any)[k]; if (typeof v !== 'function') return v; let b = bound.get(k); if (!b || b.of !== v) bound.set(k, (b = { of: v, fn: v.bind(run) })); return b.fn; },
      set(_, k, v) { (run as Any)[k] = v; return true; },
    }) as unknown as Game;
  }

  /**
   * Runs show() for a player: every copy does it for everybody, and so nothing of it is told. The game gets the same run there as everywhere, for it may keep something of its own by it, or by its scene: only
   * what goes through it goes straight to this copy's own eyes and ears.
   */
  unheard<T>(fn: () => T): T { const was = this.quiet; this.quiet = true; try { return fn(); } finally { this.quiet = was; } }
  private quiet = false;
  private readonly others = new Map<string, unknown>();
  /**
   * What show() makes heard and seen in the name of somebody who sits elsewhere. A sound in his own ear comes from where he stands, as it does from the rules (`sound`); his surroundings, his music, what is on his
   * lens and what he makes of the sky are his copy's business, and would else be heard and seen here.
   */
  private far(part: 'sound' | 'fx' | 'sky', raw: object): unknown {
    const who = this.run.turn?.g.player as unknown as Player | undefined; if (!who || who.here) return raw; let p = this.others.get(part); if (p) return p; const { run } = this, idle = { done: true, gain: 0, rate: 1, stop() {} };
    this.others.set(part, (p = new Proxy(raw, {
      get: (t: Any, k) => {
        const v = t[k]; if (typeof v !== 'function') return v; if (part === 'sky' ? (SAID.sky as ReadonlySet<PropertyKey>).has(k) : k === 'ambience' || k === 'music') return () => idle; if (part !== 'sound' || (k !== 'play' && k !== 'speak')) return v.bind(t);
        return (id: string, o: Any = {}) => { const him = run.turn!.g.player as unknown as Player; return t[k](id, o.at === undefined ? { ...o, at: him.figure?.object ?? him } : o); };
      },
      set: (t: Any, k, v) => { if (part !== 'sky' && k !== 'lens' && k !== 'wears') t[k] = v; return true; },
    }))); return p;
  }

  private late(part: string, k: string): void { if (this.plays && this.tell) this.lacks(`g.${part}.${k}() is begun during play: players elsewhere do not get it. Begin it in build(), empty or hidden until its time comes.`); }
  /** A part of the engine with some of its calls in other hands. `make`: null for those that go straight through. */
  private part<T extends object>(raw: T, make: (raw: Any, k: string) => ((...a: Any[]) => unknown) | null, set?: (k: string, v: unknown) => void): T {
    let p = this.parts.get(raw) as T | undefined; if (p) return p; const fns = new Map<unknown, unknown>(); // by the function itself: a game may put another one in its place
    this.parts.set(raw, (p = new Proxy(raw, {
      get: (t: Any, k) => { const v = t[k]; if (typeof v !== 'function' || typeof k !== 'string') return v; let f = fns.get(v); if (!f) fns.set(v, (f = make(t, k) ?? v.bind(t))); return f; },
      set: (t: Any, k, v) => { t[k] = v; if (typeof k === 'string') set?.(k, v); return true; },
    }))); return p!;
  }
  private said(name: 'fx' | 'sky', raw: object, seats: number): unknown {
    const tell: Tell = (...a) => this.tell?.(...a); return this.part(raw, (r, k) => ((SAID[name] as ReadonlySet<string>).has(k) ? (...a: unknown[]) => { const back = r[k](...a); return k === 'stream' ? this.lasting(name, back, k, a) : (tell(name, seats, k, a), back); } : null), (k, v) => { if ((SETS[name] as ReadonlySet<string>).has(k)) tell(name, seats, `=${k}`, [v]); });
  }

  // ---- what goes on until it is stopped: a loop, a stream of smoke ------------------------------------------------
  private next = 1;
  readonly live = new Map<number, { what: string; it: Any; gain?: unknown; rate?: unknown }>();
  /** On a copy that is told the game's own code has done its part once the world stands: from then on the numbers come from the other one. */
  counts = true;
  /** `it` is what the game has got for it: it may stop it, or make it louder. `others`: these seats are told it with something else. */
  private lasting(what: string, it: Any, call: string, args: unknown[], seats = 0, others: readonly [seats: number, args: unknown[]] | null = null): unknown {
    if (!this.counts) return it; const tell: Tell = (...a) => this.tell?.(...a), n = it && typeof it === 'object' ? this.next++ : 0, named = n ? `${call}#${n}` : call; tell(what, seats, named, args); if (others) tell(what, others[0], named, others[1]); if (!n) return it; const stop = it.stop?.bind(it); this.live.set(n, { what, it, gain: it.gain, rate: it.rate });
    if (stop) it.stop = (fade?: number) => { if (this.live.delete(n)) this.tells?.(what, 0, `stop#${n}`, fade === undefined ? [] : [fade]); /* from show() as well: what the rules have begun on the way no other copy of the game has in its hands, and it would hum on there for ever */ stop(fade); }; return it;
  }
  /** What a game has turned up or down since the last time, a few times a second. */
  look(): void {
    for (const [n, l] of this.live) { if (l.it.done === true) { this.live.delete(n); continue; } for (const k of ['gain', 'rate', 'rpm', 'load'] as const) { const v = l.it[k], was = (l as Any)[k]; if (typeof v !== 'number' || (typeof was === 'number' && Math.abs(v - was) <= Math.abs(was) * 0.02 + 1e-3)) continue; (l as Any)[k] = v; if (was !== undefined || k === 'rpm' || k === 'load') this.tell!(l.what, 0, `${k}#${n}`, [Math.round(v * 1000) / 1000]); } }
  }

  /**
   * `at: car.position`: that vector is the car's own, so the car is meant, and it is heard from there wherever it goes (sound/index.ts). The others have to be told of the car: of its body, for a voice at
   * somebody's place need not be his own. What goes round (`loops`) may hang on anything that has a number.
   */
  private whose(at: object, loops: boolean): object | null {
    const { run } = this, made = (run as Any).made as Map<string, { all?: readonly Any[] }> | undefined; for (const l of [run.players as readonly Any[], made?.get('people')?.all, made?.get('vehicles')?.all]) { const x = l?.find((q) => q.position === at); if (x) return x.figure?.object ?? x.object ?? x; }
    let it: object | null = null; if (loops) run.scene.traverse((o) => { if (o.position === at && run.things!.word(o)) it = o; }); return it;
  }
  /**
   * A sound at no place in particular is one in the ear of whoever looks through the camera. If it is made in the name of a player, because he has pressed something, it is his: the others hear it from where he
   * stands. From his body, not from him: a tape he plays is not his own voice.
   */
  private get sound(): Game['sound'] {
    const { run } = this; return this.part(run.sound as object, (raw, k) => ((SAID.sound as ReadonlySet<string>).has(k) ? (...a: Any[]) => {
      const s = run.turn, o = (k === 'play' || k === 'speak') && s && a[1]?.at === undefined ? a[1] ?? {} : null; if (!o) { const back = raw[k](...a), it = (k === 'play' || k === 'speak') && a[1]?.at?.isVector3 ? this.whose(a[1].at, !!back?.loop) : null; return this.lasting('sound', back, k, it ? [a[0], { ...a[1], at: it }, ...a.slice(2)] : a); }
      const who = s!.g.player as unknown as Player, there = { ...o, at: who.figure?.object ?? who }, his = 1 << (s!.n - 1), all = run.seats.reduce((m, x) => m | (1 << (x.n - 1)), 0), back = raw[k](a[0], who.here ? o : there);
      return this.lasting('sound', back, k, [a[0], o], his, all === his ? null : [all & ~his, [a[0], there]]);
    } : null), (k, v) => { if (k === 'wears') this.tell?.('sound', 0, '=wears', [v]); }) as Game['sound'];
  }
  /** Something the game hangs into the scene itself: a lamp of its own, a mesh without a body. */
  private get scene(): Scene {
    const { run } = this, raw = run.scene as Any; let p = this.parts.get(raw) as Scene | undefined;
    if (!p) this.parts.set(raw, (p = new Proxy(raw, { get: (t, k) => (k === 'add' ? (...o: Object3D[]) => { t.add(...o); if (!this.quiet) for (const x of o) numbered(run, 'mesh', x); return p; } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]), set: (t, k, v) => { t[k] = v; return true; } }) as Scene)); return p;
  }

  // ---- cameras, screens and buttons of those who sit elsewhere -------------------------------------------------
  /**
   * A player's camera, screen or buttons as the game finds them. Of somebody who sits elsewhere there is a stand-in here that answers for him, a camera without a picture, a screen nobody sees; what is
   * asked of it is done at his own.
   */
  his(p: Player, part: 'cam' | 'ui' | 'input'): Any {
    const raw = (p as unknown as { g: Any }).g[part] as object, { tell } = this, seat = 1 << (p.n - 1); if (!tell || p.here) return raw; const said = SAID[part] as ReadonlySet<string>;
    return this.part(raw, (r, k) => {
      if (part === 'cam' && k === 'cut') return (change: () => void) => { tell('cam', seat, 'cut<', []); try { return r.cut(change); } finally { tell('cam', seat, 'cut>', []); } };
      if (part === 'ui' && HERE.ui.has(k as never)) return (...a: unknown[]) => { if (this.plays) if (a.some((x) => typeof x === 'function')) this.late('ui', k); else tell(part, seat, k, a); return r[k](...a); };
      if (part === 'cam' && k === 'inset') return (...a: unknown[]) => { const no = (): void => { if (this.plays) this.lacks('the second picture of g.cam.inset() is moved or switched by the rules: players elsewhere do not see that. Do it in show().'); }; no(); return this.part(r.inset(...a), (x, j) => (...b) => { no(); return x[j](...b); }, no); };
      if (part === 'ui' && k === 'list') return (...a: Any[]) => { tell(part, seat, k, a); return r.ask(a[0], Object.fromEntries((Array.isArray(a[1]) ? a[1] : []).map((x: Any) => [x?.id, x?.label]))); }; // the rows are on his own screen; here it waits for one of them, like every question
      if (part === 'input' && k === 'relabel') return (...a: unknown[]) => { const says = (): unknown => r.need(a[0], null, 'input.relabel').def.label, was = says(); r.relabel(...a); if (says() !== was) tell(part, seat, k, a); }; // many a game says it in every step
      if (part === 'input' && k === 'look') return (...a: unknown[]) => { this.lacks('g.input.look() is read by the rules: of a player elsewhere it is always 0. Ask where he looks: p.heading and p.pitch.'); return r[k](...a); };
      return said.has(k) ? (...a: unknown[]) => { tell(part, seat, k, a); return r[k](...a); } : null;
    }, (k, v) => { if (part === 'cam' && k === 'holder' && v && this.plays) this.lacks('g.cam.holder = ... is set by the rules: the camera of a player elsewhere stays with him. Set it in show().'); if (part === 'cam' && (SETS.cam as ReadonlySet<string>).has(k)) tell('cam', seat, `=${k}`, [v]); });
  }
  private all: { cam?: Any; ui?: Any } = {};
  /** What the game says while it is nobody's turn goes to every camera and every screen, as `everyone` does it for the run itself. */
  private theirs(part: 'cam' | 'ui'): Any {
    const { run } = this; if (!run.apart) return run[part]; if (run.turn) return this.his(run.turn.g.player as unknown as Player, part);
    return (this.all[part] ??= everyone<Any>({ seats: () => run.there, part: (s) => this.his(s.g.player as unknown as Player, part), as: (s, fn) => (run as Any).for(s, fn), until: (fn) => void run.engine.scripts.run(function* () { yield fn; }, 'a question to everybody'), crews: run.crews }));
  }
}
