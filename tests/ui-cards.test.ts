// On a phone a card that is being read has one place, from its first picture to its last. Measured in the page of a finished game while everything goes on that does so in games: others come and go, readings and buttons
// come up, somebody speaks, a sheet is folded, people walk in. The rules by themselves, with random events and no browser: ui-over.test.ts.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pagesOf, SHAPES } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' });
type Hands = Awaited<ReturnType<typeof open>>;
const CAMERAS: Record<string, Record<string, string>> = { tape: { camera: 'hi8' }, station: { camera: 'betacam' }, race: { camera: 'hi8', controls: 'drive', style: 'race' } };
/** One time that a card is up: since when, and every place it has had, with what lay on it when it went. */
interface Spell { text: string; since: number; places: { t: number; at: number[]; why: string }[] }

/** Plays on for so many seconds, does at each moment what is asked for, and looks at every second picture where the cards stand on the glass. `ui.offer` has to be called at every step: `each` is for that. */
const watch = async (things: [number, string][], seconds: number): Promise<Spell[]> => {
  const s = (globalThis as any).__gecamSession, g = s.run, { ui, cam } = g, { hud } = ui, from = g.time, input = s.screens.input, a = input.actionNames().find((n: string) => input.typeOf(n) === 'button' && input.controls(n, 'keys').length), up = new Map<string, Spell>(), all: Spell[] = [], todo = [...things]; let each = (): void => undefined;
  if (!document.querySelector('#still')) { const still = document.createElement('style'); still.id = 'still'; still.textContent = '*{animation:none!important;transition:none!important}'; document.head.append(still); }
  for (let n = 0; g.time - from < seconds; n++) {
    while (todo.length && todo[0]![0] <= g.time - from) { const next = new Function('g', 'ui', 'hud', 'cam', 'a', todo.shift()![1])(g, ui, hud, cam, a); if (typeof next === 'function') each = next; }
    each(); s.step(); if (n % 120 === 0) await new Promise((r) => setTimeout(r)); if (n % 2) continue; ui.frame();
    const { on } = ui, k = on.H / hud.box.h, seen = new Set<string>(), hard = ui.taken.filter((q: any) => !q.soft && q.what !== 'message'), last = new Map([...up].map(([text, x]) => [text, x.places.at(-1)!.at]));
    for (const e of document.querySelectorAll<HTMLElement>('.goal.on, .notice')) {
      if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue; const r = e.getBoundingClientRect(), text = e.textContent!, at = [r.left - hud.box.x, r.top - hud.box.y, r.right - hud.box.x, r.bottom - hud.box.y].map((v) => Math.round(v * k)); seen.add(text);
      const had = up.get(text); if (!had) { const spell = { text, since: g.time - from, places: [{ t: 0, at, why: '' }] }; up.set(text, spell); all.push(spell); continue; }
      const [x, y] = had.places.at(-1)!.at as [number, number]; if (Math.abs(x - at[0]!) < 2 && Math.abs(y - at[1]!) < 2) continue; // the page rounds
      // What cannot give way lies where it stood, or where another one stood that is in the same column.
      had.places.push({ t: g.time - from - had.since, at, why: [...last.values()].flatMap(([x0, y0, x1, y1]) => hard.filter((q: any) => q.x0 < x1! + 1 && q.x1 > x0! - 1 && q.y0 < y1! + 1 && q.y1 > y0! - 1).map((q: any) => q.what)).join(', ') });
    }
    for (const text of up.keys()) if (!seen.has(text)) up.delete(text);
  }
  return all;
};
const told = (spells: Spell[]): string => spells.map((x) => `"${x.text}" from ${x.since.toFixed(2)} s: ${x.places.map((p) => `${p.why ? `(${p.why}) ` : ''}${p.t.toFixed(2)} s ${p.at}`).join(' > ')}`).join('\n');
const start = async (shape: keyof typeof SHAPES, query: Record<string, string>): Promise<Hands> => { const h = await open(shape, query); await h.tap('[data-id=play]'); await h.until('play'); await h.ahead(8); await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.hud.hush(); ui.goal(null); ui.cues.clear(); for (const id of ['battery', 'found', 'gap']) ui.gauge(id, null); for (let i = 0; i < 3; i++) ui.frame(); }); return h; };

