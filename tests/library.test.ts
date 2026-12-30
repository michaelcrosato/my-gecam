// Every library item must be findable, complete, free to ship, and honestly labelled.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Assets } from '../engine/src/core/assets.ts';
import { calledOf, named } from '../engine/src/core/licences.ts';
import { LIBRARY, loadIndex, search, stillNeeds, withNeeds } from '../tools/lib/library.mjs';
import { owed } from '../tools/lib/moves.mjs';

const items: Record<string, any> = loadIndex(), all = Object.values(items);
// CMU's motion capture may be used in commercial products but not sold as data: fine inside games, and named in the credits.
const FREE = /^(LicenseRef-CMU-Mocap|GUST Font License|CC0(-1\.0)?|CC-BY-(3|4)\.0|MIT|Apache-2\.0|OFL-1\.1|BSD-[23]-Clause|public domain|own work)/i;

describe('library', () => {
  test('no two things share a name', () => { const seen = new Map<string, string>(); for (const f of fs.readdirSync(path.join(LIBRARY, 'index'))) for (const id of Object.keys(JSON.parse(fs.readFileSync(path.join(LIBRARY, 'index', f), 'utf8')))) { assert.ok(!seen.has(id), `"${id}" is in ${seen.get(id)} and in ${f}`); seen.set(id, f); } });
  test('ids are plain words', () => { for (const { id, hidden } of all) assert.match(id, hidden ? /^[\w:.-]+$/ : /^[a-z][a-z0-9_]*$/, id); });
  test('every item is complete', () => {
    for (const it of all) {
      for (const k of ['kind', 'files', 'licence', 'author', 'source']) assert.ok(it[k] !== undefined && it[k] !== '', `${it.id} has no ${k}`);
      if (!it.hidden) assert.ok(it.about?.length >= 12, `${it.id}: "about" is all an agent sees in ./gecam find; say what it is, its period and size`);
      if (!it.hidden) assert.ok(it.about.length <= 320, `${it.id}: "about" is ${it.about.length} letters long; agents pay for each. Keep it under 320.`);
    }
  });
  test('every file is there, and none is left over', () => {
    const used = new Set<string>();
    for (const it of all) for (const p of Object.values<string>(it.files)) { assert.ok(fs.existsSync(path.join(LIBRARY, p)), `${it.id}: library/${p} is missing`); used.add(p); }
    const loose: string[] = [], walk = (d: string) => { for (const e of fs.readdirSync(path.join(LIBRARY, d), { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^(make|index)$/.test(p) && e.name !== 'thumbs') walk(p); } else if (!used.has(p) && !/\.(md|txt|json)$/.test(p)) loose.push(p); } };
    walk('');
    assert.deepEqual(loose.slice(0, 5), [], `${loose.length} files in library/ belong to no item`);
  });
  test('everything may be shipped in a commercial game', () => { for (const it of all) assert.match(it.licence, FREE, `${it.id}: licence "${it.licence}"`); });
  test('needs point at items that exist', () => { for (const it of all) for (const n of it.needs ?? []) assert.ok(items[n], `${it.id} needs "${n}", which is not in the library`); });
  test('a page that plays a recording joined out of two names both of its makers', () => { const pack = items['motions_more_cmu'], fall = Object.keys(pack.data?.also ?? {}).find((c) => pack.data.also[c].includes('robomocap')); assert.ok(fall, 'no clip in the pack of CMU says that it is half RoboMoCap'); assert.deepEqual(owed(pack, new Set([fall])), ['motions_more_robomocap']); assert.deepEqual(owed(pack, new Set(['nothing of it'])), []); for (const it of all) for (const whose of Object.values((it as { data?: { also?: Record<string, string[]> } }).data?.also ?? {})) for (const w of whose) assert.ok(items[`motions_more_${w}`], `${it.id} owes something to ${w}, and there is no such pack`); });
  test('a finished page asks only for what is in it', () => { const here = new Set(['wardrobe_old', 'door_handle']); assert.deepEqual(stillNeeds(['wardrobe_old', 'opens:wardrobe_old', 'door_handle'], here, new Set(['door_handle'])), ['wardrobe_old']); assert.equal(stillNeeds(['wardrobe_old'], here, new Set()), null); assert.equal(stillNeeds(undefined, here, new Set()), null); });
  test('a finished page hands over no pictures of what is made in code: before anybody has asked for a thing nobody can make it', () => {
    const id = 'bottle_whiskey', a = new Assets({ items: { [id]: { ...items[id], first: '11', met: '1' } } as any, bytes: async () => new Uint8Array() }), thing = { item: items[id], get scene(): never { throw new Error('asked for its shape too early'); } }; (a as any).ready.set(id, thing);
    assert.deepEqual(Object.keys(items[id].files), []); assert.deepEqual(a.firstColours(), []); assert.deepEqual(a.seen(() => true, () => true), {});
  });
  test('who is only named in the credits of a finished page has no recordings there, and it starts all the same', async () => {
    (await import('../engine/src/people/load.ts')).registerLoaders(); const id = 'motions_more_harmony4d', a = new Assets({ items: { [id]: { ...items[id], id, files: {}, data: undefined, needs: undefined, bytes: 0 } } as any, bytes: async () => { throw new Error('there is no file'); } }); await a.loadAll([id]); assert.deepEqual(a.get(id, 'motions'), []); assert.ok(a.credits().join(' ').includes('Harmony4D'));
  });
  test('needs never run in circles forever', () => { for (const it of all) assert.ok(withNeeds(new Set([it.id]), items).size > 0); });
  test('search finds things by plain words', () => { for (const [words, id] of [['neon sign', 'sign_neon_jp'], ['motel', 'facade_motel'], ['drinks machine', 'flat_vending']]) assert.ok(search(items, words, {}).slice(0, 5).some((h: any) => h.id === id), `"${words}" should find ${id}`); });
  test('the whole library stays below 180 MB', () => { let n = 0; for (const it of all) for (const p of Object.values<string>(it.files)) n += fs.statSync(path.join(LIBRARY, p)).size; assert.ok(n < 180e6, `${(n / 1e6).toFixed(0)} MB`); });
});

