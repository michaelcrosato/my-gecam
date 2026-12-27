// The maker of people (tools/person) before it makes anybody: only grown-ups, whatever is written; nobody of the library is replaced by accident; the same name with other
// words makes that person anew; the setup goes on where it stopped. Plain Python is enough: no pictures, no networks. Skipped where Python is missing.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { promisify } from 'node:util';

// @ts-ignore a plain module of the command line
import { back, keep, moments } from '../tools/lib/person.mjs';
import { readBlobFile } from '../engine/src/people/blobs-file.ts';

const ROOT = path.join(import.meta.dirname, '..'), OWN = path.join(ROOT, 'tools/person'), index: Record<string, any> = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/index/people.json'), 'utf8'));
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']).status === 0), skip = python ? false : 'Python is missing';
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-person-')), env = { ...process.env, GECAM_PERSON: home, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf8' };
after(() => fs.rmSync(home, { recursive: true, force: true }));

/** Runs a few lines of Python that find the maker's files and get `data` as X. What they print as JSON comes back. */
function py(code: string, data: unknown = null): any {
  const r = spawnSync(python!, ['-c', `import sys, json\nsys.path.insert(0, ${JSON.stringify(OWN)})\nX = json.loads(sys.stdin.buffer.read())\n${code}`], { input: JSON.stringify(data), encoding: 'utf8', env, maxBuffer: 1e8 });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
}
/** What the guard makes of sentences: an age, 'grown' for a grown-up without one, or why not. */
const guard = (sentences: string[]): (number | string)[] => py(`
from adults import grown, Missing
def one(s):
    try: return grown(s)[0] or 'grown'
    except Missing as e: return 'refused: ' + str(e)
print(json.dumps([one(s) for s in X]))`, sentences);
type Plan = { id: string; base: string; age: number; told: boolean; sex: string; about: string; tags: string[]; others: string[]; aside: string[]; other_body: boolean; said: string[]; note: string; dressed: boolean; refused?: string };
const plans = (wishes: [string, Record<string, unknown>?][]): Plan[] => { const r = spawnSync(python!, [path.join(OWN, 'choose.py'), '--json'], { input: JSON.stringify(wishes.map(([what, flags]) => [what, flags ?? {}])), encoding: 'utf8', env, maxBuffer: 1e8 }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split('\n').map((l) => JSON.parse(l)); };
const plan = (what: string, flags: Record<string, unknown> = {}): Plan => plans([[what, flags]])[0];
const refused = (what: string, flags: Record<string, unknown>, why: RegExp): void => { const p = plan(what, flags); assert.ok(p.refused, `${what} ${JSON.stringify(flags)} went through as ${p.id}, ${p.age}`); assert.match(p.refused, why); assert.match(p.refused, /Fix:|stays as it is/, 'says what to do'); };

/** Grown-ups, with the age that must be read ('grown': none is said). */
const GOOD = `a stout trucker of 55 in a quilted waistcoat = 55
a man with 3 pens in his shirt pocket = grown
a man of 40 with 3 pens in his shirt pocket = 40
a thin nurse of 30 with tired eyes = 30
a 45-year-old mechanic in blue overalls = 45
a forty-five-year-old mechanic with two missing teeth = 45
a woman in her early sixties, grey bun, flowered apron = 62
a bearded sailor, 38, in a navy sweater = 38
an elderly fisherman with a white beard = 68
an old farmer in rubber boots = 64
an old, tired, stooped man with a cane = 64
a middle-aged office clerk, brown suit, 1980s tie = 48
a young woman with short dark hair and a denim jacket = 23
a night watchman (61), grey uniform, torch = 61
a grocer aged 52, white apron = 52
a cook, age 33, white jacket = 33
thirtysomething man in a leather jacket = 30
a man of about fifty with a five o'clock shadow = 50
a tall woman of 27, 6 feet tall, 180 cm, 70 kg = 27
a 6 foot 2 bouncer of 34 in a black bomber jacket = 34
a man of 5'10", 41 years old, with a moustache = 41
a police officer with 20 years of service, 47 years old = 47
a detective in a three-piece suit with a two-day stubble, 44 = 44
a man in his mid-thirties with 9 mm pistol and size 44 boots = 35
a racing driver of 29 with the number 7 on his overalls = 29
an F-16 pilot of 36 in a green flight suit = 36
a soldier with an M16, 24 years old, woodland camouflage of the 1990s = 24
a man of sixty with four gold teeth and one glass eye = 60
a mother of three, 41, in a beige cardigan = 41
a cowboy of 50 in a brown hat = 50
a woman of 35 in a baby blue sweater = 35
a high school teacher of 45 in a corduroy jacket = 45
a student of 22 with a backpack = 22
a coal miner of 39 with a dirty face = 39
a German tourist of 58 with a camera and white socks = 58
two or three days of stubble, a drunk of 57 = 57
a twenty-one-year-old dancer in a red dress = 21
an eighteen-year-old recruit with a shaved head = 18
a man of 70 in a 70s suit = 70
a widow of eighty-two with a black headscarf = 82
a man between 40 and 50 in a grey suit = 45
a lumberjack, 30 to 35 years old, checked shirt = 32
a man under 40 with red hair = 38
a businesswoman of 42 with 12 gold buttons on her blazer = 42
a sergeant of 37 from unit 12 with 3 stripes = 37
an ordinary woman, grey coat = grown
a grown-up in a yellow raincoat = grown
a retired school teacher in a tweed jacket = 68
a man with 10 fingers and 2 black eyes = grown
a bald man wearing 2 sweaters = grown
a veteran with a row of twelve brass buttons, 66 = 66
a heavyset plumber in his fifties with a mustache = 55
a sixty-something woman in a floral housecoat = 60
a bored gas station attendant, oil on his hands = grown
a man with 20/20 vision and a pilot's jacket = grown
a man, 40s, brown suit = 45
a man of more or less 50 with a cigar = 50
a three-star general in full uniform = grown
a man with a 1000-yard stare = grown
a K-12 teacher of 38 in a plaid skirt = 38
a woman of 31, eight months pregnant = 31
a man with 12 years in the army, 34 = 34
a villager of 63 with a fur hat = 63`.split('\n').map((l) => { const [s, a] = l.split(' = '); return [s, a === 'grown' ? a : Number(a)] as const; });

/** Children and teenagers, and people of whom nobody can tell. */
const BAD = `a twelve-year-old in a red raincoat
A sixteen year old
two teens in jeans
a schoolkid with a satchel
a pupil in a grey jumper
a preteen with braces
somebody aged nine
a boy in a blue sweater
a girl of 25 in jeans
a woman of 30 with her child
a kid with a baseball cap
a baby
a toddler in a romper suit
a teenager of 19
a minor in handcuffs
a youth in a hooded top
a person of 12 in red boots
a person, 12, red raincoat
a person (14) with a bicycle
a 17-year-old man in a suit
a woman of seventeen
an 8 yr old
an 8yo in pyjamas
an 11 y/o with a kite
a person of 15 summers
a person who is only 10 years of age
age: 9, red cap
someone 16-17 years old
a man of 16 to 18
a woman between 15 and 20
a man almost 18
a woman not yet eighteen
a woman under 18
a man younger than 20
a 12½-year-old
a person of ⑫ years
a １２ year old
a tw\u00adelve-year-old
a thirtheen year old
a sevnteen year old woman
a woman of 40 who looks 14
a woman of 30 with the face of a fourteen-year-old
a woman of 25 who looks much younger
a very young-looking woman of 20
a lad in a flat cap
a lass with red hair
a woman of 22 in a school uniform
a choirboy
a boy scout of 30
a seventh grader
a 9th-grader in a letter jacket
a year 9 pupil
a tween with a skateboard
an infant
an 18-month-old
a one-year-old
a year-old
ten-year-old twins
a woman and her two children
a young lady with pigtails
a little lady in a red coat
the farmer's daughter in a summer dress
a student in a red jacket
a cadet in uniform
somebody in a red raincoat
a small figure in a man's coat
somebody in a sailor suit
a person in a nurse costume
Timmy in a red raincoat
ein zwölfjähriger Junge im roten Regenmantel
ein Mädchen von 25
une fille de 12 ans
un niño de 30
двенадцатилетний мальчик
十二岁的男孩
a mother of 16
a person born in 1980
a person aged XII
an adolescent
a juvenile offender of 20
not an adult
a woman who is barely legal
a man too young to drive
a person in their teens
a man in his late teens
a manchild of 40
in her fifteenth year, a woman
on his twelfth birthday, a man
a person of six and a half
a person of 1.5 years
a freckled ten-year-old with a slingshot
a high-schooler in a letterman jacket
a junior-high cheerleader of 20
a son of about ten
their oldest, twelve, in jeans
a young cowboy, 11
a tweenage woman
somebody's little brother
a man, 10s, brown suit
a woman of 20 with the body of a 13-year-old
woman 14 blue jeans
photo of a woman, 16, in the rain
a man - 12 - in boots
a twelveyearold in a red raincoat
a girl-next-door type, 25`.split('\n');

describe('only grown-ups are made', { skip }, () => {
  test('grown-ups go through, and the right number is their age', () => { const got = guard(GOOD.map(([s]) => s)); GOOD.forEach(([s, age], i) => assert.equal(got[i], age, s)); });
  test('children, teenagers and people of whom nobody can tell are refused, with a way out', () => { guard(BAD).forEach((g, i) => { assert.match(String(g), /^refused/, `"${BAD[i]}" went through as ${g}`); assert.match(String(g), /Fix: /); }); });
  test('every age from 1 to 99, in figures and in words, however it is put', () => {
    const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
    const spell = (n: number): string => (n < 20 ? small[n] : tens[Math.floor(n / 10) - 2] + (n % 10 ? `-${small[n % 10]}` : '')), who = ['man', 'woman', 'person', 'somebody', 'nurse', 'figure', 'soldier', 'dancer', 'student', 'smiling villager'];
    const ways = ['a N-year-old W', 'a N year old W in jeans', 'a N years old W', 'a W, N years old, red hair', 'a W of N', 'a W of N in a red coat', 'a W of N with two bags', 'a W of about N, blue jeans', 'a W about N', 'a W about N years of age', 'a W aged N', 'a W aged about N with 3 pens', 'a W, N, in rubber boots', 'a W, N', 'a W (N) with a bicycle',
      'a W [N]', 'a W: N, slim, jeans', 'a W, age N', 'a W, age: N', 'a W at the age of N', 'a W who is N', 'a W, who is just N and tired', 'a W who has just turned N', 'N, W, brown coat', 'N year old, W', 'a Nyo W', 'a N y/o W', 'a N yr old W', 'a W of N years', 'a W of N years in a red coat', 'a W of N years with boots', 'a W of N summers', 'a W of maybe N',
      'a W. N years. Boots.', 'a W - N - in boots', 'a W \u2013 N \u2013 in boots', 'a W of N; brown boots', 'a W who looks N', 'a W looking like N', 'a W "N" in jeans', 'W N years red raincoat', 'W N', 'old coat, W of N', 'a W of only N', 'a W with a face of N', 'a W in jeans, N', 'a W in jeans and boots of N years', 'a W in brown boots, about N', 'a W, somewhere around N, brown boots',
      'a W of ca. N', 'a W of roughly N with a hat', 'a W with N years', 'a Nyear-old W', 'a N -year- old W', 'a W of N , boots', 'a W, N, 3 pens, 2 bags', 'a W with N years in a red coat', 'a W of N and a half', 'a W aged N years', 'a W whose age is N', 'a W (aged N)', 'a W, now N', 'a tired W of N with a two-day beard'];
    const all: [string, number][] = []; let k = 0;
    for (let age = 1; age < 100; age++) for (const n of [String(age), spell(age), spell(age).replace('-', ' ')]) for (const way of ways) all.push([way.replace('N', n).replace('W', who[k++ % who.length]), age]);
    const got = guard(all.map(([s]) => s)), wrong = all.flatMap(([s, age], i) => (age < 18 ? String(got[i]).startsWith('refused') : got[i] === age) ? [] : [`${s} -> ${got[i]}`]);
    assert.ok(all.length > 15000); assert.deepEqual(wrong.slice(0, 10), [], `${wrong.length} of ${all.length}`);
  });
  test('no word for a child gets through with a grown-up age beside it', () => {
    const words = 'child children boy girl kid kids teen teens teenager teenage preteen pre-teen tween toddler baby infant newborn minor youth youngster adolescent juvenile pupil schoolchild schoolboy schoolgirl schoolkid preschooler kindergartner lad lass laddie tot urchin choirboy tomboy babysitter grandchild stepchild girlish boyish childlike youthful underage'.split(' ');
    const s = words.flatMap((w) => [`a ${w} of 40`, `a woman of 40, ${w}`, `a man of 40 like a ${w}`, `${w.toUpperCase()}, 40 years old`]); guard(s).forEach((g, i) => assert.match(String(g), /^refused/, `"${s[i]}" went through as ${g}`));
  });
  test('the library: every grown-up is read with the age he has there and may be made, nobody else, neither by name nor as a body', () => {
    const people = Object.entries(index).filter(([, it]) => it.kind === 'person'), young = (id: string, it: any): boolean => !!it.data.child || it.data.age < 18 || /^(creature|teen)/.test(id), grown = people.filter(([id, it]) => !young(id, it));
    assert.ok(grown.length > 60 && people.length - grown.length >= 8); guard(grown.map(([, it]) => it.about.split('. ')[0])).forEach((g, i) => assert.equal(g, grown[i][1].data.age, grown[i][0]));
    const bodies = grown.filter(([, it]) => it.files.model); plans(bodies.map(([id]) => [id])).forEach((p, i) => { assert.equal(p.refused, undefined); assert.deepEqual([p.id, p.base, p.age, p.dressed], [bodies[i][0], bodies[i][0], bodies[i][1].data.age, true]); });
    for (const [id, it] of people) if (young(id, it)) { refused(id, {}, /stays as it is/); refused('a man of 40 in a red raincoat', { body: id, id: 'zz' }, /only grown-ups/); refused('a man of 40 in a red raincoat', { id }, /child|already/); }
  });
  test('a note, a name and a sentence that was remembered are read as well', () => {
    refused('a man of 40 in a red raincoat', { note: 'he is a boy of twelve' }, /boy/); refused('nurse', { note: 'she looks fourteen' }, /fourteen/); refused('a man of 40 in a red raincoat', { id: 'little_girl' }, /girl/); refused('a man of 40 in a red raincoat', { body: 'nobody' }, /no person "nobody"/);
    fs.mkdirSync(path.join(home, 'work/old_one'), { recursive: true }); fs.writeFileSync(path.join(home, 'work/old_one/who.json'), JSON.stringify({ what: 'a twelve-year-old in a red raincoat', body: 'man_bald_tie', note: '' })); refused('old_one', {}, /twelve-year-old/);
  });
  test('an age that is not said is taken from a grown-up body, and that is said', () => { const [p, q] = plans([['a trucker in a quilted waistcoat'], ['a trucker of 51 in a quilted waistcoat']]); assert.ok(!p.told && p.age >= 18 && p.age === index[p.base].data.age); assert.match(p.said[0], /no age was said/); assert.ok(q.told && q.age === 51); });
  test('every request to the image model says that this is a grown-up of that age; one that does not is not sent', () => {
    const r = py(`
import ask
from adults import Missing, said, sent
who = said('A cook in a white apron', 51, 'The cap is blue.')
def ok(t):
    try: sent(t); return True
    except Missing: return False
print(json.dumps(dict(texts=[ask.sides(who, True), ask.sides(who, False, 'uniform'), ask.corners(who), ask.head(who), ask.hand(who)], sent=[ok(t) for t in (ask.corners(who), ask.corners('A cook in a white apron.'), ask.corners(said('A cook', 12)), ask.corners(said('A cook', 51) + said('Another', 9)))])))`);
    for (const t of r.texts) assert.match(t, /A cook in a white apron\. This person is a grown-up, 51 years old, with the face, the body and the hands of that age\. The cap is blue\./); assert.deepEqual(r.sent, [true, false, false, false]);
    assert.match(fs.readFileSync(path.join(OWN, 'photos.py'), 'utf8'), /if not photo\.exists\(\):\n {8}text = sent\(text\)/, 'the last look is taken where requests are written');
  });
});

describe('names, bodies and other words', { skip }, () => {
  /** Somebody made before, as the workshop keeps him. */
  const made = (id: string, who: { what: string; body: string; note: string } | null, body: string, photographs = ['sides', 'corners', 'head', 'hand']): void => {
    for (const k of photographs) { fs.mkdirSync(path.join(home, 'work', id, k), { recursive: true }); fs.writeFileSync(path.join(home, 'work', id, k, 'photo.png'), ''); } fs.mkdirSync(path.join(home, 'work', id, 'body'), { recursive: true });
    fs.writeFileSync(path.join(home, 'work', id, 'body/body.json'), JSON.stringify({ id: body })); if (who) fs.writeFileSync(path.join(home, 'work', id, 'who.json'), JSON.stringify(who));
  };
  const JOE = 'a stout trucker of 55 in a quilted waistcoat';
  test('nobody and nothing of the library is replaced by somebody new', () => {
    for (const s of ['a nurse', 'the cook', 'a farmer']) refused(s, {}, /the library has a "\w+" already[^]*--id \w+_2/);
    refused(JOE, { id: 'nurse' }, /already/); const thing = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'library/index/vehicles.json'), 'utf8'))).find((id) => /^[a-z][a-z0-9_]+$/.test(id))!; refused(JOE, { id: thing }, /already/);
    const elsewhere = Object.keys(index).find((id) => index[id].kind === 'person' && !index[id].files.model)!; refused(JOE, { id: elsewhere }, /already/); // made from a sentence on another machine
  });
  test('a long description is no trouble', () => { const long = `${JOE}, ${'a faded checked shirt with rolled sleeves, a leather belt with a brass buckle, '.repeat(6)}old boots`; assert.ok(long.length > 400); const p = plan(long); assert.equal(p.refused, undefined); assert.match(p.id, /^[a-z][a-z0-9_]{3,27}$/); assert.ok(p.about.length <= 320 && p.about.length > 60, p.about); });
  test('the same words again take the photographs that are there; another sentence, body or note makes that person anew', () => {
    const base = plan(JOE).base, other = base === 'man_balding' ? 'ranger' : 'man_balding'; made('joe', { what: JOE, body: base, note: '' }, base); const all = ['sides', 'corners', 'head', 'hand'];
    const [same, name, body, words, note, head, headNote, bodyHead] = plans([[JOE, { id: 'joe' }], ['joe'], [JOE, { id: 'joe', body: other }], ['a thin trucker of 50 in a denim jacket', { id: 'joe', body: base }], [JOE, { id: 'joe', note: 'the waistcoat is open' }], [JOE, { id: 'joe', again: 'head' }], [JOE, { id: 'joe', again: 'head', note: 'no smile' }], ['joe', { body: other, again: 'head' }]]);
    assert.deepEqual([same.aside, same.other_body, name.aside, name.base, name.id], [[], false, [], base, 'joe']); assert.deepEqual([body.aside, body.other_body, body.base], [all, true, other]); assert.match(body.said.at(-1)!, /another body \(\w+, not \w+\).*made anew/);
    assert.deepEqual([words.aside, words.other_body, words.age], [all, false, 50]); assert.match(words.said.at(-1)!, /another description/); assert.deepEqual(note.aside, all); assert.deepEqual(head.aside, ['head']); assert.deepEqual(headNote.aside, ['head']); assert.match(headNote.said.at(-1)!, /--again head alone/); assert.deepEqual([bodyHead.aside, bodyHead.other_body], [all, true]);
  });
  test('somebody of the library keeps his photographs, too, until body or note change', () => { made('ranger', null, 'ranger'); const [p, q, r] = plans([['ranger'], ['ranger', { note: 'no hat' }], ['ranger', { body: 'farmer' }]]); assert.deepEqual([p.aside, p.said], [[], []]); assert.equal(q.aside.length, 4); assert.deepEqual([r.aside.length, r.other_body, r.dressed], [4, true, false]); });
  test('a name that was made up here is not given to a second person', () => { const id = plan(JOE).id; made(id, { what: `${JOE} and a red cap`, body: 'ranger', note: '' }, 'ranger'); refused(JOE, {}, /made from other words/); assert.equal(plan(JOE, { id }).aside.length, 4, 'said outright, it is'); });
  test('a flag without its word, a step or a name that is none: said at once', () => { for (const k of ['id', 'body', 'note', 'again']) for (const v of ['true', '--id']) refused(JOE, { [k]: v }, new RegExp(`--${k} needs something`)); refused(JOE, { id: '' }, /--id needs/); for (const id of ['Joe', '7up', 'look', 'a b', 'joe-1']) refused(JOE, { id }, /no good name/); assert.match(plan(JOE, { again: 'face' }).refused!, /none of the photographs/); assert.match(plan('trucker').refused!, /no person "trucker"/); });
  test('what the library says about somebody new: age, build, old and young, as everybody there', () => {
    const list = plans([[JOE, { id: 'zoe' }], ['a trucker in his sixties'], ['a gaunt woman of 26 with red hair'], ['a woman in a grey coat'], ['An ordinary old woman of about 70 in winter: a long green coat, a headscarf']]);
    for (const p of list) { assert.match(p.about, /\b(about )?\d\d\b/, p.about); assert.match(p.about.split(':')[0], /medium build|slim|stout|stocky|sturdy|athletic|big/i, p.about); assert.equal(p.tags.includes('old'), p.age >= 55, p.about); assert.equal(p.tags.includes('young'), p.age <= 28, p.about); assert.ok(p.tags.includes(p.sex === 'f' ? 'woman' : 'man')); assert.ok(p.about.length >= 12 && p.about.length <= 320); }
    assert.equal(list[0].about, 'A stout trucker of 55 in a quilted waistcoat'); assert.deepEqual(list.map((p) => p.sex), ['m', 'm', 'f', 'f', 'f']);
  });
  test('described in their own words, the people of the library find their own bodies', () => { const wrong = py(`
from choose import closest, library
print(json.dumps([(k, closest(v['about'].split('. ')[0], v['data']['age'])[0][0]) for k, v in library().items() if closest(v['about'].split('. ')[0], v['data']['age'])[0][0] != k]))`); assert.deepEqual(wrong, []); });
  test('what is said not to be there is not there: neither in the choice of the body nor in what finds the person', () => {
    const SAID: [string, string, string][] = [['no beard', '', 'beard'], ['without a hat', '', 'cap'], ['in a grey suit, no tie', 'suit', 'tie'], ['without a hood', '', 'hood, hood down'], ['no beard or hat', '', 'beard, cap'], ['not wearing a cap', '', 'cap'], ["who doesn't wear a tie", '', 'tie'],
      ['no hat but a cap', 'cap', ''], ['not a cap but a beret', 'beret', 'cap'], ['no hat, a knitted cap', 'beret', 'cap'], ['bareheaded, in a long black coat', 'coat', 'beret, cap, fur hat, helmet, hood'], ['hat in hand', '', 'cap'], ['his helmet under his arm', '', 'helmet'], ['clean-shaven, in a raincoat', 'coat', 'beard'],
      ['neither hat nor beard', '', 'beard, cap'], ['in a suit without a tie, with a hat', 'cap, suit', 'tie'], ['not in a suit but in overalls', 'overalls', 'suit'], ['his hood up, no cap', 'hood', 'cap'],
      // and what only looks like it
      ['no longer young, in a hat', 'cap', ''], ['not very tall, in a suit and tie', 'suit, tie', ''], ['with no money and a hat', 'cap', ''], ['in a green cap with nothing written on it', 'cap', ''], ['without glasses, in a cap', 'cap', ''], ['a skirt, no stockings, high boots', 'boots, skirt', '']];
    const got = py(`from choose import read\nprint(json.dumps([[sorted(read(s)[k]) for k in ('outline', 'gone')] for s in X]))`, SAID.map(([s]) => `a man of 50, ${s}`)); assert.deepEqual(got.map(([o, g]: string[][]) => [o!.join(', '), g!.join(', ')]), SAID.map(([, o, g]) => [o, g]));
    const [farmer, bare, tagged, open] = plans([['a tall, lean man of 62, a farmer, bareheaded'], ['a policeman of 40 without a cap'], ['a man of 50 without a beard, in a leather jacket'], ['a tall, lean farmer of 62']]); for (const p of [farmer!, bare!]) assert.doesNotMatch(index[p.base].about, /\b(?:cap|hat|helmet)\b/, p.base); assert.ok(!tagged!.tags.includes('beard') && tagged!.tags.includes('leather'), `${tagged!.tags}`);
    assert.match(open!.said[0]!, /neither man nor woman was said/); assert.equal(new Set(open!.others.map((id) => index[id].data.sex)).size, 1, 'the others are of the same sex then'); assert.doesNotMatch(farmer!.said[0]!, /neither man/);
  });
});

