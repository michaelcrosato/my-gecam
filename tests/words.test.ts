// How a text finds its line and comes out in the player's language: the runtime alone, without a page. Nothing in here is a translation: where a test needs one, it is the
// English line with a mark in front, so that one can see which entry was taken. What has really been translated lies in library/words and games/*/words, and tests/translate.test.ts looks after it.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { FAKES, type Kind, languageName, letters, Tongue, width, wordy } from '../engine/src/core/tongue.ts';
import { NAMED } from '../engine/src/input/prompts.ts';

const REELS = { zero: 'Nothing found', one: '{count} reel found', other: '{count} reels found' };
const LINES = {
  version: 1, language: 'en', names: ['Rose', 'Moose Bar'], max: { 'use.light': 12 },
  lines: {
    'goal.left': { one: '{count} left', other: '{count} left' }, 'goal.reels': REELS, 'tell.not_cleared': 'Not cleared: {rooms}', 'word.kitchen': 'kitchen', 'word.landing': 'landing', 'tell.pull': 'Full {key:throttle+}, then pull {key:stick.back}',
    'use.light': 'Light', 'gauge_label.light': 'Light', 'end_line.top': 'Top speed {top} km/h', 'who.dentist': 'The Dentist', 'end_line.gave': '{name} had surrendered.', 'menu.from': 'From {place}', 'word.hit': '{part} hit {thing}', 'word.wing': 'the left wing', 'word.tree': 'a tree',
    'end_line.alive': { one: '{count} brought out alive', other: '{count} brought out alive' }, 'end_line.dead': { one: '{count} dead', other: '{count} dead' }, 'end_line.one': { one: 'One duel left', other: '{count} duels left' }, 'say.long': 'First.\nSecond.', 'tell.lift': 'Hold {key:interact} to lift {what}',
  } as Record<string, string | Record<string, string>>,
};
type Marked = Record<string, unknown>;
/** Every line with the language's code in front, plural forms as that language has them: enough to see what was chosen. */
const marked = (code: string): { by: string; lines: Marked } => ({ by: 'nobody', lines: Object.fromEntries(Object.entries(LINES.lines).map(([id, l]) => [id, typeof l === 'string' ? `${code}<${l}>` : Object.fromEntries([...(l['zero'] ? ['zero'] : []), ...new Intl.PluralRules(code).resolvedOptions().pluralCategories].map((f) => [f, `${code}.${f}<${l[f] ?? l['other']}>`]))])) });
const J = JSON.stringify, all = (...codes: string[]): Marked => Object.fromEntries(codes.map((c) => [c, marked(c)]));
const HAS = ['de', 'ru', 'ar', 'pt-BR', 'zh-Hans', 'zh-Hant', 'es-419'];
function speaks(lang: string | null, o: { lines?: string | null; more?: string | null; saved?: string; browser?: string[] } = {}): Tongue {
  const t = new Tongue(), lines = o.lines === undefined ? J(LINES) : o.lines, more = o.more === undefined ? J(all(...HAS)) : o.more;
  t.start((id) => (id === 'game-lines' ? lines : more), lang, o.saved ?? null, o.browser ?? []); return t;
}

