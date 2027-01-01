import { type Object3D, Vector3 } from 'three/webgpu';
import type { Area, Done, Facing, Game, Hit, Mood, PeoplePart, Person as Contract, Place, Target } from '../contract.ts';
import type { Assets } from '../core/assets.ts';
import { choose, fail, options } from '../core/errors.ts';
import { diceFor, follows, goneFrom, numbered } from '../core/link.ts';
import { eyesOf, lensesOf, playersOf } from '../core/seats.ts';
import type { Random } from '../core/random.ts';
import type { Hittable, World } from '../world/index.ts';
import { type GroundPoint, learnHanging } from './body.ts';
import type { Clip } from './clips.ts';
import { toward } from './checked.ts';
import { type Act, MOVES } from './acts.ts';
import { Crowd, film, type Told } from './crowd.ts';
import { checkKeys } from './keys.ts';
import { footing } from './footing.ts';
import { habit } from './habits.ts';
import type { Lamp } from '../light/lamps.ts';
import { type FearOptions, Fighter, type FightOptions, standing } from './mind.ts';
import { type Prototype, registerLoaders } from './load.ts';
import { nextGrain } from './look.ts';
import { Person } from './person.ts';
import { type Formation, type SquadOptions, Team } from './squad.ts';
import { type Answer, type ArrestOptions, type EscortOptions, type OrderOptions, Police, type SuspectOptions } from './police.ts';
import type { AppearOptions } from './appear.ts';
import type { StalkOptions } from './stalk.ts';
registerLoaders();
export { Person } from './person.ts';
export { ACTS, GAITS, MOVES } from './acts.ts';
export { HABITS } from './habits.ts';
const ear = new Vector3(), spot = new Vector3(), beam = new Vector3(), UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0), NOBODY: readonly any[] = [];
/** Lux that a lamp gives a place, roughly: all round, or nine times that inside its beam, which goes from `at` along `to`. */
const shed = (l: Lamp, at: Vector3, to: Vector3 | null, p: Vector3): number => { const d2 = Math.max(0.2, at.distanceToSquared(p)), k = (l.lm * l.level) / (12.57 * d2); return !to ? k : (to.x * (p.x - at.x) + to.y * (p.y - at.y) + to.z * (p.z - at.z)) / Math.sqrt(d2) > Math.cos((l.angle * Math.PI) / 360) ? k * 9 : 0; };

