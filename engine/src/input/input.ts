// One input layer for pad, keyboard and mouse, touch and bots. Games name actions; this file knows the devices.
import { InputError, list, nearest, needNumber } from './errors.ts';
import { ALL_PAD_BUTTONS, gamepads, inOrder, keyLabel, MOUSE_BUTTON_NAMES, PS } from './controls.ts';
import type { PadVector } from './controls.ts';
import { assertNoClash, compileActions, compileBindings, controlsOf, findClash, overlap, pressKind, takenAway } from './actions.ts';
import type { Action, ActionDef, ActionDefs, ActionType, AxisDef, ButtonDef, LookDef, PressKind, VectorDef } from './actions.ts';
import { DeviceTracker } from './tracker.ts';
import type { DeviceKind } from './tracker.ts';
import { MouseCapture } from './mouse.ts';
import { RumbleMixer, RumbleSender } from './rumble.ts';
import type { Mix, Pulse } from './rumble.ts';
import { approach, axial, curved, radial } from './stick.ts';
import { type Extras, HubPad, NoPad, type Use } from './extras.ts';
import { OWN_PAD } from './own-pad.ts';
import { type HubSettings, hubSettings } from '../core/hub-settings.ts';
import { bothSets, type Genre, MODE } from './sets.ts';
import type { HidLike } from './dualsense.ts';
import { isFields, Kept } from '../core/store.ts';

export interface PadLike {
  readonly id: string; readonly index: number; readonly connected: boolean; readonly mapping: string;
  readonly axes: readonly number[]; readonly buttons: readonly { readonly value: number }[];
  readonly vibrationActuator?: null | { readonly effects?: readonly string[]; playEffect(type: string, p: object): Promise<unknown>; reset?(): Promise<unknown> };
}
/** What the browser provides. Tests replace any part of it. */
export interface InputEnv {
  window: EventTarget | null; document: Document | null;
  /** The player's 52in1 settings; null on any other page. */
  hub?: HubSettings | null;
  /** WebHID, for games that open the controller themselves (`ownPad`). By itself the browser's own, which nobody looks at before that. */
  hid: HidLike | undefined;
  getGamepads(): ArrayLike<PadLike | null> | null;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  vibrate(pattern: number[]): boolean;
  layoutMap(): Promise<ReadonlyMap<string, string>> | undefined;
  /** Another page shows this one, as 52in1 does: some buttons of a controller are its own. */
  within?: boolean;
  coarse: boolean;
}
export interface Settings {
  /** PlayStation shapes, Xbox letters, or whatever the connected pad has printed on it. */
  glyphs: 'playstation' | 'xbox' | 'auto';
  mouseSensitivity: number; padSensitivity: number; touchSensitivity: number; gyroSensitivity: number;
  invertY: boolean; rumble: number; deadZone: number;
  /** Per action: press for on, press for off. */
  toggles: Record<string, boolean>;
  /** Help with aiming a stick, 0..1: slower over an enemy, a little pull when aiming starts. Never for the mouse. */
  padAim: number;
  /** Help for touch players, see assists.ts. */
  touchAim: number; touchAutoFire: boolean; touchAutoThrottle: boolean; touchAutoGears: boolean;
  /** Under which thumb the buttons lie, and how large they are; the stick lies under the other. Large ones shrink where a screen has no room for them. */
  touchSide: 'right' | 'left'; touchSize: 'small' | 'normal' | 'large';
  /** The DualSense's extras: on, off, or null while the player has not said: then as he has allowed them in 52in1. */
  dualsense: boolean | null;
  /** Aiming with the hands, on top of the stick: on, off, or null while he has not said: then as his Motion aim in 52in1. How fast is `gyroSensitivity`. */
  tilt: boolean | null;
  /** Whether an aircraft holds itself steady: as the game has it, or as the player wants it. */
  flyingHelp: 'game' | 'on' | 'off';
}
const DEFAULTS: Settings = {
  glyphs: 'playstation', mouseSensitivity: 1, padSensitivity: 1, touchSensitivity: 1, gyroSensitivity: 1, invertY: false, rumble: 1, deadZone: 0.12,
  toggles: {}, padAim: 0.5, touchAim: 1, touchAutoFire: true, touchAutoThrottle: true, touchAutoGears: true, touchSide: 'right', touchSize: 'normal', dualsense: null, tilt: null, flyingHelp: 'game',
};
const CHOICES: Record<string, readonly unknown[]> = { glyphs: ['playstation', 'xbox', 'auto'], touchSide: ['right', 'left'], touchSize: ['small', 'normal', 'large'], flyingHelp: ['game', 'on', 'off'], dualsense: [true, false, null], tilt: [true, false, null] };
const RANGES: Partial<Record<keyof Settings, [number, number]>> = {
  mouseSensitivity: [0.05, 10], padSensitivity: [0.1, 4], touchSensitivity: [0.1, 4], gyroSensitivity: [0, 10], rumble: [0, 1], deadZone: [0, 0.5], padAim: [0, 1], touchAim: [0, 1],
};
export interface Events {
  /** The player picked up another device: 'pad', 'kbm' or 'touch'. */
  device: DeviceKind; pad: { id: string; connected: boolean }; bindings: string | null; settings: Partial<Settings>;
  /** A real player touched something while a bot was playing. The bot has been stopped. */
  takeover: DeviceKind;
  /** The buttons mean something else from now on: 'foot', 'car', ... */
  mode: string;
  /** The controller is gone, or the player is, while a menu or a question of the game is open: 'pause' rests there and cannot say it. */
  away: 'controller' | 'hidden' | 'back';
}
export interface InputOptions<A> {
  actions: A;
  /** Mode at start, when actions use modes. */
  mode?: string;
  /** The ready-made sets the game has chosen, so that messages can name the one that is missing. */
  controls?: readonly Genre[];
  /** Remembers settings and bindings between visits: one key per game in the browser's storage, or whoever keeps such things for the game. */
  storageKey?: string; kept?: Kept;
  settings?: Partial<Settings>;
  /** The page opens a DualSense itself, over WebHID, once the player has switched that on and the browser has asked him. Not on 52in1, where the site holds the controller. */
  ownPad?: boolean;
  env?: Partial<InputEnv>;
  /** What the prompts show before anything was touched. Without it a keyboard, or the glass of a phone. */
  device?: DeviceKind;
}

/** Always there. Menus use the ui ones; a game may define its own "pause". */
const BUILT_IN = {
  pause: { type: 'button', pad: 'options', keys: 'Escape', label: 'Pause' },
  uiMove: { type: 'vector', pad: ['dpad', 'leftStick'], keys: 'WASD+arrows' },
  uiScroll: { type: 'vector', pad: 'rightStick', keys: null },
  uiAccept: { type: 'button', pad: 'cross', keys: ['Enter', 'Space'], label: 'Select' },
  uiBack: { type: 'button', pad: 'circle', keys: ['Escape', 'Backspace'], label: 'Back' },
  uiPrev: { type: 'button', pad: 'L1', keys: ['Q', 'PageUp'], label: 'Previous' },
  uiNext: { type: 'button', pad: 'R1', keys: ['E', 'PageDown'], label: 'Next' },
  uiStart: { type: 'button', pad: 'options', keys: null, label: 'Close' },
} as const satisfies Record<string, ActionDef>;
type BuiltIn = typeof BUILT_IN;
type NamesOf<A, T extends ActionType> = { [K in keyof A]: A[K] extends { type: T } | readonly { type: T }[] ? K : never }[keyof A] & string;
export type ButtonName<A> = NamesOf<A, 'button'> | NamesOf<BuiltIn, 'button'>;
export type AxisName<A> = NamesOf<A, 'axis'>;
export type VectorName<A> = NamesOf<A, 'vector'> | NamesOf<BuiltIn, 'vector'>;
export type LookName<A> = NamesOf<A, 'look'>;
export type AnyName<A> = (keyof A & string) | keyof BuiltIn;

/** `again`: it went down since the last frame, so it is a new press even if the last frame saw it down too. */
interface KeyState { down: boolean; presses: number; again: boolean; wheel: number }
/** One device's half of a button action: the physical state, how long, and whether a 'hold' has fired. */
interface Half { raw: boolean; for: number; fired: boolean }
interface State {
  pad: Half; keys: Half; virtual: boolean; down: boolean; pressed: boolean; released: boolean; value: number; downFor: number;
  toggled: boolean; /** Seconds for which the press of a switch has lasted, -1 while its button is up; and whether it was on already when the press began. */ lasts: number; again: boolean; pressAge: number; axis: number; digital: number; x: number; y: number; yaw: number; pitch: number; ramp: number;
}
const half = (): Half => ({ raw: false, for: 0, fired: false });
/** What a definition listens to, for telling two apart. */
const wired = (d: ActionDef): string => JSON.stringify([(d as ButtonDef).pad, (d as ButtonDef).keys]);
const fresh = (): State => ({ pad: half(), keys: half(), virtual: false, down: false, pressed: false, released: false, value: 0, downFor: 0, toggled: false, lasts: -1, again: false, pressAge: Infinity, axis: 0, digital: 0, x: 0, y: 0, yaw: 0, pitch: 0, ramp: 0 });
const WHEEL_HOLD = 0.12; // one wheel notch acts like holding a key this long, so wheel and trigger zoom share one speed
const PAIR = 0.1; // two buttons pressed together never go down at quite the same time
const DEG = Math.PI / 180;
/** Whoever stands still has stopped running, also where one press is enough to run. */
const RUNS = new Set(['run', 'sprint']);
/** Whoever runs gets up, and whoever goes down has stopped running: what is begun ends what one press had switched on before. */
const ENDS: Readonly<Record<string, readonly string[]>> = { run: ['crouch', 'steady'], sprint: ['crouch', 'steady'], crouch: ['run', 'sprint'], steady: ['run', 'sprint'] };
/** A press that lasts longer than so many seconds is no tap: what it has begun ends when the button is let go. */
const TAP = 0.35;
/** How one goes on with something for a while: as long as the button is down, with one press for on and one for off, or either, by how long the press lasts. */
export type Way = 'hold' | 'press' | 'either';

