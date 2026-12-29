// Faces that a tape hides: where the box lies and how large its blocks are, worked out without a card; and small scenes in the browser, checked pixel by pixel. GC_GPU=swiftshader does it without a card.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { Faces, type Head, type Hides } from '../engine/src/camera/faces.ts';
import { bendOf, shapeOf, slopes, straighten, TV } from '../engine/src/camera/frame.ts';
import { MODELS } from '../engine/src/camera/models.ts';
import { Stage } from '../tools/lib/stage.mjs';

const RAD = Math.PI / 180; (globalThis as any).GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8 }; // Node has no card
interface Win { x: number; y: number; size: number; slot: number; on: boolean; fresh: boolean; m: number[] }
/** An effects box that writes down what it would tell the card. */
function box(): { faces: Faces; list(): Win[] } {
  let told = new Float32Array(4); const faces = new Faces({ buffer: () => ({}), pass: () => ({}), device: { queue: { writeBuffer: (_b: unknown, _o: number, d: Float32Array<ArrayBuffer>) => { told = d.slice(); } } } } as any, '');
  return { faces, list: () => Array.from({ length: told[0] }, (_, i) => { const o = 4 + i * 8, c = told[o + 3]; return { x: told[o], y: told[o + 1], size: told[o + 2], slot: c & 127, on: !!(c & 128), fresh: !!(c & 256), m: [...told.slice(o + 4, o + 8)] }; }) };
}
/** A head `far` metres before the lens, `aside` and `up` of its middle, turned by so many degrees from looking into it. */
const head = (far: number, aside = 0, up = 0, turned = 0, hidden = true): Head => { const joint = new Matrix4().makeRotationY(turned * RAD), eyes = new Vector3(0, 0.099, 0.086), at = new Vector3(0, 0.103, 0.018).applyMatrix4(joint); joint.setPosition(aside - at.x, up - at.y, -far - at.z); return { joint, eyes, size: 1, hidden }; };
const lens = (() => { const c = new PerspectiveCamera(); c.updateMatrixWorld(true); return c; })(), FOV = 50 * RAD;
const see = (b: ReturnType<typeof box>, heads: Head[], o: { as?: Hides; index?: number; shape?: typeof TV; bend?: number; fov?: number; shutter?: number } = {}): Win[] => { b.faces.plan(heads, o.as ?? 'blocks', lens, o.shape ?? TV, o.fov ?? FOV, o.bend ?? 0, o.shutter ?? 1, o.index ?? 0); return b.faces.n ? b.list() : []; };
const inside = (w: Win, x: number, y: number): number => Math.cbrt(Math.abs(w.m[0] * (x - w.x) + w.m[1] * (y - w.y)) ** 3 + Math.abs(w.m[2] * (x - w.x) + w.m[3] * (y - w.y)) ** 3);

