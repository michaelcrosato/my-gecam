import { COLORS, type Seat } from '../core/seats.ts';
import type { Session } from '../core/session.ts';
import { isLocal, type Way, waysOf } from '../core/together.ts';
import { show, tongue } from '../core/tongue.ts';
import { gamepads, inOrder, PS } from '../input/controls.ts';
import { glyph, type PadStyle } from '../input/glyphs.ts';
import type { Input } from '../input/input.ts';
import { padStyle } from '../input/prompts.ts';
import type { Genre } from '../input/sets.ts';
import { type Device, inputFor, sharesKeys, sideOf } from '../input/share.ts';
import { escape } from './art.ts';

const NOBODY: readonly Seat[] = [];
type Sound = (what: 'move' | 'select' | 'back' | 'change') => void;
interface JoinOptions { way: Way; controls: Genre | readonly Genre[]; root: HTMLElement; style: PadStyle; /** What the page was opened with: the way back is named for that until something else is used. */ device: Input<any>['device']; start(devices: Device[]): void; back(): void; sound: Sound }
interface Place { device: Device; name: string; /** The side of the keyboard he pressed first: it is his when somebody else comes to the other one. */ side: 'left' | 'right' }
/** Cross, circle, Create and Options of a controller. */
const YES = 0, NO = 1, CREATE = 8, MENU = 9;
/** Seconds before it begins by itself, once every place is taken. */
const SOON = 1.6;
const HOW: Record<string, string> = { 'co-op': 'Together', versus: 'Against each other' }, WHERE: Record<string, string> = { 'split-screen': 'split screen', 'same-screen': 'one screen' };
/** What the next one may press. Beside controllers something is still free: by how many sit at the keyboard already, where it has two sides and where one has all of it. */
const FREE = {
  sides: ['Player {number}: press a button on a controller, or a key on one side of the keyboard.', 'Player {number}: press a button on a controller, or a key on the other side of the keyboard.', 'Player {number}: press a button on a controller.'],
  whole: ['Player {number}: press a button on a controller, or any key.', 'Player {number}: press a button on a controller.'],
};
const own = (text: string): string => escape(show('engine', text));
const pads = (): Gamepad[] => Array.from(gamepads()).filter((p): p is Gamepad => !!p?.connected && inOrder(p));
/**
 * What has just been pressed on a controller, for whoever listens to all of them. The browser may show one only with its first press, so that one counts. PS is 52in1's, and so are Create and
 * Options together, which open its bar: PS never counts, and either of these two counts when it comes up again, if it was down alone.
 */
class Taps {
  private readonly last = new Map<number, { down: readonly boolean[]; pair: boolean }>();
  of(p: Gamepad): number[] {
    const was = this.last.get(p.index) ?? { down: [], pair: false }, now = this.look(p, was.pair);
    return now.flatMap((d, b) => ((b === CREATE || b === MENU ? !d && was.down[b] && !was.pair : d && !was.down[b] && b !== PS) ? [b] : []));
  }
  /** What is down already is not meant for us. */
  skip(p: Gamepad): void { this.look(p, true); }
  private look(p: Gamepad, pair: boolean): boolean[] { const down = p.buttons.map((b) => b.value > 0.5), one = !!down[CREATE], two = !!down[MENU]; this.last.set(p.index, { down, pair: (one && two) || ((one || two) && pair) }); return down; }
}
const brand = (id: string): string => (/054c|sony|playstation|dualsense|dualshock/i.test(id) ? 'PlayStation controller' : /045e|xbox|xinput/i.test(id) ? 'Xbox controller' : 'Controller');

/** What a menu calls a way to play: "2 players, split screen". Where there are two of that kind it says how as well: "2 to 4 players against each other, split screen". In English: whoever shows it looks it up, piece by piece (`engine.together` in own-lines.ts). */
export function wayWords(w: Way, all: readonly Way[]): string {
  const how = all.some((o) => o !== w && o.where === w.where) && w.how && HOW[w.how] ? ` ${HOW[w.how]!.toLowerCase()}` : '';
  return `${w.min === w.max ? w.min : `${Math.max(2, w.min)} to ${w.max}`} players${how}, ${WHERE[w.where] ?? w.where}`;
}

