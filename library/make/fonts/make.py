#!/usr/bin/env python3
"""Makes the fonts of the library: fetches the originals, cuts them down to the letters a game needs, writes woff2 and index.json.
Maintainers only; games never need this.

    uv run --with fonttools --with brotli python library/make/fonts/make.py

Originals are kept in .work/ui/fonts/src, so a second run needs no network. The cut-down fonts get names of their own, because the
licences reserve the original names; the copyright and licence lines stay inside each file.
"""
import json, pathlib, urllib.request
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SRC, OUT = ROOT / '.work/ui/fonts/src', ROOT / 'library/fonts'
GOOGLE, CTAN = 'https://raw.githubusercontent.com/google/fonts/main/', 'https://mirrors.ctan.org/fonts/tex-gyre/opentype/'

chars = lambda *r: {c for a, b in r for c in range(a, b + 1)}
ASCII = chars((0x20, 0x7E))
LATIN = ASCII | chars((0xA0, 0xFF), (0x152, 0x153), (0x160, 0x161), (0x178, 0x178), (0x17D, 0x17E), (0x2013, 0x2014), (0x2018, 0x201A), (0x201C, 0x201E), (0x2022, 0x2022), (0x2026, 0x2026), (0x20AC, 0x20AC), (0x2122, 0x2122), (0x2212, 0x2212))
EUROPE = LATIN | chars((0x100, 0x17F))
KANA = chars((0x3041, 0x3096), (0x30A1, 0x30FC), (0x3001, 0x3002), (0x300C, 0x300F)) | {ord(c) for c in '！？：／・〜（）％＋－々〇'}
KANJI = {ord(c) for c in (HERE / 'kanji.txt').read_text('utf8') if c > '\u2fff'}

FONTS = {
    'font_broadcast': dict(file='broadcast', url=CTAN + 'texgyreheros-bold.otf', src='tg-heros-bold.otf', chars=EUROPE, name='Gecam Broadcast',
        about='Bold sans of television captions and news graphics, 1980s and 90s', tags=['caption', 'news', 'sans', 'bold', 'helvetica'],
        licence='GUST Font License 1.0', author='B. Jackowski and J. M. Nowacki (GUST), after URW', source='https://www.gust.org.pl/projects/e-foundry/tex-gyre/heros'),
    'font_network': dict(file='network', url=CTAN + 'texgyreheroscn-bold.otf', src='tg-heroscn-bold.otf', chars=LATIN, name='Gecam Network',
        about='Condensed bold sans of American network sports graphics, 1980s', tags=['sports', 'scoreboard', 'network', 'condensed', 'race', 'helvetica'],
        licence='GUST Font License 1.0', author='B. Jackowski and J. M. Nowacki (GUST), after URW', source='https://www.gust.org.pl/projects/e-foundry/tex-gyre/heros'),
    'font_race': dict(file='race', url=GOOGLE + 'ofl/archivo/Archivo-Italic%5Bwdth,wght%5D.ttf', src='Archivo-Italic.ttf', axes=dict(wght=900, wdth=125), chars=ASCII | {0xD7, 0x2013, 0x2019, 0x2022}, name='Gecam Race',
        about='Wide black italic of racing videos and motorsport titles', tags=['race', 'title', 'italic', 'wide'],
        licence='OFL-1.1', author='Omnibus-Type', source='https://github.com/Omnibus-Type/Archivo'),
    'font_gothic_jp': dict(file='gothic-jp', url=GOOGLE + 'ofl/mplus1p/MPLUS1p-Black.ttf', src='MPlus1p-Black.ttf', chars=ASCII | KANA | KANJI, name='Gecam Gothic JP',
        about='Heavy Japanese gothic of 1990s television and car videos: kana and the kanji racing needs', tags=['japanese', 'race', 'kanji', 'caption'],
        licence='OFL-1.1', author='The M+ Project Authors', source='https://github.com/coz-m/MPLUS_FONTS'),
    'font_hand': dict(file='hand', url=GOOGLE + 'ofl/coveredbyyourgrace/CoveredByYourGrace.ttf', src='CoveredByYourGrace.ttf', chars=LATIN, name='Gecam Hand',
        about='Felt-tip handwriting as on a cassette label', tags=['handwriting', 'label', 'marker', 'tape'],
        licence='OFL-1.1', author='Kimberly Geswein', source='https://fonts.google.com/specimen/Covered+By+Your+Grace'),
    'font_typewriter': dict(file='typewriter', url=GOOGLE + 'ofl/courierprime/CourierPrime-Bold.ttf', src='CourierPrime-Bold.ttf', chars=LATIN, name='Gecam Typewriter',
        about='Office typewriter for forms, evidence labels and reports', tags=['typewriter', 'form', 'police', 'mono'],
        licence='OFL-1.1', author='Alan Dague-Greene for Quote-Unquote Apps', source='https://github.com/quoteunquoteapps/CourierPrime'),
    'font_film': dict(file='film', url=CTAN + 'texgyrepagella-bold.otf', src='tg-pagella-bold.otf', chars=LATIN, name='Gecam Film',
        about='Bookish serif of documentary film titles', tags=['serif', 'documentary', 'film', 'title'],
        licence='GUST Font License 1.0', author='B. Jackowski and J. M. Nowacki (GUST), after URW', source='https://www.gust.org.pl/projects/e-foundry/tex-gyre/pagella'),
}

