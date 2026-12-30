import fs from 'node:fs';
import path from 'node:path';
import type { Object3D, Vector3 } from 'three/webgpu';
import { type Clip, readPack } from '../../engine/src/people/clips.ts';
import type { Person } from '../../engine/src/people/index.ts';
import { ACTS, type Move, MOVES } from '../../engine/src/people/moves/index.ts';
import { encodePng } from '../lib/png.mjs';
import { bodies, clips, index, lab, LIB, read, V } from './bench.ts';
import { loadCars } from './cars.ts';
import { Film } from './film.ts';
import { plays } from './check.ts';
import { CASTING, codeOf, furnish, namesIn, sequence } from './stage.ts';
import { homely } from './home.ts';
import { loadThings, propsOn, thingsIn } from './things.ts';
import zlib from 'node:zlib';

export interface StripOptions {
  /** Library ids of who plays, instead of the usual: the first name in the line of code first. */ who?: readonly string[];
  /** Pictures in a row; seconds from and to; width and height of one; metres to the lens. */ n?: number; from?: number; to?: number; size?: readonly [number, number]; dist?: number;
  /** Only one side: 'front', 'side' or 'top'. */ only?: string; /** Degrees by which the lens goes round. */ turn?: number; code?: string;
  /** Where the lens stands and looks, for good: [x, y, z, x, y, z]. */ eye?: readonly number[];
  /** Movements that are being tried, and packs of recordings for them. */ tries?: Record<string, Partial<Move>>; packs?: readonly string[];
}
/** Film strips of movements, two sides each, on the bare stage: made in Node, a second for each. */
export async function strips(names: readonly string[], file: string, o: StripOptions = {}): Promise<{ name: string; seconds: number; done: number | null; code: string }[]> {
  for (const [k, v] of Object.entries(o.tries ?? {})) { MOVES[k] = { set: 'going', about: '', ...v } as Move; if (!v.gait && !v.order && (v.m || v.keys || v.stance || v.at || v.duet)) ACTS[k] = MOVES[k]!; } const list = names.length ? names : Object.keys(o.tries ?? {});
  if (!clips.size) for (const id in index) if (index[id].kind === 'motions') clips.set(id, readPack(new Uint8Array(zlib.inflateRawSync(fs.readFileSync(path.join(LIB, index[id].files.data))))));
  const trial: Clip[] = (o.packs ?? []).flatMap((f) => readPack(new Uint8Array(fs.readFileSync(f)))), need = new Set([...(o.who ?? []), CASTING.joe!.id]); for (const n of list) for (const w of namesIn(o.code ?? codeOf(n))) if (CASTING[w]) need.add(CASTING[w]!.id); for (const id of need) if (index[id] && !bodies.has(id)) bodies.set(id, await read(id));
  const cars = [...new Set(list.flatMap((n) => [(MOVES[n] as { car?: string }).car, /\bcar\b/.test(MOVES[n]!.needs ?? '') ? 'sedan_us' : undefined]))].filter((x): x is string => !!x); if (cars.length) await loadCars(cars);
  await loadThings(homely(list.flatMap((n) => [...namesIn(o.code ?? codeOf(n)), ...(MOVES[n]!.needs ?? '').split(' ')]))); await loadThings(thingsIn(list.map((n) => `${JSON.stringify(MOVES[n])} ${o.code ?? codeOf(n)}`).join(' ')));
  const [cw, ch] = o.size ?? [150, 196], N = o.n ?? 10, K = 2, views = o.only || o.eye ? 1 : 2, film = new Film(cw * N * K, (ch + 12) * list.length * views * K), told: { name: string; seconds: number; done: number | null; code: string }[] = []; let row = 0;
  for (const name of list) {
    const m = MOVES[name]!, code = o.code ?? codeOf(name), used = new Set(namesIn(code)), c = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0);
    /** The bare stage with whoever and whatever the line of code speaks of, and the line under way. */
    const begin = () => {
      const l = lab(3, true), g = l.g, env: Record<string, unknown> = { g }, s = { done: null as number | null, t: 0 }; let k = 0; g.player = { position: V(0, 0, 6) }; propsOn(g);
      for (const [n, c] of Object.entries(CASTING)) if (used.has(n)) { const id = o.who?.[k++] ?? c.id; env[n] = l.people.add(bodies.has(id) ? id : CASTING.joe!.id, { at: c.at, facing: c.facing, name: c.name }); } for (const c of trial) l.people.clips.set(c.name, c);
      const things = furnish(g, m, used, env); (m as { scene?: (g: any, all: Object3D[], env: Record<string, unknown>) => void }).scene?.(g, things, env); const people = Object.values(env).filter((x: any) => x?.body?.jointAt) as Person[], there = new Set<Object3D>([...g.scene.children, ...things]); l.run(0.6); for (const c of g.vehicles?.all ?? []) for (const x of c.object.children) there.add(x); g.run(function* () { yield* sequence(code, env)(); s.done = s.t; }); return { l, g, things, people, there, s };
    };
    // Once in the dark, to know when the movement itself begins and when it is over: nobody wants to see how somebody walks up to a chair for six pictures.
    const asks = Math.max(0, ...[...code.matchAll(/seconds:\s*(\d+(?:\.\d+)?)/g)].map((q) => +q[1]! + 2.5)), plain = Math.max(asks, m.stance || m.leans ? 3 : m.m && clips.size && !m.gait && !m.order ? 0 : m.keys ? m.keys.seconds : 4.4); let from = o.from ?? 0, len = o.to ?? 0; const track: { t: number; c: Vector3; h: number; at: Vector3[]; low: Vector3[] }[] = [], middle = (all: readonly Person[], c: Vector3): number => { const people = apart(all) ? [all.find((p) => plays(m, p)) ?? all[doer] ?? all[0]!] : all; c.set(0, 0, 0); for (const p of people) c.add(p.body.jointAt(0, a)); c.multiplyScalar(1 / Math.max(1, people.length)); const up = Math.min(...people.map((p) => p.position.y)), on = up > 0.6 ? up : 0; c.y = on + Math.max(0.72, Math.min(1.15, (c.y - on) * 0.35 + 0.62)); /* whoever is up on something is looked at up there */ const tall = Math.max(1, ...people.map((p) => (p.body.scale?.[1] ?? 1) * ((p.body.proto as any).height ?? 1.8) / 1.86)); c.y *= tall; return o.dist ?? Math.max(3.05 * tall, people.length > 1 ? (Math.max(...people.map((p) => Math.hypot(p.position.x - c.x, p.position.z - c.z))) + 0.42) / ((0.325 * cw) / ch) : 0); }; // so far away that both are in the picture, however narrow it is
    let sees = (_a: Vector3, _b: Vector3): boolean => true, doer = 0; /* somebody throws a ball over to somebody far away: then he is the one to look at */ const apart = (all: readonly Person[]): boolean => all.length === 2 && all[0]!.position.distanceTo(all[1]!.position) > 3.4; {
      const d = begin(), own: Move = { ...m, then: undefined }, /* how he sits there afterwards is not the movement any more */ clip = m.m ? d.l.people.clips.get(m.m) : null, long = Math.max(plain, clip && !m.gait && !m.order ? ((m.to ?? clip.seconds) - (m.from ?? 0)) / (m.speed ?? 1) : 0) + 0.5, endless = !!(m.loops || m.stays || m.stance || m.leans || m.then) && !/;.*\byield [a-z]/.test(code); let first = -1, last = 0;
      sees = (x, y) => d.g.world.sees(x, y); let k = 0;
      try { for (; d.s.t < (o.to ?? 30) && !(d.s.done !== null && d.s.t > last + 1 && !(d.s.t < 12 && d.people.some((p) => p.doing)) /* a round has its halts */) && !(endless && first >= 0 && d.s.t > first + long + 1); d.s.t += 1 / 60) { d.l.run(1 / 60); if (k++ % 6 === 0) { const q = V(0, 0, 0); middle(d.people, q); track.push({ t: d.s.t, c: q, h: d.people[0]?.heading ?? 180, at: d.people.map((p) => p.position.clone().setY(p.position.y + 1.1)), low: d.people.map((p) => p.position.clone().setY(p.position.y + 0.45)) }); } d.people.forEach((p, i) => { if (plays(own, p)) doer = i; }); if (d.people.some((p) => plays(own, p) || (!m.then && (p as any).busy === name))) { if (first < 0) first = d.s.t; last = d.s.t; } if (first < 0 && d.people.some((p) => !/^(stand|down|sit)/.test((p as any).busy))) last = d.s.t; } } catch { /* what breaks here is seen below as well */ } if (/\byield\b/.test(code) && !(first >= 0 && /sit\(/.test(code))) last = Math.max(last, d.s.done ?? 0);
      if (o.to === undefined && o.from === undefined && first > 1.2 && !m.gait) from = first - 0.5; if (o.to === undefined) len = Math.min(from + 15, endless ? Math.max(from + long, asks) : Math.max(from + Math.min(long, 3), last + 0.4));
    }
    // The lens stands where one sees his face, or at least his hands: before him and a little aside, further round where a wall or a counter is in the way; before two of them it stands beside the line from the one to the other.
    const seen = track.filter((q) => q.t >= from && q.t <= len), far0 = 3.1, base = Math.atan2(seen.reduce((n, q) => n + Math.sin((q.h * Math.PI) / 180), 0), seen.reduce((n, q) => n + Math.cos((q.h * Math.PI) / 180), 0)), clear = (f: (q: (typeof track)[number]) => number): number => seen.length ? seen.reduce((n, q) => { const w = f(q), e = V(q.c.x + Math.sin(w) * far0, q.c.y + 0.45, q.c.z - Math.cos(w) * far0); return n + (q.at.filter((x) => sees(e, x)).length * 0.7 + q.low.filter((x) => sees(e, x)).length * 0.3) / Math.max(1, q.at.length); }, 0) / seen.length : 1, deg = Math.PI / 180;
    const across = (q: (typeof track)[number], k: number): number => Math.atan2(q.at[1]!.x - q.at[0]!.x, -(q.at[1]!.z - q.at[0]!.z)) + (k * Math.PI) / 2, pair = seen.some((q) => q.at.length === 2 && q.at[0]!.distanceTo(q.at[1]!) < 3.4) && o.turn === undefined, side = pair && clear((q) => across(q, -1)) > clear((q) => across(q, 1)) + 0.05 ? -1 : 1;
    const first_ = o.turn !== undefined ? Math.PI + o.turn * deg : [28, -28, 50, -50, 75, -75, 100, -100, 125, -125, 150, 180].map((t) => ({ f: base + t * deg, s: clear(() => base + t * deg) - Math.abs(t) / 400 })).reduce((x, y) => (y.s > x.s ? y : x)).f, second = [90, -90, 60, -60, 120, -120].map((t) => ({ f: first_ + t * deg, s: clear(() => first_ + t * deg) - Math.abs(Math.abs(t) - 90) / 400 })).reduce((x, y) => (y.s > x.s ? y : x)).f;
    const { l, g, things, people, there, s } = begin(), every = (len - from) / Math.max(1, N - 1); let next = from, t = 0, i = 0;
    while (i < N) {
      if (t >= next - 1e-6) {
        const far = middle(people, c), two = pair && !apart(people) ? b.subVectors(people[1]!.position, people[0]!.position).setY(0).normalize().clone() : null, eye = (f: number, up: number): Vector3 => V(c.x + Math.sin(f) * far, c.y + up, c.z - Math.cos(f) * far);
        const A = two ? V(c.x + two.z * far * side * -1, c.y + 0.4, c.z - two.x * far * side * -1) : eye(first_, 0.45), B = two ? V(c.x + two.z * far * 0.8 * side + two.x * far * 0.6, c.y + 0.5, c.z - two.x * far * 0.8 * side + two.z * far * 0.6) : eye(second, 0.35), eyes: Vector3[] = o.eye ? [V(o.eye[0]!, o.eye[1]!, o.eye[2]!)] : o.only === 'side' ? [B] : o.only === 'top' ? [V(c.x, c.y + far, c.z + 0.01)] : o.only ? [A] : [A, B];
        if (o.eye) c.set(o.eye[3]!, o.eye[4]!, o.eye[5]!); for (const [q, eye] of eyes.entries()) { const y = ((row + q) * (ch + 12) + 12) * K; film.frame(i * cw * K, y, (cw - 1) * K, ch * K, eye, c, 36); film.floor(); for (const x of things) film.mesh(x); for (const x of g.scene.children as Object3D[]) if (!there.has(x) && x.visible) film.mesh(x); /* a ball in the air, a cup on the table */ for (const v of g.vehicles?.all ?? []) for (const x of v.object.children as Object3D[]) if (!there.has(x) && x.visible) film.mesh(x); /* luggage */ for (const p of people) { film.person(p); for (const s of ['right', 'left'] as const) { const h = p.holding(s) as Object3D | null; if (h) film.mesh(h); } if ((p as any).hat) film.mesh((p as any).hat); for (const w of (p as any).body.workers) if (w.guitar?.visible) film.mesh(w.guitar); /* hangs from his chest */ } film.text(i * cw * K + 4, y + 4, t.toFixed(2), K); } i++; next += every;
      }
      if (i < N) { l.run(1 / 60); t += 1 / 60; s.t = t; }
    }
    film.text(6, row * (ch + 12) * K + 2, `${name.toUpperCase()}  ${m.about.slice(0, Math.floor((cw * N) / 6) - name.length - 4).toUpperCase()}`, K, [1, 1, 1]); row += views; told.push({ name, seconds: len, done: s.done, code });
  }
  fs.mkdirSync(path.dirname(file), { recursive: true }); const half = film.half(); fs.writeFileSync(file, encodePng(half.rgba, half.w, half.h)); return told;
}
