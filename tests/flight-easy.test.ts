// The gentle setting in the hands of people who have never flown. No autopilots here: keys that are on or off, too late, too long, and then let go of.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { Air } from '../engine/src/vehicles/flight-air.ts';
import type { Runway } from '../engine/src/vehicles/flight-easy.ts';
import { HeliFlight } from '../engine/src/vehicles/flight-heli.ts';
import { Guide } from '../engine/src/vehicles/flight-guide.ts';
import { AIRFRAMES, ROTORCRAFT } from '../engine/src/vehicles/flight-types.ts';
import { beginner, flown, over } from './flight-beginner.ts';

const D = 180 / Math.PI, flat = () => 0, turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** In level flight at a share of its cruising speed, trimmed. */
function flying(id: string, land: (x: number, z: number) => number, y: number, speed = 1) { const k = over(id, land), S = k.f.spec.speeds; k.f.place(0, y, 0, 0, S.cruise * speed); k.f.sticks.throttle = k.f.spec.cruise * speed; return { ...k, run(s: number, each?: (t: number) => void) { for (let i = 0; i < s * 60; i++) { each?.(i / 60); k.tick(); } return k.f; } }; }
const climb = (f: { now: { sink: number; tas: number } }) => Math.asin(-f.now.sink / f.now.tas) * D;

describe('people who have never flown', () => {
  for (const id of ['bush_plane', 'trainer', 'twin_prop']) test(`${id}: of 40 who follow the needle at least 36 come down on their wheels at the next strip, 4 km up the valley`, () => {
    const all = Array.from({ length: 40 }, (_, i) => beginner(id, i + 1)), there = all.filter((r) => r.end === 'there'), hard = there.filter((r) => r.touch > 3.3);
    assert.ok(there.length >= 36, `${there.length} of 40; the others: ${all.filter((r) => r.end !== 'there').map((r) => `${r.end}, ${r.how}`).join(' | ')}`); assert.ok(hard.length <= 2, `${hard.length} came down hard`);
  });
  test('a needle that points at the middle of the strip brings them in crosswise, the guide brings them in line', () => { const n = (guide: boolean) => Array.from({ length: 12 }, (_, i) => beginner('bush_plane', i + 1, { guide })).filter((r) => r.end === 'there').length, [led, not] = [n(true), n(false)]; assert.ok(led >= 11 && not <= 6, `${led} and ${not} of 12`); });
  test('they arrive as well with wings that level out by themselves', () => { const all = Array.from({ length: 16 }, (_, i) => beginner('bush_plane', i + 1, { levels: true })), n = all.filter((r) => r.end === 'there').length; assert.ok(n >= 14, `${n} of 16`); });
  for (const id of Object.keys(AIRFRAMES)) test(`${id}: full power, a pull or none, then hands off for a minute: it never touches the ground again`, () => {
    for (const load of [0.3, 1, 1.35]) for (const [wind, to] of [[0, 0], [11, 0], [9, 70], [9, 180]]) for (const pull of [0, 1.2, 2.5]) {
      const { f, tick } = over(id, flat, { load, wind, to, seed: 1 + load * 10 + to }), how = `${load} of the usual load, wind ${wind} to ${to}, pulled ${pull} s`; f.place(0, 0, 0, 0); f.sticks.throttle = 1; let up = 0, since = 0, bank = 0, tail = 0;
      for (let t = 0; t < 200 && (!up || t < up + 60); t += 1 / 60) { if (!since && f.now.cas > f.spec.speeds.off) since = t; f.sticks.pitch = since && t < since + pull ? 1 : 0; tick(); if (!up && f.aloft > 1) up = t; for (const e of f.knocks) { if (e.kind !== 'touch') tail = Math.max(tail, e.speed); assert.ok(!up, `${how}: ${e.kind} of the ${e.part} ${(t - up).toFixed(0)} s after lift-off`); } if (up) bank = Math.max(bank, Math.abs(f.now.bank)); }
      assert.ok(up && f.now.height > 90 && bank < 20 && !tail, `${how}: ${f.now.height.toFixed(0)} m up after a minute, banked ${bank.toFixed(0)}, scraped at ${tail.toFixed(1)}`);
    }
  });
});

