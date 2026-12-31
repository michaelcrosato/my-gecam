// Called away in the middle of something: whoever does it with somebody else, carries it or climbs over it stands there as before a few seconds later, and does not go on bending down to a load that is long gone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Object3D, Vector3 } from 'three/webgpu';
import type { Person } from '../engine/src/people/index.ts';
import { MOVES } from '../engine/src/people/moves/index.ts';
import { J } from '../engine/src/people/rig.ts';
import { bodies, lab } from '../tools/moves/bench.ts';
import { check, ready } from '../tools/moves/check.ts';
import { CASTING, codeOf, furnish, namesIn, sequence } from '../tools/moves/stage.ts';
import { propsOn } from '../tools/moves/things.ts';

const v = new Vector3(), pose = (p: Person): { head: number; leans: number } => { p.body.jointAt(J.head!, v); const y = v.y, x = v.x, z = v.z; p.body.jointAt(J.hips!, v); return { head: y - p.position.y, leans: Math.hypot(x - v.x, z - v.z) }; };
test('whoever is called away in the middle of something for two, or with a load, stands there as before', { timeout: 600_000 }, async () => {
  const names = Object.entries(MOVES).filter(([, m]) => m.duet || m.crate || m.ball).map(([n]) => n), bent: string[] = []; assert.ok(names.length > 120, `${names.length}`); await ready(names);
  for (const name of names) {
    const m = MOVES[name]!, code = codeOf(name), l = lab(3, true), g = l.g, used = new Set(namesIn(code)), env: Record<string, unknown> = { g }, half = Math.min(9, (check(name).done ?? 6) * 0.5); let off = false; propsOn(g);
    for (const [n, c] of Object.entries(CASTING)) if (used.has(n)) env[n] = l.people.add(bodies.has(c.id) ? c.id : CASTING.joe!.id, { at: c.at, facing: c.facing, name: c.name }); const things = furnish(g, m, used, env); (m as { scene?: (g: unknown, all: Object3D[], env: Record<string, unknown>) => void }).scene?.(g, things, env);
    const people = Object.values(env).filter((x: any) => x?.body?.jointAt) as Person[]; l.run(0.8); const was = people.map(pose); g.run(function* (): Generator<any, void, any> { const it = sequence(code, env)(); for (let q: any; !off; ) { const s = it.next(q); if (s.done) return; q = yield s.value; } });
    l.run(half); off = true; for (const p of people) { p.stop(); p.hold(null, 'right'); p.hold(null, 'left'); } l.run(5.5);
    people.forEach((p, i) => { if (!p.alive || p.wounded || p.busy === 'down' || (p as any).seated) return; let a = pose(p); for (let n = 0; n < 6 && (Math.abs(a.head - was[i]!.head) > 0.07 || a.leans > 0.16); n++) { l.run(0.7); a = pose(p); } if (Math.abs(a.head - was[i]!.head) > 0.07 || a.leans > 0.16) bent.push(`${name}, after ${half.toFixed(1)} s: ${p.name}'s head at ${a.head.toFixed(2)} m instead of ${was[i]!.head.toFixed(2)}`); });
  }
  assert.deepEqual(bent, []);
});
