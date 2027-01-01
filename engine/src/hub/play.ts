import type { Results, RoundPart } from '../contract.ts';
import type { Session } from '../core/session.ts';
import { show, tongue } from '../core/tongue.ts';
import { setsOf } from '../input/sets.ts';
import { Desk } from '../sound/desk.ts';
import type { GameRun } from '../core/game.ts';
import { waysFor } from '../core/together.ts';
import { Ghosts } from './ghosts.ts';
import { Follower } from './guest.ts';
import { Host } from './host.ts';
import { type Hooks, type HubClient, Round, type RoundInfo, type Standing } from './round.ts';
import { HOLD, WORLDS } from './spec.ts';
import type { Verdict } from './trial.ts';
import type { World } from './world.ts';

/**
 * A world that has fallen further behind the round's clock than this many steps lets the rest go. Where each has a world of his own that is ten seconds: a computer that slept does not play the night after. In
 * one world for several nobody can wait so long for anybody: a second for the copy that decides, and a quarter of one for whoever is told, for all he sees comes from there and has gone on. A machine that
 * manages fifty steps a second would otherwise be three seconds behind after twenty, and shoot at where people were.
 */
const FORGIVE = { apart: 600, decides: 60, told: 15 };
/**
 * Steps between the end of a run and the word to the hub, which covers the game with its results as soon as it has heard of all of them: until then one sees how it has ended, whoever sits elsewhere as well, a
 * moment later. That is half a second less than on a page of its own: the hub's results come up in place of ours, and not after them.
 */
const lasts = (r: Results): number => Math.max(24, Math.round((r.hold ?? HOLD) * 60) - 30);
/** Seconds a page that is alive may take no notice of the clock: at a hard moment. Longer than that it stands still altogether. */
const STILL = 1;
/** Milliseconds one picture may spend on steps that are owed, and one call without a picture. */
const SPEND = { seen: 28, unseen: 120 };

/** The world of a round: a game with a number keeps it, for that is the world it was tried in; one with `seed: 'each run'` gets another every round. The same on every copy. */
export function worldOf(own: number | 'each run' | undefined, challenge: { seed?: number } | null, id: string | null, info: Pick<RoundInfo, 'seed'>, rng: (label: string) => () => number): number {
  if (challenge) return challenge.seed ?? 1 + Math.floor(rng(id!)() * WORLDS);
  return own === 'each run' ? 1 + ((info.seed >>> 0) % 9999) : own ?? 1;
}

/** What the session does differently in a round: whose clock counts the steps, what goes to the hub, and when it is over. */
export class RoundPlay implements Hooks {
  readonly round: Round;
  /** What the game sees of it: `g.round`. */
  readonly part: RoundPart;
  /** The others in this world, in a ghost race. */
  ghosts: Ghosts | null = null;
  /** The one world of a shared-world round, as this copy has it. */
  readonly world: World | null;
  /** Play has begun here. */
  on = false;
  private s: Session;
  private steps = 0;
  /** Seconds of play this page was there for, and up to when that is counted. */
  private there = 0; private counted = 0;
  /** What stood still before we made the whole world stand: a sheet of paper that is up from the beginning. */
  private held: ((dt: number) => void) | null = null;
  private ticks: () => void;
  private from: { x: number; y: number; z: number } | null = null;
  private far = 0;

  constructor(s: Session, client: HubClient, info: RoundInfo) {
    this.s = s; const r = (this.round = new Round(client, info, this)); this.world = r.mode !== 'shared-world' ? null : r.hosts ? new Host(r) : new Follower(r);
    this.part = { mode: r.mode, players: r.players, me: r.me, limit: r.limit, get seconds() { return r.now; } }; tongue.meet(r.players.map((p) => nameOf(p)));
    // A page that nobody sees gets no refreshes: the world begins and goes on all the same. What comes in from others wakes it as well.
    this.ticks = ticking(() => { this.round.tick(); this.woken(); }); globalThis.document?.addEventListener?.('visibilitychange', this.hides);
  }
  woken(): void { if (this.round.now >= 0 && performance.now() - this.s.turned > 150) this.s.turn(performance.now(), false); }

  /** The world stands and no picture was taken yet: the others come into it. */
  cast(g: GameRun, state: unknown): void { this.world?.begin(g, state); if (this.round.mode === 'ghost' && this.round.players.length > 1) this.ghosts = new Ghosts(g, this.round); }
  /** The world is built and waits for the start: a camcorder on standby, whose picture is live and in which nothing moves. */
  wait(): void { const e = this.s.engine; this.held = e.still; e.still = () => undefined; this.measure(); }
  private go(): void { if (this.on) return; this.on = true; this.s.input.stays = true; this.s.engine.still = this.held; this.s.screens?.sign?.(null); const hud = (this.s.run as any).made?.get('ui')?.hud; if (hud) hud.known = true; } // the goal has been in the picture since the countdown: how to do it comes at once

