// What the engine asks of a graphics card: how much it has to light, when things are given back, how long the shutter is open. On a card that only keeps count, so without a browser.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import type { Engine } from '../engine/src/engine.ts';
import { TV } from '../engine/src/camera/frame.ts';
import { CardFull } from '../engine/src/core/report.ts';
import { Session } from '../engine/src/core/session.ts';
import { SHORT, STACK, TRACE_WGSL } from '../engine/src/light/trace.ts';
import type { View } from '../engine/src/render/view.ts';
import { Card, engineOn, play } from './card-lab.ts';

const lit = (e: Engine): [number, number, boolean][] => e.panes.map(({ view: { lighting: l } }) => [l.width, l.height, l.weak]), pixels = (e: Engine): number => lit(e).reduce((s, [w, h]) => s + w * h, 0);

describe('a machine that cannot keep up', () => {
  test('lights no part of a divided screen better than a phone does, also when the title has only just found it out', async () => {
    for (const n of [1, 2, 3, 4]) {
      const [fast, slow, phone] = [engineOn(new Card()), engineOn(new Card()), engineOn(new Card(), { quality: 'low' })];
      slow.reset(1); await play(slow, 3); slow.lighten(); for (const e of [fast, slow, phone]) { e.reset(2); if (n > 1) e.divide(n); await play(e, 3); }
      assert.deepEqual(lit(slow), lit(phone), `${n} players`); assert.ok(lit(slow).every(([w, h, weak]) => weak && w * h < 480 * 324 * 1.03), `${n} players: ${JSON.stringify(lit(slow))}`); assert.ok(pixels(slow) < pixels(fast) * 0.85, `${n} players: ${pixels(slow)} beside ${pixels(fast)} on a fast one`);
    }
  });
  test('changes nothing under the hands of the run that ends: what is still written goes where there is something', async () => {
    for (const n of [1, 2]) {
      const card = new Card(), e = engineOn(card); e.reset(1); if (n > 1) e.divide(n); await play(e, 3);
      // The sheets of all who play are wiped at the end of a run, which comes after the light has been decided for the next one.
      const sheets = e.panes.map((p) => p.view.recorder.titles); e.use('sheets', { end: () => { for (const texture of sheets) card.device.queue.copyExternalImageToTexture({ source: {} }, { texture }, [1, 1]); } });
      e.lighten(); assert.ok(e.low); e.reset(2); await play(e, 12); assert.deepEqual(card.errors, [], `${n} players`);
    }
  });
});

describe('a phone', () => {
  const phone = (card = new Card(), o: Parameters<typeof engineOn>[1] = {}): Engine => engineOn(card, { quality: 'phone', ...o }), dots = (e: Engine): number => e.view.lighting.width * e.view.lighting.height;
  const heat = (e: Engine): { late(share: number, pictures: number): void; at(): number } => { const s = Object.assign(Object.create(Session.prototype), { engine: e, heat: { late: 0, pictures: 0, wait: 900, finer: false } }), full = dots(e); return { late: (share, n) => { for (let i = 1; i <= n; i++) s.warm(Math.floor(i * share) > Math.floor((i - 1) * share)); }, at: () => dots(e) / full }; };
  test('takes 30 pictures a second, or 60 where its owner wants that, and as many of film as ever', async () => {
    for (const [model, most, right] of [['vhs', 30, 30], ['vhs', 60, 60], ['film16color', 30, 24]] as const) { const e = phone(new Card(), { model }); assert.equal(e.most, 30); e.most = most; e.reset(1); await play(e, 10); const was = e.view.index; await play(e, 120); assert.equal(e.view.index - was, right * 2, `${model}, ${most} at most`); }
    for (const quality of ['low', 'high', undefined] as const) assert.equal(engineOn(new Card(), { quality }).most, 60);
  });
  test('sends out half the rays, for pairs of dots, and keeps up a quarter of the lamp grid; after a cut all of it', async () => {
    const card = new Card(), e = phone(card), ran: Record<string, number[][]> = {}; for (const [name, pass] of Object.entries((e.view.lighting as unknown as { p: Record<string, { run: (...a: any[]) => void }> }).p)) { const run = pass.run; pass.run = function (enc, res, size, wg) { (ran[name] ??= []).push(size); return run.call(this, enc, res, size, wg); }; }
    e.reset(1); await play(e, 8); const { width: w, height: h } = e.view.lighting; assert.ok(w % 2 === 0); for (const name of ['lamps: shade', 'reflections']) assert.deepEqual(ran[name]!.at(-1), [w / 2, h], name); assert.deepEqual(ran['lamps: pick']!.at(-1), [w, h]);
    assert.deepEqual(ran['light grid']!.at(-1), [2048]); e.view.cut(); await play(e, 2); assert.deepEqual(ran['light grid']!.at(-1), [8192]); await play(e, 2); assert.deepEqual(ran['light grid']!.at(-1), [2048]); assert.deepEqual(card.errors, []);
  });
  test('makes all of the lamp grid anew when a lamp comes or goes, so that none lights on after it is gone; not for one that is only switched off, and not for the lamps of a city', async () => {
    const card = new Card(), e = phone(card), cells: number[] = [], { p } = e.view.lighting as unknown as { p: Record<string, { run: (...a: any[]) => void }> }, run = p['light grid']!.run; p['light grid']!.run = function (enc, res, size, wg) { cells.push(size[0]); return run.call(this, enc, res, size, wg); };
    e.reset(1); const lamps = [0, 1, 2].map((i) => { const l = new Lamp({ kind: 'bulb', lm: 900 }); l.position.set(i, 2, -3); e.scene.add(l); return l; }), next = async (f: () => void): Promise<number[]> => { f(); cells.length = 0; for (let i = 0; i < 3; i++) await e.draw(); return [...cells]; }; await play(e, 12); const quarter = [2048, 2048, 2048], anew = [8192, 2048, 2048];
    assert.deepEqual(await next(() => {}), quarter); assert.deepEqual(await next(() => { lamps[1]!.on = false; }), quarter, 'switched off'); assert.deepEqual(await next(() => lamps[0]!.removeFromParent()), anew, 'gone: all others have another number'); assert.deepEqual(await next(() => e.scene.add(lamps[0]!)), anew, 'and back'); assert.deepEqual(await next(() => { lamps[2]!.visible = false; }), anew);
    const d = (e.lamps as any).data as Float32Array; assert.equal(e.lamps.count, 2); assert.deepEqual([...d.slice(2 * 16 + 4, 2 * 16 + 7)], [0, 0, 0], 'what stands behind the last one is dark'); await next(() => { for (let i = 0; i < 90; i++) e.scene.add(new Lamp({ kind: 'bulb' })); }); assert.deepEqual(await next(() => lamps[0]!.removeFromParent()), quarter, 'one of ninety'); assert.deepEqual(card.errors, []);
  });
  test('may be asked for all of the light, and goes back to its own: also bounced light then has another size', async () => {
    const card = new Card(), e = engineOn(card, { quality: 'high' }), own = phone(); (e as { hand: boolean }).hand = true; const gi = (): number => (e.view.lighting as unknown as { t: Record<string, { width: number }> }).t['gi']!.width; e.reset(1); await play(e, 4); assert.equal(e.low, false); assert.equal(gi(), Math.ceil(e.view.lighting.width / 2));
    e.divide(1); const v = (e as unknown as { look(m: View['model'], s: typeof TV): View }).look(e.view.model, TV); e.view = v; (e.panes[0] as { view: View }).view = v; e.lighten(); await play(e, 8); assert.equal(dots(e) <= dots(own), true); assert.equal(gi(), Math.ceil(e.view.lighting.width / 4)); assert.deepEqual(card.errors, []);
  });
  test('gets coarser light while its chip is too slow, two steps at most, and finer light again once it has cooled', async () => {
    const card = new Card(), e = phone(card), h = heat(e); e.reset(1); await play(e, 4); h.late(0, 60); h.late(0.25, 200); assert.ok(h.at() < 0.75 && h.at() > 0.4, `${h.at()}: every fourth is one too many`); h.late(0.25, 300); const least = h.at(); assert.ok(least < 0.5 && least > 0.35, `${least}`); h.late(1, 600); assert.equal(h.at(), least, 'there is an end to it'); await play(e, 4); assert.equal(e.view.lighting.weak, true);
    h.late(0, 800); assert.equal(h.at(), least); h.late(0, 400); assert.ok(h.at() > least && h.at() < 1, 'half a minute without a late one'); h.late(0, 910); assert.equal(h.at(), 1); h.late(0, 3000); assert.equal(h.at(), 1); await play(e, 4); assert.deepEqual(card.errors, []);
  });
  test('has two seconds to see whether a step was enough, waits longer each time that finer light was too much, and does not mind a late picture now and then', async () => {
    const e = phone(), h = heat(e), at = (share: number, n: number): number => { const was = h.at(); for (let i = 1; i <= n; i++) { h.late(share, 1); if (h.at() !== was) return i; } return Infinity; }; h.late(0, 60);
    assert.equal(at(0.1, 3000), Infinity); h.late(0, 100); assert.ok(at(1, 60) < 15); assert.equal(at(0, 59), Infinity); const first = at(0, 2000); assert.ok(first > 800 && first < 1000, `finer after ${first}`); assert.equal(h.at(), 1);
    assert.equal(at(1, 59), Infinity, 'two seconds in any case'); assert.equal(at(1, 1), 1); const second = at(0, 4000); assert.ok(second > 1700 && second < 1900, `this time after ${second}`); const pc = engineOn(new Card(), { quality: 'low' }); assert.equal(pc.ease(1), false, 'a computer does not get warm');
  });
  test('has a short stack for its rays, and leaves the farther half alone when that is full', () => {
    const long = TRACE_WGSL(), short = TRACE_WGSL(true); assert.equal(long.split(`array<u32, ${STACK}>`).length, 3); assert.equal(short.split(`array<u32, ${SHORT}>`).length, 3); assert.equal(short.split(`if (sp < ${SHORT}u) { stack[sp] = select(l.y, l.x, sw); sp++; }`).length, 3); assert.ok(!long.includes('if (sp <'));
    for (const [vendor, architecture, small] of [['qualcomm', 'adreno-8xx', true], ['arm', 'valhall', true], ['img-tec', 'd-series', true], ['nvidia', 'lovelace', false], ['intel', 'gen-12lp', false], ['amd', 'rdna-3', false], ['apple', 'common-3', false], ['', '', false]] as const) { const card = new Card(); (card.device as any).adapterInfo = { vendor, architecture, description: '' }; assert.equal(engineOn(card).gpu.small, small, vendor); }
  });
});

