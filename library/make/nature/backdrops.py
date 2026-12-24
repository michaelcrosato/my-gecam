"""The panoramas of the library (maintainers only): python library/make/nature/backdrops.py RAW_DIR OUT.json
RAW_DIR/<poly haven id>/env.hdr at 4k. Differs from library/make/backdrops.py in the bright end. The engine takes everything above 0.85
of white for a clipped lamp and makes it up to 3.5 times brighter; that is right for lamps at night, but by day it turned grey skies into
three times their light and sunlit rock into confetti. So by day a soft shoulder ends below 0.85, and white is solved for, so that
level ground gets the light it should. Writes the index entries to OUT.json. All CC0."""
import json, os, sys
import cv2, numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); LIB = os.path.abspath(HERE + '/../..'); RAW, OUT = sys.argv[1:3]; want_ids = sys.argv[3:]   # names after OUT.json: only those, the others keep their entries
# id: source, lux on level ground, what it is, tags
LIST = {
  'view_airfield_day': ('derelict_airfield_01', 70000, 'Old runway in flat green country, summer afternoon with fair-weather clouds', 'airport runway summer clouds sunny'),
  'view_airfield_overcast': ('hanger_exterior_cloudy', 12000, 'Small airfield with a hangar and parked light aircraft under low grey cloud', 'airport hangar grey cloudy overcast'),
  'view_suburb_garden_day': ('suburban_garden', 90000, 'Back garden in a suburb at midday: lawn, hedges, roofs behind them', 'suburb house lawn summer sunny day'),
  'view_suburb_park_night': ('street_lamp', 9, 'Lawn in a suburb at night, trees in orange street light, purple cloud', 'suburb street lamps sodium night'),
  'view_park_autumn': ('tiergarten', 11000, 'Park meadow with a ring of autumn trees, flat grey light', 'park lawn autumn fall overcast trees'),
  'view_field_sunny': ('hay_bales', 85000, 'Harvested field to the horizon under a blue sky', 'field farm countryside summer sunny'),
  'view_field_overcast': ('farmland_overcast', 14000, 'Green farmland under heavy cloud', 'field farm countryside overcast grey'),
  'view_field_dusk': ('rural_evening_road', 60, 'Flat country at late dusk, deep blue sky, last light on the horizon', 'field countryside dusk evening blue hour'),
  'view_forest_fog': ('misty_pines', 7000, 'Inside a pine plantation in fog, green undergrowth', 'forest woods pine fog mist morning'),
  'view_forest_autumn': ('autumn_forest_02', 6000, 'Inside a beech wood in late autumn, leaf litter and bare trunks', 'forest woods autumn fall leaves'),
  'view_mountain_meadow': ('alps_field', 80000, 'Alpine meadow with steep mountains all round, morning sun', 'mountains alps valley meadow sunny'),
  'view_hills_dawn': ('kiara_1_dawn', 150, 'Dry rocky hills at dawn, pink and violet sky', 'hills desert dawn sunrise pink'),
  'view_city_roofs_dusk': ('sunset_jhbcentral', 180, 'Over the roofs of a big city after sunset, high-rise blocks', 'city roof skyline dusk evening'),
  'view_city_square_night': ('hansaplatz', 14, 'City square at night with old houses and sodium lamps', 'city square street night lamps'),
  'view_desert_noon': ('goegap', 100000, 'Stony desert with bare hills at noon, hard light', 'desert war arid rocks sunny noon'),
  'view_beach_morning': ('fish_hoek_beach', 2500, 'Wide wet beach in a bay, misty early morning', 'beach sea coast shore morning mist'),
  'view_snow_park': ('snowy_park_01', 13000, 'Snowed-in park with bare trees, dull winter day', 'snow winter christmas park trees'),
  'view_treeline_night': ('moonless_golf', 0.4, 'Open ground with a black line of trees, no moon, faint town glow', 'night dark forest edge field'),
}
# What the photographed ground throws back. Where a closed sky is too strong for its own ground, it gets dimmer, or things put into the view would shine.
GROUND = dict(view_airfield_overcast=.1, view_park_autumn=.1, view_field_overcast=.1, view_forest_fog=.06, view_forest_autumn=.08, view_beach_morning=.35)
SNOW = dict(view_snow_park=(.58, (1.2, 1., .84)))                         # snow came out brighter than its sky could light it, and blue: share of the ground's brightness kept, colour
DARK = ('view_treeline_night',)                                          # night without a lamp near by: treated like day, or the town's glow gets a hard edge
def convert(name, src, dst, lux):
    h = cv2.imread(src, cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32); H, W = h.shape[:2]; lum = [.2126, .7152, .0722]; L = h @ lum; el = (.5 - (np.arange(H) + .5) / H) * np.pi; dw = np.cos(el)[:, None] * (np.pi / H) * (2 * np.pi / W); up = np.clip(np.sin(el), 0, None)[:, None]
    k = lux / (L * dw * up).sum(); h *= k
    if name in SNOW: t = np.clip((3 - np.degrees(el)) / 7, 0, 1)[:, None, None]; h = h * (1 - (1 - SNOW[name][0]) * t * t * (3 - 2 * t)) * np.float32(SNOW[name][1])
    L = h @ lum; y, x = np.unravel_index(np.argmax(cv2.GaussianBlur(np.minimum(L, 1e9), (0, 0), 3)), L.shape); sun = None; keep = np.ones_like(L, bool)
    if L[y, x] > 40 * np.percentile(L, 99) and np.degrees(el[y]) > 2:                          # a real sun, or a street lamp close by: it becomes a light of its own
        yy, xx = np.mgrid[0:H, 0:W]; far = np.hypot(((xx - x + W / 2) % W - W / 2) * np.cos(el[y]), yy - y); lit = float((L * dw)[far < H * .02].sum())
        if lit > max(.06 * lux, .5): sun = dict(azimuth=round(float((x / W * 360 - 180) % 360), 1), altitude=round(float(np.degrees(el[y])), 1), lux=round(lit)); keep = far > H * .03
    if lux <= 20 and name not in DARK: nits = float(np.percentile(L[(far > H * .12 if sun else keep) & (np.abs(np.degrees(el))[:, None] < 50)], 98.2)) * 1.1; a = np.clip(h / nits, 0, 1)
    else:
        top = h.max(-1); small = (slice(None, None, 4), slice(None, None, 4)); shoulder = lambda q: np.where(q < .5, q, .5 + .34 * (1 - np.exp(-(np.maximum(q, .5) - .5) / .34)))
        t4 = top[small]; w4 = (L * dw * up * keep)[small] * 16; light = lambda n: float((w4 * shoulder(t4 / n) / np.maximum(t4 / n, 1e-9)).sum())
        rest = float((L * dw * up * keep).sum()); down = (np.degrees(el) < -8) & (np.degrees(el) > -50); G = float((L * dw)[down].sum() / (dw * np.ones_like(L))[down].sum()); want = .92 * rest
        if name in GROUND: want = max(.25 * rest, min(want, G * np.pi / GROUND[name]))
        grid = np.exp(np.linspace(np.log(np.percentile(L, 20)), np.log(L.max() * 4), 400)); got = np.array([light(n) for n in grid]); ok = np.nonzero(got >= want)[0]
        nits = float(grid[ok[0]] if len(ok) else grid[np.argmax(got)])
        if name in DARK: nits = float(np.percentile(L[np.abs(np.degrees(el)) < 50], 97.5))   # a few far lamps hold most of the light there
        if sun and nits > 14 * G: nits = 14 * G; sun['lux'] += round(min(.2 * sun['lux'], (want - light(nits)) / np.sin(np.radians(max(8, sun['altitude']))))); want = light(nits)   # glare round the sun joins the sun: the ground keeps enough steps
        a = h / nits; q = a.max(-1); a *= (shoulder(q) / np.maximum(q, 1e-9))[..., None]
        print(f'   level ground: sky {want:.0f} of {rest:.0f} lux, sun {sun["lux"] * np.sin(np.radians(sun["altitude"])) if sun else 0:.0f}; photographed ground reads as albedo {G * np.pi / (want + (sun["lux"] * np.sin(np.radians(sun["altitude"])) if sun else 0)):.2f}')
    w = min(W, 4096); im = cv2.resize(a.astype(np.float32), (w, w // 2), interpolation=cv2.INTER_AREA) if w < W else a; im = np.clip(im, 0, 1); im = np.where(im <= .0031308, im * 12.92, 1.055 * im ** (1 / 2.4) - .055)
    Image.fromarray((im * 255 + .5).astype(np.uint8)).save(dst, quality=50, speed=5); return dict(nits=round(nits, 3), **({'sun': sun} if sun else {}))
out = json.load(open(OUT)) if want_ids and os.path.exists(OUT) else {}
for name, (src, lux, about, tags) in LIST.items():
    if want_ids and name not in want_ids: continue
    f = f'{RAW}/{src}/env.hdr'
    if not os.path.exists(f): print(name, 'missing', f); continue
    d = convert(name, f, f'{LIB}/nature/backdrops/{name}.avif', lux); size = os.path.getsize(f'{LIB}/nature/backdrops/{name}.avif'); print(name, size // 1024, 'kB', d, flush=True)
    out[name] = dict(kind='backdrop', about=about + '. For g.sky.backdrop: far view and light.', tags=tags.split(), files=dict(image=f'nature/backdrops/{name}.avif'), data=d, bytes=size, licence='CC0-1.0', author='Poly Haven', source=f'https://polyhaven.com/a/{src}')
json.dump(out, open(OUT, 'w'), indent=1); print(len(out), 'backdrops', sum(v['bytes'] for v in out.values()) // 1024, 'kB')
