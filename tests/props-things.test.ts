// Things for hands that are made in code (engine/src/props/things), and the grips of those in the library: how they are held, that they are whole from all sides, what they do. In Node, no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { Box3, Matrix4, type Mesh, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { makeThing } from '../engine/src/action/view.ts';
import { Assets } from '../engine/src/core/assets.ts';
import { fitted, sided } from '../engine/src/props/fit.ts';
import { FITS } from '../engine/src/props/fits.ts';
import { GRIPS } from '../engine/src/props/grips.ts';
import { CALLED, THINGS } from '../engine/src/props/things/index.ts';
import { Hold, unpack } from '../engine/src/vehicles/grip.ts';
import { HANDS, held, surfaceOf } from '../library/make/things/fits.ts';
import { lives } from '../engine/src/props/made.ts';
import { index } from '../library/make/things/index.mjs';
import { lab, type Lab, LIB, V } from '../tools/moves/bench.ts';
import { LIBRARY, loadThings, propsOn } from '../tools/moves/things.ts';

type Any = any;
const DT = 1 / 60, IDS = Object.keys(THINGS), readable: string[] = [];
function stage(): Lab & { heard: string[] } { const l = lab(4), heard: string[] = [], { g } = l; g.player = { position: V(0, 0, 9), usable: () => ({ remove() {} }) }; propsOn(g); const { sound } = g; g.sound = new Proxy(sound, { get: (o: Any, k) => (k === 'play' ? (id: string) => void heard.push(id) : o[k]) }); return Object.assign(l, { heard }); }
const add = (g: Any, id: string, at: [number, number, number] = [0, 0, 0]): Object3D => { const o = g.props.add(id, { at, solid: false }); o.updateMatrixWorld(true); return o; }, place = (o: Object3D, n: string): Vector3 => o.getObjectByName(n)!.getWorldPosition(new Vector3()), axis = (o: Object3D, n: string, x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).transformDirection(o.getObjectByName(n)!.matrixWorld);
before(async () => { for (const id of [...IDS, ...Object.keys(GRIPS)]) try { await loadThings([id, ...(LIBRARY[id]?.needs ?? [])]); readable.push(id); } catch { /* a model that Node cannot unpack */ } });

