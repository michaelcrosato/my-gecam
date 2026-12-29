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

test('a shape that nothing has any more stays on the card until its room is wanted', () => {
  const w = new RayWorld(card()), m = rows(new THREE.Matrix4().setPosition(3, 0, 0)), box = w.shape(KINDS[0]!.g, plain), i = w.add(box, [1], m, 0); w.commit(); w.drop(i); for (let k = 0; k < 200; k++) w.commit();
  assert.ok(w.has(box), 'it is still there'); assert.equal(trace(w, [3, 0, 9, 0, 0, -1]), null, 'though rays do not see it'); const again = w.add(box, [1], m, 0); w.commit(); assert.equal(again, i, 'back in its place it has its number again, which its triangles bear'); assert.equal(trace(w, [3, 0, 9, 0, 0, -1])?.t, 8.5);
  w.drop(again); const else_ = w.add(box, [1], rows(new THREE.Matrix4().setPosition(-6, 0, 0)), 0); w.commit(); assert.equal(trace(w, [3, 0, 9, 0, 0, -1]), null); assert.equal(trace(w, [-6, 0, 9, 0, 0, -1])?.t, 8.5, 'and somewhere else it is entered like any other'); w.drop(else_);
  // When the buffers are full the smallest one that is large enough makes room, and they do not grow.
  for (let k = 0; k < 40; k++) w.commit(); const size = (w.tris as any).size, big = new THREE.PlaneGeometry(1, 1, 60, 60), many = Math.ceil(size / 48 / 7200) * 3; for (let k = 0; k < many; k++) { const s = w.shape(big.clone(), plain); w.drop(w.add(s, [1], m, 0)); for (let q = 0; q < 40; q++) w.commit(); } assert.equal((w.tris as any).size, size, 'the buffer has not grown');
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
  const { w, put, see } = await synced(), g = new THREE.PlaneGeometry(), o = new THREE.Mesh(g); for (let i = 1; i <= THINGS + 2000; i++) { g.attributes.position!.setZ(0, (i % 2) / 10); g.attributes.position!.needsUpdate = true; put(o); }
  assert.equal(w.stats.still, 1); assert.equal(see(0.1), false);
  const many = await synced(), all = Array.from({ length: 600 }, () => new THREE.Mesh(new THREE.PlaneGeometry())), flock = new THREE.Group().add(...all); for (let i = 1; i <= 80; i++) { for (const m of all) { m.geometry.attributes.position!.setZ(0, (i % 2) / 10); m.geometry.attributes.position!.needsUpdate = true; } many.put(flock); } assert.equal(many.w.stats.still, 600, 'and six hundred of them');
});
test('light notices when a part of a shape gets another of its materials, though there are as many parts as before', async () => {
  const { put, see } = await synced(), g = new THREE.PlaneGeometry(), m = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()], o = new THREE.Mesh(g, m); m[1]!.userData.surface = { noShadow: true }; for (const [slot, open] of [[0, false], [1, true], [0, false]] as const) { g.clearGroups(); g.addGroup(0, 6, slot); put(o); assert.equal(see(0.1), open, `${slot}`); }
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