describe('the stick let go', () => {
  for (const id of ['bush_plane', 'trainer', 'twin_prop']) for (const way of [1, -1]) test(`${id}: it keeps ${way > 0 ? 'climbing' : 'coming down'} as it did, whatever the throttle does`, () => {
    const k = flying(id, flat, 900), f = k.f; k.run(4); k.run(0.7, () => { f.sticks.pitch = way; }); f.sticks.pitch = 0; k.run(4); const set = climb(f); assert.ok(set * way > 1.2, `${set.toFixed(1)} degrees after the stick was held for 0.7 s`);
    f.sticks.throttle += way * 0.15; k.run(14); assert.ok(Math.abs(climb(f) - set) < 1.3, `${set.toFixed(1)} degrees, then ${climb(f).toFixed(1)}`);
  });
  test('small banks come back by themselves, larger ones stay', () => {
    const k = flying('bush_plane', flat, 900), f = k.f; k.run(3); k.run(0.25, () => { f.sticks.roll = 1; }); f.sticks.roll = 0; let most = 0; k.run(4, () => { most = Math.max(most, Math.abs(f.now.bank)); }); assert.ok(most > 3 && most < 16 && Math.abs(f.now.bank) < 2, `a tap banked it ${most.toFixed(0)} degrees, four seconds later ${f.now.bank.toFixed(0)}`);
    k.run(0.9, () => { f.sticks.roll = 1; }); f.sticks.roll = 0; k.run(1.5); const bank = f.now.bank, y = f.position.y; k.run(12); assert.ok(bank > 22 && Math.abs(f.now.bank - bank) < 5, `banked ${bank.toFixed(0)}, twelve seconds later ${f.now.bank.toFixed(0)}`); assert.ok(Math.abs(f.position.y - y) < 25, `and ${(f.position.y - y).toFixed(0)} m higher`);
  });
  test('with `levels` a turn ends when the stick is let go', () => { for (const id of ['bush_plane', 'twin_prop', 'jet_fighter']) { const k = flying(id, flat, 900), f = k.f; f.easy.levels = true; k.run(3); k.run(1.2, () => { f.sticks.roll = 1; }); f.sticks.roll = 0; const most = Math.abs(f.now.bank); k.run(3); const h = f.now.heading; k.run(4); assert.ok(most > 20 && Math.abs(f.now.bank) < 3 && turn(f.now.heading, h) < 3, `${id}: banked ${most.toFixed(0)}, then ${f.now.bank.toFixed(0)}`); } });
  test('the pedals alone turn it as well, leaned over like a turn with the stick', () => { for (const id of ['bush_plane', 'trainer', 'twin_prop']) for (const way of [1, -1]) { const k = flying(id, flat, 900), f = k.f; k.run(4); const was = f.now.heading, y = f.position.y; k.run(6, () => { f.sticks.yaw = way; }); f.sticks.yaw = 0; const turned = (((f.now.heading - was + 540) % 360) - 180) * way; assert.ok(turned > 25 && f.now.bank * way > 12 && Math.abs(f.position.y - y) < 40, `${id}: turned ${turned.toFixed(0)}, banked ${f.now.bank.toFixed(0)}, ${(f.position.y - y).toFixed(0)} m higher`); } });
  test('a tap of a key is a small correction', () => { for (const id of ['bush_plane', 'twin_prop', 'jet_fighter']) { const k = flying(id, flat, 900), f = k.f; k.run(4); const was = climb(f); k.run(0.15, () => { f.sticks.pitch = 1; }); f.sticks.pitch = 0; k.run(2.5); const more = climb(f) - was; assert.ok(more > 0.1 && more < 3, `${id}: ${more.toFixed(1)} degrees`); k.run(0.15, () => { f.sticks.roll = 1; }); f.sticks.roll = 0; let bank = 0; k.run(1.5, () => { bank = Math.max(bank, Math.abs(f.now.bank)); }); assert.ok(bank > 1 && bank < 15, `${id}: banked ${bank.toFixed(0)}`); } });
});

