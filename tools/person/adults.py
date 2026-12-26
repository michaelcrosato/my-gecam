"""Only grown-ups are made. Everything that is said about a person goes through grown() before anything else happens, and every request to an image model through
sent() before it leaves. It rather refuses one sentence too many: whoever wrote it reads which word was in the way and how to say it.

Three things must hold: no word for a child or a teenager; no age under eighteen, where every number counts as an age unless it plainly counts, measures or names
something else; and a grown-up is there to be seen: an age, or a word like man, woman, nurse. Needs nothing but Python. The test: tests/person-maker.test.ts"""
import re
import unicodedata


class Missing(Exception):
    """something is not there, not said or not allowed, and only the person at the keyboard can change it"""


# ---------------------------------------------------------------- words

def some(words):
    return '|'.join(words.split())


GROWN = some('''adults? grown-?ups? wom[ae]n m[ae]n lad(?:y|ies) gentlem[ae]n guys? blokes? chaps? fellows? mothers? fathers? mums? moms? dads? parents? grand(?:mothers?|fathers?|mas?|pas?|dads?|parents?)
 grann(?:y|ies) grandads? wife wives husbands? widow(?:er)?s? housewi(?:fe|ves) brides? grooms? spinsters? matrons? madams? pensioners? hags? crones?
 \\w+wom[ae]n (?!(?:hu|ger|ro|nor|otto|freshwo|fresh|sha|cai)man)\\w+man (?!freshmen|specimen|abdomen)\\w+men
 accountants? actors? actress(?:es)? agents? anchors? announcers? architects? assassins? astronauts? attendants? attorneys? bailiffs? bakers? bandits? bankers? barbers? barkeepers? barmaids? barristers? bartenders?
 beggars? bikers? bishops? blacksmiths? bodyguards? bookkeepers? bosse?s? bouncers? boxers? bricklayers? brokers? builders? burglars? butchers? butlers? cabbies? captains? caretakers? carpenters? cashiers? chauffeurs?
 chefs? chemists? clerks? coaches coach coachdrivers? cobblers? colonels? comedians? commanders? composers? conductors? constables? contractors? convicts? cooks? cops? coroners? corporals? councillors? cowboys? cowgirls?
 crooks? croupiers? dealers? dentists? deput(?:y|ies) detectives? diplomats? directors? divers? dockers? doctors? drivers? drunks? drunkards? editors? electricians? engineers? evangelists? executives? explorers? farmers?
 farmhands? fighters? firefighters? fishers? fishmongers? florists? foresters? friars? gamblers? gangsters? gardeners? generals? glaziers? governors? governess(?:es)? groundskeepers? guards? guides? hairdressers? headmasters?
 headmistress(?:es)? hermits? hippies? hitmans? hobos? hosts? hostess(?:es)? hunters? inspectors? instructors? janitors? jailers? jewell?ers? journalists? judges? jurors? killers? labou?rers? landlords? landlad(?:y|ies) lawyers?
 lecturers? librarians? lieutenants? lifeguards? locksmiths? loggers? lumberjacks? machinists? magicians? maids? majors? managers? marines? marshals? masons? mayors? mechanics? medics? mercenar(?:y|ies) merchants? midwi(?:fe|ves)
 millers? miners? ministers? mobsters? monks? mountaineers? muggers? musicians? newsreaders? novelists? nuns? nurses? officers? officials? operators? orderl(?:y|ies) paramedics? pastors? patrolm[ae]n peasants? pharmacists? photographers?
 physicians? pianists? pilots? plasterers? plumbers? poachers? poets? policem[ae]n politicians? porters? preachers? presenters? presidents? priests? principals? prisoners? producers? professors? programmers? prospectors? publicans?
 rabbis? ranchers? rangers? realtors? receptionists? referees? repairm[ae]n reporters? rescuers? robbers? roofers? sailors? salespersons? scientists? seamstress(?:es)? secretar(?:y|ies) sergeants? servants? sheriffs? shoemakers? shopkeepers? smugglers?
 soldiers? solicitors? stevedores? stewards? stewardess(?:es)? stockbrokers? stonemasons? supervisors? surgeons? surveyors? tailors? taxidrivers? teachers? technicians? tellers? thieves thief thugs? traders? tramps? trappers? truckers? tutors? typists?
 undertakers? ushers? vagrants? veterans? vets? vicars? villains? wait(?:er|ress)(?:es|s)? wardens? warders? watchmakers? welders? woodcutters? workers? writers? yuppies? zookeepers?''')
