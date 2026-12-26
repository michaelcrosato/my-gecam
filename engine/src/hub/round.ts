/*!
 * A round of 52in1, after my-3D2dge's module HUB (engine/modules/hub.js, v0.186.0), https://github.com/michaelcrosato/my-3d2dge
 * MIT License, Copyright (c) 2026 Michael Crosato: the whole notice stands in track.ts, and in the licences of every packed game.
 */
import { letters, show, tongue } from '../core/tongue.ts';
import { Pace, Track, type TrackShape } from './track.ts';

/** What tools/hub/session.js puts into the page as `AIHub`: the only way out of it. */
export interface HubClient {
  readonly active: boolean;
  ready(): void;
  time(): number;
  on(event: string, fn: (...a: any[]) => void): () => void;
  progress(p: { score: number; label?: string }): void;
  result(o: object): void;
  finish(o: object): void;
  send(data: unknown, o?: { to?: number; reliable?: boolean }): boolean;
  drawn?(id: number, x: number, y: number, z: number): void;
  rng(label: string): () => number;
  fail(why: string): void;
}
export type RoundMode = 'parallel' | 'ghost' | 'moments' | 'shared-world';
/** The welcome, as the client hands it on. */
export interface RoundInfo { me: number; host: number; /** Hosts a shared world without a player of its own. */ server?: boolean; players: readonly { id: number; name: string; color: string }[]; mode: string; play?: string | null; moment?: string; attempt?: number; seed: number; limitMs: number; round?: number; limits?: Record<string, number> }
export interface Mate { readonly id: number; readonly name: string; readonly color: string; /** Null while he is there, else why he went. */ left: string | null }
export interface Standing { score: number; label: string }

/** What a round asks of whoever plays it. */
export interface Hooks {
  /** How the player stands: asked once a second. Parallel and ghost. */
  standing(): Standing;
  /** What goes to the hub when time is called and nothing was reported yet. */
  final(): Record<string, unknown>;
  /** This copy's player as a list of numbers for the others to show, asked 30 times a second in a ghost race; null: nothing to show yet. */
  state?(): number[] | null;
  /** Something has come from another copy. Messages also reach a page that nobody sees, whose timers hardly run any more. */
  woken?(): void;
  /** Something another copy says once. In a shared world everything that comes in. `sent`: when it set off, in seconds of play. */
  heard?(data: unknown, from: number, sent: number): void;
  /** Step `n` of play is done: what a shared world has to tell now. */
  tell?(n: number): void;
  /** Play has begun anew for this player, whose page was loaded again: it knows nothing of what was said once. */
  back?(from: number): void;
  /** The hub has started the count, and play begins at `now` 0. */
  started?(): void;
  over?(why: string): void;
  left?(who: Mate): void;
}

/** A frame is one packet: anything longer travels as several, and is lost whole if one of them is. */
const PACKET = 1100, SILENT = 3;
/** Whoever is this many seconds further back than before has begun anew; whoever has been silent meanwhile, if he is back at all. And whose play sets off this far from ours has a clock of his own. */
const AGAIN = 2, APART = 3;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Two decimals are a centimetre, three enough for a sixtieth of a second. */
export const cm = (v: number): number => Math.round(v * 100) / 100;
const cm3 = (v: number, i: number): number => (i ? cm(v) : Math.round(v * 1000) / 1000);

/**
 * This page's place in a round of 52in1: clock and phases, ready, progress, one result, time-up answered at once, the end; and in a ghost race the player's frames out
 * and the others' in. It knows nothing of the engine: who plays the round (play.ts) says what to report and asks what the clock says.
 */
export class Round {
  readonly client: HubClient;
  readonly info: RoundInfo;
  readonly mode: RoundMode;
  /** The challenge this round plays, by its id. */
  readonly challenge: string | null;
  readonly me: number;
  readonly players: readonly Mate[];
  /** Seconds of play at most. Never from the page's head: a second try in the same round has less. */
  readonly limit: number;
  /** In a shared world: this copy decides what happens in it. Any copy may, also one without a player (`server`). */
  readonly hosts: boolean;
  readonly server: boolean;
  readonly host: number;
  /** 1, or more when the hub gives another go in what is left of the round. */
  readonly attempt: number;
  phase: 'card' | 'countdown' | 'play' | 'grace' | 'over' = 'card';
  /** What was reported; null while the player is still at it. */
  outcome: Record<string, unknown> | null = null;
  readonly stats = { sent: 0, refused: 0 };
  private hooks: Hooks;
  private pace: Pace;
  private said = -Infinity;
  private readied = false;
  private tracks = new Map<number, Track>();
  /** The others' clocks. `last`: the latest moment of his play that was heard of, and `at` when; `off`: how far the least late of his messages was behind this clock when it left; `own`: it is another one. */
  private clocks = new Map<number, { last: number; at: number; off: number; own: boolean | null }>();
  private shape: TrackShape | null = null;
  private words: unknown[] = [];
  private off: (() => void)[] = [];