  /** Steps that are due now: before the start as many as the camera needs to go on recording, then what the hub's clock says. */
  due(was: number, dt: number): number {
    if (!(this.round.now >= 0)) return Math.min(was + dt * 60, 4);
    this.go(); this.present(); const { world } = this, most = FORGIVE[!world ? 'apart' : world.decides ? 'decides' : 'told'], owed = Math.floor(this.round.now * 60 + 1e-6) - this.steps; if (owed > most) this.steps += owed - most;
    return Math.min(owed, most);
  }
  /**
   * How long it was there. One that stands still altogether, such as a phone with something else in front or a computer that sleeps, misses the time; one that is only slow does not, however far its world
   * is behind the clock.
   */
  private present(): number { const { now } = this.round; this.there += Math.min(Math.max(0, now - this.counted), STILL); this.counted = now; return this.there; }
  /** May this picture take one more of them? It has a picture to draw as well. */
  spends(since: number, seen: boolean): boolean { return performance.now() - since < (seen ? SPEND.seen : SPEND.unseen); }
  /** A step is about to be done: first whatever has come in from the others. */
  before(): void { if (this.on) this.world?.before(this.steps + 1); }
  tell(n: number): void { this.world?.tell(n); }
  /** A step is done, or would have been: whoever has finished stands where he ended and goes on being told about, as long as the others play. */
  stepped(): void {
    if (!this.on) return; this.steps++; const { run } = this.s;
    this.measure();
    if (run.over && !this.round.outcome) this.ended(run.over);
    this.round.step(this.steps);
  }
  /** Alone each reports for himself, as it was when it ended. In one world the copy that decides tells the others at once. The hub hears of it when everybody has seen the end. */
  private ended(r: Results): void {
    const { world } = this; if (world && !(world instanceof Host)) return; if (this.last) { if (this.steps - this.last.at >= lasts(this.last.r)) this.reports(); return; }
    this.last = { at: this.steps, r, sum: world ? null : this.sum(r) }; if (!world) { this.hides(); return; } world.ends(r); const { run } = this.s, mine = r.players?.find((p) => run.players[p.n - 1]!.here); if (mine) run.over = { ...r, won: mine.won };
  }
  /** When it ended, and how: for whoever sits here it may have gone another way than for the one who has won. */
  private last: { at: number; r: Results; sum: Record<string, unknown> | null } | null = null;
  /** The hub hears now how it has ended. */
  private reports(): void { const { last, world } = this; if (last) this.round.result(world instanceof Host ? world.sum(last.r) : last.sum!); }
  /** Whoever looks away has seen enough, and nobody knows whether his phone lets this page go on. */
  private readonly hides = (): void => { if (globalThis.document?.hidden) this.reports(); };
  /** The state goes to the others, as numbers. */
  state(): number[] | null { return this.ghosts?.state() ?? null; }
  heard(d: unknown, from: number, sent: number): void { this.world?.heard(d, from, sent); this.ghosts?.heard(d, from); }
  left(who: { id: number }): void { this.world?.left(this.round.players.findIndex((p) => p.id === who.id) + 1); this.ghosts?.gone(who.id); }

  // ---- what it reports -----------------------------------------------------------------------------------------------
  /** Once when the world stands and then after every step, never because somebody asks: how far he has got is the same for the same run, whatever the screen shows of it. */
  private measure(): void {
    const g = this.s.run as any, him = g.made?.get('player'), p = (him?.position ?? g.cam?.position) as { x: number; y: number; z: number } | undefined; if (!p || him?.mode === 'none') return; // he has not been put anywhere yet
    if (!this.from) this.from = { x: p.x, y: p.y, z: p.z }; this.far = Math.max(this.far, Math.hypot(p.x - this.from.x, p.y - this.from.y, p.z - this.from.z));
  }
  /** As the game says it, or else how far he has got from where he began, or how long he has held out, whichever fits the game. */
  standing(): Standing {
    const said = this.s.run.stands, [set] = setsOf(this.s.spec.controls); if (said) return { score: said.score, label: said.label || 'points' };
    if (set === 'shooter' || set === 'camera') return { score: Math.max(0, Math.floor(this.steps / 60)), label: 'seconds' };
    return set === 'walk' ? { score: Math.round(this.far), label: 'metres' } : { score: Math.round(this.far / 10) / 100, label: 'kilometres' };
  }
  private get time(): number { return Math.max(1, Math.round(this.round.now * 1000)); }
  private sum(r: Results): Record<string, unknown> {
    const { trial } = this.s; if (trial) return this.told(trial.over ?? trial.end(r.won));
    return r.score !== undefined ? { score: r.score } : r.won ? { time: this.time } : { score: this.standing().score };
  }
  private told(v: Verdict): Record<string, unknown> { return { ...v, label: [...show('count', v.label)].slice(0, 24).join(''), time: this.time }; }
  /** Time is up, and this player was still at it. */
  final(): Record<string, unknown> {
    const { trial, run } = this.s, { world } = this; if (world instanceof Host) { const r = this.last?.r ?? world.called(); if (!this.last) world.ends(r); return world.sum(r); }
    return this.last?.sum ?? (run.over ? this.sum(run.over) : trial ? this.told(trial.late(this.round.now, Math.max(run.time - trial.from, this.present()))) : { score: this.standing().score });
  }

