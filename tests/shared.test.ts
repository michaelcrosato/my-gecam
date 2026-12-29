// One world on several machines: whole rounds with the hub's own code and real sessions of the engine, late, jittery and lossy, on a clock that nobody waits for. How the numbers travel: shared-wire.test.ts;
// a finished page in the harness itself: shared-page.test.ts.
import { type Copy, counted, keys, load, type Plan, type Shared, share, unlike } from './shared-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, describe, test } from 'node:test';
import { Group, MeshStandardMaterial, Texture } from 'three/webgpu';
import { tongue } from '../engine/src/core/tongue.ts';
import { Door } from '../engine/src/place/buildings/doors.ts';
import './flight-lab.ts'; // somebody who draws dials
import { oval } from './labs/cars/route.ts';
import { playRound } from '../engine/src/hub/play.ts';
import { sessionOf, slab, V } from './seats-lab.ts';

/** Nobody has anything against it: the hub, its client, the measure of how the others move, the engine. */
function clean(r: Shared, what = ''): void {
  assert.deepEqual(r.errors, [], what); assert.deepEqual(r.fails, [], what); assert.deepEqual([...new Set(r.issues)], [], what); assert.deepEqual(r.warnings, [], what); assert.equal(r.record?.status, 'played', `${what}: ${r.record?.reason}`); assert.deepEqual(r.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`), [], what);
  for (const c of r.copies) { assert.deepEqual([...c.world.complaints], [], `${what} ${c.key}`); assert.equal(c.world.odd, null); assert.ok(c.longest <= 1100, `${c.longest} letters in one message`); } if (r.copies.filter((c) => c.alive).length > 1) r.rates.forEach((x, i) => { if (r.copies[i]!.alive) assert.ok(x > 29 && x < 60.5, `${what} ${r.copies[i]!.key}: ${x.toFixed(1)} a second`); });
}
const log = (c: Copy): string[] => c.run.journal.map(([, w]: [number, string]) => w), state = (c: Copy): any => (c.session as any).state, at = (v: any): string => v.toArray().map((x: number) => (Math.round(x * 10) / 10 + 0).toFixed(1)).join(), once = (): ((t: number, when: number, fn: () => void) => void) => { const did = new Set<number>(); return (t, when, fn) => { if (t >= when && !did.has(when)) { did.add(when); fn(); } }; };
const paint = new MeshStandardMaterial(), look = new Proxy({ has: () => false, worn: () => null, brass: paint, steel: paint } as any, { get: (t, k) => t[k] ?? (() => paint) }), walk = { at: [0, 0] as [number, number], facing: 0, as: ['police_vest', 'man_denim_jacket'] };
const door = (g: any, x: number, z: number): Door => { const root = slab(0, 0, 0, 0.01, 0.01, 0.01); g.scene.add(root); root.updateMatrixWorld(true); const d = new Door(g.root, { root, at: [x, 0, z], yaw: 0, way: 1, width: 0.9, height: 2.05, rooms: ['hall', 'outside'], look, spec: {} as any, across: [0, 0, 1], high: false }); g.engine.use(`door ${x}`, { step: (dt: number) => d.step(dt) }, 7.5); return d; };
const turn = (c: Copy, at_: any): void => { const me = c.run.players[c.id], e = me.cam.position; me.heading = (Math.atan2(at_.x - e.x, -(at_.z - e.z)) * 180) / Math.PI; me.pitch = (Math.atan2(at_.y - e.y, Math.hypot(at_.x - e.x, at_.z - e.z)) * 180) / Math.PI; };

describe('one world, several copies', () => {
  before(load);
  const strollers = { controls: 'shooter', build(g: any) { g.player.walk(walk); for (let i = 0; i < 6; i++) { const p = g.people.add('woman_cardigan', { at: [i * 2 - 6, -8], facing: 90 }); g.run(function* () { for (;;) { yield p.goTo([g.rng.range(-9, 9), g.rng.range(-16, -6)]); yield 0.3; } }); } return {}; } };
  const strolls = (o: Partial<Plan>, seed = 3): Promise<Shared> => { const k = keys(seed); return share({ spec: strollers, n: 2, play: 9, ...o, each: (all, t) => { for (const c of all) if (c.key !== 'server' && c.alive) k(c, t); } }); };

  test('everybody walks on his own copy and is seen on the others, on slow screens and fast ones', async () => {
    for (const hz of [22, 60, 144]) { const r = await strolls({ hz }); clean(r, `${hz}`); assert.equal(r.pictures.length, 2); for (const p of r.pictures) assert.ok(p.judged && p.lag - p.network < 150 && p.still < 0.06 && p.jumps < 0.2, JSON.stringify(p)); }
  });
  test('feet stand as still on the ground for whoever is told of somebody as on the copy that moves him', async () => {
    const was = new Map<string, { feet: number[][]; t: number }>(), slip = new Map<string, number[]>(), r = await share({
      spec: { controls: 'walk', build(g: any) { g.player.walk({ ...walk, at: [0, 20] }); const w = g.people.add('woman_cardigan', { at: [4, 20], facing: 0 }); g.run(function* () { for (;;) { yield w.goTo([4, -20]); yield 1; yield w.goTo([4, 20]); yield 1; } }); return { w }; } }, n: 2, play: 14,
      each: (all, t) => {
        for (const c of all) c.session.input.bot.vector('move', 0, t % 5 > 3.6 ? 0 : 1);
        for (const c of all) for (const [name, p] of [['one', c.run.players[0].person], ['two', c.run.players[1].person], ['she', state(c).w]] as const) {
          const key = `${name} ${c.key}`, feet = ['leftFoot', 'rightFoot'].map((j) => p.joint(j).getWorldPosition(V(0, 0, 0)).toArray() as number[]), o = was.get(key); was.set(key, { feet, t }); if (!o || t <= o.t || t < 1.5 || p.speed < 0.5) continue;
          const k = feet[0]![1]! < feet[1]![1]! ? 0 : 1; (slip.get(key) ?? slip.set(key, []).get(key)!).push(Math.hypot(feet[k]![0]! - o.feet[k]![0]!, feet[k]![2]! - o.feet[k]![2]!) / (t - o.t)); // the lower one bears him
        }
      },
    }), half = (key: string): number => { const l = slip.get(key)!.sort((a, b) => a - b); return l[l.length >> 1]!; }; assert.deepEqual([r.errors, r.fails], [[], []]);
    for (const [name, own, other] of [['one', 'p0', 'p1'], ['two', 'p1', 'p0'], ['she', 'p0', 'p1']]) assert.ok(half(`${name} ${other}`) < half(`${name} ${own}`) + 0.05, `${name}: ${half(`${name} ${other}`).toFixed(2)} m/s, on the own copy ${half(`${name} ${own}`).toFixed(2)}`);
  });
  test('any copy may decide, also one without a player; one alone plays on', async () => {
    for (const o of [{ n: 3, host: 1 }, { n: 4 }, { n: 2, server: true }, { n: 1 }]) { const r = await strolls(o, 5), what = JSON.stringify(o); clean(r, what); assert.deepEqual(r.record.standings.flat().sort(), Array.from({ length: o.n }, (_, i) => i), what); assert.equal(r.copies.find((c) => c.world.decides)!.key, o.server ? 'server' : `p${o.host ?? 0}`); for (const c of r.copies) assert.equal(c.bench.warmed, c.key === 'server' ? 0 : 1, 'whoever only runs the rules needs no graphics card'); for (const p of r.pictures) assert.ok(p.judged && p.lag - p.network < 90 * p.hops + 60, `${what}: ${JSON.stringify(p)}`); if (o.n > 2) assert.ok(Math.max(...r.weights) < 20000, `${r.weights}`); }
  });

  test('what the rules do is done on every copy: people, a door, lamps, things, sounds, cuts, words, and what the game keeps', async () => {
    const sounds: string[][] = [[], []], r = await share({
      spec: { controls: ['shooter', 'drive'], build(g: any) {
        g.player.walk(walk); const s: any = { door: door(g, 12, -6), ray: g.people.add('woman_cardigan', { at: [-3, -8], facing: 90, name: 'Ray' }), foe: g.people.add('fighter_afghan', { at: [20, -20], facing: 180 }), lamp: g.light.lamp({ at: [0, 3, -4], lm: 800 }), box: g.world.add(slab(3, 0.5, -3, 1, 1, 1)), key: slab(-8, 1, -8, 0.2, 0.2, 0.2), found: 0, list: [1, 2], who: null, at: V(1, 2, 3), met: new Map(), get twice() { return s.found * 2; }, late: null, twin: null, hum: g.sound.play('tv_static', { at: [0, 1, 0], loop: true }) }; g.scene.add(s.key);
        g.run(function* () {
          yield 1; s.ray.goTo([1, -8]); g.ui.goal('Find the box'); g.sound.play('knock_door', { at: [1, 1, 1] }); s.lamp.on = false; s.found = 2; s.who = s.ray; s.door.open(0.5); s.met.set(g.players[1], 'twice');
          yield 1; s.ray.say('Over here!'); s.box.position.y = 2; s.key.visible = false; s.at.set(9, 8, 7); s.hum.stop(0.3); g.cam.exposure = -0.5; g.cam.cut(() => g.cam.tripod([5, 5], s.ray)); g.sky.glow = 0.12;
          yield 0.5; s.late = g.people.add('man_denim_jacket', { at: [-3, 5], facing: 10, name: 'Late' }); s.late.act('wave', { loop: true }); s.late.hold('rifle'); s.twin = g.people.add('woman_cardigan', { at: [-6, 5], like: s.ray, name: 'Twin' }); s.lamp2 = g.light.lamp({ at: [4, 2, 4], lm: 300 }); s.list.push(3); s.car = g.vehicles.add('sedan_us', { at: [-12, 0], facing: 45 });
          yield 0.5; s.foe.hit(500, V(20, 1, -10)); g.fx.burst('smoke', V(1, 1, 1), { size: 2 }); g.players[1].ui.tell('Only for you'); g.players[1].warp([3, 6], 90); g.world.remove(s.box); s.lamp.on = true; s.lamp.level = 0.4;
        }); return s;
      }, update(g: any, s: any) { s.ticks = Math.floor(Math.min(g.time, 5) * 2); } }, n: 2, play: 8.2,
      each: (all, t) => { if (t < 0.03) all.forEach((c, i) => { const p = c.run.sound, was = p.play; void was; c.run.common.set('sound', new Proxy({}, { get: (_, k) => (k === 'step' || k === 'frame' || k === 'end' || k === 'then' ? undefined : (...a: any[]) => { if (k !== 'contact') sounds[i]!.push(`${String(k)} ${typeof a[0] === 'object' ? '' : a[0]}`); return { done: false, stop() { sounds[i]!.push(`stop ${a[0]}`); } }; }) })); }); },
    }), [h, g] = r.copies as [Copy, Copy]; assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]);
    assert.deepEqual(unlike(h, g), []); const s = state(g); assert.ok(s.ray === g.run.things.get('person', h.run.things.of(state(h).ray)) && s.who === s.ray && s.late.name === 'Late' && s.twice === 4 && s.met.get(g.run.players[1]) === 'twice'); assert.equal(at(s.at), '9.0,8.0,7.0'); const dye = (p: any): string => { let d = ''; p.object.traverse((o: any) => { if (!d && o.userData.dye) d = JSON.stringify(o.userData.dye); }); return d; }; assert.deepEqual([dye(s.twin), dye(s.ray)], [dye(state(h).ray), dye(state(h).ray)], 'his clothes are others here'); assert.equal(s.foe.alive, false); assert.ok(s.door.isOpen);
    assert.deepEqual(sounds[1]!.filter((x) => !/engine/.test(x)), sounds[0]!.filter((x) => !/engine/.test(x)), 'they hear something else'); assert.ok(sounds[1]!.includes('knock_door'.replace(/^/, 'play '))); const papers = g.papers.find((p) => p.n === 2)!.told; for (const x of ['goal Find the box', 'subtitle Over here!', 'tell Only for you']) assert.ok(papers.includes(x), `${x}: ${papers}`); assert.ok(!h.papers.find((p) => p.n === 1)!.told.some((x) => /Only/.test(x)));
    const me = g.run.players[1]; assert.equal(at(me.position), '3.0,0.0,6.0'); assert.equal(me.cam.exposure, -0.5); assert.ok(me.g.cam.holder?.constructor.name === h.run.players[0].g.cam.holder?.constructor.name, 'the cut did not come'); assert.equal(g.run.sky.glow, 0.12);
  });

  test('no sentence travels: each is a line of the list with what stands in its blanks, and is the same sentence again where it arrives', async () => {
    const lines = { 'goal.find': 'Find the {what}', 'word.box': 'red box', 'say.here': 'Over here, {name}!', 'tell.left': { one: 'One is left', other: '{count} are left' }, 'use.lever': 'Pull the lever', 'ask.way': 'Which way?', 'answer.left': 'To the left', 'answer.right': 'To the right', 'end.out': 'Everybody out', 'end.first': '{name} was first', 'state.quiet': 'All is quiet' };
    tongue.start((id) => (id === 'game-lines' ? JSON.stringify({ version: 1, language: 'en', lines, names: ['Ray'] }) : null), null, null, []); let sent = '', heard = ''; const o = once();
    try {
      const r = await share({
        spec: { controls: 'shooter', build(g: any) {
          g.player.walk(walk); const s = { ray: g.people.add('woman_cardigan', { at: [-3, -8], facing: 90, name: 'Ray' }), word: '', way: '' }, other = g.players[1];
          g.run(function* () {
            yield 1; g.ui.goal('Find the red box'); s.word = 'All is quiet'; g.player.usable([1, 1, 1], { label: 'Pull the lever', use() {} }); s.ray.say(`[whisper] Over here, ${other.name}!`); other.ui.tell('One is left', { title: '3 are left' });
            yield 1; const q = g.as(other, () => g.ui.ask('Which way?', ['To the left', 'To the right'])); yield q; s.way = q.value; yield 1; g.end({ won: true, title: 'EVERYBODY OUT', lines: [`${other.name} was first`] });
          }); return s;
        } }, n: 2, play: 12,
        each: (all, t) => { const [h, g] = all as [Copy, Copy]; o(t, 0, () => { for (const c of [h, g]) { const w = (c.world as any).round, send = w.send.bind(w); w.send = (d: unknown, q: object) => { if (typeof d !== 'string') sent += JSON.stringify(d); return send(d, q); }; } const { ray } = state(g), say = ray.say.bind(ray); ray.say = (text: string, how: object) => { heard = text; return say(text, how); }; }); o(t, 4, () => g.papers.find((p) => p.n === 2)!.answer('To the right')); },
      }), [h, g] = r.copies as [Copy, Copy], told = g.papers.find((p) => p.n === 2)!.told; assert.deepEqual([r.errors, r.issues, r.warnings], [[], [], []]);
      for (const x of ['goal Find the red box', 'tell One is left', 'ask Which way?']) assert.ok(told.includes(x), `${x}: ${told.join(', ')}`); assert.equal(state(g).word, 'All is quiet'); assert.equal(state(h).way, 'To the right'); assert.equal(heard, `[whisper] Over here, ${g.run.players[1].name}!`);
      assert.deepEqual([g.run.over!.title, g.run.over!.lines], ['EVERYBODY OUT', [`${g.run.players[1].name} was first`]]); assert.match(sent, /"say\.here"/); assert.doesNotMatch(sent, /Find the|red box|Over here|is left|are left|Pull the|Which way|To the|EVERYBODY|Everybody|was first|All is/); assert.deepEqual([...h.world.lines.unlisted, ...g.world.lines.unlisted], []);
    } finally { tongue.start(() => null, null, null, []); }
  });

  test('a game with one picture for all gives everybody online a crew of his own: "film the players" means him, a scene is a scene for all', async () => {
    const o = once(), r = await share({
      spec: { controls: 'walk', together: 'same-screen co-op 2-4', build(g: any) { g.player.walk({ at: [0, 0], facing: 180, as: ['police_vest', 'man_denim_jacket'] }); const ray = g.people.add('woman_cardigan', { at: [4, -6], facing: 180, name: 'Ray' }); g.run(function* () { yield 2; g.cam.film(ray, { style: 'documentary' }); yield 2; g.cam.film(g.players, { style: 'documentary', distance: 4 }); }); return { ray }; } }, n: 2, play: 8,
      each: (all, t) => {
        const whom = (c: Copy): string => { const h = c.run.players[c.id].cam.holder; return `${h?.constructor.name} ${h?.who?.name ?? ''}`; }, names = (): string[] => all.map(whom), each = ['Operator Red Fox', 'Operator Blue Otter'];
        o(t, 1.5, () => { assert.deepEqual(names(), each); for (const c of all) assert.ok(c.run.crews && c.run.players[c.id].filmed, 'the stick means what it looks like in the picture'); }); o(t, 3.5, () => assert.deepEqual(names(), ['Operator Ray', 'Operator Ray'])); o(t, 5, () => assert.deepEqual(names(), each));
      },
    }); assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]);
  });

  test('what is the game\'s own and stands in its state is known everywhere: something that comes into a hand later, a leaf that swings in its frame, and what one holds that is in no library', async () => {
    const club = (): Group => { const g = new Group(); g.add(slab(0, 0.4, 0, 0.05, 0.8, 0.05)); return g; }, o = once(), r = await share({
      spec: { controls: 'walk', build(g: any) { g.player.walk(walk); const ray = g.people.add('woman_cardigan', { at: [4, -6], facing: 180, name: 'Ray' }), frame = new Group(), leaf = slab(0.5, 1, 0, 1, 2, 0.05), s: any = { ray, clubs: new Map(g.players.map((p: any) => [p, club()])), gate: { leaf }, spare: [club()] }; frame.add(leaf); g.world.add(frame, { at: [9, 0, -9], solid: false });
        g.run(function* () { yield 1; ray.hold(s.spare[0]); g.players[1].person.hold(s.clubs.get(g.players[1])); g.players[0].person.hold('cup', 'left'); yield 2; ray.hold(null); g.players[1].person.hold(null); }); return s; }, update(g: any, s: any) { s.gate.leaf.rotation.y = Math.min(1.2, g.time * 0.4); } }, n: 2, play: 6,
      each: (all, t) => { const [h, g] = all as [Copy, Copy], A = state(h), B = state(g); o(t, 2.5, () => { assert.ok(B.ray.holding() === B.spare[0] && A.ray.holding() === A.spare[0], 'Ray holds nothing'); assert.ok(g.run.players[1].person.holding() === B.clubs.get(g.run.players[1]), 'he does not see it in his own hand'); assert.equal(g.run.players[0].person.holding('left')?.name, 'cup'); });
        o(t, 5, () => { assert.ok(!B.ray.holding() && !g.run.players[1].person.holding()); assert.ok(Math.abs(B.gate.leaf.rotation.y - 1.2) < 0.02 && B.gate.leaf.parent.position.x === 9, `the gate stands at ${B.gate.leaf.rotation.y}`); }); },
    }); assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); for (const c of r.copies) assert.equal(c.world.odd, null);
  });

  test('the example of the help page is a game: two walk up to the gate, and it opens for both', async () => {
    const page = fs.readFileSync(new URL('../engine/src/hub/shared-world/HELP.md', import.meta.url), 'utf8'), code = /```ts\n[^\n]*\n([\s\S]*?)```/.exec(page)![1]!, spec = new Function('bars', `return { controls: 'walk', together: 'split-screen co-op 2-3', ${code.replace(/\bbars\b/, 'bars()').replace("'man_hoodie', 'woman_brown_jacket'", "'police_vest', 'man_denim_jacket'")} }`)(() => slab(0, 1, 0, 4, 2, 0.1)), o = once(), read: string[] = [];
    const r = await share({ spec, n: 2, play: 14, each: (all, t) => { for (const c of all) { c.run.players[c.id].heading = 0; c.session.input.bot.vector('move', 0, c.run.players[c.id].position.z > -7.6 ? 1 : 0); } o(t, 2, () => { state(all[0]!).scared = 1; }); o(t, 2.6, () => { for (const c of all) read.push(`${state(c).scared > 0}`); }); } }), [h, g] = r.copies as [Copy, Copy];
    assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); assert.deepEqual(read, ['true', 'true']); for (const c of [h, g]) assert.ok(state(c).open === 1 && Math.abs(state(c).gate.position.y - 2.2) < 0.02, `${c.key}: ${state(c).open}, ${state(c).gate.position.y}`); assert.notEqual(state(h).gate, state(g).gate);
  });

  test('what players elsewhere cannot get is named for whoever makes the game: a mesh made on the way, a drawing in a call', async () => {
    const r = await share({ spec: { controls: 'walk', build(g: any) { g.player.walk(walk); g.run(function* () { yield 1; g.world.add(slab(3, 1, 3, 1, 1, 1)); g.ui.note('The map', { draw: () => undefined }); g.ui.tell('Fine'); }); return {}; } }, n: 2, play: 3 }), [h, g] = r.copies as [Copy, Copy];
    assert.deepEqual([r.errors, r.fails, r.issues], [[], [], []]); assert.equal(h.world.missed.size, 2); assert.match([...h.world.missed].join(), /mesh of its own.*g\.ui\.note/s); const { told } = g.papers.find((p) => p.n === 2)!; assert.ok(told.includes('note The map') && told.includes('tell Fine'), told.join());
  });

  test('two copies that have not built the same world are told so, and one that changes as soon as play begins is no other world', async () => {
    for (const odd of [false, true]) {
      const r = await share({ spec: { controls: 'walk', build(g: any) { g.player.walk(walk); if (odd && g.players[0].here) g.people.add('woman_cardigan', { at: [5, 5], facing: 0 }); g.run(function* () { for (let i = 0; i < 6; i++) { yield 0.05; g.people.add('woman_cardigan', { at: [i * 2, -8], facing: 0 }); } }); return {}; } }, n: 2, play: 3 }), [h, g] = r.copies as [Copy, Copy];
      assert.deepEqual([r.errors, r.fails, r.issues], [[], [], []]); if (odd) assert.match(h.world.odd!, /Blue Otter has built another world: 2 of the kind "person" there, 3 here/); else assert.deepEqual([h.world.odd, unlike(h, g)], [null, []]);
    }
  });

  test('he asks, and it is done: a door, something to take that came later, a question; on his own copy the hand moves at once', async () => {
    const o = once(); let asked = 0, granted = 0; const r = await share({
      spec: { controls: 'shooter', build(g: any) {
        g.player.walk({ ...walk, at: [0, 0] }); const s: any = { door: door(g, 1.6, -1.1), taken: 0, by: null, open: false, said: null }; g.player.usable([1.3, 1, 1], { label: 'Pull the lever', use(who: any) { s.by = who; who.ui.tell('It moves'); }, when: () => s.taken > 0 });
        g.run(function* () { yield 2; g.player.usable([1.2, 1, 0], { label: 'Take the key', when: (who: any) => s.open && who.n === 2 && !s.taken, use(who: any) { s.taken++; g.log('taken by', who.name); who.torch.battery = 0.35; } }); yield 1; s.open = true; yield () => s.by; const q = g.ui.ask('Which way?', { left: 'Left', right: 'Right' }); yield q; s.said = q.value; }); return s;
      } }, n: 2, play: 10,
      each: (all, t) => {
        const [h, g] = all as [Copy, Copy], b = g.session.input.bot, offered = (): string => g.papers.find((p) => p.n === 2)!.offered ?? ''; o(t, 0.2, () => turn(g, V(1.7, 1, -1.1))); o(t, 0.8, () => { assert.match(offered(), /Open the door/); b.press('interact'); }); o(t, 2.5, () => { turn(g, V(1.2, 1, 0)); assert.doesNotMatch(offered(), /key/); });
        o(t, 3.8, () => { assert.equal(offered(), 'Take the key', 'the other copy knows when it is there'); b.press('interact'); asked = t; }); if (asked && !granted && state(h).taken) granted = t; o(t, 5, () => { assert.doesNotMatch(offered(), /key/); turn(g, V(1.3, 1, 1)); }); o(t, 5.5, () => { assert.equal(offered(), 'Pull the lever', 'a condition of the game that both copies have'); b.press('interact'); });
        o(t, 7.5, () => { assert.ok(g.papers.find((p) => p.n === 2)!.told.includes('ask Which way?')); });
      },
    }), [h, g] = r.copies as [Copy, Copy]; assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); assert.ok(state(h).door.isOpen && state(g).door.isOpen); assert.equal(state(h).taken, 1); assert.ok(granted - asked < 0.3, `${(granted - asked).toFixed(2)} s`); assert.ok(state(g).by === g.run.players[1]); assert.ok(g.papers.find((p) => p.n === 2)!.told.includes('tell It moves')); assert.ok(log(h).some((l) => /taken by Blue Otter/.test(l)));
    assert.ok(Math.abs(g.run.players[1].torch.battery - 0.35) < 0.02, 'the rules gave him a battery, and he has none'); assert.equal(state(h).said, null, 'nobody has answered');
  });

  test('questions: the same one to two players, one in the very first step, one whose time runs out, one to everybody while somebody leaves', async () => {
    const as = ['police_vest', 'man_denim_jacket', 'man_denim_jacket'], paper = (c: Copy): any => c.papers.find((p) => p.n === c.id + 1);
    const two = await share({ n: 3, play: 3, spec: { build(g: any) { g.player.walk({ at: [0, 0], as }); const s: any = { all: [] }; g.after(1, () => { s.all = g.players.slice(1).map((p: any) => p.ui.ask('Ready?', { ok: 'Yes' })); }); return s; } }, each: (all, t) => { if (t > 1.5) for (const c of all.slice(1)) paper(c).answer('ok'); } }); assert.deepEqual([two.errors, two.fails], [[], []]); assert.deepEqual(state(two.copies[0]!).all.map((q: any) => q.value), ['ok', 'ok']);
    for (const server of [false, true]) { const r = await share({ n: 2, play: 3, server, spec: { build(g: any) { g.player.walk({ at: [0, 0], as }); const s: any = { way: 0 }; g.run(function* () { const q = g.players[1].ui.ask('Which way?', { a: 'Left', b: 'Right' }); yield q; s.way = q.value; const p = g.players[1].ui.ask('And now?', { c: 'On', d: 'Back' }, { seconds: 1 }); yield p; s.late = p.value; }); return s; } }, each: (all, t) => { const him = paper(all[1]!); if (t > 1 && him.lastAsked && him.told.length < 9 && !him.did) { him.did = true; him.answer('b'); } if (t > 2 && him.lastAsked && !him.lastAsked.done) him.lastAsked.done = true; } }); assert.deepEqual([r.errors, r.fails], [[], []]); const s = state(r.copies.find((c) => c.world.decides)!); assert.equal(s.way, 'b'); assert.equal(s.late, null, 'nobody has answered: null, as on his own screen'); }
    const quick = await share({ n: 2, play: 2, spec: { build(g: any) { g.player.walk({ at: [0, 0], as }); const s: any = { said: 'waits' }; g.run(function* () { const him = g.players[1], q = him.ui.ask('Ready?', { a: 'Yes' }, { seconds: 0.01 }); if (him.here) q.done = true; yield q; s.said = q.value; }); return s; } } }); assert.deepEqual([quick.errors, state(quick.copies[0]!).said], [[], null], 'over within the very first step');
    const left = await share({ n: 3, play: 4, leaves: { who: 1, at: 1.2 }, spec: { build(g: any) { g.player.walk({ at: [0, 0], as }); const s: any = { said: [] }; g.run(function* () { yield 0.5; for (const text of ['Which?', 'And then?']) { const q = g.ui.ask(text, { a: 'Amber', b: 'Blue' }); yield q; s.said.push(q.value); } }); return s; } }, each: ([h, , c], t) => { if (t > 2 && t < 2.02) assert.deepEqual([state(h!).said, paper(h!).lastAsked.done, paper(c!).lastAsked.done], [[], false, false], 'who has left has answered for everybody'); if (t > 2.1 && t < 2.12) paper(c!).answer('b'); if (t > 3 && t < 3.02) paper(h!).answer('a'); } }), [h, , c] = left.copies as [Copy, Copy, Copy];
    assert.deepEqual([left.errors, left.fails], [[], []]); assert.deepEqual(state(h).said, ['b', 'a']); assert.ok(paper(c).lastAsked.done, 'the last question stays on his screen'); assert.deepEqual([...h.world.complaints, ...c.world.complaints], []);
  });
  test('whoever left while the worlds were still being made is not in them: nobody waits for him', async () => {
    for (const at of ['before', 'before he stands there', 'when he stands there']) { // the last two at a `yield` of the build
      const { s, bench } = sessionOf({ together: 'split-screen co-op 2', *build(g: any) { yield; g.player.walk(walk); yield; return {}; } }), on: Record<string, (e: unknown) => void> = {}, client: any = { on(k: string, f: () => void) { on[k] = f; return () => {}; }, time: () => -Infinity, ready() {}, fail() {} }, leaves = (): void => on['leave']!({ id: 1, reason: 'left' }), make = bench.piecemeal.bind(bench); let n = 0;
      bench.piecemeal = (next, between) => make(next, async () => { if (++n === (at === 'before he stands there' ? 1 : 2) && at !== 'before') leaves(); await between?.(); });
      s.screens = { show() {}, sign() {}, async loading() { await new Promise(setImmediate); if (at === 'before') leaves(); } } as any; await playRound(s, client, { me: 0, host: 0, players: [{ id: 0, name: 'A', color: '' }, { id: 1, name: 'B', color: '' }], mode: 'shared-world', play: 'co-op', seed: 1, limitMs: 60000 }, () => undefined); const [a, b] = s.run.players as any[]; try { assert.deepEqual([a.gone, a.out, a.alive, b.gone, b.out, b.alive, b.mode], [false, false, true, true, true, false, 'none'], at); } finally { on['end']!({}); }
    }
  });
  test('what the game does once is there at once: a gate that is hidden, a lamp that burns down, a loop somebody has begun and stops', async () => {
    const heard: string[][] = [[], []]; let first = true, late = 9; const r = await share({ n: 2, play: 3, spec: { build(g: any) { g.player.walk(walk); const gate = g.world.add(slab(0, 1, -4, 1, 1, 1)); g.after(1, () => { gate.visible = false; g.players[1].torch = { on: true, battery: 1, drain: 1 / 480, at: 'camera' }; }); g.as(g.players[0], () => g.run(function* () { yield 1; const loop = g.sound.play('tv_static', { loop: true }); yield 0.5; loop.stop(); })); return { gate }; } }, each: (all, t) => {
      if (first) { first = false; all.forEach((c, i) => c.run.common.set('sound', new Proxy({ play(id: string) { heard[i]!.push(id); return { done: false, stop() { heard[i]!.push('stop'); } }; } } as any, { get: (o, k) => o[k] ?? (() => undefined) }))); } if (!state(all[1]!).gate.visible) late = Math.min(late, t - 1);
    } }); assert.deepEqual([r.errors, r.fails], [[], []]); assert.ok(late < 0.5, `the gate goes ${late.toFixed(2)} s late`); const [a, b] = r.copies.map((c) => c.run.players[1].torch); assert.equal(b.drain, a.drain); assert.ok(b.battery < 0.9975, 'it never runs down'); assert.deepEqual(heard, [['tv_static', 'stop'], ['tv_static', 'stop']]);
  });

  test('what the one who decides changes by using something the others see; and a press as short as a step counts for the rules, also one that his own lamp has taken up', async () => {
    let used = false, late = 9, turns = 0, on = false; const r = await share({ n: 2, play: 2.5, spec: { build(g: any) { g.player.walk(walk); const gate = g.world.add(slab(0, 1, -4, 1, 1, 1)); g.player.usable([0, 1.5, -1], { label: 'Open', use() { gate.visible = false; } }); g.players[1].torch = { at: 'camera', battery: 1, on: false, drain: 0 }; return { gate, presses: 0 }; }, each(g: any, s: any) { if (g.input.pressed('light')) s.presses++; } }, each: ([h, c], t) => {
      if (!used && t > 0.6) { used = true; h!.session.input.bot.press('interact'); } if (!state(c!).gate.visible) late = Math.min(late, t - 0.6); const now = c!.run.players[1].torch.on; if (now !== on) turns++; on = now; const n = (c!.session.round as any).steps; c!.session.input.bot.set('light', n > 20 && n < 100 && n % 13 === 0);
    } }); assert.deepEqual([r.errors, r.fails], [[], []]); assert.ok(late < 0.5, `the gate goes ${late.toFixed(2)} s late`); assert.equal(turns, 6); assert.equal(state(r.copies[0]!).presses, 6, 'the rules have missed some');
  });
  test('a state that is nothing but the place where somebody stands does not hold him back', async () => {
    const r = await share({ n: 2, play: 2.5, spec: { build(g: any) { g.player.walk(walk); return g.players[1].position; } }, each: ([, c]) => c!.session.input.bot.vector('move', 0, 1) }); assert.deepEqual([r.errors, r.fails], [[], []]); for (const c of r.copies) assert.ok(c.run.players[1].position.z < -3, `${c.key}: ${c.run.players[1].position.z.toFixed(1)}`);
  });
  test('he hits what he has seen, however late it is shown to him; the other copy decides the harm', async () => {
    const hits: string[] = []; let shots = 0, asked = 0, next = 1; const now = (t: number): boolean => { if (t < next) return false; next += 0.5; return true; }, o = once(); const r = await share({
      spec: { controls: 'shooter', build(g: any) { g.player.walk({ ...walk, health: 100 }); for (const p of g.players) p.weapons.give('pistol', { rounds: 15, spare: 30 }); const runner = g.people.add('woman_cardigan', { at: [-8, -9], facing: 90, health: 10000, name: 'Runner' }); g.run(function* () { for (;;) { yield runner.goTo([8, -9], { run: true }); yield runner.goTo([-8, -9], { run: true }); } }); g.weapons.onHit((h: any, by: any) => { if (h.person) hits.push(`${h.person.name} by ${by.n}`); }); return { runner }; } }, n: 2, play: 11,
      each: (all, t) => { const [h, g] = all as [Copy, Copy], b = g.session.input.bot; o(t, 0, () => { const w = g.world as any, ask = w.ask.bind(w); w.ask = (what: string, ...n: number[]) => { if (what === 'hit' && n[1] !== 3) asked++; ask(what, ...n); }; }); b.set('aim', true); turn(g, t < 6 ? state(g).runner.joint('chest').getWorldPosition(V(0, 0, 0)) : g.run.players[0].chest); if (t < 8 && now(t)) { b.press('fire', 0.05); shots++; } if (t > 8.2) { turn(h, h.run.players[1].chest); h.session.input.bot.set('aim', true); if (now(t)) h.session.input.bot.press('fire', 0.05); } },
    }), [h, g] = r.copies as [Copy, Copy], of = (x: string): number => hits.filter((l) => l === x).length; assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); assert.ok(shots > 12); assert.equal(of('Runner by 2') + of('Red Fox by 2'), asked, 'what he has hit on his own copy he has hit'); assert.ok(of('Runner by 2') >= 4, `${of('Runner by 2')} of 10 at somebody who runs: ${hits}`); assert.ok(of('Red Fox by 2') >= 2 && of('Blue Otter by 1') >= 3, `${hits}`);
    assert.ok(h.run.players.every((p: any) => p.health < 80), 'it did not hurt'); h.run.players.forEach((p: any, i: number) => assert.equal(Math.round(p.health), Math.round(g.run.players[i].health))); const w = h.world as any; assert.equal(w.was([0, h.run.things.of(state(h).runner), 50, 0, 1, 0, 40, 1, 40, w.n / 60]), false, 'nobody was there');
  });

  test('two drivers: each his own car, both where they are now; a blow is heard by the rules, a driver may take the wheel, and wherever the rules put a car, there it goes on', async () => {
    const gaps: number[] = [], late: number[] = [], o = once(); const r = await share({
      spec: { controls: 'drive', build(g: any) {
        const wall = slab(0, 1, -10, 60, 2, 1), cars = g.players.map((p: any, i: number) => { const c = g.vehicles.add('sedan_us', { at: [i * 6 - 3, 80], facing: 0, kmh: 50 }); p.drive(c); return c; }), s: any = { cars, hits: [] as string[], limit: 0 }; g.world.add(wall); for (const c of cars) c.driver = g.vehicles.follow({ length: 400, closed: false, lanes: 1, laneWidth: 3, at: (d: number, side = 0) => ({ point: V((c === cars[0] ? -3 : 3) + side, 0, 90 - d), heading: 0, bank: 0, curve: 0 }), nearest: (p: any) => ({ distance: 90 - p.z, side: 0 }) }, { kmh: 50 });
        g.run(function* () { yield 2; for (const c of cars) c.driver = null; yield 3; cars[1].place([10, 70], 0, 14); yield 0.2; cars[1].limit = 15; }); return s;
      }, update(g: any, s: any) { const c = s.cars[1].contact; if (c.speed > 2) { s.hits.push(`${c.surface} ${Math.round(c.speed)}`); g.log('hit', c.surface); } } }, n: 2, play: 11,
      each: (all, t) => {
        all.forEach((c, i) => { const b = c.session.input.bot; b.set('throttle', t > 2.3 ? 0.8 : 0); b.set('steer', t > 2.3 && t < 7 ? Math.sin(t * 1.3 + i) * 0.12 : 0); }); if (t > 0.4 && (t < 4.9 || t > 5.6) && t < 8) for (const [v, q] of [[all[0]!, all[1]!], [all[1]!, all[0]!]] as const) gaps.push(v.run.players[q.id].position.distanceTo(q.run.players[q.id].position));
        o(t, 1.5, () => { const [h, g] = all as [Copy, Copy]; assert.ok(!state(h).cars[1].given && state(g).cars[1].given && state(g).cars[0].given, 'as long as a driver drives it the other copy moves it'); late.push(g.run.players[1].position.z); }); o(t, 3.5, () => { const [h, g] = all as [Copy, Copy]; assert.ok(state(h).cars[1].given && !state(g).cars[1].given, 'then he does'); });
      },
    }), [h, g] = r.copies as [Copy, Copy]; assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); gaps.sort((a, b) => a - b); const q = (k: number): number => gaps[Math.floor(gaps.length * k)]!; assert.ok(q(0.5) < 0.35 && q(0.95) < 0.8 && q(0.999) < 5, `${q(0.5).toFixed(2)}, ${q(0.95).toFixed(2)}, ${q(0.999).toFixed(2)} m apart`);
    for (const p of r.pictures) assert.ok(!p.judged || p.lag < 60, `${p.lag} ms behind`); assert.ok(state(h).hits.length >= 1, 'the rules have not heard of the wall'); assert.ok(g.run.players[1].vehicle.limit === 15 && g.run.players[1].vehicle.kmh < 60, 'no faster than the rules allow'); assert.ok(h.run.players[1].vehicle.dents.length > 0);
  });

  test('a race: everybody is held until the lights go out at one moment, and all copies agree on places, laps and gaps', async () => {
    const o = once(), held: number[] = [], seen: [string, string][] = []; let events = 0; const order = (c: Copy): string => state(c).race.standings.map((s: any) => s.name).join(), road = oval(3), r = await share({
      spec: { controls: 'drive', build(g: any) {
        g.world.add(slab(0, -0.5, 0, 700, 1, 600)); const cars = [...g.players.map((p: any) => { const c = g.vehicles.add('sedan_us', { at: [0, 0], name: p.name }); p.drive(c); return c; }), ...[0, 1].map((i) => g.vehicles.add('sedan_us', { at: [0, 9 + i * 9], name: `Bot ${i}` }))];
        const s: any = { cars, race: g.vehicles.race(road, { cars, km: 0.7, countdown: 2, skill: 0.7 }), won: '' }; s.race.onEvent = (what: string, q: any) => { if (what === 'finish' && !s.won) s.won = q.name; if (what === 'go' || what === 'finish') events++; }; return s;
      }, autopilot(g: any, s: any, pad: any) { pad.drive(road, { kmh: 120 - g.player.n * 14, skill: 0.8 }); } }, n: 2, play: 44,
      each: (all, t) => {
        const [h, g] = all as [Copy, Copy]; o(t, 0, () => { for (const c of all) c.session.selfPlay(); }); if (t < 1.9) held.push(g.run.players[1].vehicle.speed); o(t, 2.4, () => { for (const c of [h, g]) { assert.equal(state(c).race.state, 'racing'); assert.equal(state(c).race.flag, 'green'); } assert.ok(g.run.players[1].vehicle.controls.throttle > 0); });
        for (const at of [8, 14, 20]) o(t, at, () => { const [a, b] = [h, g].map((c) => state(c).race.board(c.run.players[1].vehicle)); seen.push([order(h), order(g)]); assert.deepEqual(b.position, a.position); assert.ok(Math.abs(state(h).race.lead(state(h).cars[0], state(h).cars[1]) - state(g).race.lead(state(g).cars[0], state(g).cars[1])) < 6); });
      },
    }), [h, g] = r.copies as [Copy, Copy]; assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); assert.ok(held.every((v) => Math.abs(v) < 0.2), 'he set off before the lights'); for (const [a, b] of seen) assert.equal(b, a);
    const [a, b] = [h, g].map((c) => state(c).race.standings.map((s: any) => [s.name, s.place, Math.round(s.finished * 100)])); assert.deepEqual(b, a); assert.ok(a!.every((s: any) => s[2] > 1000), JSON.stringify(a)); assert.ok(events > 0 && state(g).won === state(h).won && state(h).won);
  });

  test('two pilots: each flies his own, both are where they are now; what the rules do to fuel and engine reaches whoever flies, and one that takes off later is there as well', async () => {
    const o = once(), gaps: number[] = [], cloth = (): MeshStandardMaterial => new MeshStandardMaterial({ map: new Texture() }), r = await share({
      spec: { controls: 'fly', build(g: any) {
        g.props.material = g.props.flat = cloth; const planes = g.players.map((p: any, i: number) => { const a = g.vehicles.add(i ? 'crop_duster' : 'trainer', { at: [i * 40, 300, 0], facing: 0, speed: 55 }); p.fly(a); return a; }), other = g.vehicles.add('trainer', { at: [80, 320, 0], facing: 0, speed: 55 }), s: any = { planes, other, late: null }; other.flyTo([500, -5000], { height: 400 });
        g.run(function* () { yield 2; planes[1].fuel = 0.4; planes[1].thirst = 5; yield 1; s.late = g.vehicles.add('trainer', { at: [-80, 320, -200], facing: 90, speed: 55, color: '#aa2211' }); yield 2; planes[1].fail('engine', { seconds: 1 }); }); return s;
      } }, n: 2, play: 9,
      each: (all, t) => {
        const [h, g] = all as [Copy, Copy], A = state(h), B = state(g); all.forEach((c, i) => { const b = c.session.input.bot; b.set('throttle', 0.8); b.vector('stick', Math.sin(t + i) * 0.4, 0.1); }); if (t > 1) for (const [a, b] of [[A.planes[0], B.planes[0]], [A.planes[1], B.planes[1]], [A.other, B.other], ...(t > 4 ? [[A.late, B.late]] : [])]) gaps.push(a.position.distanceTo(b.position));
        o(t, 2.9, () => { assert.ok(!A.planes[0].given && A.planes[1].given && B.planes[0].given && !B.planes[1].given && B.other.given); assert.ok(B.planes[1].thirst === 5 && Math.abs(B.planes[1].fuel - 0.4) < 0.02, `${B.planes[1].fuel}`); assert.ok(A.planes[0].fuel > 0.7); });
      },
    }), [h, g] = r.copies as [Copy, Copy]; assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); gaps.sort((a, b) => a - b); assert.ok(gaps[Math.floor(gaps.length * 0.95)]! < 1.5, `${gaps[Math.floor(gaps.length * 0.95)]!.toFixed(2)} m apart at 200 km/h`);
    const [A, B] = [state(h), state(g)]; assert.ok(B.late && B.late !== A.late && B.late.dice === A.late.dice, 'nobody sees the late one'); assert.ok(B.planes[1].engine.health < 0.1 && B.planes[1].rpm < 2000, `his engine has failed, and for himself it runs on: health ${B.planes[1].engine.health}, ${B.planes[1].rpm.toFixed(0)} turns`); 
    for (const p of r.pictures) assert.ok(!p.judged || (p.lag < 60 && p.still < 0.05), JSON.stringify(p));
  });

  test('he gets in, drives off and gets out again', async () => {
    const o = once(), r = await share({ spec: { controls: ['shooter', 'drive'], build(g: any) { g.player.walk(walk); const car = g.vehicles.add('sedan_us', { at: [6, 2], facing: 0 }); g.player.boards(car); return { car }; } }, n: 2, play: 12.5, each: (all, t) => {
      const [h, g] = all as [Copy, Copy], b = g.session.input.bot; o(t, 0.3, () => h.run.players[1].warp([4.2, 2], [6, 2])); o(t, 1, () => { assert.match(g.papers.find((p) => p.n === 2)!.offered ?? '', /Get in/); b.press('interact'); }); o(t, 2, () => { assert.ok(g.run.players[1].vehicle === state(g).car && h.run.players[1].vehicle === state(h).car); b.set('throttle', 1); }); o(t, 5, () => { b.set('throttle', 0); b.set('brake', 1); }); if (t > 5.5 && Math.abs(state(g).car.speed) < 0.4) b.set('brake', 0); o(t, 9, () => b.press('interact')); o(t, 10, () => b.vector('move', 0, 1)); o(t, 11.3, () => b.vector('move', 0, 0));
    } }), [h, g] = r.copies as [Copy, Copy]; assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); assert.ok(state(h).car.position.z < -5, 'the car has not moved'); assert.ok(h.run.players[1].vehicle === null && g.run.players[1].vehicle === null && !state(h).car.given); assert.deepEqual(unlike(h, g), []); assert.ok(g.run.players[1].position.distanceTo(state(g).car.position) > 2, 'he does not walk on');
  });

  test('a copy whose own world is behind the clock does not show the others later for that as well, and one that decides loses nothing of what a faster one says', async () => {
    const late = (r: Shared, who: string): number => { const p = r.pictures.find((x) => x.viewer === who)!; return p.lag - p.network; }, even = await strolls({ busy: 20 }), both = await strolls({ busy: 20, cost: 6 }); for (const who of ['p0', 'p1']) assert.ok(late(both, who) < late(even, who) + 100, `${who}: ${late(both, who).toFixed(0)} ms behind the network with a world that is late, ${late(even, who).toFixed(0)} without`);
    const host = await strolls({ busy: 10, cost: [7, 0] }), p = host.pictures.find((x) => x.viewer === 'p0')!; assert.ok(p.judged && p.still < 0.06 && p.jumps < 0.3, JSON.stringify(p));
  });
  test('whoever sits in a car that the rules drive has as calm a picture as on the copy that drives it, and nothing leaps when the wheel changes hands', async () => {
    const was = new Map<string, { q: any; t: number }>(), turns: Record<string, { t: number; v: number }[]> = {}, level = (g: any, c: any): object => ({ step() { c.controls.throttle = c.speed < 32.8 ? 0.5 : 0.1; c.controls.steer = Math.sin(g.time * 0.7) * 0.03; } });
    const r = await share({ n: 2, how: 'versus', play: 10, spec: { controls: 'drive', build(g: any) {
      g.world.add(slab(0, -0.5, -400, 60, 1, 2000), { surface: 'asphalt' }); const cars = [0, 1].map((i) => g.vehicles.add('sedan_us', { at: [i * 4, 60], facing: 0, kmh: 118 })); g.players.forEach((p: any, i: number) => { p.drive(cars[i]); p.cam.mount(cars[i], 'driver'); });
      g.run(function* () { for (const c of cars) c.driver = level(g, c); yield 3.5; for (const c of cars) c.driver = null; yield 3; for (const c of cars) c.driver = level(g, c); }); return { cars };
    } }, each: (all, t) => { for (const c of all) { c.session.input.bot.set('throttle', 0.35); const { quaternion: q } = c.run.players[c.id].g.engine.eye, o = was.get(c.key); was.set(c.key, { q: q.clone(), t }); if (o && t > o.t && t > 1) (turns[c.key] ??= []).push({ t, v: (q.angleTo(o.q) * 180) / Math.PI / (t - o.t) }); } } });
    assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]);
    for (const [from, to, what] of [[1.5, 3.4, 'the rules drive'], [3.4, 4.6, 'he takes it'], [4.6, 6.4, 'he drives'], [6.4, 7.6, 'the rules take it'], [7.6, 9.5, 'the rules drive again']] as const) {
      const [own, his] = ['p0', 'p1'].map((k) => { const l = turns[k]!.filter((x) => x.t >= from && x.t < to).map((x) => x.v).sort((a, b) => a - b); return [l[l.length >> 1]!, l.at(-1)!]; }) as [number[], number[]]; assert.ok(his[0]! < own[0]! * 1.4 + 3 && his[1]! < own[1]! * 1.5 + 15, `${what}: his picture turns ${his[0]!.toFixed(0)} deg/s and ${his[1]!.toFixed(0)} at the most, on the copy that decides ${own[0]!.toFixed(0)} and ${own[1]!.toFixed(0)}`);
    }
  });
  test('who is dead or out at the wheel keeps nobody from the car: whoever takes it pulls him out of the seat, and all copies see him lie or stand at the same place', async () => {
    for (const [n, sits, takes, why] of [[2, 1, 0, 'dead'], [2, 0, 1, 'out'], [3, 2, 1, 'dead']] as const) {
      const o = once(), what = `${why}, ${sits} for ${takes} of ${n}`, r = await share({ spec: { controls: ['shooter', 'drive'], build(g: any) { g.player.walk({ ...walk, as: [...walk.as, 'woman_cardigan'] }); const car = g.vehicles.add('sedan_us', { at: [6, 2], facing: 0 }); g.player.boards(car); return { car }; } }, n, play: 11.5, each: (all, t) => {
        const h = all[0]!, his = all[sits]!.session.input.bot, my = all[takes]!.session.input.bot, inside = (i: number): boolean[] => all.map((c) => c.run.players[i].vehicle === state(c).car), none = all.map(() => false), every = all.map(() => true);
        o(t, 0.3, () => h.run.players[sits].warp([4.2, 2], [6, 2])); o(t, 1, () => his.press('interact')); o(t, 2, () => { assert.deepEqual(inside(sits), every, what); h.run.players[takes].warp([4, 2.6], [6, 2]); });
        o(t, 3, () => my.press('interact')); o(t, 3.8, () => { assert.deepEqual(inside(takes), none, `${what}: somebody alive has lost his seat`); if (why === 'dead') h.run.players[sits].hurt(500); else h.run.out(h.run.players[sits], 'has gone home'); });
        o(t, 5, () => { assert.deepEqual(inside(sits), every, `${what}: he leaves by himself`); my.press('interact'); }); o(t, 6.6, () => { assert.deepEqual([inside(sits), inside(takes)], [none, every], what); my.set('throttle', 1); });
        o(t, 9, () => { my.set('throttle', 0); my.set('brake', 1); }); if (t > 9.3 && Math.abs(state(all[takes]!).car.speed) < 0.4) my.set('brake', 0);
      } }); assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []], what);
      for (const c of r.copies) { const p = c.run.players[sits], f = p.person; assert.ok(!f.riding && f.alive === (why === 'out') && f.position.distanceTo(V(4, 0, 2.6)) < 0.8 && state(c).car.position.z < -5, `${what} on ${c.key}: he is at ${at(f.position)}, the car at ${at(state(c).car.position)}`); assert.deepEqual(unlike(r.copies[0]!, c), [], what); }
    }
  });

  test('a guest leaves: he is gone from the world, his car rolls to a stand, nobody waits for what he was asked, and the others play on; against each other the last one has won', async () => {
    const heard: string[] = [], spec = (how: string) => ({ controls: 'drive', build(g: any) { g.players.forEach((p: any, i: number) => p.drive(g.vehicles.add('sedan_us', { at: [i * 6 - 6, 80], facing: 0, kmh: 40 }))); const s = { asked: false, goes: false }; g.run(function* () { yield 2; const q = g.players.at(-1).ui.ask('Still there?', ['Yes']); s.asked = true; yield q; s.goes = true; }); return s; }, update(g: any) { if (how === 'co-op') for (const p of g.players) if (p.gone && !heard.includes(p.name)) heard.push(p.name); } }), drive = (all: Copy[], t: number): void => { for (const c of all) if (c.alive && c.key !== 'server') c.session.input.bot.set('throttle', t < 5 ? 0.6 : 0.2); };
    const r = await share({ spec: spec('co-op'), n: 3, how: 'co-op', play: 9, leaves: { who: 2, at: 3 }, each: drive }); clean(r, 'co-op'); assert.deepEqual(heard, ['Green Heron']); assert.deepEqual(r.record.standings[0].slice().sort(), [0, 1]); const [h, g] = r.copies as [Copy, Copy]; assert.ok(state(h).asked && state(h).goes, 'the story waits for him'); for (const c of [h, g]) { const p = c.run.players[2]; assert.ok(p.gone && p.out && !p.alive && !p.vehicle, c.key); const car = c.run.things.get('vehicle', 3); assert.ok(Math.abs(car.speed) < 6, `${car.speed} m/s`); }
    const v = await share({ spec: spec('versus'), n: 2, how: 'versus', play: 9, leaves: { who: 1, at: 3 }, each: drive }); assert.deepEqual([v.errors, v.fails, v.issues, v.warnings], [[], [], [], []]); assert.deepEqual(v.record.standings[0], [0]); assert.equal(v.record.status, 'played'); assert.ok(v.copies[0]!.run.over.won && v.copies[0]!.run.time < 6);
  });

  test('a page nobody looks at from before the start runs the rules all the same; a game that breaks down ends the round for all where it is run, and only for himself elsewhere', async () => {
    const r = await strolls({ hides: { who: 0, from: -1 }, play: 6 }); assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); assert.ok(r.copies[0]!.hidden && r.copies[0]!.run.time > 5, `the host's world is ${r.copies[0]!.run.time.toFixed(1)} s old`); const off = unlike(r.copies[0]!, r.copies[1]!); assert.ok(off.every((l) => Number(/([\d.]+) m away/.exec(l)?.[1] ?? 99) < 1.5), off.join('; ')); // they are on their way
    for (const who of [0, 1]) { const o = once(), v = await share({ spec: strollers, n: 3, play: 6, each: (all, t) => o(t, 3, () => all[who]!.session.round!.broke(new Error('It broke'))) }); assert.deepEqual(v.warnings, []); assert.equal(v.record.status, who ? 'played' : 'void', JSON.stringify(v.record.reason)); if (who) assert.deepEqual(v.record.standings.map((p: number[]) => p.slice().sort()), [[0, 2], [1]], 'he comes last'); }
  });

  test('the end: everybody has seen it before the hub covers the game with its results; places, scores and ties as the hub wants them; and what is said when time is called', async () => {
    const spec = (end: (g: any) => void) => ({ controls: 'walk', build(g: any) { g.player.walk({ at: [0, 0], as: ['man_denim_jacket', 'woman_cardigan'] }); g.players.forEach((p: any, i: number) => g.as(p, () => g.standing(i * 3, 'apples'))); g.after(3, () => end(g)); return {}; } }), seen = new Map<string, number>(), over = (all: Copy[]): void => { for (const c of all) if (c.run.over && !seen.has(c.key)) seen.set(c.key, performance.now()); };
    const r = await share({ spec: spec((g) => g.end({ winner: g.players[1], scores: [2, 5, 5], lines: ['Two to five'] })), n: 3, how: 'versus', play: 8, each: over }); assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); assert.deepEqual(r.record.standings, [[1], [2], [0]]); assert.deepEqual(r.copies.map((c) => c.run.over.won), [false, true, false]); assert.equal(r.copies[2]!.run.over.title, 'BLUE OTTER WINS'.replace('BLUE OTTER', r.copies[2]!.run.players[1].name)); assert.deepEqual(r.copies[1]!.run.over.lines, ['Two to five']);
    const [first, ...others] = r.copies.map((c) => ({ seen: seen.get(c.key)!, end: c.posts.length })); void first; for (const c of others) assert.ok(c.seen, 'a guest has not seen the end'); const finish = r.copies[0]!.posts.find((m) => m.type === 'finish')!; assert.ok(finish.at - seen.get('p0')! > 350 && finish.at - seen.get('p0')! < 500, `${finish.at - seen.get('p0')!} ms`); for (const k of ['p1', 'p2']) assert.ok(seen.get(k)! < finish.at + 60, `${k} saw it ${Math.round(seen.get(k)! - finish.at)} ms after the hub was told`); assert.deepEqual(finish.scores, { 0: 2, 1: 5, 2: 5 }); assert.equal(finish.won, undefined); assert.deepEqual(finish.stats[1], { apples: '3' });
    const tie = await share({ spec: spec((g) => g.end({ scores: [4, 4, 1] })), n: 3, how: 'versus', play: 6 }); assert.deepEqual(tie.record.standings, [[0, 1], [2]]); const co = await share({ spec: spec((g) => g.end({ won: true, title: 'ALL OUT', score: 70 })), n: 2, how: 'co-op', play: 6 }); assert.deepEqual([co.record.standings, co.record.won, co.copies[1]!.run.over.title, co.copies[1]!.run.over.won], [[[0, 1]], true, 'ALL OUT', true]);
    const late = await share({ spec: spec(() => undefined), n: 2, how: 'versus', play: 5 }); clean({ ...late, checks: [] }, 'time'); assert.deepEqual(late.record.standings, [[1], [0]], 'the one who stands better'); const lost = await share({ spec: spec(() => undefined), n: 2, how: 'co-op', play: 5 }); assert.deepEqual([lost.record.standings, lost.record.won], [[[0, 1]], false]);
  });

  test('a page that nobody sees decides all the same, and a machine that is too slow does not hold up the others', async () => {
    const k = keys(4), way: number[] = []; let last: any = null; const r = await share({ spec: strollers, n: 2, play: 9, hides: { who: 0, from: 3 }, each: (all, t) => { for (const c of all) k(c, t); const p = all[1]!.run.players[0].position; if (last && t > 3.5) way.push(p.distanceTo(last)); last = p.clone(); } }); assert.deepEqual([r.errors, r.fails, r.issues, r.warnings, r.record.status], [[], [], [], [], 'played']); assert.ok(r.rates[0]! > 27, `${r.rates}`); const [h, g] = r.copies as [Copy, Copy]; assert.ok(h.run.time > 8.5); assert.ok(Math.max(...way) < 0.16, `he jumps ${Math.max(...way).toFixed(2)} m`); assert.ok(way.filter((d) => d > 0.005).length > way.length * 0.6, 'he stands still'); assert.ok([...h.run.things.all('person')].every(([n, x]: [number, any]) => x.position.distanceTo(g.run.things.get('person', n).position) < 1));
  });

  test('sixty people and forty cars: no message longer than a packet, nobody forgotten, what is near told first', async () => {
    const o = once(); let said: Map<string, number> | null = null; const far: number[] = [], near: number[] = []; const r = await share({
      spec: { controls: 'shooter', build(g: any) { g.player.walk(walk); const all: any[] = []; for (let i = 0; i < 60; i++) { const p = g.people.add('woman_cardigan', { at: [(i % 10) * 3 - 15, -6 - Math.floor(i / 10) * 14], facing: 90 }); all.push(p); g.run(function* () { const { x, z } = p.position; for (;;) { yield p.goTo([x + g.rng.range(-3, 3), z + g.rng.range(-3, 3)]); } }); }
        for (let i = 0; i < 40; i++) { const c = g.vehicles.add('sedan_us', { at: [30 + (i % 8) * 7, 60 - Math.floor(i / 8) * 25], facing: 0 }); c.controls = { steer: 0.3, throttle: 0.25, brake: 0 }; all.push(c); } return { all }; } }, n: 2, play: 7,
      each: (all, t) => { said ??= counted(all[0]!); o(t, 1, () => { all[0]!.world.stats.longest = 0; }); if (t > 2 && Math.floor(t * 10) !== Math.floor((t - 1 / 60) * 10)) { const [h, g] = all as [Copy, Copy]; for (const kind of ['person', 'vehicle'] as const) for (const [n, x] of h.run.things.all(kind) as [number, any][]) { const d = x.position.distanceTo(g.run.things.get(kind, n).position); (x.position.length() < 30 ? near : far).push(d); } } },
    }); assert.deepEqual([r.errors, r.fails, r.issues, r.warnings], [[], [], [], []]); const { stats } = r.copies[0]!.world, q = (l: number[], k: number): number => l.sort((a, b) => a - b)[Math.floor(l.length * k)]!; assert.ok(stats.longest <= 1050 && stats.longest > 900, `${stats.longest}`); assert.ok(r.rates[0]! < 60.5 && r.weights[0]! < 66000, `${r.rates[0]} messages, ${r.weights[0]} letters a second`);
    assert.ok(q(near, 0.95) < 0.6 && q(far, 0.95) < 2.2 && q(far, 0.999) < 5, `near ${q(near, 0.5).toFixed(2)} ${q(near, 0.95).toFixed(2)}, far ${q(far, 0.5).toFixed(2)} ${q(far, 0.95).toFixed(2)} ${q(far, 0.999).toFixed(2)} m`);
  });

  test("nothing happens on a guest's copy that nobody has decided: left alone for three seconds his world stands as it was told", async () => {
    let was: any = null; const o = once(), snap = (c: Copy): any => { const out: any = {}; for (const kind of ['person', 'vehicle', 'door', 'lamp', 'prop', 'mesh', 'house']) for (const [n, x] of c.run.things.all(kind) as [number, any][]) { const f = x.facts?.(); out[`${kind} ${n}`] = [x.position ? at(x.position) : '', x.visible ?? '', kind === 'person' ? [x.alive, x.health, x.mood, x.name] : '', f && !Array.isArray(f) && typeof f === 'object' ? { ...f, act: null, over: null } : f]; } out.sky = [c.run.sky.weather, c.run.sky.glow]; out.state = c.world['look' as never] && (c.world as any).look.take(state(c)); out.uses = c.run.uses.list.length; return JSON.parse(JSON.stringify(out)); };
    const r = await share({ spec: { controls: ['shooter', 'drive'], build(g: any) {
      g.player.walk(walk); const s: any = { door: door(g, 3, -3), n: 0, thug: g.people.add('fighter_afghan', { at: [4, -9], facing: 180 }), ray: g.people.add('woman_cardigan', { at: [-3, -8], facing: 90, doing: 'smoke' }), car: g.vehicles.add('sedan_us', { at: [12, 0], facing: 0 }), lamp: g.light.lamp({ at: [0, 3, -4], lm: 800 }), ball: g.world.add(slab(2, 3, 2, 0.3, 0.3, 0.3)) }; s.thug.fight({ against: [...g.players], weapon: 'pistol', skill: 0.1 }); s.car.driver = g.vehicles.chase(g.player, { distance: 3 }); g.every(0.5, () => { s.n++; s.lamp.on = !s.lamp.on; s.ray.goTo([g.rng.range(-5, 5), -8]); }); g.world.tumble(s.ball, { velocity: V(1, 0, 0) }); return s;
    }, update(g: any, s: any) { s.n += 0.01; if (g.time > 2) g.player.hurt(0.1); } }, n: 2, play: 8, each: (all, t) => { const g = all[1]!; o(t, 4, () => { g.bridge.fromNet = () => undefined; (g.world as any).inbox.length = 0; }); o(t, 4.9, () => { was = snap(g); }); o(t, 7.8, () => { const now = snap(g); for (const k of Object.keys(was)) assert.deepEqual(now[k], was[k], k); assert.deepEqual(Object.keys(now), Object.keys(was)); was = 'compared'; }); } }); assert.equal(was, 'compared', JSON.stringify(r.errors));
  });

  test("messages are somebody else's: whatever is in them, no copy breaks and nothing is reached that is not theirs to move", async () => {
    const o = once(), junk: unknown[] = ['', 'A', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', '€', 'x'.repeat(3000), [], [[]], [[0]], [[0, 'facts']], [[0, 'facts', 'p1', null]], [[0, 'facts', 'zz', {}]], [[0, 'facts', 'F1', { warps: 5 }]], [[0, 'constructor', 1]], [[0, '__proto__', 1]], [[0, 'made', 'p9', '__proto__', {}, [0, 0, 0, 0], 0]], [[0, 'made', 'p9', 'woman_cardigan', {}, 'x', 0]], [[0, 'call', 'world', 0, 'remove', []]], [[0, 'call', 'ui', 0, 'constructor', ['x']]], [[0, 'call', 'cam', 0, '=holder', [1]]], [[0, 'call', 'sound', 0, 'play', [{ $: 'p1' }]]], [[0, 'state', { '~': { __proto__: 1 } }]], [[0, 'gone', 'P1']], [['ask', 'use', 1e9]], [['ask', 'hit', 0, 1, NaN]], [['ask', 'end']], [['facts', 5]], [['car', 'v1', {}]], [['sum', 5]], 5, null, { a: 1 }];
    const r = await share({ spec: { ...strollers }, n: 2, play: 5, each: (all, t) => { const [h, g] = all as [Copy, Copy]; o(t, 1, () => { for (const d of junk) { h.client.send(d ?? 0); g.client.send(d ?? 0); } }); } }); assert.deepEqual([r.errors, r.fails, r.issues], [[], [], []]); assert.equal(r.record.status, 'played'); const [h, g] = r.copies as [Copy, Copy]; assert.ok(h.run.players[1].health === 100 && g.run.time > 4.5); assert.equal([...g.run.things.all('person')].length, [...h.run.things.all('person')].length + 0);
  });
});
void counted; void turn; void once; void log;
describe('aircraft of the rules', () => {
  before(load);
  const two = (g: any): any[] => { g.props.material = g.props.flat = () => new MeshStandardMaterial(); return g.players.map((p: any, i: number) => { const a = g.vehicles.add('trainer', { at: [40 * i, 300, 0], speed: 55, pilot: false }); p.fly(a); return a; }); };
  test('a pilot of its own sits in the same seat everywhere, whatever is told of him, also in one that comes later', async () => {
    const r = await share({ n: 2, play: 4, spec: { controls: 'fly', build(g: any) { const v = two(g), a = g.vehicles.add('trainer', { at: [90, 300, 0], speed: 55, pilot: 'man_denim_jacket' }); g.run(function* () { yield 1; a.pilot.mood = 'angry'; g.vehicles.add('trainer', { at: [130, 300, 0], speed: 55, pilot: 'man_denim_jacket' }); }); return { v }; } } });
    assert.deepEqual(r.errors, []); for (const c of r.copies) assert.deepEqual(c.run.people.all.map((p: any) => [c.run.things!.of(p), !!p.riding, p.mood]), [[1, true, 'angry'], [2, true, 'calm']], c.key);
  });
  test('what the rules break and mend in it is broken and mended where it is flown', async () => {
    const r = await share({ n: 2, play: 6, spec: { controls: 'fly', build(g: any) { const v = two(g); g.run(function* () { yield 1; v[1].fail('engine', { seconds: 0.3 }); v[1].fail('leak', { seconds: 100 }); v[1].fail('electrics'); v[0].flight.wreck('it broke'); yield 1.5; v[1].mend('engine'); v[0].mend(); v[0].place([0, 300, 0], 0, 55); }); return { v }; } } });
    assert.deepEqual(r.errors, []); for (const c of r.copies) { const [a, b] = state(c).v; assert.deepEqual([[...b.faults].sort(), b.engine.health, a.wrecked], [['electrics', 'leak'], 1, false], c.key); }
  });
});
