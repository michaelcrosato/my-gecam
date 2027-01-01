import { type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Results } from '../contract.ts';
import { putAt, SURFACES, type Wish } from '../core/link.ts';
import { Presses } from '../input/presses.ts';
import type { Car } from '../vehicles/car.ts';
import { apart, changes, type Plain } from './mirror.ts';
import { Delay, Track } from './track.ts';
import { get, headed, In, Out, put, type RecordKind } from './wire.ts';
import { aboard, DT, type Event, kindOf, LATE, Mover, offDeck, onDeck, PRESS, recordOf, SELDOM, shownIn, shownOut, STICK, TOLD, World } from './world.ts';

type Any = any;
type Moved = Exclude<RecordKind, 'player'>;
const UP = new Vector3(0, 1, 0);
/** What the other copy may call here, by part. Its page is somebody else's: nothing beyond this. */
const MAY: { readonly [part: string]: RegExp } = {
  sound: /^(play|speak|music|ambience|contact|engine|stop|gain|rate|rpm|load|=wears)$/, fx: /^(burst|mark|stream|stop|rate|=lens)$/, sky: /^(change|backdrop|=(time|frozen|speed|weather|glow|moonlight|haze|hazeTint|heat|wind))$/, input: /^(rumble|hum|setMode|relabel)$/,
  ui: /^(goal|tell|caption|banner|subtitle|note|ask|list|answer|gauge|draw|race|targets)$/, cam: /^(held|drop|mount|views|along|tripod|wall|film|attend|trackside|helicopter|zoom|focus|shake|glitch|stamp|use|=(faces|whole|capped|exposure|balance|lamp|nightShot))$/,
};
/** Of these the ones that mean something that is going on already. */
const ON = /^(stop|gain|rate|rpm|load)$/;

/**
 * A copy that is told. Whoever sits here moves himself, and what he does to the world he asks for. Everything else is where the copy that decides has said it was: shown as far behind the clock as its
 * messages need to get here, all of it at one moment, and vehicles where they must be by now. What happens waits until the world that is shown here has come to the moment in which it happened.
 */
export class Follower extends World {
  readonly decides = false;
  private readonly delay = new Delay();
  /** The moment of play of the other copy's world that is shown here, in seconds. */
  private shown = 0;
  private tracks = new Map<string, { track: Track; kind: Moved; n: number; rests: boolean }>();
  private events: Event[] = [];
  private me!: Player; private presses!: Presses; private counted: number[] = [];
  /** The last time he pressed something: in which step, and which way he and his camera looked before that step turned them on. */
  private pressed: { n: number; at: readonly number[] } | null = null;
  private others = new Map<number, Mover>();
  /** What was told of each thing the last time, and what this copy has said itself of the one who sits here. */
  private facts = new Map<string, Plain>(); private said = new Map<string, Plain>();
  /** The vehicle he sits in: does he move it, and how often has that changed? */
  private wheel = { k: 0, mine: false };
  /** For whom a thing to use is there at this moment, by the word of the copy that decides, and for whom it has said so. */
  private open = new Map<number, readonly [open: number, told: number]>();
  /** What he has been asked, and in which step: his answer says so, for the next question may be up by the time it gets there. */
  private question: { readonly it: { readonly done: boolean; readonly value: string | null }; readonly n: number } | null = null;
  /** What the game itself offers him at the moment: a button, what it does, and how much of its time it has been held, where it is to be. */
  private prompts: [action: string, label: string, held?: number][] = [];
  /** What is said between the two ends of a cut is done inside it. */
  private cut: Event[] | null = null;
  private wishes: unknown[][] = []; private bumped = -99;

  ask(what: Wish, _who: number, ...n: number[]): void {
    const now = this.n * DT, { run } = this; if (what === 'hit') n.push(n[0] === 2 || (n[0]! < 2 && aboard(run, n[0] ? run.players[n[1]! - 1] : run.things!.get('person', n[1]!))) ? now : n[0] === 1 ? now - (this.others.get(n[1]!)?.delay.back(now) ?? 0) : this.shown); // the moment in which he has seen him there
    this.wishes.push(['ask', what, ...n.map((x) => Math.round(x * 1000) / 1000)]);
  }
  moves(vehicle: object): boolean { return this.wheel.mine && this.me?.vehicle === vehicle; }

