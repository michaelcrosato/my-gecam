// The body under the camera: shakes like the people who filmed the tapes we measured, and not at all when the player says so.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Euler, Vector3 } from 'three/webgpu';
import { BodyMotion, HOLDS, type HoldId } from '../engine/src/camera/motion.ts';
import { MODELS } from '../engine/src/camera/models.ts';

/** Spread of pan, tilt and roll in degrees and of their speed in degrees per second. The plain filter here keeps some of the slow drift that the measuring lab takes out, so pans read about half as much again. */
function film(hold: HoldId, o: { speed?: number; rough?: number; shake?: number; seed?: number; seconds?: number } = {}) {
  const m = new BodyMotion(HOLDS[hold], o.seed ?? 5), e = new Euler(0, 0, 0, 'YXZ'), at = new Vector3(), a: number[][] = [], n = 60 * (o.seconds ?? 60);
  m.shake = o.shake ?? 1;
  for (let i = -600; i < n; i++) { at.z -= (o.speed ?? 0) / 60; m.step(1 / 60, { position: at, speed: o.speed ?? 0, heading: 0, pitch: 0, crouch: 0, onGround: true, stress: 0, rough: o.rough }); if (i >= 0) { e.setFromQuaternion(m.quaternion, 'YXZ'); a.push([e.y, e.x, e.z].map((v) => v * 57.29578)); } }
  const slow = 1 - Math.exp(-2 * Math.PI * 0.5 / 60), out = { shake: [0, 0, 0], speed: [0, 0, 0], last: a.at(-1)! };
  for (let k = 0; k < 3; k++) { let f = a[0][k], b = f, s2 = 0, v2 = 0, p = 0; for (let i = 1; i < a.length; i++) { f += (a[i][k] - f) * slow; b += (f - b) * slow; const q = a[i][k] - b; if (i > 120) { s2 += q * q; v2 += ((q - p) * 60) ** 2; } p = q; } out.shake[k] = Math.sqrt(s2 / (a.length - 121)); out.speed[k] = Math.sqrt(v2 / (a.length - 121)); }
  return out;
}
const between = (v: number, lo: number, hi: number, what: string) => assert.ok(v >= lo && v <= hi, `${what}: ${v.toFixed(2)}, real tapes ${lo} to ${hi}`);

describe('camera in human hands', () => {
  test('standing still: a third to half a degree, about two degrees a second', () => { const r = film('hand'); between(r.shake[0], 0.2, 1.5, 'pan'); between(r.shake[1], 0.15, 0.7, 'tilt'); between(r.speed[1], 1.2, 4.5, 'tilt speed'); });
  test('walking through a wood: one to three degrees', () => { const r = film('hand', { speed: 1.4, rough: 1 }); between(r.shake[0], 0.8, 4.5, 'pan'); between(r.shake[1], 0.8, 3, 'tilt'); between(r.speed[0], 5, 17, 'pan speed'); });
  test('a smooth floor shakes less than a forest floor', () => assert.ok(film('hand', { speed: 1.4, rough: 0.1 }).shake[1] < film('hand', { speed: 1.4, rough: 1 }).shake[1] * 0.75));
  test('a tripod is almost still', () => assert.ok(film('tripod').shake[0] < 0.1));
  test('shake 0 keeps the picture steady, whatever the legs do', () => { const r = film('hand', { speed: 4.6, shake: 0 }); assert.ok(Math.max(...r.shake) < 0.001, r.shake.join()); });
  test('the same seed moves the same way', () => { assert.deepEqual(film('hand', { speed: 2, seconds: 5 }).last, film('hand', { speed: 2, seconds: 5 }).last); assert.notDeepEqual(film('hand', { seconds: 5, seed: 1 }).last, film('hand', { seconds: 5, seed: 2 }).last); });
});
test('every camera model is complete', () => { for (const [id, m] of Object.entries(MODELS) as [string, any][]) { assert.equal(m.id, id); assert.ok(m.about.length > 20); assert.ok(m.tape || m.film, `${id} records on nothing`); assert.ok(m.rate === (m.film ? 24 : 60)); } });
test('a shot is rated as an editor would', async () => {
  const { rate } = await import('../engine/src/camera/shot.ts'), good = { seen: true, x: 0.45, y: 0.3, size: 2.2, face: 0.9, steady: 0.95, lux: 400 }, at = (o: object) => rate({ ...good, ...o }).score;
  assert.ok(at({}) > 0.85, `${at({})}`); assert.equal(rate(good).kind, 'medium'); assert.equal(rate({ ...good, seen: false }).kind, null); assert.equal(at({ seen: false }), 0);
  for (const [why, o] of Object.entries({ 'his back': { face: -1 }, 'at the edge': { x: 0.97 }, 'far away': { size: 0.15 }, 'smeared': { steady: 0 }, 'in the dark': { lux: 0.05 }, 'head cut off': { y: 0.01 } })) assert.ok(at(o) < at({}) * 0.72, `${why}: ${at(o).toFixed(2)}`);
});
