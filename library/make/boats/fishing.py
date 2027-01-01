# boat_fishing: a wooden fishing boat of 12.6 m, built about 1968 and never spared since. Wheelhouse aft, working deck before it with hatch, winch, mast and derrick, bulwark all round.
#   python fishing.py <work folder>      writes raw.glb, bake.glb, layout.pkl there; build.py does the rest (shadows, pictures, packing, index)
# What stands where: +x starboard, -z bow, y = 0 the still water. The numbers in DATA are read from the same places, so they cannot disagree with the model.
import sys
from kit import *
from hull import Hull
from functools import partial
import parts
R = np.random.default_rng(68)
DECK, RAIL = (1.42, .52, .74), (2.32, 1.28, 1.48)
H = Hull(stem=[(-1.08, -3.6), (-.95, -4.3), (-.5, -5.05), (0, -5.5), (.5, -5.78), (1.2, -6.02), (2.1, -6.22), (2.6, -6.31)],
    stern=[(-1.08, 1.0), (-1.04, 2.2), (-.92, 3.2), (-.606, 4.45), (-.274, 5.3), (0, 5.86), (.7, 6.02), (1.5, 6.2)],
    main=[(-1.08, .075), (-.97, .55), (-.78, 1.08), (-.52, 1.50), (-.25, 1.76), (0, 1.91), (.3, 2.0), (.6, 2.05), (1.0, 2.08), (1.4, 2.09), (2.4, 2.1)],
    transom=[(0, .10), (.07, .52), (.2, .98), (.4, 1.36), (.7, 1.60), (1.0, 1.69), (1.5, 1.73)],
    entry=[(-1.08, 4.6), (0, 5.4), (1.0, 4.7), (2.4, 3.6)], fine=[(-1.08, 1.4), (0, 1.52), (1.0, 2.1), (2.4, 2.8)], run=[(-1.08, 3.), (0, 4.6), (.7, 4.8), (1.5, 5.)], runp=[(-1.08, 1.5), (0, 1.9), (.7, 2.0), (1.5, 2.0)],
    deck=DECK, rail=RAIL, keel=(-1.05, -1.08, 0.))
up = lambda h, d: tuple(x + d for x in h); lerp = lambda a, b, k: tuple(x + (y - x) * k for x, y in zip(a, b))
THICK = .045 # of the planks of the bulwark
def deck_y(z, x=0.):
    """height of the deck: it rises to the bow, and it is a hand's breadth higher in the middle, so that water runs off"""
    p = H.at(DECK, z); b = max(float(p[0]), .1); return float(p[1]) + .055 * (1 - min(1, abs(x) / b) ** 2)
inner = lambda z, h=RAIL: float(H.at(h, z)[0]) - THICK
PLANKS = H.heights(15); BUL = 4
def plank(P):
    """which plank a point lies on (counted from the keel, whole numbers are seams) and how far aft"""
    q = np.asarray(P, float).reshape(-1, 3); lines = [*PLANKS, *[lerp(DECK, RAIL, k / BUL) for k in range(1, BUL + 1)]]; out = np.zeros((len(q), 2)); out[:, 1] = q[:, 2]; Y = np.stack([H.at(h, q[:, 2])[:, 1] for h in lines], 1)
    for i in range(len(q)): out[i, 0] = np.interp(q[i, 1], Y[i], np.arange(len(lines)))
    return out.reshape(*np.shape(P)[:-1], 2)

m = Model(3, tiles=dict(
    rope=dict(u=.7, v=.075, dens=2.2, sheet='b', mat='rope', par=dict(color='#b9ae93')), ropeblue=dict(u=.7, v=.06, dens=2.2, sheet='b', mat='rope', par=dict(color='#3f6f8f')), ropetar=dict(u=.7, v=.075, dens=2.2, sheet='b', mat='rope', par=dict(color='#5a4a36')), ropeorange=dict(u=.7, v=.05, dens=2.2, sheet='b', mat='rope', par=dict(color='#b8602c')),
    wire=dict(u=.6, v=.045, dens=2.2, sheet='b', mat='wire'), galv=dict(u=.75, v=.5, dens=1, sheet='b', mat='galv'), iron=dict(u=.75, v=.5, dens=1, sheet='b', mat='rusty'), black=dict(u=.4, v=.25, dens=1, sheet='b', mat='enamel', par=dict(color='#1d1e1f', chips=.25)), brass=dict(u=.3, v=.2, dens=1, sheet='b', mat='brass'),
    rubber=dict(u=.3, v=.3, dens=1, sheet='b', mat='rubber'), buff=dict(u=.5, v=.4, dens=1, sheet='b', mat='enamel', par=dict(color='#b98a4a', chips=.4)), white=dict(u=.5, v=.4, dens=1, sheet='b', mat='enamel', par=dict(color='#c9c5b8', chips=.35)), greypaint=dict(u=.5, v=.4, dens=1, sheet='b', mat='enamel', par=dict(color='#6f7672', chips=.4)),
    orange=dict(u=.4, v=.4, dens=1, sheet='b', mat='plastic', par=dict(color='#c4511f')), red=dict(u=.3, v=.2, dens=1, sheet='b', mat='enamel', par=dict(color='#8e2a20', chips=.3)), oilskin=dict(u=.8, v=.7, dens=1, sheet='b', mat='oilskin', par=dict(color='#b98d1c')), varnish=dict(u=.8, v=.3, dens=1, sheet='b', mat='varnish')))
S, Y_ = m.since, V(0, 1, 0)
wire, block, shackle, lamp, flood, coil, anchor, chain, crate, vent, netheap, tyre, lifering, oilskin, dial = (partial(getattr(parts, n), m) for n in 'wire block shackle lamp flood coil anchor chain crate vent netheap tyre lifering oilskin dial'.split())

# ---------------------------------------------------------------- the hull
PORTS = [(-1.62, -1.14), (.34, .82), (2.2, 2.68), (4.3, 4.78)] # freeing ports: z from, to
def hull():
    m.node, m.sheet = 'hull', 'a'; z0, z1 = float(H.stem(RAIL[0])), float(H.stern(RAIL[2])); ts = lambda z: (z - z0) / (z1 - z0); e = [ts(z) for p in PORTS for z in p]
    t = np.unique(np.round(np.r_[0, .006, .016, .032, .055, .085, .12, .16, .20, .245, .29, .34, .42, .47, .53, .60, .64, .72, .77, .82, .90, .94, .975, 1, e], 5)); t = np.array([x for x in t if x in np.round(e, 5) or min(abs(x - y) for y in np.round(e, 5)) > .012 or x in (0, 1)]); low = (-.34, -.16, .03)
    # below the water: both sides from one picture, coarse, for nobody looks there for long
    g = H._girth(H.keel[0], low[0], lambda y: H.stem(y), 7), H._girth(H.keel[1], low[1], H.main, 7), H._girth(0., low[2], H.transom, 7); U = np.stack(g, 1); P = H.surface(U, t[::1]); k = len(m.charts); m.grid(P, flip=True, N=H.normals(P), mat='bottom', dens=.42, A=plank(P)); m.mirror(S(k))
    # from the water to the rail: each side its own picture, for each has its own scars and letters
    rows = [*[lerp(low, DECK, x) for x in (0, .16, .34, .52, .70, .86, 1)], up(DECK, .03), up(DECK, .145), *[lerp(DECK, RAIL, x) for x in (.5, .75, 1)]]; P = H.surface(rows, t); N = H.normals(P); A = plank(P); te = np.round(e, 5); hole = lambda i, j: j == 7 and any(abs(t[i] - a) < 1e-6 for a in te[::2]) # the row between 3 and 14.5 cm over the deck
    cut = int(np.argmin(abs(t - .5)))
    for side in (1, -1):
        for a, b in ((0, cut), (cut, len(t) - 1)): m.grid(P[a:b + 1] * [side, 1, 1], flip=side > 0, N=N[a:b + 1] * [side, 1, 1], A=A[a:b + 1], mat='topsides', side=side, skip=lambda i, j, a=a: hole(i + a, j))
    # the inside of the bulwark
    m.node = 'deck'; rows = rows[6:]; Pi = H.surface(rows, t, -THICK); Pi[..., 1] = P[:, 6:, 1]; Ni = -N[:, 6:]; hole2 = lambda i, j: hole(i, j + 6); f = int(np.argmax(Pi[:, 0, 0] > .07))
    for side in (1, -1):
        for a, b in ((f, cut), (cut, len(t) - 1)): m.grid(Pi[a:b + 1] * [side, 1, 1], flip=side < 0, N=Ni[a:b + 1] * [side, 1, 1], A=A[a:b + 1, 6:], mat='bulwark', skip=lambda i, j, a=a: hole2(i + a, j))
    for i, x in enumerate(t): # rims of the ports
        if not any(abs(x - a) < 1e-6 for a in te[::2]): continue
        o, n = P[[i, i + 1]][:, 7:9], Pi[[i, i + 1]][:, 1:3]; q = lambda *c: np.array(c).reshape(2, 2, 3)
        for side in (1, -1):
            for a, b, c, d in ((o[0, 0], n[0, 0], o[1, 0], n[1, 0]), (n[0, 1], o[0, 1], n[1, 1], o[1, 1]), (n[0, 0], o[0, 0], n[0, 1], o[0, 1]), (o[1, 0], n[1, 0], o[1, 1], n[1, 1])): m.grid(q(a, b, c, d) * [side, 1, 1], flip=side > 0, tile='iron')
    # transom, outside and in
    m.node = 'hull'; ys = np.array([0, .04, .1, .2, .32, .48, .66, .84, 1.0, 1.22, RAIL[2]]); u = np.linspace(-1, 1, 9); crown = .09
    face = lambda ys, off, w: np.stack([np.stack([k * (H.transom(ys) - w), ys, H.stern(ys) + crown * (1 - k * k) + off], 1) for k in u]); P = face(ys, 0, 0); m.grid(P, mat='transom', A=np.stack([P[..., 1] / .19, P[..., 0]], 2)); m.node = 'deck'; yi = np.array([DECK[2] - .02, 1.0, 1.25, RAIL[2]]); P = face(yi, -THICK, .02); m.grid(P, flip=True, mat='bulwark', A=np.stack([P[..., 1] / .19, P[..., 0]], 2))
    # stem, keel and sternpost: one timber round the edge of it all
    m.node = 'hull'; ys = np.array([2.44, 2.1, 1.7, 1.3, .9, .5, .15, -.2, -.5, -.75, -.93, -1.05]); st = np.stack([H.stem(ys), ys], 1); st[0, 0] = H.stem(2.44) + .02; out = st + np.array([[-.13, .02]] * 7 + [[-.15, -.03], [-.16, -.08], [-.14, -.16], [-.10, -.22], [-.02, -.24]]); inn = st + [.05, 0]; inn = np.r_[inn, [[-1.6, -1.0], [1.0, -1.02], [2.2, -.98], [3.2, -.86], [4.2, -.62], [4.75, -.44]]]; out = np.r_[out, [[-1.6, -1.34], [1.0, -1.44], [2.2, -1.49], [3.2, -1.53], [4.2, -1.57], [4.75, -1.59]]]
    b = .078; g = lambda x: np.stack([np.stack([np.full(len(inn), x), inn[:, 1], inn[:, 0]], 1), np.stack([np.full(len(inn), x * .8), out[:, 1], out[:, 0]], 1)], 1); k = 7
    for a, c, mat, d in ((0, k + 1, 'stem', 1), (k, len(inn), 'bottom', .42)):
        for side in (1, -1): m.grid(g(side * b)[a:c], flip=side < 0, mat=mat, dens=d, key=f'stem{a}', A=np.zeros((c - a, 2, 2)))
    e = np.stack([np.stack([np.full(len(out), s * b * .8), out[:, 1], out[:, 0]], 1) for s in (-1, 1)], 1); m.grid(e[:k + 1], flip=False, mat='stem', iron=1); m.grid(e[k:], flip=False, mat='bottom', dens=.42, A=np.zeros((len(out) - k, 2, 2)))
    top = V(0, 2.44 + .02, float(H.stem(2.44)) - .03); m.box((.15, .05, .2), At(top), mat='stem', faces='+x-x+y+z-z', r=.015); m.box((.154, .40, .05), At((0, 2.27, float(H.stem(2.27)) + .03)), mat='stem', faces='+x-x+z', r=.008)
    # sternpost, rudder on its two irons, propeller
    m.box((.13, 1.0, .12), At((0, -.92, 4.75 - .02)), mat='bottom', dens=.42); m.beam((0, -.02, 5.72), (0, -1.55, 5.42), .06, .10, mat='bottom', dens=.42, up=(0, 0, 1)); m.box((.055, 1.12, .56), At((0, -.92, 5.80), rot('x', 11)), mat='bottom', dens=.42, r=.02); m.beam((0, -1.56, 4.7), (0, -1.60, 5.62), .10, .07, mat='bottom', dens=.42)
    m.lathe([(.0, -.16), (.05, -.13), (.075, -.02), (.075, .08), (.0, .10)], At((0, -1.02, 5.0), rot('x', 90)), n=10, tile='brass')
    for i in range(4):
        w, L = np.linspace(-1, 1, 3), np.linspace(.06, .36, 5); q = np.stack([np.stack([w * .085 * np.sqrt(np.maximum(.02, 1 - ((l - .20) / .19) ** 2)), np.full(3, l), w * .085 * (.75 - .9 * l)], 1) for l in L])
        for f in (False, True): m.grid(At((0, -1.02, 5.0), rot('z', i * 90 + 20)).p(q.reshape(-1, 3)).reshape(q.shape), flip=f, tile='brass')

