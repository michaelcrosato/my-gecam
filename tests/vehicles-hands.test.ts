// Hands on wheels, levers and grips: the real arms and figures on the real cars, a whole lap long, measured against the surface they hold.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three/webgpu';
import { Arm } from '../engine/src/action/hands.ts';
import { type HandSkin, Hold, known, Limb, mirrored, ring, rod, skinOf } from '../engine/src/vehicles/grip.ts';
import { DriversHands, facing, knobOf, onRim, wheelOf } from '../engine/src/vehicles/hands.ts';
import { HOLDS } from '../engine/src/vehicles/holds.ts';
import { barAt, handsOf, onBar, Sitter } from '../engine/src/vehicles/sitter.ts';
import { arm, figure, index, shapes } from '../library/make/vehicles/models.ts';

const SHOW = process.env.SHOW === '1', RAD = Math.PI / 180, mm = (x: number): string => (x * 1000).toFixed(1), cars = Object.keys(index).filter((id) => index[id].kind === 'vehicle' && index[id].data?.steering && index[id].needs?.some((n: string) => n.startsWith('arms_')));
/** Degrees the wheel is turned by at a moment of the lap: straights, bends, a hairpin each way, a slide that is caught, a slow turn from lock to lock. */
const LAP: [number, number][] = [[0, 0], [1, 4], [2, -5], [3, 0], [4.2, 55], [5.6, 60], [6.6, 0], [7.6, -110], [9, -120], [10, 5], [11.4, 235], [12.6, 250], [13.8, 0], [15, -330], [16, -330], [17.4, 0], [18, 90], [18.35, -170], [18.8, 40], [19.4, 0], [21, 0], [24, 500], [30, -500], [33, 0], [35, 0]];
const wheel = (t: number): number => { let i = 1; while (i < LAP.length - 1 && LAP[i][0] < t) i++; const [a, b] = [LAP[i - 1], LAP[i]], k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * k * k * (3 - 2 * k); };
interface Worst { palm: number; tips: number; thumb: number; deep: number; n: number; at: string }
const none = (): Worst => ({ palm: -9, tips: -9, thumb: -9, deep: 9, n: 0, at: '' });

