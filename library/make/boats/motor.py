# An outboard motor, any size: engine cover, leg, plates, gear case, propeller, the clamp on the transom, and a tiller for small ones. Drawn for 90 hp, everything else is scaled from it. No maker's shape and no maker's name.
from kit import *
def ring(w, zf, zr, y, n=20, e=3.2):
    """a rounded rectangle at height y, w wide, from zf to zr, beginning in front; e: how square"""
    a = np.linspace(-.5 * np.pi, 1.5 * np.pi, n + 1); c, s = np.cos(a), np.sin(a); f = lambda v: np.sign(v) * np.abs(v) ** (2 / e); return np.stack([f(c) * w / 2, np.full(n + 1, y), (zf + zr) / 2 + f(s) * (zr - zf) / 2], 1)
def outboard(m, T, k=1., drop=1.0, color='#2b2d2f', stripe='#b8b4a6', name='90', tiller=0., leg='greyleg', cover_dens=1.3):
    """T: the steering axis at the top of the transom, x starboard, y up, z aft. k: size (1 = 90 hp), drop: metres from there down to the plate that keeps the propeller from drawing air. Makes everything in m.node"""
    X = lambda P: T.p(np.asarray(P, float).reshape(-1, 3) * k).reshape(np.shape(P)); d = drop / k
    def loft(L, **kw): P = np.array([ring(w, a, b, y, n, e) for y, w, a, b, n, e in L]); m.grid(X(np.swapaxes(P, 0, 1)), wrap=(True, False), flip=True, **kw)
    N = 20; loft([(.05, .22, -.05, .36, N, 2.6), (.10, .33, -.12, .47, N, 3), (.15, .395, -.155, .515, N, 3.2), (.165, .395, -.155, .515, N, 3.2), (.1655, .34, -.12, .48, N, 3)], mat='pan', dens=cover_dens * .8)
    loft([(.165, .375, -.145, .505, N, 3.2), (.178, .375, -.145, .505, N, 3.2), (.18, .405, -.165, .525, N, 3.2), (.24, .412, -.17, .53, N, 3.2), (.36, .415, -.168, .535, N, 3.2), (.47, .40, -.145, .525, N, 3.1), (.55, .365, -.10, .49, N, 3), (.605, .30, -.04, .43, N, 2.8), (.635, .20, .03, .35, N, 2.5), (.642, .0002, .1899, .1901, N, 2)], mat='cowl', color=color, stripe=stripe, name=name, dens=cover_dens)
    m.box((.10 * k, .05 * k, .035 * k), T * At(np.array((0, .22, -.172)) * k), tile='black', r=.006) # the handle of the starter
    n = 12; loft([(-d + .0, .075, .05, .27, n, 2), (-d * .55, .095, .045, .25, n, 2), (-.22, .115, .03, .25, n, 2.2), (-.04, .16, .0, .28, n, 2.4), (.06, .20, -.03, .34, n, 2.6)], mat=leg)
    for y, a, b, w, t in ((-d, .0, .46, .125, .010), (-d + .16, .0, .36, .085, .008)): # plates
        q = [(-w * .25, a), (w * .25, a), (w * .8, a + .10), (w, a + .22), (w * .85, b), (-w * .85, b), (-w, a + .22), (-w * .8, a + .10)]; F = At(T.p(np.array((0, y, 0)) * k), T.R @ rot('x', 90)); m.poly([(x * k, z * k) for x, z in q], F * At((0, 0, t * k / 2)), mat=leg); m.poly([(x * k, z * k) for x, z in q], F * At((0, 0, -t * k / 2)), flip=True, mat=leg)
        P = np.array([[(x, y - s * t / 2, z) for s in (1, -1)] for x, z in q + q[:1]]); m.grid(X(P), flip=True, mat=leg, dens=.8)
    g = -d - .185; loft([(g - .03, .05, .02, .30, n, 2), (g + .06, .058, .03, .28, n, 2), (-d, .072, .04, .29, n, 2)], mat=leg)
    m.lathe([(0, -.16 * k), (.022 * k, -.145 * k), (.048 * k, -.09 * k), (.062 * k, .02 * k), (.060 * k, .15 * k), (.050 * k, .25 * k)], At(T.p(np.array((0, g, .13)) * k), T.R @ rot('x', 90)), n=12, mat=leg) # gear case
    q = [(.02, g - .03), (.30, g - .03), (.27, g - .12), (.22, g - .20), (.13, g - .20), (.06, g - .10)]
    for s in (1, -1): F = At(T.p((s * .006 * k, 0, 0)), T.R @ np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], float) if s > 0 else T.R @ np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0]], float)); m.poly([(-s * z * k, y * k) for z, y in q][::1 if s < 0 else -1], F, mat=leg)
    c = np.array((0, g, .43)); m.lathe([(.050 * k, -.06 * k), (.048 * k, .04 * k), (.030 * k, .075 * k), (0, .082 * k)], At(T.p(c * k), T.R @ rot('x', 90)), n=10, tile='black')
    for i in range(3): # blades
        w, L = np.linspace(-1, 1, 4), np.linspace(.04, .175, 5); q = np.stack([np.stack([w * .075 * np.sqrt(np.maximum(.03, 1 - ((l - .105) / .073) ** 2)), np.full(4, l), w * .075 * (.85 - 3.2 * l * .55) + .01 * w ** 2], 1) for l in L]); B = At(c * k, rot('z', i * 120 + 15))
        for f in (False, True): m.grid(T.p(B.p(q.reshape(-1, 3) * k)).reshape(q.shape), flip=f, tile='black')
    # clamp and swivel
    for x in (-.115, .115): m.sweep([T.p(np.array((x - .013, 0, 0)) * k), T.p(np.array((x + .013, 0, 0)) * k)], [(a * k, b * k) for a, b in ((-.16, .03), (-.17, -.02), (-.13, -.04), (-.12, -.16), (-.045, -.32), (-.015, -.30), (-.02, .02), (-.05, .05), (-.13, .05), (-.16, .03))], up=T.R[:, 1], mat=leg, sharp=35, ends=(True, True), key=f'clamp{k}')
    m.tube(X([(-.17, .015, -.055), (.17, .015, -.055)]), .017 * k, 8, tile='galv', cap=(True, True)); m.lathe([(0, -.33 * k), (.05 * k, -.33 * k), (.052 * k, .07 * k)], T, n=10, mat=leg)
    if tiller: # the arm he steers with; a twist grip at its end
        a, b, e = V(0, .115, -.10), V(0, .13, -tiller / k + .19), V(0, .135, -tiller / k - .06); m.box((.075 * k, .06 * k, .12 * k), T * At(np.array((0, .11, -.15)) * k), mat='pan', r=.008); m.tube(X([a, b]), [.024 * k, .019 * k], 8, mat='pan'); m.tube(X([b, b + (e - b) * .06, b + (e - b) * .97, e]), [.021 * k, .026 * k, .025 * k, .020 * k], 9, tile='rubber', cap=(True, True))
        for x in (-.075, .075): m.tube(X([(x, -.10, -.12), (x, -.10, -.21)]), .008 * k, 6, tile='galv'); m.tube(X([(x - .03, -.10, -.21), (x + .03, -.10, -.21)]), .007 * k, 5, tile='galv', cap=(True, True))