def rails():
    """rubbing strakes, cap rail, stanchions, all that frames the bulwark"""
    m.sheet = 'a'; m.node = 'hull'; z = np.r_[np.linspace(-6.0, -4.2, 9), np.linspace(-3.8, 5.9, 20)]
    D = lambda w, h: [(0, h / 2), (-w * .62, h * .46), (-w, h * .14), (-w, -h * .14), (-w * .62, -h * .46), (0, -h / 2)]
    for h, w, t, za, zb, mat in ((up(DECK, -.05), .075, .13, -6.02, 6.0, 'strake'), (lerp(DECK, RAIL, .93), .035, .06, -6.12, 6.1, 'strake'), ((.62, .16, .36), .06, .11, -4.4, 5.4, 'strake')):
        zz = np.unique(np.r_[za, z[(z > za + .1) & (z < zb - .1)], zb]); p = H.at(h, zz); n = H.normals(p); q = p + n * -.004; k = len(m.charts); c = len(zz) // 2
        for a, b in ((0, c), (c, len(zz) - 1)): m.sweep(q[a:b + 1], D(w, t), ups=unit(np.cross(np.gradient(q, axis=0), n))[a:b + 1], mat=mat, sharp=70, ends=(a == 0, b == len(zz) - 1))
        m.mirror(S(k))
    # across the transom
    x = np.linspace(-1, 1, 7)
    for y, w, t in ((DECK[2] - .05, .07, .13), (RAIL[2] - .06, .03, .06)): m.sweep([(k * float(H.transom(y)) * .99, y, float(H.stern(y)) + .09 * (1 - k * k)) for k in x], D(w, t), mat='strake', sharp=70)
    # cap rail
    m.node = 'deck'; zz = np.unique(np.r_[-6.16, z[z > -5.99], 6.12]); p = H.at(RAIL, zz); p[:, 1] += .002; prof = [(.135, 0), (.135, .045), (.12, .058), (-.05, .058), (-.062, .045), (-.062, 0), (.135, 0)]; k = len(m.charts); c = len(zz) // 2 + 2
    p[:, 1] += .004 * np.sin(np.arange(len(zz)) * 2.1) # nobody ever planed it straight
    for a, b in ((0, c), (c, len(zz) - 1)): m.sweep(p[a:b + 1], prof, mat='caprail', sharp=50, ends=(False, b == len(zz) - 1))
    m.mirror(S(k)); y = RAIL[2]; m.sweep([(k * (float(H.transom(y)) + .06), y + .004, float(H.stern(y)) + .09 * (1 - k * k)) for k in x], [(-.14, 0), (-.14, .046), (-.125, .06), (.05, .06), (.062, .046), (.062, 0), (-.14, 0)][::-1], mat='caprail', sharp=50, ends=(True, True))
    b = float(H.at(RAIL, -5.72)[0]); m.poly([(-b, -5.72), (b, -5.72), (.05, -6.2), (-.05, -6.2)][::-1], At((0, H.at(RAIL, -5.9)[1] + .055, 0), rot('x', 90)), flip=True, mat='caprail') # breasthook
    q = [H.at(h, z) for h, z in ((DECK, -5.95), (RAIL, -6.10))]; m.beam((0, q[0][1] - .08, -5.955), (0, q[1][1], -6.165), .44, .12, up=(0, 0, 1), mat='stanchion', ends=False) # the apron behind the stem
    # stanchions
    m.node = 'fittings'; zs = [q + R.uniform(-.03, .03) for q in np.arange(-5.45, 6.0, .56)]
    for side in (1, -1):
        for i, q in enumerate(zs):
            a, b = H.at(DECK, q), H.at(RAIL, q); na, nb = H.normals(a), H.normals(b); a, b = a - na * (THICK + .045), b - nb * (THICK + .042); n = na * [side, 0, 1]; m.beam(a * [side, 1, 1] - Y_ * .03, b * [side, 1, 1], .072 + R.uniform(-.006, .006), .095, up=n, r=.012, ends=False, mat='stanchion', key=f'stan{(i * 3 + (side > 0)) % 5}')
    for i, x in enumerate((-1.35, -.8, -.25, .3, .85, 1.38)): m.beam((x, DECK[2] - .02, float(H.stern(DECK[2])) + .09 * (1 - (x / 1.7) ** 2) - THICK - .045), (x, RAIL[2], float(H.stern(RAIL[2])) + .09 * (1 - (x / 1.7) ** 2) - THICK - .045), .075, .09, up=(0, 0, -1), r=.012, ends=False, mat='stanchion', key=f'stan{i % 5}')

def deck():
    m.node, m.sheet = 'deck', 'b'; z = np.r_[-5.93, np.linspace(-5.75, -4.6, 5), np.linspace(-4.1, 5.9, 15), 5.99]; k = np.array([-1, -.72, -.4, 0, .4, .72, 1.])
    P = np.stack([np.stack([k * (max(float(H.at(DECK, q)[0]) - .03, .02)), [deck_y(q, a * float(H.at(DECK, q)[0])) for a in k], np.full(len(k), q)], 1) for q in z]); uv = np.stack([P[..., 2] + 6, 2.1 - P[..., 0]], 2); c = int(np.argmin(abs(z + .2)))
    for a, b in ((0, c), (c, len(z) - 1)): m.grid(P[a:b + 1], uv[a:b + 1], flip=False, mat='deckplanks')
    m.grid(np.stack([P[-1], P[-1] + [0, 0, .08]]), mat='deckplanks', flip=False) # under the transom

# ---------------------------------------------------------------- the wheelhouse
FL, SOFF, WT = .98, 3.02, .05 # floor, underside of the roof, thickness of the walls
PLAN = [(1.08, 3.75), (1.08, 1.42), (.50, 1.05), (-.50, 1.05), (-1.08, 1.42), (-1.08, 3.75)] # as one walks round it outside, to the right
WIN = dict(lo=2.06, hi=2.80)
def offset(poly, d):
    """a polygon with all its sides moved outwards by d"""
    n = len(poly); L = []
    for i in range(n): p, q = np.array(poly[i]), np.array(poly[(i + 1) % n]); r = unit(q - p); L.append((p + np.array([-r[1], r[0]]) * d, r))
    out = []
    for i in range(n): (p, r), (q, s) = L[i - 1], L[i]; k = np.linalg.solve(np.array([r, -s]).T, q - p); out.append(tuple(p + r * k[0]))
    return out
def wall_at(i, d=0.):
    """the place of a wall: origin at its left lower corner seen from outside (y = 0), x to the right, y up, z outwards"""
    P = offset(PLAN, d); p, q = np.array(P[i]), np.array(P[(i + 1) % 6]); r = unit(np.array([q[0] - p[0], 0, q[1] - p[1]])); return At((p[0], 0, p[1]), np.stack([r, Y_, np.cross(r, Y_)], 1)), float(np.hypot(*(q - p)))
def inside_at(i):
    W, L = wall_at(i, -WT); return At(W.p((L, 0, 0)), np.stack([-W.R[:, 0], Y_, -W.R[:, 2]], 1)), L
