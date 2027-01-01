import type { Vector3 } from 'three/webgpu';
import type { Done, Game, GameSpec, Line, Person, UiPart } from '../contract.ts';
import { Assets } from '../core/assets.ts';
import { fail, options } from '../core/errors.ts';
import { inNameOf, playersOf, shared } from '../core/seats.ts';
import type { Session } from '../core/session.ts';
import { letters, show, width } from '../core/tongue.ts';
import type { Input } from '../input/input.ts';
import { type BannerColor, bannerLength, bannerPhase, paintBanner, placeBanner, type Placed } from './banner.ts';
import { type Board, type BoardLook, lookFor, paintBoard, readBoard, speedWide } from './board.ts';
import { captionLength, captionPhase, type CaptionStyle, paintCaption, placeCaption, type Plate } from './captions.ts';
import { cueHeight, cueReach, Cues, DECODED, paintCues, paintSubtitles, PRINT, PRINTED, printHeight, printReach, roomy, spokenOnly, type Spread, spreadOf } from './cues.ts';
import { badRange, GAUGE_PITCH, type GaugeSpec, Jumps, MOST, ofCamera, paintGauge, paintRaceGauge, RACE_PITCH, raceLabel, type Range, type Reading, reading } from './gauges.ts';
import { Marks } from './marks.ts';
import { mic } from './mic.ts';
import { checkActions, Hud, type ListRow, type Whose } from './hud.ts';
import { dryPen, type Ink, type Paint, romText, romWide, WHITE } from './lettering.ts';
import { paintBug, paintReading, READING_PITCH } from './network.ts';
import { KINDS, type PaperKind, sharedOut, sheetsOf } from './paper.ts';
import { Reader, readingTime } from './reader.ts';
import { AIR, faceOf, facesBelow, headsOf, keyOf, meets, type Rect, Room } from './room.ts';
import { Sheet, type Whole } from './sheet.ts';
import { type Insets, Space } from './space.ts';
import { setIn } from '../input/sets.ts';
import { type Corner, counter, foldRows, paintStamp, STAMP, stampRows } from './stamps.ts';
import { lookOf } from './style.ts';
import { readBy } from './pen.ts';
import type { Writer } from './told.ts';

export type { Board, BoardLook, BoardRow, Flag } from './board.ts';
export type { BannerColor } from './banner.ts';
export type { CaptionStyle } from './captions.ts';
export type { PaperKind } from './paper.ts';

Assets.loader('font', async (item, get) => {
  const face = new FontFace(item.data?.family ?? item.id, await get(Object.keys(item.files)[0]), { weight: '1 1000' });
  document.fonts.add(await face.load());
  return face;
});

/** `at` is where it stands: it stays there as long as nothing else comes that way. */
interface Shown { id: number; style: CaptionStyle; title: string; sub: string; length: number; t: number; phase: number; done: boolean; at: Plate | null }
interface Shout { id: number; text: string; color: BannerColor; length: number; t: number; phase: number; done: boolean; at: Placed | null }

/** Air between two readings that share a row: a letter of it, or "349" and "0%" are one number. */
const ASIDE = 14;
/** What it costs to leave something out, or to write over something: speech is worth most, a running order least. */
const LOST = { speech: 60, over: 50, own: 35, banner: 30, board: 14, name: 12, gauge: 3, line: 3, rows: 2 };
/** What steps back where there is not enough room for everything: the running order, a name's second line, the whole name, readings, the board. With `own` a game's own drawing is written over. */
interface Back { rows?: boolean; line?: boolean; name?: boolean; gauges?: boolean; board?: boolean; own?: boolean }
const ALL: Back = {};
/** An empty text means nothing, wherever a text can be given. */
const some = (t: string | null | undefined): t is string => !!t?.trim();
/** What the deck writes, "PLAY ▶", with its word in the player's language. */
const deck = (t: string): string => t.replace(/[A-Z]{2,}/, (w) => show('engine', w));
/** Seconds after which words that have come up are being read: then no drawing of the game's pushes them away any more. */
const READ = 1;
/** So near one stands to somebody one talks with, in metres. */
const TALK = 3.6;
/** So many lines above the horizon speech stands in the sky, clear of the roof of a car right in front; and so far the horizon may sink before that follows it. */
const CLEAR = 20, LAG = 40;
/** A place for speech: from where to where, and the line it stands on. */
interface Berth { spread: Spread; line: number | null }
/** Seconds between two looks at what a game draws itself. And so long what it had drawn keeps its place while it draws nothing: scenes seldom last longer, and after them it is there again. */
const LOOK = 0.25, SCENE = 30;
/** Units a board takes with its longest rows on the left and the clock on the right. */
const BOARD = 480;

/** By what letters one tells those apart who share a screen: the first of each, and where two begin alike the one in which they differ as well. AZ and AM for AZUL and AMARELO, VM and VD for VERMELHO and VERDE, R for ROJO. */
export function initials(names: readonly string[]): string[] {
  const all = names.map((n) => letters(n.replace(/^ال(?=\p{L}{2})/u, '').replace(/^[اأإآ](?=\p{L}{2})/u, '') /* in Arabic every colour begins with the article, and that looks like a 1 */).filter((c) => /[\p{L}\p{N}]/u.test(c)));
  return all.map((l, i) => { const like = all.filter((m, j) => j !== i && m[0] === l[0]); if (!like.length) return l[0] ?? ''; const k = l.findIndex((c, n) => n > 0 && like.every((m) => m[n] !== c)); return k > 0 ? `${l[0]}${l[k]}${/\p{N}/u.test(l[k]!) ? ':' : ''}` /* U1:80, or UNIT 1 has 180 */ : l.slice(0, 4).join(''); });
}
/** Everything written on the screen: in the picture, where the tape softens it, and over it, where the player needs it sharp. */
export class Ui implements UiPart {
  readonly hud: Hud;
  private g: Game;
  /** The picture it writes on, and what reaches into it from its edges. Each picture has a `Ui` of its own with its own measure: nothing here is shared between two. */
  private view: Game['engine']['view'];
  private on!: Space;
  private off: Insets | null = null;
  private sheet!: Sheet;
  private reader: Reader;
  private held = false;
  private cues: Cues;
  private seenCues = 0;
  private look: ReturnType<typeof lookOf>;
  /** The title screen plays a tape back; a player records one, and so do the pictures of the command line. */
  private playback: boolean;
  /** Speech is printed into a film instead of coming from a caption decoder; at the top of it where the foot of the picture is an instrument panel. */
  private film: boolean;
  private cockpit: boolean;
  /** The set of controls in the player's hands: in a game with two it follows foot and wheel. */
  private get set(): string { return setIn((this.g as unknown as { spec: GameSpec<unknown> }).spec.controls, this.g.input.playMode); }
  /** Everything that is up, on the tape and over it, and where. */
  private layout = new Room();
  get taken(): readonly Rect[] { return this.layout.taken; }
  /** When a game's own drawing was last looked at. */
  private looked = -1;
  /** Something new wants a place: the game's own drawing is looked at once more before it gets one. */
  private comes = false;
  /** The second picture, in units of the picture, or null while there is none. */
  private second: Rect | null = null;
  private title: Shown | null = null;
  private count = 0;
  private shout: Shout | null = null;
  private gauges: (GaugeSpec & Reading & { jumps: Jumps; /** What it says for each of several who share this screen, once that was not the same. */ apart?: (string | number | null)[] })[] = [];
  /** What a reading says. Whoever shares this screen has one of his own as soon as it differs from the others': "R80 B100". */
  private says(x: Ui['gauges'][number]): string | number | null {
    if (!shared(this.g)) return x.read() ?? null; const all = playersOf(this.g), each = all.map((p) => inNameOf(this.g, p, () => x.read() ?? null)); if (!x.apart && each.every((v) => v === each[0])) return each[0]!;
    x.apart = each; if (each.every((v) => v === null || v === '')) return null; const say = (v: string | number | null): string => (v === null || v === '' ? '-' : typeof v === 'number' && (x.bar || (x.bar === undefined && v >= 0 && v <= 1 && !Number.isInteger(v))) && !x.range ? `${Math.round(v * 100)}` : typeof v === 'number' ? String(Math.round(v)) : v); const signs = initials(all.map((p) => show('who', p.name))); return each.map((v, i) => `${signs[i]}${say(v)}`).join(' ');
  }
  private board: (() => Board | null) | null = null;
  private boardLook: BoardLook = 'race';
  private boardNow: Board | null = null;
  private boardKey = '';
  private own: ((c: Ink, time: number, picture: Whole) => void) | null = null;
  /** It wants the whole picture and not only 640 x 480 of it; and none of the tape's softness. */
  private whole = false; private sharp = false;
  /** It draws, and the buttons it names are those of whoever looks at this picture. */
  private readonly drawn = (c: Ink, time: number, picture: Whole): void => { const was = readBy(this.hud.readers); try { this.own!(c, time, picture); } finally { readBy(was); } };
  /** Seconds between two of the game's own drawings, and when the next is due. */
  private every = 0;
  private due = 0;
  private rows: string[] = [];
  private rowKey = '';
  private dark = false;
  private sign: string | null = null;
  private spoken: Hud['captions'] = 'on';
  private tried = false;
  private bare: Hud['bare'] = null;
  private stale = true;
  /** The first picture of the take that was written on last. */
  private shot = 0;
  private poll = 0;
  private t = 0;
  private robot: { left: number; pick: string } | null = null;
  /** How far to the side a finger has drawn what is being said, in units of the picture. */
  private pulled = 0;
  private readonly grip = { push: (by: number): void => { this.pulled = by; this.stale = true; }, away: (): void => this.cues.clear() };

