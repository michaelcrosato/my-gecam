/**
 * Several players in one run. Each has a seat with a `g` of his own, which inherits everything from the run and puts his player, his hands, his camera, his screen and
 * his buttons in front (GameRun.apart in game.ts), so that every class of the engine that is made with it finds his. What belongs to the world asks here for all of them:
 * who plays, through which lenses the world is looked at, who drives this car. Alone these are lists of one.
 */
import type { Vector3 } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Cam } from '../camera/index.ts';
import type { Game } from '../contract.ts';
import type { Eye } from '../engine.ts';
import type { Input } from '../input/input.ts';
import type { View } from '../render/view.ts';
import { tongue } from './tongue.ts';

/** Where whoever plays sits: at this device, far away at one of his own, or nowhere, and the autopilot plays for him. */
export type Sits = 'here' | 'net' | 'bot';
/** Who is to sit there. Name and colour come by themselves. `auto`: the autopilot presses the buttons, though he has a picture here like somebody who plays; a 'bot' has none. */
export interface SeatPlan { readonly where?: Sits; readonly name?: string; readonly color?: string; readonly auto?: boolean; readonly input: Input<any> }
/** Names and colours of up to eight who sit at one device: told apart on old tape, and by their names for whoever does not see colours. */
export const COLORS: readonly (readonly [name: string, color: string])[] = [['RED', '#ff5a3c'], ['BLUE', '#58b4ff'], ['YELLOW', '#ffd23a'], ['GREEN', '#74dc6c'], ['WHITE', '#f6f4ee'], ['ORANGE', '#ff9a34'], ['VIOLET', '#c493ff'], ['CYAN', '#5fe3da']];

/** One of those who play. */
export class Seat {
  /** 1 for the first. */
  readonly n: number;
  readonly where: Sits;
  /** What he is called: as whoever set the table wrote it, else as the game calls his figure, else by his colour. */
  name: string;
  private readonly known: boolean;
  readonly color: string;
  readonly input: Input<any>;
  /** The autopilot plays for him, whatever the others do. */
  readonly auto: boolean;
  /** The run as he finds it; alone it is the run itself. */
  g!: Game;
  /** His own parts by name: 'player', 'weapons', and with a picture of his own 'cam' and 'ui'. */
  readonly own = new Map<string, any>();
  /** Why he is out, '' without a reason; null while he plays. */
  out: string | null = null;
  /** The game has a name for the one he plays: 'Dale'. */
  called(name: string): void { if (!this.known) this.name = name.toUpperCase(); }
  /** Has left for good: his copy of the game is gone. */
  gone = false;
  /** How he stands, by the game's own word (g.standing). */
  stands: { score: number; label: string } | null = null;
  constructor(n: number, plan: SeatPlan, alone: boolean) { this.n = n; this.where = plan.where ?? 'here'; this.auto = plan.auto ?? this.where === 'bot'; const [name, color] = COLORS[(n - 1) % COLORS.length]!; this.known = !!plan.name?.trim(); this.name = plan.name?.trim() ? tongue.stranger(plan.name.trim()) : alone ? 'Player' : name; this.color = plan.color ?? color; this.input = plan.input; }
}

/** The parts of a run with several players as one of them finds them: his own first, then everybody's. For `made.get('player')`, a part of the engine only if the game uses it. */
export class Shelf {
  private readonly mine: () => Map<string, any>; private readonly all: Map<string, any>;
  constructor(mine: () => Map<string, any>, all: Map<string, any>) { this.mine = mine; this.all = all; }
  get(name: string): any { return this.mine().get(name) ?? this.all.get(name); }
  has(name: string): boolean { return this.mine().has(name) || this.all.has(name); }
  keys(): IterableIterator<string> { return new Set([...this.mine().keys(), ...this.all.keys()]).values(); }
}