describe('the time between two pictures', () => {
  test('is what really went by, so that snow falls and pictures smear as fast on a slow machine as on a quick one', async () => {
    for (const [model, every, right] of [['vhs', 1, 1 / 60], ['vhs', 2, 1 / 30], ['vhs', 3, 1 / 20], ['vhs', 30, 0.1], ['film16color', 1, 1 / 24], ['film16color', 6, 0.1]] as const) {
      const e = engineOn(new Card(), { model }), told: number[] = []; e.reset(1); e.use('probe', { frame: (dt: number) => { told.push(dt); } }); await play(e, 60); told.length = 0;
      for (let i = 1; i <= 120; i++) { e.step(); if (i % every === 0 && e.due) await e.draw(); }
      const v = e.view, blur = (v.recorder as unknown as { u: { blur: { value: { shutter: number } } } }).u.blur.value.shutter, last = told.at(-1)!;
      assert.ok(told.length > 2 && Math.abs(last - right) < 1e-6, `${model}, a picture every ${every} steps: ${last.toFixed(4)} s instead of ${right.toFixed(4)}`);
      assert.ok(Math.abs(blur * last - Math.min(last, v.model.sensor.shutter)) < 1e-6, `${model}, every ${every} steps: smeared over ${(blur * last * 1000).toFixed(1)} ms`);
    }
    const e = engineOn(new Card()), told: number[] = []; e.reset(1); e.use('probe', { frame: (dt: number) => { told.push(dt); } }); await play(e, 5); await e.draw(); assert.equal(told.at(-1), 1 / 60, 'the same moment once more is one picture');
  });
});

describe('a card without room', () => {
  const start = async (e: Engine): Promise<void> => { e.reset(1); await e.first(); await e.warmUp(); }, moment = () => new Promise((r) => setTimeout(r, 5));
  test('ends a start before anybody looks at it; with less light the same card has room', async () => {
    await assert.rejects(start(engineOn(new Card(200e6))), (e: Error) => e instanceof CardFull && /no room left .*no memory for/.test(e.message)); await start(engineOn(new Card(200e6), { quality: 'low' }));
    const late = new Card(), e = engineOn(late); late.deny = /^surf0/; e.lighten(); await assert.rejects(start(e), CardFull, 'also when it comes to that only later');
    const early = new Card(); early.deny = /^surf0/; const first = engineOn(early); await moment(); early.deny = null; await assert.rejects(start(first), CardFull, 'also when it was refused while the things were still being unpacked');
  });
  test('forgives a world that nobody wanted any more, but not what the camera still lacks', async () => {
    const card = new Card(), e = engineOn(card), heard: string[] = []; e.onBlind = (x) => { heard.push(x.message); }; await start(e);
    card.deny = /^surf0/; e.lighten(); e.reset(2); await moment(); card.deny = null; e.reset(3); await e.first(); await e.warmUp(); for (let i = 0; i < 4; i++) { await e.draw(); await moment(); } assert.equal(heard.length, 1); assert.match(heard[0]!, /no room left, and three pictures/);
  });
  test('ends the start of a later world as well, and holds nothing against the one after that', async () => {
    const card = new Card(), e = engineOn(card), heard: string[] = []; e.onBlind = (x) => { heard.push(x.message); }; await start(e); const again = async (seed: number): Promise<void> => { e.reset(seed); await e.first(); await e.warmUp(); };
    card.deny = /^surf0/; e.reset(2); e.lighten(); await assert.rejects(async () => { await e.first(); await e.warmUp(); }, CardFull); card.deny = null; e.lighten(false); await again(3); for (let i = 0; i < 6; i++) { await e.draw(); await moment(); } assert.deepEqual(heard, []);
  });
  test('ends nothing in the middle of a game, unless three pictures in a row cannot be drawn', async () => {
    const card = new Card(), e = engineOn(card), heard: string[] = []; e.onBlind = (x) => { heard.push(x.message); }; await start(e); const picture = async (n: number): Promise<void> => { for (; n--; ) { await e.draw(); await moment(); } };
    card.deny = /^nobody looks at it/; e.gpu.buffer('nobody looks at it', 64); await moment(); await picture(12); assert.deepEqual(heard, []);
    // Every picture needs this one. After two of them there is room again, and the third is as good as ever.
    card.deny = /^surf0/; e.lighten(); await moment(); await picture(2); card.deny = null; e.lighten(false); await picture(6); assert.deepEqual(heard, [], 'two are no reason');
    card.deny = /^surf0/; e.lighten(); await picture(2); assert.deepEqual(heard, []); await picture(4); assert.equal(heard.length, 1, 'said once'); assert.match(heard[0]!, /no room left, and three pictures/);
  });
});

