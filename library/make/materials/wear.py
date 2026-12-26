# Paints sheet_wear: twelve marks that use leaves on a house, 4 x 3 cells of 256 pixels, dark on nothing (two of them pale). No photograph is in it.
#   python wear.py <library> [preview.png]      adds it to index/materials.json
# Row 1: hands round a door handle, fingers round a light switch, scuffs along a skirting, kicks at the foot of a door.
# Row 2: a trodden path, a worn stair, dust over a radiator, hands along a wall.
# Row 3: runs under a window, dirt along an edge, where a picture hung, rings of cups.
import json, pathlib, sys
import numpy as np
from PIL import Image
N = 256; g = np.random.default_rng(23); y, x = np.mgrid[0:N, 0:N] / (N - 1.0)
S = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def noise(fx, fy, octaves=4, gain=.55):  # value noise with `fx`, `fy` bumps across the cell
    out = np.zeros((N, N)); amp, total = 1.0, 0.0
    for k in range(octaves):
        nx, ny = max(2, int(fx * 2 ** k)) + 1, max(2, int(fy * 2 ** k)) + 1; grid = g.random((ny + 1, nx + 1)); u, v = x * (nx - 1), y * (ny - 1); i, j = u.astype(int), v.astype(int); a, b = S(0, 1, u - i), S(0, 1, v - j)
        out += amp * ((grid[j, i] * (1 - a) + grid[j, i + 1] * a) * (1 - b) + (grid[j + 1, i] * (1 - a) + grid[j + 1, i + 1] * a) * b); total += amp; amp *= gain
    return out / total
def blob(cx, cy, rx, ry, soft=1.0): return np.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2) ** soft)
def stroke(x0, y0, x1, y1, w, bend=0.0):  # a scrape: thin, uneven, thinner at its ends
    dx, dy = x1 - x0, y1 - y0; l = np.hypot(dx, dy); t = ((x - x0) * dx + (y - y0) * dy) / l ** 2; off = ((x - x0) * dy - (y - y0) * dx) / l + bend * np.clip(t, 0, 1) * (1 - np.clip(t, 0, 1)) * 4
    return S(-.02, .12, t) * S(1.02, .85, t) * np.exp(-(off / w) ** 2)
def fingers(m, n, cx, cy, spread, size):  # dabs of finger tips
    for _ in range(n): a = g.normal(0, .35); px, py = g.normal(cx, spread[0]), g.normal(cy, spread[1]); r = size * g.uniform(.7, 1.2); u, v = (x - px) * np.cos(a) + (y - py) * np.sin(a), -(x - px) * np.sin(a) + (y - py) * np.cos(a); m += np.exp(-((u / r) ** 2 + (v / (r * 2.4)) ** 2)) * g.uniform(.05, .17)
    return m