  constructor(g: Game) {
    this.g = g; this.view = g.engine.view; this.look = lookOf(g);
    this.film = this.look.style === 'film'; this.cockpit = this.film && this.set === 'fly';
    this.cues = new Cues(this.film ? PRINTED : DECODED);
    this.playback = g.demo;
    this.hud = Hud.of(g.engine.canvas, g.input); this.measure(); this.hud.mates = () => (shared(this.g) ? playersOf(this.g).filter((p) => p.here && !p.gone).map((p) => p.input as Input<any>) : []);
    this.reader = new Reader(g, this.hud, (dt) => { this.t += dt; this.cues.step(dt); this.reader.step(dt); this.wake(); }); // a voice goes on while somebody reads
    this.hud.clear(); this.hud.show(!g.demo);
    for (const line of ((g as any).spec?.help ?? []) as unknown[]) checkActions(g.input, String(line), 'help');
  }

  /** The picture has another shape, or something reaches further into it: everything that stands gets its place anew. True when that was so. */
  private measure(): boolean {
    const { hud, view } = this, { titles } = view.recorder, off = hud.insets(view.shape.lines); if (this.sheet?.target === titles && !hud.fits(view.shape.aspect)) return false; // the window has changed and the picture is still to follow: until then it is stretched over it with all that is written on it. One that has followed while the window changed once more has a sheet of its own already
    if (this.sheet?.target === titles && this.off && (['top', 'right', 'bottom', 'left'] as const).every((k) => Math.abs(this.off![k] - off[k]) < 1)) return false;
    const on = (this.on = hud.on = new Space(view.shape, off)); this.off = off; this.sheet?.blank(); /* what lies on the glass is that one's, and nobody else would ever take it away */ this.sheet = new Sheet(this.g.engine.device, titles, on);
    this.stand();
    if (this.title) this.title.at = null; if (this.shout) this.shout.at = null; this.given.clear(); this.crowd = ''; this.looked = -1; this.due = this.t; this.second = null; this.spread = this.said = this.widest(); this.stood.version = -1; this.level = Infinity; this.turned = this.stale = this.comes = true; return true;
  }
  /** A second picture stands where the machine's own writing does, a little nearer to the corner; at the foot between the thumbs, or above the buttons that pop up over them. */
  private stand(): void {
    const { on, hud: { edges, pop, shape } } = this, x0 = on.left - 11.2, x1 = on.right + 11.2, y1 = on.foot + 12.4;
    const to = (low: number): Rect | null => { this.view.recorder.place = { top: [x0 / on.W, x1 / on.W], foot: [Math.max(x0, edges.left) / on.W, Math.min(x1, edges.right) / on.W], y: [(on.top - 10.4) / on.H, low / on.H] }; this.inset(); return this.second; };
    const low = pop && shape === 'portrait' ? Math.min(y1, pop.y0 - AIR) : y1, had = this.second, r = to(low), own = r && pop ? this.sheet.steady.filter((o) => meets(o, r, AIR)) : [];
    if (own.length) to(Math.min(...own.map((o) => o.y0)) - AIR); if (this.second !== had) this.stale = true; // on a phone there is no room beside what the game draws at the foot
  }
  /** The picture has another shape, and where the thumbs lie on it is not known yet. */
  private turned = false;

  /** For the command line, which opens games without any screens: puts those of a player round the run that is on. */
  async screens(s: Session): Promise<void> {
    const { GameScreens } = await import('./screens.ts'), { canvas } = s.engine, all = new GameScreens(s, canvas.parentElement!, canvas); for (const p of s.run.seats) (p.g.ui as unknown as Ui).hud.under((all as unknown as { hud: Hud }).hud); all.joins(); s.screens = all;
  }

  // ---- over the picture ---------------------------------------------------------------------------------------------
  goal(text: string | null): void {
    if (text !== null && typeof text !== 'string') fail('ui.goal', `the goal is ${JSON.stringify(text)}`, "say what to do in a few words: g.ui.goal('Find the car'), or null to take it away.");
    if (!some(text)) text = null; else { checkActions(this.g.input, text, 'ui.goal'); if (text.length > 60) this.g.log(`ui.goal has ${text.length} letters; under 60 can be read while playing`); }
    const { challenge, spec } = this.g as unknown as { challenge: string | null; spec: GameSpec<unknown> }, is = challenge ? spec.challenges?.[challenge] : null;
    this.hud.goal(text && is?.kind === 'moment' ? is.goal : text); // a few seconds have one goal: those of the way there would only mislead
  }
  tell(text: string, o: { seconds?: number; title?: string } = {}): void {
    if (typeof text !== 'string') fail('ui.tell', `the message is ${JSON.stringify(text)}`, "g.ui.tell('Press {interact} to climb').");
    const v = options('ui.tell', o, { seconds: 'positive?', title: 'string?' }); if (!some(text)) return this.hud.hush();
    checkActions(this.g.input, text, 'ui.tell');
    if (text.length > 110) this.g.log(`ui.tell has ${text.length} letters; under 110 can be read while playing`);
    if (!this.g.demo) this.hud.tell(text, v, this.whose);
  }
  /** Of several who share this screen the one for whom the game runs right now: what it says then is meant for him. */
  private get whose(): Whose | null { return shared(this.g) ? ((this.g as unknown as { root: { turn: Whose | null } }).root.turn) : null; }
  /**
   * The game holds the player still: is that a talk, does he stand before somebody? What he had been told before then waits until it is over, or it would run across their faces and between their words. What he is told
   * in it belongs to it: "Next scene".
   */
  private scene(): void {
    const all = (shared(this.g) ? playersOf(this.g) : [this.peek('player')]).filter((p) => p && p.alive && !p.out) as any[], still = all.length > 0 && all.every((p) => p.frozen), { hud } = this; // whoever is out is held as well, and the others play on
    if (still !== !!hud.scene) hud.scene = still ? ++this.scenes : 0;
    if (hud.scene && !hud.talk) hud.talk = all.some((p) => { const { person, position: at } = p, facing = (p.filmed ? person?.heading : null) ?? p.heading; return ((this.peek('people')?.all ?? []) as Person[]).some((q) => { const x = q.position.x - at.x, z = q.position.z - at.z, far = Math.hypot(x, z); return q.alive && !all.some((o) => o.person === q) && far > 0.2 && far < TALK && Math.abs(((((Math.atan2(x, -z) * 180) / Math.PI - facing) % 360) + 540) % 360 - 180) < 50; }); });
  }
  private scenes = 0;
  private marks: Marks | null = null;
  /** Those who share this screen all rest while a question is open or a sheet is read: anybody may answer. */
  private resting: { until: Done; all: Input<any>[] } | null = null;
  private rest<T extends Done>(until: T): T { if (shared(this.g) && !until.done) { this.wake(true); const all = playersOf(this.g).map((p) => p.input as Input<any>).filter((i) => i !== this.hud.input); for (const i of all) i.pushUi(); this.resting = { until, all }; } return until; }
  private wake(now = false): void { const r = this.resting; if (!r || !(now || r.until.done)) return; this.resting = null; for (const i of r.all) i.popUi(); }
  /** The prompt for something the player can do right now. Call it every step while it is possible; `held` 0..1 fills it up. */
  offer(action: string, label: string, held?: number): void;
  /** @internal `hand`: it is the player's own hand that says what it would do, with a door or a drawer. */ offer(action: string, label: string, held: number | undefined, hand: boolean): void;
  offer(action: string, label: string, held?: number, hand = false): void { if (label === '') return; if (!hand) this.game.set(`${this.whose?.n ?? 0} ${action}`, this.g.time); if (!this.g.demo) this.hud.offer(action, label, held === undefined ? null : Math.min(1, Math.max(0, held)), this.whose); }
  /** What the game itself has offered last, and when: a drawer beside it neither writes over that nor takes the press. */
  private readonly game = new Map<string, number>();
  /** @internal Does the game itself offer something on this button right now? */ offers(action: string): boolean { return [this.whose?.n ?? 0, 0 /* to everybody at this screen */].some((n) => { const t = this.g.time - (this.game.get(`${n} ${action}`) ?? -9); return t >= 0 && t < 0.03; }); }
  ask(question: string, choices: Record<string, string>, o: { seconds?: number } = {}): Done & { readonly value: string | null } {
    const v = options('ui.ask', o, { seconds: 'positive?' }), all = Object.keys(choices ?? {}); let ids = all;
    if (typeof question !== 'string') fail('ui.ask', `the question is ${JSON.stringify(question)}`, "g.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }).");
    if (this.reader.open) fail('ui.ask', `"${question}" came while a sheet is still being read`, 'wait for it first: yield g.ui.note(...); then ask.');
    if (!ids.length || ids.length > 6) fail('ui.ask', `there are ${ids.length} answers`, "give one to six: g.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }).");
    for (const k of ids) if (typeof choices[k] !== 'string') fail('ui.ask', `answer "${k}" has no text`, `write ${k}: 'What the player reads'.`);
    ids = all.filter((k) => some(choices[k])); if (!ids.length) return { done: true, value: null }; if (ids.length < all.length) choices = Object.fromEntries(ids.map((k) => [k, choices[k]]));
    if (this.g.auto) { // nobody is there to answer on the title screen: the autopilot does, or it answers itself after reading
      if (this.robot) fail('ui.ask', `"${question}" came while another question is still open`, 'wait for the first one: const pick = g.ui.ask(...); yield pick; then ask the next.');
      const state = { done: false, value: null as string | null }; show('ask', question); for (const k of ids) show('answer', choices[k]!); // nobody draws it here, and whoever watches the words knows that it was asked
      this.robot = { left: 1.4 + question.length * 0.04, pick: ids[0] };
      this.settle = (id) => { state.value = id; state.done = true; this.robot = null; };
      this.choices = ids;
      return (this.lastAsked = state);
    }
    this.choices = ids;
    return (this.lastAsked = this.rest(this.hud.ask(question, choices, v.seconds, facesBelow(headsOf(this.bodies()), this.on.W, this.on.H))));
  }
  /** A long list to choose from: places to go to, everything there is. On a page of its own, for every device; whoever has a keyboard may type (`search` gives back what fits, best first). Null: put away without choosing. */
  list(title: string, rows: readonly ListRow[], o: { at?: string; search?: (words: string) => readonly string[]; hint?: string; seconds?: number } = {}): Done & { readonly value: string | null } {
    const v = options('ui.list', o, { at: 'string?', search: 'function?', hint: 'string?', seconds: 'positive?' }) as typeof o;
    if (typeof title !== 'string') fail('ui.list', `the heading is ${JSON.stringify(title)}`, "g.ui.list('Where to?', [{ id: 'bar', label: 'The bar' }]).");
    if (!Array.isArray(rows) || !rows.length) fail('ui.list', 'there is nothing to choose from', "give it rows: [{ id: 'bar', label: 'The bar', note: 'open', group: 'Indoors' }]."); const ids = rows.map((r) => r?.id), twice = ids.find((id, i) => ids.indexOf(id) !== i); for (const r of rows) if (typeof r?.id !== 'string' || typeof r.label !== 'string' || !r.id || !r.label) fail('ui.list', `a row is ${JSON.stringify(r)}`, "every row needs both: { id: 'bar', label: 'The bar' }."); if (twice) fail('ui.list', `two rows are called "${twice}"`, 'give each its own id.');
    if (this.reader.open) fail('ui.list', `"${title}" came while a sheet is still being read`, 'wait for it first: yield g.ui.note(...); then show the list.'); this.choices = ids;
    if (this.g.auto) { if (this.robot) fail('ui.list', `"${title}" came while a question is still open`, 'wait for its answer first.'); const state = { done: false, value: null as string | null }; this.robot = { left: 2, pick: v.at !== undefined && ids.includes(v.at) ? v.at : ids[0]! }; this.settle = (id) => { state.value = id; state.done = true; this.robot = null; }; return (this.lastAsked = state); }
    return (this.lastAsked = this.rest(this.hud.list(title, rows, v)));
  }
  /** The last question: in a shared world its answer has to get to whoever decides. */
  lastAsked: Done | null = null;
  private settle: ((id: string | null) => void) | null = null;
  private choices: string[] = [];
  /** For autopilots: answers the open question. '' takes it away unanswered, as when its time runs out. Returns false when there is none. */
  answer(id: string): boolean {
    if (!this.robot && !this.hud.asking) return false;
    if (id === '') { if (!this.robot) return this.hud.answer(null); this.settle!(null); return true; }
    if (!this.choices.includes(id)) fail('ui.answer', `the open question has no answer "${id}"`, `use one of: ${this.choices.join(', ')}.`);
    if (this.robot) { this.settle!(id); return true; }
    return this.hud.answer(id);
  }

