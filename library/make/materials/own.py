# Wallpapers, cloth, stains and printed sheets out of the raw pictures of sheets.mjs. Runs inside build.py.
from scipy import ndimage as nd
rng = np.random.default_rng(7)
raw = lambda n: np.asarray(Image.open(RAW / f'{n}.png').convert('RGB'), np.float32) / 255
def cell(a, cols, rows, c, r, inset=.012):
    h, w = a.shape[:2]; x0, x1, y0, y1 = w * c / cols, w * (c + 1) / cols, h * r / rows, h * (r + 1) / rows; i, j = (x1 - x0) * inset, (y1 - y0) * inset
    return a[int(y0 + j):int(y1 - j), int(x0 + i):int(x1 - i)]
def size(a, w, h): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255
def noise(n, period):  # tiling cloud, mean 0, deviation 1
    f = np.fft.fft2(rng.standard_normal((n, n))); k = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)); a = np.fft.ifft2(f * np.exp(-(k * period / n) ** 2)).real; return (a - a.mean()) / a.std()
def put(a, name, q=46): return save(Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)), name, q)
def bumps(h, id, strength, rough):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength; l = np.sqrt(dx * dx + dy * dy + 1)
    return normal_files(id, .5 - dx / l / 2, .5 + dy / l / 2, np.broadcast_to(rough, h.shape).astype(np.float32))

# --- wallpapers: printed motifs cut out and set in a half-drop repeat on aged paper
M = raw('motifs_flowers'); ground = np.median(M[:40].reshape(-1, 3), 0)
def motif(c, r, px, tint=None):
    a = cell(M, 4, 3, c, r, .02); d = np.linalg.norm(a - ground, axis=2); alpha = np.clip((d - .055) / .11, 0, 1); alpha = nd.gaussian_filter(alpha, .7); ys, xs = np.where(alpha > .4); a, alpha = a[ys.min():ys.max(), xs.min():xs.max()], alpha[ys.min():ys.max(), xs.min():xs.max()]
    if tint is not None: a = np.asarray(tint) * (.55 + .6 * a.mean(2, keepdims=True))
    k = px / max(a.shape[:2]); w, h = max(4, round(a.shape[1] * k)), max(4, round(a.shape[0] * k)); return np.dstack([size(a, w, h), size(np.repeat(alpha[..., None], 3, 2), w, h)[..., 0]])
def paste(t, m, cx, cy, flip=False):
    if flip: m = m[:, ::-1]
    n = t.shape[0]; ys = (np.arange(m.shape[0]) + round(cy - m.shape[0] / 2)) % n; xs = (np.arange(m.shape[1]) + round(cx - m.shape[1] / 2)) % t.shape[1]; g = np.ix_(ys, xs); t[g] = t[g] * (1 - m[..., 3:]) + m[..., :3] * m[..., 3:]
hexc = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
def paper(id, about, tags, metres, bg, items, stripes=None, n=512):
    t = np.ones((n, n, 3), np.float32) * hexc(bg); x = np.arange(n) / n
    for (at, width, colour) in stripes or []: w = np.clip((width / 2 - np.abs((x - at + .5) % 1 - .5)) * n + .5, 0, 1); t = t * (1 - w[None, :, None]) + hexc(colour) * w[None, :, None]
    for (c, r, px, spots, tint) in items:
        m = motif(c, r, px * n, hexc(tint) if tint else None)
        for i, (u, v) in enumerate(spots): paste(t, m, u * n, v * n, i % 2 == 1)
    t *= (1 + .012 * noise(n, 3) + .02 * noise(n, 60))[..., None]; t = nd.gaussian_filter(t, (.5, .5, 0)) * np.array([1, .985, .95])  # printed long ago
    entry(id, f'{about} (one repeat is {metres:g} m)', ['wall', 'wallpaper', 'house', *tags], {'color': put(t, id + '.c.avif')}, dict(metres=metres, surface='concrete', rough=.88))
