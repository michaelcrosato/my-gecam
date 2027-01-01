// Something that hunts in the dark: a wood of posts at night, and a player with and without a light.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import type { Random } from '../engine/src/core/random.ts';
import { Lamp } from '../engine/src/light/lamps.ts';
import type { StalkOptions } from '../engine/src/people/stalk.ts';
import { Beam } from '../engine/src/action/torch.ts';
import { toward } from '../engine/src/people/lurk.ts';
import { DT, field, flat, type Lab, lab, load, mat, same, slab, V } from './people-lab.ts';

before(load);

const SOUND = /^(creature_(growl|breath|scream)|twig_snap|branch_snap|crawl_brush)$/, WARNS = /growl|scream|snap/;
interface Wood extends Lab { me: any; heard: { id: string; t: number }[]; go(seconds: number, each?: () => void): void; walk(): void }
/** Trunks on dry leaves, and a player who looks where he goes. `me.way` is where to. */
function wood(seed: number, o: { trunks?: number; surface?: string } = {}): Wood {
  const l = lab(seed) as Wood, g = l.g, r = g.rng.fork('wood') as Random, surface = o.surface ?? 'leaves', trunks: { x: number; z: number; R: number }[] = []; g.sky.night = true; g.world.remove(g.world.solids[0].owner);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(220, 1, 220), mat); floor.position.y = -0.5; g.world.add(floor, { surface });
  for (let i = 0; i < (o.trunks ?? 260); i++) { const x = r.range(-45, 45), z = r.range(-45, 45), R = r.range(0.14, 0.34); if (Math.hypot(x, z) < 1.2) continue; const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.15, 9, 8), mat); m.position.set(x, 4.5, z); g.world.add(m, { surface: 'wood' }); trunks.push({ x, z, R }); }
  const me = (l.me = g.player = { position: V(0, 0, 0), velocity: V(0, 0, 0), heading: 0, speed: 0, alive: true, mode: 'walk', crouching: false, fear: 0, torch: { on: true, battery: 1, drain: 0 }, surface, person: null, vehicle: null, head: V(0, 1.62, 0), chest: V(0, 1.25, 0), way: [] as THREE.Vector3[], pace: 1.75 }); g.made.set('player', me);
  const within = (p: THREE.Vector3, half: number, seen: boolean) => Math.abs((((Math.atan2(p.x - me.head.x, -(p.z - me.head.z)) * 180) / Math.PI - me.heading + 540) % 360) - 180) < half && (!seen || g.world.sees(me.head, p)), most = Math.tan(Math.PI / 6) * 1.6;
  g.cam = { lamp: false, nightShot: false, most: { x: most, y: 1.2 }, inFrame: (p: THREE.Vector3, q?: { seen?: boolean }) => (within(p, 30, q?.seen !== false) ? { x: 0.5, y: 0.5, size: 1 } : null), maySee: (p: THREE.Vector3, q?: { seen?: boolean }) => within(p, (Math.atan(most) * 180) / Math.PI, q?.seen !== false) }; // his own picture, and the widest anybody has
  l.heard = []; g.sound.play = (id: string) => { l.heard.push({ id, t: g.time }); return { stop() {} }; }; const has = g.assets.has.bind(g.assets); g.assets.has = (id: string) => SOUND.test(id) || has(id);
  l.walk = () => { if (!me.way.length) me.way = [V(r.range(-35, 35), 0, r.range(-35, 35))]; };
  l.go = (seconds, each) => l.run(seconds, () => {
    me.speed = 0; me.velocity.set(0, 0, 0); const t = me.way[0]; if (t && me.alive) { const x = t.x - me.position.x, z = t.z - me.position.z, d = Math.hypot(x, z), v = me.crouching ? 0.8 : me.pace; if (d < 0.25) me.way.shift(); else { me.speed = v; me.velocity.set((x / d) * v, 0, (z / d) * v); me.heading = (Math.atan2(x, -z) * 180) / Math.PI; me.position.addScaledVector(me.velocity, DT); const q = trunks.find((q) => flat(q, me.position) < q.R + 0.26); if (q) { const e = flat(q, me.position) || 1, k = (q.R + 0.27) / e; me.position.x = q.x + (me.position.x - q.x) * k; me.position.z = q.z + (me.position.z - q.z) * k; } } }
    const h = me.crouching ? 1 : 1.62; me.head.set(me.position.x, h, me.position.z); me.chest.set(me.position.x, h - 0.37, me.position.z); g.engine.eye.position.copy(me.head); me.fear = Math.max(0, me.fear - DT * 0.1); each?.(); });
  return l;
}
const hunter = (l: Wood, o: StalkOptions = {}) => { const p = l.people.add('creature_tall', { at: [0, 40] }), hunt = p.stalk(l.me, o), told: string[] = []; for (const e of ['seen', 'near', 'hunt', 'lost', 'caught'] as const) hunt.on(e, () => told.push(e)); return { p, hunt, told }; };