describe('things for hands', () => {
  test('stand in the library as they are made', () => {
    const file = JSON.parse(fs.readFileSync(path.join(LIB, 'index/things.json'), 'utf8')), now = JSON.parse(JSON.stringify(index())); for (const id of new Set([...Object.keys(file), ...Object.keys(now)])) assert.deepEqual(file[id], now[id], `${id} is not up to date: run node library/make/things/index.mjs`); for (const [name, id] of Object.entries(CALLED)) { assert.ok(LIBRARY[id], `${name} is said to be ${id}, which is not there`); assert.equal(LIBRARY[name]?.data?.as, id, `${name} is something else already: take it out of CALLED`); }
    const { g } = stage(); assert.equal(add(g, 'guitar').name, 'guitar_acoustic'); assert.equal(add(g, 'spade').name, 'shovel_digging');
  });

  test('lie or stand on the ground, have a size and a weight, and say where a hand goes', () => {
    const { g } = stage(); for (const id of readable) {
      const o = add(g, id), b = new Box3().setFromObject(o, true), size = b.getSize(new Vector3()), h = o.userData.handling, kind = o.userData.hold ?? LIBRARY[id].data.hold; assert.ok(h?.weight > 0.005 && h.weight < 100, `${id} weighs ${h?.weight}`); if (THINGS[id]) { assert.ok(Math.abs(b.min.y) < 0.006 || id === 'golf_ball', `${id} is ${(b.min.y * 1000).toFixed(0)} mm off the ground`); assert.ok(Math.max(...size.toArray()) < 4.1 && Math.max(...size.toArray()) > 0.05 - 0.01, `${id} is ${size.toArray().map((x) => x.toFixed(2))} m large`); assert.ok(o.getObjectByName('tip') || kind === 'none' || /bucket|suitcase|saucer|plate|ball|saw_horse/.test(id), `${id} has no end that works`); }
      if (/none|worn|box/.test(kind)) continue; for (const n of ['grip', 'grip2', 'tip']) { const m = o.getObjectByName(n); if (!m) { assert.ok(n !== 'grip', `${id} has no grip`); continue; } const x = axis(o, n, 1, 0, 0), y = axis(o, n, 0, 1, 0), z = axis(o, n, 0, 0, 1); assert.ok(Math.abs(x.dot(y)) < 1e-3 && Math.abs(y.dot(z)) < 1e-3 && x.clone().cross(y).dot(z) > 0.99, `${id}: ${n} is not square`); if (n !== 'tip') assert.ok(b.clone().expandByScalar(0.09).containsPoint(place(o, n)), `${id}: ${n} is in the air`); }
      if (h.two && kind !== 'carry') assert.ok(o.getObjectByName('grip2') && place(o, 'grip').distanceTo(place(o, 'grip2')) > 0.07, `${id} takes two hands and has no place for the second`);
    }
  });

  test('are whole from all sides: nowhere does one look at the back of a surface', () => {
    const { g } = stage(), S = 96, views = [[20, -35], [140, -35], [260, -35], [0, 5], [90, 5], [180, 5], [270, 5], [45, 40], [225, 40]] as const, open: string[] = []; for (const id of IDS) {
      const o = add(g, id), T: number[] = [], a = new Vector3(), c = new Vector3(), p = [new Vector3(), new Vector3(), new Vector3()]; o.traverseVisible((x) => { const m = x as Mesh, mat = m.material as Any; if (!m.isMesh || /^(curl|hose|flame)$/.test(m.parent?.name ?? '') || mat.transparent || mat.userData?.glass) return; const P = m.geometry.attributes.position!, I = m.geometry.index; for (let t = 0, n = I ? I.count : P.count; t < n; t++) { a.fromBufferAttribute(P, I ? I.getX(t) : t).applyMatrix4(m.matrixWorld); T.push(a.x, a.y, a.z, mat.side ?? 0); } });
      const box = new Box3().setFromObject(o, true), r = box.getSize(new Vector3()).length() / 2; box.getCenter(c); let worst = 0, from = ''; for (const [az, el] of views) {
        const A = (az * Math.PI) / 180, E = (el * Math.PI) / 180, M = new Matrix4().lookAt(a.set(Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)), new Vector3(), new Vector3(0, 1, 0)).invert(), Z = new Float32Array(S * S).fill(-9e9), F = new Uint8Array(S * S), k = (S / 2 / r) * 0.98;
        for (let i = 0; i < T.length; i += 12) { for (let j = 0; j < 3; j++) p[j]!.set(T[i + j * 4]! - c.x, T[i + j * 4 + 1]! - c.y, T[i + j * 4 + 2]! - c.z).applyMatrix4(M); const [x0, x1, x2] = p.map((q) => S / 2 + q.x * k) as [number, number, number], [y0, y1, y2] = p.map((q) => S / 2 - q.y * k) as [number, number, number], D = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(D) < 1e-9) continue; const back = D > 0 && T[i + 3] !== 2;
          for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2))); y <= Math.min(S - 1, Math.max(y0, y1, y2)); y++) for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); x <= Math.min(S - 1, Math.max(x0, x1, x2)); x++) { const u = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / D, v = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / D; if (u < 0 || v < 0 || u + v > 1) continue; const z = p[0]!.z + (p[1]!.z - p[0]!.z) * u + (p[2]!.z - p[0]!.z) * v, q = y * S + x; if (z > Z[q]! + 1e-5 || (z > Z[q]! - 1e-5 && !back)) { Z[q] = Math.max(z, Z[q]!); F[q] = back ? 2 : 1; } } }
        let n = 0, b = 0; for (const f of F) { if (f) n++; if (f === 2) b++; } if (b / n > worst) { worst = b / n; from = `${az}/${el}`; } } if (worst > 0.085) open.push(`${id}: ${(worst * 100).toFixed(0)} % seen from ${from}`);
    }
    assert.deepEqual(open, []);
  });

  test('lie in the hands of men and women: palm and fingers on them, none in them', async () => {
    const all = await held(readable), hands = await HANDS(); assert.deepEqual([...hands.keys()], ['bvu', 'd1g'], 'hands are built differently now: run node library/make/things/fits.ts'); for (const x of all) for (const b of hands.keys()) assert.ok(FITS[`${b} ${x.key}`], `nobody has laid a hand on ${x.key}: run node library/make/things/fits.ts ${x.key}`);
    for (const id of ['hammer', 'drinking_glass', 'baseball', 'umbrella', 'suitcase', 'remote_control', 'kitchen_knife', 'bottle_wine', 'stills_camera', 'hairbrush', 'spray_bottle']) for (const [build, skin] of hands) { const x = all.find((q) => q.key === id)!, near = surfaceOf(x.o, new Vector3().setFromMatrixPosition(x.mark)), g = unpack(FITS[`${build} ${id}`]!), h = new Hold(skin, near); h.hand.copy(x.mark).multiply(g.hand); const q = h.measure(g.closed); if (id === 'suitcase') continue; // there only the handle counts
      const mm = `${id}, ${build}: palm ${(q.palm * 1000).toFixed(1)}, tips ${q.tips.map((t) => (t * 1000).toFixed(1))}, thumb ${(q.thumb * 1000).toFixed(1)}, deepest ${(q.deep * 1000).toFixed(1)} mm`; assert.ok(q.palm < 0.004 && q.tips.filter((t) => t < 0.004).length >= 2 && q.thumb < 0.008 && q.deep > -0.006, mm); }
  });

  test('are taken by a left hand on its own side', () => {
    const { g } = stage(), mark = (id: string): [Object3D, Matrix4] => { const o = add(g, id); return [o, o.matrixWorld.clone().invert().multiply(o.getObjectByName('grip')!.matrixWorld)]; }, at = (m: Matrix4): Vector3 => new Vector3().setFromMatrixPosition(m), dir = (m: Matrix4, x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).transformDirection(m);
    for (const id of ['mug', 'drinking_glass', 'clipboard', 'remote_control', 'hammer']) { const [o, m] = mark(id), l = sided(o, m, 'left', o.userData.hold, o.userData.handling.radius), c = new Box3().setFromObject(o).getCenter(new Vector3()); assert.ok(sided(o, m, 'right', 'cup') === m); const f = fitted(id, 'bvu', 'left', l)!, r = fitted(id, 'bvu', 'right', m)!; assert.ok(f && r); const from = (x: Matrix4): number => at(x).distanceTo(c); assert.ok(Math.abs(from(f.hand) - from(r.hand)) < 0.035, `${id}: the left hand is ${from(f.hand).toFixed(3)} m from its middle, the right one ${from(r.hand).toFixed(3)}`); void l; }
    const [mug, m] = mark('mug'), l = sided(mug, m, 'left', 'cup', 0.012); assert.ok(at(l).distanceTo(at(m)) < 0.004 && dir(l, 0, 0, 1).dot(dir(m, 0, 0, 1)) < -0.99, 'the mug is not turned until its ear is on the left'); const [board, b] = mark('clipboard'), e = sided(board, b, 'left', 'flat', 0.004); assert.ok(Math.abs(at(e).x + at(b).x) < 0.03 && Math.abs(at(e).y - at(b).y) < 0.002, 'the clipboard is not taken by its other edge'); const [zap, z] = mark('remote_control'), k = sided(zap, z, 'left', 'flat', 0.011); assert.ok(dir(k, 0, 0, 1).dot(dir(z, 0, 0, 1)) > 0.99, 'the remote control points at himself');
  });

  test('may be given to a player, who has them in his own hands; the models of the library stay as they are for him', async () => {
    const { g } = stage(), model = (Assets as Any).loaders.get('model') as (item: Any) => Promise<Any>; add(g, 'hammer'); for (const id of IDS) { const p = await model({ id, ...LIBRARY[id] }), t = makeThing(id, p, 1), b = new Box3().setFromObject(t.object, true); assert.ok(/^(pistol|long|torch|mic|radio|camera|club|ball|carry)$/.test(t.kind), `${id} is a ${t.kind}`); assert.ok(!b.isEmpty() && b.expandByScalar(0.09).containsPoint(new Vector3()), `${id} is not in the hand, but from ${b.min.toArray()} to ${b.max.toArray()}`); }
    const p = g.assets.get('camcorder', 'model', 'test'), was = p.scene.getObjectByName('grip'), n = was.children.length; assert.ok(n); const o = add(g, 'camcorder'); assert.ok(o.userData.handling && !o.getObjectByName('grip')!.children.length); assert.equal(p.scene.getObjectByName('grip'), was); assert.equal(was.children.length, n);
  });

  test('are found by everyday names; a broom leaves its dustpan where the two stood', () => {
    const l = stage(), { g } = l; for (const [name, id] of [['spade', 'shovel_digging'], ['glass', 'drinking_glass'], ['book', 'book_novel'], ['phone', 'telephone'], ['key', 'door_key'], ['box', 'carton']] as const) assert.equal(add(g, name).name, id);
    const pan = (o: Object3D): Vector3 => new Box3().setFromObject(o.getObjectByName('dustpan')!, true).getCenter(new Vector3()), inHand: Object3D[] = [], broom = add(g, 'broom', [3, 0, 1]), stood = pan(broom); g.people = { all: [{ holding: (side: string) => (side === 'right' ? inHand[0] ?? null : null) }] }; assert.equal(broom.userData.hold, 'pole'); assert.equal(LIBRARY.broom.data.hold, 'pole', 'who holds it by its name looks there'); assert.ok(place(broom, 'grip').distanceTo(V(2.8, 0.85, 1)) < 0.02); l.run(0.1); assert.ok(pan(broom).distanceTo(stood) < 0.01);
    inHand.push(broom); broom.position.set(3, 0.3, 2); l.run(0.1); const left = g.scene.children.find((o: Object3D) => o.name === 'dustpan'); assert.ok(left && !broom.getObjectByName('dustpan'), 'he carries the dustpan along'); assert.ok(new Box3().setFromObject(left, true).getCenter(new Vector3()).distanceTo(stood) < 0.01, 'the dustpan has moved'); inHand[0] = add(g, 'broom', [9, 0, 0]); l.run(0.1); assert.ok(!inHand[0].getObjectByName('dustpan') && g.scene.children.filter((o: Object3D) => o.name === 'dustpan').length === 1, 'one that was made in the hand has none');
  });

  test('do what they can do, at once and as often as one likes', () => {
    const l = stage(), { g } = l; for (const id of readable) { const o = add(g, id), works = (o.userData.works ?? []) as string[]; if (!works.length) { assert.ok(!THINGS[id]?.works, id); l.run(0.05); continue; } const sees = (): string => { const s: string[] = [JSON.stringify(Object.entries(o.userData).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean'))]; o.traverse((x) => s.push(`${x.visible}${x.position.toArray().map((v) => v.toFixed(4))}${x.quaternion.toArray().map((v) => v.toFixed(3))}${x.scale.toArray().map((v) => v.toFixed(3))}`)); return s.join(); }; for (const w of works) { o.userData.work(0, w); l.run(DT); const none = sees(); for (const a of [0.3, 0.7, 1]) { o.userData.work(a, w); l.run(DT); } assert.notEqual(sees(), none, `${id} does not ${w}`); o.userData.work(0, w); l.run(0.3); assert.ok(new Box3().setFromObject(o, true).getSize(new Vector3()).toArray().every(Number.isFinite), `${id} is torn apart by ${w}`); } }
  });

  test('have cords that hang from where they should, also when the receiver is taken away and put back', () => {
    const l = stage(), { g } = l, phone = add(g, 'telephone', [0, 0.75, 0]), pieces = (): Object3D[] => g.scene.children.filter((o: Object3D) => o.name === 'cord'), ends = (): [number, number] => { const p = pieces(), first = p[0]!, last = p.at(-1)!, tail = new Vector3(last.scale.x, 0, 0).applyQuaternion(last.quaternion).add(last.position); return [first.position.distanceTo(place(phone, 'cord start')), tail.distanceTo((phone.userData.receiver as Object3D).getObjectByName('cord end')!.getWorldPosition(new Vector3()))]; };
    l.run(0.1); assert.ok(pieces().length > 8); assert.ok(Math.max(...ends()) < 0.012, `the cord ends beside it: ${ends()}`); const r = phone.userData.receiver as Object3D; g.scene.attach(r); r.position.set(0.3, 1.3, 0.2); r.updateMatrixWorld(true); l.run(0.1); assert.ok(Math.max(...ends()) < 0.012, `taken away it ends beside it: ${ends()}`); r.removeFromParent(); l.run(0.1); assert.ok(r.parent && r.getWorldPosition(new Vector3()).distanceTo(V(0, 0.83, -0.04)) < 0.05, 'the receiver is not back on its cradle'); g.world.remove(phone); phone.removeFromParent(); l.run(0.1); assert.equal(pieces().length, 0, 'the cord hangs in the air');
    const other = lives(g, add(g, 'hammer'), { step() {} }), n = other.size; l.run(61); assert.equal(other.size, n - 1, 'what is gone is stepped for ever');
  });

  test('roll, swing, fall and drop as such things do', () => {
    const l = stage(), { g } = l, cart = add(g, 'trolley', [2, 0, 0]), wheel = cart.getObjectByName('wheel lf')!; l.run(0.05); for (let i = 0; i < 60; i++) { cart.position.z -= 0.01; cart.updateMatrixWorld(true); l.run(DT); } assert.ok(Math.abs(Math.abs(wheel.rotation.x) - 0.6 / 0.0625) < 0.5, `its wheels turned by ${wheel.rotation.x.toFixed(2)} on 60 cm`);
    const bag = add(g, 'punch_bag', [5, 0, 0]), part = bag.getObjectByName('bag')!, still = part.getWorldQuaternion(new Quaternion()).clone(); (bag.userData.hit as (d: Vector3, s: number) => void)(V(0, 0, -1), 1); let most = 0; for (let i = 0; i < 90; i++) { l.run(DT); most = Math.max(most, part.getWorldQuaternion(new Quaternion()).angleTo(still)); } assert.ok(most > 0.06 && most < 1, `a good punch moves it by ${most.toFixed(2)}`); l.run(25); assert.ok(part.getWorldQuaternion(new Quaternion()).angleTo(still) < 0.03, 'it swings for ever');
    const board = add(g, 'plank', [8, 0.8, 0]), end = board.getObjectByName('end')!, high = (): number => end.getWorldPosition(new Vector3()).y; board.userData.work(0.8, 'cut'); l.run(0.5); assert.ok(high() > 0.8, 'it falls off half sawn'); board.userData.work(1, 'cut'); l.run(1.5); assert.ok(Math.abs(high() - 0.012) < 0.02, `the end hangs ${high().toFixed(2)} m high`); assert.ok(l.heard.includes('impact_wood')); board.userData.work(0, 'cut'); l.run(0.1); assert.ok(high() > 0.8);
    const slate = add(g, 'clapperboard', [11, 0, 0]); slate.userData.work(1, 'open'); l.run(0.1); l.heard.length = 0; slate.userData.work(0, 'open'); assert.ok(l.heard.includes('slate_clap'), 'nobody hears it clap'); const ghost = add(g, 'ghost_sheet', [14, 0, 0]), sheet = ghost.getObjectByName('sheet')!; ghost.rotation.x = 0.7; l.run(0.5); assert.ok(new Vector3(0, 1, 0).applyQuaternion(sheet.getWorldQuaternion(new Quaternion())).y > 0.99, 'the sheet nods with the head');
  });
});
