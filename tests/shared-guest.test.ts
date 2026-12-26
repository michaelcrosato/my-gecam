// One world on several machines, seen from those who are told: what a guest does, has and sees is the same as at the copy that decides, and what he claims is only granted if it can be true. Found by a
// reader who tried to break it. How a round goes as a whole: shared.test.ts.
import { type Copy, load, type Shared, share, unlike } from './shared-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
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
        const c = all[who]!, g = all[1]!; if (!slow && c.world) { slow = true; const s = c.session as any, step = s.step.bind(s), turn = s.turn.bind(s); s.round.spends = () => budget >= 1; s.step = () => { budget--; step(); }; s.turn = (now: number, seen: boolean) => { const at = s.round.round.now; budget = Math.min(6, budget + Math.max(0, at - last) * able); last = Math.max(last, at); if (budget >= 1) turn(now, seen); }; const w = g.world as any, ask = w.ask.bind(w); w.ask = (what: string, ...n: number[]) => { if (what === 'hit') asked++; ask(what, ...n); }; }
        g.session.input.bot.set('aim', true); aim(g, state(g).w.joint('chest').getWorldPosition(V(0, 0, 0))); if (t > 1 && t < 10 && t >= next) { next = t + 0.35; g.session.input.bot.press('fire', 0.05); } if (t > 3) late = Math.max(late, t - (c.world as any).n / 60);
      } }); sound(r); assert.ok(late < (who ? 0.45 : 1.3), `${late.toFixed(1)} s behind with ${able} steps a second`); assert.ok(asked > 15 && granted > asked * 0.8, `${granted} of ${asked} hits counted`);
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