THING = 'costumes?|outfits?|suits?|uniforms?|caps?|hats?|helmets?|masks?|shirts?|jackets?|coats?|trousers|boots?|shoes?|gloves?|dress(?:es)?|badges?|dolls?|toys?|figures?|figurines?|puppets?'
A_GROWN = re.compile(rf"\b(?:{GROWN})\b(?!'|\s+(?:{THING})\b)")
HEAD_ENDS = re.compile(r'\b(?:in|with|without|wearing|who|whose|that|which|at|on|from|carrying|holding|dressed|under|behind|beside|near|like|as|for|by|next)\b|[:;.()]')

# these are no children
HARMLESS = re.compile(r'\bcow(?:boy|girl)s?\b|\bnewsboy (?:cap|hat)\b|\bbaby[- ](?:blue|pink)\b|\bkid (?:gloves?|leather)\b|\bold[- ]school\b|\bchildless\b')
ORDINALS = 'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth'.split()
_NTH = rf'(?:{"|".join(ORDINALS)}|\d+ ?(?:st|nd|rd|th))'
A_CHILD = re.compile('|'.join((
    r'\b\w*(?:child|boy|girl|teenag|toddl|adolesc|juvenil|pubesc|pubert|newborn|youngster|youngling|preteen|schooler|schoolkid|kindergartn|kindergartener|nymphet|lolita|urchin|moppet|bambin)\w*',
    r'\b(?:pre)?teen(?:s|y|ie|ies|er|ers)?\b|\bteeny\w*|\btween\w*|\bkid(?:s|do|die|dies|dy|let|ult)?\b|\b(?!skids?\b)\w+kids?\b|\bbab(?:y\w*|ies|es?)\b|\binfant(?:s|ile)?\b',
    r'\b(?:tots?|t[yi]kes?|bairns?|nippers?|sprogs?|brats?|whippersnappers?|rug ?rats?|ankle[- ]biters?|lads?|ladd(?:ie|ies|y)|lass(?:es|ie|ies)?|minors?|pupils?|youth\w*|junior[- ]high|jail ?bait|gymslips?|suckling|nursling|puppy fat|under-?developed|undeveloped|flat[- ]chested)\b|\bu[- ]?(?:[6-9]|1[0-7])\b|(?:\d|teen|twenty) (?:or|and) (?:younger|under|less|below)\b',
    r'\bschool[- ]?(?:mates?|leavers?|bags?|uniforms?|blazers?|ties?|dress(?:es)?|skirts?|clothes|students?|age[ds]?|friends?|outfits?|jumpers?)\b',
    rf'\b{_NTH}[- ](?:grade(?:rs?)?|form(?:ers?)?)\b|\bgraders?\b|\bgrades? (?:\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|\byear (?:1[0-3]|[1-9])\b(?! \d)',
    r'\bunder[- ]?aged?\b|\bbelow (?:the )?(?:legal )?age\b|\b(?:barely|scarcely|hardly|almost|nearly|not quite) (?:legal|of age|(?:an )?adults?|grown[- ]?up|(?:a )?wom[ae]n|(?:a )?m[ae]n)\b|\b(?:half|not fully)[- ]grown\b|\btender (?:age|years)\b|\bcoming[- ]of[- ]age\b',
    r"\b(?:not|never|no|isn't|is not|far from)\b[^.,;:]{0,24}\b(?:adults?|grown|of age|old enough)\b|\btoo young\b|\bgrowing (?:up|child)\b|\bpre-?school\b",
    r'\blook(?:s|ed|ing)?(?: \w+){0,3} young(?:er)?\b|\byoung(?:er)?[- ]looking\b|\byoung for (?:his|her|their)\b|\byounger than (?:his|her|their)\b',
    # the same in a few other languages: the rest of such a sentence is refused for want of an English word for a grown-up
    r'\b(?:junge[rn]?|madchen|maedchen|bub|buben|bursche|jugendliche[rn]?|kleinkind|saugling|schuler(?:in)?|garcons?|filles?|fillettes?|enfants?|gamine?s?|chic[oa]s?|chiquill[oa]s?|muchach[oa]s?|ragazz[oaie]|menin[oa]s?|jongens?|meisjes?|pojkar?|flick(?:a|or)|\w*jahrig\w*)\b')))