  /** Something found is read: a sheet of paper in front of the lens. */
  note(text: string, o: { kind?: PaperKind; title?: string; by?: string; hand?: boolean; pause?: boolean; draw?: (c: OffscreenCanvasRenderingContext2D, w: number, h: number) => void } = {}): Done {
    const v = options('ui.note', o, { kind: [Object.keys(KINDS).join('|'), 'diary'], title: ['string', ''], by: ['string', ''], hand: 'boolean?', pause: ['boolean', true], draw: 'function?' }) as { kind: PaperKind; title: string; by: string; hand?: boolean; pause: boolean; draw?: (c: Ink, w: number, h: number) => void };
    if (typeof text !== 'string') fail('ui.note', `the text is ${JSON.stringify(text)}`, "write what stands on the sheet: g.ui.note('It sees the lamp. Turn it off.', { by: 'Nell' }).");
    if (![text, v.title, v.by].some(some) && !v.draw) return { done: true };
    if (this.hud.asking || this.robot) fail('ui.note', 'a question is still open', 'wait for the answer first: const pick = g.ui.ask(...); yield pick; then show the sheet.');
    const { draw } = v; if (draw) v.draw = (c, w, h) => { const was = readBy(this.hud.readers); try { draw(c, w, h); } finally { readBy(was); } };
    const written = (text: string, title: string, by: string) => sheetsOf(text, { kind: v.kind, title, by, hand: v.hand ?? KINDS[v.kind].hands, draw: v.draw ?? null }), title = v.title.trim(), by = v.by.trim(), said = [show('note', text), show('note_title', title), show('who', by)] as const; let pages = written(text, title, by);
    if (said[0] !== text || said[1] !== title || said[2] !== by) { const more = written(...said), times = sharedOut(pages.map((p) => readingTime(p, this.g.demo)), more.length); pages = more.map((p, i) => ({ ...p, time: times[i] })); } // other words, and a robot is through with them in the same time
    if (pages.length > 6) this.g.log(`ui.note takes ${pages.length} sheets; more than three are rarely read to the end`);
    this.g.log(`reads: ${[v.title, text, v.by].filter((t) => t.trim()).join(' / ').replace(/\s+/g, ' ') || 'a drawing'}`);
    if (this.hud.sign || this.g.over) return { done: true }; // behind a title or the results nobody reads
    const { round, challenge } = this.g as unknown as { round: unknown; challenge: string | null }; // where a clock is running, time waits for nobody who reads: or whoever holds up his notes would outlast everything
    return this.rest(this.reader.show(pages, v.pause && !round && challenge === null));
  }

  /** Who the enemies are, for players without a trigger: thumbs aim at them more easily, and the gun fires by itself while one is in the sights. */
  targets(fn: (() => readonly Person[]) | null): void {
    if (fn !== null && typeof fn !== 'function') fail('ui.targets', `got ${typeof fn}`, 'give a function that lists the enemies right now: g.ui.targets(() => guards.filter((p) => p.alive)).');
    this.foes = fn;
  }
  foes: (() => readonly Person[]) | null = null;
  /** How loud the player is at their own microphone, 0..1; 0 where 52in1 has not been told that games may hear it, and while the autopilot plays. */
  get voice(): number { this.g.input.extras.add('microphone'); if (this.g.auto) { mic.wanted = true; return 0; } return mic.level; }

