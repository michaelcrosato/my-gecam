"""Turns the raw pictures of pictures.mjs into library files (maintainers only; needs numpy and Pillow 11.3+).
   python library/make/pack_pictures.py <folder with raw png>
The glow map is what the night version has that dimmed daylight cannot explain: lit windows, lamps, signs."""
import json, sys, pathlib, numpy as np
from PIL import Image
raw, here = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent
lib = here.parent; out = lib / 'pictures'; out.mkdir(exist_ok=True)
spec = json.loads((here / 'pictures.json').read_text())['pictures']
spec['facade_tokyo_office'] = dict(size=[18, 18], night=True, ask='Six storeys of a stained concrete office building in Tokyo: sliding windows, air conditioners, drainpipes')
NITS = {'sign_': 380, 'flat_': 260, 'facade_convenience': 230, 'facade_tokyo_shops': 170, 'strip_': 50}
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, 1) ** (1 / 2.4) - .055)
load = lambda p, s: np.asarray(Image.open(p).convert('RGB').resize(s, Image.LANCZOS), np.float32) / 255
index = {}
for name, p in spec.items():
    f = raw / f'{name}.png'
    if not f.exists(): print('missing', name); continue
    w, h = Image.open(f).size; k = min(1, (1600 if p['size'][0] / p['size'][1] > 3 else 1024) / max(w, h)); s = (round(w * k / 4) * 4, round(h * k / 4) * 4)
    day = load(f, s); files = {'color': f'pictures/{name}.avif'}
    if '--glow' not in sys.argv: Image.fromarray((day * 255 + .5).astype(np.uint8)).save(out / f'{name}.avif', quality=52, speed=4)
    n = raw / f'{name}.night.png'
    if n.exists():
        D, N = lin(day), lin(load(n, s)); ld, ln = D.mean(2), N.mean(2)
        m = np.percentile(ln[ld > .02] / ld[ld > .02], 35)            # how much the unlit parts were dimmed
        k = np.clip((ln - 1.6 * m * ld - .006) / (ln + 1e-4), 0, 1)     # share of the light that is the place's own; its colour stays as photographed
        E = N * (k * np.clip((ln * k - .012) / .04, 0, 1))[..., None]
        E /= max(np.percentile(E.max(2), 99.7), 1e-3); g = (srgb(np.clip(E, 0, 1)) * 255 + .5).astype(np.uint8)
        Image.fromarray(g).resize((s[0] * 3 // 4, s[1] * 3 // 4), Image.LANCZOS).save(out / f'{name}.glow.avif', quality=48, speed=6); files['glow'] = f'pictures/{name}.glow.avif'
    about = p['ask'].replace('Exception to the rule about people: ', '').replace('Exception to the rule about sky: ', '').split('. ')[0].split(', only')[0]
    index[name] = dict(kind='picture', about=about[:1].upper() + about[1:].rstrip('.') + f" ({p['size'][0]} x {p['size'][1]} m)", tags=name.split('_') + (['night', 'lit'] if 'glow' in files else []), files=files,
        data=dict(size=p['size'], nits=next((v for q, v in NITS.items() if name.startswith(q)), 110)), bytes=sum((lib / x).stat().st_size for x in files.values()), licence='CC0-1.0', author='made for this library with an image model', source='library/make/pictures.json')
(lib / 'index' / 'pictures.json').write_text(json.dumps(index, indent=1))
print(len(index), 'pictures', round(sum(i['bytes'] for i in index.values()) / 1e6, 2), 'MB')
