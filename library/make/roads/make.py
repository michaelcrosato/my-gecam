"""Makes library/roads and library/index/roads.json (maintainers only; games never need this). Needs numpy and Pillow 11.3+ with AVIF.
   python library/make/roads/make.py <folder>
<folder> holds the raw tiling pictures as <name>_c.avif (colour), <name>_n.avif (normal x, normal y, roughness), <name>_e.avif (glow), a materials.json
that says where each came from, foliage cards <name>_c/_n.avif in veg/, and Overpass.ttf (OFL). The facades of library/pictures are used as well."""
import json, sys, math, pathlib, numpy as np
from PIL import Image
import signs
src, here = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent
lib = here.parents[1]; out = lib / 'roads'; out.mkdir(exist_ok=True); [f.unlink() for f in out.glob('*.avif')]; signs.US = str(src / 'Overpass.ttf')
info = {m['slug']: m for m in json.loads((src / 'materials.json').read_text())}
index = {}
def add(id, kind, about, files, data=None, needs=None, licence='CC0-1.0', author='', source='', **more):
    index[id] = dict(kind=kind, hidden=True, about=about, files=files, **(dict(needs=needs) if needs else {}), data=data or {}, bytes=sum((lib / f).stat().st_size for f in files.values()), licence=licence, author=author, source=source, **more)
rgb = lambda p, s=None: np.asarray((lambda i: i.resize(s, Image.LANCZOS) if s else i)(Image.open(p).convert('RGB')), np.float32) / 255
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, 1) ** (1 / 2.4) - .055)
pic = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))

# ---------------------------------------------------------------- tiling surfaces: colour, and normal x, y with roughness in blue
SURFACES = dict(asphalt_clean=2, asphalt_cracked=2, asphalt_track=2, asphalt_pit=2, concrete_wall=3, concrete_boards=2, concrete_grey=2.5, tiles_tunnel=1.5, gravel_grey=2, gravel_road=3, grass_lawn=1.5, grass_withered=2,
    rock_face=3, rock_cliff=5, wall_stone_japan=2, sand_dense=2, ground_red_dry=3, forest_leaves_decay=2, field_dirt_aerial=30, metal_corrugated=2)
for n, metres in SURFACES.items():
    m, files = info[n], {}
    for k in 'cn':
        f = src / f'{n}_{k}.avif'; (out / f.name).write_bytes(f.read_bytes()); files[k] = f'roads/{f.name}'
    c = lin(rgb(src / f'{n}_c.avif')).reshape(-1, 3).mean(0)
    add('road_' + n, 'roadskin', m['desc'], files, dict(metres=metres, mean=[round(float(v), 4) for v in c]), licence=m['license'], author=m['author'], source=m['source'])

# ---------------------------------------------------------------- building fronts: even window grids, and a glow picture in which every window is lit
S = 512
def even(a, rows, cols):
    """Stretches a photograph so that its floors and windows sit on an even grid. rows, cols: borders between cells, 0..1."""
    h, w = a.shape[:2]; y = np.interp((np.arange(S) + .5) / S, np.linspace(0, 1, len(rows)), rows) * h - .5; x = np.interp((np.arange(S) + .5) / S, np.linspace(0, 1, len(cols)), cols) * w - .5
    y0, x0 = np.clip(np.floor(y).astype(int), 0, h - 2), np.clip(np.floor(x).astype(int), 0, w - 2); fy, fx = (y - y0)[:, None, None], (x - x0)[None, :, None]
    g = lambda i, j: a[y0 + i][:, x0 + j]
    return (g(0, 0) * (1 - fy) + g(1, 0) * fy) * (1 - fx) + (g(0, 1) * (1 - fy) + g(1, 1) * fy) * fx