describe('a text finds its line', () => {
  test('while the tools watch, every line that is shown is noted, with the lines in its blanks; without them nothing is', () => {
    const lines = { 'goal.a': 'Find the {what}', 'word.b': 'green door', 'say.c': 'Nobody is here.', 'use.d': 'Wake your friend' }, t = speaks('en', { lines: J({ lang: 'en', lines, names: [] }) }); t.show('say', 'Nobody is here.'); assert.equal(t.met.size, 0); t.watch = true;
    t.show('goal', 'Find the green door'); t.show('say', 'Nobody is here.'); t.show('say', 'Nobody is here.'); assert.deepEqual([...t.met].sort(), ['goal.a', 'say.c', 'word.b']);
  });
  test('in English every text comes back as it is, whatever it is', () => { const t = speaks('en'); for (const x of ['Light', '3 left', 'nobody wrote this down', '', ' two  spaces ', '{interact}']) assert.equal(t.show('goal', x), x); assert.equal(t.missing.size, 0, 'and nobody keeps a list of it while a game is played'); });
  test('word for word, and of two that read alike the one for that place', () => { const t = speaks('de'); assert.equal(t.show('use', 'Light'), 'de<Light>'); assert.deepEqual([t.find('use', 'Light'), t.find('gauge_label', 'Light')].map((f) => (f as { id: string }).id), ['use.light', 'gauge_label.light']); assert.equal((t.find('goal', 'Light') as { id: string }).id, 'use.light', 'none for this place: the first there is'); });
  test('with numbers, names and words of the game in its blanks', () => {
    const t = speaks('de');
    assert.equal(t.show('goal', '1 left'), 'de.one<1 left>'); assert.equal(t.show('goal', '3 left'), 'de.other<3 left>'); assert.equal(t.show('end_line', 'Rose had surrendered.'), 'de<Rose had surrendered.>'); assert.equal(t.show('end_line', 'The Dentist had surrendered.'), 'de<de<The Dentist> had surrendered.>');
    assert.equal(t.show('tell', 'Not cleared: kitchen'), 'de<Not cleared: de<kitchen>>'); assert.equal(t.show('tell', 'Not cleared: kitchen, landing'), 'de<Not cleared: de<kitchen>, de<landing>>'); assert.equal(t.show('word', 'the left wing hit a tree'), 'de<de<the left wing> hit de<a tree>>');
  });
  test('the names of buttons go with it, in the engine\'s own way of writing them', () => { assert.equal(speaks('de').show('tell', 'Full {throttle+}, then pull {stick.back}'), 'de<Full {throttle+}, then pull {stick.back}>'); });
  test('a sentence with something in it that nobody knows stays whole, in English, and is told', () => {
    const t = speaks('de'); for (const x of ['Not cleared: the moon', 'Bob had surrendered.', 'Nobody wrote this down', 'From the left lane']) assert.equal(t.show('tell', x), x);
    assert.deepEqual([...t.missing.values()].map((m) => m.text), ['Not cleared: the moon', 'Bob had surrendered.', 'Nobody wrote this down', 'From the left lane']);
  });
  test('a piece that was made a sentence, and two things that are counted in one', () => {
    const t = speaks('de'); assert.equal(t.show('end_line', 'The left wing hit a tree.'), 'De<de<the left wing> hit de<a tree>>.'); assert.equal(t.show('goal', 'Kitchen'), 'De<kitchen>');
    assert.equal(t.show('end_line', '1 brought out alive, 5 dead'), 'de.one<1 brought out alive>, de.other<5 dead>'); assert.equal(t.show('end_line', '1 brought out alive, 5 asleep'), '1 brought out alive, 5 asleep');
  });
  test('in capitals it is the same line, and comes out in capitals: a race board writes MOREAU, a game may shout', () => {
    const lines = J({ ...LINES, lines: { ...LINES.lines, 'banner.loud': 'THE DENTIST', 'action.gear': 'Gear' } }), more = { de: marked('de') } as any; more.de.names = { Rose: 'Rosa' }; const t = speaks('de', { more: J(more) });
    for (const [text, said] of [['THE DENTIST', 'DE<THE DENTIST>'], ['3 LEFT', 'DE.OTHER<3 LEFT>'], ['ROSE HAD SURRENDERED.', 'DE<ROSA HAD SURRENDERED.>'], ['THE LEFT WING HIT A TREE.', 'DE<DE<THE LEFT WING> HIT DE<A TREE>>.'], ['NOT CLEARED: KITCHEN, LANDING', 'DE<NOT CLEARED: DE<KITCHEN>, DE<LANDING>>'], ['HOLD {interact} TO LIFT KITCHEN', 'DE<HOLD {interact} TO LIFT DE<KITCHEN>>'], ['ROSE', 'ROSA'], ['Rose', 'Rosa'], ['MOOSE BAR', 'MOOSE BAR']] as const) assert.equal(t.show('goal', text), said);
    assert.equal(t.missing.size, 0); assert.equal(t.show('goal', 'THE MOON'), 'THE MOON'); assert.equal(t.show('goal', 'KITCHen'), 'KITCHen'); assert.equal(t.missing.size, 2); assert.equal((speaks('de', { lines }).find('banner', 'THE DENTIST') as any).id, 'banner.loud', 'a line that is in capitals itself comes first');
  });
  test('players: names in capitals in the middle of a sentence, scores of nothing but names and figures, and endings with names nobody knows before', () => {
    const lines = J({ ...LINES, names: ['Hardy', 'Dale Hopkins'], lines: { 'tell.down': '{name} is down. Finish it.', 'engine.color.red': 'RED', 'engine.color.blue': 'BLUE', 'engine.end.wins': '{name} WINS', 'engine.end.win': '{names} WIN', 'engine.end.and': '{name} AND {other}', 'use.up': 'UP' } });
    const own = JSON.parse(lines).lines as Record<string, string>, more = (names: object = {}) => J({ de: { names, lines: Object.fromEntries(Object.entries(own).map(([id, l]) => [id, `~${l}`])) } }), t = speaks('de', { lines, more: more() });
    assert.equal(t.show('tell', 'HARDY is down. Finish it.'), '~HARDY is down. Finish it.'); assert.equal(t.show('tell', 'Hardy is down. Finish it.'), '~Hardy is down. Finish it.'); assert.equal(speaks('de', { lines, more: more({ Hardy: 'H-a-r-d-y' }) }).show('tell', 'HARDY is down. Finish it.'), '~H-A-R-D-Y is down. Finish it.');
    assert.equal(t.show('caption_sub', 'RED 1 - 0 BLUE'), '~RED 1 - 0 ~BLUE'); assert.equal(t.show('caption_sub', 'DALE HOPKINS 2 : 10 HARDY'), 'DALE HOPKINS 2 : 10 HARDY'); assert.deepEqual([...t.missing.keys()], []);
    assert.equal(t.show('caption_sub', 'RED goes UP'), 'RED goes UP', 'a sentence is not taken apart word by word'); assert.equal(t.show('caption_sub', 'BLUE 3 UP'), 'BLUE 3 UP', 'nor is what has a word in it that is no name');
    const and = (a: string, b: string) => t.line('{name} AND {other}', { name: a, other: b }); assert.equal(t.show('end_title', t.line('{names} WIN', { names: ['RED', 'xX_fox', 'HARDY'].reduce(and) })), '~~~~RED AND xX_fox AND HARDY WIN'); assert.equal(t.show('end_title', t.line('{name} WINS', { name: 'BLUE' })), '~~BLUE WINS');
  });
  test('commas stand between lines and inside them: as few pieces as there can be', () => {
    const lines = J({ ...LINES, lines: { 'tell.not_cleared': 'Not cleared: {rooms}', 'word.closet': 'closet, front bedroom', 'word.landing': 'landing', 'word.beach': 'lake beach', 'word.up': '{kind}, uphill', 'word.away': { one: '{kind}, {count} mile {way}', other: '{kind}, {count} miles {way}' }, 'word.east': 'east' } }), t = speaks('de', { lines, more: null });
    assert.deepEqual((t.find('tell', 'Not cleared: landing, closet, front bedroom') as any).values.rooms.list.map((x: any) => x.id), ['word.landing', 'word.closet']);
    assert.equal(speaks('zh-XC', { lines }).show('goal', 'Moose Bar, lake beach, uphill, 9 miles east').replace(/\p{Script=Han}+/gu, '#'), 'Moose Bar、#，#，9#', 'the name stays, everything else is said');
    assert.deepEqual(t.find('goal', 'Moose Bar, Rose'), { list: ['Moose Bar', 'Rose'] }, 'names alone need no line'); assert.equal(t.find('goal', 'Moose Bar, Bob'), null); assert.equal(t.find('goal', 'lake beach, somewhere'), null);
    assert.equal(speaks('zh-XC', { lines }).show('goal', 'landing, lake beach').split('、').length, 2); assert.equal(speaks('ar-XB', { lines }).show('goal', 'landing, lake beach').split('، ').length, 2);
  });
  test('line() makes a sentence and remembers of what', () => {
    const t = speaks('de'); for (const [n, en, de] of [[0, 'Nothing found', 'de.zero<Nothing found>'], [1, '1 reel found', 'de.one<1 reel found>'], [2, '2 reels found', 'de.other<2 reels found>']] as const) { const said = t.line(REELS, { count: n }); assert.equal(said, en); assert.equal(t.show('goal', said), de); }
    assert.equal(t.show('goal', t.line(LINES.lines['end_line.one']!, { count: 1 })), 'de.one<One duel left>'); assert.equal(speaks('ru').show('goal', 'One duel left'), 'ru.one<One duel left>', 'a form without a number still counts');
    const odd = t.line('From {place}', { place: 'an unheard-of place' }); assert.equal(odd, 'From an unheard-of place'); assert.equal(t.show('goal', odd), 'de<From an unheard-of place>', 'what is handed over openly is not questioned');
    assert.equal(t.show('tell', t.line('Hold {interact} to lift {what}', { what: 'kitchen' })), 'de<Hold {interact} to lift de<kitchen>>', 'a name in braces without a value is a button');
    assert.equal(new Tongue().line(REELS, { count: 2 }), '2 reels found', 'also where there is no list at all');
    assert.equal(t.show('end_line', 'xX_Bob had surrendered.'), 'xX_Bob had surrendered.'); assert.equal(t.missing.size, 1); const bob = t.line('{name} had surrendered.', { name: 'xX_Bob' });
    assert.equal(t.show('end_line', bob), 'de<xX_Bob had surrendered.>', 'a sentence that was looked for in vain is found once line() has made it'); assert.equal(t.missing.size, 0);
  });
  test('the tools hear in English of what stands in no line, once each, and nothing else changes', () => {
    const t = speaks(null); t.watch = true; for (const x of ['3 left', '3 left', 'Light', '12:45', '330 PS', '4:35 PM', 'KM/H', 'Not in there', 'Not in there', '{interact}', 'N']) assert.equal(t.show('goal', x), x);
    assert.deepEqual([...t.missing.keys()], ['goal|330 PS', 'goal|KM/H', 'goal|Not in there']); assert.match(t.missing.get('goal|Not in there')!.stack, /words\.test\.ts/);
  });
});

