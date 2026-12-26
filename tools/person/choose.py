"""Who is to be made: from one sentence, or somebody of the library, to a plan, before anything is made. Refuses what may not or cannot be made (adults.py), finds the
library body that comes closest in sex, age, build and the kind of clothes (a skirt needs a body in a skirt), and sees whether the same person was made with other words.
Needs nothing but Python. The test: tests/person-maker.test.ts"""
import functools
import json
import os
import re
from pathlib import Path

import adults
from adults import Missing

ROOT = Path(__file__).resolve().parents[2]
HOME = Path(os.environ.get('GECAM_PERSON', ROOT / '.cache' / 'person'))
STEPS = ('sides', 'corners', 'head', 'hand')  # the photographs, each made over what the ones before have shown
COMMANDS = ('look', 'back', 'pack', 'blobs', 'help')
WOMAN = r'\b(\w*woman|\w*women|lady|female|she|her|mother|mum|mom|grandmother|granny|grandma|wife|sister|daughter|waitress|nurse|secretary|housewife|widow|actress|nun|barmaid|stewardess|aunt|hostess|seamstress|maid|bride|landlady|cowgirl)\b'
MAN = r'\b(man|men|(?!german|norman|roman|human)\w+[^ou]man|male|he|his|guy|father|dad|grandfather|grandpa|husband|brother|son|waiter|gentleman|fellow|uncle|priest|monk|bloke|chap|widower|landlord|cowboy|salesman)\b'
# how people are built, thin to heavy, and what counts as the same
BUILDS = [r'\b(gaunt|skinny|thin|slim|slender|lean|wiry|bony)\b', r'\b(medium|average|normal)\b', r'\b(athletic|muscular|fit)\b', r'\b(sturdy|strong|broad|stocky|burly|big)\b', r'\b(stout|fat|heavy|overweight|chubby|plump|obese|belly|heavyset)\b']
BUILT = ('slim', 'medium build', 'athletic', 'sturdy', 'stout')
# what decides the outline: a body must bring it along, the image model only changes what lies on it
OUTLINES = {'hood down': r'\b(parka|anorak|cagoule)\b|\bhood\b(?! up)|\b(hooded (\w+ )?(top|jacket|sweatshirt|coat)|hoodie)\b(?!.*\bhood up\b)', 'thick jacket': r'\b(down|ski|padded|puffer|quilted|winter|bomber|snow) (jacket|suit)\b|\banorak\b',
            'skirt': r'\b(skirt|dress|gown|kilt)\b', 'coat': r'\b(long (\w+ |\w+, ){0,4}coat|(heavy|wool|woollen|winter|fur|sheepskin) coat|overcoat|trench ?coat|raincoat|greatcoat|lab coat|white coat|robe|habit|cassock)\b', 'hood': r'\bhood up\b|\bhooded\b(?! (\w+ )?(top|jacket|sweatshirt|coat|parka|anorak)\b)', 'afro': r'\bafro\b',
            'shorts': r'\b(shorts|swimming trunks)\b', 'apron': r'\bapron\b', 'helmet': r'\bhelmet\b|\bhard hat\b', 'cap': r'(?<!knitted )(?<!knit )(?<!woolly )(?<!woollen )(?<!wool )(?<!trapper )(?<!fur )(?<!bobble )\b(cap|hat|stetson|fedora)\b', 'fur hat': r'\b(trapper|fur) (hat|cap)\b|\bushanka\b|\bear ?flaps\b', 'beret': r'\b(beret|beanie|bandana|headscarf|(knit|knitted|wool|woolly|woollen|bobble) (cap|hat))\b', 'suit': r'\b(suit|blazer|jacket|sports coat|tuxedo)\b',
            'vest': r'\b(vest|waistcoat|gilet)\b', 'overalls': r'\b(overalls|dungarees|boiler ?suit|coveralls|jumpsuit|work suit)\b', 'tie': r'\btie\b', 'boots': r'\b(high|rubber|snow|winter|riding|felt|lined) boots\b|\b(wellingtons|waders)\b', 'heels': r'\b(heels|stilettos)\b', 'sleeveless': r'\b(sleeveless|strap top|tank top|singlet)\b', 'short sleeves': r'\b(t-?shirt|short[- ]sleeved|polo)\b',
            'long hair': r'\blong[ \w-]*hair\b|\bcurls\b|\bpony ?tail\b|\b(large|big|wide|woollen|patterned) (\w+ ){0,3}headscarf\b|\bshawl\b', 'bald': r'\bbald(ing)?\b', 'beard': r'\b(beard|bearded)\b'}

