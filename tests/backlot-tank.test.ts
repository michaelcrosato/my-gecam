// The tank of BACKLOT: its lever makes the sea, the boat lies at her ropes or goes the length of the basin and no further, nothing of it moves for whoever is far away, and the Captain gives up the wheel.
import { onLot, playOn } from './backlot-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { motorpool } from '../games/backlot/motorpool.ts';

const lot = await onLot(['tank']), { g, l, s, d } = lot, w = l.spots.tank_desk.with.weather, { boat, water } = w, home = boat.position.clone(), here = (x: number, y: number, z: number): void => { g.player.warp(new Vector3(x, y, z), 0); }, go = (seconds: number, each?: () => void): void => { for (let i = 0; i < seconds * 60; i++) { s.step(); each?.(); } };
const swing = (seconds: number): number => { let lo = 9, hi = -9; go(seconds, () => { lo = Math.min(lo, boat.position.y); hi = Math.max(hi, boat.position.y); }); return hi - lo; };

test('CALM is flat, STORM throws her about at her ropes, and calm comes back', () => {
  here(56, 1, -44); w.sea = 0; go(6); assert.ok(swing(6) < 0.08, 'the sea is not calm'); w.sea = 2; go(24); const wild = swing(10); assert.ok(wild > 0.5, `she goes up and down by ${wild.toFixed(2)} m`); assert.ok(Math.hypot(boat.position.x - home.x, boat.position.z - home.z) < 2.6 && w.home, `her ropes have let her go: ${boat.position.distanceTo(home).toFixed(1)} m`); w.sea = 0; go(40); assert.ok(swing(6) < 0.12, 'it does not calm down');
});
test('cast off she goes from the wave machine to the far wall, never through one, and is not wrecked by it', () => {
  here(56, 1, -44); boat.moored = false; const at = [99, -99]; for (const [throttle, brake, seconds] of [[1, 0, 12], [0, 1, 24], [1, 0, 14]] as const) { boat.driver = { step(b: any) { b.controls = { steer: 0, throttle, brake }; } }; go(seconds, () => { at[0] = Math.min(at[0]!, boat.position.x); at[1] = Math.max(at[1]!, boat.position.x); assert.ok(boat.position.z < -46.9 && boat.position.z > -54.5, `she is at ${boat.position.x.toFixed(1)}, ${boat.position.z.toFixed(1)}: on the jetty or in the sky`); }); }
  assert.ok(at[0]! < 49.5 && at[1]! > 63 && at[0]! > 47.5 && at[1]! < 65.4, `from ${at[0]!.toFixed(1)} to ${at[1]!.toFixed(1)}`); assert.ok(!w.home); assert.ok(boat.damage < 0.2 && !boat.wrecked);
});
test('nobody near: the sea and the boat are not drawn, she is fetched back to her ropes, and stays there', () => {
  boat.driver = null; here(-44, 0, 60); go(1); assert.equal(water.object.visible, false); assert.equal(boat.object.visible, false); assert.ok(boat.moored && boat.position.distanceTo(home) < 0.5, 'nobody has fetched her'); here(56, 1, -44); go(0.2); assert.ok(water.object.visible && boat.object.visible);
});
test('the Captain gives the wheel to whoever wants it, steps aside, and plays no more until he has it back', async () => {
  const strict = d.strict; d.strict = false; motorpool(g, l, d); try {
    let got: any = null; const r = await playOn(lot, 'tank_helm', 0, (t, people) => { if (got || t < 2) return; const who = people[0] as any, was = boat.skipper === who; g.player.warp(l.spots.tank_helm.view, 270); const use = (g.player as any).uses.list.filter((u: any) => u.label === 'Take the wheel' && u.when(g.player)); use[0]?.use(g.player); got = { was, many: use.length, mine: g.player.vehicle === boat, his: boat.skipper !== null, apart: who.position.distanceTo(boat.helm), shut: d.closed('tank_helm') && d.closed('tank_seasick') }; });
    assert.ok(got, r.error ?? 'he never had the wheel'); assert.deepEqual({ ...got, apart: got.apart > 0.8 }, { was: true, many: 1, mine: true, his: false, apart: true, shut: true });
  } finally { d.strict = strict; }
});