fine, wide = lambda: noise(22, 22, 3), lambda: noise(3, 3, 4); edge = S(0, .09, x) * S(1, .91, x) * S(0, .09, y) * S(1, .91, y); cells = []
def cell(a, colour=(.20, .155, .105), grain=.35): cells.append((np.clip(a * (1 - grain + 2 * grain * fine()), 0, 1) * edge, colour))
# 1
m = blob(.47, .5, .2, .26) * .62 + blob(.4, .62, .3, .36) * .3; cell(fingers(m * (.55 + .9 * wide()), 26, .45, .5, (.13, .17), .035))
m = blob(.5, .52, .17, .2) * .5 + blob(.55, .68, .2, .24) * .28; cell(fingers(m * (.5 + wide()), 22, .52, .55, (.12, .14), .038))
m = np.zeros((N, N))
for _ in range(17): px, py, l = g.uniform(.1, .9), g.uniform(.3, .82), g.uniform(.05, .22); a = g.normal(0, .25); m = np.maximum(m, stroke(px, py, px + l * np.cos(a), py + l * np.sin(a), g.uniform(.006, .02), g.normal(0, .02)) * g.uniform(.4, .95))
cell(m + S(.25, 1, y) * .3 * noise(9, 3), (.11, .095, .08), .5)
m = S(.15, 1, y) * .42 * (.4 + noise(6, 3))
for _ in range(22): px, py, l = g.uniform(.08, .8), g.uniform(.42, .95), g.uniform(.05, .26); a = g.normal(-.15, .5); m = np.maximum(m, stroke(px, py, px + l * np.cos(a), py + l * np.sin(a), g.uniform(.006, .026), g.normal(0, .05)) * g.uniform(.45, .95))
cell(m * S(0, .2, x) * S(1, .8, x), (.12, .1, .082), .5)
# 2
cell(S(.5, .16, np.abs(x - .5) + (noise(4, 5) - .5) * .22) * S(0, .3, y) * S(1, .7, y) * .55 * (.65 + .7 * noise(9, 11)), (.17, .14, .105), .3)
m = blob(.5, .55, .27, .33, 1.5) * .85 * (.45 + .9 * noise(12, 5)); cell(m, (.62, .54, .42), .45)
m = S(1.02, .1, 1 - y + .0) * S(.5, .22, np.abs(x - .5) + (noise(5, 2) - .5) * .3) * (.35 + noise(15, 2)) * .72; cell(m, (.15, .135, .12), .25)
m = S(.34, .06, np.abs(y - .5 + (noise(4, 2) - .5) * .3)) * .42 * (.45 + noise(9, 4)); cell(fingers(m, 46, .5, .5, (.3, .09), .024))
# 3
m = np.zeros((N, N))
for _ in range(11): px, l, w = g.uniform(.12, .88), g.uniform(.35, .98), g.uniform(.008, .028); run = np.exp(-((x - px + .012 * np.sin(y * 9 + px * 20)) / w) ** 2) * S(l, l - .35, y); m = np.maximum(m, run * g.uniform(.4, .85)); m = np.maximum(m, blob(px, l - .05, w * 1.6, .03) * .5)
cell((m + S(.35, 0, y) * .4 * noise(7, 2)) * S(.0, .02, y), (.2, .15, .09), .3)
m = S(.16, 1, y + (noise(9, 2) - .5) * .5) ** 1.6 * .95; cells.append((np.clip(m * (.7 + .6 * fine()), 0, 1) * S(0, .05, y), (.115, .095, .07)))
box = np.maximum(np.abs(x - .5) / .36, np.abs(y - .5) / .4); inside = S(1.0, .97, box) * .34 * (.8 + .3 * wide()); rim = np.exp(-((box - 1.03) / .05) ** 2) * .34 * (.2 + 1.3 * noise(6, 6)); cells.append((np.where(rim > inside, rim, inside) * edge, np.where((rim > inside)[..., None], (.16, .125, .085), (.8, .74, .6))))
m = np.zeros((N, N))
for px, py, r, k in ((.36, .4, .19, .8), (.6, .56, .185, .55), (.44, .7, .19, .35)): d = np.hypot(x - px, y - py); a = np.arctan2(y - py, x - px); m = np.maximum(m, (np.exp(-((d - r) / .012) ** 2) + .16 * S(r, r - .02, d)) * k * (.55 + .45 * np.sin(a * 1.0 + px * 9)) )
cell(m, (.16, .1, .055), .2)

sheet = np.zeros((3 * N, 4 * N, 4), np.uint8)
for i, (a, c) in enumerate(cells): t = sheet[i // 4 * N:(i // 4 + 1) * N, i % 4 * N:(i % 4 + 1) * N]; t[..., :3] = np.broadcast_to(np.clip(np.asarray(c), 0, 1) ** (1 / 2.2) * 255, (N, N, 3)); t[..., 3] = np.clip(a, 0, 1) * 255
im = Image.fromarray(sheet, 'RGBA'); LIB = pathlib.Path(sys.argv[1]); f = LIB / 'materials/sheet_wear.avif'; im.save(f, quality=46, speed=4)
p = LIB / 'index/materials.json'; index = json.loads(p.read_text())
index['sheet_wear'] = dict(kind='picture', hidden=True, about='Twelve marks of use: hands round a handle, fingers round a switch, scuffs, kicks, trodden path, worn stair, dust over a radiator, hands along a wall, runs, dirt along an edge, where a picture hung, rings of cups (4 x 3)', tags=['dirt', 'wear', 'worn'], files={'color': 'materials/sheet_wear.avif'}, data=dict(size=[2, 1.5], nits=0, cut=True), bytes=f.stat().st_size, licence='CC0-1.0', author='gecam', source='library/make/materials/wear.py')
p.write_text(json.dumps(index, indent=1) + '\n'); print('sheet_wear', f.stat().st_size, 'bytes')
if len(sys.argv) > 2: bg = Image.new('RGB', im.size, (178, 160, 128)); bg.paste(im.convert('RGB'), mask=im.getchannel('A')); bg.save(sys.argv[2])
