// What a packed game must survive: things its test run never met, and mistakes in the game itself.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { promisify } from 'node:util';
import { launch } from '../tools/lib/chrome.mjs';
import { NEVER, STEP } from '../engine/src/core/assets.ts';
import { namesIn } from '../engine/src/sound/clip.ts';
import { unpack } from '../tools/lib/pack.mjs';
import { writeBlobs } from '../engine/src/people/blobs-file.ts';
import { takeSlot } from '../tools/lib/queue.mjs';
import { Stage } from '../tools/lib/stage.mjs';
import { doll } from './helpers/doll.ts';
import { index, read } from './people-lab.ts';

const ROOT = path.join(import.meta.dirname, '..'), game = (n: string) => path.resolve(import.meta.dirname, 'games', n), soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Packs a game as `./gecam build` does, opens the file and plays these runs in it: [seed, where it goes on]. Says how each ended, which of the things are not inside, which kits are, and what its head has for translators. */
async function packed(name: string, runs: [number, unknown][], things: string[] = []): Promise<{ runs: [number, string][]; missing: string[]; places: string[]; words: { lines: unknown[]; translated: boolean }; made: { reads: string[]; extras: string[] }; told: string[]; error?: string; /** Every thing and when the title's scene asks for it, in the order in which their files lie in the page; and which recordings somebody has listened to. */ notes: { id: string; kind: string; when?: number; play?: number; at: number }[]; ears: string[]; scenes: { name: string; seconds: number; watched?: number }[] }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-pack-')), file = path.join(dir, 'game.html');
  try {
    await promisify(execFile)('./gecam', ['build', game(name), '--out', file, ...(soft ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 });
    const html = fs.readFileSync(file, 'utf8'), list = /<script type="application\/json" id="game-lines">([\s\S]*?)<\/script>/.exec(html.slice(0, html.indexOf('<body')))?.[1] ?? '{"lines":{}}', words = { lines: Object.values(JSON.parse(list).lines), translated: /<script[^>]*\bid\s*=\s*["']?game-translations/i.test(html) };
    const free = await takeSlot(), b = await launch({ gpu, timeout: 240000 });
    try {
      const p = await b.newPage({ width: 640, height: 480 }); await p.goto(file, { timeout: 240000 }); await p.waitFor(() => (globalThis as any).__gecamSession?.phase === 'title', { timeout: 240000 });
      const seen: any = await p.evalWith({ timeout: 600000 }, async (runs: [number, unknown][], things: string[]) => {
        const s = (globalThis as any).__gecamSession, out: any = { runs: [] }; s.stop(); s.replays = false; await new Promise((r) => setTimeout(r, 200));
        for (const [seed, from] of runs) { await s.begin(false, seed, from); for (let n = 1; !s.run.over && s.run.time < 9; n++) { s.step(); if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 60 === 0) await new Promise((r) => setTimeout(r)); } out.runs.push([seed, s.run.over?.title ?? 'open']); }
        out.missing = things.filter((id) => !s.assets.has(id)); out.places = Object.keys(s.assets.source.items).filter((id) => id.startsWith('place:')); out.made = s.assets.source.made; out.told = document.querySelector<HTMLMetaElement>('meta[name="hub:dualsense"]')?.content.split(', '); return out;
      }, runs, things);
      const all = unpack(html), names = [...all.keys()] as string[], notes = Object.entries(JSON.parse(all.get('library.json')!.toString()) as Record<string, any>).map(([id, i]) => ({ id, kind: i.kind, when: i.when, play: i.play, at: Math.max(-1, ...(Object.values(i.files) as string[]).map((f) => names.indexOf('lib/' + f))) })).sort((a, b) => a.at - b.at), ears = all.has('ears.bin') ? [...namesIn(new Uint8Array(all.get('ears.bin')!))] : [];
      return { ...seen, words, error: p.errors[0]?.text, notes, ears, scenes: JSON.parse(all.get('scenes.json')!.toString()) };
    } finally { await b.close(); free(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

describe('packed games', { timeout: 2400000 }, () => {
  test('hold what a player may meet though the autopilot did not: another house, a second part, rain, weapons', async () => {
    const seen = await packed('unseen', [...[1, 2, 3, 4, 5, 6].map((n): [number, null] => [n, null]), [1, { part: 2 }], [1, { part: 3 }]], ['explosion_close', 'rain_heavy', 'shot_pistol_light', 'step_tile', 'step_water', 'door_open_wood']); // the last two are "From The diner" and "From The cellar"
    assert.deepEqual(seen.runs, [...[1, 2, 3, 4, 5, 6].map((n) => [n, 'ALL SEEN']), [1, 'ALL SEEN'], [1, 'ALL SEEN']]); assert.deepEqual(seen.missing, []); assert.equal(seen.error, undefined);
    for (const n of ['move', 'look']) assert.ok(seen.made.reads.includes(n), `the page does not know that the game reads ${n}: ${seen.made.reads}`); assert.ok(!seen.made.reads.some((n) => /^ui|^pause$/.test(n))); assert.ok(seen.made.extras.includes('light bar')); assert.deepEqual(seen.made.extras, seen.told, 'the settings name what 52in1 is told');
    // What the title shows lies in front, what its scene never asks for behind it, and sounds at the end: they come when they are heard, and everything that is known of them before that is written down.
    const { notes, ears } = seen, sound = notes.filter((n) => /^(sound|music)$/.test(n.kind)), things = notes.filter((n) => !/^(font|sound|music|lines)$/.test(n.kind)); for (const n of things) assert.ok(n.when !== undefined, `${n.id}: nobody has noted when it is needed`);
    const late = things.filter((n) => n.at >= 0 && n.when! >= NEVER), soon = things.filter((n) => n.at >= 0 && n.when! <= STEP); assert.ok(late.length > 5 && soon.length > 5, `${soon.length} for the title, ${late.length} never`); assert.ok(Math.max(...soon.map((n) => n.at)) < Math.min(...late.map((n) => n.at)), 'something the title needs lies behind what it does not'); assert.ok(Math.max(...late.map((n) => n.at)) < Math.min(...sound.filter((n) => n.at >= 0).map((n) => n.at)), 'sounds come last');
    assert.ok(sound.filter((n) => ears.includes(n.id)).length > 5); for (const n of sound) assert.equal(n.when === undefined, ears.includes(n.id), `${n.id}: whoever has to unpack it to know how loud it is must not hold up the title`); assert.ok(things.some((n) => n.play !== undefined), 'the world a player begins in is noted as well');
    const [first, ...others] = seen.scenes; assert.ok(first!.watched! > first!.seconds + 14 || first!.watched! < first!.seconds, `the page shows its first scene for longer than its ${first!.seconds} s, and the packer has watched ${first!.watched}`); assert.ok(others.every((t) => t.watched === undefined));
    for (const line of ['ALL SEEN', 'The cellar', 'Resume']) assert.ok(seen.words.lines.includes(line), `"${line}" is not in the list for translators`); assert.equal(seen.words.translated, false, 'English is the only language until the owner says otherwise');
  });
  test('hold every kind of street the source names, with the code for its trees, though the autopilot came to one without', async () => {
    const seen = await packed('chance', [1, 2, 3, 4].map((n) => [n, null]));
    assert.deepEqual(seen.runs, [[1, 'TOKYO'], [2, 'SUBURB'], [3, 'SUBURB'], [4, 'SUBURB']]); assert.equal(seen.error, undefined);
    assert.deepEqual(seen.places, ['place:trees'], 'kits are lists for the packer, no player needs them');
  });
  test('take along what somebody made of blobs needs, and leave the model he was made from behind', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-soft-')), own = path.join(dir, 'assets'); fs.mkdirSync(own);
    try {
      const { rest, hip } = await read('man_denim_jacket'), f = doll(rest, hip); fs.writeFileSync(path.join(own, 'doll.blobs'), await writeBlobs(f, f.blobs)); fs.writeFileSync(path.join(own, 'doll.glb'), 'no model: whoever opens this has asked for too much');
      fs.writeFileSync(path.join(own, 'index.json'), JSON.stringify({ doll: { kind: 'person', about: 'Somebody for tests', tags: [], files: { mesh: 'doll.glb', blobs: 'doll.blobs' }, needs: index.man_denim_jacket.needs, data: { age: 30, sex: 'm', height: 1.8, wear: 'civil' } } }));
      fs.writeFileSync(path.join(dir, 'game.ts'), "import { game } from 'gecam';\nexport default game({ title: 'SOFT', camera: 'vhs', date: '1994-10-21 14:20', controls: 'walk', build(g) { const p = g.people.add('doll', { at: [0, -3] }); g.cam.tripod([0, 1.4, 0], [0, 1, -3]); return { p }; }, update(g, s) { if (g.time > 1) g.end({ won: true, title: ((s.p as any).body.blobs ? 'BLOBS FROM ' : 'A MODEL FROM ') + Object.keys((g as any).assets.source.items.doll.files) }); }, autopilot() {} });\n");
      const seen = await packed(dir, [[1, null]], ['doll']); assert.deepEqual(seen.runs, [[1, 'BLOBS FROM blobs']]); assert.deepEqual(seen.missing, []); assert.equal(seen.error, undefined);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test('the last check of a finished game sees what its first minute does not show: what it asks the network for in play, a world without an end, and what keeps fingers from it', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-last-')), asked: string[] = [], server = createServer((q, r) => { asked.push(q.url!); r.setHeader('content-type', 'image/png'); r.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')); }); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`; fs.writeFileSync(path.join(dir, 'game.ts'), `import { game, THREE } from 'gecam';
export default game({ title: 'LAST', camera: 'vhs', date: '1994-06-18 16:20', controls: 'walk', seed: 1, words: { brief: 'A plain floor, for a test. Nobody speaks.', names: [] },
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(400, 0.2, 400), new THREE.MeshStandardMaterial({ color: '#6a6a60' })), { at: [0, -0.1, 0], surface: 'asphalt' }); g.player.walk({ at: [0, 0], facing: 0 });
    // On a phone it asks something first, and then a thing of its own lies over all of the picture but the pause button.
    if (!g.demo && g.input.device === 'touch') g.run(function* () { yield g.ui.ask('Which side?', { left: 'Left', right: 'Right' }); new Image().src = '${url}answered'; const lid = document.createElement('div'); lid.style.cssText = 'position:fixed;left:0;right:0;top:90px;bottom:0;z-index:2147483647'; lid.addEventListener('pointerdown', (e) => e.stopPropagation()); document.body.append(lid); });
    return { asked: false }; // once it was fetch('https://example.com/map')
  },
  update(g, s) { if (!g.demo && g.time > 1 && !s.asked) { s.asked = true; new Image().src = '${url}' + g.seed; } if (g.time > 20 && g.seed !== 2) g.end({ won: true, title: 'DONE' }); },
  autopilot(g, s, pad) { pad.vector('move', 0, 0.5); },
});`); fs.writeFileSync(path.join(dir, 'old.ts'), "export const old = (): Promise<Response> => fetch('https://example.com/old');\n"); // neither that comment nor this file is in the page
      const said = await promisify(execFile)('./gecam', ['test', dir, ...(soft ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 }).then(() => assert.fail('it says that all is well'), (e) => String(e.stdout) + (e.stdout ? '' : e.stderr)), failed = said.split('\n').filter((l) => l.startsWith('FAIL')).map((l) => l.slice(6).trim());
      // A quarter of an hour in a minute is too much for a slow machine: that is told, and is no fault of the game.
      const cut = /and 2 whole runs \(with seed 2 only the first \d+ s: this machine is too slow/.test(said); if (!cut) assert.match(said, /a run with seed 2 (?:had not ended after 15 minutes|was given up after \d+ s: for 300 s nobody had moved and nothing had happened)/); assert.ok(asked.some((u) => /^\/\d/.test(u)), 'nobody has asked for the picture'); assert.ok(asked.includes('/answered'), 'the question has been answered by touch');
      const want = [...(cut ? [] : [/^the finished file plays through: .* and 2 whole runs/]), /^starts, plays, pauses and goes on by touch/, /^uses no network/]; assert.equal(failed.length, want.length, said); for (const w of want) assert.ok(failed.some((f) => w.test(f)), `${w}: ${said}`); /* each is told as soon as it is known, in whichever order */ assert.match(said, /Fix: fingers do not reach the game/); assert.match(said, /it asked for http:\/\/127\.0\.0\.1/); assert.match(said, new RegExp(`^${want.length} problems \\(\\d+ s\\)\\. These alone once more`, 'm'));
      for (const well of ['starts with a key', 'pauses with Esc', 'prompts switch to the controller', 'no errors', 'its page has everything 52in1 reads']) assert.match(said, new RegExp(`^ok    ${well}`, 'm'));
    } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test("a mistake in the game leaves the menus alive: the next demo comes, the player can start and pause, and what cannot go on says so", async () => {
    const s: any = await Stage.open(game('trouble'), { gpu, page: true, width: 640, height: 480 }), p = s.page;
    try {
      const state = () => p.eval(() => { const x = (globalThis as any).__gecamSession; return { phase: x.phase, count: x.count, time: x.run.time, card: document.querySelector('#gc-load[role=alert] pre')?.textContent ?? '' }; });
      const until = async (what: string, ok: (x: any) => boolean, ms = 60000) => { for (const t = Date.now(); ; await wait(100)) { const x = await state().catch(() => null); if (x && ok(x)) return x; if (Date.now() - t > ms) assert.fail(`${what}: ${JSON.stringify(x)}`); } };
      await until('a second demo after the first one broke', (x) => x.count >= 2 && x.phase === 'title'); await until('three broken demos are enough', (x) => x.count === 3 && x.time > 1.4); await wait(2500); assert.equal((await state()).count, 3);
      await p.press('Enter', 80); await until('Enter starts a run', (x) => x.phase === 'play'); await until('the mistake a player meets', (x) => x.time > 1.4); await p.press('Escape', 80); await until('Esc pauses', (x) => x.phase === 'pause', 8000);
      await p.press('Enter', 80); const said = await until('the blue card', (x) => !!x.card); assert.match(said.card, /In update\(\) of TROUBLE/);
      await wait(1000); await p.press('Space', 80); await until('any button begins afresh', (x) => x.phase === 'title' && x.count === 1);
      assert.ok(p.errors.length >= 2, 'both mistakes were reported'); assert.ok(p.errors.length < 12, `${p.errors.length} reports are too many`);
    } finally { await s.close(); }
  });
  test('start with a wood that has a word as its seed and no house in it, and with a place that is only named in `assets`', async () => { // the part for houses is left out, and nobody may ask for it
    const seen = await packed('word-seed', [[1, null]]); assert.equal(seen.error, undefined); assert.deepEqual(seen.runs, [[1, 'THROUGH']]);
  });
  test('furnish a house with a seed exactly as it was furnished while the game was made', async () => {
    // Everything that stands in the rooms, by name and place: from the sources, where the whole library lies at hand, and from the finished file.
    const list = () => { const s = (globalThis as any).gecam?.session ?? (globalThis as any).__gecamSession, out: string[] = []; s.run.scene.traverse((o: any) => { if (o.isMesh && !/plant|far |tree|veg/.test(o.name)) { o.geometry.computeBoundingSphere(); const p = o.getWorldPosition(o.position.clone()); out.push(`${o.name} ${o.geometry.index?.count ?? 0} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)}`); } }); return out.sort(); };
    const s: any = await Stage.open(game('homely'), { gpu, width: 320, height: 240 }); let made: string[]; try { await s.call('begin', true, 1); await s.call('advance', 0.2, 0); made = await s.page.eval(list); } finally { await s.close(); }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-pack-')), file = path.join(dir, 'game.html');
    try {
      await promisify(execFile)('./gecam', ['build', game('homely'), '--out', file, ...(soft ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 }); const free = await takeSlot(), b = await launch({ gpu, timeout: 240000 });
      try {
        const p = await b.newPage({ width: 320, height: 240 }); await p.goto(file, { timeout: 240000 }); await p.waitFor(() => (globalThis as any).__gecamSession?.phase === 'title', { timeout: 240000 });
        await p.evalWith({ timeout: 240000 }, async () => { const s = (globalThis as any).__gecamSession; s.stop(); s.replays = false; await new Promise((r) => setTimeout(r, 200)); await s.begin(true, 1); for (let i = 0; i < 12; i++) s.step(); }); const packed: string[] = await p.eval(list);
        assert.ok(made.length > 150, `${made.length} things`); assert.deepEqual(packed.filter((x) => !made.includes(x)).slice(0, 5), []); assert.deepEqual(made.filter((x) => !packed.includes(x)).slice(0, 5), []);
      } finally { await b.close(); free(); }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
