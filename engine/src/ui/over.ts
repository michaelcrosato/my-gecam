import { AIR, headsOf, keyOf, meets, type Rect, type Room } from './room.ts';
import type { Space } from './space.ts';

/** Lines of a picture 480 high: prompts stand on this one or higher, messages hang from this one or lower, and so does the hint for the mouse. */
const OFFERS = 288, MESSAGES = 100, HINT = 116;
/** How strict to be with a place: first clear of everything; then on the one kept free for speech, while nobody speaks; then on whatever is only kept free; at last on what the game itself has drawn. */
interface Way { but?: 'place' | 'kept'; hard?: boolean }
const WAYS: readonly Way[] = [{}, { but: 'place' }, { but: 'kept' }, { hard: true }];
/** For so many seconds nothing but a place that is really free will do; then one that is only kept free; and after so many what is said to him now takes any at all, a goal by itself a little later. */
const FREE = 1, SAID = 2, GOAL = 3;
/** So far from a head a card would like to be: whoever is filmed leans over and walks on. And how much farther it goes for that. */
const LEAN = 40, ASIDE = 90;

/** Which of goal and messages are shown: all, all but the goal, only the newest message, or none until there is a place. */
type Shown = '' | 'goal' | 'most' | 'all';
const SHOWN = ['', 'goal', 'most'] as const;
/** What it costs that something waits. */
const WAITING: Record<Shown, number> = { '': 0, goal: 1, most: 2, all: 5 };
/** Where messages may stand: from which edge, how wide, between which lines. All in units of the picture, also beside and below it. */
interface Lane { x: number; right?: boolean; wide: number; head: number; floor: number }
interface Size { w: number; h: number }
/** The screen as it is: the picture on it and its measure, how it is held, whether the picture fills it, and what the thumbs take of it. */
export interface Screen { on: Space; whole: boolean; box: { x: number; y: number; w: number; h: number }; shape: 'wide' | 'portrait' | 'landscape'; w: number; h: number; /** Width of a notch on the side of the stick: the left one, or in the mirror the right one. */ notch: number; /** The buttons are under the left thumb and the stick is on the right. */ mirrored?: boolean; thumbs: readonly Rect[]; /** Where a button may pop up, whether one is up or not: above what is written at the foot, and without that; and where the thumbs get more of them before long. */ pops?: readonly Rect[]; edges: { left: number; right: number } }
/** A card as it lies there: whose words, its upper left corner and its size, in units of the picture. `moved`: it has had to give way once already. `away`: a cut has put a face under it, there it cannot stay. `over`: there was nothing else for it than on what the game has drawn, or under a thumb. */
interface Card { el: HTMLElement; text: string; x: number; y: number; w: number; h: number; moved?: boolean; away?: boolean; over?: boolean }
/** Goal and messages in one column: from which edge and how wide, where, and how large altogether. `turned`: the goal stands below the messages. `spaces`: air above a card where another one has gone. */
interface Column { lane: Lane; x: number; y: number; s: Size; turned?: boolean; spaces?: ReadonlyMap<HTMLElement, number>; /** What is new in it lies on something soft. */ over?: boolean }
interface Stands extends Column { shown: Shown; cards: readonly Card[] }
type Put = (shown: Shown, column: Column) => void;
const rectOf = (c: { x: number; y: number; w: number; h: number }): Rect => ({ x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h });
/** The same card with the same words, among these. */
const among = (cards: readonly Card[], c: Card): Card | undefined => cards.find((o) => o.el === c.el && o.text === c.text);
/** Places for everything, and what is lost by it in the coin of the tape: a prompt without a place is dear, a message can wait for one. */
interface Found { lost: number; at: Rect[]; offer: { x: number; y: number; w: number } | null; column: Column | null; shown: Shown; hint: { x: number; y: number } | null }

