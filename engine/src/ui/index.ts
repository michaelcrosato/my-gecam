import type { Done, Game, GameSpec, Person, UiPart } from '../contract.ts';
import { Assets } from '../core/assets.ts';
import { fail, options } from '../core/errors.ts';
import { type BannerColor, bannerLength, bannerPhase, paintBanner } from './banner.ts';
import { type Board, type BoardLook, lookFor, paintBoard, readBoard } from './board.ts';
import { captionLength, captionPhase, type CaptionStyle, captionTop, paintCaption } from './captions.ts';
import { clash, type Rect } from './corner.ts';
import { cueHeight, cueReach, Cues, CUES_TOP, DECODED, paintCues, paintSubtitles, PRINT, PRINTED, spokenOnly } from './cues.ts';
import { GAUGE_PITCH, type GaugeSpec, MOST, paintGauge, reading } from './gauges.ts';
import { mic } from './mic.ts';
import { checkActions, Hud } from './hud.ts';
import { H, type Ink, type Paint, romText, W, WHITE } from './lettering.ts';
import { paintBug, paintReading, READING_PITCH } from './network.ts';
import { KINDS, type PaperKind, sheetsOf } from './paper.ts';
import { Reader } from './reader.ts';
import { Sheet } from './sheet.ts';
import { setIn } from '../input/sets.ts';
import { counter, EDGE, paintStamp, STAMP, stampRows } from './stamps.ts';
import { lookOf } from './style.ts';

export type { Board, BoardLook, BoardRow, Flag } from './board.ts';
export type { BannerColor } from './banner.ts';
export type { CaptionStyle } from './captions.ts';
export type { PaperKind } from './paper.ts';

Assets.loader('font', async (item, get) => {
  const face = new FontFace(item.data?.family ?? item.id, await get(Object.keys(item.files)[0]), { weight: '1 1000' });
  document.fonts.add(await face.load());
  return face;
});

interface Shown { style: CaptionStyle; title: string; sub: string; length: number; t: number; phase: number; done: boolean }
interface Shout { text: string; color: BannerColor; length: number; t: number; phase: number; done: boolean }

/** Everything written on the screen: in the picture, where the tape softens it, and over it, where the player needs it sharp. */
export class Ui implements UiPart {
  readonly hud: Hud;
  private g: Game;
  private sheet: Sheet;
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
  /** What is written on the picture and where, for whoever has to keep clear of it. */
  private taken: Rect[] = [];
  /** The same for what a game draws itself, looked up now and then. */
  private blocks: Rect[] = [];
  private looked = 0;
  private title: Shown | null = null;
  private shout: Shout | null = null;
  private gauges: (GaugeSpec & { text: string; share: number | null; hot: boolean; mute: boolean })[] = [];
  private board: (() => Board | null) | null = null;
  private boardLook: BoardLook = 'race';
  private boardNow: Board | null = null;
  private boardKey = '';
  private own: ((c: Ink, time: number) => void) | null = null;
  /** Seconds between two of the game's own drawings, and when the next is due. */
  private every = 0;
  private due = 0;
  private rows: string[] = [];
  private rowKey = '';
  private dark = false;
  private sign: string | null = null;
  private spoken = true;
  private asking = false;
  private stale = true;
  private poll = 0;
  private t = 0;
  private robot: { left: number; pick: string } | null = null;

  constructor(g: Game) {
    this.g = g; this.look = lookOf(g);
    this.film = this.look.style === 'film'; this.cockpit = this.film && this.set === 'fly';
    this.cues = new Cues(this.film ? PRINTED : DECODED);
    this.playback = g.demo;
    this.sheet = new Sheet(g.engine.device, g.engine.view.recorder.titles);
    this.hud = Hud.of(g.engine.canvas, g.input);
    this.reader = new Reader(g, this.hud, (dt) => { this.t += dt; this.cues.step(dt); this.reader.step(dt); }); // a voice goes on while somebody reads
    this.hud.clear(); this.hud.show(!g.demo);
  }

