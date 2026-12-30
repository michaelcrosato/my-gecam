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
    const l = lab(3, true), g = l.g, m = MOVES[name]!, code = o.code ?? codeOf(name), used = new Set(namesIn(code)), env: Record<string, unknown> = { g }; let k = 0; g.player = { position: V(0, 0, 6) }; propsOn(g);
    for (const [n, c] of Object.entries(CASTING)) if (used.has(n)) { const id = o.who?.[k++] ?? c.id; env[n] = l.people.add(bodies.has(id) ? id : CASTING.joe!.id, { at: c.at, facing: c.facing, name: c.name }); } for (const c of trial) l.people.clips.set(c.name, c);
    const things = furnish(g, m, used, env); (m as { scene?: (g: any, all: Object3D[], env: Record<string, unknown>) => void }).scene?.(g, things, env); const people = Object.values(env).filter((x: any) => x?.body?.jointAt) as Person[]; const there = new Set<Object3D>([...g.scene.children, ...things]); l.run(0.6); let done: number | null = null, t = 0, i = 0; g.run(function* () { yield* sequence(code, env)(); done = t; });
    const clip = m.m ? l.people.clips.get(m.m) : null, len = o.to ?? Math.min(15, (m.stance || m.leans ? 3 : clip && !m.gait && !m.order ? ((m.to ?? clip.seconds) - (m.from ?? 0)) / (m.speed ?? 1) : m.keys ? m.keys.seconds : 4.4) + (m.duet || used.has('chair') ? 2 : 0.5)), from = o.from ?? 0, every = (len - from) / Math.max(1, N - 1); let next = from; const c = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0);
    while (i < N) {
      if (t >= next - 1e-6) {
        c.set(0, 0, 0); for (const p of people) c.add(p.body.jointAt(0, a)); c.multiplyScalar(1 / Math.max(1, people.length)); c.y = Math.max(0.72, Math.min(1.15, c.y * 0.35 + 0.62)); const wide = people.length > 1 ? Math.max(...people.map((p) => Math.hypot(p.position.x - c.x, p.position.z - c.z))) : 0, far = o.dist ?? Math.max(3.05, 2.6 + wide * 1.35), f = ((180 + (o.turn ?? 0)) * Math.PI) / 180, two = people.length === 2 && !o.turn ? b.subVectors(people[1]!.position, people[0]!.position).setY(0).normalize().clone() : null;
        const A = two ? V(c.x + two.z * far, c.y + 0.4, c.z - two.x * far) : V(c.x + Math.sin(f) * far + 0.55, c.y + 0.45, c.z - Math.cos(f) * far), B = two ? V(c.x - two.z * far * 0.8 + two.x * far * 0.6, c.y + 0.5, c.z + two.x * far * 0.8 + two.z * far * 0.6) : V(c.x + Math.cos(f) * far, c.y + 0.35, c.z + Math.sin(f) * far + 0.4), eyes: Vector3[] = o.eye ? [V(o.eye[0]!, o.eye[1]!, o.eye[2]!)] : o.only === 'side' ? [B] : o.only === 'top' ? [V(c.x, c.y + far, c.z + 0.01)] : o.only ? [A] : [A, B];
        if (o.eye) c.set(o.eye[3]!, o.eye[4]!, o.eye[5]!); for (const [q, eye] of eyes.entries()) { const y = ((row + q) * (ch + 12) + 12) * K; film.frame(i * cw * K, y, (cw - 1) * K, ch * K, eye, c, 36); film.floor(); for (const x of things) film.mesh(x); for (const x of g.scene.children as Object3D[]) if (!there.has(x) && x.visible) film.mesh(x); /* a ball in the air, a cup on the table */ for (const p of people) { film.person(p); for (const s of ['right', 'left'] as const) { const h = p.holding(s) as Object3D | null; if (h) film.mesh(h); } if ((p as any).hat) film.mesh((p as any).hat); } film.text(i * cw * K + 4, y + 4, t.toFixed(2), K); } i++; next += every;
      }
      if (i < N) { l.run(1 / 60); t += 1 / 60; }
    }
    film.text(6, row * (ch + 12) * K + 2, `${name.toUpperCase()}  ${m.about.slice(0, Math.floor((cw * N) / 6) - name.length - 4).toUpperCase()}`, K, [1, 1, 1]); row += views; told.push({ name, seconds: len, done, code });
  }
  fs.mkdirSync(path.dirname(file), { recursive: true }); const half = film.half(); fs.writeFileSync(file, encodePng(half.rgba, half.w, half.h)); return told;
}
