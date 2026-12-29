// What the engine asks of a graphics card: how much it has to light, when things are given back, how long the shutter is open. On a card that only keeps count, so without a browser.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Engine } from '../engine/src/engine.ts';
import { TV } from '../engine/src/camera/frame.ts';
import { CardFull } from '../engine/src/core/report.ts';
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

const T = await import('three/webgpu'), { Cam } = await import('../engine/src/camera/index.ts'), { MODELS } = await import('../engine/src/camera/models.ts'), { engineWith } = await import('../engine/src/engine.ts'), { glow } = await import('../engine/src/light/index.ts'), { Lamp } = await import('../engine/src/light/lamps.ts');
const mb = (c: Card, names?: string[]): number => [...c.live].filter((t) => !names || names.includes(t.label)).reduce((n, t) => n + ((t as any).bytes ?? 0), 0) / 1e6;
/** A camera system on such an engine, with as much of a game as it asks for. */
const filmed = (e: Engine): InstanceType<typeof Cam> => { const c = e.use('cam', new Cam({ engine: e, scene: e.scene, world: { point: (a: number[]) => new T.Vector3(...a), sees: () => true }, player: { torch: {} }, sky: {}, time: 0 } as any)); c.wall([0, 1, 0], [0, 1, -1]); return c; };

describe('several cameras', () => {
  test('who has fewer players than the run before gives the pictures of the others back', async () => { const c = new Card(), e = engineOn(c), at = async (n: number): Promise<number> => { e.reset(1); if (n > 1) e.divide(n); await play(e, 5); return Math.round(mb(c)); }; const two = await at(2), four = await at(4); assert.ok(four > two * 1.3); assert.equal(await at(2), two); assert.ok((await at(1)) < two); });
  test('a film camera beside a video camera takes 24 pictures a second, and the other one its 60, whoever comes first', async () => {
    for (const models of [['hi8', 'film16'], ['film16', 'hi8']] as const) { const e = engineOn(new Card()); e.reset(1); e.view.setModel(MODELS[models[0]]); e.divide(2)[1]!.view.setModel(MODELS[models[1]]); await play(e, 30); const from = e.panes.map((p) => p.view.index); await play(e, 60); e.panes.forEach((p, i) => { const n = p.view.index - from[i]!; assert.ok(Math.abs(n - p.view.model.rate) <= 1, `${models[i]}: ${n}`); }); }
  });
  test('what one lens does not see comes back, even if his picture failed', async () => { const e = engineOn(new Card()); e.reset(1); e.divide(2); const o = new T.Mesh(new T.BoxGeometry()), { view } = e; e.scene.add(o); e.use('a', { unseen: (v) => (v === view ? [o] : []) }); let n = 0; e.use('b', { through() { if (!n++) throw new Error('once'); } }); e.step(); await assert.rejects(async () => e.draw(), /once/); assert.equal(o.visible, true); });
  test('the second picture does not see the infra-red lamp of the first, and ends with its system or its world', async () => {
    const c = new Card(), e = engineOn(c, { model: 'hi8' }), cam = filmed(e); cam.nightShot = true; const second = cam.inset() as any; second.wall([1, 1, 0], [0, 1, -1]); await play(e, 20); assert.deepEqual([e.view, second.view].map((v) => v.lighting.fu[35]), [1, 0], 'lamps in each');
    e.use('cam', {}); await play(e, 3); await new Promise((r) => setTimeout(r)); await play(e, 3); assert.deepEqual([e.extra.length, e.scene.children.filter((o: any) => o.isLamp).length, c.errors], [0, 0, []]);
    const other = filmed(e); (other.inset() as any).wall([1, 1, 0], [0, 1, -1]); await play(e, 15); e.reset(2); await new Promise((r) => setTimeout(r)); e.opened(); await e.draw(); assert.deepEqual(c.errors, []);
  });
  test('whoever comes in front of a pane whose turn it is not is made ready before it is', async () => { const e = engineOn(new Card()); e.reset(1); e.divide(3); e.opened(); for (const i of [1, 2]) e.panes[i]!.eye.quaternion.set(0, 1, 0, 0); await play(e, 14); const drew = (): boolean => (e as any).drew.includes(e.view); while (!drew()) await e.draw(); let n = 0; const g = e.view.gbuffer, was = g.compile.bind(g); g.compile = (...a) => { n++; return was(...a); }; const o = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()); o.position.set(0, 1.6, -5); e.scene.add(o); await e.draw(); assert.equal(drew(), false); assert.equal(n, 1); });
});