  // ---- over the picture ---------------------------------------------------------------------------------------------
  goal(text: string | null): void {
    if (text !== null && (typeof text !== 'string' || !text.trim())) fail('ui.goal', `the goal is ${JSON.stringify(text)}`, "say what to do in a few words: g.ui.goal('Find the car'), or null to take it away.");
    if (text) { checkActions(this.g.input, text, 'ui.goal'); if (text.length > 60) this.g.log(`ui.goal has ${text.length} letters; under 60 can be read while playing`); }
    this.hud.goal(text);
  }
  tell(text: string, o: { seconds?: number; title?: string } = {}): void {
    if (typeof text !== 'string' || !text.trim()) fail('ui.tell', `the message is ${JSON.stringify(text)}`, "g.ui.tell('Press {interact} to climb').");
    const v = options('ui.tell', o, { seconds: 'positive?', title: 'string?' });
    checkActions(this.g.input, text, 'ui.tell');
    if (text.length > 110) this.g.log(`ui.tell has ${text.length} letters; under 110 can be read while playing`);
    if (!this.g.demo) this.hud.tell(text, v);
  }
  /** The prompt for something the player can do right now. Call it every step while it is possible; `held` 0..1 fills it up. */
  offer(action: string, label: string, held = 0): void { if (!this.g.demo) this.hud.offer(action, label, Math.min(1, Math.max(0, held))); }
  ask(question: string, choices: Record<string, string>, o: { seconds?: number } = {}): Done & { readonly value: string | null } {
    const v = options('ui.ask', o, { seconds: 'positive?' }), ids = Object.keys(choices ?? {});
    if (typeof question !== 'string' || !question.trim()) fail('ui.ask', 'the question is empty', "g.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }).");
    if (this.reader.open) fail('ui.ask', `"${question}" came while a sheet is still being read`, 'wait for it first: yield g.ui.note(...); then ask.');
    if (!ids.length || ids.length > 6) fail('ui.ask', `there are ${ids.length} answers`, "give one to six: g.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }).");
    for (const k of ids) if (typeof choices[k] !== 'string' || !choices[k]) fail('ui.ask', `answer "${k}" has no text`, `write ${k}: 'What the player reads'.`);
    if (this.g.auto) { // nobody is there to answer on the title screen: the autopilot does, or it answers itself after reading
      const state = { done: false, value: null as string | null };
      this.robot = { left: 1.4 + question.length * 0.04, pick: ids[0] };
      this.settle = (id) => { state.value = id; state.done = true; this.robot = null; };
      this.choices = ids;
      return state;
    }
    this.choices = ids;
    return this.hud.ask(question, choices, v.seconds);
  }
  private settle: ((id: string) => void) | null = null;
  private choices: string[] = [];
  /** For autopilots: answers the open question. Returns false when there is none. */
  answer(id: string): boolean {
    if (!this.robot && !this.hud.asking) return false;
    if (!this.choices.includes(id)) fail('ui.answer', `the open question has no answer "${id}"`, `use one of: ${this.choices.join(', ')}.`);
    if (this.robot) { this.settle!(id); return true; }
    return this.hud.answer(id);
  }

  /** Something found is read: a sheet of paper in front of the lens. */
  note(text: string, o: { kind?: PaperKind; title?: string; by?: string; hand?: boolean; pause?: boolean; draw?: (c: OffscreenCanvasRenderingContext2D, w: number, h: number) => void } = {}): Done {
    const v = options('ui.note', o, { kind: [Object.keys(KINDS).join('|'), 'diary'], title: ['string', ''], by: ['string', ''], hand: 'boolean?', pause: ['boolean', true], draw: 'function?' }) as { kind: PaperKind; title: string; by: string; hand?: boolean; pause: boolean; draw?: (c: Ink, w: number, h: number) => void };
    if (typeof text !== 'string' || (!text.trim() && !v.draw)) fail('ui.note', `the text is ${JSON.stringify(text)}`, "write what stands on the sheet: g.ui.note('It sees the lamp. Turn it off.', { by: 'Nell' }); empty only with draw: (c, w, h) => { ... }.");
    if (this.hud.asking || this.robot) fail('ui.note', 'a question is still open', 'wait for the answer first: const pick = g.ui.ask(...); yield pick; then show the sheet.');
    const pages = sheetsOf(text, { kind: v.kind, title: v.title.trim(), by: v.by.trim(), hand: v.hand ?? KINDS[v.kind].hands, draw: v.draw ?? null });
    if (pages.length > 6) this.g.log(`ui.note takes ${pages.length} sheets; more than three are rarely read to the end`);
    this.g.log(`reads: ${[v.title, text, v.by].filter((t) => t.trim()).join(' / ').replace(/\s+/g, ' ')}`);
    if (this.hud.sign || this.g.over) return { done: true }; // behind a title or the results nobody reads
    return this.reader.show(pages, v.pause);
  }

