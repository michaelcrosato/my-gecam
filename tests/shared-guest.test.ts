// One world on several machines, seen from those who are told: what a guest does, has and sees is the same as at the copy that decides, and what he claims is only granted if it can be true. Found by a
// reader who tried to break it. How a round goes as a whole: shared.test.ts.
import { type Copy, load, type Shared, share, unlike } from './shared-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { Group } from 'three/webgpu';
import { Session } from '../engine/src/core/session.ts';
import { slab, V } from './seats-lab.ts';

const state = (c: Copy): any => (c.session as any).state, once = (): ((t: number, when: number, fn: () => void) => void) => { const did = new Set<number>(); return (t, when, fn) => { if (t >= when && !did.has(when)) { did.add(when); fn(); } }; };
const at = (v: any): string => v.toArray().map((x: number) => (Math.round(x * 10) / 10 + 0).toFixed(1)).join();
const walk = { at: [0, 0] as [number, number], facing: 0, as: ['police_vest', 'man_denim_jacket'] }, short = (a: number): number => ((((a % 360) + 540) % 360) - 180);
void state; void once;
const sound = (r: Shared, what = ''): void => assert.deepEqual([r.errors, r.fails, r.issues, r.warnings, r.copies.flatMap((c) => [...c.world.complaints])], [[], [], [], [], []], what);