  /** Every place that the engine itself keeps: where things and people are and how fast they go, where the lenses are, and what the places have told the game. */
  private kept(): Set<object> {
    const { run } = this, out = new Set<object>(), seen = new Set<object>(); let left = 60000;
    const at = (x: Any, deep: number): void => {
      if (!x || typeof x !== 'object' || seen.has(x) || left-- < 0) return; if (x.isVector3) { out.add(x); return; } seen.add(x); if (x.isObject3D) { out.add(x.position); out.add(x.scale); return; } if (deep <= 0 || ArrayBuffer.isView(x)) return;
      if (x instanceof Map || x instanceof Set || Array.isArray(x)) { for (const v of x.values()) at(v, deep - 1); return; } for (const k of Object.keys(x)) { const d = Object.getOwnPropertyDescriptor(x, k)!; if (!d.get) at(d.value, deep - 1); }
    };
    run.scene.traverse((o) => at(o, 0)); for (const b of this.telling.built) at(b, 6); for (const kind of ['person', 'vehicle', 'door', 'race'] as const) for (const [, x] of run.things!.all<Any>(kind)) { at(x, 1); if (x.position) out.add(x.position); if (x.velocity) out.add(x.velocity); }
    for (const p of run.players as readonly Any[]) { at(p, 1); at(p.g.engine.eye, 1); } return out;
  }
  protected start(): void {
    const kept = this.kept(); if (kept.has(this.state)) this.state = (this.state as Vector3).clone(); // where somebody is, and nothing else: he is moved as all others are, and never by a word about the state
    apart(this.state, { of: (o) => this.names.of(o) ?? this.partOf(o) }, kept);
    const { run } = this, all = run.players as readonly Player[]; this.telling.counts = false; for (const p of all) if (p.here) this.me = p; else this.others.set(p.n, new Mover(p)); this.presses = new Presses((this.me as Any).g.input);
    for (const [w, x] of this.all()) this.facts.set(w, this.plain(x.facts())); for (const p of all) { this.facts.set(`F${p.n}`, this.plain(p.fate())); this.facts.set(`P${p.n}`, this.plain(p.facts())); }
    for (const [n, u] of run.things!.all<Any>('use')) u.when = this.offered(n, u.when); this.said.set('me', this.plain(this.me.facts())); this.wishes.push(['sum', run.things!.sum(), run.things!.counts()]);
    const { lastAsked: it } = (this.me as Any).g.ui; if (it) this.question = { it, n: -1 }; // asked by the first step, which every copy has taken for itself, and maybe over by now: Guest.asked
  }

  /** Is a thing there for him? Its own condition may ask for what only the other copy knows, so that one's word comes first, once it has given it. */
  private offered(n: number, own: ((who: Any) => boolean) | null): ((who: Any) => boolean) | null { return own && ((who) => { const bit = 1 << (who.n - 1), said = this.open.get(n); return said && said[1] & bit ? !!(said[0] & bit) : own(who); }); }

  // ---- what comes in --------------------------------------------------------------------------------------------
  /** Where everything was waits for the next step, as at the host's. */
  private readonly inbox: { d: string; sent: number }[] = [];
  heard(d: unknown, _from: number, sent: number): void { this.trust(() => { if (typeof d === 'string') { if (this.inbox.length > 600) this.inbox.shift(); this.inbox.push({ d, sent }); } else if (Array.isArray(d)) for (const e of d) if (Array.isArray(e) && typeof e[0] === 'number' && typeof e[1] === 'string') this.events.push(e as unknown as Event); }); }
  /** Where everything was in one step. A message that makes no sense changes nothing. */
  private moved(d: string, sent: number): void {
    const r = new In(d), now = this.n * DT, clock = Math.max(now, this.round.now), t = Math.min(r.u(24) / 60, clock), all: (() => void)[] = [];
    while (!r.done && !r.broken) {
      const { kind, n } = headed(r); if (!kind) return; if (kind !== 'player') { const list = get(r, TOLD[kind].layout); all.push(() => this.track(kind, n, this.delay).push(t, list, now)); continue; }
      const s = shownIn(r); all.push(() => { const m = this.others.get(n); if (!m) return; m.k = s.k; if (m.heard(s, now, sent, clock) && s.car) this.track(s.car.kind, s.car.n, m.delay).push(Math.min(s.t / 60, clock), s.car.list, now); });
    }
    if (r.broken) return; this.delay.heard(t, now, sent); for (const f of all) f();
  }
  private track(kind: Moved, n: number, delay: Delay): Track { const key = `${kind}${n}`; let x = this.tracks.get(key); if (!x) this.tracks.set(key, (x = { track: new Track(TOLD[kind].shape, delay), kind, n, rests: false })); x.rests = false; return x.track; }