  // ---- in the picture -----------------------------------------------------------------------------------------------
  caption(title: string, sub = '', o: { style?: CaptionStyle; seconds?: number } = {}): Done {
    if (typeof title !== 'string') fail('ui.caption', `the caption is ${JSON.stringify(title)}`, "g.ui.caption('Sgt. Ray Moss', 'Patrol, 3rd district').");
    if (typeof sub !== 'string') fail('ui.caption', `the second line is ${typeof sub}`, "write the second line as text and the rest as options: g.ui.caption('Dale', 'Local man', { seconds: 5 }).");
    const v = options('ui.caption', o, { style: 'news|cops|documentary|race|home|network?', seconds: 'positive?' });
    if (this.title) { this.title.done = true; this.title = null; this.stale = true; }
    if (!some(title)) [title, sub] = [sub, '']; if (!some(title)) return { done: true };
    const c: Shown = { id: ++this.count, style: v.style ?? this.look.caption, title: show('caption', title.trim()), sub: show('caption_sub', sub.trim()), length: v.seconds ?? captionLength(title, sub), t: 0, phase: -1, done: false, at: null };
    this.title = c; this.stale = this.comes = true;
    return { get done() { return c.done; } };
  }
  /** A big short message at the top. ' - ' starts a new row. */
  banner(text: string | null, o: { color?: BannerColor; seconds?: number } = {}): Done {
    if (text !== null && typeof text !== 'string') fail('ui.banner', `the message is ${JSON.stringify(text)}`, "g.ui.banner('WRECK AHEAD - GO LOW', { color: 'red' }), or null to take it away.");
    const v = options('ui.banner', o, { color: ['red|yellow|green|blue|white', 'yellow'], seconds: 'positive?' });
    if (this.shout) { this.shout.done = true; this.shout = null; this.stale = true; }
    if (!some(text)) return { done: true };
    if (text.length > 44) this.g.log(`ui.banner has ${text.length} letters; under 45 can be read at a glance`);
    const b: Shout = { id: ++this.count, text: show('banner', text.trim()), color: v.color, length: v.seconds ?? bannerLength(text), t: 0, phase: -1, done: false, at: null };
    this.shout = b; this.comes = true;
    return { get done() { return b.done; } };
  }
  subtitle(text: string, o: { who?: string; seconds?: number; noise?: boolean; person?: unknown } = {}): void {
    if (typeof text !== 'string') fail('ui.subtitle', `the text is ${typeof text}`, "g.ui.subtitle('Did you hear that?', { who: 'Owen' }).");
    const { person, ...v } = options('ui.subtitle', o, { who: 'string?', seconds: 'positive?', noise: ['boolean', false], person: 'any?' });
    const said = spokenOnly(text);
    this.cues.columns = this.spread.columns; this.cues.large = this.spread.large; this.said = this.spread; if (said) this.cues.add(said, { ...v, unclear: this.unclear(v.who, person) });
  }
  /** What the player listens to, until it has been said or he has heard enough. */
  private heard: { line: Line; done: boolean } | null = null;
  listen(line: Line): Done {
    if (typeof line?.stop !== 'function' || typeof line.done !== 'boolean') fail('ui.listen', 'it is not a line', "give it what somebody says: yield g.ui.listen(dale.say('...')), or a line of g.sound.speak(...).");
    if (this.g.auto || this.g.demo || this.g.round) return line; if (this.heard) this.heard.done = true; const h = (this.heard = { line, done: false }); return h;
  }
  /** Has somebody at this screen pressed on? */
  private enough(): boolean { const all = this.hud.mates(); return (all.length > 1 ? all : [this.hud.input]).map((i) => i.goesOn()).some(Boolean); }
  /** A voice was cut off: what it had not said yet does not stay in the picture. */
  unsaid(text: string): void { const said = spokenOnly(text); if (said) this.cues.cut(said); }
  gauge(id: string, read: (() => string | number | null) | null, o: { label?: string; bar?: boolean; range?: Range; warn?: (v: number) => boolean; flash?: number; side?: 'left' | 'right' } = {}): void {
    const v = options('ui.gauge', o as object, { label: 'string?', bar: 'boolean?', range: 'array?', warn: 'function?', flash: 'number?', side: 'left|right?' }) as { label?: string; bar?: boolean; range?: Range; warn?: (v: number) => boolean; flash?: number; side?: 'left' | 'right' }, at = this.gauges.findIndex((x) => x.id === id);
    if (v.range) { const bad = badRange(v.range); if (bad) fail('ui.gauge', `the range of "${id}": ${bad}`, "give what the two ends stand for: range: [-180, 180]; three numbers mark another middle: [60, 90, 120]."); if (v.bar === false) fail('ui.gauge', `"${id}" has a range and bar: false`, 'a range belongs to a bar: leave bar out.'); }
    this.stale = true;
    if (read === null) { if (at >= 0) this.gauges.splice(at, 1); return; }
    if (typeof read !== 'function') fail('ui.gauge', `the reading of "${id}" is ${typeof read}`, `give a function that is asked every picture: g.ui.gauge('${id}', () => ${JSON.stringify(read) ?? '1'}).`);
    if (at < 0 && this.gauges.length >= MOST) fail('ui.gauge', `there are already ${MOST} readings: ${this.gauges.map((x) => x.id).join(', ')}`, `take one away first: g.ui.gauge('${this.gauges[0].id}', null).`);
    const made = { id, read, ...v, ...(v.label === undefined ? {} : { label: show('gauge_label', v.label) }), text: '', share: null, mid: null, hot: false, mute: true, jump: null, jumps: this.gauges[at]?.jumps ?? new Jumps() };
    if (at >= 0) this.gauges[at] = made; else this.gauges.push(made);
  }
  /** Motorsport graphics: running order, laps, flag, position, time, speed. Asked ten times a second; null takes them away. */
  race(read: (() => Board | null) | null, o: { look?: BoardLook } = {}): void {
    if (read !== null && typeof read !== 'function') fail('ui.race', `the board is ${typeof read}`, "give a function: g.ui.race(() => ({ lap: [3, 12], rows: [{ place: 1, name: 'Mori' }] })), or null.");
    const v = options('ui.race', o, { look: 'string?' });
    this.boardLook = lookFor(v.look ?? (this.look.style === 'network' ? 'network' : 'race'));
    this.board = read; this.boardNow = null; this.boardKey = ''; this.poll = 0; this.stale = true;
  }
  draw(fn: ((c: OffscreenCanvasRenderingContext2D, time: number, picture: Whole) => void) | null, o: { every?: number; whole?: boolean; sharp?: boolean } = {}): void {
    if (fn !== null && typeof fn !== 'function') fail('ui.draw', `got ${typeof fn}`, 'pass a function: g.ui.draw((c, time) => { ... }), or null to stop.');
    const v = options('ui.draw', o, { every: ['positive', 0], whole: ['boolean', false], sharp: ['boolean', false] }); this.every = v.every; if (fn) { this.sharp = v.sharp; this.whole = v.whole || v.sharp; }
    if (fn !== this.own) this.sheet.anew(); this.own = fn; this.due = this.t; this.stale = true;
  }

  /** A reading on the screen blinks: the player should look. */
  get warns(): boolean { return this.gauges.some((x) => x.hot && !x.mute); }

