import type { Game, Genre, MenuRow, PageEnd, PagePainter, Results } from '../contract.ts';
import { aboutOf } from '../core/about.ts';
import { actionsOf } from '../core/game.ts';
import { shapeOf } from '../camera/frame.ts';
import { playersOf } from '../core/seats.ts';
import { pageScreen, type Stage } from '../core/loading.ts';
import { CardGone, crowded, report } from '../core/report.ts';
import type { Past, Phase, Screens, Session } from '../core/session.ts';
import { type Way, waysFor } from '../core/together.ts';
import { type Kind, languageName, show, tongue, width } from '../core/tongue.ts';
import { lacks } from './lettering.ts';
import { sure } from '../input/menu.ts';
import { type ActionDef, actionGlyphs, actionsIn, CALLED, controlsMenu, createMenu, fitPicture, fittings, gamepads, glyph, type Input, keepAwake, type Menu, type MenuItem, type MenuOptions, MODE, type Mode, NAMED, presets, PS, setsOf, watched } from '../input/index.ts';
import { art, tally, type Card, endingOf, escape, plain } from './art.ts';
import { iconOf } from '../input/icons.ts';
import { type Ended, Reel, takesOf } from '../hub/attract.ts';
import type { Scene } from '../core/session.ts';
import type { Assist, ToggleItem } from '../input/menu.ts';
import { badge } from './captions.ts';
import { Clicks } from './clicks.ts';
import { FreeCamera } from './free.ts';
import { separateHands } from './hands.ts';
import { Hud, keepTogether, ownPress, spoken } from './hud.ts';
import { Couch, wayWords } from './join.ts';
import { mic } from './mic.ts';
import { checkScreens, Drawn, rowsOf, type Where } from './own-pages.ts';
import { type Page, pagesOf } from './pages.ts';
import { romSVG } from './rom.ts';
import { servicePages } from './service.ts';
import { Still } from './still.ts';
import { lookOf } from './style.ts';
import { readIn } from './told.ts';
import { planTouch, Thumbs, type TouchPlan } from './thumbs.ts';
import { PAGE, Turns } from './turns.ts';

/** One of the game's sets of controls, and the mode it counts in; null where it is the only one. */
interface ControlSet { genre: Genre; mode: Mode | null }
/** What the engine listens for in every game, wanted or not: that the packer has seen it read says nothing. */
const LISTENS = new Set(['jump', 'aim', 'grenade', 'interact', 'zoom']);
/** What every game of a kind has, for a set the demo has not come to yet. The first one is asked for in every step, as soon as somebody walks, drives or flies. */
const MAIN: Record<Genre, readonly string[]> = {
  walk: ['move', 'look', 'run', 'crouch', 'jump', 'light'], shooter: ['move', 'look', 'fire', 'aim', 'reload', 'crouch', 'sprint'], camera: ['move', 'look', 'zoom', 'run', 'light'],
  drive: ['steer', 'throttle', 'brake', 'handbrake', 'headlights', 'horn'], fly: ['stick', 'throttle', 'rudder', 'flaps', 'airbrake', 'gear'], none: [],
};
const div = (cls: string, html = ''): HTMLElement => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
const nextFrame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r));
/** One of the engine's own texts for the page, in the player's language. */
const own = (text: string): string => escape(show('engine', text));
/** A name in the middle of an English sentence begins small; in other languages it stays as their list has it. */
const english = (): boolean => tongue.lang === tongue.own, amid = (t: string): string => (english() ? t.replace(/^(The|A|An) /, (w) => w.toLowerCase()) : t);
/** Keys that move through a menu or belong to the browser; every other one starts the game. */
const QUIET = /^(Arrow|Key[WASD]$|Enter$|NumpadEnter$|Space$|Escape$|Backspace$|Tab$|Shift|Control|Alt|Meta|OS|CapsLock|F\d|Audio|Media|Volume|PrintScreen|ContextMenu|Page)/;
/** What the line on the running demo names: these start the game even while the card is away. */
const START = /^(Enter|NumpadEnter|Space)$/;
/** Seconds without a hand after which nothing lies on the picture of a scene that is only watched. */
const ALONE = 3;
/** Pad buttons that belong to the menu: cross, circle and the d-pad. */
const MENU_BUTTONS = new Set([0, 1, 12, 13, 14, 15]), CREATE = 8, OPTIONS = 9;
/** Why a pause has come that nobody asked for. */
const WHY: Partial<Record<Input<any>['pauseReason'], string>> = { controller: 'The controller is gone.', hidden: 'You were away.' };
/** Seconds the results answer nothing: whoever was still mashing a button when it ended has not chosen anything. */
const DEAF = 0.4;

/** Between pages that stand beside each other: what was in the hands on the last one, for the first prompts of the next. */
const HAND = 'gecam:hand';

/** Loading, title, how to play, settings, credits, pause and results: the deck the tape is played on. */
export class GameScreens implements Screens {
  private s: Session;
  private hud: Hud;
  private stage: HTMLElement;
  private canvas: HTMLCanvasElement;
  private input: Input<any>;
  private hands: ReturnType<typeof separateHands>;
  private look: ReturnType<typeof lookOf>;
  private still!: Still;
  /** Holds every screen; the picture shows through. */
  private layer = div('screens');
  private veil = div('veil');
  private thumbs: Thumbs | null = null;
  private stack: Menu[] = [];
  private screen: HTMLElement | null = null;
  private main: Menu | null = null;
  private phase: Phase = 'loading';
  private busy = false;
  private resting = false;
  private readonly couch: Couch;
  private mouseReady = false;
  /** Esc is down right now. */
  private escape = false;
  private pads: { down: boolean[]; tilt: boolean; pair: boolean }[] = [];
  /** The title card and the scenes take turns; `woken`: the press that brought the card back must not move through the menu as well. */
  private turns = new Turns();
  private woken = false;
  /** The scenes of the title, and which of them is on: since when on the run's clock, and who wants to know how it ends (`window.attract.play`). */
  readonly reel: Reel;
  private clip: { from: number; over: number; done: ((e: Ended) => void) | null } | null = null;
  /** A scene stands behind the card and has not been shown yet; the next one is being built; the text of a page still rolls; and for how long the page that is open may stand untouched. */
  private fresh = true; private building = false; private rolls = false; private stands = PAGE;
  /** So long a page of the title may stand untouched, at least: ours, or what the game says. */
  private leaves = PAGE;
  /** Nothing over the picture but what the camera itself writes, or not even that: ?noui and ?noui=all, for whoever films the game. */
  private readonly bare = /[?&]noui(?:=(\w*))?/.exec(location.search)?.slice(0, 2).map((x) => x ?? '')[1] ?? null;
  /** Where this game stands beside others: `<meta name="gecam:home" content="../">` in its page. The title then has the way back to them. */
  private readonly home = document.querySelector<HTMLMetaElement>('meta[name="gecam:home"]')?.content ?? '';
  private asleep: (() => void) | null = null;
  private clicks = new Clicks();
  private odd: string | null = null;

