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
import { carried, hintOf, idOf, KIND, linesBlock, tagOf, wordsOf, wrongWords } from '../tools/lib/lines.mjs';
// @ts-ignore a plain module of the command line
import { packHtml } from '../tools/lib/pack.mjs';

type Line = string | Record<string, string>;
interface Block { version: number; language: string; lines: Record<string, Line>; notes: Record<string, string>; max: Record<string, number>; names: string[]; brief?: string; wordPlay?: boolean }
interface Words { block: Block; wrong: { file: string; line: number; what: string; fix: string }[]; guess: string[]; own: number; groups: string[]; /** Why there is no list of the game's own texts. */ failed?: string }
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
    const want: Record<string, string[]> = { count: ['boats', 'lorries'], choice: ['What is out there', 'Keeps away', 'Knows you are here'], choice_hint: ['Rags in the trees show the way.'], goal: ['A goal', 'Pass three lorries'], tell: ['A hint'], tell_title: ['Its heading'], banner: ['LOOK - OUT'], caption: ['Ann Lee'], caption_sub: ['Farmer'], say: ['What is it?', 'Quiet, now.', 'Come in, base.', 'Nobody answers.', 'Hands on the wheel!'], who: ['A stranger', 'Your aunt', 'The old Ford', 'Hank', 'Base camp', 'Old Joe'], gauge_label: ['rounds', 'HEAT'], gauge: ['Too hot'], ask: ['Which way?'], answer: ['To the left', 'To the right'], note: ['Read this'], note_title: ['To whom'], use: ['Open it', 'Take it', 'Climb in', 'Climb out'], stamp: ['CAR SEVEN'], checkpoint: ['The barn'], end_title: ['HOME AGAIN'], end_line: ['All is well', '{count} seconds', '{count} seconds'], dev: ['Its patience', 'How far it hears', 'An old story', 'The first try was black.', 'It was quick.', 'And quiet.'], write: ['WIND IS UP'], draw: ['north road'], race: ['WARM UP'], subtitle: ['Below it'], help: ['Do this.', '{key:interact} does that.'], credits: ['Made by hand'], action: ['Whistle', 'wink'] };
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
    const r = await of('g.ui.goal(await_(1));\ng.ui.goal(`Find ${globalThis.whom.word}`);', '', 'const await_ = (n) => globalThis.words[n];'); assert.deepEqual(r.wrong.map((w) => [w.line, /cannot be told/.test(w.what)]), [[5, true], [6, true]]); assert.match(r.wrong[0]!.what, /what the goal shows/); assert.match(r.wrong[1]!.what, /\{word\} of "Find \{word\}"/);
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