  /** Who the enemies are, for players without a trigger: thumbs aim at them more easily, and the gun fires by itself while one is in the sights. */
  targets(fn: (() => readonly Person[]) | null): void {
    if (fn !== null && typeof fn !== 'function') fail('ui.targets', `got ${typeof fn}`, 'give a function that lists the enemies right now: g.ui.targets(() => guards.filter((p) => p.alive)).');
    this.foes = fn;
  }
  foes: (() => readonly Person[]) | null = null;
  /** How loud the player is at their own microphone, 0..1; 0 until they allow it in Settings, where the switch appears once a game has asked. */
  get voice(): number { return mic.level; }

  // ---- in the picture -----------------------------------------------------------------------------------------------
  caption(title: string, sub = '', o: { style?: CaptionStyle; seconds?: number } = {}): Done {
    if (typeof title !== 'string' || !title.trim()) fail('ui.caption', 'the caption is empty', "g.ui.caption('Sgt. Ray Moss', 'Patrol, 3rd district').");
    if (typeof sub !== 'string') fail('ui.caption', `the second line is ${typeof sub}`, "write the second line as text and the rest as options: g.ui.caption('Dale', 'Local man', { seconds: 5 }).");
    const v = options('ui.caption', o, { style: 'news|cops|documentary|race|home|network?', seconds: 'positive?' });
    if (this.title) this.title.done = true;
    const c: Shown = { style: v.style ?? this.look.caption, title: title.trim(), sub: sub.trim(), length: v.seconds ?? captionLength(title, sub), t: 0, phase: -1, done: false };
    this.title = c; this.stale = true;
    return { get done() { return c.done; } };
  }
  /** A big short message at the top. ' - ' starts a new row. */
  banner(text: string | null, o: { color?: BannerColor; seconds?: number } = {}): Done {
    if (text !== null && (typeof text !== 'string' || !text.trim())) fail('ui.banner', `the message is ${JSON.stringify(text)}`, "g.ui.banner('WRECK AHEAD - GO LOW', { color: 'red' }), or null to take it away.");
    const v = options('ui.banner', o, { color: ['red|yellow|green|blue|white', 'yellow'], seconds: 'positive?' });
    if (this.shout) { this.shout.done = true; this.shout = null; this.stale = true; }
    if (text === null) return { done: true };
    if (text.length > 44) this.g.log(`ui.banner has ${text.length} letters; under 45 can be read at a glance`);
    const b: Shout = { text: text.trim(), color: v.color, length: v.seconds ?? bannerLength(text), t: 0, phase: -1, done: false };
    this.shout = b;
    return { get done() { return b.done; } };
  }
  subtitle(text: string, o: { who?: string; seconds?: number; person?: unknown } = {}): void {
    if (typeof text !== 'string') fail('ui.subtitle', `the text is ${typeof text}`, "g.ui.subtitle('Did you hear that?', { who: 'Owen' }).");
    const { person, ...v } = options('ui.subtitle', o, { who: 'string?', seconds: 'positive?', person: 'any?' });
    const said = spokenOnly(text);
    if (said) this.cues.add(said, { ...v, unclear: this.unclear(v.who, person) });
  }
  gauge(id: string, read: (() => string | number | null) | null, o: { label?: string; bar?: boolean; warn?: (v: number) => boolean } = {}): void {
    const v = options('ui.gauge', o, { label: 'string?', bar: 'boolean?', warn: 'function?' }), at = this.gauges.findIndex((x) => x.id === id);
    this.stale = true;
    if (read === null) { if (at >= 0) this.gauges.splice(at, 1); return; }
    if (typeof read !== 'function') fail('ui.gauge', `the reading of "${id}" is ${typeof read}`, `give a function that is asked every picture: g.ui.gauge('${id}', () => ${JSON.stringify(read) ?? '1'}).`);
    if (at < 0 && this.gauges.length >= MOST) fail('ui.gauge', `there are already ${MOST} readings: ${this.gauges.map((x) => x.id).join(', ')}`, `take one away first: g.ui.gauge('${this.gauges[0].id}', null).`);
    const made = { id, read, ...v, text: '', share: null, hot: false, mute: true };
    if (at >= 0) this.gauges[at] = made; else this.gauges.push(made);
  }
  /** Motorsport graphics: running order, laps, flag, position, time, speed. Asked ten times a second; null takes them away. */
  race(read: (() => Board | null) | null, o: { look?: BoardLook } = {}): void {
    if (read !== null && typeof read !== 'function') fail('ui.race', `the board is ${typeof read}`, "give a function: g.ui.race(() => ({ lap: [3, 12], rows: [{ place: 1, name: 'Mori' }] })), or null.");
    const v = options('ui.race', o, { look: 'string?' });
    this.boardLook = lookFor(v.look ?? (this.look.style === 'network' ? 'network' : 'race'));
    this.board = read; this.boardNow = null; this.boardKey = ''; this.poll = 0; this.stale = true;
  }
  draw(fn: ((c: OffscreenCanvasRenderingContext2D, time: number) => void) | null, o: { every?: number } = {}): void {
    if (fn !== null && typeof fn !== 'function') fail('ui.draw', `got ${typeof fn}`, 'pass a function: g.ui.draw((c, time) => { ... }), or null to stop.');
    this.every = options('ui.draw', o, { every: ['positive', 0] }).every;
    this.own = fn; this.due = this.t; this.stale = true;
  }