describe('numbers, plurals, directions', () => {
  test('each language chooses its own form', () => { const t = speaks('ru'); for (const [n, form] of [[1, 'one'], [3, 'few'], [5, 'many'], [21, 'one'], [0, 'zero']] as const) assert.match(t.show('goal', t.line(REELS, { count: n })), new RegExp(`^ru\\.${form}<${n || 'Nothing'} `), String(n)); });
  test('what is a number and counts nothing stays as it is: No. 12345', () => { const t = speaks('en-XA', { lines: J({ ...LINES, lines: { a: 'No. {number}', b: '{count} reels' } }) }); assert.match(t.show('who', 'No. 12345'), /12345/); assert.match(t.show('goal', '12345 reels'), /12,345/); });
  test('numbers are written the player\'s way, years and codes as they are', () => { const t = speaks('de'); assert.equal(t.show('end_line', 'Top speed 12345 km/h'), 'de<Top speed 12.345 km/h>'); assert.equal(t.show('end_line', 'Top speed 12.5 km/h'), 'de<Top speed 12,5 km/h>'); assert.equal(t.show('end_line', 'Top speed 1994 km/h'), 'de<Top speed 1994 km/h>'); assert.equal(t.show('end_line', 'Top speed 007 km/h'), 'de<Top speed 007 km/h>'); });
  test('a clock is the player\'s, months and days too; in English they are what the tape always showed', () => {
    const en = new Tongue(), de = speaks('de'); assert.deepEqual([0, 5, 725, 995, 1439, 1441].map((m) => en.clock(m)), ['12:00 AM', '12:05 AM', '12:05 PM', '4:35 PM', '11:59 PM', '12:01 AM']); assert.equal(de.show('write', de.clock(995)), '16:35'); assert.equal(en.show('write', en.clock(995)), '4:35 PM');
    assert.deepEqual(Array.from({ length: 12 }, (_, i) => en.month(i)), ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']); assert.deepEqual(Array.from({ length: 7 }, (_, i) => en.weekday(i)), ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']);
    assert.equal(speaks('en-XA').month(9), 'ÓÇT'); assert.match(speaks('zh-XC').month(9), /^10月$/); assert.match(speaks('ar-XB').month(9), /^\p{Script=Arabic}+$/u);
  });
  test('from right to left figures that belong together stay in their order: 4:17 is no 17:4', () => {
    const lines = J({ ...LINES, lines: { a: '{minutes}:{seconds} of tape used', b: '{found}/5 reels', c: '{share}% done.', d: '{left} left of 3:{end}', e: 'On {when}.' } }), t = speaks('ar-XB', { lines }), set = (x: string): string[] => [...t.show('goal', x).matchAll(/\u2068([^\u2068\u2069]*)\u2069/g)].map((m) => m[1]!);
    assert.deepEqual(set('4:17 of tape used'), ['4:17']); assert.deepEqual(set('3/5 reels'), ['3/5']); assert.deepEqual(set('80% done.'), ['80%']); assert.deepEqual(set('2 left of 3:20'), ['2', '3:20']); assert.deepEqual(set('On 7.'), ['7'], 'a full stop belongs to the sentence');
  });
  test('from right to left what is filled in is set apart, and an English line among the others as a whole', () => {
    const t = speaks('ar', { more: J({ ar: { by: 'nobody', lines: { 'end_line.top': 'ar<Top speed {top} km/h>' } } }) }); assert.equal(t.dir, 'rtl'); assert.equal(t.show('end_line', 'Top speed 200 km/h'), 'ar<Top speed \u2068200\u2069 km/h>'); assert.equal(t.show('end_line', 'Rose had surrendered.'), '\u2068\u2068Rose\u2069 had surrendered.\u2069');
    for (const [l, d] of [['he', 'rtl'], ['ckb', 'rtl'], ['ps', 'rtl'], ['de', 'ltr']] as const) assert.equal(speaks(l, { more: J(all('he', 'ckb', 'ps', 'de')) }).dir, d);
  });
  test('capitals follow the language, English ones are what they were', () => { assert.equal(new Tongue().upper('Pine Hollow'), 'PINE HOLLOW'); assert.equal(speaks('tr', { more: J(all('tr')) }).upper('i'), 'İ'); assert.equal(speaks('en-XA').upper('straße'), 'STRASSE'); });
  test('names are spelled as the translation spells them, or stay', () => { const more = all('ru') as any; more.ru.names = { Rose: 'R-o-s-e' }; assert.equal(speaks('ru', { more: J(more) }).show('end_line', 'Rose had surrendered.'), 'ru<R-o-s-e had surrendered.>'); assert.equal(speaks('ru').show('end_line', 'Rose had surrendered.'), 'ru<Rose had surrendered.>'); });
});

