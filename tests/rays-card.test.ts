import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { triangles } from '../engine/src/light/bvh/shapes.ts';
import { RayWorld } from '../engine/src/light/rays.ts';
import { MOVING, REC, STACK, THINGS } from '../engine/src/light/trace.ts';

(globalThis as any).GPUBufferUsage ??= { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 };
interface Room { label: string; size: number; mem: Uint8Array; destroy(): void }
/** A graphics card that keeps what it is given, so that one can look what lies there. */
const card = (): any => ({
  buffer: (label: string, size: number): Room => ({ label, size, mem: new Uint8Array(size), destroy() {} }),
  device: {
    limits: { maxStorageBufferBindingSize: 1 << 30 }, createCommandEncoder: () => ({ copyBufferToBuffer: (a: Room, from: number, b: Room, to: number, n: number) => b.mem.set(a.mem.subarray(from, from + n), to), finish() {} }),
    queue: { submit() {}, writeBuffer: (b: Room, at: number, d: any, from = 0, n = d.length - from) => { const k = d.BYTES_PER_ELEMENT, bytes = new Uint8Array(d.buffer, d.byteOffset + from * k, n * k); assert.ok(at + bytes.length <= b.size, `${b.label}: written past its end`); b.mem.set(bytes, at); } },
  },
});
type Ray = readonly [ox: number, oy: number, oz: number, dx: number, dy: number, dz: number];
/** What the shader does (light/trace.ts, traceClosest), step for step, with what lies on the card: how far, and which record; or null. */
function trace(w: RayWorld, r: Ray): { t: number; inst: number; steps: number } | null {
  const mem = (b: any) => (b as Room).mem, N = new Uint32Array(mem(w.nodes).buffer), NF = new Float32Array(N.buffer), T = new Float32Array(mem(w.tris).buffer), TU = new Uint32Array(T.buffer), I = new Float32Array(mem(w.inst).buffer), IU = new Uint32Array(I.buffer), ENTRIES = (THINGS + MOVING) * REC * 4;
  const stack: number[] = []; let sub = -1, inst = 0, best = Infinity, hit = -1, link = 0, steps = 0, [ox, oy, oz, dx, dy, dz] = r; const inv = (v: number) => 1 / (Math.abs(v) < 1e-18 ? 1e-18 : v); let ix = inv(dx), iy = inv(dy), iz = inv(dz);
  for (;;) {
    assert.ok(++steps < 1e5, 'the tree goes round in circles'); assert.ok(stack.length <= STACK, 'deeper than the shader can go');
    if (link < 0x80000000) {
      const q = link * 16, side = (a: number, b: number): number => { const x0 = (NF[q + a] - ox) * ix, x1 = (NF[q + a + 1] - ox) * ix, y0 = (NF[q + a + 2] - oy) * iy, y1 = (NF[q + a + 3] - oy) * iy, z0 = (NF[q + b] - oz) * iz, z1 = (NF[q + b + 1] - oz) * iz, n = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), f = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best); return n <= f * 1.0000004 ? n : Infinity; };
      const a = side(0, 8), b = side(4, 10), la = N[q + 12], lb = N[q + 13]; if (a < Infinity && b < Infinity) { link = b < a ? lb : la; stack.push(b < a ? la : lb); continue; } if (a < Infinity) { link = la; continue; } if (b < Infinity) { link = lb; continue; }
    } else if ((link & 15) === 15) {
      if (link !== 0xffffffff) {
        const e = ENTRIES + ((link & 0x7fffffff) >>> 4) * 2, k = (inst = IU[e]!) * REC * 4, P = (o: number) => I[k + o]! * r[0] + I[k + o + 1]! * r[1] + I[k + o + 2]! * r[2] + I[k + o + 3]!, D = (o: number) => I[k + o]! * r[3] + I[k + o + 1]! * r[4] + I[k + o + 2]! * r[5];
        sub = stack.length; ox = P(0); oy = P(4); oz = P(8); dx = D(0); dy = D(4); dz = D(8); ix = inv(dx); iy = inv(dy); iz = inv(dz); link = IU[e + 1]!; continue;
      }
    } else {
      const own = sub < 0, first = (link & 0x7fffffff) >>> 4; for (let i = first; i < first + (link & 15); i++) {
        const o = i * 12, bx = T[o + 4]!, by = T[o + 5]!, bz = T[o + 6]!, cx = T[o + 8]!, cy = T[o + 9]!, cz = T[o + 10]!, who = own ? TU[o + 7]! : inst, px = dy * cz - dz * cy, py = dz * cx - dx * cz, pz = dx * cy - dy * cx, det = bx * px + by * py + bz * pz; if (!det) continue;
        const tx = ox - T[o]!, ty = oy - T[o + 1]!, tz = oz - T[o + 2]!, u = (tx * px + ty * py + tz * pz) / det, qx = ty * bz - tz * by, qy = tz * bx - tx * bz, qz = tx * by - ty * bx, v = (dx * qx + dy * qy + dz * qz) / det, t = (cx * qx + cy * qy + cz * qz) / det; if (u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t < best) { best = t; hit = who; }
      }
    }
    if (stack.length === sub) { sub = -1; [ox, oy, oz, dx, dy, dz] = r; ix = inv(dx); iy = inv(dy); iz = inv(dz); } if (!stack.length) break; link = stack.pop()!;
  }
  return hit < 0 ? null : { t: best, inst: hit, steps };
}

const plain = [new THREE.MeshStandardMaterial()], KINDS = [new THREE.BoxGeometry(2, 3, 1), new THREE.SphereGeometry(1.4, 16, 12), new THREE.TorusKnotGeometry(2, 0.5, 90, 12), new THREE.PlaneGeometry(30, 30, 24, 24).rotateX(-Math.PI / 2)].map((g) => ({ g, t: triangles(g) }));
/** The world as it ought to be: every thing with its triangles, asked one by one. */
class Truth {
  things = new Map<number, { kind: number; m: THREE.Matrix4 }>();
  /** What the ray meets first; with `only`, where it meets that one. */
  first(r: Ray, only?: number): { t: number; i: number } | null {
    const ray = new THREE.Ray(new THREE.Vector3(r[0], r[1], r[2]), new THREE.Vector3(r[3], r[4], r[5])), [A, B, C, X] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]; let t = Infinity, i = -1;
    for (const [id, { kind, m }] of this.things) { if (only !== undefined && id !== only) continue; const { pos } = KINDS[kind]!.t; for (let k = 0; k < pos.length; k += 9) { A.fromArray(pos, k).applyMatrix4(m); B.fromArray(pos, k + 3).applyMatrix4(m); C.fromArray(pos, k + 6).applyMatrix4(m); if (!ray.intersectTriangle(A, B, C, false, X)) continue; const d = X.distanceTo(ray.origin); if (d < t) { t = d; i = id; } } }
    return i < 0 ? null : { t, i };
  }
}
/** Matrix as rays take it: three rows. */
const rows = (m: THREE.Matrix4): number[] => { const e = m.elements; return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]] as number[]; };