  constructor(s: Session, stage: HTMLElement, canvas: HTMLCanvasElement) {
    this.s = s; this.stage = stage; this.canvas = canvas; checkScreens(s.spec.screens, s.spec); const all = setsOf(s.spec.controls); this.bystander = watched(s.spec.controls) && !Object.keys(s.spec.actions ?? {}).length; this.sets = all.map((genre) => ({ genre, mode: all.length > 1 ? MODE[genre] : null }));
    this.hands = separateHands(s); this.hands.robot.knows(s.assets.source.made?.reads ?? []); this.input = this.hands.real; if (this.home) try { const was = sessionStorage.getItem(HAND); if (was === 'pad' || was === 'kbm' || was === 'touch') this.input.signal(was, 1, true); } catch { /* a page that may keep nothing */ } this.couch = new Couch(s, this.input, () => this.hands.demo);
    this.look = lookOf({ spec: s.spec }); this.reel = new Reel(takesOf(s.spec, s.assets.source.scenes));
    this.hud = Hud.of(canvas, this.input); if (this.bare !== null) { this.hud.bare = this.bare === 'all' ? 'all' : 'most'; const css = document.createElement('style'); css.textContent = '#stage,#stage *{cursor:none!important}#stage>:not(canvas,.veil){display:none!important}'; document.head.append(css); }
    this.takes();
    stage.dataset['style'] = this.look.style; stage.dataset['phase'] = 'loading'; if (!english()) stage.dataset['words'] = 'told'; if (lacks('broadcast', languageName(tongue.lang))) stage.dataset['face'] = 'device';
    stage.append(this.layer, tongue.guide(this.veil));
    this.veil.classList.add('on'); // until the title stands the page's own screen lies over all this (core/loading.ts)
    this.sign('PLAY ▶'); this.hud.onPause = (by) => this.couch.stop(by); this.hud.onSound = (w) => this.sound(w);
    this.controls(null);
    mic.chosen = s.settings.value.microphone;
    // A phone's own Back on the title: closes the page that is open, or leads where Escape does.
    if (this.home) this.input.on('away', (why) => { if (why === 'back' && this.phase === 'title') this.stack.at(-1)?.back(); });
    // The touch layer arranges itself on the same events: measure after it.
    const later = (): void => { requestAnimationFrame(() => this.fit()); };
    addEventListener('resize', later); let filled = s.settings.value.picture;
    s.settings.watch((p) => {
      this.hud.captions = p.captions; canvas.style.filter = p.brightness === 1 ? '' : this.gamma(p.brightness);
      if (p.picture !== filled) { filled = p.picture; this.controls(this.known()); this.fit(true); }
    }); this.fit(true);
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) this.left = true; this.full(); });
    // Whoever closes the page, or puts it away, while his last place is still being built has not lost it: nothing has gone wrong so far.
    document.addEventListener('visibilitychange', () => this.s.lastPlace.away(document.visibilityState === 'hidden')); addEventListener('pagehide', () => this.s.lastPlace.away(true));
    addEventListener('keydown', (e) => { if (e.code === 'Escape') this.escape = true; }, true); addEventListener('keyup', (e) => { if (e.code === 'Escape') this.escape = false; }, true); addEventListener('blur', () => { this.escape = false; });
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (this.turns.away) { if (!START.test(e.code)) this.wake(); return; }
      this.wake(); if (!QUIET.test(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) this.any();
    });
    // A hand on the mouse, not a table that shakes: some pixels within a moment.
    let moved = 0, then = 0;
    addEventListener('mousemove', (e) => { if (e.timeStamp - then > 400) moved = 0; then = e.timeStamp; moved += Math.abs(e.movementX) + Math.abs(e.movementY); if (moved > 5) this.wake(); });
    addEventListener('wheel', () => this.wake(), { passive: true });
    if (this.bystander) for (const t of ['pointerdown', 'pointermove'] as const) stage.addEventListener(t, () => { this.unmoved = 0; }, true);
    // A press that began on another screen does not start the game either.
    let pressed: HTMLElement | null = null;
    stage.addEventListener('pointerdown', () => { pressed = this.turns.away ? null : this.screen; this.wake(); }, true);
    stage.addEventListener('click', (e) => { if (pressed === this.screen && !(e.target as Element).closest('.menu-item, button, a')) this.any(); });
    this.hand = this.input.device; this.input.on('device', (d) => { this.hand = d; later(); if (this.phase === 'title') this.dressTitle(); if (d === 'touch' && document.pointerLockElement) document.exitPointerLock(); });
    this.input.on('bindings', () => { this.page?.again(); if (this.phase === 'title') this.dressTitle(); }); this.input.on('pad', (p) => { if (p.connected) this.layer.querySelector('.pause .why')?.remove(); }); // it is back
    this.input.on('settings', (c) => { if (this.phase === 'title') this.dressTitle(); if (('touchAutoThrottle' in c || 'touchAutoGears' in c) && this.phase !== 'loading') this.controls(this.known()); });
  }

  /** What is made for one engine: another one has taken over, or this is the first. */
  takes(): void { this.still = new Still(this.s.engine); if (this.fitted) { this.fitted = ''; this.fit(true); } }
  /** Comes to a run that somebody plays already. */
  joins(): void { this.hands.demo = false; this.show('play'); }

  // ---- what the session calls -----------------------------------------------------------------------------------------
  loading(share: number | null, stage: Stage = 'things', of = 0): void | Promise<void> { return share === null ? pageScreen()?.stage(stage) : void pageScreen()?.stage(stage, share * (of || 100), of || 100, of ? 'of' : ''); }
  /** Where the next demo begins. At first behind the card there may be a picture of the game's own, which is no scene: the first of those is built when the card has stood long enough. */
  scene(): Scene { const behind = this.s.spec.screens?.behind; this.fresh = !behind || !!this.reel.want; return this.fresh ? this.reel.scene() : this.reel.sceneOf({ name: '', seconds: 0, ...behind }); }
  show(phase: Phase): void {
    const was = this.phase;
    this.phase = phase; this.stage.dataset['phase'] = phase;
    if (phase === 'title' && was === 'title' && (this.main || this.couch.page)) { this.page?.again(); return; } // the next demo began behind the title: whoever is in a menu stays there, and a title drawn by the game is drawn for that one
    this.closeAll();
    if (phase === 'play') {
      const others = this.s.round?.part.players.length ?? 1; this.hud.scores = others > 1 ? others : 0;
      // Several play with inputs of their own; this one works the menus.
      this.sign(null); this.still.stop(); this.rest(this.couch.on && !this.couch.shares); this.hud.show(true); this.lift(true); // also for whoever starts a run on the session itself, as the command line does
      if (was !== 'pause') { if (was !== 'loading') (this.s.run as any).cam?.glitch?.(0.8, 0.45); this.controls(this.known()); }
      this.mouse(); this.asleep ??= keepAwake(); mic.rest(false);
      return;
    }
    this.rest(true); this.hud.show(false); mic.rest();
    if (phase === 'title') { this.asleep?.(); this.asleep = null; this.lift(); this.title(); }
    else if (phase === 'pause') { if (this.hud.writes) this.s.engine.retake(4 * this.s.engine.turns); this.still.start(); this.pause(); } // the page says the goal itself: the still picture is taken without it, and tape needs a few pictures to forget what was written
    else if (phase === 'over') { this.input.idleSeconds = 0; this.sign('STOP ■'); this.results(this.s.result!); } // the two minutes until the title comes back begin here: who only watched the end sees how it went
  }
  /** In a round of 52in1 the world goes on behind this menu, and nothing in it ends or begins anything: that is the hub's. */
  menu(): void {
    if (this.stack.length) return; this.rest(true); this.hud.show(false);
    const m = this.open({ className: 'pause', items: [{ id: 'resume', label: 'Resume', onSelect: () => m.close() }, { id: 'settings', label: 'Settings', onSelect: () => this.settings() }] }), close = m.close;
    m.close = () => { close(); if (this.phase === 'play') { this.hud.show(true); this.rest(false); } };
  }
  /** The round is over: the hub shows how it went, and here nothing moves any more. */
  done(): void { if (this.phase === 'play') { this.closeAll(); this.rest(true); this.hud.show(false); } this.asleep?.(); this.asleep = null; mic.rest(); }
  /** Nobody plays, and there is nothing to press but what opens the menus: a scene that is only watched. */
  private readonly bystander: boolean;
  /** Seconds in which no hand has touched it: then a phone's pause button and the pointer of a mouse leave the picture alone, and the first touch brings them back. */
  private unmoved = 0;
  /** The game's sets of controls, and the mode each counts in; null for the only one of a game with one. */
  private readonly sets: readonly ControlSet[];
  /** The one in the player's hands. */
  private get set(): ControlSet { const now = this.input.playMode, { sets } = this; return sets.find((x) => x.mode === now) ?? sets[0]; }
  /** Actions the game reads that no control on a phone reaches: `gecam test` asks. Also those of its own that it has read only later on, in the test run it was packed after. */
  get lostOnPhones(): string[] { const { spec } = this.s, own = Object.keys(spec.actions ?? {}), far = waysFor(spec).some((w) => w.where === 'shared-world'); return [...new Set(this.sets.flatMap((s) => { const heard = this.known(s, true); return this.plan(s, new Set([...this.known(s, false, far), ...own.filter((a) => heard.has(a))])).lost; }))]; }
  /** What a phone shows for a set. Of one the game has not come to yet nothing is known, so it gets the genre's usual buttons. */
  private plan(s: ControlSet, asked: ReadonlySet<string> | null, o: { throttleByItself?: boolean; shiftByHand?: boolean } = {}): TouchPlan {
    const { spec } = this.s, all = actionsOf(spec), actions = s.mode ? actionsIn(all, s.mode) : all;
    return planTouch(s.genre, actions, !asked?.size || (s.mode && !asked.has(MAIN[s.genre][0])) ? null : asked, { own: Object.keys(spec.actions ?? {}).filter((a) => a in actions), ...o });
  }
  /** What the game has read so far, in the demo and in the player's own runs. The menus' own actions say nothing about it: with them, a game that has read nothing yet would lose all its buttons. */
  private known(s: ControlSet = this.set, heard = false, far = !!this.s.run?.follows): Set<string> {
    const { robot, demo } = this.hands, { mode } = s, { made } = this;
    const out = new Set((mode ? [...robot.askedIn(mode, heard), ...this.input.askedIn(mode, heard)] : [robot, ...(demo ? [] : [this.input])].flatMap((i) => [...i.asked, ...(heard ? i.heard : [])])).filter((a) => !/^(ui[A-Z]\w*|pause)$/.test(a)));
    if (out.size && made?.get?.('weapons')?.grenades) out.add('grenade'); // only as long as he carries one
    // `far`: where the rules run on another copy, nobody notices here what they read. All that the game has added or described itself counts as read then, and of what is ready-made whatever the packer has seen it read. What the engine reads itself it reads here as well.
    // But of an aircraft only what this one has: the packer may have seen another.
    if (out.size && far) { const has = (s.genre === 'fly' ? fittings(this.craft) : {}) as Record<string, string | null>; for (const a of Object.keys(this.s.spec.actions ?? {})) out.add(a); for (const a of mode ? robot.askedIn(mode, true) : robot.heard) if (!LISTENS.has(a) && has[a] !== null) out.add(a); }
    return out;
  }
  /** Which actions the touch controls on the glass were chosen from, and for which mode and craft. */
  private planned = '';
  private laid = '';
  /** The parts of the run as whoever sits here has them: in a shared world the first player is often somebody else. */
  private get made(): any { const run = this.s.run as any; return (run?.seats?.find((x: any) => x.where === 'here')?.g ?? run)?.made; }
  /** The aircraft he flies, or else the one that waits for him; of several the first who has one, and those who sit here before all others. */
  private get craft(): any { const all: any[] = this.s.run ? [...playersOf(this.s.run)].sort((a, b) => Number(b.here) - Number(a.here)) : []; return [...all.map((p) => p.vehicle), ...all.flatMap((p) => [...(p.boarding?.keys() ?? [])])].find((v) => v?.flight) ?? null; }
  private get seat(): string { return `${this.set.mode} ${this.set.genre === 'fly' ? this.craft?.id : ''}`; }
  /** A few buttons are named after what they do in this aircraft: a jet has other brakes than a bush plane. */
  private christen(): void {
    if (!this.sets.some((s) => s.genre === 'fly')) return;
    const own = this.s.spec.actions ?? {}, ids = [...this.input.idsIn('plane'), ...this.input.idsIn(null)];
    for (const [name, label] of Object.entries(fittings(this.craft))) { const id = ids.find((x) => x === name || x === `${name}@plane`); if (label && id && !(name in own)) { const a = this.input.need(id, null, 'how to play'); a.def = { ...a.def, label }; } }
  }
  /** Whoever has chosen in the settings how much an aircraft helps gets that in every one he takes, and so does everybody who plays at this device; until then it is as the game has made it. */
  private help(): void {
    const { flyingHelp } = this.input.settings; if (!this.s.run) return;
    for (const p of playersOf(this.s.run) as readonly any[]) { if (!p.here) continue; if (p.vehicle?.flight) this.helpIn(p.vehicle, flyingHelp); if (flyingHelp === 'game' && p.boarding) for (const v of p.boarding.keys()) if (this.helped.has(v)) this.helpIn(v, flyingHelp); } // also in one he has got out of: the switch shows how that one is
  }
  private helpIn(v: any, how: 'game' | 'on' | 'off'): void { const h = this.helped.get(v), own = h && v.assist === h.to ? h.own : v.assist, to = how === 'game' ? own : how === 'on' ? 'gentle' : 'expert'; if (how === 'game') this.helped.delete(v); else if (!h || h.to !== to || h.own !== own) this.helped.set(v, { own, to }); if (v.assist !== to) v.assist = to; }
  /** As the game wants them, and what the player has chosen in its place: "Back to normal" goes back to `own`, however often he has changed his mind, and a game that has set it anew meanwhile has its last word. */
  private readonly helped = new WeakMap<object, { own: unknown; to: string }>();
  frame(dt: number): void {
    if (this.page && this.phase === this.s.phase && !this.busy && !/ (?:away|covered)\b/.test(this.screen!.className)) this.page.step(dt); // nobody draws what nobody sees
    this.hud.dev = this.phase === 'play' && this.s.dev.marked; this.tell(dt); this.couch.watch();
    if (this.phase === 'play' && !this.hands.demo) { this.help(); void this.further; if (!this.told && !this.s.round && !this.s.scene && !this.s.dev.marked && this.s.run.time > 0.1 && !(this.s.run as any).made?.get('player')?.frozen) { this.told = true; dispatchEvent(new Event('52in1:playing')); } } // hub:play-start in the head: from here on somebody plays
    if (this.phase === 'play' && this.input.device === 'touch') { // out of the car: other buttons at once, whatever a finger still holds
      const known = this.known(); if (this.laid !== this.seat || (this.planned !== [...known].join() && !this.thumbs?.held)) this.controls(known);
    }
    if (this.hands.demo) this.input.update(Math.min(dt, 0.1)); // the session looks after the demo's own hands
    if (this.bystander) { this.unmoved = this.phase === 'play' ? this.unmoved + dt : 0; this.stage.classList.toggle('alone', this.unmoved > ALONE); }
    if (this.phase === 'title' && this.couch.page) { this.couch.page.frame(dt); return; }
    if (this.phase === 'title') {
      this.watchPads();
      if (this.woken) { this.woken = false; this.main?.model.focus('play'); }
      if (this.main) this.takeTurns(dt); // not under a page that stands in its place, as when a group is asked from where it goes on
      this.reach(); if (this.main && this.input.unsupportedPad !== this.odd) this.dressTitle();
    }
    this.still.frame(dt); if (this.phase === 'pause') this.couch.seek(this.layer);
    if (this.phase === 'over' && !this.s.round && this.input.idleSeconds > 120) void this.go(true); // nobody is there any more: play the title again. A paused run waits as long as it takes, and in a round he waits for the others
    { const { mouse } = this.couch, on = this.phase === 'play' && !this.hud.asking && !this.watched && (mouse?.needsClick || (!!mouse?.needsDrag && 'drag')), hud = this.hud.of(mouse); if (hud !== this.clicked) { if (this.clicked) this.clicked.clicks = false; this.clicked = hud; } hud.clicks = on; }
  }

  // ---- screens ----------------------------------------------------------------------------------------------------------
  private title(): void {
    const { idle, between, pages = PAGE } = this.s.spec.attract ?? {}; this.turns = this.bare === null ? new Turns(idle, between) : new Turns(0); this.stands = this.leaves = pages; this.sign('PLAY ▶'); const name = show('title', this.s.spec.title);
    this.page = this.paints('title'); this.screen = tongue.guide(div(`screen title${this.page ? ' own' : ''}`, `${this.page ? '' : art(this.look.style, this.card(name, show('subtitle', this.s.spec.subtitle ?? ''), []))}<div class="attract${plain(this.look.style, name)}" style="--s:${Math.max(0.66, Math.min(1, 21 / width(name))).toFixed(2)}"><b>${escape(name)}</b><span class="press"></span></div>`));
    if (this.page) this.screen.prepend(this.page.el); const foot = div('foot'); foot.dataset['noswipe'] = ''; this.screen.append(foot); this.layer.append(this.screen); this.rows(foot); this.finish(this.screen);
  }
  /** The rows at the foot of the title. They hang on what is in the hands: nobody shares a piece of glass. */
  private rows(foot: HTMLElement): void {
    this.onGlass = this.input.device === 'touch';
    // For several at this device, one line for each way. How to play with others elsewhere is not our business: the page around the game starts that.
    const ways = this.couch.ways, first = ways.length ? 'way0' : this.manual()[0]?.id ?? 'settings', least = Math.max(2, Math.min(...ways.map((w) => w.min))), most = Math.max(...ways.map((w) => w.max));
    // By the browser's own Back where he came from there: else its next Back would lead into this game again.
    const leave = (): false => {
      const bare = (a: string): string => a.split(/[?#]/)[0]!, back = new URL(this.home, location.href), asked = new URLSearchParams(location.search).get('lang'); if (asked) back.searchParams.set('lang', asked); /* the page he came from had named the language, and gets it back, also where this game has not got it */ const to = back.href; try { sessionStorage.setItem(HAND, this.input.device); } catch { /* then its prompts begin as they always do */ }
      if (document.referrer && bare(document.referrer) === bare(to) && history.length > 1) history.go(-1 - (history.state?.deep ?? 0)); else location.href = to; return false; // past the steps a phone's Back is caught with (input/touch.ts)
    };
    this.main = this.open({ className: 'title-menu', root: foot, onBack: this.home ? leave : () => false, items: [
      { id: 'play', label: 'Play', onSelect: () => this.first() },
      ...(this.s.lastPlace.now ? [this.sure('new', 'From the start', () => this.anew())] : []),
      ...(ways.length > 2 ? [{ id: 'way0', label: `${least < most ? `${least} to ` : ''}${most} players`, onSelect: () => this.which(ways) }] : ways.map((w, i) => ({ id: `way${i}`, label: wayWords(w, ways), onSelect: () => this.join(w) }))),
      ...this.manual(), ...this.extra('title'),
      { id: 'settings', label: 'Settings', onSelect: () => this.settings() },
      { id: 'credits', label: 'Credits', onSelect: () => this.credits() },
      ...(tongue.languages.length > 1 && !tongue.asked ? [{ id: 'language', label: 'Language', onSelect: () => this.languages() }] : []), // named in the address, it is the page around the game that has the menu for it
      ...(this.home ? [{ id: 'home', label: 'Other games', onSelect: leave }] : []),
    ] });
    // From the wide first rows "down" means the next one, and then the first of the small ones, whatever lies nearest.
    const model = this.main.model, move = model.move.bind(model), next: Record<string, string> = this.s.lastPlace.now ? { play: 'new', new: first } : { play: first };
    model.move = (dir, boxes) => { const to = dir === 'down' ? next[model.current.id] : undefined; if (to) model.focus(to); else move(dir, boxes); };
    this.dressTitle();
  }
  private onGlass = false;
  /** What the input has said he holds. Of a finger it says so once that has left the glass: rows that are exchanged under it never hear its click. */
  private hand: Input<any>['device'];
  /** Somebody has put a controller beside his tablet, or a finger on his laptop: other rows, and the one he was on has the focus again. */
  private reach(): void {
    if (!this.main || this.stack.length > 1 || this.hand !== this.input.device || this.onGlass === (this.hand === 'touch')) return; const { id } = this.main.model.current, foot = this.screen!.querySelector<HTMLElement>('.foot')!; this.main.close(); this.rows(foot);
    if (this.main.model.items.some((i) => i.id === id)) this.main.model.focus(id); this.finish(this.screen!);
  }
  /** More ways than the title has room for have a page of their own. */
  private which(ways: readonly Way[]): void { const m = this.open({ title: 'Several players', className: 'page', items: [...ways.map((w, i) => ({ id: `way${i}`, label: wayWords(w, ways), onSelect: () => this.join(w) })), { id: 'back', label: 'Back', onSelect: () => m.close() }] }); }
  private join(way: Way): void { if (this.busy) return; this.closeAll(); this.couch.ask(way, { root: this.layer, sound: (w) => this.sound(w), start: () => this.seated(way), back: () => this.title() }); }
  /** They have their seats. Where they have been together before, so many and in this way, they may go on from there. */
  private seated(way: Way): void {
    const { now } = this.s.placeOf(this.s.table), strange = this.s.unreadable, away = (): false => { this.couch.leave(); this.closeAll(); this.title(); return false; }; if (!now && !strange) { void this.go(false); return; }
    const from = (): void => { if (strange) this.s.saved.agree(); const p = this.s.goesOn(true); void (p ? this.go(false, p.from, p.seed, p.past) : this.go(false)); }, anew = (): void => { if (strange) this.s.anew(); void this.go(false); };
    const row = (id: string, label: string, then: () => void): MenuItem => (strange ? this.sure(id, label, then) : { id, label, onSelect: then }); // over something that nobody can read only when they have said so twice
    this.open({ title: strange ? 'This save cannot be read' : wayWords(way, this.couch.ways), className: 'page', onBack: away, items: [...(now ? [row('on', tongue.line('From {place}', { place: amid(now.name) }), from)] : []), this.sure('new', 'From the start', anew), ...(strange ? [{ id: 'back', label: 'Back', onSelect: () => void away() }] : [])] });
  }

  /** "Press X to start", or to go on from where he was, with whatever the player holds. */
  private dressTitle(): void {
    const row = this.main?.el.querySelector<HTMLElement>('[data-id="play"]');
    if (!row) return;
    const touch = this.input.device === 'touch';
    if (!row.querySelector('.press')) { const p = document.createElement('span'); p.className = 'press'; row.append(p); }
    const at = this.s.lastPlace.now, says = this.over ? (touch ? 'This save cannot be read. Tap again to replace it' : 'This save cannot be read. Press {uiAccept} again to replace it')
      : at ? tongue.line(touch ? 'Go on from {place}' : 'Press {uiAccept} to go on from {place}', { place: amid(at.name) }) : touch ? 'Tap to start' : 'Press {uiAccept} to start';
    for (const p of this.screen!.querySelectorAll('.press')) p.innerHTML = own(says).replace(/\{uiAccept\}([\p{Po}\p{Pe}]*)/u, (_, sign: string) => (sign ? `<span class="with">${actionGlyphs(this.input, 'uiAccept')}${sign}</span>` : actionGlyphs(this.input, 'uiAccept'))); // a comma stays at the button
    const odd = (this.odd = this.input.unsupportedPad);
    this.screen?.querySelector('.odd')?.remove();
    if (odd) this.screen?.append(div('odd', own(tongue.line('The browser does not know this controller: {name}', { name: odd.replace(/\s*\(.*$/, '') }))));
  }

  /** Somebody touched something: the card comes back at once, if it was away, and stays long enough to read the menu. */
  private wake(): void { if (this.phase === 'title' && this.turns.wake()) { this.woken = true; this.cut('stopped'); this.turn(true); } }
  /** The card, a scene, the card, the next scene. */
  private takeTurns(dt: number): void {
    const { run, stuck } = this.s, c = this.clip, t = run.time; // `stuck`: there is no scene any more, and the card stays or comes back, for the menu is on it
    if (c && run.over && c.over < 0) c.over = t;
    const how = !c ? null : stuck || t - c.from >= this.reel.now.seconds ? 'ended' : c.over >= 0 && t - c.over >= 2 ? 'over' : null, cue = this.turns.step(dt, { page: this.stack.length > 1 ? this.stands : 0, reading: this.rolls, ready: this.fresh && !run.over, building: this.building || stuck || this.s.phase !== 'title', ended: !!how }); this.rolls = false; this.stands = this.leaves;
    if (cue === 'card') { this.cut(how ?? 'ended'); this.turn(false); } else if (cue === 'clip') this.shows(null); else if (cue === 'build') { if (!this.s.assets.coming) void this.build(); /* the picture would be dark until everything is here */ } else if (cue === 'close') { if (this.input.rebinding) { this.input.cancelRebind(); this.turns.wake(); } else for (const m of this.stack.slice(1).reverse()) m.close(); } // first the question for a new button is taken back, or the next press would be its answer
  }
  /** The card goes, and what stands behind it is a scene from now on. */
  private shows(done: ((e: Ended) => void) | null): void { this.fresh = false; this.held?.(); this.clip = { from: this.s.run.time, over: -1, done }; this.turn(false); }
  /** The scene is over. */
  private cut(how: Ended['how']): void { const c = this.clip; this.clip = null; c?.done?.({ clip: this.reel.now.name, how, seconds: Math.round((this.s.run.time - c.from) * 10) / 10 }); }
  /** Lets a world go on that was held where its scene begins. */
  private held: (() => void) | null = null;
  /** The next scene is built behind the card and stands there, like a tape in pause, until the card goes. */
  private async build(): Promise<void> {
    this.building = true; this.held = null; this.reel.want = this.reel.next(); if (this.bare !== null) this.veil.classList.add('on'); const stands = await this.s.fadeTo(() => this.s.begin(true)); this.building = false; if (this.bare !== null && stands !== false) this.lift(true); if (this.bare !== null || stands === false) return; // the player has not waited for it: he is in his own run
    if (this.phase !== 'title' || this.busy) return; const e = this.s.engine, was = e.still, owes = e as unknown as { pictureDebt: number }; if (!this.turns.away) this.sign('PAUSE ❚');
    // Once the exposure has settled nobody draws the world again and again of which nothing moves: the deck shows its last picture, as in every pause, and that shivers. Film has its grain and its gate, and no deck.
    let live = this.look.style === 'film' ? Infinity : 45; e.still = () => { if (live > 0) live--; if (live > 0) return; owes.pictureDebt = 0; if (!this.still.on) this.rests(); }; this.held = () => { this.held = null; this.still.stop(); if (this.s.engine === e && !this.busy) e.still = was; };
  }
  /** `window.attract.play`: this scene now, from whatever screen, the same every time. Answers when it is over, or when somebody has asked for another one, also while its world is still being built. */
  private asks = 0;
  async play(name: unknown): Promise<Ended> {
    if (this.s.round) throw new Error('This page plays a round of 52in1, and has no title to show scenes on.'); const take = this.reel.named(name);
    this.cut('stopped'); this.veil.classList.remove('blue'); this.veil.innerHTML = ''; this.veil.classList.add('on'); // at once: whoever films has begun already
    const mine = ++this.asks, gone: Ended = { clip: take.name, how: 'stopped', seconds: 0 }; while (this.busy || this.building) { await nextFrame(); if (mine !== this.asks) return gone; }
    this.reel.want = take; await this.go(true); if (mine !== this.asks) return gone; if (this.s.phase !== 'title') throw new Error(`"${take.name}" could not be built.`);
    this.turns.go(); return new Promise((done) => this.shows(done));
  }
  /** The card leaves the picture to the demo or comes back over it, with a dip in the tracking like a tape that is touched. */
  private turn(now: boolean): void {
    const { away } = this.turns;
    this.screen?.classList.toggle('away', away); this.screen?.classList.toggle('now', now);
    this.sign(away ? null : 'PLAY ▶'); // alone, the recording shows everything that is written on it
    this.hud.small = away ? this.screen!.querySelector<HTMLElement>('.attract') : null; // and the small line finds itself a free corner
    if (away) this.main?.model.focus('play'); // the menu is out of sight: the button has to do what the line says
    if (!now && this.look.style !== 'film') (this.s.run as any).cam?.glitch?.(0.75, 0.5);
  }

  /** The rules and the buttons, on the title and in the pause: who has forgotten a button need not give up the run for it. Where nobody plays and nothing is told there is no such page. */
  private manual(): MenuItem[] { return !this.bystander || this.s.spec.help?.length ? [{ id: 'how', label: this.bystander ? 'About' : 'How to play', onSelect: () => this.how() }] : []; }
  private how(): void { this.sheet(this.bystander ? 'About' : 'How to play', () => this.helps(), 'how'); }
  /** The game's own words, and every button it has, for what is in the hands now: first those no other game has, for nobody can guess them. */
  private helps(): string {
    this.christen(); const spec = this.s.spec, touch = this.input.device === 'touch', two = this.sets.length > 1;
    const lines = (spec.help ?? []).map((l) => `<p>${spoken(this.couch.on ? this.s.run.seats.map((p) => p.input as Input<any>) : this.input, show('help', l))}</p>`).join(''); if (this.bystander) return `<div class="words">${lines}</div>`;
    const row = (g: string, t: string): string => `<div class="key"><span class="g">${g}</span><span>${t}</span></div>`;
    const label = (id: string): string => { const a = this.input.need(id, null, 'how to play'); return a.def.label ?? a.name; }, button = (id: string): string => escape(show('action', label(id)));
    const keysOf = (s: ControlSet, i = this.input): string => { const all = this.used(s), own = Object.keys(spec.actions ?? {}).flatMap((n) => all.filter((id) => id.split('@')[0] === n && this.ownAction(s, id))); return [...own, ...all.filter((id) => !own.includes(id))].map((id) => ({ g: actionGlyphs(i, id), id })).filter((x) => x.g).slice(0, two ? 8 : 12).map((x) => row(x.g, button(x.id))).join(''); };
    if (this.couch.on) return `<div class="words">${lines}</div><div class="keys two">${this.s.run.seats.map((p) => this.sets.map((s) => `<section><h3 style="color:${p.color}">${escape(show('who', p.name))}${two ? `, ${english() ? CALLED[s.mode!].toLowerCase() : own(CALLED[s.mode!])}` : ''}</h3>${keysOf(s, p.input)}</section>`).join('')).join('')}</div>`; // everybody finds his own keys
    const left = this.input.settings.touchSide === 'left', moves = (what: string): string => tongue.line(left ? 'Right thumb: {what}' : 'Left thumb: {what}', { what: english() ? what.toLowerCase() : what });
    const thumbsOf = (s: ControlSet): string => {
      // On the title nothing lies on the glass that says what this game has: the controls there are the usual ones of its kind, until somebody plays. So it is asked as it will be then, with all of its own that the packer has seen read.
      const mine = Object.keys(spec.actions ?? {}), p = two || this.phase === 'title' ? this.plan(s, new Set([...this.known(s), ...mine.filter((a) => this.known(s, true).has(a))]), { throttleByItself: this.input.settings.touchAutoThrottle }) : this.thumbs?.plan, at = (a: string): string => (s.mode && this.input.idsIn(s.mode).includes(`${a}@${s.mode}`) ? `${a}@${s.mode}` : a);
      return (p?.stick ? row(glyph('drag'), own(moves(label(at(p.stick))))) : '') + (p?.look ? row(glyph('drag'), own(left ? 'Left thumb: look around' : 'Right thumb: look around')) : '') + (p?.run ? row(glyph('swipeUp'), own('Push further: run')) : '') + (p?.rocker && p.rocker !== 'zoom' ? row(glyph('rocker+'), button(at(p.rocker))) : '')
        + (p?.buttons ?? []).map((b) => at(b.action)).map((id) => ({ id, pic: iconOf(id.split('@')[0]!, this.input.need(id, null, 'how to play').def) })).filter((b) => b.pic).slice(0, 2).map((b) => row(`<span class="touch-pic">${b.pic}</span>`, button(b.id))).join('');
    }, listOf = touch ? thumbsOf : keysOf, swipes = touch ? row(glyph('swipeRight'), own('Swipe messages away')) : '';
    return `<div class="words">${lines}</div>${two ? `<div class="keys two">${this.sets.map((s) => `<section><h3>${own(CALLED[s.mode!])}</h3>${listOf(s)}</section>`).join('')}</div>${swipes}` : `<div class="keys">${listOf(this.sets[0])}${swipes}</div>`}`;
  }
  /** Every button of a set, as lists show them: what one has to know first comes first, getting out last. */
  private idsOf(s: ControlSet): string[] { const order = Object.keys(presets[s.genre]()), at = (id: string): number => { const n = order.indexOf(id.split('@')[0]); return n < 0 ? 99 : n; }, all = this.input.idsIn(s.mode).sort((a, b) => at(a) - at(b)), out = all.filter((id) => id.startsWith('interact') && s.mode !== 'foot'); return [...all.filter((id) => !out.includes(id)), ...out]; }
  /** Has the game made this button itself, or given one that comes with its kind of controls a meaning of its own? */
  private ownAction(s: ControlSet, id: string): boolean { const n = id.split('@')[0]!, own = (this.s.spec.actions as Record<string, ActionDef> | undefined)?.[n]; return !!own && own.label !== (presets[s.genre]() as Record<string, ActionDef>)[n]?.label; }
  /** The buttons that do something in this game, for the lists: what it was packed with the knowledge of or has read by now, and the main ones of a set in which nobody has moved yet. */
  private used(s: ControlSet): string[] {
    const player = this.made?.get?.('player'), use = s.mode && s.mode !== 'foot' ? player?.boarding?.size : player?.usables?.length, known = this.known(s, true), still = !known.has(MAIN[s.genre][0]), none = fittings(this.craft) as Record<string, string | null>, byHand = player?.manual || this.s.choices?.rows.some((c) => c.id === 'gears' && c.value === 'hand'); // on the title the demo drives, always automatic: there what the player has chosen says it
    return (s.mode ? [...this.idsOf(s), ...this.input.idsIn(null)] : this.input.actionNames()).filter((id) => { const n = id.split('@')[0]; return n !== 'pause' && (known.has(n) || (/^shift(Up|Down)$/.test(n) && byHand) || (n === 'interact' ? !!use : still && MAIN[s.genre].includes(n) && (s.genre !== 'fly' || none[n] !== null))); });
  }
  /** What one can give another button: in a finished game, whose test run has listened to the end, what it reads, its own actions and the pause. While it is being made everything: it may still come to more. */
  private changeable(): Set<string> | undefined { const reads = this.s.assets.source.made?.reads; if (!reads?.length) return undefined; const all = this.sets.length > 1 ? [...this.sets.flatMap((s) => this.idsOf(s)), ...this.input.idsIn(null)] : this.input.actionNames(); return new Set(all.filter((id) => { const n = id.split('@')[0]!; return n === 'pause' || reads.includes(n) || this.sets.some((s) => this.ownAction(s, id) || this.used(s).includes(id)); })); }
  /** The game's own lines, and who has made what is in the library: names and licences, which stay in the words they were given in. */
  private credits(): void {
    const names = (this.s.spec.credits ?? []).map((l) => `<p>${escape(show('credits', l))}</p>`).join(''), library = this.s.assets.credits().map((l) => { const m = /^(.*): (.*?)( \([^()]*\))?$/.exec(l); return m ? `<p><small>${escape(m[1])}</small>${escape(m[2])}<nobr>${escape(m[3] ?? '')}</nobr></p>` : `<p>${escape(l)}</p>`; }).join('');
    const about = aboutOf(this.s.spec.about, this.s.assets.source.made).map((t) => `<h3>${escape(show('dev', t.title))}</h3>${t.lines.map((l) => `<p>${l.label ? `<small>${escape(show('dev', l.label))}</small>` : ''}${escape(show('dev', l.text))}</p>`).join('')}`).join('');
    this.sheet('Credits', () => `<div class="roll">${names}<div lang="en" dir="ltr">${library}</div>${about}<p>${escape(show('dev', 'Made with gecam (Apache 2.0) and three.js (MIT)'))}</p></div>`, 'credits');
  }
  /** The languages this page has, each called what it is called in itself. */
  private languages(): void { const m = this.open({ title: 'Language', className: 'page languages', items: [...tongue.languages.map((l) => ({ id: `lang-${l}`, label: languageName(l), onSelect: () => (l === tongue.lang ? m.close() : tongue.choose(l)) }))] }); if (tongue.languages.includes(tongue.lang)) m.model.focus(`lang-${tongue.lang}`); }
  /** A page to read, closed by any of the usual buttons. `html` is asked again when he takes something else into his hands, or has changed its buttons or their pictures. */
  private sheet(name: string, html: () => string, cls: string, heads?: Kind): void {
    const m = this.open({ title: name, heads, className: `sheet ${cls}`, items: [{ id: 'back', label: 'Back', onSelect: () => m.close() }] }), body = div('body', html()), holds = (): void => { for (const p of body.querySelectorAll<HTMLElement>('.words p')) keepTogether(p); }; holds();
    const anew = (): void => { const { scrollTop } = body; body.innerHTML = html(); holds(); body.scrollTop = scrollTop; }, off = (['device', 'bindings', 'settings'] as const).map((e) => this.input.on(e, anew)); let rolled = false;
    body.dataset['noswipe'] = '';
    m.el.querySelector('.menu-list')!.before(body);
    // Either stick, the arrows and the wheel turn the page; the menu itself has only one item. While there is more below the edge, the page says so.
    // Left alone, it rolls on by itself like the end of a film.
    let at = 0, rest = 0;
    const roll = this.input.addUi((dt) => {
      if (!m.isOpen) { roll(); for (const f of off) f(); return; }
      const y = this.input.vector('uiMove').y || this.input.vector('uiScroll').y; this.rolls = body.scrollHeight - body.clientHeight - body.scrollTop > parseFloat(getComputedStyle(body).fontSize) * 0.3; rolled ||= this.rolls; m.el.classList.toggle('more', this.rolls); // nobody is sent away before its last line
      if (!rolled) this.stands = Math.max(this.leaves, 2 * readIn(body.textContent!)); // twice as long as it takes to read
      if (Math.abs(at - body.scrollTop) > 2 || y) rest = 0; else rest += dt;
      at = Math.max(0, Math.min(body.scrollHeight - body.clientHeight, body.scrollTop + (at - Math.trunc(at)) + (y ? -y * 1.6 : rest > 2.5 ? 0.07 : 0) * dt * body.clientHeight)); body.scrollTop = at;
    });
  }

  private settings(at = ''): void { // by itself the first page there is
    this.book('Settings', at, (menu) => { if (this.phase === 'pause') this.help(); // what he has just put back counts here as well, not only when he flies on
      const flying = this.sets.some((x) => x.genre === 'fly') && this.craft?.assist;
      return pagesOf({ session: this.s, input: this.input, assists: this.assists(), holds: this.holds, halves: this.couch.halves, ...(flying ? { flying: flying === 'gentle' } : {}), fullscreen: (on) => void this.fullscreen(on), repaint: (anew) => (anew ? menu.anew() : menu.paint()), changeButtons: () => { this.christen(); const m = controlsMenu(this.input, { title: 'Buttons', root: this.layer, className: 'page', onSound: (w) => this.sound(w), only: this.changeable(), groups: this.sets.length > 1 ? [...this.sets.map((s) => ({ title: CALLED[s.mode!], ids: this.idsOf(s) })), { title: 'Always', ids: this.input.idsIn(null) }].filter((g) => g.ids.length) : undefined }); this.keep(m); const shut = m.close; m.close = () => { this.input.cancelRebind(); shut(); }; m.open(); } });
    });
  }
  /** What one does for a while in this game, crouching, aiming or running, and may hold a button for or press it once. */
  private get holds(): string[] {
    const { input } = this, touch = input.device === 'touch'; return ['crouch', 'steady', 'aim', 'run', 'sprint'].filter((n) => input.kindsOf(n).includes('button') /* a game may call a lever of its own that */ && this.sets.some((s) => { const known = this.known(s, true); return known.has(MAIN[s.genre][0]) ? known.has(n) : MAIN[s.genre].includes(n); }) && (touch ? this.sets.some((s) => this.plan(s, this.known(s)).buttons.some((b) => b.action === n)) : input.actionNames().includes(n) && input.controls(n).length > 0));
  }
  /** Full screen as the player wants it. Whoever has chosen it gets it again with the next run, unless he has left it by hand meanwhile. */
  private async fullscreen(on: boolean): Promise<void> {
    this.left = false; if (on) await this.input.fullscreen(); else if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    const is = !!document.fullscreenElement; if (is === on) this.s.settings.set('fullscreen', on); this.full(on && !is ? 'Your browser wants a key or a click for this: press Enter here.' : undefined);
  }
  /** Its row shows what the browser has really done. From a controller some of them refuse it. */
  private full(hint?: string): void { const m = this.stack.at(-1), row = m?.model.items.find((i) => i.id === 'fullscreen' && i.kind === 'toggle') as ToggleItem | undefined; if (row) { row.value = !!document.fullscreenElement; row.hint = hint; m!.paint(); } }
  private left = false;
  /** The dev mode: what whoever tries the game out may change about it (core/dev.ts), in the shape of a camcorder's service menu. */
  private service(at = 'tune'): void {
    const { s, hud } = this;
    this.book('SERVICE', at, (menu) => servicePages({
      session: s, input: this.input, repaint: (anew) => (anew ? menu.anew() : menu.paint()), go: (from, seed, past) => void this.go(false, from, seed, past), resume: () => s.pause(false), on: () => { s.one(); this.still.start(); },
      scenes: this.reel.names, scene: (name) => void this.play(name).catch(() => undefined), fly: () => { s.dev.byHand(); s.pause(false); this.flight = new FreeCamera(s, this.input, this.stage, () => { this.flight = null; s.pause(true); this.service('view'); }); },
      get bare() { return hud.bare !== null; }, set bare(on) { hud.bare = on ? 'most' : null; }, show: (title, text) => this.sheet(title, () => `<div class="words dev" lang="en" dir="ltr">${text.split('\n').map((l) => `<p>${escape(l)}</p>`).join('')}</div>`, 'how'),
    }));
  }
  private flight: FreeCamera | null = null;
  /** A menu of several pages with tabs. `make` gives them anew each time: they differ with the device in the hands, and with what has just been changed. `row`: where the focus goes. */
  private book(name: string, at: string, make: (menu: { paint(): void; anew(): void }) => Page[], row?: string): void {
    let menu: Menu; const open = (to: string, row?: string): void => { menu.close(); this.book(name, to, make, row); };
    const pages = make({ paint: () => { if (menu.isOpen) menu.paint(); }, anew: () => { if (this.stack.at(-1) === menu) open(page.id, menu.model.current.id); } }), n = Math.max(0, pages.findIndex((p) => p.id === at), at === 'buttons' ? pages.findIndex((p) => p.id === 'controls') : 0), page = pages[n], turn = (by: number): void => { this.sound('move'); open(pages[(n + by + pages.length) % pages.length].id); };
    menu = this.open({ title: name, className: `page p-${page.id}${name === 'SERVICE' ? ' service' : ''}`, kind: name === 'SERVICE' ? 'dev' : page.kind ?? 'engine', items: page.items }); if (name === 'SERVICE') menu.el.querySelector('h2')!.innerHTML = romSVG(`${show('dev', 'SERVICE')} ❚`, { edge: '#000' });
    const to = page.items.findIndex((i) => i.id === row && !i.disabled && !i.locked); if (to >= 0) { menu.model.index = to; menu.paint(); }
    if (this.s.store.refused && name === 'Settings') menu.el.querySelector('.menu-help')!.before(div('refused', own('This browser keeps nothing: settings last until you close the page.')));
    const sign = (by: number): string => actionGlyphs(this.input, by < 0 ? 'uiPrev' : 'uiNext'), turner = (by: number): string => (this.input.device === 'touch' ? '' : `<button data-turn="${by}" tabindex="-1">${sign(by)}</button>`);
    const tabs = div('tabs', `${turner(-1)}${pages.map((p) => `<button data-page="${p.id}" tabindex="-1" class="${p === page ? 'on' : ''}">${own(p.name)}</button>`).join('')}${turner(1)}`);
    tabs.dataset['noswipe'] = '';
    menu.el.querySelector('h2')!.after(tabs);
    tabs.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return; if (b.dataset['page'] && b.dataset['page'] !== page.id) { this.sound('move'); open(b.dataset['page']); } else if (b.dataset['turn']) turn(+b.dataset['turn']); });
    const watch = this.input.addUi(() => {
      if (!menu.isOpen) { watch(); dress(); for (const f of repaint) f(); return; }
      if (this.stack.at(-1) !== menu) return;
      if (this.input.pressed('uiNext')) turn(1); else if (this.input.pressed('uiPrev')) turn(-1);
    });
    const dress = this.input.on('device', () => { if (menu.isOpen && this.stack.at(-1) === menu) open(page.id, menu.model.current.id); }); // another device has other settings
    const repaint = (['settings', 'bindings'] as const).map((e) => this.input.on(e, () => { for (const b of tabs.querySelectorAll<HTMLElement>('[data-turn]')) b.innerHTML = sign(+b.dataset['turn']!); })); // the pictures of the buttons can be chosen on one of these pages
  }

  private pause(): void {
    const m = this.open({ className: 'pause', items: [
      { id: 'resume', label: 'Resume', onSelect: () => { this.couch.seek(this.layer); this.s.pause(false); } }, ...this.saves(), ...this.manual(), ...this.extra('pause'), { id: 'settings', label: 'Settings', onSelect: () => this.settings() },
      this.sure('restart', 'Restart', () => void this.go(false)), ...this.checkpoint(true), { id: 'dev', label: 'Dev mode', onSelect: () => this.service() }, this.sure('quit', 'Quit', () => void this.go(true)),
    ], onBack: () => this.s.pause(false) });
    const why = WHY[this.input.pauseReason]; this.input.pauseReason = 'button'; const told = this.couch.word() || (why ? `<p class="why">${own(why)}</p>` : ''), paint = this.s.spec.screens?.pause;
    if (!paint || told) m.el.prepend(div('deck', paint ? told : `${romSVG(`${show('engine', 'PAUSE')} ❚`, { edge: '#000' })}${told}${this.hud.aim ? `<p>${spoken(this.input, show('goal', this.hud.aim))}</p>` : ''}`)); // that a controller has gone is told on a page of the game's own as well
    if (paint) { m.el.classList.add('own'); this.lay(m, paint, '.deck, .menu-item, .menu-help button'); }
  }
  private results(r: Results): void {
    const counted = r.score !== undefined, { round } = this.s, others = round && round.part.players.length > 1 ? [show('engine', 'Waiting for the others')] : [];
    const title = r.title?.trim() || endingOf(this.look.style, r), t = counted ? tally(r.score!, round ? null : this.s.best) : null; this.page = this.paints('results', { won: r.won, title, lines: [...(r.lines ?? []).map(String).filter((l) => l.trim()), ...others], score: r.score ?? null, best: counted && !round ? this.s.best : null, record: !!t?.fresh && !this.s.dev.marked, players: r.players ?? [] });
    this.screen = tongue.guide(div(`screen results ${r.won ? 'won' : 'lost'}${this.page ? ' own' : ''}`, this.page ? '' : art(this.look.style, { ...this.card(r.title?.trim() ? show('end_title', r.title.trim()) : show('engine', endingOf(this.look.style, r)), '', [...(r.lines ?? []).map(String).filter((l) => l.trim()).slice(0, (counted ? 3 : 4) - others.length).map((l) => show('end_line', l)), ...others]), say: (l) => this.named(l), players: r.players, won: r.won, timed: r.timed, score: counted ? { ...tally(r.score!, round ? null : this.s.best), ...(this.s.dev.marked ? { fresh: false } : {}) } : undefined })));
    if (this.page) this.screen.append(this.page.el); const foot = div('foot'); this.screen.append(foot); this.layer.append(this.screen);
    if (round) { this.finish(this.screen); return; } // what comes next is the hub's
    const home = (): void => void this.go(true); this.open({ className: 'end-menu', root: foot, flick: this.screen, deaf: DEAF, onStart: () => {}, onBack: () => { home(); return false; }, items: [...(r.won ? [] : this.checkpoint(false)), !r.won && this.further ? this.sure('again', 'From the start', () => void this.go(false)) : { id: 'again', label: watched(this.s.spec.controls) ? 'Watch again' : 'Again', onSelect: () => void this.go(false) }, ...this.saves(), ...this.extra('results'), { id: 'title', label: 'Title', onSelect: home }] });
    this.finish(this.screen);
  }

  /** "Hold {grip} the next time": with the player's own button, as in all he is told. What is no action stays as it is written, and so does what cannot be meant, as `{jump.up}`: its author hears of that, but the run is over, and no line takes the menu along. */
  private named(line: string): string {
    const all = this.couch.on ? this.s.run.seats.map((p) => p.input as Input<any>) : this.input; let html = '', from = 0;
    for (const { 0: tag, 1: id, index } of line.matchAll(NAMED)) { html += escape(line.slice(from, index)); from = index + tag.length; let word = escape(tag); if (this.input.typeOf(id!)) try { word = spoken(all, tag); } catch (e) { reportError(e); } html += word; }
    return html + escape(line.slice(from));
  }
  /** The line at the foot that says what the machine makes of the game. */
  private tell(dt: number): void {
    const { readings } = this.s; if (!readings.on) { this.line?.remove(); this.line = null; return; } if (!this.line) this.stage.append((this.line = div('readings')));
    if ((this.due -= dt) > 0) return; this.due = 0.5; this.line.innerHTML = romSVG(readings.text, { edge: '#000' });
  }
  private line: HTMLElement | null = null; private due = 0;

  // ---- parts of screens ---------------------------------------------------------------------------------------------------
  private card(title: string, sub: string, lines: readonly string[]): Card { const { camera, date } = this.s.spec; return { title, sub, lines, date: date ?? '', machine: typeof camera === 'object' ? camera.id : camera ?? 'vhs', station: this.look.station, letters: this.look.letters }; }
  /** The page the game draws itself: a card in place of ours. */
  private page: Drawn | null = null;
  private paints(which: 'title' | 'results', end?: PageEnd): Drawn | null { const own = this.s.spec.screens?.[which]; return own ? this.painted(own, 'art drawn', () => this.screen?.querySelectorAll('.foot .menu-item') ?? [], end) : null; }
  private painted(paint: PagePainter<any>, cls: string, rows: () => Iterable<Element>, end?: PageEnd): Drawn { return new Drawn({ paint: (c, p) => paint(c, p, ...this.game), input: this.input, rows, notch: () => this.thumbs?.touch.safeArea() ?? { top: 0, right: 0, bottom: 0, left: 0 }, end }, cls); }
  /** What the game draws lies under a menu for as long as that is open. */
  private lay(m: Menu, paint: PagePainter<any>, rows: string): void { const page = this.painted(paint, 'drawn', () => m.el.querySelectorAll(rows)), off = this.input.addUi((dt) => { if (m.isOpen) page.step(dt); else { off(); page.drop(); } }); m.el.prepend(page.el); }
  /** What a game's own functions are given: the run behind the page, and its state. */
  private get game(): [g: Game, s: any] { return this.s.world as [Game, any]; }
  /** What the game says for a row of its own. A mistake in there is told, and takes no menu along: without one nobody gets out of a pause, or into the game. */
  private answer<T>(what: T | ((g: Game, s: any) => T)): T | null { try { return typeof what === 'function' ? (what as (g: Game, s: any) => T)(...this.game) : what; } catch (e) { reportError(e); return null; } }
  /** The rows a game has added to this menu. */
  private extra(menu: Where): MenuItem[] {
    return this.s.round ? [] : rowsOf(this.s.spec, menu).flatMap(([id, r]): MenuItem[] => {
      const label = String(this.answer(r.label) || ''); if (!label.trim()) return []; const act = (): void => this.opens(r, label, menu), item: MenuItem = r.sure ? sure(this.input, `own-${id}`, label, act) : { id: `own-${id}`, label, onSelect: act }; item.words = 'use'; return [item];
    });
  }
  private opens(r: MenuRow<any>, label: string, menu: Where): void {
    if (r.read) { const lines = this.answer(r.read); if (lines) this.sheet(label, () => `<div class="words">${[lines].flat().map(String).map((l) => `<p>${this.named(show('help', l))}</p>`).join('')}</div>`, 'how', 'use'); }
    else if (r.draw) { const m = this.open({ className: 'sheet drawn', items: [{ id: 'back', label: 'Back', onSelect: () => m.close() }] }); this.lay(m, r.draw, '.menu-help button'); }
    else { let to; try { to = r.go!(...this.game); } catch (e) { reportError(e); return; } if (to && typeof to === 'object') { if (menu === 'title') { if (!this.agrees()) return; this.s.anew(); this.couch.leave(); } /* from the pause or the results all who play go on together */ void this.go(false, to.from ?? {}); } else if (menu === 'pause') this.s.pause(false); }
  }
  /** Lettering that has to be measured or painted: long titles and long endings shrink until they fit, the station gets its sign. */
  private finish(el: HTMLElement): void {
    if (this.page) { this.page.step(0); this.tall = true; this.sign(this.word); return; } // what the deck writes into the corner would lie in a picture that is none of ours
    const all = el.querySelector<HTMLElement>('.art')!, foot = el.querySelector('.foot'), wide = this.hud.shape === 'wide'; all.style.removeProperty('--u');
    const fits = (h: HTMLElement): boolean => [h, ...h.querySelectorAll<HTMLElement>('.row')].every((e) => e.scrollWidth <= e.clientWidth + 1); // each row by itself: the box with its padding does not notice a line that runs through the padding into the frame
    const card = all.getBoundingClientRect(), u = card.height / 100, body = all.querySelector('.paper, .group') ?? all.lastElementChild ?? all, end = wide && foot ? foot.getBoundingClientRect().top + parseFloat(getComputedStyle(foot).paddingTop) - u : card.bottom - u;
    for (let size = 1; size > 0.5; size -= 0.04) {
      if (size < 1) all.style.setProperty('--u', `${(u * size).toFixed(2)}px`);
      for (const h of all.querySelectorAll<HTMLElement>('h1')) {
        h.classList.remove('broken'); for (let k = 1; k > 0.4; k -= 0.04) { h.style.setProperty('--k', k.toFixed(2)); if (fits(h)) break; }
        if (!fits(h)) { h.classList.add('broken'); h.style.setProperty('--k', '0.7'); } // one word that is longer than its label
      }
      const r = body.getBoundingClientRect(); if (r.bottom <= end && r.top >= card.top + u * 2) break; // some stand on the menu and grow upwards
    }
    const r = body.getBoundingClientRect(), { box: b, on } = this.hud, k = b.h / on.H; if (!el.classList.contains('away')) this.tall = [r, foot?.querySelector('.menu-item')?.getBoundingClientRect()].some((r) => r && r.top < b.y + (on.top + 31) * k && r.right > b.x + (on.right - 126) * k); this.sign(this.word); // where the deck's sign stands; labels lie a little crooked
    const c = el.querySelector<HTMLCanvasElement>('canvas.sign');
    if (c) { const p = c.getContext('2d')!; p.clearRect(0, 0, 360, 360); badge(p as any, 168, 164, 156, c.dataset['channel'] ?? '6'); }
  }
  /** Is there a checkpoint that is worth more than a restart? One made in the first moments of a run that began at the beginning is the beginning. */
  private get further(): boolean {
    const { checkpoint, run } = this.s; if (checkpoint !== this.point.at) this.point = { at: checkpoint, early: !!checkpoint && run.from === null && run.time < 3 };
    return !!checkpoint && !this.point.early;
  }
  private point: { at: unknown; early: boolean } = { at: null, early: false };
  /** "From Moose Bar": back to the last place the game has kept. In the middle of a run it asks once more. */
  private checkpoint(ask: boolean): MenuItem[] {
    const at = this.further ? this.s.checkpoint : null;
    if (!at) return [];
    const go = (): void => void this.go(false, at.data ?? {}, at.seed, at), label = tongue.line('From {place}', { place: amid(at.name) });
    return [ask ? this.sure('from', label, go) : { id: 'from', label, onSelect: go }];
  }
  /** What the deck writes into the corner of the picture: nothing while the recording speaks for itself, and nothing behind a title that already reaches up there, or a page that lies on it. */
  sign(word: string | null): void { this.word = word; const says = word && (this.tall || (this.hud.shape === 'portrait' && this.hud.whole && this.stack.length > 1)) ? ' ' : word; if (says === this.hud.sign) return; this.hud.sign = says; if (this.held && this.still.on) this.retake(); }
  private word: string | null = null;
  private tall = false;
  /** "Save clip", only where the browser can make one. */
  private saves(): MenuItem[] {
    const { clip } = this.s;
    if (!clip) return [];
    const item: MenuItem = { id: 'clip', label: 'Save clip', onSelect: () => {
      const say = (label: string, off: boolean): void => { item.label = label; item.disabled = off; this.stack.at(-1)?.paint(); };
      say('Saving...', true); // a page inside another one may be forbidden to hand out files, and nobody tells it so
      clip.save().then(() => say(self === top ? 'Clip saved' : 'Saved, if downloads work here', false), (e) => { console.warn(e); say('Could not save', false); });
    } };
    return [item];
  }
  /** Things that cannot be undone ask once more, in place. */
  private sure(id: string, label: string, then: () => void): MenuItem {
    let armed = false;
    const item: MenuItem = { id, label, onSelect: () => { if (armed) { then(); return; } armed = true; item.label = `${label}? Press again`; const m = this.stack.at(-1); m?.paint(); const off = this.input.addUi(() => { if (m?.isOpen && m.model.current === item) return; off(); armed = false; item.label = label; if (m?.isOpen) m.paint(); }); } };
    return item;
  }
  private open(o: MenuOptions): Menu { const m = ownPress(createMenu(this.input, { root: this.layer, onSound: (w) => this.sound(w), ...o })); this.keep(m); m.open(); return m; }
  private keep(m: Menu): void { const close = m.close.bind(m); m.close = () => { this.stack = this.stack.filter((x) => x !== m); close(); this.cover(); }; this.stack.push(m); this.cover(); }
  /** The title steps back while a page lies on it. */
  private cover(): void { this.screen?.classList.toggle('covered', this.stack.length > 1); if (this.screen) this.sign(this.word); }
  private closeAll(): void { this.couch.shut(); this.flight?.end(false); this.flight = null; for (const m of [...this.stack].reverse()) m.close(); this.main = null; this.page?.drop(); this.page = null; this.screen?.remove(); this.screen = null; this.tall = false; this.hud.small = null; }

  // ---- starting and stopping ------------------------------------------------------------------------------------------------
  /** Any other button on the title starts the game as well, unless a page lies on top of it. */
  private any(): void { if (this.phase === 'title' && this.main && this.stack.length === 1 && !this.turns.away && !this.turns.waking) { this.sound('select'); this.main.model.focus('play'); this.first(); } }
  private alone(): void { this.couch.leave(); void this.go(false); }
  /** What the large row of the title does, and any other button there: on from where he was, if there is such a place. Else a new game; and over something that nobody can read any more only when he has said so twice. */
  private first(): void {
    const strange = this.s.saved.unreadable, p = !strange || this.over ? this.s.goesOn() : null; if (p) { if (strange) this.s.saved.agree(); /* or nothing of this run would be kept, and nobody would say so */ this.couch.leave(); void this.go(false, p.from, p.seed, p.past); return; }
    if (this.agrees()) this.anew();
  }
  /** May a new game take the place of what is kept? Over something that nobody can read any more only when he has pressed the same row twice; moving on takes the question back. */
  private agrees(): boolean {
    if (!this.s.unreadable || this.over) return true; this.over = true; this.dressTitle();
    const m = this.main, id = m?.model.current.id, off = this.input.addUi(() => { if (this.over && m?.isOpen && m.model.current.id === id) return; off(); this.over = false; if (m?.isOpen) this.dressTitle(); }); return false;
  }
  private over = false;
  /** A new game in place of what was kept: he has agreed to it. Best scores and what the game has opened for good stay. */
  private anew(): void { this.s.anew(); this.alone(); }
  private watchPads(): void {
    const list = gamepads();
    let start = false, touched = false;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], before = this.pads[i], down = p ? p.buttons.map((b) => b.value > 0.5) : [], either = !!down[CREATE] || !!down[OPTIONS];
      const now = { down, tilt: !!p?.axes.some((a) => Math.abs(a) > 0.45), pair: either && (before?.pair || (!!down[CREATE] && !!down[OPTIONS])) };
      if (p && before) {
        // Create with Options opens 52in1's own bar: so either of them counts when it comes up, and only if it was down alone
        down.forEach((d, b) => { if (b === CREATE || b === OPTIONS ? !d && before.down[b] && !before.pair : d && !before.down[b] && b !== PS) { if (b) touched = true; if (!MENU_BUTTONS.has(b)) start = true; } }); // cross starts the game by itself
        if (now.tilt && !before.tilt) touched = true;
      }
      this.pads[i] = now;
    }
    if (start) this.any(); // before the card is woken: while it is away the first press only brings it back
    if (touched) this.wake();
  }
  /** A new run: with a player, or by itself on the title screen. `from` is what a checkpoint kept; without it the run starts at the beginning. */
  private async go(demo: boolean, from: unknown = null, seed?: number, past: Past | null = null): Promise<void> {
    if (this.busy || this.s.round) return; if (demo) this.couch.leave(); else if (this.s.settings.value.fullscreen && !this.left && !document.fullscreenElement) void this.input.fullscreen(); // in a round there is one world only, and when it is over nothing begins here any more
    this.busy = true; this.held = null; if (!demo) this.cut('stopped'); this.closeAll(); this.rest(true); this.still.stop(); this.hud.show(false);
    this.veil.innerHTML = `${demo ? '' : `<div class="standby">${romSVG(show('engine', 'STBY'))}</div>`}<div class="wait"></div>`; this.veil.classList.add('on'); this.stage.dataset['phase'] = 'loading'; const over = pageScreen()?.again(this.veil.querySelector<HTMLElement>('.wait')!, this.s.assets.waiting ? ['things'] : []);
    this.sign(demo ? 'PLAY ▶' : null);
    this.s.stop(); this.s.drop(); await nextFrame(); await nextFrame(); // the old loop has to end before a new one may start; and the title's next scene, if it is being built, does not come up any more
    try { if ((await this.s.begin(demo, seed, from, past)) !== false) this.s.loop(); } catch (e: any) { this.broken(e); throw e; } finally { this.busy = false; over?.(); }
  }
  private told = false;
  /** The game cannot go on. The page's own screen says so in plain words, with a report to copy; trying again loads the page afresh, but not in a round, which would not let it in any more. */
  broken(e: unknown): void {
    this.closeAll(); this.still.stop(); this.hud.show(false); this.sign(null); this.asleep?.(); this.asleep = null; mic.rest(); this.veil.innerHTML = ''; this.veil.classList.add('on'); if (document.pointerLockElement) document.exitPointerLock();
    this.s.halt(); this.s.lastPlace.fails(); this.rest(true); this.input.stopRumble(); // behind this page nothing runs on, and lamp, triggers and motors are given back
    const page = pageScreen(); page?.fail(e instanceof CardGone ? page.text['lost']! : `${page.text['broke']}${crowded(e) ? ` ${page.text['full']}` : ''}`, report(this.s, e), !this.s.round && !(globalThis as { AIHub?: { active: boolean } }).AIHub?.active);
  }
  /** Recordings start with a cut; the title may come up softly. */
  private lift(cut = false): void { this.veil.classList.toggle('cut', cut); this.veil.classList.remove('on'); }
  /** While a screen is open the game's own buttons rest and the mouse is free. */
  private rest(on: boolean): void { if (on === this.resting) return; this.resting = on; if (on) this.input.pushUi(); else this.input.popUi(); }
  /** The mouse belongs to one of them: to whoever plays alone, and of several to the one who has the keyboard. */
  private mouse(): void {
    if (!Object.values(actionsOf(this.s.spec)).some((a) => a?.mouse)) return;
    if (!this.mouseReady && typeof this.stage.requestPointerLock === 'function') this.guardMouse(); const to = this.couch.mouse; if (to !== this.looks) { this.looks?.freeMouse(); this.looks = to; to?.captureMouse(this.stage); }
  }
  private looks: Input<any> | null = null;
  /** Whose part of the screen asks for a click. */
  private clicked: Hud | null = null;
  private guardMouse(): void {
    const lock = this.stage.requestPointerLock.bind(this.stage);
    this.stage.requestPointerLock = async (o) => {
      // Laptops have both: while the mouse is captured every touch arrives at 0, 0. So the stage does not give itself away to a finger.
      if (this.input.device === 'touch') throw new DOMException('played by touch', 'NotAllowedError');
      // Resumed with Esc: asked while that key is still down, Chrome gives the mouse and takes it away again with the same press,
      // which pauses the game at once. It also keeps the key's release to itself, and the next Esc would do nothing.
      if (this.escape) await new Promise<void>((r) => { const up = (): void => { removeEventListener('keyup', up, true); clearTimeout(late); r(); }, late = setTimeout(up, 1500); addEventListener('keyup', up, true); });
      if ((this.couch.mouse ?? this.input).mode === 'ui') throw new DOMException('a menu is open by now', 'NotAllowedError');
      return lock(o);
    };
    // Esc frees the mouse, and Chrome may keep the key's release to itself. That whoever loses the mouse gets the pause menu is the input's business.
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) this.escape = false; });
    this.mouseReady = true;
  }
  /** The touch helpers that mean something in this game: a choice without any effect would only be in the way. */
  private assists(): Assist[] {
    const { made } = this, of: Partial<Record<Genre, Assist[]>> = { shooter: made?.get('ui')?.foes ? ['aim', 'fire'] : ['aim'], drive: ['throttle', ...(made?.get('player')?.manual ? ['gears' as const] : [])] };
    return this.sets.flatMap((s) => of[s.genre] ?? []);
  }
  /** The touch controls for this game. Once the demo has shown which actions the game reads, the others go. */
  private controls(asked: ReadonlySet<string> | null): void {
    const { settings } = this.input, { set } = this, still = !!this.thumbs?.still || !!this.made?.get?.('player')?.frozen;
    this.thumbs?.dispose(); this.planned = [...(asked ?? [])].join(); this.laid = this.seat; this.christen();
    const o = { throttleByItself: settings.touchAutoThrottle, shiftByHand: !settings.touchAutoGears && !!this.made?.get?.('player')?.manual }, coming = asked?.size ? this.plan(set, new Set([...asked, ...Object.keys(this.s.spec.actions ?? {})]), o).buttons.length : 0; // its own actions a game reads sooner or later
    this.thumbs = new Thumbs(this.input, this.hud, this.canvas, set.genre, this.plan(set, asked, o), this.whole ? undefined : 4 / 3, () => this.s.settings.value.fullscreen !== false, coming);
    this.thumbs.still = still; this.hud.thumbs = this.thumbs; // laid anew in the middle of a scene, because something is offered there, they do not flash up for a picture
    this.fit();
  }

  // ---- the picture ------------------------------------------------------------------------------------------------------------
  /** The player's choice: the picture fills the window, or it is 4:3 with black around it, as it was. */
  private get whole(): boolean { return this.s.settings.value.picture !== 'old'; }
  private pulls: ReturnType<typeof setTimeout> | undefined;
  private fitted = '';
  /**
   * Lays the picture on its place. A window that is being pulled changes at every move of the mouse: the page stretches the last picture over it meanwhile, and a new one is taken in the
   * new shape once it has been at rest for a moment. The canvas gets as many pixels as it covers, up to what old footage can use.
   */
  private fit(now = false): void {
    const w = this.stage.clientWidth || innerWidth, h = this.stage.clientHeight || innerHeight, { whole } = this, touch = this.input.device === 'touch' ? this.thumbs?.touch.layout : undefined, b = touch?.picture ?? (whole ? { x: 0, y: 0, w, h } : fitPicture(w, h));
    if (!(b.w > 0 && b.h > 0)) return; // a frame that is not shown yet; it says so when it is
    if (!touch) this.hud.place(b, 'wide', whole, whole ? this.thumbs?.touch.safeArea() : undefined);
    if (this.screen) this.finish(this.screen); // the phone was turned, the window pulled
    const aspect = b.w / b.h, { lines } = shapeOf(aspect), on = b.h * (globalThis.devicePixelRatio || 1), high = Math.round(Math.min(lines * 2.25, Math.max(lines, on)) / 4) * 4, wide = Math.round(high * aspect), key = [wide, high, aspect, whole, on].join();
    if (key === this.fitted) return; this.fitted = key; clearTimeout(this.pulls);
    const follow = (): void => { this.s.engine.fit(wide, high, { aspect, open: whole, high: on }); if ((this.phase === 'pause' || this.still.on) && !this.busy) this.retake(); }; /* not while Restart is making another world: there is nothing to take a picture of */ if (now) follow(); else this.pulls = setTimeout(follow, 150);
  }
  /** While the game rests nobody takes pictures: one is taken of the world as it stands, and the tape rests on that. */
  private retake(): void { this.s.engine.retake(); this.rests(); }
  /** The deck in pause. On the title its bar of noise lies below the menu. */
  private rests(): void { this.still.start(this.phase === 'title' ? 1 : undefined); }
  /** Brightness as a curve, like the knob on a television: the dark comes up, white stays white. */
  private gamma(b: number): string {
    let f = document.getElementById('gc-bright') as unknown as SVGElement | null;
    if (!f) { document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute"><filter id="gc-bright" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="gamma"/><feFuncG type="gamma"/><feFuncB type="gamma"/></feComponentTransfer></filter></svg>'); f = document.getElementById('gc-bright') as unknown as SVGElement; }
    f.querySelectorAll('feFuncR, feFuncG, feFuncB').forEach((e) => e.setAttribute('exponent', String(Math.round(100 / b) / 100)));
    return 'url(#gc-bright)';
  }
  /** Somebody else films the player, from a stand or in a way nobody can send him round: there a mouse has nothing to look at, and nothing is said about it. */
  private get watched(): boolean { const m = this.made as Map<string, any> | undefined, h = m?.get('cam')?.holder; return !!h && !!m?.get('player')?.filmed && typeof h.orbit !== 'function'; }
  private sound(what: 'move' | 'select' | 'back' | 'change'): void { this.clicks.play(what); }
}