/** Drives the lap and gives the worst of each state. */
async function lap(id: string, skin: HandSkin, limbs: { limb: Limb; from: Vector3; pole: Vector3 }[] | null): Promise<{ worst: Record<string, Worst>; free: number; bend: number; jump: number; bent: string }> {
  const d = index[id].data, w = wheelOf((await shapes(id)).get('steering')!, d.steering.at, d.steering.axis), e = d.points.eye_driver, h = new DriversHands(skin, w.rim, d.steering.at, d.steering.axis, d.lever && d.lever.knob[0] > e[0] ? 1 : 0, d.lever ?? null);
  if (limbs) h.feel((s, m) => limbs[s].limb.reach(limbs[s].from, m, limbs[s].pole)); const toRim = new Matrix4().compose(new Vector3(...(d.steering.at as [number, number, number])), facing(d.steering.axis), new Vector3(1, 1, 1)).multiply(new Matrix4().makeTranslation(0, 0, w.rim.z)).invert(), rim = new Hold(skin, ring(w.rim.ring, w.rim.a, w.rim.b)), top = d.lever && new Hold(skin, knobOf(d.lever.r));
  const worst: Record<string, Worst> = { holds: none(), moves: none(), away: none(), shifts: none() }, was = [new Vector3(), new Vector3()], p = new Vector3(), M = new Matrix4(); let free = 0, bend = 0, jump = 0, gear = 1, bent = '', turn = 0;
  for (let i = 0; i <= 35 * 60; i++) {
    const t = i / 60, change = i % 170 === 90; if (change) gear = (gear % 5) + 1; turn += Math.max(-12, Math.min(12, wheel(t) - turn)); h.step(turn * RAD, 1 / 60, change, gear); // no arm turns it faster than two turns a second
    if (h.doing(0) !== 'holds' && h.doing(1) !== 'holds') free++;
    for (const s of [0, 1] as const) {
      const doing = h.doing(s); p.setFromMatrixPosition(h.hand[s]); if (i) jump = Math.max(jump, p.distanceTo(was[s])); was[s].copy(p); if (limbs && doing !== 'away') { const b = limbs[s].limb.reach(limbs[s].from, h.hand[s], limbs[s].pole) / RAD; if (b > bend) { bend = b; bent = `${t.toFixed(2)} s ${s ? 'right' : 'left'} ${doing}`; } } if (doing === 'holds' && i % 5) continue;
      const on = doing === 'shifts' ? top! : rim; M.copy(h.hand[s]).premultiply(doing === 'shifts' ? h.stick(new Matrix4()).invert() : toRim); if (s === 0) mirrored(M, M); on.hand.copy(M); const q = on.measure(h.closed[s]), v = worst[doing], tips = doing === 'shifts' ? q.tips.sort((a: number, b: number) => a - b)[1] : Math.max(...q.tips); // two fingers round a knob are enough
      v.n++; v.palm = Math.max(v.palm, q.palm); v.tips = Math.max(v.tips, tips); v.thumb = Math.max(v.thumb, q.thumb); if (q.deep < v.deep) { v.deep = q.deep; v.at = `${t.toFixed(2)} s, ${['index', 'middle', 'ring finger', 'little finger', 'thumb', 'palm'][on.parts(h.closed[s]).reduce((b: number, x: number, k: number, l: number[]) => (x < l[b] ? k : b), 0)]} of the ${s ? 'right' : 'left'} hand${SHOW ? ' ' + on.parts(h.closed[s]).map(mm).join('/') + ' ' + JSON.stringify((h as any).one[s]) : ''}`; }
    }
  }
  return { worst, free, bend, jump, bent };
}
const say = (id: string, r: Awaited<ReturnType<typeof lap>>): void => { if (SHOW) console.log(id.padEnd(13), Object.entries(r.worst).filter(([, v]) => v.n).map(([k, v]) => `${k}: palm ${mm(v.palm)} tips ${mm(v.tips)} thumb ${mm(v.thumb)} deep ${mm(v.deep)} (${v.at})`).join(' | '), `free ${r.free} wrist ${r.bend.toFixed(0)} (${r.bent}) jump ${mm(r.jump)}`); };
function judge(id: string, r: Awaited<ReturnType<typeof lap>>): void {
  const { holds, moves, away, shifts } = r.worst; assert.ok(holds.palm < 0.015 && holds.tips < 0.01 && holds.thumb < 0.01, `${id}: a hand that holds lies off the rim: palm ${mm(holds.palm)} tips ${mm(holds.tips)} thumb ${mm(holds.thumb)} mm`);
  for (const [k, v] of Object.entries(r.worst)) if (v.n) assert.ok(v.deep > (k === 'away' ? -0.005 : -0.003), `${id}: a hand that ${k} is ${mm(-v.deep)} mm inside what it holds, ${v.at}`);
  if (moves.n) assert.ok(moves.palm < 0.015, `${id}: a hand that moves on leaves the rim by ${mm(moves.palm)} mm`); if (index[id].data.lever) assert.ok(shifts.n > 100 && away.n > 100 && shifts.palm < 0.015 && shifts.tips < 0.01, `${id}: the hand does not close on the lever: palm ${mm(shifts.palm)} tips ${mm(shifts.tips)} mm, ${shifts.n} pictures`);
}