describe('what a guest does, has and sees', () => {
  before(load);

  test('whoever fires while he turns keeps his aim: nothing sets his view back to where it was a moment ago', async () => {
    for (const [gun, every] of [['pistol', 0.3], ['rifle', 0.09]] as const) {
      const back: number[] = []; let next = 1.5, hooked = false;
      const r = await share({ spec: { controls: 'shooter', build(g: any) { g.player.walk(walk); for (const p of g.players) p.weapons.give(gun, { rounds: 30, spare: 300 }); return {}; } }, n: 2, play: 5, each: (all, t) => {
        const g = all[1]!, b = g.session.input.bot, me = g.run.players[1]; if (!hooked && g.world) { hooked = true; const w = g.world as any, order = w.does.order; w.does.order = (seat: number, o: any) => { const was = me.heading; order(seat, o); if (seat === 2 && 'heading' in o) back.push(Math.round(short(me.heading - was))); }; }
        if (t > 1 && t < 4.5) b.look('look', (-120 * Math.PI) / 180 / 60, 0); b.set('aim', true); if (t < 4.5 && t >= next) { next = t + every; b.press('fire', 0.03); }
      } });
      sound(r); const [h, g] = r.copies as [Copy, Copy]; assert.ok(g.run.players[1].shots >= 8, `${gun}: ${g.run.players[1].shots} shots`); assert.equal(h.run.players[1].shots, g.run.players[1].shots, `${gun}: the other copy has seen another number of shots`); assert.deepEqual(back, [], `${gun}: his view was set back`);
    }
  });

  test('a machine that manages fewer than sixty steps a second does not fall further and further behind, and what it hits counts to the end', async () => {
    const aim = (c: Copy, p: any): void => { const me = c.run.players[c.id], e = me.cam.position; me.heading = (Math.atan2(p.x - e.x, -(p.z - e.z)) * 180) / Math.PI; me.pitch = (Math.atan2(p.y - e.y, Math.hypot(p.x - e.x, p.z - e.z)) * 180) / Math.PI; };
    for (const [who, able] of [[1, 45], [0, 50]] as const) { // steps a second it manages
      let asked = 0, granted = 0, budget = 0, last = 0, next = 0, late = 0, slow = false; const r = await share({ n: 2, play: 11, net: { latency: 60, jitter: 10, loss: 0 }, spec: { controls: 'shooter', build(g: any) {
        g.player.walk(walk); for (const p of g.players) p.weapons.give('pistol', { rounds: 15, spare: 900 }); const w = g.people.add('woman_cardigan', { at: [-6, -6], facing: 90, health: 1e6 }); g.run(function* () { for (;;) { yield w.goTo([6, -6]); yield w.goTo([-6, -6]); } }); g.weapons.onHit((h: any, by: any) => { if (by === g.players[1] && h.person === w) granted++; }); return { w };
      } }, each: (all, t) => {
        const c = all[who]!, g = all[1]!; if (!slow && c.world) { slow = true; const s = c.session as any, step = s.step.bind(s), turn = s.turn.bind(s); s.round.spends = () => budget >= 1; s.step = () => { budget--; step(); }; s.turn = (now: number, seen: boolean) => { const at = s.round.round.now; budget = Math.min(6, budget + Math.max(0, at - last) * able); last = Math.max(last, at); if (budget >= 1) turn(now, seen); }; const w = g.world as any, ask = w.ask.bind(w); w.ask = (what: string, ...n: number[]) => { if (what === 'hit' && n[1] !== 3) asked++; ask(what, ...n); }; }
        g.session.input.bot.set('aim', true); aim(g, state(g).w.joint('chest').getWorldPosition(V(0, 0, 0))); if (t > 1 && t < 10 && t >= next) { next = t + 0.35; g.session.input.bot.press('fire', 0.05); } if (t > 3) late = Math.max(late, t - (c.world as any).n / 60);
      } }); sound(r); assert.ok(late < (who ? 0.45 : 1.3), `${late.toFixed(1)} s behind with ${able} steps a second`); assert.ok(asked > 15 && granted > asked * 0.8, `${granted} of ${asked} hits counted`);
    }
  });

  test('a second life: the new body is his on every copy, he sees with it, and each can hit the other as before', async () => {
    const o = once(), aim = (c: Copy, p: any): void => { const me = c.run.players[c.id], e = me.head; me.heading = (Math.atan2(p.x - e.x, -(p.z - e.z)) * 180) / Math.PI; me.pitch = (Math.atan2(p.y - e.y, Math.hypot(p.x - e.x, p.z - e.z)) * 180) / Math.PI; }, hits = [0, 0, 0, 0], shots = [0, 0], bodies: string[] = [];
    const r = await share({ n: 2, how: 'versus', play: 11, net: { latency: 60, jitter: 10, loss: 0 }, spec: { controls: 'shooter', build(g: any) {
      g.player.walk({ ...walk, heals: 0 }); for (const p of g.players) p.weapons.give('pistol', { rounds: 15, spare: 200 }); const back = (p: any, i: number): void => g.as(p, () => g.cam.cut(() => { p.walk({ at: [i ? 5 : -5, 0], facing: i ? 270 : 90, health: 100, as: walk.as[i] }); g.cam.held('chest'); }));
      g.weapons.onHit((h: any, by: any) => { if (g.players.some((p: any) => p !== by && p.person === h.person)) hits[(by.n - 1) + (g.time < 4 ? 0 : 2)]!++; }); g.run(function* () { yield 3; for (const p of g.players) p.hurt(1000); yield 1; g.players.forEach(back); }); return {};
    }, update(g: any) { if (g.time > 4.5) for (const p of g.players) p.health = 100; } }, each: (all, t) => {
      const [h, g] = all as [Copy, Copy]; o(t, 6, () => { for (const c of all) bodies.push(c.run.players.map((p: any) => `${p.alive} ${!!p.person?.object.parent} ${c.run.things.of(p.person)}`).join('; ') + ` of ${c.run.people.all.length}`); shots[0] = h.run.players[0].shots; shots[1] = g.run.players[1].shots; });
      if ((t > 0.6 && t < 2.8) || t > 5) { for (const [c, q] of [[h, 1], [g, 0]] as const) { c.session.input.bot.set('aim', true); aim(c, c.run.players[q].chest); if (Math.floor(t * 3) !== Math.floor((t - 1 / 60) * 3)) c.session.input.bot.press('fire', 0.05); } } if (t > 5) for (const c of all) c.session.input.bot.vector('move', Math.sin(t * 1.5), 0);
    } }); sound(r); assert.equal(bodies[0], bodies[1], 'not the same bodies'); assert.match(bodies[0]!, /^true true \d+; true true \d+ of 2$/); const [h, g] = r.copies as [Copy, Copy]; assert.ok(hits[0]! > 3 && hits[1]! > 3 && hits[2]! > 9 && hits[3]! > hits[2]! * 0.6, `hits in the first life ${hits[0]} and ${hits[1]}, in the second ${hits[2]} and ${hits[3]}`);
    for (const c of [h, g]) { const p = c.run.players[c.id]; assert.ok(p.cam.position.distanceTo(p.person.position) < 2, `${c.key} looks from somewhere else`); }
  });
  test('what the rules do for somebody they do for whoever sits elsewhere, and what cannot be told its author hears of', async () => {
    const o = once(), rows: unknown[][] = [], r = await share({ n: 2, play: 6, spec: { controls: ['shooter', 'drive'], build(g: any) {
      g.player.walk({ ...walk, speed: 1.5, run: 1.5 }); const gate = new Group(); gate.add(slab(0, 1, 0, 1, 2, 0.05)); g.world.add(gate, { at: [0, 0, -1.6], solid: false }); g.sound.speak('Ready?', { voice: 'man', at: g.players[1] }); g.ui.gauge('own', () => 1); const s: any = { boss: g.people.add('woman_cardigan', { at: [0, -20], facing: 0, health: 300 }), crate: g.world.add(slab(5, 0.5, -3, 1, 1, 1)), gate, cars: g.players.map((_: any, i: number) => g.vehicles.add('sedan_us', { at: [i * 8 - 30, 60], facing: 0 })) };
      g.run(function* () { yield 0.5; s.boss.hit(150, V(0, 1, 0)); g.world.remove(s.crate); const pull = g.player.usable(gate.children[0], { label: 'Pull it', use() {}, reach: 3 }); for (const p of g.players) for (const id of ['pistol', 'rifle', 'shotgun', 'crowbar', 'bat', 'torch']) p.weapons.give(id); g.sound.play('knock_door', { at: gate.children[0] }); yield 0.5; g.world.add(s.crate, { at: [7, 0.5, -3] }); for (const p of g.players) g.as(p, () => p.walk({ at: p.position, speed: 3, run: 3 })); yield 1.7; pull.remove(); g.ui.gauge('time', () => 'x'); }); return s;
    }, each(g: any) { if (g.time > 3 && g.time < 4.5) g.ui.offer('interact', 'Ring the bell'); } }, each: (all, t) => { const paper = (c: Copy): string => c.papers.find((p) => p.n === c.id + 1)?.offered ?? 'nothing'; o(t, 2.4, () => rows.push(all.map(paper))); o(t, 4.2, () => rows.push(all.map(paper))); o(t, 5.5, () => rows.push(all.map((c) => [paper(c), state(c).boss.health, state(c).crate.parent ? at(state(c).crate.position) : 'away', c.run.players[c.id].o.speed, c.run.players[c.id].weapons.bag.length].join(' ')))); } });
    sound(r); assert.match(`${rows[0]![0]}`, /Pull it/); assert.match(`${rows[1]![0]}`, /Ring the bell/); assert.match(`${rows[2]![0]}`, / 150 7.0,0.5,-3.0 3 6$/); for (const [a, b] of rows) assert.equal(b, a); const [h, g] = r.copies as [Copy, Copy]; assert.deepEqual(unlike(h, g), []); assert.match([...h.world.missed].join(), /g\.ui\.gauge\(\) is begun during play/); assert.ok(g.lines.length === 0 && ![...h.world.missed].some((m) => /sound/.test(m)), [...h.world.missed].join());
  });
  test('whoever cuffs somebody elsewhere is seen doing it: the man turns his back and puts his hands behind him before the cuffs are on', async () => {
    const o = once(), r = await share({ n: 2, play: 9, spec: { controls: 'shooter', build(g: any) { g.player.walk({ ...walk, at: [0, 3] }); const him = g.people.add('man_denim_jacket', { at: [0, -3], facing: 180 }); him.suspect({ complies: 1 }); g.run(function* () { yield 0.5; g.as(g.players[1], () => g.people.order('Police! Hands up!')); yield () => him.answer === 'complies'; g.people.arrest(him, { seconds: 2 }); }); return { him, most: 0, cuffed: 0 }; }, update(g: any, s: any) { if (s.him.cuffed) s.cuffed ||= g.time; else s.most = Math.max(s.most, s.him.body.bound); } }, each: (all, t) => {
      const [h, g] = all as [Copy, Copy], b = g.session.input.bot; o(t, 4, () => h.run.players[1].warp([0, -1.6], [0, -3])); b.set('interact', t > 5 && t < 8.5);
    } }); sound(r); const [h, g] = r.copies as [Copy, Copy]; assert.ok(state(h).cuffed > 6 && state(g).him.cuffed, `in cuffs after ${state(h).cuffed}`); assert.ok(state(h).most > 0.6, `his hands were back by ${state(h).most.toFixed(2)} when they closed`);
  });
  test('on one side the round is over when the last one who was still in it has gone: nobody watches an empty wood until the tape runs out', async () => {
    for (const [out, gone] of [[0, 1], [1, 1]] as const) { // the other one is still in it, or he who goes was out already
      const o = once(), r = await share({ n: 2, play: 11, leaves: { who: gone, at: 3 }, spec: { controls: 'walk', build(g: any) { g.player.walk(walk); g.run(function* () { yield 2; g.out(g.players[out], 'caught'); }); return {}; } }, each: (all, t) => o(t, 1, () => undefined) }); assert.deepEqual([r.errors, r.fails], [[], []]);
      const run = r.copies[0]!.run; if (out !== gone) { assert.equal(run.over?.won, false); assert.ok(run.time > 7 && run.time < 9, `after ${run.time.toFixed(1)} s`); } else assert.ok(run.time > 10, `whoever is alone goes on, ${run.time.toFixed(1)} s`); assert.equal(r.record.status, 'played');
    }
  });
  test('whoever has left stays away, though something was said of him before; and who is put somewhere else in a cut is there in the first picture after it', async () => {
    const o = once(), r = await share({ n: 3, play: 6, leaves: { who: 2, at: 2 }, spec: { controls: ['shooter', 'drive'], build(g: any) { g.player.walk({ ...walk, as: [...walk.as, 'woman_cardigan'] }); g.players[2].drive(g.vehicles.add('sedan_us', { at: [9, 0], facing: 0 })); return {}; }, update(g: any) { if (g.time > 1.6 && g.time < 2.4) g.players[2].hurt(0.5); } }, each: (all, t) => o(t, 1, () => undefined) });
    assert.deepEqual([r.errors, r.fails], [[], []]); for (const c of r.copies.slice(0, 2)) { const p = c.run.players[2]; assert.ok(p.gone && !p.vehicle && !p.person.object.visible, `${c.key}: he stands there again`); }
    let cuts = 0, hooked = false; const late: string[] = [], q = await share({ n: 2, play: 5.5, spec: { controls: 'walk', build(g: any) { g.player.walk(walk); g.run(function* () { for (let i = 0; i < 4; i++) { yield 0.95 + i * 0.017; g.cam.cut(() => g.players.forEach((p: any, k: number) => p.warp([i % 2 ? 0 : 60, k * 2], [0, 0]))); } }); return {}; } }, each: (all) => {
      const g = all[1]!; if (!hooked && g.run) { hooked = true; const v = g.run.players[1].g.cam.view, cut = v.cut.bind(v); v.cut = () => { cuts++; cut(); }; } if (cuts) { const x = g.run.players[1].g.engine.eye.position.x, want = cuts % 2 ? 60 : 0; if (Math.abs(x - want) > 4) late.push(`after cut ${cuts} he looks from ${x.toFixed(0)}`); }
    } }); sound(q); assert.ok(cuts >= 4, `${cuts} cuts`); assert.deepEqual(late, []);
  });
  test('a pit stop and a burst tyre reach the car of whoever drives it elsewhere, and the rules know how much petrol he has', async () => {
    const o = once(), rows: string[][] = [], of = (c: Copy, i: number): string => { const x = state(c).cars[i]; return `${x.fuel.toFixed(1)} ${x.tyres.toFixed(1)} ${x.flat}`; };
    const r = await share({ n: 2, play: 6, spec: { controls: 'drive', build(g: any) { g.world.add(slab(0, -0.5, 0, 200, 1, 900), { surface: 'asphalt' }); const cars = g.players.map((p: any, i: number) => { const c = g.vehicles.add('sedan_us', { at: [i * 6 - 3, 80], facing: 0, kmh: 40 }); p.drive(c); c.fuel = 0.3; c.tyres = 0.3; c.life.fuel = 60; return c; }); g.run(function* () { yield 2; for (const c of cars) { c.fuel = 1; c.tyres = 1; } yield 2; for (const c of cars) c.puncture('fl'); }); return { cars }; } }, each: (all, t) => { for (const c of all) c.session.input.bot.set('throttle', 0.4); for (const k of [1.9, 2.7, 5]) o(t, k, () => rows.push(all.flatMap((c) => [0, 1].map((i) => of(c, i))))); } });
    sound(r); const [low, full, flat] = rows; for (const row of low!) assert.match(row, /^0\.[012] 0\.3 -1$/, `petrol goes, and all know it: ${low}`); for (const row of full!) assert.match(row, /^(1\.0|0\.[89]) 1\.0 -1$/, `${full}`); for (const row of flat!) assert.match(row, / 0$/, `${flat}`);
  });
  test('what a guest shoots or strikes besides people counts as well: a lock, small things that burst or fly, and on every copy the same are gone', async () => {
    const look = (c: Copy, p: any): void => { const me = c.run.players[c.id], e = me.cam.position; me.heading = (Math.atan2(p.x - e.x, -(p.z - e.z)) * 180) / Math.PI; me.pitch = (Math.atan2(p.y - e.y, Math.hypot(p.x - e.x, p.z - e.z)) * 180) / Math.PI; };
    for (const who of [1, 0]) {
      const o = once(); let i = 0; const r = await share({ n: 2, play: 9.5, spec: { controls: 'shooter', build(g: any) {
        g.assets.source.items.bottle_beer = { id: 'bottle_beer', kind: 'model', data: { size: [0.1, 0.3, 0.1] } }; g.player.walk(walk); for (const p of g.players) p.weapons.give('pistol', { rounds: 15, spare: 90 }); const lock = g.world.add(slab(3, 1.4, -6, 0.5, 0.5, 0.1)), bottles = Array.from({ length: 6 }, (_, k) => { const b = slab(k * 0.9 - 4, 1.4, -8, 0.1, 0.3, 0.1); b.name = 'bottle_beer'; return g.world.add(b, { solid: false }); }), s = { lock, bottles, heard: 0 };
        g.weapons.onHit((h: any, by: any) => { if (h.object === lock && by === g.players[who]) s.heard++; }); return s;
      } }, each: (all, t) => { const c = all[who]!, left = state(c).bottles.filter((b: any) => b.parent && b.visible), b = c.session.input.bot; b.set('aim', true); if (t < 6) { if (left[0]) look(c, left[0].position.clone().add(V(0, 0.15, 0))); } else look(c, state(c).lock.position); for (let k = 0; k < 9; k++) o(t, 0.9 + k * 0.5, () => b.press('fire', 0.04)); for (let k = 0; k < 6; k++) o(t, 6.3 + k * 0.33, () => { i++; b.press('fire', 0.04); }); } });
      sound(r, `seat ${who}`); const [h, g] = r.copies as [Copy, Copy], stand = (c: Copy): string => state(c).bottles.map((b: any) => (b.parent && b.visible ? '1' : '0')).join(''); assert.equal(stand(g), stand(h), `seat ${who}: bottles that stand`); assert.ok(stand(h).split('0').length > 3, `seat ${who}: ${stand(h)}`); assert.ok(state(h).heard >= i - 1 && state(h).heard <= i, `seat ${who}: the rules have heard of ${state(h).heard} of ${i} shots at the lock`);
    }
  });
  test('the rules see the zoom of whoever films elsewhere, and how far he leans on an axis or a stick', async () => {
    const o = once(), r = await share({ n: 3, play: 8, spec: { controls: 'camera', actions: { winch: { type: 'axis', pad: null, keys: { minus: 'KeyK', plus: 'KeyL' } } }, build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); g.cam.held('hand'); return { boy: g.people.add('woman_cardigan', { at: [0.5, -14], facing: 180 }), good: [0, 0, 0], pulled: [0, 0, 0], went: [0, 0, 0] }; }, each(g: any, s: any, dt: number) { const i = g.player.n - 1; s.good[i] += g.cam.shot(s.boy).score * dt; s.pulled[i] += g.input.value('winch') * dt; s.went[i] += g.input.vector('move').y * dt; } }, each: (all, t) => {
      for (const c of all) { const b = c.session.input.bot, me = c.run.players[c.id], e = me.cam.position, p = state(c).boy.joint('head').getWorldPosition(V(0, 0, 0)); me.heading = (Math.atan2(p.x - e.x, -(p.z - e.z)) * 180) / Math.PI; me.pitch = (Math.atan2(p.y - e.y, Math.hypot(p.x - e.x, p.z - e.z)) * 180) / Math.PI; b.set('zoom', t > 1 && t < 3.5 ? 1 : 0); b.set('winch', t < 4 ? -0.6 : 0); b.vector('move', 0, t > 6 && t < 7 ? 1 : 0); }
      o(t, 5.5, () => { const of = (c: Copy, i: number): number => c.run.players[i].g.cam.fov; for (let i = 0; i < 3; i++) for (const c of all) assert.ok(Math.abs(of(c, i) - of(all[i]!, i)) < 0.6 && of(c, i) < 20, `${c.key} takes the lens of player ${i + 1} for one of ${of(c, i).toFixed(1)} degrees, it is one of ${of(all[i]!, i).toFixed(1)}`); });
    } }); sound(r); const { good, pulled, went } = state(r.copies[0]!); for (const i of [1, 2]) { assert.ok(good[i] > good[0] * 0.8, `points ${good}`); assert.ok(Math.abs(pulled[i] - pulled[0]) < 0.2 && pulled[0] < -2, `the winch ${pulled}`); assert.ok(Math.abs(went[i] - went[0]) < 0.15 && went[0] > 0.8, `the stick ${went}`); }
  });
  test("what a guest's page claims is granted only if it can be true: whom he has hit, what he throws, whose car he moves, what is broken on his own", async () => {
    const o = once(), rows: string[] = [], as = [...walk.as, 'woman_cardigan']; let live = 0, bags = 0, far = 0; const r = await share({ n: 3, how: 'versus', play: 6, spec: { controls: ['shooter', 'drive'], build(g: any) {
      g.player.walk({ ...walk, as }); g.world.add(slab(0, 2, -20, 60, 4, 1)); for (const p of g.players) if (p.n < 3) p.weapons.give('grenade', { rounds: 1, spare: 0 }); const cars = [0, 1, 2].map((i) => g.vehicles.add('sedan_us', { at: [i * 6 - 6, 30], facing: 0 })); g.players[1].drive(cars[1]); return { cars, them: [0, 1, 2].map((i) => g.people.add('woman_cardigan', { at: [i * 4 - 4, -40], facing: 0 })), near: g.people.add('woman_cardigan', { at: [6, -5], facing: 0 }) };
    } }, each: (all, t) => {
      const [h, b, c] = all as [Copy, Copy, Copy], alive = (): string => [...h.run.players, ...state(h).them, state(h).near].map((p: any) => (p.alive ? 'x' : '.')).join('');
      o(t, 1.5, () => { const w: unknown[][] = []; for (const who of [b, c]) { w.length = 0; const me = who.run.players[who.id], eye = me.head, hit = (kind: number, n: number, p: any): number => w.push(['ask', 'hit', kind, n, 400, eye.x, eye.y, eye.z, p.x, p.y + 1.2, p.z, (who.world as any).shown]); for (const p of who.run.players) if (p !== me) hit(1, p.n, p.position); for (const p of [...state(who).them, state(who).near]) hit(0, who.run.things.of(p), p.position); (who.client as any).send(w, { to: 0 }); } });
      o(t, 2.2, () => rows.push(alive())); o(t, 2.5, () => { const p = c.run.players[2].position; (c.client as any).send(Array.from({ length: 40 }, () => ['ask', 'throw', p.x, p.y + 1.5, p.z, 0, 5, 0]), { to: 0 }); bags = h.run.players[2].weapons.grenades; }); o(t, 3, () => { live = h.run.players[2].weapons.live.length; });
      o(t, 3.2, () => { (b.client as any).send([['car', 'v2', { dents: [3, [null, 5, { x: 'a', speed: 1e9 }]], broken: ['nothing', 7], damage: 'x', glass: -4, flat: NaN }], ['car', 'v1', { damage: 1, wrecked: 1 }], ['facts', { hand: ['rifle', 1e9, 1e9], battery: 'full', x: 'y'.repeat(900) }]], { to: 0 }); });
      o(t, 3.6, () => { const T = b.run.things, of = T.of.bind(T); T.of = (x: any) => (x === state(b).cars[1] ? 1 : of(x)); }); if (t > 3.6) for (const x of [h, c]) far = Math.max(far, state(x).cars[0].position.distanceTo(V(-6, state(x).cars[0].position.y, 30))); // his record says from now on that the first car is where his own one is
      o(t, 5, () => rows.push(alive()));
    } }); assert.deepEqual([r.errors, r.fails], [[], []]); assert.deepEqual(rows, ['xxxxxxx', 'xxxxxxx'], 'who still lives after what two of them have claimed'); assert.deepEqual([bags, live], [0, 0], 'grenades he has not got'); assert.ok(far < 0.5, `the first car stands ${far.toFixed(1)} m from its place`);
    for (const c of r.copies) { const car = state(c).cars[1]; assert.ok(car.fresh.every((d: any) => Object.values(d).every(Number.isFinite)) && car.dents.every((d: any) => d.speed <= 60), `${c.key}: ${JSON.stringify(car.dents)}`); assert.ok(!state(c).cars[0].wrecked && car.damage < 0.5 && !car.broken.has('nothing'), c.key); assert.equal(c.run.players[1].weapons.current?.id ?? 'grenade', 'grenade'); }
  });
  test('what a guest shoots with was given to him, and is empty some day: more than he has fired cannot have met anybody', async () => {
    const o = once(), r = await share({ n: 2, play: 7.5, spec: { controls: 'shooter', build(g: any) { g.player.walk(walk); for (const p of g.players) p.weapons.give('pistol', { rounds: 5, spare: 2 }); return { them: Array.from({ length: 16 }, (_, i) => g.people.add('woman_cardigan', { at: [i - 8, -6], facing: 0 })), far: g.people.add('woman_cardigan', { at: [0, -300], facing: 0 }) }; } }, each: (all, t) => {
      const [h, b] = all as [Copy, Copy], me = b.run.players[1], claim = (list: any[]): void => { const e = me.head; (b.client as any).send(list.map((p) => ['ask', 'hit', 0, b.run.things.of(p), 1000, e.x, e.y, e.z, p.position.x, p.position.y + 1.2, p.position.z, (b.world as any).shown]), { to: 0 }); };
      o(t, 1.2, () => claim(state(b).them)); o(t, 2, () => { const dead = state(h).them.filter((p: any) => !p.alive).length; assert.ok(dead <= 3, `${dead} are dead, and he has not fired once`); }); for (let k = 0; k < 14; k++) o(t, 2.2 + k * 0.3, () => { b.session.input.bot.press('fire', 0.05); claim(state(b).them); claim([state(b).far]); });
      o(t, 6.5, () => { const dead = state(h).them.filter((p: any) => !p.alive).length; assert.ok(dead <= 7 + 3, `${dead} are dead by seven bullets`); assert.ok(state(h).far.alive && state(h).far.health > 60, `at 300 m: ${state(h).far.health}`); });
    } }); sound(r); const [h] = r.copies as [Copy, Copy]; const n = h.run.players[1].shots; assert.ok(n >= 6 && n <= 7, `${n} shots out of seven`);
  });
  test('grenades fly from wherever somebody sits: as many as he has, they burst at the same place for all, and hurt whoever stands there', async () => {
    const o = once(), seen = new Map<string, string[]>(), left: string[] = [], r = await share({ n: 2, play: 14, spec: { controls: 'shooter', build(g: any) {
      g.player.walk(walk); g.player.warp([0, 0], 0); for (const p of g.players) { p.weapons.give('pistol'); p.weapons.give('grenade', { rounds: 1, spare: 2 }); } g.world.add(slab(0, 2, -24, 40, 4, 1)); return { them: [-2, 0, 2].map((x) => g.people.add('woman_cardigan', { at: [x, -20], facing: 0, health: 60 })) };
    } }, each: (all, t) => {
      o(t, 0.2, () => { for (const c of all) { const list: string[] = []; seen.set(c.key, list); for (const x of new Set([c.run.weapons, ...c.run.players.map((p: any) => p.weapons)]) as Set<any>) { const old = x.blast.bind(x); x.blast = (p: any, ...more: any[]) => { list.push(`${at(p)} by ${more[1]?.n ?? 0}`); old(p, ...more); }; } } });
      for (let k = 0; k < 5; k++) o(t, 1.5 + k * 1.7, () => all[1]!.session.input.bot.press('grenade', 0.05)); o(t, 13, () => { for (const c of all) left.push(`${c.key}: ${c.run.players.map((p: any) => p.weapons.grenades).join()}`); });
    } }); sound(r); const [h, g] = r.copies as [Copy, Copy]; assert.deepEqual(left, ['p0: 3,0', 'p1: 3,0'], 'what each has left, as each copy has it'); assert.equal(seen.get('p0')!.length, 3, `${seen.get('p0')}`); assert.deepEqual(seen.get('p1'), seen.get('p0'), 'the same bursts at the same places');
    assert.ok(state(h).them.some((p: any) => p.health < 60), `nobody hurt, though they burst at ${seen.get('p0')}`); assert.deepEqual(state(g).them.map((p: any) => p.alive), state(h).them.map((p: any) => p.alive));
  });

  test('a picture that cannot be taken is not waited for: after three of them there would be none any more', async () => {
    const s: any = { drawing: 0, readings: { drawn() {} }, engine: { draw() { throw new Error('a dent that is none'); }, device: { queue: { onSubmittedWorkDone: async () => undefined } } } }, draw = (Session.prototype as any).draw; for (let i = 0; i < 5; i++) assert.throws(() => draw.call(s), /none/); assert.equal(s.drawing, 0);
    s.engine.draw = async () => undefined; draw.call(s); assert.equal(s.drawing, 1); await new Promise((r) => setTimeout(r, 5)); assert.equal(s.drawing, 0);
  });
  test('an answer is for the question that was asked, not for the one that has come up meanwhile', async () => {
    for (const both of [true, false]) {
      const o = once(), r = await share({ n: 2, play: 6.5, spec: { controls: 'walk', build(g: any) { g.player.walk(walk); const s: any = { first: null, second: null, at: 0 }; g.run(function* () { yield 1; const a = g.ui.ask('Which way?', { left: 'Left', right: 'Right' }); yield a; s.first = a.value; yield 0.1; const b = g.ui.ask('Shall we tell her?', { yes: 'Yes', no: 'No' }); yield b; s.second = b.value; s.at = g.time; }); return s; } }, each: (all, t) => {
        const paper = (i: number): any => all[i]!.papers.find((p) => p.n === i + 1); o(t, 2.5, () => paper(0).answer('left')); if (both) o(t, 2.6, () => paper(1).answer('right')); o(t, 4.4, () => assert.equal(state(all[0]!).second, null, `both ${both}: nobody has touched the second one`)); o(t, 4.5, () => paper(1).answer('burn it down')); o(t, 5, () => { assert.equal(state(all[0]!).second, null, 'that was no choice'); paper(1).open = null; }); if (!both) o(t, 5.1, () => paper(0).answer('no'));
      } }); sound(r); assert.equal(state(r.copies[0]!).first, 'left'); assert.equal(state(r.copies[0]!).second, both ? null : 'no');
    }
    const o = once(), r = await share({ n: 2, play: 4, spec: { controls: 'walk', build(g: any) { g.player.walk(walk); const s: any = { said: null }; g.run(function* () { yield 1; const a = g.players[1].ui.ask('Still there?', { yes: 'Yes', no: 'No' }); yield a; s.said = a.value; }); return s; } }, each: (all, t) => o(t, 2, () => all[1]!.papers.find((p) => p.n === 2)!.answer('yes')) }); sound(r); assert.equal(state(r.copies[0]!).said, 'yes', 'his own answer counts');
  });
  test('wounds heal by themselves wherever somebody sits, and every copy knows how he is', async () => {
    const o = once(), rows: number[][] = [], r = await share({ n: 2, play: 15.5, spec: { controls: 'shooter', build(g: any) { g.player.walk(walk); g.run(function* () { yield 1; for (const p of g.players) p.hurt(60); yield 12.5; for (const p of g.players) p.hurt(50); }); return {}; } }, each: (all, t) => { for (const k of [3, 9, 13, 15]) o(t, k, () => rows.push(all.flatMap((c) => c.run.players.map((p: any) => Math.round(p.health))))); } });
    sound(r); assert.deepEqual([rows[0], rows[2], rows[3]], [[40, 40, 40, 40], [100, 100, 100, 100], [50, 50, 50, 50]]); const [a, b, c, d] = rows[1]!; assert.ok(a === b && a! > 50 && a! < 90 && Math.abs(c! - a!) < 15 && c === d, `on the way: ${rows[1]}`);
  });
  test('a car that is opened to players on the way, one that comes only then as well: whoever gets in at another copy finds his way out', async () => {
    for (const late of [false, true]) {
      const o = once(), offers: string[] = [], r = await share({ n: 2, play: 7.5, spec: { controls: ['shooter', 'drive'], build(g: any) { g.player.walk(walk); const s: any = { car: late ? null : g.vehicles.add('sedan_us', { at: [6, 2], facing: 0 }) }; g.run(function* () { yield 0.6; s.car ??= g.vehicles.add('sedan_us', { at: [6, 2], facing: 0 }); g.player.boards(s.car, { out: 'Leave it' }); }); return s; } }, each: (all, t) => {
        const [h, g] = all as [Copy, Copy], b = g.session.input.bot; o(t, 1, () => h.run.players[1].warp([4.2, 2], [6, 2])); o(t, 2, () => b.press('interact')); o(t, 4.4, () => { for (const c of all) assert.ok(c.run.players[1].vehicle && c.run.players[1].vehicle === state(c).car, `${c.key}: he is not in it`); offers.push(g.papers.find((p) => p.n === 2)!.offered ?? 'nothing'); b.press('interact'); });
      } }); sound(r); assert.match(offers[0]!, /Leave it/); for (const c of r.copies) assert.equal(c.run.players[1].vehicle, null, `${c.key}: he cannot get out`); assert.deepEqual(unlike(r.copies[0]!, r.copies[1]!), []);
    }
  });
  test('whoever has no body of his own leaves nobody standing beside the car when he gets out', async () => {
    for (const who of [1, 0]) {
      const o = once(), seen: string[] = [], r = await share({ n: 3, play: 9, spec: { controls: ['shooter', 'drive'], build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); const car = g.vehicles.add('sedan_us', { at: [6, 2], facing: 0 }); g.player.boards(car); return { car }; } }, each: (all, t) => {
        const b = all[who]!.session.input.bot; for (const k of [0.3, 5.4]) o(t, k, () => all[0]!.run.players[who].warp([4.2, 2], [6, 2])); for (const k of [1, 3.5, 6.2]) o(t, k, () => b.press('interact')); for (const [k, rides] of [[2.8, true], [5.3, false], [8, true]] as const) o(t, k, () => { for (const c of all) { assert.equal(!!c.run.players[who].vehicle, rides, `${k} s, ${c.key}`); const nobody = c.run.people.all.filter((p: any) => !c.run.players.some((q: any) => q.figure === p)); seen.push(`${c.run.people.all.length}:${nobody.length}`); } });
      } }); sound(r); assert.deepEqual(seen, ['2:0', '2:0', '2:0', '3:0', '3:0', '3:0', '2:0', '2:0', '2:0'], `seat ${who}: people in the world, and those who are nobody's`); for (const c of r.copies.slice(1)) assert.deepEqual(unlike(r.copies[0]!, c), []);
    }
  });

  test('a state in which much changes leaves room for where everybody is; one that cannot be told as fast as it changes comes late, whole, and its author hears of it', async () => {
    for (const many of [200, 900]) {
      const o = once(); let still = 0, seen = 0, last: any = null; const old: number[] = [], r = await share({ n: 2, play: 9, spec: { controls: 'walk', build(g: any) { g.player.walk(walk); return { birds: Array.from({ length: many }, () => ({ x: 0, y: 0, z: 0 })), at: 0, rest: false }; }, update(g: any, s: any) { if (g.time > 7) { s.rest = true; return; } s.at = g.time; s.birds.forEach((b: any, i: number) => { b.x = Math.sin(g.time + i) * 20; b.y = 5 + Math.sin(g.time * 2 + i); b.z = Math.cos(g.time + i) * 20; }); } },
        each: (all, t) => { all[0]!.session.input.bot.vector('move', 0, 1); const p = all[1]!.run?.players[0].position; if (!p) return; if (t > 3 && t < 7 && last) { seen++; if (p.distanceTo(last) < 1e-4) still++; old.push(state(all[0]!).at - state(all[1]!).at); } last = p.clone(); o(t, 1, () => undefined); } });
      sound(r); const [h, g] = r.copies as [Copy, Copy], late = old.reduce((a, b) => a + b, 0) / old.length; assert.ok(still < seen * 0.1, `${many}: he stands still in ${still} of ${seen} pictures`); assert.ok(late < (many > 500 ? 1.6 : 0.5), `${many}: the state is ${late.toFixed(2)} s old`); assert.ok(r.weights[0]! < 66000, `${r.weights[0]} letters a second`);
      assert.ok(state(g).birds.every((b: any, i: number) => Math.abs(b.x - state(h).birds[i].x) < 0.01 && Math.abs(b.y - state(h).birds[i].y) < 0.01), `${many}: not all of it has come`); assert.equal(h.world.missed.size > 0, many > 500, `${[...h.world.missed]}`);
    }
  });

  test('a goal that is the place of a thing moves no thing, a state that knows where somebody is does not hold him, and a table that is sorted is the same table for all', async () => {
    const far: number[] = [], stood = new Set<string>(), r = await share({ spec: { controls: 'walk', build(g: any) {
      g.player.walk({ ...walk, at: [0, 6] }); const signs = [[-6, -4], [6, -4], [0, -12]].map(([x, z]) => ({ done: false, thing: g.world.add(slab(x!, 0.5, z!, 0.5, 1, 0.5), { solid: false }) })), crews = g.players.map((p: any) => ({ p, points: 0, name: `crew ${p.n}` })), s: any = { signs, target: signs[0]!.thing.position, crews, first: crews[0], his: g.players[1].position };
      for (const it of signs) g.player.usable(it.thing, { label: 'Show it', reach: 2.4, when: () => !it.done, use() { it.done = true; } }); g.run(function* () { yield 1; crews[1].points = 3; s.crews.sort((a: any, b: any) => b.points - a.points); yield 1; s.first.points = 7; s.crews.sort((a: any, b: any) => b.points - a.points); }); return s;
    }, update(g: any, s: any) { s.target = s.signs[Math.floor(g.time) % 3].thing.position; } }, n: 2, play: 6.5, each: (all, t) => { for (const c of all) { c.session.input.bot.vector('move', 0, t < 5 ? 1 : 0); if (c.id === 1) far.push(c.run.players[1].position.z); stood.add(state(c).signs.map((x: any) => at(x.thing.position)).join(' ')); } } });
    sound(r); const [h, g] = r.copies as [Copy, Copy]; assert.deepEqual([...stood], ['-6.0,0.5,-4.0 6.0,0.5,-4.0 0.0,0.5,-12.0'], 'the signs wander about');
    const went = 6 - g.run.players[1].position.z; assert.ok(went > 6, `he has walked ${went.toFixed(1)} m in five seconds`); for (let i = 1; i < far.length; i++) assert.ok(far[i]! < far[i - 1]! + 0.05, 'he is set back');
    const of = (c: Copy): string => `${state(c).first.name} has ${state(c).first.points}; ${state(c).crews.map((x: any) => `${x.name} ${x.points}`).join(', ')}`; assert.equal(of(h), 'crew 1 has 7; crew 1 7, crew 2 3'); assert.equal(of(g), of(h)); assert.deepEqual(unlike(h, g), []);
  });
});
