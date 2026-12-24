// Fake devices for tests, and scripts that play a game. Works in Node and in the page.
import { InputError } from './errors.ts';
import { PAD_BUTTONS, key, padButton } from './controls.ts';
import type { Input, PadLike } from './input.ts';

/** A pad that does what the test says: pad.press('cross'); pad.stick('left', 0, 1); pad.release('cross'). */
export class FakePad implements PadLike {
  readonly id: string; readonly index: number; readonly mapping = 'standard';
  connected = true;
  axes: number[] = [0, 0, 0, 0];
  buttons: { value: number; pressed: boolean; touched: boolean }[] = PAD_BUTTONS.map(() => ({ value: 0, pressed: false, touched: false }));
  /** Every rumble command the game sent. */
  readonly rumbles: { type: string; duration?: number; strongMagnitude?: number; weakMagnitude?: number; leftTrigger?: number; rightTrigger?: number }[] = [];
  readonly vibrationActuator: NonNullable<PadLike['vibrationActuator']>;
  constructor(o: { id?: string; index?: number; triggerRumble?: boolean } = {}) {
    this.id = o.id ?? 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'; this.index = o.index ?? 0;
    this.vibrationActuator = {
      effects: o.triggerRumble ? ['trigger-rumble', 'dual-rumble'] : ['dual-rumble'],
      playEffect: async (type, p) => { this.rumbles.push({ type, ...p }); return 'complete'; },
      reset: async () => { this.rumbles.push({ type: 'reset' }); return 'complete'; },
    };
  }
  /** Buttons are 0..1; L2 and R2 can be part way. */
  set(name: string, value: number): void {
    const i = (PAD_BUTTONS as readonly string[]).indexOf(padButton(name, 'FakePad.set'));
    if (i < 0) throw new InputError(`FakePad has no '${name}'.`, `The Gamepad API only reports: ${PAD_BUTTONS.join(', ')}.`);
    this.buttons[i] = { value, pressed: value > 30 / 255, touched: value > 0 };
  }
  press(...names: string[]): void { for (const n of names) this.set(n, 1); }
  release(...names: string[]): void { for (const n of names) this.set(n, 0); }
  /** y is up here (1 = pushed forward), as players think; the raw axis is stored the other way round, as browsers report it. */
  stick(side: 'left' | 'right', x: number, y: number): void { const o = side === 'left' ? 0 : 2; this.axes[o] = x; this.axes[o + 1] = -y; }
  rest(): void { this.axes = [0, 0, 0, 0]; for (const n of PAD_BUTTONS) this.set(n, 0); }
}
/** Replaces navigator.getGamepads in a page. Returns the function that undoes it. */
export function installPads(pads: (PadLike | null)[]): () => void {
  const before = navigator.getGamepads;
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  return () => Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: before });
}

/** Keyboard and mouse for Node tests and in-page scripts: sends the same events a browser would. */
export class FakeKeys {
  private readonly target: EventTarget;
  constructor(target: EventTarget) { this.target = target; }
  private send(type: string, fields: object): void { this.target.dispatchEvent(Object.assign(new Event(type, { cancelable: true, bubbles: true }), fields)); }
  down(name: string): void { const c = key(name, 'FakeKeys.down'); const m = MOUSE[c]; if (m !== undefined) this.send('mousedown', { button: m }); else if (c.startsWith('Wheel')) this.wheel(c === 'WheelUp' ? 1 : -1); else this.send('keydown', { code: c, repeat: false }); }
  up(name: string): void { const c = key(name, 'FakeKeys.up'); const m = MOUSE[c]; if (m !== undefined) this.send('mouseup', { button: m }); else if (!c.startsWith('Wheel')) this.send('keyup', { code: c }); }
  tap(name: string): void { this.down(name); this.up(name); }
  /** Positive notches roll away from the player. */
  wheel(notches: number): void { this.send('wheel', { deltaY: -100 * notches, deltaMode: 0 }); }
  move(dx: number, dy: number): void { this.send('mousemove', { movementX: dx, movementY: dy, clientX: 0, clientY: 0 }); }
  blur(): void { this.send('blur', {}); }
}
const MOUSE: Record<string, number> = { MouseLeft: 0, MouseMiddle: 1, MouseRight: 2, MouseBack: 3, MouseForward: 4 };

