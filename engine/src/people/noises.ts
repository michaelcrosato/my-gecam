import { Object3D, Vector3 } from 'three/webgpu';
import type { Game, Playing, Surface } from '../contract.ts';
import { follows, heardBy } from '../core/link.ts';
import type { Random } from '../core/random.ts';
import type { Body } from './body.ts';
import { HEARD, type Single, singles, soundOf } from './moves/heard.ts';
import type { Noise, Sounds, Source } from './moves/kinds.ts';
import { J } from './rig.ts';
import { hold as holdAt, type Hold } from './touch.ts';

/** Of whom the noises are, as far as they have to know him. */
interface Noisy { readonly id: string; readonly body: Body; readonly position: Vector3; readonly heading: number; readonly child: boolean; readonly voice: string; readonly talking: boolean; at(joint: number, out: Vector3): Vector3; holding(hand?: 'right' | 'left'): Object3D | null }
/** What he does it at, as the hands know it (touching.ts). */
interface At { readonly o?: Object3D | null; hold?(out: Hold): boolean }
/** One that goes on: while its time lasts, or because it is long and he moves meanwhile. */
interface Going { s: Playing; ear: Ear; from: Source; nth: number; id: string; gain: number }
/** A place that goes along with a hand or a mouth. Rays from it pass over `object`: a door that is knocked at sounds on both of its sides. */
type Ear = Object3D & { heading?: number; object?: Object3D };

/** So long a sound has to be before it goes along with him, seconds; and so far its clock may leap before what lies in between counts as left out. */
const LONG = 0.5, LEAP = 0.2, UP = 0.12;
const q3 = new Vector3(), held = holdAt(), opposite: Partial<Record<Source, Source>> = { right: 'left', left: 'right', 'right foot': 'left foot', 'left foot': 'right foot' };

/** The list that counts for this recording: one for all of them, or one for each, for a man and a woman do the same thing at other seconds. */
export function soundsFor(all: Sounds | undefined, recording: string): readonly Single[] | null { const l = !all ? null : Array.isArray(all) ? (all as readonly Noise[]) : (all as Record<string, readonly Noise[]>)[recording]; return l ? singles(l) : null; }

/**
 * What one hears of a movement (`sounds` in moves/kinds.ts): each at its second of the recording, whatever its speed and however often it goes round, from the hand, the mouth or the thing it comes from. No two are quite the same: another take each time, a little
 * louder or softer, higher or lower. Whoever is called away in the middle of it breaks off a laugh and stops sawing; what has been struck rings on.
 */
export class Noises {
  private readonly g: Game; private readonly p: Noisy; private readonly dice: Random; private readonly all: readonly Single[]; private readonly flip: boolean; private readonly at: At | null; private readonly own: () => boolean;
  private t: number; private readonly going: Going[] = []; private held: { left: string; right: string } = { left: '', right: '' }; private static readonly last = new WeakMap<Noisy, Map<string, number>>();
  /** `from`: the second at which he gets into it. `flip`: left for right. `own`: his hands do it on every copy of the run by themselves. */
  constructor(g: Game, p: Noisy, all: readonly Single[], dice: Random, o: { from: number; flip?: boolean; at?: At | null; own?: () => boolean }) {
    this.g = g; this.p = p; this.all = all; this.dice = dice; this.t = o.from - 1e-6; this.flip = !!o.flip; this.at = o.at ?? null; this.own = o.own ?? (() => false); this.holds();
    const a = (g as unknown as { assets?: { has(id: string): boolean; load(id: string): Promise<unknown>; used: Set<string>; source: { items: Record<string, unknown> } } }).assets; if (a) for (const q of all) { const id = this.what(q[1], q[3])?.[0]; if (!id || !a.source.items[id]) continue; a.used.add(id); if (!a.has(id)) void a.load(id).catch(() => undefined); } // in a finished page they are all there
  }
  /** Where its clock is now, and between which seconds it goes round. */
  step(t: number, start: number, end: number): void {
    const was = this.t, again = t < was - 0.05, leapt = !again && t - was > LEAP; this.t = t; if (follows(this.g) && !this.own()) return; // the copy that decides tells the others what is heard
    this.all.forEach((q, i) => {
      const at = q[0]; if (typeof at === 'number') { if (leapt ? false : again ? (at > was && at <= end) || (at >= start && at <= t) : at > was && at <= t) this.sounds(q, i); return; }
      const on = t >= at[0] && t < at[1], k = this.going.findIndex((x) => x.nth === i); if (!on) { if (k >= 0) this.stops(k); return; } if (k < 0) this.sounds(q, i, true); else if (this.going[k]!.s.done) { this.going.splice(k, 1); this.sounds(q, i, true); } // takes that are over are followed by others
    });
    for (let k = this.going.length - 1; k >= 0; k--) { const x = this.going[k]!; if (x.s.done && x.nth < 0) this.going.splice(k, 1); else this.puts(x.ear, x.from); } this.holds();
  }
  /** He does something else now, or it is over. `broken`: in the middle of it. */
  leave(broken: boolean): void { for (let k = this.going.length - 1; k >= 0; k--) if (this.going[k]!.nth >= 0 || broken) this.stops(k); }
  private stops(k: number): void { const x = this.going[k]!; this.going.splice(k, 1); x.s.stop(x.from === 'mouth' ? 0.16 : 0.1); }
  /** What he had in his hands a moment ago: what is put down is gone from them when it is heard. */
  private holds(): void { for (const s of ['left', 'right'] as const) this.held[s] = this.p.holding(s)?.name || this.held[s]; }

