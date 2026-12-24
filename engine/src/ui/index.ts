import type { Done, Game, Person, UiPart } from '../contract.ts';
import { Assets } from '../core/assets.ts';
import { fail, options } from '../core/errors.ts';
import { type Board, paintBoard, readBoard } from './board.ts';
import { captionLength, captionPhase, type CaptionStyle, paintCaption } from './captions.ts';
import { cueHeight, Cues, paintCues } from './cues.ts';
import { GAUGE_PITCH, type GaugeSpec, MOST, paintGauge, reading } from './gauges.ts';
import { mic } from './mic.ts';
import { checkActions, Hud } from './hud.ts';
import { H, type Ink, type Paint, romText, W, WHITE } from './lettering.ts';
import { DISPLAY } from './rom.ts';
import { Sheet } from './sheet.ts';
import { counter, EDGE, paintStamp, STAMP, stampRows } from './stamps.ts';
import { lookOf } from './style.ts';

export type { Board, BoardRow } from './board.ts';
export type { CaptionStyle } from './captions.ts';

Assets.loader('font', async (item, get) => {
  const face = new FontFace(item.data?.family ?? item.id, await get(Object.keys(item.files)[0]), { weight: '1 1000' });
  document.fonts.add(await face.load());
  return face;
});

interface Shown { style: CaptionStyle; title: string; sub: string; length: number; t: number; phase: number; done: boolean }

/** Everything written on the screen: in the picture, where the tape softens it, and over it, where the player needs it sharp. */
export class Ui implements UiPart {
  readonly hud: Hud;
  private g: Game;
  private sheet: Sheet;
  private cues = new Cues();
  private seenCues = 0;
  private title: Shown | null = null;
  private gauges: (GaugeSpec & { text: string; share: number | null; hot: boolean })[] = [];
  private board: (() => Board | null) | null = null;
  private boardNow: Board | null = null;
  private boardKey = '';
  private own: ((c: Ink, time: number) => void) | null = null;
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
    this.g = g;
    this.sheet = new Sheet(g.engine.device, g.engine.view.recorder.titles);
    this.hud = Hud.of(g.engine.canvas, g.input);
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
    if (!ids.length || ids.length > 6) fail('ui.ask', `there are ${ids.length} answers`, "give one to six: g.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }).");
    for (const k of ids) if (typeof choices[k] !== 'string' || !choices[k]) fail('ui.ask', `answer "${k}" has no text`, `write ${k}: 'What the player reads'.`);
    if (this.g.demo) { // nobody is there to answer on the title screen: the autopilot does, or it answers itself after reading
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
    const v = options('ui.caption', o, { style: 'news|cops|documentary|race|home?', seconds: 'positive?' });
    if (this.title) this.title.done = true;
    const c: Shown = { style: v.style ?? lookOf(this.g).caption, title: title.trim(), sub: sub.trim(), length: v.seconds ?? captionLength(title, sub), t: 0, phase: -1, done: false };
    this.title = c; this.stale = true;
    return { get done() { return c.done; } };
  }
  subtitle(text: string, o: { who?: string; seconds?: number } = {}): void {
    if (typeof text !== 'string') fail('ui.subtitle', `the text is ${typeof text}`, "g.ui.subtitle('Did you hear that?', { who: 'Owen' }).");
    const v = options('ui.subtitle', o, { who: 'string?', seconds: 'positive?' });
    if (text.trim()) this.cues.add(text, { ...v, unclear: this.unclear(v.who) });
  }
  gauge(id: string, read: (() => string | number) | null, o: { label?: string; bar?: boolean; warn?: (v: number) => boolean } = {}): void {
    const v = options('ui.gauge', o, { label: 'string?', bar: 'boolean?', warn: 'function?' }), at = this.gauges.findIndex((x) => x.id === id);
    this.stale = true;
    if (read === null) { if (at >= 0) this.gauges.splice(at, 1); return; }
    if (typeof read !== 'function') fail('ui.gauge', `the reading of "${id}" is ${typeof read}`, `give a function that is asked every picture: g.ui.gauge('${id}', () => ${JSON.stringify(read) ?? '1'}).`);
    if (at < 0 && this.gauges.length >= MOST) fail('ui.gauge', `there are already ${MOST} readings: ${this.gauges.map((x) => x.id).join(', ')}`, `take one away first: g.ui.gauge('${this.gauges[0].id}', null).`);
    const made = { id, read, ...v, text: '', share: null, hot: false };
    if (at >= 0) this.gauges[at] = made; else this.gauges.push(made);
  }
  /** Motorsport graphics: running order, lap, position, time, speed. Asked ten times a second; null takes them away. */
  race(read: (() => Board | null) | null): void {
    if (read !== null && typeof read !== 'function') fail('ui.race', `the board is ${typeof read}`, "give a function: g.ui.race(() => ({ lap: [3, 12], rows: [{ place: 1, name: 'Mori' }] })), or null.");
    this.board = read; this.boardNow = null; this.boardKey = ''; this.poll = 0; this.stale = true;
  }
  draw(fn: ((c: OffscreenCanvasRenderingContext2D, time: number) => void) | null): void {
    if (fn !== null && typeof fn !== 'function') fail('ui.draw', `got ${typeof fn}`, 'pass a function: g.ui.draw((c, time) => { ... }), or null to stop.');
    this.own = fn; this.stale = true;
  }