describe('which language', () => {
  test('the address, the player\'s choice here, the browser, the game\'s own: the first the page has', () => {
    // The thirteen cases of the study: what is asked for in the address, and what comes out.
    for (const [want, got] of [['de', 'de'], ['de-AT', 'de'], ['pt-PT', 'pt-BR'], ['zh-TW', 'zh-Hant'], ['zh-CN', 'zh-Hans'], ['es-MX', 'es-419'], ['fr', 'en'], ['xx-long', 'en'], ['en-XA', 'en-XA']] as const) assert.equal(speaks(want).lang, got, want);
    assert.equal(speaks(null, { saved: 'ru', browser: ['de'] }).lang, 'ru'); assert.equal(speaks(null, { browser: ['fr', 'de-CH'] }).lang, 'de'); assert.equal(speaks(null, { browser: ['en-XA'] }).lang, 'en', 'no browser asks for a test language'); assert.equal(speaks('fr', { saved: 'ru' }).lang, 'ru');
    assert.equal(speaks('tl', { more: J(all('fil')) }).lang, 'fil'); assert.equal(speaks('not a code!').lang, 'en'); assert.equal(speaks(null, { saved: 'zh-XC' }).lang, 'zh-Hans');
  });
  test('it says what there is to choose from, and whether the page around it has asked', () => { const t = speaks(null); assert.deepEqual(t.languages, ['en', ...HAS]); assert.equal(t.asked, false); assert.equal(speaks('de').asked, true); assert.deepEqual(speaks(null, { more: null }).languages, ['en']); assert.equal(languageName('de'), 'Deutsch'); assert.equal(languageName('es-419'), 'Español latinoamericano'); });
});