  /** Which recording, how loud, how fast. Null: of him one hears nothing of the kind. */
  private what(word: string, from?: Source): readonly [id: string, gain: number, rate: number] | null {
    const h = HEARD[word], p = this.p, f = this.side(from ?? h?.from ?? 'right'), by = h?.by, ground = by === 'ground' ? (this.g.world.ground(p.position.x, p.position.z, p.position.y + 0.4)?.surface as Surface | undefined) : by === 'thing' ? this.madeOf() : undefined;
    return soundOf(word, { sex: p.body.proto.sex, child: p.child, beast: p.voice === 'none' }, ground ?? null, h?.things ? (f === 'left' ? this.held.left : this.held.right) || this.held.left || (this.at?.o?.name ?? '') : '');
  }
  private side(s: Source): Source { return (this.flip && opposite[s]) || s; }
  /** What the thing he is at is made of. */
  private madeOf(): Surface | undefined { const o = this.at?.o; if (!o) return undefined; for (const s of ((this.g.world as unknown as { solids?: { object: Object3D; owner: Object3D; surface: Surface }[] }).solids ?? [])) if (s.object === o || s.owner === o || s.object.parent === o) return s.surface; return undefined; }
  private sounds(q: Single, nth: number, lasts = false): void {
    const [, word, loud = 1] = q, h = HEARD[word], from = this.side(q[3] ?? h?.from ?? 'right'), w = this.what(word, q[3]), g = this.g as unknown as { assets?: { has(id: string): boolean; waits?(id: string): boolean; get(id: string, kind: string, where: string): { seconds: number; info: { takes?: unknown[]; loop?: unknown } } }; sound?: { play?: unknown } }; if (!w || (from === 'mouth' && this.p.talking)) return; // he has one mouth
    const [id, gain, rate] = w, r = this.dice; if (!g.assets?.has(id) || g.assets.waits?.(id) /* only on a title: `Sound.misses` */ || typeof g.sound?.play !== 'function') return; const c = g.assets.get(id, 'sound', 'person.act'), only = h?.takes, n = only?.length ?? c.info?.takes?.length ?? 0, mine = Noises.last.get(this.p) ?? new Map<string, number>(); Noises.last.set(this.p, mine);
    let take = n > 1 ? r.int(0, n - 1) : 0; if (n > 1 && take === mine.get(id)) take = (take + 1 + r.int(0, n - 2)) % n; if (h?.row && n) { const k = (mine.get(id) ?? -1) + 1; mine.set(id, k); take = Math.floor(k / h.row) % n; } else mine.set(id, take); if (only) take = only[take]!;
    const ear: Ear = new Object3D(); this.puts(ear, from); if (from === 'on' || h?.by === 'thing') ear.object = this.at?.o ?? undefined; const long = lasts || !!c.info?.loop || (n ? ((c.info?.takes?.[take] as number[] | undefined)?.[1] ?? c.seconds) : c.seconds) > LONG;
    const s = (this.own() ? this.g : heardBy(this.g)).sound.play(id, { at: long || h?.from === 'mouth' || ear.object ? ear : ear.position.clone(), gain: gain * loud * r.range(0.86, 1.14), rate: rate * r.range(0.97, 1.03), ...(n > 1 || only ? { take } : {}) } as { at: Object3D });
    if (long) this.going.push({ s, ear, from, nth: lasts ? nth : -1, id, gain });
  }
  /** To where it comes from now. */
  private puts(ear: Ear, from: Source): void {
    const p = this.p, h = (p.heading * Math.PI) / 180, out = ear.position; ear.heading = p.heading;
    if (from === 'mouth') { p.at(J.head!, out); out.x += Math.sin(h) * 0.1; out.z -= Math.cos(h) * 0.1; out.y += 0.05; } else if (from === 'hands') { p.at(J.rightHand!, out); out.add(p.at(J.leftHand!, q3)).multiplyScalar(0.5); } else if (from === 'body') p.at(J.hips!, out); else if (from === 'right foot' || from === 'left foot') p.at(J[from === 'right foot' ? 'rightFoot' : 'leftFoot']!, out);
    else if (from === 'on' && this.at?.hold?.(held)) out.copy(held.at); else if (from === 'on' && this.at?.o) this.at.o.getWorldPosition(out);
    else if (from === 'thing') { const o = p.holding('right') ?? p.holding('left'), tip = o?.getObjectByName('tip') ?? o; if (tip) tip.getWorldPosition(out); else p.at(J.rightHand!, out); } else p.at(J[from === 'left' ? 'leftHand' : 'rightHand']!, out);
    out.y -= UP; ear.updateMatrixWorld(true); // what stands at a place is heard from a hand's breadth above it
  }
}