declare module '../contract.ts' {
  interface Person {
    // ---- fighting and fearing: one line, then leave them alone
    /**
     * Gives them a weapon and a mind of their own: watch, warn, take cover, fire in bursts, reload, search, run, give up. Replaces an earlier `fight` or `fear`.
     * Done when they are out of it for good: given up (hands up, `mood` 'calm') or dead. A wounded one (`wounded`) is out of it only until somebody helps him up.
     *
     * Sight: 70 m by day, 90 m for somebody who runs, 42 m for one who crouches; at night 4 m plus 20 m for every lux on you (a street lamp near by is as good as day),
     * three times that while your torch is on. 75 degrees to either side of where they face, beyond 45 only half as far, nothing solid in between. They notice you after
     * 0.4 s at 5 m, 0.6 s at 15 m, 1.2 s at 40 m; without a warning the first shot comes 1 s later. Behind their back they notice steps within 4.5 m and a torch within 12 m.
     * Hearing: shots 60 m, running 18 m, walking 6 m, crouched steps 2 m, half as far through walls: they turn there and go and look.
     * Shots hit whoever is in their way. They fire at `against` and at whoever shoots at them, and hold their fire while a friend or anybody uninvolved
     * stands in the line. Every shot passes children by.
     */
    fight(o?: FightOptions): Done;
    /** Unarmed and afraid of somebody: startles, backs away, runs, puts the hands up when cornered (children hide their heads). Done when they have given up, or are dead. */
    fear(o: FearOptions): Done;
    /**
     * Hunts somebody in the dark; for creatures, and for people without a word. It comes nearer in stages, from trunk to trunk and corner to corner, walks when he walks and stops a
     * moment after him, watches, shows half of itself for a second and is gone. Looked at it stands still; when he looks away it is no longer there, and when he does not it draws back. In the end it charges.
     * What it goes by: steps, on dry leaves 39 m when he runs, 15 m when he walks, 4 m when he crouches (half as far on grass, a third on carpet), and a light, `g.player.torch` or
     * `g.cam.lamp`, at 60 m. A dark body it sees from 6 m, one that keeps still from 3 m, crouching as well from 2 m: whoever puts the light out, steps aside and keeps still is lost to it,
     * after 2 s in a charge, after 9 s before. Then it passes close by and gives up; but long darkness brings it back sooner and nearer. Every charge is announced, by a growl, a scream or a
     * snapping branch, 3 s before it can reach him where he stands, never less than 2 s. A house it enters by any door that is not locked; without a way in it prowls round it and shows itself at the windows. It makes its own sounds and raises `g.player.fear`. `g.people.noise(place, 0.4)` leads it astray once it has lost him. `peace()` ends it.
     * With several players: `stalk(g.players)`. It goes for the nearest, and comes to whoever has strayed from the others; the look of any of them stops it.
     */
    stalk(who: Target | readonly Target[], o?: StalkOptions): Stalk;
    /**
     * Shows itself only now and then where the lens can find it (`g.cam.inFrame` with nothing in between), for creatures and people: half behind a tree in the picture, or beside the picture
     * where he looks next. It stands there, looks into the lens, and is gone when somebody comes near, when the lens looks away, or after some seconds, but never while anybody might see it (`g.cam.maySee`). It harms nobody and makes no
     * sound: give it one in 'seen' and 'gone'. Until it comes it is not there, wherever it was put. `peace()` ends it.
     */
    appear(o?: AppearOptions): Appear;
    /** Ends `fight`, `fear`, `stalk` or `appear` from outside: weapon down, `mood` 'calm', takes orders again. */
    peace(): void;
    // ---- police work
    /**
     * Somebody the police come for: until he notices them he goes on with what he is `doing`. An order, a shout from the next room or the sight of an officer startles him: 0.3 s, then he
     * turns to it, hands half up, looks for a way out, and after 0.5 to 1.3 s begins to decide. `complies` and `courage` say how; orders and guns pointed at him wear his will down.
     * People who were never called this answer orders like frightened bystanders. Done when he is in cuffs, or dead.
     */
    suspect(o?: SuspectOptions): Done;
    /** What he does about an order: 'thinking' while he makes up his mind; 'complies' also for whoever has given up a fight. */
    readonly answer: Answer;
    /** Has a gun in the hand, or is just getting it out. */
    readonly armed: boolean;
    /** Hands behind the back, through everything he does: he can walk, kneel, lie, sit and be led, but not hold, aim or fight. Set it yourself for somebody who is in cuffs from the start; false takes them off. */
    cuffed: boolean;
    /**
     * Takes somebody by the arm and leads him to a place or to a car, in whose back he sits down; lifts him from the ground first. Two in step: the prisoner a little ahead, right in front in
     * doors and on stairs. An officer out of a squad goes back to it afterwards. Also for children and the wounded who can walk. Done when they are there.
     */
    escort(who: Person, to: Place | Target, o?: EscortOptions): Done;
    // ---- wounded, but alive
    /** Alive and on their feet. */
    readonly healthy: boolean;
    /** Down but alive. Nobody aims at them any more; goTo, act and other orders do nothing (and are done at once) until somebody helps. */
    readonly wounded: boolean;
    /** Set it to 90 and a shot that would have killed them leaves them wounded for 90 s, unless it does more than 90 to the head, or 150 and more anywhere; without help they die then, and before that of 15 more. 0 (the usual): dead at once. In a squad it is 90. */
    holdsOut: number;
    /** Goes down now: lies or huddles, presses the hands on the wound, calls for help, drops what he holds. The player gets a prompt to patch him up (hold `interact` 2 s), unless they are enemies. `bleeds`: dies after so many seconds, else never. Done when helped or dead. */
    wound(o?: { bleeds?: number; where?: 'belly' | 'leg' | 'arm' }): Done;
    /** Gets a wounded person up again with at least 60 health and his weapon. `by` runs there, kneels and works for `seconds` (3.5); without `by` it happens at once. In a squad they do it by themselves. */
    help(by?: Person | null, o?: { seconds?: number }): Done;
    // ---- posture
    /** Low: squats when still, creeps when moving (1 m/s, `run` 2.1). Harder to see, and behind a wall of 1 m out of sight. */
    crouch: boolean;
    /** Weapon or tool ready in both hands (1) or carried at rest (0). */
    ready: number;
    /** Walk with a character: 'cool', 'old', 'limp', 'drunk', 'zombie', 'tactical', ...; null for their own. */
    gait(name: string | null): void;
    // ---- things and places
    /** Sits down on a thing or at a place. */
    sit(on: Object3D | Place, facing?: Facing): Done;
    /** Gets into a vehicle's seat (hands on the wheel as 'driver'), or onto any object with the eyes at a point of it. null: gets out, beside the door. */
    ride(on: Vehicle | Object3D | null, seat?: 'driver' | 'passenger' | 'back_left' | 'back_right' | Object3D | [number, number, number], o?: { climbs?: boolean; shuts?: boolean; brisk?: number }): Done;
    /** Stretches an arm out towards something and looks there: over there! */
    pointAt(what: Target | Place | null, o?: { seconds?: number }): Done;
    /** Looks there for a moment, then goes back to what it was watching. */
    glanceAt(what: Target | Place, seconds?: number): void;
    /** What the hand holds. A library thing that was named (`hold('microphone')`) has its origin in its middle and its front at +Z, so what you `add` to it sits on it. */
    holding(hand?: 'right' | 'left'): Object3D | null;
    /** Hands over what he holds, or `item`, which he takes from beside him: both stretch a hand, and it changes hands where they meet. Within a step of each other, or at a pilot's or driver's window: whoever sits at controls lays it in his lap, and there it is gone. Done when the other one has it. */
    handTo(to: Person, item?: string | Object3D): Done;
    /** A hand goes to a place, as far as the arm is long, with what it holds, and stays there until it is told null: to hold a lamp up. */
    reach(what: Target | Place | null, hand?: 'right' | 'left'): void;
    /** Lets go of what is in the hand; it falls to the ground. */
    drop(hand?: 'right' | 'left'): Object3D | null;
    /** 'walk', 'talk', 'stand', 'down', 'wounded' or the name of the act. */
    readonly busy: string;
    readonly voice: string;
  }
  /** What `stalk` returns. Done when it has caught him, then it stands there until the game ends or `leave()` sends it off; and when it is over: `peace()`, dead. */
  interface Appear extends Done {
    /** 'away': not there. 'waits': there, but nobody has seen it yet. 'shows': in the picture. 'goes': on its way out of it. */
    readonly state: 'away' | 'waits' | 'shows' | 'goes';
    /** Does the lens see it right now? */
    readonly seen: boolean;
    /** How often it has been seen. */
    readonly count: number;
    on(event: 'seen' | 'gone', fn: () => void): void;
    /** As soon as there is a place for it, instead of waiting its time. */
    show(): void;
    /** Goes, and stays away for so many seconds; without them for good. */
    leave(seconds?: number): void;
  }
  interface Stalk extends Done {
    /** 'away': not there. 'nears': on its way to the next cover. 'watches': behind it. 'searches': has lost him. 'hunts': charges. 'prowls': he is in a house and no way leads in, so it goes round it, looks in at the windows and waits at the doors. */
    readonly state: 'away' | 'nears' | 'watches' | 'searches' | 'hunts' | 'prowls';
    /** Metres between the two; Infinity while it is away. */
    readonly distance: number;
    /** Can it be made out in the picture right now? */
    readonly seen: boolean;
    /** 'comes': begins an approach, unseen, 14 to 30 m away. 'seen': comes into view. 'near': is as close as `near` for the first time in this approach. 'hunt': the warning before a charge. 'lost': does not know any more where he is. 'caught'. `who`: whom it is after; `g.player` is him meanwhile. */
    on(event: 'comes' | 'seen' | 'near' | 'hunt' | 'lost' | 'caught', fn: (who: any) => void): void;
    /** Charges now, with the usual warning; from away it comes into being near by, unseen. While he is in a house it cannot get into it pounds at the door instead. */
    charge(): void;
    /** Goes away, for so many seconds or the usual `rest`; also after 'caught', when the game goes on. */
    leave(seconds?: number): void;
  }
  interface PeoplePart {
    /** Soldiers, a police team, a gang: people who act together. They follow, cover each other, take care of their wounded and need no further code. */
    squad(members: readonly Person[], o?: SquadOptions): Squad;
    /**
     * An order, shouted by the player (voice and caption come by themselves) or by somebody else. Everybody within reach who hears it answers in his own way, see `suspect`; returns who heard it.
     * "On the ground!", "On your knees!", "Turn around!", "Come out!" are understood, everything else means hands up; whoever has given up follows further orders. A second one counts more, a
     * different one within 2.5 s confuses. Without words it says what fits: "Show me your hands!", "Drop it!", "Stop right there!", "Get on the ground!".
     */
    order(words?: string, o?: OrderOptions): readonly Person[];
    /** Whoever has given up can be cuffed: the player holds `interact` beside him for 2 s (prompt "Cuff"), or `by: partner` does it. May be called long before, for everybody in the house. Done when the cuffs are on. */
    arrest(who: Person, o?: ArrestOptions): Done & { remove(): void };
    /** 'answer': somebody has decided ({ who, answer }). 'cuffed': { who, by, armed: he still had a gun in his belt }. */
    on(event: 'answer', fn: (e: { who: Person; answer: Answer }) => void): void;
    on(event: 'cuffed', fn: (e: { who: Person; by: Person | PlayerPart; armed: boolean }) => void): void;
    /** A bullet, a blow or a blast has hit somebody who was alive. `armed`, `surrendered`, `cuffed` and `holding` ('remote', the id of the gun, or null) say how it was in the moment before: the rules of engagement are yours. */
    on(event: 'shot', fn: (e: { who: Person; by: unknown; armed: boolean; surrendered: boolean; cuffed: boolean; holding: string | null; killed: boolean }) => void): void;
    /** A sound people notice: 1 is a shot (60 m), 0.3 running feet, 0.1 a walk. */
    noise(at: Place | Target, loud: number, what?: string, by?: unknown): void;
  }
  /**
   * They keep apart, go from cover to cover under fire while the others shoot, call out what they see, make way for the leader in doors and corridors, catch up
   * unseen when left behind, and never fire along a line with the leader, each other or anybody uninvolved in it. Whoever attacks one of them or the leader is their enemy by itself.
   */
  interface Squad {
    /** Everybody, the wounded and the dead too. */
    readonly members: readonly Person[];
    /** Those on their feet. */
    readonly standing: readonly Person[];
    /** Whom they follow and protect; may be changed. */
    leader: Target | null;
    formation: Formation;
    /** The nearest enemy one of them sees right now: `yield () => squad.contact`. */
    readonly contact: Target | null;
    /** Goes with the leader in formation: how a squad begins. Under fire they go from cover to cover beside him. */
    follow(leader?: Target): void;
    /** All go there; when there is an enemy in turns, some run to the next cover while the others shoot. Done when everybody standing has arrived. They stay there until the next order. */
    goTo(to: Place, o?: { run?: boolean }): Done;
    /** Each finds a place with cover near by (or near `at`) and watches another way, towards the enemy if there is one. Done when all are in place. */
    hold(at?: Place): Done;
    /** Goes for them, wherever they are; without `foes` for everybody who fights them. Done when all of those are dead, wounded or have given up, or when none of the squad is left standing: look at `standing.length`. */
    attack(foes?: Target | Squad | readonly (Target | Squad)[]): Done;
    /**
     * Lines up beside the door, opens it or kicks it in, and goes from room to room, one man to a room. `first`: 'squad' goes in ahead of the leader, 'leader' waits
     * until he is inside. Takes what g.place.house(), rowhouse(), cabin(), rooms(), office() ... return, or a house of your own as { door, rooms }: a place outside the
     * door and one inside each room. Done when every room has been seen (a house of nine rooms on two floors takes them half a minute).
     */
    enter(house: Built | { door: Place; rooms: readonly Place[] }, o?: { first?: 'squad' | 'leader' }): Done;
    /** They take cover and aim, but nobody fires, whatever happens. `ceaseFire(false)` or `attack()` lifts it. */
    ceaseFire(on?: boolean): void;
    /** The first of them who can says it, those named in `by` before the others: nobody speaks when he is dead. */
    say(text: string, o?: { mood?: Mood; loud?: boolean; radio?: Speech['radio']; over?: boolean; must?: boolean; by?: Person | readonly Person[] }): Done;
    /**
     * 'contact' (enemy, who saw him): the first sight after a quiet time. 'hit' (who) and 'down' (who: `who.alive` tells wounded from dead), 'up' (who): is on his
     * feet again. 'clear' (one of them): nobody left to fight, or nobody seen for 15 s; after `enter`, once, when the house is theirs.
     */
    on(event: 'contact', fn: (enemy: Target, by: Person) => void): void;
    on(event: 'hit' | 'down' | 'up' | 'clear', fn: (who: Person) => void): void;
    /** Takes somebody in; he leaves the squad he was in. */
    add(member: Person): void;
    /** Lets somebody go his own way, or all of them: weapon down, free for other orders. */
    release(member?: Person): void;
  }
}

