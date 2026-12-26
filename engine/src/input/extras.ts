// What a DualSense has beyond any other controller: light bar, triggers that push back, a gyro. The engine and the games use it through one surface, whoever holds the controller:
// 52in1 (HubPad, here), the page itself over WebHID (dualsense.ts, only in games that ask for it), or nobody.
import type { HubDualSense, HubSettings } from '../core/hub-settings.ts';
import type { DualSenseReport, Touch, TriggerBytes } from './dualsense-protocol.ts';
import { clampLight, playerLights } from './dualsense-protocol.ts';
import { InputError } from './errors.ts';
import { Gyro } from './gyro.ts';

export type Side = 'L2' | 'R2';
/** What a game does with a DualSense: 52in1 is told (`hub:dualsense`), and the settings name nothing else. 'touchpad' is for the fingers on it: a press of it is one more button. */
export type Use = 'light bar' | 'adaptive triggers' | 'haptics' | 'motion' | 'touchpad' | 'speaker' | 'microphone';
export interface Extras {
  /** That list, for what a game lets the controller do itself: written down whether somebody feels it or not. */
  uses?: Set<Use>;
  /** A player may have them here, now or after he has allowed them in his 52in1 settings. */
  readonly supported: boolean;
  /** They work right now: everything else does nothing while this is false. */
  readonly on: boolean;
  /** `enable` shows the browser's own question: only a page that opens the controller itself does. The others know beforehand whether they may. */
  readonly asks: boolean;
  /** Why not, in words for the settings page. '' when all is well. */
  readonly problem: string;
  /** `on` or `problem` has changed. */
  onChange: () => void;
  /** Buttons and sticks, where they come this way; null: from the Gamepad API as for every other controller. */
  readonly report: DualSenseReport | null;
  enable(): Promise<boolean>; restore(): Promise<boolean>; disable(): Promise<void>;
  /** trigger('R2', TriggerEffect.weapon({ from: 2, to: 5, strength: 7 })). As often as you like: only what changes is sent. */
  trigger(side: Side, effect: TriggerBytes): void;
  /** Light bar colour, 0..1 each. The game has it from then on; null gives it back to the camera's tally lamp. */
  light(r: number | null, g?: number, b?: number): void;
  /** What the light bar shows while the game has no wish of its own (tally.ts). */
  glow(colour: readonly [number, number, number] | null): void;
  player(n: number): void; micLight(mode: 'off' | 'on' | 'pulse'): void; rumble(strong: number, weak: number): void;
  wave(f: (seconds: number) => readonly [number, number] | null, seconds: number): boolean; sound(to: 'speaker' | 'headphones' | 'both', volume: number): void;
  fired(side: Side): boolean;
  readonly touches: readonly Touch[];
  /** Radians since the last call: yaw left, pitch up. `wanted`: the player aims with his hands right now; while not, nobody looks at the gyro. */
  takeTurn(dt: number, wanted: boolean): { yaw: number; pitch: number } | null;
  /** A menu is open or the page is hidden: triggers and light are given back until `resume`. */
  relax(): void; resume(): void;
  /** Another run: nothing of the old one stays. */
  fresh(): void;
  /** Everything set so far has been handed on. */
  idle(): Promise<void>;
}
/** The words a wrong call gets, the same whoever holds the controller. A right one puts the triggers among what the game uses, unless it only lets go of them. */
export function checkTrigger(side: unknown, effect: unknown, uses?: Set<Use>): void {
  if (side !== 'L2' && side !== 'R2') throw new InputError(`trigger('${String(side)}') is not a trigger.`, `Use 'L2' or 'R2'.`);
  if (!(effect instanceof Uint8Array) || effect.length !== 11) throw new InputError(`trigger('${side}', ...) got ${JSON.stringify(effect)} instead of an effect.`, `Build it with TriggerEffect, for example TriggerEffect.weapon({ from: 2, to: 5, strength: 7 }), or TriggerEffect.off().`);
  if ((effect as TriggerBytes).as) uses?.add('adaptive triggers');
}

