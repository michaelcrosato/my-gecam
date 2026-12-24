import type { Clip } from './clip.ts';
import { createEngineCore } from './engine-core.ts';
import { createRecorderCore } from './recorder-core.ts';
import { createStudioCore, type StudioCore, type StudioMail } from './studio-core.ts';

export const STUDIO = 'gecam-studio';
/** The studio as source text for the audio thread. `__name` is there because some bundlers call it inside functions. */
export const studioSource = (): string => `const __name=f=>f,recorder=${createRecorderCore.toString()},engine=${createEngineCore.toString()},studio=${createStudioCore.toString()};
registerProcessor('${STUDIO}',class extends AudioWorkletProcessor{constructor(){super();this.s=studio(sampleRate,recorder,engine);this.n=0;this.on=true;this.port.onmessage=e=>this.s.mail(e.data)}
process(i,o){const b=o[0],on=this.s.process(b[0],b[1]||b[0]);if(!on&&this.on)this.port.postMessage({idle:true});this.on=on;return true}});`;

/** One thing that was heard: when, what, how loud at the microphone, and how far it stood out from everything else at that moment. */
export interface Heard { at: number; seconds: number; what: string; db: number; above: number; speech: boolean }
/** A recording made without loudspeakers, exactly in step with the game: for tools and tests. */
export class Tape {
  static readonly rate = 48000;
  readonly holds = new Set<number>();
  private core: StudioCore = createStudioCore(Tape.rate, createRecorderCore, createEngineCore);
  private parts: [Float32Array, Float32Array][] = [];
  private debt = 0;
  private time = 0;
  private live = new Map<number, Heard & { e: number; rest: number; n: number }>();
  private list: Heard[] = [];
  /** dB SPL at the microphone and gain of the recorder, ten times a second. */
  private curve: [time: number, level: number, gain: number][] = [];
  send(m: StudioMail): void { this.core.mail(m); }
  step(numbers: Float32Array, n: number, level: number, sources: readonly { id: number; clip: Clip; speech: boolean; name: string }[], engines: readonly { id: number; kind: string; on: unknown }[] = [], inside: unknown = null): void {
    this.core.mail({ step: numbers.subarray(0, n) }); this.debt += Tape.rate / 60; this.time += 1 / 60;
    while (this.debt >= 128) { this.debt -= 128; const l = new Float32Array(128), r = new Float32Array(128); this.core.process(l, r); this.parts.push([l, r]); }
    if (Math.round(this.time * 60) % 6) return;
    const s = this.core.shares(), m = this.core.meter(); this.curve.push([this.time, m.level || level, m.gain]);
    for (const x of sources) this.hear(x.id, x.speech ? `"${x.name}"` : x.clip.id, x.speech, s);
    for (const x of engines) this.hear(x.id, `engine ${x.kind}${x.on === inside ? ' (this car)' : ''}`, false, s);
    for (const [id, h] of this.live) if (!s.sounds.has(id)) { this.close(h); this.live.delete(id); }
  }
  private hear(id: number, what: string, speech: boolean, s: ReturnType<StudioCore['shares']>): void {
    const e = id ? s.sounds.get(id) : undefined; if (!e || e < 1e-12) return; let h = this.live.get(id);
    if (!h) this.live.set(id, (h = { at: this.time - 0.1, seconds: 0, what, db: 0, above: 0, speech, e: 0, rest: 0, n: 0 })); h.e += e; h.rest += Math.max(1e-14, s.total - e); h.n++; h.seconds += 0.1;
    const db = 10 * Math.log10(e / 4e-10); if (db > h.db) h.db = db;
  }
  private close(h: Heard & { e: number; rest: number; n: number }): void { this.list.push({ at: +h.at.toFixed(2), seconds: +h.seconds.toFixed(1), what: h.what, db: Math.round(h.db), above: Math.round(10 * Math.log10(h.e / h.rest)), speech: h.speech }); }
  /** 16-bit stereo, interleaved, with everything that was on it. */
  finish(): { rate: number; pcm: Int16Array<ArrayBuffer>; heard: Heard[]; curve: [number, number, number][]; clipped: number } {
    for (const h of this.live.values()) this.close(h); this.live.clear(); const pcm = new Int16Array(this.parts.length * 256); let o = 0;
    for (const [l, r] of this.parts) for (let i = 0; i < 128; i++) { pcm[o++] = Math.max(-1, Math.min(1, l[i])) * 32767; pcm[o++] = Math.max(-1, Math.min(1, r[i])) * 32767; }
    return { rate: Tape.rate, pcm, heard: this.list.sort((a, b) => a.at - b.at), curve: this.curve, clipped: this.core.meter().clipped };
  }
}