describe('a block that is missing or broken', () => {
  const cases: [string, { lines?: string | null; more?: string | null }][] = [
    ['no translations', { more: null }], ['no lines either', { lines: null, more: null }], ['lines missing, translations there', { lines: null }], ['not JSON', { more: '{broken' }], ['lines not JSON', { lines: '{broken' }], ['null', { lines: 'null', more: 'null' }], ['a list', { more: '[]' }], ['a word', { more: '"de"' }], ['a number', { more: '7' }],
    ['a language that is null', { more: '{"de":null}' }], ['its lines are a word', { more: '{"de":{"lines":"x"}}' }], ['its lines are a list', { more: '{"de":{"lines":["x"]}}' }], ['our lines are a list', { lines: '{"lines":[]}' }], ['our lines hold numbers', { lines: '{"lines":{"goal.left":7,"goal.x":null,"goal.y":{},"goal.z":[]}}' }], ['names and max of the wrong kind', { lines: J({ ...LINES, names: 'Rose', max: 7, language: 12 }), more: null }],
  ];
  for (const [what, o] of cases) test(`${what}: the original line, and the game goes on`, () => { const t = speaks('de', o); for (const x of ['3 left', 'Light', 'Not cleared: kitchen, landing', 'Nobody wrote this down', '12:45', '']) assert.equal(t.show('goal', x), x); assert.equal(t.line(REELS, { count: 2 }), '2 reels found'); assert.equal(t.line('From {place}', { place: 'here' }), 'From here'); });
  test('a line that is empty, missing or no text shows the original, and its neighbours are not touched', () => {
    const more: any = all('de'), l = more.de.lines; l['use.light'] = ''; l['gauge_label.light'] = 7; delete l['tell.pull']; l['goal.left'] = { one: '', other: 'x' }; l['goal.reels'] = {}; l['menu.from'] = ['x']; l['end_line.top'] = null; const t = speaks('de', { more: J(more) });
    for (const [k, x] of [['use', 'Light'], ['gauge_label', 'Light'], ['tell', 'Full {throttle+}, then pull {stick.back}'], ['goal', '3 left'], ['goal', '3 reels found'], ['goal', 'From Moose Bar'], ['end_line', 'Top speed 12345 km/h']] as [Kind, string][]) assert.equal(t.show(k, x), k === 'end_line' ? 'Top speed 12,345 km/h' : x);
    assert.equal(t.show('goal', 'kitchen'), 'de<kitchen>'); assert.equal(t.missing.size, 0, 'they are in the list: nothing is missing there');
  });
  test('a {tag} the original does not have would stop the game: such a line is as good as missing, whichever of its forms has it; one that was left out does no harm', () => {
    for (const bad of ['{key:throtle+} now', '{key:Gas} geben', 'Full {throttle}, now', '{key:throttle+} for the {car}', '{ key:throttle+ } now', 'Full {key:throttle+, then', '} now', '{{key:throttle+}}', '{}']) { const more: any = all('de'); more.de.lines['tell.pull'] = bad; const t = speaks('de', { more: J(more) }); assert.equal(t.show('tell', 'Full {throttle+}, then pull {stick.back}'), 'Full {throttle+}, then pull {stick.back}', bad); assert.equal(t.show('use', 'Light'), 'de<Light>', 'its neighbours stay'); }
    const more: any = all('de'); more.de.lines['goal.left'] = { one: '{count} x', other: '{zahl} x' }; more.de.lines['menu.from'] = 'Von {ort}'; more.de.lines['tell.pull'] = 'Pull {key:stick.back}'; more.de.lines['tell.not_cleared'] = 'Something is not cleared'; more.de.names = { Rose: '{rose}' }; const t = speaks('de', { more: J(more) });
    assert.equal(t.show('goal', '1 left'), '1 left'); assert.equal(t.show('goal', 'From Moose Bar'), 'From Moose Bar'); assert.equal(t.show('tell', 'Full {throttle+}, then pull {stick.back}'), 'Pull {stick.back}'); assert.equal(t.show('tell', 'Not cleared: kitchen'), 'Something is not cleared'); assert.equal(t.show('end_line', 'Rose had surrendered.'), 'de<Rose had surrendered.>'); assert.equal(t.missing.size, 0);
  });
  test('a line of nothing but blanks leaves no gap: the original stands there', () => { const more: any = all('de'); more.de.lines['use.light'] = '  \n'; more.de.lines['goal.left'] = { one: ' ', other: 'x' }; const t = speaks('de', { more: J(more) }); assert.equal(t.show('use', 'Light'), 'Light'); assert.equal(t.show('goal', '3 left'), '3 left'); });
  test('a code that no browser knows is no language, and takes nobody else\'s away', () => {
    const odd = ['es_419', 'pt_BR', '_comment', 'my lang', 'x', 'de-', '123', '', 'deutsch-lang-x'], more = { ...Object.fromEntries(odd.map((k) => [k, marked('de')])), ...all('de', 'pt-BR') }, t = speaks(null, { more: J(more), browser: ['fr'] }); assert.deepEqual([...t.languages].sort(), ['de', 'en', 'pt-BR']); for (const l of t.languages) assert.ok(languageName(l));
    for (const k of odd) { const q = speaks(k, { more: J(more), saved: k }); assert.ok(['en', 'de', 'pt-BR'].includes(q.lang), `${k}: ${q.lang}`); assert.doesNotThrow(() => { q.show('goal', '3 left'); q.show('end_line', 'Top speed 12345 km/h'); q.show('goal', '4:35 PM'); q.month(3); languageName(k); }, k); }
    const own = speaks('de', { lines: J({ ...LINES, language: 'en_US' }) }); assert.equal(own.own, 'en'); assert.equal(own.show('use', 'Light'), 'de<Light>');
  });
  test('a code may say more than the language: its figures, its calendar, a part of one\'s own; it is called what the language is called', () => {
    const more = { 'ar-u-nu-latn': 'ar', 'en-US-u-nu-arab': 'en-US', 'de-x-du': 'de', 'th-TH-u-ca-buddhist-nu-thai': 'th-TH', 'zh-Hant-t-en': 'zh-Hant' }, codes = Object.keys(more), has = { more: J(Object.fromEntries(codes.map((k) => [k, marked('de')]))) }, t = speaks(null, has);
    assert.deepEqual([...t.languages], ['en', ...codes]); assert.deepEqual(t.languages.map(languageName), ['English', ...Object.values(more).map(languageName)]); assert.equal(languageName('de-x-du'), 'Deutsch');
    for (const k of codes) { const q = speaks(k, has); assert.equal(q.lang, k); assert.match(q.show('goal', '3 left'), /^de[.<]/, k); q.show('end_line', 'Top speed 12345 km/h'); q.show('goal', '4:35 PM'); q.month(3); q.weekday(1); } assert.match(speaks('ar-u-nu-latn', has).show('goal', '3 left'), /3/); assert.equal(speaks('ar', has).lang, 'ar-u-nu-latn', 'whoever wants Arabic has it');
  });
  test('names that every object has are no lines', () => { const t = speaks('de', { more: '{"de":{"lines":{}},"__proto__":{"lines":{"use.light":"x"}}}' }); assert.equal(t.show('use', 'Light'), 'Light'); assert.equal(speaks('constructor').lang, 'en'); });
});

describe('the three test languages', () => {
  test('accents and brackets, as wide as the line has room or two fifths longer, each paragraph by itself', () => {
    const t = speaks('en-XA'); assert.equal(t.show('use', 'Light'), '[Líght·····]'); assert.equal(width(t.show('use', 'Light')), 12); assert.equal(t.show('goal', '3 left'), '[3 léft ··]'); assert.equal(t.show('say', 'First.\nSecond.'), '[Fírst. ···]\n[Séçóñd. ···]'); assert.equal(t.show('tell', 'Full {throttle+}, then pull {stick.back}'), `[Fúll {throttle+}, théñ púll {stick.back} ${'·'.repeat(7)}]`);
    assert.equal(t.show('tell', 'Nobody wrote this down'), 'Nobody wrote this down', 'plain English on the screen is a line that is missing');
  });
  test('Chinese characters without spaces, and Arabic letters from right to left', () => {
    const zh = speaks('zh-XC'), ar = speaks('ar-XB'), t = 'Full {throttle+}, then pull {stick.back}'; assert.match(zh.show('tell', t), /^\p{Script=Han}+\{throttle\+\}，\p{Script=Han}+\{stick\.back\}$/u); assert.equal(zh.dir, 'ltr'); assert.match(ar.show('tell', t), /^\p{Script=Arabic}+ \{throttle\+\}, \p{Script=Arabic}+ \p{Script=Arabic}+ \{stick\.back\}$/u); assert.equal(ar.dir, 'rtl');
    assert.equal(ar.show('end_line', 'Top speed 200 km/h').includes('\u2068200\u2069'), true); assert.deepEqual([...FAKES], ['en-XA', 'zh-XC', 'ar-XB']);
  });
});