/** Feeds actions directly: the touch screen, a bot, a test script or a replay. */
export class VirtualSource {
  private readonly input: Input<any>;
  readonly name: string;
  private values = new Map<string, number>();
  private vectors = new Map<string, { x: number; y: number }>();
  private pulses = new Map<string, number>();
  private looks = new Map<string, { yaw: number; pitch: number }>();
  /** Held by where the thumb is, the stick pushed past its rim, and not pressed: one press for on, one for off means nothing to it. */
  steady: string | null = null;
  constructor(input: Input<any>, name: string) { this.input = input; this.name = name; }
  get active(): boolean { return this.values.size + this.vectors.size + this.pulses.size + this.looks.size > 0; }
  /** Button (0/1, true/false) or axis (-1..1). Stays until changed. */
  set(action: string, value: number | boolean): void {
    const a = this.input.need(action, ['button', 'axis'], `${this.name}.set`);
    const v = Math.min(1, Math.max(a.type === 'button' ? 0 : -1, needNumber(`${this.name}.set('${action}')`, Number(value), -1e6, 1e6))); // further than all the way does not go
    if (v === 0) { this.values.delete(action); this.quiet.delete(action); } else this.values.set(action, v);
  }
  /** Presses a button for one frame, or for some seconds. */
  press(action: string, seconds = 0): void { this.input.need(action, ['button'], `${this.name}.press`); if (Number.isNaN(seconds)) needNumber(`${this.name}.press('${action}', seconds)`, seconds, 0, 1e6); if (this.name !== 'bot' || !this.rest.has(action)) this.pulses.set(action, seconds); }
  private rest = new Map<string, number>();
  /** Held since before the mode changed: means nothing until it is let go, or the finger that got in would get out again. */
  private quiet = new Set<string>();
  /** @internal */ hush(): void { for (const n of this.values.keys()) this.quiet.add(n); }
  /** Stick position, y forward. Stays until changed. */
  vector(action: string, x: number, y: number): void {
    this.input.need(action, ['vector'], `${this.name}.vector`);
    const l = Math.max(1, Math.hypot(needNumber(`${this.name}.vector x`, x, -1e6, 1e6), needNumber(`${this.name}.vector y`, y, -1e6, 1e6))); x /= l; y /= l; // a stick ends at its rim
    if (x === 0 && y === 0) this.vectors.delete(action); else this.vectors.set(action, { x, y });
  }
  /** Turns the view by this many radians, once. */
  look(action: string, yaw: number, pitch: number): void {
    this.input.need(action, ['look'], `${this.name}.look`);
    needNumber(`${this.name}.look yaw`, yaw, -1e6, 1e6); needNumber(`${this.name}.look pitch`, pitch, -1e6, 1e6); const l = this.looks.get(action) ?? { yaw: 0, pitch: 0 };
    this.looks.set(action, { yaw: l.yaw + yaw, pitch: l.pitch + pitch });
  }
  /** @internal It was not meant: nothing is held any more. True when nobody has read the press yet. */
  recall(action: string): boolean { this.values.delete(action); return this.pulses.delete(action); }
  clear(): void { this.values.clear(); this.vectors.clear(); this.pulses.clear(); this.looks.clear(); this.quiet.clear(); }
  /** @internal Another run: nothing was pressed just now, either. Not so after `clear`, or an autopilot that clears and presses in every turn would hold the button down. */
  fresh(): void { this.clear(); this.rest.clear(); }
  /** Lets go of everything that was set, but finishes what was pressed for some time. */
  release(): void { this.values.clear(); this.vectors.clear(); this.quiet.clear(); }
  /** @internal */ readValue(n: string): number { return this.quiet.has(n) ? 0 : Math.max(this.values.get(n) ?? 0, this.pulses.has(n) ? 1 : 0) || (this.values.get(n) ?? 0); }
  /** @internal */ readVector(n: string): { x: number; y: number } | undefined { return this.vectors.get(n); }
  /** @internal */ takeLook(n: string): { yaw: number; pitch: number } | undefined { const l = this.looks.get(n); this.looks.delete(n); return l; }
  /** @internal */ step(dt: number): void { for (const [n, s] of this.rest) if (s - dt <= 1e-6) this.rest.delete(n); else this.rest.set(n, s - dt); for (const [n, s] of this.pulses) if (s - dt <= 0) { this.pulses.delete(n); this.rest.set(n, 0.15); } else this.pulses.set(n, s - dt); }
}

export class Input<A extends Record<string, ActionDefs>> {
  /** Light bar, triggers and gyro of a DualSense. `on` is false for everybody else: a game must be whole without them. */
  readonly dualsense: Extras;
  /** What this game does with a DualSense, in 52in1's words, noted whether one is there or not: the packer tells 52in1. */
  readonly extras = new Set<Use>();
  /** Drives actions on its own: attract mode, demos, automated tests. A real press stops it (event 'takeover'). */
  readonly bot: VirtualSource;
  /** Used by the touch layer. */
  readonly touch: VirtualSource;
  /** Which lever stands on the glass and which lies on its side there, for words that name one way of it: whoever lays the controls says so (ui/thumbs.ts). @internal */
  levers: { readonly upright?: string | undefined; readonly lying?: string | undefined } = {};
  /** Seconds since any real device was used. Start the attract mode when it gets long. */
  idleSeconds = 0;
  /** Multiplies every look speed. Set it to tan(fov/2) / tan(normalFov/2) when the lens zooms, so aim feels the same. */
  lookScale = 1;
  /** Why the last 'pause' press happened: 'button', 'mouse' (Esc or Alt+Tab freed it), 'controller' (unplugged), 'hidden' (other tab or window) or 'back' (Android). */
  pauseReason: 'button' | 'mouse' | 'controller' | 'hidden' | 'back' = 'button';
  /** Mouse position over the page while it is not captured, in CSS pixels. */
  readonly cursor = { x: 0, y: 0, moved: false };
  layout: ReadonlyMap<string, string> | undefined;
  /** Name of a connected controller Chrome has no standard mapping for, so the title screen can say so. */
  unsupportedPad: string | null = null;
  frame = 0;
  /** Every action that was read: what this game needs. */
  readonly asked = new Set<string>();
  /** What the engine has read with `quiet` on. It listens for a jump in every game, needed or not: lists of buttons name that, but a phone shows no button for it unless the game asks as well. */
  readonly heard = new Set<string>();
  /** @internal */ quiet = false;
  /** @internal What this game is known to read, from the test run it was packed after: its list of buttons is complete before the title has come to all of it. */
  knows(ids: readonly string[]): void { for (const id of ids) { const a = this.table.get(id); if (a) { this.heard.add(a.name); this.overheard.add(id); } } }
  /** @internal All that has been read so far, `throttle@plane` where a name is used in several modes; without the menus' own. */
  get reads(): string[] { return [...new Set([...this.seen, ...this.overheard])].filter((id) => !/^(ui[A-Z]\w*|pause)$/.test(id)); }
  /** Both by definition: in a game with two sets of controls they tell what was read in which. */
  private readonly seen = new Set<string>();
  private readonly overheard = new Set<string>();

  private readonly env: InputEnv;
  /** Every definition by its id; and for every name the ids it may stand for. */
  private readonly table = new Map<string, Action>();
  private readonly names = new Map<string, string[]>();
  private readonly sets: readonly Genre[];
  private readonly state = new Map<string, State>();
  private readonly defaults = new Map<string, ActionDef>();
  private readonly keysDown = new Map<string, KeyState>();
  private readonly swallowed = new Set<string>();
  private readonly points = new Map<string, number>();
  private readonly tracker: DeviceTracker;
  private readonly mixer = new RumbleMixer();
  private readonly sender = new RumbleSender();
  private readonly off = new AbortController();
  private readonly listeners = new Map<string, Set<(v: any) => void>>();
  private mouse: MouseCapture | null = null;
  private opts: Settings;
  /** What a player of this game starts with. */
  private start: Settings;
  private modeNow: string | null;
  private ui = 0;
  private readonly uiSteps = new Set<(dt: number) => void>();
  private pads = new Map<number, number[]>();
  private known = new Map<number, string>();
  private activePad = -1;
  private padLike: PadLike | null = null;
  private padButtons: number[] = [];
  private padAxes: readonly number[] = [0, 0, 0, 0];
  private mouseStick = { x: 0, y: 0 };
  private wheelRest = 0;
  private pausePulse = false;
  private hadFocus = false;
  private keyboardLocked = false;
  private msFrames = 0;
  private lastUpdate = performance.now();
  private listening: { device: 'pad' | 'keys'; done: (c: string | null) => void } | null = null;
  private kept: Kept | null = null;

  constructor(o: InputOptions<A>) {
    if (!o || typeof o !== 'object' || !o.actions) throw new InputError('createInput() needs actions.', `Write createInput({ actions: presets.shooter() }) or list your own: { jump: { type: 'button', pad: 'cross', keys: 'Space' } }.`);
    this.env = { ...browserEnv(), ...o.env }; this.sets = o.controls ?? [];
    for (const [n, d] of Object.entries(o.actions as Record<string, ActionDefs>)) {
      if (n in BUILT_IN && n !== 'pause') throw new InputError(`Action "${n}" is a built-in menu action.`, `Rename yours. Built in: ${list(Object.keys(BUILT_IN))}.`);
      if (n === 'pause' && Array.isArray(d)) throw new InputError('Action "pause" has a list of definitions.', 'Pausing works the same way everywhere: write one definition.');
      this.add(n, d);
    }
    for (const [n, d] of Object.entries(BUILT_IN) as [string, ActionDef][]) if (!this.names.has(n)) { this.add(n, d); if (n !== 'pause') this.table.get(n)!.modes = ['ui']; }
    assertNoClash([...this.table.values()]);
    this.modeNow = null;
    const modes = this.modes();
    if (o.mode !== undefined) this.setMode(o.mode);
    else if (modes.length) this.modeNow = modes[0]!;
    this.opts = { ...DEFAULTS, toggles: {} };
    if (o.settings) this.set(o.settings); // nothing is kept yet, so this cannot overwrite what the player saved
    this.start = this.opts;
    this.kept = o.kept ?? (o.storageKey ? new Kept(this.env.storage, o.storageKey) : null);
    this.load();
    this.tracker = new DeviceTracker(o.device ?? (this.env.coarse ? 'touch' : 'kbm'));
    this.dualsense = this.env.hub ? new HubPad(this.env.hub) : o.ownPad && OWN_PAD ? OWN_PAD(this.env.hid) : new NoPad(); this.dualsense.uses = this.extras;
    this.bot = new VirtualSource(this, 'bot');
    this.touch = new VirtualSource(this, 'touch');
    this.connect();
    if (this.opts.dualsense) void this.dualsense.restore(); else if (this.opts.dualsense === false) void this.dualsense.disable(); // chosen on an earlier visit: no prompt, and nothing happens if Chrome forgot it
  }