drop = [(.25, .25), (.75, .75)]
paper('wallpaper_roses', 'Wallpaper: bunches of pink roses between thin stripes on cream, 1950s to 1980s', ['living', 'bedroom', 'roses'], .56, '#e9dcc0', [(0, 0, .36, drop, None)], [(0, .012, '#cf9d97'), (.5, .012, '#cf9d97'), (.03, .006, '#b9c0a0'), (.53, .006, '#b9c0a0')])
paper('wallpaper_blue_sprigs', 'Wallpaper: small blue flowers on pale blue-grey, 1980s', ['bedroom', 'bathroom', 'blue'], .42, '#d5dcdf', [(1, 0, .3, drop, None)])
paper('wallpaper_orange_70s', 'Wallpaper: big orange and brown flowers, 1970s', ['kitchen', 'living', 'orange', '1970s'], .5, '#dcb878', [(2, 0, .46, drop, None), (2, 0, .16, [(.75, .25), (.25, .75)], None)])
paper('wallpaper_daisies', 'Wallpaper: yellow daisies on pale yellow, 1970s', ['kitchen', 'yellow'], .4, '#efe3b4', [(3, 0, .33, drop, None)])
paper('wallpaper_damask', 'Wallpaper: dull gold ornament on wine red, hall or dining room, 1960s to 1980s', ['hallway', 'living', 'red', 'dark'], .6, '#6a2a2a', [(0, 1, .44, drop, '#a8834a')])
paper('wallpaper_damask_tan', 'Wallpaper: tan ornament on beige, worn sitting rooms, 1970s to 1990s', ['hallway', 'living', 'beige'], .55, '#cbb68f', [(0, 1, .42, drop, '#a88d63')])
paper('wallpaper_ivy', 'Wallpaper: ivy leaves on a trellis, 1990s', ['kitchen', 'hallway', 'green'], .5, '#ece8d6', [(1, 1, .24, [(.25, .25), (.75, .75), (.75, .25), (.25, .75)], None)], [(0, .008, '#b9b48f'), (.5, .008, '#b9b48f')])
paper('wallpaper_wheat', 'Wallpaper: brown ears of wheat on beige, 1970s', ['kitchen', 'brown'], .42, '#e0cda0', [(2, 1, .38, drop, None)])
paper('wallpaper_tulips', 'Wallpaper: blue tulips on white, Dutch manner', ['bathroom', 'kitchen', 'blue'], .4, '#eeeadf', [(3, 1, .34, drop, None)])
paper('wallpaper_cherries', 'Wallpaper: apples and cherries, kitchen, 1980s', ['kitchen', 'red'], .4, '#f0e8d2', [(0, 2, .32, drop, None)], [(0, .02, '#c65a4e'), (.5, .02, '#c65a4e')])
paper('wallpaper_geese', 'Wallpaper: country geese with blue ribbons, kitchen, about 1987', ['kitchen', 'country', 'blue'], .44, '#e6dcc6', [(1, 2, .36, drop, None), (1, 0, .12, [(.75, .25), (.25, .75)], None)], [(0, .03, '#8ea3bd'), (.5, .03, '#8ea3bd')])
paper('wallpaper_boats', "Wallpaper: little sailing boats, child's room, 1980s", ['child', 'boy', 'blue'], .46, '#dfe6e6', [(2, 2, .3, drop, None)])
paper('wallpaper_ducks', "Wallpaper: yellow ducklings, nursery, 1980s", ['child', 'nursery', 'yellow'], .42, '#e9e6cf', [(3, 2, .28, drop, None)])
paper('wallpaper_stripes', 'Wallpaper: wide cream and dusty green stripes, 1980s', ['hallway', 'living', 'green'], .4, '#ddd6bd', [], [(.25, .5, '#a9b098'), (.0, .01, '#8b7f5a'), (.5, .01, '#8b7f5a')])

# --- cloth: one swatch each, cut to its own repeat, seam blended
C = raw('cloth_sofa')
def repeat(a, lo=.3, hi=.86):
    """Largest shift at which the swatch looks like itself, both ways; crops to it and blends the seams."""
    for ax in (1, 0):
        n = a.shape[ax]; g = nd.gaussian_filter(a.mean(2), 1.5); best = None
        for s in range(int(n * lo), int(n * hi)):
            d = np.abs(np.take(g, range(s, n), ax) - np.take(g, range(0, n - s), ax)).mean() / (1 + .35 * s / n)
            if best is None or d < best[0]: best = (d, s)
        s = best[1]; b = max(4, min(int(s * .1), n - s)); out = np.take(a, range(0, s), ax).copy(); w = np.linspace(0, 1, b); w = w[None, :, None] if ax else w[:, None, None]
        head = np.take(out, range(0, b), ax) * w + np.take(a, range(s, s + b), ax) * (1 - w); idx = [slice(None)] * 3; idx[ax] = slice(0, b); out[tuple(idx)] = head; a = out
    return a