describe('something hunts', () => {
  test('comes nearer in stages, stands still while it is looked at, and is somewhere else when he looks away', () => {
    let near = 0, seen = 0, moves = 0, looked = 0; for (let seed = 1; seed <= 10; seed++) {
      const l = wood(seed), { p, hunt, told } = hunter(l), was = p.position.clone(); let first = 0, least = 99, time = 0; assert.equal(hunt.distance, Infinity); assert.ok(!p.object.visible);
      l.go(70, () => { l.walk(); if (hunt.state === 'hunts') l.me.alive = false; if (!l.me.alive) return; if (hunt.state !== 'away' && !first) first = hunt.distance; least = Math.min(least, hunt.distance); time = hunt.seen ? time + DT : 0; if (time > 0.5) { looked++; if (p.speed > 0.4) moves++; } if (hunt.seen && p.object.visible) assert.ok(flat(p.position, was) < 0.5, `seed ${seed}: jumps ${flat(p.position, was).toFixed(1)} m before his eyes`); was.copy(p.position); });
      assert.ok(first > 15 && first < 34, `seed ${seed}: comes into being ${first.toFixed(1)} m away`); if (least < 10) near++; if (told.includes('seen')) seen++;
    }
    assert.ok(near >= 7, `came near in ${near} of 10 woods`); assert.ok(seen >= 6, `was seen in ${seen}`); assert.ok(looked > 100 && moves / looked < 0.08, `moves in ${((100 * moves) / looked).toFixed(0)} % of the time it is looked at`);
  });
  test('is heard at least two seconds before it can reach anybody, however it comes to a charge', () => {
    let caught = 0; for (let seed = 1; seed <= 24; seed++) {
      const l = wood(seed), { hunt } = hunter(l, { nerve: seed % 3 ? 'freezes' : 'charges', patience: (seed % 5) / 4, rest: 5 + (seed % 4) * 8, near: 3 + (seed % 6), speed: 4 + (seed % 5) }), r = l.g.rng.fork('how') as Random; let warned = NaN; hunt.on('lost', () => { warned = NaN; }); hunt.on('hunt', () => { warned = l.g.time; assert.ok(l.heard.some((h) => h.t > l.g.time - 0.05 && WARNS.test(h.id)), `seed ${seed}: charges without a sound`); });
      if (seed % 4 === 0) l.g.after(r.range(3, 30), () => hunt.charge()); hunt.on('caught', () => { caught++; assert.ok(l.g.time - warned >= 2, `seed ${seed}: caught ${(l.g.time - warned).toFixed(2)} s after the warning`); assert.ok(hunt.done && hunt.distance < 1.3); l.me.alive = false; });
      l.go(120, () => { if (r.chance(0.004)) l.me.torch.on = !l.me.torch.on; if (r.chance(0.003)) l.me.crouching = !l.me.crouching; if (r.chance(0.002)) l.me.pace = l.me.pace > 3 ? 1.75 : 4.6; if (r.chance(0.7)) l.walk(); });
    }
    assert.ok(caught > 12, `a player who does nothing about it is caught in ${caught} of 24 nights`);
  });
  test('loses who puts the light out, steps aside and keeps low; searches, gives up and comes back', () => {
    let saved = 0, back = 0, hid = 0; for (let seed = 1; seed <= 12; seed++) {
      const l = wood(seed), { hunt, told } = hunter(l, { patience: 0.1, rest: 12 }); let since = 0, gone = false; hunt.on('hunt', () => { since ||= l.g.time; });
      l.go(150, () => { const me = l.me; if (!since || gone) { me.crouching = false; if (!gone) l.walk(); return; } const t = l.g.time - since; me.torch.on = false; if (t > 0.7 && t < 0.72) { const h = ((me.heading + 90) * Math.PI) / 180; me.way = [V(me.position.x + Math.sin(h) * 5, 0, me.position.z - Math.cos(h) * 5)]; me.pace = 4.6; } if (t > 0.72 && !me.way.length) me.crouching = true; if (hunt.done) me.alive = false; if (t > 5 && hunt.state === 'away') { gone = true; saved++; assert.ok(told.includes('lost'), `seed ${seed}: ${told}`); told.length = 0; } });
      if (since) hid++; if (gone && told.length) back++;
    }
    assert.ok(hid >= 10 && saved >= hid - 3, `lost ${saved} of ${hid} who hid`); assert.ok(back >= saved - 3, `came back to ${back}`);
  });
  test('passes on the other side also whoever is only on his way to the side when it loses him; always, if the game wants that', () => {
    for (const misses of [0.9, 1]) { let far = 0, crossed = 0, clear = 0; for (let seed = 1; seed <= 30; seed++) {
      const l = wood(seed, { trunks: 0 }), { p, hunt } = hunter(l, { rest: 0, misses }), me = l.me; me.heading = 0; p.object.visible = true; p.position.set(0, 0, -24); let out = 0, side = 0, least = 99; hunt.charge();
      l.go(24, () => { if (hunt.state === 'hunts' && !out) out = l.g.time + 0.4; if (!out || l.g.time < out) return; me.torch.on = false; const t = l.g.time - out; if (t > 0.6 && t < 0.62) me.way = [V(2.2, 0, 0)]; me.crouching = t > 2.2; if (t > 2.4 && p.object.visible) least = Math.min(least, flat(p.position, me.position)); if (!side && p.object.visible && p.position.z > -0.6 && t > 2) side = p.position.x; });
      if (side) { crossed++; if (side < 0.4) far++; if (least > 2.6) clear++; }
    }
    assert.ok(crossed >= 20, `went past in ${crossed} of 30 nights`); assert.ok(far >= crossed * (misses === 1 ? 1 : 0.75), `on the side away from him in ${far} of ${crossed}, asked for ${misses}`); assert.ok(clear >= crossed * (misses === 1 ? 0.9 : 0.75), `with room between them in ${clear} of ${crossed}, asked for ${misses}`); }
  });
  test('goes by steps, by the ground under them, by light, and hardly by a dark body', () => {
    const knows = (o: { d: number; pace?: number; low?: boolean; lit?: boolean; surface?: string }) => { const l = wood(3, { trunks: 0, surface: o.surface }), { p, hunt } = hunter(l, { rest: 0 }), me = l.me; me.torch.on = !!o.lit; me.crouching = !!o.low; me.pace = o.pace ?? 1.75; l.go(0.05); p.position.set(0, 0, o.d); p.stop(); (hunt as any).trace = 5; if (o.pace || (o.low && o.pace !== 0)) me.way = [V(o.d, 0, 0)]; me.heading = 0; l.go(0.3); return (hunt as any).trace < 1; };
    for (const [what, o, yes] of [['running on leaves', { d: 34, pace: 4.6 }, true], ['running on carpet', { d: 34, pace: 4.6, surface: 'carpet' }, false], ['walking on leaves', { d: 13, pace: 1.75 }, true], ['walking on grass', { d: 13, pace: 1.75, surface: 'grass' }, false], ['creeping', { d: 7, low: true, pace: 0.8 }, false], ['a light', { d: 44, lit: true }, true], ['a dark body near by', { d: 2.5, pace: 0 }, true], ['a dark body', { d: 9, pace: 0 }, false]] as const) assert.equal(knows(o), yes, `${what}, ${o.d} m away`);
  });
  test('light is reckoned from where things stand now, not from the last picture', () => {
    const l = wood(1, { trunks: 0 }), { me, g } = l, hand = new THREE.Group(), at = (z: number) => l.people.lightAt(V(0, 1.3, z)), dark = at(40), later = () => { g.time += 1; };
    // The torch still hangs where a picture left it, three metres behind him, and shines at the back of his head from there.
    hand.name = 'torch light'; for (const [lm, angle] of [[127, 13], [85, 33], [259, 136]]) hand.add(new Lamp({ kind: 'spot', lm, angle })); hand.position.set(0, 1.62, 3); g.scene.add(hand); later();
    assert.ok(dark < 0.5); assert.equal(l.people.lightAt(me.head), dark, 'he stands in his own light'); assert.ok(at(-8) > 4 * dark, `${at(-8)} lux in front of him`); assert.equal(at(8), dark, 'behind him');
    me.heading = 180; assert.ok(at(8) > 4 * dark, 'he has turned round'); assert.equal(at(-8), dark); assert.equal(l.people.lightAt(V(0, 1.3, 8), me.head), dark, 'without his own'); me.torch.on = false; assert.equal(at(8), dark, 'put out');
    // The flash of a shot goes out picture by picture; a fire burns.
    const shot = new Lamp({ kind: 'bulb', lm: 150000 }), fire = new Lamp({ kind: 'bulb', lm: 2600 }); shot.brief = true; for (const q of [shot, fire]) q.position.set(0, 1.5, 4); g.scene.add(shot); later(); assert.equal(at(8), dark, 'a shot long ago'); g.scene.add(fire); later(); assert.ok(at(8) > 4 * dark, 'beside a fire');
  });
  test('has the nerve one gives it: flees from a look, or charges at once', () => {
    const met = (nerve: 'freezes' | 'flees' | 'charges', left = 60) => { const l = wood(2, { trunks: 0 }), { p, hunt, told } = hunter(l, { nerve, rest: 0 }), out: number[] = []; hunt.on('hunt', () => out.push(l.g.time)); l.go(0.1); (hunt as any).will = left; p.position.set(0, 0, -9); l.me.heading = 0; let off = 0; l.go(12, () => { if (hunt.state === 'hunts') l.me.alive = false; if (!off && l.g.time > 0.5 && p.speed > 1) off = l.g.time; }); return { told, first: out[0] ?? Infinity, state: hunt.state, off, patience: (hunt as any).will }; };
    const a = met('charges'), b = met('freezes', 0), c = met('flees'), d = met('freezes'); assert.ok(a.first < 1.5, `charges after ${a.first.toFixed(1)} s`); assert.ok(b.first > 2.5 && b.first < 9, `without patience it bears it for ${b.first.toFixed(1)} s`); assert.ok(c.first === Infinity && c.told.includes('seen'), `flees: ${c.told}`);
    assert.ok(d.first === Infinity && d.off > 2.5 && d.off < 9 && d.patience < 48, `with patience it draws back after ${d.off.toFixed(1)} s, which costs it some`);
  });
  test('he looks past it, but a wide window still shows it: it goes on foot, and vanishes only where nobody can see it', () => {
    for (const aside of [36, -36]) {
      const l = wood(2, { trunks: 0 }), { p, hunt } = hunter(l, { rest: 0 }), me = l.me; l.go(0.1); (hunt as any).will = 60; p.position.set(0, 0, -9); me.heading = 0; l.go(1); assert.ok((hunt as any).seen); assert.ok(p.speed < 0.1, 'looked at it does not stir');
      me.heading = aside; const was = p.position.clone(), t0 = l.g.time; let off = 0, may = true, went = 0;
      l.go(25, () => { const now = l.g.cam.maySee(V(p.position.x, 1.4, p.position.z)); if (may || now) { assert.ok(p.object.visible && flat(p.position, was) < 0.2, `it is gone ${(l.g.time - t0).toFixed(1)} s after he looked past it, and a wide window still shows it`); went += flat(p.position, was); } if (!off && p.speed > 1) off = l.g.time - t0; may = now; was.copy(p.position); });
      assert.ok(off > 1.8 && off < 4, `it goes after ${off.toFixed(1)} s`); assert.ok(went > 3, `${went.toFixed(1)} m on foot`); assert.ok((hunt as any).will > 20, 'and it costs him no patience');
    }
  });
  test('it hunts somebody the player films: before his lens it does not come out of nothing either, nor is it gone or somewhere else in the next picture', () => {
    let shown = 0; for (const night of [false, true]) for (let seed = 1; seed <= 5; seed++) {
      const l = wood(seed, { trunks: 90 }), g = l.g, me = l.me, r = g.rng.fork('scene') as Random; g.sky.night = night; g.sky.glow = night ? 0.2 : 0; me.torch.on = false; me.position.set(0, 0, 26); me.heading = 0; // by night with the light of a street lamp everywhere
      const norm = l.people.add('man_denim_jacket', { at: [0, 0], name: 'Norm' }), it = l.people.add('creature_tall', { at: [0, -40] }), hunt = it.stalk(norm, { rest: 5, patience: 0.4 }); let over = false, next = 0, there = it.object.visible; hunt.on('caught', () => { over = true; }); const was = it.position.clone(), full = (q: THREE.Vector3) => [0.4, 1.1, 1.8].some((y) => g.cam.inFrame(V(q.x, q.y + y, q.z), { seen: true }));
      l.go(60, () => { if (over) return; if ((next -= DT) < 0) { next = 12; norm.goTo([r.range(-12, 12), r.range(-14, 4)]); } const now = it.object.visible, at = it.position, say = `seed ${seed}${night ? ', by night' : ''}, ${flat(at, me.position).toFixed(0)} m before the lens, after ${g.time.toFixed(1)} s`; if (now && full(at)) shown += DT;
        if (now !== there) assert.ok(!full(now ? at : was), `${now ? 'comes out of nothing' : 'is gone'} in the middle of the picture: ${say}`); else if (now) assert.ok(flat(at, was) < 0.5 || !(full(was) || full(at)), `is somewhere else in the next picture: ${say}`); there = now; was.copy(at); });
    } assert.ok(shown > 20, `the lens has seen it for only ${shown.toFixed(0)} s`);
  });
  test('nor before the lens of whom it hunts: by day it steps out from behind a tree, at night it has been standing beside one when his light gets there', () => {
    const beside = { day: 0, night: 0 }; for (const night of [false, true]) for (let seed = 1; seed <= 8; seed++) {
      const l = wood(seed), g = l.g, me = l.me; g.sky.night = night; me.torch.on = night; const { p, hunt } = hunter(l, { rest: 4, patience: 0.9 }), was = p.position.clone(), out = (q: THREE.Vector3) => [0.4, 1.1, 1.8].filter((y) => g.cam.inFrame(V(q.x, q.y + y, q.z), { seen: true })).length, dark = (q: THREE.Vector3) => night && flat(q, me.position) > 18; let there = p.object.visible, over = false, stood = 0; hunt.on('caught', () => { over = true; });
      l.go(75, () => { if (over) return; l.walk(); const now = p.object.visible, at = p.position, say = `seed ${seed}, by ${night ? 'night' : 'day'}, after ${g.time.toFixed(1)} s, ${flat(at, me.position).toFixed(0)} m before him`; if (now && there && flat(at, was) > 0.5) assert.ok((!out(at) || dark(at)) && (!out(was) || dark(was)), `it is in the middle of the picture from one moment to the next: ${say}`); if (now !== there) { const q = now ? at : was; assert.ok(!out(q) || dark(q), `it ${now ? 'comes out of nothing' : 'is gone'}: ${say}`); }
        // How often it stands beside a tree a good way ahead of him, and he finds it there.
        stood = now && hunt.state === 'watches' && (hunt as any).seen && flat(at, me.position) > 16 ? stood + DT : 0; if (stood > 0.5 && stood < 0.5 + DT) beside[night ? 'night' : 'day']++; there = now; was.copy(at); });
    } assert.ok(beside.day >= 4 && beside.night >= 4, `it hardly shows itself any more: ${JSON.stringify(beside)}`);
  });
  test('nor does it before the second picture, which looks where he does not', () => {
    let shown = 0; for (let seed = 1; seed <= 6; seed++) {
      const l = wood(seed, { trunks: 60 }), g = l.g, me = l.me, eye = V(0, 1.6, 40); g.sky.night = false; me.torch.on = false; const into = (p: THREE.Vector3) => { const z = eye.z - p.z; return z > 0.1 && Math.abs(p.x - eye.x) < z * 0.6 && g.world.sees(eye, p); }; g.cam.insets = [{ eye: { position: eye }, maySee: into }]; // it stands south of him and looks north
      const it = l.people.add('creature_tall', { at: [0, -40] }), hunt = it.stalk(me, { rest: 4, patience: 0.4 }); let over = false, there = it.object.visible; hunt.on('caught', () => { over = true; }); const was = it.position.clone(), full = (q: THREE.Vector3) => [0.4, 1.1, 1.8].some((y) => into(V(q.x, q.y + y, q.z)));
      l.walk(); l.go(60, () => { if (over) return; l.walk(); const now = it.object.visible, at = it.position, say = `seed ${seed}, ${flat(at, eye).toFixed(0)} m before it, after ${g.time.toFixed(1)} s`; if (now && full(at)) shown += DT; if (now !== there) assert.ok(!full(now ? at : was), `${now ? 'comes out of nothing' : 'is gone'} in the second picture: ${say}`); else if (now) assert.ok(flat(at, was) < 0.5 || !(full(was) || full(at)), `is somewhere else in the next one: ${say}`); there = now; was.copy(at); });
    } assert.ok(shown > 5, `it has been in the second picture for only ${shown.toFixed(0)} s`);
  });
  test('says when it comes, once for each approach; a light left on shortens its patience as much as the game wants', () => {
    const first = (light: number, on = true) => { let sum = 0; for (let seed = 1; seed <= 6; seed++) { const l = wood(seed), { hunt } = hunter(l, { patience: 0.6, rest: 4, light }); l.me.torch.on = on; let came = 0, charged = 0; hunt.on('comes', () => { came ||= l.g.time; }); hunt.on('hunt', () => { charged ||= l.g.time; assert.ok(came, 'it has come before'); }); l.go(130, () => { if (charged) l.me.alive = false; }); sum += (charged || 130) - came; } return sum / 6; }, none = first(1), usual = first(2), dear = first(5);
    assert.ok(none > usual * 1.5 && usual > dear * 1.5, `charges ${none.toFixed(0)}, ${usual.toFixed(0)} and ${dear.toFixed(0)} s after it has come`); assert.ok(none > 55 && none < 95, `68 s of patience without a price: ${none.toFixed(0)}`);
    const l = wood(3), { hunt } = hunter(l, { patience: 0, rest: 5 }), log: string[] = []; for (const e of ['comes', 'hunt'] as const) hunt.on(e, () => log.push(e)); let was = hunt.state, times = 0; l.go(100, () => { l.walk(); l.me.torch.on = false; if (was === 'away' && hunt.state !== 'away') times++; was = hunt.state; if (hunt.done) hunt.leave(3); }); assert.equal(log.filter((e) => e === 'comes').length, times); assert.equal(log[0], 'comes'); assert.ok(times > 1);
  });
  /** A cottage of one room, 8 x 6 m, a locked door in the south, windows in three walls. As the buildings part would list it. */
  const cottage = (l: Wood) => {
    const w = l.g.world, wall = (x: number, y: number, z: number, a: number, b: number, c: number, surface = 'wood') => { const m = slab(x, y, z, a, b, c); w.add(m, { surface }); return m; }; let tried = 0;
    const run = (x0: number, x1: number, z: number, along: 'x' | 'z', gaps: [number, number][]) => { let at = x0; const piece = (a: number, b: number, y: number, h: number, s?: string) => (along === 'x' ? wall((a + b) / 2, y, z, b - a, h, s ? 0.03 : 0.2, s) : wall(z, y, (a + b) / 2, s ? 0.03 : 0.2, h, b - a, s)); for (const [a, b] of gaps) { piece(at, a, 1.4, 2.8); piece(a, b, 0.45, 0.9); piece(a, b, 2.4, 0.8); piece(a, b, 1.45, 1.1, 'glass'); at = b; } piece(at, x1, 1.4, 2.8); };
    run(-4, 4, -13, 'x', [[-0.6, 0.6]]); run(-13, -7, -4, 'z', [[-10.6, -9.4]]); run(-13, -7, 4, 'z', []); run(-4, -0.5, -7, 'x', []); run(0.5, 4, -7, 'x', [[2, 3.2]]); wall(0, 2.4, -7, 1, 0.8, 0.2); const leaf = wall(0, 1, -7, 1, 2, 0.05);
    const door = { locked: true, strength: 0, broken: false, angle: 0, moving: false, position: V(0, 0, -7), sides: [V(0, 0, -7.7), V(0, 0, -6.3)], try() { tried++; }, open() { door.locked = false; door.angle = 90; w.remove(leaf); } }; leaf.userData.door = door; const p = (axis: string, c: number, from: number, to: number, a: number, b: number, window: boolean) => ({ axis, c, from, to, a, b, window, level: 0, door: window ? null : door });
    const house = { root: new THREE.Object3D(), doors: [door], plan: { levels: [{ y: 0 }], rooms: [{ level: 0, rects: [[-4, -13, 4, -7]] }] }, portals: [p('x', -13, -0.6, 0.6, -1, 0, true), p('z', -4, -10.6, -9.4, -1, 0, true), p('x', -7, 2, 3.2, 0, -1, true), p('x', -7, -0.5, 0.5, 0, -1, false)] }, inside = (q: { x: number; z: number }) => Math.abs(q.x) < 4 && q.z < -7 && q.z > -13;
    l.g.engine.systems = new Map([['buildings', { all: [house], roomNear: (_: unknown, q: THREE.Vector3) => (inside(q) ? 0 : -1) }]]); return { door, inside, tried: () => tried };
  };
  test('he is in a house and no way leads in: it goes round it, looks in at the windows, tries the door, goes and comes back; it never charges', () => {
    let windows = 0, tried = 0, seen = 0, back = 0; for (let seed = 1; seed <= 6; seed++) {
      const l = wood(seed, { trunks: 60 }), me = l.me, home = cottage(l), { p, hunt, told } = hunter(l, { patience: 0, rest: 6 }), at = new Set<string>(), log: string[] = []; hunt.on('comes', () => log.push('comes')); me.position.set(0, 0, -10); let was = '', away = 0; const last = p.position.clone();
      l.go(240, () => { if (!me.way.length) me.way = [V(-2.5 + ((l.g.time * 0.37) % 5), 0, -8.5 - ((l.g.time * 0.53) % 3))]; me.heading = (l.g.time * 25) % 360; const s = hunt.state; if (s !== was && s === 'away' && was) away++; was = s; if (s === 'away') { last.copy(p.position); return; } assert.ok(!home.inside(p.position), 'it is in the house'); if (s === 'prowls') { if (l.g.time > 20 && p.speed < 0.1) for (const [n, x, z] of [['north', 0, -13.75], ['west', -4.75, -10], ['south', 2.6, -6.25]] as const) if (flat(p.position, V(x, 0, z)) < 0.6) at.add(n); if (hunt.seen && p.object.visible) assert.ok(flat(p.position, last) < 0.2, 'jumps in the window'); } last.copy(p.position); });
      assert.deepEqual(told.filter((e) => /hunt|lost|caught/.test(e)), [], `seed ${seed}: ${told}`); windows += at.size; tried += home.tried(); seen += told.filter((e) => e === 'seen').length; if (away && log.length > 1) back++;
    }
    assert.ok(windows >= 14, `looks in at ${windows} of 18 windows`); assert.ok(tried >= 8, `tries the door ${tried} times`); assert.ok(seen >= 12, `is seen ${seen} times`); assert.ok(back >= 5, `goes and comes back in ${back} of 6 nights`);
  });
  test('told to charge it pounds at the door; once he opens or comes out it is upon him; `enters: false` keeps it out', () => {
    let caught = 0, came = 0; for (let seed = 1; seed <= 5; seed++) {
      const l = wood(seed, { trunks: 60 }), me = l.me, home = cottage(l), { p, hunt, told } = hunter(l, { patience: 0, rest: 2 }); l.g.assets.has = ((has) => (id: string) => id === 'knock_pound' || has(id))(l.g.assets.has); me.position.set(0, 0, -10); l.go(12); hunt.charge(); l.go(12); assert.ok(l.heard.filter((h) => h.id === 'knock_pound').length >= 3, `seed ${seed}: ${l.heard.map((h) => h.id)}`); assert.ok(!told.includes('hunt')); assert.equal(hunt.state, 'prowls');
      home.door.open(); let t = 0; l.go(60, () => { if (hunt.done) return; t += DT; if (home.inside(p.position)) came = came || 1; }); if (hunt.done) caught++; assert.ok(told.includes('hunt') || !hunt.done);
      const m = wood(seed, { trunks: 60 }), other = cottage(m); other.door.open(); const q = m.people.add('creature_tall', { at: [0, 40] }), h = q.stalk(m.me, { patience: 0, rest: 2, enters: false }); m.me.position.set(1, 0, -11); m.go(90, () => assert.ok(!q.object.visible || !other.inside(q.position), `seed ${seed}: comes in although it must not`)); assert.ok(!h.done); m.me.way = [V(0, 0, -8), V(0, 0, 6)]; m.go(60); assert.ok(h.done || h.state !== 'prowls', 'and outside it is a hunt again');
    }
    assert.ok(caught >= 4 && came, `caught in ${caught} of 5 nights after the door was opened`);
  });
  test('comes closer the longer it is dark, and follows a noise when it has lost him', () => {
    let dark = 0, lit = 0; for (let seed = 1; seed <= 10; seed++) for (const on of [true, false]) { const l = wood(seed), { hunt } = hunter(l, { patience: 1 }); l.me.torch.on = on; let near = 90; hunt.on('near', () => { near = Math.min(near, l.g.time); }); l.go(90); if (on) lit += near / 10; else dark += near / 10; }
    assert.ok(dark < lit * 0.8, `is near after ${dark.toFixed(0)} s in the dark, after ${lit.toFixed(0)} s with a light`);
    const l = wood(4), { p, hunt } = hunter(l, { rest: 0 }), stone = V(14, 0, -8); l.me.torch.on = false; l.me.crouching = true; l.go(0.1); p.position.set(16, 0, 12); (hunt as any).trace = 5; l.people.noise(stone, 0.4, 'stone'); assert.equal(hunt.state, 'searches'); let least = 99; l.go(16, () => { least = Math.min(least, flat(p.position, stone)); }); assert.ok(least < 5, `came to ${least.toFixed(1)} m from the stone`);
  });
  test('a noise comes from a place on the floor, from a thing that lies in another one, or from somebody', () => {
    const cart = new THREE.Group(), stone = new THREE.Group(); cart.position.set(10, 0, -8); stone.position.set(4, 0, 0); cart.add(stone);
    for (const at of [[14, -8] as [number, number], stone, { position: V(14, 0, -8) }, V(14, 0, -8)]) {
      const l = wood(4), { p, hunt } = hunter(l, { rest: 0 }), far = l.people.add('creature_tall', { at: [14, 60] }), other = far.stalk(l.me, { rest: 0 }); l.g.scene.add(cart); l.me.torch.on = false; l.me.crouching = true; l.go(0.1); p.position.set(16, 0, 12); far.position.set(14, 0, 60); for (const h of [hunt, other]) (h as any).trace = 5;
      l.people.noise(at, 0.4); assert.deepEqual([hunt.state, other.state === 'searches'], ['searches', false], 'heard 24 m away, not at 68 m'); assert.ok(flat((hunt as any).known, V(14, 0, -8)) < 0.01, `it looks at ${(hunt as any).known.toArray()}`);
    }
  });
  test('whoever is out only watches: it catches him no more, though he was the only one it was after', () => {
    const l = wood(4), { p, hunt, told } = hunter(l, { rest: 0 }); p.position.set(0, 0, -6); hunt.charge(); l.go(0.5); l.me.out = true; l.go(12); assert.ok(!told.includes('caught'), told.join()); assert.equal(hunt.done, false); l.me.out = false; l.go(2); hunt.charge(); l.go(40); assert.ok(told.includes('caught'), `back in it he is nobody's prey: ${told}`);
    { const m = wood(4), body = m.people.add('police_vest', { at: [0, 0] }), q = m.people.add('creature_tall', { at: [0, -6] }), heard: string[] = []; m.me.person = body; const h = q.stalk(body, { rest: 0 }); for (const e of ['hunt', 'caught'] as const) h.on(e, () => heard.push(e)); h.charge(); m.go(0.3); m.me.out = true; m.go(8); assert.ok(heard.includes('hunt') && !heard.includes('caught'), `named by the body he wears: ${heard}`); }
    { const m = field(), q = m.people.add('creature_tall', { at: [0, 40] }), heard: string[] = []; m.me.fear = 0; m.g.world.add(slab(0, 2, 12, 8, 4, 0.2)); m.go(0.1); const h = q.stalk(m.me); for (const e of ['hunt', 'comes', 'caught'] as const) h.on(e, () => heard.push(e)); h.charge(); m.go(DT); m.me.out = true; m.go(1); assert.deepEqual([heard, m.me.fear], [[], 0], 'it was still looking for a place to come out'); }
  });
  test('does what a game asks of it, and nothing after that', () => {
    const l = wood(5), { p, hunt, told } = hunter(l, { rest: 40 }); l.go(1); hunt.charge(); l.go(1.5); assert.equal(hunt.state, 'hunts'); assert.ok(p.object.visible && told.includes('hunt')); l.go(9); assert.ok(hunt.done, 'he stood there with his light on'); const at = p.position.clone(); l.go(3); assert.ok(flat(at, p.position) < 0.4, 'stands over him');
    hunt.leave(30); assert.ok(!hunt.done); l.go(14); assert.equal(hunt.distance, Infinity); l.go(8); assert.equal(hunt.state, 'away'); p.peace(); assert.ok(p.object.visible && hunt.done); assert.throws(() => hunt.charge(), /no longer hunting[^]*stalk/); p.goTo([0, 0]); l.go(1); assert.ok(p.speed > 0.5);
    const m = wood(6), q = m.people.add('creature_tall', { at: [0, 5] }), h = q.stalk(m.me, { patience: 0.2, rest: 6 }); h.on('near', () => q.peace()); m.go(90); same(q.mind, null, `peace() from within 'near' ends the hunt: ${h.state}, done ${h.done}, ${h.distance.toFixed(1)} m away`); const boy = m.people.add('boy_blue_sweater', { at: [3, 0] }); assert.throws(() => boy.stalk(m.me), /is a child/); assert.throws(() => q.stalk(q), /himself/); assert.throws(() => q.stalk([]), /list of those to hunt is empty[^]*g\.players/); assert.throws(() => q.stalk(m.me, { near: 1 }), /leave room/); assert.throws(() => q.stalk(m.me, { nerve: 'brave' as never }), /freezes/); assert.throws(() => h.on('seem' as never, () => {}), /"seen"/);
  });
  test('the same seed gives the same night', () => { const night = () => { const l = wood(7), { p, hunt, told } = hunter(l); l.go(80, () => { l.walk(); if (hunt.done) l.me.alive = false; }); return `${p.position.toArray()} ${told} ${hunt.state} ${l.heard.map((h) => h.id + h.t.toFixed(2))}`; }; assert.equal(night(), night()); });
});