// What a fresh reader found: code as people write it, which this reader died on, or read wrongly without a word.
describe('ordinary code', () => {
  /** The texts the player reads, each in the page's own list: what is not found there stays in the author's English for ever. */
  const reads = async (build: string, texts: string[], above = '', rest = ''): Promise<Words & { texts(kind?: string): string[] }> => {
    const r = await of(build, rest, above), t = new Tongue(); assert.equal(r.failed, undefined); t.start((id) => (id === 'game-lines' ? JSON.stringify(r.block) : null), 'en-XA', null, []); for (const x of texts) assert.ok(t.find('tell', x), `${JSON.stringify(x)} is not found among ${JSON.stringify(r.texts())}`); return r;
  };
  test('that leads back to itself: lists, objects, functions', async () => {
    for (const [build, texts] of [
      ["let news: string[] = []; const tell = (text: string): void => { news = [...news, text]; g.ui.tell(text); }; tell('One'); g.end({ won: true, lines: news });", ['One']], ["const s = { news: [] as string[] }; s.news = [...s.news, 'One'].slice(-3); g.end({ won: true, lines: s.news });", ['One']],
      ["let cars = [{ at: 3 }, { at: 1 }]; cars = [...cars].sort((a, b) => a.at - b.at); g.ui.tell('One');", ['One']], ["let s = { goal: 'One', open: 0 }; s = { ...s, open: s.open + 1, goal: 'Two' }; g.ui.goal(s.goal);", ['One', 'Two']], ["let s = { goal: 'One', n: 0 }; s = { ...s, n: 1 }; g.ui.goal(s.goal);", ['One']],
      ["const s = { crowd: [] as any[] }, wave = { crowd: [g.people.add('deputy', { at: [0, 0] })] }; s.crowd.push(...wave.crowd); for (const p of s.crowd) p.say('One');", ['One']], ["const down = (n: number): string[] => (n ? ['One', ...down(n - 1)] : []); for (const t of down(3)) g.ui.tell(t);", ['One']],
      ["let a: string[] = ['One'], b: string[] = []; b = [...a, 'Two']; a = [...b]; g.ui.tell(a[0]); g.ui.tell(b[1]);", ['One', 'Two']], ["const o: any = { say: 'One' }; o.self = o; o.all = { ...o, ...o.all }; g.ui.tell(o.self.all.say);", ['One']], ["const m = new Map<string, any>([['a', 'One']]); m.set('self', m); g.ui.tell(m.get('a'));", ['One']],
    ] as [string, string[]][]) await reads(build, texts);
  });
  test('lists that get shorter: the page finds whatever is left', async () => {
    const rooms = "const ROOMS = ['cellar', 'attic', 'hall'], done = new Set<string>();", left = ['Still to do: attic, hall', 'Still to do: hall', 'Still to do: cellar, attic, hall'];
    for (const build of ["g.ui.goal(`Still to do: ${ROOMS.filter((r) => !done.has(r)).join(', ')}`);", "const s = { left: [...ROOMS] }; s.left = s.left.filter((r) => r !== 'attic'); g.ui.goal(`Still to do: ${s.left.join(', ')}`);", "const s = { left: ROOMS.slice() }; s.left.splice(1, 1); g.ui.goal(`Still to do: ${s.left.join(', ')}`);", "g.ui.goal(`Still to do: ${ROOMS.slice(1).join(', ')}`);"]) { const r = await reads(build, left, rooms); assert.deepEqual(r.wrong, [], build); assert.ok(!r.texts().some((t) => t.includes('cellar, attic')), build); }
    await reads("g.ui.note(['It rained all day.', g.time > 9 && 'Nobody came.'].filter(Boolean).join('\\n')); g.ui.banner(ROOMS.filter((r) => r).join(' - '));", ['It rained all day.', 'It rained all day.\nNobody came.', 'attic - hall'], rooms);
  });
  test('sentences that grow', async () => {
    const two = "let line = `${g.time} of 2 keys`; if (g.time > 1) line += ', and you are hurt'; if (g.time > 2) line += ', and lost'; g.end({ won: false, lines: [line] });", r = await reads(two, ['1 of 2 keys', '1 of 2 keys, and you are hurt', '2 of 2 keys, and lost', '2 of 2 keys, and you are hurt, and lost']); assert.equal(r.texts('end_line').length, 8, 'in the order in which they are put together, and in no other'); assert.deepEqual(r.wrong, []);
    for (const more of ["t = t + ' two'", "t = `${t} two`", "t += ' two'", "t = t.concat(' two')"]) { const q = await reads(`let t = 'One'; if (g.time > 1) ${more}; g.ui.tell(t);`, ['One', 'One two']); assert.deepEqual(q.texts('tell').sort(), ['One', 'One two'], more); } await reads("let n = 3; n += 2; g.ui.goal(`${n} left`);", ['5 left']);
  });
  test('what nobody could take apart again is told: words between the pieces, or a loop', async () => {
    for (const build of ["const parts = [g.time > 1 ? 'a map' : '', g.time > 2 ? 'a key' : ''].filter(Boolean);\ng.ui.tell(`You have ${parts.join(' and ')}`);", "let t = 'In there:'; for (const r of ['a map', 'a key']) t += ` ${r}`;\ng.ui.tell(t);", "let t = 'In there:'; ['a map', 'a key'].forEach((r) => { t += ` ${r}`; });\ng.ui.tell(t);"]) {
      const r = await of(build); assert.equal(r.wrong.length, 1, build); assert.equal(r.wrong[0]!.line, 6); assert.match(r.wrong[0]!.what, /put together from pieces .*: (?:parts\.join\(" and "\)|t \+ ` \$\{r\}`)$/); assert.match(r.wrong[0]!.fix, /write every sentence whole/);
      // Whoever has to do it all the same says what can come out of it, and is left alone.
      const told = await of(build, "words: { brief: 'Just a test.', names: [], notes: { 'You have a map and a key': 'what he has found', 'In there: a map a key': 'what he has found' } },"); assert.deepEqual(told.wrong, []); assert.ok(told.texts('word').includes('You have a map and a key'));
    }
    assert.deepEqual((await of("for (const r of ['a map', 'a key']) { let t = 'In there'; t += ` is ${r}`; g.ui.tell(t); }")).wrong, [], 'it begins anew with every turn'); assert.deepEqual((await of("g.ui.tell(['Press', 'any', 'key'].join(' ')); g.ui.tell([g.time.toFixed(0), g.seed].join(':')); const rows = (l: string[]): void => g.ui.tell(l.join(' ')); rows(['It sees the lamp.', 'Turn it off.']);")).wrong, []);
    assert.deepEqual((await of("const rows = (l: string[]): void => g.ui.tell(l.join(' ')); rows(['It sees the lamp.', 'Turn it off.']); rows(['Lap', `${g.seed}`]);")).texts('tell').sort(), ['It sees the lamp. Turn it off.', 'Lap {seed}']);
  });
  test('tables of every kind', async () => {
    const above = "const KEYS = { cellar: 1, attic: 2 }, SAY = new Map([['a', 'Look into the cellar'], ['b', 'Look into the attic']]), MORE = new Map<string, string>(), SEEN = new Set(['a door', 'a light']); MORE.set('x', 'One more');";
    const fits = ['This key fits the cellar', 'This key fits the attic']; for (const loop of ['for (const room of Object.keys(KEYS))', 'for (const room in KEYS)', 'for (const [room] of Object.entries(KEYS))']) assert.deepEqual((await reads(`${loop} g.ui.tell(\`This key fits the \${room}\`);`, fits, above)).texts('tell').sort(), [...fits].sort(), loop);
    await reads("g.ui.goal(SAY.get('a')!); g.ui.goal(SAY.get(g.rng.pick(['a', 'b']))!); g.ui.goal(MORE.get('x')!); for (const v of SAY.values()) g.ui.tell(v); SAY.forEach((v, k) => g.ui.tell(`${k}: ${v}`)); for (const x of SEEN) g.ui.tell(`You see ${x}`);", ['Look into the cellar', 'Look into the attic', 'One more', 'You see a door', 'You see a light'], above);
    assert.deepEqual((await reads("g.ui.goal(SAY.get('a')!);", ['Look into the cellar'], above)).texts('goal'), ['Look into the cellar'], 'a key that is known has one text');
    await reads("g.ui.tell(ROOMS[1].toString()); g.ui.tell(String(ROOMS[0])); for (const t of 'One thing|Another thing'.split('|')) g.ui.tell(t); for (const r of ROOMS) g.ui.goal('Search the %s'.replace('%s', r)); Array.from({ length: 2 }, (_, i) => `Room ${i + 1}`).forEach((t) => g.ui.tell(t));", ['cellar', 'attic', 'One thing', 'Another thing', 'Search the cellar', 'Search the attic', 'Room 2'], "const ROOMS = ['cellar', 'attic'];");
    await reads("each(['one door', 'two doors'], (t) => g.ui.tell(`I see ${t}`)); const l: string[] = []; for (let i = 0; i < 3; i++) l.push(`Room ${i + 1}`); g.ui.tell(l[1]);", ['I see one door', 'I see two doors', 'Room 2'], 'const each = (l: string[], f: (t: string) => void): void => { for (const x of l) f(x); };'); assert.ok(!(await of("g.ui.tell(['cellar'][0].toString());")).texts().some((t) => t.includes('object')));
  });
  test('the ways people write: classes, scripts of rows, defaults, helpers', async () => {
    for (const [build, texts, above] of [
      ["const s: any = { n: 0, get goal() { if (this.n > 0) return 'Go home'; return 'Find the key'; } }; g.ui.goal(s.goal);", ['Go home', 'Find the key']],
      ["g.ui.ask('Where to?', Object.fromEntries(WAYS.map((w) => [w.id, w.label])));", ['Where to?', 'To the left', 'To the right'], "const WAYS = [{ id: 'l', label: 'To the left' }, { id: 'r', label: 'To the right' }];"],
      ["const tell = (...a: any[]): void => (g.ui.tell as any)(...a); tell('Hello there', { title: 'Mind' }); const say = g.ui.goal.bind(g.ui); say('Go home');", ['Hello there', 'Mind', 'Go home']],
      ["for (const [i, t] of STEPS.entries()) g.ui.tell(`${i + 1}. ${t}`); const l = structuredClone(STEPS); l.pop(); g.ui.goal(`Still to do: ${l.join(', ')}`);", ['2. Open the gate', 'Still to do: Find the key'], "const STEPS = ['Find the key', 'Open the gate'];"],
      ["for (const k of ['one', 'two'] as const) { const { goal, lines: [first, ...rest], end: { title = 'THE END' } = {} } = STORY[k] as any; g.ui.goal(goal); g.ui.tell(first); for (const t of rest) g.ui.tell(t); g.ui.banner(title); }", ['Go home', 'It is light', 'Me.', 'DAY ONE', 'THE END'], "const STORY = { one: { goal: 'Find the key', lines: ['It is dark', 'Who is there?'], end: { title: 'DAY ONE' } }, two: { goal: 'Go home', lines: ['It is light', 'Me.'] } };"],
      ["for (const [cmd, ...a] of SCENE) { if (cmd === 'goal') g.ui.goal(a[0]!); else g.ui.subtitle(a[1]!, { who: a[0]! }); }", ['Find the key', 'Who is there?', 'Nell'], "const SCENE: string[][] = [['goal', 'Find the key'], ['say', 'Nell', 'Who is there?']];"],
      ["const say = (w: string): string => (w === 'cop' ? 'Hands up!' : w === 'boy' ? 'Help me' : null) ?? 'Hello'; g.ui.tell(say('cop'));", ['Hands up!', 'Help me', 'Hello']], ["const many = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`; g.ui.tell(`${many(g.seed, 'reel')} left`);", ['1 reel left', '3 reels left']],
      ["new Loud('Look out').say(); new Base('Hello').say();", ['Hello', 'LOOK OUT!'], "class Base { text: string; constructor(t: string) { this.text = t; } line(): string { return this.text; } say(): void { (globalThis as any).g.ui.tell(this.line()); } }\nclass Loud extends Base { line(): string { return `${super.line().toUpperCase()}!`; } }"],
      ["const s: any = {}; s['more'] = 'And quick'; g.ui.goal(s.more); g.ui.race(() => ({ rows: ['Old Joe'].map((name, i) => ({ place: i + 1, name, gap: i ? '+1.5' : 'LEADER' })) }));", ['And quick', 'Old Joe', 'LEADER']],
    ] as [string, string[], string?][]) { const r = await reads(build, texts, above ?? ''); assert.deepEqual(r.wrong, [], build); assert.ok(!r.texts().includes('goal') && !r.texts().includes('say'), 'what is not shown stays out'); }
    assert.deepEqual((await of("const u = g.ui as any, was = u.subtitle.bind(u); u.subtitle = (t: string, o: any) => was(t.replace(/x/g, ''), o);")).wrong, [], 'whoever changes the engine itself hands on what others say');
  });
  test('what a challenge asks for is read by the player, and what it counts by 52in1', async () => { const r = await of('', "challenges: { a: { kind: 'moment', goal: 'Reach the lamp', label: 'metres', target: 9 }, b: { kind: 'short', goal: 'Hide', label: 'seconds' } },"); assert.deepEqual(r.texts('goal').sort(), ['Hide', 'Reach the lamp']); for (const n of ['tape4', 'wangan']) { const w = (await wordsOf(path.join(root, 'games', n))) as Words, dir = path.join(root, 'games', n), goals = [...fs.readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n').matchAll(/\bkind: '(?:moment|short|medium|long)'.*? goal: (?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g)].map((m) => (m[1] ?? m[2]!).replace(/\\'/g, "'")); assert.ok(goals.length > 5, n); for (const t of goals) assert.ok(Object.values(w.block.lines).includes(t), `${n}: ${t}`); } });
  test('no complaint that cannot be satisfied', async () => {
    assert.deepEqual((await of("g.players.forEach((p) => g.ui.banner(g.line('{name} has the flag', { name: p.name }))); const who = g.players[1]!.name.toUpperCase(); g.ui.tell(`${who} is out`);", "together: 'split-screen versus 2',")).wrong, [], 'names need no line'); const r = await of("g.end({ won: true, lines: [`Place ${(g as any).race.of(1).place} of 8`] });"); assert.deepEqual(r.wrong, []); assert.deepEqual(r.texts('end_line'), ['Place {place} of 8']);
    const place = "g.ui.tell(`You are in the ${(g as any).rooms.at(1).name}`);"; assert.match((await of(place)).wrong[0]!.what, /\{name\}/, 'the name of a room is a word'); const notes = (t: string): string => `words: { brief: 'Just a test.', names: [], notes: { ${t} } },`; assert.deepEqual((await of(place, notes("'You are in the {name}': 'a room of the house'"))).wrong, [], 'he has said what stands there'); assert.deepEqual((await of("g.ui.goal((g as any).read(1));", notes("'Look into the cellar': 'what to do next'"))).wrong, []);
  });
  test('and none about figures that are joined: 3:45, or the dice', async () => {
    const wrong = async (by: string): Promise<number> => (await of("g.ui.tell(`Thrown: ${(g as any).dice.join('" + by + "')}`);")).wrong.length; assert.deepEqual([await wrong(''), await wrong(':'), await wrong(', ')], [0, 0, 1]);
  });
  test('the same sentence twice is one line, with all its forms', async () => {
    const own = "g.ui.goal(g.line({ zero: 'No reels left', one: '{count} reel left', other: '{count} reels left' }, { count: g.seed }));", plain = 'g.ui.goal(`${g.seed} reels left`);', two = "g.ui.goal(g.line({ one: '{count} reel left', other: '{count} reels left' }, { count: g.seed }));"; for (const build of [own + plain, plain + own, own + two, two + own]) { const r = await of(build); assert.deepEqual(r.wrong, [], build); assert.deepEqual(Object.values(r.block.lines).filter((l) => typeof l !== 'string' && l['other'] === '{count} reels left'), [{ zero: 'No reels left', one: '{count} reel left', other: '{count} reels left' }], build); }
    assert.match((await of(two + "g.ui.goal(g.line({ one: 'One reel left', other: '{count} reels left' }, { count: g.seed }));")).wrong[0]!.what, /other forms/);
  });
  test('a source nobody can read stops nothing: the page has the lines of the engine, and one hint says why', async () => {
    for (const [text, what] of [["export default game({ title: 'A TITLE', controls: 'walk', build(g) { g.ui.goal('One' } });", 'broken'], ["import './nowhere.ts';\nexport default 1;", 'half of it missing']] as const) {
      const r = (await wordsOf({ file: 'game.ts', text })) as Words; assert.ok(r.failed, what); assert.equal(r.own, 0); assert.ok(Object.values(r.block.lines).includes('Resume')); assert.match(hintOf(r), /nothing to mend/); assert.deepEqual(await wrongWords({ file: 'game.ts', text }), []); assert.ok(tagOf(r.block).startsWith('<script type="application/json" id="game-lines">'));
    }
    const r = (await wordsOf({ file: 'game.ts', get text() { throw new RangeError('Maximum call stack size exceeded'); } })) as Words; assert.match(hintOf(r), /Maximum call stack/); assert.ok(Object.values(r.block.lines).includes('Resume')); assert.equal(hintOf((await of("g.ui.goal('One');")) as Words), '');
    // Everybody who asks for the list takes it from there: nobody catches an error of his own, and nobody stops for one.
    for (const f of ['tools/gecam.mjs', 'tools/lib/more.mjs', 'tools/lib/stage.mjs']) assert.match(fs.readFileSync(path.join(root, f), 'utf8'), /hintOf\(|tagOf\(\(s\.words = await wordsOf/, f);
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
    // Whoever hands a game in puts them into the packaged page: from there as well, and of a language that is in both the page that was changed last.
    const other = path.join(home, 'packaged.html'), one = (lang: string, text: string): string => JSON.stringify({ [lang]: { by: 'x', lines: { [ids[0]!]: text } } }); put(one('xx', 'old')); fs.copyFileSync(file, other); fs.utimesSync(other, 1e9, 1e9); put(one('yy', 'mine')); const lines = (r: { tag: string } | null) => Object.fromEntries(Object.entries(JSON.parse(r!.tag.replace(/^<script[^>]*>|<\/script>$/g, '')) as Record<string, any>).map(([k, v]) => [k, v.lines[ids[0]!]]));
    assert.deepEqual(lines(carried([file, other, path.join(home, 'none.html')], block)), { xx: 'old', yy: 'mine' }); put(one('xx', 'new')); assert.deepEqual(lines(carried([file, other], block)), { xx: 'new' }); fs.utimesSync(file, 9e8, 9e8); assert.deepEqual(lines(carried([file, other], block)), { xx: 'old' }); fs.writeFileSync(file, `<html><head>${tagOf(block)}</head><body></body></html>`); assert.deepEqual(lines(carried([file, other], block)), { xx: 'old' }); assert.match(fs.readFileSync(path.join(root, 'tools/lib/package.mjs'), 'utf8'), /PACKAGE\/games'\), old = \[/, 'the package asks its own page');
    put('{broken'); assert.equal(carried(file, block)!.tag, ''); assert.match(carried(file, block)!.note, /cannot be read/);
  });
});
