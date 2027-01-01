# Paints the charts of kit.py: each piece of surface gets colour, height, roughness and metal in metres, from noise, from masks taken out of photographs (Poly Haven, CC0, see fetch.py) and from what is
# known about it: where the water comes to, where bolts sit and rust runs down from them, which plank it is, what is hidden from the light (baked by shade.py). Heights become the normal map.
# Needs numpy, scipy, numba, opencv, pillow. A look is a function look_<name>(c, **settings) -> dict(col, h, rough, metal); c is the Ctx of one chart.
import math, os, zlib
import cv2, numba as nb, numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
SS = 2 # painted twice as fine as the picture will be
f32 = np.float32

# ---------------------------------------------------------------- noise
@nb.njit(inline='always')
def _h(x, y, z, s):
    n = np.uint32(x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) ; n = np.uint32((n ^ (n >> np.uint32(13))) * np.uint32(1274126177)); n = np.uint32((n ^ (n >> np.uint32(15))) * np.uint32(2246822519)); return (n ^ (n >> np.uint32(16))) & np.uint32(0xffffff)
@nb.njit(inline='always')
def _v(x, y, z, s): return _h(x, y, z, s) / 16777215.0 * 2 - 1
@nb.njit(inline='always')
def _n3(x, y, z, s):
    i, j, k = math.floor(x), math.floor(y), math.floor(z); a, b, c = x - i, y - j, z - k; u, v, w = a * a * a * (a * (a * 6 - 15) + 10), b * b * b * (b * (b * 6 - 15) + 10), c * c * c * (c * (c * 6 - 15) + 10); i, j, k = int(i), int(j), int(k); r = 0.0
    for d in range(8):
        dx, dy, dz = d & 1, (d >> 1) & 1, d >> 2; g = _h(i + dx, j + dy, k + dz, s) % 12; X, Y, Z = a - dx, b - dy, c - dz; p = X if g < 8 else Y; q = Y if g < 4 else (X if g == 12 or g == 14 else Z); r += ((p if g & 1 else -p) + (q if g & 2 else -q)) * (u if dx else 1 - u) * (v if dy else 1 - v) * (w if dz else 1 - w)
    return r
@nb.njit(parallel=True, fastmath=True)
def _fbm(x, y, z, seed, octs, gain, lac, ridge):
    out = np.empty(x.size, np.float32)
    for i in nb.prange(x.size):
        a, f, s, t = 1.0, 1.0, 0.0, 0.0
        for o in range(octs):
            n = _n3(x[i] * f + o * 17.3, y[i] * f + o * 9.1, z[i] * f + o * 5.7, seed + o); n = (1 - abs(n)) * 2 - 1 if ridge else n; s += a * n; t += a; a *= gain; f *= lac
        out[i] = s / t
    return out
@nb.njit(parallel=True, fastmath=True)
def _cell(x, y, z, seed, jit):
    a, b, c = np.empty(x.size, np.float32), np.empty(x.size, np.float32), np.empty(x.size, np.float32)
    for i in nb.prange(x.size):
        X, Y, Z = int(math.floor(x[i])), int(math.floor(y[i])), int(math.floor(z[i])); f1, f2, who = 9., 9., 0.
        for p in range(-1, 2):
            for q in range(-1, 2):
                for r in range(-1, 2):
                    u, v, w = X + p, Y + q, Z + r; d = (u + .5 + jit * .5 * _v(u, v, w, seed) - x[i]) ** 2 + (v + .5 + jit * .5 * _v(u, v, w, seed + 1) - y[i]) ** 2 + (w + .5 + jit * .5 * _v(u, v, w, seed + 2) - z[i]) ** 2
                    if d < f1: f2, f1, who = f1, d, _v(u, v, w, seed + 3)
                    elif d < f2: f2 = d
        a[i], b[i], c[i] = math.sqrt(f1), math.sqrt(f2), who * .5 + .5
    return a, b, c
@nb.njit(parallel=True, fastmath=True)
def _runs(px, py, pz, nx, nz, src, wob, out):
    """what runs down from points: src rows x, y, z, half width, length, strength. Widens and pales on its way"""
    for i in nb.prange(px.size):
        s = 0.0
        for k in range(src.shape[0]):
            dy = src[k, 1] - py[i]; L = src[k, 4]
            if dy < -.03 or dy > L: continue
            dx, dz = (px[i] - src[k, 0]), (pz[i] - src[k, 2]); w = src[k, 3] * (1 + .9 * dy / L)
            if abs(dx) > .6 or abs(dz) > .6: continue
            h = math.sqrt(dx * dx * (1 - nx[i] * nx[i]) + dz * dz * (1 - nz[i] * nz[i]))
            sg = dx if abs(nz[i]) > abs(nx[i]) else dz; h = abs(h * (1 if sg > 0 else -1) + wob[i] * w * min(1., dy / .08))
            if h > 3 * w: continue
            if abs(dx * nx[i] + dz * nz[i]) > .12: continue
            e = math.exp(-(h / w) ** 2 * 1.4); t = max(0., dy) / L; s += src[k, 5] * e * (1 - t) ** 1.3 * (min(1., (dy + .03) / .035))
        out[i] = s
    return out
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
mix = lambda a, b, m: a + (b - a) * (m[..., None] if np.ndim(a) == 3 or np.ndim(b) == 3 or (np.ndim(b) == 1 and np.ndim(m) == 2) else m)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
def rgb(s): return lin(np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255).astype(f32)