describe('from one world to the next', () => {
  test('a letter that one of several still held when the last run ended does not hold this one', () => { const e = engineOn(new Card()); e.reset(1); engineWith(e, e.view).still = () => {}; e.reset(2); const he = engineWith(e, e.view); he.still = () => {}; he.still = null; e.step(); assert.ok(e.still === null); assert.equal(e.tick, 1); });
  test('a dying tube flickers in the same world in the same way, however much the page has made before', () => { const e = engineOn(new Card()), run = (): string => { e.reset(1); new T.Object3D(); const l = new Lamp({ kind: 'tube' }); l.flicker = 0.9; e.scene.add(l); let s = ''; for (let i = 0; i < 90; i++) { e.step(); e.lamps.update(e.scene, e.time, e.eye.position); s += l.shine === 1 ? '+' : '-'; } return s; }, one = run(); assert.match(one, /\+-|-\+/); assert.equal(run(), one); });
  test('the names of its parts and what hung in it without being a mesh go with it', async () => { const e = engineOn(new Card()); let gone = 0; for (let i = 1; i < 4; i++) { e.reset(i); e.use(`wood ${i}`, {}); const m = new T.SpriteMaterial({ transparent: true, blending: T.AdditiveBlending }); m.addEventListener('dispose', () => { gone++; }); e.scene.add(new T.Sprite(m)); e.opened(); await e.draw(); assert.equal(m.blendSrcAlpha, T.ZeroFactor, 'what glows darkens nothing behind it'); } assert.equal((e as any).order.size, 1); assert.equal(gone, 2); });
  test('its first picture is due with its first steps: those that were taken to get ready cost the player nothing', async () => { for (const n of [1, 4]) { const e = engineOn(new Card()); e.reset(1); if (n > 1) e.divide(n); await e.first(); await e.warmUp(); let k = 0; while (!e.due) { e.step(); k++; } assert.equal(k, 1, `${n} players`); } });
});

describe('a picture', () => {
  test('hides the faces that a quick turn has just brought into it, and more of them than 64', async () => {
    const e = engineOn(new Card()), seen: number[] = [], look = (): boolean => e.view.camera.getWorldDirection(new T.Vector3()).z < 0; e.use('who', { frame: () => { seen.push(look() ? 1 : 0); } }); e.eye.quaternion.set(0, 1, 0, 0); await play(e, 5); assert.equal(seen.at(-1), 0); e.eye.quaternion.identity(); await play(e, 1); assert.equal(seen.at(-1), 1, 'who asks what the camera sees hears of the picture that is about to be taken');
    for (let i = 0; i < 90; i++) { const o = new T.Group(); o.userData.head = { hidden: true, size: 1, eyes: new T.Vector3(), joint: new T.Matrix4().makeTranslation((i % 15 - 7) * 0.6, (Math.floor(i / 15) - 2) * 0.7, -10) }; e.scene.add(o); } await play(e, 10); assert.equal((e.view.recorder as any).faces.n, 90);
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
    e.view.setModel({ ...MODELS.vhs, copy: { quant: 0, slope: 0, keep: 0 } }); await play(e, 3); assert.deepEqual(c.errors, []);
  });
  test('for materials is given to others once nobody shows them, and pictures for bounced light go there once', async () => {
    const c = new Card(), e = engineOn(c), g = new T.BoxGeometry(), stays = new T.MeshStandardMaterial({ color: 0xff0000 }), row = stays.userData; e.scene.add(new T.Mesh(g, stays)); for (let i = 0; i < 6000; i++) { const o = new T.Mesh(g, new T.MeshStandardMaterial()); e.scene.add(o); e.sync.update(e.scene); e.scene.remove(o); }
    assert.ok((e.table as any).rows.size < 2000); assert.equal((e.table as any).data[row.gid * 16], 1); const map = new T.DataTexture(new Uint8Array(16), 2, 2); map.needsUpdate = true; let n = 0; const blit = (e.table as any).blit, run = blit.run.bind(blit); blit.run = (...a: unknown[]) => { n++; run(...a); }; e.scene.add(new T.Mesh(g, new T.MeshStandardMaterial({ map }))); await play(e, 4); assert.equal(n, 1); map.needsUpdate = true; await play(e, 2); assert.equal(n, 2); assert.equal(c.count('layer'), 1);
  });
  test('light shaders come although one of them failed at first, and Windows without a card is a machine without a card', async () => {
    const e = engineOn(new Card()), d = e.device as any, make = d.createComputePipelineAsync; await e.gpu.ready(); await play(e, 3); d.createComputePipelineAsync = (o: any) => (o.label === 'bounce' ? Promise.reject(new Error('busy')) : make.call(d, o)); e.lighten(); await e.gpu.ready(); await play(e, 3); assert.equal(e.view.lighting.weak, true);
    const c = new Card(); (c.device as any).adapterInfo = { vendor: 'microsoft', architecture: '', description: '', isFallbackAdapter: true }; const w = engineOn(c); assert.deepEqual([w.software, w.gpu.software, w.low], [true, true, true]);
  });
  test('a mesh that is part glass, part wall is explained and not half left out', async () => { const e = engineOn(new Card()), all = Array.from({ length: 6 }, () => new T.MeshStandardMaterial()), o = new T.Mesh(new T.BoxGeometry(), all); o.name = 'kiosk'; all[4]!.transparent = true; e.scene.add(o); assert.throws(() => e.sync.update(e.scene), /"kiosk" has solid and see-through materials[^]*mesh of its own/); });
});
test('one who plays with others far away does not see the body he looks out of, and one who plays alone is asked nothing', async () => {
  for (const apart of [true, false]) { const e = engineOn(new Card()); e.reset(1); if (apart) e.divide(1); const body = new T.Mesh(new T.BoxGeometry()); e.scene.add(body); let asked = 0, there = true; e.use('me', { unseen: () => { asked++; return [body]; } }); const g = e.view.gbuffer, was = g.render.bind(g); g.render = (...a) => { there = body.visible; was(...a); }; await play(e, 3); assert.deepEqual([asked > 0, there, body.visible], [apart, !apart, true]); e.reset(2); let again = 0; e.use('me', { unseen: () => { again++; return []; } }); await play(e, 3); assert.equal(again, 0, 'the next run may be for one'); }
});