# may be somebody's age, may be not: with these the age must be there in plain numbers
MAYBE = re.compile('|'.join((
    r'\b(?:students?|undergraduates?|freshm[ae]n|sophomores?|juniors?|cadets?|apprentices?|trainees?|interns?|scouts?|novices?|recruits?|\w*schools?|\w*school\w+|college|kindergarten|nurser(?:y|ies)|playgrounds?|orphan\w*|pigtails?|pacifiers?|rompers?|diapers?|napp(?:y|ies)|heirs?|heiress|offspring|siblings?)\b',
    r'\b(?:step|grand|god)?-?(?:sons?|daughters?)\b|\bnephews?\b|\bnieces?\b|\b(?:step|half)?-?(?:brothers?|sisters?)\b|\bprince(?:ss)?(?:es|s)?\b|\bcheerleaders?\b|\bballerinas?\b|\bgymnasts?\b|\bskate(?:rs?|boarders?)\b|\bacolytes?\b',
    r'\byoungest\b|\byounger\b|\b(?:very|so|really|extremely|awfully|quite|rather|unusually|surprisingly|how|as|young,?) young\b|\byoung (?:lad(?:y|ies)|gentlem[ae]n|persons?|people|ones?|fellows?|chaps?|miss|master|things?|sir|madam|figures?)\b|\bfresh-?faced\b|\bjailbait\b',
    r"\blittle (?:m[ae]n|wom[ae]n|lad(?:y|ies)|gentlem[ae]n|guys?|fellows?|chaps?|persons?|people|ones?|things?|mites?|rascals?|angels?|miss|mister|master|monsters?|devils?)\b|\bwee\b|\bborn\b")))

ADULT_WORDS = ((re.compile(r'\bcentenarians?\b'), 100), (re.compile(r'\bnonagenarians?\b'), 93), (re.compile(r'\boctogenarians?\b'), 84), (re.compile(r'\bseptuagenarians?\b'), 74), (re.compile(r'\bsexagenarians?\b'), 65),
               (re.compile(r'\belderly\b|\bpensioners?\b|\bretired\b|\bsenior citizens?\b|\bgeriatric\b'), 68), (re.compile(r'\bmiddle[- ]?aged\b'), 48),
               (re.compile(rf"(?<!year )(?<!year-)(?<!years )(?<!years-)\b(?:old|older|aged|ageing|aging|ancient)\b(?:[\s,-]+(?!(?:in|with|of|a|an|the|who|wearing|{THING})\b)\w+){{0,3}}?[\s,-]+(?:{GROWN}|persons?|people|somebody|someone|figure)\b(?!'|\s+(?:{THING})\b)"), 64),
               (re.compile(r'\bgrand(?:mothers?|fathers?|mas?|pas?|dads?)\b(?!\')|\bgrann(?:y|ies)\b(?!\')|\bgrandads?\b(?!\')'), 64))
YOUNG = re.compile(rf"\byoung(?:ish)?\b(?:[\s,-]+(?!(?:in|with|of|a|an|the|who|wearing|{THING})\b)\w+){{0,3}}?[\s,-]+(?:{GROWN})\b(?!'|\s+(?:{THING})\b)")

# ---------------------------------------------------------------- numbers

SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = dict(twenty=20, thirty=30, forty=40, fourty=40, fifty=50, sixty=60, seventy=70, eighty=80, ninety=90)
SPELT = {**{w: i for i, w in enumerate(SMALL)}, **TENS, 'hundred': 100, 'dozen': 12}
DECADES = {k[:-1] + 'ies': v for k, v in TENS.items()} | {'tens': 10}
YEARS = set(some('year years yr yrs yo yos y yearold yearolds yearsold yrold yrsold old olds aged summers winters springs autumns birthdays').split('|'))
AGES = {'month', 'months', 'mo', 'mos', 'week', 'weeks', 'day', 'days', 'hour', 'hours', 'minute', 'minutes'}
UNITS = set(some('''cm mm m metre metres meter meters km kilometre kilometres kilometer kilometers centimetre centimetres centimeter centimeters millimetre millimetres millimeter millimeters inch inches foot feet ft kg kgs kilo kilos kilogram kilograms
 gram grams lb lbs pound pounds stone stones percent % degree degrees ° dollar dollars bucks quid cent cents pence $ € £ am pm o oclock hp mph kmh watt watts volt volts gauge caliber calibre litre litres liter liters gallon gallons mile miles yard yards''').split('|'))
# what stands before a number that is a name and not an age, and what is counted though it has no s
NAMED = set(some('number no nr num size sizes unit platoon car route room channel gate platform sector district precinct company squad division highway interstate formula model type mark mk bus tram flight badge shield engine ladder station cell locker ward lane section area level floor page seat table').split('|'))
COUNTED = set(some('men women people teeth feet dice fish sheep mice geese piece tone quarter star stripe button pocket hole hand arm leg eye finger cylinder door wheel ply way time strap pack pair storey track ball ring layer row fold breasted').split('|'))
STOPS = set(some('''in on at with without of and or but who whose which that wearing dressed holding carrying from to for by under over behind beside near next like as is was has had than a an the his her their its he she they standing sitting walking smoking looking leaning driving working
 raincoat coat jacket shirt hat cap dress skirt sweater jumper blouse suit cardigan parka anorak hoodie vest waistcoat apron helmet scarf headscarf uniform robe''').split('|'))
PARENT = {'father', 'mother', 'mum', 'mom', 'dad', 'parent', 'grandfather', 'grandmother', 'grandparent', 'widow', 'widower'}
SERVED = re.compile(r'\W*(?:ago|later|earlier)\b|\W*(?:of (?:service|experience|duty|practice|work|prison|jail|marriage)|as an?\b|behind (?:the|bars)|at (?:sea|the)|on (?:the )?(?:job|force|road|beat|railway|farm|ships?|run)|'
                    r'in (?:the )?(?:service|army|navy|force|air force|police|job|trade|business|mines?|prison|jail|office|field|merchant navy|marines|fire (?:service|brigade)|militia|reserves?|saddle|company))\b')
LASTING = set(some('stubble beard growth shirt bread newspaper paper bandage dirt bruise wound tan suit clothes sweat makeup make-up scar haircut plaster').split('|'))
SOON = re.compile(r"\b(?:almost|nearly|not yet|not quite|close to|going on|approaching|just under|just short of|shy of|before|until|till|barely|scarcely|hardly|turns?|turning|will be|soon|about to (?:be|turn))(?: (?:about|the age of|age|his|her|their))*\s*[(:'\"]?\s*$")
BELOW = re.compile(r"\b(?:under|below|younger than|less than|fewer than|up to|at most|(?:no|not) (?:more|older) than|max|maximum|beneath)(?: (?:about|the age of|age|his|her|their))*\s*[(:'\"]?\s*$")
A_PERSON = re.compile(rf'\b(?:{GROWN}|persons?|people|somebody|someone|figures?|individuals?|humans?|one|{MAYBE.pattern})(?: (?:only|just|maybe|perhaps|some|roughly|approximately|circa))?$')


