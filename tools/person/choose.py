"""From one sentence to the library body that comes closest: sex, age, build, and the kind of clothes, for a skirt needs a body in a skirt."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WOMAN = r'\b(\w*woman|\w*women|lady|female|she|her|girl|mother|mum|mom|grandmother|granny|wife|sister|daughter|waitress|nurse|secretary|housewife|widow|actress|nun|barmaid|stewardess|aunt|hostess)\b'
MAN = r'\b(man|men|\w+[^ou]man|male|he|his|guy|boy|father|dad|grandfather|grandpa|husband|brother|son|waiter|gentleman|fellow|uncle|priest|monk|bloke|lad)\b'
CHILD = r'\b(boy|girl|child|children|kid|kids|toddler|baby|infant|teen|teenage|teenager|schoolboy|schoolgirl|minor|adolescent)\b'
NUMBERS = dict(twenty=20, thirty=30, forty=40, fifty=50, sixty=60, seventy=70, eighty=80, twenties=25, thirties=35, forties=45, fifties=55, sixties=65, seventies=75, eighties=82)
AGES = {r'\bvery old\b|\belderly\b|\bpensioner\b|\bretired\b': 68, r'\bold\b|\bgrandmother\b|\bgrandfather\b|\bgranny\b|\bgrandpa\b': 64, r'\bmiddle[- ]aged\b': 48, r'\byoung\b|\bstudent\b': 23}
# how people are built, thin to heavy, and what counts as the same
BUILDS = [r'\b(gaunt|skinny|thin|slim|slender|lean|wiry|bony)\b', r'\b(medium|average|normal)\b', r'\b(athletic|muscular|fit)\b', r'\b(sturdy|strong|broad|stocky|burly|big)\b', r'\b(stout|fat|heavy|overweight|chubby|plump|obese|belly|heavyset)\b']
# what decides the outline: a body must bring it along, the image model only changes what lies on it
OUTLINES = {'hood down': r'\b(parka|anorak|cagoule)\b|\bhood\b(?! up)|\bhooded top\b', 'thick jacket': r'\b(down|ski|padded|puffer|quilted|winter|bomber|snow) (jacket|suit)\b|\banorak\b',
            'skirt': r'\b(skirt|dress|gown|kilt)\b', 'coat': r'\b(long (\w+ |\w+, ){0,4}coat|(heavy|wool|woollen|winter|fur|sheepskin) coat|overcoat|trench ?coat|raincoat|greatcoat|lab coat|white coat|robe|habit|cassock)\b', 'hood': r'\bhood up\b|\bhooded\b(?! top)',
            'shorts': r'\b(shorts|swimming trunks)\b', 'apron': r'\bapron\b', 'helmet': r'\bhelmet\b|\bhard hat\b', 'cap': r'(?<!knitted )(?<!knit )(?<!woolly )(?<!woollen )(?<!wool )(?<!trapper )(?<!fur )(?<!bobble )(?<!no )\b(cap|hat|stetson|fedora)\b', 'fur hat': r'\b(trapper|fur) (hat|cap)\b|\bushanka\b|\bear ?flaps\b', 'beret': r'\b(beret|beanie|bandana|headscarf|(knit|knitted|wool|woolly|woollen|bobble) (cap|hat))\b', 'suit': r'\b(suit|blazer|jacket|sports coat|tuxedo)\b',
            'vest': r'\b(vest|waistcoat|gilet)\b', 'overalls': r'\b(overalls|dungarees|boiler ?suit|coveralls|jumpsuit|work suit)\b', 'tie': r'\btie\b', 'boots': r'\b(high|rubber|snow|winter|riding|felt|lined) boots\b|\b(wellingtons|waders)\b', 'heels': r'\b(heels|stilettos)\b', 'sleeveless': r'\b(sleeveless|strap top|tank top|singlet)\b', 'short sleeves': r'\b(t-?shirt|short[- ]sleeved|polo)\b',
            'long hair': r'\blong[ \w-]*hair\b|\bcurls\b|\bafro\b|\bpony ?tail\b|\b(large|big|wide|woollen|patterned) (\w+ ){0,3}headscarf\b|\bshawl\b', 'bald': r'\bbald(ing)?\b', 'beard': r'\b(beard|bearded)\b'}


# what a body brings along though the library does not say so, or though it is called something else there: a skirt is the lower half of a long coat
BRINGS = {'woman_leather_jacket': {'hood down', 'boots'}, 'man_hoodie': {'hood down'}, 'man_afro': {'hood down'}, 'paramedic': {'thick jacket', 'fur hat'}, 'man_track_jacket': {'fur hat'}, 'woman_party_curls': {'fur hat'}, 'firefighter': {'thick jacket'}, 'farmer': {'thick jacket'}, 'woman_blue_blouse': {'coat'},
          'woman_skirt_suit': {'coat'}, 'woman_cardigan': {'boots'}, 'woman_brown_jacket': {'boots'}, 'man_heavy_coat': {'coat'}}


def library():
    items = json.loads((ROOT / 'library/index/people.json').read_text())
    return {k: v for k, v in items.items() if v['kind'] == 'person' and v['files'].get('model') and not v['data'].get('child') and not k.startswith(('creature', 'teen'))}


def read(text):
    """what a sentence says about somebody: sex, age, build, outline"""
    t = text.lower()
    w, m = re.search(WOMAN, t), re.search(MAN, t)
    sex = None if not w and not m else 'f' if w and (not m or w.start() < m.start()) else 'm'
    age = None
    for x in re.finditer(r'\b(\d\d?)(?:[- ]?years?[- ]old|yo)?\b(?!\s*(cm|kg|lm|%|kilos|pounds|cm|metres|m\b))', t):
        if 1 <= int(x[1]) <= 95:
            age = int(x[1])
            break
    if re.search(CHILD, t) and not (age and age >= 18):
        age = min(age or 10, 17)
    if age is None:
        age = next((v for k, v in NUMBERS.items() if re.search(rf'\b{k}\b', t)), None)
    if age is None:
        age = next((v for k, v in AGES.items() if re.search(k, t)), None)
    build = next((i for i in range(len(BUILDS) - 1, -1, -1) if re.search(BUILDS[i], t)), None)
    return dict(sex=sex, age=age, build=build, outline={k for k, r in OUTLINES.items() if re.search(r, t)}, words=set(re.findall(r'[a-z]{4,}', t)))


WORN = {'woman', 'brown', 'pink', 'blue', 'dark', 'grey', 'white', 'black', 'beige', 'navy', 'long', 'short', 'hair', 'blond', 'heavy', 'jacket', 'shirt', 'sweater', 'coat', 'suit', 'cardigan', 'blouse', 'blazer', 'leather', 'denim', 'track', 'party'}  # the rest of an id is a trade
HEAVY = {'fur hat': 4, 'hood down': 5, 'thick jacket': 3, 'skirt': 6, 'coat': 5, 'hood': 4, 'shorts': 4, 'helmet': 4, 'overalls': 2, 'suit': 2, 'apron': 2, 'long hair': 2.5, 'sleeveless': 2, 'boots': 1.5, 'cap': 6, 'beret': 1, 'vest': 1.5, 'short sleeves': 1.5, 'heels': 1, 'bald': 1.5}


def closest(text):
    """-> id of the library body, what was read out of the sentence, and why this one"""
    want, best = read(text), []
    for id, it in library().items():
        have, d = read(it['about'].split('. ')[0] + ' ' + ' '.join(it.get('tags', []))), it['data']
        cost = 0 if want['sex'] is None else 100 * (want['sex'] != d['sex'])
        cost += abs((want['age'] or 38) - d['age']) / 12
        cost += 1.6 * abs((1 if want['build'] is None else want['build']) - (1 if have['build'] is None else have['build']))
        has = have['outline'] | BRINGS.get(id, set())
        cost += sum(HEAVY.get(k, 1) for k in want['outline'] - has) + sum(0.6 * HEAVY.get(k, 1) for k in have['outline'] - want['outline'])
        cost -= 0.4 * len(want['words'] & have['words'])
        trades = {p for p in id.split('_') if len(p) > 3 and p not in WORN} | {t for t in it.get('tags', []) if re.search(r'\w\w(er|or|ist|man|ess|ary|dent)$', t) and t not in ('woman', 'senior')}
        cost -= 8 * any(w.startswith(p) for p in trades for w in want['words'])  # "a policewoman": one of the police
        best.append((cost, id))
    best.sort()
    return best[0][1], want, [i for _, i in best[:4]]


if __name__ == '__main__':
    import sys
    for s in sys.argv[1:]:
        print(s, '->', *closest(s))