/**
 * Where things stand over the picture: the prompt, goal and messages in one column, the hint for the mouse. They go round what is written
 * in the picture and round each other. How large they are is asked of the page once; to try out a place is only arithmetic.
 *
 * Nobody reads what hops about. A card that is up stays where it is when another one comes or goes, when people walk, and when what had pushed it aside is gone. It gives way once, to what has no other place, or to a
 * cut that puts a face under it: then it goes to the nearest place there is, and on nobody's face as long as there is any other.
 */
export class Over {
  private stage: HTMLElement;
  private column: HTMLElement;
  private offers: HTMLElement;
  private pointer: HTMLElement;
  /** Fits every box in the column to its words again, for this width in pixels. */
  private fit: (width: number) => void;
  private screen: Screen | null = null;
  private messages = 0;
  private sizes = new Map<string, Size>();
  private lies = new Map<string, Card[]>();
  private key = '';
  private found: Found | null = null;
  /** How the column is set in the page right now, and how high it was when it got its place. */
  private now: { shown: Shown; wide: number; turned: boolean; spaces: ReadonlyMap<HTMLElement, number> | undefined } | null = null;
  private tall = 0;
  private waited = 0;
  private last = '';
  /** Where people are filmed at this moment. */
  private him: readonly Rect[] = [];
  private take = 0;
  /** Where the column stands. And where it stood when something came or went, or while it waits: whoever is still there keeps his place. */
  private stands: Stands | null = null;
  private was: Stands | null = null;
  constructor(o: { stage: HTMLElement; column: HTMLElement; offers: HTMLElement; pointer: HTMLElement; fit(width: number): void }) { this.stage = o.stage; this.column = o.column; this.offers = o.offers; this.pointer = o.pointer; this.fit = o.fit; }

  /** Something has come, gone or changed its words: everything is measured anew. */
  fresh(screen: Screen, messages: number): void {
    const { screen: old } = this, same = !!old && old.shape === screen.shape && old.whole === screen.whole && !!old.mirrored === !!screen.mirrored && (['W', 'H'] as const).every((k) => old.on[k] === screen.on[k]) && (['x', 'y', 'w', 'h'] as const).every((k) => old.box[k] === screen.box[k]);
    const last = [...this.column.querySelectorAll('.goal, .notice')].at(-1)?.textContent ?? ''; if (last !== this.last) { this.last = last; this.waited = 0; } // what has just been said has waited for nothing yet
    this.was = same ? this.stands ?? this.was : null; this.screen = screen; this.messages = messages; this.sizes.clear(); this.lies.clear(); this.key = ''; this.now = this.stands = null;
  }
  /** The cards that are being read, for whoever else looks for a place. */
  get standing(): Rect | null {
    const all = (this.stands ?? this.was)?.cards.filter((c) => c.el.offsetWidth > 0 && c.el.textContent === c.text) ?? []; if (!all.length || this.waits === 'all') return null;
    return { what: 'card', x0: Math.min(...all.map((c) => c.x)), y0: Math.min(...all.map((c) => c.y)), x1: Math.max(...all.map((c) => c.x + c.w)), y1: Math.max(...all.map((c) => c.y + c.h)), soft: true };
  }
  /** Has the column grown since it got its place? A font that comes late does that. */
  get grown(): boolean { return this.tall > 0 && this.column.offsetHeight !== this.tall; }
  /** What waits for a place does not grow old meanwhile: whether goal, or all messages but the newest, stand still. */
  get waits(): Shown { return this.found?.shown ?? ''; }
  /** Time goes by. True when patience has just run out and another place will do. */
  step(dt: number, empty: boolean): boolean {
    if (this.waits !== 'all' || empty) { this.waited = 0; return false; }
    const { waited } = this; this.waited += dt; return [FREE, SAID, GOAL].some((t) => waited <= t && this.waited > t);
  }