/** Several players at this device, as the menus see them: with what each of them plays, who has stopped the game and whose controller is gone. */
export class Couch {
  /** The page on which they take their places, while it is open. */
  page: Join | null = null;
  private readonly s: Session;
  private readonly input: Input<any>;
  private readonly demo: () => boolean;
  /** By number. */
  private devices: Device[] = [];
  private readonly taps = new Taps();
  /** Who has no controller any more, by number, and everybody has been told. Whoever goes on without him is not asked again. */
  private told: number[] = [];
  /** Whom the pause page names as such right now; 0: nobody. */
  private named = 0;
  constructor(s: Session, input: Input<any>, demo: () => boolean) {
    this.s = s; this.input = input; this.demo = demo;
    // Another window is in front. The keyboard notices that, controllers do not.
    const away = (): void => { if (this.on && s.phase === 'play') { s.pausedBy = null; s.pause(true); } };
    addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
  }
  /** Do several play now? Their inputs are their own then, and `input` works the menus. */
  get on(): boolean { const { run } = this.s; return !!run && run.seats.length > 1 && !this.demo(); }
  /** Two sit at one keyboard: each side of it has keys of its own, and nobody can change those. */
  get halves(): boolean { return this.on && this.devices.some((d) => d.kind === 'keys' && d.part !== 'all'); }
  /** One of them plays with the input that works the menus as well: whoever tries a game from the command line (`gecam keys --together`) sits beside bots. */
  get shares(): boolean { return this.on && this.s.run.seats.some((p) => p.input === this.input); }
  /** Out of a question or a letter somebody asks for a pause. Of several his hands are read before those that work the menus, for which the same press counts: the menu opens when it is over. */
  stop(by: Input<any>): void { const { s } = this, him = this.on ? s.run.seats.find((p) => p.input === by && by !== this.input) ?? null : null, stop = (): void => { if (s.phase !== 'play') return; s.pausedBy = him; s.pause(true); }; if (him) queueMicrotask(stop); else stop(); }
  /** The ways to play together at this device. How to play with others elsewhere is not our business: the page around the game starts that. */
  get ways(): Way[] { return this.input.device === 'touch' ? [] : waysOf(this.s.spec.together).filter(isLocal); }
  /** Whose mouse looks around: of several, that of whoever has the keyboard to himself. */
  get mouse(): Input<any> | null { if (!this.on || this.shares) return this.input; const i = this.devices.findIndex((d) => d.kind === 'keys' && d.part === 'all'); return i < 0 ? null : this.s.run.seats[i]?.input ?? null; }

  /** Everybody presses a button and has a place; then it begins. */
  ask(way: Way, o: { root: HTMLElement; sound: Sound; start(): void; back(): void }): void {
    const { s, input } = this, done = (then: () => void): void => { this.page = null; then(); };
    this.page = new Join({ root: o.root, sound: o.sound, way, controls: s.spec.controls, style: padStyle(input), device: input.device, back: () => done(o.back), start: (devices) => done(() => {
      // The extras of a DualSense rest meanwhile: they read one controller past the browser, and here everybody has his own.
      this.devices = devices; void input.dualsense.disable();
      s.sit(way.key, { count: devices.length, plan: devices.map((d) => ({ input: inputFor(s.spec, d, { like: input }) })) }); o.start();
    }) });
  }
  /** The page on which they take their seats goes without a word, as when somebody who films asks for a scene of the title: it would keep every key to itself. */
  shut(): void { this.page?.close(); this.page = null; }
  /** One plays alone again, and his controller has its extras back: always where he has allowed them once for all games, otherwise if he has switched them on here. */
  leave(): void { this.s.sit(null); if (!this.devices.length) return; this.devices = []; const { settings, dualsense: d } = this.input; if (settings.dualsense ?? !d.asks) void d.restore(); }

