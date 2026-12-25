// The names of rooms, spots, views and closets: the help tells the truth about them, and an unknown one says what there is.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

const ROOT = path.join(import.meta.dirname, '..'), gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined;
/** Without a graphics card, on a small machine, everything takes ten times as long: a sample there, the whole of it here. */
const soft = !!gpu, LIMIT = soft ? 2400000 : 1200000;

describe('names', { timeout: LIMIT }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(ROOT, 'tests/games/homes'), { gpu, width: 320, height: 240 }); }); after(async () => { await s?.close(); });
  /** Builds a place and asks it. */
  const ask = async <T>(kind: string, o: object, fn: (h: any, g: any, steps: (n: number) => void) => T): Promise<T> => { await s.call('begin', false, 1); await s.call('advance', 0.3, soft ? 0.02 : 0.3); await s.page.send('HeapProfiler.collectGarbage'); return s.page.eval(`((f) => { const x = gecam.session; return f(x.state.make(${JSON.stringify(kind)}, ${JSON.stringify(o)}), x.run, x.state.steps); })(${fn})`); };
  test('the help tells the truth about the rooms, spots and closets every house of a style has', async () => {
    const help = fs.readFileSync(path.join(ROOT, 'engine/src/place/buildings/HELP.md'), 'utf8'), lines = /has, whatever the seed[^\n]*\n```text\n([\s\S]*?)```/.exec(help)![1].trimEnd().split('\n'), bad: string[] = [], names = (t = '') => t.trim().split(/\s+/).filter(Boolean).flatMap((n) => { const m = /^(\w+?)(\d+)-(\d+)$/.exec(n); return m ? Array.from({ length: +m[3] - +m[2] + 1 }, (_, i) => `${m[1]}${+m[2] + i}`) : [n]; });
    assert.ok(lines.length >= 10, `${lines.length} lines`); const house = lines.find((l) => l.startsWith('house'))!;
    for (const [at, l] of lines.entries()) {
      const [, sub, name, rest] = /^(\s*)(\w+)\s+(.*)$/.exec(l)!, [rooms, spots, closets] = rest.split(';').map((q) => names(q)), all = sub ? /^\w+\s+(.*)$/.exec(house)![1].split(';').map((q) => names(q)) : [[], [], []], R = [...rooms, ...all[0]], S = [...R, ...(spots ?? []), ...all[1]], C = [...(closets ?? []), ...all[2]];
      for (const [i, state] of ['lived_in', 'abandoned', 'squalid'].entries()) {
        if (soft && i !== at % 3) continue;
        const h = await ask(sub ? 'house' : name, { seed: `truth ${i}`, state, ...(sub ? { kind: name, street: false } : name === 'rowhouse' || name === 'house' ? { street: false } : {}) }, (b) => ({ rooms: Object.keys(b.rooms), spots: Object.keys(b.spots), views: Object.keys(b.views), closets: b.closets.map((c: any) => c.room), front: b.closets.map((c: any) => b.roomAt(c.front) === c.room && c.front.distanceTo(c.door.position)) }));
        for (const r of R) if (!h.rooms.includes(r)) bad.push(`${name}: no room ${r}`); for (const q of S) if (!h.spots.includes(q) || !h.views.includes(q)) bad.push(`${name}: no spot ${q} (${state})`); for (const c of C) if (!h.closets.includes(c)) bad.push(`${name}: no closet in ${c}`); for (const f of h.front) if (!(f > 0.7 && f < 1.9)) bad.push(`${name}: the front of a closet is ${f} from its door`);
      }
    }
    assert.deepEqual([...new Set(bad)], []);
  });
  test('an unknown spot, room, closet or window says what there is; asking whether there is one, and walking through all of them, is no mistake', async () => {
    const r = await ask('rowhouse', { street: false, cars: 0, seed: 'names' }, (h) => {
      const says = (f: () => unknown) => { try { return `nothing: ${String(f())}`; } catch (e) { return (e as Error).message; } };
      return { spot: says(() => h.spots.window33.clone()), view: says(() => h.views.kitchn), room: says(() => h.rooms.attic.light(false)), closet: says(() => h.closets[5].door), window: says(() => h.windows[40].at), has: ['kitchen' in h.spots, 'attic' in h.rooms], none: String(h.rooms[h.roomAt({ x: 90, y: 0, z: 90, clone() { return this; }, isVector3: true })]), keys: Object.keys({ ...h.spots }).length === Object.keys(h.spots).length, json: JSON.stringify(h.views).length > 50, loop: [...h.closets].length, last: h.closets.at(-1).room, find: String(h.closets.find((c: any) => c.room === 'cellar')) };
    });
    assert.match(r.spot, /^place\.rowhouse: there is no spot called "window33"\n {2}Fix: did you mean "window3"[\s\S]*'window33' in spots[\s\S]*\.\/gecam look rowhouse/); assert.match(r.view, /did you mean "kitchen"/); assert.match(r.room, /no room called "attic"\n {2}Fix: use one of: living, /); assert.match(r.closet, /there is no closet 5\n {2}Fix: there are 0 in bedroom, 1 in child\./); assert.match(r.window, /there is no window 40/);
    assert.deepEqual([r.has, r.none, r.keys, r.json, r.loop, r.last, r.find], [[true, false], 'undefined', true, true, 2, 'child', 'undefined']);
  });
  test('`lawn` tints the meadow round shop, diner and garden centre, and nothing else of them', async () => {
    const lawns = (h: any) => { const got = new Map<string, string>(); h.object.traverse((o: any) => { for (const m of [o.material].flat()) if (m?.color && m.name) got.set(m.name, `${got.get(m.name) ?? ''}${m.color.getHexString()} `); }); return Object.fromEntries(got); };
    for (const kind of ['shop', 'diner', 'gardenCentre']) { const a = await ask(kind, { seed: 'lawn', trees: false }, lawns), b = await ask(kind, { seed: 'lawn', trees: false, lawn: '#c88a60' }, lawns), other = Object.keys(b).filter((k) => a[k] !== b[k]); assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), kind); assert.ok(other.length === 1 && /lawn/.test(other[0]) && /c88a60/.test(b[other[0]]), `${kind}: ${other.map((k) => `${k} ${a[k]}-> ${b[k]}`)}`); }
  });
  test('streets and towns say it as well', async () => {
    const says = (h: any) => { const f = (q: () => unknown) => { try { return `nothing: ${String(q())}`; } catch (e) { return (e as Error).message; } }; return [f(() => h.spots.crossing), f(() => h.houses.house7), Object.keys(h.spots).filter((k) => !(k in h.views)).join(), Object.keys(h.spots).sort().join(' '), Object.values(h.houses).map((q: any) => ['living', 'kitchen', 'door', 'entry', 'yard', 'gate', 'street', 'roof', 'roof_front'].filter((k) => !(k in q.spots)).join()).join()]; };
    const a = await ask('street', { kind: 'rowhouses', length: 60, enter: 1, life: 0, cars: 0 }, says), b = await ask('town', { life: 0, cars: 0 }, says);
    assert.match(a[0], /place\.street: there is no spot called "crossing"/); assert.match(a[1], /no house called "house7"\n {2}Fix: did you mean "house1"/); assert.match(b[0], /place\.town: there is no spot/); assert.deepEqual([a[2], b[2]], ['', '']);
    // What the help promises: the ends, the middle, one before every house and, in a town, one for every place it has and none for those it lacks.
    assert.equal(a[3], 'end house1 middle pavement start'); assert.equal(b[3], 'church diner edge end garden_centre gas_station middle pavement start woods');
    const c = await ask('town', { life: 0, cars: 0, places: ['diner'] }, says), d = await ask('desertTown', {}, says); assert.equal(c[3], 'diner edge end middle pavement start woods'); assert.equal(c[2], ''); assert.match(d[3], /^end house1 (house\d )*middle pavement start$/); assert.equal(d[4].replace(/,/g, ''), '');
  });
});
