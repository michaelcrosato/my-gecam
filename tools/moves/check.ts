import { type Object3D, Vector3 } from 'three/webgpu';
import { Body } from '../../engine/src/people/body.ts';
import { type Clip, readPack } from '../../engine/src/people/clips.ts';
import type { Person } from '../../engine/src/people/index.ts';
import { ACTS, type Move, MOVES } from '../../engine/src/people/moves/index.ts';
import { J } from '../../engine/src/people/rig.ts';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { bodies, clips, index, lab, LIB, read } from './bench.ts';
import { loadCars } from './cars.ts';
import { CASTING, codeOf, furnish, namesIn, sequence } from './stage.ts';
import { loadThings, propsOn, thingsIn } from './things.ts';

/**
 * What a film strip cannot show at a glance, measured: does the line of code of a movement run and come to its end, does its recording really play, does anything jump, do feet slide that stand, does somebody sink into the ground, do hands get
 * to where they should be. Used by tests/moves.test.ts for all of them, and by whoever makes one.
 */
export interface Checked {
  name: string; code: string; error: string | null;
  /** Seconds until the line of code was over; null: it still went on when the film was stopped. */ done: number | null;
  /** Recordings and gestures that were seen at work, of those the record names. */ played: boolean;
  /** The hardest jolt of a joint: metres a second that its speed changes within one sixtieth of a second, beyond what is usual before and after, and when. */ jolt: { by: number; of: string; at: number };
  /** Centimetres that a standing foot slides in the worst third of a second; and when. */ slide: { by: number; at: number };
  /** Centimetres that a foot is in the ground, or above it while it stands. */ sinks: number;
  /** Centimetres that a hand stayed short of where it was wanted, for longer than a moment. */ short: { by: number; of: string; at: number };
}
const JOINTS = { head: 'head', hips: 'hips', 'left hand': 'leftHand', 'right hand': 'rightHand', 'left foot': 'leftFoot', 'right foot': 'rightFoot', 'left elbow': 'leftLowerArm', 'right elbow': 'rightLowerArm', 'left knee': 'leftLowerLeg', 'right knee': 'rightLowerLeg' } as const, SIDES = ['left', 'right'] as const;
/** How much each may change its speed within a step before it looks like a cut in the film: a fist and a foot are quicker than a head. */
export const LIMIT: Record<string, number> = { head: 1, hips: 0.9, 'left knee': 1.7, 'right knee': 1.7, 'left elbow': 1.9, 'right elbow': 1.9, 'left hand': 2.6, 'right hand': 2.6, 'left foot': 2.6, 'right foot': 2.6 };

/** Hands that stay short of a place are only known to those who place them. */
let asked: { b: Body; side: 'left' | 'right'; miss: number }[] | null = null; const put = Body.prototype.put as (this: Body, side: 'left' | 'right', at: ArrayLike<number>, ...o: unknown[]) => void;
(Body.prototype as unknown as { put: typeof put }).put = function (side, at, ...o) { const x = asked ? [at[0]!, at[1]!, at[2]!] : null; put.call(this, side, at, ...o); if (!x) return; if (((o[3] as number | undefined) ?? 1) < 0.97) return; /* on its way */ const P = this.sk.P, j = J[`${side}Hand`]! * 3; asked!.push({ b: this, side, miss: Math.hypot(P[j]! - x[0]!, P[j + 1]! - x[1]!, P[j + 2]! - x[2]!) * 100 }); };

export async function ready(list: readonly string[], o: { packs?: readonly string[]; who?: readonly string[] } = {}): Promise<Clip[]> {
  if (!clips.size) for (const id in index) if (index[id].kind === 'motions') clips.set(id, readPack(new Uint8Array(zlib.inflateRawSync(fs.readFileSync(path.join(LIB, index[id].files.data))))));
  const need = new Set([...(o.who ?? []), CASTING.joe!.id]); for (const n of list) for (const w of namesIn(codeOf(n))) if (CASTING[w]) need.add(CASTING[w]!.id); for (const id of need) if (index[id] && !bodies.has(id)) bodies.set(id, await read(id));
  const cars = [...new Set(list.flatMap((n) => [(MOVES[n] as { car?: string }).car, /\bcar\b/.test(MOVES[n]!.needs ?? '') ? 'sedan_us' : undefined]))].filter((x): x is string => !!x); if (cars.length) await loadCars(cars);
  await loadThings(thingsIn(list.map((n) => `${JSON.stringify(MOVES[n])} ${codeOf(n)}`).join(' '))); return (o.packs ?? []).flatMap((f) => readPack(new Uint8Array(fs.readFileSync(f))));
}
export function tried(tries: Record<string, Partial<Move>>): void { for (const [k, v] of Object.entries(tries)) { MOVES[k] = { set: 'going', about: '', ...v } as Move; if (!v.gait && !v.order && (v.m || v.keys || v.stance || v.at || v.duet)) ACTS[k] = MOVES[k]!; } }