for i, (id, about, tags, across) in enumerate([
    ('fabric_plaid_brown', 'Brown, orange and cream plaid upholstery, 1970s', ['sofa', 'plaid', 'orange'], .5), ('fabric_roses', 'Large faded roses on beige, sofa and curtain cloth, 1980s', ['sofa', 'curtain', 'flowers'], .62), ('fabric_tartan_green', 'Dark green and burgundy tartan', ['sofa', 'blanket', 'tartan'], .5),
    ('fabric_corduroy_mustard', 'Mustard yellow corduroy, 1970s', ['sofa', 'yellow'], .22), ('fabric_flowers_blue', 'Blue and mauve watercolour flowers, 1980s', ['sofa', 'curtain', 'flowers'], .6), ('fabric_velvet_brown', 'Brown velvet with a pressed ornament, 1970s', ['sofa', 'brown'], .5),
    ('fabric_shells_peach', 'Pale peach cloth with small shells, bathroom and bedroom, late 1980s', ['curtain', 'pink'], .6), ('fabric_stripes_wine', 'Beige cloth with thin wine-red stripes', ['sofa', 'curtain', 'stripes'], .3), ('fabric_diamonds_navy', 'Navy blue cloth with small cream diamonds', ['sofa', 'curtain', 'blue'], .4)]):
    a = cell(C, 3, 3, i % 3, i // 3, .02); full = a.shape[1]; a = repeat(a); m = across * a.shape[1] / full; asp = a.shape[0] / a.shape[1]; a = size(a, 256, 256); h = nd.gaussian_filter(a.mean(2), .6)
    entry(id, f'{about} (one repeat is {m:.2f} m)', ['cloth', *tags], {'color': put(a, id + '.c.avif', 48), **bumps(h, id, 2.2, .93)}, dict(metres=round(m, 3), surface='cloth', aspect=round(asp, 3), light=dict(sheen=.35)))

# --- boards with grooves as on basement walls about 1975; ceilings
P = np.asarray(Image.open(SURVEY / 'floor_wood_light_c.avif').convert('RGB'), np.float32) / 255; n = 512; g = np.rot90(np.asarray(Image.open(SURVEY / 'plywood_c.avif').convert('RGB'), np.float32) / 255).mean(2); g = (g - g.mean()) / g.std()
grooves = np.array([0, .09, .25, .35, .56, .64, .83]); x = np.arange(n) / n; d = np.min(np.abs((x[:, None] - grooves[None] + .5) % 1 - .5), 1) * n; line = np.exp(-(d / 2.2) ** 2); board = np.digitize(x, grooves); shade = np.array([1, .94, 1.05, .9, 1.02, .97, 1.08, .95])[board]
for id, about, base in [('wood_panel_70s', 'Dark walnut wall panelling with grooves, basements and dens, 1970s', (.30, .175, .095)), ('wood_panel_70s_light', 'Honey-coloured wall panelling with grooves, 1970s', (.52, .345, .19))]:
    t = np.array(base) * ((1 + .11 * g) * shade[None])[..., None] * (1 - .72 * line)[None, :, None]; t = np.where(t <= .0031308, t * 12.92, 1.055 * np.clip(t, 0, 1) ** (1 / 2.4) - .055) if False else t ** .82
    entry(id, f'{about} (one repeat is 1.2 m)', ['wall', 'panelling', 'basement', 'living', '1970s'], {'color': put(t, id + '.c.avif'), **bumps((-line[None] * 1.0 + .03 * g), id, 3.0, .42)}, dict(metres=1.2, surface='wood'))
h = noise(512, 5) + .8 * noise(512, 9); h = np.clip(h, -.2, 2.5); t = np.ones((512, 512, 3)) * np.array([.86, .845, .8]) * (1 + .035 * (h - h.mean()))[..., None]
entry('ceiling_popcorn', 'Sprayed popcorn ceiling, off-white, 1960s to 1980s (one repeat is 1 m)', ['ceiling', 'house', 'office'], {'color': put(t, 'ceiling_popcorn.c.avif', 40), **bumps(h, 'ceiling_popcorn', .55, .95)}, dict(metres=1, surface='concrete'))

# --- dirt that multiplies other colours: blotches and runs, tiling, 4 m
n = 512; blot = noise(n, 90) * .6 + noise(n, 30) * .4; fine = noise(n, 6); f = np.fft.fft2(rng.standard_normal((n, n))); ky, kx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing='ij'); runs = np.fft.ifft2(f * np.exp(-(ky / 5) ** 2 - (kx / 70) ** 2)).real; runs = (runs - runs.mean()) / runs.std()
grime = np.clip(np.stack([.5 + .2 * blot, .5 + .2 * runs, .5 + .2 * fine], 2), 0, 1)
index['grime'] = dict(kind='material', hidden=True, about='Blotches, runs and specks that age other materials', tags=['dirt'], files={'color': 'materials/' + put(grime, 'grime.avif', 50)}, data=dict(metres=4), bytes=(OUT / 'grime.avif').stat().st_size, licence='CC0-1.0', author='made for this library', source='library/make/materials/own.py')