/** One line of a script. Times are seconds from the start. Give exactly one of press, hold, turn. */
export interface ScriptStep {
  at: number;
  /** Press a button once. */
  press?: string;
  /** Keep a button or axis (value) or a vector ([x, y]) for `for` seconds. */
  hold?: string; value?: number | readonly [number, number];
  /** Turn by [left, up] degrees, spread over `for` seconds. */
  turn?: readonly [number, number]; look?: string;
  for?: number;
}
/**
 * Plays a script through input.bot. Call run.step(dt) once per frame before input.update(dt); it returns false when done.
 *   const run = playScript(input, [{ at: 0, hold: 'move', value: [0, 1], for: 2 }, { at: 1, press: 'jump' }, { at: 1.5, turn: [90, 0], for: 0.5 }]);
 */
export function playScript(input: Input<any>, steps: readonly ScriptStep[]): { step(dt: number): boolean; readonly time: number; readonly done: boolean } {
  steps.forEach((s, i) => {
    const what = [s.press !== undefined, s.hold !== undefined, s.turn !== undefined].filter(Boolean).length;
    if (typeof s.at !== 'number' || s.at < 0) throw new InputError(`Script step ${i} has at: ${String(s.at)}.`, 'Give the start in seconds, for example { at: 1.5, press: \'jump\' }.');
    if (what !== 1) throw new InputError(`Script step ${i} has ${what === 0 ? 'no action' : 'several actions'}.`, `Give exactly one of press: 'jump', hold: 'move' (with value and for) or turn: [90, 0].`);
    if (s.press !== undefined) input.need(s.press, ['button'], 'script press');
    if (s.hold !== undefined) {
      const a = input.need(s.hold, ['button', 'axis', 'vector'], 'script hold');
      if (!(s.for! > 0)) throw new InputError(`Script step ${i} holds "${s.hold}" without a duration.`, `Add for: 0.5 (seconds).`);
      if ((a.type === 'vector') !== Array.isArray(s.value) && !(a.type === 'button' && s.value === undefined)) throw new InputError(`Script step ${i} gives "${s.hold}" the value ${JSON.stringify(s.value)}.`, a.type === 'vector' ? `Use value: [x, y], for example [0, 1] for forward.` : `Use a number, for example value: 1.`);
    }
    if (s.turn !== undefined) input.need(s.look ?? 'look', ['look'], 'script turn');
  });
  let time = 0;
  const end = Math.max(0, ...steps.map((s) => s.at + (s.for ?? 0)));
  const started = new Set<number>(); const ended = new Set<number>();
  return {
    get time() { return time; },
    get done() { return time > end; },
    step(dt: number): boolean {
      if (time > end) { return false; }
      const from = time; time += dt;
      steps.forEach((s, i) => {
        const stop = s.at + (s.for ?? 0);
        if (!started.has(i) && time > s.at) {
          started.add(i);
          if (s.press !== undefined) input.bot.press(s.press);
          if (s.hold !== undefined) { if (Array.isArray(s.value)) input.bot.vector(s.hold, s.value[0]!, s.value[1]!); else input.bot.set(s.hold, (s.value as number) ?? 1); }
        }
        if (s.turn && time > s.at && !ended.has(i)) {
          const part = s.for ? (Math.min(time, stop) - Math.max(from, s.at)) / s.for : 1;
          if (part > 0) input.bot.look(s.look ?? 'look', (s.turn[0] * part * Math.PI) / 180, (s.turn[1] * part * Math.PI) / 180);
        }
        if (started.has(i) && !ended.has(i) && time > stop) {
          ended.add(i);
          if (s.hold !== undefined) { if (Array.isArray(s.value)) input.bot.vector(s.hold, 0, 0); else input.bot.set(s.hold, 0); }
        }
      });
      return true;
    },
  };
}