describe('numbers that are none', () => {
  test('are refused on the line that writes them, with what to write instead', () => {
    const l = lab(1), p = l.people.add('man_denim_jacket', { at: [0, 0], name: 'Ruiz' }), place = [3, -8] as unknown as number;
    assert.throws(() => { p.heading = place; }, /person\.heading: the heading of Ruiz would become a place[^]*person\.face\(place\)/); assert.throws(() => { p.heading = NaN; }, /NaN[^]*face\(place\)/); assert.throws(() => { p.heading = undefined as never; }, /undefined/);
    assert.throws(() => p.position.set(3, NaN, 0), /Ruiz\.position\.y would become NaN[^]*g\.world\.point/); assert.throws(() => p.position.copy([3, 0, -8] as never), /Ruiz\.position\.x would become undefined[^]*g\.world\.point/); assert.throws(() => { p.position.x = Infinity; }, /Infinity/); assert.throws(() => { p.velocity.z = NaN; }, /Ruiz\.velocity\.z[^]*goTo\(place, \{ speed/);
    assert.throws(() => p.goTo([1, 1], { speed: NaN }), /speed/); assert.throws(() => l.people.add('man_denim_jacket', { at: { x: NaN, z: 0 } as never }), /NaN/); assert.throws(() => p.face({ x: NaN, z: 1 } as never), /face/); assert.throws(() => { p.ready = NaN; }, /ready/);
    p.position.set(2, 0, 1); p.heading = 90; const plain = p.position.clone(); plain.x = NaN; p.goTo([4, 1]); l.run(3); assert.ok(p.position.distanceTo(V(4, 0, 1)) < 0.5 && Math.abs(p.heading - 90) < 8, 'everything else goes on as before'); p.object.updateMatrixWorld(true); assert.ok(Math.abs(p.object.matrixWorld.elements[12] - p.position.x) < 1e-6);
  });
});

describe('something only shows itself', () => {
  /** By day; the lens turns slowly from side to side while he walks. */
  const outing = (seed: number, o: object = {}, trunks = 260) => { const l = wood(seed, { trunks }), g = l.g, it = l.people.add('creature_tall', { at: [0, 40] }), log: string[] = []; g.sky.night = false; g.cam.fov = 60; const show = it.appear({ every: 12, ...o }); show.on('seen', () => log.push('seen')); show.on('gone', () => log.push('gone')); return { l, it, show, log }; };
  test('where the lens finds it, never closer than told, from one moment to the next only where nobody looks', () => {
    let seen = 0, gone = 0, nights = 0; const far: number[] = [], stays: number[] = []; for (let seed = 1; seed <= 12; seed++) {
      const { l, it, show, log } = outing(seed), me = l.me, was = it.position.clone(); let there = false, t0 = 0; const view = { heading: 0, head: V(0, 1.62, 0) }; show.on('seen', () => { far.push(flat(it.position, me.position)); t0 = l.g.time; }); show.on('gone', () => stays.push(l.g.time - t0)); assert.ok(!it.object.visible, 'it is there before it comes');
      // `view` is how he looked when it went: by the time this asks, the lab has turned him.
      l.go(90, () => { l.walk(); me.heading += Math.sin(l.g.time * 0.5) * 25; const now = it.object.visible, sees = (q: THREE.Vector3) => [0.4, 1.2, 1.8].some((y) => l.g.cam.maySee(V(q.x, q.y + y, q.z))); if (now && !there) assert.ok(!sees(it.position), `seed ${seed}: comes into being in somebody's picture`); if (!now && there) { const now = { heading: me.heading, head: me.head.clone() }; me.heading = view.heading; me.head.copy(view.head); assert.ok(!show.seen && !sees(was), `seed ${seed}: is gone while somebody may look at it`); me.heading = now.heading; me.head.copy(now.head); } if (now && there) assert.ok(flat(it.position, was) < 0.2, `seed ${seed}: jumps ${flat(it.position, was).toFixed(1)} m`); there = now; was.copy(it.position); view.heading = me.heading; view.head.copy(me.head); });
      if (log.includes('seen')) nights++; seen += log.filter((x) => x === 'seen').length; gone += log.filter((x) => x === 'gone').length; for (let i = 1; i < log.length; i++) assert.notEqual(log[i], log[i - 1], 'seen and gone take turns'); assert.equal(me.fear, 0, 'it frightens nobody'); assert.equal(l.heard.length, 0);
    }
    assert.ok(nights >= 10 && seen >= 24, `seen ${seen} times, in ${nights} of 12 walks`); assert.ok(gone >= seen - 12); assert.ok(Math.min(...far) > 9 && Math.max(...far) < 36, `${Math.min(...far).toFixed(1)} to ${Math.max(...far).toFixed(1)} m away`); assert.ok(Math.max(...stays) < 25 && stays.some((s) => s > 5), `stays ${stays.map((s) => s.toFixed(0)).join(' ')} s`);
  });
  test('all of it is hidden when it comes and when it goes, its shoulders as well: behind a tree nobody sees half of somebody come into being', () => {
    let changes = 0, seen = 0; for (let seed = 1; seed <= 10; seed++) {
      const { l, it, show, log } = outing(seed, { every: 6, seconds: 3, from: 8, to: 30 }, 160), g = l.g, me = l.me, was = it.position.clone(), before = { heading: 0, head: V(0, 1.62, 0) }; let there = it.object.visible; me.position.set(0, 0, 24);
      /** So many of nine points across its shoulders are in his picture, however wide his window is, looking from where he was a step ago. */
      const free = (q: THREE.Vector3): number => { const now = { heading: me.heading, head: me.head.clone() }; me.heading = before.heading; me.head.copy(before.head); const e = me.head, d = flat(q, e) || 1, x = -(q.z - e.z) / d, z = (q.x - e.x) / d; let n = 0; for (const y of [0.9, 1.2, 1.4]) for (const k of [-0.2, 0, 0.2]) if (g.cam.maySee(V(q.x + x * k, q.y + y, q.z + z * k))) n++; me.heading = now.heading; me.head.copy(now.head); return n; };
      l.go(75, () => { if (!me.way.length) me.way = [V(0, 0, me.position.z > 0 ? -24 : 24)]; const now = it.object.visible, at = now ? it.position : was; if (now !== there) { changes++; assert.equal(free(at), 0, `seed ${seed}, after ${g.time.toFixed(1)} s: ${now ? 'comes' : 'is gone'} ${flat(at, me.position).toFixed(0)} m before him, half beside a tree`); } there = now; was.copy(it.position); before.heading = me.heading; before.head.copy(me.head); }); void show; seen += log.filter((x) => x === 'seen').length;
    } assert.ok(changes > 60 && seen >= 12, `came or went ${changes} times, was seen ${seen} times`);
  });
  test('nor does it come out of nothing before a second camera, or go there: that one stands on the other side of the wood, and its picture hangs in the corner', () => {
    let shown = 0, changes = 0; for (let seed = 1; seed <= 6; seed++) {
      const { l, it } = outing(seed, { every: 6, seconds: 3, from: 8, to: 30 }, 90), g = l.g, me = l.me, eye = V(0, 1.6, -44), into = (p: THREE.Vector3, o?: { seen?: boolean }) => { const z = p.z - eye.z; return z > 0.1 && Math.abs(p.x - eye.x) < z * 0.6 && (o?.seen === false || g.world.sees(eye, p)); }, main = g.cam.maySee; g.cam.insets = [{ eye: { position: eye }, maySee: into }]; g.cam.maySee = (p: THREE.Vector3, o?: { seen?: boolean }) => main(p, o) || into(p, o); // it looks south
      const whole = (q: THREE.Vector3) => [0.4, 1.1, 1.6].every((y) => into(V(q.x, q.y + y, q.z))), was = it.position.clone(); let there = it.object.visible; me.position.set(0, 0, 24);
      l.go(75, () => { if (!me.way.length) me.way = [V(0, 0, me.position.z > 0 ? -20 : 24)]; const now = it.object.visible, at = now ? it.position : was; if (now && whole(at)) shown += DT; if (now !== there) { changes++; assert.ok(!whole(at), `seed ${seed}, after ${g.time.toFixed(1)} s: ${now ? 'comes out of nothing' : 'is gone'} ${flat(at, eye).toFixed(0)} m before the second camera`); } there = now; was.copy(it.position); });
    } assert.ok(changes > 30 && shown > 10, `it came or went ${changes} times, and the second camera has seen it for ${shown.toFixed(0)} s`);
  });
  test('comes out of the dark only when it is dark: in the twilight a body is an outline against the sky', () => {
    const { l, show } = outing(1, {}, 0), g = l.g, may = (z: number) => (show as any).unlit(V(0, 0, z)); g.sky.night = true; l.me.torch.on = false; l.me.heading = 0; l.go(0.05);
    for (const [sun, there] of [[-6, false], [-11, false], [-13, true], [-55, true]] as const) { g.sky.sun = { altitude: sun, azimuth: 0 }; assert.equal(may(-12), there, `12 m before the lens, the sun at ${sun} degrees`); assert.ok(may(12), 'behind it always'); }
    g.sky.night = false; assert.ok(!may(-12), 'by day');
  });
  test('goes when somebody comes near, stays away for good after so many times or when told, and is an ordinary creature again afterwards', () => {
    let near = 99, chases = 0; for (let seed = 1; seed <= 8; seed++) { // as fast and as long as the player can run
      const { l, it, show } = outing(seed, { times: 2, seconds: 60 }), me = l.me; let since = -99; show.on('seen', () => { since = l.g.time; chases++; });
      l.go(120, () => { const runs = it.object.visible && l.g.time - since < 14; me.pace = runs ? 4.6 : 1.75; if (runs) me.way = [it.position.clone()]; else l.walk(); if (runs) near = Math.min(near, flat(it.position, me.position)); }); assert.ok(show.count <= 2); if (show.count === 2 && !it.object.visible) assert.ok(show.done);
    }
    assert.ok(chases >= 8 && near > 3.5, `${chases} times chased, once as near as ${near.toFixed(1)} m`); const { l, it, show } = outing(3); show.leave(); l.go(60, () => l.walk()); assert.ok(show.done && show.count === 0 && !it.object.visible); show.show(); assert.ok(!show.done); it.peace(); assert.ok(it.object.visible && show.done); assert.throws(() => show.show(), /appear\.show: .*told to do something else/); it.goTo([1, 2]); l.go(0.5); assert.ok(it.speed > 0);
  });
  test('stays away as long as it was told, also when it was just looking for a place to stand', () => {
    for (const at of [[[0, 0, 12]], undefined] as any[]) for (let k = 1; k < 5; k++) { const l = wood(5, { trunks: 40 }), p = l.people.add('creature_tall', { at: [0, 5] }), h = p.appear({ ...(at ? { at } : {}), every: 1 }); h.show(); l.go(k / 60); h.leave(60); l.go(5); assert.ok(!p.object.visible, `after ${k} steps: ${h.state}`); }
  });
  test('at places it is given: steps up to a window from the side, behind the glass, and nowhere else', () => {
    const l = wood(2, { trunks: 0 }), g = l.g, box = (w: number, h: number, x: number, y: number, surface: string, d = 0.2) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, -12); g.world.add(m, { surface }); }; g.sky.night = false;
    box(9, 3, -7, 1.5, 'wood'); box(4, 3, 0.5, 1.5, 'wood'); box(9, 3, 8, 1.5, 'wood'); for (const x of [-2, 3]) { box(1, 0.9, x, 0.45, 'wood'); box(1, 1.4, x, 1.6, 'glass', 0.02); box(1, 0.7, x, 2.65, 'wood'); }
    const girl = l.people.add('boy_blue_sweater', { at: [20, 20] }), windows = [-2, 3].map((x, i) => ({ name: `window${i + 1}`, at: V(x, 0, -12.8), facing: 180 })), show = girl.appear({ at: windows, every: 6, seconds: 3 }), where: number[] = [], came: number[] = []; let there = false, seen = -9; show.on('seen', () => { seen = g.time; }); show.on('gone', () => { seen = -9; });
    l.go(80, () => { const v = girl.object.visible; if (v && !there) came.push(Math.min(...windows.map((w) => flat(w.at, girl.position)))); there = v; if (Math.abs(g.time - seen - 1.5) < DT / 2) where.push(Math.min(...windows.map((w) => flat(w.at, girl.position)))); if (show.seen) assert.ok(girl.position.z < -12.3); });
    assert.ok(where.length >= 4 && Math.max(...where) < 0.4, `stands ${where.map((d) => d.toFixed(1)).join(' ')} m beside the windows`); assert.ok(Math.min(...came) > 0.7, 'comes into being in the window');
    const post = l.people.add('woman_cardigan', { at: [20, 24] }).appear({ at: [[-2, 0, -12.8]], every: 6 }); l.go(20); assert.ok(post.count > 0, 'a plain place does as well');
    // Three windows with curtains: one drawn, one with a gap 30 cm beside its middle, one with a net. The house says so (`Veil`); rays are asked by nobody, for phones have none.
    const curtains = (night: boolean) => {
      const m = wood(4, { trunks: 0 }), x = [-3, 0, 3], h = m.g, veils = [{ net: false, cloth: [[-0.7, 0.7, 0, 2.3]] }, { net: false, cloth: [[-0.7, -0.55, 0, 2.3], [-0.05, 0.7, 0, 2.3]] }, { net: true, cloth: [] }]; h.sky.night = night; h.engine.clear = () => assert.fail('asks the ray tracer');
      for (const q of x) { const lamp = new Lamp({ kind: 'bulb', lm: 700 }); lamp.position.set(q, 2.2, -14.5); h.scene.add(lamp); } const who = m.people.add('woman_cardigan', { at: [20, 20] }), it = who.appear({ at: x.map((q, i) => ({ at: V(q, 0, -12.8), facing: 180, pane: V(q, 0, -12), veil: veils[i] })), every: 4, seconds: 4 }), at: number[] = []; let seen = -9; it.on('seen', () => { seen = h.time; });
      m.go(110, () => { m.me.heading = Math.sin(h.time * 0.7) * 50; if (Math.abs(h.time - seen - 2) < DT / 2 && who.object.visible) at.push(who.position.x); }); return at;
    };
    const day = curtains(false), dark = curtains(true); assert.ok(day.length > 3 && day.every((q) => Math.abs(q - 0.3) < 0.25), `by day at ${day.map((q) => q.toFixed(1)).join(' ')}`); assert.ok(dark.some((q) => q > 2) && dark.some((q) => Math.abs(q - 0.3) < 0.25) && !dark.some((q) => q < -1), `by night at ${dark.map((q) => q.toFixed(1)).join(' ')}`);
    for (const [o, says] of [[{ from: 30, to: 20 }, /at least 30 m away and at most 20 m/], [{ at: [] }, /the list of places is empty/], [{ near: girl }, /cannot appear to himself/], [{ secnds: 3 }, /secnds/]] as [any, RegExp][]) assert.throws(() => girl.appear(o), says);
  });
  test('at night only in the light: near enough for the torch, and never without one', () => {
    let seen = 0; const far: number[] = [], off: number[] = []; for (let seed = 1; seed <= 12; seed++) {
      const { l, it, show } = outing(seed), me = l.me, lit = seed > 2, beam = new Beam(); l.g.sky.night = true; me.torch.on = lit; if (lit) { beam.shine(1, 0); l.g.scene.add(beam); }
      show.on('seen', () => { seen++; assert.ok(lit, 'seen in the dark'); far.push(flat(it.position, me.position)); off.push(Math.abs(((toward(me.position, it.position) - me.heading + 540) % 360) - 180) - (flat(it.position, me.position) < 6 ? 12 : 0)); }); /* close by, what the torch spills beside its beam is light enough */ l.go(90, () => { l.walk(); me.heading += Math.sin(l.g.time * 0.5) * 20; });
    }
    assert.ok(seen >= 10, `seen ${seen} times in ten nights`); assert.ok(Math.max(...far) < 21, `up to ${Math.max(...far).toFixed(0)} m away`); assert.ok(Math.max(...off) < 18, `up to ${Math.max(...off).toFixed(0)} degrees beside the beam`);
  });
});