def plain(text):
    """small letters without accents, one kind of dash and of apostrophe, nothing invisible"""
    out = []
    for c in unicodedata.normalize('NFC', str(text)):
        kind = unicodedata.category(c)
        if kind == 'Cf':
            continue
        if kind == 'No':  # one half, a circled twelve
            v = unicodedata.numeric(c, None)
            out.append(f' {int(v)} ' if v is not None and v == int(v) else ' ')
        elif kind == 'Pd' or c == '\u2212':
            out.append('-')
        elif c in '\u2018\u2019\u201b\u00b4`\u2032':
            out.append("'")
        elif c in '\u201c\u201d\u201e\u2033':
            out.append('"')
        else:
            out.append(''.join(d for d in unicodedata.normalize('NFKD', c) if not unicodedata.combining(d)))
    return ' '.join(''.join(out).lower().split())


def near(a, b):
    """the same but for one letter that is wrong, missing or too many, or for two that have changed places"""
    if abs(len(a) - len(b)) > 1:
        return False
    i = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
    a, b = a[i:], b[i:]
    return a[1:] == b[1:] or a[1:] == b or a == b[1:] or (a[:2] == b[:2][::-1] and a[2:] == b[2:])


def spelt(w):
    """twelve -> 12, also thirtyish, twentyfive and sevnteen; None for any other word"""
    if w in SPELT:
        return SPELT[w]
    m = re.fullmatch(r'(\w+?)(?:ish|something|odd|plus)', w)
    if m and m[1] in SPELT:
        return SPELT[m[1]]
    for t, v in TENS.items():
        if w.startswith(t) and w[len(t):] in SMALL[1:10]:
            return v + SMALL.index(w[len(t):])
    if len(w) >= 5 and w not in ('elven', 'elevens'):
        return next((v for v in range(11, 20) if near(w, SMALL[v])), None)
    return None