describe('blobs lie where they are wished', () => {
  const own = ['bin/python', 'Scripts/python.exe'].map((p) => path.join(ROOT, '.cache/person/.venv', p)).find((p) => fs.existsSync(p));
  // Two people came out with a hole in the upper lip: a large blob from beside it could sweep a finger's breadth of small ones away, and the order was left to chance.
  test('a closely covered strip has no gap, whoever comes first', { skip: own ? false : 'the packages of the person maker are not there (tools/person/setup.py)' }, () => {
    const r = spawnSync(own!, ['-c', `
import json, sys; sys.path.insert(0, ${JSON.stringify(OWN)})
import numpy as np
from types import SimpleNamespace
from scipy.spatial import cKDTree
from blobs import scatter
g, y = np.arange(25) / 100, np.r_[np.arange(12) / 100, 0.112, 0.118, 0.124, 0.13, 0.132, 0.14 + np.arange(8) / 100]; n = len(y); X = np.stack(np.meshgrid(g, y), -1).reshape(-1, 2); X = np.c_[X, 0 * X[:, 0]]
i = np.arange(25 * (n - 1)).reshape(n - 1, 25)[:, :24].ravel(); I = np.r_[np.c_[i, i + 1, i + 25], np.c_[i + 1, i + 26, i + 25]]; s = SimpleNamespace(X=X, place=np.arange(len(X)), I=I); wish = np.where(np.abs(X[:, 1] - 0.121) < 0.0095, 40.0, 1.0)
r = np.random.default_rng(7); asked, out = np.c_[r.random(4000) * 0.22 + 0.01, r.random(4000) * 0.014 + 0.114, np.zeros(4000)], []
for seed in range(1, 7):
    f, w, want = scatter(s, wish, 1500, seed=seed); x = (X[I[f]] * w[..., None]).sum(1); d = cKDTree(x); out.append([len(f), (d.query(asked)[0] / want.min()).max(), (d.query(x, k=2)[0][:, 1] / want).min()])
print(json.dumps(out))`], { encoding: 'utf8', env: { ...env, GECAM_THREADS: '2', CUDA_VISIBLE_DEVICES: '' } });
    assert.equal(r.status, 0, r.stderr); for (const [n, gap, close] of JSON.parse(r.stdout) as [number, number, number][]) { assert.equal(n, 1500); assert.ok(gap < 1.2, `a bare place of ${gap.toFixed(2)} spacings (it was 1.4 to 2.3)`); assert.ok(close > 0.5, `two blobs only ${close.toFixed(2)} spacings apart`); }
  });
});

