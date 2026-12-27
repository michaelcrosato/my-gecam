import { faceOf, keyOf, meets, type Rect, type Room } from './room.ts';
import type { Space } from './space.ts';

/** Lines of a picture 480 high: prompts stand on this one or higher, messages hang from this one or lower, and so does the hint for the mouse. */
const OFFERS = 288, MESSAGES = 100, HINT = 116;
/** How strict to be with a place: first clear of everything; then on the one kept free for speech, while nobody speaks; at last on what the game itself has drawn. */
const WAYS = [{}, { but: 'place' }, { hard: true }] as const;
/** Seconds a message waits for a place that is really free. */
const PATIENCE = 3;

/** Which of goal and messages are shown: all, all but the goal, only the newest message, or none until there is a place. */
type Shown = '' | 'goal' | 'most' | 'all';
/** What it costs that something waits. */
const WAITING: Record<Shown, number> = { '': 0, goal: 1, most: 2, all: 5 };
/** Where messages may stand: from which edge, how wide, between which lines. All in units of the picture, also beside and below it. */
interface Lane { x: number; right?: boolean; wide: number; head: number; floor: number }
interface Size { w: number; h: number }
/** The screen as it is: the picture on it and its measure, how it is held, whether the picture fills it, and what the thumbs take of it. */
export interface Screen { on: Space; whole: boolean; box: { x: number; y: number; w: number; h: number }; shape: 'wide' | 'portrait' | 'landscape'; w: number; h: number; /** Width of a notch on the side of the stick: the left one, or in the mirror the right one. */ notch: number; /** The buttons are under the left thumb and the stick is on the right. */ mirrored?: boolean; thumbs: readonly Rect[]; edges: { left: number; right: number } }
/** Places for everything, and what is lost by it in the coin of the tape: a prompt without a place is dear, a message can wait for one. */
interface Found { lost: number; at: Rect[]; offer: { x: number; y: number; w: number } | null; column: { lane: Lane; x: number; y: number; s: Size } | null; shown: Shown; hint: { x: number; y: number } | null }