  // ---- by the clock -------------------------------------------------------------------------------------------------
  step(dt: number): void {
    this.t += dt;
    this.cues.step(dt);
    if (this.title) { this.title.t += dt; if (this.title.t >= this.title.length) { this.title.done = true; this.title = null; this.stale = true; } }
    if (this.shout && (this.shout.t += dt) >= this.shout.length) { this.shout.done = true; this.shout = null; this.stale = true; }
    if (this.robot && (this.robot.left -= dt) <= 0) this.settle!(this.robot.pick);
    this.reader.step(dt);
    if (!this.g.demo) { this.hud.step(dt); this.hud.thumbs?.step(dt, this.g, this.foes); }
  }
  frame(): void {
    const flies = this.film && this.set === 'fly'; if (flies !== this.cockpit) { this.cockpit = flies; this.stale = true; }
    const { g } = this, spec = (g.cam as any).stampSpec as import('../camera/index.ts').StampSpec | null;
    if (--this.poll < 0) { // clocks and running orders: ten times a second is as often as anyone can read them
      this.poll = Math.max(0, Math.round(g.engine.view.model.rate / 10) - 1);
      const rows = spec ? stampRows(spec.style, g.sky.time, { lines: spec.lines?.(), lights: this.siren }) : [], key = spec ? `${spec.style}${spec.corner}${rows.join('|')}${spec.style === 'camcorder' ? counter(g.time) : ''}${g.engine.view.model.id}` : '';
      if (key !== this.rowKey) { this.rows = rows; this.rowKey = key; this.stale = true; }
      if (this.board) { const b = this.board(), k = b ? JSON.stringify(b) : ''; if (k !== this.boardKey) { this.boardNow = b && readBoard(b); this.boardKey = k; this.stale = true; } }
    }
    let warned = !!this.boardNow?.replay;
    for (const x of this.gauges) {
      const r = reading(x, x.read(), this.net ? 24 : undefined);
      if (r.text !== x.text || r.share !== x.share || r.hot !== x.hot || r.mute !== x.mute) { Object.assign(x, r); this.stale = true; }
      warned ||= x.hot;
    }
    const dark = warned && (this.t * 1.5) % 1 > 0.68; // two thirds on, one third off
    if (dark !== this.dark) { this.dark = dark; this.stale = true; }
    if (this.title) { const p = captionPhase(this.title.style, this.title.t, this.title.length); if (p !== this.title.phase) { this.title.phase = p; this.stale = true; } }
    if (this.shout) { const p = bannerPhase(this.net ? 'network' : this.look.style, this.shout.t, this.shout.length); if (p !== this.shout.phase) { this.shout.phase = p; this.stale = true; } }
    if (this.cues.version !== this.seenCues) { this.seenCues = this.cues.version; this.stale = true; }
    if (this.hud.sign !== this.sign || this.hud.captions !== this.spoken || this.hud.asking !== this.asking) { this.sign = this.hud.sign; this.spoken = this.hud.captions; this.asking = this.hud.asking; this.stale = true; }
    if (this.reader.open && (this.sign || g.over)) this.reader.away();
    this.reader.frame();
    const { reader } = this, paper = reader.up && !this.sign;
    if (paper !== this.held) { this.held = paper; this.stale = true; }
    if (this.stale) this.sheet.draw((c) => this.paint(c, spec));
    const own = this.sign ? null : this.own; // a game's own writing steps back under a title as well
    let fresh = !!own;
    if (own && this.every) { fresh = this.t + 1e-6 >= this.due; if (fresh) this.due = Math.max(this.t, this.due) + this.every; }
    if (this.stale || fresh || paper) this.sheet.send(own, g.time, { keep: this.every > 0, fresh, under: paper ? (c) => reader.paint(c) : null });
    if (this.hud.small && !this.sign) { // the title screen's small line keeps clear of all this at once, and within half a second of what a game draws itself
      const look = !!own && this.t - this.looked > 0.5;
      if (look) { this.looked = this.t; this.blocks = this.sheet.busy(); }
      if (look || this.stale) this.hud.corner(own ? [...this.taken, ...this.blocks] : this.taken);
    }
    this.stale = false;
  }
  end(): void { this.reader.drop(); this.sheet.draw(() => undefined); this.sheet.send(null, 0); this.hud.clear(); }