  constructor(client: HubClient, info: RoundInfo, hooks: Hooks) {
    this.client = client; this.info = info; this.hooks = hooks; this.me = info.me; this.attempt = info.attempt ?? 1; this.limit = Math.max(1, (finite(info.limitMs) ? info.limitMs : 9e5) / 1000);
    this.mode = (['parallel', 'ghost', 'moments', 'shared-world'].includes(info.mode) ? info.mode : 'parallel') as RoundMode; this.challenge = this.mode === 'moments' ? info.moment ?? null : null; const shared = this.mode === 'shared-world';
    this.host = info.host; this.hosts = shared && info.host === info.me; this.server = shared && info.server === true; this.pace = shared ? new Pace(60, 60) : new Pace();
    this.players = info.players.map((p) => ({ id: p.id, name: tongue.stranger(String(p.name ?? '')), color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#f3eef7', left: null }));
    // The client keeps what came before somebody listened, so nothing is lost here.
    const on = (event: string, fn: (...a: any[]) => void): void => { this.off.push(client.on(event, (...a) => { if (this.phase !== 'over') fn(...a); })); };
    on('start', () => { this.phase = 'countdown'; this.hooks.started?.(); this.tick(); });
    on('message', (d, from, m) => this.receive(d, from, finite(m?.sent) ? m.sent / 1000 : this.now)); on('time-up', () => this.timeUp()); on('end', (e) => this.end(e?.reason ?? 'void'));
    on('leave', (e) => { const p = this.players.find((x) => x.id === e?.id); if (!p || p.left) return; p.left = String(e.reason ?? 'left'); this.tracks.delete(p.id); this.clocks.delete(p.id); this.hooks.left?.(p); });
  }

  /** Seconds of play on the hub's clock: below 0 while it counts down, -Infinity before. */
  get now(): number { return this.client.time() / 1000; }
  /** Play has begun and nothing is over yet. */
  get playing(): boolean { return this.now >= 0 && this.phase !== 'over'; }
  /** Numbers that are the same on every copy, whenever they are drawn. */
  rng(label: string): () => number { return this.client.rng(label); }

  /** Everything stands: the round may begin. Once, and nobody has to press anything. */
  ready(): void { if (this.readied) return; this.readied = true; this.client.ready(); }
  /** The game cannot run here, or not on: the hub goes on without this player instead of waiting for him. */
  fail(why: unknown): void { this.failed = true; this.client.fail(String((why as Error)?.message ?? why).split('\n')[0].slice(0, 300)); }
  failed = false;

  /** Clock and progress. Called with every picture, and by a timer when there is none: a page that is hidden or busy goes on being heard. */
  tick(): void {
    this.begun(); if (this.phase === 'card' || this.phase === 'over') return;
    if (this.phase === 'play' && !this.outcome && (this.mode === 'parallel' || this.mode === 'ghost') && this.now - this.said >= 1) {
      this.said = this.now; const s = this.hooks.standing(); if (finite(s.score)) this.client.progress({ score: cm(s.score), label: letters(show('count', s.label)).slice(0, 24).join('') }); // 52in1 shows it to this player, in his language
    }
    if (this.phase === 'countdown' && this.now - this.told >= 0.5) { this.told = this.now; this.tell(0); } // everybody stands at the start before it goes off
  }
  /**
   * The world has done step `n` of play: every second one is told to the others, that is 30 a second. The frame says which moment of play it shows, not when it was
   * sent: steps come in twos and threes on a slow screen and in dozens in a hidden page, and still make a smooth way.
   */
  step(n: number): void { if (this.mode === 'shared-world') { if (this.phase === 'play' || this.phase === 'grace') this.hooks.tell?.(n); } else if (n % 2 === 0) this.tell(n / 60); }
  /** A message of a shared world, to everybody or to one; false when the hub takes none at this moment: 60 a second, of whatever kind. */
  send(data: unknown, o: { reliable: boolean; to?: number }): boolean {
    if (this.mode !== 'shared-world' || this.phase === 'over' || this.players.every((p) => p.id === this.me || p.left) && this.hosts || !this.pace.take(Math.max(this.now, -9) + 10)) return false;
    if (this.client.send(data, o)) this.stats.sent++; else this.stats.refused++; return true;
  }
  private told = -Infinity;
  private tell(t: number): void {
    if (this.mode !== 'ghost' || !this.hooks.state || this.players.length < 2 || this.phase === 'over' || this.phase === 'card') return;
    // What is said once goes first and takes the place of a frame: 30 a second is all a copy may send, whatever it is.
    while (this.words.length && this.pace.take(this.now + 10)) this.post(this.words.shift(), true);
    if (this.pace.take(this.now + 10)) { const s = this.hooks.state(); if (s) this.post([Math.round(t * 60) / 60, ...s].map(cm3), false); }
  }
  private begun(): void { if (this.phase === 'countdown' && this.now >= 0) this.phase = 'play'; }
  private post(data: unknown, reliable: boolean): void { if (this.client.send(data, { reliable })) this.stats.sent++; else this.stats.refused++; }
  /** Tells the other copies something once, in order and for certain. Ghost races; plain values, small enough for one packet. */
  say(data: object): void { if (this.mode === 'ghost' && this.phase !== 'over' && this.words.length < 32 && JSON.stringify(data).length <= PACKET) this.words.push(data); }

  /** How the others' numbers are read. */
  follow(shape: TrackShape, size: number): void { this.shape = shape; this.size = size; }
  private size = 0;
  /** Another copy's page is somebody else's: only what looks like a frame counts as one, and nothing else gets into the world. */
  private receive(d: unknown, from: number, sent: number): void {
    if (this.mode === 'shared-world') { if (from !== this.me && (from === this.host || (this.hosts && this.players.some((p) => p.id === from && !p.left)))) { this.hooks.heard?.(d, from, sent); this.hooks.woken?.(); } return; } // guests hear the host, and he hears them
    if (from === this.me || !this.players.some((p) => p.id === from && !p.left)) return;
    // Whatever it says, it never comes out of here as an error: the hub's client would hand that on to the window, and while a page loads 52in1 takes it for a game that cannot run.
    if (!Array.isArray(d)) { if (d && typeof d === 'object') try { this.hooks.heard?.(d, from, sent); } catch (e) { console.info(`A word of player ${from} makes no sense here.`, e); } return; }
    if (!this.shape || d.length !== this.size + 1 || !d.every((x) => finite(x) && Math.abs(x) < 1e6)) return;
    const now = this.now; if (!finite(now)) return; const t = Math.min(now, this.here(from, Math.max(0, d[0]), sent)); // before the count there is no time yet, and later nobody is ahead of it
    let k = this.tracks.get(from); if (!k) this.tracks.set(from, (k = new Track(this.shape))); k.push(t, d.slice(1), now, sent); this.hooks.woken?.();
  }
  /**
   * A moment of his play by this copy's clock. As a rule it is the same, for both are the hub's; but in a page that was loaded again play begins at a new 0, while it goes on for all the others. The hub says
   * when a message left, so his 0 lies as far from ours as the least late of them. A machine that is too slow falls behind bit by bit: that is no clock of its own but lateness, which the track knows how to show.
   */
  private here(from: number, t: number, sent: number): number {
    let c = this.clocks.get(from); if (c && t < c.last - (this.now - c.at > SILENT ? 0 : AGAIN)) { this.tracks.delete(from); c = undefined; this.hooks.back?.(from); }
    if (!c) this.clocks.set(from, (c = { last: t, at: 0, off: Infinity, own: null })); c.last = Math.max(c.last, t); c.at = this.now; if (t <= 0) return sent; // he waits for his start, and that is where he stands now
    c.off = Math.min(c.off, sent - t); c.own ??= Math.abs(c.off) > APART; return c.own ? t + c.off : t;
  }
  /** The others as they are to be drawn now. Whoever has said nothing for three seconds is not there. */
  others(): { who: Mate; s: number[]; quiet: number }[] {
    const now = this.now, out: { who: Mate; s: number[]; quiet: number }[] = [];
    for (const who of this.players) { const k = who.id !== this.me && !who.left ? this.tracks.get(who.id) : undefined, quiet = k ? now - k.heard : 9; if (!k || quiet > SILENT) continue; const s = k.view(now); if (s) out.push({ who, s, quiet }); }
    return out;
  }
  /** Says where this copy shows a player in this picture. Only the harness listens. */
  drawn(id: number, x: number, y: number, z: number): void { this.client.drawn?.(id, x, y, z); }

  /** This player is done, or in a shared world all of them, and then only its host says so: once, and never before play has begun. */
  result(o: Record<string, unknown>): boolean {
    this.begun(); if (this.outcome || this.phase === 'card' || this.phase === 'countdown' || this.phase === 'over' || (this.mode === 'shared-world' && !this.hosts)) return false;
    this.outcome = o; if (this.hosts) this.client.finish(o); else this.client.result(o); return true;
  }
  /** Answered here and now, in the hub's own message: a machine that is still busy with a picture would miss the grace. */
  private timeUp(): void { this.begun(); this.phase = 'grace'; if (!this.outcome && (this.mode !== 'shared-world' || this.hosts)) this.result(this.hooks.final()); }
  private end(why: string): void { this.phase = 'over'; this.words.length = 0; for (const f of this.off) f(); this.off.length = 0; this.hooks.over?.(why); }
}