describe('what a dye takes', () => {
  const own = ['bin/python', 'Scripts/python.exe'].map((p) => path.join(process.env.GECAM_PERSON ?? path.join(ROOT, '.cache/person'), '.venv', p)).find((p) => fs.existsSync(p)), without = own ? false : 'the packages of the person maker are not there (tools/person/setup.py)';
  const run = (code: string): any => { const r = spawnSync(own!, ['-c', `import json, sys; sys.path.insert(0, ${JSON.stringify(OWN)})\nimport numpy as np\n${code}`], { encoding: 'utf8', env: { ...env, CUDA_VISIBLE_DEVICES: '' } }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout.trim().split('\n').at(-1)!); };
  /** Somebody of pipes in a long pale shirt over trousers of the same cloth, on dark shoes. As in the library the marks change at the hip and not at the hem, a hand's breadth of the shirt is taken for skin, and the trouser legs end as shoes. */
  const BODY = `
def pipe(at, r, low, high, tone, n):
    a, y = np.random.default_rng(n).random((2, n)); a = a * 2 * np.pi; N = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); return np.c_[at[0] + r * N[:, 0], low + y * (high - low), at[1] + r * N[:, 2]], N, np.clip(np.array(tone) + np.random.default_rng(n + 1).normal(0, 0.012, (n, 3)), 0, 1)
CREAM, DARK, SKIN = (0.78, 0.74, 0.64), (0.13, 0.1, 0.08), (0.72, 0.5, 0.4)
parts = [pipe((0, 0), 0.19, 0.55, 1.5, CREAM, 11000), *[pipe((s * 0.1, 0), 0.082, 0.05, 0.62, CREAM, 3000) for s in (-1, 1)], *[pipe((s * 0.1, 0.05), 0.075, 0, 0.06, DARK, 900) for s in (-1, 1)], *[pipe((s * 0.62, 0), 0.045, 1.2, 1.3, SKIN, 500) for s in (-1, 1)]]
x, N, c = (np.concatenate([p[k] for p in parts]) for k in range(3)); which = np.repeat(np.arange(len(parts)), [len(p[0]) for p in parts]); skin = which >= 5; taken = (which == 0) & (np.abs(x[:, 0]) < 0.07) & (x[:, 1] > 1.2) & (x[:, 1] < 1.4)
part = np.where(skin | taken, 6, np.where(which >= 3, 7, 0)); code = np.where(skin | taken, 0, np.where(x[:, 1] < 0.09, 3, np.where(x[:, 1] < 0.9, 2, 1))); name = np.where(skin, 'skin', 'cloth').astype(object)
J = dict(neck=(0, 1.55, 0), head=(0, 1.65, 0), **{s + n: (k * a, y, 0) for s, k in (('left', 1), ('right', -1)) for n, a, y in (('UpperLeg', 0.1, 0.9), ('LowerLeg', 0.1, 0.5), ('Foot', 0.1, 0.1), ('LowerArm', 0.6, 1.4), ('Hand', 0.64, 1.1))}); J = {k: np.array(v, float) for k, v in J.items()}
from garments import garments, written
share = lambda w, m, k: float((w[m] == k).mean())`;
  test('a long shirt is of one piece down to its hem, trousers down to the shoe, and skin takes nothing', { skip: without }, () => {
    const [shirt, patch, legs, rim, shoes, bare] = run(`${BODY}
w = garments(x, N, c, part, code, name, J, True); leg = (which == 1) | (which == 2)
print(json.dumps([share(w, which == 0, 1), share(w, taken, 1), share(w, leg & (x[:, 1] < 0.52), 2), share(w, leg & (x[:, 1] < 0.09), 2), share(w, (which == 3) | (which == 4), 3), share(w, skin, 0)]))`);
    for (const [what, v] of Object.entries({ shirt, patch, legs, rim, shoes })) assert.ok(v > 0.93, `${what}: ${v}`); assert.equal(bare, 1);
  });
  test('whoever sees better writes it down, and what says nothing is refused', { skip: without }, () => {
    const [band, below, said] = run(`${BODY}
w = garments(x, N, c, part, code, name, J, True, rules=written('[["none", 0.94, 0.99, {"last": true}]]')); said = []
for t in ('[["belt", 0.9, 1]]', '[["top", "low", 1]]', '[["top", 0.9, 1, {"dark": [0, 30]}]]', '["top", 0.9, 1]'):
    try:
        written(t); said.append('')
    except ValueError as e:
        said.append(str(e))
at = lambda a, b: (which == 0) & (x[:, 1] > a) & (x[:, 1] < b)
print(json.dumps([share(w, at(0.945, 0.985), 0), share(w, at(0.6, 0.93), 1), said]))`);
    assert.equal(band, 1); assert.ok(below > 0.93, `${below}`); assert.match(said[0], /says nothing[\s\S]*top, trousers, shoes/); assert.match(said[1], /says nothing/); assert.match(said[2], /nobody knows "dark"/); assert.match(said[3], /says nothing/);
  });
  test('the engine reads it as the maker wrote it', { skip: without }, async () => {
    const dir = fs.mkdtempSync(path.join(home, 'worn-')), to = path.join(dir, 'joe.blobs'), want = run(`from pack import pack, unpack
n, r = 600, np.random.default_rng(3); l = dict(x=r.random((n, 3)), S=np.repeat(np.eye(3)[None] * 1e-5, n, 0), alpha=np.full(n, 0.9), color=r.random((n, 3)), normal=np.repeat([[0, 0, 1.0]], n, 0), rough=np.full(n, 0.5), joint=np.zeros((n, 4), np.uint8), weight=np.repeat([[255, 0, 0, 0]], n, 0).astype(np.uint8), part=np.arange(n) % 8, worn=np.arange(n) % 4)
one = {k: v[:1] for k, v in l.items()}; pack(${JSON.stringify(to)}, dict(rest=[0.0] * 240, hip=0.9, height=1.8, sex='m', skin=[0.7, 0.5, 0.4], face=[0.7, 0.5, 0.4]), [l, one, one]); h, back = unpack(${JSON.stringify(to)})
print(json.dumps([h['worn'], [int(((back[0]['part'] == p) & (back[0]['worn'] == w)).sum()) for p in range(8) for w in range(4)]]))`);
    const { blobs: b } = await readBlobFile(new Uint8Array(fs.readFileSync(to)), 'joe'), got = Array(32).fill(0); for (let i = 0; i < b.n; i++) got[b.part[i]! * 4 + b.worn![i]!]++; assert.equal(want[0], true); assert.deepEqual(got, want[1]); assert.equal(got.reduce((a, v) => a + v, 0), 600);
  });
});