# windows and door: wall -> [(from, to, low, high, kind)] in metres from the left corner seen from outside
HOLES = {0: [(.52, 1.14, WIN['lo'], WIN['hi'], 'w'), (1.36, 2.14, WIN['lo'], WIN['hi'], 'w')], 1: [(.09, .60, WIN['lo'], WIN['hi'], 'w')], 2: [(.09, .91, WIN['lo'], WIN['hi'], 'w')], 3: [(.09, .60, WIN['lo'], WIN['hi'], 'w')], 4: [(.19, .97, WIN['lo'], WIN['hi'], 'w'), (1.19, 1.81, WIN['lo'], WIN['hi'], 'w')], 5: [(.20, .88, 2.12, WIN['hi'], 'w'), (1.24, 1.98, 1.02, 2.92, 'd')]}
def walls():
    base = .42
    for i in range(6):
        W, L = wall_at(i); I, Li = inside_at(i); hs = HOLES[i]; m.node, m.sheet = 'deck', 'a'; m.face(((0, base, 0), (L, 0, 0), (0, SOFF - base, 0)), W, [(a, lo - base, b, hi - base) for a, b, lo, hi, _ in hs], mat='boards', wall=i)
        m.sheet = 'b'; d = (W.p((L, 0, 0)) - I.t) @ W.R[:, 0]; m.face(((0, FL - .01, 0), (Li, 0, 0), (0, SOFF - FL + .01, 0)), I, [(L - b - d, lo - FL + .01, L - a - d, hi - FL + .01) for a, b, lo, hi, _ in hs], mat='inboards', wall=i, dens=1.05)
        for a, b, lo, hi, kind in hs:
            m.sheet = 'a'; m.node = 'deck'; q = lambda pts: np.array([W.p(x) for x in pts]).reshape(2, 2, 3); t = -WT
            for pts in (((a, lo, 0), (a, hi, 0), (a, lo, t), (a, hi, t)), ((b, hi, 0), (b, lo, 0), (b, hi, t), (b, lo, t)), ((a, hi, 0), (b, hi, 0), (a, hi, t), (b, hi, t)), ((b, lo, 0), (a, lo, 0), (b, lo, t), (a, lo, t))): m.grid(q(pts), mat='trim', flip=False, flat=True)
            m.node = 'fittings'; f, p = .052, .024; E = dict(mat='trim', r=0); fr = '+x-x+y-y+z'; same = lambda k, w, h: f'{k}{w:.2f}x{h:.2f}/{int(R.integers(2))}'
            for (x, y), (w, h) in (((a - f / 2, (lo + hi) / 2), (f, hi - lo + (2 * f if kind == 'w' else f))), ((b + f / 2, (lo + hi) / 2), (f, hi - lo + (2 * f if kind == 'w' else f))), (((a + b) / 2, hi + f / 2), (b - a, f)), *([(((a + b) / 2, lo - f / 2), (b - a + 2 * f + .03, f))] if kind == 'w' else [])): m.box((w, h, p + (.012 if y < lo else 0)), W * At((x, y, p / 2)), faces=fr, key=same('out', w, h), **E)
            if kind == 'w':
                m.sheet = 'b'
                for (x, y), (w, h) in (((a - .02, (lo + hi) / 2), (.04, hi - lo + .08)), ((b + .02, (lo + hi) / 2), (.04, hi - lo + .08)), (((a + b) / 2, hi + .02), (b - a, .04)), (((a + b) / 2, lo - .02), (b - a, .04))): m.box((w, h, .014), W * At((x, y, -WT - .007), rot('y', 180)), faces=fr, mat='trimin', r=0, key=same('in', w, h))
                m.node, m.sheet = 'glass', 'glass'; m.face(((a, lo, 0), (b - a, 0, 0), (0, hi - lo, 0)), W * At((0, 0, -.028)), mat='glass'); m.sheet = 'b'; m.node = 'fittings'
                for (x, y), (w, h) in (((a + .007, (lo + hi) / 2), (.014, hi - lo)), ((b - .007, (lo + hi) / 2), (.014, hi - lo)), (((a + b) / 2, hi - .007), (b - a, .014)), (((a + b) / 2, lo + .007), (b - a, .014))): m.box((w, h, .016), W * At((x, y, -.028)), r=0, tile='black') # putty and bead
        m.node, m.sheet = 'fittings', 'a'
        # skirting on the deck, rail under the windows, a board under the roof
        gaps = [(0, L)] if i != 5 else [(0, 1.24 - .06), (1.98 + .06, L)]
        for a, b in gaps: m.box((b - a, .05, .022), W * At(((a + b) / 2, 1.97, .011)), mat='trim', r=.008, faces='+y-y+z' + ('+x-x' if i == 5 else ''))
        y = [deck_y(W.p((x, 0, 0))[2], W.p((x, 0, 0))[0]) for x in (0, L)]; m.grid(np.array([[W.p((0, y[0] - .02, .028)), W.p((0, y[0] + .10, .028)), W.p((0, y[0] + .115, 0))], [W.p((L, y[1] - .02, .028)), W.p((L, y[1] + .10, .028)), W.p((L, y[1] + .115, 0))]]), mat='trim', flip=False)
        a = -np.degrees(np.arctan2(*(lambda d: (d[2], d[0]))(W.R[:, 0]))) # a post at each corner
        W0, _ = wall_at(i - 1); n = unit(W.R[:, 2] + W0.R[:, 2]); y0 = deck_y(W.t[2], W.t[0]) - .02; m.box((.085, SOFF - y0, .05), At((W.t[0] + n[0] * .002, (SOFF + y0) / 2, W.t[2] + n[2] * .002), frame(n)), mat='trim', r=.012, faces='+x-x+z', key=f'post{i % 2}')
    # floor, a hatch to the engine in it, ceiling with three beams
    m.node, m.sheet = 'deck', 'b'; Q = offset(PLAN, -WT); m.poly([(x, z) for x, z in Q][::-1], At((0, FL, 0), rot('x', 90)), flip=True, mat='floor'); m.poly([(x, z) for x, z in Q], At((0, SOFF - .012, 0), rot('x', 90)), mat='ceiling', dens=.8)
    m.node = 'fittings'
    for z in (1.75, 2.5, 3.2): m.box((1.96, .045, .06), At((0, SOFF - .034, z)), faces='-y+z-z', mat='trimin', key='beam')
    # the sill of the door, and a step before it
    W, L = wall_at(5); m.node = 'deck'; m.sheet = 'b'; m.box((.80, .05, .13), W * At((1.61, 1.015, -.012)), mat='sill', r=.012); y = deck_y(4.0, .53); m.box((.72, .84 - y + .03, .37), At((.53, (.84 + y - .03) / 2, 3.935)), mat='crateboards', r=.01, faces='+x-x+y+z')

def roof():
    m.node, m.sheet = 'deck', 'a'; zz = np.array([.80, .95, 1.12, 1.30, 1.9, 2.7, 3.5, 4.12]); w = np.interp(zz, [.80, 1.30], [.60, 1.19]); k = np.array([-1, -.75, -.4, 0, .4, .75, 1.]); top = lambda x, z: 3.085 + .075 * (1 - (x / 1.19) ** 2) - .03 * max(0, 1.3 - z)
    P = np.stack([np.stack([k * b, [top(x * b, z) for x in k], np.full(7, z)], 1) for z, b in zip(zz, w)]); m.grid(P, np.stack([P[..., 2], 1.2 - P[..., 0]], 2), mat='roofcanvas')
    edge = [(-w[0], zz[0]), (w[0], zz[0]), (w[3], zz[3]), (w[-1], zz[-1]), (-w[-1], zz[-1]), (-w[3], zz[3])]; m.poly([(x, z) for x, z in edge], At((0, SOFF, 0), rot('x', 90)), mat='soffit', dens=.7)
    m.node = 'fittings'; rims = [offset(edge[::-1], d)[::-1] for d in (.02, .02, .008, -.03, -.03)] # the board round its edge, with a bead on top
    for i in range(6):
        j = (i + 1) % 6; xs = np.linspace(0, 1, 5 if i in (0, 3) else 2); q = np.empty((len(xs), 5, 3))
        for r, (rim, up_) in enumerate(zip(rims, (SOFF - .02, -.012, .012, .008, SOFF - .02))):
            for k, x in enumerate(xs): a, b = np.array(rim[i]), np.array(rim[j]); c = a + (b - a) * x; q[k, r] = (c[0], up_ if up_ > 1 else top(c[0], c[1]) + up_, c[1])
        m.grid(q[:, :4], flip=True, mat='trim'); m.grid(q[:, [4, 0]], flip=True, mat='trim')

