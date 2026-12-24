import type { Clip } from './clip.ts';
import { createEngineCore } from './engine-core.ts';
import { createRecorderCore } from './recorder-core.ts';
import { createStudioCore, type StudioCore, type StudioMail } from './studio-core.ts';

export const STUDIO = 'gecam-studio';
/** The studio as source text for the audio thread. `__name` is there because some bundlers call it inside functions. */
export const studioSource = (): string => `const __name=f=>f,recorder=${createRecorderCore.toString()},engine=${createEngineCore.toString()},studio=${createStudioCore.toString()};
registerProcessor('${STUDIO}',class extends AudioWorkletProcessor{constructor(){super();this.s=studio(sampleRate,recorder,engine);this.n=0;this.on=true;this.port.onmessage=e=>this.s.mail(e.data)}
process(i,o){const b=o[0],on=this.s.process(b[0],b[1]||b[0]);if(!on&&this.on)this.port.postMessage({idle:true});this.on=on;return true}});`;

/**
 * One thing that was heard: when, what, how loud at the microphone, and how far it stood out from everything else for at least half of the time: one shot does not drown a sentence.
 * What is `laid` over the programme never met the microphone: its loudness is the one on the tape, dBFS, and it stands out from the picture's own sound.
 */
export interface Heard { at: number; seconds: number; what: string; db: number; above: number; speech: boolean; laid?: true }
/** A recording made without loudspeakers, exactly in step with the game: for tools and tests. */
export class Tape {
  static readonly rate = 48000;
  readonly holds = new Set<number>();
  private core: StudioCore = createStudioCore(Tape.rate, createRecorderCore, createEngineCore);
  private parts: [Float32Array, Float32Array][] = [];
  private debt = 0;
  private time = 0;
  private live = new Map<number, Heard & { e: number[]; rest: number[] }>();
  private list: Heard[] = [];
  private own: number[] = [];
  private sum = 0;
  private laid = 0;
  /** dB SPL at the microphone and gain of the recorder, ten times a second. */
  private curve: [time: number, level: number, gain: number][] = [];
  send(m: StudioMail): void { this.core.mail(m); }
  step(numbers: Float32Array, n: number, level: number, sources: readonly { id: number; clip: Clip; speech: boolean; name: string; place: string }[], engines: readonly { id: number; kind: string; on: unknown }[] = [], inside: unknown = null): void {
    this.core.mail({ step: numbers.subarray(0, n) }); this.debt += Tape.rate / 60; this.time += 1 / 60;
    while (this.debt >= 128) { this.debt -= 128; const l = new Float32Array(128), r = new Float32Array(128); this.core.process(l, r); this.parts.push([l, r]); }
    if (Math.round(this.time * 60) % 6) return;
    const s = this.core.shares(), m = this.core.meter(), own = 4e-10 * 10 ** (m.own / 10); s.total += own; this.curve.push([this.time, 10 * Math.log10(Math.max(s.total, 1e-14) / 4e-10), m.gain]); this.own.push(m.own); void level;
    // What a sound is compared with: all the others and the camera's own noise, but not its own echo.
    this.sum = own; this.laid = Math.max(1e-10, m.beneath); for (const e of s.sounds.values()) this.sum += e; for (const x of sources) if (x.place === 'over' && x.id) { const e = s.sounds.get(x.id) ?? 0; this.sum -= e; this.laid += e; }
    for (const x of sources) this.hear(x.id, x.speech ? `"${x.name}"` : x.clip.id, x.speech, s, x.place === 'over');
    for (const x of engines) this.hear(x.id, `engine ${x.kind}${x.on === inside ? ' (this car)' : ''}`, false, s);
    for (const [id, h] of this.live) if (!s.sounds.has(id)) { this.close(h); this.live.delete(id); }
  }
  private hear(id: number, what: string, speech: boolean, s: ReturnType<StudioCore['shares']>, laid = false): void {
    const e = id ? s.sounds.get(id) : undefined; if (!e || e < 1e-12) return; let h = this.live.get(id);
    if (!h) this.live.set(id, (h = { at: this.time - 0.1, seconds: 0, what, db: -99, above: 0, speech, ...(laid ? { laid } : {}), e: [], rest: [] })); h.e.push(e); h.rest.push(Math.max(1e-14, (laid ? this.laid : this.sum) - e)); h.seconds += 0.1;
    const db = 10 * Math.log10(laid ? e : e / 4e-10); if (db > h.db) h.db = db;
  }
  private close(h: Heard & { e: number[]; rest: number[] }): void {
    // Pauses between words do not count.
    const least = Math.max(...h.e) * 0.03, r = h.e.map((e, i) => (e > least ? 10 * Math.log10(e / h.rest[i]) : null)).filter((x) => x !== null).sort((a, b) => a - b);
    this.list.push({ at: +h.at.toFixed(2), seconds: +h.seconds.toFixed(1), what: h.what, db: Math.round(h.db), above: Math.round(r[r.length >> 1] ?? -99), speech: h.speech, ...(h.laid ? { laid: h.laid } : {}) });
  }
  /** 16-bit stereo, interleaved, with everything that was on it. */
  finish(): { rate: number; pcm: Int16Array<ArrayBuffer>; heard: Heard[]; curve: [number, number, number][]; clipped: number; /** dB SPL of wind, hand, motor and hiss, on average. */ own: number } {
    for (const h of this.live.values()) this.close(h); this.live.clear(); const pcm = new Int16Array(this.parts.length * 256); let o = 0;
    for (const [l, r] of this.parts) for (let i = 0; i < 128; i++) { pcm[o++] = Math.max(-1, Math.min(1, l[i])) * 32767; pcm[o++] = Math.max(-1, Math.min(1, r[i])) * 32767; }
    return { rate: Tape.rate, pcm, heard: this.list.sort((a, b) => a.at - b.at), curve: this.curve, clipped: this.core.meter().clipped, own: Math.round(this.own.reduce((a, b) => a + b, 0) / Math.max(1, this.own.length)) };
  }
}