  // ---- by the clock -------------------------------------------------------------------------------------------------
  step(dt: number): void {
    this.t += dt;
    this.cues.step(dt);
    if (this.title) { this.title.t += dt; if (this.title.t >= this.title.length) { this.title.done = true; this.title = null; this.stale = true; } }
    if (this.robot && (this.robot.left -= dt) <= 0) this.settle!(this.robot.pick);
    if (!this.g.demo) { this.hud.step(dt); this.hud.thumbs?.step(dt, this.g, this.foes); }
  }
  frame(): void {
    const { g } = this, spec = (g.cam as any).stampSpec as import('../camera/index.ts').StampSpec | null;
    if (--this.poll < 0) { // clocks and running orders: ten times a second is as often as anyone can read them
      this.poll = Math.max(0, Math.round(g.engine.view.model.rate / 10) - 1);
      const rows = spec ? stampRows(spec.style, g.sky.time, { lines: spec.lines?.(), lights: this.siren }) : [], key = spec ? `${spec.style}${spec.corner}${rows.join('|')}${spec.style === 'camcorder' ? counter(g.time) : ''}${g.engine.view.model.id}` : '';
      if (key !== this.rowKey) { this.rows = rows; this.rowKey = key; this.stale = true; }
      if (this.board) { const b = this.board(), k = b ? JSON.stringify(b) : ''; if (k !== this.boardKey) { this.boardNow = b && readBoard(b); this.boardKey = k; this.stale = true; } }
    }
    let warned = false;
    for (const x of this.gauges) {
      const r = reading(x, x.read());
      if (r.text !== x.text || r.share !== x.share || r.hot !== x.hot) { x.text = r.text; x.share = r.share; x.hot = r.hot; this.stale = true; }
      warned ||= x.hot;
    }
    const dark = warned && (this.t * 1.5) % 1 > 0.68; // two thirds on, one third off
    if (dark !== this.dark) { this.dark = dark; this.stale = true; }
    if (this.title) { const p = captionPhase(this.title.style, this.title.t, this.title.length); if (p !== this.title.phase) { this.title.phase = p; this.stale = true; } }
    if (this.cues.version !== this.seenCues) { this.seenCues = this.cues.version; this.stale = true; }
    if (this.hud.sign !== this.sign || this.hud.captions !== this.spoken || this.hud.asking !== this.asking) { this.sign = this.hud.sign; this.spoken = this.hud.captions; this.asking = this.hud.asking; this.stale = true; }
    if (this.stale) { this.sheet.draw((c) => this.paint(c, spec)); }
    const own = this.sign ? null : this.own; // a game's own writing steps back under a title as well
    if (this.stale || own) this.sheet.send(own, g.time);
    this.stale = false;
  }
  end(): void { this.sheet.draw(() => undefined); this.sheet.send(null, 0); this.hud.clear(); }