/** Nobody holds one: wrong calls are still told, right ones do nothing. */
export class NoPad implements Extras {
  readonly supported: boolean = false; readonly asks: boolean = false; readonly report: DualSenseReport | null = null; readonly touches: readonly Touch[] = [];
  onChange: () => void = () => {}; uses?: Set<Use>;
  get on(): boolean { return false; }
  get problem(): string { return 'Allow it on 52in1.com, in Settings.'; }
  async enable(): Promise<boolean> { return false; }
  async restore(): Promise<boolean> { return false; }
  async disable(): Promise<void> {}
  trigger(side: Side, effect: TriggerBytes): void { checkTrigger(side, effect, this.uses); }
  light(r: number | null, g = 0, b = 0): void { if (r !== null) clampLight(r, g, b); }
  glow(_: readonly [number, number, number] | null): void {}
  player(n: number): void { playerLights(n); }
  micLight(_: 'off' | 'on' | 'pulse'): void {}
  rumble(_s: number, _w: number): void {}
  wave(_f: (seconds: number) => readonly [number, number] | null, _seconds: number): boolean { return false; }
  sound(_to: 'speaker' | 'headphones' | 'both', _volume: number): void {}
  fired(_: Side): boolean { return false; }
  takeTurn(_dt: number, _wanted: boolean): { yaw: number; pitch: number } | null { return null; }
  relax(): void {}
  resume(): void {}
  fresh(): void {}
  async idle(): Promise<void> {}
}

const hex = (c: readonly number[]): string => `#${c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
/**
 * The controller as 52in1 holds it (`AIHubSettings.dualsense`): it has asked the player once for all games, and what he has not allowed does nothing. The page itself never
 * touches the controller here, and `navigator.hid` not at all. Buttons, sticks and vibration go the usual way.
 */
export class HubPad extends NoPad {
  override readonly supported = true;
  /** The player's choice in this game; what 52in1 allows comes on top. */
  wanted = true;
  private ds: HubDualSense;
  private want: Record<'left' | 'right', TriggerBytes | null> = { left: null, right: null };
  private own: string | null = null; private lamp: string | null = null;
  private resting = false; private there: boolean;
  private hand = new Gyro();
  constructor(hub: HubSettings) {
    super(); this.ds = hub.dualsense; this.there = this.ds.connected;
    hub.addEventListener('change', () => { const { connected } = this.ds; if (connected && !this.there) { this.ds.trigger('both', null); this.hand.forget(); } this.there = connected; this.push(); this.onChange(); }); // one that has just come knows nothing of what was wished for before
  }
  override get on(): boolean { return this.wanted && this.ds.connected; }
  override get problem(): string { return this.ds.connected ? '' : "Connect it in 52in1's Settings, under Controller."; }
  override async enable(): Promise<boolean> { this.wanted = true; this.push(); return this.on; }
  override async restore(): Promise<boolean> { return this.enable(); }
  override async disable(): Promise<void> { this.wanted = false; this.push(); }
  override trigger(side: Side, effect: TriggerBytes): void { super.trigger(side, effect); this.want[side === 'L2' ? 'left' : 'right'] = effect; this.push(); }
  override light(r: number | null, g = 0, b = 0): void { this.own = r === null ? null : hex(clampLight(r, g, b)); this.push(); }
  override glow(colour: readonly [number, number, number] | null): void { this.lamp = colour && hex(colour); this.push(); }
  /** 52in1 sends the controller only what differs from before, so all of it can be said each time. */
  private push(): void {
    const free = !this.on || this.resting; this.ds.light(free ? null : this.own ?? this.lamp);
    for (const side of ['left', 'right'] as const) this.ds.trigger(side, free ? null : this.want[side]?.as ?? null);
  }
  /** Reading the gyro takes the stick from 52in1's own Motion aim: so only while somebody aims with it here. */
  override takeTurn(dt: number, wanted: boolean): { yaw: number; pitch: number } | null {
    if (!wanted || !this.on || !this.ds.motion) return null; const { gyro: g, accel: a } = this.ds, n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    return this.hand.step([n(g?.x), n(g?.y), n(g?.z)], [n(a?.x), n(a?.y), n(a?.z)], dt);
  }
  /** His own Motion aim in 52in1 is on: then aiming with the hands starts on in a game as well. */
  get aim(): boolean { return this.ds.aim; }
  override relax(): void { this.resting = true; this.push(); }
  override resume(): void { this.resting = false; this.push(); }
  override fresh(): void { this.want = { left: null, right: null }; this.own = this.lamp = null; this.push(); }
}
