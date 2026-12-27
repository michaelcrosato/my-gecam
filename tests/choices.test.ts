// What a player may choose about one game: `choices` in game({...}), g.choices, the page "This game" of the settings.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Choices } from '../engine/src/core/choices.ts';
import { game } from '../engine/src/core/game.ts';
import { memory, Store } from '../engine/src/core/store.ts';
import { pagesOf } from './ui-lab.ts';

const ALL = { suspects: ['The people inside', { calm: 'Calm', real: 'As they come', hard: 'On edge' }, 'real'], noises: ['Noises in writing', { off: 'Off', on: 'On' }, 'off', { live: true, hint: 'For whoever plays without sound.' }] } as const;
const run = (more: object = {}): any => ({ demo: false, round: null, challenge: null, choices: {}, ...more });
const at = (area = memory(), r = run(), choices: any = ALL) => { const c = new Choices({ choices }, new Store('T', 'g1', area).part('choices')); c.begin(r); return { c, r, row: (id: string) => c.rows.find((x) => x.id === id)! }; };

describe('what a player chooses', () => {
  test('a wrong line in game() says what to write', () => {
    const make = (choices: unknown) => () => game({ title: 'T', controls: 'walk', build: () => 0, autopilot() {}, choices } as any), told = (choices: unknown, problem: RegExp, fix = /suspects: \['The people inside'/) => assert.throws(make(choices), (e: any) => e.name === 'GecamError' && problem.test(e.message) && fix.test(e.fix), String(problem));
    const two = { a: 'A', b: 'B' }; told([1], /no list of names/); told({ x: 5 }, /"x" has no list/); told({ x: ['X', two] }, /2 entries/); told({ 'x-y': ['X', two, 'a'] }, /no name the game could read/, /letters and digits/); told({ x: ['', two, 'a'] }, /1 to 26 letters/); told({ x: ['X', { a: 'A' }, 'a'] }, /1 answers: give 2 to 6/); told({ x: ['X', 'a or b', 'a'] }, /no answers/);
    told({ x: ['X', { a: 'A', b: 'an answer that is much too long' }, 'a'] }, /1 to 20 letters/); told({ x: ['X', { calm: 'Calm', hard: 'Hard' }, 'calmer'] }, /the usual answer is "calmer"/, /did you mean "calm"\? It has: calm, hard/); told({ x: ['X', two, 'a', { life: true }] }, /does not know "life"/); told({ x: ['X', two, 'a', { live: 'yes' }] }, /live is "yes"/); told({ x: ['X', two, 'a', { always: 1 }] }, /always is 1/); told({ x: ['X', two, 'a', { hint: '' }] }, /its hint is ""/);
    told(Object.fromEntries([...'abcdefgh'].map((k) => [k, ['X', two, 'a']])), /8 choices, and a page has room for 7/, /tune/); assert.ok(make(ALL)());
  });
  test('a run goes to its end by what was chosen before it, and what is live counts at once', () => {
    const { c, r, row } = at(); assert.deepEqual({ ...r.choices }, { suspects: 'real', noises: 'off' }); c.set('suspects', 'hard'); c.set('noises', 'on'); assert.deepEqual([r.choices.suspects, r.choices.noises], ['real', 'on']); assert.deepEqual([row('suspects').later, row('noises').later], [true, false]); assert.equal(c.mark, '');
    c.set('suspects', 'real'); assert.equal(row('suspects').later, false, 'taken back'); c.set('suspects', 'hard'); const next = run(); c.begin(next); assert.deepEqual([next.choices.suspects, row('suspects').later, c.mark], ['hard', false, 'suspects=hard'], 'the next run, with a record of its own');
    c.back(); assert.deepEqual([next.choices.suspects, next.choices.noises, row('suspects').later], ['hard', 'off', true]);
  });
  test('it is kept from one visit to the next, and an answer there is no more counts for nothing', () => {
    const area = memory(); at(area).c.set('suspects', 'calm'); assert.equal(at(area).r.choices.suspects, 'calm'); at(area).c.back(); assert.equal(at(area).r.choices.suspects, 'real');
    for (const [kept, want] of [['{"v":2,"values":{"suspects":"mad","gone":"yes","noises":"on"}}', ['real', 'on']], ['{"v":2,"values":{"suspects":7}}', ['real', 'off']], ['{"v":2,"values":[1]}', ['real', 'off']], ['no json', ['real', 'off']]] as const) { const a = memory(); a.setItem('gecam:g1:choices', kept); const { r } = at(a); assert.deepEqual([r.choices.suspects, r.choices.noises], want, kept); }
  });
  test('in rounds, challenges and scenes of the title everybody has the usual game', () => {
    const { c, row } = at(); c.set('suspects', 'hard'); c.set('noises', 'on'); for (const what of [{ round: {} }, { challenge: 'drop-it' }, { demo: true }]) { const r = run(what); c.begin(r); assert.deepEqual({ ...r.choices }, { suspects: 'real', noises: 'off' }, JSON.stringify(what)); assert.deepEqual([c.mark, row('suspects').later, row('suspects').value], ['', false, 'hard']); }
  });
  test('what decides nothing is his own in rounds and challenges as well, and only the title shows the usual', () => {
    const all = { ...ALL, noises: [...ALL.noises.slice(0, 3), { live: true, always: true }], marks: ['Marks', { small: 'Small', large: 'Large' }, 'small', { always: true }] }, { c, row } = at(memory(), run(), all); c.set('suspects', 'hard'); c.set('noises', 'on'); c.set('marks', 'large');
    for (const what of [{ round: {} }, { challenge: 'drop-it' }]) { const r = run(what); c.begin(r); assert.deepEqual({ ...r.choices }, { suspects: 'real', noises: 'on', marks: 'large' }, JSON.stringify(what)); c.set('noises', 'off'); c.set('marks', 'small'); const round = 'round' in what; assert.deepEqual([r.choices.noises, r.choices.marks, row('marks').later, row('suspects').later], ['off', round ? 'small' : 'large', !round, false], 'a round has no next run'); c.set('noises', 'on'); c.set('marks', 'large'); }
    c.begin(run({ round: {} })); assert.deepEqual(c.shown.map((x) => x.id), ['noises', 'marks'], 'a round shows only what counts there'); c.back(); assert.deepEqual(['noises', 'marks', 'suspects'].map((id) => row(id).value), ['off', 'small', 'hard'], 'and puts back only what it shows'); c.set('noises', 'on'); c.set('marks', 'large');
    const title = run({ demo: true }); c.begin(title); assert.deepEqual({ ...title.choices }, { suspects: 'real', noises: 'off', marks: 'small' });
  });
  test('g.choices tells wrong names, and nobody but the player sets it', () => {
    const { r } = at(); assert.throws(() => r.choices.suspect, (e: any) => /no choice called "suspect"/.test(e.message) && /"suspects"/.test(e.fix)); assert.throws(() => at(memory(), run(), {}).r.choices.x, (e: any) => /add it in game/.test(e.fix)); assert.throws(() => { r.choices.suspects = 'calm'; }, /cannot be set from the game/); assert.equal(JSON.stringify(r.choices), '{"suspects":"real","noises":"off"}'); assert.deepEqual([...Object.keys(r.choices)], ['suspects', 'noises']); assert.ok('noises' in r.choices);
  });
  test('the command line chooses as well, and says what there is', () => {
    const { c } = at(); c.from({ suspects: 'calm' }); const r = run(); c.begin(r); assert.equal(r.choices.suspects, 'calm'); for (const [v, problem, fix] of [[{ suspekts: 'calm' }, /no choice called "suspekts"/, /did you mean suspects/], [{ suspects: 'hart' }, /suspects is "hart"/, /did you mean "hard"\? It has: calm, real, hard/], [{ zzz: '1' }, /"zzz"/, /there are: suspects, noises/]] as const) assert.throws(() => at().c.from(v as any), (x: any) => problem.test(x.message) && fix.test(x.fix), JSON.stringify(v));
    assert.throws(() => at(memory(), run(), {}).c.from({ x: '1' }), (x: any) => /this game has none/.test(x.fix));
  });
});

describe('the page "This game"', { timeout: 600000 }, () => {
  const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no', choices: 'yes' }), S = (h: any, code: string): Promise<any> => h.eval(`(() => { const s = globalThis.__gecamSession; return ${code}; })()`);
  const said = (h: any, id: string): Promise<any> => h.eval((id: string) => { const r = document.querySelector(`.p-game [data-id=${id}]`)!; return [r.querySelector('.menu-label')!.firstChild!.textContent, r.querySelector('.menu-value')?.textContent ?? '', r.querySelector('.menu-label i')?.textContent ?? '']; }, id);
  test('keys: it is the first page, changes count from the next run, and one row puts them back', async () => {
    const h = await open(); await h.click('[data-id=settings]'); await h.see('.p-game'); assert.deepEqual(await h.eval(() => [...document.querySelectorAll('.tabs [data-page]')].map((e) => e.textContent)), ['This game', 'Picture', 'Sound', 'Controls']);
    assert.deepEqual(await said(h, 'wood'), ['What is out there', 'As it comes', '']); await h.key('ArrowRight'); await h.becomes(() => said(h, 'wood'), ['What is out there', 'Knows you are here', ''], 'on the title nobody plays yet'); await h.key('Escape'); await h.click('[data-id=play]'); await h.until('play'); assert.deepEqual(await S(h, '[s.run.choices.wood, s.run.choices.map, s.choices.mark]'), ['hard', 'off', 'wood=hard']);
    await h.key('Escape'); await h.until('pause'); await h.click('[data-id=settings]'); await h.see('.p-game'); await h.key('ArrowRight'); await h.becomes(() => said(h, 'wood'), ['What is out there', 'Keeps away', 'from the next run']); assert.equal(await S(h, 's.run.choices.wood'), 'hard'); await h.key('ArrowDown'); await h.soon('its hint', () => h.eval(() => /Rags in the trees/.test(document.querySelector('.p-game .menu-hint')!.textContent!))); await h.key('Enter'); await h.becomes(() => said(h, 'map'), ['The way is marked', 'On', '']); assert.equal(await S(h, 's.run.choices.map'), 'on', 'at once');
    await h.key('ArrowDown'); await h.key('Enter'); await h.key('Enter'); await h.becomes(() => S(h, 's.choices.rows.map((r) => r.value)'), ['real', 'off']); await h.becomes(() => said(h, 'wood'), ['What is out there', 'As it comes', 'from the next run']); await h.close();
  });
  test('a controller and fingers change them too, and the next visit finds them', async () => {
    const h = await open(); await h.eval(() => (globalThis as any).__gc.pad.connect(0)); await h.beat(3); await h.eval(() => (globalThis as any).__gecamSession.screens.settings()); await h.see('.p-game'); await h.pad(15); await h.becomes(() => S(h, 's.choices.rows[0].value'), 'hard'); await h.pad(5); await h.see('.p-picture'); await h.pad(4); await h.see('.p-game');
    await h.p.goto(await h.eval(() => location.href), { timeout: 120000 }); await h.until('title'); await h.see('[data-id=play]'); assert.equal(await S(h, 's.choices.rows[0].value'), 'hard', 'kept'); assert.equal(await S(h, 's.run.choices.wood'), 'real', 'but the title shows the usual game'); await h.close(); const t = await open('tall'); await t.tap('[data-id=settings]'); await t.see('.p-game'); await t.tap('.p-game [data-id=wood]'); await t.becomes(() => S(t, 's.choices.rows[0].value'), 'hard'); const out = await t.eval(() => [...document.querySelectorAll('.p-game .tabs button, .p-game .menu-item')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5; }).map((e) => e.textContent)); assert.deepEqual(out, [], 'on a phone held upright all of it is in the picture'); await t.close();
  });
  test('a game without choices has no such page', async () => { const h = await open('tv', { choices: '' }); await h.click('[data-id=settings]'); await h.see('.p-picture'); assert.equal(await h.eval(() => !!document.querySelector('.tabs [data-page=game]')), false); await h.close(); });
});