# ---------------------------------------------------------------- mast, derrick, wires
MAST = lambda y: V(0, y, -2.95 + (y - .8) * .018)
def mast():
    m.node, m.sheet = 'deck', 'b'; y0 = deck_y(-2.95)
    for a, b, mat in ((y0 - .02, 5.5, 'mastbuff'), (5.5, 7.45, 'mastwhite')): ys = np.linspace(a, b, 6); m.tube([MAST(y) for y in ys], np.interp(ys, [.8, 7.45], [.098, .058]), 12, mat=mat, cap=(False, b > 7))
    m.node = 'deck'; m.box((.36, .03, .40), At((0, y0 + .02, -2.95)), mat='steel', r=.006)
    for x in (-.115, .115): m.box((.018, .78, .26), At((x, y0 + .41, -2.95)), mat='steel', r=.006, key='taber')
    m.node = 'fittings'
    for y in (y0 + .18, y0 + .62): m.tube([(-.15, y, -2.95), (.15, y, -2.95)], .016, 6, tile='iron', cap=(True, True))
    for y in (2.05, 5.46, 6.05, 6.98): r = float(np.interp(y, [.8, 7.45], [.098, .058])); m.lathe([(r + .001, -.03), (r + .010, -.03), (r + .010, .03), (r + .001, .03)], At(MAST(y)), n=12, tile='iron')
    m.lathe([(.05, 0), (.075, .012), (.078, .03), (.05, .045), (0, .05)], At(MAST(7.45)), n=12, tile='white', sharp=50)
    # pin rail round the foot with ropes made fast
    y = y0 + 1.0
    for x, z, w, d in ((0, .22, .56, .07), (-.25, 0, .06, .40), (.25, 0, .06, .40)): m.box((w, .045, d), At(MAST(y) + [x, 0, z]), mat='varnish', r=.01)
    for x in (-.2, -.07, .07, .2):
        q = MAST(y) + V(x, 0, .22); m.lathe([(.0, -.16), (.011, -.15), (.012, .0), (.018, .02), (.014, .12), (0, .135)], At(q), n=6, tile='varnish', sharp=60); t = ['rope', 'ropeblue', 'rope', 'ropetar'][int(R.integers(4))]
        for k in range(2): c = q + V(R.uniform(-.015, .015), -.02, .038 + k * .020); a = R.uniform(.20, .34); th = np.linspace(0, 2 * np.pi, 10); m.tube(np.stack([c[0] + np.sin(th) * .055 + R.uniform(-.01, .01), c[1] - (1 - np.cos(th)) * a / 2, np.full(10, c[2])], 1), .0085, 4, tile=t, closed=True)
        wire(q + [0, .02, 0], MAST(5.4 + R.uniform(0, 1.4)) + V(np.sign(x) * .07, 0, .07), .0075, tile=t)
    # the tree with two floodlights, lamps, a radar reflector
    c = MAST(5.46); m.box((1.36, .06, .055), At(c + [0, .02, .09]), mat='mastwhite', r=.01)
    for x in (-.58, .58): flood(At(c + [x, -.13, .12], rot('x', 38) @ rot('y', 0)))
    q = MAST(6.62) + V(0, 0, -.16); m.box((.05, .03, .16), At(q + [0, -.075, .08]), tile='galv', r=0); lamp('lamp_mast', q)
    for y, x in ((7.05, .16), (6.68, .16)): m.box((.16, .02, .04), At(MAST(y) + [x / 2, -.075, 0]), tile='galv', r=0); lamp('fittings', MAST(y) + V(x, 0, 0), small=True, tile='red' if y > 7 else 'white')
    q = V(-.40, 6.0, -2.86)
    for R3 in (rot('x', 90), rot('y', 90), np.eye(3)):
        T = At(q, rot((1, 0, 1), 54.7) @ R3)
        for f in (1, -1): m.face(((-.12, -.12, f * .0008), (.24, 0, 0), (0, .24, 0)) if f > 0 else ((.12, -.12, -.0008), (-.24, 0, 0), (0, .24, 0)), T, tile='galv')
    wire(q + [0, .15, 0], MAST(7.0), .004, tile='rope')
    # derrick
    g, e = MAST(1.92) + V(0, 0, .13), V(.92, 5.25, .05); ts = np.linspace(0, 1, 7); P = g + (e - g) * ts[:, None]; m.tube(P, [.042, .056, .062, .062, .058, .052, .044], 10, mat='mastbuff', cap=(True, True)); d = unit(e - g); m.box((.05, .12, .14), At(MAST(1.92) + V(0, 0, .10)), tile='iron')
    for k in (.03, .97): m.lathe([(.056, -.03), (.056, .03)], At(g + (e - g) * k, frame(d) @ rot('x', 90)), n=10, tile='iron')
    top = MAST(6.98) + V(.05, 0, .08); block(At(top + [.02, -.1, .02])); block(At(e + [0, .13, -.02])); wire(top + [.02, -.12, .04], e + [-.02, .15, -.03], .0065); wire(top + [.05, -.12, .03], e + [.02, .15, 0], .0065); wire(top + [0, -.12, 0], MAST(2.2) + V(.09, 0, .06), .0065)
    hook = e + V(.02, -1.45, .02); block(At(e + [.02, -.16, 0]), 1.1); wire(e + [.01, -.2, 0], hook + [.01, .15, 0], .0075, tile='rope'); wire(e + [.05, -.2, 0], hook + [.03, .15, 0], .0075, tile='rope'); block(At(hook + [.02, .05, 0]), 1.1); wire(e + [-.01, -.12, 0], g + (e - g) * .12 + V(0, -.08, 0), .0075, .05, tile='rope'); th = np.linspace(-.5, 4.0, 9); m.tube(np.stack([hook[0] + .02 + np.sin(th) * .05, hook[1] - .13 - np.cos(th) * .05 + .02, np.full(9, hook[2])], 1), .011, 6, tile='iron', cap=(True, True)); wire(hook + [.02, -.06, 0], hook + [.02, -.13, 0], .012, tile='iron')
    # shrouds with bottle screws, footropes to starboard, stays, the wireless aerial from masthead to wheelhouse
    for side in (1, -1):
        low = []
        for z in (-2.62, -2.02):
            f = H.at(RAIL, z) * [side, 1, 1] + V(side * .03, .02, 0); a = MAST(6.05) + V(side * .06, 0, .02); d = unit(a - f); shackle(f + d * .05, f + d * .42); wire(f + d * .4, a, .0075); low.append((f, d)); n = H.normals(H.at(RAIL, z)) * [side, 1, 1]; q = np.array([H.at(lerp(DECK, RAIL, x), z) for x in (.02, .35, .68, 1.)]) * [side, 1, 1] + n * .004; m.sweep(np.r_[q, [f + [0, .03, 0]]], [(-.026, 0), (.026, 0), (.026, .012), (-.026, .012), (-.026, 0)][::-1], up=n, flip=True, tile='iron', sharp=30, ends=(True, True))
        if side > 0:
            for y in np.arange(1.95, 5.2, .37): a, b = [f + d * ((y + R.uniform(-.012, .012) - f[1]) / d[1]) for f, d in low]; m.tube(sag(a - [0, 0, .02], b + [0, 0, .02], .012, 4), .0095, 5, tile='ropetar')
    st = V(0, 2.50, -6.16); d = unit(MAST(6.98) - st); shackle(st + d * .04, st + d * .4); wire(st + d * .4, MAST(6.98) + V(0, 0, -.06), .008)
    a, b = MAST(7.36) + V(0, 0, .04), V(-.35, 5.0, 3.62)
    for x in (0, .3): wire(a + V(x * .1, 0, 0), b + V(x, 0, 0), .0035, .22, 9)
    for k in (.04, .96): c = sag(a, b, .22, 26)[int(k * 25)]; m.lathe([(0, -.05), (.014, -.04), (.014, .04), (0, .05)], At(c, frame(b - a) @ rot('x', 90)), n=6, tile='white')
# ---------------------------------------------------------------- winch, hatch, bow, stern
def winch():
    m.node, m.sheet = 'deck', 'b'; y = deck_y(.2); W = At((0, y - .005, .20))
    for z in (-.27, .27): m.box((1.42, .09, .075), W * At((0, .045, z)), mat='winch', r=.008, faces='+x-x+y+z-z', key='wbase')
    side = [(-.31, .05), (.31, .05), (.29, .22), (.13, .60), (.08, .67), (-.08, .67), (-.13, .60), (-.29, .22)]
    for x in (-.47, .0, .47): m.sweep([W.p((x - .014, 0, 0)), W.p((x + .014, 0, 0))], side + side[:1], mat='winch', ends=(True, True), sharp=40, key='wside')
    ax = W * At((0, .50, 0), rot('z', -90))
    for x0 in (-.235, .235): # drums: a flange, the wound wire, a flange
        T = ax * At((0, x0, 0)); m.lathe([(.10, -.205), (.275, -.205), (.28, -.198), (.28, -.182), (.275, -.176), (.20, -.176)], T, n=20, mat='winch', sharp=60, key='flange'); m.lathe([(.20, .176), (.275, .176), (.28, .182), (.28, .198), (.275, .205), (.10, .205)], T, n=20, mat='winch', sharp=60, key='flange2'); k = .215 if x0 < 0 else .175; m.lathe([(k, -.176), (k + .006, -.06), (k - .004, .06), (k, .176)], T, n=20, mat='wound', key=f'wound{k}')
    m.lathe([(.032, -.93), (.032, .93)], ax, n=8, tile='iron'); [m.disc(ax * At((0, .93 * s, 0), rot('x', -90 * s)), .032, 8, tile='iron') for s in (1, -1)]
    for s in (1, -1): # warping heads, worn bright by ropes
        T = W * At((0, .50, 0), rot('z', -90 * s)); m.lathe([(.05, .50), (.15, .50), (.16, .515), (.155, .54), (.115, .575), (.092, .65), (.092, .74), (.112, .81), (.145, .835), (.150, .85), (.135, .865), (.05, .868), (0, .868)], T, n=16, mat='head', sharp=70, key='head'); m.lathe([(.055, .478), (.07, .478), (.07, .505), (.055, .505)], T, n=10, tile='iron')
    m.box((.24, .40, .30), W * At((0, .28, -.36)), mat='winch', r=.03, faces='+x-x+y+z-z'); m.box((.16, .16, .10), W * At((0, .34, -.56)), mat='winch', r=.02); m.node = 'fittings'
    for s in (-1, 1): # brakes with little wheels, clutch levers
        c = W.p((s * .30, .73, -.17)); m.tube([W.p((s * .30, .12, -.27)), c], .013, 6, tile='galv'); m.torus(.085, .011, At(c), 12, 6, tile='red')
        for a in (0, 60, 120): v = rot('y', a) @ V(.08, 0, 0); m.tube([c - v, c + v], .006, 4, tile='red')
        a, b = W.p((s * .06, .55, .16)), W.p((s * .13, 1.02, .36)); m.tube([a, b], [.012, .010], 6, tile='iron'); m.lathe([(0, -.03), (.022, -.018), (.022, .018), (0, .03)], At(b), n=8, tile='black')
    m.box((.96, .03, .10), W * At((0, .69, .0)), tile='greypaint'); m.node = 'deck'; m.box((.20, .17, .50), W * At((-.18, .085, .56)), mat='steel', r=.012, faces='+x-x+y')
def hatch():
    m.node, m.sheet = 'deck', 'b'; x, z0, z1, h = .67, -2.34, -1.0, .40; y = deck_y(-1.67) - .09
    for a, b in (((-x, z0), (x, z0)), ((x, z0), (x, z1)), ((x, z1), (-x, z1)), ((-x, z1), (-x, z0))): a, b = V(a[0], y, a[1]), V(b[0], y, b[1]); r = unit(b - a); n = np.cross(r, Y_); m.box((np.linalg.norm(b - a), h + .09, .055), At((a + b) / 2 + Y_ * (h + .09) / 2 - n * .0275, np.stack([-r, Y_, -n], 1)), mat='coaming', r=.012, faces='+x-x+y+z-z', per={'-z': dict(dens=.4)})
    Y = y + h + .09
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)): m.box((.085, h + .075, .085), At((a * (x + .025), y + .035 + h / 2, (z0 + z1) / 2 + b * ((z1 - z0) / 2 + .025))), tile='iron', faces='+x-x+y+z-z', r=.006) # iron at the corners
    for i in range(4): m.box((1.27, .05, .325), At((R.uniform(-.006, .006), Y + .012 + R.uniform(-.004, .004), z0 + .06 + .165 + i * .331)), mat='hatchboard', r=.01, faces='+x-x+y+z-z')
    m.node = 'fittings'
    for i in range(4):
        for s in (-1, 1): m.torus(.035, .006, At((s * .42, Y + .042, z0 + .06 + .165 + i * .331), rot('y', R.uniform(0, 90)) @ rot('x', 8)), 8, 3, tile='iron')
    for s in (-1, 1): # iron bars that hold it all down
        m.box((.05, .012, 1.40), At((s * .22, Y + .046, (z0 + z1) / 2), rot('z', 0)), tile='iron', r=.003)
    n, k = 15, 13; u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, k), indexing='ij'); g = np.random.default_rng(9); X, Z = -.66 + u * (.60 + .07 * np.sin(v * 5 + 1)), z0 + .09 + v * (1.14 + .05 * np.sin(u * 6)); f = .064 + .030 * np.abs(np.sin(v * 9 + 2.5 * u)) ** 2 * u + .055 * np.exp(-((u - .80 - .06 * np.sin(v * 7)) / .10) ** 2) + .02 * np.sin(u * 13 + v * 4) * np.sin(v * 8 + 1) * u + g.random(u.shape) * .006; f[-1] = .036; f[:, 0] *= .8; f[:, -1] *= .8; P = np.stack([X, Y + f, Z], 2)
    P[0] = np.stack([np.full(k, -.712), Y - .20 - .06 * np.sin(np.linspace(0, 7, k)), Z[0]], 1); P[1] = np.stack([-.704 + .008 * np.sin(np.linspace(0, 11, k)), np.full(k, Y - .05), Z[1]], 1); P[2] = np.stack([np.full(k, -.690), np.full(k, Y + .030), Z[2]], 1); m.grid(P, flip=True, mat='tarp'); m.grid(P - [0, .004, 0], mat='tarp', dens=.4) # a tarpaulin, pushed aside