  // ---- once per frame -----------------------------------------------------------------------------------------
  /** Call once at the start of every frame, before any other input call. dt in seconds. */
  update(dt: number): void {
    if (dt < 0 && dt > -1) dt = 0; // the first animation frame often carries a time from just before the script ran
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) throw new InputError(`input.update(${String(dt)}) needs the frame time.`, `Pass the seconds since the last frame, for example input.update(1 / 60).`);
    const now = performance.now();
    this.msFrames = dt > 1.5 && (now - this.lastUpdate) / 1000 < dt / 10 ? this.msFrames + 1 : 0;
    this.lastUpdate = now;
    if (this.msFrames >= 3) throw new InputError(`input.update(${dt}) looks like milliseconds.`, `Pass seconds: input.update(milliseconds / 1000).`);
    dt = Math.min(dt, 0.25);
    this.frame++; this.idleSeconds += dt;
    this.tracker.step(dt);
    this.pollPads(dt);
    if (this.listening) this.listenStep();
    const m = this.mouse?.take(dt) ?? { dx: 0, dy: 0 };
    const turn = this.dualsense.takeTurn(dt, this.ui === 0 && this.tilts && this.aims);
    for (const a of this.table.values()) this.evaluate(a, dt, m, turn);
    const p = this.state.get('pause')!;
    if (this.pausePulse && this.ui === 0) { p.pressed = true; p.pressAge = 0; } else if (p.pressed) this.pauseReason = 'button';
    this.pausePulse = false;
    const on = this.table.get('uiAccept')!.bind, down = on.padButtons.some((c) => this.padValue(c) > 0.5) || on.keyButtons.some((c) => this.keyValue(c) > 0);
    this.went = this.ui === 0 && (this.tapped || (down && (!this.onDown || on.keyButtons.some((c) => this.keysDown.get(c)?.again)))); this.onDown = down; this.tapped = false;
    for (const k of this.keysDown.values()) { k.presses = Math.max(0, k.wheel > 0 ? k.presses - 1 : 0); k.again = k.presses > 0; k.wheel = Math.max(0, k.wheel - dt); }
    this.bot.step(dt); this.touch.step(dt);
    this.rumbleStep(dt);
    for (const f of [...this.uiSteps]) f(dt);
    this.cursor.moved = false;
  }

  /**
   * Whoever can only watch or listen wants to go on: what chooses in a menu, Enter or Space and Cross, or a tap on the bare glass. True once per press, and never while a menu is open: for the
   * engine's own waiting (`g.ui.listen`), for games have actions.
   */
  goesOn(): boolean { const w = this.went; this.went = false; return w; }
  private went = false; private onDown = false; private tapped = false;
  /** @internal A finger has touched the bare glass for a moment. */
  tap(): void { this.tapped = true; }

  // ---- reading ------------------------------------------------------------------------------------------------
  /** True on the frame the button goes down. */
  pressed(name: ButtonName<A>): boolean { return this.read(name, 'button', 'pressed').pressed; }
  held(name: ButtonName<A>): boolean { return this.read(name, 'button', 'held').down; }
  released(name: ButtonName<A>): boolean { return this.read(name, 'button', 'released').released; }
  /** Seconds the button has been down, 0 when it is up. */
  heldSeconds(name: ButtonName<A>): number { return this.read(name, 'button', 'heldSeconds').downFor; }
  /** For on: 'hold' actions: 0..1, for the ring around the glyph. */
  holdProgress(name: ButtonName<A>): number {
    const s = this.read(name, 'button', 'holdProgress'); const d = this.need(name, ['button'], 'holdProgress').def as ButtonDef;
    return Math.max(...(['pad', 'keys'] as const).map((k) => (pressKind(d, k) !== 'hold' ? 0 : s[k].fired ? 1 : s[k].raw ? Math.min(1, s[k].for / (d.holdSeconds ?? 0.4)) : 0)));
  }
  /**
   * True once per press, and forgets it. Use it in fixed-step code, where one frame can run several steps, and to accept
   * a press that came a little early: if (onGround && input.consume('jump', 0.12)) jump().
   */
  consume(name: ButtonName<A>, within = 0): boolean {
    const s = this.read(name, 'button', 'consume');
    if (!(s.pressed || s.pressAge <= within)) return false;
    s.pressAge = Infinity; s.pressed = false; return true;
  }
  /** @internal The game's button that went down just now, if one did: what comes up with it can go away with it. */
  get latest(): string | null { let best: string | null = null, age = 0.3; for (const [id, a] of this.table) { if (a.type !== 'button' || !this.live(a)) continue; const s = this.state.get(id)!; if (s.down && s.downFor < age) { age = s.downFor; best = id; } } return best; }
  /**
   * How far L2 / R2 must travel for a button action, 0.05..0.95; null goes back to its definition. With a DualSense weapon
   * effect pass effect.breakPoint, so the shot falls exactly when the trigger gives way.
   */
  setPressPoint(name: ButtonName<A>, travel: number | null): void {
    this.need(name, ['button'], 'setPressPoint');
    if (travel === null) this.points.delete(name); else this.points.set(name, needNumber(`Press point of "${name}"`, travel, 0.05, 0.95));
  }
  /** -1..1 or 0..1. Also works for a button on L2 / R2, as its travel. */
  value(name: AxisName<A> | ButtonName<A>): number { const s = this.read(name, ['axis', 'button'], 'value'); return this.pick(name, ['axis', 'button'])!.type === 'axis' ? s.axis : s.value; }
  /** x right, y forward (up), length at most 1. */
  vector(name: VectorName<A>): { x: number; y: number } { const s = this.read(name, 'vector', 'vector'); return { x: s.x, y: s.y }; }
  /** Radians to add to the camera this frame: yaw turns left, pitch looks up (three.js rotation.y and rotation.x). Do not multiply by dt. */
  look(name: LookName<A>): { yaw: number; pitch: number } { const s = this.read(name, 'look', 'look'); if ((this.pick(name, ['look'])!.def as LookDef).gyro) this.extras.add('motion'); return { yaw: s.yaw, pitch: s.pitch }; }

  // ---- device, modes, settings --------------------------------------------------------------------------------
  /** The device used last: 'pad', 'kbm' or 'touch'. Prompts follow it. */
  get device(): DeviceKind { return this.tracker.current; }
  /** Whether a usable pad is connected, and its name. */
  get pad(): { id: string; brand: 'playstation' | 'xbox' } | null {
    return this.padLike ? { id: this.padLike.id, brand: /054c|sony|playstation|dualsense|dualshock/i.test(this.padLike.id) ? 'playstation' : 'xbox' } : null;
  }
  get settings(): Readonly<Settings> { return this.opts; }
  /** The view can be turned with the hands right now. */
  private get aims(): boolean { for (const a of this.table.values()) if ((a.def as LookDef).gyro && this.live(a)) return true; return false; }
  /** The player aims with his hands as well, where a DualSense can: his choice, or that of his 52in1 settings. */
  get tilts(): boolean { return this.opts.tilt ?? (this.dualsense instanceof HubPad ? this.dualsense.aim : true); }
  get mode(): string | null { return this.ui ? 'ui' : this.modeNow; }
  /** The game's own mode, also while a menu lies over it. */
  get playMode(): string | null { return this.modeNow; }
  /** Only actions of this mode (and those without a mode) work from now on. A button that is still down does not leak in. */
  setMode(mode: string): void {
    const all = this.modes();
    if (!all.includes(mode)) throw new InputError(`setMode('${mode}') is unknown.`, all.length ? `Use one of: ${list(all)}. Modes come from the actions' "mode" field.` : `No action has a mode. Add one, for example { type: 'button', pad: 'R2', mode: 'car' }.`);
    if (mode === this.modeNow) return;
    this.modeNow = mode; this.swallow(); this.touch?.hush(); this.mouseStick = { x: 0, y: 0 };
    for (const a of this.table.values()) if (!this.within(a)) Object.assign(this.state.get(a.id)!, { toggled: false, lasts: -1 }); // whoever got in crouching does not get out crouching
    this.emit('mode', mode);
  }
  set(change: Partial<Settings>): void {
    for (const [k, v] of Object.entries(change)) this.checkSetting(k, v);
    this.opts = { ...this.opts, ...change, toggles: { ...this.opts.toggles, ...change.toggles } };
    this.save(); this.emit('settings', change);
  }
  /** These settings go back to what the game starts with; `toggles`: for these actions. The buttons themselves: resetBindings(). */
  reset(names: readonly (keyof Settings)[], toggles: readonly string[] = []): void {
    for (const k of names) if (k !== 'toggles') this.checkSetting(k, this.start[k]); const own = { ...this.opts.toggles }; for (const n of toggles) { this.need(n, ['button'], 'reset'); delete own[n]; if (n in this.start.toggles) own[n] = this.start.toggles[n]!; }
    const back = Object.fromEntries(names.filter((k) => k !== 'toggles').map((k) => [k, this.start[k]])); this.opts = { ...this.opts, ...back, toggles: own }; this.save();
    if ('dualsense' in back) void (back['dualsense'] ?? this.dualsense instanceof HubPad ? this.dualsense.restore() : this.dualsense.disable());
    this.emit('settings', { ...back, toggles: own });
  }
  /** Are these as the game starts with them? */
  usual(names: readonly (keyof Settings)[], toggles: readonly string[] = []): boolean { return names.every((k) => this.opts[k] === this.start[k]) && toggles.every((n) => this.opts.toggles[n] === this.start.toggles[n]); }
  /** Does one press switch it on, on the device in hand? The player's choice, or else as the action has it. */
  toggles(name: ButtonName<A>): boolean { return this.wayOf(name) !== 'hold'; }
  /** @internal One press has switched it on, and it stays on without a finger. */
  latched(name: string): boolean { const a = this.pick(name, null); return a?.type === 'button' && this.state.get(a.id)!.toggled; }
  /** @internal The system has taken the finger away that was on this button, for a gesture of its own: a switch is as it was before. */
  takeBack(name: string): void { const a = this.pick(name, ['button']), s = a && this.state.get(a.id); if (!s || this.touch.recall(name) || this.way(a!) === 'hold') return; s.toggled = s.again; s.lasts = -1; }
  /** How it goes on and off on the device in hand; `usual`: without what the player has chosen. The switch of a controller or a phone (`toggle: 'pad'`) is a button to hold as well, so that "hold" in a text is true on every device. */
  wayOf(name: ButtonName<A>, usual = false): Way { return this.way(this.need(name, ['button'], 'wayOf'), usual ? this.start : this.opts); }
  private way(a: Action, { toggles }: Settings = this.opts): Way { const { toggle } = a.def as ButtonDef, own = toggles[a.name]; return own !== undefined ? (own ? 'press' : 'hold') : toggle === 'pad' ? (this.device === 'kbm' ? 'hold' : 'either') : toggle ? 'press' : 'hold'; }
  on<K extends keyof Events>(type: K, fn: (v: Events[K]) => void): () => void {
    if (!['device', 'pad', 'bindings', 'settings', 'takeover', 'mode', 'away'].includes(type)) throw new InputError(`input.on('${type}') is unknown.`, `Events are: device, pad, bindings, settings, takeover, mode, away.`);
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
    return () => this.listeners.get(type)?.delete(fn);
  }

  // ---- mouse and page -----------------------------------------------------------------------------------------
  /** Gives the element mouse look: clicking it hides the cursor and captures the mouse until a menu opens or Esc is pressed. */
  captureMouse(el: HTMLElement): void {
    if (!this.mouse) throw new InputError('captureMouse() needs a page.', 'Call it in the browser; tests in Node can drive input.bot instead.');
    if (![...this.table.values()].some((a) => a.bind.mouse)) throw new InputError('captureMouse() was called, but no action uses mouse movement.', `Add { type: 'look', pad: 'rightStick', mouse: true }, or leave the call out: games without mouse look keep the cursor.`);
    this.mouse.attach(el); this.mouse.want(this.ui === 0);
  }
  /** @internal Somebody else looks around with it from now on. */
  freeMouse(): void { this.mouse?.detach(); }
  /** Show "click to look" while this is true. */
  get needsClick(): boolean { return this.device === 'kbm' && !!this.mouse?.attached && this.mouse.needsClick; }
  /** The browser does not hand the mouse over, as in a frame that has no right to it: one looks around with a button held down there. Show "drag to look" while this is true: until it has been done once. */
  get needsDrag(): boolean { return this.device === 'kbm' && !!this.mouse?.attached && this.mouse.needsDrag; }
  get mouseCaptured(): boolean { return !!this.mouse?.captured; }
  /** What it moves at the moment is the stick of an aircraft, and not the view. */
  get mouseFlies(): boolean { return [...this.table.values()].some((a) => a.bind.mouse === 'stick' && !!(a.def as VectorDef).pull && this.within(a)); }
  get mouseRaw(): boolean { return !!this.mouse?.raw; }
  /**
   * Fullscreen plus keyboard lock, from a click or button press. Only then are Ctrl+W and Esc safe game keys: Chrome
   * otherwise closes the tab or leaves fullscreen. Until then bindings on Ctrl stay silent and prompts show the other key.
   */
  async fullscreen(el?: Element): Promise<boolean> {
    const doc = this.env.document; const target = el ?? doc?.documentElement;
    if (!doc || !target?.requestFullscreen) return false;
    try {
      if (!doc.fullscreenElement) await target.requestFullscreen({ navigationUI: 'hide' });
      const kb = (globalThis.navigator as Navigator & { keyboard?: { lock?(codes: string[]): Promise<void> } }).keyboard;
      if (kb?.lock) { await kb.lock(['Escape', 'Tab', 'ControlLeft', 'KeyW', 'KeyT', 'KeyN', 'KeyS', 'KeyD', 'KeyR']); this.keyboardLocked = true; }
      return true;
    } catch { return false; }
  }
  /** @internal Menus call these. While a menu is open the game's own actions rest and the mouse is free. */
  pushUi(): void { this.ui++; if (this.ui === 1) { this.swallow(); this.mixer.ebb(); this.mouse?.want(false); this.dualsense.relax(); } }
  /** @internal Runs a menu's code at the end of every update(). */
  addUi(f: (dt: number) => void): () => void { this.uiSteps.add(f); return () => this.uiSteps.delete(f); }
  /** What kind of action this is in this game, and in this mode: 'button', 'axis', 'vector', 'look', or null if there is none. */
  typeOf(name: string): ActionType | null { return this.pick(name, null)?.type ?? null; }
  /** @internal All kinds it has, whatever the mode: the zoom of an aircraft is a button, that of a camera in the hand a lever. */
  kindsOf(name: string): ActionType[] { return (this.names.get(name) ?? []).map((i) => this.table.get(i)!.type); }
  /** The game's own actions, of all modes. */
  actionNames(): string[] { return [...this.names].filter(([, ids]) => ids.some((i) => !this.table.get(i)!.modes?.includes('ui'))).map(([n]) => n); }
  /** Does this action mean anything in the present mode? */
  has(name: string): boolean { const a = this.pick(name, null); return !!a && !a.modes?.includes('ui') && this.within(a); }
  /** Has the game taken this away from every device? Then no list of buttons names it, or the player could give it one. What the game itself has given a button since is there again. */
  gone(name: string): boolean { return (this.names.get(name) ?? [name]).every((i) => [this.defaults.get(i), this.table.get(i)?.def].every((d) => !!d && takenAway(d))); }
  /** @internal Is there such an action, in whatever mode? The menus' own do not count. */
  some(test: (a: Action) => boolean): boolean { for (const a of this.table.values()) if (!a.modes?.includes('ui') && !takenAway(a.def) && test(a)) return true; return false; }
  /** Every definition that counts in a mode, by id; with null those that count in all of them. For lists of buttons. */
  idsIn(mode: string | null): string[] { return [...this.table.values()].filter((a) => (mode === null ? !a.modes : a.modes?.includes(mode))).map((a) => a.id); }
  /** Names of the actions that were read while this mode was on; `heard`: with those the engine listens for by itself. */
  askedIn(mode: string, heard = false): Set<string> { return new Set([...this.seen, ...(heard ? this.overheard : [])].map((i) => this.table.get(i)!).filter((a) => !a.modes || a.modes.includes(mode)).map((a) => a.name)); }
  /** @internal */
  popUi(): void { if (this.ui === 0) return; this.ui--; if (this.ui === 0) { this.swallow(); if (this.mouse?.attached) this.mouse.want(true); this.dualsense.resume(); } }

  // ---- rumble -------------------------------------------------------------------------------------------------
  /** One bump: input.rumble({ strong: 0.8, weak: 0.4, seconds: 0.15 }). Bumps add up and never cut each other off. */
  rumble(p: Pulse): void { this.extras.add('haptics'); this.mixer.pulse(p); }
  /** Steady vibration under a name, until you change it: input.hum('engine', 0.1, rpm * 0.3). hum(name, 0, 0) ends it. Silent while a menu is open. */
  hum(id: string, strong: number, weak: number): void { if (strong || weak) this.extras.add('haptics'); this.mixer.hum(id, strong, weak); }
  stopRumble(): void { this.mixer.clear(); }
  /**
   * What this button does from now on: 'Launch', later 'Record'. Prompts, lists and the button on a phone say so until it is told anew; null: as `actions` has it, and so it is again in the next run.
   */
  relabel(name: string, label: string | null): void {
    const a = this.need(name, null, 'input.relabel'), usual = this.defaults.get(a.id)?.label; if (label !== null && (typeof label !== 'string' || !label.trim())) throw new InputError(`input.relabel('${name}', ${JSON.stringify(label)}) has no words.`, `Say what it does now, input.relabel('${name}', 'Record'), or null for what it is called in actions.`);
    if (label === null) this.called.delete(a.id); else this.called.add(a.id); const to = label ?? usual; if (a.def.label !== to) a.def = { ...a.def, label: to };
  }
  /** Those that have another name for now. */
  private readonly called = new Set<string>();
  /** @internal A new run: nothing of the old one stays. */
  /** Everything is called again what `actions` calls it. @internal */
  named(): void { for (const id of this.called) { const a = this.table.get(id)!; a.def = { ...a.def, label: this.defaults.get(id)?.label }; } this.called.clear(); }
  fresh(): void { this.named(); this.bot.fresh(); this.mixer.clear(); this.dualsense.fresh(); this.points.clear(); this.lookScale = 1; this.mouseStick = { x: 0, y: 0 }; this.wheelRest = 0; for (const s of this.state.values()) { s.toggled = false; s.lasts = -1; } this.modeNow = this.modes()[0] ?? null; this.swallow(); }
  /** @internal Whoever listened here belonged to a run that is over, and would keep it: for the inputs of several players, which go on from run to run. */
  desert(): void { this.listeners.clear(); this.uiSteps.clear(); }
  /** @internal Raw pattern for the phone's motor, in milliseconds on, off, on. */
  buzz(pattern: number[]): void { if (this.device === 'touch' && this.opts.rumble > 0) this.env.vibrate(pattern); }

  // ---- bindings -----------------------------------------------------------------------------------------------
  /** The controls of an action on a device, ready for a glyph. Of several buttons only those that the controller in hand has: the touchpad is missing on most, and in Chrome on Linux on all of them. */
  controls(name: AnyName<A>, device: 'pad' | 'keys' = this.device === 'pad' ? 'pad' : 'keys'): string[] {
    const a = this.need(name, null, 'controls'); const b = a.bind;
    if (device === 'pad') return b.padVectors.length ? [...b.padVectors] : b.padAxis ? [b.padAxis] : b.padSide ? [...b.padSide.minus, ...b.padSide.plus] : this.found(b.padButtons);
    const c = controlsOf(a).keys.filter((k) => this.ctrlSafe(k));
    return b.mouse === 'look' ? ['mouse movement'] : c;
  }
  private found(all: readonly string[]): string[] { const n = this.padLike?.buttons.length ?? Infinity, here = all.filter((c) => ALL_PAD_BUTTONS.indexOf(c) < n); return [...(here.length ? here : all)]; }
  label(code: string): string { return keyLabel(code, this.layout); }
  /** Replaces what an action listens to, for example bind('fire', { pad: 'R1' }). Throws if another action already uses it. */
  bind(name: AnyName<A>, change: { pad?: unknown; keys?: unknown }): void {
    const a = this.need(name, null, 'bind');
    const def = { ...a.def, ...change } as ActionDef;
    const next: Action = { ...a, def, bind: compileBindings(a.name, def) };
    const others = [...this.table.values()].filter((x) => x !== a);
    const clash = findClash([next, ...others], next);
    if (clash) { const other = clash.a === next ? clash.b : clash.a; throw new InputError(`'${clash.control}' already belongs to "${other.name}".`, `Bind "${other.name}" to something else first, or use rebind(), which swaps the two.`); }
    this.replace(a.id, next); this.save(); this.emit('bindings', a.id);
  }
  /**
   * For the controls screen: waits for the next button, key or click and makes it the action's first control. If another
   * button had it, the two swap. 'refused' means it belongs to something that cannot move (a stick, WASD); nothing changed.
   * Esc or Options cancels.
   */
  async rebind(name: ButtonName<A>, device: 'pad' | 'keys'): Promise<{ status: 'bound' | 'swapped' | 'refused' | 'cancelled'; control?: string; with?: string }> {
    const a = this.need(name, ['button'], 'rebind');
    if (device !== 'pad' && device !== 'keys') throw new InputError(`rebind('${name}', '${String(device)}') is unknown.`, `Use 'pad' or 'keys' (keyboard and mouse).`);
    this.listening?.done(null);
    this.swallow();
    const control = await new Promise<string | null>((done) => { this.listening = { device, done: (c) => { this.listening = null; this.swallow(); done(c); } }; });
    if (!control) return { status: 'cancelled' };
    const of = (x: Action): string[] => (device === 'pad' ? x.bind.padButtons : x.bind.keyButtons);
    let known = true; try { compileBindings(name, { ...a.def, [device]: control } as ActionDef); } catch { known = false; }
    if (!known) return { status: 'refused', control };
    if (device === 'keys' && !this.ctrlSafe(control)) return { status: 'refused', control };
    const old = (device === 'pad' ? this.found(of(a)) : of(a))[0]; // the one that is shown: the other action would get a button that this controller does not have
    const next = this.with(a, device, [control, ...of(a).filter((c) => c !== control && c !== old)]);
    const rest = [...this.table.values()].filter((x) => x !== a);
    const clash = findClash([next, ...rest], next);
    if (!clash) { this.replace(a.id, next); this.save(); this.emit('bindings', a.id); return { status: 'bound', control }; }
    const other = clash.a === next ? clash.b : clash.a;
    if (other.type !== 'button') return { status: 'refused', control, with: other.id };
    const moved = this.with(other, device, of(other).flatMap((c) => (c !== control ? [c] : old ? [old] : [])));
    if (findClash([next, moved, ...rest.filter((x) => x !== other)])) return { status: 'refused', control, with: other.id };
    this.replace(a.id, next); this.replace(other.id, moved); this.save(); this.emit('bindings', null);
    return { status: 'swapped', control, with: other.id };
  }
  cancelRebind(): void { this.listening?.done(null); }
  get rebinding(): boolean { return this.listening !== null; }
  resetBindings(): void { for (const [n, d] of this.defaults) { const a = this.table.get(n)!; this.replace(n, { ...a, def: { ...d, label: a.def.label }, bind: compileBindings(a.name, d) }); } this.save(); this.emit('bindings', null); } // what it does at this moment it goes on doing

  /**
   * @internal Settings and buttons as another input of this game has them: several play with their own ones, and the menus work with one for all, which is where somebody changes them and what
   * is kept. `buttons`: false for half a keyboard. Light and triggers rest where several play.
   */
  learn(o: Input<any>, buttons = true): void {
    this.opts = { ...o.opts, toggles: { ...o.opts.toggles }, dualsense: false }; if (!buttons) return;
    let news = false; for (const [n, { def, bind }] of o.table) { const a = this.table.get(n); if (a && wired(a.def) !== wired(def)) { this.replace(n, { ...a, def: { ...def, label: a.def.label }, bind }); news = true; } }
    if (news) { this.swallow(); this.emit('bindings', null); }
  }

  dispose(): void { this.off.abort(); this.mixer.clear(); void this.dualsense.disable(); this.listeners.clear(); }

  // =============================================================================================================
  /** Does this definition count in the present mode, menus aside? */
  private within(a: Action): boolean { return !a.modes || (this.modeNow !== null && a.modes.includes(this.modeNow)) || (this.ui > 0 && a.modes.includes('ui')); }
  /** The definition a name stands for right now: the one of this mode, or one of the wanted kind that rests. `fire@plane` means exactly that one. */
  private pick(name: string, types: readonly ActionType[] | null): Action | undefined {
    const ids = this.names.get(name); if (ids?.length === 1) return this.table.get(ids[0]!);
    if (!ids) { // throttle@plane, where only aircraft have one, is the throttle; and what has no mode counts in every one the game has
      const [n, mode] = name.split('@') as [string, string?], one = mode && this.table.get(name) === undefined ? this.names.get(n) : undefined, a = one?.length === 1 ? this.table.get(one[0]!) : this.table.get(name); return one && !(a?.modes ?? [...this.modes(), ...this.sets.map((g) => MODE[g])]).includes(mode!) ? undefined : a;
    }
    let best: Action | undefined, most = -1;
    for (const id of ids) { const a = this.table.get(id)!, s = (!types || types.includes(a.type) ? 2 : 0) + (this.within(a) ? 1 : 0); if (s > most) { most = s; best = a; } }
    return best;
  }
  /** @internal Finds an action or explains what exists. */
  need(name: string, types: readonly ActionType[] | null, call: string): Action {
    const a = this.pick(name, types);
    if (!a) {
      const two = bothSets(String(name), this.sets); if (two) throw new InputError(`${call}('${String(name)}'): no such action.`, `It belongs to another ready-made set. For a game that has both write ${two} in game({ ... }): walking and driving or flying, each with its own buttons.`);
      const near = nearest(String(name), [...this.names.keys()]);
      const own = [...this.names.keys()].filter((n) => !(n in BUILT_IN) || n === 'pause');
      throw new InputError(`${call}('${String(name)}'): no such action.`, near ? `Write '${near}'.` : `Add it under actions in game({ ... }), for example actions: { ${String(name)}: { type: 'button', pad: 'down', keys: 'J', label: 'What it does' } }, or use one of: ${list(own)}.`);
    }
    if (types && !types.includes(a.type)) {
      const how = { button: `pressed('${name}') or held('${name}')`, axis: `value('${name}')`, vector: `vector('${name}')`, look: `look('${name}')` }[a.type];
      const press = { button: `press('${name}') or set('${name}', true)`, axis: `set('${name}', 0.5)`, vector: `vector('${name}', x, y)`, look: 'look(x, y)' }[a.type];
      throw new InputError(`${call}('${name}'): "${name}" is a '${a.type}' action.`, /^(bot|touch)\./.test(call) ? `Move it with pad.${press}.` : `Read it with input.${how}.`);
    }
    return a;
  }
  private read(name: string, type: ActionType | readonly ActionType[], call: string): State {
    const a = this.need(name, (Array.isArray(type) ? type : [type]) as ActionType[], `input.${call}`);
    (this.quiet ? this.heard : this.asked).add(a.name); if (this.within(a) || a.modes?.includes('ui')) (this.quiet ? this.overheard : this.seen).add(a.id);
    if (this.frame === 0) throw new InputError(`input.${call}('${name}') was read before the first input.update().`, `In build() nothing is pressed yet: read it in update(), or in a sequence of g.run().`);
    return this.state.get(a.id)!;
  }
  private add(name: string, defs: ActionDefs): void { const all = compileActions(name, defs); this.names.set(name, all.map((a) => a.id)); for (const a of all) { this.table.set(a.id, a); this.defaults.set(a.id, a.def); this.state.set(a.id, fresh()); } }
  private modes(): string[] { return [...new Set([...this.table.values()].flatMap((a) => (a.modes ?? []).filter((m) => m !== 'ui')))]; }
  private live(a: Action): boolean { return this.listening ? false : this.ui ? !!a.modes?.includes('ui') : !a.modes || (this.modeNow !== null && a.modes.includes(this.modeNow)); }
  private emit<K extends keyof Events>(type: K, v: Events[K]): void { for (const f of [...(this.listeners.get(type) ?? [])]) f(v); }
  private with(a: Action, device: 'pad' | 'keys', controls: string[]): Action { const def = { ...a.def, [device]: controls } as ActionDef; return { ...a, def, bind: compileBindings(a.name, def) }; }
  private replace(id: string, a: Action): void { this.table.set(id, a); this.state.set(id, fresh()); }

  private evaluate(a: Action, dt: number, m: { dx: number; dy: number }, turn: { yaw: number; pitch: number } | null): void {
    const s = this.state.get(a.id)!;
    s.pressed = false; s.released = false; s.pressAge += dt; s.yaw = 0; s.pitch = 0;
    if (!this.live(a)) {
      if (s.down) { s.down = false; s.released = true; } if (s.lasts >= 0) letGo(s); // a menu came up while it was down
      s.pad.raw = s.pad.fired = s.keys.raw = s.keys.fired = s.virtual = false; s.pad.for = s.keys.for = s.value = s.downFor = s.axis = s.digital = s.x = s.y = 0; s.pressAge = Infinity; // twenty of them rest in every step
      if (a.type === 'look' && this.pick(a.name, null) === a) { this.bot.takeLook(a.name); this.touch.takeLook(a.name); }
      return;
    }
    if (a.type === 'button') this.button(a, a.def as ButtonDef, s, dt);
    else if (a.type === 'axis') this.axis(a, a.def as AxisDef, s, dt);
    else if (a.type === 'vector') this.vec(a, a.def as VectorDef, s, m, dt);
    else this.turnView(a, a.def as LookDef, s, m, turn, dt);
  }

  private button(a: Action, d: ButtonDef, s: State, dt: number): void {
    const travel = Math.max(0, ...a.bind.padButtons.map((c) => this.padValue(c)));
    const key = Math.max(0, ...a.bind.keyButtons.map((c) => this.keyValue(c)));
    const bot = this.bot.readValue(a.name), thumb = this.touch.readValue(a.name), virtual = Math.max(bot, thumb);
    const point = this.points.get(a.name) ?? d.pressPoint ?? 0.3;
    // Hysteresis on the trigger's travel, so a trembling finger does not chatter.
    const p = this.half(s.pad, travel >= (s.pad.raw ? point * 0.65 : point), false, pressKind(d, 'pad'), a, dt, 'pad');
    const k = this.half(s.keys, key > 0, a.bind.keyButtons.some((c) => this.keysDown.get(c)?.again), pressKind(d, 'keys'), a, dt, 'keys');
    const finger = virtual >= point;
    let down = p.down || k.down || finger;
    let press = p.press || k.press || (finger && !s.virtual);
    s.virtual = finger;
    s.value = Math.max(travel, key, virtual);
    const was = s.down;
    const way = this.way(a);
    if (way !== 'hold') {
      // The autopilot, and a thumb that runs by pushing further, hold for as long as they mean it.
      const held = bot >= point || (thumb >= point && this.touch.steady === a.name);
      if (press && !held) { s.again = s.toggled; if (way === 'press') s.toggled = !s.toggled; else { s.toggled = true; s.lasts = 0; press = !s.again; } } else if (s.lasts >= 0) { if (down) s.lasts += dt; else letGo(s); }
      if (s.toggled && RUNS.has(a.name) && s.downFor > 0.2 && s.lasts < 0) { const m = this.names.has('move') ? this.state.get(this.pick('move', ['vector'])?.id ?? '') : undefined; if (m && Math.hypot(m.x, m.y) < 0.1) s.toggled = false; }
      down = s.toggled || held; press = press && down;
    } else { s.toggled = false; s.lasts = -1; }
    if (down && !was) for (const n of ENDS[a.name] ?? []) { const o = this.names.has(n) ? this.state.get(this.pick(n, ['button'])?.id ?? '') : undefined; if (o?.toggled && o.lasts < 0) o.toggled = false; } // what is held down goes on
    s.down = down; s.pressed = press; s.released = was && !down;
    s.downFor = down ? (press ? 0 : s.downFor + dt) : 0;
    if (press) s.pressAge = 0;
  }
  private half(h: Half, raw: boolean, again: boolean | undefined, kind: PressKind, a: Action, dt: number, on: 'pad' | 'keys'): { down: boolean; press: boolean } {
    const edge = raw && (!h.raw || !!again);
    const ended = !raw && h.raw;
    const lasted = h.for;
    h.for = raw ? (edge ? 0 : h.for + dt) : 0; h.raw = raw;
    if (kind === 'press') return { down: raw, press: edge };
    if (kind === 'tap') { const t = ended && lasted < this.tapLimit(a, on); return { down: t, press: t }; }
    const first = raw && !h.fired && h.for >= ((a.def as ButtonDef).holdSeconds ?? 0.4);
    h.fired = raw && (h.fired || first);
    return { down: h.fired, press: first };
  }
  /** A tap is shorter than the hold it shares its control with on this device: at that moment the hold has come. */
  private tapLimit(a: Action, on: 'pad' | 'keys'): number {
    const of = (x: Action): readonly string[] => (on === 'pad' ? x.bind.padButtons : x.bind.keyButtons), mine = of(a);
    for (const b of this.table.values()) if (b !== a && b.type === 'button' && overlap(a, b) && pressKind(b.def as ButtonDef, on) === 'hold' && of(b).some((c) => mine.includes(c))) return (b.def as ButtonDef).holdSeconds ?? 0.4;
    return ((a.def as ButtonDef).holdSeconds ?? 0.3) + 1e-6;
  }

  private axis(a: Action, d: AxisDef, s: State, dt: number): void {
    let pad = 0;
    const b = a.bind;
    if (b.padAxis) pad = this.padAxisValue(b.padAxis, d.curve ?? 1);
    if (b.padSide) { const v = Math.max(0, ...b.padSide.plus.map((c) => this.padValue(c))) - Math.max(0, ...b.padSide.minus.map((c) => this.padValue(c))); pad = big(pad, Math.sign(v) * Math.abs(v) ** (d.curve ?? 1)); }
    let key = 0;
    if (b.keySide) {
      const side = (cs: string[]): number => Math.max(0, ...cs.map((c) => this.keyValue(c, true)));
      const target = side(b.keySide.plus) - side(b.keySide.minus);
      const back = target === 0 || Math.sign(target) !== Math.sign(s.digital || target);
      const seconds = back ? (d.fall ?? 0) : (d.rise ?? 0);
      s.digital = seconds > 0 ? approach(s.digital, target, dt / seconds) : target;
      key = s.digital;
    }
    s.axis = [pad, key, this.bot.readValue(a.name), this.touch.readValue(a.name)].reduce(big);
  }

  private vec(a: Action, d: VectorDef, s: State, m: { dx: number; dy: number }, dt: number): void {
    const flip = turned(a) && this.opts.invertY ? -1 : 1, found: { x: number; y: number }[] = a.bind.padVectors.map((v) => { const t = curved(this.padStick(v), d.curve ?? 1); return { x: t.x, y: (v === 'dpad' ? t.y : (d.pull ? -t.y : t.y) * flip) || 0 }; });
    if (a.bind.keyQuad) found.push(this.quad(a.bind.keyQuad));
    if (a.bind.mouse === 'stick') {
      // The stick of an aircraft leans well over for a hand's breadth on the desk and sinks back in a second, or one would never get round a bend; a glance to the side springs back at once.
      const k = (d.pull ? 0.0065 : 0.0038) * this.opts.mouseSensitivity;
      const leak = Math.exp(-dt / (d.pull ? 1 : 0.3));
      let x = this.mouseStick.x * leak + m.dx * k; let y = this.mouseStick.y * leak + m.dy * k * (this.opts.invertY ? 1 : -1);
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      this.mouseStick = { x, y }; found.push(this.mouseStick);
    }
    const bot = this.bot.readVector(a.name), thumb = this.touch.readVector(a.name); if (bot) found.push(bot); if (thumb) found.push({ x: thumb.x, y: thumb.y * flip });
    const best = found.reduce((p, q) => (Math.hypot(q.x, q.y) > Math.hypot(p.x, p.y) ? q : p), { x: 0, y: 0 });
    s.x = best.x; s.y = best.y;
  }

  private turnView(a: Action, d: LookDef, s: State, m: { dx: number; dy: number }, turn: { yaw: number; pitch: number } | null, dt: number): void {
    const o = this.opts; const flip = o.invertY ? -1 : 1;
    const speed = (d.speed ?? 170) * DEG;
    for (const v of a.bind.padVectors) {
      const raw = this.padStick(v); const t = curved(raw, d.curve ?? 1.8);
      s.ramp = raw.tilt > 0.97 ? Math.min(1, s.ramp + dt / 0.4) : 0; // full tilt speeds up after a moment, for turning around
      const rate = speed * o.padSensitivity * this.lookScale * (1 + 0.5 * s.ramp) * dt;
      s.yaw -= t.x * rate; s.pitch += t.y * rate * 0.7 * flip;
    }
    if (a.bind.keyQuad) { const q = this.quad(a.bind.keyQuad); const rate = speed * 0.6 * this.lookScale * dt; s.yaw -= q.x * rate; s.pitch += q.y * rate * 0.7 * flip; }
    if (a.bind.mouse === 'look') { const k = 0.04 * DEG * o.mouseSensitivity * this.lookScale; s.yaw -= m.dx * k; s.pitch -= m.dy * k * flip; }
    if (d.gyro && turn) { s.yaw += turn.yaw * o.gyroSensitivity * this.lookScale; s.pitch += turn.pitch * o.gyroSensitivity * this.lookScale; }
    const bot = this.bot.takeLook(a.name); if (bot) { s.yaw += bot.yaw; s.pitch += bot.pitch; }
    const finger = this.touch.takeLook(a.name); if (finger) { const k = o.touchSensitivity * this.lookScale; s.yaw += finger.yaw * k; s.pitch += finger.pitch * k * flip; }
  }

  // ---- raw controls ---------------------------------------------------------------------------------------------
  private padValue(c: string): number {
    if (this.swallowed.has(`pad:${c}`)) return 0;
    const v = this.padButtons[ALL_PAD_BUTTONS.indexOf(c)] ?? 0;
    return c === 'L2' || c === 'R2' ? axial(v, 0.04, 0.96) : v;
  }
  private padStick(v: PadVector): { x: number; y: number; tilt: number } {
    if (v === 'dpad') {
      const x = this.padValue('right') - this.padValue('left'); const y = this.padValue('up') - this.padValue('down');
      const l = Math.hypot(x, y); return l > 0 ? { x: x / l, y: y / l, tilt: 1 } : { x: 0, y: 0, tilt: 0 };
    }
    const o = v === 'leftStick' ? 0 : 2;
    const t = radial(this.padAxes[o] ?? 0, this.padAxes[o + 1] ?? 0, this.opts.deadZone, 0.95);
    return { x: t.x, y: -t.y || 0, tilt: t.tilt };
  }
  private padAxisValue(c: string, curve: number): number {
    if (c === 'L2' || c === 'R2') return this.padValue(c) ** curve;
    const i = c.startsWith('left') ? 0 : 2;
    const v = c.endsWith('.x') ? (this.padAxes[i] ?? 0) : -(this.padAxes[i + 1] ?? 0);
    const t = axial(v, this.opts.deadZone * 0.7, 0.97);
    return Math.sign(t) * Math.abs(t) ** curve;
  }
  private keyValue(c: string, asAxis = false): number {
    if (this.swallowed.has(`key:${c}`) || !this.ctrlSafe(c)) return 0;
    const k = this.keysDown.get(c);
    return !k ? 0 : k.down || k.presses > 0 || (asAxis && k.wheel > 0) ? 1 : 0;
  }
  private quad(q: { up: string[]; down: string[]; left: string[]; right: string[] }): { x: number; y: number } {
    const v = (cs: string[]): number => Math.max(0, ...cs.map((c) => this.keyValue(c)));
    const x = v(q.right) - v(q.left); const y = v(q.up) - v(q.down);
    const l = Math.hypot(x, y); return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  /** Ctrl+W closes the tab unless the keyboard is locked in fullscreen, so Ctrl is not a game key before that. */
  private ctrlSafe(c: string): boolean { return !(c === 'ControlLeft' || c === 'ControlRight') || !this.env.document || (this.keyboardLocked && !!this.env.document.fullscreenElement); }
  /** Controls that are down now must be let go before they mean anything in the new mode. */
  private swallow(): void {
    ALL_PAD_BUTTONS.forEach((c, i) => { if ((this.padButtons[i] ?? 0) > 0.1) this.swallowed.add(`pad:${c}`); });
    for (const [c, k] of this.keysDown) { if (k.down) this.swallowed.add(`key:${c}`); k.presses = 0; k.wheel = 0; }
  }
  private key(c: string): KeyState { let k = this.keysDown.get(c); if (!k) { k = { down: false, presses: 0, again: false, wheel: 0 }; this.keysDown.set(c, k); } return k; }
  /** A key that goes down once more has been let go in between, even if nobody said so: when Chrome takes the mouse away with Esc, it keeps that key's release to itself. */
  private keyDown(c: string): void { const k = this.key(c); if (k.down) this.swallowed.delete(`key:${c}`); k.again = true; k.down = true; k.presses++; this.signal('kbm', 1, true); }
  private keyUp(c: string): void { this.key(c).down = false; this.swallowed.delete(`key:${c}`); }
  private releaseAll(): void { this.mouse?.loose(); for (const k of this.keysDown.values()) { k.down = false; k.presses = 0; k.wheel = 0; } this.swallowed.clear(); }
  /** @internal The touch layer reports fingers here. */
  signal(kind: DeviceKind, amount: number, hard: boolean): void {
    const changed = hard ? this.tracker.hard(kind) : this.tracker.soft(kind, amount);
    if (hard || amount > 0.2) this.idleSeconds = 0;
    if (hard && this.bot.active) { this.bot.clear(); this.emit('takeover', kind); }
    if (!changed) return; this.sender.forget();
    if (kind === 'touch' && this.ui) this.lifted(() => { if (this.device === kind) this.emit('device', kind); }); else this.emit('device', kind);
  }
  /**
   * A finger in a menu made for keys or a controller: what lies under it must not grow, move or be exchanged before it has done what it came for. So the screen changes for
   * fingers once this one is up and its click has been heard.
   */
  private lifted(then: () => void): void {
    const w = this.env.window, off = new AbortController(); if (!w) { then(); return; } let late: ReturnType<typeof setTimeout> | undefined; const signal = AbortSignal.any([off.signal, this.off.signal]);
    const go = (): void => { clearTimeout(late); if (!off.signal.aborted) { off.abort(); then(); } };
    w.addEventListener('click', () => setTimeout(go), { signal, capture: true }); for (const e of ['pointerup', 'pointercancel']) w.addEventListener(e, () => { late = setTimeout(go, 350); }, { signal, capture: true }); // drawn across the glass there is no click
  }

  private pollPads(dt: number): void {
    const list = this.env.getGamepads() ?? [];
    const seen = new Set<number>();
    const hid = this.dualsense.on ? this.dualsense.report : null;
    let best: PadLike | null = null;
    let used = false;
    this.unsupportedPad = null;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || !p.connected) continue;
      if (!inOrder(p)) { this.unsupportedPad = p.id; continue; }
      // While WebHID is on, the same DualSense is read from its own reports: in Bluetooth's full mode the Gamepad API can freeze.
      if (hid && /054c.*(0ce6|0df2)|dualsense/i.test(p.id)) continue;
      seen.add(p.index); this.meet(p.index, p.id); this.padLike ??= p;
      const now = p.buttons.map((b) => b.value);
      if (this.watch(p.index, now, p.axes, dt, p)) { best = p; used = true; } else if (!used && this.activePad === p.index) best = p;
    }
    if (hid) {
      seen.add(99); this.meet(99, 'DualSense (054c 0ce6, WebHID)');
      if (this.watch(99, hid.buttons, hid.axes, dt) || (this.activePad === 99 && !used) || !best) best = { id: this.known.get(99)!, index: 99, connected: true, mapping: 'standard', axes: hid.axes, buttons: hid.buttons.map((value) => ({ value })) };
    }
    for (const [i, id] of this.known) {
      if (seen.has(i)) continue;
      this.known.delete(i); this.pads.delete(i);
      if (i === this.activePad) { this.activePad = -1; if (this.device === 'pad' && !(seen.has(99) && i !== 99)) this.requestPause('controller'); }
      this.emit('pad', { id, connected: false });
    }
    if (!best && seen.size) { const i = [...seen][0]!; best = [...Array(list.length).keys()].map((n) => list[n]).find((p) => p?.index === i) ?? null; }
    this.padLike = best;
    if (best) this.activePad = best.index;
    this.padButtons = best ? best.buttons.map((b) => b.value) : [];
    this.padAxes = best ? best.axes : [0, 0, 0, 0];
    if (this.unfocused()) { this.padButtons = []; this.padAxes = [0, 0, 0, 0]; }
    if (this.env.within || this.env.hub) this.leaveToHub(dt);
    for (const s of this.swallowed) if (s.startsWith('pad:')) { const i = ALL_PAD_BUTTONS.indexOf(s.slice(4)); if ((this.padButtons[i] ?? 0) <= 0.1) this.swallowed.delete(s); }
  }
  /**
   * On 52in1 two things on a controller are the hub's: PS, and Create with Options, which open its bar when they are held for a second. So whichever of the two goes down first
   * waits a tenth of a second for the other one, and both together mean nothing here. Whoever lets go of one of them sooner than that has pressed it all the same.
   */
  private readonly pair = { for: [0, 0], both: false };
  private leaveToHub(dt: number): void {
    const b = this.padButtons, p = this.pair, create = 8, down = [0, 1].map((i) => (b[create + i] ?? 0) > 0.3); if (down[0] && down[1]) p.both = true;
    [0, 1].forEach((i) => {
      const was = p.for[i]!; p.for[i] = down[i] ? was + dt : 0; const tapped = !down[i] && was > 0 && was <= PAIR && !p.both;
      if (b.length > create + i) b[create + i] = tapped ? 1 : p.both || p.for[i]! <= PAIR ? 0 : b[create + i]!;
    });
    if (!down[0] && !down[1]) p.both = false; if (b.length > PS) b[PS] = 0;
  }
  private meet(i: number, id: string): void { if (!this.known.has(i)) { this.known.set(i, id); this.emit('pad', { id, connected: true }); } }
  /** Device switching: a button press counts at once, a stick only when it is clearly pushed. Returns true if this pad was used. `p`: that one is in the hand then, and whoever writes a prompt because of the press has to know which buttons it has. */
  private watch(i: number, now: readonly number[], axes: readonly number[], dt: number, p: PadLike | null = null): boolean {
    const before = this.pads.get(i) ?? []; this.pads.set(i, [...now]); // Chrome reveals a pad by its first press, so that press counts
    if (this.unfocused()) return false;
    const used = now.some((v, b) => b !== PS && v >= 0.3 && (before[b] ?? 0) < 0.3);
    if (used) { if (p) this.padLike = p; this.signal('pad', 1, true); }
    const tilt = Math.max(Math.hypot(axes[0] ?? 0, axes[1] ?? 0), Math.hypot(axes[2] ?? 0, axes[3] ?? 0));
    if (tilt > 0.35) { this.tracker.busy('pad'); this.idleSeconds = 0; this.signal('pad', (tilt - 0.3) * dt * 12, false); }
    return used;
  }
  /** Another window has the keyboard: a pad press is meant for that one. Pages that never had focus (embeds) still work. */
  private unfocused(): boolean { const d = this.env.document; if (!d?.hasFocus) return false; if (d.hasFocus()) { this.hadFocus = true; return false; } return this.hadFocus; }

  /** @internal */
  requestPause(why: Input<A>['pauseReason']): void {
    if (this.ui && (why === 'button' || why === 'mouse')) return; // a menu frees the mouse by itself
    this.pauseReason = why; if (this.ui) this.emit('away', why as Events['away']); else this.pausePulse = true;
  }
  /** Leaving would take something from the player, or from others: a round of 52in1. Then closing the page asks first even there; else 52in1 asks where it wants to. */
  stays = false;

  private listenStep(): void {
    const l = this.listening!;
    const down = ALL_PAD_BUTTONS.filter((c, i) => (this.padButtons[i] ?? 0) > 0.6 && !this.swallowed.has(`pad:${c}`));
    if (down.includes('options') || (this.keysDown.get('Escape')?.presses ?? 0) > 0) { l.done(null); return; }
    if (l.device === 'pad') { const c = down.find((x) => x !== 'ps'); if (c) l.done(c); return; }
    for (const [c, k] of this.keysDown) if (k.presses > 0 && !this.swallowed.has(`key:${c}`)) { l.done(c); return; }
  }

  // ---- rumble out -------------------------------------------------------------------------------------------------
  private rumbleStep(dt: number): void {
    const m = this.mixer.mix(dt, this.ui > 0); const g = this.opts.rumble;
    const scaled: Mix = { strong: m.strong * g, weak: m.weak * g, leftTrigger: m.leftTrigger * g, rightTrigger: m.rightTrigger * g };
    const what = this.sender.step(scaled, dt);
    if (!what) return;
    if (this.device === 'touch') { if (what === 'send') this.env.vibrate(phonePattern(scaled)); return; }
    if (this.device !== 'pad') { if (what === 'send') this.sender.forget(); this.dualsense.rumble(0, 0); return; }
    if (this.dualsense.on && this.activePad === 99) { this.dualsense.rumble(scaled.strong, scaled.weak); return; }
    const act = this.padLike?.vibrationActuator;
    if (!act) return;
    const quiet = (): void => {};
    if (what === 'stop') { void act.reset?.().catch(quiet); return; }
    const triggers = scaled.leftTrigger + scaled.rightTrigger > 0.01 && act.effects?.includes('trigger-rumble');
    void act.playEffect(triggers ? 'trigger-rumble' : 'dual-rumble', { duration: 250, strongMagnitude: scaled.strong, weakMagnitude: scaled.weak, ...(triggers ? { leftTrigger: scaled.leftTrigger, rightTrigger: scaled.rightTrigger } : {}) }).catch(quiet);
  }

  // ---- page events ------------------------------------------------------------------------------------------------
  private connect(): void {
    const w = this.env.window; const doc = this.env.document; const signal = this.off.signal;
    void this.env.layoutMap()?.then((m) => { this.layout = m; this.emit('bindings', null); }).catch(() => {});
    if (!w) return;
    // Keys that nobody pressed on a keyboard may carry only their letter: 52in1's harness sends "w" for KeyW.
    const codeOf = (e: KeyboardEvent): string => (/^[a-z]$/.test(e.code) ? `Key${e.code.toUpperCase()}` : e.code);
    const typing = (e: Event): boolean => { const t = e.target as HTMLElement | null; return !!t?.closest?.('input:not([type=range]):not([type=checkbox]), textarea, [contenteditable=true]'); };
    const bound = (c: string): boolean => [...this.table.values()].some((a) => this.live(a) && controlsOf(a).keys.includes(c));
    // A key of the game stays with the game while a sheet or a menu is up as well. Tab always does: the browser takes it to go on to the next thing on the page, and in the frame of 52in1 the keyboard goes with it.
    const ours = (c: string): boolean => c === 'Tab' || [...this.table.values()].some((a) => controlsOf(a).keys.includes(c));
    w.addEventListener('keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (typing(e)) return;
      if (/^(Meta|OS)|^F1[12]$/.test(e.code) || (e.ctrlKey && e.shiftKey && /^Key[IJC]$/.test(e.code))) return; // browser and DevTools keys
      const code = codeOf(e); if (this.listening || ours(code)) e.preventDefault();
      if (e.repeat) return; this.keyDown(code); if (code !== 'Escape') this.mouse?.key();
    }, { signal });
    w.addEventListener('keyup', (ev) => this.keyUp(codeOf(ev as KeyboardEvent)), { signal });
    // After a tap a browser sends what a mouse would have done there. Chrome says so; Safari and Firefox do not: with them whatever a mouse does right after a finger was on the glass is still that finger, or every tap on a phone would fire the gun.
    let finger = -Infinity; for (const t of ['pointerdown', 'pointerup', 'pointercancel']) w.addEventListener(t, (e) => { if ((e as PointerEvent).pointerType === 'touch') finger = e.timeStamp; }, { signal, capture: true });
    const fromTouch = (e: MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } | null }): boolean => e.sourceCapabilities?.firesTouchEvents ?? e.timeStamp - finger < 1000;
    const echoes = new Set<number>(); // buttons that went down as the echo of a tap come up as one; every other one that comes up was held, however short a time ago a finger was on the glass
    w.addEventListener('mousedown', (ev) => {
      const e = ev as MouseEvent; const c = MOUSE_BUTTON_NAMES[e.button];
      if (!c) return; if (fromTouch(e)) { echoes.add(e.button); return; } echoes.delete(e.button);
      if (e.button !== 0 && bound(c)) e.preventDefault(); // no middle-click scrolling, no history back
      this.signal('kbm', 1, true); if (this.mouse?.press(e.target, e.button)) return; // first of all it is in the hand again: a stage that a finger has played on keeps the mouse to itself
      if ((e.target as Element | null)?.closest?.('[data-do=back]')) this.cancelRebind(); // the way out of the page is no new button for anything
      if (!this.listening && (e.target as Element | null)?.closest?.('button, a, input, select, [data-ui]')) return;
      this.keyDown(c);
    }, { signal });
    w.addEventListener('mouseup', (ev) => { const e = ev as MouseEvent; const c = MOUSE_BUTTON_NAMES[e.button]; if (!c || echoes.delete(e.button)) return; if (e.button >= 3 && bound(c)) e.preventDefault(); if (this.mouse?.lifts(e.button)) this.keyDown(c); this.keyUp(c); }, { signal });
    w.addEventListener('mousemove', (ev) => {
      const e = ev as MouseEvent; if (fromTouch(e)) return;
      const d = Math.hypot(e.movementX, e.movementY); if (d === 0) return;
      if (!this.mouse?.captured) { this.cursor.x = e.clientX; this.cursor.y = e.clientY; this.cursor.moved = true; }
      if (d >= 3) this.tracker.busy('kbm');
      this.signal('kbm', d / 60, false);
    }, { signal });
    w.addEventListener('wheel', (ev) => {
      const e = ev as WheelEvent & { wheelDeltaY?: number }; if (e.deltaY === 0) return;
      const c = e.deltaY < 0 ? 'WheelUp' : 'WheelDown';
      if (bound(c) || this.listening) e.preventDefault();
      // A mouse notch is always 120 in wheelDeltaY, whatever the system scrolls. A trackpad sends many small steps that add up.
      const part = (e.wheelDeltaY ? -e.wheelDeltaY / 120 : e.deltaY / (e.deltaMode === 1 ? 3 : 100));
      this.wheelRest = Math.sign(part) === Math.sign(this.wheelRest) ? this.wheelRest + part : part;
      const notches = Math.trunc(Math.abs(this.wheelRest) + 1e-6); if (notches === 0) return;
      this.wheelRest -= Math.sign(this.wheelRest) * notches;
      const k = this.key(c); k.presses = Math.min(5, k.presses + notches); k.again = true; k.wheel = Math.min(5 * WHEEL_HOLD, k.wheel + notches * WHEEL_HOLD);
      this.signal('kbm', 1, true);
    }, { signal, passive: false });
    w.addEventListener('contextmenu', (e) => { if (bound('MouseRight') || this.mouse?.captured) e.preventDefault(); }, { signal });
    w.addEventListener('pointerdown', (ev) => { if ((ev as PointerEvent).pointerType === 'touch') this.signal('touch', 1, true); }, { signal });
    w.addEventListener('blur', () => { this.releaseAll(); if (this.hadFocus) this.requestPause('hidden'); }, { signal });
    w.addEventListener('pagehide', () => this.dualsense.relax(), { signal });
    w.addEventListener('beforeunload', (e) => { if (this.mouse?.captured && (!this.env.hub || this.stays)) e.preventDefault(); }, { signal }); // Ctrl+W while playing asks first
    if (!doc) return;
    this.mouse = new MouseCapture(doc, signal, () => this.requestPause('mouse'), () => this.keyDown('MouseLeft'), (button) => { const c = MOUSE_BUTTON_NAMES[button]; if (c) this.keyUp(c); });
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'hidden') { this.releaseAll(); this.mixer.hush(); this.dualsense.relax(); this.requestPause('hidden'); } else if (!this.ui) this.dualsense.resume();
    }, { signal });
    doc.addEventListener('fullscreenchange', () => { if (!doc.fullscreenElement) this.keyboardLocked = false; this.emit('bindings', null); }, { signal });
  }

  // ---- storage ------------------------------------------------------------------------------------------------------
  private save(): void {
    if (!this.kept) return;
    const bindings: Record<string, { pad?: unknown; keys?: unknown }> = {};
    for (const [n, a] of this.table) { const now = a.def as ButtonDef; if (wired(this.defaults.get(n)!) !== wired(now)) bindings[n] = { pad: now.pad ?? null, keys: now.keys ?? null }; }
    const same = (k: string): boolean => JSON.stringify(this.opts[k as keyof Settings]) === JSON.stringify(this.start[k as keyof Settings]); // what nobody has touched is not kept: it may change with the next version of the game
    this.kept.write({ settings: Object.fromEntries(Object.entries(this.opts).filter(([k]) => !same(k))), bindings });
  }
  /** What was kept can be older than the game, or damaged: whatever does not fit any more is dropped by itself, never thrown, and the rest counts. */
  private load(): void {
    if (!this.kept) return;
    const { v: form, value } = this.kept.read(), of = (o: unknown): [string, any][] => (isFields(o) ? Object.entries(o) : []), one = (f: () => void): void => { try { f(); } catch { /* a setting that is gone or out of range, an action that is no more, a button that is none */ } };
    for (const [k, v] of of(value['settings'])) if (k !== 'toggles') one(() => { this.checkSetting(k, v); if (form > 1 || v !== DEFAULTS[k as keyof Settings]) this.opts = { ...this.opts, [k]: v }; });
      else for (const [n, on] of of(v)) if (typeof on === 'boolean') one(() => { this.need(n, ['button'], 'load'); this.opts = { ...this.opts, toggles: { ...this.opts.toggles, [n]: on } }; });
    const own = new Map<string, Action>();
    for (const [n, b] of of(value['bindings'])) one(() => { const a = this.table.get(n); if (!a || takenAway(a.def) || !isFields(b)) return; const def = { ...a.def, pad: b['pad'] ?? undefined, keys: b['keys'] ?? undefined } as ActionDef; this.replace(n, { ...a, def, bind: compileBindings(a.name, def) }); own.set(n, a); });
    // This version may need a button that he has given to something else: only that one goes back to where the game has it, and whatever it meets there after it.
    for (let c; (c = findClash([...this.table.values()])); ) { const back = [c.a.id, c.b.id].filter((n) => own.has(n)); if (!back.length) break; for (const n of back) { this.replace(n, own.get(n)!); own.delete(n); } }
    if (form < 2) { if (this.opts.dualsense === false) this.opts = { ...this.opts, dualsense: null }; this.save(); } // every setting was written then, also those nobody had ever touched
  }
  private checkSetting(k: string, v: unknown): void {
    const like = DEFAULTS[k as keyof Settings];
    if (!(k in DEFAULTS)) { const near = nearest(k, Object.keys(DEFAULTS)); throw new InputError(`No input setting named "${k}".`, near ? `Write "${near}".` : `Settings are: ${list(Object.keys(DEFAULTS))}.`); }
    const r = RANGES[k as keyof Settings];
    if (r) needNumber(`Setting ${k}`, v, r[0], r[1]);
    else if (k in CHOICES) { if (!CHOICES[k]!.includes(v)) throw new InputError(`Setting ${k} is ${JSON.stringify(v)}.`, `Use ${list(CHOICES[k]!.map(String))}.`); }
    else if (typeof v !== typeof like || v === null) throw new InputError(`Setting ${k} is ${JSON.stringify(v)}.`, `Pass ${typeof like === 'boolean' ? 'true or false' : 'an object like { crouch: true }'}.`);
    else if (k === 'toggles') for (const n of Object.keys(v as object)) this.need(n, ['button'], 'set({ toggles })');
  }
}
/** Does it turn the view, or lift the nose of an aircraft? Then the player may want up and down the other way round. */
export const turned = (a: Action): boolean => a.type === 'look' || (a.type === 'vector' && (!!(a.def as VectorDef).pull || a.bind.mouse === 'stick'));
/** The button of a switch comes up: it was only a tap, or it was held. */
function letGo(s: State): void { if (s.again || s.lasts > TAP) s.toggled = false; s.lasts = -1; }
const big = (a: number, b: number): number => (Math.abs(b) > Math.abs(a) ? b : a);