describe('texts that a game puts together', () => {
  test('with signs or a new row between them: every piece for itself, and all of them known, or it stays whole', () => {
    const t = speaks('de'); assert.equal(t.show('banner', 'kitchen - landing'), 'de<kitchen> - de<landing>'); assert.equal(t.show('note', 'Take care.\nkitchen, landing\n\nRose'), 'Take care.\nkitchen, landing\n\nRose'); assert.equal(t.show('note', 'kitchen\nkitchen, landing\n\nRose'), 'de<kitchen>\nde<kitchen>, de<landing>\n\nRose'); assert.equal(t.show('tell', '3 left / 2 dead | Light'), 'de.other<3 left> / de.other<2 dead> | de<Light>'); assert.equal(t.show('tell', 'Rose: Light'), 'Rose: de<Light>');
    const long = Array.from({ length: 30 }, (_, i) => (i % 2 ? 'kitchen' : 'landing')); assert.equal(t.show('tell', long.join(', ')), long.map((x) => `de<${x}>`).join(', ')); assert.equal(t.show('tell', `Not cleared: ${long.join(', ')}`), `de<Not cleared: ${long.map((x) => `de<${x}>`).join(', ')}>`); assert.equal(t.show('note', [...long, ...long].join('\n')), [...long, ...long].map((x) => `de<${x}>`).join('\n')); assert.equal(t.show('tell', [...long, 'nowhere'].join(', ')), [...long, 'nowhere'].join(', ')); const t0 = performance.now(); for (let i = 0; i < 40; i++) t.show('tell', `${long.join(', ')}, nowhere ${i}`); assert.ok(performance.now() - t0 < 400, 'and quickly');
    for (const x of ['kitchen and landing', 'kitchen - nowhere', 'Nobody - knows', 'kitchen landing']) assert.equal(t.show('tell', x), x);
  });
  test('with figures before or behind them', () => { const t = speaks('de'); assert.equal(t.show('tell', 'kitchen 7'), 'de<kitchen> 7'); assert.equal(t.show('tell', '2 / 3 kitchen'), '2 / 3 de<kitchen>'); assert.equal(t.show('tell', 'nowhere 7'), 'nowhere 7'); });
  test('and numbers it has written itself, 12,345, are numbers', () => { const t = speaks('de'); assert.equal(t.show('end_line', 'Top speed 12,345 km/h'), 'de<Top speed 12.345 km/h>'); assert.equal(t.show('end_line', 'Top speed 1,234,567.5 km/h'), 'de<Top speed 1.234.567,5 km/h>'); assert.equal(speaks('ru').show('goal', '12,341 left'), 'ru.one<12\u00a0341 left>'); assert.equal(speaks('ru').show('goal', '12,345 left'), 'ru.many<12\u00a0345 left>'); });
});

describe('names players have given themselves', () => {
  test('are shown as they were written: no line, though the game has one that reads the same, and no button', () => {
    const t = speaks('de'), [light, tag, rose, plain] = ['Light', '{interact} me', 'Rose', 'xX_fox'].map((n) => t.stranger(n)) as [string, string, string, string]; assert.equal(light, 'Light'); assert.equal(tag.replace(/\u2060/g, ''), '{interact} me'); assert.doesNotMatch(tag, NAMED, 'a brace opens no {tag}');
    assert.equal(t.show('who', light), 'Light'); assert.equal(t.show('use', 'Light'), 'de<Light>', 'the button is still a button'); assert.equal(t.show('end_line', `${light} had surrendered.`), 'de<Light had surrendered.>'); assert.equal(t.show('goal', t.line('From {place}', { place: 'kitchen' })), 'de<From de<kitchen>>'); assert.equal(t.show('end_line', `${tag} had surrendered.`), `de<${tag} had surrendered.>`); assert.equal(t.show('who', `${light}, ${plain}`), `Light, ${plain}`);
    assert.equal(t.show('caption_sub', `${light} 3 - 1 ${plain}`), `Light 3 - 1 ${plain}`); assert.equal(t.show('end_line', t.line('{name} had surrendered.', { name: light })), 'de<Light had surrendered.>'); void rose; assert.deepEqual([...t.missing.keys()], []); assert.equal(new Tongue().stranger('Ann'), 'Ann');
  });
});

