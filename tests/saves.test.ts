// The player's progress as 52in1 wants it (https://52in1.com/lib/hub/saves.md, "Test it"): who only looks leaves it as it was, going on comes first, a new game asks, what cannot be read is not written over, and the
// head of the page names exactly what goes with him to his next device.
import assert from 'node:assert/strict';
import path from 'node:path';
import test, { before, describe } from 'node:test';
import { load, sessionOf } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import { Choices } from '../engine/src/core/choices.ts';
import { LastPlace } from '../engine/src/core/last-place.ts';
import { Saved } from '../engine/src/core/saved.ts';
import { keyOf, memory, PROGRESS, Store } from '../engine/src/core/store.ts';
import { offerOf } from '../engine/src/hub/offer.ts';
import { checkHub } from '../engine/src/hub/spec.ts';
import { headOf, savesOf } from '../tools/lib/head.mjs';
import { packHtml } from '../tools/lib/pack.mjs';
import { GameScreens } from '../engine/src/ui/screens.ts';
import { Vector3 } from 'three/webgpu';
import { pagesOf } from './ui-lab.ts';

const { checkPage } = await import(new URL('../tools/hub/catalogue-check.mjs', import.meta.url).href);

const CHOICES = { suspects: ['The people inside', { calm: 'Calm', real: 'As they come' }, 'real'] } as const;
/** A browser's storage that tells what was written to it. */
const area = (texts: Record<string, string> = {}, full = false) => { const kept = new Map(Object.entries(texts)), wrote: string[] = []; return { kept, wrote, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new DOMException('Full', 'QuotaExceededError'); wrote.push(k); kept.set(k, v); } }; };
/** Everything that is made as a page opens, from what lies in the storage. */
const opened = (a: ReturnType<typeof area>) => { const store = new Store('T', 'g1', a), saved = new Saved(store.part('saved'), store.part('choices')), place = new LastPlace(store.part('place')), choices = new Choices({ choices: CHOICES } as any, saved.choices); return { store, saved, place, choices }; };
const [SAVED, PLACE] = PROGRESS.map((k) => keyOf('g1', k)) as [string, string], value = (a: ReturnType<typeof area>, k: string): any => JSON.parse(a.kept.get(k)!);

