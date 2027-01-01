// What a packed game must survive: things its test run never met.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { NEVER, STEP } from '../engine/src/core/assets.ts';
import { game, packed } from './pack-lab.ts';

describe('packed games', { timeout: 3000000 }, () => {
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
});