  // ---- by the clock -------------------------------------------------------------------------------------------------
  step(dt: number): void {
    this.t += dt;
    this.cues.step(dt);
    if (this.title) { this.title.t += dt; if (this.title.t >= this.title.length) { this.title.done = true; this.title = null; this.stale = true; } }
    if (this.shout && (this.shout.t += dt) >= this.shout.length) { this.shout.done = true; this.shout = null; this.stale = true; }
    if (this.robot && (this.robot.left -= dt) <= 0) this.settle!(this.robot.pick);
    this.reader.step(dt); this.wake();
    const l = this.heard; if (l && (l.line.done || this.enough())) { if (!l.line.done) l.line.stop(); l.done = true; this.heard = null; }
    if (this.g.demo) return; const { hud } = this; this.scene(); hud.step(dt); hud.thumbs?.step(dt, this.g, this.foes); if (hud.homeless) { this.remark(`ui.goal, ui.tell: "${hud.homeless.replace(/^(.{70}).+$/s, '$1...')}" finds no place in a picture of this shape, not even in pieces. Say it in fewer words, or draw less of your own there`); hud.homeless = ''; }
  }
  frame(dt = 1 / 60): void {
    if (shared(this.g)) (this.marks ??= new Marks(this.g, this.hud.root)).frame(dt);
    const flies = this.film && this.set === 'fly'; if (flies !== this.cockpit) { this.cockpit = flies; this.stale = true; }
    const { g } = this, spec = (g.cam as any).stampSpec as import('../camera/index.ts').StampSpec | null; this.measure();
    if (--this.poll < 0) { // clocks and running orders: ten times a second is as often as anyone can read them
      this.poll = Math.max(0, Math.round(g.engine.view.model.rate / 10) - 1);
      this.clock(spec);
      if (this.board) { const b = this.board(), k = b ? JSON.stringify(b) : ''; if (k !== this.boardKey) { this.boardNow = b && readBoard(b); this.boardKey = k; this.stale = true; } }
    }
    let warned = !!this.boardNow?.replay;
    for (const x of this.gauges) {
      const v = this.says(x), r = reading(typeof v === 'string' && x.apart ? { ...x, range: undefined } : x, v), j = (r.jump = x.apart ? null : x.jumps.now(x, v, this.t)); if (x.apart) r.hot = x.apart.some((n) => typeof n === 'number' && !!x.warn?.(n));
      if (r.text !== x.text || r.share !== x.share || r.hot !== x.hot || r.mute !== x.mute || j?.text !== x.jump?.text) { if (x.mute && !r.mute) this.comes = true; Object.assign(x, r); this.stale = true; }
      warned ||= x.hot;
    }
    const dark = warned && (this.t * 1.5) % 1 > 0.68; // two thirds on, one third off
    if (dark !== this.dark) { this.dark = dark; this.stale = true; }
    if (this.title) { const p = captionPhase(this.title.style, this.title.t, this.title.length); if (p !== this.title.phase) { this.title.phase = p; this.stale = true; } }
    if (this.shout) { const p = bannerPhase(this.net ? 'network' : this.look.style, this.shout.t, this.shout.length); if (p !== this.shout.phase) { this.shout.phase = p; this.stale = true; } }
    if (this.g.engine.view.cutAt !== this.shot) { this.shot = this.g.engine.view.cutAt; this.stale = this.comes = true; this.sheet.anew(); } // another place: what lies over it is looked at anew, and what the game draws there as well
    if (this.cues.version !== this.seenCues) { this.seenCues = this.cues.version; this.stale = true; }
    if (this.hud.sign !== this.sign || this.hud.captions !== this.spoken || this.hud.dev !== this.tried || this.hud.bare !== this.bare) { this.sign = this.hud.sign; this.spoken = this.hud.captions; this.spread = this.widest(); this.tried = this.hud.dev; this.bare = this.hud.bare; this.stale = true; }
    if (this.reader.open && (this.sign || g.over)) this.reader.away();
    this.reader.frame();
    const { reader } = this, paper = reader.up && !this.sign && !this.hud.bare;
    if (paper !== this.held) { this.held = paper; this.stale = true; if (paper) this.cues.yields(); }
    if (this.inset() || this.hud.filled()) this.stale = true;
    if (this.hud.changed()) { this.stale = true; this.comes ||= this.hud.came; this.hud.came = false; this.measure(); this.spread = this.widest(); this.stand(); if (this.turned) { this.turned = false; this.said = this.spread; this.cues.large = this.spread.large; this.cues.refold(this.spread.columns); } }
    const { sheet } = this, own = this.sign || this.hud.bare || paper ? null : this.own; // a game's own writing steps back under a title as well, and under a letter that somebody reads
    if (own) {
      const drawn = !this.every || this.comes || this.t + 1e-6 >= this.due; // something new comes: what the game draws beside it may be new as well
      if (drawn) { if (this.t + 1e-6 >= this.due) this.due = Math.max(this.t, this.due) + this.every; this.asked.clear(); sheet.own(this.drawn, g.time, this.whole, this.sharp ? this.hud.glass : null); }
      if (this.comes || this.t - this.looked > LOOK) { this.looked = this.t; sheet.look(this.asked.size > 0); const key = keyOf(sheet.steady); if (key !== this.drawnAt) { this.drawnAt = key; this.stale = true; this.stand(); } }
    } else if (this.looked >= 0) { this.looked = -1; this.drawnAt = ''; this.due = this.t; /* after the letter at once, however rarely it is drawn */ sheet.blank(); this.stale = true; }
    if (this.stale) {
      sheet.draw((c) => this.write(c, spec)); if (this.tight) { this.cues.refold(this.tight); this.seenCues = this.cues.version; this.crowd = ''; sheet.draw((c) => this.write(c, spec)); } // broken for a wider place than there is now
      const { spoke, stood, cues: { version } } = this; if (!spoke) stood.version = -1; else if (version !== stood.version || spoke.line !== stood.line || spoke.spread.from !== stood.spread.from) this.stood = { ...spoke, version, since: this.t }; this.overlaps();
    }
    if (this.stale || sheet.news || paper) sheet.send(!!own, paper ? (c) => reader.paint(c, this.on) : null);
    this.stale = this.comes = false;
  }
  /** What the camera writes: date and time, and how much tape has gone by. */
  private clock(spec: import('../camera/index.ts').StampSpec | null): void {
    const { g, on } = this, size = spec && STAMP[spec.style].size, cell = size ? size.rom.w * size.dx : 1, rows = spec ? foldRows(stampRows(spec.style, g.sky.time, { lines: spec.lines?.().map((l) => show('stamp', l)), lights: this.siren }), Math.floor((on.right - on.left) / cell + 0.01), (r) => +(romWide(size!, r) / cell).toFixed(4)) : [], key = spec ? `${spec.style}${spec.corner}${rows.join('|')}${spec.style === 'camcorder' ? counter(g.time) : ''}${g.engine.view.model.id}` : '';
    if (key !== this.rowKey) { this.rows = rows; this.rowKey = key; this.stale = true; }
  }
  private drawnAt = '';
  /** Where new words stand from left to right: the whole width, or what thumbs or a second picture leave of it. And the same for those that are up: their rows were broken for that. */
  private spread!: Spread;
  private said!: Spread;
  private widest(): Spread { const { left, right } = this.hud.edges; return spreadOf(this.film, left, right, this.on, this.hud.captions === 'large'); }
  /** Where speech was put just now; and where the words of this version stand in the picture. They stay there, whatever comes up beside them. */
  private spoke: { spread: Spread; line: number } | null = null;
  private stood: { spread: Spread; line: number; version: number; since: number } = { spread: null!, line: 0, version: -1, since: 0 };
  /** The words that are up do not fit where there is room for them now: so many letters go into a row there. */
  private tight = 0;
  /** Does the picture fill a phone that is held upright, with nothing to read lying over it? */
  private get upright(): boolean { return this.hud.shape === 'portrait' && this.hud.whole && !this.held && !this.cockpit; }
  /** The horizon of such a picture, as speech and cards go by it: with every bump of the road it is another one, and they would wander about. */
  private level = Infinity;
  /** The line on which the land ends in this picture, at its highest, for a camera is seldom held level: above the picture where it looks down on the ground, below it where it sees nothing but sky. */
  private horizon(): number {
    const { cam } = this.g, ahead = cam.position.clone().set(0, 0, -1).applyQuaternion(cam.quaternion), way = Math.atan2(ahead.x, -ahead.z), side = Math.atan(cam.sees.x) * 0.8;
    const all = [-side, 0, side].map((turn) => cam.onScreen(cam.position.clone().set(Math.sin(way + turn), 0, -Math.cos(way + turn)).multiplyScalar(1e3).add(cam.position), { seen: false })).filter((p) => p !== null);
    return all.length ? Math.min(...all.map((p) => p.y)) * this.on.H : ahead.y < 0 ? -Infinity : Infinity;
  }
  /**
   * The place for speech. That is the foot of the picture, where a caption decoder has always written, or its top over an instrument panel; with two exceptions. What the thumbs leave of an upright picture ends in
   * the middle of the view, where road and sky meet: whoever drives has it in the sky, clear of that line and of every head. And a second picture at the foot does not drive it up into the view: it stands beside that,
   * as low as it can, in shorter rows if it has to. `spread`: how wide it would like to be.
   */
  private berth(room: Room, hard: boolean, spread: Spread): Berth {
    const { on, film, second, hud: { edges } } = this, { from: x0, to: x1, large } = spread, tall = film ? printHeight(large) : cueHeight(2, large), air = film ? AIR : AIR + 2, foot = film ? on.low - (480 - PRINT.bottom) + 4 : on.low - 40;
    if (this.cockpit && !this.held) { const first = on.high + PRINT.top; return { spread, line: (room.sink(x0, x1, tall, first, on.at(220), { hard }) ?? first) + tall }; }
    const line = film ? room.rise(x0, x1, tall, foot, on.at(150), { hard }) : room.rise(x0, x1, tall, foot, on.at(84), { hard, air }) ?? room.rise(x0, x1, tall, foot, on.high + 24, { hard: true }) ?? room.rise(x0, x1, tall, foot, on.high + 24, { hard: true, but: 'thumb' });
    if (this.upright) {
      const now = this.horizon(); if (now < this.level - AIR || now > this.level + LAG) this.level = now;
      // Whoever drives looks at the road below that line. A walker looks up and down, and heads near him reach far into the sky: measured in three games, words there lay on faces more often than at the usual place.
      if (/^(?:drive|fly)$/.test(this.set)) {
        const n = room.taken.length; room.taken.push(...this.bodies().map((r) => ({ ...r, soft: true }))); const up = room.rise(x0, x1, tall, Math.min(foot, this.level - CLEAR), on.high + 24, { hard, air }); room.taken.length = n; if (up !== null) return { spread, line: up };
      }
    }
    if (second && line !== null && line < foot) {
      const lo = Math.max(edges.left, on.left - 16), hi = Math.min(edges.right, on.right + 16), far = (g: { from: number; to: number }): number => { const s = spreadOf(film, g.from, g.to, on, large); return Math.abs(s.from + s.to - on.W) / 2 - s.columns * 20; }; // the longest rows first, then those nearest to the middle
      for (let y = foot; y > line; ) {
        const [best] = room.gaps(y - tall, y, lo, hi, { air, hard }).filter((g) => roomy(film, g.from, g.to, large)).sort((a, b) => far(a) - far(b)); if (best) return { spread: spreadOf(film, best.from, best.to, on, large), line: y };
        y = Math.max(line, ...room.taken.filter((r) => !(hard && r.soft) && meets(r, { x0: lo, x1: hi, y0: y - tall, y1: y }, air)).map((r) => r.y0 - air).filter((t) => t < y)); // the next line higher up on which something is out of the way
      }
    }
    return { spread, line };
  }
  end(): void { this.wake(true); this.marks?.clear(); this.reader.drop(); this.sheet.draw(() => undefined); this.sheet.blank(); if (this.sheet.target === this.view.recorder.titles) this.sheet.send(false); this.hud.drop(); }
  /** Looks whether a second picture is up and where. True when that has changed. */
  private inset(): boolean {
    const i = (this.view.recorder as unknown as { inset: { rect: readonly number[]; on(): boolean } | null }).inset, had = this.second, { W, H } = this.on; // private there: see the request in the report
    if (!i?.on()) { this.second = null; return had !== null; }
    const [x0, y0, x1, y1] = i.rect; if (had && had.x0 === x0 * W && had.y0 === y0 * H && had.x1 === x1 * W) return false;
    this.second = { what: 'second', x0: x0 * W, y0: y0 * H, x1: x1 * W, y1: y1 * H }; return true;
  }

  /** Where the date has gone, for the stamp that is on now, and when its own corner was taken last. */
  private dated: { spec: object | null; at: Corner; since: number } = { spec: null, at: 'bl', since: 0 };
  private noted = new Set<string>();
  /** For whoever makes the game. It hangs on the shape of the window, so it does not stand in the journal of the run. */
  private remark(what: string): void { (this.g as unknown as { notes?: Set<string> }).notes?.add(what); }
  /** Date or REC under a game's own drawing, because it has asked for that corner or covers all of them: said once. */
  private overlaps(): void {
    if (!this.drawnAt) return; const { taken } = this.layout, own = this.sheet;
    for (const r of taken) if ((r.what === 'stamp' || r.what === 'state') && !this.noted.has(r.what) && own.under(r)) { this.noted.add(r.what); this.remark(`ui.draw: your drawing lies on the ${r.what === 'stamp' ? 'date' : 'REC and counter'} of the camera (x ${Math.round(r.x0)} to ${Math.round(r.x1)}, y ${Math.round(r.y0)} to ${Math.round(r.y1)}); g.ui.room(width, height, 'bl') says where there is room`); }
  }
  /** What stands still, and has a better right to its place than a drawing. */
  private static STILL = new Set(['stamp', 'state', 'second', 'gauge', 'reading', 'left', 'right', 'speed', 'bug', 'question', 'thumb', 'scores']);
  /** Places a game was told of, and which of them it has asked for in this drawing: those keep clear of each other. */
  private given = new Map<string, Rect & { readonly tick: number }>();
  private asked = new Set<string>();
  private askedAt = -1;
  /** Where there is room for a drawing of this size. Asked again with the same numbers it is the same place, as long as that is free. */
  room(width: number, height: number, near: Corner = 'tl'): { x: number; y: number } | null {
    for (const [n, v, most] of [['width', width, 560], ['height', height, 414]] as const) if (!(v > 0 && v <= most)) fail('ui.room', `the ${n} is ${v}`, `give 1 to ${most}: a television's picture is 640 x 480, and an old one hides its edge.`);
    if (!['tl', 'tr', 'bl', 'br'].includes(near)) fail('ui.room', `there is no corner "${near}"`, "use 'tl', 'tr', 'bl' or 'br'.");
    const { on } = this, { tick } = this.g.engine; if (tick !== this.askedAt) { this.askedAt = tick; this.asked.clear(); }
    if (!this.layout.taken.length && !this.sign) { const spec = (this.g.cam as any).stampSpec; this.clock(spec); this.paint((this.dry ??= dryPen(this.sheet.pen)), spec, ALL); } // before the first picture
    const key = `${near} ${width} ${height}`, still = new Room(), had = this.given.get(key), top = near[0] === 't', edge = [on.left, on.right - width]; if (near[1] === 'r') edge.reverse();
    still.taken.push(...this.layout.taken.filter((r) => Ui.STILL.has(r.what!)).map((r) => ({ ...r, soft: r.what === 'thumb' })), ...[...this.asked].filter((k) => k !== key).map((k) => this.given.get(k)!));
    // It stays where it is while nothing comes there. When a phone is turned the thumbs' controls are laid out a moment after the picture: from under those it goes, if there is a free place anywhere.
    const was = had && !still.inWay(had, AIR - 1, true) ? { x: had.x0, y: had.y0 } : null; let at = had && !still.inWay(had, AIR - 1) ? was : null;
    for (const hard of [false, true]) if (!at && hard && was) at = was; else if (!at && width <= on.right - on.left) { // the nearest one: along its own edge, then along the other one, or in the middle
      let least = Infinity;
      for (const [i, x] of [...edge, (on.W - width) / 2].entries()) {
        const line = top ? still.sink(x, x + width, height, on.top, on.foot, { hard }) : still.rise(x, x + width, height, on.foot, on.top, { hard }); if (line === null) continue;
        const y = top ? line : line - height, far = (top ? y - on.top : on.foot - line) + [0, 200, 90][i]; if (far < least) { least = far; at = { x, y }; }
      }
    }
    if (!at) { this.given.delete(key); this.asked.delete(key); return null; }
    if (this.given.size > 60) for (const [k, r] of this.given) if (r.tick < tick - 60) this.given.delete(k); // a drawing that grows and shrinks asks for another size each time: what nobody has asked for in the last second is forgotten
    this.given.set(key, { what: 'given', x0: at.x, y0: at.y, x1: at.x + width, y1: at.y + height, tick }); this.asked.add(key); const from = this.sheet.origin(this.whole); return { x: at.x - from.x, y: at.y - from.y };
  }