describe('a card on a phone', { timeout: 900000 }, () => {
  for (const shape of ['flat', 'tall', 'se', 'mini'] as const) test(`stands still from its first picture to its last: ${shape}, ${SHAPES[shape].width} x ${SHAPES[shape].height}`, async () => {
    for (const style of ['tape', 'station', 'race']) {
      const h = await start(shape, CAMERAS[style]!), spells = (await h.eval(watch, [
        [0, "ui.gauge('battery', () => 0.6);"], [0.1, "ui.goal('Find three signs and show them to the camera');"], [0.5, "ui.tell('Orange cones mark the signs. Wait for the others.', { seconds: 7 });"],
        [1, "ui.gauge('found', () => '2/5', { label: 'FOUND' });"], [1.5, "return () => ui.offer(a, 'Take the map');"], [2.2, "ui.subtitle('By the water. Go down to the water.', { seconds: 3 });"], [4, 'return () => undefined;'],
        [6, "ui.tell('Press {' + a + '} and shout.', { seconds: 7 });"], [11, "ui.goal('Take them down to the water');"], [14, "ui.tell('Nobody saw that.', { seconds: 4 });"],
      ], 24)) as Spell[], what = `${shape}, ${style}:\n${told(spells)}`;
      assert.ok(new Set(spells.map((x) => x.text)).size >= 5, `not all of it was shown: ${what}`); // On the narrowest phone the picture is full, and how far letters run depends on the fonts of the machine: there a card may give way once, to somebody who speaks.
      for (const x of spells) assert.ok(x.places.length === 1 || (shape === 'mini' && x.places.length === 2 && /speech/.test(x.places[1]!.why)), `"${x.text}" has moved, ${what}`); await h.close();
    }
  });

  test('while a sheet is folded it leaves the readings their place, which are back a moment later', async () => {
    for (const shape of ['flat', 'tall'] as const) {
      const h = await start(shape, CAMERAS.tape!), spells = (await h.eval(watch, [[0, "ui.gauge('battery', () => 0.6); ui.gauge('found', () => '2/5', { label: 'FOUND' });"], [0.5, "ui.note('It sees the lamp. Turn it off.', { by: 'Nell', pause: false });"], [2.5, "ui.reader.away(); ui.goal('Follow the reflectors to the river'); ui.tell('Press {' + a + '} to see the map again.', { seconds: 5 });"]], 14)) as Spell[];
      assert.equal(new Set(spells.map((x) => x.text)).size, 2, told(spells)); assert.ok(spells[0]!.since < 2.7, `nothing came while the sheet was folded: ${told(spells)}`); for (const x of spells) assert.equal(x.places.length, 1, `${shape}: ${told(spells)}`); await h.close();
    }
  });

  test('it keeps out of the places of the buttons a game has announced and not asked for yet, and those come up just there', async () => {
    for (const shape of ['se', 'flat', 'tall'] as const) {
      const h = await start(shape, { ...CAMERAS.tape!, controls: 'shooter', own: 'yes' }), look = (): Promise<{ later: number[][]; there: number[][]; pops: number }> => h.eval(() => { const { hud } = (globalThis as any).__gecamSession.run.ui, r = (q: any): number[] => [q.x0, q.y0, q.x1, q.y1].map(Math.round); return { later: hud.later.map(r), there: hud.fixed.filter((q: any) => q.what === 'thumb').map(r), pops: hud.over.screen.pops.length }; });
      const before = await look(); assert.ok(before.later.length > 0 && before.pops >= 2 + before.later.length, `${shape}: nothing is known of them: ${JSON.stringify(before)}`);
      const spells = (await h.eval(watch, [[0, "ui.tell('Orange cones mark the signs. Wait for the others.', { seconds: 9 });"], [2, "return () => { g.input.pressed('shout'); g.input.pressed('map'); };"]], 5)) as Spell[]; let after = await look(); const up = (r: number[]): boolean => after.there.some((q) => q.every((v, i) => Math.abs(v - r[i]!) <= 2));
      await h.soon(`${shape}: they do not all come up where they were announced, ${JSON.stringify(before.later)}`, async () => { after = await look(); return !after.later.length && before.later.every(up); }, async () => JSON.stringify(after)); // the page lays them out and measures them in rounds of its own, on a slow machine long after that
      assert.equal(spells.length, 1); assert.equal(spells[0]!.places.length, 1, `${shape}: ${told(spells)}`); await h.close();
    }
  });

  test('told while the camera looks at the ground, it is on nobody\'s face when that comes up', async () => {
    for (const shape of ['flat', 'tall'] as const) for (const [x, far] of [[0, 1.6], [-0.35, 2.2], [0.3, 3]] as const) {
      const h = await start(shape, CAMERAS.tape!); // somebody stands there, and his head is above the picture as long as one looks down
      await h.eval((x: number, far: number) => { const { ui, cam, player } = (globalThis as any).__gecamSession.run, V = cam.position.clone(), { x: px, z: pz } = player.position, him = { position: V.clone().set(px + x, 0, pz - far), eye: () => V.clone().set(px + x, 1.62, pz - far), alive: true, name: 'Dale' }; ui.peek = function (name: string) { return name === 'people' ? { all: [him] } : Object.getPrototypeOf(ui).peek.call(ui, name); }; player.pitch = -58; (globalThis as any).__him = him; }, x, far);
      const spells = (await h.eval(watch, [[0, ''], [1, "ui.tell('Press {' + a + '} and play the fool for the camera.', { seconds: 9 });"], [1.4, 'let p = -58; return () => { p = Math.min(0, p + 2); g.player.pitch = p; };']], 4)) as Spell[];
      const [head, H] = (await h.eval(() => { const { ui, cam } = (globalThis as any).__gecamSession.run, p = cam.onScreen((globalThis as any).__him.eye()), { W, H } = ui.on, m = p.size * H; return [[p.x * W - 0.12 * m, p.y * H - 0.16 * m, p.x * W + 0.12 * m, p.y * H + 0.14 * m].map(Math.round), H]; })) as [number[], number];
      assert.ok(head[3]! > 0 && head[1]! < H, `this shows nothing, he is not in the picture: ${head}`); assert.equal(spells.length, 1, told(spells)); assert.equal(spells[0]!.places.length, 1, `${shape}: ${told(spells)}`);
      const [x0, y0, x1, y1] = spells[0]!.places[0]!.at as [number, number, number, number]; assert.ok(x0 >= head[2]! || x1 <= head[0]! || y0 >= head[3]! || y1 <= head[1]!, `${shape}, ${far} m away: it lies on his face, ${head}: ${told(spells)}`); await h.close();
    }
  });

  test('whatever happens in a minute, it moves once at most, and only for something that cannot give way', async () => {
    let moves = 0, seed = 11; const next = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647, WORDS = 'orange cones mark the way down to the water and nobody saw that wait for the others before you show one'.split(' ');
    for (const shape of ['flat', 'tall', 'se'] as const) {
      const say = (n: number): string => Array.from({ length: n }, () => WORDS[Math.floor(next() * WORDS.length)]).join(' '), things: [number, string][] = []; let n = 0;
      for (let t = 0; t < 58; t += 0.3 + next() * 1.4) {
        const what = next(); things.push([t, what < 0.34 ? `ui.tell('${++n} ${say(3 + Math.floor(next() * 9))}', { seconds: ${(2 + next() * 6).toFixed(1)} });` : what < 0.46 ? `ui.goal('${++n} ${say(4 + Math.floor(next() * 5))}');` : what < 0.58 ? `ui.subtitle('${say(3 + Math.floor(next() * 9))}', { seconds: ${(1 + next() * 3).toFixed(1)} });` : what < 0.7 ? "return () => ui.offer(a, 'Take the map');" : what < 0.82 ? 'return () => undefined;'
          : what < 0.9 ? "ui.gauge('found', () => '2/5', { label: 'FOUND' });" : what < 0.96 ? "ui.gauge('found', null);" : "ui.gauge('battery', () => 0.6);"]);
      }
      const h = await start(shape, CAMERAS.tape!), spells = (await h.eval(watch, things, 60)) as Spell[]; assert.ok(spells.length > 15, told(spells));
      for (const x of spells) { assert.ok(x.places.length <= 2, `${shape}: more than once: ${told([x])}`); if (x.places[1]) { moves++; assert.ok(x.places[1].why, `${shape}: for nothing: ${told([x])}`); } } await h.close();
    }
    assert.ok(moves < 9, `once in a while is enough: ${moves} times in three minutes`);
  });
});
