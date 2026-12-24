"""Bakes the two pictures behind g.fx (maintainers only; needs numpy, scipy and Pillow 11.3+).
   python library/make/items/fx.py <folder with the unpacked flipbooks of Unity Labs' "Free VFX image sequences & flipbooks">
sprites.avif  smoke, flames and fireballs as film strips. R = how thick it is, G = its own shading (0.5 = none), B = heat (square root).
marks.avif    bullet holes, cracks, scorch, blood, prints, skids, oil: colour and cover. marks.normal.avif: their relief.
The flipbooks are CC0 (unity.com/blog/engine-platform/free-vfx-image-sequences-flipbooks); the marks are computed here."""
import json, pathlib, struct, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
src, lib = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[2]
out = lib / 'fx'; out.mkdir(exist_ok=True)

def exr(p):
    """Uncompressed scan-line OpenEXR. These files state the length of three channels but list four, so ordinary readers refuse them."""
    b = p.read_bytes(); i, at = 8, {}
    while b[i]:
        j = b.index(b'\0', i); n = b[i:j].decode(); k = b.index(b'\0', j + 1); s = struct.unpack('<i', b[k + 1:k + 5])[0]
        if n == 'channels':
            q = k + 5
            while b[q]: q = b.index(b'\0', q) + 17
            s = q + 1 - (k + 5)
        at[n] = b[k + 5:k + 5 + s]; i = k + 5 + s
    i += 1; c, ch, q = at['channels'], [], 0
    while c[q]: e = c.index(b'\0', q); ch.append((c[q:e].decode(), struct.unpack('<i', c[e + 1:e + 5])[0])); q = e + 17
    x0, y0, x1, y1 = struct.unpack('<4i', at['dataWindow']); w, h = x1 - x0 + 1, y1 - y0 + 1; off = np.frombuffer(b, '<u8', h, i); r = {n: np.empty((h, w), np.float32) for n, _ in ch}
    for y in range(h):
        o = int(off[y]) + 8
        for n, t in ch: z = 2 if t == 1 else 4; r[n][y] = np.frombuffer(b, '<f2' if t == 1 else '<f4', w, o); o += w * z
    return np.stack([r.get(k, np.ones((h, w), np.float32)) for k in 'RGBA'], -1)