for (const seed of [1, 2, 3]) test(`rays find what stands there, whatever comes, goes and moves, and while the lasting tree is being built (world ${seed})`, () => {
  // A clock by which every look at it takes 0.7 ms: so a lasting tree takes many pictures, and things come, go and move meanwhile.
  const real = performance.now, slow = (() => { let t = 0; return () => (t += 0.7); })(); performance.now = slow; after(() => { performance.now = real; });
  const r = new Random(seed), w = new RayWorld(card()), truth = new Truth(), shapes = KINDS.map(({ g }) => w.shape(g, plain)), quick = (): number[] => (w as any).quick;
  const place = (turned: boolean): THREE.Matrix4 => { const m = new THREE.Matrix4(); if (turned) m.makeRotationFromEuler(new THREE.Euler(r.range(0, 6), r.range(0, 6), r.range(0, 6))).scale(new THREE.Vector3(r.range(0.6, 1.8), r.range(0.6, 1.8), r.range(0.6, 1.8))); return m.setPosition(r.range(-25, 25), r.range(-4, 6), r.range(-25, 25)); };
  const come = (kind = r.int(0, KINDS.length - 1), m = place(r.chance(0.6))): number => { if (!w.has(shapes[kind]!)) shapes[kind] = w.shape(KINDS[kind]!.g, plain); const i = w.add(shapes[kind]!, [1], rows(m), 0); assert.ok(!truth.things.has(i), 'a number is given out twice'); truth.things.set(i, { kind, m }); return i; };
  for (let i = 0; i < 40; i++) come(); let built = 0, between = 0, last: unknown = null, rays = 0, hits = 0;
  for (let picture = 0; picture < 220; picture++) {
    // Busy for a while, then calm long enough for a lasting tree, then busy again while that is made and after it.
    const busy = picture < 12 || (picture > 52 && picture < 80) || picture > 150, all = [...truth.things.keys()]; if (busy) {
      if (r.chance(0.5)) come(); if (r.chance(0.4) && all.length > 10) { const i = r.pick(all); w.drop(i); truth.things.delete(i); }
      for (let k = 0; k < 3; k++) { const i = r.pick([...truth.things.keys()]), x = truth.things.get(i)!; if (r.chance(0.5)) { x.m = place(r.chance(0.5)); w.move(i, rows(x.m), 0); } }
      if (r.chance(0.2)) { const i = r.pick([...truth.things.keys()]), x = truth.things.get(i)!; w.drop(i); truth.things.delete(i); come(x.kind, x.m); } // away and back in the same place, as a stretch of road that comes into sight again
    }
    w.commit(); if ((w as any).work && busy) between++; if ((w as any).lasting.nodes !== last) { last = (w as any).lasting.nodes; built++; } if (!busy && picture % 6) continue;
    for (let k = 0; k < 14; k++) {
      const o = [r.range(-35, 35), r.range(-6, 9), r.range(-35, 35)], d = new THREE.Vector3(r.range(-30, 30) - o[0]!, r.range(-4, 6) - o[1]!, r.range(-30, 30) - o[2]!).normalize(), ray: Ray = [o[0]!, o[1]!, o[2]!, d.x, d.y, d.z], a = trace(w, ray), b = truth.first(ray); rays++; if (b) hits++;
      assert.equal(!!a, !!b, `picture ${picture}: ${b ? `thing ${b.i} is not found, ${b.t} m away` : `there is nothing, and it finds ${a?.inst} after ${a?.t} m`}`);
      if (a && b) { assert.ok(Math.abs(a.t - b.t) < 2e-3, `picture ${picture}: ${a.t} m instead of ${b.t}`); const who = a.inst >= THINGS ? quick()[a.inst - THINGS] : a.inst; if (who !== b.i) { const he = truth.first(ray, who); assert.ok(he && Math.abs(he.t - b.t) < 2e-3, `picture ${picture}: thing ${who} is named, which ${he ? `is ${he.t} m away` : 'does not lie on this ray'}; it is thing ${b.i}, ${b.t} m away`); } }
    }
  }
  assert.ok(built > 2, `the lasting tree was built ${built} times`); assert.ok(between > 5, `something happened in ${between} pictures while one was being built`); assert.ok(hits > rays * 0.3, `${hits} of ${rays} rays met something`);
});

test('as long as the same things move about, their tree keeps its branches: rays find the same in it, and have hardly more to do than in a new one', () => {
  const r = new Random(5), kept = new RayWorld(card()), anew = new RayWorld(card()), truth = new Truth(), both = [kept, anew], shapes = both.map((w) => KINDS.slice(0, 3).map(({ g }) => w.shape(g, plain))), steps = [0, 0]; let built = 0, hits = 0, rays = 0;
  // Sixty of them, as fast as people run and cars drive: 10 cm to 50 cm from picture to picture, and turning.
  const all = Array.from({ length: 60 }, (_, k) => { const kind = k % 3, v = k < 45 ? 0.1 : 0.5, x = { kind, at: new THREE.Vector3(r.range(-30, 30), r.range(0, 3), r.range(-30, 30)), by: new THREE.Vector3(r.range(-v, v), 0, r.range(-v, v)), turn: r.range(0, 6), m: new THREE.Matrix4() }; x.m.makeRotationY(x.turn).setPosition(x.at); const [i, j] = both.map((w, n) => w.add(shapes[n]![kind]!, [1], rows(x.m), 0)); assert.equal(i, j); truth.things.set(i!, x); return { x, i: i! }; });
  both.forEach((w) => w.commit());
  for (let picture = 0; picture < 240; picture++) {
    for (const { x, i } of all) { for (const k of ['x', 'z'] as const) if (Math.abs(x.at[k]) > 30) x.by[k] = -Math.sign(x.at[k]) * Math.abs(x.by[k]); x.at.add(x.by); x.turn += 0.05; x.m.makeRotationY(x.turn).setPosition(x.at); for (const w of both) w.move(i, rows(x.m), 0); }
    (anew as any).bench.anew = true; both.forEach((w) => w.commit()); if ((kept as any).bench.age === 0) built++; if (picture % 5) continue;
    for (let k = 0; k < 24; k++) {
      const o = [r.range(-40, 40), r.range(0, 5), r.range(-40, 40)], d = new THREE.Vector3(r.range(-25, 25) - o[0]!, r.range(0, 3) - o[1]!, r.range(-25, 25) - o[2]!).normalize(), ray: Ray = [o[0]!, o[1]!, o[2]!, d.x, d.y, d.z], b = truth.first(ray), found = both.map((w) => trace(w, ray)); rays++; if (b) hits++;
      found.forEach((a, n) => { assert.equal(!!a, !!b, `picture ${picture}, ${n ? 'new' : 'kept'}: ${b?.t} m, and it finds ${a?.t}`); if (a && b) assert.ok(Math.abs(a.t - b.t) < 2e-3, `picture ${picture}, ${n ? 'new' : 'kept'}: ${a.t} m instead of ${b.t}`); steps[n]! += a?.steps ?? 0; });
    }
  }
  assert.ok(hits > rays * 0.3, `${hits} of ${rays} rays met something`); assert.ok(built < 40, `built ${built} times in 240 pictures`); assert.ok(steps[0]! < steps[1]! * 1.03, `${steps[0]} steps, in new trees ${steps[1]}`);
});