describe('the shutter', () => {
  test('is open as long as the machine says, however often a camera gets a picture', async () => {
    for (const model of ['vhs', 'film16color'] as const) for (const [n, slow] of [[1, false], [2, false], [2, true], [3, false], [4, false]] as const) {
      const e = engineOn(new Card(), { model }); e.slow = slow; e.reset(1); if (n > 1) e.divide(n);
      const small = (e as unknown as { look(m: View['model'], s: typeof TV): View }).look(e.view.model, TV); if (n === 1) e.extra.push({ view: small, eye: e.eye, every: 2, on: true }); // a second picture in the corner gets every other one
      await play(e, 60); const all = [...e.panes.map((p) => p.view), ...e.extra.map((x) => x.view)], was = all.map((v) => v.index), steps = 120; await play(e, steps);
      all.forEach((v, i) => {
        const between = steps / 60 / (v.index - was[i]!), open = (v.recorder as unknown as { u: { blur: { value: { shutter: number } } } }).u.blur.value.shutter * between, at = `${model}, ${n} players${slow ? ' on a slow machine' : ''}, camera ${i + 1}, a picture every ${(between * 1000).toFixed(1)} ms`;
        assert.ok(Math.abs(open - v.model.sensor.shutter) < 1e-6, `${at}: smeared over ${(open * 1000).toFixed(1)} ms, and the shutter is open for ${(v.model.sensor.shutter * 1000).toFixed(1)}`);
      });
      if (n > 2 || slow) assert.ok(e.turns === 2); // or this would have shown nothing
    }
  });
});

describe('what stays on the card', () => {
  test('run after run on a divided screen, with cuts, leaves no more there than the first one', async () => {
    const card = new Card(), e = engineOn(card), run = async (seed: number, n: number): Promise<void> => { e.reset(seed); if (n > 1) e.divide(n); await play(e, 12); for (const p of e.panes) p.view.cut(); await play(e, 12); };
    await run(1, 1); const alone = card.names(); await run(2, 2); assert.equal(card.count('before the cut'), 2, 'each camera has kept what it showed before its cut'); const two = card.names();
    for (let seed = 3; seed < 7; seed++) { await run(seed, 2); assert.deepEqual(card.names(), two, `after run ${seed - 1}`); }
    await run(7, 4); await run(8, 1); const more = Object.entries(card.names()).filter(([k, m]) => m > (alone[k] ?? 0)).map(([k, m]) => `${k}: ${alone[k] ?? 0}, now ${m}`); assert.deepEqual(more, [], 'one player again'); assert.deepEqual(card.errors, []);
  });
});

const T = await import('three/webgpu'), { Cam } = await import('../engine/src/camera/index.ts'), { MODELS } = await import('../engine/src/camera/models.ts'), { engineWith } = await import('../engine/src/engine.ts'), { glow } = await import('../engine/src/light/index.ts'), { Lamp } = await import('../engine/src/light/lamps.ts'), { smoky } = await import('../engine/src/render/see-through.ts'), { StillDraws } = await import('../engine/src/render/still-draws.ts');
const mb = (c: Card, names?: string[]): number => [...c.live].filter((t) => !names || names.includes(t.label)).reduce((n, t) => n + ((t as any).bytes ?? 0), 0) / 1e6;
/** A camera system on such an engine, with as much of a game as it asks for. */
const filmed = (e: Engine): InstanceType<typeof Cam> => { const c = e.use('cam', new Cam({ engine: e, scene: e.scene, world: { point: (a: number[]) => new T.Vector3(...a), sees: () => true }, player: { torch: {} }, sky: {}, time: 0 } as any)); c.wall([0, 1, 0], [0, 1, -1]); return c; };