describe('what is kept of a player', () => {
  test('look and leave: whatever is there, of whatever age, is the same to the letter after the page was open and hidden', () => {
    const texts: Record<string, string>[] = [
      { 'gecam-saved:T': '{"best score":90}' }, { [SAVED]: '{"v":2,"values":{"best score":90}}', 'gecam:g1:choices': '{"v":2,"values":{"suspects":"calm"}}', [PLACE]: '{"v":2,"name":"the stairs","data":{"n":1},"seed":4,"choices":""}' },
      { [SAVED]: '{"v":3,"values":{"best score":90},"choices":{"suspects":"calm"}}', [PLACE]: '{"v":3}' }, { [SAVED]: 'x', [PLACE]: 'x' }, { [SAVED]: '{"v":99,"values":{"best score":90}}', [PLACE]: '{"v":99,"name":"the attic"}' }, {},
    ];
    for (const t of texts) { const a = area(t), { place, saved } = opened(a); place.away(true); place.away(false); saved.locked = true; saved.begins(); saved.set('best score', 1); saved.stands(); assert.deepEqual([a.wrote, Object.fromEntries(a.kept)], [[], t], JSON.stringify(t)); }
  });
  test('saves of every form before this one are read, and all of it is one value from the next step on', () => {
    for (const t of [{ 'gecam-saved:T': '{"best score":90}', 'gecam:g1:choices': '{"v":2,"values":{"suspects":"calm"}}' }, { [SAVED]: '{"v":2,"values":{"best score":90}}', 'gecam:g1:choices': '{"v":2,"values":{"suspects":"calm"}}' }] as Record<string, string>[]) {
      const a = area(t), { saved, choices } = opened(a); assert.deepEqual([saved.get('best score', 0), choices.rows[0]!.value], [90, 'calm']); saved.set('tapes', 2); assert.deepEqual(value(a, SAVED), { v: 3, values: { 'best score': 90, tapes: 2 }, choices: { suspects: 'calm' } }); assert.deepEqual(a.wrote, [SAVED]);
      choices.set('suspects', 'real'); const next = opened(a); assert.deepEqual([next.saved.get('tapes', 0), next.choices.rows[0]!.value], [2, 'real'], 'what lay apart counts no more');
    }
  });
  test('a choice made with an older build counts as well for somebody who has kept nothing else yet, and is still there after the next step', () => {
    const a = area({ 'gecam:g1:choices': '{"v":2,"values":{"suspects":"calm"}}' }), { saved, choices } = opened(a); assert.equal(choices.rows[0]!.value, 'calm'); saved.set('best score', 5); assert.deepEqual(value(a, SAVED), { v: 3, values: { 'best score': 5 }, choices: { suspects: 'calm' } }); assert.equal(opened(a).choices.rows[0]!.value, 'calm');
  });
  test('a choice made while a world is being built is kept at once, and what that world wrote is not, if it never stands', () => {
    const a = area(), { saved, choices } = opened(a); saved.set('n', 1); saved.begins(); saved.set('n', 2); choices.set('suspects', 'calm'); assert.deepEqual(value(a, SAVED), { v: 3, values: { n: 1 }, choices: { suspects: 'calm' } }); saved.falls(); assert.equal(opened(a).saved.get('n', 0), 1);
  });
  test('two pages of the game are open: what one of them has kept stays, whatever the other one writes, also while it builds a world; of two best scores the higher one counts', () => {
    const more = { ...CHOICES, light: ['The lamp', { dim: 'Dim', bright: 'Bright' }, 'bright'] }, a = area({ [SAVED]: '{"v":3,"values":{},"choices":{"gone":"x","light":"dim"}}' }), page = () => { const { saved } = opened(a); return { saved, choices: new Choices({ choices: more } as any, saved.choices) }; }, [one, two] = [page(), page()], lies = () => { const { values, choices } = value(a, SAVED); return [values, choices]; };
    one.saved.set('door', true); two.saved.set('keys', 1); assert.deepEqual(lies()[0], { door: true, keys: 1 }); one.saved.record('best score', 100); two.saved.record('best score', 70); assert.equal(lies()[0]['best score'], 100); two.saved.record('best score', 120); one.saved.record('best score', 110); assert.equal(lies()[0]['best score'], 120);
    one.choices.set('light', 'bright'); two.choices.set('suspects', 'calm'); assert.deepEqual(lies()[1], { gone: 'x', suspects: 'calm' }, 'what was put back there is not chosen here, and a choice this build does not know belongs to another one'); one.choices.set('light', 'dim'); two.saved.set('keys', 2); assert.deepEqual(lies(), [{ door: true, keys: 2, 'best score': 120 }, { gone: 'x', suspects: 'calm', light: 'dim' }]);
    one.saved.begins(); one.saved.set('door', false); two.saved.set('keys', 3); one.choices.set('light', 'bright'); assert.deepEqual(lies(), [{ door: true, keys: 3, 'best score': 120 }, { gone: 'x', suspects: 'calm' }], 'what a build keeps is not written yet'); one.saved.stands(); assert.deepEqual(lies()[0], { door: false, keys: 3, 'best score': 120 }); two.saved.begins(); assert.equal(two.saved.get('door', true), false, 'the next world knows it');
    two.saved.set('door', 9); two.saved.falls(); two.saved.locked = false; one.saved.set('door', 4); two.saved.set('n', 1); assert.deepEqual([lies()[0].door, lies()[0].n], [4, 1], 'nothing is left of a build that broke'); one.saved.clear(); assert.deepEqual(lies()[0], {});
  });
  test('two pages are open: one that is only closed brings nothing back that was won on the other; alone, as two and as three they lose nothing by each other; and whoever goes on goes on from the last place there is', () => {
    const a = area(), [one, two] = [opened(a).place, opened(a).place], here = (gate: number): void => one.set('where you were', { gate }, 1, '', true, { here: true }); here(1); two.again(); assert.equal(two.try()?.name, 'where you were'); two.works(); two.forget(); here(1); assert.deepEqual(value(a, PLACE), { v: 3 }, 'it has been won since'); here(2); assert.equal(value(a, PLACE).data.gate, 2, 'but there it goes on');
    assert.equal(one.of('two').now, null); two.of('two').set('The pier', {}, 1); one.of('three').set('The dock', {}, 1); two.set('The mill', {}, 1); const { name, together } = value(a, PLACE); assert.deepEqual([name, together.two.name, together.three.name], ['The mill', 'The pier', 'The dock']); one.again(); assert.deepEqual([one.now?.name, one.of('two').now?.name, one.of('three').now?.name], ['The mill', 'The pier', 'The dock']);
  });
  test('two pages are open: whoever wins on one of them has won, also if the other one has come to a place meanwhile; and what two on a sofa write hides from nobody that somebody alone has won, or the other way round', () => {
    const a = area(), [one, two] = [opened(a).place, opened(a).place], at = (p: LastPlace): string | undefined => p.now?.name; one.set('The mill', {}, 1); one.forget(); two.set('The pier', {}, 1); one.again(); assert.equal(at(one), 'The pier'); one.forget(); assert.deepEqual(value(a, PLACE), { v: 3 });
    two.set('The mill', {}, 1); two.of('two').set('The dock', {}, 1); one.again(); assert.deepEqual([at(one), at(one.of('two'))], ['The mill', 'The dock']); two.forget(); one.of('two').set('The pier', {}, 1); one.again(); assert.equal(at(one), undefined, 'won alone'); two.again(); two.of('two').forget(); one.set('The mill', {}, 1); one.again(); assert.deepEqual([at(one), at(one.of('two'))], ['The mill', undefined], 'won by two');
    const p = one.try(); two.of('two').set('The dock', {}, 1); one.again(); assert.equal(at(one), p!.name, 'from there he is just being taken'); one.works(); const { name, tried, together } = value(a, PLACE); assert.deepEqual([name, tried, together.two.name], ['The mill', undefined, 'The dock']);
  });
  test('two pages are open over something nobody can read: once one of them has begun anew the other finds what is kept now, and takes nothing of it away by agreeing as well', () => {
    for (const bad of ['x', '{"v":99}']) {
      const a = area({ [SAVED]: bad, [PLACE]: bad }), [one, two] = [opened(a), opened(a)], lies = (): (string | undefined)[] => [SAVED, PLACE].map((k) => a.kept.get(k)); assert.deepEqual([two.saved.unreadable, two.place.unreadable], [true, true]); one.saved.agree(); one.place.agree(); one.saved.set('doors', 3); one.place.set('The pier', {}, 1); one.place.of('two').set('The dock', {}, 1); const was = lies();
      two.saved.agree(); two.place.agree(); assert.deepEqual(lies(), was, bad); two.place.again(); assert.deepEqual([two.saved.unreadable, two.saved.get('doors', 0), two.place.now?.name, two.place.of('two').now?.name], [false, 3, 'The pier', 'The dock']);
    }
  });
  test('two pages are open: one on which somebody is still being taken to the last place takes nothing from what the other has come to meanwhile, whether it is put away, closed or goes; and where he comes to next counts again', () => {
    for (const way of ['', 'two']) for (const won of [true, false]) for (const goes of [true, false]) {
      const a = area(), [one, two] = [opened(a).place, opened(a).place], of = (p: LastPlace): LastPlace => (way ? p.of(way) : p), lies = (): any => { const v = value(a, PLACE); return way ? v.together?.[way] : v; }, what = `${way || 'alone'}, ${won ? 'won' : 'further on'}, ${goes ? 'it goes' : 'closed'}`; of(one).set('The mill', {}, 1); of(one).try(); one.away(true); assert.deepEqual([lies().name, lies().tried], ['The mill', undefined]);
      two.again(); of(two).try(); of(two).works(); if (won) of(two).forget(); else of(two).set('The pier', {}, 1); const name = won ? undefined : 'The pier'; one.away(false); one.away(true); assert.deepEqual([lies()?.name, lies()?.tried], [name, undefined], what); if (goes) { one.away(false); of(one).works(); } assert.equal(lies()?.name, name, what);
      const next = opened(a).place; assert.equal(of(next).now?.name, name, what); of(one).fails(); one.again(); assert.equal(of(one).now?.name, name, what); of(one).set('The roof', {}, 1); assert.equal(lies().name, 'The roof', what);
    }
  });
  test('two pages are open: what a game reads is what is kept now, so whoever adds to a list adds to all of it; the best until now may be the other page\'s; and who forgets what the game keeps forgets no choice', () => {
    const a = area(), [one, two] = [opened(a), opened(a)], finds = (p: typeof one, who: string): void => p.saved.set('caught', { ...p.saved.get('caught', {}), [who]: true }); finds(one, 'amory'); finds(two, 'pell'); finds(one, 'dyce'); assert.deepEqual(value(a, SAVED).values, { caught: { amory: true, pell: true, dyce: true } });
    two.saved.begins(); finds(two, 'moss'); finds(one, 'lark'); finds(two, 'finch'); two.saved.stands(); assert.deepEqual(Object.keys(value(a, SAVED).values.caught).sort(), ['amory', 'dyce', 'finch', 'moss', 'pell'], 'of a value that both have written while one built its world the last word counts');
    assert.deepEqual([one.saved.record('best score', 30), two.saved.record('best score', 100), one.saved.record('best score', 70), two.saved.record('best score', 120)], [null, 30, 100, 100]); one.choices.set('suspects', 'calm'); two.saved.clear(); assert.deepEqual(value(a, SAVED), { v: 3, values: {}, choices: { suspects: 'calm' } });
  });
  test('two pages are open: a run begins, and the list of choices opens, with what was chosen last on either of them; the run that is on keeps its own, and what a tool has given stays', () => {
    const a = area(), [one, two] = [opened(a), opened(a)], begins = ({ saved, choices }: Pick<typeof one, 'saved' | 'choices'>): string => { saved.begins(); choices.begin({ demo: false, round: null, challenge: null, choices: {} }); saved.stands(); return choices.now['suspects']!; }, shown = ({ choices }: typeof one): unknown[] => { const [r] = choices.rows; return [choices.now['suspects'], r!.value, r!.later]; };
    assert.equal(begins(two), 'real'); one.choices.set('suspects', 'calm'); assert.deepEqual(shown(two), ['real', 'calm', true]); assert.equal(begins(two), 'calm'); two.choices.set('suspects', 'real'); assert.deepEqual(shown(one), ['real', 'real', false]); one.choices.set('suspects', 'calm'); two.choices.set('suspects', 'real'); assert.equal(begins(one), 'real'); assert.deepEqual(value(a, SAVED).choices, {});
    const tool = opened(area()); tool.choices.from({ suspects: 'calm' }); assert.deepEqual([begins(tool), tool.choices.rows[0]!.value, begins(tool)], ['calm', 'calm', 'calm']);
  });
  test('a place that is no place is refused by name, and what was kept there stays', () => { const a = area(), { saved } = opened(a); saved.set('at', new Vector3(1, 0, 5)); for (const bad of [NaN, Infinity]) assert.throws(() => saved.set('at', new Vector3(bad, 0, 5)), /g\.saved\.set: "at": "x" is (?:NaN|Infinity)[^]*Fix: /); assert.throws(() => saved.set('way', { all: [new Vector3(0, NaN, 0)] }), /"all\[0\]\.y" is NaN/); assert.deepEqual(value(a, SAVED).values, { at: { x: 1, y: 0, z: 5 } }); });
  test('nothing is written twice', () => { const a = area(), { saved } = opened(a); for (let i = 0; i < 5; i++) saved.set('n', 1); assert.deepEqual(a.wrote, [SAVED]); });
  test('broken, or from a newer build: nothing to go on with, nothing written over it, until he begins anew; then it is put aside', () => {
    for (const bad of ['x', '{"v":99,"values":{"n":7},"name":"the attic","data":{},"seed":1}', '[1]', 'null']) {
      const a = area({ [SAVED]: bad, [PLACE]: bad }), o = opened(a); assert.deepEqual([o.saved.unreadable, o.place.unreadable, o.place.now, o.saved.get('n', 0)], [true, true, null, 0], bad);
      o.saved.set('n', 1); o.choices.set('suspects', 'calm'); o.place.set('the stairs', { n: 1 }, 3); o.place.forget(); assert.deepEqual([a.wrote, a.kept.get(SAVED), a.kept.get(PLACE), o.saved.get('n', 0)], [[], bad, bad, 1], 'it plays on by what it knows itself');
      o.saved.agree(); o.place.agree(); o.saved.set('n', 2); o.place.set('the stairs', { n: 1 }, 3); const next = opened(a); assert.deepEqual([next.saved.get('n', 0), next.choices.rows[0]!.value, next.place.now?.name, next.saved.unreadable], [2, 'calm', 'the stairs', false], bad); assert.deepEqual([a.kept.get(`${SAVED}:broken`), a.kept.get(`${PLACE}:broken`)], [bad, bad]);
    }
    for (const keys of [[SAVED], [PLACE], [SAVED, PLACE]]) { // as 52in1's checklist has it: he agrees and plays, and the save is a good one again, whatever this game writes, and however soon he leaves
      const good = { [SAVED]: '{"v":3,"values":{"n":7},"choices":{"suspects":"calm"}}', [PLACE]: '{"v":3,"name":"The mill","data":{},"seed":1,"choices":""}' }, a = area({ ...good, ...Object.fromEntries(keys.map((k) => [k, 'x'])) }), { saved, place } = opened(a); saved.agree(); place.agree(); const next = opened(a);
      assert.deepEqual([next.saved.unreadable, next.place.unreadable], [false, false], String(keys)); for (const k of [SAVED, PLACE]) assert.deepEqual([a.kept.get(k) === good[k], a.kept.get(`${k}:broken`)], keys.includes(k) ? [false, 'x'] : [true, undefined], 'what was good stays as it is');
    }
    const a = area({ [SAVED]: '' }); assert.equal(opened(a).saved.unreadable, false, 'nothing at all is no save');
  });
  test('no room: it plays on, and the settings say that nothing is kept', () => { const a = area({}, true), { store, saved, place } = opened(a); saved.set('n', 1); place.set('the stairs', {}, 1); assert.deepEqual([saved.get('n', 0), place.now?.name, store.refused], [1, 'the stairs', true]); });
  test('on another device that has only what the head names he goes on from the same place, with the game as he has chosen it', () => {
    const a = area(), { store, saved, place, choices } = opened(a); saved.set('best score', 90); choices.set('suspects', 'calm'); place.set('the stairs', { reels: 2 }, 7, 'suspects=calm'); store.part('prefs').write({ volume: 0.2 }); store.part('input').write({ settings: { rumble: 0 } });
    const b = area(Object.fromEntries([...a.kept].filter(([k]) => [SAVED, PLACE].includes(k)))), there = opened(b); assert.deepEqual([there.saved.get('best score', 0), there.choices.rows[0]!.value, there.place.now], [90, 'calm', { name: 'the stairs', data: { reels: 2 }, seed: 7, choices: 'suspects=calm' }]); assert.deepEqual([there.store.part('prefs').read().value, there.store.part('input').read().value], [{}, {}]);
  });
});