def bow():
    m.node, m.sheet = 'deck', 'b'; z = -5.02; y = deck_y(z); m.box((.17, .74, .17), At((0, y + .35, z), rot('y', 3)), mat='post', r=.02, faces='+x-x+y+z-z'); m.box((.62, .10, .12), At((0, y + .02, z + .15)), mat='post', r=.015, faces='+x-x+y+z')
    m.node = 'fittings'; m.tube([(-.24, y + .54, z), (.24, y + .54, z)], .019, 7, tile='iron', cap=(True, True)); th = np.linspace(0, 4 * 2 * np.pi, 41); m.tube(np.stack([np.cos(th) * (.125 + .012 * np.cos(4 * th)), y + .26 + th / (2 * np.pi) * .034, z + np.sin(th) * (.125 + .012 * np.cos(4 * th))], 1), .015, 5, tile='rope', cap=(True, True))
    coil((-.62, deck_y(-4.65, .6), -4.62), .24, 5, .015, 'rope', seed=2); coil((.35, deck_y(-3.55, .3), -3.5), .17, 4, .011, 'ropeblue', seed=5)
    # rope from the bitts to the fairlead, over the side
    a = [(.12, y + .33, z), (.45, y + .30, z - .25), (.80, float(H.at(RAIL, -5.05)[1]) + .10, -5.05 - .02)]; m.tube(smooth(a, 9), .015, 6, tile='rope')
    for side in (1, -1): # fairleads on the rail
        q = H.at(RAIL, -5.05) * [side, 1, 1] + V(-side * .03, .06, 0); d = H.at(RAIL, -4.95) - H.at(RAIL, -5.15); T = At(q, frame(d * [side, 1, 1])); m.box((.10, .02, .36), T * At((0, .01, 0)), tile='iron')
        for s in (-1, 1): m.tube(T.p([(0, .015, s * .15), (0, .06, s * .15), (0, .095, s * .10), (0, .10, s * .045)]), [.022, .02, .018, .014], 6, tile='iron', cap=(True, True))
    # anchor lashed inside the bulwark to starboard, its chain to a hole in the deck
    q = H.at(DECK, -4.05); T = At((float(q[0]) - .36, deck_y(-4.05, 1.3) + .06, -4.35), rot('y', -26) @ rot('x', 90) @ rot('y', 62)); anchor(T); e = T.p((0, 1.1, 0)); chain(smooth([e, e + V(-.08, -.03, .10), (.62, deck_y(-3.0, .6) + .03, -3.15), (.38, deck_y(-3.2, .4) + .02, -3.42), (.40, deck_y(-3.6, .4) - .04, -3.66)], 40)); m.lathe([(.055, 0), (.10, 0), (.10, .05), (.085, .075), (.055, .075), (.05, .0)], At((.40, deck_y(-3.66, .4) - .005, -3.68)), n=12, tile='iron')
    # the companion to the forecastle: a low box with a sliding lid
    m.node = 'deck'; y = deck_y(-4.0); c = V(-.0, 0, -4.02); w, d, h = .70, .74, .58; m.box((w, h + .06, d), At(c + [0, y + h / 2 - .03, 0]), mat='scuttle', r=.012, faces='+x-x+y+z-z'); m.box((w + .06, .045, d + .05), At(c + [0, y + h + .02, 0], rot('x', 2)), mat='scuttle', r=.014); m.node = 'fittings'
    for x in (-w / 2 + .03, w / 2 - .03): m.box((.035, .04, d + .30), At(c + [x, y + h + .055, .12]), mat='varnish', r=.006)
    for s in (-1, 1): m.box((w / 2 - .05, h - .10, .018), At(c + [s * (w / 4 - .008), y + h / 2 + .0, d / 2 + .008]), mat='varnish', r=.006, faces='+x-x+y-y+z'); m.box((.012, .05, .02), At(c + [s * .03, y + h * .55, d / 2 + .025]), tile='brass')
def stern():
    m.node, m.sheet = 'deck', 'b'
    for side in (1, -1): # bitts: two iron posts on a plate
        q = V(side * 1.21, 0, 5.56); y = deck_y(5.56, q[0]); m.box((.18, .025, .46), At((q[0], y + .012, 5.56)), mat='steel', faces='+x-x+y+z-z', key='bittplate')
        for z in (5.43, 5.69): m.lathe([(.058, 0), (.058, .36), (.076, .375), (.076, .40), (.06, .415), (0, .42)], At((q[0], y + .02, z)), n=12, mat='steel', sharp=40, key='bitt')
    y = deck_y(5.6, .4) - .02; m.box((1.7, .46, .48), At((.0, y + .22, 5.62)), mat='locker', r=.015, faces='+x-x+y-z'); m.box((1.76, .035, .53), At((.0, y + .465, 5.60)), mat='locker', r=.012, lid=1) # a locker across the stern, to sit on
    # fish boxes and a heap of net to port, a cowl ventilator, a mushroom one, a gas bottle by the wheelhouse
    c = V(-1.46, deck_y(4.95, 1.45) - .01, 4.94)
    for i, a in enumerate((2, -3, 5)): crate(At(c + [R.uniform(-.02, .02), i * .262, R.uniform(-.02, .02)], rot('y', 90 + a)), key=f'crate{min(i, 1)}', mat='crate')
    vent(At((-.70, deck_y(4.05, .7), 4.05), rot('y', 155)))
    m.lathe([(.145, 0), (.15, .02), (.15, .36), (.13, .44), (.07, .485), (.045, .49), (.045, .54), (0, .545)], At((-.93, deck_y(3.92, .9) - .005, 3.90)), n=14, mat='enamel', color='#2d5f86', chips=.5, sharp=40); m.torus(.075, .010, At((-.93, deck_y(3.92, .9) + .60, 3.90)), 10, 5, tile='greypaint')
    for a in (0, 120, 240): v = rot('y', a) @ V(.07, 0, 0); m.tube([V(-.93, deck_y(3.92, .9) + .47, 3.9) + v * .9, V(-.93, deck_y(3.92, .9) + .60, 3.9) + v], .007, 4, tile='greypaint')
    m.node = 'fittings'; netheap(At((1.22, deck_y(-2.75, 1.2) - .05, -2.72), rot('y', 4) @ rot('x', 6)))
def fenders():
    m.node, m.sheet = 'fittings', 'b'
    for side, zs in ((1, (-3.45, -2.0, -.32, 1.45, 3.45, 5.3)), (-1, (-3.2, -.6, 1.3, 3.2, 5.2))):
        for i, z in enumerate(zs):
            z += R.uniform(-.06, .06); h = lerp(DECK, RAIL, R.uniform(-.02, .12)); p = H.at(h, z); n = H.normals(p) * [side, 1, 1]; p = p * [side, 1, 1]; T = At(p + n * .152, frame(np.cross(n, Y_), Y_) @ rot('z', -90)); k = R.uniform(.90, 1.06); a0 = len(m.charts); tyre(T * At((0, 0, 0), rot('y', R.uniform(0, 360)))); 
            for c in S(a0): c.P = (c.P - T.t) * k + T.t
            rim = H.at(RAIL, z) * [side, 1, 1]; top_ = p + n * .16 + Y_ * .27 * k; t = ['rope', 'ropeblue', 'ropetar'][int(R.integers(3))]
            for s in (-1, 1): m.tube(np.array([top_ + V(0, -.04, s * .05), top_ + V(0, .04, s * .055), rim + n * .085 + V(0, .02, s * .07), rim + n * .05 + V(0, .072, s * .07), rim - n * .06 + V(0, .075, s * .06), rim - n * .15 + V(0, .03, s * .05), rim - n * .155 + V(0, -.12, s * .02)]), .0095, 5, tile=t)
    for x in (-.75, .72): z = float(H.stern(.95)) + .19; tyre(At((x, .82, z), rot('x', 90 - 8) @ rot('y', 40))); [m.tube([(x + s * .05, 1.05, z + .02), (x + s * .07, 1.40, z + .02), (x + s * .07, 1.555, z - .06), (x + s * .05, 1.555, z - .26), (x + s * .03, 1.35, z - .27)], .0095, 5, tile='rope') for s in (-1, 1)]
def rail():
    """a pipe rail on the bulwark from the wheelhouse aft, and iron rungs up the side"""
    m.node, m.sheet = 'fittings', 'b'; h = .36
    for side in (1, -1):
        zs = np.array([1.25, 2.4, 3.55, 4.7, 5.80]); q = H.at(RAIL, zs) * [side, 1, 1] + V(-side * .035, .055, 0); k = len(m.charts); path = np.r_[[q[0]], [q[0] + V(0, h - .08, .02)], [q[0] + V(0, h, .10)], q[1:-1] + V(0, h, 0), [q[-1] + V(0, h, 0)]]; tx = float(H.transom(RAIL[2])) - .10; path = np.r_[path, [[side * tx, path[-1][1], 5.96], [side * (tx - .12), path[-1][1], 6.10], [0, path[-1][1], 6.20]]]; m.tube(path, .019, 7, tile='galv'); m.tube(np.r_[[q[0] + V(0, h * .5, .012)], q[1:] + V(0, h * .5, 0)], .012, 5, tile='galv')
        for p in (*q[1:], V(side * (tx - .5), q[-1][1], 6.12)): m.tube([p, p + Y_ * h], .016, 6, tile='galv'); m.lathe([(.045, 0), (.045, .008), (.02, .012)], At(p), n=8, tile='galv')
    for y in (.12, .42, .72, 1.02): p = np.array([V(float(H.half(z, y)), y, z) for z in (-.95, -.62)]); n = V(1, 0, 0); m.tube([p[0] + n * -.01, p[0] + n * .11, p[1] + n * .11, p[1] + n * -.01], .013, 6, tile='iron')