/** Phones have one motor with one strength, so strength becomes the share of each 40 ms it runs. */
export function phonePattern(m: Mix): number[] {
  const s = Math.min(1, Math.max(m.strong, m.weak * 0.7, m.leftTrigger * 0.6, m.rightTrigger * 0.6));
  if (s > 0.85) return [150];
  const on = Math.max(8, Math.round(40 * s)); const off = Math.max(4, 40 - on);
  return [on, off, on, off, on, off, on];
}

export function browserEnv(): InputEnv {
  const g = globalThis as unknown as { window?: Window; document?: Document; navigator?: Navigator & { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } } };
  const nav = g.window ? g.navigator : undefined; // Node has a navigator too, but no pads
  let storage: Storage | null = null;
  try { storage = g.window?.localStorage ?? null; } catch { /* blocked by the player's privacy settings */ }
  return {
    window: g.window ?? null, document: g.document ?? null, hub: g.window ? hubSettings() : null, hid: undefined, storage,
    getGamepads: () => (g.window ? (gamepads() as unknown as ArrayLike<PadLike | null>) : []),
    vibrate: (p) => (nav?.userActivation?.hasBeenActive === false ? false : (nav?.vibrate?.(p) ?? false)), // Chrome logs an error before the first tap
    layoutMap: () => nav?.keyboard?.getLayoutMap?.(),
    coarse: !!g.window?.matchMedia?.('(hover: none) and (pointer: coarse)').matches, within: !!g.window && g.window.parent !== g.window,
  };
}

export function createInput<const A extends Record<string, ActionDefs>>(options: InputOptions<A>): Input<A> { return new Input(options); }