describe('the whole visit', () => {
  before(load);
  const steps = (s: any, seconds: number): void => { for (let i = 0; i < seconds * 60 && s.phase !== 'over'; i++) s.step(); };
  test('the title and its scenes write nothing; a step forward is kept in the same turn; a run that is won is over', async () => {
    const { s } = sessionOf({ build(w: any) { w.player.walk({ at: [0, 0] }); return { from: w.from }; }, update(w: any, x: any) { if (!x.from && w.time > 4 && !x.done) { x.done = true; w.saved.set('doors', 1); w.checkpoint('the stairs', { n: 1 }); } if (x.from && w.time > 2) w.end({ won: true, score: 50 }); } }) as any; s.screens = null; const all = (): string[] => PROGRESS.map((k) => s.store.area.getItem(keyOf(s.store.id, k)));
    await s.begin(true, 3); steps(s, 6); assert.deepEqual(all(), [null, null], 'the scene behind the title has come by the same door'); await s.begin(false, 3); steps(s, 4.2); const [kept, place] = all().map((t) => JSON.parse(t)); assert.deepEqual([kept.values, place.name, place.data], [{ doors: 1 }, 'the stairs', { n: 1 }]);
    const p = s.goesOn(); await s.begin(false, p.seed, p.from, p.past); steps(s, 2.1); assert.deepEqual([s.phase, s.run.over?.won], ['play', true], 'its results are not up yet'); const [then, over] = all().map((t) => JSON.parse(t)); assert.deepEqual([then.values, 'name' in over], [{ doors: 1, 'best score': 50 }, false]);
  });
  test('whoever wins has won, also if another page has come to a place meanwhile and this run to none; and its results go by the best there is by then', async () => {
    const { s } = sessionOf({ build(w: any) { w.player.walk({ at: [0, 0] }); return {}; } }) as any; s.screens = null; const place = (): LastPlace => new LastPlace(s.store.part('place')); s.saved.set('best score', 30); await s.begin(false, 3); steps(s, 4); assert.equal(s.best, 30); place().set('The pier', {}, 1); new Saved(s.store.part('saved')).record('best score', 100); s.run.end({ won: true, score: 70 }); steps(s, 0.1); assert.deepEqual([place().now?.name, s.best, s.saved.get('best score', 0)], [undefined, 100, 100]);
  });
});