test('when half of a world has driven off, rays do not look for it any more where it stood', () => {
  const r = new Random(7), w = new RayWorld(card()), fresh = new RayWorld(card()), at = (x: number, y: number, z: number): number[] => rows(new THREE.Matrix4().setPosition(x, y, z)), steps = [0, 0];
  const [house, thing] = [w, fresh].map((q) => [q.shape(KINDS[1]!.g, plain), q.shape(KINDS[2]!.g, plain)] as const) as [readonly [number, number], readonly [number, number]]; for (let k = 0; k < 6; k++) { w.add(house[0], [1], at(k * 4 - 10, 0, 0), 0); fresh.add(thing[0], [1], at(k * 4 - 10, 0, 0), 0); }
  // A hundred large things that stand there in the first picture and are on their way from the second one on. In the other world they come in when all the rest has been put in order.
  const places = Array.from({ length: 100 }, () => [r.range(-60, 60), r.range(-3, 5), r.range(-60, 60)] as [number, number, number]), ids = places.map((p) => w.add(house[1], [1], at(...p), 0)); w.commit(); fresh.commit(); const late = places.map((p) => fresh.add(thing[1], [1], at(...p), 0));
  for (let picture = 0; picture < 90; picture++) { places.forEach((p, k) => { p[0] = p[0] > 60 ? -60 : p[0] + 0.4; w.move(ids[k]!, at(...p), 0); fresh.move(late[k]!, at(...p), 0); }); w.commit(); fresh.commit(); }
  assert.equal((w as any).lasting.slots.length, (fresh as any).lasting.slots.length, 'pieces in the tree of what stands still: only what is left of that');
  for (let k = 0; k < 600; k++) { const d = new THREE.Vector3(r.range(-1, 1), r.range(-0.3, 0.3), r.range(-1, 1)).normalize(), ray: Ray = [r.range(-10, 10), r.range(-1, 1), 2, d.x, d.y, d.z]; [w, fresh].forEach((q, n) => { steps[n]! += trace(q, ray)?.steps ?? 0; }); }
  assert.ok(steps[0]! < steps[1]! * 1.05, `${steps[0]} steps, and ${steps[1]} where they never stood`);
});

/** A sheet of water or cloth, and what the wind makes of it. */
const sheet = (n: number, size: number): THREE.BufferGeometry => new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
const bends = (g: THREE.BufferGeometry, t: number, high: number): void => { const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, high * (Math.sin(p.getX(i) * 0.7 + t) + Math.cos(p.getZ(i) * 0.9 - t * 1.3))); p.needsUpdate = true; g.computeVertexNormals(); };
/** Every ray is held against all triangles of all shapes as they are now. */
function holds(w: RayWorld, things: readonly { g: THREE.BufferGeometry; m: THREE.Matrix4; id: number }[], r: Random, many: number, when: string, least = 0.4): void {
  let hits = 0; const [A, B, C, X] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], all = things.map((x) => ({ ...x, pos: triangles(x.g).pos }));
  for (let k = 0; k < many; k++) {
    const o = new THREE.Vector3(r.range(-12, 12), r.range(2, 8), r.range(-12, 12)), d = new THREE.Vector3(r.range(-9, 9), r.range(-2, 0), r.range(-9, 9)).sub(o).normalize(), line = new THREE.Ray(o, d), a = trace(w, [o.x, o.y, o.z, d.x, d.y, d.z]); let t = Infinity, id = -1;
    for (const { pos, m, id: i } of all) for (let q = 0; q < pos.length; q += 9) { A.fromArray(pos, q).applyMatrix4(m); B.fromArray(pos, q + 3).applyMatrix4(m); C.fromArray(pos, q + 6).applyMatrix4(m); if (line.intersectTriangle(A, B, C, false, X) && X.distanceTo(o) < t) { t = X.distanceTo(o); id = i; } }
    assert.equal(!!a, id >= 0, `${when}: ${a ? `it meets something ${a.t} m away, and nothing is there` : `it goes through something ${t} m away`}`); if (!a) continue; hits++; assert.ok(Math.abs(a.t - t) < 2e-3, `${when}: ${a.t} m instead of ${t}`); assert.equal(a.inst < THINGS ? a.inst : (w as any).quick[a.inst - THINGS], id, `${when}: it takes it for another thing`);
  }
  assert.ok(hits >= many * least, `${when}: ${hits} of ${many} rays met something`);
}
for (const [name, turned] of [['lies where it stands', false], ['is turned, and has to be entered', true]] as const) test(`the tree of a shape whose corners move goes along with them, if it ${name}`, () => {
  const r = new Random(4), w = new RayWorld(card()), g = sheet(30, 20), m = new THREE.Matrix4(), rock = new THREE.IcosahedronGeometry(1.4, 1), rocks = w.shape(rock, plain), things: { g: THREE.BufferGeometry; m: THREE.Matrix4; id: number }[] = []; if (turned) m.makeRotationFromEuler(new THREE.Euler(0.2, 1.1, -0.15)); m.setPosition(1.5, -0.5, 0.5);
  bends(g, 0, 0.3); let shape = w.shape(g, plain), id = w.add(shape, [1], rows(m), 0); for (const [x, z] of [[-6, -5], [5, 4], [0, -8]] as const) { const at = new THREE.Matrix4().setPosition(x, 0, z); things.push({ g: rock, m: at, id: w.add(rocks, [1], rows(at), 0) }); }
  w.commit(); bends(g, 0.1, 0.3); assert.equal(w.bend(shape, g), false, 'for the first time it is a new shape'); w.drop(id); shape = w.shape(g, plain, shape); id = w.add(shape, [1], rows(m), 0); const water = { g, m, id }; things.push(water); w.commit(); const room = JSON.stringify((w as any).meshes[shape].room), many = (w as any).meshes.length;
  // It moves for a while, comes to rest and goes into the lasting tree, which looks into it, and moves again; and then somebody carries it off.
  for (let k = 1; k <= 130; k++) {
    if (k < 35 || k > 95) { bends(g, k * 0.11, 0.3 + (k > 110 ? 0.2 : 0)); assert.ok(w.bend(shape, g), `picture ${k}`); w.bent(id); } if (k > 120) { m.setPosition(1.5 + (k - 120) * 0.3, -0.5, 0.5); w.move(id, rows(m), 0); }
    w.commit(); if (k === 94) assert.ok((w as any).spot[id] < 0 && (w as any).much[id] > 8, 'at rest it stands with what stands still, in many pieces'); if (k % 9 === 0 || k === 96) holds(w, things, r, 40, `picture ${k}`);
  }
  assert.equal(JSON.stringify((w as any).meshes[shape].room), room, 'all the time in the same place on the card'); assert.equal((w as any).meshes.length, many);
});
test('what the card has of a shape that has bent is what it would have of a new one, and it is made anew when that is better', () => {
  const g = sheet(9, 9), w = new RayWorld(card()), one = rows(new THREE.Matrix4()); let shape = w.shape(g, plain, w.shape(g, plain)), id = w.add(shape, [1], one, 0); w.commit(); bends(g, 2, 0.7); assert.ok(w.bend(shape, g)); w.bent(id); w.commit();
  const list = (q: RayWorld, s: number): string[] => { const { first, tris } = (q as any).meshes[s].room, T = new Float32Array((q.tris as any).mem.buffer), A = new Uint32Array((q.attrs as any).mem.buffer); return Array.from({ length: tris }, (_, i) => [...T.slice((first + i) * 12, (first + i) * 12 + 11)].map((x) => Math.round(x * 1e4)).join() + '|' + A.slice((first + i) * 6, (first + i) * 6 + 6).join()).sort(); };
  const anew = new RayWorld(card()), other = anew.shape(g, plain); anew.add(other, [1], one, 0); assert.deepEqual(list(w, shape), list(anew, other), 'triangles, normals and places on the pictures'); assert.deepEqual([...(w as any).meshes[shape].bounds].map((x) => +x.toFixed(4)), [...(anew as any).meshes[other].bounds].map((x) => +x.toFixed(4)), 'and how far it reaches');
  // Flat triangles without normals of their own; then a sheet that is rolled up: its boxes lie across each other, and a new tree is worth it. But not again and again.
  g.deleteAttribute('normal'); const p = g.attributes.position as THREE.BufferAttribute, flat = p.clone(); let made = 0; for (let k = 0; k < 40; k++) {
    for (let i = 0; i < p.count; i++) { const a = flat.getX(i) * (k % 10) * 0.3, y = 1 + i % 3; p.setXYZ(i, Math.cos(a) * y + (k % 10 ? 0 : flat.getX(i)), Math.sin(a) * y, flat.getZ(i)); } p.needsUpdate = true;
    if (w.bend(shape, g)) w.bent(id); else { made++; w.drop(id); shape = w.shape(g, plain, shape); id = w.add(shape, [1], one, 0); } w.commit(); holds(w, [{ g, m: new THREE.Matrix4(), id }], new Random(k), 12, `rolled ${k}`, 0);
  } assert.ok(made > 0 && made < 6, `made anew ${made} times`);
});