  // ---- how it ends --------------------------------------------------------------------------------------------------
  over(): void {
    this.ticks(); globalThis.document?.removeEventListener?.('visibilitychange', this.hides); this.s.stop(); this.s.drop(); this.s.input.stopRumble(); this.s.input.stays = false; if (globalThis.document?.pointerLockElement) document.exitPointerLock();
    void Desk.current?.context.suspend().catch(() => undefined); // after this nothing here makes a sound
    this.s.screens?.done?.();
  }
  /** The game has broken down, or the graphics card is gone. What the player had counts, but nobody has held out in a world that is no more; before the start nobody waits for him. */
  broke(e: unknown): void {
    if (this.round.outcome) return; if (this.last) { this.reports(); return; } if (!this.round.playing || this.world) { this.round.fail(e); return; } // one world for several: without its host there is none, and whoever is only told has left it
    const { trial } = this.s; this.round.result(trial ? this.told(trial.over ?? trial.end(false)) : this.final());
  }
}

/**
 * Five times a second, for as long as the round lasts. A page that is hidden for more than five minutes gets its own timers once a minute only; those of a worker go on, and what they
 * say comes in at once. Where none may be started, the page's own timer has to do.
 */
function ticking(fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 200)'], { type: 'text/javascript' })), w = new Worker(url); let stop = (): void => w.terminate(); w.onmessage = fn;
    w.onerror = (e) => { e.preventDefault(); w.terminate(); const t = setInterval(fn, 200); stop = () => clearInterval(t); }; return () => { stop(); URL.revokeObjectURL(url); };
  } catch { const t = setInterval(fn, 200); return () => clearInterval(t); }
}

const nameOf = (p: { name?: string }): string => String(p.name ?? '').slice(0, 24);
/** One world for all of them: everybody has the same seat on every copy, in the order in which the hub names them. Whoever sits elsewhere is played by his own copy. */
export function takeSeats(s: Session, info: RoundInfo, link: World): void {
  const ways = waysFor(s.spec).filter((w) => w.where === 'shared-world'), n = info.players.length, way = ways.find((w) => w.how === info.play) ?? ways.find((w) => w.min <= n && w.max >= n) ?? ways[0]; if (!way) throw new Error('This game has no world for several players.');
  s.sit(way.key, { count: n, link, plan: info.players.map((p) => ({ where: p.id === info.me ? 'here' : 'net', name: nameOf(p), color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : undefined })) });
}

/** Opens straight into the round: no title, no question, and one world only. `up` is called when the first picture is there. */
export async function playRound(s: Session, client: HubClient, info: RoundInfo, up: () => void): Promise<void> {
  const id = info.mode === 'moments' ? info.moment ?? '' : null, is = id === null ? null : s.spec.challenges?.[id];
  if (id !== null && !is) throw new Error(`This game has no challenge called "${id}".`);
  s.dark = info.server === true; const p = (s.round = new RoundPlay(s, client, info)); if (p.world) takeSeats(s, info, p.world); s.scene = id === null ? null : { challenge: id }; s.tries = Math.max(0, (info.attempt ?? 1) - 1);
  const gone = (): boolean => p.round.failed || p.round.phase === 'over'; // the graphics card, or the round: the others have not waited any longer
  if (gone() || (await s.begin(false, worldOf(s.spec.seed, is ?? null, id, info, (label) => client.rng(label)))) === false || gone()) return;
  s.screens?.sign?.('STBY'); p.wait(); up(); s.loop();
  await s.engine.device.queue.onSubmittedWorkDone(); p.round.ready();
}