test('the credits name what somebody has made in words a player can read, not in the names of files, and a finished game knows them too', () => {
  const items = loadIndex() as Record<string, any>, all = Object.entries(items).filter(([, i]) => i.licence && named(i)); assert.ok(all.length > 400); for (const [id, i] of all) { const c = calledOf({ ...i, id }); assert.ok(/^[A-Z0-9]/.test(c) && !/[_;:(]/.test(c) && c.length > 3 && c.length < 90, `${id}: ${c}`); assert.ok(c === 'People' || / /.test(c) || /^\S+ \(/.test(i.about), `${id} is called "${c}", a scrap of "${i.about}"`); }
  assert.equal(calledOf({ ...items['breath_panic'], id: 'breath_panic' }), 'Fast, scared breathing'); assert.equal(calledOf({ ...items['revolver'], id: 'revolver' }), 'Six-shot .357 revolver with wooden grip');
  const some = ['breath_run', 'twig_snap', 'font_film', 'font_broadcast', 'police_vest', 'man_hoodie'], packed = Object.fromEntries(some.map((id) => [id, { ...items[id], id, about: undefined, called: calledOf({ ...items[id], id }) }])), lines = new Assets({ items: packed as any, bytes: async () => new Uint8Array() }).credits();
  assert.ok(lines.includes('Panting after a run: ceberation (CC-BY-3.0)'), lines.join('\n')); assert.ok(lines.some((l) => /^People: /.test(l)) && lines.some((l) => /^Bookish serif of documentary film titles, Bold sans/.test(l))); assert.doesNotMatch(lines.join('\n'), /breath run|font film|man hoodie/);
});