test('a shape that nothing has any more stays on the card until its room is wanted', () => {
  const w = new RayWorld(card()), m = rows(new THREE.Matrix4().setPosition(3, 0, 0)), box = w.shape(KINDS[0]!.g, plain), i = w.add(box, [1], m, 0); w.commit(); w.drop(i); for (let k = 0; k < 200; k++) w.commit();
  assert.ok(w.has(box), 'it is still there'); assert.equal(trace(w, [3, 0, 9, 0, 0, -1]), null, 'though rays do not see it'); const again = w.add(box, [1], m, 0); w.commit(); assert.equal(again, i, 'back in its place it has its number again, which its triangles bear'); assert.equal(trace(w, [3, 0, 9, 0, 0, -1])?.t, 8.5);
  w.drop(again); const else_ = w.add(box, [1], rows(new THREE.Matrix4().setPosition(-6, 0, 0)), 0); w.commit(); assert.equal(trace(w, [3, 0, 9, 0, 0, -1]), null); assert.equal(trace(w, [-6, 0, 9, 0, 0, -1])?.t, 8.5, 'and somewhere else it is entered like any other'); w.drop(else_);
  // When the buffers are full the smallest one that is large enough makes room, and they do not grow.
  for (let k = 0; k < 40; k++) w.commit(); const size = (w.tris as any).size, big = new THREE.PlaneGeometry(1, 1, 60, 60), many = Math.ceil(size / 48 / 7200) * 3; for (let k = 0; k < many; k++) { const s = w.shape(big.clone(), plain); w.drop(w.add(s, [1], m, 0)); for (let q = 0; q < 40; q++) w.commit(); } assert.equal((w.tris as any).size, size, 'the buffer has not grown');
});

test('whatever is another shape in every picture leaves nothing of the last ones behind, and its room is used again', () => {
  for (const [name, n] of [['a trail that grows', (k: number) => k + 1], ['more and less of it in turn', (k: number) => 1 + (k & 1)], ['nothing of it is drawn', () => 0]] as const) {
    const w = new RayWorld(card()) as any, g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 4500 }, (_, i) => Math.sin(i * 12.9898) * 5), 3)), one = rows(new THREE.Matrix4()), two = rows(new THREE.Matrix4().makeRotationY(0.4)); let s = -1, all: number[] = [];
    for (let k = 0; k < 500; k++) { g.setDrawRange(0, n(k) * 3); g.attributes.position!.needsUpdate = true; for (const i of all.splice(1)) w.drop(i); const was = s; s = w.shape(g, plain, was); const last = all; all = [w.add(s, [1], one, 0), w.add(s, [1], two, 0)]; for (const i of last) w.drop(i); w.commit(); } // the second thing lets go of the old shape only when the first has the new one
    const kept = w.meshes.filter((x: any) => x.room || x.flex).length; assert.ok(kept <= 1, `${name}: ${kept} shapes are kept`); assert.ok(w.triAt <= 2000, `${name}: room for ${w.triAt} triangles was taken, and there are never more than 500`);
  }
  // Free rooms side by side are one: what none of them has room for fits in there, and nothing of it gets lost.
  const w = new RayWorld(card()) as any, strip = (n: number) => w.shape(new THREE.PlaneGeometry(1, 1, n, 1), plain), [a, b, c] = [strip(50), strip(50), strip(50)], end = w.triAt; w.retire(a); w.retire(c); w.retire(b); assert.equal(w.holes.length, 1); const [d, e] = [strip(90), strip(55)]; assert.deepEqual([w.triAt, w.holes.length, w.meshes[d].room.first, w.meshes[e].room.first], [end, 1, 0, 180]);
});
test('what has moved and stands still again does not count as moving: only too much at the same time is too much', () => {
  const w = new RayWorld(card()), box = w.shape(KINDS[0]!.g, plain), at = (i: number, y: number): number[] => rows(new THREE.Matrix4().setPosition((i % 70) * 3, y, Math.floor(i / 70) * 3)), many = MOVING + 200, all = Array.from({ length: many }, (_, i) => w.add(box, [1], at(i, 0), 0)), count = (): number[] => [w.stats.still, w.stats.moving, (w as any).rest]; w.commit();
  for (let k = 0; k < 6; k++) { for (let i = k * 700; i < k * 700 + 700; i++) w.move(all[i]!, at(i, 1), 0); w.commit(); assert.deepEqual(count(), [many - 700, 700, k * 700]); for (let q = 0; q < 300 && w.stats.moving; q++) w.commit(); assert.deepEqual(count(), [many, 0, k * 700 + 700], 'at rest'); }
  all.forEach((i, k) => w.move(i, at(k, 2), 0)); assert.throws(() => w.commit(), /0 still and 4200 moving/); for (const i of all) w.drop(i); assert.deepEqual(count(), [0, 0, 0]);
});