describe('several cameras', () => {
  test('who has fewer players than the run before gives the pictures of the others back', async () => { const c = new Card(), e = engineOn(c), at = async (n: number): Promise<number> => { e.reset(1); if (n > 1) e.divide(n); await play(e, 5); return Math.round(mb(c)); }; const two = await at(2), four = await at(4); assert.ok(four > two * 1.3); assert.equal(await at(2), two); assert.ok((await at(1)) < two); });
  test('a film camera beside a video camera takes 24 pictures a second, and the other one its 60, whoever comes first', async () => {
    for (const models of [['hi8', 'film16'], ['film16', 'hi8']] as const) { const e = engineOn(new Card()); e.reset(1); e.view.setModel(MODELS[models[0]]); e.divide(2)[1]!.view.setModel(MODELS[models[1]]); await play(e, 30); const from = e.panes.map((p) => p.view.index); await play(e, 60); e.panes.forEach((p, i) => { const n = p.view.index - from[i]!; assert.ok(Math.abs(n - p.view.model.rate) <= 1, `${models[i]}: ${n}`); }); }
  });
  test('on a screen that shows fewer pictures a film camera still takes its 24, for they go by the clock; and three of them beside a video camera do not all film in the same step', async () => {
    for (const [hz, film, video] of [[60, 24, 60], [30, 24, 30], [20, 20, 20]] as const) for (const first of [true, false]) { const e = engineOn(new Card(), { model: first ? 'film16' : 'hi8' }); e.reset(1); e.divide(2)[1]!.view.setModel(MODELS[first ? 'hi8' : 'film16']); const second = async (): Promise<number[]> => { const from = e.panes.map((p) => p.view.index); for (let i = 1; i <= 60; i++) { e.step(); if (i % (60 / hz) === 0 && e.due) await e.draw(); } return e.panes.map((p, i) => p.view.index - from[i]!); }; await second(); const n = await second(), [a, b] = first ? n : n.reverse(); assert.ok(Math.abs(a! - film) <= 1 && Math.abs(b! - video) <= 1, `${hz} a second: ${a} of film, ${b} of video`); }
    const e = engineOn(new Card(), { model: 'hi8' }); e.reset(1); e.divide(4).slice(1).forEach((p) => p.view.setModel(MODELS.film16)); await play(e, 30); const each: number[] = []; for (let i = 0; i < 60; i++) { const was = e.panes.map((p) => p.view.index); await play(e, 1); each.push(e.panes.filter((p, k) => p.view.index > was[k]!).length); } assert.ok(Math.max(...each) < 4, each.join(' '));
  });
  test('a pane whose picture has just been made anew is filmed at once, whoever\'s turn it is', async () => {
    const e = engineOn(new Card()), v = e.divide(2)[1]!.view; v.setModel(MODELS.film16); await play(e, 30); for (let i = 0; i < 6; i++) { const n = v.index; e.fit(i % 2 ? 1920 : 1200, 1080); await play(e, 1); assert.equal(v.index, n + 1); assert.equal(v.recorder.blank, false); }
  });
  test('and what moves in his picture moves by as much as since his last one: the pose before the last goes along', async () => {
    const e = engineOn(new Card(), { model: 'film16' }); e.reset(1); e.divide(2)[1]!.view.setModel(MODELS.hi8); e.step(); await e.draw(); assert.equal(e.blobs.deep, true); e.panes[1]!.view.setModel(MODELS.film16); await play(e, 5); assert.equal(e.blobs.deep, false);
  });
  test('give the room of those that nobody needs any more back before the next world is built, and stay where the screen is divided again', async () => {
    const mb = (c: Card): number => [...c.live].reduce((n, t) => n + t.bytes, 0) / 1e6, c = new Card(), e = engineOn(c), views = (): View[] => e.panes.map((p) => p.view), part = (): void => { e.use('sky', {}); }; e.reset(1); part(); await e.first(); await e.warmUp(); const alone = mb(c);
    e.reset(2); e.divide(4); part(); await e.first(); await e.warmUp(); const four = views(); assert.ok(mb(c) > alone * 1.8); e.reset(3); e.divide(4); part(); assert.ok(views().every((v, i) => v === four[i]), 'nobody has to wait for cameras that are there'); e.reset(4); e.divide(2); part(); assert.ok(views()[1] === four[1]); assert.ok(mb(c) < alone * 1.7, `${mb(c).toFixed(0)} MB for two`);
    e.reset(5); part(); assert.ok(mb(c) < alone * 1.05, `${mb(c).toFixed(0)} MB before anything of the next world is there, ${alone.toFixed(0)} when it stood alone`); await e.first(); await e.warmUp(); for (let i = 0; i < 3; i++) await e.draw(); assert.deepEqual(c.errors, []);
  });
  test('what one lens does not see comes back, even if his picture failed', async () => { const e = engineOn(new Card()); e.reset(1); e.divide(2); const o = new T.Mesh(new T.BoxGeometry()), { view } = e; e.scene.add(o); e.use('a', { unseen: (v) => (v === view ? [o] : []) }); let n = 0; e.use('b', { through() { if (!n++) throw new Error('once'); } }); e.step(); await assert.rejects(async () => e.draw(), /once/); assert.equal(o.visible, true); });
  test('nobody hides a face that a lens does not see: his own, which is left out of his picture, puts no blocks over it, and the others see them', async () => {
    const e = engineOn(new Card()); e.reset(1); e.divide(2); const body = new T.Group(), skull = new T.Group(), me = e.view, had = new Map<unknown, number[]>(); body.add(skull); skull.userData['head'] = { joint: new T.Matrix4().makeTranslation(0, 1.6, -1), eyes: new T.Vector3(0, 0.08, 0.1), size: 1, hidden: true, of: skull }; e.scene.add(body); e.use('me', { unseen: (v) => (v === me ? [body] : []) });
    for (const { view } of e.panes) { const was = view.record.bind(view), all: number[] = []; had.set(view, all); view.record = ((w: any, ...more: any[]) => { all.push(w.heads.length); return (was as any)(w, ...more); }) as typeof view.record; } await play(e, 8);
    for (const { view } of e.panes) { const all = had.get(view)!; assert.ok(all.length > 2, 'it has taken no picture'); assert.deepEqual([...new Set(all)], [view === me ? 0 : 1]); } assert.equal(body.visible, true);
  });
  test('the second picture does not see the infra-red lamp of the first, and ends with its system or its world', async () => {
    const c = new Card(), e = engineOn(c, { model: 'hi8' }), cam = filmed(e); cam.nightShot = true; const second = cam.inset() as any; second.wall([1, 1, 0], [0, 1, -1]); await play(e, 20); assert.deepEqual([e.view, second.view].map((v) => v.lighting.fu[35]), [1, 0], 'lamps in each');
    const { infra } = cam as any; e.flashes = 0; await play(e, 20); cam.nightShot = false; let left = 0, others = 0; await play(e, 40, () => { left = Math.max(left, infra.shine); if (second.view.lighting.fu[35]) others = Math.max(others, infra.shine); }); e.flashes = 1; assert.ok(left > 0.3 && others < 0.02, `with soft flashes it fades, and the second picture sees ${(others * 100).toFixed(0)} per cent of it`); cam.nightShot = true; await play(e, 3);
    e.use('cam', {}); await play(e, 3); await new Promise((r) => setTimeout(r)); await play(e, 3); assert.deepEqual([e.extra.length, e.scene.children.filter((o: any) => o.isLamp).length, c.errors], [0, 0, []]);
    const other = filmed(e); (other.inset() as any).wall([1, 1, 0], [0, 1, -1]); await play(e, 15); e.reset(2); await new Promise((r) => setTimeout(r)); e.opened(); await e.draw(); assert.deepEqual(c.errors, []);
  });
  test('whoever comes in front of a pane whose turn it is not is made ready before it is', async () => { const e = engineOn(new Card()); e.reset(1); e.divide(3); e.opened(); for (const i of [1, 2]) e.panes[i]!.eye.quaternion.set(0, 1, 0, 0); await play(e, 14); const drew = (): boolean => (e as any).drew.includes(e.view); while (!drew()) await e.draw(); let n = 0; const g = e.view.gbuffer, was = g.compile.bind(g); g.compile = (...a) => { n++; return was(...a); }; const o = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()); o.position.set(0, 1.6, -5); e.scene.add(o); await e.draw(); assert.equal(drew(), false); assert.equal(n, 1);
    const mine = new T.Group(), gun = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()); gun.position.set(0, 1.6, -5); mine.add(gun); e.use('hands', { unseen: (v) => (v === e.view ? [] : [mine]) }); for (const p of e.panes) p.eye.quaternion.identity(); await play(e, 6); while (!drew()) await e.draw(); n = 0; e.scene.add(mine); await e.draw(); assert.equal(drew(), false); assert.equal(n, 1, 'the others have it before their lens, but it was put away for them'); });
  test('a camera system that is replaced ends its walks, and takes only its own second picture with it', async () => {
    const e = engineOn(new Card()), one = () => new Cam({ engine: e, scene: e.scene, time: 0, world: { point: (a: number[]) => new T.Vector3(...a), sees: () => true, ground: () => ({ y: 0 }) }, player: { torch: {} }, sky: {} } as any), next = () => { const cam = one(); cam.wall([0, 1, 0], [0, 1, -1]); const i = cam.inset() as any; i.wall([1, 1, 0], [0, 1, -1]); e.use('cam', cam as any); return i; };
    next(); await play(e, 6); const i = next(); await play(e, 6); assert.equal(e.extra.length, 1); assert.ok((e.view.recorder as any).inset?.texture === i.texture); const cam = one(); e.use('cam', cam as any); const walk = cam.along([[0, 0, 0], [0, 0, -2]], null, { seconds: 1 }); e.step(); assert.equal(walk.done, false); e.use('cam', {}); assert.equal(walk.done, true);
  });
});