# ---------------------------------------------------------------- photographs
PH = os.environ.get('BOAT_PHOTOS', ''); LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'); _ph = {}
def photo(name, kind='diff', px=.005, metres=2.):
    """a photographed surface at the fineness px (metres a point), wrapped round: float, linear light for colours"""
    n = 2048; want = max(16, min(n, int(round(metres / px)))); lv = 2 ** max(0, int(math.floor(math.log2(n / want)))); k = (name, kind, lv)
    if k not in _ph:
        a = np.asarray(Image.open(os.path.join(PH, f"{name}.{kind}.{'png' if kind == 'disp' else 'jpg'}")).convert('RGB' if kind == 'diff' else 'I' if kind == 'disp' else 'L')).astype(f32); a = lin(a / 255).astype(f32) if kind == 'diff' else a / a.max(); s = n // lv; _ph[k] = a.reshape(s, lv, s, lv, -1).mean((1, 3)).squeeze()
    return _ph[k]
def sample(img, u, v, metres=2.):
    """looks up a photograph at u, v metres (v upwards), repeating"""
    n = img.shape[0]; p = 4; q = cv2.copyMakeBorder(img, p, p, p, p, cv2.BORDER_WRAP); return cv2.remap(q, (np.mod(u / metres, 1) * n + p - .5).astype(f32), (np.mod(-v / metres, 1) * n + p - .5).astype(f32), cv2.INTER_LINEAR)
def field(key, make, px, metres=2.):
    """a mask out of a photograph as distance to its edge in metres (inside positive): grows and shrinks as real flakes do when something is added to it"""
    k = ('field', key)
    if k not in _ph: m = make(); t = np.tile(m, (3, 3)); d = nd.distance_transform_edt(t) - nd.distance_transform_edt(~t); s = m.shape[0]; _ph[k] = (d[s:2 * s, s:2 * s] * metres / s).astype(f32)
    a = _ph[k]; lv = 2 ** max(0, int(math.floor(math.log2(a.shape[0] / max(16, metres / px))))); return a if lv == 1 else a.reshape(a.shape[0] // lv, lv, -1, lv).mean((1, 3))
def _half(name): return photo(name, 'diff', 2 / 1024)
def f_peel(px): return field('peel', lambda: (lambda a: nd.median_filter(a[..., 0] / (a.sum(2) + 1e-4), 5) > .40)(_half('wood_peeling_paint_weathered')), px) # bare wood inside, long along u
def f_flake(px): return field('flake', lambda: (lambda a: nd.median_filter(a.mean(2), 3) > .27)(_half('green_rough_planks')), px) # small flakes along u, planks every .42 m
def f_scab(px): return field('scab', lambda: (lambda a: nd.median_filter(a[..., 0] / (a[..., 2] + .02), 5) > 1.55)(_half('rusty_metal_04')), px) # where paint has come off steel
def f_pock(px): return field('pock', lambda: (lambda a: nd.median_filter(a[..., 0] / (a[..., 2] + .02), 3) > 3.2)(_half('rusty_metal_02')), px) # pocks of rust

# ---------------------------------------------------------------- one chart
FONTS = {}
def font(name, px):
    if name not in FONTS:
        import io; from fontTools.ttLib import TTFont; f = TTFont(os.path.join(LIB, f'fonts/{name}.woff2')); f.flavor = None; b = io.BytesIO(); f.save(b); FONTS[name] = b.getvalue()
    import io; return ImageFont.truetype(io.BytesIO(FONTS[name]), px)
class Ctx:
    """one chart as a picture: u, v metres (v upwards), P where each point lies on the boat, N, A the maker's numbers, ao / occ how much is hidden close by and at large, edge: metres to the rim, px: metres a point"""
    def fbm(s, scale, octs=4, seed=0, gain=.5, lac=2.03, ridge=False, stretch=(1, 1, 1), at=None):
        q = s.P if at is None else at; k = [(q[..., i] / (scale * stretch[i])).ravel().astype(np.float64) for i in range(3)]; return (_fbm(*k, seed, octs, gain, lac, ridge)).reshape(s.u.shape) * 1.6
    def uv(s, u=None, v=None, w=0.): return np.stack([s.u if u is None else u, s.v if v is None else v, np.full(s.u.shape, float(w), f32) if np.ndim(w) == 0 else w], -1)
    def cells(s, scale, seed=0, jit=1., at=None, stretch=(1, 1, 1)):
        q = s.P if at is None else at; a = _cell(*[(q[..., i] / (scale * stretch[i])).ravel().astype(np.float64) for i in range(3)], seed, jit); return [x.reshape(s.u.shape) for x in a]
    def runs(s, src, seed=0, wobble=.8):
        src = np.asarray(src, float).reshape(-1, 6)
        if not len(src): return np.zeros(s.u.shape, f32)
        lo, hi = s.P.reshape(-1, 3).min(0), s.P.reshape(-1, 3).max(0); k = (src[:, 0] > lo[0] - .4) & (src[:, 0] < hi[0] + .4) & (src[:, 2] > lo[2] - .4) & (src[:, 2] < hi[2] + .4) & (src[:, 1] > lo[1] - .05) & (src[:, 1] - src[:, 4] < hi[1]); src = src[k]
        if not len(src): return np.zeros(s.u.shape, f32)
        w = s.fbm(.16, 3, seed + 5, stretch=(.35, 1.6, .35)) * wobble; r = _runs(*[s.P[..., i].ravel().astype(np.float64) for i in range(3)], s.N[..., 0].ravel().astype(np.float64), s.N[..., 2].ravel().astype(np.float64), src, w.ravel().astype(np.float64), np.empty(s.u.size, f32)).reshape(s.u.shape); return r * np.clip(.75 + .9 * s.fbm(.030, 3, seed + 9, stretch=(.5, 9, .5)), .1, 1.6)
    def text(s, words, name, u, v, high, slant=0., tight=0.):
        """letters as a mask: u, v the middle in metres, high: height of a capital"""
        k = 4; px = high / s.px * k; f = font(name, max(8, int(px * 1.38))); b = f.getbbox(words); im = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8), 0); ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), words, font=f, fill=255); a = np.asarray(im, f32) / 255; g = high / (b[3] - b[1]); X, Y = (s.u - u - slant * (s.v - v)) / g + a.shape[1] / 2, -(s.v - v) / g + a.shape[0] / 2; w = max(1, int(s.px / g)); a = cv2.blur(a, (w, w)); return cv2.remap(a, X.astype(f32), Y.astype(f32), cv2.INTER_LINEAR, borderValue=0)