  /** What steps back at the moment, and for which crowd: tried out only when something comes or goes. */
  private back = ALL;
  /** What it cost to write it like that. */
  private cost = 0;
  private crowd = '';
  /** Writes everything, on the tape and over it, in the way that leaves out the least. Nearly always that is all of it, at the first attempt. */
  private write(c: Ink, spec: import('../camera/index.ts').StampSpec | null): void {
    const { title, shout, boardNow: b } = this, up = this.gauges.filter((x) => !x.mute), pen = this.writer(c);
    const now = [this.hud.dev, this.hud.bare, this.rows.length, spec?.style, spec?.corner, this.sign, this.held, this.cockpit, this.hud.captions, !!this.cues.version, this.cues.rows.length > 0, b && [!!b.lap, b.flag, !!b.position, !!b.time, b.rows?.length, b.speed !== undefined, b.replay], title?.id, shout?.id, up.map((x) => `${x.id}${x.text.length} ${x.jump?.text.length ?? ''}`), this.drawnAt, keyOf(this.second ? [this.second, ...this.hud.fixed] : this.hud.fixed), this.hud.turn].join('|');
    if (now === this.crowd) {
      if (this.paint(c, spec, this.back) <= this.cost) { this.hud.dated(this.feet); this.hud.arrange(this.layout, pen); return; }
      c.clearRect(0, 0, this.on.W, this.on.H); // the same things, but one of them has had to move onto another: think again
    }
    this.crowd = now; this.back = ALL;
    const had = [title?.at ?? null, shout?.at ?? null] as const, again = (): void => { if (title) title.at = had[0]; if (shout) shout.at = had[1]; };
    let least = (this.cost = this.paint(c, spec, ALL)); least += this.hud.try(this.layout, pen);
    if (least) {
      const ways: { back: Back; price: number }[] = [], dry = (this.dry ??= dryPen(c)), tried = { ...pen, c: dry };
      for (const [board, a] of [[{}, 0], ...(b?.rows?.length ? [[{ rows: true }, LOST.rows]] : []), ...(b ? [[{ board: true }, LOST.board]] : [])] as [Back, number][]) for (const [name, n] of [[{}, 0], ...(title?.sub ? [[{ line: true }, LOST.line]] : []), ...(title ? [[{ name: true }, LOST.name]] : [])] as [Back, number][])
        for (const gauges of up.length ? [false, true] : [false]) for (const own of this.drawnAt ? [false, true] : [false]) ways.push({ back: { ...board, ...name, gauges, own }, price: a + n + (gauges ? LOST.gauge * up.length : 0) + (own ? LOST.own : 0) });
      for (const { back, price } of ways.sort((x, y) => x.price - y.price).slice(1)) { // the cheapest first, until even the next one's own price is too high; what lies over the picture has its say as well
        if (price >= least) break; again(); let lost = this.paint(dry, spec, back); if (lost < least) lost += this.hud.try(this.layout, tried); if (lost < least) { least = lost; this.back = back; }
      }
      again(); c.clearRect(0, 0, this.on.W, this.on.H); this.cost = this.paint(c, spec, this.back);
    }
    this.hud.dated(this.feet); this.hud.arrange(this.layout, pen);
  }
  private dry: Ink | null = null;
  /** The highest line of what is written at the foot, date or drawing: on an upright phone buttons pop up above that. */
  private feet: number | null = null;