describe('the land', () => {
  const rising = (_: number, z: number) => Math.max(0, -z - 600) * 0.045;
  test('it does not sink into rising ground; the stick brings it down to the grass, and into it only when held', () => {
    for (const id of ['bush_plane', 'trainer', 'twin_prop']) { const k = flying(id, rising, 40), f = k.f; let low = 1e9; k.run(40, () => { low = Math.min(low, f.now.height); }); assert.ok(low > 5, `${id}: ${low.toFixed(1)} m over the ground with nobody touching the stick`); }
    const k = flying('bush_plane', flat, 40), f = k.f; let low = 1e9, hit = 0; f.sticks.pitch = -0.4; k.run(12, () => { low = Math.min(low, f.now.height); }); assert.ok(low > 10, `leaning on the stick: ${low.toFixed(1)} m`); f.sticks.pitch = -1; k.run(8, () => { low = Math.min(low, f.now.height); for (const e of f.knocks) hit = e.speed; }); assert.ok(low < 8 && low > 2 && !hit, `pushed for eight seconds: ${low.toFixed(1)} m`);
    k.run(12, () => { for (const e of f.knocks) hit ||= e.speed; }); assert.ok(hit > 0, 'whoever pushes on gets his way');
  });
  test('with `lands` off it does not find the strip by itself, and still touches softly', () => {
    const run = (lands: boolean) => { const k = over('bush_plane', flat), f = k.f, at = { x: 0, z: 0, on: false, speed: 9 }; f.runways = [{ ax: 0, ay: 0, az: -900, dx: 0, dz: -1, length: 620 }]; f.easy.lands = lands; f.place(120, 100, 0, 12, 40); f.sticks.throttle = 0; for (let i = 0; i < 60 * 60 && !f.onGround; i++) { k.tick(); for (const e of f.knocks) if (e.kind === 'touch' && at.speed === 9) Object.assign(at, { x: f.position.x, z: f.position.z, speed: e.speed, on: Math.abs(f.position.x) < 13 && f.position.z < -895 }); } return at; };
    const by = run(true), alone = run(false); assert.ok(by.on, `helped it touched ${by.x.toFixed(0)} m beside the middle, ${(-900 - by.z).toFixed(0)} m behind the beginning`); assert.ok(!alone.on && alone.x > 60 && alone.speed < 2, `alone it touched ${alone.x.toFixed(0)} m beside it, at ${alone.speed.toFixed(1)} m/s`);
  });
  test('it lands anywhere once the throttle is closed', () => { const k = flying('bush_plane', flat, 30, 0.8), f = k.f; f.sticks.throttle = 0; let hit = 0; k.run(60, () => { for (const e of f.knocks) hit ||= e.speed; }); assert.ok(hit > 0 && hit < 2 && f.damage === 0 && f.now.ground < 1, `touched at ${hit.toFixed(1)} m/s, ${f.now.ground.toFixed(0)} m/s a minute later`); });
  test('jabs towards a slope do not steer it in there; who holds the stick over for longer gets his way', () => {
    const side = (x: number) => Math.min(600, Math.max(0, x - 260) * 0.9), k = flying('bush_plane', side, 90), f = k.f; let low = 1e9; k.run(45, (t) => { f.sticks.roll = t % 1 < 0.5 ? 0.8 : 0; low = Math.min(low, f.now.height); }); assert.ok(low > 8 && !f.wrecked, `${low.toFixed(0)} m over the slope`);
    const q = flying('bush_plane', side, 90); q.run(25, () => { q.f.sticks.roll = 0.7; }); assert.ok(q.f.position.x > 200, 'the help keeps him from flying there at all');
  });
  test('it turns from a slope it cannot climb, unless somebody steers into it', () => {
    const wall = (x: number, z: number) => Math.min(700, Math.max(0, -z - 1500 + x * 0.35) * 0.9); // rises at 42 degrees, further away on the left
    for (const id of ['bush_plane', 'trainer', 'twin_prop']) { const k = flying(id, wall, 90), f = k.f; let low = 1e9; k.run(60, () => { low = Math.min(low, f.now.height); }); assert.ok(low > 8 && !f.wrecked && turn(f.now.heading, 0) > 40, `${id}: ${low.toFixed(0)} m over the ground at the lowest, heading ${f.now.heading.toFixed(0)}`); }
  });
  test('under a bridge there is room, on a hill of the same height there is none', () => {
    for (const bridge of [true, false]) { const k = flying('bush_plane', flat, 32), f = k.f; f.ground = (_x, z, from) => ({ y: z < -900 && z > -914 && (from > 62 || !bridge) ? 60 : 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' }); f.open = (_x, y) => bridge && y < 55; let high = 0, near = 1e9; k.run(22, () => { if (f.position.z > -930) high = Math.max(high, f.position.y); if (f.position.z < -890 && f.position.z > -924) near = Math.min(near, Math.abs(f.position.y - 60)); }); if (bridge) assert.ok(high < 36 && f.position.z < -930, `it went ${high.toFixed(0)} m up and got as far as ${(-f.position.z).toFixed(0)} m`); else assert.ok(near > 4 && f.damage === 0, `${near.toFixed(0)} m from the top of the hill`); }
  });
  test('the helicopter climbs over a hill and stops in front of a wall, and the lever in the middle holds its height', () => {
    for (const [name, land] of [['hill', (_: number, z: number) => 60 * Math.exp(-(((z + 700) / 260) ** 2))], ['wall', (_: number, z: number) => Math.min(400, Math.max(0, -z - 700) * 1.6)]] as const) {
      const air = new Air({ wind: () => ({ speed: 0, heading: 0 }), weather: () => 'clear', ground: land, temperature: () => 12, sun: () => 0 }, 3), f = new HeliFlight(ROTORCRAFT.helicopter, air, (x, z) => { const s = (land(x, z - 1) - land(x, z + 1)) / 2, l = Math.hypot(1, s); return { y: land(x, z), normal: { x: 0, y: 1 / l, z: -s / l }, surface: 'grass' }; }); f.place(0, 30, 0, 0, 38); let low = 1e9; for (let i = 0; i < 60 * 45; i++) { air.step(1 / 60); f.step(1 / 60); low = Math.min(low, f.now.height); } assert.ok(low > 3.5 && f.damage === 0, `${name}: ${low.toFixed(1)} m over the ground`);
    }
  });
});

describe('a strip in front', () => {
  const strip: Runway = { ax: 0, ay: 0, az: 0, dx: 0, dz: -1, length: 700 };
  for (const id of ['bush_plane', 'trainer', 'crop_duster', 'twin_prop']) test(`${id}: beside its line, throttle back, hands off: it turns onto it, glides to where it begins, touches softly and stops in the middle`, () => {
    for (const side of [-90, 60]) { const { f, tick } = over(id, flat, { wind: 3, to: 60 }), S = f.spec.speeds, far = 1500 * (S.approach / 40); f.runways = [strip]; f.place(side, far * 0.085, far, 12 * Math.sign(-side), S.approach * 1.25); f.sticks.flaps = 2; f.surfaces.flaps = f.spec.flaps.notches[2]; f.sticks.throttle = 0.22; let hit = 0, at = 0;
      for (let t = 0; t < 150; t += 1 / 60) { if (f.position.z < 60) f.sticks.throttle = Math.max(0, f.sticks.throttle - 0.01); tick(); for (const e of f.knocks) if (!hit) { hit = e.kind === 'touch' ? e.speed : 99; at = -f.position.z; } if (hit && f.now.ground < 0.5) break; }
      const how = `from ${side} m beside: touched at ${hit.toFixed(1)} m/s after ${at.toFixed(0)} m, stands ${(-f.position.z).toFixed(0)} m along, ${f.position.x.toFixed(0)} beside`; assert.ok(hit > 0 && hit < 2 && at > -40 && at < 420, how); assert.ok(-f.position.z < 720 && Math.abs(f.position.x) < 12 && f.damage === 0 && f.now.ground < 0.5, how); }
  });
  test('level with the stick let go, in line with a strip: once the power goes back it gives up its height and comes down to where the strip begins', () => {
    for (const id of ['bush_plane', 'trainer', 'crop_duster', 'twin_prop']) for (const after of [2, 6]) {
      const { f, tick } = over(id, flat), S = f.spec.speeds, far = 1500 * (S.approach / 40), run = (s: number) => { for (let i = 0; i < s * 60; i++) tick(); }; f.runways = [strip]; f.place(0, far * 0.085, far, 0, S.approach * 1.2); f.sticks.flaps = 1; f.sticks.throttle = 0.66; run(after);
      const high = f.position.y; assert.ok(high > far * 0.085 - 12, `${id}: with that much power nobody is brought down, and it is ${high.toFixed(0)} m up`); f.sticks.throttle = 0.42; let t = 0; while (f.position.z > 0 && !f.onGround && t++ < 60 * 60) tick();
      assert.ok(f.position.y < 16 && f.position.z < 60 && f.damage === 0, `${id}, power back after ${after} s: ${f.position.y.toFixed(0)} m up when the strip begins (${high.toFixed(0)} before), ${f.position.z.toFixed(0)} m before it`);
    }
  });
  test('it takes over only where it can still turn onto the line; from further to the side the turn is left to whoever steers', () => {
    const bank = (x: number) => { const { f, tick } = over('bush_plane', flat), run = (s: number, each?: () => void) => { for (let i = 0; i < s * 60; i++) { each?.(); tick(); } }; f.runways = [strip]; f.place(x, 120, 900, 30, 44); f.sticks.throttle = 0.4; run(3); run(1.2, () => { f.sticks.roll = -1; }); f.sticks.roll = 0; run(4); return f.now.bank; };
    const far = bank(-640), near = bank(-320); assert.ok(far < -20, `640 m beside the line his turn to the left was taken from him: banked ${far.toFixed(0)} degrees four seconds after a press of one`); assert.ok(near > -8, `320 m beside it nobody helps: ${near.toFixed(0)}`);
  });
  test('too low before a strip on a shelf, full power, hands off: it flies up to the strip and is not turned away from the slope below it', () => {
    for (const id of ['bush_plane', 'trainer', 'twin_prop']) for (const high of [70, 45]) {
      const shelf = (x: number, z: number) => 60 * Math.min(1, Math.max(0, (-z - 150) / 480)) + Math.max(0, Math.abs(x) - 60) * 0.12, { f, tick } = over(id, shelf), at: Runway = { ax: 0, ay: 60, az: -660, dx: 0, dz: -1, length: 500 }; f.runways = [at]; f.place(0, high, 100, 0, f.spec.speeds.approach); f.sticks.flaps = 3; f.surfaces.flaps = f.spec.flaps.notches.at(-1)!; f.sticks.throttle = 0.15; let off = 0;
      for (let t = 0; t < 45 && f.position.z > at.az && !f.wrecked; t += 1 / 60) { if (t > 4) f.sticks.throttle = Math.min(1, f.sticks.throttle + 0.01); tick(); off = Math.max(off, Math.min(f.now.heading, 360 - f.now.heading)); }
      assert.ok(!f.wrecked && f.position.z <= at.az && Math.abs(f.position.x) < 25 && f.position.y < 85, `${id} from ${high} m: ${f.position.z.toFixed(0)} of ${at.az} m, ${f.position.x.toFixed(0)} beside, ${(f.position.y - 60).toFixed(0)} above it, turned ${off.toFixed(0)} degrees on the way`);
    }
  });
  test('`low` is said in time where the air falls, while there is height left, and never on a good way down', () => {
    const said = (throttle: number, falls: number) => {
      const { f, tick } = over('bush_plane', flat), route = { length: 500, closed: false, at: (d: number, e = 0) => ({ point: new Vector3(e, 0, -1000 - d), heading: 0, bank: 0, curve: 0 }) } as any, air = f.air, as = air.at.bind(air); air.at = (...q) => { const o = as(...q); o.y -= falls; return o; };
      f.runways = [{ ax: 0, ay: 0, az: -1000, dx: 0, dz: -1, length: 500 }]; f.place(0, 105, 0, 0, f.spec.speeds.approach * 1.05); f.sticks.flaps = 3; f.surfaces.flaps = f.spec.flaps.notches.at(-1)!; f.sticks.throttle = throttle; const way = new Guide(flown(f, air, flat), route, false);
      for (let t = 0; t < 60 && !f.onGround; t += 1 / 60) { way.step(1 / 60); tick(); if (way.say) return `${way.say} at ${f.position.y.toFixed(0)}`; } return 'nothing';
    };
    const [good, idle, falling] = [said(0.3, 0), said(0, 0), said(0, 3.5)]; assert.equal(good, 'nothing'); for (const [w, least] of [[idle, 40], [falling, 60]] as const) assert.ok(w.startsWith('low') && +w.split(' ')[2] > least, `${w} m, wanted low above ${least}`);
  });
  test('on the way down the flaps come out by themselves, one after the other, and stay as they are once somebody has worked them', () => {
    const { f, tick } = over('bush_plane', flat), run = (s: number, each?: () => void) => { for (let i = 0; i < s * 60; i++) { each?.(); tick(); } }; f.runways = [strip]; f.place(0, 130, 1500, 0, 50); f.sticks.throttle = 0.2; const steps: number[] = []; run(30, () => { if (f.sticks.flaps !== steps.at(-1)) steps.push(f.sticks.flaps); }); assert.deepEqual(steps, [0, 1, 2, 3]);
    f.place(0, 130, 1500, 0, 50); f.sticks.flaps = 0; f.surfaces.flaps = 0; f.sticks.throttle = 0.2; run(1); f.sticks.flaps = 1; run(28); assert.equal(f.sticks.flaps, 1, 'he wanted one notch'); f.place(0, 130, 1500, 0, 50); f.sticks.flaps = 0; f.sticks.throttle = 0.2; f.sticks.steady = true; run(12); assert.equal(f.sticks.flaps, 0, 'a pilot works them himself');
  });
  test('flaps somebody has forgotten go in while it climbs away, folded wheels come out before the landing, and who folds them all the same is left to it', () => {
    for (const id of ['twin_prop', 'jet_fighter']) { const { f, tick } = over(id, flat), S = f.spec.speeds, run = (s: number) => { for (let i = 0; i < s * 60; i++) tick(); }; f.place(0, 0, 0, 0); f.sticks.throttle = 1; f.sticks.flaps = 2; run(70); assert.equal(f.sticks.flaps, 0, id);
      f.place(0, 200, 0, 0, S.approach * 1.4); f.sticks.wheels = false; f.surfaces.wheels = 0; f.sticks.throttle = 0.3; run(8); assert.ok(f.sticks.wheels && f.surfaces.wheels > 0.95, `${id}: the wheels stay in`); f.sticks.wheels = false; run(3); assert.ok(!f.sticks.wheels, `${id}: it does not leave them to the pilot`); }
  });
});

test('what works the stick at every moment is left alone: pilots, autopilots and experts fly as before', () => {
  for (const id of ['bush_plane', 'twin_prop']) { const k = flying(id, flat, 60), f = k.f; f.sticks.steady = true; f.sticks.pitch = -0.5; let hit = 0; k.run(14, () => { for (const e of f.knocks) hit ||= e.speed; }); assert.ok(hit > 0, `${id}: the help held a pilot off the ground`); }
  const k = flying('bush_plane', flat, 60), f = k.f; f.assist = 'expert'; f.sticks.pitch = -0.4; let hit = 0; k.run(14, () => { for (const e of f.knocks) hit ||= e.speed; }); assert.ok(hit > 0, 'the help held an expert off the ground');
});