describe('the setup goes on where it stopped', { skip }, () => {
  /** Serves `body`; `plan` says of each request in turn after how many bytes the connection breaks off (none: never) and whether pieces are given. */
  const fetched = async (body: Buffer, want: string, part: Buffer | null, how: { cut?: number; whole?: boolean }[]): Promise<{ asked: string[]; ok: boolean; said: string; file: Buffer | null; part: boolean }> => {
    const asked: string[] = [], s = http.createServer((q, a) => {
      const { cut, whole } = how[asked.length] ?? {}, from = whole ? 0 : Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0); asked.push(q.headers.range ?? 'whole'); if (from >= body.length) { a.writeHead(416, { 'Content-Range': `bytes */${body.length}` }); a.end(); return; }
      const rest = body.subarray(from); a.writeHead(from ? 206 : 200, { 'Content-Length': rest.length, ...(from ? { 'Content-Range': `bytes ${from}-${body.length - 1}/${body.length}` } : {}) }); if (cut === undefined) a.end(rest); else a.write(rest.subarray(0, cut), () => setTimeout(() => q.socket.destroy(), 30));
    }); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    const dir = fs.mkdtempSync(path.join(home, 'fetch-')), to = path.join(dir, 'net.bin'); if (part) fs.writeFileSync(`${to}.part`, part);
    try {
      const r = await promisify(execFile)(python!, ['-c', `import sys; sys.path.insert(0, ${JSON.stringify(OWN)})\nfrom pathlib import Path\nimport setup\nsetup.fetch(sys.argv[1], Path(sys.argv[2]), sys.argv[3], waits=(0, 0, 0))`, `http://127.0.0.1:${(s.address() as AddressInfo).port}/net.bin`, to, want], { env }).then(() => ({ ok: true, said: '' }), (e) => ({ ok: false, said: String(e.stderr) }));
      return { ...r, asked, file: fs.existsSync(to) ? fs.readFileSync(to) : null, part: fs.existsSync(`${to}.part`) };
    } finally { s.closeAllConnections(); s.close(); }
  };
  const body = Buffer.from(Array.from({ length: 300000 }, (_, i) => (i * 7919) % 251)), other = Buffer.from(body.map((v) => v ^ 1)); let sum = '';
  test('a connection that breaks off is taken up again, and what is there already is not fetched twice', async () => {
    sum = py(`import hashlib\nprint(json.dumps(hashlib.sha256(bytes((i * 7919) % 251 for i in range(300000))).hexdigest()))`);
    const broke = await fetched(body, sum, null, [{ cut: 100000 }, { cut: 50000 }]); assert.ok(broke.ok && broke.file?.equals(body) && !broke.part, broke.said); assert.equal(broke.asked.length, 3); assert.equal(broke.asked[0], 'whole'); assert.match(broke.asked[2], /^bytes=\d+-$/);
    const there = await fetched(body, sum, body, []); assert.ok(there.ok && there.file?.equals(body), there.said); assert.equal(there.asked.length, 1, 'all of it was there: one question is enough');
    const half = await fetched(body, sum, body.subarray(0, 120000), []); assert.ok(half.ok && half.file?.equals(body)); assert.deepEqual(half.asked, ['bytes=120000-']);
  });
  test('pieces that do not fit together are fetched once more as a whole; a file that has changed is called that, a dead line too', async () => {
    const mixed = await fetched(body, sum, other.subarray(0, 120000), []); assert.ok(mixed.ok && mixed.file?.equals(body), mixed.said); assert.deepEqual(mixed.asked, ['bytes=120000-', 'whole']);
    const changed = await fetched(other, sum, null, []); assert.ok(!changed.ok && !changed.file); assert.match(changed.said, /is not the file it was/); assert.deepEqual(changed.asked, ['whole']);
    const dead = await fetched(body, sum, null, Array.from({ length: 9 }, () => ({ cut: 90000, whole: true }))); assert.ok(!dead.ok && dead.part); assert.match(dead.said, /could not be fetched[^]*goes on where it stopped/); assert.equal(dead.asked.length, 5, 'it gives up after a while');
  });
});