# --- printed sheets: many small pictures in one, used by the generators and by g.props.picture(..., { part })
def sheet(id, about, tags, a, metres, q=50, alpha=None, glow=None, nits=120, **data):
    im = (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    if alpha is not None: im = np.dstack([im, (np.clip(alpha, 0, 1) * 255 + .5).astype(np.uint8)])
    files = {'color': save(Image.fromarray(im), id + '.avif', q)}
    if glow is not None: files['glow'] = put(glow, id + '.glow.avif', 48)
    entry(id, about, tags, files, dict(size=metres, nits=nits, **data), kind='picture')
K = 672; top = np.hstack([size(raw(n), K, K) for n in ('goods_food', 'goods_cans', 'covers')]); low = np.hstack([size(raw(n), K, K) for n in ('papers', 'paintings', 'cloth_sofa')])
sheet('sheet_household', 'Printed things in one sheet of 3 x 2 blocks: 16 grocery boxes, 16 tin and bottle labels, 16 covers (magazines, paperbacks, videos, records), 12 papers (newspaper, letter, bill, drawings, calendar, menu), 12 wall pictures, 9 cloths; cut one out with part', ['paper', 'food', 'books', 'drawing', 'newspaper', 'painting', 'photograph'], np.vstack([top, low]), [3, 2], 52)
sheet('sheet_tv', 'Nine stills of invented television about 1990: news desk, weather map, baseball, western, cartoon, soap opera, show lamps, preacher, colour bars (3 x 3)', ['television', 'screen'], size(raw('tv_stills'), 768, 768), [1.2, 1.2], 50)
sheet('sheet_windows', 'Eight views into house windows from the street, by day and lit at night: curtains, room, television light, blinds, kitchen, net curtain, roller blind, hall (4 x 2)', ['window', 'street', 'night', 'lit'], size(raw('windows_day'), 1024, 682), [4, 2.66], 48, glow=size(raw('windows_night'), 1024, 682), nits=95)
sheet('sheet_shops', 'Six shop windows about 1990: hardware, television repair, clothes, thrift shop, barber, flowers and seeds (3 x 2)', ['shop', 'street', 'window'], size(raw('shops_day'), 1152, 768), [9, 6], 50, nits=260)
def cutout(a):  # flat white ground, solid things on it
    white = a.min(2) > .925; lab, k = nd.label(white); edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); out = np.isin(lab, edge[edge > 0]); m = nd.binary_erosion(nd.binary_opening(~out, iterations=2), iterations=2); al = nd.gaussian_filter(m.astype(np.float32), 1.0); idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); return a[tuple(idx)], al
a, al = cutout(raw('coats')); sheet('sheet_coats', 'Six coats hanging flat from hooks, cut out: corduroy jacket, lumber jacket, trench coat, yellow child raincoat, blue bomber jacket, grey bathrobe (3 x 2)', ['coat', 'jacket', 'hallway', 'clothes'], size(a, 768, 768), [2.1, 2.1], 50, size(np.repeat(al[..., None], 3, 2), 768, 768)[..., 0], cut=True)
def ink(a, floor=.03):  # marks on white: how dark is how solid
    al = np.clip((1 - a.min(2) - floor) / (1 - floor), 0, 1); al = np.clip(al * 1.25, 0, 1); c = np.clip((a - (1 - al[..., None])) / np.maximum(al[..., None], .06), 0, 1); m = al > .12; idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); return c[tuple(idx)], al