/** Plays one on the bare stage, with whoever is asked for, and measures. `ready` first. */
export function check(name: string, o: { trial?: readonly Clip[]; who?: readonly string[]; most?: number; /** Is called after every step. */ watch?: (t: number, people: Person[], env: Record<string, any>) => void } = {}): Checked {
  const l = lab(3, true), g = l.g, m = MOVES[name]!, code = codeOf(name), used = new Set(namesIn(code)), env: Record<string, unknown> = { g }, r: Checked = { name, code, error: null, done: null, played: false, jolt: { by: 0, of: '', at: 0 }, slide: { by: 0, at: 0 }, sinks: 0, short: { by: 0, of: '', at: 0 } }; let k = 0; propsOn(g);
  for (const [n, c] of Object.entries(CASTING)) if (used.has(n)) { const id = o.who?.[k++] ?? c.id; env[n] = l.people.add(bodies.has(id) ? id : CASTING.joe!.id, { at: c.at, facing: c.facing, name: c.name }); } for (const c of o.trial ?? []) l.people.clips.set(c.name, c);
  const things = furnish(g, m, used, env); (m as { scene?: (g: unknown, all: Object3D[], env: Record<string, unknown>) => void }).scene?.(g, things, env); const people = Object.values(env).filter((x: any) => x?.body?.jointAt) as Person[], names = new Set([m.m, m.f, ...(m.then ?? []), ...(m.ways ?? []).flat(), m.duet?.m, m.duet?.f].filter(Boolean));
  try { l.run(0.8); } catch (e) { r.error = String((e as Error).message); return r; }
  const clip = m.m ? l.people.clips.get(m.m) : null, long = clip ? ((m.to ?? clip.seconds) - (m.from ?? 0)) / (m.speed ?? 1) : m.keys?.seconds ?? 4, most = o.most ?? Math.min(26, Math.max(long + 4, 7)); let t = 0;
  g.run(function* () { try { yield* sequence(code, env)(); r.done = t; } catch (e) { r.error ??= String((e as Error).message); } });
  // Of every joint its last places; of every foot how far it slid of late while it stood.
  const P = people.map(() => Object.keys(JOINTS).map(() => [new Vector3(), new Vector3(), new Vector3(), new Vector3()])), speed = people.map(() => Object.keys(JOINTS).map(() => [0, 0, 0] as number[])), feet = people.map(() => SIDES.map(() => ({ last: [new Vector3(), new Vector3()], slid: [] as number[], still: 0 }))), low = new Vector3(), short = new Map<string, { n: number; least: number }>(); void speed;
  const rest = people.map((p) => SIDES.map((s) => [p.body.jointAt(J[`${s}Foot`]!, low).y, p.body.jointAt(J[`${s}Toes`]!, low).y])); let n = 0;
  for (; t < most && !r.error && !(r.done !== null && t > r.done + 1.2); t += 1 / 60) {
    asked = []; try { l.run(1 / 60); } catch (e) { r.error ??= String((e as Error).message); break; } n++; o.watch?.(t, people, env);
    const now = new Set<string>(); for (const a of asked) { const i = people.findIndex((p) => p.body === a.b); if (i < 0) continue; const key = `${i} ${a.side}`; now.add(key); const s = short.get(key) ?? { n: 0, least: 1e9 }; s.n++; s.least = Math.min(s.least, a.miss); short.set(key, s); if (s.n >= 12 && s.least > r.short.by) r.short = { by: s.least, of: `${people.length > 1 ? `${people[i]!.name}'s ` : ''}${a.side} hand`, at: t }; if (a.miss < 1) s.n = 0, s.least = 1e9; } for (const key of [...short.keys()]) if (!now.has(key)) short.delete(key); asked = null;
    people.forEach((p, i) => {
      for (const la of [...(p.body as any).base, ...(p.body as any).uppers]) if (names.has(la.clip.name)) r.played = true; if (m.keys && ((p.body as any).workers ?? []).some((w: any) => w.keys?.seconds === m.keys!.seconds && w.keys?.round === m.keys!.round)) r.played = true; if (m.stance && (p.body as any).stance) r.played = true; if (m.gait && names.has((p.body as any).gait.style?.clip.name)) r.played = true; if (p.body.limp) return;
      Object.entries(JOINTS).forEach(([what, j], q) => { const h = P[i]![q]!; h.unshift(h.pop()!); p.body.jointAt(J[j]!, h[0]!); if (n < 5) return; // the change of its speed now, less what it was one step before and after: only what stands out of the movement is a jump
        const d = (a: number) => Math.hypot(h[a]!.x - 2 * h[a + 1]!.x + h[a + 2]!.x, h[a]!.y - 2 * h[a + 1]!.y + h[a + 2]!.y, h[a]!.z - 2 * h[a + 1]!.z + h[a + 2]!.z) * 60, by = (d(0) - 0) / LIMIT[what]!; if (by > r.jolt.by) r.jolt = { by, of: `${people.length > 1 ? `${p.name}'s ` : ''}${what}`, at: t }; });
      SIDES.forEach((s, q) => { const f = feet[i]![q]!, a = p.body.jointAt(J[`${s}Foot`]!, new Vector3()), b = p.body.jointAt(J[`${s}Toes`]!, new Vector3()), y = g.world.ground(b.x, b.z, p.position.y + 0.4)?.y ?? 0, ha = a.y - rest[i]![q]![0]! - y, hb = b.y - rest[i]![q]![1]! - y;
        const lies = p.body.jointAt(J.hips!, low).y - y < 0.35; if (!lies && n > 5) r.sinks = Math.max(r.sinks, -Math.min(ha, hb) * 100); const stands = (p.body as any).feet[q].on as boolean, on = stands ? Math.min(ha, hb) < 0.03 : Math.min(ha, hb) < 0.002 && Math.abs(b.y - f.last[1]!.y) < 0.002, by = Math.min(Math.hypot(a.x - f.last[0]!.x, a.z - f.last[0]!.z), Math.hypot(b.x - f.last[1]!.x, b.z - f.last[1]!.z)) * 100; if (on && n > 5 && !lies) f.slid.push(by); else f.slid.length = 0; if (f.slid.length > 20) f.slid.shift(); const sum = f.slid.reduce((x, y) => x + y, 0); if (f.slid.length >= 8 && sum > r.slide.by) r.slide = { by: sum, at: t }; f.last = [a, b]; });
    });
  }
  return r;
}