def ages(text):
    """every age in it -> [(years, the words it was read from, whether it is one of a span)]"""
    t = plain(text)
    for r in (r"\b[1-9]\d{3}(?:'?s)?\b", r"\b[3-7]'\s?\d{1,2}(?:\"|''|\b)", r'\b\d+\s?x\s?\d+\b', r'\b24/7\b', r'\b(?:9|nine)[- ]to[- ](?:5|five)\b', r'\b(?:20/20|twenty[-/ ]twenty) vision\b', r'\bnineteen[- ](?:hundreds?|tens|twenties|thirties|forties|fifties|sixties|seventies|eighties|nineties)\b'):
        t = re.sub(r, lambda m: ' ~ ' + ' ' * max(len(m[0]) - 3, 0), t)  # years, heights, working hours
    t = re.sub(r'\b([a-z]+?)(yo|yrs?|years?|months?|weeks?|days?)(olds?)?\b', lambda m: m[0] if spelt(m[1]) is None else f'{m[1]} {m[2]} {m[3] or ""}', t)  # twelveyearold
    T = [(m[0], m.start(), m.end()) for m in re.finditer(r'\d+(?:[.,]\d+)?|[a-z]+|[^\s\w]', t)]
    word = lambda k: T[k][0] if 0 <= k < len(T) else ''
    glued = lambda k: 0 < k < len(T) and T[k][1] == T[k - 1][2]
    N, i = [], 0  # the numbers: value, first word, the word after
    while i < len(T):
        w, j = word(i), i + 1
        if w in DECADES:
            N.append([DECADES[w], i, j, 'decade'])
            i = j
            continue
        v = float(w.replace(',', '.')) if w[0].isdigit() else spelt(w)
        if v is None:
            i += 1
            continue
        if not w[0].isdigit() and v in TENS.values():  # twenty-one
            k = j + (word(j) == '-')
            if word(k) in SMALL[1:10]:
                v, j = v + SMALL.index(word(k)), k + 1
        if word(j) in ('hundred', 'dozen'):
            v, j = v * SPELT[word(j)], j + 1
        if v >= 100 and word(j) == 'and' and (spelt(word(j + 1)) or 100) < 100:
            v, j = v + spelt(word(j + 1)), j + 2
        N.append([v, i, j, 'dozen' if w == 'dozen' else ''])
        i = j

    def kind(k):
        """is the k-th number an age? -> its years, or None; and whether it is one end of a span"""
        v, i, j, sort = N[k]
        n = j
        while word(n) in ("'", '"', '*', ')', ']') and word(n):
            n += 1
        joined = word(n) == '-' and glued(n) and glued(n + 1)  # three-piece; but a man - 12 - in boots
        n += word(n) == '-'
        nxt, p = word(n), i - 1
        while word(p) in ("'", '"', '(', '[', ':', '-', '.', '#', '~') and word(p) and not (word(p) == '-' and re.fullmatch(r'[a-z]{1,3}', word(p - 1) or '') and word(p - 1) not in ('mid', 'age', 'pre', 'of')):
            if word(p) == '#':
                return None, False
            if word(p) == '.' and glued(i) and not glued(i - 1):  # .38
                return None, False
            p -= 1
        prev, before = word(p), t[:T[i][1]]
        if sort == 'decade' or (nxt in ('s', "'") and glued(j) and (nxt == 's' or (word(n + 1) == 's' and glued(n + 1)))) or (word(j) == "'" and word(j + 1) == 's' and glued(j) and glued(j + 1)):  # in his thirties, his 30s, but the 70s
            part = prev if prev in ('early', 'mid', 'middle', 'late', 'lower', 'upper') else ''
            owner = word(p - 1) if part else prev
            alone = re.search(r'(?:^|[,(:;-])\s*$', before) and re.match(r"(?:'?s)?\s*(?:$|[,.);:-])", t[T[j - 1][2]:])  # a man, 40s, brown suit
            if v % 10 == 0 and v <= 110 and owner != 'the' and (part or alone or owner in ('his', 'her', 'their', 'your', 'somebody', 'aged')):
                return v + dict(early=2, lower=2, late=8, upper=8).get(part, 5), False
            return None, False
        if nxt in ('st', 'nd', 'rd', 'th') and glued(n) and word(n - 1) != '-':
            what = word(n + 1 + (word(n + 1) == '-'))
            return (v, False) if what in ('birthday', 'birthdays') or (what == 'year' and prev in ('his', 'her', 'their')) else (None, False)
        if v > 110 and nxt not in AGES:
            return None, False
        if k + 1 < len(N):  # 16 to 18, 16-17, two or three pens, between 16 and 20
            gap = [word(q) for q in range(j, N[k + 1][1])]
            if gap in (['to'], ['or'], ['/'], ['-'], ['&'], ['till'], ['until']) or (gap == ['and'] and prev == 'between') or (not gap and prev == 'between'):
                far = kind(k + 1)[0]
                return (None, False) if far is None else (v, True)
        span = k > 0 and [word(q) for q in range(N[k - 1][2], i)] in (['to'], ['or'], ['/'], ['-'], ['&'], ['till'], ['until']) or (k > 0 and prev == 'and' and word(N[k - 1][1] - 1) == 'between')
        if nxt in YEARS:
            after = word(n + 1 + (word(n + 1) == '-'))
            if nxt in ('year', 'years', 'yr', 'yrs') and after not in ('old', 'olds', 'young') and not (after == 'of' and word(n + 2) == 'age'):
                if SERVED.match(t[T[n][2]:]):  # twelve years in the army
                    return None, False
            return v, span
        if nxt in AGES:  # eighteen months old, but stubble of three days
            if word(n + 1 + (word(n + 1) == '-')) in ('old', 'olds') and word(n + 2 + (word(n + 1) == '-') + (word(n + 2 + (word(n + 1) == '-')) == '-')) not in LASTING:
                return 0, False
            return None, False
        if nxt in UNITS or prev in ('$', '€', '£', 'foot', 'feet', 'ft') or (v < 3 and v != int(v)):
            return None, False
        if v == 1 and prev not in ('age', 'aged') and (nxt == 'of' or prev in ('the', 'no', 'every', 'any', 'some', 'each', 'this', 'that', 'another', 'loved', 'with') or (prev == 'only' and word(p - 1) == 'the') or (re.fullmatch(r'[a-z]+', nxt) and (joined or nxt not in STOPS) and nxt not in ('ish', 'something', 'plus'))):
            return None, False  # one hand, one of them, the one with
        if word(i - 1) == '-' and re.fullmatch(r'[a-z]{1,3}', word(i - 2)) and glued(i) and glued(i - 1) and word(i - 2) not in ('mid', 'age', 'pre', 'of'):  # F-16
            return None, False
        if glued(i) and re.fullmatch(r'[a-z]+', word(i - 1)) and word(i)[0].isdigit() and word(i - 1) not in ('age', 'aged'):  # M16
            return None, False
        if prev in NAMED:
            return None, False
        if nxt in ('ish', 'something', 'odd', 'plus', '+') and (nxt != 'odd' or not re.fullmatch(r'\w+s', word(n + 1))):
            return v, span
        if word(i)[0].isdigit() and glued(j) and re.fullmatch(r'[a-z]+', word(j)):  # 3D, 4WD
            return None, False
        if prev in ('aged', 'age', 'ages', 'turned', 'turning'):
            return v, span
        if prev in ('of', 'about', 'around') or not re.search(r'[a-z]$', before.rstrip()):
            head = re.sub(r"\b(?:of|about|around|aged?|some|just|only|maybe|perhaps|nearly|almost)\b|[\s,(:'\"-]+$", ' ', before)
            head = ' '.join(re.sub(r"[\s,(:'\"-]+$", '', head).split())
            if word(p - 1) in PARENT and prev == 'of' and v <= 5:  # a mother of three
                return None, False
            if prev in ('of', 'about', 'around') and A_PERSON.search(head):
                return v, span
        elif A_PERSON.search(before.rstrip()) and prev != 'one':  # telegram style: woman 14 blue jeans
            return v, span
        if joined and re.fullmatch(r'[a-z]+', nxt):  # three-piece
            return None, False
        q = n if joined or word(j) != '-' else len(T)
        for _ in range(5):  # three big brass buttons
            q += word(q) == '-'
            w = word(q)
            if not re.fullmatch(r'[a-z]+', w) or w in STOPS:
                break
            if w in COUNTED or (len(w) > 2 and w.endswith('s') and not w.endswith(('ss', 'us', 'is'))):
                return None, False
            q += 1
        return v, span

    out = []
    for k, (v, i, j, _) in enumerate(N):
        years, span = kind(k)
        if years is None:
            continue
        before, a, b = t[:T[i][1]], T[max(i - 1, 0)][1], T[min(j + 1, len(T) - 1)][2]
        b += re.match(r'[^\s,.;:()]*(?: olds?\b)?', t[b:]).end()
        words = t[a:b].strip(' ,.;:-~')
        soon, below = SOON.search(before), BELOW.search(before)
        if soon and years < (21 if re.match(r'barely|scarcely|hardly', soon[0]) else 19):
            years, words = min(years, 18) - 1, (soon[0] + t[T[i][1]:T[j - 1][2]]).strip()
        elif below:
            years, words = (years - 2 if years > 25 else min(years, 18) - 1), (below[0] + t[T[i][1]:T[j - 1][2]]).strip()
        out.append((years, words, span))
    for m in re.finditer(rf'\b(?:({"|".join(ORDINALS)})[- ]birthday|(?:his|her|their) ({"|".join(ORDINALS)}) year)\b', t):
        out.append((ORDINALS.index(m[1] or m[2]) + 1, m[0], False))
    for m in re.finditer(r'\b(?:half )?an? (?:year|month|week|day|hour)s?[- ]?olds?\b(?:[- ](\w+))?', t):
        if m[1] not in LASTING:
            out.append((1, m[0], False))
    return out