/** A picture that is taken here: through which camera, from where, and by which machine. */
export interface Look { readonly cam: Cam; readonly eye: Eye; readonly view: View }
interface Several { readonly apart?: boolean; readonly present?: readonly Player[]; readonly eyes?: readonly Eye[]; readonly lenses?: readonly Cam[]; readonly looks?: readonly Look[]; readonly made?: { get(name: string): any }; as?<T>(who: unknown, fn: () => T): T }
const NOBODY: readonly Player[] = [];
/** Everybody who plays, as far as the game has made them. Tests hand over plain objects with one player at most. */
export function playersOf(g: Game): readonly Player[] { const r = g as unknown as Several; if (r.present) return r.present; const p = r.made?.get('player'); return p ? [p] : NOBODY; }
/** Those of them who have a body in the world by now, on foot or in a seat. */
export const presentOf = (g: Game): Player[] => playersOf(g).filter((p) => (p as unknown as { mode?: string }).mode !== 'none');
/** The one for whom the game's own code runs at this moment: who has pressed, whose sequence goes on. The first one, if it runs for nobody in particular. */
export const turnOf = (g: Game): Player | null => (g as unknown as Several).made?.get('player') ?? null;
/** Runs something in the name of a player: g.player, g.input, g.cam, g.ui and g.weapons are his meanwhile. */
export const inNameOf = <T>(g: Game, who: unknown, fn: () => T): T => { const r = g as unknown as Several; return r.as && r.present && r.present.length > 1 ? r.as(who, fn) : fn(); };
/** Do several look at the one picture of this run? */
export const shared = (g: Game): boolean => { const r = g as unknown as Several; return (r.present?.length ?? 0) > 1 && !r.apart; };
/** What he presses, and what he looks through. Tests hand over players without either: then it is what the game has. */
export const handsOf = (g: Game, p: unknown): Input<any> => (p as Own)?.g?.input ?? (p as { input?: Input<any> } | null)?.input ?? (g.input as Input<any>);
export const camOf = (g: Game, p: unknown): Cam => ((p as Own)?.g?.cam as unknown as Cam) ?? (p as { cam?: Cam } | null)?.cam ?? (g.cam as unknown as Cam);
/** The run as he has it: with his own parts in front, and not as the game gets them. */
type Own = { g?: Game } | null;
/** A part of one player's own, only if there is one by now: his 'weapons', his 'cam'. */
export const ofPlayer = (g: Game, p: unknown, name: string): any => (((p as { g?: Several }).g ?? g) as Several).made?.get(name);
/** Who drives or flies this, or null. */
export const driverOf = (g: Game, vehicle: unknown): Player | null => playersOf(g).find((p) => p.vehicle === vehicle) ?? null;
/** Whose body this is, or null. */
export const wearerOf = (g: Game, body: unknown): Player | null => playersOf(g).find((p) => p.person === body || p.double === body) ?? null;
/** Is this one of those who play, or the body of one? */
export const plays = (g: Game, who: unknown): boolean => playersOf(g).some((p) => p === who || (!!who && (p.person === who || p.double === who)));

/** Where all lenses are through which somebody looks, near or far. Whoever sits elsewhere has one, too, though no picture of it is taken here. */
export function eyesOf(g: Game): readonly Eye[] { return (g as unknown as Several).eyes ?? [(g.engine as Game['engine'] | undefined)?.eye ?? (g.cam as unknown as Eye)]; }
/** The cameras behind them, for `inFrame`. */
export function lensesOf(g: Game): readonly Cam[] { return (g as unknown as Several).lenses ?? [g.cam as unknown as Cam]; }
/** All pictures that are taken here, for whatever is only drawn: how near somebody is to it, and what his camera makes of the light. */
export function looksOf(g: Game): readonly Look[] { return (g as unknown as Several).looks ?? [{ cam: g.cam as unknown as Cam, eye: g.engine.eye, view: g.engine.view }]; }
/** Those and the small pictures in a corner: from wherever something may be seen, it has to be there. */
export function sightsOf(g: Game): { readonly eye: Eye; readonly view: View }[] { return [...looksOf(g), ...g.engine.extra.filter((x) => x.on)]; }
/** The eye that is nearest to a place, and how far away it is. */
export function nearestEye(g: Game, p: { x: number; y: number; z: number }): { eye: Eye; far: number } { let eye = eyesOf(g)[0]!, far = Infinity; for (const e of eyesOf(g)) { const q = e.position, d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); if (d < far) { far = d; eye = e; } } return { eye, far }; }
/** Could anybody see this point, whatever window he has? Whoever comes, goes or is put somewhere else because nobody sees it has to ask all of them. `seen: false`: whatever is in between. */
export const mayBeSeen = (g: Game, p: Vector3, o?: { seen?: boolean }): boolean => lensesOf(g).some((c) => typeof (c as any)?.maySee === 'function' && c.maySee(p, o));
/** Is this point in anybody's picture? `seen`: with nothing in between. A rule of the game, for a 4:3 picture. */
export const framed = (g: Game, p: Vector3, o?: { seen?: boolean }): boolean => lensesOf(g).some((c) => typeof (c as any)?.inFrame === 'function' && !!c.inFrame(p, o));