/** Good company for streets, stations and stands. */
const CIVIL = ['man_denim_jacket', 'woman_cardigan', 'man_balding', 'woman_pink_blouse', 'man_grey_jacket', 'woman_long_hair', 'man_beige_sweater', 'woman_blue_blouse', 'man_checked_shirt', 'grandfather', 'woman_short_blond', 'man_diamond_sweater', 'man_track_jacket', 'woman_brown_jacket', 'man_afro', 'man_blue_shirt', 'woman_red_blazer', 'man_hoodie', 'man_red_top', 'man_dark_shirt', 'woman_long_cardigan', 'man_sports_jacket', 'teen_boy_striped', 'teen_girl_hoodie', 'man_black_suit', 'woman_navy_suit', 'woman_skirt_suit', 'man_white_shirt'];
const PACKS = ['motions_rocketbox', 'motions_100style', 'motions_cmu', 'motions_quaternius'];
/** The recordings of the catalogue, a pack for every source. A page has only those of them that its game may play, and packs of which none is left are not in it. */
const MORE = ['rocketbox', '100style', 'cmu', 'quaternius', 'harmony4d', 'robomocap', 'sam', 'deepdance', 'accad', 'parkour', 'piano', 'guitar', 'cyclists', 'vrt', 'vrt3'].map((s) => `motions_more_${s}`);
/** Everybody in the world who is not the player: library people, crowds, and what they know of each other. */
export class People implements PeoplePart, Hittable {
  readonly kind = 'person';
  readonly all: Person[] = [];
  /** A small cast: then everybody's joints are worked out in every step, and it cannot matter who begins to matter when. */
  get few(): boolean { return this.all.length <= 12; }
  readonly clips = new Map<string, Clip>();
  /** Movements this game has made itself. */
  readonly taught = new Map<string, Act>();
  /**
   * A movement of your own, for everybody: `g.people.teach('tip_hat', { about: 'tips his hat', keys: { seconds: 1.8, right: [[0.5, 'brow', 'pinch'], [0.9, 'brow', 'pinch', { off: [0, 0.05, 0.03] }], [1.7, null]] } })`, then
   * `joe.act('tip_hat')`. Hands go to places on the body or in the air at the seconds you say; everything between is worked out. How: `./gecam help moves`.
   */
  teach(name: string, act: Act): void {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9_]*$/.test(name)) fail('people.teach', `"${String(name)}" is no name for a movement`, "use small letters and _: g.people.teach('tip_hat', { ... })."); if (name in MOVES) fail('people.teach', `there is a movement "${name}" already`, 'give yours another name.');
    const v = options('people.teach', act as object, { about: ['string', name], keys: 'object?', m: 'string?', f: 'string?', from: 'number?', to: 'number?', speed: 'positive?', upper: 'boolean?', loops: 'boolean?', stays: 'boolean?', stands: 'boolean?', travels: 'boolean?', shows: 'positive?', thing: 'string?', hand: 'left|right?', touches: 'array?', sounds: 'array|object?', mood: 'string?' }) as Act; if (!v.keys && !v.m) fail('people.teach', `"${name}" says nothing about how it goes`, "give keys: { seconds: 1.8, right: [[0.5, 'brow'], [1.5, null]] }.");
    if (v.keys) checkKeys(v.keys, 'people.teach'); this.taught.set(name, v.keys && !v.m ? { upper: true, ...v } : v);
  }
  private g: Game;
  private assets: Assets;
  private seen = new Map<string, number>();
  private count = 0;

  constructor(g: Game) {
    this.g = g; this.assets = (g as any).assets; this.police = new Police(g, this); (g.world as World).hittables.add(this);
    g.engine.use?.('people in seats', { step: (dt: number) => { for (const p of this.all) p.along(dt); } }, 5.5); // vehicles move at 4, the world at 5, shots fall at 6
  }

  private ready(where: string): void { if (this.clips.size) return; for (const p of [...PACKS, ...MORE.filter((m) => this.assets.has(m))]) for (const c of this.assets.get<Clip[]>(p, 'motions', where)) this.clips.set(c.name, c); learnHanging(this.clip('m_idle_neutral_01', where)); }
  /** Is that recording in this page? @internal */ has_(name: string): boolean { return this.clips.has(name); }
  clip(name: string, where: string): Clip { const c = this.clips.get(name); if (!c) fail(where, `the recording "${name}" is not here`, 'a finished page has only the movements whose names stand in the source of its game as plain strings: write them out, person.act(\'shake_hands\'), or in a list. If it is missing in the tools as well the library is incomplete: run ./setup again.'); this.played.add(name); return c; }
  /** Every recording that somebody has moved by: the packer asks. @internal */
  readonly played = new Set<string>();

  add(id: string, o: { at: Place; facing?: Facing | Target; name?: string; voice?: string; mood?: Mood; doing?: string; holds?: string; health?: number; seed?: string; signed?: boolean; like?: Person }): Person {
    const v = options('people.add', o, { at: 'point', facing: 'any?', name: 'string?', voice: 'string?', mood: ['calm|happy|angry|scared|sad|tired|hurt|drunk', 'calm'], doing: 'string?', holds: 'string?', health: ['positive', 100], seed: 'string?', signed: ['boolean', false], like: 'any?' }), proto = this.assets.get<Prototype>(id, 'person', 'people.add');
    this.ready('people.add');
    const n = this.seen.get(id) ?? 0; this.seen.set(id, n + 1); this.count++;
    // `like`: he takes somebody's place, in the same clothes. The other copies of a shared world are told only whether those were the ones he was photographed in.
    const twin = v.like as Person | boolean | undefined, sown = twin instanceof Person ? twin.sown : v.seed ?? `person ${id} ${n}`, original = twin instanceof Person ? twin.original : typeof twin === 'boolean' ? twin : n === 0 && v.seed === undefined; if (twin !== undefined && typeof twin !== 'boolean' && !(twin instanceof Person)) fail('people.add', '`like` is nobody', 'give the person whose clothes he wears: like: norm.');
    const rng = diceFor(this.g, sown), dice = rng.dice, on = this.g.world.point(v.at), at = !Array.isArray(v.at) || v.at.length !== 2 || /^(sit|lie|sleep)/.test(v.doing ?? '') ? on : footing(this.g, this.g.world as World, on, (x, y, z) => this.all.some((q) => Math.hypot(q.position.x - x, q.position.z - z) < 0.7 && Math.abs(q.position.y - y) < 1)), p = new Person(this.g, this, proto, { at, heading: v.facing === undefined ? rng.range(0, 360) : toward(this.g, v.facing, at, 'people.add', v.name ?? id), name: v.name ?? (n ? `${id} ${n + 1}` : id), voice: v.voice, mood: v.mood, health: v.health, rng, original, ...(twin instanceof Person ? { like: twin } : {}) }); p.sown = sown; p.original = original;
    p.introduced = v.name !== undefined; if (v.signed) p.signed = true;
    this.g.scene.add(p.object); this.all.push(p); numbered(this.g, 'person', p, { id, dice, o: { name: p.name, voice: v.voice, mood: v.mood, health: v.health, signed: v.signed, ...(twin === undefined ? {} : { like: original }) } }); if (v.holds) p.hold(v.holds); if (v.doing && !follows(this.g)) p.habit = habit(v.doing, p, this.g);
    this.fresh.push({ p, since: this.g.time }); return p;
  }
  /** Who sits there, or is on his way to that seat, besides `me`; `there`: only who sits already. @internal */
  sitter(at: Vector3, me: Person, within: number, there = false): Person | null { for (const q of this.all) if (q !== me && q.has(at, within, there)) return q; return null; }
  /** Who has come into the world and has not been looked after yet. */
  private readonly fresh: { p: Person; since: number }[] = [];
  /** Whoever was put into a wall, under a staircase or between furniture stands there for the whole game, and in the picture nobody misses him: the report of `./gecam play` says so. Once for each, a second after he has come, when everything stands. */
  private shutIn(p: Person): void {
    if (!p.alive || p.driven || p.riding || p.afloat || !p.object.visible || /^(down|lie|sleep|prone|sit)/.test(p.busy)) return; const W = this.g.world as World; if (W.roomy(p.position) || ((this.g as any).made?.get('vehicles')?.boats as readonly { skipper: unknown; holds(at: Vector3): boolean }[] | undefined)?.some((b) => b.skipper === p || b.holds(p.position)) /* close to his wheel, on a deck that heels */) return; // a small room is a pocket as well: from there he gets to somebody through its door
    let from = this.stand(); if (!from.length) from = this.all.filter((q) => q !== p && W.roomy(q.position)).slice(0, 2).map((q) => q.position.clone()); if (!from.length || this.follows(p.position, from)) return; const { x, y, z } = p.position;
    // On a soap box, on a wall or in deep water no way leads to him either, and that is as it should be: he has to be closed in, by walls at his chest or by furniture at his knees, or have hardly a roof over his head.
    let door = false; const at = new Vector3(), dir = new Vector3(), closed = (h: number): boolean => { let n = 0; for (let i = 0; i < 8; i++) { const q = W.solidRay(at.set(x, y + h, z), dir.set(Math.sin(i * 0.7854), 0, Math.cos(i * 0.7854)), 1.1); if (q?.object && W.moves(q.object)) door = true; /* whoever hides in a wardrobe does so on purpose */ if (q) n++; } return n > 6; }, walls = closed(1.2), things = closed(0.45); if (door) return; if (!W.inside(at.set(x, y + 1, z)) && !walls && !things && !W.solidRay(at.set(x, y + 0.4, z), UP, 1.15)) return;
    this.g.log(`${p.name} stands at [${x.toFixed(1)}, ${z.toFixed(1)}], and no way leads there: is that in a wall, under the stairs, between furniture?`);
  }
  /** Somebody of whom nobody here knows: he is in no list, meets nobody and is met by nobody. The other players of a ghost race (hub/ghosts.ts). */
  apart(id: string, name: string, rng: Random): Person {
    this.ready('hub.as'); const p = new Person(this.g, this, this.assets.get<Prototype>(id, 'person', 'hub.as'), { at: new Vector3(), heading: 0, name, voice: 'none', mood: 'calm', health: 100, rng, original: true }); this.g.scene.add(p.object); return p;
  }
  forget(p: Person): void { const i = this.all.indexOf(p); if (i >= 0) this.all.splice(i, 1); goneFrom(this.g, p); }
  /** Many background people for the price of one or two. `look`: what they all face, for those who watch or cheer. */
  crowd(o: { area?: Area; seats?: readonly Place[]; count: number; ids?: readonly string[]; doing?: 'walk' | 'stand' | 'cheer' | 'sit' | 'dance' | 'mosh'; look?: Place; knows?: readonly ('stand' | 'cheer' | 'clap' | 'dance' | 'mosh')[] }): Object3D {
    const v = options('people.crowd', o as any, { knows: 'array?', area: 'object?', seats: 'array?', count: 'integer', ids: 'array?', doing: ['walk|stand|cheer|sit|dance|mosh', o?.seats ? 'sit' : 'walk'], look: 'point?' }), seats = v.seats ? v.seats.map((q: Place) => this.g.world.point(q)) : null; if (seats && !seats.length) fail('people.crowd', 'there are no seats', 'give the middles of their tops: seats: [[3.9, 0.8, 30.8], ...].'); if (v.count < 1 || v.count > 400) fail('people.crowd', `the count is ${v.count}`, 'use 1 to 400 people; put several crowds in different places instead of one huge one.');
    const A = (v.area ??= seats ? { round: seats[0]!, radius: 9 } : undefined) as any; if (!A || !(A.round && A.radius > 0) && !(Array.isArray(A.from) && Array.isArray(A.to)) && !(Array.isArray(A.along) && A.along.length > 1 && A.width > 0)) fail('people.crowd', `the area is ${JSON.stringify(v.area)?.slice(0, 80)}`, 'use { round: place, radius: 12 }, { from: [x1, z1], to: [x2, z2] } or { along: [place, place], width: 4 }.');
    this.ready('people.crowd'); const ids: string[] = v.ids ?? this.loaded(); if (!ids.length) fail('people.crowd', 'nobody is loaded to make a crowd of', `name some: ids: ['${CIVIL.slice(0, 8).join("', '")}'].`);
    const c = new Crowd(this.g, ids.map((id) => this.assets.get<Prototype>(id, 'person', 'people.crowd')), this.clips, { area: v.area, count: v.count, doing: v.doing, seats, look: v.look ? this.g.world.point(v.look) : null, knows: v.knows?.map((k: string) => choose('people.crowd', 'thing a crowd can be told', k, { stand: 'stand', cheer: 'cheer', clap: 'clap', dance: 'dance', mosh: 'mosh' })) as Told[] | undefined }, this.g.rng.fork(`crowd ${this.crowded++}`));
    c.object.addEventListener('added', () => { if (!this.crowds.includes(c)) this.crowds.push(c); }); c.object.addEventListener('removed', () => { const i = this.crowds.indexOf(c); if (i >= 0) this.crowds.splice(i, 1); }); this.g.scene.add(c.object); return c.object;
  }
  /** Those that are in the world. One that is taken out of it rests, and nobody here keeps it: put back it goes on. */
  readonly crowds: Crowd[] = []; private crowded = 0;
  /** Is it there, or has what the game had put it into been taken away with it? */
  private there(c: Crowd): boolean { let o: Object3D = c.object; while (o.parent) o = o.parent; return o === this.g.scene; }
  /** A shot has fallen there: every crowd runs from it, on each copy of the run by itself. @internal */
  scatter(at: Place | Vector3): void { at = this.g.world.point(at as Place); for (const c of this.crowds) if (this.there(c)) c.scare(at); }
  /** Civilians that are in the pack already, when a game does not say who is in the crowd. */
  private loaded(): string[] { const items = (this.assets.source as any).items, all = Object.keys(items).filter((id) => items[id].kind === 'person' && this.assets.has(id) && !items[id].data?.child && !/creature/.test(id)), plain = all.filter((id) => CIVIL.includes(id)); return (plain.length ? plain : all).slice(0, 12); }
  /** Grown-ups who are here already, for a player who has to have a body and was given none: everyday people first. @internal */
  ordinary(): string[] { const items = (this.assets.source as any).items, all = Object.keys(items).filter((id) => items[id].kind === 'person' && this.assets.has(id) && !items[id].data?.child && !/creature/.test(id)); return [...all.filter((id) => CIVIL.includes(id)), ...all.filter((id) => !CIVIL.includes(id))]; }
  nearest(to: Vector3, o: { within?: number; except?: readonly Contract[] } = {}): Person | null { let best: Person | null = null, d = o.within ?? Infinity; for (const p of this.all) { if (!p.alive || !p.object.visible || o.except?.includes(p)) continue; const e = Math.hypot(p.position.x - to.x, p.position.z - to.z); if (e < d && Math.abs(p.position.y - to.y) < 2.5) { d = e; best = p; } } return best; }

  // ---------------------------------------------------------------------------------------------- what people know of each other
  /** The player on foot, if there is one. Of several the one whose turn it is: who shouts, who has pressed. */
  get player(): { position: Vector3 } | null { const p = (this.g as any).made?.get('player'); return p && (p as any).mode !== 'none' ? p : null; }
  /** Everybody who plays and is somewhere. */
  get players(): readonly any[] { const all = playersOf(this.g) as readonly any[]; return all.length > 1 ? all.filter((p) => p.mode !== 'none') : all.length && all[0].mode !== 'none' ? all : NOBODY; }
  /** The player nearest to a place, and how far away he is; null where there is none. */
  nearestPlayer(p: { x: number; z: number }): { who: any; far: number } | null { let who: any = null, far = Infinity; for (const q of this.players) { const d = Math.hypot(q.position.x - p.x, q.position.z - p.z); if (d < far) { far = d; who = q; } } return who && { who, far }; }
  /** The lenses: people look into them. There is one for each picture somebody looks at. */
  private readonly lenses: (Target & { isLens: true })[] = [{ position: new Vector3(), isLens: true } as any];
  get camera(): Target & { isLens: true } { return this.lenses[0]!; }
  /** The one that is nearest to somebody. */
  lensNear(p: Vector3): Target & { isLens: true } { let best = this.lenses[0]!; if (this.lenses.length > 1) for (const l of this.lenses) if (l.position.distanceToSquared(p) < best.position.distanceToSquared(p)) best = l; return best; }
  /** A push away from everybody who is too close, stronger ahead than behind. */
  keepOff(me: Person, wx: number, wz: number): [number, number] {
    let x = 0, z = 0; if (me.slim) return [0, 0]; const v = Math.hypot(wx, wz), p = me.position, add = (qx: number, qz: number, qy: number, r: number) => {
      const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz); if (d > 1.7 || Math.abs(qy - p.y) > 1.6) return;
      if (d < r) { const k = (r - d) * 3.2; x += (dx / (d || 1)) * k; z += (dz / (d || 1)) * k; }
      if (v > 0.3) { const ahead = -(dx * wx + dz * wz) / v / (d || 1); if (ahead > 0.35) { const side = dx * wz - dz * wx > 0 ? 1 : -1, k = (1.7 - d) * ahead * 0.75; x += (wz / v) * side * k; z += (-wx / v) * side * k; } } };
    for (const q of this.all) if (q !== me && q.alive && !q.driven && q.object.visible && q !== me.led && q !== me.leads && !q.slim) add(q.position.x, q.position.z, q.position.y, 0.55);
    if (!me.driven && !(me.passes > 0)) for (const pl of this.players) add(pl.position.x, pl.position.z, pl.position.y, 0.65);
    return [x, z];
  }
  /** The line from a cameraman's lens, or one on a tripod, to the face it films right now. Nobody stands about in it. Null while nobody films anybody. */
  private sight: { x: number; y: number; z: number; fx: number; fz: number; far: number } | null = null;
  private watchLens(): void {
    const h = (this.g as any).made?.get('cam')?.holder, to = h?.own ? null : (h?.face as Vector3 | null | undefined), e = this.g.engine.eye.position; this.sight = null; if (!to) return;
    const x = to.x - e.x, z = to.z - e.z, far = Math.hypot(x, z); if (far > 1.3 && far < 25) this.sight = { x: e.x, y: e.y, z: e.z, fx: x / far, fz: z / far, far };
  }
  /** Is it whoever stands here that is filmed? Then the way the lens looks at him. */
  filmed(at: Vector3): { fx: number; fz: number } | null { const s = this.sight; return s && Math.hypot(s.x + s.fx * s.far - at.x, s.z + s.fz * s.far - at.z) < 0.7 ? s : null; }
  /** Is this place in that line? Then where from the lens it is, and the way the lens looks. Behind the cameraman, beside him and beside whom he films there is room for everybody. */
  before(x: number, y: number, z: number, wide = 0.56): { dx: number; dz: number; fx: number; fz: number } | null {
    const s = this.sight; if (!s || Math.abs(s.y - y - 1.3) > 0.9) return null; const dx = x - s.x, dz = z - s.z, on = dx * s.fx + dz * s.fz; return on < 0.3 || on > s.far - 0.6 || Math.abs(dz * s.fx - dx * s.fz) > wide ? null : { dx, dz, fx: s.fx, fz: s.fz };
  }
  /**
   * Can the player, or one of them, get there on foot, as the doors stand now? A locked one is no obstacle if he can kick it in. Whoever runs from him goes nowhere else: a game would
   * wait for ever for somebody who sits behind a door that nobody can open. `at`: where they stand, for whoever takes several steps to find out.
   */
  follows(to: Vector3, at: readonly Vector3[] = this.stand()): boolean { return !at.length || at.some((p) => this.gets(p, to)); }
  /** Where the player stands, or all of them. */
  stand(): Vector3[] { return this.players.map((p) => p.position.clone()); }
  private gets(me: Vector3, to: Vector3): boolean {
    const W = this.g.world, doors = this.police.doors(); let from: Vector3 = me.clone();
    const there = (p: Vector3): boolean => { const d = Math.hypot(p.x - to.x, p.z - to.z); return Math.abs(p.y - to.y) < 1 && (d < 0.5 || (d < 1.7 && W.sees(ear.set(p.x, p.y + 1.2, p.z), spot.set(to.x, to.y + 0.7, to.z)))); }; // within reach of a hand
    for (let i = 0; i < 4; i++) {
      const way = W.path(from, to), end = way[way.length - 1], door = end && doors.find((d) => d.locked && Math.hypot(d.position.x - end.x, d.position.z - end.z) < 0.5 && Math.abs(d.position.y - end.y) < 1), near = (door ? way[way.length - 2] : end) ?? from; // it ends in the middle of the first locked door
      if (there(near)) return true; if (!door || !(door.strength > 0) || !door.sides) return false;
      const [p, q] = door.sides as [Vector3, Vector3]; from = (p.distanceToSquared(near) > q.distanceToSquared(near) ? p : q).clone(); // on from behind it
    }
    return false;
  }
  /** Somebody speaks: those who stand near turn their eyes. */
  spoken(who: Person, seconds: number, loud: boolean): void { for (const p of this.all) if (p !== who && p.position.distanceTo(who.position) < (loud ? 18 : 6)) p.listen(who, seconds); }
  ground(x: number, z: number, y: number): GroundPoint { const w = this.g.world as World; let g: { y: number; normal: Vector3 } = w.ground(x, z, y + 0.38); if (y - g.y > 0.4) { const h = w.solidRay(ear.set(x, y + 0.38, z), DOWN, 0.8); if (h && h.normal.y > 0.45) g = { y: h.point.y, normal: h.normal }; } /* a table that is of one piece with the floor of its house hides the floor under it: feet went half a metre into the ground there */ const t = g.normal.y < 0.97 && w.flights.length ? w.stair(x, z, g.y) : null; return t === null ? { y: g.y, nx: g.normal.x, ny: g.normal.y, nz: g.normal.z } : { y: t, nx: 0, ny: 1, nz: 0 }; }

  ray(from: Vector3, dir: Vector3, max: number, ignore: readonly unknown[] | undefined): Hit | null {
    let best: Hit | null = null, d = max;
    for (const p of this.all) {
      if (p.child || !p.object.visible || ignore?.includes(p) || ignore?.includes(p.object)) continue; // shots pass children by
      const h = p.ray(from, dir, d); if (!h) continue; d = h.distance;
      best = { point: from.clone().addScaledVector(dir, d), normal: h.normal, distance: d, surface: 'flesh', object: p.object, person: p, vehicle: null, part: h.part } as Hit & { part: string };
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------------- what can be heard and seen
  /** A sound that people notice: 1 is a shot (heard at 60 m), 0.3 running feet, 0.1 a walk. Walls halve the way it carries. */
  noise(where: Place | Target, loud: number, what = 'noise', by: unknown = null): void {
    const at = (where as Vector3).isVector3 ? where as Vector3 : this.g.world.point((Array.isArray(where) || (where as Object3D).isObject3D ? where : (where as { position?: Vector3 }).position ?? where) as Place);
    for (const p of this.all) { if (p === by || !p.alive || !p.mind?.heard) continue; const d = p.position.distanceTo(at), far = loud * 60; if (d > far || (d > far * 0.5 && !this.carries(p.position, at, d))) continue; p.mind.heard(at, loud, what, by); }
    if (what === 'shot') this.scatter(at);
  }
  /** Is there nothing in between that dampens a sound? A trunk or a post does not. */
  private carries(to: Vector3, at: Vector3, d: number): boolean { const x = ((to.z - at.z) / d) * 1.2, z = ((at.x - to.x) / d) * 1.2; for (const k of [0, 1, -1]) if (this.g.world.sees(ear.set(to.x, to.y + 1.6, to.z), spot.set(at.x + x * k, at.y + 0.5, at.z + z * k))) return true; return false; }
  /** A round flies past: it frightens those it was meant for, and makes an enemy of whoever fires that close to somebody's head. */
  passing(from: Vector3, dir: Vector3, by: Target): void {
    for (const q of this.all) {
      if (q === by || !(q.mind instanceof Fighter)) continue; const foe = q.mind.foes.some((f) => this.same(f.who, by)); if (!foe && this.allied(q, by)) continue;
      spot.copy(q.position).setY(q.position.y + 1.2).sub(from); const k = spot.dot(dir); if (k <= 0 || k > 90) continue; const d = spot.addScaledVector(dir, -k).length(); if (d > (foe ? 1.3 : 0.9)) continue; if (!foe) q.mind.know(by); q.mind.passed(d);
    }
  }
  /** The player and the body he wears are one and the same. */
  private same(a: unknown, b: unknown): boolean { if (a === b) return true; for (const p of playersOf(this.g)) { const own = p.person ?? p.double; if (own && ((a === p && b === own) || (b === p && a === own))) return true; } return false; }
  /** Is this one out to get that one? `b` may be g.player or the body he wears. */
  hostile(a: Person, b: unknown): boolean { return a.mind instanceof Fighter && !a.mind.done && a.mind.foes.some((f) => this.same(f.who, b)); }
  /** On the same side: in one squad, or armed against the same enemy and not against each other. */
  allied(a: Person, b: unknown): boolean {
    if (this.squads.some((s) => s.has(a) && s.has(b))) return true; const m = a.mind, n = (b as Person | null)?.mind;
    return m instanceof Fighter && n instanceof Fighter && !this.hostile(a, b) && !this.hostile(b as Person, a) && m.foes.some((f) => n.foes.some((x) => this.same(x.who, f.who)));
  }
  /** Who stands where a shot came from, unless he is on the same side. */
  shooterAt(from: Vector3, me: Person): Target | null {
    let best: Target | null = null, d = 1.7; const look = (t: Target, p: Vector3) => { const c = (t as any).chest as Vector3 | undefined, e = c instanceof Vector3 ? c.distanceTo(from) : Math.hypot(p.x - from.x, p.y + 1.2 - from.y, p.z - from.z); if (e < d && !this.allied(me, t)) { d = e; best = t; } };
    for (const pl of this.players) look(pl, pl.position); for (const q of this.all) if (q !== me && q.alive && !q.driven && q.mind instanceof Fighter) look(q, q.position); return best;
  }
  /**
   * Somebody who must not be hit stands in the line of fire. With `beyond` they are careful: nobody within half a metre of where the round goes (elbows stick out), nor so many metres
   * behind the enemy, and whoever ducks may get up at any moment. Without, only those are spared who would really be hit.
   */
  inLine(me: Person, from: Vector3, dir: Vector3, far: number, foes: readonly { who: unknown }[], beyond = 0): boolean {
    const flat = dir.x * dir.x + dir.z * dir.z, near = (p: Vector3, tall: number, wide = beyond ? 0.46 : 0.22): boolean => {
      if (flat < 1e-6) return false; const dx = p.x - from.x, dz = p.z - from.z, k = (dx * dir.x + dz * dir.z) / flat; if (Math.hypot(dx, dz) < 0.36 && from.y > p.y && from.y < p.y + tall) return true; /* the muzzle is in his ribs */ if (k < 0.25 || k > far + beyond || Math.hypot(dx - dir.x * k, dz - dir.z * k) > wide + (beyond ? Math.min(0.35, k * 0.01) : 0)) return false;
      const h = from.y + dir.y * k - p.y; return h > -0.25 && h < tall + (beyond ? 0.25 : 0.05) && (k < far || !this.g.world.ray(from, dir, k, { people: false })); // behind the enemy only as far as the round flies
    };
    for (const q of this.all) if (q !== me && q.alive && !q.driven && !(standing(q) && foes.some((f) => f.who === q)) && (q.wounded ? near(q.position, Math.max(1, q.eye(ear).y - q.position.y + 0.2), 0.9) : /* whoever has just been hit is still falling */ near(q.position, beyond || !(q.crouching || /cower|crouch|kneel|lie/.test(q.busy)) ? 1.75 : 1.15))) return true;
    return this.players.some((pl) => !foes.some((f) => this.same(f.who, pl)) && near(pl.position, 1.75));
  }
  /**
   * Bodies are solid: whoever is walked into makes room. Where he cannot, the player gets no further, but not for long: in a corner one of the two has to get by. And a player who stands in a doorway or at the foot of the
   * stairs holds up nobody who leads somebody out, or he would have their backs before his lens for as long as he looks round: after half a second the two are past him.
   */
  private solid(dt: number): void {
    const all = this.all; for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i].position, b = all[j].position, dx = b.x - a.x; if (dx > 0.4 || dx < -0.4) continue; const dz = b.z - a.z, d = Math.hypot(dx, dz); if (d >= 0.4 || d < 1e-4 || Math.abs(a.y - b.y) > 1.5 || !all[i].solid || !all[j].solid || all[i].squeezing || all[j].squeezing || all[i].leads === all[j] || all[j].leads === all[i]) continue;
      const k = Math.min((0.4 - d) / 2, dt * (0.9 + all[i].speed + all[j].speed)); /* who only stands there, for a movement has led him so near, gives way with the next steps and is not beside himself at once */ all[i].shift(-dx / d, -dz / d, k); all[j].shift(dx / d, dz / d, k);
    }
    const walk = this.players.filter((q) => !q.vehicle && q.alive !== false); if (!walk.length) return; let pl = walk[0], at = pl.position as Vector3;
    for (const p of this.all) {
      if (walk.length > 1) { let near = Infinity; for (const q of walk) { const d = (q.position.x - p.position.x) ** 2 + (q.position.z - p.position.z) ** 2 + (Math.abs(q.position.y - p.position.y) > 1.5 ? 1e6 : 0); if (d < near) { near = d; pl = q; } } at = pl.position; } // of several the one who stands nearest to him
      if (!p.solid || p.slim || Math.abs(p.position.y - at.y) > 1.5) continue; const dx = p.position.x - at.x, dz = p.position.z - at.z, d = Math.hypot(dx, dz), lack = 0.46 - d, vx = pl.velocity?.x ?? 0, vz = pl.velocity?.z ?? 0, v = Math.hypot(vx, vz);
      if (p.leads || p.led) { if (p.passes > 0) { p.passes -= dt; continue; } if (p.getsOn(d < 1.05 && (p.busy === 'walk' || !!p.leads), dt) > 0.5) p.passes = 1.6; } else p.passes = 0;
      if (v > 0.4 && d < 0.95) p.aside(dx, dz, vx / v, vz / v, dt);
      if (lack <= 0 || d < 1e-4) { p.pressed = Math.max(0, p.pressed - dt); continue; }
      if (p.pressed > 1.2) { if ((p.pressed += dt) > 2.4) p.pressed = 0; continue; }
      const x = dx / d, z = dz / d, far = p.shift(x, z, lack); if (far >= lack - 0.01) continue; p.pressed += dt; if (this.g.world.sees(ear.set(at.x, at.y + 0.9, at.z), spot.set(at.x - x * (lack - far + 0.3), at.y + 0.9, at.z - z * (lack - far + 0.3)))) { at.x -= x * (lack - far); at.z -= z * (lack - far); }
    }
    // Those who play never bar each other's way: they only drift apart when they stand in one another.
    for (let i = 0; i < walk.length; i++) for (let j = i + 1; j < walk.length; j++) { const a = walk[i].position as Vector3, b = walk[j].position as Vector3, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d >= 0.5 || Math.abs(a.y - b.y) > 1.2) continue; const x = d > 1e-3 ? dx / d : 1, z = d > 1e-3 ? dz / d : 0, k = Math.min(0.5 - d, 0.9 * dt) / 2; for (const [p, s] of [[a, -1], [b, 1]] as const) if (this.g.world.sees(ear.set(p.x, p.y + 0.9, p.z), spot.set(p.x + x * s * 0.35, p.y + 0.9, p.z + z * s * 0.35))) { p.x += x * s * k; p.z += z * s * k; } }
  }
  readonly squads: Team[] = [];
  readonly police: Police;
  order(words?: string, o?: OrderOptions): readonly Person[] { return this.police.order(words, o); }
  arrest(who: Contract, o?: ArrestOptions): Done & { remove(): void } { return this.police.arrest(who as Person, o); }
  on(event: 'answer' | 'cuffed' | 'shot', fn: (e: any) => void): void { this.police.on(event, fn); }
  squad(members: readonly Contract[], o: SquadOptions = {}): Team { const s = new Team(this.g, this, members as Person[], o); this.squads.push(s); return s; }
  /** Tells everybody on the same side who the enemy is and where. */
  alarm(p: Person, foe: Target): void { for (const q of this.all) if (q !== p && q.mind instanceof Fighter && q.position.distanceTo(p.position) < 26 && q.mind.foes.some((f) => f.who === foe)) q.mind.heard((foe as any).position.clone(), 0.6, 'call'); }
  /** Rough light at a place in lux: day, and at night every lamp near by. Enough to tell who stands in the dark. `walls`: only lamps with nothing solid in between, for rooms. */
  lightAt(p: Vector3, without?: Vector3, walls = false): number {
    let lux = 0;
    if (!this.g.sky.night) lux = this.g.world.ray(p, UP, 30, { people: false }) ? 40 : 2000; else lux = 0.25 + this.g.sky.glow * 12;
    const all = this.lamps(), at = this.spots; for (let i = 0; i < all.length; i++) {
      const l = all[i]!; if (!l.on || lux > 60 || (at[i * 3]! - p.x) ** 2 + (at[i * 3 + 1]! - p.y) ** 2 + (at[i * 3 + 2]! - p.z) ** 2 > 2500) continue; l.updateWorldMatrix(true, false); spot.setFromMatrixPosition(l.matrixWorld);
      if (without && spot.distanceToSquared(without) < 2.5) continue; const e = l.matrixWorld.elements, k = shed(l, spot, l.kind === 'spot' || l.kind === 'headlamp' ? beam.set(-e[8], -e[9], -e[10]).normalize() : null, p); if (!walls || k < 0.2 || this.g.world.sees(ear.subVectors(p, spot).setLength(Math.min(0.35, spot.distanceTo(p) * 0.5)).add(spot), p)) lux += k;
    }
    // The torch in a player's hand is turned only when a picture is taken: reckoned from where he stands and looks, or a run without pictures would take another course.
    for (const { who, lamps } of this.torches) {
      const me = who ?? (this.player as any); if (!me?.torch?.on || me.mode === 'none' || lux > 60) continue;
      this.pointed(me); if (!(without && spot.distanceToSquared(without) < 2.5)) for (const l of lamps) lux += shed(l, spot, beam, p);
    }
    // Headlights are lamps only near the camera, and only while pictures are taken: the cars themselves know what they light.
    if (lux <= 60) lux += (this.g as any).made?.get('vehicles')?.lightAt?.(p, without) ?? 0;
    return lux;
  }
  /** Lux that the light he carries himself throws there: the torch, whose hot spot wanders about the middle of what he looks at, or the lamp on the camera. Here exactly and not roughly: it is what one finds things with. */
  carried(p: Vector3): number {
    let lux = 0; this.lamps();
    const cast = (l: Lamp, at: Vector3, wide: number): void => { const d2 = Math.max(0.2, at.distanceToSquared(p)), k = Math.cos((wide * Math.PI) / 360); if ((beam.x * (p.x - at.x) + beam.y * (p.y - at.y) + beam.z * (p.z - at.z)) / Math.sqrt(d2) > k) lux += (l.lm * l.level) / (6.283 * (1 - k) * d2); };
    for (const { who, lamps } of this.torches) { const me = who ?? (this.player as any); if (!me?.torch?.on || me.mode === 'none') continue; this.pointed(me); for (const l of lamps) cast(l, spot, Math.max(26, l.angle)); }
    const eyes = eyesOf(this.g); lensesOf(this.g).forEach((c, i) => { const top = (c as any)?.top as Lamp | null | undefined, eye = eyes[i]!; if (top?.on) { beam.set(0, 0, -1).applyQuaternion(eye.quaternion); cast(top, spot.copy(eye.position), top.angle); } }); return lux;
  }
  /** Where the light of somebody's torch starts, and where to. */
  private pointed(me: { heading: number; pitch?: number; chest: Vector3 }): void { const h = (me.heading * Math.PI) / 180, t = ((me.pitch ?? 0) * Math.PI) / 180; beam.set(Math.sin(h) * Math.cos(t), Math.sin(t), -Math.cos(h) * Math.cos(t)); spot.copy(me.chest).addScaledVector(beam, 0.5); }
  /**
   * All lamps there are, looked for twice a second of game time. Not those of the last picture: a run without pictures would take another course. Without the
   * light of a shot, which goes out picture by picture and is over before anybody has looked, and without the infrared of a camera, which nobody sees.
   */
  private bulbs: Lamp[] = []; private lookedAt = -9;
  /** Where each of them was then. What its matrix says may be as new as the last picture, and whether there was one is no business of a mind. */
  private spots = new Float64Array(96);
  /** The lamps in the torches of those who play, each with whoever holds it (weapons.ts says so). */
  private torches: { who: any; lamps: Lamp[] }[] = [];
  private lamps(): Lamp[] {
    const t = this.g.time; if (t >= this.lookedAt && t - this.lookedAt < 0.5) return this.bulbs; this.lookedAt = t; const all: Lamp[] = (this.bulbs = []), torches = (this.torches = []) as People['torches'], infra = lensesOf(this.g).map((c) => (c as any)?.infra);
    const walk = (o: Object3D, to: Lamp[]): void => { if (!o.visible || o.userData.reckoned) return; if (o.name === 'torch light') torches.push({ who: o.userData.who ?? null, lamps: (to = []) }); const l = o as Lamp; if (l.isLamp && !l.brief && !infra.includes(l)) { o.updateWorldMatrix(true, false); to.push(l); } for (const c of o.children) walk(c, to); }; walk(this.g.scene, all);
    if (this.spots.length < all.length * 3) this.spots = new Float64Array(all.length * 6); all.forEach((l, i) => { const e = l.matrixWorld.elements; this.spots[i * 3] = e[12]; this.spots[i * 3 + 1] = e[13]; this.spots[i * 3 + 2] = e[14]; }); return all;
  }
  /** Whoever plays makes noise like everybody else: steps by speed, and shots. On a copy that is told what happens nobody has a mind, and only crowds hear him. */
  private listenToPlayers(dt: number, told: boolean): void { const heard = this.crowds.length > 0 || (!told && this.all.some((q) => q.mind)); for (const p of this.players) this.listenTo(p, dt, heard, told); }
  private listenTo(p: any, dt: number, heard: boolean, told: boolean): void {
    const shots = (p.shots ?? 0) as number; let had = this.heardOf.get(p); if (!had) this.heardOf.set(p, (had = { stepIn: 0, shots })); /* counted by his hands: what is in the magazine says nothing about it. And also while nobody listens: whoever comes later has not heard what fell before */ const fired = shots > had.shots; had.shots = shots;
    if (!heard || !p.alive) return; if (told) { if (fired) this.scatter(p.position); return; } const v = p.speed ?? 0; if (v > 0.6 && (had.stepIn -= dt) <= 0) { had.stepIn = 0.42; this.noise(p.position, p.crouching ? 0.03 : v > 3 ? 0.3 : 0.1, 'step', p); }
    if (fired) { ear.copy(p.position).setY(p.position.y + 1.3); const at = ear.clone(), aim = p.person?.body?.aim as Vector3 | undefined; this.noise(at, 1, 'shot', p); if (aim) this.passing(at, ear.copy(aim).sub(at).normalize().clone(), p); }
  }
  private heardOf = new Map<unknown, { stepIn: number; shots: number }>();

  step(dt: number): void { eyesOf(this.g).forEach((e, i) => { ((this.lenses[i] ??= { position: new Vector3(), isLens: true } as any).position as Vector3).copy(e.position); }); const told = follows(this.g); this.listenToPlayers(dt, told); this.watchLens(); if (!told) { for (const s of this.squads) s.step(dt); this.police.step(dt); if (this.fresh.length && this.g.time - this.fresh[0]!.since > 1) this.shutIn(this.fresh.shift()!.p); } for (const p of [...this.all]) p.step(dt); if (!told) this.solid(dt); for (const c of this.crowds) if (this.there(c)) c.step(dt, this.sight ? this : null); }
  frame(dt: number): void { nextGrain(this.g.engine.view.index); for (const p of this.all) p.frame(dt); film(this.crowds.filter((c) => this.there(c)), dt, this.g.engine.low, this.all.filter((p) => p.body.proto.blobs && p.object.visible).length); }
  end(): void { for (const p of this.all) p.object.removeFromParent(); this.all.length = 0; this.crowds.length = 0; this.squads.length = 0; (this.g.world as World).hittables.delete(this); }
}
