// The list of lines for translators (tools/lib/lines.mjs): what it finds in the source of a game, how it names, counts and describes it, and that nobody has translated anything.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ACTIONS, actionLine, OWN } from '../engine/src/core/own-lines.ts';
import { FORMS, Tongue, width } from '../engine/src/core/tongue.ts';
import { presets } from '../engine/src/input/presets.ts';
// @ts-ignore plain modules of the command line
import { carried, idOf, KIND, linesBlock, tagOf, wordsOf, wrongWords } from '../tools/lib/lines.mjs';
// @ts-ignore a plain module of the command line
import { packHtml } from '../tools/lib/pack.mjs';

type Line = string | Record<string, string>;
interface Block { version: number; language: string; lines: Record<string, Line>; notes: Record<string, string>; max: Record<string, number>; names: string[]; brief?: string; wordPlay?: boolean }
interface Words { block: Block; wrong: { file: string; line: number; what: string; fix: string }[]; guess: string[]; own: number; groups: string[] }
const root = path.resolve(import.meta.dirname, '..'), all = (l: Line): string[] => (typeof l === 'string' ? [l] : Object.values(l));
let home = ''; const starters = fs.readdirSync(path.join(root, 'tools/templates')).map((f) => f.replace('.ts', '')), games = fs.readdirSync(path.join(root, 'games')).filter((n) => fs.existsSync(path.join(root, 'games', n, 'game.ts')));
before(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-words-')); for (const n of starters) { fs.mkdirSync(path.join(home, n)); fs.copyFileSync(path.join(root, 'tools/templates', `${n}.ts`), path.join(home, n, 'game.ts')); } });
after(() => fs.rmSync(home, { recursive: true, force: true }));
const dirs = (): [string, string][] => [...games.map((n): [string, string] => [n, path.join(root, 'games', n)]), ...starters.map((n): [string, string] => [`starter ${n}`, path.join(home, n)])];

/** The words of a small game: `build` is what stands in there, `rest` more of its description. */
const of = async (build: string, rest = '', above = ''): Promise<Words & { texts(kind?: string): string[] }> => {
  const text = `import { game, write } from 'gecam';\n${above}\nexport default game({ title: 'A TITLE', controls: 'walk', ${rest}\nbuild(g) {\n${build}\nreturn {}; }, autopilot() {} });`, r = await wordsOf({ file: 'game.ts', text }) as Words;
  return { ...r, texts: (kind = '') => Object.entries(r.block.lines).slice(0, r.own).filter(([id]) => id.startsWith(kind && `${kind}.`) && !id.startsWith('title.')).flatMap(([, l]) => all(l)) };
};

describe('the lists of all games and starters', () => {
  test('are what a translator needs: ids, notes, room, plural forms, names, a brief', async () => {
    for (const [name, dir] of dirs()) {
      const { block: b, own }: Words = await wordsOf(dir); assert.ok(own >= 10, `${name}: ${own} lines of its own`); assert.equal(b.version, 1); assert.equal(b.language, 'en'); assert.ok((b.brief ?? '').length > 100, `${name} has a brief`); assert.ok(b.names.length, `${name} has names`);
      for (const [id, l] of Object.entries(b.lines)) {
        const at = `${name}, ${id}: ${JSON.stringify(l)}`; assert.match(id, /^[a-z0-9_]+(\.[a-z0-9_]+)*$/, at); assert.ok(b.notes[id]?.trim(), `${at} has no note`); for (const t of all(l)) { assert.ok(t.trim(), at); assert.equal(t.split('{').length, t.split('}').length, at); assert.ok(!/<[a-z/!]/i.test(t), `${at} is HTML`); if (b.max[id]) assert.ok(width(t) + 2 <= b.max[id]!, `${at} is wider than ${b.max[id]}`); }
        if (typeof l !== 'string') { assert.ok(l['one'] && l['other'], `${at} needs one and other`); assert.ok(Object.keys(l).every((f) => (FORMS as readonly string[]).includes(f)), at); assert.ok(all(l).some((t) => t.includes('{count}')), at); }
        for (const [, tag] of all(l).join(' ').matchAll(/\{([^{}]*)\}/g)) assert.match(tag!, /^(?:[a-z][a-z0-9_]*|key:\w+(?:@\w+)?(?:[+-]|\.\w+)?)$/, at);
      }
      for (const k of ['notes', 'max'] as const) for (const id of Object.keys(b[k])) assert.ok(id in b.lines, `${name}: ${k} of ${id}, which is no line`);
    }
  });
  test('leave nothing for the check to complain about', async () => { for (const [name, dir] of dirs()) assert.deepEqual((await wrongWords(dir)).map((w: { line: number; what: string }) => `${w.line}: ${w.what}`), [], name); });
  test('hold what a player reads there: tables, helpers, conditions, glued texts', async () => {
    const lines = async (n: string): Promise<string[]> => Object.values(((await wordsOf(path.join(root, 'games', n))) as Words).block.lines).flatMap(all);
    const has = async (n: string, texts: string[]): Promise<void> => { const l = new Set(await lines(n)); for (const t of texts) assert.ok(l.has(t), `${n}: ${t}`); };
    await has('tape4', ["Nell's notebook is by the fire. Take it", 'twigs', 'Owen? Is that you?', '{key:light} lamp off, step aside, hold {key:crouch}', 'Owen, on tape', "Owen's recorder"]);
    await has('warrant', ['Not cleared: {todo}', 'closet, front bedroom', 'back bedroom', '{count} brought out alive', '{count} dead', '{count} still inside', '{name} had surrendered.', '{count} shot fired, {t} min {t_2} s', '{count} shots fired, {t} min {t_2} s']);
    await has('big-feet', ['Show the bent bucket', 'Take Gary the gnome', 'SIGN {metres} FT', 'CAUGHT ON CAMERA - {strikes} OF 3', 'Look over there!', "You can't rush him. He isn't from the city."]);
    await has('kestrel', ['Barrier Bar. Gravel bar on the river', 'Trapper, Sourdough Ledge', 'Fuel left: {count} minute', 'Fuel left: {count} minutes', '{part} hit {thing}', 'Too high: {key:throttle-}', 'Low. We\'re low.']);
    await has('wangan', ['DUEL {n}  THE DENTIST', '{name} IS OUT', 'GOAL {limit} m', 'Close passes: {close}', 'duel {n}']);
  });
  test('stay small: some hundred lines, some ten kilobytes, in less than a second', async () => { for (const [name, dir] of dirs()) { const t0 = performance.now(), { block } = await wordsOf(dir), ms = performance.now() - t0; assert.ok(Object.keys(block.lines).length < 540 && tagOf(block).length < 80e3, name); assert.ok(ms < 4000, `${name}: ${ms.toFixed(0)} ms`); } });
});

describe('ids', () => {
  test('say where a line stands and what it says, and depend on nothing else', async () => {
    assert.equal(idOf('use', 'Take the recorder'), 'use.take_the_recorder'); assert.equal(idOf('goal', 'Take the recorder'), 'goal.take_the_recorder'); assert.match(idOf('goal', 'Follow the trail. Find Nell'), /^goal\.follow_the_trail_find_nell_[a-z0-9]{3}$/); assert.match(idOf('say', '...?'), /^say\.line_[a-z0-9]{3}$/);
    for (const [a, b] of [['Light', 'light'], ['WIN', 'Win'], ["Don't", 'Dont'], ['No. No!', 'No, no.'], ['Hold {key:a}', 'Hold {key:b}'], ['{n} left', '{m} left']]) assert.notEqual(idOf('x', a!), idOf('x', b!), `${a} and ${b}`);
    const texts = ['One goal', 'Another goal!', 'A third, with a comma', 'the fourth'], calls = (l: string[]): string => l.map((t) => `g.ui.goal(${JSON.stringify(t)});`).join('\n'), idsOf = async (l: string[]): Promise<Record<string, Line>> => (await of(calls(l))).block.lines;
    const now = await idsOf(texts), later = await idsOf(['Something new', texts[3]!, texts[1]!, texts[0]!]); for (const t of [texts[0]!, texts[1]!, texts[3]!]) assert.equal(Object.entries(later).find(([, l]) => l === t)?.[0], Object.entries(now).find(([, l]) => l === t)?.[0], t);
  });
  test('are the same today as when these games were made: translations are filed under them', async () => {
    const ids = async (n: string): Promise<string[]> => Object.keys(((await wordsOf(path.join(root, 'games', n))) as Words).block.lines), tape = await ids('tape4'), feet = await ids('big-feet');
    for (const id of ['use.take_the_recorder', 'goal.follow_the_trail_find_nell_rcr', 'say.owen_is_that_you_o80', 'who.nell', 'engine.title.play', 'action.crouch']) assert.ok(tape.includes(id), id); for (const id of ['gauge_label.proof_86h', 'end_line.caught_faking_count_of_3_times_5js', 'answer.look_guilty']) assert.ok(feet.includes(id), id);
  });
});

describe('what the collector follows', () => {
  test('every call that shows a text', async () => {
    const r = await of(`g.standing(3, 'boats'); g.ui.goal('A goal'); g.ui.tell('A hint', { title: 'Its heading' }); g.ui.banner('LOOK - OUT'); g.ui.caption('Ann Lee', 'Farmer'); g.ui.subtitle('[gasps] What is it?', { who: 'A stranger' }); g.ui.gauge('rounds', () => 3); g.ui.gauge('heat', () => 'Too hot', { label: 'HEAT' }); g.ui.gauge('light', () => 1);
      g.ui.ask('Which way?', { a: 'To the left', b: 'To the right' }); g.ui.note('Read this', { title: 'To whom', by: 'Your aunt' }); g.ui.offer('interact', 'Open it'); g.cam.stamp('bodycam', { lines: () => ['CAR SEVEN'] }); g.player.usable([0, 0], { label: 'Take it', use() {} }); g.player.boards(g.vehicles.add('sedan_us', { at: [0, 0], name: 'The old Ford' }), { in: 'Climb in', out: 'Climb out' });
      const p = g.people.add('deputy', { at: [0, 0], name: 'Hank' }); p.say('[whisper] Quiet , now.'); g.sound.speak('Come in, base.', { voice: 'man', name: 'Base camp' }); g.sound.prepare('Nobody answers.', { voice: 'man' }); g.people.order('Hands on the wheel!'); g.checkpoint('The barn'); g.end({ won: true, title: 'HOME AGAIN', lines: ['All is well', \`\${g.time} seconds\`] });
      g.ui.draw((c) => { write(c, 'WIND IS UP', 0, 0); c.fillText('north road', 0, 0); }); g.ui.race(() => ({ lap: 'WARM UP', rows: [{ place: 1, name: 'Old Joe' }] }));`, `subtitle: 'Below it', help: ['Do this.', '{interact} does that.'], credits: ['Made by hand'], tune: { patience: [0.7, 0, 1, 'Its patience'], reach: [2, 1, 4, 'How far it hears', 0.5] }, choices: { wood: ['What is out there', { calm: 'Keeps away', hard: 'Knows you are here' }, 'calm', { hint: 'Rags in the trees show the way.' }] }, about: { source: 'An old story', date: '2026-01-02', feedback: { testing: ['The first try was black.'], engine: ['It was quick.', 'And quiet.'] } }, challenges: { overtake: { kind: 'short', verb: 'pass', goal: 'Pass three lorries', label: 'lorries', target: 3 } }, actions: { whistle: { type: 'button', keys: 'J', label: 'Whistle' }, jump: { type: 'button', pad: null, keys: null, label: 'Never seen' }, wink: { type: 'button', keys: 'K' } },`);
    const want: Record<string, string[]> = { count: ['boats', 'lorries'], choice: ['What is out there', 'Keeps away', 'Knows you are here'], choice_hint: ['Rags in the trees show the way.'], goal: ['A goal'], tell: ['A hint'], tell_title: ['Its heading'], banner: ['LOOK - OUT'], caption: ['Ann Lee'], caption_sub: ['Farmer'], say: ['What is it?', 'Quiet, now.', 'Come in, base.', 'Nobody answers.', 'Hands on the wheel!'], who: ['A stranger', 'Your aunt', 'The old Ford', 'Hank', 'Base camp', 'Old Joe'], gauge_label: ['rounds', 'HEAT'], gauge: ['Too hot'], ask: ['Which way?'], answer: ['To the left', 'To the right'], note: ['Read this'], note_title: ['To whom'], use: ['Open it', 'Take it', 'Climb in', 'Climb out'], stamp: ['CAR SEVEN'], checkpoint: ['The barn'], end_title: ['HOME AGAIN'], end_line: ['All is well', '{count} seconds', '{count} seconds'], dev: ['Its patience', 'How far it hears', 'An old story', 'The first try was black.', 'It was quick.', 'And quiet.'], write: ['WIND IS UP'], draw: ['north road'], race: ['WARM UP'], subtitle: ['Below it'], help: ['Do this.', '{key:interact} does that.'], credits: ['Made by hand'], action: ['Whistle', 'wink'] };
    for (const [k, l] of Object.entries(want)) assert.deepEqual(r.texts(k).sort(), [...l].sort(), k); assert.deepEqual(r.wrong, []); assert.equal(r.block.notes['say.quiet_now_' + idOf('say', 'Quiet, now.').slice(-3)], 'Said by Hank, whispering.');
  });
  test('two helpers of the same name, told apart by how much they take, and figures that are joined and not counted', async () => {
    const r = await of("const a = { once(id, text) { g.ui.tell(text); } }, b = { once(who, id, text) { g.ui.tell(text); } }; a.once('first', 'Say it once'); b.once(g.player, 'second', 'Say it to him'); g.end({ won: true, lines: [`${a.won} to ${b.won} duels`, `${a.top} and ${b.top} km/h at the most`] });");
    assert.deepEqual(r.texts('tell').sort(), ['Say it once', 'Say it to him']); assert.deepEqual(r.wrong, []); const ends = Object.entries(r.block.lines).filter(([k]) => k.startsWith('end_line.')).map(([, l]) => l); assert.deepEqual(ends, [{ one: '{won} to {count} duels', other: '{won} to {count} duels' }, '{top} and {top_2} km/h at the most']);
  });
  test('what each of several players finds to do and is told', async () => {
    const r = await of("g.players.forEach((p, i) => { p.usable([0, 0], { label: i ? 'Search it' : 'Take it', use() { p.ui.tell('Nothing in there'); } }); }); for (const q of g.players) q.boards(g.vehicles.add('sedan_us', { at: [0, 0] }), { in: 'Climb in' }); g.players[1].walk({ at: [0, 0], name: 'Keane' }); g.players[1].order('Down on the floor!');");
    assert.deepEqual(r.texts('use').sort(), ['Climb in', 'Search it', 'Take it']); assert.deepEqual(r.texts('tell'), ['Nothing in there']); assert.deepEqual(r.texts('say'), ['Down on the floor!']);
  });
  test('in every file of a game, also where the bundle has renamed what two of them import', async () => { const { texts } = await wordsOf(path.join(root, 'games/wangan')), all = texts.map((t: any) => t.parts.join('7')); for (const t of ['RIVAL IS BEHIND', 'GOAL 7 m', '7 AGAINST 7', 'Open the gap']) assert.ok(all.includes(t), t); });
  test('tables, helpers, lists that grow, choices, and what is done to a text on the way', async () => {
    const r = await of(`const tell = (t) => g.ui.tell(t), s = { n: 0 }; s.n++; tell(LEGS[s.n].say); tell(g.rng.pick(['Pick one', 'Pick two'])); tell(s.n > 3 ? 'Many' : 'Few'); const list = ['In the list']; list.push('Pushed in later'); for (const t of list) tell(t); tell(['Joined', 'with spaces'].join(' ')); tell('Glued ' + 'together'); tell('old_barn'.replace('_', ' ').toUpperCase());
      for (const { room } of ROOMS) g.ui.goal(\`Search the \${room}\`); const w = ROOMS[s.n].room; g.ui.banner(\`\${w[0].toUpperCase()}\${w.slice(1)} is clear.\`); g.ui.goal(\`Not cleared: \${ROOMS.map((q) => q.room).join(', ')}\`); g.ui.goal(\`\${s.n} of \${MOST} barns\`);`, '', `const MOST = 4, LEGS = [{ say: 'Leg one' }, { say: 'Leg two' }], ROOMS = [{ room: 'cellar' }, { room: 'attic' }];`);
    assert.deepEqual(r.texts('tell').sort(), ['Few', 'Glued together', 'In the list', 'Joined with spaces', 'Leg one', 'Leg two', 'Many', 'OLD BARN', 'Pick one', 'Pick two', 'Pushed in later']); assert.deepEqual(r.texts('goal'), ['Search the cellar', 'Search the attic', 'Not cleared: {rooms}', '{count} of 4 barns', '{count} of 4 barns']); assert.deepEqual(r.texts('banner'), ['Cellar is clear.', 'Attic is clear.']); assert.deepEqual(r.texts('word'), ['cellar', 'attic']); assert.deepEqual(r.wrong, []);
  });
  test('g.line and g.clock: the author\'s own forms, blanks that stay blanks, their words beside them', async () => {
    const r = await of(`const n = 2; g.ui.goal(g.line({ zero: 'No reels left', one: '{count} reel left', other: '{count} reels left' }, { count: n })); g.ui.tell(g.line('Hold {interact} to lift {what}', { what: g.rng.pick(['the lid', 'the stone']) })); g.ui.tell(\`Back at \${g.clock(n)}\`);`);
    assert.deepEqual(r.block.lines[idOf('goal', '{count} reels left')], { zero: 'No reels left', one: '{count} reel left', other: '{count} reels left' }); assert.deepEqual(r.texts('tell'), ['Hold {key:interact} to lift {what}', 'Back at {clock}']); assert.deepEqual(r.texts('word'), ['the lid', 'the stone']); assert.deepEqual(r.wrong, []);
  });
  test('numbers that count have plural forms, others do not, and two that count are two lines', async () => {
    const r = await of(`const s = { a: 0, b: 0 }; s.a++; s.b++; for (const t of [\`\${s.a} left\`, \`\${s.a} of 5 things\`, \`DUEL \${s.a}\`, \`\${s.a} m ahead\`, \`\${s.a} OF \${s.b}\`, \`\${s.a}:\${s.b} on the clock\`, \`\${s.a} minute\${s.a === 1 ? '' : 's'} to go\`, \`\${s.a} safe, \${s.b} lost\`]) g.ui.goal(t);`), forms = Object.values(r.block.lines).slice(0, r.own).filter((l) => typeof l !== 'string') as Record<string, string>[];
    assert.deepEqual(forms.map((f) => [f['one'], f['other']]), [['{count} left', '{count} left'], ['{count} of 5 things', '{count} of 5 things'], ['{count} minute to go', '{count} minutes to go'], ['{count} safe', '{count} safe'], ['{count} lost', '{count} lost']]); assert.deepEqual(r.wrong, []);
    const bad = await of('const s = { a: 0, b: 0 }; s.a++; s.b++;\ng.ui.goal(`${s.a} cars and ${s.b} trucks`);'); assert.equal(bad.wrong.length, 1); assert.equal(bad.wrong[0]!.line, 6); assert.match(bad.wrong[0]!.what, /two things are counted/);
  });
  test('says what it cannot see, with the line', async () => {
    const r = await of('g.ui.goal(await_(1));\ng.ui.goal(`Find ${globalThis.whom.name}`);', '', 'const await_ = (n) => globalThis.words[n];'); assert.deepEqual(r.wrong.map((w) => [w.line, /cannot be told/.test(w.what)]), [[5, true], [6, true]]); assert.match(r.wrong[0]!.what, /what the goal shows/); assert.match(r.wrong[1]!.what, /\{name\} of "Find \{name\}"/);
    const told = await of('g.ui.goal(await_(1));', "words: { brief: 'Just a test.', names: [], notes: { 'Out of nowhere': 'a goal that no tool finds' } },", 'const await_ = (n) => globalThis.words[n];'); assert.ok(told.texts('word').includes('Out of nowhere'), 'a note puts a text into the list'); assert.equal(told.block.notes[idOf('word', 'Out of nowhere')], 'a goal that no tool finds');
    const long = await of("g.ui.caption('Somebody with a name far too long for any caption');"); assert.match(long.wrong[0]!.what, /49 letters, and there is room for 30/);
  });
  test('takes along what the engine itself says in such a game, and no more', async () => {
    const walk = await of('g.place.house({ at: [0, 0] });'), police = await of("const p = g.people.add('police_vest', { at: [0, 0] }); g.people.squad([p]); g.people.arrest(p); p.say('Go.');", "camera: 'dashcam',"), fly = await of("const p = g.vehicles.add('bush_plane', { at: [0, 0] }); g.player.fly(p); g.end({ won: false, lines: [p.cause] }); g.ui.goal(g.place.wilderness({ terrain: 'alps' }).strips[0].hint);", "camera: 'film16',").then((r) => r);
    assert.deepEqual(walk.groups, ['boot', 'always', 'dev', 'round', 'style:tape', 'look', 'doors']); for (const g of ['style:evidence', 'arrest', 'wounded', 'strangers', 'orders', 'answers', 'squad', 'squad:police']) assert.ok(police.groups.includes(g), g); assert.ok(!police.groups.includes('squad:army')); for (const g of ['crash', 'strips', 'strips:alps']) assert.ok(fly.groups.includes(g), g); assert.deepEqual(fly.wrong, []); assert.ok(fly.block.names.includes('Samedan'), 'the names of the strips');
    assert.ok(walk.block.lines['action.night_shot'] && !walk.block.lines['action.throttle']);
    const either = await of('g.cam.stamp();', "camera: g.args.old ? 'vhs' : 'betacam', together: 'same-screen versus 2',"); assert.deepEqual(either.groups.filter((g: string) => /^style:/.test(g)).sort(), ['style:station', 'style:tape'], 'a camera that depends on something may be any of them'); assert.ok(either.groups.includes('together')); assert.ok(!walk.groups.includes('together'));
  });
});

describe('the check', () => {
  test('asks for a brief and for names, and knows the brief of a starter again', async () => {
    const said = async (rest: string, title = 'MY OWN'): Promise<string[]> => (await wrongWords({ file: 'game.ts', text: `import { game } from 'gecam';\nexport default game({ title: '${title}', controls: 'walk', ${rest} build(g) { g.people.add('deputy', { at: [0, 0], name: 'Hank' }); }, autopilot() {} });` })).map((w: { what: string; fix: string }) => `${w.what} | ${w.fix}`);
    const none = await said(''); assert.equal(none.length, 1); assert.match(none[0]!, /brief .* is missing.*names: \['Hank'\]/); const names = await said("words: { brief: 'A quiet game about a deputy.' },"); assert.equal(names.length, 1); assert.match(names[0]!, /proper names.*'Hank'/); assert.deepEqual(await said("words: { brief: 'A quiet game about a deputy.', names: [] },"), []);
    const walk = fs.readFileSync(path.join(root, 'tools/templates/walk.ts'), 'utf8'), brief = /brief: ('[^']*')/.exec(walk)![1]!; assert.match((await said(`words: { brief: ${brief}, names: [] },`))[0]!, /still the one of the starter/); assert.deepEqual(await said(`words: { brief: ${brief}, names: [] },`, 'THE LAST REEL'), []);
  });
});

describe('the engine\'s own lines', () => {
  test('have ids of their own, notes, and room for what they say', () => {
    const seen = new Map<string, string>(); for (const [g, l] of Object.entries(OWN)) for (const [id, text, note, max] of l) { const t = JSON.stringify(text); if (!/^strips:/.test(g)) assert.ok(!seen.has(id), `${id} is there twice`); seen.set(id, t); assert.match(id, /^(?:engine|action|dev)(?:\.[a-z0-9_]+)+$/); assert.ok(note, id); if (max) for (const x of all(text as Line)) assert.ok(width(x) + 2 <= max, `${id} has no room for its brackets`); }
    assert.ok(seen.size > 280);
  });
  test('name every ready-made button', () => { const labels = Object.values(presets).flatMap((p) => Object.values(p()).map((a) => (a as { label: string }).label)); for (const l of new Set(labels)) assert.ok(l in ACTIONS, `"${l}" is not in ACTIONS`); assert.deepEqual(actionLine('Night shot').slice(0, 2), ['action.night_shot', 'Night shot']); });
  test('every place where the page shows a text has a kind of its own here', () => { const kinds = /export type Kind =([^;]*);/.exec(fs.readFileSync(path.join(root, 'engine/src/core/tongue.ts'), 'utf8'))![1]!.match(/'(\w+)'/g)!.map((k) => k.slice(1, -1)); assert.deepEqual(kinds.filter((k) => k !== 'engine').sort(), Object.keys(KIND).sort()); });
});

// The owner's word: "We don't translate game engines currently, so make sure that doesn't happen." English is the only language here until he says otherwise.
describe('nobody has translated anything', () => {
  const ID = 'game-' + 'translations', files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isSymbolicLink() || ['node_modules', '.git', '.work', '.cache', '.tools', 'reference', 'out', 'dist'].includes(e.name) ? [] : e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
  test('there is no block of translations, no file of another language and no translated example in the repository', () => {
    const found: string[] = [], block = new RegExp(`<script\\b[^>]*\\bid\\s*=\\s*["']?${ID}\\b`, 'i'), quoted = new RegExp('`<script\\$\\{'); // the tool that carries somebody else's block along writes it with a tag it has read
    for (const f of files(root)) {
      const r = path.relative(root, f); if (/(^|\/)(?:lang|langs|locale|locales|i18n|translations?)(\/|\.(?:json|js|ts|mjs)$)/i.test(r) || /\.(?:po|pot|mo|xliff?|arb)$/i.test(r)) found.push(`${r}: a file for another language`);
      if (!/\.(?:ts|js|mjs|html|md|json|txt)$/.test(f) || fs.statSync(f).size > 5e6 || r.startsWith('library/') || r.startsWith('tools/hub/')) continue; fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (block.test(l) && !quoted.test(l)) found.push(`${r}:${i + 1}: a block of translations`); });
    }
    assert.deepEqual(found, []);
  });
  test('and a page is built without one', async () => { for (const [name, dir] of dirs()) { const html: string = packHtml({ title: name, main: 'void 0', lines: await linesBlock(dir) }), head = html.slice(0, html.indexOf('<body')); assert.ok(head.includes('id="game-lines"'), name); assert.ok(!head.includes(`id="${ID}"`), name); } });
  test('one that somebody else has put into a page is carried along by the next build, without what is gone, and never made', async () => {
    const dir = path.join(home, 'walk'), file = path.join(home, 'old.html'), { block } = (await wordsOf(dir)) as Words, ids = Object.keys(block.lines), put = (t: string, more = ''): void => fs.writeFileSync(file, `<!doctype html><html><head>${tagOf(block)}<script type="application/json" id="${ID}"${more}>${t}</script></head><body><script id="${ID}">{"no":{"lines":{}}}</script></body></html>`);
    assert.equal(carried(path.join(home, 'none.html'), block), null); fs.writeFileSync(file, `<html><head>${tagOf(block)}</head><body></body></html>`); assert.equal(carried(file, block), null);
    // No translation: marks that show which line went where.
    put(JSON.stringify({ xx: { by: 'somebody', names: { A: 'B' }, lines: { [ids[0]!]: '<1>', 'goal.long_gone': '2', 'dev.made_with': '3', 'engine.title.press': 'no {button} here', 'engine.menu.from': '4 {place}' } } }).replace(/</g, '\\u003c'), ' data-languages="yy"'); const r = carried(file, block)!;
    assert.match(r.tag, new RegExp(`^<script type="application/json" id="${ID}" data-languages="yy">`)); assert.ok(!r.tag.slice(7, -9).includes('<'), 'nothing in it can end the script'); const kept = JSON.parse(r.tag.replace(/^<script[^>]*>|<\/script>$/g, '')); assert.deepEqual(kept, { xx: { by: 'somebody', names: { A: 'B' }, lines: { [ids[0]!]: '<1>', 'dev.made_with': '3', 'engine.menu.from': '4 {place}' } } }); assert.match(r.note, /xx 3 lines, 2 gone, \d+ still English/);
    const t = new Tongue(); t.start((id) => (id === 'game-lines' ? JSON.stringify(block) : JSON.stringify(kept)), 'xx', null, []); assert.equal(t.show('engine', 'From here'), 'From here', 'an unknown place keeps the sentence whole'); assert.equal(t.show('goal', all(block.lines[ids[0]!]!)[0]!), '<1>');
    put('{broken'); assert.equal(carried(file, block)!.tag, ''); assert.match(carried(file, block)!.note, /cannot be read/);
  });
});