# Words before a thing that take it back: "no beard", "without his usual hat", "not in a suit", "no tie or hat"; and behind it: "hat in hand". Words that say it alone.
NOT = r'\b(?:no|not|without|never|nor|neither|minus|(?:is|does|has|was)n.t)\b'
TAKEN = re.compile(NOT + r'(?: (?:a|an|any|his|her|the|in|with|have|has|wear|wears|wearing|kind of|sort of|single|real))*(?: (?!(?:with|in|on|but|and|or|only|just|except|longer|more|less|too|very|so|a|an)\b)[\w-]+){0,2} ?$|' + NOT + r'[^,.;:]{1,60}\b(?:or|nor)(?: (?:a|an|any|his|her|the))?(?: [\w-]+)? ?$|\bwithout [\w-]+ and $')
OFF = re.compile(r' (?:in (?:(?:his|her|one) )?hand|under (?:(?:his|her|one) )?arm|off|on his knees)\b')
BARE = {r'\bbare ?-?headed\b|\bhatless\b': ('cap', 'helmet', 'beret', 'fur hat', 'hood'), r'\b(?:clean|smooth|freshly|well) ?-?shaven\b|\bbeardless\b': ('beard',)}


# what a body brings along though the library does not say so, or though it is called something else there: a skirt is the lower half of a long coat
BRINGS = {'woman_leather_jacket': {'hood down', 'boots'}, 'man_hoodie': {'hood down'}, 'man_afro': {'hood down'}, 'paramedic': {'thick jacket', 'fur hat'}, 'man_track_jacket': {'fur hat'}, 'woman_party_curls': {'fur hat'}, 'firefighter': {'thick jacket'}, 'farmer': {'thick jacket'}, 'woman_blue_blouse': {'coat'},
          'woman_skirt_suit': {'coat'}, 'woman_cardigan': {'boots'}, 'woman_brown_jacket': {'boots'}, 'man_heavy_coat': {'coat'}}


@functools.lru_cache(None)
def names():
    """every name of the library, whatever it stands for"""
    return {id: it for f in sorted((ROOT / 'library' / 'index').glob('*.json')) for id, it in json.loads(f.read_text(encoding='utf8')).items()}


@functools.lru_cache(None)
def library():
    """the grown-ups who can lend a body"""
    return {k: v for k, v in names().items() if v['kind'] == 'person' and v['files'].get('model') and not v['data'].get('child') and v['data']['age'] >= 18 and not k.startswith(('creature', 'teen', 'boy', 'girl'))}


def read(text):
    """what a sentence says about somebody: sex, build, outline, and what is said not to be there"""
    t = adults.plain(text)
    w, m = re.search(WOMAN, t), re.search(MAN, t)
    sex = None if not w and not m else 'f' if w and (not m or w.start() < m.start()) else 'm'
    build = next((i for i in range(len(BUILDS) - 1, -1, -1) if re.search(BUILDS[i], t)), None)
    here, gone, denied = set(), {k for r, those in BARE.items() if re.search(r, t) for k in those}, set()
    for k, r in OUTLINES.items():
        for m in re.finditer(r, t):
            if TAKEN.search(t[:m.start()]) or (k in ('cap', 'helmet', 'beret', 'fur hat', 'tie') and OFF.match(t[m.end():])):
                gone.add(k)
                denied |= set(re.findall(r'[a-z]{3,}', m[0]))
            else:
                here.add(k)
    gone |= {'hood'} if 'hood down' in gone else set()
    return dict(sex=sex, build=build, outline=here, gone=gone - here, denied=denied, words=set(re.findall(r'[a-z]{4,}', t)) - denied)


TRADES = set('police guard soldier fighter paramedic nurse doctor firefighter ranger farmer lumberjack worker mechanic cook pilot racing driver grandfather runner'.split())  # as the names of the library have them
HEAVY = {'fur hat': 4, 'afro': 5, 'hood down': 5, 'thick jacket': 3, 'skirt': 6, 'coat': 5, 'hood': 4, 'shorts': 4, 'helmet': 4, 'overalls': 2, 'suit': 2, 'apron': 2, 'long hair': 2.5, 'sleeveless': 2, 'boots': 1.5, 'cap': 6, 'beret': 1, 'vest': 1.5, 'short sleeves': 1.5, 'heels': 1, 'bald': 1.5}