def fetch(f):
    p = SRC / f['src']
    if not p.exists():
        SRC.mkdir(parents=True, exist_ok=True)
        p.write_bytes(urllib.request.urlopen(urllib.request.Request(f['url'], headers={'User-Agent': 'font-build'}), timeout=120).read())
    return p

def make(id, f):
    font = TTFont(fetch(f), recalcTimestamp=False)  # the same input gives the same file
    if 'axes' in f: font = instancer.instantiateVariableFont(font, f['axes'], inplace=False)
    have = set(font.getBestCmap())
    o = subset.Options(flavor='woff2', layout_features=['kern', 'liga', 'mark', 'mkmk', 'ccmp', 'locl', 'vert', 'vrt2'], name_IDs=[0, 13, 14], hinting=False, desubroutinize=True, notdef_outline=True, drop_tables=['DSIG', 'FFTM', 'GDEF'] if 'jp' in id else ['DSIG', 'FFTM'])
    s = subset.Subsetter(o); s.populate(unicodes=f['chars'] & have); s.subset(font)
    n = font['name']
    n.names = [r for r in n.names if r.nameID in (0, 13, 14) and r.platformID == 3 and r.langID == 0x409][:3] + []
    for i, t in ((1, f['name']), (2, 'Regular'), (4, f['name']), (6, f['name'].replace(' ', ''))): n.setName(t, i, 3, 1, 0x409)
    if 'GUST' in f['licence']: # these keep their licence in a file beside the font; ours carries it along
        n.setName('Released under the GUST Font License, a free licence based on the LPPL. Changed from the original: fewer letters, another name.', 13, 3, 1, 0x409); n.setName('https://www.gust.org.pl/fonts/licenses/GUST-FONT-LICENSE.txt', 14, 3, 1, 0x409)
    out = OUT / (f['file'] + '.woff2'); OUT.mkdir(parents=True, exist_ok=True)
    font.flavor = 'woff2'; font.save(out)
    lost = sorted(f['chars'] - have)
    print(f"{id:16} {out.stat().st_size / 1024:6.1f} KB  {len(f['chars'] & have)} characters" + (f"  not in the original: {''.join(map(chr, lost))[:60]}" if lost else ''))
    return dict(kind='font', about=f['about'], tags=f['tags'], files=dict(font=f"fonts/{f['file']}.woff2"), data=dict(family='gc-' + f['file']), bytes=out.stat().st_size, licence=f['licence'], author=f['author'], source=f['source'], always=True)

if __name__ == '__main__':
    index = {id: make(id, f) for id, f in FONTS.items()}
    (HERE / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=1) + '\n', 'utf8')
    print(f"{sum(i['bytes'] for i in index.values()) / 1024:.0f} KB together")
