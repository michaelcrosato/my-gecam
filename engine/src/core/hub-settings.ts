/**
 * What 52in1 hands every game it opens: the player's own settings, made once for all games, as `window.AIHubSettings` (tools/hub, catalogue.md "Settings and
 * the DualSense"). On any other page there is none. Whatever needs a permission comes from here alone: our own page never asks for one.
 */
export interface HubSettings extends EventTarget {
  /** The player's volumes, 0..1: music, and every other sound, voices among them. The master volume 52in1 applies by itself, vibration too. */
  readonly music: number; readonly effects: number; readonly vibration: number;
  /** Games may hear the microphone; `micLater`: allowed since this game was opened, so it counts from the next time on; `muted`: by the button on the controller. */
  readonly mic: boolean; readonly micLater: boolean; readonly muted: boolean;
  readonly dualsense: HubDualSense;
  /** The microphone, the controller's own where it is plugged in; null while it is not allowed. */
  openMicrophone(): Promise<MediaStream | null>;
}
/** The effects 52in1 knows; all numbers 0..1 of the trigger's way and force, `frequency` in hertz. */
export type HubEffect = { kind: 'resist'; from: number; strength: number } | { kind: 'weapon'; from: number; to: number; strength: number } | { kind: 'vibrate'; from: number; strength: number; frequency: number };
export interface HubDualSense {
  /** A DualSense is there, and its owner has its extras on for games; while not, all the others are false. */
  readonly connected: boolean;
  readonly lightbar: boolean; readonly triggers: boolean; readonly motion: boolean; readonly touchpad: boolean; readonly speaker: boolean;
  /** 52in1's own Motion aim is on: it bends the right stick, in every game, for as long as the game does not read `gyro` itself. */
  readonly aim: boolean;
  /** Degrees a second: x tips the front up, y turns left, z rolls left. */
  readonly gyro: { readonly x: number; readonly y: number; readonly z: number };
  /** In g: lying flat about 0, 1, 0. */
  readonly accel: { readonly x: number; readonly y: number; readonly z: number };
  readonly touches: readonly { readonly id: number; readonly x: number; readonly y: number }[];
  /** '#rrggbb', or null to give the light bar back. */
  light(colour: string | null): void;
  trigger(which: 'left' | 'right' | 'both', effect: HubEffect | null): void;
  openSpeaker(context: AudioContext): Promise<AudioNode | null>;
}

/** The player's 52in1 settings, or null on a page of its own. Asked anew each time: it is there before the first script of a game, or never. */
export function hubSettings(): HubSettings | null {
  const h = (globalThis as { AIHubSettings?: HubSettings }).AIHubSettings;
  return h && typeof h === 'object' && typeof h.addEventListener === 'function' ? h : null;
}
/** One of its numbers, 0..1; 1 where there is none, or nonsense in its place. */
export function hubShare(what: 'music' | 'effects'): number { const v = hubSettings()?.[what]; return typeof v === 'number' && v >= 0 && v <= 1 ? v : 1; }
