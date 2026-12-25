"""Leaves, needles, bark and ground for the forests; leafy branches are painted by the engine from the leaf atlas (maintainers only; needs numpy, scipy, opencv, Pillow 11.3+).
   python library/make/nature/plants.py RAW_DIR [what ...]     RAW_DIR holds ambientCG and Poly Haven scans (all CC0), one folder each
Writes library/nature/plants/*.avif: colour with the cut-out (or the height) in alpha, and normal x, normal y, roughness."""
import json, math, os, sys
import numpy as np, cv2
from scipy import ndimage as ndi
from PIL import Image
RAW = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../nature/plants'); os.makedirs(OUT, exist_ok=True); want = set(sys.argv[2:]); R = np.random.default_rng(11)
def rgb(p): return cv2.imread(p, cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32) / 255
def grey(p): a = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32); a = a[..., 0] if a.ndim == 3 else a; return a / (65535 if a.max() > 255 else 255)
def save(name, col, a, nrm, rough, q=50, qn=48, sharp=None):
    """col 0..1 sRGB, a 0..1, nrm xyz, rough 0..1"""
    c = np.dstack([np.clip(col, 0, 1), np.clip(a, 0, 1)]); Image.fromarray((c * 255 + .5).astype(np.uint8), 'RGBA').save(f'{OUT}/{name}.avif', quality=q, speed=4, **({'advanced': {'a:end-usage': 'q', 'a:cq-level': str(sharp)}} if sharp else {})); n = np.dstack([nrm[..., 0] * .5 + .5, nrm[..., 1] * .5 + .5, np.broadcast_to(rough, nrm.shape[:2])]).astype(np.float32); n = cv2.resize(n, (512, 512), interpolation=cv2.INTER_AREA) if n.shape[0] > 512 else n   # half the size: no tape shows the difference
    Image.fromarray((np.clip(n, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}.n.avif', quality=qn, speed=4, subsampling='4:4:4'); s = [os.path.getsize(f'{OUT}/{name}{e}') // 1024 for e in ('.avif', '.n.avif')]; print(f'{name:18s} {c.shape[1]}x{c.shape[0]}  colour {s[0]} kB, normal {s[1]} kB, cover {float((c[..., 3] > .45).mean()):.2f}', flush=True)
def bleed(col, a):
    """Colour under the cut-out, so small copies of the picture get no dark rims."""
    c, w = col * a[..., None], a.copy(); out = np.where(a[..., None] > .5, col, 0); done = (a > .5).astype(np.float32)
    for k in (2, 5, 12, 30, 80): g = cv2.GaussianBlur(np.dstack([c, w]), (0, 0), k); m = (done < .5) & (g[..., 3] > 1e-3); out[m] = g[m][:, :3] / g[m][:, 3:]; done[m] = 1
    return out
# ------------------------------------------------------------------------------------------------ single leaves from the scans
SETS = {'maple': ('LeafSet010', 0), 'beech_dry': ('LeafSet011', 0), 'oak_dry': ('LeafSet012', -90), 'oak': ('LeafSet016', 0), 'maple_yellow': ('LeafSet021', 0), 'beech': ('LeafSet024', 0), 'maple_fall': ('LeafSet028', 90), 'redoak': ('LeafSet030', -90)}
def leaves(kind, px=256):
    d, turn = SETS[kind]; c, a, n = rgb(f'{RAW}/{d}/color.jpg'), grey(f'{RAW}/{d}/opacity.jpg'), rgb(f'{RAW}/{d}/normalgl.jpg') * 2 - 1; lab, k = ndi.label(cv2.GaussianBlur(a, (0, 0), 2) > .35); out = []
    for i, o in enumerate(ndi.find_objects(lab)):
        if (lab[o] == i + 1).sum() < 6000: continue
        m = np.where(lab[o] == i + 1, a[o], 0); C, N = c[o], n[o]; h, w = m.shape; s = px / max(h, w); q = max(h, w); pad = lambda x, v=0: cv2.copyMakeBorder(x, (q - h) // 2, q - h - (q - h) // 2, (q - w) // 2, q - w - (q - w) // 2, cv2.BORDER_CONSTANT, value=v); k = {0: 0, 90: 1, -90: 3}[turn]; f = lambda x: np.rot90(x, k); L = [cv2.resize(f(pad(x)), (px, px), interpolation=cv2.INTER_AREA) for x in (bleed(C, m), m, N)]
        if turn: x, y = L[2][..., 0].copy(), L[2][..., 1].copy(); L[2] = np.dstack([-y, x, L[2][..., 2]] if turn == 90 else [y, -x, L[2][..., 2]])
        ys = np.nonzero(L[1].max(1) > .4)[0]; xs = np.nonzero(L[1][ys[-1] - 3:ys[-1] + 1].max(0) > .3)[0]; out.append(dict(c=L[0], a=L[1], n=L[2], foot=(float(xs.mean()) if len(xs) else px / 2, float(ys[-1])), tall=float(ys[-1] - ys[0]))) # foot: where the stalk ends
    return out
class Card:
    """Paints a spray back to front at double size: colour, cut-out, normal."""
    def __init__(s, px): s.q = px * 2; s.c = np.zeros((s.q, s.q, 3), np.float32); s.a = np.zeros((s.q, s.q), np.float32); s.n = np.zeros((s.q, s.q, 3), np.float32); s.n[..., 2] = 1; s.r = np.full((s.q, s.q), .7, np.float32)
    def put(s, box, col, a, nrm, shade=0.0, rough=.6):
        x0, y0, x1, y1 = box
        if shade:                                                       # what lies on top darkens what lies below
            m = 14; X0, Y0, X1, Y1 = max(0, x0 - m), max(0, y0 - m), min(s.q, x1 + m), min(s.q, y1 + m); z = np.zeros((Y1 - Y0, X1 - X0), np.float32); z[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = a; s.c[Y0:Y1, X0:X1] *= 1 - shade * np.roll(cv2.GaussianBlur(z, (0, 0), 7), 5, 0)[..., None]
        w = a[..., None]; S = np.s_[y0:y1, x0:x1]; s.c[S] = s.c[S] * (1 - w) + col * w; s.n[S] = s.n[S] * (1 - w) + nrm * w; s.a[S] = np.maximum(s.a[S], a); s.r[S] = s.r[S] * (1 - a) + rough * a
    def line(s, p, w0, w1, col, shade=0., rough=.8, light=.25):
        """A twig or needle through points p, lit as a round rod in the normals."""
        if len(p) > 5:                                                  # short pieces: small boxes, much faster
            m = len(p) - 1; f = lambda k: w0 + (w1 - w0) * k / m
            for k in range(0, m, 3): s.line(p[k:k + 4], f(k), f(min(m, k + 3)), col, shade, rough, light)
            return
        p = np.float32(p); d = np.linalg.norm(np.diff(p, axis=0), axis=1); lo = np.floor(p.min(0) - w0 - 2).astype(int); hi = np.ceil(p.max(0) + w0 + 2).astype(int); X0, Y0 = max(0, lo[0]), max(0, lo[1]); X1, Y1 = min(s.q, hi[0]), min(s.q, hi[1])
        if X1 - X0 < 2 or Y1 - Y0 < 2: return
        yy, xx = np.mgrid[Y0:Y1, X0:X1].astype(np.float32); best = np.full(xx.shape, 1e9, np.float32); sd = np.zeros_like(best); tx = np.zeros_like(best); ty = np.zeros_like(best); wid = np.zeros_like(best); tot = max(d.sum(), 1e-6); run = 0.
        for i in range(len(d)):
            if d[i] < 1e-4: continue
            u = (p[i + 1] - p[i]) / d[i]; rx, ry = xx - p[i][0], yy - p[i][1]; t = np.clip(rx * u[0] + ry * u[1], 0, d[i]); ox, oy = rx - u[0] * t, ry - u[1] * t; e = np.hypot(ox, oy); m = e < best; best[m] = e[m]; sd[m] = (rx * -u[1] + ry * u[0])[m]; tx[m], ty[m] = u; wid[m] = (w0 + (w1 - w0) * (run + t) / tot)[m]; run += d[i]
        a = np.clip(wid - best + .5, 0, 1) * np.clip(wid * 2, 0, 1); k = np.clip(sd / np.maximum(wid, .5), -1, 1); n = np.dstack([-ty * k, -tx * k, np.sqrt(np.clip(1 - k * k, .05, 1))]); s.put((X0, Y0, X1, Y1), np.clip(np.float32(col) * (1 + light * (-ty * k * .3 - tx * k)[..., None]), 0, 1), a, n, shade, rough)
    def done(s): f = lambda x: cv2.resize(x, (s.q // 2, s.q // 2), interpolation=cv2.INTER_AREA); a = f(s.a); return f(bleed(s.c, s.a)), a, f(s.n), f(s.r)
def twig(x, y, ang, length, bend, n, wob):
    p = [(x, y)]; a = ang
    for i in range(n): a += bend / n + R.normal(0, wob); x += math.sin(a) * length / n; y -= math.cos(a) * length / n; p.append((x, y))
    return p
GREEN = dict(spray_fir=.042, spray_spruce=.037, spray_pine=.05, twigs_bare=.11, fern=.066, grass_green=.085, grass_dry=.19)
def sheet(name, paint, px=1024, q=50, sharp=None):
    """Four different sprays per picture; each stands on the middle of its lower edge and points up."""
    if want and name not in want: return
    T = []
    for i in range(4): c = Card(px // 2); paint(c, i); T.append(c.done())
    m = GREEN.get(name)
    if m:                                                                # brought to the reflectance real leaves have
        lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); a = np.concatenate([t[1].ravel() for t in T]); l = np.concatenate([(lin(np.clip(t[0], 0, 1)) @ np.float32([.2126, .7152, .0722])).ravel() for t in T]); k = m / ((l * a).sum() / a.sum()); T = [(np.where((v := np.clip(lin(np.clip(t[0], 0, 1)) * k, 0, .9)) <= .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055).astype(np.float32), *t[1:]) for t in T]
    j = lambda k: np.concatenate([np.concatenate([T[0][k], T[1][k]], 1), np.concatenate([T[2][k], T[3][k]], 1)], 0); save(name, j(0), j(1), j(2), j(3), q, 40, sharp)
def needles(c, p, length, width, col, step, open_=1.05, ranks=2, dark=.75, tip=True, droop=0.):
    """Needles along a twig p, in rows left and right and a few on top."""
    for layer in range(ranks):
        run = 0.
        for k in range(len(p) - 1):
            d = math.dist(p[k], p[k + 1]); a0 = math.atan2(p[k + 1][0] - p[k][0], -(p[k + 1][1] - p[k][1])); m = max(1, int(d / step))
            for i in range(m):
                t = (i + R.random()) / m; X = p[k][0] + (p[k + 1][0] - p[k][0]) * t; Y = p[k][1] + (p[k + 1][1] - p[k][1]) * t; u = (k + t) / (len(p) - 1)
                for s in (-1, 1): L = length * R.uniform(.7, 1.1) * (1 - .45 * max(0, u - .6) / .4) * (1 if layer == 0 else .75); a = a0 + s * R.normal(open_ if layer == 0 else open_ * .55, .16) * (1 - .55 * max(0, u - .75) / .25); b = R.uniform(.72, 1.18) * (dark if layer == 0 else 1.); e = (X + math.sin(a) * L, Y - math.cos(a) * L + droop * L); m_ = (X + math.sin(a - s * .12) * L * .55, Y - math.cos(a - s * .12) * L * .55); c.line([(X, Y), m_, e], width, width * .45, np.float32(col) * b * (1 + R.uniform(-.06, .06, 3)), 0, .5, .35)
def conifer(col, fresh, length, gap, width, sub=1.0, droop=0., wood=(.30, .22, .16), side=(.75, 1.05)):
    def paint(c, i):
        q = c.q; main = twig(q * .5, q * .995, R.normal(0, .04), q * .93, R.normal(0, .12), 24, .025); S = []
        for k in range(int(15 * sub)): t = .06 + .86 * (k + R.uniform(-.15, .15)) / int(15 * sub); j = min(22, int(t * 24)); s = 1 if k % 2 else -1; a0 = math.atan2(main[j + 1][0] - main[j][0], -(main[j + 1][1] - main[j][1])); L = q * .47 * (1 - .8 * t) * R.uniform(.72, 1.08) * min(1, .55 + t * 3); S.append((twig(*main[j], a0 + s * R.uniform(*side), max(L, q * .05), -s * .35, 10, .035), t))
        for p, t in S: c.line(p, q * .0032, q * .001, wood)
        for p, t in S:
            needles(c, p, length * q, width * q, col, gap * q, dark=.7, droop=droop)
            if len(p) > 6 and math.dist(p[0], p[-1]) > q * .16:       # twigs on the side twigs
                for z in (3, 5, 7):
                    if R.random() < .75: a0 = math.atan2(p[z + 1][0] - p[z][0], -(p[z + 1][1] - p[z][1])); s = R.choice((-1, 1)); r = twig(*p[z], a0 + s * .7, q * R.uniform(.06, .13), -s * .2, 6, .03); c.line(r, q * .002, q * .001, wood); needles(c, r, length * q * .9, width * q, col, gap * q, dark=.85, droop=droop)
            needles(c, p[-4:], length * q * .8, width * q, fresh, gap * q * 1.3, ranks=1, dark=1.1)
        c.line(main, q * .006, q * .0018, wood); needles(c, main, length * q, width * q, col, gap * q * .9, dark=.95)
    return paint
def pine(c, i):
    """Scots pine: long paired needles in brushes at the ends of bare twigs."""
    q = c.q; main = twig(q * .5, q * .995, R.normal(0, .06), q * .66, R.normal(0, .3), 16, .05); T = [(main, 1.)]
    for k in range(7): t = .3 + .62 * k / 7; j = int(t * 16); s = 1 if k % 2 else -1; a0 = math.atan2(main[j + 1][0] - main[j][0], -(main[j + 1][1] - main[j][1])); T.append((twig(*main[j], a0 + s * R.uniform(.6, 1.05), q * R.uniform(.2, .33) * (1.1 - .5 * t), -s * .55, 9, .05), .85))
    for p, k in T: c.line(p, q * .006 * k, q * .003 * k, (.36, .27, .2))
    for p, k in T:
        n = len(p) - 1; col = np.float32((.25, .34, .19)) * R.uniform(.85, 1.1)
        for z in range(150):
            u = 1 - R.random() ** 1.9 * (.34 if k == 1. else .5); j = min(n - 1, int(u * n)); f = u * n - j; X = p[j][0] + (p[j + 1][0] - p[j][0]) * f; Y = p[j][1] + (p[j + 1][1] - p[j][1]) * f; a0 = math.atan2(p[j + 1][0] - p[j][0], -(p[j + 1][1] - p[j][1])); a = a0 + R.normal(0, .5 if u > .93 else .7); L = q * R.uniform(.1, .175); b = R.uniform(.55, 1.2) * (.7 + .4 * z / 150); w = q * .0021
            for s in (-.03, .03): c.line([(X, Y), (X + math.sin(a + s) * L * .5, Y - math.cos(a + s) * L * .5), (X + math.sin(a + s * 2.2) * L, Y - math.cos(a + s * 2.2) * L + L * .05)], w, w * .5, col * b, 0, .45, .3)
def bare(c, i):
    """Winter twigs: fine, crooked, ever thinner, a bud at every end. None is narrower than one dot of the finished picture: right before the lens thinner ones fall apart into beads."""
    q = c.q; thin = q * .00116; wood = np.float32((.33, .28, .24))
    def grow(x, y, a, L, w, d):
        p = twig(x, y, a, L, R.normal(0, .35), 14, .085 if d else .06); col = wood * R.uniform(.8, 1.15); c.line(p, max(w, thin), max(w * .42, thin), col, 0, .85, .35)
        if d == 0: a1 = math.atan2(p[-1][0] - p[-2][0], -(p[-1][1] - p[-2][1])); c.line([p[-1], (p[-1][0] + math.sin(a1) * q * .0035, p[-1][1] - math.cos(a1) * q * .0035)], thin * 1.45, thin * .9, col * .8, 0, .8, .35); return
        m = (9, 6, 4)[3 - d]; s = R.choice((-1, 1))
        for k in range(m): t = .16 + .82 * (k + R.random() * .7) / m; j = min(12, int(t * 14)); s = -s; a0 = math.atan2(p[j + 1][0] - p[j][0], -(p[j + 1][1] - p[j][1])); grow(*p[j], a0 + s * R.uniform(.42, .9), L * R.uniform(.34, .56) * (1.15 - .6 * t), w * .52, d - 1)
    grow(q * .5, q * .998, R.normal(0, .06), q * .88, q * .0055, 3)
def fern(c, i):
    """One frond of a wood fern, laid flat, stalk at the lower edge: a lance of separate leaflets with air between them, each cut into lobes. 0 and 1 fresh, 2 turning, 3 dead and curled."""
    q = c.q; dead, main = i == 3, twig(q * .5, q * .998, R.normal(0, .04), q * .97, R.normal(0, .22), 48, .01); N = 24; wide = q * (.2, .175, .19, .165)[i]; at = lambda t: (lambda j, f: (main[j][0] + (main[j + 1][0] - main[j][0]) * f, main[j][1] + (main[j + 1][1] - main[j][1]) * f, math.atan2(main[j + 1][0] - main[j][0], -(main[j + 1][1] - main[j][1]))))(min(47, int(t * 48)), t * 48 - min(47, int(t * 48)))
    fresh, old = np.float32(((.33, .43, .19), (.30, .41, .20), (.66, .58, .25), (.52, .35, .19))[i]), np.float32(((.40, .47, .20), (.36, .45, .20), (.45, .47, .19), (.30, .19, .11))[i])
    for k in range(N):                                                   # leaflets stand closer and closer towards the tip
        u0 = k / N; t = .17 + .815 * (1 - (1 - u0) ** 1.35) / 1.; gap = q * .97 * .815 * 1.35 * (1 - u0) ** .35 / N; form = (.55 + .45 * math.sin(min(1, u0 / .34) * math.pi / 2)) if u0 < .34 else (1 - (u0 - .34) / .66) ** .8
        for s in (-1, 1):
            if dead and R.random() < .1: continue
            X, Y, a0 = at(min(.995, max(0, t + R.normal(0, .003)))); L = wide * form * R.uniform(.9, 1.07) * (R.uniform(.6, 1.) if dead else 1); lean = 1.32 - .5 * u0 + R.normal(0, .2 if dead else .05)
            p = twig(X, Y, a0 + s * lean, L, -s * (R.uniform(-.6, 1.3) if dead else R.uniform(.1, .4)), 12, .05 if dead else .012); half = gap * .5 * (.72 if dead else 1); col = fresh + (old - fresh) * R.random(); b = R.uniform(.78, 1.12); m = max(6, int(L / (gap * .25)))
            for z in range(m):
                u = (z + .4) / m; n = min(11, int(u * 12)); f = u * 12 - n; x, y = p[n][0] + (p[n + 1][0] - p[n][0]) * f, p[n][1] + (p[n + 1][1] - p[n][1]) * f; a1 = math.atan2(p[n + 1][0] - p[n][0], -(p[n + 1][1] - p[n][1])); l = half * (1 - u) ** .62 * min(1, .7 + 2.4 * u) * (R.uniform(.5, 1.05) if dead else R.uniform(.92, 1.05)); w = L / m * .5
                for e in (-1, 1): a = a1 + e * (1.12 + (R.normal(0, .25) if dead else 0)); c.line([(x, y), (x + math.sin(a) * l * .55, y - math.cos(a) * l * .55), (x + math.sin(a - e * .3) * l, y - math.cos(a - e * .3) * l)], w * (1 - .3 * u), w * .7 * (1 - .4 * u), col * b * R.uniform(.9, 1.08) * (.82 + .25 * u), .1, .6, .3)
            c.line(p, q * .0016, q * .0006, col * .8, 0)
    c.line(main, q * .0052, q * .0012, np.float32((.40, .33, .17)) if not dead else np.float32((.36, .25, .15)), .25)
def grass(cols, tall, n=120, lean=.5, seed=0., w=.0042):
    def paint(c, i):
        q = c.q; B = []
        for k in range(n): x = q * (.5 + np.clip(R.normal(0, .15), -.42, .42)); L = q * tall * R.uniform(.25, 1.); B.append((R.random(), x, L, R.normal(0, lean) + (x / q - .5) * 1.1, R.normal(0, 1.3)))
        B.sort()
        for z, x, L, a, bend in B: col = np.float32(cols[R.integers(len(cols))]) * R.uniform(.62, 1.1) * (.55 + .5 * z); p = twig(x, q * .998, a, L, bend * (.4 + abs(a)), 9, .01); c.line(p, q * w * R.uniform(.6, 1.1), q * .0008, col, .05, .6, .2); (R.random() < seed) and [c.line([p[-1], (p[-1][0] + R.normal(0, q * .012), p[-1][1] + R.uniform(-.004, .03) * q)], q * .003, q * .001, np.float32((.62, .52, .34)) * R.uniform(.7, 1.1)) for _ in range(7)]
    return paint
sheet('spray_fir', conifer((.165, .190, .10), (.27, .33, .15), .036, .0052, .0023, droop=.12), q=46)
sheet('spray_spruce', conifer((.150, .182, .112), (.22, .28, .155), .027, .0048, .0019, 1.2, .25, side=(.6, .95)), q=46)
sheet('spray_pine', pine, q=46)
sheet('twigs_bare', bare, q=46, sharp=14)
sheet('fern', fern)
sheet('grass_green', grass(((.33, .42, .17), (.42, .48, .2), (.28, .36, .15), (.55, .52, .3)), .92, seed=.06))
sheet('grass_dry', grass(((.62, .53, .34), (.55, .45, .27), (.7, .62, .42), (.42, .36, .2)), .95, 105, seed=.2))
if not want or 'leaf_atlas' in want:                              # 8 x 8 single leaves, stalk down, for litter and near twigs
    rows = [('oak', 8), ('maple', 4), ('beech', 12), ('oak_dry', 8), ('beech_dry', 8), ('maple_yellow', 8), ('maple_fall', 8), ('redoak', 8)]; s = 256; C = np.zeros((8 * s, 8 * s, 3), np.float32); A = np.zeros((8 * s, 8 * s), np.float32); N = np.zeros((8 * s, 8 * s, 3), np.float32); N[..., 2] = 1; i = 0; where = {}
    for k, n in rows:
        L = leaves(k, 248); where[k] = [i, n]
        for z in range(n): y, x = i // 8 * s + 4, i % 8 * s + 4; l = L[z % len(L)]; C[y:y + 248, x:x + 248] = l['c']; A[y:y + 248, x:x + 248] = l['a']; N[y:y + 248, x:x + 248] = l['n']; i += 1
    f = lambda x: cv2.resize(x, (1024, 1024), interpolation=cv2.INTER_AREA); save('leaf_atlas', f(bleed(C, A)), f(A), f(N), .6, 52, 42); print(json.dumps(where))
# ------------------------------------------------------------------------------------------------ bark and ground
def scan(d):
    p = f'{RAW}/{d}'
    if os.path.exists(p + '/color.jpg'): return rgb(p + '/color.jpg'), rgb(p + '/normalgl.jpg') * 2 - 1, grey(p + '/roughness.jpg'), grey(p + '/displacement.jpg')
    t = [f for f in os.listdir(p + '/textures')]; g = lambda *k: next((f'{p}/textures/{f}' for q in k for f in t if q in f), None); arm = g('_arm_'); r = rgb(arm)[..., 1] if arm else grey(g('_rough_')); dd = next((f'{p}/{f}' for f in ('disp.png', 'disp.jpg') if os.path.exists(f'{p}/{f}')), None); return rgb(g('_diff_', '_diffuse_', '_col_', 'coll1', '_col')), rgb(g('_nor_gl_')) * 2 - 1, r, grey(dd) if dd else None
def level(c, mean):
    """Brings a picture to the average reflectance (linear) such a surface really has."""
    l = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); l *= mean / (l @ np.float32([.2126, .7152, .0722])).mean(); l = np.where(l > .8, .8 + (l - .8) * .3, l); return np.where(l <= .0031308, l * 12.92, 1.055 * np.clip(l, 0, 1) ** (1 / 2.4) - .055).astype(np.float32)
MEAN = dict(bark_oak=.17, bark_pine=.13, bark_moss=.13, bark_beech=.24, bark_dark=.10, ground_leaves=.135, ground_litter=.115, ground_rot=.07, ground_moss=.085, ground_mud=.10, ground_grass=.085, ground_dry=.2, ground_rock=.2, ground_cliff=.16, ground_gravel=.24, ground_stones=.19, ground_sand=.34, ground_snow=.8, ground_furrows=.12, ground_alpine=.11)
def tile(name, d, px, crop=None, gain=1., sat=1., bump=1., q=46):
    if want and name not in want: return
    c, n, r, h = scan(d); h = cv2.resize(h, c.shape[1::-1], interpolation=cv2.INTER_CUBIC) if h is not None else cv2.GaussianBlur(c.mean(-1), (0, 0), 2); n = cv2.resize(n, c.shape[1::-1]); r = cv2.resize(r, c.shape[1::-1])
    if crop: S = np.s_[:int(c.shape[0] * crop[1]), :int(c.shape[1] * crop[0])]; c, n, r, h = c[S], n[S], r[S], h[S]
    f = lambda x: cv2.resize(x, (px, px), interpolation=cv2.INTER_AREA); c, n, r, h = f(c), f(n), f(r), f(h); g = c.mean(-1, keepdims=True); c = level(np.clip(g + (c - g) * sat, 0, 1), MEAN[name]); lo, hi = np.percentile(h, [1, 99]); h = np.clip((h - lo) / max(hi - lo, 1e-3), 0, 1); n[..., :2] *= bump; n /= np.linalg.norm(n, axis=-1, keepdims=True); save(name, c, h, n, r, q, 45)
tile('bark_oak', 'Bark001', 1024, gain=.72, sat=.9); tile('bark_pine', 'pine_bark', 1024, gain=.95); tile('bark_moss', 'bark_brown_02', 1024, gain=.85); tile('bark_beech', 'Bark007', 512, gain=.72, sat=.55); tile('bark_dark', 'Bark014', 512, gain=.8, sat=.55)
if not want or 'bark_birch' in want:                              # drawn: chalk white, dark dashes round the trunk, black scars
    q = 1024; y, x = np.mgrid[0:q, 0:q].astype(np.float32) / q; wrap = lambda sx, sy, s: (lambda z: z / z.std())(cv2.GaussianBlur(np.tile(R.normal(size=(q, q)).astype(np.float32), (3, 3)), (0, 0), sigmaX=sx, sigmaY=sy)[q:2 * q, q:2 * q]) * s; h = .55 + wrap(60, 4, .05) + wrap(9, 2, .035) + wrap(2, 1.2, .02); c = np.float32((.83, .80, .74)) * (1 + (wrap(90, 30, .05) + wrap(20, 3, .035))[..., None]); c += wrap(120, 60, .03)[..., None] * np.float32((1, .4, -.4)); dk = np.zeros((q, q), np.float32); big = np.zeros((q * 3, q * 3), np.float32)
    for _ in range(420): X, Y = R.integers(q, size=2); w, t = int(R.uniform(8, 60) * R.uniform(.4, 1.6)), R.uniform(1, 3.4); [cv2.ellipse(big, (int(X + a * q), int(Y + b * q)), (max(3, w), max(1, int(t))), R.normal(0, 2), 0, 360, float(R.uniform(.5, 1)), -1) for a in (0, 1, 2) for b in (0, 1, 2)]
    dk = cv2.GaussianBlur(big, (0, 0), 1.1)[q:2 * q, q:2 * q]; big[:] = 0
    for _ in range(7): X, Y = R.integers(q, size=2); w = R.uniform(40, 120); [cv2.fillPoly(big, [np.int32([(X + a * q + w * math.cos(z) * (1 + .3 * math.sin(3 * z + _)), Y + b * q + w * .45 * math.sin(z) * (1 + .5 * abs(math.cos(z)) ** 3)) for z in np.linspace(0, 6.28, 40)])], 1.) for a in (0, 1, 2) for b in (0, 1, 2)]
    scar = cv2.GaussianBlur(big, (0, 0), 3)[q:2 * q, q:2 * q]; scar = np.clip(scar * 1.3 + wrap(6, 3, .22) * (scar > .05), 0, 1); peel = np.clip(wrap(26, 1.6, 1.) - 1.9, 0, 1); m = np.clip(dk + scar, 0, 1)[..., None]; c = c * (1 - m * .86) + np.float32((.09, .075, .065)) * m * .86; c = c * (1 - peel[..., None] * .5) + np.float32((.62, .45, .32)) * peel[..., None] * .5; h = h - dk * .25 + scar * .25 * (1 + wrap(4, 3, .5)) - peel * .15; gy, gx = np.gradient(cv2.GaussianBlur(h, (0, 0), 1)); n = np.dstack([-gx * 22, gy * 22, np.ones_like(h)]); n /= np.linalg.norm(n, axis=-1, keepdims=True); save('bark_birch', c, np.clip(h, 0, 1), n, .55 + .3 * m[..., 0], 48, 45)
for n, d, px, k in (('ground_leaves', 'leaves_forest_ground', 1024, dict(gain=.72, sat=.8)), ('ground_litter', 'dry_decay_leaves', 1024, dict(gain=.85, sat=.75)), ('ground_rot', 'forest_leaves_03', 512, {}), ('ground_moss', 'forest_leaves_02', 512, dict(gain=.62, sat=.8)), ('ground_mud', 'brown_mud_leaves_01', 512, dict(gain=.75, sat=.75)), ('ground_grass', 'leafy_grass', 512, dict(gain=.72, sat=1.)), ('ground_dry', 'withered_grass', 512, dict(gain=.8)), ('ground_rock', 'rock_face_03', 512, dict(sat=.7)), ('ground_cliff', 'mossy_rock', 512, dict(gain=.9, sat=.7)), ('ground_gravel', 'gravel_floor_02', 512, dict(gain=.62)), ('ground_stones', 'rocky_trail', 512, dict(gain=.85, sat=.8)), ('ground_sand', 'dense_sand', 512, {}), ('ground_snow', 'snow_02', 512, dict(gain=1.25, sat=.4)), ('ground_furrows', 'farm_furrows', 512, {}), ('ground_alpine', 'aerial_grass_rock', 512, dict(gain=.8, sat=.75))): tile(n, d, px, **k)
print('total', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'kB')