  // ---- before a step --------------------------------------------------------------------------------------------
  before(n: number): void {
    this.n = n; const had = this.counted; this.counted = this.presses.count(); if (this.counted.some((k, i) => k !== (had[i] ?? 0))) { const s = onDeck(this.run, this.me.take(), [6]), lens = new Quaternion().setFromAxisAngle(UP, (this.me.heading * Math.PI) / 180).multiply((this.me as Any).g.cam.quaternion); this.pressed = { n, at: [s[6]!, s[7]!, ...lens.toArray(), s.at(-1)!] }; } /* before the step: what his own torch or his hands have taken up is used up behind it, and the rules want to know of it as well */ for (const { d, sent } of this.inbox.splice(0)) this.trust(() => this.moved(d, sent)); const now = n * DT, { run, events } = this, t = (this.shown = Math.max(this.shown, now - this.delay.back(now))); while (events.length && events[0]![0] * DT <= t) { const e = events.shift()!; this.trust(() => this.happens(e)); }
    for (const m of this.others.values()) if (!m.p.gone) m.give(now, run); for (const p of this.prompts) (this.me as Any).g.ui.offer(...p);
    for (const x of this.tracks.values()) {
      const thing = x.rests ? null : run.things!.get<Any>(TOLD[x.kind].kind, x.n); if (!thing || (TOLD[x.kind].kind === 'vehicle' && this.moves(thing))) continue; const at = TOLD[x.kind].kind === 'vehicle' ? this.carried(thing, x.track, now) : x.track.view(now); if (!at) continue;
      if (x.kind === 'thing' || x.kind === 'mesh' || x.kind === 'lamp') { const was = thing.position.clone(); (run.world as Any).bodies.forget(thing); if (!thing.parent) run.scene.add(thing); putAt(thing, at); thing.visible = at[7]! > 0.5; if (was.distanceToSquared(thing.position) > 1e-4) (run.world as Any).goes(thing); /* solid where it is, and not where it stood */ } else { const q = x.kind === 'person' ? offDeck(run, at, 11, [6, 7]) : at; if (q) thing.give(q, DT); } // what falls here by itself lies where it is said to lie
      if (TOLD[x.kind].kind !== 'vehicle' && t - x.track.last > 0.3) x.rests = true; // it stands there until it is told of again
    }
  }