  /** Everybody whose controller is gone. Who has one again is missed anew when it goes once more. */
  private missing(): readonly Seat[] { if (!this.on) return NOBODY; const here = pads(), all = this.s.run.seats.filter((_, i) => { const d = this.devices[i]; return d?.kind === 'pad' && !here.some((p) => p.index === d.pad); }); if (this.told.length) this.told = this.told.filter((n) => all.some((s) => s.n === n)); return all; }
  /** Whom it is about: first somebody of whom nobody has been told, then whoever was told of last. Somebody who has left for good is in nobody's way. */
  private first(all: readonly Seat[]): Seat | null { return all.find((s) => !this.told.includes(s.n)) ?? all.find((s) => s.n === this.told.at(-1)) ?? null; }
  /** For the pause page: whose controller is gone, or who has stopped the game. Nothing for somebody who plays alone. */
  word(): string { const lost = this.first(this.missing()), who = lost ?? this.s.pausedBy; this.named = lost?.n ?? 0; if (lost) this.told = [...this.told.filter((n) => n !== lost.n), lost.n]; return who ? `<p class="waits${lost ? ' lost' : ''}" style="--who:${who.color}">${own(tongue.line(lost ? '{name}: the controller is gone. Plug it in again, or press a button on another one.' : '{name} has stopped the tape.', { name: who.name }))}</p>` : ''; }
  /** While the game runs, before every picture: somebody has no controller any more, and nobody has been told. A letter was up when it went, or the results. Whoever goes on without him is not asked again, and he may come in at any time. */
  watch(): void { if (this.s.phase !== 'play' || this.s.round) return; const all = this.missing(); if (all.length > this.told.length) { this.s.pausedBy = null; this.s.pause(true); } else if (all.length) this.claim(this.first(all)); }
  /** Somebody presses a button on a controller that is nobody's: it belongs to whoever has lost his. */
  private claim(lost: Seat | null): void { for (const p of pads()) if (this.taps.of(p).length && lost && !this.devices.some((d) => d.kind === 'pad' && d.pad === p.index)) { this.devices[lost.n - 1]!.pad = p.index; return; } }
  /** While the game waits: a controller that was unplugged comes back, or somebody presses a button on one that is nobody's. */
  seek(root: HTMLElement): void {
    if (!this.on) return; const { told } = this, waits = (all: readonly Seat[]): Seat | undefined => all.find((s) => s.n === this.named), before = this.missing(); this.claim(waits(before) ?? this.first(before)); const all = this.missing(); if (waits(all)) return; // the one on the page comes first
    const text = root.querySelector<HTMLElement>('.pause .waits'), back = this.s.run.seats.find((s) => told.includes(s.n) && !all.includes(s)); this.named = 0; if (!text) return;
    if (all.length > this.told.length) text.outerHTML = this.word(); else if (back) text.textContent = show('engine', tongue.line('{name} has a controller again.', { name: back.name }));
  }
}

/**
 * Who plays with what: everybody presses a button and has a place, with a number and a colour. A controller is one place, the keyboard with the mouse is one, and where nobody needs the
 * mouse its two sides are two. It begins when all places are taken, or as soon as there are enough and one of them says so.
 */
export class Join {
  private readonly o: JoinOptions;
  private readonly el = document.createElement('div');
  private readonly shares: boolean;
  private readonly taps = new Taps();
  /** What somebody has used last. */
  private hand: Input<any>['device'];
  private places: Place[] = [];
  private soon = -1;
  private closed = false;
  constructor(o: JoinOptions) {
    this.o = o; this.hand = o.device; this.shares = sharesKeys(o.controls, o.way.where === 'same-screen'); const { el } = this;
    el.className = 'screen join'; tongue.guide(el).innerHTML = `<div class="who"><h2>${own(wayWords(o.way, []))}</h2><p>${own(HOW[o.way.how ?? ''] ?? '')}</p><ol class="${o.way.max > 5 ? 'many' : ''}"></ol><p class="hint"></p><div class="menu-help"><button data-do="back" tabindex="-1"></button></div></div>`; o.root.append(el);
    addEventListener('keydown', this.key, true); el.addEventListener('pointerdown', this.click); el.querySelector('[data-do=back]')!.addEventListener('click', () => this.back()); for (const p of pads()) this.taps.skip(p); this.paint();
  }
  private get ready(): boolean { return this.places.length >= Math.max(2, this.o.way.min); }
  private at(kind: Device['kind']): Place[] { return this.places.filter((p) => p.device.kind === kind); }