describe('from one world to the next', () => {
  test('a letter that one of several still held when the last run ended does not hold this one', () => { const e = engineOn(new Card()); e.reset(1); engineWith(e, e.view).still = () => {}; e.reset(2); const he = engineWith(e, e.view); he.still = () => {}; he.still = null; e.step(); assert.ok(e.still === null); assert.equal(e.tick, 1); });
  test('whoever begins anew in slow motion begins as always', () => { const e = engineOn(new Card()); e.reset(1); e.pace = 0.25; e.step(); assert.ok(e.time < 0.005); e.reset(2); assert.equal(e.pace, 1); e.step(); assert.ok(e.time > 0.016); });
  test('a dying tube flickers in the same world in the same way, however much the page has made before', () => { const e = engineOn(new Card()), run = (): string => { e.reset(1); new T.Object3D(); const l = new Lamp({ kind: 'tube' }); l.flicker = 0.9; e.scene.add(l); let s = ''; for (let i = 0; i < 90; i++) { e.step(); e.lamps.update(e.scene, e.time, e.eye.position); s += l.shine === 1 ? '+' : '-'; } return s; }, one = run(); assert.match(one, /\+-|-\+/); assert.equal(run(), one); });
  test('the names of its parts and what hung in it without being a mesh go with it', async () => { const e = engineOn(new Card()); let gone = 0; for (let i = 1; i < 4; i++) { e.reset(i); e.use(`wood ${i}`, {}); const m = new T.SpriteMaterial({ transparent: true, blending: T.AdditiveBlending }); m.addEventListener('dispose', () => { gone++; }); e.scene.add(new T.Sprite(m)); e.opened(); await e.draw(); assert.equal(m.blendSrcAlpha, T.ZeroFactor, 'what glows darkens nothing behind it'); } assert.equal((e as any).order.size, 1); assert.equal(gone, 2); });
  test('one picture alone never takes turns, also on a machine that had to on a divided screen', () => { const e = engineOn(new Card()); e.reset(1); e.divide(2); e.slow = true; e.turns = 2; e.reset(2); assert.deepEqual([e.panes.length, e.turns], [1, 1]); e.divide(1); assert.equal(e.turns, 1); e.divide(2); assert.equal(e.turns, 2); });
  test('what is made ready for the next world does not hang on the air of a camera that is gone', async () => {
    const e = engineOn(new Card()), cam = filmed(e); (cam.inset() as any).wall([1, 1, 0], [0, 1, -1]); e.scene.add(new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ transparent: true }))); await play(e, 20); e.reset(2); await new Promise((r) => setTimeout(r)); const { layer } = e.view as any, of = (t: any) => [...layer.wraps].find(([, w]: any) => w === t)?.[0]; layer.within(e.scene, e.view.camera, 2, () => {}); assert.equal(of(layer.common.air.value)?.gone, false); assert.equal(of(layer.common.scene.value)?.gone, false); const n = layer.wraps.size; e.fit(1920, 1080); await play(e, 4); assert.ok(layer.wraps.size >= n && [...layer.wraps.keys()].every((t: any) => !t.gone), 'none is forgotten and none is dead');
  });
  test('its first picture is due with its first steps: those that were taken to get ready cost the player nothing', async () => { for (const n of [1, 4]) { const e = engineOn(new Card()); e.reset(1); if (n > 1) e.divide(n); await e.first(); await e.warmUp(); let k = 0; while (!e.due) { e.step(); k++; } assert.equal(k, 1, `${n} players`); } });
});