  /** What it would cost to have the tape written like this. */
  try(room: Room, him: readonly Rect[] = []): number { if (!this.screen) return 0; this.him = him; return this.find(room).lost; }
  /** Puts everything in its place and says what is lost. A clock that only goes on moves nothing. */
  put(room: Room, him: readonly Rect[] = [], take = 0): number {
    if (!this.screen) return 0; this.him = him; const { stands: b } = this;
    if (take !== this.take) { this.take = take; const heads = headsOf(him), under = (c: Card): boolean => !c.moved && heads.some((h) => meets(rectOf(c), h)); if (b?.cards.some(under)) { this.was = { ...b, cards: b.cards.map((c) => (under(c) ? { ...c, away: true } : c)) }; this.stands = null; } this.key = ''; } // another place is shown, and somebody's face is under it
    const key = keyOf(room.taken) || 'nothing';
    if (key !== this.key || !this.found) { this.key = key; const { stands } = this; this.apply((this.found = this.find(room))); const { column, shown } = this.found; if (column) { const old = (stands ?? this.was)?.cards ?? []; this.stands = { ...column, shown, cards: this.cards(column).map((c) => { const o = among(old, c), goes = !!o && (Math.abs(o.x - c.x) > 1 || Math.abs(o.y - c.y) > 1); return { ...c, moved: !!o?.moved || goes, over: o && !goes ? o.over : column.over }; }) }; this.was = null; } else { this.was = stands ?? this.was; this.stands = null; } }
    room.taken.push(...this.found.at); return this.found.lost;
  }