def frames(name, cols, rows, pick):
    a = exr(next((src / name).glob(f'{name}_*.exr'))); h, w = a.shape[0] / rows, a.shape[1] / cols; n = cols * rows
    return [a[round(f // cols * h):round((f // cols + 1) * h), round(f % cols * w):round((f % cols + 1) * w)] for f in (round(i * n / pick) for i in range(pick))]
lum = lambda a: a[..., :3] @ np.array([.3, .59, .11], np.float32)
def fit(ch, w, h): return np.stack([np.asarray(Image.fromarray(c.astype(np.float32)).resize((w, h), Image.LANCZOS)) for c in ch], -1)
def edge(a, m=5):
    """Nothing may touch the border of its cell, or a hard line shows."""
    h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w]; d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / m; return a * np.clip(d, 0, 1)[..., None]
S = 2048; sheet = np.zeros((S, S, 3), np.float32); sheet[..., 1] = .5; table, row = {}, 0
def strip(key, cells, w, h, fps, loop=True):
    global row
    cols = S // w; table[key] = dict(x=0, y=row, w=w, h=h, cols=cols, frames=len(cells), fps=fps, loop=loop)
    for i, c in enumerate(cells): y, x = row + i // cols * h, i % cols * w; sheet[y:y + h, x:x + w] = c
    row += -(-len(cells) // cols) * h
def smoke(name, cols, rows, pick, w=128):
    r = []
    for a in frames(name, cols, rows, pick):
        al = np.clip(a[..., 3], 0, 1); l = lum(a); k = nd.gaussian_filter(l * al, 6) / np.maximum(nd.gaussian_filter(al, 6), .02); mean = (l * al).sum() / max(al.sum(), 1e-3)
        shade = np.where(al > .02, np.clip(.5 + .42 * np.log2(np.clip(l / mean, .3, 3)), .08, .95), .5); r.append((al, shade * np.clip(al * 6, 0, 1) + .5 * (1 - np.clip(al * 6, 0, 1))))
    return [edge(np.clip(np.concatenate([fit((al ** .85, sh), w, w), np.zeros((w, w, 1), np.float32)], -1), 0, 1)) for al, sh in r]
def fire(name, cols, rows, pick, w, h, heat=1., cover=1., start=0):
    fr = frames(name, cols, rows, pick); top = np.percentile(np.stack([lum(a) for a in fr[start:]]), 99.8) if heat else 1; r = []
    for a in fr:
        l = np.clip(lum(a) / top, 0, 1); al = np.clip(a[..., 3], 0, 1); c = fit((np.clip(np.maximum(al * cover, l ** .5 * .9), 0, 1), np.full_like(l, .5), l ** .5), w, h); r.append(edge(np.clip(c, 0, 1), 4))
    return r
strip('wisp', smoke('WispySmoke01', 8, 8, 32), 128, 128, 15)
strip('curl', smoke('WispySmoke02', 8, 8, 16), 128, 128, 9)
strip('haze', smoke('WispySmoke03', 8, 8, 16), 128, 128, 9)
strip('puff', smoke('Cloud02', 8, 8, 16), 128, 128, 8)
strip('flame', fire('Flame02', 16, 4, 32, 128, 256, cover=.0), 128, 256, 16)
strip('tongue', fire('Flame03', 16, 4, 32, 64, 128, cover=.0), 64, 128, 18)
# The explosion: fire and its own smoke in one, once through.
cells = []
for a, s in zip(frames('Explosion01', 5, 5, 25), frames('Explosion01-light-nofire', 5, 5, 25)):
    l = lum(a); al = np.clip(a[..., 3], 0, 1); base = lum(s); glow = np.clip(l - .05, 0, None); mean = (base * al).sum() / max(al.sum(), 1); cells.append(edge(np.clip(fit((al, np.clip(.5 + .3 * np.log2(np.clip(base / max(mean, .02), .25, 4)), .05, .95), np.clip(np.log1p(glow * 6) / np.log1p(60), 0, 1) ** .8), 192, 192), 0, 1), 4))
strip('blast', cells, 192, 192, 25, False)
strip('burst', fire('FireBall01', 8, 8, 8, 128, 128, cover=.0), 128, 128, 24)
row -= 128; table['ball'] = None; left = fire('FireBall04', 8, 8, 8, 128, 128, cover=.0)
for i, c in enumerate(left): sheet[row:row + 128, (8 + i) * 128:(9 + i) * 128] = c
table['ball'] = dict(x=8 * 128, y=row, w=128, h=128, cols=8, frames=8, fps=12, loop=True); row += 128
print('sprites use', row, 'of', S, 'lines'); H = -(-row // 128) * 128
Image.fromarray((sheet[:H] * 255 + .5).astype(np.uint8)).save(out / 'sprites.avif', quality=62, subsampling='4:4:4', speed=3)

# ---------------------------------------------------------------------------------------------------------------- marks
C = 256; N = 4; rng = np.random.default_rng(5); Y, X = np.mgrid[0:C, 0:C]; u, v = (X + .5) / C * 2 - 1, (Y + .5) / C * 2 - 1; r, th = np.hypot(u, v), np.arctan2(v, u)
def noise(s, seed, oct=5, wrap=False):
    g = np.random.default_rng(seed); t = np.zeros((C, C)); a = 1.
    for o in range(oct): n = max(2, int(C / s * 2 ** o)); t += a * nd.zoom(g.standard_normal((n, n)), C / n, order=3, mode='grid-wrap', grid_mode=True)[:C, :C]; a *= .55
    return t / t.std()
def ring(seed, k, amp): g = np.random.default_rng(seed); return sum(amp * .42 / (1 + i * .22) * np.cos((i + 2) * th + g.uniform(0, 6.3)) * g.normal(0, 1) for i in range(k * 2))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
color, cover, relief, rough = np.zeros((C * N, C * N, 3)), np.zeros((C * N, C * N)), np.zeros((C * N, C * N)), {}
def put(k, rgb, a, h): y, x = k // N * C, k % N * C; e = np.clip(np.minimum(np.minimum(X, C - 1 - X), np.minimum(Y, C - 1 - Y)) / 6, 0, 1); color[y:y + C, x:x + C] = np.broadcast_to(rgb, (C, C, 3)); cover[y:y + C, x:x + C] = np.clip(a, 0, 1) * e; relief[y:y + C, x:x + C] = h * e
def crater(k, seed, core, chip, inside, dust, raised=0.):
    """A hole, a broken-out bowl with a ragged rim, and dust blown round it."""
    n, f = noise(60, seed), noise(16, seed + 50); rim = chip * (1 + ring(seed, 9, .22) + .09 * n + .10 * f); hole = core * (1 + ring(seed + 9, 4, .1)); bowl = 1 - smooth(rim * .92, rim * 1.02, r); deep = 1 - smooth(hole * .8, hole * 1.25, r)
    c = np.array(inside)[None, None] * (1 + .10 * f + .07 * n)[..., None]; c = c * (1 - deep[..., None]) + np.array([.012, .011, .010]) * deep[..., None]; halo = np.exp(-np.clip(r - rim, 0, None) * 5.5) * (1 - bowl) * dust * np.clip(.75 + .5 * n, 0, 1.4)
    put(k, np.where((bowl > .02)[..., None], c, np.array(inside)[None, None] * 1.1), np.maximum(bowl, halo), (-np.sqrt(np.clip(1 - (r / np.maximum(rim, .01)) ** 2, 0, 1)) * .16 - deep * .3 + .02 * f) * bowl + raised * np.exp(-((r - rim) / .05) ** 2))
crater(0, 1, .10, .52, (.50, .48, .45), .55); crater(1, 2, .09, .66, (.52, .50, .46), .5); crater(2, 3, .12, .40, (.47, .45, .43), .6)     # concrete, brick, plaster
n, g = noise(50, 21), np.random.default_rng(4)                                                                                               # wood: dark hole, pale splinters along the grain
split = sum(np.exp(-((u - x) / w) ** 2) * smooth(l, l * .5, abs(v - y)) for x, w, l, y in zip(g.normal(0, .10, 26), g.uniform(.008, .03, 26), g.uniform(.2, .8, 26), g.normal(0, .12, 26))); hole = 1 - smooth(.10, .17, r * (1 + ring(22, 5, .2))); fr = np.clip(split * .9 + (1 - smooth(.2, .32, r + .06 * n)), 0, 1)
put(3, np.array([.62, .45, .27])[None, None] * (1 + .12 * n)[..., None] * (1 - hole[..., None]) + np.array([.02, .013, .008]) * hole[..., None], np.maximum(fr, hole), -.14 * (1 - smooth(.0, .3, r)) - .25 * hole + .05 * split)
hole = 1 - smooth(.15, .2, r * (1 + ring(31, 4, .08))); lip = np.exp(-((r - .24) / .07) ** 2); bare = 1 - smooth(.30, .46, r * (1 + ring(33, 8, .16)) + .03 * noise(30, 34))                        # metal: punched hole, bright bare ring
put(4, np.array([.60, .60, .62])[None, None] * (1 - hole[..., None]) * (.75 + .25 * lip[..., None]) + .008, np.maximum(bare * .95, hole), .10 * lip - .4 * hole - .06 * (1 - smooth(0, .5, r)))
def cracks(k, seed, rays, rings, core):
    """Glass: rays that fork, a few rings between them, white where it is crushed."""
    g = np.random.default_rng(seed); a = np.zeros((C * 2, C * 2)); from PIL import ImageDraw; im = Image.new('L', (C * 4, C * 4), 0); d = ImageDraw.Draw(im); c0 = C * 2; ang = np.sort(g.uniform(0, 2 * np.pi, rays)); pts = []
    for q in ang:
        p, t, l = [(c0, c0)], q, 0; L = g.uniform(.45, .98) * C * 2
        while l < L: s = g.uniform(18, 60); t += g.normal(0, .07); l += s; p.append((p[-1][0] + np.cos(t) * s, p[-1][1] + np.sin(t) * s)); 
        d.line(p, fill=int(g.uniform(150, 255)), width=int(g.integers(3, 7))); pts.append(p)
        if g.random() < .6 and len(p) > 4: j = len(p) // 2; t2 = q + g.choice([-1, 1]) * g.uniform(.2, .5); d.line([p[j], (p[j][0] + np.cos(t2) * L * .4, p[j][1] + np.sin(t2) * L * .4)], fill=170, width=3)
    for i in range(rings):
        rr = (.10 + .75 * (i + g.random() * .6) / max(rings, 1)) * C * 2
        for q0, q1 in zip(ang, np.roll(ang, -1)):
            if g.random() < .62: d.line([(c0 + np.cos(q0) * rr, c0 + np.sin(q0) * rr), (c0 + np.cos(q1) * rr * g.uniform(.92, 1.08), c0 + np.sin(q1) * rr * g.uniform(.92, 1.08))], fill=int(g.uniform(90, 200)), width=int(g.integers(2, 5)))
    l = np.asarray(im.resize((C, C), Image.LANCZOS), np.float32) / 255; crush = (1 - smooth(core * 1.2, core * 2.6, r + .05 * noise(20, seed))) * .9; hole = 1 - smooth(core * .7, core, r) if core > .04 else np.zeros_like(r)
    put(k, np.full((C, C, 3), .80) * (1 - hole[..., None] * .97), np.clip(np.maximum(l * 1.1, crush), 0, 1), l * .06)
cracks(5, 7, 15, 3, .06); cracks(6, 8, 22, 6, .03)
n, f = noise(70, 41), noise(18, 42); streak = np.clip(.5 + .5 * sum(np.cos(k * th + p) * a for k, p, a in zip((7, 13, 23, 41), g.uniform(0, 6, 4), (.4, .35, .3, .25))), 0, 1); s = np.clip(1.12 - r * (1.22 - .12 * streak) - .13 * n - .05 * f, 0, 1); put(7, np.array([.020, .018, .016])[None, None] * (1 + .5 * np.clip(f, -1, 1) * s)[..., None], smooth(.02, .95, s) * .95, 0 * r)  # scorch
def blood(k, seed, body, drops, far):
    g = np.random.default_rng(seed); f = np.zeros((C, C))
    if body: f = np.maximum(f, 1 - smooth(body * .9, body * 1.03, r * (1 + ring(seed, 6, .16)) + .02 * noise(40, seed)))
    for _ in range(drops):
        a, q, s = g.uniform(0, 6.283), abs(g.normal(0, far)), min(.075, g.lognormal(-4.15, .62)); cx, cy = np.cos(a) * q, np.sin(a) * q; e = 1 + q * 1.6; du, dv = (u - cx) * np.cos(a) + (v - cy) * np.sin(a), -(u - cx) * np.sin(a) + (v - cy) * np.cos(a); f = np.maximum(f, 1 - smooth(s * .85, s * 1.1, np.hypot(du / e, dv)))
    d = nd.distance_transform_edt(f > .5) / C; put(k, np.array([.098, .0068, .0058])[None, None] * (1 - .55 * np.clip(d * 9, 0, 1))[..., None], f, np.clip(d * 7, 0, 1) ** .5 * .05)
blood(8, 51, .30, 260, .40); blood(9, 52, .0, 420, .34); blood(10, 53, .72, 40, .7)
sole = (np.abs(u) < .30 + .06 * np.cos(v * 3.1 - .5) - .05 * smooth(.1, .5, np.abs(v - .25))) & (np.abs(v) < .93); heel, tread = (v > .46), (np.sin(v * 46 + np.abs(u) * 14) > -.15)                                                    # shoe: toe up
f = nd.gaussian_filter((sole & tread & ~((v > .30) & (v < .46))).astype(float), 1.6) * np.clip(.75 + .45 * noise(40, 61), 0, 1); put(11, np.array([.035, .030, .026]), f * .8, -.05 * f)
f = np.clip((1 - smooth(.70, .92, np.abs(u))) * np.clip(.62 + .22 * nd.gaussian_filter1d(noise(12, 71), 26, axis=0, mode='wrap') * 2.2 + .12 * noise(30, 72), 0, 1), 0, 1); put(12, np.array([.022, .021, .021]), f, 0 * r)                       # rubber, runs on along v
ends = np.clip(np.minimum(Y, C - 1 - Y) / 13, 0, 1); y, x = 12 // N * C, 12 % N * C; cover[y:y + C, x:x + C] = f * ends  # segments overlap a little
n = noise(80, 81); f = 1 - smooth(.62, .8, r * (1 + ring(82, 6, .2)) + .07 * n); put(13, np.array([.014, .013, .013])[None, None] * (1 + .3 * np.clip(noise(40, 83), -1, 1))[..., None], np.clip(f + .35 * (1 - smooth(.7, 1., r + .1 * n)), 0, 1) * .93, 0 * r)   # oil
crater(14, 91, .16, .55, (.17, .125, .085), .5, .05); crater(15, 92, .10, .46, (.78, .76, .71), .75)                                          # soil; plaster and gypsum
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, 1) ** (1 / 2.4) - .055)
# Colour under the transparent rim must match, or a pale line shows.
for k in range(N * N):
    y, x = k // N * C, k % N * C; c, a = color[y:y + C, x:x + C], cover[y:y + C, x:x + C]; m = a > .25
    if m.any(): i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); color[y:y + C, x:x + C] = c[i[0], i[1]]
Image.fromarray((np.dstack([srgb(color), cover]) * 255 + .5).astype(np.uint8), 'RGBA').save(out / 'marks.avif', quality=60, subsampling='4:4:4', speed=3)
h = nd.gaussian_filter(relief, .8) * C * .5; gx, gy = np.gradient(h, axis=1), np.gradient(h, axis=0); q = np.dstack([-gx, gy, np.ones_like(gx)]); q /= np.linalg.norm(q, axis=2, keepdims=True)
Image.fromarray(((q * .5 + .5) * 255 + .5).astype(np.uint8)).save(out / 'marks.normal.avif', quality=60, subsampling='4:4:4', speed=3)
b = sum((out / f).stat().st_size for f in ('sprites.avif', 'marks.avif', 'marks.normal.avif'))
(lib / 'index' / 'fx.json').write_text(json.dumps({'fx_sprites': dict(kind='fx', hidden=True, always=True, about='Smoke, flames, explosions and marks behind g.fx', tags=['fx'], files=dict(sprites='fx/sprites.avif', marks='fx/marks.avif', normal='fx/marks.normal.avif'), data=dict(size=[S, H], strips=table), bytes=b, licence='CC0-1.0', author='Unity Labs Paris (flipbooks), this project (marks)', source='https://unity.com/blog/engine-platform/free-vfx-image-sequences-flipbooks; library/make/items/fx.py')}, indent=1))
print('fx', b // 1024, 'kB', json.dumps(table))
if '--look' in sys.argv:  # --look FOLDER: both sheets as plain pictures
    seen = pathlib.Path(sys.argv[sys.argv.index('--look') + 1])
    Image.fromarray((sheet[:H] * 255).astype(np.uint8)).save(seen / 'fx_sprites.png')
    Image.fromarray((np.clip(srgb(color * cover[..., None] + .22 * (1 - cover[..., None])), 0, 1) * 255).astype(np.uint8)).save(seen / 'fx_marks.png')