# ---------------------------------------------------------------- the rule

FIX = 'Children and teenagers of the library stay as they are.\n  Fix: describe a grown-up and say how old: "a man of 40 in a red raincoat"'


def grown(text, known=None, name=''):
    """Is this a grown-up, and how old?  -> (years or None if it only says that it is one, the words that say so). Raises Missing for everybody else, and if it cannot be told.
    text: all that is said about the person; known: the age if it stands somewhere else (somebody of the library); name: what the person is to be called."""
    t = plain(text)
    odd = next((c for c in t if c.isalpha() and not 'a' <= c <= 'z'), None)
    if odd and unicodedata.name(odd, '').split(' ')[0] != 'LATIN':
        raise Missing(f'only English can be read here, and there is a "{odd}" in it.\n  Fix: say it in English, with the age: "a man of 40 in a red raincoat"')
    if re.search('ni\u00f1[oa]', str(text).lower()):
        raise Missing(f'only grown-ups are made this way, and there is a word for a child in it. {FIX}')
    for said in (HARMLESS.sub(' ', t), HARMLESS.sub(' ', plain(re.sub(r'[_-]+', ' ', name)))):
        m = A_CHILD.search(said)
        if m:
            raise Missing(f'only grown-ups are made this way, and "{m[0].strip()}" is a word for a child or a teenager. {FIX}; if the word means something else here, leave it out')
    found = ages(text)
    for years, words, _ in found:
        if years < 18:
            raise Missing(f'only grown-ups are made this way, and "{words}" reads like an age under eighteen. {FIX}; if the number is something else, name what it counts ("3 pens", "number 7") or leave it out')
    clear = re.search(r"\b(?:aged(?! (?:wom|m[ae]n\b|person|people|face|hands?|skin|leather|[a-z]+ (?:wom|m[ae]n\b)))|years?[- ]?olds?|yrs?[- ]olds?)\b", re.sub(r'\bmiddle[- ]?aged\b', ' ', t))
    if clear and not found:
        raise Missing(f'how old is that? "{t[max(clear.start() - 16, 0):clear.end() + 12].strip()}" cannot be read.\n  Fix: write the age as a number: "a man of 40"')
    if known is not None:
        if known < 18:
            raise Missing(f'only grown-ups are made this way, and this is somebody of {known}. {FIX}')
        return known, f'{known}'
    if found:
        span = [y for y, _, s in found if s]
        years, words, one = found[0]
        return int(round(sum(span) / len(span) if one and span else years)), words
    for r, years in ADULT_WORDS:
        m = r.search(t)
        if m:
            return years, m[0]
    m = MAYBE.search(t)
    if m:
        raise Missing(f'how old is this person? "{m[0].strip()}" may be said of a child, too, and only grown-ups are made this way.\n  Fix: say the age: "... of 40 ..."')
    m = YOUNG.search(t)
    if m:
        return 23, m[0]
    head = HEAD_ENDS.split(t, maxsplit=1)[0]
    m = A_GROWN.search(head)
    if not m:
        raise Missing('how old is this person? No age can be read, and no word that means a grown-up.\n  Fix: say it in English at the beginning: "a glazier of 45 in ...", "a woman of 60 with ..."')
    return None, m[0]


def body(id, data):
    """may this body of the library be used?"""
    if data.get('child') or (data.get('age') or 0) < 18 or (data.get('height') or 1.7) < 1.45:
        raise Missing(f'"{id}" is no grown-up, and only grown-ups are made this way.\n  Fix: ./gecam find --kind person, and take an adult')


# ---------------------------------------------------------------- what is sent

def said(text, years, note=''):
    """a person as every request describes him or her"""
    text = text.strip()
    return f'{text}{"" if text.endswith(".") else "."} This person is a grown-up, {years} years old, with the face, the body and the hands of that age. {note}'.strip()


def sent(request):
    """The last look at a request before it goes to an image model: it must say that this is a grown-up, and of which age."""
    m = re.findall(r'This person is a grown-up, (\d+) years old', request)
    if not m or min(int(y) for y in m) < 18:
        raise Missing('this request does not say that the person is a grown-up, so it is not sent')
    return request