describe('a picture', () => {
  test('hides the faces that a quick turn has just brought into it, and more of them than 64', async () => {
    const e = engineOn(new Card()), seen: number[] = [], look = (): boolean => e.view.camera.getWorldDirection(new T.Vector3()).z < 0; e.use('who', { frame: () => { seen.push(look() ? 1 : 0); } }); e.eye.quaternion.set(0, 1, 0, 0); await play(e, 5); assert.equal(seen.at(-1), 0); e.eye.quaternion.identity(); await play(e, 1); assert.equal(seen.at(-1), 1, 'who asks what the camera sees hears of the picture that is about to be taken');
    for (let i = 0; i < 90; i++) { const o = new T.Group(); o.userData.head = { hidden: true, size: 1, eyes: new T.Vector3(), joint: new T.Matrix4().makeTranslation((i % 15 - 7) * 0.6, (Math.floor(i / 15) - 2) * 0.7, -10) }; e.scene.add(o); } await play(e, 10); assert.equal((e.view.recorder as any).faces.n, 90);
  });
  test('is known by its new width as well before it is taken, when a turn comes with another zoom', async () => {
    const e = engineOn(new Card(), { model: 'hi8' }), wide: number[] = []; e.use('who', { frame: () => { wide.push(e.view.camera.fov); } }); e.view.electronics.zoom = 6; await play(e, 3); e.view.electronics.zoom = 1; await play(e, 2); assert.ok(wide[3]! > wide[2]! * 4 && Math.abs(wide[3]! - wide[4]!) < 1e-6, wide.join(' '));
  });
  test('three readings of the light that come at once are news, as one alone is', async () => {
    const P = (globalThis as any).GPUBuffer.prototype, was = P.getMappedRange; let light = 0.01; P.getMappedRange = function () { const a = new Float32Array(this.size / 4); if (this.label === 'meter back') for (let i = 0; i < a.length; i += 8) a.fill(light, i, i + 3); return a.buffer; };
    try { const dips = [1, 3].map(async (n) => { light = 0.01; const e = engineOn(new Card(), { model: 'hi8' }); e.reset(1); await play(e, 12); light = 3; const all: Promise<void>[] = []; for (let i = 0; i < n; i++) { e.step(); all.push(e.draw()); } await Promise.all(all); await play(e, 1); return (e.view.electronics as any).dip as number; }); const one = await dips[0]!, three = await dips[1]!; assert.ok(one > 1 && three > 1, `${one} and ${three} stops`); } finally { P.getMappedRange = was; }
  });
test('a board that gets a new picture each time it changes does not keep the old ones, and its last one has a place of its own beside all that are still shown', async () => {
    const e = engineOn(new Card()), table = (e as any).table, pic = () => { const t = new T.DataTexture(new Uint8Array(16), 2, 2); t.needsUpdate = true; return t; }, show = (m: any): void => { e.scene.add(new T.Mesh(new T.PlaneGeometry(), m)); }, stay = Array.from({ length: 90 }, (_, i) => new T.MeshStandardMaterial(i & 1 ? { map: pic() } : { emissiveMap: pic() })), places = (): number[] => stay.map((m) => table.layerOf.get(m.map ?? m.emissiveMap)), next = (): void => { e.scene.updateMatrixWorld(); e.sync.update(e.scene); }; for (const m of stay) show(m); const board = new T.MeshStandardMaterial(); show(board); next(); const was = places();
    for (let i = 0; i < 700; i++) { if (i % 3) board.map?.dispose(); board.map = pic(); next(); } assert.ok(table.layerOf.size <= 90 + 65, `${table.layerOf.size} are kept`); assert.deepEqual(places(), was, 'nobody else has to give way'); const last = table.layerOf.get(board.map); assert.ok(last >= 0 && last < 255 && !was.includes(last), `the last one lies at ${last}`); assert.equal(table.ints[table.rows.get(board).id * 16 + 9], last); assert.ok(table.pending.every((p: any) => table.layerOf.get(p.texture) === p.layer) && new Set(table.layerOf.values()).size === table.layerOf.size, 'two in one place');
  });
  test('keeps every lamp in its place in the table while others go and come: light remembers them by that number, and would be torn for a moment all over the room', () => {
    const e = engineOn(new Card()), d = (e.lamps as any).data as Float32Array, add = (kind: 'window' | 'bulb', x: number) => { const l = new Lamp({ kind, lm: 900 }); l.position.set(x, 2, 0); e.scene.add(l); return l; }, next = (n = 1): void => { for (let i = 0; i < n; i++) { e.scene.updateMatrixWorld(); e.lamps.update(e.scene, 0, e.eye.position); } };
    const where = (...all: InstanceType<typeof Lamp>[]): number[] => all.map((l) => { for (let i = 0; i < e.lamps.count; i++) if (d[i * 16] === l.position.x && d[i * 16 + 5]! > 0) return i; return -1; }), pane = add('window', -9), all = [1, 2, 3, 4, 5].map((x) => add('bulb', x)); next(); assert.deepEqual(where(pane, ...all), [0, 1, 2, 3, 4, 5], 'windows first, then as they stand in the scene');
    all[0]!.removeFromParent(); all[2]!.visible = false; next(); assert.deepEqual(where(...all), [-1, 2, -1, 4, 5], 'two are gone, and nobody moves up'); all[2]!.visible = true; const late = add('bulb', 6); next(); assert.deepEqual(where(...all, late), [-1, 2, 3, 4, 5, 6], 'one is back in its own place, which the new one has not taken');
    next(9); const later = add('bulb', 7); next(); assert.deepEqual(where(...all, late, later), [-1, 2, 3, 4, 5, 6, 1], 'after a while the next one gets the free place'); const second = add('window', -8); next(); assert.deepEqual(where(pane, second, ...all.slice(1), late, later), [0, 1, 2, 3, 4, 5, 6, 7], 'a window comes before all lamps, and only the one that stands there makes room');
    for (let i = 0; i < 400; i++) add('bulb', 20 + i); next(); assert.equal(e.lamps.count, 256); assert.deepEqual(where(...all.slice(1)), [2, 3, 4, 5]); for (let i = 0; i < 30; i++) { e.eye.position.x += 15; next(); assert.ok(e.lamps.count <= 256); } const places = e.lamps['found'].map((l) => l.known.place); assert.equal(new Set(places).size, 256, 'each has one of its own'); e.lamps.begin(); e.scene.clear(); const first = add('bulb', 3); next(); assert.deepEqual(where(first), [0], 'another world begins at the first');
  });
  test('has as many lumens in a beam as the lamp says, however narrow and sharp it is; and a tube without a length is explained', () => {
    const e = engineOn(new Card()), d = (e.lamps as any).data as Float32Array, step = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
    for (const soft of [0, 0.4, 1]) for (const angle of [0.1, 0.3, 1, 15, 40, 120]) { e.scene.clear(); e.scene.add(new Lamp({ kind: 'spot', lm: 120, angle, soft, color: '#ffffff' })); e.lamps.begin(); e.lamps.update(e.scene, 0, e.eye.position); const inner = d[11]!, outer = d[15]!, peak = d[5]!; assert.ok(inner <= 1 && inner > outer); let sum = 0; for (let i = 0; i < 4000; i++) sum += 0.92 * step(((1 - outer) * (i + 0.5)) / 4000 / (inner - outer)) ** 2 + 0.08; const lm = (sum / 4000) * (1 - outer) * 2 * Math.PI * peak; assert.ok(Math.abs(lm / 120 - 1) < 0.3, `${angle} degrees, soft ${soft}: ${lm.toFixed(0)} lm`); }
    for (const size of [[], [0], [NaN]] as any[]) assert.throws(() => new Lamp({ kind: 'tube', size }), /length in metres/); assert.throws(() => new Lamp({ kind: 'panel', size: [1] as any }), /width and height/);
  });
  test('its memory of bounced light learns anew when somebody switches the light off or takes a lamp away, for longer on a phone; not when one blinks, flickers or flashes, nor when the camera goes past', async () => {
    for (const [quality, seconds] of [[undefined, 2], ['phone', 4]] as const) {
      const e = engineOn(new Card(), { quality }), haste = (): number => ((e.view.lighting as any).fu as Uint32Array)[83]! >> 8, lamp = (x: number, lm = 900, kind: 'bulb' | 'window' = 'bulb') => { const l = new Lamp({ kind, lm, size: 1 }); l.position.set(x, 2, -3); e.scene.add(l); return l; };
      e.reset(1); const [a, b] = [lamp(0), lamp(2)], street = lamp(300, 20000), quiet = async (n: number, each?: (i: number) => void): Promise<number> => { let most = 0, i = 0; await play(e, Math.round(n * 60), () => { each?.(i++); most = Math.max(most, haste()); }); return most; };
      assert.equal(await quiet(1), 0, 'at the beginning everything is learned anyway'); a!.on = false; await play(e, 4); assert.equal(haste(), 255, 'one of two is switched off'); await play(e, (seconds - 0.3) * 60); assert.ok(haste() > 0 && haste() < 128); await play(e, 60); assert.equal(haste(), 0); b!.removeFromParent(); await play(e, 4); assert.equal(haste(), 255, 'the other is taken away'); await quiet(6);
      e.scene.add(b!); await quiet(6); assert.equal(await quiet(1, () => { street.on = false; }), 0, 'one far away'); let n = 0; await quiet(5, (i) => { if (i % 20 === 0) b!.on = !b!.on; }); n = await quiet(4, (i) => { if (i % 20 === 0) b!.on = !b!.on; }); assert.equal(n, 0, 'a beacon'); b!.on = true; await quiet(6); assert.equal(await quiet(1.5, (i) => { b!.on = i % 7 > 2 && i < 80; }), 255, 'the first time it goes out'); await quiet(0.6); assert.equal(b!.on, false); assert.equal(await quiet(1, () => {}), 255, 'it has flickered and died'); b!.on = true; await quiet(6);
      let k = 7; await quiet(5, () => { b!.level = 0.3 + 0.7 * ((k = (k * 16807) % 2147483647) / 2147483647); }); assert.equal(await quiet(4, () => { b!.level = 0.3 + 0.7 * ((k = (k * 16807) % 2147483647) / 2147483647); }), 0, 'a fire that a game lets flicker'); b!.level = 1; await quiet(6);
      b!.flicker = 1; assert.equal(await quiet(2), 0, 'a loose wire'); b!.flicker = 0; const shot = lamp(1, 90000); shot.brief = true; await play(e, 4); shot.removeFromParent(); assert.equal(await quiet(1), 0, 'a shot'); assert.equal(await quiet(3, (i) => { e.eye.position.x = i * 0.5; }), 0, 'past all of them'); e.eye.position.x = 0;
      assert.ok((await quiet(2, (i) => { b!.level = Math.max(0, 1 - i / 60); })) > 0, 'dimmed down within a second'); await quiet(6); e.reset(2); assert.equal(await quiet(0.5), 0, 'and nothing of it goes on in the next world');
    }
  });
  test('lets a panel and a window shine to the same side in a room that is mirrored', () => {
    const e = engineOn(new Card()), d = (e.lamps as any).data as Float32Array, turned = new T.Quaternion().setFromEuler(new T.Euler(0.3, 0.7, -0.2)); for (const kind of ['panel', 'window'] as const) for (const scale of [[1, 1, 1], [-1, 1, 1], [1, -1, 1], [1, 1, -1], [-2, 2, 2], [-1, -1, -1]]) for (const on of [new T.Quaternion(), turned]) {
      e.scene.clear(); const room = new T.Group(), l = new Lamp({ kind, size: [1, 2], lm: 1000, color: '#ffffff' }); room.scale.fromArray(scale); room.quaternion.copy(turned); l.quaternion.copy(on); room.add(l); e.scene.add(room); e.scene.updateMatrixWorld(); e.lamps.begin(); e.lamps.update(e.scene, 0, e.eye.position);
      const u = new T.Vector3(d[8], d[9], d[10]), v = new T.Vector3(d[12], d[13], d[14]), n = u.clone().cross(v), to = new T.Vector3(0, 0, -1).transformDirection(l.matrixWorld), what = `${kind}, room ${scale.join()}`; assert.ok(d[5]! > 0, `${what}: its light is ${d[5]}`); assert.ok(n.clone().normalize().dot(to) > 0.999, `${what}: it shines to the other side`); if (kind === 'panel') assert.ok(Math.abs(d[5]! * n.length() * 4 * Math.PI - 1000) < 1, `${what}: ${(d[5]! * n.length() * 4 * Math.PI).toFixed(0)} lm`);
    }
  });
  test('evens out the light in misty air where the lamps of a stage meet, and touches nothing where one shines, or where the air is clear', async () => {
    const c = new Card(), e = engineOn(c), add = (n: number): void => { for (let i = 0; i < n; i++) { const l = new Lamp({ kind: 'spot', lm: 900, color: i % 2 ? '#ff2040' : '#2050ff' }); l.position.set(i, 3, -4); e.scene.add(l); } }, seen = (): string => (e.view.air.texture as unknown as { label: string }).label, passes = async (): Promise<string> => { await e.draw(); return seen(); };
    e.reset(1); add(1); assert.match(await passes(), /^air [01]$/, 'the air is clear'); e.air.density = 0.05; assert.match(await passes(), /^air [01]$/, 'one lamp'); add(9); assert.equal(await passes(), 'air soft'); const all = e.scene.children as InstanceType<typeof Lamp>[]; const later = async (): Promise<string> => { for (let i = 0; i < 60; i++) await e.draw(); return passes(); }; for (const l of all) l.on = false; assert.match(await later(), /^air [01]$/, 'all are switched off'); all[0]!.on = all[1]!.on = true; assert.match(await later(), /^air [01]$/, 'two are on'); all[2]!.on = true; all[2]!.flicker = 1; for (let i = 0; i < 20; i++) { e.step(); all[2]!.on = i % 9 < 5; assert.equal(await passes(), 'air soft', 'and a third, which blinks and flickers'); } e.scene.clear(); assert.match(await later(), /^air [01]$/, 'and all are gone'); assert.deepEqual(c.errors, []);
  });
  test('gives a pass of a game the part of a buffer that it asks for now, also if it writes that on the note it has handed over before', () => {
    const c = new Card(), e = engineOn(c), { device } = c, own = device.createBindGroup, p = e.gpu.pass('tiles', '@group(0) @binding(0) var<storage, read_write> a: array<u32>; @compute @workgroup_size(1) fn main() { a[0] = 1u; }') as any, [one, two] = [1024, 1024].map((n) => e.gpu.buffer('tiles', n)) as [GPUBuffer, GPUBuffer]; let made = 0; device.createBindGroup = (d: any) => { made++; return { ...own(d), at: d.entries.map((x: any) => x.resource.offset) }; };
    const note = { buffer: one, offset: 0, size: 256 }, at = (r: unknown): unknown => p.bind({ a: r })[0].at[0], first = p.bind({ a: note })[0]; assert.equal(at(note), 0); note.offset = 256; assert.equal(at(note), 256); note.offset = 0; assert.ok(p.bind({ a: note })[0] === first, 'the same again is the same'); assert.ok(p.bind({ a: { ...note } })[0] === first, 'on another note as well'); assert.equal(made, 2); note.buffer = two; assert.ok(p.bind({ a: note })[0] !== first); note.size = 512; p.bind({ a: note }); assert.equal(made, 4); const all = p.bind({ a: one })[0]; assert.ok(p.bind({ a: one })[0] === all); assert.equal(made, 5);
  });
  test('lets a game draw into it with a pass of its own, under the air or over it, from every camera of its world and of no other', async () => {
    const c = new Card(), e = engineOn(c), did: string[] = [], pass = (over?: 'world' | 'air', done = true) => ({ over, run(_: unknown, p: any) { did.push(`${over ?? 'air'} ${p.lit.label} -> ${p.out.label}`); assert.notEqual(p.lit, p.out); assert.deepEqual([...p.size], [p.view.lighting.width, p.view.lighting.height]); assert.ok(p.motion && p.shared.frame); return done; } });
    e.reset(1); e.air.density = 0.02; e.scene.userData.passes = [pass(), pass('world'), pass(undefined, false), pass()]; await e.draw(); assert.equal(did.length, 4); assert.deepEqual(did.map((x) => x.split(' ')[0]), ['world', 'air', 'air', 'air']);
    assert.equal(did[2]!.split(' -> ')[0]!, `air ${did[1]!.split(' -> ')[1]}`, 'each sees what the one before it has drawn'); assert.equal(did[3], did[2], 'and one that has drawn nothing is as if it had not been'); const second = filmed(e).inset() as any; second.wall([1, 1, 0], [0, 1, -1]); did.length = 0; await play(e, 2); assert.ok(did.length > 8, 'the second picture has it, too'); e.use('cam', {}); e.reset(2); did.length = 0; await e.draw(); assert.deepEqual([did, c.errors], [[], []]);
  });
  test('shows a tube and its image in the mirror at the same time, on and off', async () => { const e = engineOn(new Card()), l = new Lamp({ kind: 'tube' }), b = glow(l); l.add(b); e.scene.add(l); for (const on of [true, false, true]) { l.on = on; await e.draw(); const m = b.material as any; assert.ok(Math.abs((e.table as any).data[m.userData.gid * 16 + 5] - m.emissive.g * m.emissiveIntensity) < 1); } });
  test('is not metered by an older one that comes back later', async () => { const e = engineOn(new Card()), open: (() => void)[] = [], P = (globalThis as any).GPUBuffer.prototype, was = P.mapAsync; P.mapAsync = () => new Promise<void>((ok) => { open.push(ok); }); try { const a = e.draw(), b = e.draw(); open[1]!(); await b; open[0]!(); await a; assert.equal(e.view.recorder.meterIndex, 1); } finally { P.mapAsync = was; } });
  test('after clear air shows fog in the light of now', async () => { const e = engineOn(new Card()), air = (e.view as any).air, q = e.device.queue as any, was = q.writeBuffer; let share = 0; q.writeBuffer = function (b: unknown, at: number, d: any, ...m: any[]) { if (b === air.u) share = d[3]; return was.call(q, b, at, d, ...m); }; await play(e, 10); e.air.density = 0.02; await play(e, 1); assert.equal(share, 1); await play(e, 12); assert.ok(share < 0.2); e.air.density = 0; await play(e, 2); e.air.density = 0.02; await play(e, 1); assert.equal(share, 1); });
  test('of a photographed sky has its sun where the photograph has it', () => { const e = engineOn(new Card()), s = e.sky as any; s.backdrop = { texture: {}, nits: 1000, heading: 90, sun: { altitude: 20, azimuth: 40, lux: 60000 } }; s.set({ sun: { altitude: 90, azimuth: 0 }, moon: { altitude: 0, azimuth: 0, lit: 1 }, haze: 1, cover: 0, dense: 0, glow: 0, glowTint: [1, 1, 1], seed: 1 }); assert.deepEqual([...s.cloud.slice(0, 3)].map((x) => +x.toFixed(4)), s.keyDir.toArray().map((x: number) => +x.toFixed(4))); });
});