def light_all(glow, nr, nc, floor=.10, seed=3):
    """Gives dark windows the light of a lit one from the same photograph."""
    r = np.random.default_rng(seed); ch, cw = S / nr, S / nc; g = lin(glow); out_ = g.copy(); cell = lambda i, j: (slice(round(i * ch), round((i + 1) * ch)), slice(round(j * cw), round((j + 1) * cw)))
    level = np.array([[np.percentile(g[cell(i, j)].max(2), 90) for j in range(nc)] for i in range(nr)]); lit = [(i, j) for i in range(nr) for j in range(nc) if level[i, j] > floor * level.max()]
    for i in range(nr):
        for j in range(nc):
            if (i, j) in lit: continue
            a, b = lit[r.integers(len(lit))]; t, s = cell(i, j), g[cell(a, b)]; h, w = out_[t].shape[:2]
            out_[t] = np.asarray(Image.fromarray((srgb(s) * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255 if False else lin(np.asarray(Image.fromarray((srgb(s) * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255)
    return srgb(out_), len(lit)
P = lib / 'pictures'; px = lambda l, n: [v / n for v in l]; flat = lambda n: list(np.linspace(0, 1, n + 1))
FRONTS = [ # name, colour, glow, borders between floors, borders between columns, floors, columns, metres per column, metres per floor, cd/m2 of a lit window
    ('tower', P / 'facade_tokyo_tower.avif', P / 'facade_tokyo_tower.glow.avif', px([10, 102.6, 195.2, 287.8, 380.4, 473, 565.6, 658.2, 750.8], 760), flat(10), 8, 10, 3.2, 3.7, 62),
    ('flats', P / 'facade_tokyo_flats.avif', P / 'facade_tokyo_flats.glow.avif', px([10, 139, 266, 392, 510, 630, 756], 760), px([4, 190, 380, 570, 757], 760), 6, 4, 5.6, 2.85, 34),
    ('office', P / 'facade_tokyo_office.avif', P / 'facade_tokyo_office.glow.avif', px([6, 145, 283, 414, 537, 650, 757], 760), px([2, 160, 312, 455, 612, 758], 760), 6, 5, 3.4, 3.4, 48),
    ('narrow', P / 'facade_tokyo_narrow.avif', P / 'facade_tokyo_narrow.glow.avif', flat(5), flat(3), 5, 3, 4.6, 3.1, 60),
    ('strips', src / 'facade_night_strips_c.avif', src / 'facade_night_strips_e.avif', flat(12), flat(16), 12, 16, 1.7, 3.5, 46),
    ('dark', src / 'facade_night_dark_c.avif', src / 'facade_night_dark_e.avif', flat(12), flat(8), 12, 8, 3.2, 3.4, 48),
    ('glass', src / 'facade_night_glass_c.avif', src / 'facade_night_glass_e.avif', flat(16), flat(16), 16, 16, 2.2, 3.8, 42),
    ('brick', src / 'facade_night_brown_c.avif', src / 'facade_night_brown_e.avif', flat(6), flat(6), 6, 6, 3.0, 3.2, 34),
    ('blank', src / 'concrete_wall_c.avif', None, flat(6), flat(6), 6, 6, 3.0, 3.0, 0),
]
C, G, meta = [], [], []
for n, c, g, rows, cols, nr, nc, mw, mh, nits in FRONTS:
    day = even(rgb(c), rows, cols); lit = 0
    if n in ('strips', 'dark', 'glass', 'brick'): day = srgb(lin(day) * {'glass': .7, 'brick': .55}.get(n, .8))
    if g is None: glow = np.zeros_like(day); q = np.tile(np.asarray(pic(day).resize((S // 6, S // 6), Image.LANCZOS), np.float32) / 255, (7, 7, 1))[:S, :S]; day = q * (.9 - .22 * (np.arange(S) % (S / 6) < 1.6))[:, None, None]
    else:
        glow = even(rgb(g), rows, cols); glow = np.clip((glow - .04) / .96, 0, 1)
        if n == 'brick': day, glow = (np.roll(a, (-round(S * 31 / 380), -round(S * 39 / 380)), (0, 1)) for a in (day, glow)) # its windows lie across the edges of the picture
        if n not in ('narrow', 'glass'): glow, lit = light_all(glow, nr, nc, .25 if n == 'brick' else .12)
        if n == 'glass': glow, lit = light_all(glow, nr, 4, .1)
    if n in ('brick', 'glass'): # the lit windows are painted into the colour picture: take them out again, or they would shine by day
        k = np.clip(glow.max(2, keepdims=True) * 1.6, 0, 1); day = day * (1 - k) + np.array([.055, .065, .08]) * k
    if n == 'glass': day = np.maximum(day, np.array([.13, .17, .19]) * (.8 + .4 * (np.arange(S) % 32 > 2))[None, :, None] * (.7 + .5 * (np.arange(S) % 32 > 5))[:, None, None])
    C.append(day); G.append(glow); meta.append(dict(name=n, floors=nr, columns=nc, w=mw, h=mh, nits=nits)); print(n, 'lit windows in the photograph:', lit)
pic(np.concatenate(C)).save(out / 'fronts_c.avif', quality=58, speed=4); pic(np.concatenate(G)).save(out / 'fronts_e.avif', quality=52, speed=4)
add('road_fronts', 'roadfronts', 'Nine building fronts for whole cities beside a road, with every window lit', dict(c='roads/fronts_c.avif', e='roads/fronts_e.avif'), dict(fronts=meta), author='made for this library with an image model; ambientCG (Lennart Demes)', source='library/make/pictures.json, https://ambientcg.com')

# ---------------------------------------------------------------- signs and painted marks
for id, about, table, width, q in (('road_signs_jp', 'Japanese expressway and mountain road signs around 1993', signs.SIGNS_JP, 1536, 62), ('road_signs_us', 'American highway signs, European country signs, race track and airfield boards', signs.SIGNS_US, 1536, 62), ('road_marks', 'Words, digits and arrows painted on roads and runways', signs.MARKS, 1024, 60)):
    im, at = signs.atlas(table, width); f = f"{id[5:]}.avif"
    if id == 'road_marks': im = im.getchannel('A').convert('RGB')
    im.save(out / f, quality=q, speed=4); print(id, im.size, (out / f).stat().st_size)
    add(id, 'roadatlas', about, dict(c=f'roads/{f}'), dict(at=at), author='gecam; lettering Overpass (Delve Withrington) and Noto Sans CJK (Adobe, Google), OFL-1.1', source='library/make/roads/signs.py')

# ---------------------------------------------------------------- foliage cards
cards = json.loads((src / 'veg/cards.json').read_text())
def leaf(n, im, tiles, credit):
    im.save(out / f'leaf_{n}.avif', quality=55, speed=4); a = np.asarray(im, np.float32) / 255; w = a[..., 3:]; mean = (lin(a[..., :3]) * w).sum((0, 1)) / w.sum()
    add('road_leaf_' + n, 'roadleaf', 'Foliage cut-outs beside roads: ' + n.replace('_', ' '), dict(c=f'roads/leaf_{n}.avif'), dict(tiles=tiles, mean=[round(float(v), 4) for v in mean]), author=credit.split(':')[0], source='https://ambientcg.com' if 'ambientCG' in credit else 'https://polyhaven.com')
def spray(name, sources, n, seed, size=1.7, T=512):
    """A bough: many small twigs laid over each other, dark ones behind, so that a tree needs few cards and still has small leaves and holes to see through."""
    r = np.random.default_rng(seed); sheet = Image.new('RGBA', (2 * T, 2 * T), (0, 0, 0, 0)); twigs = []
    for s_, tint in sources:
        im = Image.open(src / f'veg/{s_}_c.avif').convert('RGBA')
        for t in cards[s_]['tiles']: u = t['u']; W, H = im.size; twigs.append((im.crop((round(u[0] * W), round((1 - u[3]) * H), round(u[2] * W), round((1 - u[1]) * H))), t['w'], tint))
    for k in range(4):
        tile = Image.new('RGBA', (T, T), (0, 0, 0, 0)); spots = []
        for i in range(n): a, d = r.uniform(-1.25, 1.25), r.uniform(0, 1) ** .7; spots.append((.5 + math.sin(a) * d * .36, .9 - math.cos(a) * d * .72 - .06, a + r.normal(0, .5)))
        spots.sort(key=lambda p: r.uniform(0, 1))
        for i, (x, y, a) in enumerate(spots):
            tw, w, tint = twigs[r.integers(len(twigs))]; px_ = max(24, round(w * .34 / size * T * r.uniform(.8, 1.25))); t = tw.resize((px_, round(px_ * tw.height / tw.width)), Image.LANCZOS); k_ = (.45 + .6 * i / n) * r.uniform(.85, 1.15)
            q = np.asarray(t, np.float32); q = np.concatenate([np.clip(q[..., :3] * k_ * np.array(tint), 0, 255), q[..., 3:]], 2).astype(np.uint8); t = Image.fromarray(q).rotate(-math.degrees(a), expand=True, resample=Image.BICUBIC)
            tile.alpha_composite(t, (max(0, min(T - t.width, round(x * T - t.width / 2))), max(0, min(T - t.height, round(y * T - t.height / 2)))))
        sheet.paste(tile, ((k % 2) * T, (k // 2) * T))
    # Colour runs on under the clear parts, or the edges of small copies turn dark.
    a = np.asarray(sheet, np.float32); m = a[..., 3:] > 40; mean = (a[..., :3] * m).sum((0, 1)) / m.sum(); a = np.concatenate([np.where(m, a[..., :3], mean), a[..., 3:]], 2).astype(np.uint8)
    leaf(name, Image.fromarray(a), [dict(u=[(k % 2) * .5 + .002, (k // 2) * .5 + .002, (k % 2) * .5 + .498, (k // 2) * .5 + .498], w=size, h=size) for k in range(4)], 'ambientCG (CC0)')
for n in ('fir', 'shrub', 'undergrowth', 'grass_dry', 'grass_green'):
    leaf(n, Image.open(src / f'veg/{n}_c.avif').convert('RGBA'), [dict(u=[t['u'][0], round(1 - t['u'][3], 4), t['u'][2], round(1 - t['u'][1], 4)], w=t['w'], h=t['h']) for t in cards[n]['tiles']], cards[n]['source'])
spray('broad', [('oak_summer', (.95, 1, .8)), ('maple_summer', (1.15, 1.1, .9)), ('beech_summer', (.8, .85, .7))], 34, 5)
spray('autumn', [('autumn', (1, .95, .9)), ('autumn', (.9, .8, .7)), ('oak_summer', (1.25, .95, .5))], 34, 8)

# ---------------------------------------------------------------- what each generator needs
kit = lambda *names: ['road_' + n for n in names]
PLACES = json.loads((here / 'places.json').read_text())
for name, p in PLACES.items(): add('place:' + name, 'kit', p['about'], {}, needs=kit(*p['roads']) + p.get('also', []), author='gecam', source='engine/src/place/roads', licence='MIT')
(lib / 'index' / 'roads.json').write_text(json.dumps(index, ensure_ascii=False, indent=1) + '\n')
print(len(index), 'items', round(sum(i['bytes'] for i in index.values()) / 1e6, 2), 'MB')
