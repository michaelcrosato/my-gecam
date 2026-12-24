# Draws sheet_lawn: short grass for lawns, fallen leaves and small flowers in one cut-out sheet of 1024 x 512.
#   python lawn.py <library> <leaf atlas: 8 x 8 single leaves with alpha>      adds it to index/materials.json; build.py runs it, too
# Row 1 (192 high): 4 tufts of mown grass, 256 wide, brightness only: the lawn material gives them the colour of the ground they stand on.
# Rows 2 and 3 (128 high): 16 fallen leaves. Row 4 (64 high): 4 dandelions, 4 daisies, 4 clover heads, 4 blades of cut grass.
import json, math, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw
LIB, ATLAS = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); g = np.random.default_rng(11); S = 4
sheet = Image.new('RGBA', (1024, 512))

def tuft(w=256, h=192):
    im = Image.new('RGBA', (w * S, h * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im); blades = []
    clumps = g.uniform(.12, .88, 9)
    for _ in range(150):
        x = float(np.clip(g.choice(clumps) + g.normal(0, .055), .03, .97)); mown = g.random() < .72
        tall = g.normal(.50, .05) if mown else g.normal(.62, .16); tall = float(np.clip(tall, .2, .97)); lean = g.normal((x - .5) * .5, .28); blades.append((g.random(), x, tall, lean, mown, g.uniform(1.6, 2.7), g.uniform(.72, 1.08), g.normal(0, .05)))
    for depth, x, tall, lean, mown, half, bright, hue in sorted(blades):
        n = 7; L, R = [], []
        for i in range(n + 1):
            t = i / n; cx = (x + lean * .30 * t ** 1.7) * w; cy = h - t * tall * h * (1 - .12 * abs(lean) * t); k = half * ((1 - .45 * t) if mown else (1 - t) ** .6); L.append((cx - k, cy)); R.append((cx + k, cy))
        for i in range(n):  # darker at the root, lighter and yellower at the tip
            t = (i + .5) / n; v = (.40 + .60 * t ** .7) * bright * (.72 + .28 * depth); c = np.clip(np.array([v * (1.0 + .16 * t + hue), v * (1.0 + .02 * t), v * (.86 - .12 * t - hue)]) * .74, 0, 1)
            if mown and i == n - 1: c = np.clip(c * [1.28, 1.12, .95], 0, 1)
            d.polygon([(px * S, py * S) for px, py in (L[i], L[i + 1], R[i + 1], R[i])], fill=tuple(int(q * 255) for q in c) + (255,))
    return im.resize((w, h), Image.BOX)
def flower(kind, n=64):
    im = Image.new('RGBA', (n * S, n * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im); c = n * S / 2; ink = lambda v, k: tuple(int(np.clip(q * k, 0, 1) * 255) for q in v) + (255,)
    if kind == 'grass':
        for _ in range(9): a, l, x, y = g.uniform(0, 6.28), g.uniform(8, 24) * S, c + g.normal(0, 9 * S), c + g.normal(0, 9 * S); d.line([(x, y), (x + math.cos(a) * l, y + math.sin(a) * l)], fill=ink((.62, .60, .30), g.uniform(.7, 1.1)), width=int(1.6 * S))
        return im.resize((n, n), Image.BOX)
    rings, petals, col, long = dict(dandelion=(4, 26, (.93, .74, .06), 27), daisy=(1, 15, (.95, .95, .92), 27), clover=(4, 17, (.86, .80, .80), 21))[kind]
    for r in range(rings):
        k = 1 - r * .2
        for i in range(petals): a = (i + r * .5) / petals * 6.283 + g.normal(0, .06); l = long * S * k * g.uniform(.85, 1.05); w = (4.6 if kind == 'daisy' else 3.2) * S * k; u, v = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a)); d.polygon([(c + u[0] * 4 * S, c + u[1] * 4 * S), (c + u[0] * l * .6 + v[0] * w, c + u[1] * l * .6 + v[1] * w), (c + u[0] * l, c + u[1] * l), (c + u[0] * l * .6 - v[0] * w, c + u[1] * l * .6 - v[1] * w)], fill=ink(col, g.uniform(.72, 1.0) * (.82 + .06 * r)))
    q = 8 * S if kind == 'daisy' else 6 * S; d.ellipse([c - q, c - q, c + q, c + q], fill=ink(dict(dandelion=(.80, .58, .04), daisy=(.90, .68, .08), clover=(.78, .70, .70))[kind], 1))
    return im.resize((n, n), Image.BOX)
def bleed(im):  # colour under the transparent parts, so that no dark rim shows
    a = np.asarray(im, np.float32); rgb, al = a[..., :3] * (a[..., 3:] / 255), a[..., 3:] / 255
    for _ in range(7):
        k = [rgb.copy(), al.copy()]
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)): k[0] += np.roll(rgb, (dy, dx), (0, 1)); k[1] += np.roll(al, (dy, dx), (0, 1))
        full = al > .996; rgb = np.where(full, rgb, k[0] / np.maximum(k[1], 1e-4) * np.minimum(1, k[1])); al = np.where(full, al, np.minimum(1, k[1]))
    out = rgb / np.maximum(al, 1e-4); out[al[..., 0] < 1e-3] = a[..., :3].reshape(-1, 3)[a[..., 3].reshape(-1) > 250].mean(0) if (a[..., 3] > 250).any() else 90
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), a[..., 3]]).astype(np.uint8), 'RGBA')

for i in range(4): sheet.paste(bleed(tuft()), (i * 256, 0))
atlas = Image.open(ATLAS).convert('RGBA'); c = atlas.width // 8
for i, k in enumerate([40, 41, 43, 45, 49, 50, 52, 55, 24, 26, 27, 30, 32, 35, 56, 59]): sheet.paste(bleed(atlas.crop((k % 8 * c, k // 8 * c, k % 8 * c + c, k // 8 * c + c)).resize((128, 128), Image.LANCZOS)), (i % 8 * 128, 192 + i // 8 * 128))
for i, k in enumerate(['dandelion'] * 4 + ['daisy'] * 4 + ['clover'] * 4 + ['grass'] * 4): sheet.paste(bleed(flower(k)), (i * 64, 448))
f = LIB / 'materials/sheet_lawn.avif'; sheet.save(f, quality=54, speed=4)
p = LIB / 'index/materials.json'; index = json.loads(p.read_text())
index['sheet_lawn'] = dict(kind='picture', hidden=True, about='Cut-outs for lawns: 4 tufts of mown grass, 16 fallen leaves, dandelions, daisies, clover, cut blades', tags=['grass', 'garden'], files={'color': 'materials/sheet_lawn.avif'}, data=dict(size=[2, 1], nits=0, cut=True), bytes=f.stat().st_size, licence='CC0-1.0', author='gecam, leaves by Lennart Demes (ambientCG)', source='library/make/materials/lawn.py')
p.write_text(json.dumps(index, indent=1) + '\n'); a = np.asarray(sheet, np.float32) / 255; t = a[:192]; print('sheet_lawn', f.stat().st_size, 'bytes; mean linear of the grass', ((t[..., :3] ** 2.2) * t[..., 3:]).sum((0, 1)) / t[..., 3].sum(), 'cover', t[..., 3].mean())
bg = Image.new('RGB', sheet.size, (150, 70, 150)); bg.paste(sheet.convert('RGB'), mask=sheet.getchannel('A')); bg.save('/tmp/claude-1000/s/811642183367/scratchpad/lawn.png') if len(sys.argv) > 3 else None