def closest(text, age=None):
    """-> ids of the library bodies, the closest first, and what was read out of the sentence"""
    want, best = read(text), []
    for id, it in library().items():
        about, d = it['about'].split('. ')[0], it['data']
        have = {**read(f'{about} {" ".join(it.get("tags", []))}'), 'outline': read(about)['outline']}
        cost = 0 if want['sex'] is None else 100 * (want['sex'] != d['sex'])
        cost += abs((age or 38) - d['age']) / 12
        cost += 1.6 * abs((1 if want['build'] is None else want['build']) - (1 if have['build'] is None else have['build']))
        has = have['outline'] | BRINGS.get(id, set())
        fits = want['outline'] | ({'skirt'} if 'coat' in want['outline'] else set())  # a skirt is the lower half of a robe
        cost += sum(HEAVY.get(k, 1) for k in want['outline'] - has) + sum(0.6 * HEAVY.get(k, 1) for k in have['outline'] - fits) + sum(2 * HEAVY.get(k, 1) for k in want['gone'] & has)
        cost -= 0.4 * len(want['words'] & have['words'])
        trades = TRADES & {*id.split('_'), *it.get('tags', [])} | {t for t in it.get('tags', []) if re.search(r'\w\w(er|or|ist|man|ess|ary|dent)$', t) and t not in ('woman', 'senior')}
        cost -= 8 * any(w.startswith(p) for p in trades for w in want['words'])  # "a policewoman": one of the police
        best.append((cost, id))
    best.sort()
    if want['sex'] is None:  # the others are of the same sex as the first, then
        best = [b for b in best if library()[b[1]]['data']['sex'] == library()[best[0][1]]['data']['sex']]
    return [i for _, i in best[:4]], want


# ---------------------------------------------------------------- name and entry

SMALL = set('a an the in of with and or about around years year old aged age his her their who is on at to from wearing dressed very some ordinary'.split())
STOP = set('about with without from that this over under their there very made into person somebody shirt years year aged ordinary wearing dressed around'.split())


def called(what):
    """a name for somebody who was given none: stout_trucker_quilted"""
    out = ''
    for w in re.findall(r'[a-z]+', adults.plain(what)):
        if w not in SMALL and adults.spelt(w) is None and len(out) + len(w) < 28:
            out += ('_' if out else '') + w
        elif len(out) > 12:
            break
    return out or 'somebody'


def introduced(what, sex, age, build):
    """what ./gecam find says about somebody new: everybody there can be found by age and build"""
    text = what.strip().rstrip('.')
    if not re.search(r'\b\d\d\b', text) or not re.search('|'.join((*BUILT, 'stocky', 'big')), text.split(':')[0], re.I):
        text = f'{"Woman" if sex == "f" else "Man"} about {age}, {BUILT[1 if build is None else build]}: {re.sub("^(An?|The) ", lambda m: m[0].lower(), text)}'
    if len(text) > 320:
        text = text[:max(text.rfind(',', 80, 320), text.rfind(' ', 0, 320) if ',' not in text[80:320] else 0)]
    return text[0].upper() + text[1:]


def tagged(what, sex, age, build):
    words = dict.fromkeys(w for w in re.findall(r'[a-z]{4,}', adults.plain(what)) if w not in STOP and w not in read(what)['denied'] and adults.spelt(w) is None)
    more = [BUILT[build]] if build is not None and build != 1 else []
    return [*list(words)[:14], *(w for w in [*more, *(['old'] if age >= 55 else ['young'] if age <= 28 else []), 'woman' if sex == 'f' else 'man'] if w not in list(words)[:14])]


# ---------------------------------------------------------------- the plan