describe('what lies on the card', () => {
  test('is as much tape as the camera has: a film has no fields, and only an old tube glows on, but with nothing of the shot before', async () => {
    const c = new Card(), e = engineOn(c), tape = ['play0', 'play1', 'field', 'columns'], tube = ['lag0', 'lag1'], r = e.view.recorder as any; await play(e, 5); assert.ok(mb(c, tape) > 3 && mb(c, tube) < 0.01); e.view.setModel(MODELS.film16); await play(e, 5); assert.ok(mb(c, tape) < 0.01);
    e.view.setModel({ ...MODELS.vhs, sensor: { ...MODELS.vhs.sensor, lag: 0.5 } }); await play(e, 5); assert.ok(mb(c, tape) > 3 && mb(c, tube) > 3); const lag: number[] = [], run = r.p.elec.run.bind(r.p.elec); r.p.elec.run = (...a: unknown[]) => { lag.push(r.u.elec.value.lag); run(...a); }; e.view.cut(); await play(e, 2); assert.ok(lag[0]! > 0 && lag[0]! < 1e-5, 'written, and next to nothing of the last one in it'); assert.equal(lag[1], 0.5);
    e.view.setModel({ ...MODELS.vhs, copy: { quant: 0, slope: 0, keep: 0 } }); let copied = 0; const was = r.p.copy.run.bind(r.p.copy); r.p.copy.run = (...a: unknown[]) => { copied++; was(...a); }; await play(e, 3); assert.equal(copied, 0, 'nobody has copied it'); assert.deepEqual(c.errors, []);
    const own = structuredClone(MODELS.film16) as any; e.view.setModel(own); await play(e, 2); delete own.film; Object.assign(own, structuredClone(MODELS.vhs)); own.sensor.lag = 0.5; await play(e, 2); assert.ok(mb(c, tape) > 3 && mb(c, tube) > 3, 'a game may turn the machine it uses into another one'); assert.deepEqual(c.errors, []);
  });
  test('for materials is given to others once nobody shows them, and pictures for bounced light go there once', async () => {
    const c = new Card(), e = engineOn(c), g = new T.BoxGeometry(), stays = new T.MeshStandardMaterial({ color: 0xff0000 }), row = stays.userData; e.scene.add(new T.Mesh(g, stays)); for (let i = 0; i < 6000; i++) { const o = new T.Mesh(g, new T.MeshStandardMaterial()); e.scene.add(o); e.sync.update(e.scene); e.scene.remove(o); }
    assert.ok((e.table as any).rows.size < 2000); assert.equal((e.table as any).data[row.gid * 16], 1); const map = new T.DataTexture(new Uint8Array(16), 2, 2); map.needsUpdate = true; let n = 0; const blit = (e.table as any).blit, run = blit.run.bind(blit); blit.run = (...a: unknown[]) => { n++; run(...a); }; e.scene.add(new T.Mesh(g, new T.MeshStandardMaterial({ map }))); await play(e, 4); assert.equal(n, 1); map.needsUpdate = true; await play(e, 2); assert.equal(n, 2); assert.equal(c.count('layer'), 1);
  });
  test('leaves nothing at a material by which three.js would take it for another one: its shader would be put together once more', async () => {
    const { default: RO } = await import(path.join(import.meta.dirname, '../node_modules/three/src/renderers/common/RenderObject.js')), e = engineOn(new Card()), m = new T.MeshStandardMaterial({ color: 0x336699 }), object = new T.Mesh(new T.BoxGeometry(), m), key = (): string => RO.prototype.getMaterialCacheKey.call({ object, material: m, geometry: object.geometry, scene: e.scene, renderer: { backend: { isWebGPUBackend: true }, currentSamples: 0 }, clippingContextCacheKey: '', context: {}, _nodes: { getCustomProgramCacheKey: (x: any) => x.type }, getGeometryCacheKey: RO.prototype.getGeometryCacheKey }) as string;
    const before = key(), own = Object.keys(m); e.scene.add(object); await play(e, 2); assert.ok(Object.keys(m).some((k) => !own.includes(k)), 'its row stands at it'); assert.equal(key(), before); m.dispose(); assert.equal(key(), before);
  });
  test('light shaders come although one of them failed at first, and Windows without a card is a machine without a card', async () => {
    const e = engineOn(new Card()), d = e.device as any, make = d.createComputePipelineAsync; await e.gpu.ready(); await play(e, 3); d.createComputePipelineAsync = (o: any) => (o.label === 'bounce' ? Promise.reject(new Error('busy')) : make.call(d, o)); e.lighten(); await e.gpu.ready(); await play(e, 3); assert.equal(e.view.lighting.weak, true);
    const c = new Card(); (c.device as any).adapterInfo = { vendor: 'microsoft', architecture: '', description: '', isFallbackAdapter: true }; const w = engineOn(c); assert.deepEqual([w.software, w.gpu.software, w.low], [true, true, true]);
  });
  test('a mesh that is part glass, part wall is explained and not half left out', async () => { const e = engineOn(new Card()), all = Array.from({ length: 6 }, () => new T.MeshStandardMaterial()), o = new T.Mesh(new T.BoxGeometry(), all); o.name = 'kiosk'; all[4]!.transparent = true; e.scene.add(o); assert.throws(() => e.sync.update(e.scene), /"kiosk" has solid and see-through materials[^]*mesh of its own/); });
  test('a palette may hold more materials than a shape shows; one alone in a list shows only the parts it is named for, to light as well', async () => {
    const e = engineOn(new Card()), all = Array.from({ length: 8 }, () => new T.MeshStandardMaterial()), o = new T.Mesh(new T.BoxGeometry(), all); all[6]!.transparent = all[7]!.transparent = true; e.scene.add(o); e.sync.update(e.scene); assert.equal(o.userData.layer, 0); const pane = new T.Mesh(new T.PlaneGeometry(), all); pane.geometry.addGroup(0, 6, 7); e.scene.add(pane); e.sync.update(e.scene); assert.notEqual(pane.userData.layer, 0, 'the first it shows is glass'); assert.deepEqual([smoky([o]), smoky([pane])], [false, true], 'and is drawn as such');
    for (const list of [true, false]) { const w = engineOn(new Card()), g = new T.PlaneGeometry(), m = new T.MeshStandardMaterial(); g.addGroup(0, 3, 0); w.scene.add(new T.Mesh(g, list ? [m] : m)); assert.deepEqual([-0.3, 0.3].map((x) => w.clear(new T.Vector3(x, 0, 1), new T.Vector3(x, 0, -1))), [false, list], `${list ? 'in a list' : 'alone'}`); }
  });
  test('what a function before drawing has changed is not kept once the function is gone', () => {
    const o = new T.Mesh() as any, m = o.material, shown: boolean[] = [], ro: any = { getBindings: () => [], getNodeBuilderState: () => ({ updateNodes: [], updateBeforeNodes: [], updateAfterNodes: [] }) }, r: any = { _objects: { get: () => ro }, _pipelines: { isReady: () => true, updateForRender() { ro.writes = m.colorWrite; } }, _nodes: { nodeFrame: {}, needsRefresh: () => null, updateAfter() {} }, info: { render: {} }, backend: { draw() { shown.push(ro.writes); } }, renderObject: (T as any).Renderer.prototype.renderObject, _handleObjectFunction: (T as any).Renderer.prototype._renderObjectDirect, _currentRenderBundle: null };
    const s = new StillDraws(r, [], () => undefined), draw = (): void => s.draw(o, new T.Scene(), null as any, o.geometry, m, null, null, null, null); draw(); o.onBeforeRender = () => { m.colorWrite = false; }; draw(); delete o.onBeforeRender; m.colorWrite = true; draw(); draw(); assert.deepEqual(shown, [true, false, true, true]);
  });
});
test('one who plays with others far away does not see the body he looks out of, and one who plays alone is asked nothing', async () => {
  for (const apart of [true, false]) { const e = engineOn(new Card()); e.reset(1); if (apart) e.divide(1); const body = new T.Mesh(new T.BoxGeometry()); e.scene.add(body); let asked = 0, there = true; e.use('me', { unseen: () => { asked++; return [body]; } }); const g = e.view.gbuffer, was = g.render.bind(g); g.render = (...a) => { there = body.visible; was(...a); }; await play(e, 3); assert.deepEqual([asked > 0, there, body.visible], [apart, !apart, true]); e.reset(2); let again = 0; e.use('me', { unseen: () => { again++; return []; } }); await play(e, 3); assert.equal(again, 0, 'the next run may be for one'); }
});