@nb.njit(fastmath=True)
def _raster(uv, tri, att, H, W, out, best):
    """fills a picture with the values at the corners of triangles; points just outside take the nearest triangle"""
    for t in range(tri.shape[0]):
        a, b, c = tri[t]; x0, y0, x1, y1, x2, y2 = uv[a, 0], uv[a, 1], uv[b, 0], uv[b, 1], uv[c, 0], uv[c, 1]; d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
        if abs(d) < 1e-12: continue
        for i in range(max(0, int(min(y0, y1, y2) - 3)), min(H, int(max(y0, y1, y2) + 4))):
            for j in range(max(0, int(min(x0, x1, x2) - 3)), min(W, int(max(x0, x1, x2) + 4))):
                p, q = j + .5, i + .5; w1 = ((p - x0) * (y2 - y0) - (q - y0) * (x2 - x0)) / d; w2 = ((x1 - x0) * (q - y0) - (y1 - y0) * (p - x0)) / d; w0 = 1 - w1 - w2; m = min(w0, w1, w2)
                if m > best[i, j]:
                    best[i, j] = m
                    if m < 0: w0, w1, w2 = max(w0, 0.), max(w1, 0.), max(w2, 0.); s = w0 + w1 + w2; w0, w1, w2 = w0 / s, w1 / s, w2 / s
                    for k in range(att.shape[1]): out[i, j, k] = w0 * att[a, k] + w1 * att[b, k] + w2 * att[c, k]