def plan(what, id=None, body=None, note='', again=None, home=None):
    """Who is to be made, from what, under which name, and which photographs must be taken anew. Changes nothing. Raises Missing, with a way out, if it cannot or may not be."""
    home, what, all, people, said = Path(home or HOME), ' '.join(str(what).split()), names(), library(), []
    for flag, value, like in (('id', id, 'trucker_ann'), ('body', body, 'ranger'), ('note', note or None, '"his jacket is open"'), ('again', again, 'head')):
        if value is not None and (str(value).strip().lower() in ('', 'true') or str(value).startswith('--')):
            raise Missing(f'--{flag} needs something behind it.\n  Fix: --{flag} {like}')
    if again and again not in STEPS:
        raise Missing(f'--again {again} is none of the photographs: {", ".join(STEPS)}')
    mine = lambda id: home / 'work' / id / 'who.json'
    if re.fullmatch(r'[a-z0-9_]{1,60}', what) and what not in people and mine(what).exists():  # made from a sentence before: the same once more
        old = json.loads(mine(what).read_text())
        id, what, body, note = id or what, ' '.join(old['what'].split()), body or old['body'], note or old.get('note', '')
    if body and body not in people:
        if body in all and all[body]['kind'] == 'person':
            raise Missing(f'"{body}" cannot lend a body: only grown-ups with a model can, no children, teenagers or creatures and nobody who is made of blobs alone.\n  Fix: ./gecam find --kind person, or leave --body out: the closest one is taken')
        raise Missing(f'the library has no person "{body}".\n  Fix: ./gecam find --kind person, or leave --body out: the closest one is taken')
    if what in people:
        it = people[what]
        who, auto, dressed = it['about'].split('. ')[0].rstrip('.') + '.', False, body in (None, what)
        id, base, others = id or what, body or what, []
        age, words = adults.grown(f'{who} {note}', it['data']['age'], id)
        told, sex, build, about, tags = True, it['data']['sex'], None, who, it.get('tags', [])
    else:
        if what in all:
            raise Missing(f'"{what}" stays as it is: children, teenagers, creatures and things are not made this way, and who was made from a sentence elsewhere needs that sentence again.')
        if ' ' not in what:
            raise Missing(f'the library has no person "{what}".\n  Fix: ./gecam find --kind person, or describe somebody in a sentence: "a woman of 60 in a raincoat"')
        age, words = adults.grown(f'{what}. {note}', name=id or '')
        others, want = closest(what, age)
        base, who, dressed, auto, told = body or others[0], what, False, not id, age is not None
        age, sex, build, id = age if told else people[base]['data']['age'], want['sex'] or people[base]['data']['sex'], want['build'], id or called(what)
        about, tags = introduced(what, sex, age, build), tagged(what, sex, age, build)
        said.append(f'"{what}": a {"woman" if sex == "f" else "man"} of {age}{"" if told else " (no age was said: that of the body)"}{"" if want["sex"] else " (neither man nor woman was said: the body decides)"}, starting from the body of {base} (others that would do: {", ".join(o for o in others if o != base)}; --body takes another one)')
    adults.body(base, people[base]['data'])
    # the name
    if not re.fullmatch(r'[a-z][a-z0-9_]{1,39}', id) or id in COMMANDS:
        raise Missing(f'"{id}" is no good name.\n  Fix: --id with small letters, digits and _, a letter first: --id trucker_ann')
    was = json.loads(mine(id).read_text()) if mine(id).exists() else None
    free = next(f'{id[:36]}_{k}' for k in range(2, 99) if f'{id[:36]}_{k}' not in all and not mine(f'{id[:36]}_{k}').exists())
    if id in all and id != what and (all[id]['kind'] != 'person' or all[id]['files'].get('model') or not was):
        raise Missing(f'the library has a "{id}" already ({all[id].get("about", all[id]["kind"])[:60]} ...), and every game that uses it would change.\n  Fix: a name of its own: --id {free}')
    if auto and was and ' '.join(was['what'].split()) != what:
        raise Missing(f'there is a "{id}" already, made from other words ("{was["what"][:80]} ...").\n  Fix: for somebody else a name of its own: --id {free}; to make that one anew with these words: --id {id}')
    # was the same person made from another body, or with other words?
    work = home / 'work' / id
    f, asked = work / 'body' / 'body.json', work / 'sides' / 'ask.txt'
    had = json.loads(f.read_text())['id'] if f.exists() else None
    taken = [k for k in STEPS if (work / k / 'photo.png').exists()]
    if not was:  # somebody of the library, or made before such notes were kept
        was = dict(what=what if what in people or not asked.exists() or what in ' '.join(asked.read_text().split()) else '', note='' if what in people else note)
    other_body = had not in (None, base)
    other_words = [k for k, now in (('description', what), ('note', note)) if ' '.join(was.get({'description': 'what'}.get(k, k), '').split()) != ' '.join(now.split())]
    first = 'sides' if other_body or (other_words and not again) else again
    aside = [] if not first else [k for k in (STEPS[STEPS.index(first):] if first in STEPS[:2] else (first,)) if k in taken]  # head and hand show nothing of each other
    if taken and (other_body or other_words):
        news = ' and '.join([f'another body ({base}, not {had})'] * other_body + [f'another {k}' for k in other_words])
        said.append(f'{id} was made before, now with {news}: ' + ('made anew from the first photograph on' if first == 'sides' else f'used for the photographs of --again {again} alone') + '; the old photographs stay beside the new ones')
    return dict(id=id, what=what, base=base, note=note, who=who, age=age, told=told, words=words, dressed=dressed, sex=sex, about=about, tags=tags, others=others, other_body=other_body, aside=aside, said=said)


if __name__ == '__main__':
    import sys
    if sys.argv[1:] == ['--json']:  # for the test: [[what, {flags}], ...] comes in, a line for each goes out
        for what, flags in json.load(sys.stdin):
            try:
                print(json.dumps(plan(what, **flags)))
            except Missing as e:
                print(json.dumps({'refused': str(e)}))
    for s in sys.argv[1:] if sys.argv[1:] != ['--json'] else ():
        try:
            w = plan(s)
            print(f'{w["id"]}: {w["age"]}, from {w["base"]}; {w["about"]} {w["tags"]}')
        except Missing as e:
            print('refused:', e)