describe('a run that goes on where somebody has stopped', () => {
  before(load);
  const PLACED = keyOf('Lab', 'place'), at = (s: any): any => JSON.parse(s.store.area.getItem(PLACED) ?? 'null');
  /** Something of a story: a checkpoint after five seconds, and what the player has at every moment. */
  const story = (o: object = {}): any => { const { s } = sessionOf({ build(w: any) { w.player.walk({ at: w.from?.at ?? [0, 0] }); return { n: w.from?.n ?? 0, fall: false }; }, update(w: any, x: any) { x.n++; if (Math.abs(w.time - 5) < 0.009 && !w.from) w.checkpoint('The mill', { n: 5 }); }, resume: (w: any, x: any) => (x.fall ? null : { at: [w.player.position.x, w.player.position.z], n: x.n }), ...o }) as any; s.wantsClip = false; s.screens = { show() {}, frame() {}, loading() {} }; return s; };
  const steps = (s: any, seconds: number): void => { for (let i = 0; i < Math.round(seconds * 60); i++) s.step(); };
  test('a pause keeps the moment, with the last checkpoint behind it; the title goes on from there; and once the run is lost only the checkpoint is left', async () => {
    const s = story(); await s.begin(false, 3); steps(s, 2); s.pause(true); assert.equal(at(s), null, 'the first three seconds are the beginning'); s.pause(false); steps(s, 2); s.pause(true); assert.deepEqual([at(s).name, at(s).here, at(s).point], ['where you were', true, undefined]); s.pause(false); steps(s, 4); s.pause(true); const kept = at(s); assert.deepEqual([kept.point, kept.seed, kept.data.at], [{ name: 'The mill', data: { n: 5 }, seed: 3, choices: '' }, 3, [0, 0]]); assert.ok(kept.data.n > 470, `${kept.data.n} steps`);
    const next = story(); next.store.area.setItem(PLACED, JSON.stringify(kept)); const again = new LastPlace(next.store.part('place')); next.lastPlace = again; assert.equal(again.now!.name, 'where you were'); const p = next.goesOn(); await next.begin(false, p.seed, p.from, p.past); assert.deepEqual([next.run.from, next.checkpoint.name], [kept.data, 'The mill']); steps(next, 1.5); assert.equal(at(next).tried, undefined, 'it goes');
    next.pause(true); assert.deepEqual(at(next).point, kept.point, 'and is carried along'); next.pause(false); next.run.end({ won: false }); steps(next, 3); assert.deepEqual([next.phase, at(next).name, at(next).here, at(next).data], ['over', 'The mill', undefined, { n: 5 }]);
  });
  test('a run that is lost takes its own moment with it, and not the place another page has come to since', async () => {
    const s = story({ update() {} }); await s.begin(false, 3); steps(s, 4); s.pause(true); assert.equal(at(s).here, true); new LastPlace(s.store.part('place')).set('The pier', {}, 1); s.pause(false); s.run.end({ won: false }); steps(s, 0.1); assert.equal(at(s).name, 'The pier');
  });
  test('whoever goes on, and within the first second goes back to the title or begins at the start, has not been to a place that breaks: another page offers it, and once that one has won it is offered nowhere', async () => {
    for (const title of [true, false]) { const s = story(), place = (): LastPlace => new LastPlace(s.store.part('place')); s.lastPlace.set('The mill', { n: 5 }, 3); await s.begin(true); const p = s.goesOn(); await s.begin(false, p.seed, p.from, p.past); steps(s, 0.4); s.pause(true); assert.equal(at(s).tried, true, 'it has not gone for long enough'); await s.begin(title); const other = place(); assert.equal(other.now?.name, 'where you were', title ? 'the title' : 'the start'); other.forget(); await s.begin(true); assert.equal(s.placeOf(null).now?.name, undefined); }
  });
  test('lost without a checkpoint, or won: nothing is left', async () => { for (const won of [false, true]) { const s = story({ update() {} }); await s.begin(false, 3); steps(s, 4); s.pause(true); assert.equal(at(s).here, true); s.pause(false); s.run.end({ won }); steps(s, 0.1); assert.equal(at(s).name, undefined, `won: ${won}`); } });
  test('a run that has come to no checkpoint yet leaves the one of the run before on offer, in the world and with the choices it was reached with; and one in the first three seconds is the beginning', async () => {
    const mill = { name: 'The mill', data: { n: 5 }, seed: 1, choices: 'suspects=calm' }, s = story({ seed: 'each run', choices: CHOICES, update(w: any, x: any) { x.n++; if (x.n === 60) w.checkpoint('Act one', {}); if (x.n === 300 && !w.tries) w.checkpoint('The mill', { n: 5 }); } });
    s.choices.set('suspects', 'calm'); await s.begin(false); steps(s, 6); s.pause(true); s.choices.set('suspects', 'real'); await s.begin(false); steps(s, 21); assert.deepEqual([at(s).here, at(s).seed, at(s).point], [true, 2, mill]); s.pause(true); const p = s.goesOn(), { name, seed, choices } = s.checkpoint; assert.deepEqual([p.seed, name, seed, choices], [2, 'The mill', 1, 'suspects=calm'], 'the results offer it as it was');
    await s.begin(false, p.seed, p.from, p.past); steps(s, 2); s.run.end({ won: false }); steps(s, 0.1); assert.deepEqual(at(s), { v: 3, ...mill }); const one = story({ update(w: any, x: any) { if (++x.n === 60) w.checkpoint('Act one', {}); } }); await one.begin(false, 3); steps(one, 21); one.run.end({ won: false }); steps(one, 0.1); assert.equal(at(one).name, undefined);
  });
  test('beside something that nobody can read any more the place is offered all the same: they are asked first, and from the second press on everything is kept again, alone and as a group', async () => {
    for (const count of [1, 2]) {
      const KEPT = keyOf('Lab', 'saved'), bad = '{"v":3,"values":{"best sc', mill = { name: 'The mill', data: { n: 5 }, seed: 3, choices: '' }, s = story({ together: 'split-screen co-op 2' }), { area: a } = s.store; a.setItem(KEPT, bad); a.setItem(PLACED, JSON.stringify({ v: 3, ...(count > 1 ? { together: { 'split-screen co-op 2': mill } } : mill) })); s.saved = new Saved(s.store.part('saved')); s.lastPlace = new LastPlace(s.store.part('place')); if (count > 1) s.sit('split-screen co-op', { count });
      let rows: any[] = [], begun: unknown = null; const u: any = Object.assign(Object.create(GameScreens.prototype), { s, over: false, stack: [], main: null, input: { addUi: () => () => {} }, couch: { ways: [], leave() {} }, dressTitle() {}, open: (o: any) => { rows = o.items; }, go: (demo: boolean, from: unknown, seed: number, past: unknown) => { begun = s.begin(demo, seed, from, past); } }), press = (): void => { if (count > 1) rows[0].onSelect(); else u.first(); };
      if (count > 1) { u.seated({ where: 'split-screen', how: 'co-op', min: 2, max: 2 }); assert.deepEqual(rows.map((r) => r.label), ['From the mill', 'From the start', 'Back']); } press(); assert.deepEqual([begun, a.getItem(KEPT)], [null, bad], 'once is not enough'); press(); await begun; assert.deepEqual([s.run.from, s.run.seats.length], [{ n: 5 }, count]); s.run.end({ won: true, score: 900 }); steps(s, 0.1); assert.deepEqual([Object.values(JSON.parse(a.getItem(KEPT)).values), a.getItem(`${KEPT}:broken`)], [[900], bad]);
    }
  });
  test('a row of the game\'s own on the title that begins a run asks as Play does over something that nobody can read, and from the second press on everything is kept', async () => {
    const KEPT = keyOf('Lab', 'saved'), s = story({ screens: { rows: { title: { pier: { label: 'The pier', go: () => ({ from: { n: 5 } }) } } } } }), { area: a } = s.store; for (const k of [KEPT, PLACED]) a.setItem(k, 'x'); s.saved = new Saved(s.store.part('saved')); s.lastPlace = new LastPlace(s.store.part('place')); s.world = [{}, {}];
    let begun: unknown = null; const u: any = Object.assign(Object.create(GameScreens.prototype), { s, over: false, stack: [], main: null, input: { addUi: () => () => {} }, couch: { leave() {} }, dressTitle() {}, go: (demo: boolean, from: unknown) => { begun = s.begin(demo, undefined, from); } }), [row] = u.extra('title'); row.onSelect(); assert.deepEqual([begun, a.getItem(KEPT), a.getItem(PLACED)], [null, 'x', 'x'], 'once is not enough'); row.onSelect(); await begun; assert.deepEqual(s.run.from, { n: 5 });
    s.run.saved.set('tapes', 2); s.run.checkpoint('The mill', { n: 6 }); steps(s, 2); assert.deepEqual([JSON.parse(a.getItem(KEPT)).values, at(s).name, at(s).tried], [{ tapes: 2 }, 'The mill', undefined]);
  });
  test('at a moment that is none the last one stands; every twenty seconds it is written down by itself, and at once when the page is put away', async () => {
    const g = globalThis as any, was = [g.document, g.addEventListener], heard: Record<string, () => void> = {}; g.document = { hidden: false, addEventListener: (t: string, f: () => void) => { heard[t] = f; } }; g.addEventListener = (t: string, f: () => void) => { heard[t] = f; };
    try {
      const s = story(); await s.begin(false, 3); steps(s, 19); assert.equal(at(s).here, undefined); steps(s, 2); const one = at(s).data.n; assert.ok(one > 1190 && one < 1210, `${one}`); s.state.fall = true; steps(s, 20); assert.equal(at(s).data.n, one); s.state.fall = false; steps(s, 1); heard['visibilitychange']!(); assert.equal(at(s).data.n, one, 'it was only shown again'); g.document.hidden = true; heard['visibilitychange']!(); const two = at(s).data.n; assert.ok(two > one); steps(s, 0.5); heard['pagehide']!(); assert.ok(at(s).data.n > two);
    } finally { [g.document, g.addEventListener] = was; }
  });
  test('a place from which the game breaks down is not offered again, also when the page with the mistake on it is closed', async () => {
    const g = globalThis as any, was = g.reportError; g.reportError = () => {}; try {
      const s = story({ build(w: any) { w.player.walk({ at: [0, 0] }); return { n: w.from?.n ?? 0 }; }, update(w: any, x: any) { if (x.n === 4 && w.time > 0.05) throw new Error('this level is no more'); }, resume: (_w: any, x: any) => ({ n: x.n }) }); s.lastPlace.set('Level 4', { n: 4 }, 1); s.screens.broken = () => { s.halt(); s.lastPlace.fails(); }; const p = s.goesOn(); await s.begin(false, p.seed, p.from, p.past); s.looping = true; for (let t = 1000; t < 4000 && !s.halted; t += 17) s.turn(t, false); assert.equal(s.halted, true); s.remembers(); assert.deepEqual([at(s).name, at(s).tried], ['Level 4', true]);
    } finally { g.reportError = was; }
  });
  test('those who play together at one device have a place of their own, for each way and number of them, and nobody loses his because others have played', async () => {
    const TWO = 'split-screen co-op 2', s = story({ together: 'split-screen co-op 2-3, split-screen versus 2' }), sit = (n: number, how = 'co-op'): void => s.sit(`split-screen ${how}`, { count: n }); await s.begin(false, 3); steps(s, 6); const alone = at(s); assert.equal(alone.name, 'The mill');
    sit(2); assert.equal(s.goesOn(true), null, 'they have not been anywhere yet'); await s.begin(false, 8); steps(s, 6); assert.deepEqual([at(s).together[TWO].name, at(s).together[TWO].seed], ['The mill', 8]); s.pause(true); assert.equal(at(s).together[TWO].here, true); s.sit(null); await s.begin(true, 4); assert.deepEqual({ ...at(s), together: undefined }, { ...alone, together: undefined }, 'his is as it was');
    const next = story({ together: 'split-screen co-op 2-3' }); next.store.area.setItem(PLACED, JSON.stringify(at(s))); next.lastPlace = new LastPlace(next.store.part('place')); next.sit('split-screen co-op', { count: 3 }); assert.equal(next.goesOn(true), null, 'three are others than two'); next.sit('split-screen co-op', { count: 2 }); const p = next.goesOn(true); assert.deepEqual([p.seed, p.from.n > 300, next.checkpoint.name], [8, true, 'The mill']); await next.begin(false, p.seed, p.from, p.past); steps(next, 1.5); assert.equal(at(next).together[TWO].tried, undefined);
    next.run.end({ won: true }); steps(next, 0.1); assert.deepEqual([at(next).together, at(next).name], [undefined, 'The mill'], 'they have won, and his place is still there'); sit(2, 'versus'); await s.begin(false, 3); steps(s, 6); assert.deepEqual(Object.keys(at(s).together), [TWO], 'against each other nobody goes on');
  });
  test('not in the scenes of the title, in a challenge or in dev mode; and what cannot be kept is said, without taking the pause along', async () => {
    const title = story(); await title.begin(true, 3); steps(title, 21); assert.equal(at(title), null); const dev = story(); await dev.begin(false, 3); steps(dev, 4); dev.dev.set('safe', true); dev.pause(true); assert.equal(at(dev), null);
    const g = globalThis as any, was = g.reportError, said: string[] = []; g.reportError = (e: Error) => { said.push(e.message); }; try { for (const [bad, why] of [[() => ({ who: new Map() }), /resume: what it gives back: "who" is a Map[^]*Fix: /], [() => (undefined as any).x, /In resume\(\) of Lab/]] as const) { said.length = 0; const s = story({ resume: bad }); await s.begin(false, 3); steps(s, 4); for (let i = 0; i < 3; i++) { s.pause(true); assert.equal(s.phase, 'pause'); s.pause(false); } assert.equal(said.length, 1); assert.match(said[0]!, why); } } finally { g.reportError = was; }
  });
});