  private paint(c: Ink, spec: import('../camera/index.ts').StampSpec | null): void {
    const model = this.g.engine.view.model, poor = model.tape ? Math.min(1, Math.max(0, (2.6 - model.tape.luma) / 0.75)) : 0, fill: Paint = poor > 0.05 ? { shimmer: poor } : WHITE;
    const corner = spec ? spec.corner ?? STAMP[spec.style].corner : null, board = this.boardNow;
    if (this.sign) { // a title or the results lie over the picture: only the deck's own sign stays, so that nothing is written on top of anything
      if (model.tape) romText(c, STAMP.camcorder.size, this.sign, W - EDGE.x, EDGE.top, { fill, right: true });
      return;
    }
    // Everything at the top stacks up in one of two columns, so nothing lies on anything else; `low` is the last free line at the foot.
    const top = { left: EDGE.top, right: EDGE.top };
    let low = H - 40;
    if (spec) { const n = paintStamp(c, spec.style, this.rows, corner!, fill); if (corner![0] === 'b') low = H - EDGE.bottom - n - 4; else top[corner === 'tl' ? 'left' : 'right'] += n + 4; }
    if (spec?.style === 'camcorder') { // the machine's own state, in the corner the date leaves free
      const side = corner === 'tr' ? 'left' : 'right', right = side === 'right', x = right ? W - EDGE.x : EDGE.x, y = top[side], size = STAMP.camcorder.size;
      if (this.g.demo) romText(c, size, 'PLAY ▶', x, y, { fill, right });
      else { const w = romText(c, size, 'REC', right ? x : x + size.rom.w * size.dx * 1.55, y, { fill, right }), dot = size.rom.w * size.dx; romText(c, size, '●', right ? x - w - dot * 1.55 : x, y, { fill: '#f0241c' }); }
      romText(c, size, counter(this.g.time), x, y + STAMP.camcorder.pitch, { fill, right });
      top[side] += STAMP.camcorder.pitch * 2 + 4;
    }
    if (board) { const used = paintBoard(c, board, top.left, top.right); top.left = used.left; top.right = used.right; if (board.speed !== undefined) low = Math.min(low, 372); }
    const right = top.left > top.right;
    this.gauges.forEach((x, i) => { if (!(x.hot && this.dark)) paintGauge(c, x, x, right ? W - EDGE.x : EDGE.x, top[right ? 'right' : 'left'] + i * GAUGE_PITCH, right, fill); });
    top[right ? 'right' : 'left'] += this.gauges.length * GAUGE_PITCH;
    this.hud.side(top.left > 200 && top.left > top.right, Math.min(top.left > 200 && top.left > top.right ? top.right : top.left, 200) / H);
    if (this.title) paintCaption(c, this.title.style, { title: this.title.title, sub: this.title.sub, station: lookOf(this.g).station }, this.title.phase, low);
    // Captioners moved speech to the top while a name stood at the bottom; a question at the bottom counts too.
    if (this.cues.rows.length && this.hud.captions) paintCues(c, this.cues.rows, this.title || this.asking ? 112 + cueHeight(this.cues.rows.length) : low);
  }
  /** Blue lights on the player's car, for the police recorder's L. */
  private get siren(): boolean | undefined { return this.peek('player')?.vehicle?.siren; }
  /** A part of the engine only if the game uses it already. */
  private peek(name: string): any { return (this.g as any).made?.get?.(name); }
  /** Can a viewer tell who speaks? Only when that person is in the picture, close enough to see the lips. */
  private unclear(who: string | undefined): boolean {
    if (!who) return false;
    const p = (this.peek('people')?.all as readonly any[] | undefined)?.find?.((x) => x.name === who);
    if (!p) return true;
    const head = p.position.clone(); head.y += 1.6;
    const seen = this.g.cam.inFrame(head);
    return !seen || seen.size * 0.24 < 0.05;
  }
}