  private happens([n, what, ...a]: Event): void {
    if (what === 'call') { const [part, seats, call, args] = a as [string, number, string, Plain[]]; if (!seats || seats & (1 << (this.me.n - 1))) this.call(part, call, args, a, n); }
    else if (this.cut && what !== 'facts' && what !== 'wheel') this.cut.push([n, what, ...a]); else if (Object.hasOwn(this.does, what)) this.does[what]!(...a);
  }
  /** What the other copy may say has happened. */
  private readonly does: { readonly [what: string]: (...a: Any[]) => void } = {
    // Of whoever has left nothing more comes true: it was said before, and he would stand there again.
    facts: (w: string, news: unknown) => {
      const kind = w[0], x = (kind === 'F' || kind === 'P' ? this.run.players[Number(w.slice(1)) - 1] : this.run.things!.by(w)) as Any; if (!x || ((kind === 'F' || kind === 'P') && x.gone)) return; const f = this.whole(w, news, this.facts);
      if (kind === 'F') x.accept(f); else if (kind === 'P') { if (x !== this.me) x.learn(f); } else if (kind !== 'v' || !this.moves(x)) x.learn(f);
    },
    state: (c: unknown) => { this.compares(); this.learn.into(this.state, c); if (this.n - this.looked > 60) { this.looked = this.n; this.was = this.look.take(this.state); } },
    wheel: (seat: number, w: string, k: number, his: number, at: number[] | null) => {
      const m = this.others.get(seat), c = w ? this.run.things!.by(w) as Car | null : null; if (m) { m.k = k; return; } if (seat !== this.me.n) return; this.wheel = { k, mine: his === 1 }; if (!c) return;
      const x = this.track(kindOf(c), this.run.things!.of(c), this.delay); if (at) x.begin(this.shown, at); const now = x.newest && (at || (c.given && !this.rides.has(c))) ? x.view(this.n * DT) : null; if (now && his) c.give(now, DT); if (his) this.rides.delete(c); // from where he sees it by now he drives on
    },
    order: (seat: number, o: Any) => { if (seat === this.me.n && o && typeof o === 'object') this.order(o); },
    say: (who: Plain, text: Plain, o: Plain) => (this.learn.value(who) as Any)?.say?.(String(this.learn.value(text)), this.learn.value(o) ?? {}),
    speak: (text: Plain, o: Plain) => { this.run.sound.speak(String(this.learn.value(text)), this.learn.value(o) as Any); },
    fire: (id: string, from: Plain, dir: Plain, by: Plain, dice: number) => { (this.run.weapons as Any).fire(id, this.learn.value(from), this.learn.value(dir), this.learn.value(by) ?? undefined, dice); },
    blast: (at: Plain, size: number, by: Plain) => { this.run.weapons.blast(this.learn.value(at) as Vector3, size, this.learn.value(by) ?? undefined); },
    thud: (car: Plain, at: Plain, speed: number) => { const c = this.learn.value(car), p = this.learn.value(at); if (c && p) (this.run.vehicles as Any).feel.thud(c, p, speed); },
    throw: (seat: number, from: Plain, v: Plain) => { if (seat !== this.me.n) (this.run.weapons as Any).thrown(this.learn.value(from), this.learn.value(v)); },
    made: (w: string, id: string, o: Plain, at: number[], dice: number, parts: string[] | null, on?: Plain) => this.make(w, id, this.learn.value(o) as Any, at, dice, parts ?? [], on ?? null),
    lamp: (w: string, o: Plain, at: number[] | null) => { const t = this.run.things!; t.expect('lamp', Number(w.slice(1))); const l = this.run.light.lamp(this.learn.value(o) as Any); if (at) { this.run.scene.add(l); putAt(l, at); } },
    race: (w: string, where: Plain, how: Plain) => { const on = this.learn.value(where) as Any, o = this.learn.value(how) as Any; if (!on || !Array.isArray(o?.cars) || o.cars.some((c: unknown) => !c)) return; this.run.things!.expect('race', Number(w.slice(1))); this.run.vehicles.race(on, { ...o, crew: false }); }, // who works in its pits is told by himself
    use: (w: string, what: Plain, how: Plain) => {
      const thing = this.learn.value(what) as Any, o = this.learn.value(how) as Any, n = Number(w.slice(1)); if (!thing || !o) return; this.run.things!.expect('use', n);
      this.me.usable(thing, { label: String(o.label), reach: o.reach, hold: o.hold, weak: o.weak, gaze: Math.max(0, o.gaze), ...(o.seat ? { for: this.run.players[o.seat - 1] } : {}), use() {}, ...(o.asks ? { when: this.offered(n, () => false)! } : {}) });
    },
    open: (w: string, seats: number, told: number) => { this.open.set(Number(w.slice(1)), [seats, told]); },
    offer: (seat: number, ...all: Plain[]) => { if (seat === this.me.n) this.prompts = Array.from({ length: all.length / 3 }, (_, i) => [String(this.learn.value(all[i * 3]!)), String(this.learn.value(all[i * 3 + 1]!)), typeof all[i * 3 + 2] === 'number' ? (all[i * 3 + 2] as number) : undefined]); },
    back: (w: string, o: Plain, at: number[]) => { const t = this.run.things!, x = t.away.get(w) as Object3D | undefined; if (!x || !Array.isArray(at)) return; putAt(x, at); this.run.world.add(x, this.learn.value(o) as Any); t.add(w[0] === 'o' ? 'prop' : 'mesh', x); },
    waves: (n: number, m: number) => { const s = [...(((this.run as Any).seas ?? []) as Iterable<{ waves: number }>)][n]; if (s && Number.isFinite(m)) s.waves = Math.min(12, Math.max(0, m)); },
    boards: (v: Plain, o: Plain) => { const car = this.learn.value(v) as Any; if (car?.controls) this.me.opened(car, this.learn.value(o) as Any); },
    gone: (w: string) => { const { run } = this, x = run.things!.by(w) as Any; if (!x) return; this.tracks.delete(recordOf(w, x)); this.facts.delete(w); if (w[0] === 'u') { run.root.uses.list = run.root.uses.list.filter((u) => u !== x); run.things!.gone(x); this.open.delete(Number(w.slice(1))); } else if (w[0] === 'p' || w[0] === 'v') x.remove(); else if (x.isObject3D) run.world.remove(x as Object3D); else run.things!.gone(x); /* a door of a fridge goes with the fridge */ },
    end: (all: Plain) => { const r = this.learn.value(all) as Results; this.run.over = { ...r, won: r.players?.find((p) => p.n === this.me.n)?.won ?? r.won }; },
  };