  private get unit(): { x: number; y: number } { const { box, on } = this.screen!; return { x: on.W / box.w, y: on.H / box.h }; }
  private size(name: string, ask: () => Size): Size { let s = this.sizes.get(name); if (!s) this.sizes.set(name, (s = ask())); return s; }
  private find(room: Room): Found {
    const { unit } = this, { on } = this.screen!, { W } = on, prompts = on.at(OFFERS), f: Found = { lost: 0, at: [], offer: null, column: null, shown: '', hint: null }, n = room.taken.length, take = (what: string, x: number, y: number, s: Size): void => { const r = { what, x0: x, y0: y, x1: x + s.w, y1: y + s.h }; f.at.push(r); room.taken.push(r); };
    if (this.offers.childElementCount) {
      // In the middle, a little below the centre of the picture. Where a board or a name has that place: beside it on the same height, or else wherever is nearest.
      const s = this.size('offer', () => ({ w: Math.max(...[...this.offers.children].map((e) => (e as HTMLElement).offsetWidth)) * unit.x, h: this.offers.offsetHeight * unit.y })), { w, h } = s; let far = Infinity;
      for (const [way, dear] of [[WAYS[0], 0], [WAYS[1], 40], [WAYS[3], 1e3]] as const) if (far > dear) for (const [x, off] of [[W / 2 - w / 2, dear], [on.right - 4 - w, dear + 34], [on.left + 4, dear + 38]]) { // it rather stays than keeps a place free for somebody who does not speak
        const low = room.sink(x, x + w, h, prompts - h, on.low - 24, { air: 8, ...way }), up = room.rise(x, x + w, h, prompts, on.high + 60, { air: 10, ...way });
        for (const y of [up, low === null ? null : low + h]) if (y !== null && Math.abs(y - prompts) + off < far) { f.offer = { x, y, w }; far = Math.abs(y - prompts) + off; }
      }
      const at = (f.offer ??= { x: W / 2 - w / 2, y: prompts, w }); f.lost += far === Infinity ? 40 : room.inWay({ x0: at.x, x1: at.x + w, y0: at.y - h, y1: at.y }, 0, false, 'place') ? 45 : 0; // no place at all, or only on what the game has drawn
      take('offer', at.x, at.y - h, s);
    }
    const view = room.taken.find((r) => r.what === 'view'); if (view && room.taken.some((r) => r.what === 'speech')) room.taken.push({ ...view, soft: false }); // what finds no place beside the words of whoever speaks waits until they are said: it does not come down on what one is driving towards
    room.taken.push(...room.later, ...(this.screen!.pops ?? []).map((r) => ({ ...r, what: 'pop', soft: true }))); // what comes up a moment later would drive it away
    this.lay(room, f, take);
    if (!this.pointer.hidden) {
      const s = this.size('hint', () => ({ w: this.pointer.offsetWidth * unit.x, h: this.pointer.offsetHeight * unit.y }));
      for (const way of WAYS.slice(0, 2)) if (!f.hint) for (const x of [W / 2 - s.w / 2, on.right + 16 - s.w, on.left - 16]) { const y = room.sink(x, x + s.w, s.h, on.high + HINT, on.low - 24, way); if (y !== null && (!f.hint || y < f.hint.y)) f.hint = { x, y }; }
      if (f.hint) take('hint', f.hint.x, f.hint.y, s); else f.lost += 1;
    }
    room.taken.length = n; return f;
  }
  /**
   * Goal and messages. Where they do not fit all together the goal waits, then all but the newest message; and where even that has no place it comes as soon as there is one. They go round whoever is filmed; where he
   * fills the picture they lie low across him, as a caption does on television, and on his face only when there is no other way.
   */
  private lay(room: Room, f: Found, take: (what: string, x: number, y: number, s: Size) => void): void {
    const { stands: b } = this, from = b ?? this.was, put: Put = (shown, c) => { f.shown = shown; f.column = c; f.lost += WAITING[shown]; take('message', c.x, c.y, c.s); }, heads = this.waits === 'all' ? headsOf(this.him) : []; // whoever comes back has nobody's eyes on it yet, so it does not come back onto a face
    const stay = (c: Card): boolean => !c.away && (c.over ? !room.inWay(rectOf(c), 0, true) : room.stays(rectOf(c), 0, c.moved ? Infinity : undefined)) && !heads.some((h) => meets(rectOf(c), h)); // over a drawing it is read all the same, and it has given way once
    if (b?.cards.every(stay)) { const { shown, cards: _, over: __, ...column } = b; return put(shown, column); }
    if (from) {
      const all = this.laid('', from.lane.wide), left = from.cards.some((o) => among(all, o));
      if (left && from.cards.every(stay)) { // what is up has its place: what has come stands beside it, or if there is none for both, by itself
        for (const way of this.ways) if (this.keep(room, from, put, stay, way) || this.first(room, put, way, this.alone)) return;
      } else if (left) {
        for (const way of this.ways) if (this.keep(room, from, put, stay, way)) return;
        if (from.cards.some((c) => c.moved) && !this.late) { f.shown = 'all'; f.lost += this.messages ? 5 : 2; return; } if (this.screen!.whole && this.near(room, from, put, null, null)) return; // it has given way once already: now it waits until its place is free again, or for as long as anything waits
      }
    }
    if (this.first(room, put, null, null)) return;
    f.shown = 'all'; f.lost += this.messages ? 5 : 2;
  }
  /** Has it waited long enough to be read on a face, or on what the game has drawn? A goal by itself has more time, as long as there is somebody it could cover. */
  private get late(): boolean { return this.waited > (this.messages || !this.him.length ? SAID : GOAL); }
  /** As strict as patience allows. */
  private get ways(): readonly Way[] { return this.late ? WAYS : WAYS.slice(0, this.waited > FREE && (this.messages || !this.him.length) ? 3 : 2); }
  /** A place for what has none yet: where such things belong, and else anywhere. `just`: only as strict as that, or null for all ways one after the other. `only`: just this much of it. */
  private first(room: Room, put: Put, just: Way | null, only: Shown | null): boolean {
    const lanes = this.lanes(), { him } = this, faces = headsOf(him), n = room.taken.length, usual: readonly (Way & { round?: readonly Rect[]; low?: boolean })[] = this.ways;
    const clear = him.length ? this.ways.filter((w) => !w.hard).flatMap((w) => [{ round: him, ...w }, { round: faces, low: true, ...w }]) : [];
    for (const plan of (him.length ? [...clear, null, ...(this.late ? usual : [])] : [...usual, null]) as ((typeof usual)[number] | null)[]) {
      if (!plan) { if (this.screen!.whole && this.near(room, { lane: lanes[0]!, x: lanes[0]!.x, y: lanes[0]!.head }, put, only, just)) return true; continue; } // anywhere else, before it lies on his face
      const { round, low, ...way } = plan; if (just && (way.but !== just.but || way.hard !== just.hard)) continue;
      for (const shown of SHOWN) {
        if (this.skips(shown) || (only !== null && shown !== only) || (him.length && !round && shown !== this.alone)) continue; // and there only what is said to him now
        let had: Column | null = null, silent = false; if (round) room.taken.push(...round);
        for (const lane of lanes) {
          const s = this.measured(shown, lane.wide); if ((silent = !s.w || !s.h)) break; // nobody has anything to say
          const x = lane.right ? lane.x - s.w : lane.x, foot = low ? room.rise(x, x + s.w, s.h, lane.floor, lane.head, way) : null, y = low ? foot && foot - s.h : room.sink(x, x + s.w, s.h, lane.head, lane.floor, way);
          // The first lane is the usual one; another only when it is much nearer to where messages belong.
          if (y !== null && (!had || (!low && lane.head === had.lane.head && lane.wide === had.lane.wide && had.y > lane.head + 105 && y < had.y - 20))) had = { lane, x, y, s, over: way.hard };
        }
        room.taken.length = n; if (silent) return true;
        if (had) { put(shown, had); return true; }
      }
    }
    return false;
  }
  /** The least that can be shown: what was said last. */
  private get alone(): Shown { return this.messages > 1 ? 'most' : this.messages ? 'goal' : ''; }
  private skips(shown: Shown): boolean { return this.messages < ({ goal: 1, most: 2 } as Record<string, number>)[shown]!; }
  /** What is being read stays where it is when something else comes or goes: whoever is left keeps his place, and what is new goes below, or above. Of two that are up only the one that cannot stay goes to the other end. */
  private keep(room: Room, was: Stands, put: Put, stay: (c: Card) => boolean, { but, hard }: Way): boolean {
    const { on, whole } = this.screen!, { lane } = was, heads = headsOf(this.him), top = whole ? on.high + 56 : lane.head;
    const free = (r: Rect): boolean => (!whole || (r.x0 >= on.left && r.x1 <= on.right + 3)) && r.y0 >= top && r.y1 <= lane.floor && !room.inWay(r, AIR - 1, hard, but) && !heads.some((h) => meets(h, r));
    for (const shown of SHOWN) for (const turned of [!!was.turned, !was.turned]) {
      if (this.skips(shown)) continue; const all = this.laid(shown, lane.wide, turned), had = all.map((c) => among(was.cards, c)), first = had.findIndex(Boolean); if (first < 0) break;
      const y = had.map((o) => o?.y ?? 0), step = (i: number): number => all[i]!.y - all[i - 1]!.y; for (let i = first; i > 0; i--) y[i - 1] = y[i]! - step(i); for (let i = first + 1; i < y.length; i++) y[i] = Math.max(y[i]!, y[i - 1]! + step(i));
      const cards = all.map((c, i) => ({ ...c, x: lane.right ? lane.x - c.w : was.x, y: y[i]! })); if (!cards.every((c, i) => { const o = had[i]; return o && Math.abs(o.y - c.y) < 1 ? stay(o) : !(o && (o.moved || stay(o))) && free(rectOf(c)); })) continue;
      const w = Math.max(...cards.map((c) => c.w)), end = cards.at(-1)!, spaces = new Map(cards.flatMap((c, i) => (i && y[i]! - y[i - 1]! - step(i) > 0.5 ? [[c.el, y[i]! - y[i - 1]! - step(i)] as const] : [])));
      put(shown, { lane, x: lane.right ? lane.x - w : was.x, y: y[0]!, s: { w, h: end.y + end.h - y[0]! }, turned, spaces, over: hard }); return true;
    }
    return false;
  }
  /** The nearest place to that one, on nobody's head, in the same rows if there is one for those. Wherever there is a free place, there is one that touches something: a margin, or one of the things and people that are there already. */
  private near(room: Room, from: Pick<Column, 'lane' | 'x' | 'y'>, put: Put, only: Shown | null, just: Way | null): boolean {
    const { on } = this.screen!, [{ head, floor }] = this.lanes() as [Lane], heads = headsOf(this.him), wides = [...new Set([from.lane.wide, ...this.lanes().map((l) => l.wide)])];
    for (const { but, hard } of just ? [just] : this.ways) for (const shown of SHOWN) {
      if (this.skips(shown) || (only !== null && shown !== only)) continue; let best: Column | null = null, least = Infinity; const things = [...room.taken.filter((r) => !(hard && r.soft) && r.what !== but), ...heads], edges = (first: number[], more: number[], from: number, to: number): number[] => [...new Set([...first, ...more.map(Math.round)])].filter((v) => v >= from && v <= to); // each only once: a drawing is many blocks in a few rows
      for (const wide of wides) {
        const s = this.measured(shown, wide), { w, h } = s, far = wide === from.lane.wide ? 0 : 60; if (!w || !h) return true; // nobody has anything to say
        const xs = edges([from.x, on.left + 5, on.right + 2 - w], [...things.flatMap((r) => [r.x1 + AIR, r.x0 - AIR - w]), ...heads.flatMap((r) => [r.x1 + LEAN, r.x0 - LEAN - w])], on.left, on.right + 3 - w), ys = edges([from.y, head, floor - h], [...things.flatMap((r) => [r.y1 + AIR, r.y0 - AIR - h]), ...heads.flatMap((r) => [r.y1 + LEAN, r.y0 - LEAN - h])], head, floor - h);
        for (const x of xs) for (const y of ys) {
          const way = Math.abs(x - from.x) + Math.abs(y - from.y) + far, r = { x0: x, y0: y, x1: x + w, y1: y + h }; if (way >= least || room.inWay(r, AIR - 1, hard, but) || heads.some((q) => meets(q, r))) continue;
          const cost = way + (heads.some((q) => meets(q, r, LEAN)) ? ASIDE : 0); if (cost < least) { least = cost; best = { lane: { x, wide, head, floor }, x, y, s, over: hard }; }
        }
      }
      if (best) { put(shown, best); return true; }
    }
    return false;
  }
  private measured(shown: Shown, wide: number): Size {
    return this.size(`${shown} ${wide}`, () => { this.set(shown, wide); const { unit } = this; return { w: Math.max(0, ...[...this.column.querySelectorAll<HTMLElement>('.goal, .notice')].map((e) => e.offsetWidth)) * unit.x, h: this.column.offsetHeight * unit.y }; });
  }
  /** The cards of the column as they lie in it when it is set like this, from the top. The page is asked once. */
  private laid(shown: Shown, wide: number, turned = false, spaces?: Column['spaces']): Card[] {
    const key = `${shown} ${wide} ${turned}`, had = spaces?.size ? undefined : this.lies.get(key); if (had) return had; this.set(shown, wide, turned, spaces); const { unit } = this;
    const all = [...this.column.querySelectorAll<HTMLElement>('.goal, .notice')].filter((e) => e.offsetHeight > 0).map((el) => ({ el, text: el.textContent!, x: 0, y: el.offsetTop * unit.y, w: el.offsetWidth * unit.x, h: el.offsetHeight * unit.y })).sort((a, b) => a.y - b.y); if (!spaces?.size) this.lies.set(key, all); return all;
  }
  private cards({ lane, x, y, turned, spaces }: Column): Card[] { return this.laid(this.found!.shown, lane.wide, turned, spaces).map((c) => ({ ...c, x: lane.right ? lane.x - c.w : x, y: y + c.y })); }
  /** Cards that have air above them right now. */
  private airy: HTMLElement[] = [];
  private set(shown: Shown, wide: number, turned = false, spaces?: Column['spaces']): void {
    const { now, column, unit } = this; if (now?.shown !== shown) column.dataset['tight'] = shown; if (now?.wide !== wide) { const px = wide / unit.x; column.style.width = `${px.toFixed(1)}px`; this.fit(px); } if (now?.turned !== turned) column.dataset['turned'] = turned ? 'yes' : '';
    if (!now || now.spaces !== spaces) { for (const el of this.airy) el.style.marginTop = ''; this.airy = [...(spaces ?? [])].map(([el, air]) => { el.style.marginTop = `${(air / unit.y).toFixed(1)}px`; return el; }); }
    this.now = { shown, wide, turned, spaces };
  }