  /** By real time, before every picture on the screen. */
  frame(dt: number): void {
    const all = pads();
    for (const p of all) {
      if (this.closed) return; const [hit] = this.taps.of(p); if (hit === undefined) continue; this.used('pad');
      const mine = this.at('pad').find((q) => q.device.pad === p.index);
      if (hit === NO) { if (mine) this.leave(mine); else this.back(); } else if (!mine) this.take({ device: { kind: 'pad', pad: p.index }, name: brand(p.id), side: 'left' }); else if (hit === YES || hit === MENU) this.begin();
    }
    for (const q of this.at('pad')) if (!all.some((p) => p.index === q.device.pad)) this.leave(q);
    if (this.soon > 0 && (this.soon -= dt) <= 0) this.begin();
  }
  private readonly key = (e: KeyboardEvent): void => {
    if (this.closed || e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(F\d|Tab$|Meta|OS|Alt|Audio|Media|Volume|PrintScreen|ContextMenu)/.test(e.code)) return; e.preventDefault(); e.stopImmediatePropagation();
    this.used('kbm'); const mine = this.at('keys'), side = sideOf(e.code), start = /^(Enter|NumpadEnter|Space)$/.test(e.code), other = mine.length === 1 && this.shares && side !== mine[0]!.side && this.places.length < this.o.way.max;
    if (/^(Escape|Backspace)$/.test(e.code)) { if (mine.length) this.leave(mine.at(-1)!); else this.back(); }
    else if (!mine.length || (other && !(start && this.ready))) this.take({ device: { kind: 'keys', part: 'all' }, name: '', side });
    else if (start) this.begin();
  };
  private readonly click = (e: PointerEvent): void => { this.used(e.pointerType === 'mouse' ? 'kbm' : 'touch'); if ((e.target as Element).closest('[data-do]')) return; if ((e.target as Element).closest('.hint')) this.begin(); else if (e.pointerType === 'mouse' && !this.shares && !this.at('keys').length) this.take({ device: { kind: 'keys', part: 'all' }, name: '', side: 'left' }); };

  private used(hand: Input<any>['device']): void { if (hand !== this.hand) { this.hand = hand; this.paint(); } }
  private take(p: Place): void { if (this.places.length >= this.o.way.max) return; this.places.push(p); this.o.sound('select'); if (this.places.length === this.o.way.max) this.soon = SOON; this.sort(); }
  private leave(p: Place): void { this.places = this.places.filter((q) => q !== p); this.soon = -1; this.o.sound('back'); this.sort(); }
  /** One at the keyboard has all of it; two have a side each. */
  private sort(): void { const mine = this.at('keys'); for (const p of mine) { p.device = { kind: 'keys', part: mine.length > 1 ? p.side : 'all' }; p.name = this.shares ? 'Keyboard' : 'Keyboard and mouse'; } this.paint(); }
  private begin(): void { if (!this.ready || this.closed) return; this.close(); this.o.sound('select'); this.o.start(this.places.map((p) => p.device)); }
  private back(): void { this.close(); this.o.sound('back'); this.o.back(); }
  close(): void { this.closed = true; removeEventListener('keydown', this.key, true); this.el.remove(); }

