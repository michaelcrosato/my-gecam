import { type Object3D, Vector3 } from 'three/webgpu';
import { Body } from '../../engine/src/people/body.ts';
import { type Clip, readPack } from '../../engine/src/people/clips.ts';
import type { Person } from '../../engine/src/people/index.ts';
import { ACTS, type Move, MOVES } from '../../engine/src/people/moves/index.ts';
import { J, Skeleton80 } from '../../engine/src/people/rig.ts';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { bodies, clips, type Heard, index, lab, LIB, read } from './bench.ts';
import { loadCars } from './cars.ts';
import { CASTING, codeOf, furnish, namesIn, sequence } from './stage.ts';
import { homely } from './home.ts';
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
  /** What was heard of it, and when: seconds since the line of code began. */ heard: Heard[];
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
  const cars = [...new Set(list.flatMap((n) => [MOVES[n]!.car, /\bcar\b/.test(MOVES[n]!.needs ?? '') ? 'sedan_us' : undefined]))].filter((x): x is string => !!x); if (cars.length) await loadCars(cars);
  await loadThings(homely(list.flatMap((n) => [...namesIn(codeOf(n)), ...(MOVES[n]!.needs ?? '').split(' ')]))); await loadThings(thingsIn(list.map((n) => `${JSON.stringify(MOVES[n])} ${codeOf(n)}`).join(' '))); return (o.packs ?? []).flatMap((f) => readPack(new Uint8Array(fs.readFileSync(f))));
}
export function tried(tries: Record<string, Partial<Move>>): void { for (const [k, v] of Object.entries(tries)) { MOVES[k] = { set: 'going', about: '', ...v } as Move; if (!v.gait && !v.order && (v.m || v.keys || v.stance || v.at || v.duet)) ACTS[k] = MOVES[k]!; } }