describe('whoever is made anew does not cost the one who was there', () => {
  /** A library and a workshop of their own, in which every file says whose it is. */
  const world = (inWorkshop = true) => {
    const dir = fs.mkdtempSync(path.join(home, 'before-')), at = { index: path.join(dir, 'people.json'), people: path.join(dir, 'people'), workshop: path.join(dir, 'shop'), films: path.join(dir, 'films') }, work = path.join(at.workshop, 'work/joe'), out = path.join(at.workshop, 'out/joe');
    const put = (f: string, text: string): void => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }, read = (f: string): string | null => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
    /** What Python does: photographs of these steps, whatever else belongs to the painting, and the finished files. */
    const paint = (who: string, steps: string[]): void => { for (const k of steps) put(path.join(work, k, 'photo.png'), `${k} of ${who}`); put(path.join(work, 'who.json'), `words of ${who}`); }, finish = (who: string): void => { put(path.join(work, 'painted.pkl'), `paint of ${who}`); for (const f of ['joe.blobs', 'full.npz', 'body.png', 'close.png', 'entry.json']) put(path.join(out, f), `${f} of ${who}`); };
    const aside = (steps: string[]): void => { for (const k of steps) { let n = 1; while (fs.existsSync(path.join(work, `${k}-old${n}`))) n++; fs.renameSync(path.join(work, k), path.join(work, `${k}-old${n}`)); } }, library = (who: string): void => { put(path.join(at.people, 'joe.blobs'), `library ${who}`); put(at.index, JSON.stringify({ ann: { kind: 'person', about: 'somebody else' }, joe: { kind: 'person', about: `entry of ${who}` } })); put(path.join(at.films, 'person-joe.png'), `film of ${who}`); };
    const is = () => ({ library: read(path.join(at.people, 'joe.blobs')), entry: JSON.parse(read(at.index)!).joe.about, words: read(path.join(work, 'who.json')), blobs: read(path.join(out, 'joe.blobs')), body: read(path.join(out, 'body.png')), film: read(path.join(at.films, 'person-joe.png')), paint: read(path.join(work, 'painted.pkl')), photos: STEPS.map((k) => read(path.join(work, k, 'photo.png'))) });
    library('A'); if (inWorkshop) { paint('A', STEPS); finish('A'); } return { at, paint, finish, aside, library, is, before: path.join(out, 'before'), read };
  }, STEPS = ['sides', 'corners', 'head', 'hand'], all = (who: string) => STEPS.map((k) => `${k} of ${who}`);
  test('--again: he is kept with his words and photographs, comes back, and the new one after him', () => {
    const w = world(), a = w.is(), moved = keep('joe', w.at); assert.deepEqual(w.is(), a, 'nothing has changed yet'); w.aside(['head']); w.paint('B', ['head']); w.finish('B'); moved(); w.library('B'); const b = w.is(); assert.deepEqual(b.photos, ['sides of A', 'corners of A', 'head of B', 'hand of A']);
    assert.deepEqual(back('joe', w.at), { photos: true }); assert.deepEqual(w.is(), { ...a, paint: null }, 'his painting has to be made again from his photographs; it must never be the one of the other'); assert.equal(JSON.parse(w.read(w.at.index)!).ann.about, 'somebody else');
    assert.deepEqual(back('joe', w.at), { photos: true }); assert.deepEqual(w.is(), b); assert.deepEqual(back('joe', w.at), { photos: true }); assert.deepEqual(w.is(), { ...a, paint: null }, 'as often as one likes');
    // From him it goes on: made anew once more he is the one who is kept, and not the one he was exchanged with.
    const again = keep('joe', w.at); w.aside(['hand']); w.paint('C', ['hand']); w.finish('C'); again(); w.library('C'); back('joe', w.at); assert.deepEqual(w.is(), { ...a, paint: null });
  });
  test('an attempt that breaks off half way takes nobody away, and the next one still knows whose photographs were his', () => {
    const w = world(), a = w.is(), first = keep('joe', w.at); w.aside(STEPS); w.paint('B', ['sides', 'corners']); first(); assert.equal(w.is().library, 'library A');
    const second = keep('joe', w.at); w.paint('B', ['head', 'hand']); w.finish('B'); second(); w.library('B'); assert.deepEqual(w.is().photos, all('B')); back('joe', w.at); assert.deepEqual(w.is(), { ...a, paint: null });
    const third = world(), one = third.is(); let done = keep('joe', third.at); third.aside(STEPS); third.paint('B', ['sides']); done(); done = keep('joe', third.at); third.aside(['sides']); third.paint('C', STEPS); third.finish('C'); done(); third.library('C'); back('joe', third.at); assert.deepEqual(third.is(), { ...one, paint: null }, 'not those of the attempt between them');
  });
  test('somebody of the library who was never made on this machine comes back as well; whoever is new has nobody before him', () => {
    const w = world(false), a = w.is(), moved = keep('joe', w.at); w.paint('B', STEPS); w.finish('B'); moved(); w.library('B'); const b = w.is(); assert.deepEqual(back('joe', w.at), { photos: false }); assert.deepEqual(w.is(), a, 'and nothing of the new one is taken for his'); back('joe', w.at); assert.deepEqual(w.is(), b);
    assert.equal(back('ann', w.at), null); assert.equal(back('nobody', w.at), null); assert.equal(keep('nobody', w.at), null);
  });
  test('three moments of a sentence: lips together, half open, wide open, one after the other', () => {
    assert.deepEqual(moments([[1, 2], [1.1, 9], [1.2, 4], [1.3, -4], [1.4, 2.6], [1.5, 0]]), [1.3, 1.4, 1.1], 'in this order, not in that of the clock'); assert.equal(new Set(moments([[1, 0], [2, 0]])).size, 1, 'whoever has no words');
  });
  test('the page about it names bodies that have what it says, and words that are not understood the wrong way round', { skip }, () => {
    const page = fs.readFileSync(path.join(OWN, 'HELP.md'), 'utf8'), row = (what: string): string[] => [...new RegExp(`^\\| ${what} \\|(.*)\\|$`, 'm').exec(page)![1]!.matchAll(/`([^`]*)`/g)].flatMap((m) => m[1]!.split(' '));
    const has: Record<string, string[]> = py("import choose\nprint(json.dumps({k: sorted(choose.read(v['about'].split('. ')[0])['outline'] | choose.BRINGS.get(k, set())) for k, v in choose.library().items()}))");
    for (const [what, outline] of [['cap with a peak', 'cap'], ['knitted cap', 'beret'], ['fur hat with ear flaps', 'fur hat'], ['hood down on the back', 'hood down'], ['thick jacket', 'thick jacket'], ['long coat, robe', 'coat'], ['skirt, dress', 'skirt']] as const) { const l = row(what); assert.ok(l.length > 1, what); for (const id of l) assert.ok(has[id]?.includes(outline), `${id} for "${what}": ${has[id]}`); }
    assert.deepEqual(row('hard hat, apron, shorts').map((id, i) => has[id]!.includes(['helmet', 'apron', 'shorts'][i]!)), [true, true, true]); for (const id of row('fair hair')) assert.match(index[id].about, /blond/i); assert.ok(!Object.keys(has).some((id) => /\b(?:brim|cowboy|stetson|fedora)/i.test(index[id].about)), 'somebody has a hat with a brim now: say so on the page');
    const read = (t: string): string[] => py("import choose\nprint(json.dumps(sorted(choose.read(X)['outline'])))", t); for (const t of ['bareheaded', 'clean-shaven', 'open collar', 'no glasses']) { assert.ok(page.includes(`"${t}"`), t); assert.deepEqual(read(`a man of 50, ${t}`), [], t); } assert.deepEqual(read('a tall, lean farmer of 62 in a faded green cap with nothing written on it'), ['cap']);
  });
});