  /** Who writes what the player is told, and round whom. */
  private writer(c: Ink): Writer { return { c, fill: this.white, style: this.look.style, large: this.hud.captions === 'large', cockpit: this.cockpit, him: [...this.bodies(), ...(this.marks?.taken(this.on) ?? [])], take: this.g.engine.view.cutAt }; }
  /** White as this machine's tape shows it: a poor one gives it a shimmer. */
  private get white(): Paint { const { tape } = this.g.engine.view.model, poor = tape ? Math.min(1, Math.max(0, (2.6 - tape.luma) / 0.75)) : 0; return poor > 0.05 ? { shimmer: poor } : WHITE; }
  /**
   * Where people are in the picture whom it shows large enough to be what it is about, from the top of the head down to the ground: at a wheel, or on his knees, that begins much lower than where he stands. The one who
   * carries the camera is too near to be one of them, and nobody behind a wall is.
   */
  private bodies(): Rect[] {
    const { cam } = this.g, { W, H } = this.on, out: Rect[] = [];
    for (const p of (this.peek('people')?.all ?? []) as readonly { position: Vector3; eye?(): Vector3 }[]) {
      const far = p.position.distanceToSquared(cam.position); if (far > 260 || far < 0.8) continue;
      const { y } = p.position, eye = p.eye?.(), head = eye && cam.onScreen(eye), at = head ?? cam.onScreen(p.position.clone().setY(y + 1.1)); if (!at) continue;
      const m = at.size * H, [up, down] = head ? [0.2, Math.max(0.5, eye!.y - y + 0.05)] : [0.78, 1.05]; if (m * 1.8 > H * 0.2) out.push({ what: 'filmed', x0: at.x * W - m * 0.36, x1: at.x * W + m * 0.36, y0: at.y * H - m * up, y1: at.y * H + m * down, head: head && { x0: at.x * W - m * 0.17, x1: at.x * W + m * 0.17, y0: at.y * H - m * 0.2, y1: at.y * H + m * 0.18 } });
    }
    return out;
  }
  /** The network's graphics are on: by the game's style, or on this board only. */
  private get net(): boolean { return this.look.style === 'network' || (this.boardNow !== null && this.boardLook === 'network'); }
  /**
   * Writes everything that is on the tape, each thing where the room has a place for it: first what cannot move (question, second picture,
   * date, what the game draws itself), then name and speech at the foot, boards and readings at the top, and the banner between them.
   * `back` says what steps back. Returns what is lost by that, and by what finds no place.
   */
  private paint(c: Ink, spec: import('../camera/index.ts').StampSpec | null, back: Back, under = { left: 0, right: 0 }): number {
    const { model } = this.g.engine.view, fill = this.white, room = (this.layout = new Room()), { on } = this, { W, H } = on, { bare } = this.hud;
    this.feet = this.spoke = null; this.tight = 0; this.hud.said = null; if (bare === 'all') return 0;
    if (this.sign && !bare) { // a title or the results lie over the picture: only the deck's own sign stays, so that nothing is written on top of anything
      const right = !this.hud.scores; if (model.tape) romText(c, STAMP.camcorder.size, deck(this.sign), right ? on.right : on.left, on.top, { fill, right });
      return 0;
    }
    const { film, net, held, second } = this, { rows } = this.cues, hard = !!back.own, board = back.board || held ? null : this.boardNow, title = back.name || held ? null : this.title, gauges = back.gauges || held ? [] : this.gauges.filter((x) => !x.mute); // while a sheet is read, only date and speech at its foot stay
    /** What this costs: everything that has to be left out has its price. */
    let lost = held ? 0 : (this.boardNow && !board ? LOST.board : 0) + (this.title && !title ? LOST.name : 0) + (gauges.length ? 0 : LOST.gauge * this.gauges.filter((x) => !x.mute).length) + (hard && this.sheet.steady.length ? LOST.own : 0);
    const { upright } = this, cockpit = this.cockpit && !held, first = on.high + PRINT.top, head = cockpit ? first + printHeight(this.spread.large) + 5 : on.top, foot = on.low - 40, says = this.hud.captions !== 'off' && !!this.cues.version, speaks = says && rows.length > 0;
    if (this.sheet.steady.length) room.taken.push(...this.sheet.steady);
    if (second) room.taken.push(second);
    room.taken.push(...this.hud.fixed);

    // ---- date and state: where the machine writes them
    let corner = spec ? spec.corner ?? STAMP[spec.style].corner : null;
    if (spec) {
      const { size, pitch } = STAMP[spec.style], n = this.rows.length * pitch, wide = Math.max(0, ...this.rows.map((r) => romWide(size, r))), at = (k: Corner): Rect => ({ what: 'stamp', x0: k[1] === 'r' ? on.right - wide : on.left, x1: k[1] === 'r' ? on.right : on.left + wide, y0: k[0] === 't' ? head : on.foot - n, y1: k[0] === 't' ? head + n : on.foot });
      // On a machine the date is moved with a button: it leaves its corner to a second picture and to what the game draws there, and comes back when that has been gone for a while, or it would hop about.
      if (!spec.corner || (this.hud.scores && corner === 'tr')) {
        const home = corner!, flat = this.hud.pop !== null && this.hud.shape === 'landscape', turn = (k: Corner, up: boolean, over: boolean): Corner => `${up ? (k[0] === 't' ? 'b' : 't') : k[0]}${over ? (k[1] === 'l' ? 'r' : 'l') : k[1]}` as Corner, thumb = this.hud.mirrored ? 'bl' : 'br', clear = (k: Corner, all = !hard): boolean => !room.inWay(at(k), 2, true) && !(flat && k === thumb) && !(all && this.sheet.under(at(k))); // held sideways the thumb has that corner, and what pops up beside it
        if (this.dated.spec !== spec) this.dated = { spec, at: home, since: this.t }; const d = this.dated, back = clear(home); if (!back) d.since = this.t;
        const ways = [back && this.t - d.since > 4 ? home : d.at, home, turn(home, false, true), turn(home, true, false), turn(home, true, true)]; corner = d.at = ways.find((k) => clear(k)) ?? ways.find((k) => clear(k, false)) ?? (flat && home === thumb ? turn(home, false, true) : home);
      }
      if (!(held && (corner![0] === 't' || speaks))) { const r = at(corner!); paintStamp(c, spec.style, this.rows, corner!, r, fill); room.taken.push(r); }
    }
    const { pop } = this.hud, feet = [...(!spec || corner![0] === 't' || held ? [] : [on.foot - this.rows.length * STAMP[spec.style].pitch]), ...(pop ? this.sheet.steady.filter((r) => r.y1 > on.at(330) && r.x1 > pop.x0 && r.x0 < pop.x1).map((r) => r.y0) : [])]; // also where that may be written over: a button that then goes down makes room, that room makes the button go up again, and it would hop at every picture
    this.feet = feet.length ? Math.min(...feet) : null;
    if (spec?.style === 'camcorder' && !held) { // the machine's own state, in the corner the date leaves free
      const { size, pitch } = STAMP.camcorder, time = counter(this.g.time), wide = time.length * size.rom.w * size.dx, high = pitch * 2, at = (r: boolean): Rect => ({ x0: r ? on.right - wide : on.left, x1: r ? on.right : on.left + wide, y0: head, y1: head + high });
      const clear = (r: boolean): boolean => !room.inWay(at(r), 2, true) && (hard || !this.sheet.under(at(r))); let right = corner !== 'tr'; if (!clear(right) && clear(!right)) right = !right;
      const x = right ? on.right : on.left, sink = (from: number): number | null => room.sink(at(right).x0, at(right).x1, high, from, on.at(300), { hard: true, air: 4 }), usual = sink(head) ?? head; let top: number | null = usual;
      while (!hard && top !== null && this.sheet.under({ ...at(right), y0: top - 5, y1: top + high })) top = sink(top + 5); top ??= usual; // below what the game draws there, or else where it always is
      const nowhere = on.W < 600 && !!room.inWay({ ...at(right), y0: top, y1: top + high }, 0, true); // an upright picture may be full: then the date alone tells the machine
      if (nowhere) { /* nothing */ } else if (this.playback && !bare) romText(c, size, deck('PLAY ▶'), x, top, { fill, right });
      else { const w = romText(c, size, deck('REC'), right ? x : x + size.rom.w * size.dx * 1.55, top, { fill, right }), dot = size.rom.w * size.dx; romText(c, size, '●', right ? x - w - dot * 1.55 : x, top, { fill: '#f0241c' }); }
      if (!nowhere) { romText(c, size, time, x, top + pitch, { fill, right }); room.take('state', right ? x - wide : x, top, right ? x : x + wide, top + high); }
    }

    if (this.hud.dev && !held) { // somebody has changed the game: no picture of it may pass for one of the game as it is
      const { size, pitch } = STAMP.camcorder, wide = 3 * size.rom.w * size.dx, left = room.inWay({ x0: on.right - wide, x1: on.right, y0: on.at(120), y1: on.at(120) + pitch }, 2, true) !== null, x0 = left ? on.left : on.right - wide, y = room.sink(x0, x0 + wide, pitch, head, on.at(300), { hard: true, air: 4 }) ?? head;
      romText(c, size, deck('DEV'), left ? on.left : on.right, y, { fill: '#ffb938', right: !left }); room.take('dev', x0, y, x0 + wide, y + pitch);
    }
    if (bare) return 0; // whoever films the game wants what the camera writes and nothing else

    // ---- the foot: speed and sign, the name on them, speech on that
    const { edges } = this.hud, end = Math.min(on.right, edges.right), from = Math.max(on.left, edges.left), car = this.boardLook === 'race';
    let line: number | null = null, stop = end; // where the speed stands
    // A sports network keeps the foot of the picture free for closed captions once somebody has spoken: sign and speed stand above them.
    const base = says ? foot - cueHeight(2, this.spread.large) - AIR - 2 : on.low - 36, bug = net && !held && !title && !(board?.replay && !this.look.letters) ? room.rise(end - 190, end, 27, base, on.at(200)) : null; // without letters it says LIVE, which a replay is not
    if (bug !== null) { paintBug(c, this.look.letters, bug - 6, end - 2); room.take('bug', end - 190, bug - 27, end, bug); }
    if (board && board.speed !== undefined && !board.replay && (car || !title)) { // in the right corner, else in the left one, else above what has both
      const wide = speedWide(c, board, this.boardLook), high = car ? 60 : 46, at = car ? on.low - 38 : base, free = (x1: number): boolean => room.free({ x0: x1 - wide, x1, y0: at - high, y1: at });
      if (!car || free(end)) line = room.rise(end - wide, end, high, at, on.at(180)); else if (free(from + wide)) { stop = from + wide; line = at; } else line = room.rise(end - wide, end, high, at, on.at(180));
      if (line === null) lost += 1; else { room.take('speed', stop - wide, line - high, stop, line); line -= car ? 8 : 4; }
    }
    // Where people speak at all, their place is kept free, or everything else would hop about between two sentences. In a film it is below the names, whether anybody speaks or not.
    const { large } = speaks ? this.said : this.spread, tall = film ? printHeight(large) : cueHeight(2, large), reach = ({ spread: s }: Berth, y: number): Rect => { const { from, to } = film ? printReach(c, rows, s, large) : cueReach(rows, (s.from + s.to) / 2, large); return { x0: from, x1: to, y0: y - (film ? (tall * rows.length) / 2 : cueHeight(rows.length, large)), y1: y }; };
    /**
     * Words that are up stay where they are until others come, whatever goes meanwhile. New ones are written above the hint that is being read at the foot, unless that takes them up to the middle of the picture or
     * to somebody's face: then the hint has to go.
     */
    const spoken = (): Berth => {
      const next = this.berth(room, hard, this.widest()); this.spread = next.spread; if (!speaks || cockpit) return next; const { reading: hint } = this.hud, { stood } = this, air = film ? AIR : AIR + 2, read = hint && { ...hint, x0: hint.x0 + 3, x1: hint.x1 - 3, y0: hint.y0 + 3, y1: hint.y1 - 3 }, under = (b: Berth, y: number): boolean => !!read && meets(reach(b, y), read, air); // 3 smaller, for a hint may stand nearer to them than they come to anything
      if (stood.version === this.cues.version && room.stays(reach(stood, stood.line), air, this.t - stood.since > READ ? Infinity : undefined) && !under(stood, stood.line)) return stood;
      const free = this.berth(room, hard, this.said), { line } = free; if (rows.some((r) => width(r) > free.spread.columns)) this.tight = free.spread.columns; if (line === null || !read || !under(free, line)) return free;
      room.taken.push(read); const up = room.rise(free.spread.from, free.spread.to, tall, line, on.at(240), { hard, air }); room.taken.pop(); return up === null || (this.hud.inside ? this.bodies().map(faceOf) : headsOf(this.bodies())).some((p) => meets(p, reach(free, up))) ? free : { ...free, line: up };
    };
    let at: Berth = film ? spoken() : { spread: this.spread, line: null }; const box = (y: number): [number, number, number, number] => [at.spread.from, y - tall, at.spread.to, y];
    if (film && at.line !== null) room.take(speaks ? 'speech' : 'place', ...box(at.line), !speaks);
    if (title) {
      const text = { title: title.title, sub: back.line ? '' : title.sub, station: title.style === 'network' ? this.look.letters : this.look.station };
      if (!title.at || !room.free(title.at, 0) || title.at.sub !== !!text.sub) title.at = placeCaption(title.style, text, room, foot, on.at(130), hard, this.hud.edges, on);
      if (title.at) { paintCaption(c, title.at, title.phase); room.take('name', title.at.x0, title.at.y0, title.at.x1, title.at.y1); if (title.sub && !title.at.sub) lost += LOST.line; } else lost += LOST.name;
    }
    if (!film) at = spoken(); const { spread, line: speech } = at;
    if (speaks) {
      if (speech === null) lost += LOST.speech;
      else {
        const { pulled } = this, r: Rect = this.tight ? { x0: spread.from, x1: spread.to, y0: speech - tall, y1: speech } : reach(at, speech), y0 = cockpit ? speech - tall : r.y0; this.spoke = { spread, line: speech }; if (!film) { if (room.inWay(r, 0, hard)) lost += LOST.over; room.take('speech', r.x0, r.y0, r.x1, r.y1); }
        if (film) paintSubtitles(c, rows, this.cues.aside, cockpit ? speech - tall - PRINT.top : speech - 4, { from: spread.from + pulled, to: spread.to + pulled }, cockpit, large); else paintCues(c, rows, speech, (spread.from + spread.to) / 2 + pulled, large);
        if (!held) this.hud.said = { at: { ...r, y0, y1: y0 + r.y1 - r.y0 }, ...this.grip }; // where a finger takes hold of it
      }
    }

    // ---- the top: laps, places, running order, readings, one under the other in two columns
    const to = Math.min(on.right, edges.above), start = Math.max(on.left, edges.before), side = (right: boolean): { x0: number; x1: number } => (right ? { x0: to - 200, x1: to } : { x0: start, x1: start + 200 });
    if (board) {
      const left = Math.max(under.left, room.sink(side(false).x0, side(false).x1, 38, head, on.at(260), { hard }) ?? head), right = Math.max(under.right, room.sink(side(true).x0, side(true).x1, 38, head, on.at(260), { hard }) ?? head), wide = start + 290;
      const floor = back.rows ? 0 : room.taken.reduce((y, r) => (r.y0 > (car ? left : right) + 30 && (car ? r.x0 < wide : r.x1 > to - 270) ? Math.min(y, r.y0) : y), says && speech !== null ? speech - tall : foot) - AIR;
      // Both columns side by side need so much; a narrower picture gets them smaller, all but the speed.
      const k = Math.min(1, (to - start) / BOARD), { dark } = this; c.save(); c.scale(k, k); const done = paintBoard(c, board, this.boardLook, { from: start / k, to: to / k, left: left / k, right: right / k, foot: k < 1 ? null : line, end: stop, dark, floor: floor / k }); c.restore();
      if (k < 1 && line !== null) paintBoard(c, { speed: board.speed, unit: board.unit }, this.boardLook, { from: start, to, left, right, foot: line, end: stop, dark, floor });
      const used = { from: done.from * k, to: done.to * k, left: done.left * k, right: done.right * k }, a: Rect = { what: 'left', x0: start, y0: left, x1: used.from - 2, y1: used.left - 6 }, b: Rect = { what: 'right', x0: used.to + 2, y0: right, x1: to, y1: used.right - 6 };
      // Something of the game's own in the way further down: the column begins below it.
      const low = (r: Rect): number => { const o = r.y1 > r.y0 ? room.inWay(r, 0, hard, 'thumb') : null; return o && o.y1 + AIR < on.at(220) && o.y1 + AIR > r.y0 ? o.y1 + AIR : 0; }, down = { left: low(a), right: low(b) };
      if (down.left || down.right) { c.clearRect(0, 0, W, H); return this.paint(c, spec, back, { left: Math.max(under.left, down.left), right: Math.max(under.right, down.right) }); }
      if (back.rows && board.rows?.length) lost += LOST.rows;
      for (const r of [a, b]) if (r.y1 > r.y0 && r.x1 > r.x0) { if (room.inWay(r, 0, hard, 'thumb')) lost += LOST.over; room.taken.push(r); }
    }
    let right: boolean | null = net ? false : null; const raced = !net && this.look.style === 'race', column = raced ? Math.max(0, ...gauges.filter((x) => !ofCamera(x)).map((x) => raceLabel(c, x))) : 0;
    // On a phone the cards lie on all this: one that is being read is not pushed about by a reading that comes or steps down. That goes round it, and the banner too, if there is another place for them.
    const card = this.hud.inside ? null : this.hud.reading, round = <T>(find: () => T | null): T | null => { if (!card) return find(); room.taken.push(card); const at = find(); room.taken.splice(room.taken.indexOf(card), 1); return at ?? find(); };
    const mine: Rect[] = [], beside = <T>(find: () => T): T => { room.taken.push(...mine); const at = find(); room.taken.length -= mine.length; return at; }; // that air is kept from the other readings, and not from the counter of the camera: on a phone there is none to give away
    if (!(net && board?.replay)) for (const x of gauges) {
      const race = raced && !ofCamera(x), wide = net ? paintReading(c, null, x, x, 0, 0, false) : race ? paintRaceGauge(c, null, x, x, 0, 0, false, false, column) : paintGauge(null, x, x, 0, 0, false, fill, on.right - on.left), high = net ? READING_PITCH - 3 : race ? RACE_PITCH - 4 : GAUGE_PITCH - 6;
      const place = (r: boolean): number | null => (net && r ? null : beside(() => room.sink(r ? on.right - wide : on.left, r ? on.right : on.left + wide, high, head, on.at(330), { hard, air: 4 }))), l: number | null = place(false), q: number | null = place(true); // all on one side, as long as there is room; for something small they rather step down than over
      const amid = l === null && q === null && edges.left > on.left ? round(() => room.sink(edges.left, edges.left + wide, high, head, on.at(330), { hard, air: 4 })) : null; // on a phone held sideways, where the thumbs have both sides
      if (l === null && q === null && amid === null) { lost += LOST.gauge; continue; }
      const there: boolean = amid === null && ( (right ??= l === null || (q !== null && (x.side === 'right' || q < l - 50))) ? q !== null : l === null), y = (amid ?? round(() => place(there)))!, at = amid !== null ? edges.left : there ? on.right - wide : on.left;
      if (net) paintReading(c, c, x, x, at + 2, y, this.dark); else if (race) paintRaceGauge(c, c, x, x, there ? on.right : at, y, there, this.dark, column); else if (!(x.hot && this.dark)) paintGauge(c, x, x, there ? on.right : at, y, there, fill, on.right - on.left);
      room.take(net ? 'reading' : 'gauge', at, y, at + wide, y + high); mine.push({ what: 'gauge', x0: at - ASIDE, y0: y, x1: at + wide + ASIDE, y1: y + high });
    }

    // ---- the banner, in what is left between them
    const { shout } = this;
    if (shout && !held) {
      const look = net ? 'network' : this.look.style;
      if (!shout.at || !room.free(shout.at, 0)) { // one that only comes goes round everything the game draws at this moment
        const more = this.sheet.now.filter((r) => !this.sheet.steady.includes(r)), n = room.taken.length; room.taken.push(...more); shout.at = round(() => placeBanner(c, look, shout.text, room, head, hard, on)); room.taken.length = n;
      }
      if (shout.at) { if (room.inWay(shout.at, 0, hard)) lost += LOST.over; paintBanner(c, look, shout.color, shout.phase, shout.at); room.take('banner', shout.at.x0, shout.at.y0, shout.at.x1, shout.at.y1); } else lost += LOST.banner;
    }
    if (!film && says && speech !== null) room.take('place', ...box(speech), true); // for all that comes over the picture
    if (upright && this.level < H && this.level > 0) room.take('view', 0, this.level - CLEAR + AIR, W, this.level + LAG, true); // road and sky meet there: the cards keep out of it as well
    if (!this.hud.inside && this.hud.whole) this.ahead(room, film || !says ? null : [at.spread.from, foot - tall, at.spread.to, foot]);
    const sheet = this.reader.area(on); if (sheet) room.take('paper', sheet.x0, sheet.y0, sheet.x1, sheet.y1, true);
    this.hud.brief = held && speaks;
    return lost;
  }
  /**
   * On a phone a card stays where it is put. So it keeps out of what others need a moment later, as if they were there already: what stood at the edges before somebody read a sheet, and what the game had drawn before
   * a scene; the next reading; the usual line of speech; and the height at which faces are as soon as the camera looks at whoever is near, held upright all across the picture and sideways in its middle.
   */
  private ahead(room: Room, usual: [number, number, number, number] | null): void {
    const { on: { W, H }, g: { cam }, held, t } = this, named = (what: RegExp): Rect[] => room.taken.filter((r) => what.test(r.what ?? '')), own = named(/^own$/), keep = (what: string, x0: number, y0: number, x1: number, y1: number): void => { room.later.push({ what, x0, y0, x1, y1, soft: true }); };
    if (!held) this.edge = named(/^(?:state|gauge|reading|left|right|speed|bug)$/); if (own.length) this.drew = { own, t };
    for (const r of [...(held ? this.edge : []), ...(own.length || t - this.drew.t > SCENE ? [] : this.drew.own)]) keep('next', r.x0, r.y0, r.x1, r.y1);
    const rows = this.edge.filter((r) => /^(?:gauge|reading)$/.test(r.what!) && r.x0 < W / 2), last = rows.at(-1); if (last) keep('next', last.x0, last.y1 + 4, last.x0 + Math.max(...rows.map((r) => r.x1 - r.x0)), 2 * last.y1 + 4 - last.y0);
    if (usual) keep('place', ...usual);
    if (((this.peek('people')?.all ?? []) as readonly { position: Vector3 }[]).some((p) => p.position.distanceToSquared(cam.position) < 260)) { if (this.hud.shape === 'portrait') keep('eyes', 0, H / 2 - 110, W, H / 2); else keep('eyes', W * 0.36, 0, W * 0.64, H / 2 + 32); }
  }
  /** What stands at the edges of the picture while nobody reads a sheet; and what the game itself had drawn last, and when. */
  private edge: readonly Rect[] = [];
  private drew: { own: readonly Rect[]; t: number } = { own: [], t: -Infinity };
  /** Blue lights on the player's car, for the police recorder's L. */
  private get siren(): boolean | undefined { return this.peek('player')?.vehicle?.siren; }
  /** A part of the engine only if the game uses it already. */
  private peek(name: string): any { return (this.g as any).made?.get?.(name); }
  /** Can a viewer tell who speaks? Only when that person is in the picture, close enough to see the lips; a film trusts its viewers and names only who is not there. */
  private unclear(who: string | undefined, person?: any): boolean {
    if (!who) return false;
    const p = person ?? (this.peek('people')?.all as readonly any[] | undefined)?.find?.((x) => x.name === who);
    if (!p) return true;
    const head = p.position.clone(); head.y += 1.6;
    const seen = this.g.cam.onScreen(head);
    return !seen || (!this.film && seen.size * 0.24 < 0.05);
  }
}