describe('the head of the page', () => {
  const page = (text: string, spec: object = {}): string => { const o = offerOf({ title: 'TAPE 4', camera: 'vhs', controls: 'walk', build() {}, update() {}, hub: { about: 'A tape.' }, ...spec } as any, { parts: ['player'], asked: ['move', 'look'], seconds: 90, goes: true }); return packHtml({ ...headOf({ ...o, clips: [], saves: savesOf(text, { controls: 'walk', ...spec }, 'g1') }, { model: 'Claude Opus 5.6', effort: 'max', harness: 'Claude Code' }), main: 'void 0;', files: { 'a.json': '{}' } } as any); };
  const tag = (html: string): string | null => /<meta name="hub:saves" content="([^"]*)">/.exec(html)?.[1] ?? null;
  test('names what the game speaks of, and nothing where it keeps nothing', () => {
    for (const [text, spec, want] of [['g.checkpoint("a")', {}, [PLACE]], ['g.end({ score: 4 })', {}, [SAVED]], ['g.end({ scores: g.players.map(() => 7) })', {}, [SAVED]], /* alone the first of them is his score, and the best is kept */ ['g.saved.set("a", 1); g.checkpoint("b")', {}, [SAVED, PLACE]], ['g.end({ won: true })', {}, []], ['g.end({ won: true })', { choices: CHOICES }, [SAVED]], ['g.checkpoint("a")', { controls: 'none' }, []], ['resume: (g, s) => ({})', {}, [PLACE]]] as const) assert.deepEqual(savesOf(text, { controls: 'walk', ...spec }, 'g1'), want, `${text} ${JSON.stringify(spec)}`);
    assert.equal(tag(page('g.saved.set("a", 1); g.checkpoint("b")')), `${SAVED}, ${PLACE}`); assert.equal(tag(page('g.end()')), null);
  });
  test('each kind of round has the card its author gives it, and the checker of 52in1 agrees; one for a round there is none of is left out, and said', () => {
    const spec = { together: 'split-screen co-op 2, split-screen versus 2-4', hub: { about: 'A tape.', goal: 'Find the three reels', cards: { versus: { goal: 'Find more reels than the others', minutes: 2 }, 'co-op': { howto: 'E or Square to pass the lamp' }, moments: { goal: 'x' } } } }, html = page('', spec), said = (t: string): string | null => new RegExp(`<meta name="hub:session-${t}" content="([^"]*)">`).exec(html)?.[1] ?? null;
    assert.deepEqual(['goal', 'goal-versus', 'minutes-versus', 'howto-co-op', 'goal-moments', 'howto-versus'].map(said), ['Find the three reels', 'Find more reels than the others', '2', 'E or Square to pass the lamp', null, null]); assert.deepEqual(checkPage(html).problems.filter((x: any) => /session-/.test(JSON.stringify(x))), []);
    const notes = (hub: object): string[] => offerOf({ title: 'T', controls: 'walk', together: 'split-screen versus 2', build() {}, hub: { about: 'A tape.', ...hub } } as any, { goes: true, seconds: 60 }).notes; assert.match(notes({ cards: { moments: { goal: 'x' } } }).join(), /a card for "moments", and there are no such rounds/); assert.match(notes({ goal: 'Get out' }).join(), /says the same as alone/); assert.deepEqual([notes({ goal: 'Get out', cards: { versus: { goal: 'Get out first' } } }), notes({})], [[], []]);
    for (const [bad, why] of [[{ cards: { verses: { goal: 'x' } } }, /did you mean "versus"/], [{ cards: { versus: { goal: 'x'.repeat(61) } } }, /goal has 61 letters/], [{ cards: { versus: { aim: 'x' } } }, /unknown option "aim"/], [{ page: 'title' }, /page/]] as const) assert.throws(() => checkHub({ hub: { about: 'A tape.', ...bad } } as any), why);
  });
  test('the page is called NAME — TAGLINE, or by its name alone where its author wants that, and 52in1 has the tagline all the same', () => {
    const hub = { about: 'A tape.', tagline: 'Hi8, found beside Route 9' }, [both, bare] = [page('', { hub }), page('g.checkpoint("a")', { hub: { ...hub, page: 'name' } })], title = (h: string): string => /<title>([^<]*)<\/title>/.exec(h)![1]!; assert.deepEqual([title(both), title(bare)], ['TAPE 4 — Hi8, found beside Route 9', 'TAPE 4']); assert.match(bare, /<meta name="hub:tagline" content="Hi8, found beside Route 9">/); assert.match(bare, /<meta name="hub:name" content="TAPE 4">/);
    assert.deepEqual(checkPage(bare).problems.map((x: any) => x.message ?? JSON.stringify(x)).filter((t: string) => /title|tagline|hub:name/.test(t)), []);
  });
  test('and the checker of 52in1 finds both names in the page', () => {
    const says = (html: string): string => { return checkPage(html).problems.map((x: any) => x.message ?? x.text ?? JSON.stringify(x)).filter((t: string) => /saves/.test(t)).join(); }, html = page('g.saved.set("a", 1); g.checkpoint("b")'); assert.equal(says(html), ''); assert.match(says(html.replace(/window\.gcSaves = .*\n/, '')), /never writes out/, 'it does look for them');
  });
});