describe('where the box lies', () => {
  test('in the middle of the head at every shape of window, through every lens', () => {
    for (const a of [4 / 3, 16 / 9, 2.33, 390 / 844]) for (const m of Object.values(MODELS)) {
      const shape = shapeOf(a), fov = m.lens.fov * RAD, bend = bendOf(m.lens, fov), s = slopes(shape.aspect, fov), far = 3;
      for (const [u, v] of [[0, 0], [0.8, 0.7], [-0.75, 0.2]]) {
        const [w] = see(box(), [head(far, u * s.x * far, -v * s.y * far)], { shape, fov, bend }), k = straighten(u, v, shape.aspect, bend), x = (u * k * 0.5 + 0.5) * shape.samples, y = (v * k * 0.5 + 0.5) * shape.lines;
        if (!w) { assert.ok((0.1 * shape.lines) / (s.y * far) < 10, `${m.id} ${a}: nothing`); continue; } assert.ok(Math.hypot(w.x - x, w.y - y) < 0.05 * ((0.1 * shape.lines) / (s.y * far)) + 0.6, `${m.id} at ${a.toFixed(2)}, ${u} ${v}: ${w.x.toFixed(1)} ${w.y.toFixed(1)} is not ${x.toFixed(1)} ${y.toFixed(1)}`);
      }
    }
  });
  test('it covers the head from hair to chin and from ear to ear, whichever way he looks, and hardly more', () => {
    const line = 240 / (slopes(TV.aspect, FOV).y * 2); // lines for a metre two metres away
    for (const turned of [0, 40, 90]) {
      const h = head(2, 0, 0, turned), [w] = see(box(), [h]); for (const [x, y, z] of [[0, 0.12, -0.07], [0, -0.115, 0.02], [0.08, 0, -0.06], [-0.08, 0, -0.06], [0, -0.03, 0.045], [0, 0.02, -0.18]]) { const p = new Vector3(x, 0.099 + y, 0.086 + z).applyMatrix4(h.joint), px = ((p.x / -p.z / slopes(TV.aspect, FOV).x) * 0.5 + 0.5) * 720, py = ((-p.y / -p.z / slopes(TV.aspect, FOV).y) * 0.5 + 0.5) * 480; assert.ok(inside(w, px, py) < 1.02, `${turned} degrees: ${x} ${y} ${z} looks out, ${inside(w, px, py).toFixed(2)}`); }
      assert.ok(inside(w, w.x, w.y - 0.2 * line) > 1 && inside(w, w.x + 0.2 * line * 1.125, w.y) > 1, 'it covers half the shoulders');
    }
  });
  test('blocks are even in height, about six to a face, and stay as they were set until he is much nearer', () => {
    const b = box(), sizes: number[] = []; let i = 0; for (let far = 9; far > 0.5; far *= 0.985) { const [w] = see(b, [head(far)], { index: i++ }); if (!w) continue; const tall = (0.2 * 240) / (slopes(TV.aspect, FOV).y * far); assert.equal(w.size % 2, 0); assert.ok(w.size >= 8 && (tall / w.size < 9.6 && (tall / w.size > 3.5 || w.size === 8)), `${far.toFixed(1)} m: ${tall.toFixed(0)} lines in blocks of ${w.size}`); if (w.size !== sizes.at(-1)) sizes.push(w.size); }
    assert.ok(sizes.length > 3 && sizes.length < 9, `sizes ${sizes}`); b.faces.cut(); assert.ok(see(b, [head(2)], { index: i })[0].fresh);
  });
  test('who looks away, is far off, has signed or stands beside the picture is left alone; and the box makes up its mind', () => {
    const n = (h: Head) => see(box(), [h]).length; assert.equal(n(head(2)), 1); assert.equal(n(head(2, 0, 0, 180)), 0); assert.equal(n(head(2, 0, 0, 105)), 1); assert.equal(n(head(14)), 0); assert.equal(n(head(2, 0, 0, 0, false)), 0); assert.equal(n(head(2, 4)), 0); assert.equal(n(head(-2)), 0); assert.equal(see(box(), [head(2)], { as: 'shown' }).length, 0);
    const b = box(); let i = 0; assert.ok(see(b, [head(2, 0, 0, 100)], { index: i++ })[0].on); const h = head(2, 0, 0, 100), turn = (d: number) => h.joint.copy(head(2, 0, 0, d).joint); b.faces.cut(); assert.ok(see(b, [h], { index: i++ })[0].on); turn(116); assert.ok(see(b, [h], { index: i++ })[0].on, 'it lets go at once'); turn(134); let left = 0; while (see(b, [h], { index: i++ }).length) { assert.ok(!b.list()[0].on); left++; } assert.ok(left >= 3 && left <= 6, `it fades over ${left} pictures`); turn(124); assert.equal(see(b, [h], { index: i++ }).length, 0); turn(117); assert.ok(see(b, [h], { index: i++ })[0].on, 'a profile that comes back shows');
  });
  test('a head that moves is covered as far as its smear reaches', () => { const b = box(), h = head(2); see(b, [h], { index: 0 }); const [still] = see(b, [h], { index: 1 }); h.joint.setPosition(0.3, h.joint.elements[13], h.joint.elements[14]); const [w] = see(b, [h], { index: 2 }); assert.ok(1 / w.m[0] > (1 / still.m[0]) * 1.5 && Math.abs(1 / w.m[3] - 1 / still.m[3]) < 3); });
  test('of too many the nearest are covered, the farthest is drawn first', () => { const all = Array.from({ length: 150 }, (_, i) => head(1.5 + ((i * 7) % 150) * 0.045, ((i % 5) - 2) * 0.3)), l = see(box(), all); assert.equal(l.length, 128); assert.ok(l.every((w, i) => !i || w.size >= l[i - 1].size)); assert.equal(new Set(l.map((w) => w.slot)).size, 128); });
  test('somebody who steps in changes nothing for the others, wherever he stands in the world', () => { const b = box(), old = [head(2.6, -0.5), head(2.6, 0.5)]; see(b, old, { index: 0 }); const was = see(b, old, { index: 1 }), now = see(b, [head(3, 0), ...old], { index: 2 }), of = (l: Win[], x: number) => l.find((w) => (w.x - 360) * x > 60)!; assert.equal(now.length, 3); for (const x of [-1, 1]) assert.deepEqual([of(now, x).slot, of(now, x).size, of(now, x).fresh], [of(was, x).slot, of(was, x).size, false]); });
});