/** Watches people while they move, step by step, and keeps the worst of each: jolts, sliding feet, feet in the ground, hands that miss. `begin()` before every step, `end(t)` after it. */
export class Measure {
  readonly r: Pick<Checked, 'jolt' | 'slide' | 'sinks' | 'short'> = { jolt: { by: 0, of: '', at: 0 }, slide: { by: 0, at: 0 }, sinks: 0, short: { by: 0, of: '', at: 0 } };
  private readonly g: any; private readonly people: readonly Person[]; private readonly P: Vector3[][][]; private readonly feet: { last: [Vector3, Vector3]; slid: number[] }[][]; private readonly rest: number[][][]; private readonly short = new Map<string, { n: number; least: number }>(); private n = 0; private readonly was: Vector3[] = []; private readonly fell = new Map<Person, number>();
  constructor(g: any, people: readonly Person[]) {
    this.g = g; this.people = people; const low = new Vector3(); this.P = people.map(() => Object.keys(JOINTS).map(() => [new Vector3(), new Vector3(), new Vector3()])); this.feet = people.map(() => SIDES.map(() => ({ last: [new Vector3(), new Vector3()] as [Vector3, Vector3], slid: [] as number[] })));
    // How high the joints of a foot are over the ground it stands on: as he stands there now, unless that foot is just in the air or he sits; then as in the pose he was built in, on his soles.
    this.rest = people.map((p) => { const b = p.body as any, sk = new Skeleton80(b.proto.rest); for (let i = 0; i < sk.q.length; i++) sk.q[i] = i % 4 === 3 ? 1 : 0; sk.hips.fill(0); sk.solve(); return SIDES.map((s) => { const y = g.world.ground(p.position.x, p.position.z, p.position.y + 0.4)?.y ?? 0; return [`${s}Foot`, `${s}Toes`].map((j) => { const now = p.body.jointAt(J[j]!, low).y - y, built = (sk.P[J[j]! * 3 + 1]! + b.proto.hip) * b.scale[1] + 0.008; return Math.abs(now - built) < 0.02 ? now : built; }); }); });
  }
  private name(i: number): string { return this.people.length > 1 ? `${this.people[i]!.name}'s ` : ''; }
  /** Whose feet are not looked at just now: what somebody does by himself may be a foot that swings over the ground. */ sweeps: ((p: Person) => boolean) | null = null;
  begin(): void { asked = []; }
  /** Somebody was put somewhere else: that is no jolt. */ again(): void { this.n = 0; }
  end(t: number): void {
    const { r, g, people, P, feet, rest, short } = this, low = new Vector3(); people.forEach((p, i) => { const q = p.body.jointAt(J.hips!, low), was = (this.was[i] ??= q.clone()); if (was.distanceTo(q) > 0.8) this.n = 0; was.copy(q); }); const n = ++this.n; // who appears and vanishes has not leapt there
    const now = new Set<string>(), last = new Map<string, NonNullable<typeof asked>[number]>(); for (const a of asked ?? []) last.set(`${people.findIndex((p) => p.body === a.b)} ${a.side}`, a); /* several may place one hand in one step, one after the other: the last word counts */ for (const [key, a] of last) { const i = +key.split(' ')[0]!; if (i < 0) continue; now.add(key); const s = short.get(key) ?? { n: 0, least: 1e9 }; s.n++; s.least = Math.min(s.least, a.miss); short.set(key, s); if (s.n >= 12 && s.least > r.short.by) r.short = { by: s.least, of: `${this.name(i)}${a.side} hand`, at: t }; if (a.miss < 1) s.n = 0, s.least = 1e9; } for (const key of [...short.keys()]) if (!now.has(key)) short.delete(key); asked = null;
    people.forEach((p, i) => {
      if (p.body.limp) { this.fell.set(p, n); return; } const fresh = n - (this.fell.get(p) ?? -9) < 4; // who comes round after a fall was somewhere else when he was measured last
      Object.entries(JOINTS).forEach(([what, j], q) => { const h = P[i]![q]!; h.unshift(h.pop()!); p.body.jointAt(J[j]!, h[0]!); if (n < 5 || fresh) return; // the change of its speed now: only what stands out of the movement is a jump
        const by = (Math.hypot(h[0]!.x - 2 * h[1]!.x + h[2]!.x, h[0]!.y - 2 * h[1]!.y + h[2]!.y, h[0]!.z - 2 * h[1]!.z + h[2]!.z) * 60) / LIMIT[what]!; if (by > r.jolt.by) r.jolt = { by, of: `${this.name(i)}${what}`, at: t }; });
      SIDES.forEach((s, q) => { const f = feet[i]![q]!, a = p.body.jointAt(J[`${s}Foot`]!, new Vector3()), b = p.body.jointAt(J[`${s}Toes`]!, new Vector3()), y = g.world.ground(b.x, b.z, p.position.y + 0.4)?.y ?? 0, ha = a.y - rest[i]![q]![0]! - y, hb = b.y - rest[i]![q]![1]! - y;
        const lies = p.body.jointAt(J.hips!, low).y - y < 0.35; if (!lies && n > 5) r.sinks = Math.max(r.sinks, -Math.min(ha, hb) * 100); const stands = (p.body as any).feet[q].on as boolean, on = stands ? Math.min(ha, hb) < 0.03 : Math.min(ha, hb) < 0.002 && Math.abs(b.y - f.last[1].y) < 0.002, by = Math.min(Math.hypot(a.x - f.last[0].x, a.z - f.last[0].z), Math.hypot(b.x - f.last[1].x, b.z - f.last[1].z)) * 100; if (on && n > 5 && !lies && !this.sweeps?.(p)) f.slid.push(by); else f.slid.length = 0; if (f.slid.length > 20) f.slid.shift(); const sum = f.slid.reduce((x, y) => x + y, 0); if (f.slid.length >= 8 && sum > r.slide.by) r.slide = { by: sum, at: t }; f.last = [a, b]; });
    });
  }
}
/** Is one of the recordings or gestures of a movement at work on somebody just now? */
export function plays(m: Move, p: Person): boolean {
  const names = new Set([m.m, m.f, ...(m.then ?? []), ...(m.ways ?? []).flat(), ...((m as { enters?: string[][] }).enters ?? []).flat(), m.duet?.m, m.duet?.f].filter(Boolean)), b = p.body as any; for (const la of [...b.base, ...b.uppers]) if (names.has(la.clip.name)) return true;
  if (m.keys && (b.workers ?? []).some((w: any) => w.keys?.seconds === m.keys!.seconds && w.keys?.round === m.keys!.round)) return true; return (!!m.stance && !!b.stance) || (!!m.gait && names.has(b.gait.style?.clip.name) && p.speed > 0.05);
}