describe('the title', { timeout: 900000 }, () => {
  const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' }), S = (h: any, code: string): Promise<any> => h.eval(`(() => { const s = globalThis.__gecamSession; return ${code}; })()`);
  /** The page once more, with this in its storage. */
  const with_ = async (h: any, place: string | null, saved: string | null = null): Promise<void> => { await h.eval(([p, v]: [string | null, string | null]) => { const s = (globalThis as any).__gecamSession, id = s.store.id; for (const [k, t] of [['place', p], ['saved', v]] as const) if (t === null) localStorage.removeItem(`gecam:${id}:${k}`); else localStorage.setItem(`gecam:${id}:${k}`, t); }, [place, saved]); await h.p.goto(await h.eval(() => location.href), { timeout: 120000 }); await h.until('title'); await h.see('[data-id=play]'); };
  const rows = (h: any): Promise<string[]> => h.eval(() => [...document.querySelectorAll<HTMLElement>('.title-menu .menu-item')].slice(0, 2).map((e) => (e.querySelector<HTMLElement>('.press') ?? e).innerText.replace(/\s+/g, ' ').trim())), kept = (h: any): Promise<string[]> => S(h, "['place', 'saved'].map((k) => localStorage.getItem(`gecam:${s.store.id}:${k}`))");
  const PLACED = '{"v":3,"name":"The old mill","data":{"n":5},"seed":3,"choices":""}';
  test('going on comes first, for any button there is; a new game asks, and Escape or another row takes the question back', async () => {
    const h = await open(); await with_(h, PLACED); assert.match((await rows(h))[0]!, /to go on from the old mill$/); assert.equal((await rows(h))[1], 'From the start'); assert.deepEqual(await kept(h), [PLACED, null], 'looking changes nothing');
    await h.key('KeyK'); await h.until('play'); assert.deepEqual(await S(h, 's.run.from'), { n: 5 }); await h.toTitle(); await h.key('Enter'); await h.until('play'); assert.deepEqual(await S(h, '[s.run.from, s.run.seed]'), [{ n: 5 }, 3]); await h.toTitle();
    await h.key('ArrowDown'); await h.key('Enter'); await h.becomes(async () => (await rows(h))[1], 'From the start? Press again'); assert.equal(await h.phase(), 'title'); await h.key('ArrowUp'); await h.becomes(async () => (await rows(h))[1], 'From the start'); await h.key('ArrowDown'); await h.key('Enter'); await h.becomes(async () => (await rows(h))[1], 'From the start? Press again'); await h.key('Enter'); await h.until('play'); assert.equal(await S(h, 's.run.from'), null); await h.close();
  });
  test('something that nobody can read: it says so, and begins over it at the second press', async () => {
    const h = await open(); await with_(h, 'x', 'x'); assert.match((await rows(h))[0]!, /to start$/); await h.key('Enter'); await h.soon('what it asks', async () => /cannot be read.*again to replace it$/.test((await rows(h))[0]!)); assert.equal(await h.phase(), 'title'); assert.deepEqual(await kept(h), ['x', 'x']);
    await h.key('ArrowDown'); await h.soon('taken back', async () => /to start$/.test((await rows(h))[0]!)); await h.key('ArrowUp'); await h.key('Enter'); await h.soon('asks again', async () => /again/.test((await rows(h))[0]!)); await h.key('Enter'); await h.until('play'); await S(h, "s.saved.set('n', 1)"); assert.equal(JSON.parse((await kept(h))[1]!).values.n, 1); await h.close();
  });
  test('with a finger, on an upright phone', async () => { const h = await open('tall'); await with_(h, PLACED); assert.deepEqual(await rows(h), ['Go on from the old mill', 'From the start']); await h.tap('[data-id=play]'); await h.until('play'); assert.deepEqual(await S(h, 's.run.from'), { n: 5 }); await h.close(); });
});