for id, src, about, tags, w, h, m in [('sheet_stains', 'stains', 'Nine stains for walls and floors: water, mould, rust run, finger marks, soot, coffee, scuffs, dried blood, cracks (3 x 3)', ['stain', 'dirt', 'blood', 'mould'], 768, 768, [2.4, 2.4]), ('sheet_handprints', 'handprints', "Some forty sooty handprints of children on a wall", ['handprint', 'horror', 'cabin', 'dirt'], 640, 640, [1.5, 1.5]), ('sheet_graffiti', 'graffiti', 'Six pieces of spray paint: black tag, blue tag, crossed-out scribble, KEEP OUT, star in a circle, bubble letters (3 x 2)', ['graffiti', 'spray', 'street', 'abandoned'], 768, 512, [3, 2])]:
    c, al = ink(size(raw(src), w, h)); sheet(id, about, tags, c, m, 48, al, cut=True)
def ragged(a, seed, reach=.09):  # a heap or litter fading out in torn shapes
    n = a.shape[0]; y, x = np.mgrid[0:n, 0:n] / n; e = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)); lum = nd.gaussian_filter(a.mean(2), 3); return np.clip((e - reach + .035 * noise(n, 22) + .05 * noise(n, 60)) * 40, 0, 1)
a = size(raw('litter'), 640, 640); sheet('sheet_litter', 'Floor of an abandoned house seen from above: plaster, torn wallpaper, newspaper, splinters, glass, an old shoe; torn edge', ['litter', 'floor', 'abandoned', 'rubble'], a, [2.6, 2.6], 46, ragged(a, 1), cut=True)
a = size(raw('clothes'), 512, 512); sheet('sheet_clothes', 'Heap of worn clothes from above: jeans, shirts, socks, towel; torn edge', ['clothes', 'floor', 'laundry'], a, [1.3, 1.3], 48, ragged(a, 2, .12), cut=True)
B = raw('cloth_bed')
for i, (id, about, tags) in enumerate([('cover_roses', 'Quilted flowered bedspread, 1980s', ['bed', 'flowers']), ('cover_stripes', 'Brown and beige striped blanket, 1970s', ['bed', 'blanket']), ('cover_moons', "Child's duvet, yellow stars and moons on blue, about 1990", ['bed', 'child']), ('cover_grubby', 'Stained and creased white sheet', ['bed', 'squat', 'sheet'])]):
    a = cell(B, 2, 2, i % 2, i // 2, .03); a = a[:, : int(a.shape[1] * (.86 if i == 1 else 1))]; a = size(a, 384, 384); entry(id, f'{about}, with its folds (1.6 m across)', ['cloth', *tags], {'color': put(a, id + '.c.avif', 46), **bumps(nd.gaussian_filter(a.mean(2), 1.2), id, 3.5, .95)}, dict(metres=1.6, surface='cloth', light=dict(sheen=.3)))

# --- twigs and grass for gardens and streets, six sets of four in one sheet
if len(sys.argv) > 4:
    V = pathlib.Path(sys.argv[4]); rows = [['maple_summer', 'autumn', 'bare'], ['fir', 'shrub', 'grass_green']]; big = Image.new('RGBA', (1536, 1024))
    for j, r in enumerate(rows):
        for i, n in enumerate(r): big.paste(Image.open(V / f'{n}_c.avif').convert('RGBA'), (i * 512, j * 512))
    big.save(OUT / 'sheet_garden.avif', quality=52, speed=5); entry('sheet_garden', 'Cut-out twigs for garden trees: maple in summer, oak in autumn, bare, fir, shrub, grass (3 x 2 sets of four)', ['leaves', 'tree', 'garden'], {'color': 'sheet_garden.avif'}, dict(size=[3, 2], nits=0, cut=True), 'CC0-1.0', 'gecam, from leaves by ambientCG and Poly Haven', 'library/make/materials/own.py', kind='picture'); index['sheet_garden']['hidden'] = True