/** Plays one on the bare stage, with whoever is asked for, and measures. `ready` first. */
export function check(name: string, o: { trial?: readonly Clip[]; who?: readonly string[]; most?: number; /** Is called after every step. */ watch?: (t: number, people: Person[], env: Record<string, any>) => void } = {}): Checked {
  const l = lab(3, true), g = l.g, m = MOVES[name]!, code = codeOf(name), used = new Set(namesIn(code)), env: Record<string, unknown> = { g }, r = { name, code, error: null as string | null, done: null as number | null, played: false }; let k = 0; propsOn(g);
  for (const [n, c] of Object.entries(CASTING)) if (used.has(n)) { const id = o.who?.[k++] ?? c.id; env[n] = l.people.add(bodies.has(id) ? id : CASTING.joe!.id, { at: c.at, facing: c.facing, name: c.name }); } for (const c of o.trial ?? []) l.people.clips.set(c.name, c);
  const things = furnish(g, m, used, env); (m as { scene?: (g: unknown, all: Object3D[], env: Record<string, unknown>) => void }).scene?.(g, things, env); const people = Object.values(env).filter((x: any) => x?.body?.jointAt) as Person[], none: Checked = { ...r, jolt: { by: 0, of: '', at: 0 }, slide: { by: 0, at: 0 }, sinks: 0, short: { by: 0, of: '', at: 0 }, heard: [] };
  try { l.run(0.8); } catch (e) { return { ...none, error: String((e as Error).message) }; }
  const clip = m.m ? l.people.clips.get(m.m) : null, long = clip ? ((m.to ?? clip.seconds) - (m.from ?? 0)) / (m.speed ?? 1) : m.keys?.seconds ?? 4, most = o.most ?? Math.min(34, Math.max(long + 4, m.order ? 15 : 7) + (/\.sit\(|'(?:sit_table|lie|break_down)'/.test(code) ? 12 : m.over && /\bcar\b/.test(m.needs ?? '') ? 6 : m.at === 'window' ? 14 : 0)); /* who sits, lies or breaks down first needs time for that, and so does a run-up to a car that stands behind him */ let t = 0;
  const began = g.time as number; g.run(function* () { try { yield* sequence(code, env)(); r.done = t; } catch (e) { r.error ??= String((e as Error).message); } }); const measure = new Measure(g, people);
  const rests = (): boolean => people.every((p) => /^(stand|down)$/.test((p as any).busy)); let still = 0; /* a line that does not wait for its end is over when everybody stands again */
  for (; t < most && !r.error && !(r.done !== null && t > r.done + 1.2 && still > 0.4); t += 1 / 60) { still = rests() ? still + 1 / 60 : 0; measure.begin(); try { l.run(1 / 60); } catch (e) { r.error ??= String((e as Error).message); break; } o.watch?.(t, people, env); measure.end(t); r.played ||= people.some((p) => plays(m, p)); }
  return { ...r, ...measure.r, heard: l.noises.map((x) => Object.defineProperties(x, { t: { value: x.t - began } })) };
}