# ---------------------------------------------------------------- on the roof
def roofgear():
    m.node, m.sheet = 'fittings', 'b'; Y = lambda x, z: 3.085 + .075 * (1 - (x / 1.19) ** 2) - .03 * max(0, 1.3 - z)
    # searchlight
    c = V(.34, Y(.34, 1.2), 1.22); m.lathe([(.06, 0), (.06, .015), (.022, .03), (.022, .17)], At(c), n=10, tile='greypaint', sharp=50); T = At(c + [0, .27, 0], rot('y', 184) @ rot('x', -4)); m.lathe([(0, -.13), (.06, -.125), (.10, -.07), (.115, .02), (.118, .09), (.105, .092)], T * At((0, 0, 0), rot('x', 90)), n=14, tile='greypaint', sharp=40); m.tube([T.p((-.125, -.02, 0)), T.p((-.13, -.13, 0)), T.p((0, -.155, 0)), T.p((.13, -.13, 0)), T.p((.125, -.02, 0))], .009, 5, tile='greypaint'); m.node, m.sheet = 'lamp_search', 'lamp'; m.disc(T * At((0, 0, .085)), .106, 14, mat='lens'); m.node, m.sheet = 'fittings', 'b'
    # horn, whips, radar on its bracket mast, stern light, exhaust
    c = V(-.40, Y(-.4, 1.15), 1.12); m.lathe([(.0, 0), (.035, .0), (.035, .05), (.018, .07), (.018, .22), (.03, .32), (.07, .40), (.066, .402)], At(c + [0, .06, .22], rot('x', -90)), n=10, tile='brass', sharp=50); m.disc(At(c + [0, .06, -.165], rot('y', 180)), .062, 10, tile='black'); m.box((.05, .06, .10), At(c + [0, .03, .16]), tile='black')
    for x, z, L in ((-.95, 1.75, 2.3), (.98, 2.5, 2.9)): b = V(x, Y(x, z), z); m.lathe([(.035, 0), (.035, .02), (.018, .05), (.014, .16)], At(b), n=8, tile='galv', sharp=60); m.tube([b + Y_ * .14, b + V(.01, L * .5, .02), b + V(.05, L, .09)], [.0075, .0055, .003], 5, tile='white')
    M = V(-.20, Y(-.2, 3.62), 3.62); m.tube([M - Y_ * .02, M + Y_ * 2.0], .036, 9, mat='mastwhite', cap=(False, True)); m.box((.16, .02, .16), At(M + Y_ * .008), tile='iron')
    for v in (V(-.75, 0, -.45), V(.70, 0, -.45), V(0.02, 0, -1.15)): f = M + v; f[1] = Y(f[0], f[2]); wire(f, M + Y_ * 1.55, .006); m.torus(.022, .005, At(f, rot('x', 90)), 8, 4, tile='galv')
    r = M + V(0, 1.02, -.30); m.box((.05, .05, .34), At(M + V(0, .96, -.16)), tile='galv'); m.lathe([(0, -.07), (.12, -.07), (.13, -.05), (.13, .05), (.10, .07), (.045, .075), (.045, .10)], At(r + [0, .07, 0]), n=12, tile='white', sharp=50); m.box((1.02, .085, .11), At(r + [0, .215, 0], rot('y', 24)), mat='plastic', color='#c9c7bd', r=.02)
    q = M + V(.0, .55, .13); m.box((.03, .03, .14), At(q + [0, -.075, -.06]), tile='galv', r=0); lamp('lamp_stern', q)
    e = V(-.72, Y(-.72, 3.2), 3.2); m.lathe([(.11, 0), (.11, .03), (.085, .05)], At(e), n=12, tile='iron', sharp=50); m.tube([e, e + Y_ * .75, e + V(-.02, .87, .06), e + V(-.03, .93, .20)], [.066, .066, .066, .066], 10, mat='sooty'); m.disc(At(e + V(-.03, .93, .197), frame((-.1, .35, 1))), .066, 10, tile='black'); m.disc(At(e + [0, .58, 0], rot('x', -90)), .082, 12, .064, tile='galv'); m.lathe([(.082, .10), (.082, .58)], At(e), n=12, tile='galv')
    # raft in its white drum, lashed down on two cradles; grab rails; boathook and oars along the edge
    c = V(.55, Y(.55, 2.95) + .27, 2.98); T = At(c, rot('y', 90) @ rot('z', 90)); m.lathe([(0, -.46), (.14, -.455), (.21, -.42), (.235, -.36), (.235, -.03), (.248, -.03), (.248, .03), (.235, .03), (.235, .36), (.21, .42), (.14, .455), (0, .46)], T, n=16, mat='raft', sharp=60)
    for z in (-.25, .25): m.box((.50, .12, .07), At(c + V(0, -.23, z)), mat='varnish', r=.01, key='cradle'); a = np.linspace(-1.9, 1.9, 13); m.tube(np.stack([c[0] + np.sin(a) * .245, c[1] + np.cos(a) * .245, np.full(13, c[2] + z)], 1), .010, 4, tile='rope')
    for s in (-1, 1):
        x = s * 1.06; P = [(x, Y(x, z) + .085, z) for z in (1.5, 2.6, 3.9)]; m.tube([(x, Y(x, 1.4), 1.4), P[0], P[1], P[2], (x, Y(x, 4.0), 4.0)], .013, 6, tile='galv'); m.tube([(x, Y(x, 2.6), 2.6), P[1]], .011, 5, tile='galv')
    m.tube([(-.98, Y(.98, 1.7) + .115, 1.55), (-.96, Y(.96, 3.9) + .115, 4.25)], [.017, .015], 7, tile='varnish', cap=(True, True)); m.tube([(-.98, Y(.98, 1.7) + .115, 1.55), (-.98, Y(.98, 1.7) + .118, 1.42)], .010, 5, tile='galv', cap=(True, True))
    # side lamps in their painted boards
    for s, t, n in ((-1, 'red', 'lamp_port'), (1, 'green', 'lamp_starboard')): x = s * 1.12; y = Y(1.1, 1.5); m.box((.018, .24, .46), At((x, y + .13, 1.62)), mat='enamel', color='#7c241c' if s < 0 else '#1f5a3c', chips=.5); m.box((.13, .24, .018), At((x + s * .06, y + .13, 1.845)), mat='enamel', color='#7c241c' if s < 0 else '#1f5a3c', chips=.5); lamp(n, V(x + s * .075, y + .12, 1.55), tile='galv')
    W, L = wall_at(5); lifering(W * At((.53, 1.58, .06), rot('x', 90) @ rot('y', 20))); W, L = wall_at(4)
    # grab rails along the walls of the wheelhouse
    for i in (0, 4): W, L = wall_at(i); m.tube([W.p((.25, 1.86, 0)), W.p((.25, 1.86, .07)), W.p((L - .25, 1.86, .07)), W.p((L - .25, 1.86, 0))], .014, 6, tile='galv')

# ---------------------------------------------------------------- inside
WHEEL = At((0, FL + 1.0, 1.70), rot('x', -10)) # its third axis points to the helmsman
def wheel():
    m.node, m.sheet = 'wheel', 'b'; m.origin['wheel'] = WHEEL.t; T = WHEEL; r = .30; m.sweep(T.p(np.stack([np.cos(a := np.linspace(0, 2 * np.pi, 33)) * r, np.sin(a) * r, 0 * a], 1)), [(-.026, -.016), (.026, -.016), (.03, 0), (.026, .016), (-.026, .016), (-.03, 0), (-.026, -.016)], ups=np.tile(T.R[:, 2], (33, 1)), closed=True, mat='varnish', fine=1, sharp=60, dens=1.6); 
    for s in (1, -1): m.lathe([(.028, -.0), (.055, .0), (.06, .012), (.05, .03), (.03, .038), (0, .04)], T * At((0, 0, s * .002), rot('x', 90 * s)), n=14, tile='brass', sharp=50)
    k = len(m.charts); m.lathe([(.013, .05), (.021, .14), (.014, .175), (.018, .21), (.016, .33), (.013, .345), (.021, .40), (.015, .45), (0, .463)], T, n=6, mat='varnish', fine=1, sharp=70, key='spoke', dens=1.6); sp = S(k)
    for i in range(1, 8): m.put(sp, At(T.t) * At((0, 0, 0), T.R @ rot('z', 45 * i) @ T.R.T) * At(-T.t))
    m.node = 'fittings'; m.box((.24, .24, .24), T * At((0, -.02, -.17)), mat='varnish', r=.02); m.tube([T.p((0, 0, -.06)), T.p((0, 0, .02))], .02, 8, tile='brass')