/**
 * Where things stand over the picture: the prompt, goal and messages in one column, the hint for the mouse. They go round what is written
 * in the picture and round each other. How large they are is asked of the page once; to try out a place is only arithmetic.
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
  private key = '';
  private found: Found | null = null;
  /** How the column is set in the page right now, and how high it was when it got its place. */
  private now: { shown: Shown; wide: number } | null = null;
  private tall = 0;
  private waited = 0;
  /** Where people were filmed when what is up now came: it goes round them then, and stays where it is when they walk on, until the next cut. Nobody reads what hops about. */
  private him: readonly Rect[] | null = null;
  private take = 0;
  /** Where the column stands. It stays there while nothing comes in its way, also when what had pushed it aside is gone, until its words are others or a cut shows another place. */
  private stands: { lane: Lane; x: number; y: number; s: Size; shown: Shown } | null = null;
  /** Goal and messages as they stand there; null while there are none, or none has a place. */
  get standing(): Rect | null { const { stands: b } = this; return b && { what: 'message', x0: b.x, y0: b.y, x1: b.x + b.s.w, y1: b.y + b.s.h }; }
  private look(him: readonly Rect[], take: number): void { if (take !== this.take) { this.take = take; this.him = this.stands = null; this.key = ''; } this.him ??= [...him]; }
  constructor(o: { stage: HTMLElement; column: HTMLElement; offers: HTMLElement; pointer: HTMLElement; fit(width: number): void }) { this.stage = o.stage; this.column = o.column; this.offers = o.offers; this.pointer = o.pointer; this.fit = o.fit; }

  /** Something has come, gone or changed its words: everything is measured anew. */
  fresh(screen: Screen, messages: number): void { this.screen = screen; this.messages = messages; this.sizes.clear(); this.key = ''; this.now = this.him = this.stands = null; }
  /** Has the column grown since it got its place? A font that comes late does that. */
  get grown(): boolean { return this.tall > 0 && this.column.offsetHeight !== this.tall; }
  /** What waits for a place does not grow old meanwhile: whether goal, or all messages but the newest, stand still. */
  get waits(): Shown { return this.found?.shown ?? ''; }
  /** Time goes by. True when patience has just run out and another place will do. */
  step(dt: number, empty: boolean): boolean {
    if (this.waits === 'all') return this.waited <= PATIENCE && (this.waited += dt) > PATIENCE;
    if (empty) this.waited = 0;
    return false;
  }

  /** What it would cost to have the tape written like this. */
  try(room: Room, him: readonly Rect[] = [], take = 0): number { if (!this.screen) return 0; this.look(him, take); return this.find(room).lost; }
  /** Puts everything in its place and says what is lost. A clock that only goes on moves nothing. */
  put(room: Room, him: readonly Rect[] = [], take = 0): number {
    if (!this.screen) return 0; this.look(him, take);
    const key = keyOf(room.taken) || 'nothing';
    if (key !== this.key || !this.found) { this.key = key; this.apply((this.found = this.find(room))); this.stands = this.found.column && { ...this.found.column, shown: this.found.shown }; }
    room.taken.push(...this.found.at); return this.found.lost;
  }

  private get unit(): { x: number; y: number } { const { box, on } = this.screen!; return { x: on.W / box.w, y: on.H / box.h }; }
  private size(name: string, ask: () => Size): Size { let s = this.sizes.get(name); if (!s) this.sizes.set(name, (s = ask())); return s; }
  private find(room: Room): Found {
    const { unit } = this, { on } = this.screen!, { W } = on, prompts = on.at(OFFERS), f: Found = { lost: 0, at: [], offer: null, column: null, shown: '', hint: null }, n = room.taken.length, take = (what: string, x: number, y: number, s: Size): void => { const r = { what, x0: x, y0: y, x1: x + s.w, y1: y + s.h }; f.at.push(r); room.taken.push(r); };
    if (this.offers.childElementCount) {
      // In the middle, a little below the centre of the picture. Where a board or a name has that place: beside it on the same height, or else wherever is nearest.
      const s = this.size('offer', () => ({ w: Math.max(...[...this.offers.children].map((e) => (e as HTMLElement).offsetWidth)) * unit.x, h: this.offers.offsetHeight * unit.y })), { w, h } = s; let far = Infinity;
      for (const [way, dear] of [[WAYS[0], 0], [WAYS[1], 40], [WAYS[2], 1e3]] as const) if (far > dear) for (const [x, off] of [[W / 2 - w / 2, dear], [on.right - 4 - w, dear + 34], [on.left + 4, dear + 38]]) { // it rather stays than keeps a place free for somebody who does not speak
        const low = room.sink(x, x + w, h, prompts - h, on.low - 24, { air: 8, ...way }), up = room.rise(x, x + w, h, prompts, on.high + 60, { air: 10, ...way });
        for (const y of [up, low === null ? null : low + h]) if (y !== null && Math.abs(y - prompts) + off < far) { f.offer = { x, y, w }; far = Math.abs(y - prompts) + off; }
      }
      const at = (f.offer ??= { x: W / 2 - w / 2, y: prompts, w }); f.lost += far === Infinity ? 40 : room.inWay({ x0: at.x, x1: at.x + w, y0: at.y - h, y1: at.y }, 0, false, 'place') ? 45 : 0; // no place at all, or only on what the game has drawn
      take('offer', at.x, at.y - h, s);
    }
    const view = room.taken.find((r) => r.what === 'view'); if (view && room.taken.some((r) => r.what === 'speech')) room.taken.push({ ...view, soft: false }); // what finds no place beside the words of whoever speaks waits until they are said: it does not come down on what one is driving towards
    this.lay(room, f, take);
    if (!this.pointer.hidden) {
      const s = this.size('hint', () => ({ w: this.pointer.offsetWidth * unit.x, h: this.pointer.offsetHeight * unit.y }));
      for (const way of WAYS.slice(0, 2)) if (!f.hint) for (const x of [W / 2 - s.w / 2, on.right + 16 - s.w, on.left - 16]) { const y = room.sink(x, x + s.w, s.h, on.high + HINT, on.low - 24, way); if (y !== null && (!f.hint || y < f.hint.y)) f.hint = { x, y }; }
      if (f.hint) take('hint', f.hint.x, f.hint.y, s); else f.lost += 1;
    }
    room.taken.length = n; return f;
  }
  /** Goal and messages. Where they do not fit all together the goal waits, then all but the newest message; and where even that has no place it comes as soon as there is one. They go round whoever is filmed; where he fills the picture they lie low across him, as a caption does on television, and on his face only when there is no other way. */
  private lay(room: Room, f: Found, take: (what: string, x: number, y: number, s: Size) => void): void {
    const { stands: b } = this, at = b && { x0: b.x, y0: b.y, x1: b.x + b.s.w, y1: b.y + b.s.h }; if (b && !room.taken.some((r) => !/^(?:place|view)$/.test(r.what!) && meets(r, at!))) { const { shown, ...column } = b; f.shown = shown; f.column = column; f.lost += WAITING[shown]; take('message', b.x, b.y, b.s); return; }
    const lanes = this.lanes(), him = this.him ?? [], faces = him.map(faceOf), n = room.taken.length, usual: readonly { but?: string; hard?: boolean; round?: readonly Rect[]; low?: boolean }[] = this.waited > PATIENCE ? WAYS : WAYS.slice(0, 2);
    const clear = him.length ? [{ round: him }, { round: him, but: 'place' as const }, { round: faces, low: true }, { round: faces, low: true, but: 'place' as const }] : [], early = clear.length && !this.messages && this.waited <= PATIENCE; // a goal by itself can wait a little rather than lie on a face
    for (const { round, low, ...way } of [...clear, ...(early ? [] : usual)] as typeof usual) for (const shown of ['', 'goal', 'most'] as const) {
      if (shown && this.messages < (shown === 'goal' ? 1 : 2)) continue;
      let had: { lane: Lane; x: number; y: number; s: Size } | null = null, silent = false; if (round) room.taken.push(...round);
      for (const lane of lanes) {
        const s = this.measured(shown, lane.wide); if ((silent = !s.w || !s.h)) break; // nobody has anything to say
        const x = lane.right ? lane.x - s.w : lane.x, foot = low ? room.rise(x, x + s.w, s.h, lane.floor, lane.head, way) : null, y = low ? foot && foot - s.h : room.sink(x, x + s.w, s.h, lane.head, lane.floor, way);
        // The first lane is the usual one; another only when it is much nearer to where messages belong.
        if (y !== null && (!had || (!low && lane.head === had.lane.head && lane.wide === had.lane.wide && had.y > lane.head + 105 && y < had.y - 20))) had = { lane, x, y, s };
      }
      room.taken.length = n; if (silent) return;
      if (had) { f.shown = shown; f.column = had; f.lost += WAITING[shown]; take('message', had.x, had.y, had.s); return; }
    }
    f.shown = 'all'; f.lost += this.messages ? 5 : 2;
  }
  private measured(shown: Shown, wide: number): Size {
    return this.size(`${shown} ${wide}`, () => { this.set(shown, wide); const { unit } = this; return { w: Math.max(0, ...[...this.column.querySelectorAll<HTMLElement>('.goal, .notice')].map((e) => e.offsetWidth)) * unit.x, h: this.column.offsetHeight * unit.y }; });
  }
  private set(shown: Shown, wide: number): void { const { now } = this; if (now?.shown !== shown) this.column.dataset['tight'] = shown; if (now?.wide !== wide) { const px = wide / this.unit.x; this.column.style.width = `${px.toFixed(1)}px`; this.fit(px); } this.now = { shown, wide }; }

  private apply(f: Found): void {
    const { unit } = this, { W, H } = this.screen!.on, part = (v: number, of: number): string => `${((v / of) * 100).toFixed(2)}%`; this.tall = 0;
    if (f.offer) { const mid = f.offer.x + f.offer.w / 2 - W / 2; Object.assign(this.offers.style, { bottom: part(H - f.offer.y, H), left: part(mid, W), right: part(-mid, W) }); }
    if (f.column) {
      const { lane, y } = f.column; this.set(f.shown, lane.wide); this.stage.dataset['side'] = lane.right ? 'right' : 'left';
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
