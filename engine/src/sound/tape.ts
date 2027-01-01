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
export interface Heard { at: number; seconds: number; what: string; db: number; above: number; speech: boolean; laid?: true; /** Through a microphone of the crew: his own under the shirt, or one in the hand. */ mic?: 'shirt' | 'hand'; /** What was louder than a line, or nearly as loud, for most of its time, and by how many dB. */ by?: [name: string, db: number][] }
/** How far below everything else a sound may lie and still be noticed, dB. */
export const NOTICED = -16;
/** What `play` notes about a sound while it runs: the loudest it has been at the microphone, dB SPL, and how far away it was then and what stood between, in dB. `from`: the call, for the tools. */
export interface Asked { most: number; far: number; wall: number; from?: string }
/** Something the game has played and nobody could hear: `db` at its best, against `rest`, what everything else made meanwhile. `limit`: the `far` it was given. `until`: it went on until then, as what goes round does that was begun with the world. */
export interface Missed { at: number; until: number; what: string; db: number; rest: number; far: number; wall: number; gain: number; limit?: number; from?: string }
/** A sound that has its number in the studio, as the report names it. */
interface Playing { id: number; clip: Clip; speech: boolean; name: string; place: string; mic?: number; lead?: unknown }
/** A recording made without loudspeakers, exactly in step with the game: for tools and tests. */
export class Tape {
  static readonly rate = 48000;
  readonly holds = new Set<number>();
  private core: StudioCore = createStudioCore(Tape.rate, createRecorderCore, createEngineCore);
  private parts: [Float32Array, Float32Array][] = [];
  private debt = 0;
  private time = 0;
  private live = new Map<number, Heard & { e: number[]; rest: number[]; others: Map<string, number>[] }>();
  private list: Heard[] = [];
  private played = new Map<Asked, { at: number; last: number; ids: Set<number>; what: string; gain: number; limit: number }>();
  /** How far each sound stood out that has ended, by its number. */
  private stood = new Map<number, number>();
  private own: number[] = [];
  private sum = 0;
  private laid = 0;
  /** dB SPL at the microphone and gain of the recorder, ten times a second. */
  private curve: [time: number, level: number, gain: number][] = [];
  /** All that has played since the last reading, by number: a click is over before the next one comes. */
  private since = new Map<number, Playing>();
  /** From now on the studio keeps what ends between two readings. */
  constructor() { this.core.shares(); }
  send(m: StudioMail): void { this.core.mail(m); }
  step(numbers: Float32Array, n: number, level: number, sources: readonly (Playing & { asked?: Asked | null; t?: number; gain?: number; far?: number })[], engines: readonly { id: number; kind: string; on: unknown }[] = [], inside: unknown = null, beds: readonly { id: number; clip: Clip }[] = []): void {
    this.core.mail({ step: numbers.subarray(0, n) }); this.debt += Tape.rate / 60; this.time += 1 / 60;
    while (this.debt >= 128) { this.debt -= 128; const l = new Float32Array(128), r = new Float32Array(128); this.core.process(l, r); this.parts.push([l, r]); }
    // Whatever the game has played is noted, for a sound that is too weak never gets a number.
    for (const x of sources) if (x.asked && x.t! >= 0) { let p = this.played.get(x.asked); if (!p) this.played.set(x.asked, (p = { at: this.time, last: 0, ids: new Set(), what: x.clip.id, gain: x.gain!, limit: x.far! })); p.last = this.time; if (x.id) p.ids.add(x.id); }
    for (const x of sources) if (x.id) this.since.set(x.id, { id: x.id, clip: x.clip, speech: x.speech, name: x.name, place: x.place, mic: x.mic, lead: x.lead });
    void level; if (Math.round(this.time * 60) % 6 === 0) this.read(engines, inside, beds);
  }
  /** Ten times a second: how loud everything was since the last time, and who could be heard over it. */
  private read(engines: readonly { id: number; kind: string; on: unknown }[] = [], inside: unknown = null, beds: readonly { id: number; clip: Clip }[] = []): void {
    const sources = [...this.since.values()]; this.since.clear();
    const s = this.core.shares(), m = this.core.meter(), own = 4e-10 * 10 ** (m.own / 10); s.total += own; this.curve.push([this.time, 10 * Math.log10(Math.max(s.total, 1e-14) / 4e-10), m.gain]); this.own.push(m.own);
    // What a sound is compared with: all the others and the camera's own noise, but not its own echo.
    this.sum = own; this.laid = Math.max(1e-10, m.beneath); for (const e of s.sounds.values()) this.sum += e; for (const x of sources) if (x.place === 'over' && x.id) { const e = s.sounds.get(x.id) ?? 0; this.sum -= e; this.laid += e; }
    // Everything that can be heard right now, by name: a line may have to say what was louder.
    const world = new Map<number, string>(), laid = new Map<number, string>(); for (const x of sources) if (x.id) (x.place === 'over' ? laid : world).set(x.id, x.speech ? `"${x.name}"` : x.clip.id); for (const x of engines) if (x.id) world.set(x.id, `engine ${x.kind}`); for (const x of beds) if (x.id) world.set(x.id, `ambience ${x.clip.id}`);
    const others = (id: number, names: Map<number, string>, more: string, much: number): Map<string, number> => { const m = new Map([[more, much]]); for (const [k, n] of names) if (k !== id) m.set(n, (m.get(n) ?? 0) + (s.sounds.get(k) ?? 0)); return m; };
    for (const x of sources) { if (x.lead) continue; const over = x.place === 'over'; this.hear(x.id, x.speech ? `"${x.name}"` : x.clip.id, x.speech, s, over, x.speech ? others(x.id, over ? laid : world, over ? "the picture's own sound" : 'the camera itself (wind, hand, hiss)', over ? m.beneath : own) : undefined, x.mic); }
    for (const x of engines) this.hear(x.id, `engine ${x.kind}${x.on === inside ? ' (this car)' : ''}`, false, s);
    for (const [id, h] of this.live) if (!s.sounds.has(id)) { this.close(id, h); this.live.delete(id); }
  }
  private hear(id: number, what: string, speech: boolean, s: ReturnType<StudioCore['shares']>, laid = false, others?: Map<string, number>, mic = 0): void {
    const e = id ? s.sounds.get(id) : undefined; if (!e || e < 1e-12) return; let h = this.live.get(id);
    if (!h) this.live.set(id, (h = { at: this.time - 0.1, seconds: 0, what, db: -99, above: 0, speech, ...(laid ? { laid } : {}), ...(mic ? { mic: mic === 1 ? 'shirt' as const : 'hand' as const } : {}), e: [], rest: [], others: [] })); h.e.push(e); if (others) h.others.push(others); h.rest.push(Math.max(1e-14, (laid ? this.laid : this.sum) - e)); h.seconds += 0.1;
    const db = 10 * Math.log10(laid ? e : e / 4e-10); if (db > h.db) h.db = db;
  }
  private close(id: number, h: Heard & { e: number[]; rest: number[]; others: Map<string, number>[] }): void {
    // Pauses between words do not count.
    const least = Math.max(...h.e) * 0.03, r = h.e.map((e, i) => (e > least ? 10 * Math.log10(e / h.rest[i]) : null)).filter((x) => x !== null).sort((a, b) => a - b);
    const above = r[r.length >> 1] ?? -99, by: [string, number][] = []; this.stood.set(id, above);
    if (h.others.length && above < 6) {
      const names = new Set(h.others.flatMap((m) => [...m.keys()])), middle = (l: number[]): number => l.sort((a, b) => a - b)[l.length >> 1];
      for (const n of names) { const all: number[] = []; h.e.forEach((e, i) => { if (e > least) all.push(10 * Math.log10(Math.max(1e-14, h.others[i]?.get(n) ?? 0) / e)); }); by.push([n, Math.round(middle(all))]); }
      by.sort((a, b) => b[1] - a[1]).splice(2); while (by.length > 1 && by.at(-1)![1] < -8) by.pop();
    }
    this.list.push({ at: +h.at.toFixed(2), seconds: +h.seconds.toFixed(1), what: h.what, db: Math.round(h.db), above: Math.round(above), speech: h.speech, ...(h.laid ? { laid: h.laid } : {}), ...(h.mic ? { mic: h.mic } : {}), ...(by.length ? { by } : {}) });
  }
  /** What was played and not noticed, each with what everything else made of noise in the meantime. */
  private missed(): Missed[] {
    const out: Missed[] = []; for (const [a, p] of this.played) {
      if ([...p.ids].some((id) => (this.stood.get(id) ?? -99) > NOTICED)) continue;
      const l = this.curve.filter(([t]) => t > p.at - 0.15 && t < p.last + 0.15).map((c) => c[1]).sort((x, y) => x - y), rest = l[l.length >> 1] ?? 0;
      out.push({ at: +p.at.toFixed(2), until: +p.last.toFixed(2), what: p.what, db: Math.round(Math.max(0, a.most)), rest: Math.round(rest), far: +a.far.toFixed(1), wall: Math.round(a.wall), gain: p.gain, ...(p.limit < Infinity ? { limit: p.limit } : {}), ...(a.from ? { from: a.from } : {}) });
    }
    return out.sort((x, y) => x.at - y.at);
  }
  /** 16-bit stereo, interleaved, with everything that was on it. */
  finish(): { rate: number; pcm: Int16Array<ArrayBuffer>; heard: Heard[]; missed: Missed[]; curve: [number, number, number][]; clipped: number; /** dB SPL of wind, hand, motor and hiss, on average. */ own: number } {
    if (this.since.size) this.read(); for (const [id, h] of this.live) this.close(id, h); this.live.clear(); const pcm = new Int16Array(this.parts.length * 256); let o = 0;
    for (const [l, r] of this.parts) for (let i = 0; i < 128; i++) { pcm[o++] = Math.max(-1, Math.min(1, l[i])) * 32767; pcm[o++] = Math.max(-1, Math.min(1, r[i])) * 32767; }
    return { rate: Tape.rate, pcm, heard: this.list.sort((a, b) => a.at - b.at), missed: this.missed(), curve: this.curve, clipped: this.core.meter().clipped, own: Math.round(this.own.reduce((a, b) => a + b, 0) / Math.max(1, this.own.length)) };
  }
}