  private apply(f: Found): void {
    const { unit } = this, { W, H } = this.screen!.on, part = (v: number, of: number): string => `${((v / of) * 100).toFixed(2)}%`; this.tall = 0;
    if (f.offer) { const mid = f.offer.x + f.offer.w / 2 - W / 2; Object.assign(this.offers.style, { bottom: part(H - f.offer.y, H), left: part(mid, W), right: part(-mid, W) }); }
    if (f.column) {
      const { lane, y, turned, spaces } = f.column; this.set(f.shown, lane.wide, turned, spaces); this.stage.dataset['side'] = lane.right ? 'right' : 'left';
      Object.assign(this.column.style, { left: lane.right ? 'auto' : `${(lane.x / unit.x).toFixed(1)}px`, right: lane.right ? `${((W - lane.x) / unit.x).toFixed(1)}px` : 'auto', top: `${(y / unit.y).toFixed(1)}px` }); this.tall = this.column.offsetHeight;
    } else if (f.shown === 'all') { this.column.dataset['tight'] = 'all'; this.now = null; }
    if (!this.pointer.hidden) { this.pointer.style.visibility = f.hint ? '' : 'hidden'; if (f.hint) Object.assign(this.pointer.style, { left: part(f.hint.x, W), top: part(f.hint.y, H) }); }
  }
  /** The places for messages, best first: over the picture on the left, else on the right, else narrower; where a 4:3 picture leaves some of a phone free, in the space below or beside it. */
  private lanes(): Lane[] {
    const { on, whole, box, shape, w, h, notch, thumbs, edges, mirrored } = this.screen!, { W, H } = on, { x: kx, y: ky } = this.unit, head = on.high + MESSAGES, floor = on.low - 20, over: Lane[] = [275, 215].map((v) => Math.min(v, on.right - on.left - 6)).flatMap((wide) => [{ x: on.left + 5, wide, head, floor }, { x: on.right + 2, right: true, wide, head, floor }]);
    // Held sideways the thumbs hold the lower half of both sides: there is more room above them, in fewer and longer rows, or between them.
    if (whole && shape === 'landscape') return [...over.slice(0, 2), { x: on.left + 5, wide: 400, head, floor }, ...(edges.right - edges.left > 230 ? [{ x: edges.left, wide: Math.min(330, edges.right - edges.left), head, floor }] : []), ...over.slice(2)];
    if (shape === 'wide' || whole) return over;
    if (shape === 'portrait') { // under the picture: beside the small buttons, else below them; over the picture only where there is no room
      const top = H + 8 * ky, row = thumbs.filter((r) => r.y0 < H + 20 * ky), end = (w - 12) * kx, from = mirrored ? 12 * kx : Math.max(12 * kx, ...row.map((r) => r.x1 + 8 * kx)), to = mirrored ? Math.min(end, ...row.map((r) => r.x0 - 8 * kx)) : end;
      return [...(to - from > w * kx * 0.55 ? [{ x: from, wide: to - from, head: top, floor: h * ky }] : []), { x: 12 * kx, wide: end - 12 * kx, head: top, floor: h * ky }, { x: 18, wide: W - 36, head: MESSAGES, floor: H - 12 }];
    }
    const bar = box.x - notch; // held sideways: in the bar beside the picture, if it is wide enough for words
    return [...(bar >= 130 ? [{ ...(mirrored ? { x: (w - notch - 10 - box.x) * kx, right: true } : { x: (notch + 10 - box.x) * kx }), wide: (bar - 20) * kx, head: 12 * ky, floor: h * ky }] : []), ...over.map((l) => ({ ...l, x: l.right ? Math.min(W - 24, edges.right) : Math.max(28, edges.left), wide: l.wide + 15 }))];
  }
}
