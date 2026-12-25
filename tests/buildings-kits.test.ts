import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { asks, closure, drawn, items, KINDS, kitOf, KITS } from '../library/make/models/asks.mjs';
import { kitsFor } from '../tools/lib/library.mjs';

// A packed game holds a place's kit and nothing else, and another run may ask for other things of it. So everything a generator can ask for must be in its kit,
// and as little else as can be: people download it. No browser: asks.mjs runs the generators in Node, with other options, hours and seasons for every seed.
const AGAIN = 'run: node library/make/models/kits.mjs, then node library/make/models/build.mjs <raw> --index';
const kit = (id: string): Set<string> => closure(items[id].needs), of = (id: string, sort: string) => [...kit(id)].filter((i) => items[i].kind === sort), mb = (id: string) => [...kit(id)].reduce((s, i) => s + (items[i].bytes ?? 0), 0) / 1e6;
describe('the kits of places', () => {
  // Kits with options (place:street:suburb) get their turn with those options; whatever else a case draws, it is the kit named for exactly its options that must hold all.
  for (const kind of KINDS) test(`g.place.${kind} asks for nothing outside its kit`, () => {
    const holes = new Map<string, string>(), mine = KITS.filter((k: any) => k[1] === kind);
    for (const [id, , when] of mine) for (let n = 1000, most = n + (mine.length > 1 ? 9 : 20); n < most; n++) {
      const c = drawn(kind, n, when), name = kitOf(kind, c.options); assert.ok(items[id] && items[name], `there is no kit ${items[id] ? name : id}: ${AGAIN}`); let a: Set<string>;
      try { a = asks(kind, c.options, { ...c.at, often: n % 4 === 0 }); } catch (e) { if (/has no room for/.test((e as Error).message)) continue; throw e; }
      const have = kit(name); for (const i of a) if (!have.has(i)) holes.set(`${name} lacks "${i}"`, `${JSON.stringify(c.options).slice(0, 160)}, seed ${c.at.seed}`);
    }
    assert.deepEqual([...holes], [], `${[...holes.keys()].join(', ')}. A packed game would stop there. ${AGAIN}`);
  });
  test('people and vehicles are only in kits of places that put them there', () => {
    assert.deepEqual(KINDS.filter((k: string) => of(`place:${k}`, 'person').length), ['street', 'town']); assert.deepEqual(KINDS.filter((k: string) => of(`place:${k}`, 'vehicle').length), ['house', 'rowhouse', 'street', 'town', 'gardenCentre']);
    for (const k of ['place:house:no_garden', 'place:rowhouse:no_street', 'place:street:desert']) assert.deepEqual([...of(k, 'vehicle'), ...of(k, 'person')], [], k);
  });
  test('no kit has grown fat, and a narrow one saves what it is there for', () => {
    const most: Record<string, number> = { rooms: 11, house: 13, rowhouse: 13, cabin: 8, street: 26, town: 16, desertTown: 4, shop: 5, diner: 6, office: 5, warehouse: 5, gardenCentre: 8 };
    for (const k of KINDS) assert.ok(mb(`place:${k}`) < (most[k] ?? 5), `the kit of g.place.${k} is ${mb(`place:${k}`).toFixed(1)} MB, more than ${most[k] ?? 5}: what came in, and does the place need it?`);
    for (const [id, kind, when] of KITS) if (Object.keys(when).length) { const wide = id.endsWith(':fronts') ? id.slice(0, -7) : `place:${kind}`; assert.ok(mb(id) < mb(wide) - (id.endsWith(':fronts') ? 0.8 : 2), `${id} is ${mb(id).toFixed(1)} MB and ${wide} ${mb(wide).toFixed(1)}: not worth a kit of its own`); for (const i of kit(id)) assert.ok(kit(`place:${kind}`).has(i), `${id} has "${i}", place:${kind} has not`); }
  });
});

test('the packer finds out which kits the calls of a game may need, also those its test run did not come to', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-kits-')), is = (name: string, noted: string[], source: string, want: string[]) => { fs.writeFileSync(path.join(dir, 'game.ts'), source); assert.deepEqual([...kitsFor(dir, items, name, noted.map((k) => `place:${k}`))].map((k: any) => k.slice(6)).sort(), want.sort(), source); };
  try {
    is('street', ['street:suburb:fronts'], "g.place.street({ at: [0, 0], kind: 'suburb', facing: way(3, [1, 2]) });", ['street:suburb:fronts']);
    is('street', ['street:main:fronts'], 'const s = g.place.street();', ['street:main:fronts']); is('street', ['street:main'], "g.place.street({ open: ['diner'], life: 0.7 });", ['street:main']); is('street', ['street:suburb'], "g.place.street({ kind: 'suburb', enter: 2 } as any);", ['street:suburb']);
    // Another kind in another run, a call in a part nobody reached, options from elsewhere, a generator under another name.
    is('street', ['street:suburb:fronts'], "const kind = g.rng.pick(['suburb', 'tokyo']); g.place.street({ kind });", ['street:suburb:fronts', 'street:tokyo']);
    is('street', ['street:suburb:fronts'], "if (g.from) g.place.street({ kind: 'desert', enter: 1 }); else g.place.street({ kind: 'suburb' }); // not g.place.street({ kind: 'tokyo' })", ['street:suburb:fronts', 'street:desert']);
    is('street', ['street:suburb:fronts'], "const DAYS = { suburb: 3, desert: 5 }; for (const kind in DAYS) if (kind !== 'desert' || g.from) g.place.street({ kind });", ['street:suburb:fronts', 'street:desert:fronts']);
    is('street', ['street:suburb'], "g.place.street({ kind: 'suburb', enter: late ? 0 : 2 }); g.place.street({ ...more, kind: 'tokyo' });", ['street:suburb', 'street:main', 'street:tokyo']);
    is('street', ['street:suburb:fronts'], 'g.place.street({ kind: kindOf(g) });', ['street', 'street:suburb:fronts']); is('street', ['street:suburb:fronts'], "const { street } = g.place; street({ kind: 'suburb' });", ['street:suburb:fronts', 'street:main:fronts']);
    is('house', ['house:no_garden'], "const plan = { garden: false }; g.place.house(plan);", ['house', 'house:no_garden']); is('house', ['house:no_garden'], "g.place.house({ garden: false, state: 'tidy' });", ['house:no_garden']); is('house', ['house'], "g.place.house({ street: false });", ['house']);
    is('cabin', ['cabin:abandoned'], 'g.place.cabin({ at: [0, -14] });', ['cabin:abandoned']); is('cabin', ['cabin:abandoned'], "g.place.cabin({ state: late ? 'abandoned' : 'lived_in' });", ['cabin', 'cabin:abandoned']);
    is('diner', ['diner'], "g.place.diner({ name: 'JOE' });", ['diner']);
    // With a seed the test run knows what is there, except for a call without one that it did not come to.
    is('house', [], "g.place.house({ seed: 'maple', garden: false });", []); is('house', [], "g.place.house({ seed: 'maple' }); if (g.from) g.place.house({ garden: false });", ['house:no_garden']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