def inside():
    m.node, m.sheet = 'deck', 'b'
    # a shelf under the front windows, the board with the instruments before it
    fr = offset(PLAN, -WT); y = 2.0; a, b, c, d = (np.array(fr[i]) for i in (1, 2, 3, 4)); poly = [(a[0], 1.50), (a[0], a[1]), tuple(b), tuple(c), (d[0], d[1]), (d[0], 1.50)]; m.poly([(x, z) for x, z in poly], At((0, y, 0), rot('x', 90)), flip=True, mat='varnish', top=1); m.poly([(x, z) for x, z in poly], At((0, y - .03, 0), rot('x', 90)), mat='inboards', dens=.3)
    m.box((2 * a[0], .035, .03), At((0, y - .008, 1.502)), mat='varnish', r=.008, faces='+y-y+z-z'); m.box((.62, .99, .34), At((0, FL + .495, 1.30)), mat='inboards', r=.006, faces='+x-x+z')
    B = At((0, 2.0, 1.395), rot('x', -52)); m.node = 'fittings'; m.box((.92, .21, .05), B * At((0, .05, .0)), mat='panel', r=.008, dens=1.5) # it leans back below the panes
    for i, (x, yy, r) in enumerate(((-.36, .055, .046), (-.245, .055, .046), (-.13, .055, .046), (.02, .06, .062), (.16, .055, .046))): dial(B * At((x, yy, .026)), r, i)
    for i, x in enumerate((.255, .295, .335, .375, .415)): m.lathe([(.012, 0), (.012, .006), (.005, .008), (.004, .026), (.006, .03), (0, .032)], B * At((x, .085, .025), rot('x', 90) @ rot('x', [18, -18, 18, 18, -18][i])), n=6, tile='brass')
    for i, x in enumerate((.255, .295, .335)): m.lathe([(.011, 0), (.011, .006), (.008, .012), (0, .014)], B * At((x, .02, .025), rot('x', 90)), n=8, tile=['red', 'orange', 'white'][i])
    # compass in its bowl
    c = V(0, y, 1.215); m.lathe([(.10, 0), (.10, .03), (.085, .045), (.085, .075), (.098, .085), (.098, .10), (.088, .103)], At(c), n=16, tile='brass', sharp=40); m.disc(At(c + [0, .094, 0], rot('x', -90)), .088, 16, mat='dial', face=9, dens=4.)
    # throttle and gear levers
    c = V(.40, y, 1.44); m.box((.13, .10, .11), At(c + [0, .045, .01]), tile='greypaint', r=.012)
    for x, a, t in ((-.032, -20, 'black'), (.032, 14, 'red')): v = rot('x', a) @ V(0, .21, 0); m.tube([c + V(x, .09, .01), c + V(x, .09, .01) + v], .007, 6, tile='galv'); m.lathe([(0, -.024), (.02, -.014), (.02, .014), (0, .024)], At(c + V(x, .09, .01) + v), n=8, tile=t)
    # echo sounder with its paper to port, radar with a hood to starboard, wireless under the ceiling
    T = At((-.62, y + .155, 1.32), rot('y', 24)); m.box((.34, .30, .20), T, mat='sounder', r=.014, dens=2.); T = At((.68, y + .17, 1.36), rot('y', -26)); m.box((.34, .33, .30), T * At((0, 0, -.02)), mat='radar', r=.02, dens=1.6); m.lathe([(.125, 0), (.118, .05), (.10, .12), (.118, .19), (.112, .192), (.09, .12), (.10, .02)], T * At((0, .02, .13), rot('x', 90)), n=14, tile='rubber', sharp=70); m.disc(T * At((0, .02, .134)), .11, 14, mat='dial', face=10, dens=3.)
    T = At((-.42, SOFF - .085, 1.42), rot('x', 14)); m.box((.30, .10, .22), T, mat='wireless', r=.01, dens=2.); h = T.p((.21, -.02, .05)); m.box((.055, .12, .035), At(h, rot('z', 8)), tile='black', r=.012); th = np.linspace(0, 14 * np.pi, 43); m.tube(np.stack([h[0] - .02 + np.cos(th) * .011 - .10 * np.sin(np.linspace(0, np.pi, 43)) * .4, h[1] - .06 - .16 * np.sin(np.linspace(0, np.pi, 43)), h[2] - .02 + np.sin(th) * .011], 1), .0035, 3, tile='black')
    # chart table to port with a drawer under it, a chart, pencil, mug
    m.node = 'deck'; x0, x1, z0, z1, yt = -1.03, -.42, 1.62, 2.44, FL + .90; m.box((x1 - x0, .035, z1 - z0), At(((x0 + x1) / 2, yt - .018, (z0 + z1) / 2)), mat='varnish', r=.008, top=1, dens=1.2); m.box((x1 - x0 - .05, yt - .035 - FL, z1 - z0 - .05), At(((x0 + x1) / 2, (yt - .035 + FL) / 2, (z0 + z1) / 2)), mat='cupboard', r=.006, faces='+x+z-z'); m.node = 'fittings'; m.face(((-.985, yt + .0035, 1.68), (0, 0, .70), (.50, 0, 0)), mat='chart', dens=2.6)
    for z in (z0 + .01, z1 - .01): m.box((x1 - x0, .03, .014), At(((x0 + x1) / 2, yt + .012, z)), tile='varnish')
    m.box((.014, .03, z1 - z0), At((x1 - .008, yt + .012, (z0 + z1) / 2)), tile='varnish'); m.lathe([(0, .002), (.036, 0), (.041, .02), (.041, .09), (.037, .09), (.036, .015), (0, .012)], At((-.90, yt + .002, 1.72)), n=12, mat='enamel', color='#d8d4c4', chips=.12, sharp=50, dens=1.5); m.torus(.024, .005, At((-.945, yt + .048, 1.735), rot('z', 90) @ rot('y', 0)), 8, 5, arc=360, tile='white'); m.tube([(-.62, yt + .009, 1.86), (-.70, yt + .009, 2.02)], .0038, 5, tile='orange', cap=(True, True)); m.box((.40, .012, .045), At((-.72, yt + .010, 2.12), rot('y', 34)), tile='varnish')
    # bench along the port wall, cushion, blanket, a locker below
    m.node = 'deck'; z0, z1 = 2.52, 3.69; m.box((.60, .42, z1 - z0), At((-.73, FL + .21, (z0 + z1) / 2)), mat='cupboard', r=.008, faces='+x+z-z'); m.box((.60, .12, z1 - z0 - .01), At((-.73, FL + .455, (z0 + z1) / 2)), mat='cushion', r=.035, faces='+x-x+y+z-z'); m.box((.07, .34, z1 - z0 - .03), At((-1.0, FL + .70, (z0 + z1) / 2), rot('z', 6)), mat='cushion', r=.03, faces='+x+y+z-z')
    m.node = 'fittings'; g = np.random.default_rng(4); u, v = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, 9), indexing='ij'); P = np.stack([-.95 + u * .53, FL + .525 + .07 * np.exp(-((v - .5) / .22) ** 2) + .02 * np.sin(u * 9 + v * 5) * np.sin(v * 8) + g.random(u.shape) * .008, 3.14 + v * .50 + .02 * np.sin(u * 5)], 2); P[-1, :, 1] -= .10; P[-1, :, 0] += .02; m.grid(P, flip=True, mat='blanket')
    # to starboard: oilskins on hooks, fire extinguisher, a rack with life jackets over the bench, lamp under the ceiling, a grab rail, a thermos, rubber mat, helmsman's stool
    for k, (z, L) in enumerate(((3.05, .92), (3.24, .86))): oilskin(At((1.0, FL + 1.80, z), rot('y', -90)), L, k)
    I, L = inside_at(5); q = I.p((.10, 0, 0)); m.lathe([(0, 0), (.055, .0), (.06, .02), (.06, .34), (.045, .39), (.02, .41), (.02, .45), (0, .45)], At((.99, FL + .62, 3.60)), n=12, tile='red', sharp=50); m.tube([(.99, FL + 1.05, 3.60), (.93, FL + 1.06, 3.60), (.92, FL + .95, 3.60)], .008, 5, tile='black')
    for z in (2.55, 3.60): m.beam((-1.03, 2.90, z), (-.68, 2.90, z), .02, .03, tile='varnish')
    for x in (-.98, -.86, -.72): m.beam((x, 2.92, 2.5), (x, 2.92, 3.66), .03, .018, tile='varnish')
    c = V(0, SOFF - .03, 2.30); m.lathe([(.09, 0), (.09, -.02), (.075, -.03)][::-1], At(c), n=12, tile='brass', sharp=40); m.node, m.sheet = 'lamp_cabin', 'lamp'; m.lathe([(0, -.095), (.05, -.085), (.075, -.05), (.078, -.025)], At(c), n=12, mat='lens', sharp=60); m.node, m.sheet = 'fittings', 'b'
    m.tube([(.99, 1.92, 1.58), (.94, 1.92, 1.60), (.94, 1.92, 2.52), (.99, 1.92, 2.54)], .014, 7, tile='brass'); m.box((.72, .012, .62), At((0, FL + .007, 2.06)), mat='mat', r=.004, faces='+x-x+y+z-z')
    for i, u, y, w, h, k, a in ((4, 1.06, 1.72, .21, .30, 0, 1.5), (4, .10, 1.74, .15, .21, 1, -2), (5, .98, 2.52, .14, .10, 2, 3), (5, .985, 2.36, .10, .13, 3, -4)): I, L = inside_at(i); m.face(((-w / 2, -h / 2, .003), (w, 0, 0), (0, h, 0)), I * At((L - u - .0, y, .0), rot('z', a)), mat='paper', kind=k, dens=2.6) # calendar, tide table, a photograph, a note
    x, z = .62, 2.62; m.lathe([(.16, 0), (.165, .012), (.03, .03), (.026, .60), (.05, .62)], At((x, FL, z)), n=12, tile='iron', sharp=60); m.lathe([(0, .62), (.165, .62), (.175, .64), (.17, .69), (.14, .71), (0, .715)], At((x, FL, z)), n=14, mat='cushion', sharp=60)
def door():
    """hinged at its starboard edge, swung out and hooked: the node's own turn is the open one, no turn is shut"""
    m.node, m.sheet = 'door', 'a'; W, L = wall_at(5); w, h = .72, 1.88; hinge = W.p((1.98, 1.03, .012)); C = At(hinge, W.R); lo, hi = 1.10, 1.76 # C: closed, x to the right (so the door lies at -x), z outwards
    m.origin['door'] = hinge; f = '+x-x+y-y'; hole = [(.11, lo, w - .11, hi)]; m.face(((-w, 0, .035), (w, 0, 0), (0, h, 0)), C, hole, mat='doorside', out=1); m.sheet = 'b'; m.face(((0, 0, 0), (-w, 0, 0), (0, h, 0)), C, hole, mat='doorside', out=0); m.sheet = 'a'; m.box((w, h, .0349), C * At((-w / 2, h / 2, .0175)), faces=f, r=0, mat='trim'); a, b = -w + .11, -.11
    q = lambda *p: C.p(np.array(p)).reshape(2, 2, 3)
    for p in (((a, lo, .035), (a, hi, .035), (a, lo, 0), (a, hi, 0)), ((b, hi, .035), (b, lo, .035), (b, hi, 0), (b, lo, 0)), ((a, hi, .035), (b, hi, .035), (a, hi, 0), (b, hi, 0)), ((b, lo, .035), (a, lo, .035), (b, lo, 0), (a, lo, 0))): m.grid(q(*p), mat='trim')
    m.node, m.sheet = 'glass_door', 'glass'; m.origin['glass_door'] = hinge; m.face(((a, lo, 0), (b - a, 0, 0), (0, hi - lo, 0)), C * At((0, 0, .018)), mat='glass'); m.node, m.sheet = 'door', 'b'
    for z, s in ((.035, 1), (0, -1)): m.lathe([(.022, 0), (.022, .006), (.010, .010), (.010, .03)], C * At((-w + .055, .98, z), rot('x', 90 * s)), n=8, tile='brass', sharp=50); m.tube([C.p((-w + .055, .98, z + s * .032)), C.p((-w + .16, .985, z + s * .036))], .008, 6, tile='brass', cap=(True, True))
    for y in (.22, .94, 1.66): m.tube([C.p((.004, y - .05, .036)), C.p((.004, y + .05, .036))], .010, 6, tile='brass', cap=(True, True))