describe('letters and words', () => {
  test('width counts whole letters, broad ones twice, tags nothing', () => { assert.equal(width('你好 {key:x}ab'), 7); assert.equal(width('é'.normalize('NFD')), 1); assert.equal(width('नमस्ते'), letters('नमस्ते').length); });
  test('what somebody reads, units as well, and what is only a figure or a button', () => { for (const t of ['No', '5 left', 'GOAL 30 m', 'не', '你好', 'KM/H', '330 PS', '+30 m', '12.5 s', '3h', '{gap} m', '58 M']) assert.equal(wordy(t), true, t); for (const t of ['12:45', '4:35 PM', '47%', '{interact}', 'N', '°', '', 'R80 B100', 'P 4', '3x', '- 7 -']) assert.equal(wordy(t), false, t); });
  test('a unit has a line like any word, beside a number and alone', () => {
    const lines = { 'gauge_label.kmh': 'KM/H', 'write.gap': '{gap} m', 'write.lead': '+{gap} m', 'end_line.top': 'Top speed {top} km/h' }, t = speaks('de', { lines: J({ ...LINES, lines }), more: J({ de: { by: 'nobody', lines: Object.fromEntries(Object.entries(lines).slice(0, 3).map(([id, l]) => [id, `de<${l}>`])) } }) });
    assert.deepEqual([t.show('gauge_label', 'KM/H'), t.show('write', '58 m'), t.show('write', '-7 m'), t.show('write', '+12000 m'), t.show('end_line', 'Top speed 204 km/h')], ['de<KM/H>', 'de<58 m>', 'de<-7 m>', 'de<+12.000 m>', 'Top speed 204 km/h']); assert.equal(t.missing.size, 0);
  });
  test('Chinese sets one comma between things and another between statements', () => {
    const lines = { 'word.petrol': 'petrol', 'word.cable': 'cable', 'end_line.out': '{count} brought out', 'end_line.dead': '{count} dead' }, t = speaks('zh-Hans', { lines: J({ ...LINES, lines }), more: J({ 'zh-Hans': { by: 'nobody', lines: { 'word.petrol': '汽油', 'word.cable': '电缆', 'end_line.out': '带出{count}人', 'end_line.dead': '死亡{count}人' } } }) });
    assert.equal(t.show('word', 'petrol, cable'), '汽油、电缆'); assert.equal(t.show('end_line', '5 brought out, 2 dead'), '带出5人，死亡2人');
  });
  test('behind a colon an action begins with a small letter, except in German; a name and an abbreviation stay as they are', () => {
    const lines = { 'engine.how.stick': 'Left thumb: {what}', 'action.move': 'Move', 'action.hud': 'Display' }, says = (l: string, move: string, hud: string): string[] => { const t = speaks(l, { lines: J({ ...LINES, lines }), more: J({ [l]: { by: 'nobody', lines: { 'engine.how.stick': 'Pouce : {what}', 'action.move': move, 'action.hud': hud } } }) }); return ['Move', 'Display'].map((w) => t.show('engine', t.line('Left thumb: {what}', { what: w }))); };
    assert.deepEqual(says('fr', 'Se déplacer', 'HUD'), ['Pouce : se déplacer', 'Pouce : HUD']); assert.deepEqual(says('de', 'Gehen', 'HUD')[0], 'Pouce : Gehen'); assert.equal(says('ja', '移動', 'HUD')[0], 'Pouce : 移動');
    const fr = speaks('fr', { more: J(all('fr')) }); assert.deepEqual([[2, false], [2, true], [9, false], [9, true]].map(([n, w]) => fr.month(n as number, w as boolean).toLowerCase()), ['mars', 'mars', 'oct', 'octobre']);
  });
  test('in Russian a word of one letter stays with the next one, and in Arabic a small one', () => {
    const t = speaks('ru', { lines: J({ ...LINES, lines: { 'say.x': 'He sits in the car.' } }), more: J({ ru: { by: 'nobody', lines: { 'say.x': 'И он сидит в машине, а я не сижу и с тобой.' } } }) }); assert.deepEqual(t.words(t.show('say', 'He sits in the car.')).map((w) => w.t), ['И\u00a0он', 'сидит', 'в\u00a0машине,', 'а\u00a0я\u00a0не\u00a0сижу', 'и\u00a0с\u00a0тобой.']);
    const ar = speaks('ar', { lines: J({ ...LINES, lines: { 'say.x': 'Side by side.' } }), more: J({ ar: { by: 'nobody', lines: { 'say.x': 'جنبًا إلى جنب.' } } }) }); assert.deepEqual(ar.words(ar.show('say', 'Side by side.')).map((w) => w.t), ['جنبًا', 'إلى\u00a0جنب.']);
  });
  test('a score is written in the digits of the language', () => {
    assert.deepEqual(['fr', 'bn', 'es-419'].map((l) => speaks(l, { more: J(all(l)) }).percent(0.854)), ['85\u202f%', '৮৫%', '85%'].map((x, i) => (i ? x : x.replace('\u202f', new Intl.NumberFormat('fr', { style: 'percent' }).format(0.85)[2]!)))); assert.equal(new Tongue().percent(0.854), '85%');
    assert.deepEqual(['ru', 'ja', 'fr'].map((l) => speaks(l, { more: J(all(l)) }).day(1996, 2, 9)), ['09.02.96', '96/02/09', '09/02/96']); assert.equal(new Tongue().day(1996, 2, 9), '02/09/96'); assert.deepEqual(['ru', 'ja', 'ar', 'bn'].map((l) => speaks(l, { more: J(all(l)) }).order), ['dmy', 'ymd', 'dmy', 'dmy']); assert.equal(new Tongue().order, 'mdy');
    assert.deepEqual([speaks('bn', { more: J(all('bn')) }).digits('+22%'), speaks('de', { more: J(all('de')) }).digits('+22%'), new Tongue().digits('437')], ['+২২%', '+22%', '437']);
    assert.deepEqual([speaks('bn', { more: J(all('bn')) }).figure('7380'), speaks('de', { more: J(all('de')) }).figure('12800'), speaks('bn', { more: J(all('bn')) }).figure('1:05.3 min'), new Tongue().figure('12800')], ['৭৩৮০', '12.800', '1:05.3 min', '12800']);
  });
  test('a name of a single letter is spelled as the list of names has it', () => {
    const t = speaks('ru', { lines: J({ ...LINES, names: ['G', 'TULLY'], lines: { 'draw.tully': 'TULLY' } }), more: J({ ru: { by: 'nobody', names: { G: 'ДЖ', TULLY: 'ТАЛЛИ' }, lines: { 'draw.tully': 'ТАЛЛИ' } } }) }); assert.deepEqual([t.show('draw', 'G'), t.show('draw', 'TULLY'), t.show('draw', 'X'), t.show('draw', '7')], ['ДЖ', 'ТАЛЛИ', 'X', '7']);
  });
  test('a Japanese row ends where a phrase does, and a figure stays with what it counts', () => {
    assert.ok(['免許証を拝見します。', '視聴者の皆様へ。', '無線機で呼べ。'].every((x) => speaks('ja', { more: J(all('ja')) }).words(x).some((w) => /免許証|視聴者|無線機/.test(w.t))), 'words of three characters are cut'); assert.ok(speaks('ja', { more: J(all('ja')) }).words('帰りはロブスター。').some((w) => w.t.includes('ロブスター')), 'a word in katakana is cut'); assert.ok(speaks('zh-Hans', { more: J(all('zh-Hans')) }).words('手都举起来了！你干了什么？').every((w, i) => !i || !/^[了的着过吗呢吧啊们儿]$/.test(w.t)), 'a particle stands alone');
    const zh = speaks('zh-Hans', { lines: J({ ...LINES, names: ['Port Alder'] }), more: J({ 'zh-Hans': { ...marked('zh-Hans'), names: { 'Port Alder': '奥尔德港' } } }) }); assert.ok(zh.words('这里是奥尔德港。').some((w) => w.t.includes('奥尔德港')), 'a name is torn'); assert.ok(zh.words('灯是你关的吗？').every((w) => w.t !== '吗？'));
    assert.ok(speaks('ja', { more: J(all('ja')) }).words('リストにお名前がありません。').some((w) => w.t.startsWith('お名前')), 'the polite お is parted from its word');
    const t = speaks('ja', { more: J(all('ja')) }), cuts = (x: string): string => t.words(x).map((w) => w.t).join('|'); for (const x of ['わかった！わかった！', 'コーヒーを沸かしといてくれ。', '手に持っているのはなんだ？', '五人と、26年間と、5時に来い。']) { const w = t.words(x).map((q) => q.t); assert.ok(w.length > 1, x); assert.equal(w.join(''), x); for (let i = 1; i < w.length; i++) assert.ok(!/^[\u3041-\u309f\u30fc]/.test(w[i]!) || /[\p{P}\p{S}]$/u.test(w[i - 1]!), cuts(x)); assert.ok(!/\d\|/.test(cuts(x)), cuts(x)); assert.ok(Math.max(...w.map((q) => q.length)) <= 13, cuts(x)); }
  });
  test('a word in a blank for what a button does finds the line of that button, and never one that only the dev mode says', () => {
    const lines = { 'dev.free.move': 'Move', 'engine.set.detail_light': 'Light', 'action.move': 'Move', 'action.light': 'Light', 'engine.thumb': 'Left thumb: {what}', 'engine.swap': 'Swapped with {action}.', 'engine.shows': 'Shows {part}' }, de = { 'engine.set.detail_light': 'leicht', 'action.move': 'Gehen', 'action.light': 'Lampe', 'engine.thumb': 'Linker Daumen: {what}', 'engine.swap': 'Getauscht mit {action}.', 'engine.shows': 'Zeigt {part}' }, t = speaks('de', { lines: J({ ...LINES, lines }), more: J({ de: { by: 'nobody', lines: de } }) });
    assert.deepEqual(['Left thumb: Move', 'Left thumb: Light', 'Swapped with Light.', 'Shows Move'].map((x) => t.show('engine', x)), ['Linker Daumen: Gehen', 'Linker Daumen: Lampe', 'Getauscht mit Lampe.', 'Zeigt Gehen']); assert.equal(t.show('engine', 'Light'), 'leicht');
    const hindi = speaks('hi', { lines: J({ ...LINES, lines: { 'tell.recorder': "Owen's recorder", 'checkpoint.recorder': "Owen's recorder", 'engine.from': 'From {place}', 'plane.cause.wing': 'the left wing hit a tree' } }), more: J({ hi: { by: 'nobody', lines: { 'tell.recorder': 'ओवन का रिकॉर्डर', 'checkpoint.recorder': 'ओवन के रिकॉर्डर', 'engine.from': '{place} से', 'plane.cause.wing': 'बायाँ पंख पेड़ से टकराया' } } }) });
    assert.equal(hindi.show('engine', "From Owen's recorder"), 'ओवन के रिकॉर्डर से'); assert.equal(hindi.show('end_line', 'The left wing hit a tree.'), 'बायाँ पंख पेड़ से टकराया।'); for (let n = 0; n < 12; n++) assert.ok(!/[.\u0970]$/.test(hindi.month(n)), hindi.month(n));
  });
  test('a row never ends before a French question mark or inside French quotation marks, and a name stands before speech as that language has it', () => {
    const t = new Tongue(); assert.deepEqual(t.words("la lumière l'attire\u202f? «\u00a0Non\u00a0» dit  Sam\u00a0: viens").map((w) => w.t), ['la', 'lumière', "l'attire\u202f?", '«\u00a0Non\u00a0»', 'dit', 'Sam\u00a0:', 'viens']);
    for (const [lang, colon] of [['fr', '\u00a0: '], ['ja', '：'], ['zh-Hans', '：'], ['de', ': '], ['ar', ': ']] as const) assert.equal(speaks(lang, { more: J(all(lang)) }).colon, colon, lang); assert.equal(new Tongue().colon, ': ');
  });
  test('text is broken where words end, also where nobody writes spaces; signs stay with the word before', () => {
    const t = speaks('zh-Hans'), back = (x: string): string => t.words(x).map((w, i, l) => w.t + (i < l.length - 1 ? w.gap : '')).join(''); assert.deepEqual(new Tongue().words('Take the  notebook.'), [{ t: 'Take', gap: ' ' }, { t: 'the', gap: ' ' }, { t: 'notebook.', gap: ' ' }]);
    const w = t.words('找到那三卷胶片，别看它。Hi8 tape').map((x) => x.t); assert.ok(w.length > 5); assert.ok(w.every((x) => !/^[，。]/.test(x)), w.join('|')); assert.equal(back('找到那三卷胶片，别看它。Hi8 tape'), '找到那三卷胶片，别看它。Hi8 tape'); assert.ok(t.words('他说「不要看」。').every((x) => !/「$/.test(x.t)));
  });
});

describe('copies of a game', () => {
  test('send each other which line it is, never a sentence', () => {
    const a = speaks('de'), b = speaks('ru'); for (const x of ['3 left', 'Not cleared: kitchen, landing', '1 brought out alive, 5 dead', 'The left wing hit a tree.']) { const sent = J(a.find('goal', x)); assert.ok(!/ left|kitchen,|brought| hit |a tree/.test(sent), sent); assert.match(b.fill(JSON.parse(sent)), /ru[.<]/i); }
    assert.equal(b.fill({ id: 'no.such.line', values: {} }), 'no.such.line');
  });
});