describe('hands', () => {
  test('drivers hold the wheel of every car over a whole lap, and close on its gear lever', async () => {
    for (const id of cars) { const m = await arm(index[id].needs.find((n: string) => n.startsWith('arms_'))), e = index[id].data.points.eye_driver, limbs = (['left', 'right'] as const).map((side, k) => { const a = new Arm(m, side); return { limb: new Limb(a.bones, side), from: new Vector3(e[0] + (k ? 0.19 : -0.19), e[1] - 0.25, e[2] + 0.12), pole: new Vector3(k ? 0.5 : -0.5, -1, 0.1) }; }), r = await lap(id, skinOf(m), limbs); say(id, r); judge(id, r); assert.ok(r.jump < 0.09, `${id}: a hand jumps ${mm(r.jump)} mm in one picture`); }
  });
  test('so do the figures of other drivers, whose hands may be smaller', async () => {
    const seen = new Set<string>(); for (const id of cars) for (const n of index[id].needs as string[]) { if (index[n]?.kind !== 'crew') continue; const f = await figure(n), skin = handsOf(f), key = `${skin.kind} ${index[id].data.steering.radius}`; if (seen.has(key)) continue; seen.add(key); const r = await lap(id, skin, null); say(`${n} ${id}`, r); judge(id, r); }
  });
  test('a rider has both hands round the grips, and turns the throttle with the right one', async () => {
    for (const id of Object.keys(index).filter((k) => index[k].data?.grips)) for (const n of (index[id].needs as string[]).filter((k) => index[k]?.kind === 'crew')) {
      const f = await figure(n), g = index[id].data.grips, eye = index[id].data.crewAt ?? index[id].data.points.eye_driver, s = new Sitter({ ...f, material: new MeshStandardMaterial() }), skin = handsOf(f), bar = new Hold(skin, rod(g.r, g.half)), bars = barAt(g).premultiply(new Matrix4().makeTranslation(-eye[0], -eye[1], -eye[2])).invert(), was = new Quaternion();
      for (const gas of [0, 1]) { s.ride(g, eye, gas); s.mesh.updateMatrixWorld(true); for (const side of ['left', 'right']) { const hand = s.mesh.skeleton.bones.find((b) => b.name === side + 'Hand')!, M = hand.matrixWorld.clone(); if (side === 'left') mirrored(M, M); bar.hand.copy(M.premultiply(bars)); const q = bar.measure(onBar(skin, g.r, g.half).closed); assert.ok(q.palm < 0.004 && Math.max(...q.tips) < 0.004 && q.thumb < 0.006 && q.deep > -0.003, `${id}, ${side} hand: ${JSON.stringify(q)}`); if (side === 'right') { const turned = was.angleTo(hand.getWorldQuaternion(new Quaternion())); if (gas) assert.ok(turned > 0.3, `the throttle hand turns by ${turned.toFixed(2)}`); else hand.getWorldQuaternion(was); } } }
    }
  });
  test('the bones of a figure really are where its hands should be, on both sides of the road', async () => {
    for (const id of ['coupe_jp', 'sedan_us', 'truck_jp', 'bus_city']) { const d = index[id].data, f = await figure(index[id].needs.find((n: string) => index[n]?.kind === 'crew')), w = wheelOf((await shapes(id)).get('steering')!, d.steering.at, d.steering.axis), h = new DriversHands(handsOf(f), w.rim, d.steering.at, d.steering.axis, 0, null), e = d.points.eye_driver, eye = new Vector3(e[0], e[1], e[2]), s = new Sitter({ ...f, material: new MeshStandardMaterial() }); h.feel((k, m) => s.wrist(k, m, e));
      for (const turn of [0, 0.6, -0.6]) { h.step(turn, 1 / 60, false, 1); s.drive(h, eye); s.mesh.updateMatrixWorld(true); for (const k of [0, 1] as const) { const b = s.mesh.skeleton.bones, name = k ? 'right' : 'left', at = (n: string): Vector3 => new Vector3().setFromMatrixPosition(b.find((q) => q.name === name + n)!.matrixWorld), hand = at('Hand').add(eye), off = hand.distanceTo(new Vector3().setFromMatrixPosition(h.hand[k])), elbow = at('LowerArm').add(eye), shoulder = at('UpperArm').add(eye); assert.ok(off < 0.001, `${id}: the ${name} hand is ${mm(off)} mm beside its place`); assert.ok(elbow.y < Math.max(shoulder.y, hand.y) && (k ? elbow.x > e[0] : elbow.x < e[0]), `${id}: an elbow points the wrong way`); assert.ok(shoulder.distanceTo(new Vector3((k ? 0.21 : -0.21) + e[0], e[1] - 0.26, e[2] + 0.12)) < 0.12, `${id}: an arm is torn from its shoulder`); } } }
  });
  test('nothing is worked out while a game runs: every hold is in the table, and the table is up to date', async () => {
    const left = [...known.keys()].filter((k) => !HOLDS[k]); assert.deepEqual(left, [], 'run node library/make/vehicles/holds.ts');
  });
});