  private paint(): void {
    const { places, o, shares, hand } = this, keys = (p: Place): string => (p.device.kind === 'pad' || p.device.part === 'all' ? '' : `<em>${(p.side === 'left' ? ['KeyW', 'KeyA', 'KeyS', 'KeyD'] : ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']).map((k) => glyph(k)).join('')}</em>`);
    this.el.querySelector('ol')!.innerHTML = Array.from({ length: o.way.max }, (_, i) => { const p = places[i], [name, color] = COLORS[i % COLORS.length]!; return `<li style="--who:${color}" class="${p ? 'on' : ''}"><b>${tongue.digits(String(i + 1))}</b><span>${escape(show('who', name))}</span><i>${p ? `${own(p.name)}${keys(p)}` : i === places.length ? own('Press a button') : ''}</i></li>`; }).join('');
    const free = shares ? FREE.sides : FREE.whole, left = tongue.line(free[Math.min(this.at('keys').length, free.length - 1)]!, { number: places.length + 1 });
    this.el.querySelector('.hint')!.innerHTML = this.soon > 0 ? own('Here we go') : this.ready ? `${this.at('pad').length ? glyph('cross', o.style) : glyph('Enter', o.style, 'Enter')}<span>${own(`Start with ${places.length}`)}</span>` : `<span>${own(left)}</span>`;
    this.el.querySelector('[data-do=back]')!.innerHTML = `${hand === 'touch' ? '<span class="menu-arrow">‹</span>' : hand === 'pad' ? glyph('circle', o.style) : glyph('Escape', o.style, 'Esc')}<span>${own('Back')}</span>`;
  }
}
export const JOIN_CSS = `
.title-menu [data-id^=way]{grid-column:1/-1;justify-self:start}
.art .player{display:flex;gap:.7em;align-items:baseline}.art .player .name{color:var(--who);font-weight:400}.art .player:has(span) .name{min-width:7.5em;text-align:start}.art .player span{min-width:4em;text-align:end}.art.film .player{justify-content:center}
.art .paper .player .name{color:color-mix(in srgb,var(--who) 58%,#1b1430)}
.pause .waits{color:var(--who)!important}.pause .waits.lost~p{display:none}
.screen.join{display:grid;grid-template-rows:minmax(0,1fr);place-items:center;background:#060709e8;font:400 max(calc(var(--u)*3.9),16px)/1.2 var(--sans);color:var(--ink)}
.join .who{width:min(calc(var(--u)*92),92vw);max-height:96%;display:grid;grid-template-rows:auto auto minmax(0,1fr) auto auto}.join h2{font-size:1.7em;font-weight:400;margin:0 0 .15em}.join p{margin:0;color:var(--dim);min-height:1.3em}
/* As high as it likes to be; where many may play the places are lower, and the line that says how to begin stays in the window. */
.join ol{list-style:none;margin:1em 0;padding:0;display:grid;grid-auto-rows:minmax(0,2.9em);gap:.4em}.join ol.many{margin:.6em 0;gap:.2em}
.join li{display:grid;grid-template-columns:2.2em 7.5em 1fr;align-items:center;min-height:0;background:#17191e;color:var(--dim)}
.join li b{font-weight:400;font-size:1.25em;height:100%;display:grid;place-items:center;background:color-mix(in srgb,var(--who) 30%,#17191e);color:#0b0c0e}
.join li span{padding-inline-start:.8em;color:color-mix(in srgb,var(--who) 55%,#777)}.join li i{font-style:normal;display:flex;align-items:center;gap:.3em}.join li i .glyph{height:1.75em}.join li em{display:flex;align-items:center;gap:.3em;margin-left:.6em;direction:ltr}.join[dir=rtl] li em{margin:0 .6em 0 0}
.join li.on{background:#22252c;color:var(--ink)}.join li.on b{background:var(--who)}.join li.on span{color:var(--who)}
.join .hint{display:flex;align-items:center;gap:.5em;color:var(--ink)}.join .hint .glyph{height:1.75em}
.join .menu-help{margin-top:.5em}.join .menu-help button *{pointer-events:none} /* the first click may change its picture, and would be lost with the old one */
`;
