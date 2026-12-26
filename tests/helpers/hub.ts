/**
 * Stand-ins for what 52in1 puts into a game's page before the game's first script. Written after its own companion.js (read on 2026-12-25), not after the
 * documents, and only what a game can notice of it. Each is one closed function: it runs in Node, and through toString() in a page.
 */
import type { HubSettings } from '../../engine/src/core/hub-settings.ts';

export interface StandIn extends HubSettings {
  /** The player turns a knob in 52in1's own settings, which lie over the game. Two levels: turn({ music: 0.5, dualsense: { connected: true } }). */
  turn(change: Record<string, unknown>): void;
  /** Everything the game has asked for, in order: ['light', '#ff0000'], ['trigger', 'left', { ... }], ['mic'], ['speaker']. What is the same as before is asked for only once, as there. */
  readonly said: unknown[][];
  /** How often the game has read gyro, accel or touches: reading the first two takes the stick from 52in1's own Motion aim. */
  readonly reads: Record<string, number>;
  /** What the controller's sensors say from now on. */
  move(m: { gyro?: { x: number; y: number; z: number }; accel?: { x: number; y: number; z: number }; touches?: { id: number; x: number; y: number }[] }): void;
}

/** `window.AIHubSettings`, with nothing allowed and every volume at 1. */
export function makeHub(start: Record<string, unknown> = {}): StandIn {
  const hub: any = new EventTarget(), said: unknown[][] = [], reads: Record<string, number> = { gyro: 0, accel: 0, touches: 0 }, now: any = { gyro: { x: 0, y: 0, z: 0 }, accel: { x: 0, y: 1, z: 0 }, touches: [] };
  const pad: any = { connected: false, lightbar: false, triggers: false, motion: false, touchpad: false, speaker: false, aim: false }, done: Record<string, string> = {}, streams: any[] = [];
  Object.assign(hub, { version: 1, music: 1, effects: 1, vibration: 1, mic: false, micLater: false, muted: false, dualsense: pad, said, reads });
  for (const k of Object.keys(reads)) Object.defineProperty(pad, k, { enumerable: true, get: () => { reads[k]++; return now[k]; } });
  const once = (key: string, v: unknown, call: unknown[]) => { const t = JSON.stringify(v); if (done[key] === t) return; done[key] = t; said.push(call); };
  pad.light = (c: unknown) => { const v = typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null; once('light', v, ['light', v]); };
  pad.trigger = (which: string, e: any) => { if (!['left', 'right', 'both'].includes(which)) return; const v = e && typeof e.kind === 'string' && e.kind !== 'off' ? { ...e } : null; for (const side of which === 'both' ? ['left', 'right'] : [which]) once(side, v, ['trigger', side, v]); };
  pad.openSpeaker = async () => { said.push(['speaker']); return null; };
  const quiet = () => { for (const s of streams) for (const t of s.getAudioTracks()) t.enabled = hub.mic && !hub.muted; };
  hub.openMicrophone = async () => {
    said.push(['mic']); if (!hub.mic) return null;
    const A = (globalThis as any).AudioContext; let s: any; // in a page: a tone, as loud as somebody who speaks
    if (A) { const c = new A(), o = c.createOscillator(), g = c.createGain(), d = c.createMediaStreamDestination(); g.gain.value = 0.15; o.connect(g).connect(d); o.start(); s = d.stream; } else { const track = { enabled: true, stop() { said.push(['mic off']); } }; s = { getTracks: () => [track], getAudioTracks: () => [track] }; }
    streams.push(s); quiet(); return s;
  };
  hub.move = (m: object) => { Object.assign(now, m); };
  hub.turn = (change: any) => {
    const { dualsense, ...rest } = change; Object.assign(hub, rest); if (dualsense) Object.assign(pad, dualsense); if (dualsense?.connected === false) for (const k of ['lightbar', 'triggers', 'motion', 'touchpad', 'speaker', 'aim']) pad[k] = false;
    quiet(); hub.dispatchEvent(new Event('change'));
  };
  const { dualsense, ...rest } = start as any; Object.assign(hub, rest); if (dualsense) Object.assign(pad, dualsense);
  return hub;
}

/**
 * How 52in1 silences a game between two rounds: it stops every AudioContext in which it has seen a source start, and answers a wish to go on with silence until
 * the round begins. `__hush(on)` does that; `__contexts` lists every context the page has made, whether 52in1 knows it or not.
 */
export function hushing(): void {
  const g = globalThis as any, seen = new Set<any>(), held = new Map<any, { wanted: boolean; playing: boolean }>(), all: any[] = (g.__contexts = []); let on = false;
  const Real = g.AudioContext; g.AudioContext = class extends Real { constructor(...a: any[]) { super(...a); all.push(this); } };
  const hold = (c: any) => { if (held.has(c)) return; held.set(c, { wanted: false, playing: c.state === 'running' }); if (c.state === 'running') void c.suspend(); };
  for (const name of ['AudioScheduledSourceNode', 'AudioBufferSourceNode', 'OscillatorNode', 'ConstantSourceNode']) { const p = g[name].prototype, start = p.start; if (!Object.hasOwn(p, 'start')) continue; p.start = function (...a: any[]) { seen.add(this.context); if (on) hold(this.context); return start.apply(this, a); }; }
  const resume = Real.prototype.resume; Real.prototype.resume = function (...a: any[]) { const h = on && held.get(this); if (h) { h.wanted = true; return Promise.resolve(); } return resume.apply(this, a); };
  g.__hush = (to: boolean) => { on = to; if (to) for (const c of seen) hold(c); else { for (const [c, h] of held) if (h.playing || h.wanted) void c.resume(); held.clear(); } };
}
/** A page's `navigator.hid` that nobody may touch: every look at it is counted, and throws. */
export function noHands(): void {
  const g = globalThis as any; g.__touched = 0;
  Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get() { g.__touched++; throw new Error('navigator.hid was touched'); } });
}
/** For `pagesOf`: puts them into a page that asks for them in its address: ?hub={"mic":true}, ?hush=yes, ?hid=no. */
export const PRELUDE = `{const q=new URLSearchParams(location.search);if(q.has('hush'))(${hushing})();if(q.get('hid')==='no')(${noHands})();if(q.has('hub'))globalThis.AIHubSettings=(${makeHub})(JSON.parse(q.get('hub')))}`;
