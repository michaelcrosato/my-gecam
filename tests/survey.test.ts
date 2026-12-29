// While a page is built, up to four browsers look into the worlds of the game at once (tools/lib/survey.mjs). However many there are, and whoever is first: they come back with the same. With stages that play nothing.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { roomFor } from '../tools/lib/queue.mjs';
import { survey } from '../tools/lib/survey.mjs';

interface World { spec: object; ways?: number[]; points?: (string | { name: string; data: unknown })[]; seconds?: number }
/** A house with room for so many browsers besides the first one. Each of them takes its own time for everything; `fails` says at what one of them breaks down. */
function house(world: World, room: number, slow: (n: number) => number, fails?: string) {
  const open = new Set<number>(), told: string[] = [], seeds: string[] = []; let made = 0, most = 0;
  const stage = async (_: string, o: { wait?: boolean } = {}): Promise<any> => {
    if (o.wait === false && open.size > room) return null; const n = made++; let what = 'nothing', time = 0, closed = false, begun = 0; open.add(n); most = Math.max(most, open.size);
    const seen = (over: boolean) => ({ time, over, where: 'x', seed: 7, points: (world.points ?? []).map((p) => (typeof p === 'string' ? { name: p, data: { at: p } } : p)), parts: ['people', `part of ${what}`], asked: [`asked in ${what}`], reads: ['walk'], extras: [], used: ['man', `thing of ${what}`], open: ['sky'], ground: new Set([`ground of ${what}`]), filmed: 0.5, rides: what.startsWith('way'), goes: false, films: what === 'the end', driven: false });
    const call = async (name: string, ...a: any[]): Promise<any> => {
      assert.ok(!closed, `${name} after it was closed`); await new Promise((r) => setTimeout(r, slow(n))); if (`${name} ${what}` === fails) throw new Error(`it broke at "${fails}"`); told.push(`${n} ${name} ${what}`); if (name === 'begin') seeds.push(`${what.startsWith('way') ? what : a[3]?.from !== undefined && !a[2] ? `after ${JSON.stringify(a[3].from)}` : 'else'}: ${a[1] ?? `the session's own, ${begun}`}`); if (name === 'begin') begun++;
      switch (name) {
        case 'spec': return world.spec; case 'ways': return world.ways ?? [];
        case 'begin': time = 0; if (!what.startsWith('way')) what = a[3]?.challenge ? `challenge ${a[3].challenge}` : a[2] ? `clip ${JSON.stringify(a[3].args ?? a[3].from ?? 0)}` : a[3]?.from !== undefined ? `after ${a[3].from.at}` : 'the run'; return null;
        case 'sit': what = a[0] === null ? 'nothing' : `way ${a[0]}`; return null;
        case 'advance': time += a[0]; return seen(what === 'the run' && time >= (world.seconds ?? 60)); case 'start': return { title: 'T', took: 1, style: '' }; case 'first': return [['man', 0]]; case 'known': return { of: what };
        default: throw new Error(`nobody knows "${name}"`);
      }
    };
    return { call, page: { eval: async () => ({ lines: [{ id: `said in ${what}` }], cast: { [what]: 'somebody' } }) }, close: async () => { closed = true; open.delete(n); } };
  };
  return { stage, open, told, seeds, get most() { return most; }, get made() { return made; } };
}
const plain = (r: any): unknown => ({ ...r, parts: [...r.parts], ground: [...r.ground].sort() }), big: World = { spec: { seed: 3, clips: { one: { seconds: 10, args: 1 }, two: { seconds: 10, args: 2 }, three: { seconds: 10, args: 3 } }, challenges: { fast: {}, long: {} } }, ways: [2, 4], points: ['bridge', 'river', 'bridge'] };

describe('what a build learns by playing', { timeout: 60000 }, () => {
  test('takes no more browsers than there is memory for, also when all of them start in one moment', () => {
    const start = (free: number): number => { const ages: number[] = [60000]; while (roomFor(ages, free) && ages.length < 20) ages.push(5); return ages.length - 1; }; // each has just begun, and the memory it will need still looks free
    assert.deepEqual([2e9, 4e9, 8e9, 12e9].map(start), [0, 1, 3, 4]); for (const gb of [4, 8, 12, 26]) assert.ok(start(gb * 1e9) * 2.5 <= gb, `${start(gb * 1e9)} browsers for ${gb} GB`); assert.ok(roomFor([], 0), 'the first one always gets its place, or nothing would ever begin'); assert.ok(roomFor([60000, 60000, 60000], 3e9), 'those that run have what they need');
  });
  test('is the same with one browser as with several, however slow each of them is', async () => {
    const alone = house(big, 0, () => 0), want = plain(await survey('x', { stage: alone.stage as any, listen: true })); assert.equal(alone.open.size, 0, 'one was left open'); assert.ok(alone.most <= 2, 'the first one, and the one with the title');
    for (const [room, slow] of [[1, () => 0], [3, () => Math.random() * 4], [3, (n: number) => (n ? 0 : 5)], [3, (n: number) => (n ? 5 : 0)], [2, (n: number) => n]] as const) { const h = house(big, room, slow), got = plain(await survey('x', { stage: h.stage as any, listen: true })); assert.deepEqual(got, want); assert.equal(h.open.size, 0, 'one was left open'); assert.ok(h.most <= 5, `${h.most} at once`); }
  });
  test('holds everything there is to look into, each of it once', async () => {
    const h = house(big, 3, () => 1), r: any = await survey('x', { stage: h.stage as any, listen: true }), of = (k: string) => h.told.filter((x) => x.includes(` ${k}`)).map((x) => x.slice(x.indexOf(' ') + 1));
    assert.deepEqual([...r.parts].sort(), ['part of after bridge', 'part of after river', 'part of challenge fast', 'part of challenge long', 'part of clip 1', 'part of clip 2', 'part of clip 3', 'part of the run', 'part of way 2', 'part of way 4', 'people']);
    assert.equal(h.seeds.filter((x) => x.startsWith('after')).length, 2, 'two places called the same are one'); assert.equal(of('begin').length, 1 + 3 + 2 + 2 + 2 + 1, 'the run, three clips, two challenges, two ways, two places, and the title'); assert.deepEqual(r.scenes.map((s: any) => [s.name, s.seed]), [['one', 3], ['two', 3], ['three', 3]]);
    assert.deepEqual(r.asked.lines.map((l: any) => [l.id, !!l.together]), [['said in the run', false], ['said in way 2', true], ['said in way 4', true]]); assert.deepEqual(r.opened.known, { of: 'clip 1' }); assert.equal(r.facts.rides, false, 'how the game is played by one alone'); assert.equal(r.facts.seconds, 60);
  });
  test('looks into the worlds a player gets, however many browsers there are: those who play together into that of their first run, and whoever goes on from a place is no scene of the title', async () => {
    for (const [seed, want] of [[7, 7], ['each run', 1], [undefined, 1]] as const) for (const room of [0, 1, 3]) {
      const h = house({ ...big, spec: { ...big.spec, seed } }, room, () => 0); await survey('x', { stage: h.stage as any }); assert.deepEqual([...new Set(h.seeds.filter((x) => x.startsWith('way')))].sort(), [`way 2: ${want}`, `way 4: ${want}`], `room for ${room}`); // `begin` without a number: another one for each run its browser has played
      assert.deepEqual(h.seeds.filter((x) => x.startsWith('after')).sort(), ['after {"at":"bridge"}: 7', 'after {"at":"river"}: 7'], 'the world of the run that came by');
    }
    const h = house({ spec: { clips: { yard: { seconds: 5 } } }, points: [{ name: 'Hill 1', data: 23 }, { name: 'Hill 12', data: 3 }, { name: 'Hill 1', data: 23 }] }, 0, () => 0); await survey('x', { stage: h.stage as any }); assert.deepEqual(h.seeds.filter((x) => x.startsWith('after')), ['after 23: 7', 'after 3: 7'], 'two places are two, whatever stands behind their names');
  });
  test('of a game without scenes of its own begins with the beginning', async () => {
    for (const points of [[], ['bridge']]) for (const room of [0, 3]) { const h = house({ spec: {}, points }, room, () => 1), r: any = await survey('x', { stage: h.stage as any }); assert.deepEqual(r.scenes.map((s: any) => s.name), ['the beginning', ...points]); assert.equal(r.asked, null); assert.equal(h.open.size, 0); }
  });
  test('is nothing when one of them breaks down: the build says what it was, and leaves no browser behind', async () => {
    for (const [fails, room] of [['advance clip 2', 3], ['advance the run', 3], ['advance after bridge', 0], ['advance way 4', 2], ['start clip 1', 3], ['spec nothing', 3], ['begin nothing', 1]] as const) {
      const h = house(big, room, () => Math.random() * 2, fails); await assert.rejects(survey('x', { stage: h.stage as any }), (e: Error) => /it broke at/.test(e.message), `${fails}, room for ${room}`); assert.equal(h.open.size, 0, `${fails}: one was left open`);
    }
  });
  test('and it says so only when the browser with the title is gone as well, which looks at its scene by itself', async () => {
    // The first clip is there, so the title is being opened; meanwhile the second one breaks.
    const h = house({ spec: { clips: { one: { seconds: 5, args: 1 }, two: { seconds: 5, args: 2 } } } }, 0, (n) => (n ? 60 : 1), 'advance clip 2'), t0 = performance.now(); await assert.rejects(survey('x', { stage: h.stage as any }), /it broke at/); assert.equal(h.made, 2, 'the title was being opened'); assert.equal(h.open.size, 0, 'it still runs'); assert.ok(performance.now() - t0 < 20000);
  });
});