  /**
   * The state as it was after somebody's last word about it, once a second. If it is another one before the next word, the game's own code has written into it here: nobody puts that right again, for only what
   * changes where the rules run is told, and from then on the two copies are no longer alike.
   */
  private was: Plain | undefined; private looked = -99;
  private compares(): void {
    const { was } = this; if (was === undefined) return; this.was = undefined; let c = changes(was, this.look.take(this.state) ?? null, this.look.from) as Any; if (c === undefined) return; const way: string[] = []; while (c && typeof c === 'object' && c['~'] && way.length < 6) { const [k] = Object.keys(c['~']); way.push(k!); c = c['~'][k!]; }
    this.lacks(`its state is written to at a player's own machine: "${way.join('.') || 'all of it'}", by show(), a gauge or a drawing. It is no longer the same there as where the rules run, and nobody puts that right. The state belongs to update() and each(); what show() wants to remember belongs into a variable outside of it.`);
  }
  /** Something the game has said to eyes and ears: `call` may have the number of what goes on, 'play#7'. */
  private call(part: string, call: string, args: Plain[], a: unknown[], step: number): void {
    const g = (this.me as Any).g, { live } = this.telling; if (call === 'cut<') { this.cut = []; return; }
    if (call === 'cut>') { const all = this.cut ?? []; this.cut = null; g.cam.cut(() => { for (const e of all) this.trust(() => this.happens(e)); }); return; } if (this.cut) { this.cut.push([step, 'call', ...a]); return; }
    const [name, id] = call.split('#') as [string, string | undefined], n = Number(id); if (!MAY[part]?.test(name)) return; const v = args.map((x) => this.learn.value(x)); if (v.some((x, i) => (x === null || x === undefined) && args[i] !== null && (args[i] as Any).$ !== 'u')) return; // it is about something that is not here (any more)
    if (id !== undefined && ON.test(name)) { const it = live.get(n)?.it; if (it && name === 'stop') { live.delete(n); it.stop?.(v[0]); } else if (it) it[name] = v[0]; return; }
    const to = part === 'cam' || part === 'ui' || part === 'input' ? g[part] : (this.run as Any)[part]; if (name[0] === '=') { to[name.slice(1)] = v[0]; return; } const back = to[name](...v); if (name === 'ask' || name === 'list') this.question = back && { it: back, n: step };
    if (id === undefined || !back || typeof back !== 'object') return; live.set(n, { what: part, it: back }); if (live.size > 200) for (const [k, x] of live) if (x.it.done) live.delete(k);
  }
  /** What the rules have changed of what is his to say, or want him to do. */
  private order(o: Any): void {
    const p = this.me, t = p.torch; for (const k of ['fear', 'tired', 'stamina', 'pitch', 'heading'] as const) if (Number.isFinite(o[k])) p[k] = o[k]; if (typeof o.carry === 'string') p.carry = o.carry ? o.carry.split(',') : [];
    if ('drain' in o || 'at' in o) p.torch = { on: 'on' in o ? !!o.on : t.on, battery: o.battery ?? t.battery, drain: o.drain ?? t.drain, ...(o.at ?? t.at ? { at: o.at ?? t.at } : {}) }; else { if ('on' in o) t.on = !!o.on; if (Number.isFinite(o.battery)) t.battery = o.battery; }
    if (Number.isFinite(o.face)) { if (p.figure) p.figure.face(o.face); else p.heading = o.face; } if (o.car && typeof o.car === 'object') (p.vehicle as unknown as Car | null)?.obey?.(o.car);
  }
  /** Something new: from what it was made there, with the same number and the same chance; `parts`: what comes with it, by the words it has there, `on`: what it stands in. */
  private make(w: string, id: string, o: Any, at: number[], dice: number, parts: string[], on: Plain | null): void {
    const { run } = this, t = run.things!, n = Number(w.slice(1)), place: [number, number, number] = [at[0]!, at[1]!, at[2]!], opens = id.startsWith('opens:'), holder = on === null ? null : this.learn.value(on) as Object3D | undefined; if ((!opens && !Object.hasOwn(run.assets.source.items, id)) || (holder !== null && !holder?.isObject3D)) return;
    const due = (c: string): number[] => parts.filter((q) => q[0] === c).map((q) => Number(q.slice(1))); t.dice = dice || null; t.expect('lamp', ...due('l')); t.expect('door', ...due('d'));
    try { if (w[0] === 'p') { t.expect('person', n); run.people.add(id, { ...o, at: place, facing: at[3]! }); } else if (w[0] === 'v') { t.expect('vehicle', n); (run.vehicles as Any).add(id, { ...o, at: place, facing: at[3]! }); } else if (w[0] === 'o') { t.expect('prop', ...due('o'), n); const stands = { at: place, ...(holder ? { on: holder } : {}) }; if (opens) putAt(run.props.add(id, { ...o, ...stands, facing: 180 - (Math.atan2(2 * (at[6]! * at[4]! + at[3]! * at[5]!), 1 - 2 * (at[3]! ** 2 + at[4]! ** 2)) * 180) / Math.PI, prompt: false /* what one may do with it is told by itself */ }), at);
      else { const { flats } = run.world as unknown as { flats: { object: Object3D }[] }, x = run.props.add(id, { ...o, ...stands, solid: false }); putAt(x, at); if (o.solid) { if (flats.at(-1)?.object === x) flats.pop(); run.world.add(x, { solid: o.solid, surface: o.surface, moves: o.moves }); } /* solid only where it stands, and turned as it is: one would run into what nobody sees */ } } } finally { t.dice = null; for (const k of ['lamp', 'door', 'prop'] as const) t.expect(k); }
  }