def context(q, scale, ao=None, occ=None, size=2048, ss=None):
    """the picture of one layout item, u to the right, v upwards (row 0 is the highest v)"""
    ss = ss or SS; c = Ctx(); w, h = (q.pw, q.ph) if not q.turn else (q.ph, q.pw); W, H = w * ss, h * ss; ch = q.chart; c.px = q.w / W if q.w / W > 1e-9 else 1 / (scale * ss); c.par, c.mat = ch.par, ch.mat; x, y = (np.arange(W) + .5) / W * q.w, (1 - (np.arange(H) + .5) / H) * q.h; c.u, c.v = (a.astype(f32) for a in np.meshgrid(x, y)); c.w, c.h, c.tile = q.w, q.h, ch.tile
    c.seed = zlib.crc32(repr((ch.mat, q.key if isinstance(q.key, (str, tuple)) else (round(float(ch.P[:, 0].mean()), 2), round(float(ch.P[:, 2].mean()), 2)))).encode()) % 9973
    if ch.tile: c.P = np.stack([c.u + c.seed, c.v, c.u * 0], -1); c.N = np.zeros((H, W, 3), f32); c.N[..., 2] = 1; c.A = np.zeros((H, W, 2), f32); c.edge = np.full((H, W), 9., f32); c.ao = c.occ = np.ones((H, W), f32); c.on = np.ones((H, W), bool); return c
    uv = np.stack([ch.UV[:, 0] / max(q.w, 1e-9) * W, (1 - ch.UV[:, 1] / max(q.h, 1e-9)) * H], 1); att = np.concatenate([ch.P, ch.N, ch.A], 1).astype(np.float64); out, best = np.zeros((H, W, att.shape[1])), np.full((H, W), -1e9); _raster(uv, ch.T.astype(np.int64), att, H, W, out, best); c.on = best > -.02
    if not c.on.all(): i = nd.distance_transform_edt(best < -1e8, return_distances=False, return_indices=True); out = out[tuple(i)]
    c.P, c.N, c.A = out[..., :3].astype(f32), out[..., 3:6], out[..., 6:].astype(f32); c.N = (c.N / np.maximum(np.linalg.norm(c.N, axis=-1, keepdims=True), 1e-9)).astype(f32); pad = np.pad(best >= 0, 1); c.edge = (nd.distance_transform_edt(pad)[1:-1, 1:-1] * c.px).astype(f32) if ch.par.get('edges') else np.full((H, W), 9., f32)
    for name, src in (('ao', ao), ('occ', occ)):
        if src is None: setattr(c, name, np.ones((H, W), f32)); continue
        k = src.shape[0] / size; a = src[int(q.y * k):int(math.ceil((q.y + q.ph) * k)), int(q.x * k):int(math.ceil((q.x + q.pw) * k))]; a = a.T[::-1] if q.turn else a; setattr(c, name, cv2.resize(a.astype(f32), (W, H), interpolation=cv2.INTER_LINEAR))
    return c

LOOKS = {}
def look(f): LOOKS[f.__name__[5:]] = f; return f
def sheet(L, occl=None, extra=None, only=None):
    """paints one laid-out sheet: (colour as light, normal, roughness and metal, height)"""
    S = L.size; col, nor, orm = np.zeros((S, S, 3), f32), np.zeros((S, S, 3), f32), np.zeros((S, S, 3), f32); nor[..., 2] = 1; orm[..., 0] = 1; orm[..., 1] = .8; seen = np.zeros((S, S), bool); ao, occ = occl if occl is not None else (None, None)
    for q in L.items:
        if only and q.chart.mat not in only and q.chart.tile not in only: continue
        c = context(q, L.scale, ao, occ, S); c.dens = q.dens; r = LOOKS[q.chart.mat](c, **{k: v for k, v in q.chart.par.items() if k not in ('edges', 'laid')}); h = np.broadcast_to(np.asarray(r.get('h', 0.), f32), c.u.shape); full = lambda x, d: np.broadcast_to(np.asarray(r.get(x, d), f32), c.u.shape)
        gy, gx = np.gradient(cv2.GaussianBlur(h, (0, 0), .8), c.px); n = np.stack([-gx, gy, np.ones_like(gx)], -1); n[..., :2] = np.clip(n[..., :2], -1.6, 1.6); C, M = np.clip(r['col'], 0, 1).astype(f32), np.stack([c.occ, full('rough', .8), full('metal', 0.)], -1)
        if q.turn: C, M, n = (np.transpose(a[::-1], (1, 0, 2)) for a in (C, M, n)); n = np.stack([n[..., 1], -n[..., 0], n[..., 2]], -1) # turned with the picture: u runs down now, v to the right
        down = lambda a: a.reshape(q.ph, SS, q.pw, SS, -1).mean((1, 3)); y, x = slice(q.y, q.y + q.ph), slice(q.x, q.x + q.pw); col[y, x], orm[y, x] = down(C), down(M); n = down(n); nor[y, x] = n / np.linalg.norm(n, axis=-1, keepdims=True); seen[y, x] = True
    i = nd.distance_transform_edt(~seen, return_distances=False, return_indices=True); return col[tuple(i)], nor[tuple(i)], orm[tuple(i)]
def save(path, name, col, nor, orm):
    b = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); Image.fromarray(b(srgb(col))).save(f'{path}/{name}.color.png'); Image.fromarray(b(nor * .5 + .5)).save(f'{path}/{name}.normal.png'); Image.fromarray(b(orm)).save(f'{path}/{name}.orm.png')