  /** The network's graphics are on: by the game's style, or on this board only. */
  private get net(): boolean { return this.look.style === 'network' || (this.boardNow !== null && this.boardLook === 'network'); }
  /** Writes everything. Where there is not enough room for all of it at once, `relief` lets the running order step back, then the name, the readings, the whole board; speech, banners and stamps stay. */
  private paint(c: Ink, spec: import('../camera/index.ts').StampSpec | null, relief = 0): void {
    const model = this.g.engine.view.model, poor = model.tape ? Math.min(1, Math.max(0, (2.6 - model.tape.luma) / 0.75)) : 0, fill: Paint = poor > 0.05 ? { shimmer: poor } : WHITE;
    const corner = spec ? spec.corner ?? STAMP[spec.style].corner : null, { held } = this, board = relief > 3 || held ? null : this.boardNow, { net } = this, title = relief > 1 || held ? null : this.title, gauges = relief > 2 || held ? [] : this.gauges.filter((x) => !x.mute); // while a sheet is read, only date and speech at its foot stay
    if (this.sign) { // a title or the results lie over the picture: only the deck's own sign stays, so that nothing is written on top of anything
      if (model.tape) romText(c, STAMP.camcorder.size, this.sign, W - EDGE.x, EDGE.top, { fill, right: true });
      return;
    }
    // Everything at the top stacks up in one of two columns, so nothing lies on anything else; `reach` is how far they come towards the middle, `low` the last free line at the foot.
    const { film } = this, cockpit = this.cockpit && !held, head = cockpit ? PRINT.top + PRINT.high + 9 : EDGE.top, taken: Rect[] = (this.taken = []), take = (what: string, x0: number, y0: number, x1: number, y1: number): void => { if (x1 > x0 && y1 > y0) taken.push({ what, x0, y0, x1, y1 }); };
    const top = { left: head, right: head }, reach = { from: EDGE.x, to: W - EDGE.x }, takes = (right: boolean, wide: number): void => { if (right) reach.to = Math.min(reach.to, W - EDGE.x - wide); else reach.from = Math.max(reach.from, EDGE.x + wide); };
    // While a name stands at the bottom, captioners put speech on the very first lines, above the faces; a question at the bottom counts too.
    // Only where a board or a banner has that place it goes right above the name. What the boxes would half cover steps back meanwhile.
    const { rows } = this.cues, speaks = rows.length > 0 && this.hud.captions, first = speaks && !cockpit && (this.asking || (!film && !!title && !board && !this.shout)), box = film ? { from: 46, to: W - 46 } : cueReach(rows), hidden = (right: boolean, wide: number): boolean => first && (right ? box.to > W - EDGE.x - wide : box.from < EDGE.x + wide);
    let low = H - 40;
    if (spec) {
      const { size: { rom, dx }, pitch } = STAMP[spec.style], n = this.rows.length * pitch, wide = Math.max(0, ...this.rows.map((r) => r.length)) * rom.w * dx, high = corner![0] === 't', right = corner![1] === 'r';
      const off = held ? high || speaks : high && hidden(right, wide);
      if (!off) paintStamp(c, spec.style, this.rows, corner!, fill);
      const x = right ? W - EDGE.x - wide : EDGE.x, y = high ? top[right ? 'right' : 'left'] : H - EDGE.bottom - n; if (!off) take('stamp', x, y, x + wide, y + n);
      if (high) { top[right ? 'right' : 'left'] += n + 4; takes(right, wide); } else if (!off) low = Math.min(low, H - EDGE.bottom - n - 4);
    }
    if (spec?.style === 'camcorder') { // the machine's own state, in the corner the date leaves free
      const side = corner === 'tr' ? 'left' : 'right', right = side === 'right', x = right ? W - EDGE.x : EDGE.x, y = top[side], size = STAMP.camcorder.size, time = counter(this.g.time), wide = time.length * size.rom.w * size.dx, off = held || hidden(right, wide);
      if (off) { /* covered by speech */ } else if (this.playback) romText(c, size, 'PLAY ▶', x, y, { fill, right });
      else { const w = romText(c, size, 'REC', right ? x : x + size.rom.w * size.dx * 1.55, y, { fill, right }), dot = size.rom.w * size.dx; romText(c, size, '●', right ? x - w - dot * 1.55 : x, y, { fill: '#f0241c' }); }
      if (!off) romText(c, size, time, x, y + STAMP.camcorder.pitch, { fill, right });
      takes(right, wide); if (!off) take('state', right ? x - wide : x, y, right ? x : x + wide, y + STAMP.camcorder.pitch * 2);
      top[side] += STAMP.camcorder.pitch * 2 + 4;
    }
    // A sports network keeps the foot of the picture free for closed captions once somebody has spoken: sign and speed stand above them.
    const bug = Math.min(this.cues.version && this.hud.captions ? 372 : H - 42, corner === 'br' ? low - 4 : H);
    if (board) {
      const car = this.boardLook === 'race', mirror = car && corner === 'br', foot = car ? 434 : bug - 27, fast = board.speed !== undefined && !board.replay && (car || !title), heard = !!this.cues.version && this.hud.captions && !film;
      if (fast && (car || low < H - 40)) low = Math.min(low, foot - (car ? 62 : 48)); // speech and names stand above the speed
      const floor = relief ? 0 : (title ? captionTop(title.style, low, title.title, title.sub) - 6 : low) - (heard ? cueHeight(2) + 6 : 0), used = paintBoard(c, board, this.boardLook, { left: top.left, right: top.right, foot: fast ? foot : null, dark: this.dark, floor, mirror });
      take('left', 40, top.left, used.from, used.left - 6); take('right', used.to, top.right, W - 40, used.right - 6); if (fast) take('speed', mirror ? 40 : car ? 330 : 430, foot - (car ? 52 : 42), mirror ? 300 : W - 40, foot + (car ? 8 : 4));
      top.left = used.left; top.right = used.right; reach.from = Math.max(reach.from, used.from); reach.to = Math.min(reach.to, used.to);
    }
    if (net && !held && !title && !(board?.replay && !this.look.letters)) { paintBug(c, this.look.letters, bug); take('bug', 410, bug - 21, W - 40, bug + 6); } // without letters it says LIVE, which a replay is not
    if (net) { if (!board?.replay && !hidden(false, 160)) for (const x of gauges) { const to = paintReading(c, x, x, top.left, this.dark); reach.from = Math.max(reach.from, to); take('reading', 40, top.left, to, top.left + READING_PITCH - 1); top.left += READING_PITCH; } }
    else {
      const right = top.left > top.right, side = right ? 'right' : 'left';
      if (!hidden(right, 150)) for (const x of gauges) {
        if (!(x.hot && this.dark)) takes(right, paintGauge(c, x, x, right ? W - EDGE.x : EDGE.x, top[side], right, fill));
        take('gauge', right ? reach.to : 40, top[side], right ? W - 40 : reach.from, top[side] + GAUGE_PITCH - 1); top[side] += GAUGE_PITCH;
      }
    }
    const line = film && !cockpit ? (low < H - 40 ? low - 5 : PRINT.bottom) : null; // where the subtitles of a film stand; names keep above them, whether anybody speaks or not
    if (line) low = line - PRINT.high - 18;
    if (title) paintCaption(c, title.style, { title: title.title, sub: title.sub, station: title.style === 'network' ? this.look.letters : this.look.station }, title.phase, low);
    if (title) take('name', 24, captionTop(title.style, low, title.title, title.sub), W - 24, Math.min(low, 440));
    // Where people speak at all, their place is kept free, or the title screen's line would hop about between two sentences.
    if (film) {
      const foot = this.asking ? null : line, y = foot === null ? PRINT.top : foot - PRINT.high;
      if (speaks) paintSubtitles(c, rows, this.cues.aside, foot);
      if (this.hud.captions && (this.cues.version || cockpit)) take(speaks ? 'speech' : 'place', box.from, y, box.to, y + PRINT.high + 4);
    } else if (speaks) {
      const high = cueHeight(rows.length), over = title && !first ? captionTop(title.style, low, title.title, title.sub) - 6 : low, foot = first || over - high < 150 ? CUES_TOP + high : over;
      paintCues(c, rows, foot); take('speech', box.from, foot - high, box.to, foot);
    }
    if (!film && this.cues.version && this.hud.captions) take('place', 70, low - cueHeight(2), W - 70, low);
    const shout = held ? null : this.shout, place = shout ? paintBanner(c, net ? 'network' : this.look.style, shout.text, shout.color, shout.phase, { ...reach, top: head, beside: top.left > top.right ? { from: reach.from + 8, to: W - EDGE.x, top: top.right + 4 } : { from: EDGE.x, to: reach.to - 8, top: top.left + 4 }, below: Math.min(Math.max(top.left, top.right) + 6, 240) }) : null;
    if (place) taken.push({ ...place, what: 'banner' });
    if (relief < 4 && clash(taken)) { c.clearRect(0, 0, W, H); this.paint(c, spec, relief + 1); return; }
    const sheet = this.reader.area(); if (sheet) taken.push(sheet);
    this.hud.brief = held && speaks;
    // Goal and messages go below all that, on the side with more room.
    const right = top.left > 200 && top.left > top.right;
    this.hud.side(right, Math.max(place ? place.y1 + 4 : 0, Math.min(right ? top.right : top.left, 226)) / H);
  }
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
    const seen = this.g.cam.inFrame(head);
    return !seen || (!this.film && seen.size * 0.24 < 0.05);
  }
}