  // ---- after a step ---------------------------------------------------------------------------------------------
  tell(n: number): void {
    this.n = n; const { me, wheel, wishes } = this, things = this.run.things!, to = this.round.host, c = me.vehicle as Car | null, mine = c && wheel.mine && (c as Any).take ? c : null;
    if (mine?.contact && mine.contact.speed > 0.6 && (n - this.bumped > 6 || mine.contact.speed > 4)) { this.bumped = n; this.ask('bump', me.n, mine.contact.speed, SURFACES.indexOf(mine.contact.surface), things.of(mine.contact.car)); }
    if (n % SELDOM === 0) { // what he plays with, and how much help he has in aiming: for rules that help some hands and others not
      const f = this.news('me', me.facts(), this.said); if (f !== undefined) wishes.push(['facts', f]); const { device, settings } = (me as Any).g.input, h = { by: device, pad: settings.padAim, touch: settings.touchAim }; if (this.news('hands', h, this.said) !== undefined) wishes.push(['hands', h]); if (mine) { const w = things.word(mine)!, q = this.news(w, mine.facts(), this.said); if (q !== undefined) wishes.push(['car', w, q]); } }
    if (this.question?.it.done) { wishes.push(['answer', this.speech.take(this.question.it.value ?? ''), this.question.n]); this.question = null; } if (wishes.length && this.round.send(wishes, { reliable: true, to })) this.wishes = [];
    if (n % 2) return; const o = new Out(); for (const k of this.counted) o.u(k, 4); for (const h of this.presses.held()) o.u(h ? 1 : 0, 1); for (const x of this.presses.sticks()) o.s(x, STICK[0], STICK[1]); o.u(Math.round((n * DT - this.shown) * 60), LATE); const q = this.pressed, ago = q ? n - q.n : 99; o.u(ago < 32 ? 1 : 0, 1); if (ago < 32) put(o, PRESS, [ago, ...q!.at]); const text = o.raw(shownOut(n, onDeck(this.run, me.take(), [6]), wheel.k, mine ? { n: things.of(mine), kind: kindOf(mine), list: mine.take() } : null)).text;
    if (this.round.send(text, { reliable: false, to })) { this.stats.packets++; this.stats.letters += text.length; this.stats.longest = Math.max(this.stats.longest, text.length); }
  }
}