const soft = process.env['GC_GPU'] === 'swiftshader';
describe('before the lens', { timeout: 900000 }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'games/faces'), { gpu: soft ? 'swiftshader' : undefined, width: 960, height: 720 }); }); after(async () => { await s?.close(); });
  const js = (fn: any, ...a: unknown[]): Promise<any> => s.page.evalWith({ timeout: 300000 }, fn, ...a), show = async (args: Record<string, string>, seconds = 0.5): Promise<void> => { await js((a: any) => { (globalThis as any).gecam.session.args = a; }, args); await s.call('begin', false, 1); await s.call('advance', seconds, soft ? 0.15 : 0.4); };
  /**
   * What the box did in the last picture: windows, how strong each is, the share of all pixels of heads above the chin that lie under one, and for blocks the largest difference of
   * brightness inside one, over both fields.
   */
  const look = (view = -1): Promise<{ n: number; level: number[]; marks: number; under: number; uneven: number; cells: number }> => js(async (view: number) => {
    const e = (globalThis as any).gecam.session.engine, v = view < 0 ? e.view : e.extra[view].view, r = v.recorder, F = r.faces, d = e.gpu.device, D = F.data as Float32Array, n = F.n;
    const get = async (t: any, bytes: number) => { const row = Math.ceil((t.width * bytes) / 256) * 256, b = d.createBuffer({ size: row * t.height, usage: 9 }), enc = d.createCommandEncoder(); enc.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); d.queue.submit([enc.finish()]); await b.mapAsync(1); return { row, w: t.width, h: t.height, v: new DataView(b.getMappedRange()) }; };
    const b = d.createBuffer({ size: 512, usage: 9 }), enc = d.createCommandEncoder(); enc.copyBufferToBuffer(F.level, 0, b, 0, 512); d.queue.submit([enc.finish()]); await b.mapAsync(1); const all = new Float32Array(b.getMappedRange()), wins = Array.from({ length: n }, (_, i) => { const o = 4 + i * 8, slot = D[o + 3] & 127; return { x: D[o], y: D[o + 1], size: D[o + 2], level: all[slot], m: [...D.slice(o + 4, o + 8)] }; });
    const dt = e.renderer.backend.get(v.gbuffer.depth).texture, drow = Math.ceil((dt.width * 4) / 256) * 256, db = d.createBuffer({ size: drow * dt.height, usage: 9 }), de = d.createCommandEncoder(); de.copyTextureToBuffer({ texture: dt, aspect: 'depth-only' }, { buffer: db, bytesPerRow: drow }, [dt.width, dt.height]); d.queue.submit([de.finish()]); await db.mapAsync(1); const depth = new DataView(db.getMappedRange());
    const P = v.camera.projectionMatrix.elements, W = v.camera.matrixWorld.elements, chins = (e.sync.heads as any[]).map((h) => ({ J: h.joint.elements, low: h.eyes.y - 0.112 * h.size }));
    /** Is this place in the world above the chin of the head that is nearest to it? */
    const above = (u: number, w: number, far: number): boolean => { const a = [(u * far) / P[0], (-w * far) / P[5], -far], p = [0, 1, 2].map((i) => W[i] * a[0] + W[4 + i] * a[1] + W[8 + i] * a[2] + W[12 + i]); let best = 9, yes = false; for (const { J, low } of chins) { const q = [p[0] - J[12], p[1] - J[13], p[2] - J[14]], n = Math.hypot(...q); if (n < best) { best = n; yes = q[0] * J[4] + q[1] * J[5] + q[2] * J[6] > low; } } return yes; };
    const id = await get(e.renderer.backend.get(v.gbuffer.id).texture, 4), { samples, lines, aspect } = v.shape, bend = v.model.lens.barrel * Math.min(1, Math.tan(v.settings.fov / 2) / Math.tan((v.model.lens.fov * Math.PI) / 360)), blocks = D[1] === 1; let marks = 0, under = 0;
    const covered = (u: number, v: number) => wins.some((w) => { let x = u, y = v; if (w.level < 1) return false; if (blocks) { x = (Math.floor(x / (w.size * 1.125)) + 0.5) * w.size * 1.125; y = (Math.floor(y / w.size) + 0.5) * w.size; } const p = Math.abs(w.m[0] * (x - w.x) + w.m[1] * (y - w.y)), q = Math.abs(w.m[2] * (x - w.x) + w.m[3] * (y - w.y)); return (blocks ? p * p * p + q * q * q : p * p + q * q) <= 1; });
    for (let y = 0; y < id.h; y++) for (let x = 0; x < id.w; x++) { const row = id.v.getUint32(y * id.row + x * 4, true) >>> 20; if (!(e.table.ints[row * 16 + 8] & 64)) continue; const u = (((x + 0.5) / id.w) * 2 - 1) * v.overscan, w = (((y + 0.5) / id.h) * 2 - 1) * v.overscan; if (!above(u / v.overscan, w / v.overscan, (0.05 * 130000) / (0.05 + depth.getFloat32(y * drow + x * 4, true) * 130000))) continue; const r2 = (u * u * aspect * aspect + w * w) / (aspect * aspect + 1); let k = 1; for (let i = 0; i < 6; i++) { const q = r2 * k * k; k = 1 / (1 + bend * q + bend * 0.25 * q * q); } const px = (u * k * 0.5 + 0.5) * samples, py = (w * k * 0.5 + 0.5) * lines; if (px < 0 || py < 0 || px >= samples || py >= lines) continue; marks++; if (covered(px, py)) under++; }
    let uneven = 0, cells = 0; if (blocks && r.t.field && !v.model.film) { const f = await get(r.t.field, 8), half = (h: number) => { const x = (h >> 10) & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (x ? 2 ** (x - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)); }, near = wins.at(-1); // the last one lies on top
      if (near && near.level === 1) for (let j = 0; j < lines / near.size; j++) for (let i = 0; i < samples / (near.size * 1.125); i++) { const cx = (i + 0.5) * near.size * 1.125, cy = (j + 0.5) * near.size; if (Math.abs(near.m[0] * (cx - near.x) + near.m[1] * (cy - near.y)) ** 3 + Math.abs(near.m[2] * (cx - near.x) + near.m[3] * (cy - near.y)) ** 3 > 1 || cy + near.size / 2 > lines || cx > samples - near.size) continue; let lo = 9, hi = -9; for (let y = j * near.size; y < (j + 1) * near.size; y += 2) for (let x = Math.ceil(i * near.size * 1.125); x < Math.floor((i + 1) * near.size * 1.125); x++) { const l = half(f.v.getUint16((y >> 1) * f.row + x * 8, true)); lo = Math.min(lo, l); hi = Math.max(hi, l); } cells++; uneven = Math.max(uneven, hi - lo); } }
    return { n, level: wins.map((w) => w.level), marks, under: marks ? under / marks : 1, uneven, cells };
  }, view);

  test('every block has one colour, and next to nothing of the head looks out', async () => { for (const args of [{ do: 'stand' }, { do: 'stand', z: '0' }, { do: 'stand', camera: 'cctv' }, { do: 'stand', camera: 'onboard' }]) { await show(args as any); const at = JSON.stringify(args), all: number[] = [];
    // The blocks stand on a grid, so how much of him looks out at an edge changes with every sway: several moments count, not one. In the small picture without a graphics card he is only a few blocks wide.
    for (let k = 0; k < (soft ? 3 : 9); k++) { const l = await look(); assert.equal(l.n, 1, at); assert.deepEqual(l.level, [1], at); assert.ok(l.marks > 40, `${at}: ${l.marks} pixels of a head`); assert.ok(l.cells > 8 && l.uneven < 0.004, `${at}: ${l.cells} blocks, uneven by ${l.uneven}`); all.push(l.under); await s.call('advance', 0.7, 0.2); }
    all.sort((a, b) => a - b); assert.ok(all.reduce((a, b) => a + b) / all.length > (soft ? 0.78 : 0.93) && all[0]! > (soft ? 0.7 : 0.86), `${at}: covered ${all.map((v) => (v * 100).toFixed(1)).join(' ')} %`); } });
  test('while he walks through the picture as well', async () => { await show({ do: 'walk' }, 1.3); let least = 1, seen = 0; for (let i = 0; i < (soft ? 8 : 40); i++) { await s.call('advance', 1 / 60, 1 / 60); const l = await look(); if (l.n && l.level[0] === 1 && l.marks > 60) { seen++; least = Math.min(least, l.under); } if (l.marks > 200) assert.ok(l.n > 0 && l.level[0] === 1, `picture ${i}: a head of ${l.marks} pixels and ${l.n ? 'a box that does not cover it' : 'no box'}`); } assert.ok(seen > (soft ? 0 : 8), `${seen} pictures`); assert.ok(least > 0.9, `once only ${(least * 100).toFixed(0)} % covered`); });
  test('behind a wall there is no box, before half of him there is; and he comes out of it covered', async () => { await show({ do: 'behind' }); let l = await look(); assert.equal(l.n, 1); assert.deepEqual(l.level, [0]); assert.equal(l.marks, 0); await show({ do: 'half' }); l = await look(); assert.deepEqual(l.level, [1]); assert.ok(l.marks > 40);
    await show({ do: 'behind' }); await js(() => { const g = (globalThis as any).gecam.session.run; g.scene.traverse((o: any) => { if (o.isMesh && o.position.z === 0 && o.geometry.parameters?.height === 2.4) o.visible = false; }); }); await s.call('advance', 1 / 60, 1 / 60); l = await look(); assert.ok(l.marks > 40, 'the wall is still there'); assert.deepEqual(l.level, [1], 'the first picture without the wall shows a face'); });
  test('who has signed is shown, also a creature; and nobody is hidden if the game says so', async () => { await show({ do: 'signed' }); let l = await look(); assert.equal(l.n, 1); await js(() => { const [a, b] = (globalThis as any).gecam.session.state.all; a.signed = true; b.signed = false; }); await s.call('advance', 0.3, 0.1); l = await look(); assert.equal(l.n, 1); assert.deepEqual(l.level, [1]); await show({ do: 'creature' }); assert.equal((await look()).n, 0); await show({ do: 'stand', as: 'shown' }); assert.equal((await look()).n, 0); });
  test('another player of a round is half there, made of blobs or not: his face is shown, he has no shadow, and all of it comes back', async () => {
    const photo = (): Promise<number[]> => js(async () => { const d = await (globalThis as any).gecam.session.engine.photo(160, 120), out = []; for (let i = 0; i < d.length; i += 4) out.push((d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255); return out; });
    for (const [who, blobs] of [['man_checked_shirt', true], ['man_plain', false]] as const) {
      await show({ do: 'stand', who, z: '4' }); assert.equal((await look()).n, 1, who); const solid = await photo(), set = async (f: string): Promise<any> => { const r = await js((f: string) => { const p = (globalThis as any).gecam.session.state.all[0]; (0, eval)(`(p) => { ${f} }`)(p); return { blobs: !!p.body.blobs, rays: p.object.getObjectByName('rays').visible, signed: p.signed }; }, f); await s.call('advance', 0.3, 0.25); return r; };
      const is = await set('p.ghost = 0.5'); assert.deepEqual(is, { blobs, rays: false, signed: true }, who); assert.equal((await look()).n, 0, `${who}: a box over the face of a ghost`); const half = await photo(); assert.deepEqual(await set('p.ghost = 0'), { blobs, rays: true, signed: false }, who); assert.equal((await look()).n, 1, who); const back = await photo(); await set('p.object.visible = false'); const none = await photo();
      // Nobody stands still: between the first and the last of these pictures a second has gone by.
      let all = 0, some = 0, same = 0, n = 0; solid.forEach((v, i) => { const d = Math.abs(v - none[i]!); if (d < 0.12) return; n++; all += d; some += Math.abs(half[i]! - none[i]!); same += Math.abs(back[i]! - v); }); assert.ok(n > 60, `${who}: ${n} pixels`); assert.ok(some / all > 0.12 && some / all < 0.8, `${who}: ${(some / all).toFixed(2)} of him is there`); assert.ok(same / all < 0.55, `${who}: he comes back as another one (${(same / all).toFixed(2)})`);
    }
  });
  test('soft ovals, dots and bars lie over the face, on tape and on film', async () => { for (const as of ['soft', 'dot', 'bar']) for (const camera of ['vhs', 'film16']) { await show({ do: 'stand', as, camera }); const l = await look(); assert.deepEqual([l.n, ...l.level], [1, 1], `${as} ${camera}`); assert.ok(l.under > (as === 'bar' ? 0.08 : 0.3) && l.under < 0.97, `${as} ${camera}: ${(l.under * 100).toFixed(0)} % of the head`); } });
  test('in a crowd whoever is near is covered', async () => { await show({ do: 'crowd', z: '3' }); const l = await look(); assert.ok(l.n > 4 && l.n <= 24, `${l.n} of 24`); assert.ok(l.under > 0.35, `${(l.under * 100).toFixed(0)} %`); });
});