/** The ray world with the scene that feeds it, on a card that only keeps count. */
const synced = async (): Promise<{ w: RayWorld; put: (o: THREE.Object3D) => void; see: (x: number, y?: number) => boolean }> => {
  const { Card, engineOn } = await import('./card-lab.ts'), e = engineOn(new Card()), w = e.rays; let on: THREE.Object3D | null = null;
  return { w, put: (o) => { if (on && on !== o) e.scene.remove(on); e.scene.add((on = o)); e.scene.updateMatrixWorld(); e.sync.update(e.scene); w.commit(); }, see: (x, y = 0.2) => w.clear({ x, y, z: 1 }, { x, y, z: -1 }) };
};
test('a shape of which nothing is drawn is no riddle for its tree', async () => {
  const { w } = await synced(), none = new THREE.PlaneGeometry(), flat = new THREE.PlaneGeometry(), empty = new THREE.BufferGeometry(); none.setDrawRange(0, 0); flat.setIndex([0, 0, 0, 1, 1, 1]); empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  for (const g of [none, flat, empty]) { const i = w.add(w.shape(g, [new THREE.MeshStandardMaterial()]), [1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], 0); w.commit(); w.drop(i); w.commit(); }
});
test('something that goes while the lasting tree is being built, and whose number another takes, does not upset it', async () => {
  const { w } = await synced(), m = [new THREE.MeshStandardMaterial()], plane = w.shape(new THREE.PlaneGeometry(), m), box = w.shape(new THREE.BoxGeometry(), m), at = [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], clock = performance.now; w.commit();
  for (const [a, b] of [[plane, box], [box, plane]]) {
    const all = Array.from({ length: 16 }, () => w.add(a!, [1], at, 0)); for (let i = 2; i < 45; i++) w.commit(); let t = 0; performance.now = () => t++; // now every part of the work takes a picture of its own
    try { for (let k = 0; k < 14; k++) { w.commit(); w.drop(all[0]!); all[0] = w.add(k & 1 ? a! : b!, [1], at, 0); assert.equal(w.clear({ x: 0.1, y: 0.1, z: 3 }, { x: 0.1, y: 0.1, z: -3 }), false); } } finally { performance.now = clock; } for (const i of all) w.drop(i); w.commit();
  }
});
test('a mesh that is a new shape in every picture may go on for as long as it likes', async () => {
  const { w, put, see } = await synced(), g = new THREE.PlaneGeometry(), o = new THREE.Mesh(g); for (let i = 1; i <= THINGS + 2000; i++) { g.attributes.position!.setZ(0, (i % 2) / 10); g.attributes.position!.needsUpdate = g.index!.needsUpdate = true; put(o); } // with other triangles, too: whose corners alone move stays the same shape
  assert.equal(w.stats.still, 1); assert.equal(see(0.1), false);
  const many = await synced(), all = Array.from({ length: 600 }, () => new THREE.Mesh(new THREE.PlaneGeometry())), flock = new THREE.Group().add(...all); for (let i = 1; i <= 80; i++) { for (const m of all) { m.geometry.attributes.position!.setZ(0, (i % 2) / 10); m.geometry.attributes.position!.needsUpdate = m.geometry.index!.needsUpdate = true; } many.put(flock); } assert.equal(many.w.stats.still, 600, 'and six hundred of them');
});
test('light notices when a part of a shape gets another of its materials, though there are as many parts as before', async () => {
  const { put, see } = await synced(), g = new THREE.PlaneGeometry(), m = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()], o = new THREE.Mesh(g, m); m[1]!.userData.surface = { noShadow: true }; for (const [slot, open] of [[0, false], [1, true], [0, false]] as const) { g.clearGroups(); g.addGroup(0, 6, slot); put(o); assert.equal(see(0.1), open, `${slot}`); }
});
test('whoever moves the corners of a shape in every picture has one shape on the card, also where several things have it; everything else about it is news as before', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), e = engineOn(new Card()), w = e.rays as any, g = sheet(12, 6), a = new THREE.Mesh(g), b = new THREE.Mesh(g), c = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 3), draw = (): void => { e.scene.updateMatrixWorld(); e.sync.update(e.scene); w.commit(); }; b.position.x = 20; b.rotation.y = 0.4; c.position.x = 40;
  for (let k = 0; k < 3; k++) { c.setMatrixAt(k, new THREE.Matrix4().setPosition(0, 0, k * 8)); c.setColorAt(k, new THREE.Color(1, 1, 1)); } e.scene.add(a, b, c); draw(); bends(g, 0, 0.2); draw(); const many = w.meshes.length, at = (): number => w.meshes.length - many;
  for (let k = 1; k < 30; k++) { bends(g, k * 0.1, 0.2 + k * 0.01); draw(); } assert.equal(at(), 0, 'thirty pictures later there is no other shape'); assert.equal(w.stats.moving, 5); const top = Math.max(...Array.from({ length: g.attributes.position!.count }, (_, i) => g.attributes.position!.getY(i))); assert.ok(Math.abs(w.meshes.at(-1).bounds[4] - top) < 1e-4, 'and it is where its corners are');
  const tint = (): number[] => (w.quick as number[]).map((i) => w.rows[i * 6 + 5]).filter((x) => x); bends(g, 9, 0.2); c.setColorAt(0, new THREE.Color(1, 0, 0)); c.instanceColor!.needsUpdate = true; draw(); assert.ok(tint().includes(0xff0000ff), 'another colour comes along with other corners'); assert.equal(at(), 0);
  const was = w.meshes.length; g.setDrawRange(0, 60); draw(); assert.equal(w.meshes.at(-1).room.tris, 20, 'fewer triangles are another shape'); assert.ok(w.meshes.length > was); g.setDrawRange(0, Infinity); draw(); assert.equal(w.meshes.at(-1).room.tris, 288);
  // three.js has measured once how far it reaches, and leaves it out of every picture in which that place is not seen.
  g.computeBoundingSphere(); const p = g.attributes.position as THREE.BufferAttribute; for (let k = 0; k < 3; k++) { for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 30); p.needsUpdate = true; draw(); } for (let i = 0; i < p.count; i++) assert.ok(new THREE.Vector3().fromBufferAttribute(p, i).distanceTo(g.boundingSphere!.center) <= g.boundingSphere!.radius + 1e-3, `corner ${i} is outside of the ball round it`);
});
test('who wears a waving shape may change colour, number or material while it waves: it stays one shape, whoever comes first in the scene, and no tree is made anew', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), { trees } = await import('../engine/src/light/bvh/core.ts'), plainly = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial(), changes: Record<string, (c: THREE.InstancedMesh) => void> = { colour: (c) => { c.setColorAt(0, new THREE.Color(1, 0, 0)); c.instanceColor!.needsUpdate = true; }, number: (c) => { c.count = 1; }, material: (c) => { c.material = plainly(); } };
  for (const [what, change] of Object.entries(changes)) for (const turn of [0, 1]) {
    const e = engineOn(new Card()), w = e.rays as any, g = sheet(6, 4), m = plainly(), net = new THREE.MeshStandardMaterial({ alphaTest: 0.5 }), one = new THREE.Mesh(g, m), other = new THREE.Mesh(g, net), many = new THREE.InstancedMesh(g, m, 2), all = [many, one, other], live = (): number => w.meshes.filter((x: any) => x.room).length; for (let i = 0; i < 2; i++) { many.setMatrixAt(i, new THREE.Matrix4().setPosition(9 * i + 9, 0, 0)); many.setColorAt(i, new THREE.Color(1, 1, 1)); } if (turn) all.reverse(); e.scene.add(...all);
    let t = 0, made = 0; const own = trees.rays, next = (n = 1): void => { for (; n--; t++) { bends(g, t * 0.3, 0.2); e.scene.updateMatrixWorld(); e.sync.update(e.scene); w.commit(); } }; next(4); assert.equal(live(), 2, 'one for cloth, one for net'); (trees as { rays: unknown }).rays = (...a: unknown[]) => { made++; return (own as (...a: unknown[]) => unknown)(...a); };
    try { change(many); next(); change(many); next(4); } finally { (trees as { rays: unknown }).rays = own; } assert.equal(made, 0, `${what}: ${made} trees`); assert.equal(live(), 2, what); const high = Math.max(...Array.from({ length: g.attributes.position!.count }, (_, i) => g.attributes.position!.getY(i))); for (const x of w.meshes) if (x.room) assert.ok(Math.abs(x.bounds[4] - high) < 1e-4, `${what}: one of them stays behind`);
  }
});
test('many at once of a shape whose corners wander stay in the picture as one of it does', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), e = engineOn(new Card()), g = new THREE.PlaneGeometry(2, 2, 8, 8), many = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 2), one = new THREE.Mesh(g, new THREE.MeshStandardMaterial()), p = g.attributes.position as THREE.BufferAttribute, lens = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 500), sees = new THREE.Frustum(); many.setMatrixAt(1, new THREE.Matrix4().setPosition(4, 0, 0)); e.scene.add(many, one);
  for (let k = 0; k <= 60; k++) { if (k) { for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 0.5); p.needsUpdate = true; } e.scene.updateMatrixWorld(); e.sync.update(e.scene); (e.rays as any).commit(); lens.position.set(k * 0.5 + 2, 0, 12); lens.updateMatrixWorld(); sees.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(lens.projectionMatrix, lens.matrixWorld.clone().invert())); assert.deepEqual([many, one].map((o) => sees.intersectsObject(o)), [true, true], `${k * 0.5} m on, and the lens goes along`); }
});
test('so does what rays know nothing of, or cannot bend, and whatever else has corners', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), M = (o = {}) => new THREE.MeshStandardMaterial(o), sheet_ = () => new THREE.PlaneGeometry(2, 2, 2, 2), woven = (): THREE.BufferGeometry => { const s = sheet_(), g = new THREE.BufferGeometry().setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(s.attributes.position!.array), 3), 3, 0)).setIndex(s.index); g.computeVertexNormals(); return g; };
  const deaf = <T extends THREE.Object3D>(o: T): T => { o.userData.rays = false; return o; }, one = sheet_(), two = woven(), kinds: Record<string, (THREE.Mesh | THREE.Points)[]> = { 'rays false': [deaf(new THREE.Mesh(one, M())), deaf(new THREE.InstancedMesh(one, M(), 2)), deaf(new THREE.InstancedMesh(one, M(), 3))], glass: [new THREE.Mesh(sheet_(), M({ transparent: true, opacity: 0.4 }))], woven: [new THREE.Mesh(two, M()), new THREE.InstancedMesh(two, M(), 2)], points: [new THREE.Points(sheet_(), new THREE.PointsMaterial())] };
  for (const early of [deaf(new THREE.Mesh(sheet_(), M())), new THREE.Mesh(sheet_(), M()), new THREE.Mesh(woven(), M())]) { const corner = early.geometry.attributes.position as any; early.geometry.computeBoundingSphere(); for (let i = 0; i < corner.count; i++) corner.setX(i, corner.getX(i) + 30); (corner.data ?? corner).needsUpdate = true; const first = engineOn(new Card()); first.scene.add(early); first.scene.updateMatrixWorld(); for (let i = 0; i < 8; i++) first.sync.update(first.scene); assert.ok(early.geometry.boundingSphere!.radius > 29, `also if they have moved before the first picture${early.userData.rays === false ? '' : ', of what rays know as well'}`); }
  for (const [name, all] of Object.entries(kinds)) {
    const e = engineOn(new Card()), lens = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 500), sees = new THREE.Frustum(), P = all[0]!.geometry.attributes.position as any; e.scene.add(...all); let out = 0;
    for (let k = 0; k <= 30; k++) { if (k) { for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) + 1); (P.data ?? P).needsUpdate = true; } e.scene.updateMatrixWorld(); e.sync.update(e.scene); (e.rays as any).commit(); lens.position.set(k, 0, 12); lens.updateMatrixWorld(); sees.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(lens.projectionMatrix, lens.matrixWorld.clone().invert())); if (k > 8) for (const o of all) if (!sees.intersectsObject(o)) out++; } // that it has begun to move is noticed within eight pictures, and from then on each time
    assert.equal(out, 0, `${name}: missing ${out} times in 31 pictures`);
  }
});
/** A lens that looks straight ahead from there: does three.js draw this? */
const drawn = (x: number, o: THREE.Object3D): boolean => { const lens = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 500), sees = new THREE.Frustum(); lens.position.set(x, 0, 12); lens.updateMatrixWorld(); sees.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(lens.projectionMatrix, lens.matrixWorld.clone().invert())); return sees.intersectsObject(o); };
test('many of a kind are in the picture and throw their shadows where they have gone, by themselves, with what they hang on, or both at once and back again', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), M = (o = {}) => new THREE.MeshStandardMaterial(o), to = (o: THREE.InstancedMesh, x: number): void => { o.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, 0, 0)); o.instanceMatrix.needsUpdate = true; };
  { const { put, see } = await synced(), o = new THREE.InstancedMesh(new THREE.PlaneGeometry(), M(), 1); to(o, 0); put(o); assert.deepEqual([see(0.1), see(1.1)], [false, true]); o.position.x = 10; to(o, 1); put(o); assert.deepEqual([see(1.1), see(11.1)], [true, false]); o.position.x = 0; put(o); assert.deepEqual([see(1.1), see(11.1)], [false, true], 'its shadow stays where it was for one picture'); }
  for (const [name, mat, rays] of [['solid', M(), undefined], ['glass', M({ transparent: true, opacity: 0.4 }), undefined], ['nothing for rays', M(), false]] as const) {
    const e = engineOn(new Card()), o = new THREE.InstancedMesh(new THREE.PlaneGeometry(), mat, 2); o.userData.rays = rays; o.count = 1; to(o, 100); e.scene.add(o); const next = (n: number): void => { for (; n--; ) { e.scene.updateMatrixWorld(); e.sync.update(e.scene, true); (e.rays as any).commit(); } }; next(9); assert.deepEqual([drawn(100, o), drawn(0, o)], [true, false], name);
    to(o, 0); next(8); assert.equal(drawn(0, o), true, `${name}: it has come, and is not drawn`); for (let x = 1; x < 30; x++) { to(o, x * 9); next(1); assert.equal(drawn(x * 9, o), true, `${name}: as it goes on`); } o.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-50, 0, 0)); o.instanceMatrix.needsUpdate = true; o.count = 2; next(8); assert.equal(drawn(-50, o), true, `${name}: a second one has come`);
  }
});
test('a thing that gets other corners for the first time is drawn where those are', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), mats = { glass: new THREE.MeshStandardMaterial({ transparent: true }), plain: new THREE.MeshStandardMaterial() }, far = (): THREE.BufferAttribute => new THREE.BufferAttribute(new THREE.PlaneGeometry().translate(40, 0, 0).attributes.position!.array as Float32Array, 3);
  for (const [name, o] of [['glass', new THREE.Mesh(new THREE.PlaneGeometry(), mats.glass)], ['nothing for rays', Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(), mats.plain), { userData: { rays: false } })], ['a line', new THREE.Line(new THREE.PlaneGeometry(), new THREE.LineBasicMaterial())]] as const) { const e = engineOn(new Card()), next = (n: number): void => { for (; n--; ) { e.scene.updateMatrixWorld(); e.sync.update(e.scene, true); } }; e.scene.add(o); next(9); assert.equal(drawn(0, o), true); o.geometry.setAttribute('position', far()); next(8); assert.equal(drawn(40, o), true, name); }
});
test('so is what has been drawn once and then moved or given other corners in the very next picture, before its turn to be asked has come: whatever comes into a world that runs, a copy of something, and a large thing whose tree is still being made', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), { settled } = await import('../engine/src/light/bvh/shapes.ts'), M = (o = {}) => new THREE.MeshStandardMaterial(o), far = (g: THREE.BufferGeometry = new THREE.PlaneGeometry()): THREE.BufferAttribute => new THREE.BufferAttribute(g.clone().translate(40, 0, 0).attributes.position!.array as Float32Array, 3), to = (o: THREE.InstancedMesh, x: number): THREE.InstancedMesh => { o.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, 0, 0)); o.instanceMatrix.needsUpdate = true; return o; }, large = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1, 6, 6, 6);
  const many = (mat: THREE.Material, rays?: boolean, g: THREE.BufferGeometry = new THREE.PlaneGeometry()): THREE.InstancedMesh => { const o = to(new THREE.InstancedMesh(g, mat, 1), 0); o.userData.rays = rays; return o; }, one = (mat: THREE.Material, rays?: boolean, g: THREE.BufferGeometry = new THREE.PlaneGeometry()): THREE.Mesh => { const o = new THREE.Mesh(g, mat); o.userData.rays = rays; return o; }, line = (): THREE.Line => new THREE.Line(new THREE.PlaneGeometry(), new THREE.LineBasicMaterial());
  const kinds: Record<string, () => THREE.Mesh | THREE.Line> = { 'many of glass': () => many(M({ transparent: true })), 'many, nothing for rays': () => many(M(), false), 'large and many': () => many(M(), undefined, large()), glass: () => one(M({ transparent: true })), 'nothing for rays': () => one(M(), false), large: () => one(M(), undefined, large()), 'a line': line };
  for (const how of ['there from the beginning', 'come later', 'copies that come later']) for (const [name, make] of Object.entries(kinds)) {
    const e = engineOn(new Card()), next = (n: number, patient = true): void => { for (; n--; ) { e.scene.updateMatrixWorld(); e.sync.update(e.scene, patient); (e.rays as any).commit(); } }, first = how.startsWith('there'), own = Array.from({ length: 8 }, () => { const o = make(); if (!how.startsWith('copies')) return o; drawn(0, o); const c = o.clone() as THREE.Mesh; c.geometry = o.geometry.clone(); return c; }), moves = (x: number): void => { for (const o of own) if ((o as any).isInstancedMesh) to(o as any, x); else o.geometry.setAttribute('position', far(make().geometry)); }, out = (x: number): number => own.filter((o) => !drawn(x, o)).length; // each of the eight has its turn in another picture
    if (!first) next(1, false); e.scene.add(...own); next(1, !first); assert.equal(out(0), 0, `${name}, ${how}: not drawn at first`); moves(40); await settled(); next(name === 'large' ? 13 : 8) /* so long a tree is waited for */; assert.equal(out(40), 0, `${name}, ${how}: so many of eight are left out`); if ((own[0] as any).isInstancedMesh) { moves(0); next(8); assert.equal(out(0), 0, `${name}, ${how}: and when they have come back`); }
  }
});
test('what has been taken away is let go while others of its shape go on waving, and another material counts though it has the row of the one that was disposed of', async () => {
  const { Card, engineOn } = await import('./card-lab.ts'), e = engineOn(new Card()), g = new THREE.PlaneGeometry(), m = new THREE.MeshStandardMaterial({ transparent: true }), one = (): THREE.Mesh => new THREE.Mesh(g, m), all = Array.from({ length: 50 }, one), stays = one(); e.scene.add(stays, ...all); const wave = (n: number): void => { for (; n--; ) { g.attributes.position!.needsUpdate = true; e.sync.update(e.scene, true); } }; wave(10); e.scene.remove(...all); wave(70); const known = [...(e.sync as any).wanders.keys()]; assert.ok(known.length === 1 && known[0] === stays, `${known.length} are looked at in every picture, and one is there`);
  const { put, see } = await synced(), shape = new THREE.PlaneGeometry(), mats = [new THREE.MeshStandardMaterial()], sheet_ = new THREE.Mesh(shape, mats); shape.addGroup(0, 6, 0); for (let i = 0; i < 9; i++) put(sheet_); assert.equal(see(0.1), false); mats[0]!.dispose(); mats[0] = new THREE.MeshStandardMaterial(); mats[0].userData.surface = { noShadow: true }; for (let i = 0; i < 9; i++) put(sheet_); assert.equal(see(0.1), true, 'the new one lets all light through');
});
test('what is not drawn of a thing is nothing for rays either, also if it is hidden and shown while they look; only a stand-in counts as it is', async () => {
  const { put, see } = await synced(), M = () => new THREE.MeshStandardMaterial(), six = Array.from({ length: 6 }, M), sheet_ = new THREE.Mesh(new THREE.PlaneGeometry(), M()), box = new THREE.Mesh(new THREE.BoxGeometry(), six), bare = new THREE.Mesh(new THREE.PlaneGeometry(), [M()]), seen = (o: THREE.Mesh): boolean => { for (let i = 0; i < 8; i++) put(o); return see(0.1); }; // each is asked in every eighth picture
  assert.equal(seen(sheet_), false); sheet_.material.visible = false; assert.equal(seen(sheet_), true); sheet_.material.visible = true; assert.equal(seen(sheet_), false);
  assert.equal(seen(box), false); six[4]!.visible = false; assert.equal(seen(box), false, 'its back is still there'); six[5]!.visible = false; assert.equal(seen(box), true); six[4]!.visible = true; assert.equal(seen(box), false); six[4]!.visible = false; six[0]!.visible = false; assert.equal(seen(box), true); six[0]!.visible = six[5]!.visible = true; assert.equal(seen(box), false, 'one is hidden while another is shown'); box.material = six.slice(0, 4); assert.equal(seen(box), true, 'parts for which there is no material');
  assert.equal(seen(bare), true, 'three.js draws nothing of a shape without parts that has a list'); for (const o of [bare, new THREE.Mesh(new THREE.BoxGeometry(), [M()]), new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ visible: false }))]) { o.userData.rays = 'only'; assert.equal(seen(o), false, 'a stand-in'); }
  const { forRays } = await import('../engine/src/people/look.ts'), figure = new THREE.InstancedMesh(new THREE.BoxGeometry(), [forRays(null), forRays(null)], 1); for (const m of figure.material as THREE.Material[]) { m.userData.shy = true; assert.equal(m.visible, false); } assert.equal(seen(figure), false, 'the figure by which a crowd throws its shadows is never drawn and counts all the same');
});
test('a thing may become a stand-in and be one no longer, and another material in its list shows in mirrors within eight pictures', async () => {
  const { put, see, w } = await synced(), M = () => new THREE.MeshStandardMaterial(), o = new THREE.Mesh(new THREE.PlaneGeometry(), M()), look = (o: THREE.Mesh) => { put(o); return [o.layers.test(new THREE.Layers()), !see(0.1)]; };
  for (const [mode, drawn, stops] of [[undefined, true, true], ['only', false, true], [undefined, true, true], [false, true, false], ['only', false, true]] as const) { o.userData.rays = mode; assert.deepEqual(look(o), [drawn, stops], String(mode)); } const copy = o.clone(); copy.userData.rays = undefined; assert.deepEqual(look(copy), [true, true], 'nor does a copy take it along');
  for (const waves of [false, true]) { const six = Array.from({ length: 6 }, M), g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2), box = new THREE.Mesh(g, six), rowsOf = (): number[] => { const { live, rows: r } = w as any, i = live.indexOf(1); return [...r.slice(i * 6, i * 6 + 3)].flatMap((x: number) => [x & 65535, x >>> 16]); }, next = (): void => { if (waves) { const P = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) * 1.01); P.needsUpdate = true; } put(box); };
    for (let k = 0; k < 4; k++) next(); six[2] = M(); for (let k = 0; k < 8; k++) next(); assert.deepEqual(rowsOf(), six.map((m) => m.userData.gid), waves ? 'while its corners move' : 'at rest'); }
});
test('light notices another list of corners, and when nothing or something else is drawn of a shape', async () => {
  const { put, see } = await synced(), g = new THREE.PlaneGeometry(), o = new THREE.Mesh(g), both = (): boolean[] => { put(o); return [see(0.1), see(4.1)]; };
  assert.deepEqual(both(), [false, true]); g.setAttribute('position', new THREE.PlaneGeometry().translate(4, 0, 0).attributes.position!); assert.deepEqual(both(), [true, false]); g.setDrawRange(0, 0); assert.deepEqual(both(), [true, true]); g.setDrawRange(0, Infinity); assert.deepEqual(both(), [true, false]);
});
test('one material on a shape with parts counts for all of them, and what it is told later counts once it is marked', async () => {
  const { put, see, w } = await synced(), m = new THREE.MeshStandardMaterial(), o = new THREE.Mesh(new THREE.BoxGeometry(), m); m.userData.surface = { lets: 1 }; put(o);
  for (const x of [1, -1]) assert.equal(w.clear({ x, y: 0.1, z: 0.2 }, { x: 0, y: 0, z: 0 }), true, `from ${x}`); m.userData.surface = {}; m.needsUpdate = true; put(o); assert.equal(see(0.1), false); m.userData.surface = { noShadow: true }; m.needsUpdate = true; put(o); assert.equal(see(0.1), true);
});
test('nets hang once, each as dense as it is; and what is pressed flat is in nobody\'s way', async () => {
  const { w, put } = await synced(), shape = { pos: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0]), nrm: new Float32Array(18), uv: new Float32Array(12), slot: new Uint16Array([0, 1]) }, nets = [0.1, 0.9].map((lets) => { const m = new THREE.MeshStandardMaterial(); m.userData.surface = { lets }; return m; });
  const i = w.add(w.mesh(shape, nets), [1, 2], [1, 0, 0, 40, 0, 1, 0, 0, 0, 0, 1, 0], 0); w.commit(); assert.deepEqual([40.2, 42.2].map((x) => w.clear({ x, y: 0.2, z: 1 }, { x, y: 0.2, z: -1 })), [false, true]); w.drop(i);
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry()); (curtain.material as THREE.Material).userData.surface = { lets: 0.55 }; put(curtain); assert.deepEqual([-0.001, 0, 0.001].map((x) => w.clear({ x, y: 0, z: 1 }, { x, y: 0, z: -1 })), [true, true, true], 'through the edge between its two triangles as well');
  const flat = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2)); flat.scale.set(1, 0, 1); put(flat); assert.equal(w.clear({ x: 0.1, y: -2, z: 0.1 }, { x: 0.1, y: 2, z: 0.1 }), true); const quick = (w as any).bench.rec.slice(0, (w as any).quick.length * REC * 4); assert.ok(quick.length > 0 && [...quick].every(Number.isFinite));
});
