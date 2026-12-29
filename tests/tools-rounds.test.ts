// ./gecam hub: which rounds it plays with a page, and with which numbers. The rounds themselves are played in tests/hub-page.test.ts and tests/shared-page.test.ts, with a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionsOf } from '../engine/src/core/game.ts';
import { waysFor, wayBy } from '../engine/src/core/together.ts';
import { readPage } from '../tools/hub/catalogue-check.mjs';
// @ts-ignore 52in1's own reader, as it is
import { parseMultiplayer } from '../tools/hub/round.js';
import { packHtml } from '../tools/lib/pack.mjs';
// @ts-ignore a plain module of the command line
import { tryChallenges } from '../tools/lib/trials.mjs';
import { rig } from './helpers/input.ts';
import { makeClock, ride } from './hub-lab.ts';
// @ts-ignore a plain module of the command line
import { playRound, runsFor } from '../tools/lib/rounds.mjs';

test('each round has as many players as the game takes', () => {
  for (const [together, want] of [['shared-world versus 4', ['4', '4 host-leave', '4 server', '4 seat 1']], ['shared-world versus 3-4', ['3', '4', '3 host-leave', '3 server', '3 seat 1']], ['shared-world co-op 1', ['1', '1 server']], ['shared-world co-op 1-4', ['1', '2', '3', '4', '3 host-leave', '2 server', '3 seat 1']], ['shared-world versus 2', ['2', '2 host-leave', '2 server', '2 seat 1']]] as const) {
    const runs = runsFor(parseMultiplayer(together).modes, []); assert.deepEqual(runs.map((r: any) => `${r.players}${r.scenario ? ` ${r.scenario}` : ''}${r.host ? ` seat ${r.host}` : ''}`), want, together); for (const r of runs) assert.equal(wayBy(waysFor({ together }), `${r.mode} ${r.how}`, r.players).count, r.players);
  }
  const race = (text: string): string[] => runsFor(parseMultiplayer(text).modes, [{ id: 'a', kind: 'short' }]).map((r: any) => `${r.players}${r.kind ? ` ${r.kind}` : ''}${r.scenario ? ` ${r.scenario}` : ''}`); assert.deepEqual(race('ghost 1-4'), ['1', '2', '3', '4', '3 host-leave']); assert.deepEqual(race('parallel 1-4'), ['1', '2', '2 host-leave']); assert.deepEqual(race('parallel 2-4'), ['2', '2 host-leave'], 'none of them twice');
  assert.deepEqual(race('moments 1-4'), ['1', '2', '2 host-leave', '1 short', '1 every']);
});
test('a round is played in the world that was asked for, in world 0 as well', async () => {
  for (const [seed, want] of [[0, '0'], [7, '7'], [undefined, null]] as const) { let at = ''; const page = { goto: async (u: string) => { at = u; }, eval: async () => true, close: async () => {}, errors: [], logs: [] }; await playRound({ newPage: async () => page }, 'http://localhost/', { mode: 'ghost', players: 2 }, { seed }); assert.equal(new URL(at).searchParams.get('seed'), want); }
});
test('the head of a page says all that is asked of it, however much comes behind', () => {
  const html = packHtml({ main: '42', title: 'T', tags: '<meta name="hub:multiplayer" content="ghost 1-4">\n<meta name="hub:short" content="a find Find it">\n', files: { 'x.avif': Buffer.alloc(5 << 20, 7) } }), head = readPage(html.slice(0, html.indexOf('</head>') + 7)); assert.deepEqual(head.metas.map((m: any) => [m.name, m.content]), readPage(html).metas.map((m: any) => [m.name, m.content])); assert.ok(head.metas.length > 2);
});
test('the clock the tests play rounds by never goes back, and the machine has its own again when a round has broken down', async () => {
  const c = makeClock(), at: number[] = []; c.setTimeout(() => { c.freeze(330); at.push(c.T); }, 5); c.setTimeout(() => at.push(c.T), 25); await c.advance(20); at.push(c.T); await c.advance(20); at.push(c.T); assert.deepEqual(at, [335, 335, 335, 355]);
  const now = performance, timer = setInterval; await assert.rejects(ride({ mode: 'ghost', n: 2, game() { throw new Error('a test that fails'); } }), /a test that fails/); assert.ok(performance === now && setInterval === timer);
});
test('a challenge is no good if somebody wins it who does nothing, in whichever world, or who holds one button, his own ones too', async () => {
  // The input a game really has: walking and driving, `crouch` taken off everything, a jump of its own that is a stick, and a name that is a lever on foot and a button in a car.
  const actions = { whistle: { type: 'button', pad: null, keys: 'F6' }, wheel: { type: 'axis', pad: null, keys: { minus: 'F7', plus: 'F8' } }, shelved: { type: 'button', pad: null, keys: null }, crouch: { type: 'button', pad: null, keys: null }, jump: { type: 'vector', pad: null, keys: { up: 'Numpad8', down: 'Numpad2', left: 'Numpad4', right: 'Numpad6' } }, gas: [{ type: 'axis', mode: 'foot', pad: null, keys: { minus: 'F9', plus: 'F10' } }, { type: 'button', mode: 'car', pad: null, keys: 'F9' }] } as any;
  const { input } = rig({ actions: actionsOf({ controls: ['walk', 'drive'], actions, build() {} } as any) as any }), session = { input, tries: 7 }, tried: string[] = [], tries: number[] = [];
  /** A stage on which the autopilot always wins, and besides him whoever `lucky` names: 'nothing in 2', 'jump in 1'. */
  const told = async (lucky: string[], challenge: object = {}): Promise<any[]> => tryChallenges({ page: { eval: async (f: () => unknown) => { (globalThis as any).gecam = { session }; return f(); } }, call: async (_: string, id: string, seed: number, way?: [string, unknown] | null) => { const who = way === undefined ? 'the autopilot' : way ? way[0] : 'nothing'; tried.push(`${who} in ${seed}`); tries.push(session.tries++); if (way) Array.isArray(way[1]) ? input.bot.vector(way[0], ...(way[1] as [number, number])) : input.bot.set(way[0], way[1] as number); const won = way === undefined || lucky.includes(`${who} in ${seed}`); return { won, score: won ? 1 : 0, target: 1, label: 'lamps', seconds: 4, of: 12 }; } } as any, { actions, challenges: { lamp: { kind: 'short', target: 1, ...challenge } } });
  const [fine] = await told([]); assert.equal(fine.ok, true); assert.match(fine.what, /reaches it after 4 to 4 s of 12, and nobody does who does nothing or only holds one of move, throttle, interact, notes, whistle, gas$/); assert.deepEqual(tried.filter((t) => t.startsWith('nothing')), ['nothing in 1', 'nothing in 2', 'nothing in 3', 'nothing in 4']); assert.ok(!tried.some((t) => /^(shelved|crouch|jump|look|wheel)/.test(t)), 'nobody can hold those'); assert.ok(tries.every((n) => n === 0), 'each of them tries it for the first time');
  for (const [lucky, says] of [['nothing in 3', /is won by whoever does nothing at all, in world 3$/], ['throttle in 1', /is won by whoever only stands on the gas$/], ['gas in 1', /is won by whoever only holds the button for "gas"$/], ['whistle in 1', /is won by whoever only holds the button for "whistle"$/]] as const) { const [r] = await told([lucky]); assert.equal(r.ok, false, lucky); assert.match(r.what, says); }
  tried.length = 0; const [one] = await told(['nothing in 9'], { seed: 9 }); assert.match(one.what, /whoever does nothing at all$/); assert.ok(tried.every((t) => t.endsWith(' 9')), 'a challenge with a world of its own is played nowhere else');
});