DOOR = 104 # degrees open
def build():
    for f in (hull, rails, deck, walls, roof, mast, winch, hatch, bow, stern, fenders, rail, roofgear, wheel, inside, door): f()
    m.turn = {n: rot('y', -DOOR) for n in ('door', 'glass_door')}

# ---------------------------------------------------------------- what the painter has to know, and the engine
NAME, NUMBER = 'LONA', 'VR 63'
def setup(k):
    """lines, letters and places for the painter (looks.py)"""
    zz = np.linspace(-6.4, 6.3, 400); yy, hb = H.at(DECK, zz)[:, 1], H.at(DECK, zz)[:, 0]; k.DECKLINE = lambda z: np.interp(z, zz, yy).astype(np.float32); k.HALFDECK = lambda z: np.interp(z, zz, hb - THICK).astype(np.float32); mid = lambda z: float(np.interp(z, zz, (yy + H.at(RAIL, zz)[:, 1]) / 2)); k.SHEERTILT = lambda z: (mid(z + .2) - mid(z - .2)) / .4
    low = float(np.interp(-4.55, zz, yy)); k.LETTERS[:] = [(NUMBER, 'network', -4.45, mid(-4.45) + .01, .40, '#1c2126'), (NAME, 'network', -4.55, low - .37, .22, '#c3bda9')]; k.STERNLETTERS[:] = [(NAME, 'network', 0., 1.13, .21), (NUMBER, 'network', -.0, .52, .13)]
    k.STAINS[:] = [(0, .22, 1.0, .75), (-.18, .75, .5, .6), (.62, 2.0, .5, .3), (0, -4.95, .5, .4), (1.12, 5.0, .7, .35), (-.72, 4.1, .4, .4), (.4, -3.6, .35, .35)]
    k.FLOORS[:] = [(0, -.07, .72, .035, .8), (0, .47, .72, .035, .8), *[(x, .2, .02, .30, .5) for x in (-.47, 0, .47)], (0, -2.95, .19, .21, .9), (.40, -3.68, .10, .10, .9), *[(s * 1.21, 5.56, .09, .23, .9) for s in (1, -1)], (-.93, 3.90, .15, .15, .5), (-.70, 4.05, .13, .13, .6), (-.18, .78, .10, .25, .7)]; k.ROOFS[:] = [(-.20, 3.62, .09, .8), (-.72, 3.2, .11, .9), (.34, 1.22, .06, .5), (.98, 2.5, .04, .5), (-.95, 1.75, .04, .5)]
    rust, dirt, soot = [], [], []; g = np.random.default_rng(5); on = lambda s, h, z: H.at(h, z) * [s, 1, 1]
    for s in (1, -1):
        for a, b in PORTS: # what runs out of the freeing ports
            for z in np.arange(a + .03, b, .07): p = on(s, up(DECK, .03), z + g.uniform(-.02, .02)); dirt.append((*p, g.uniform(.012, .03), g.uniform(.3, .75), g.uniform(.3, 1.)))
            for z in (a, b): p = on(s, up(DECK, .05), z); rust.append((*p, .013, g.uniform(.3, .7), g.uniform(.8, 1.3)))
        for z in (-2.62, -2.02): p = on(s, lerp(DECK, RAIL, .12), z); rust += [(*(p + [0, 0, d]), .013, g.uniform(.35, .75), 1.2) for d in (-.03, .035)]; p = on(s, lerp(DECK, RAIL, .55), z + .03); rust.append((*p, .012, .5, .9))
        for z in np.arange(-5.6, 6, .55): p = on(s, up(DECK, -.10), z + g.uniform(-.2, .2)); rust.append((*p, g.uniform(.005, .012), g.uniform(.12, .55), g.uniform(.3, 1.1)))
        for z in np.arange(-5.2, 6, .62): p = on(s, lerp(DECK, RAIL, .92), z + g.uniform(-.25, .25)); (rust if g.random() < .5 else dirt).append((*p, g.uniform(.006, .016), g.uniform(.15, .65), g.uniform(.3, 1.1)))
        p = on(s, lerp(DECK, RAIL, .98), -5.05); rust += [(*(p + [0, 0, d]), .014, g.uniform(.4, .8), .9) for d in (-.12, .0, .13)]
    for y in (.12, .42, .72, 1.02): rust += [(float(H.half(z, y)), y, z, .012, .28, 1.) for z in (-.95, -.62)]
    for x in np.linspace(-1.5, 1.5, 11): z = float(H.stern(.7)) + .09 * (1 - (x / 1.65) ** 2); dirt.append((x + g.uniform(-.1, .1), .66, z, g.uniform(.01, .03), g.uniform(.2, .6), g.uniform(.3, .8)))
    rust += [(x, .64, float(H.stern(.6)) + .08, .012, g.uniform(.2, .5), .8) for x in (-.9, .1, 1.1)]; soot.append((-.9, .45, float(H.stern(.45)) + .07, .16, .7, .8))
    for i in range(6): # the walls of the wheelhouse: under the roof, under the windows, under the rail's feet
        W, L = wall_at(i)
        for u in np.arange(.06, L, .11): p = W.p((u + g.uniform(-.04, .04), SOFF - .02, 0)); dirt.append((*p, g.uniform(.006, .02), g.uniform(.15, .9), g.uniform(.1, .6)))
        for a, b, lo, hi, kind in HOLES[i]:
            if kind == 'w': dirt += [(*W.p((x, lo - .06, 0)), g.uniform(.008, .02), g.uniform(.2, .7), g.uniform(.4, 1.)) for x in (a - .02, b + .02, g.uniform(a, b), g.uniform(a, b))]; rust += [(*W.p((x, lo - .05, 0)), .005, g.uniform(.1, .4), g.uniform(.3, .8)) for x in (a + .05, b - .05)]
        if i in (0, 4): rust += [(*W.p((u, 1.84, 0)), .009, g.uniform(.3, .7), 1.) for u in (.25, L - .25)]; rust.append((*W.p((.28 if i else L - .3, SOFF - .03, 0)), .014, .7, .8))
        rust += [(*W.p((g.uniform(.05, L - .05), g.uniform(1.0, 2.9), 0)), g.uniform(.003, .007), g.uniform(.08, .45), g.uniform(.4, 1.1)) for _ in range(9)]
    W, L = wall_at(5); soot.append((*W.p((.40, SOFF, 0)), .22, 1.2, .55)); rust.append((*W.p((.53, 1.95, 0)), .008, .5, .8))
    for z in np.arange(-5.4, 5.8, .8): # inside the bulwark
        for s in (1, -1): p = on(s, RAIL, z + g.uniform(-.3, .3)); (rust if g.random() < .5 else dirt).append((p[0] - s * THICK, p[1] - .02, p[2], g.uniform(.006, .02), g.uniform(.2, .6), g.uniform(.3, .8)))
    k.MARKS.update(rust=rust, dirt=dirt, soot=soot, inside=[(*inside_at(i)[0].p((u, 2.05, 0)), .012, g.uniform(.2, .6), g.uniform(.3, .9)) for i in range(6) for u in (.12, .5, 1.1, 1.7)])
def data():
    """the numbers the engine drives it with, from the same shapes"""
    z = np.linspace(-5.4, 5.8, 13); r = lambda v: [round(float(x), 3) for x in v]; o = [[-5.62, .0], *[[float(q), float(H.half(q, 0.))] for q in np.r_[-5.35, -4.9, -4.3, -3.4, -2.2, -.8, .8, 2.2, 3.4, 4.4, 5.2, 5.82]], [5.86, .10]]; y = np.linspace(-1.08, 0, 60); zz = np.linspace(-5.5, 5.86, 300); Y, Z = np.meshgrid(y, zz); inside = (Z > H.stem(Y)) & (Z < H.stern(Y)); B = np.where(inside, H.half(Z, Y), 0); vol = 2 * B.sum() * (y[1] - y[0]) * (zz[1] - zz[0]); mass = round(1025 * (vol + .16 * .45 * 9) / 100) * 100
    P = np.concatenate([c.P for c in m.charts]); body = P[P[:, 1] < 3.2]; s = lambda *p: [round(float(x), 3) for x in p]; mast = MAST(6.62)
    return dict(size=[round(float(np.ptp(P[:, 0])), 2), round(float(np.ptp(P[:, 1])), 2), round(float(np.ptp(P[:, 2])), 2)], hull=dict(length=round(float(np.ptp(body[:, 2])), 2), beam=4.2, draft=1.6, mass=mass, freeboard=.52, outline=[[round(a, 2), round(b, 3)] for a, b in o]),
        points=dict(helm_stand=s(0, FL, 2.12), helm_eye=s(0, FL + 1.65, 2.06), seats=[s(-.70, FL + .52, 3.0, 90), s(.62, FL + .71, 2.62, 0), s(0, deck_y(-1.67) + .43, -1.02, 180), s(-.67, deck_y(-1.67) + .43, -1.7, 270), s(.67, deck_y(-1.67) + .43, -1.7, 90), s(-.45, deck_y(5.6) + .46, 5.55, 0), s(.45, deck_y(5.6) + .46, 5.55, 0)], propeller=s(0, -1.02, 5.0), exhaust=s(-.75, 4.05, 3.42), bow=s(0, 2.48, -6.36), stern=s(0, RAIL[2] + .06, 6.28), ladder=s(2.16, 0, -.78), cam_dash=s(.26, 2.32, 1.22), cam_mast=s(0, 4.9, -2.72), cam_deck=s(-1.25, deck_y(-3.6, 1.2) + 1.6, -3.7), lamp_port=s(-1.195, 3.23, 1.55), lamp_starboard=s(1.195, 3.23, 1.55), lamp_stern=s(-.20, 3.67, 3.75), lamp_mast=s(*(mast + V(0, 0, -.16))), lamp_deck=s(-.58, 5.35, -2.72), lamp_deck2=s(.58, 5.35, -2.72), lamp_cabin=s(0, SOFF - .13, 2.30), lamp_search=s(.34, 3.42, 1.13)),
        steering=dict(at=s(*WHEEL.t), axis=[round(float(x), 4) for x in WHEEL.R[:, 2]], radius=.30), door=dict(node='door', at=s(*m.origin['door']), axis=[0, 1, 0], open=-DOOR, wide=.72, high=1.88), kw=88, knots=8.5)
if __name__ == '__main__':
    build(); print({n: m.tris(n) for n in dict.fromkeys(c.node for c in m.charts)}, m.tris()); glb(m, sys.argv[1] + '/raw.glb')
