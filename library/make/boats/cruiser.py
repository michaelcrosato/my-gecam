# boat_cruiser: a cabin cruiser of 8 m, about 1984, white plastic with a blue stripe that the sun has eaten: low cabin forward (shut), wheel to starboard behind a screen, open cockpit with benches,
# an arch with lamps and aerial, bow rail, bathing platform, a drive under the stern. Boats like this lie in every marina, half of them for sale.
import sys
from kit import *
from parts import coil, dial, fender, flood, lamp
R = np.random.default_rng(21); PAD = 3; FL = .34 # the floor of the cockpit
m = Model(6, tiles=dict(rope=dict(u=.7, v=.05, dens=1.4, sheet='a', mat='rope', par=dict(color='#c3bda9')), galv=dict(u=.6, v=.4, dens=.8, sheet='a', mat='steelpipe'), black=dict(u=.4, v=.3, dens=.8, sheet='a', mat='plastic', par=dict(color='#1c1d1e')), rubber=dict(u=.4, v=.3, dens=.8, sheet='a', mat='rubber'), red=dict(u=.2, v=.2, dens=.8, sheet='a', mat='plastic', par=dict(color='#a32a1c')), white=dict(u=.35, v=.3, dens=.8, sheet='a', mat='plastic', par=dict(color='#c8c5b8')), brass=dict(u=.2, v=.2, dens=.8, sheet='a', mat='brass'), teak=dict(u=.8, v=.25, dens=.9, sheet='a', mat='teak')))
S, Y_ = m.since, V(0, 1, 0)
keel = pchip([-4.02, -3.86, -3.6, -3.3, -2.9, -2.3, -1.5, -.5, 3.9], [1.36, 1.0, .62, .30, 0., -.25, -.42, -.50, -.52]); chx = pchip([-3.6, -3.4, -3.1, -2.6, -1.8, -.6, 1.0, 3.9], [.012, .10, .30, .62, .94, 1.13, 1.18, 1.15]); chy = pchip([-3.6, -3.4, -3.1, -2.6, -1.8, -.6, 1.0, 3.9], [.625, .53, .42, .29, .14, .02, -.05, -.07]); shx = pchip([-4.02, -3.85, -3.5, -2.9, -2.1, -1.0, .5, 2.5, 3.9], [.02, .26, .64, 1.02, 1.27, 1.38, 1.41, 1.37, 1.31]); shy = pchip([-4.02, -2.5, -1.0, 1.0, 3.9], [1.38, 1.20, 1.08, .97, .93])
Z = np.array([-4.02, -3.98, -3.9, -3.78, -3.6, -3.4, -3.15, -2.85, -2.5, -2.1, -1.6, -1.0, -.3, .5, 1.4, 2.4, 3.3, 3.9])
def side(z, f, out=0.):
    """a point of the topsides: f 0 at the chine .. 1 at the edge of the deck"""
    z = np.asarray(z, float); cx, cy = np.where(z < -3.6, .012, chx(z)), np.where(z < -3.6, keel(z), np.maximum(chy(z), keel(z))); sx, sy = shx(z), shy(z); p = np.interp(z, [-3.8, -2, 1], [1.7, 1.2, .8]); return np.stack([cx + (sx - cx) * f ** p + out, cy + (sy - cy) * f, z], -1)
def hull():
    m.node = 'hull'; k = keel(Z); c = side(Z, 0.); b = [np.stack([c[:, 0] * x, k + (c[:, 1] - k) * x ** 1.08 - np.where(Z < -3.6, 0, d), Z], 1) for x, d in ((0, 0), (.32, 0), (.35, .022), (.66, 0), (.69, .022), (1, 0))]; n = len(m.charts); m.grid(np.stack(b, 1), flip=True, mat='bottomgrp', dens=.35); m.mirror(S(n)); f = np.array([0, .12, .30, .5, .7, .86, 1.])
    P = np.stack([side(Z, x) for x in f], 1); P[:, 0, 0] += np.where(Z < -3.6, 0, .03); A = np.stack(np.meshgrid(Z, f, indexing='ij'), 2)
    for s in (1, -1): m.grid(P * [s, 1, 1], flip=s > 0, mat='topgrp', side=s, A=A); m.grid(np.stack([c * [s, 1, 1], P[:, 0] * [s, 1, 1]], 1), flip=s > 0, mat='bottomgrp', dens=.35, key='chine')
    q = np.array([[0, -.52], *[(float(chx(3.9)) * x, -.52 + .45 * x ** 1.08) for x in (.35, .69, 1)], *[(side(3.9, x)[0], side(3.9, x)[1]) for x in f[1:]], (float(shx(3.9)) - .02, float(shy(3.9)) + .028)]); m.poly([*q, *(q[:0:-1] * [-1, 1])], At((0, 0, 3.9)), mat='sterngrp')
    m.node = 'fittings'; e = np.r_[Z[2:]]; p = side(e, .97) # rubbing strake with a bright strip
    for s in (1, -1): m.sweep(p * [s, 1, 1], [(0, .028), (-.034 * s, .022), (-.044 * s, 0), (-.034 * s, -.022), (0, -.028)][::1 if s > 0 else -1], mat='strakerubber', sharp=80)
    t = side(3.9, .97); m.sweep([(-t[0], t[1], 3.902), (t[0], t[1], 3.902)], [(0, .028), (.034, .022), (.044, 0), (.034, -.022), (0, -.028)][::-1], mat='strakerubber', sharp=80)
    # portlights in the topsides, outlet of the bilge pump, bathing platform with a ladder, the drive
    for s in (1, -1):
        for z in (-2.35, -1.75): a, b = side(z - .02, .62), side(z + .02, .62); u = side(z, .75) - side(z, .5); n = np.cross(u, b - a); n = n if n[0] > 0 else -n; port(At(side(z, .62) * [s, 1, 1], frame(n * [s, 1, 1], u * [s, 1, 1])))
    m.node = 'deck'; m.box((2.1, .045, .48), At((0, .135, 4.15)), mat='grp', r=.015); [m.box((.115, .016, .44), At((x, .166, 4.15)), mat='teak', r=.003, key='tk') for x in np.linspace(-.92, .92, 14)]; m.node = 'fittings'
    for x in (-.55, .55): m.beam((x, -.18, 3.92), (x, .11, 4.30), .05, .03, tile='galv')
    for x in (.62, .92): m.tube([(x, .20, 4.36), (x, .24, 4.10), (x, .22, 3.98)], .013, 6, tile='galv', cap=(True, True))
    [m.tube([(.62, .235, z), (.92, .235, z)], .012, 6, tile='galv') for z in (4.06, 4.18, 4.30)]
def port(T): m.lathe([(.135, 0), (.140, .012), (.112, .014), (.108, .004)], T * At((0, 0, 0), rot('x', 90)), n=16, tile='galv', sharp=60); m.disc(T * At((0, 0, .005)), .112, 16, mat='cabwindow')
def drive():
    """the drive below the platform: it turns with the wheel"""
    m.node = 'outboard'; m.origin['outboard'] = V(0, -.20, 4.02); from motor import ring; L = [(.02, .20, 3.92, 4.22, 2.6), (-.16, .22, 3.92, 4.28, 2.6), (-.30, .15, 3.98, 4.26, 2.2), (-.52, .09, 4.02, 4.26, 2.), (-.72, .07, 4.02, 4.26, 2.)]; P = np.array([ring(w, a, b, y, 14, e) for y, w, a, b, e in L[::-1]]); m.grid(np.swapaxes(P, 0, 1), wrap=(True, False), flip=True, mat='greyleg'); m.box((.24, .012, .42), At((0, -.50, 4.18)), mat='greyleg', r=.004); m.lathe([(0, -.20), (.05, -.12), (.07, .02), (.055, .20)], At((0, -.74, 4.14), rot('x', 90)), n=12, mat='greyleg'); m.box((.012, .16, .20), At((0, -.86, 4.10)), mat='greyleg', r=.004); m.lathe([(.055, .20), (.05, .30), (0, .34)], At((0, -.74, 4.14), rot('x', 90)), n=10, tile='black')
    for i in range(3):
        w, r = np.linspace(-1, 1, 4), np.linspace(.04, .20, 5); q = np.stack([np.stack([w * .085 * np.sqrt(np.maximum(.03, 1 - ((l - .12) / .085) ** 2)), np.full(4, l), w * .085 * (.85 - 2.6 * l * .55)], 1) for l in r]); [m.grid(At((0, -.74, 4.40), rot('z', i * 120)).p(q.reshape(-1, 3)).reshape(q.shape), flip=f, tile='black') for f in (False, True)]
CAB = [(-3.0, .10, 0.), (-2.75, .42, .10), (-2.35, .72, .26), (-1.9, .90, .38), (-1.3, 1.00, .47), (-.7, 1.04, .52), (-.30, 1.05, .54)] # the raised cabin: z, half breadth of its roof, how high over the deck
def deck():
    m.node = 'deck'; z = np.r_[Z[1:12], -.30]; k = np.array([-1, -.8, -.55, -.28, 0, .28, .55, .8, 1.]); y = lambda q, x: float(shy(q)) + .012 + .05 * (1 - x * x); P = np.stack([np.stack([k * (shx(q) + .003), [y(q, x) if abs(x) < 1 else float(shy(q)) - .003 for x in k], np.full(9, q)], 1) for q in z]); m.grid(P, np.stack([P[..., 2] + 4.1, 1.5 - P[..., 0]], 2), mat='deckwhite')
    # the cabin roof as one curved skin with its sides
    zz = np.array([c[0] for c in CAB]); hb = pchip(zz, [c[1] for c in CAB]); hh = pchip(zz, [c[2] for c in CAB]); u = np.array([-1.16, -1.05, -1.0, -.93, -.6, -.3, 0, .3, .6, .93, 1.0, 1.05, 1.16]); q = np.r_[-3.02, zz, ]; P = []
    for zc in q: b, h = float(hb(zc)), max(0., float(hh(zc))); base = float(shy(zc)) + .02; P.append([(x * b if abs(x) <= 1 else np.sign(x) * (b + (abs(x) - 1) * b * .55), base + (h + .045 * (1 - x * x) if abs(x) < .95 else h * (.94 if abs(x) <= 1 else .70 if abs(x) < 1.1 else 0.)), zc) for x in u])
    P = np.array(P); m.grid(P, np.stack([P[..., 2] + 3.1, 2.7 - np.tile(np.array([0, .30, .37, .44, .75, 1.05, 1.35, 1.65, 1.95, 2.26, 2.33, 2.40, 2.70]), (len(q), 1))], 2), mat='deckwhite', roof=1); global ROOF, END; END = P[-1]; ROOF = lambda x, zc: float(shy(zc)) + .02 + float(hh(zc)) + .045 * (1 - (x / float(hb(zc))) ** 2)
    # side windows, a hatch, grab rails, non-slip
    for s in (1, -1):
        W = np.array([[(s * (float(hb(zc)) * (1 + .55 * f * .10 + .012) + .010), float(shy(zc)) + .02 + float(hh(zc)) * g, zc) for f, g in ((1.0, .22), (.35, .80))] for zc in np.linspace(-2.05, -.55, 9)]); m.grid(W, flip=s > 0, mat='cabwindow', key='cabwin')
        a = [V(s * float(hb(z)) * .80, ROOF(float(hb(z)) * .80, z), z) for z in (-1.75, -1.1, -.5)]; m.node = 'fittings'; m.tube([a[0], a[0] + Y_ * .05 + V(0, 0, .03), a[1] + Y_ * .055, a[2] + Y_ * .05 - V(0, 0, .03), a[2]], .011, 6, tile='teak'); m.node = 'deck'
    T = At((0, ROOF(0, -1.45) + .012, -1.45), rot('x', -3)); m.box((.56, .04, .56), T, mat='grp', r=.012, faces='+x-x+y+z-z'); m.box((.48, .018, .48), T * At((0, .026, 0)), mat='cabwindow', r=.006, faces='+x-x+y+z-z'); m.node = 'fittings'
    # bow rail, roller with anchor, cleats
    pts = [(-1.15, .985, 0), (-1.2, .97, .52), (-1.9, .97, .56), (-2.7, .96, .60), (-3.3, .95, .64), (-3.75, .92, .68)]; L = []
    for z, f, h in pts: L.append(V(shx(z) * f, shy(z) + .03 + h, z))
    path = [*L, V(.0, float(shy(-4.0)) + .74, -4.08), *[p * [-1, 1, 1] for p in L[::-1]]]; m.tube(smooth(path, 44), .0135, 7, tile='galv')
    for s in (1, -1):
        for z, f in ((-1.9, .97), (-2.7, .96), (-3.3, .95), (-3.75, .92)): b = V(s * shx(z) * f, shy(z) + .02, z); m.tube([b, b + V(0, float(np.interp(z, [-3.75, -1.9], [.69, .57])), 0)], .012, 6, tile='galv'); m.lathe([(.032, 0), (.032, .006), (.016, .012)], At(b), n=8, tile='galv')
        for z, f in ((-3.2, .72), (3.55, .93)): cleat(At((s * shx(z) * f, shy(z) + (.045 if z < 0 else .06), z), rot('y', -s * (20 if z < 0 else 0))))
    y = float(shy(-3.95)); m.box((.12, .03, .62), At((0, y + .055, -3.92)), tile='galv'); m.lathe([(.03, -.04), (.018, 0), (.03, .04)], At((0, y + .09, -4.16), rot('z', 90)), n=10, tile='black'); T = At((0, y + .11, -3.55), rot('x', -92)); m.beam((0, y + .105, -3.50), (0, y + .10, -4.22), .028, .02, tile='galv'); m.sweep([(-.16, y + .02, -4.28), (0, y + .06, -4.20), (.16, y + .02, -4.28)], [(-.05, 0), (.05, 0), (.03, .02), (-.05, 0)], tile='galv'); m.lathe([(0, 0), (.09, 0), (.09, .012), (.07, .10), (.03, .14), (0, .14)], At((0, y + .05, -3.28)), n=12, tile='white', sharp=50) # windlass
    coil(m, (.30, float(shy(-3.2)) + .06, -3.15), .10, 4, .008, 'rope', seed=2)
def cleat(T): [m.lathe([(.013, 0), (.011, .035)], T * At((0, 0, z)), n=6, tile='galv') for z in (-.035, .035)]; m.tube(T.p([(0, .04, -.10), (0, .045, -.04), (0, .045, .04), (0, .04, .10)]), [.006, .010, .010, .006], 6, tile='galv', cap=(True, True))
def cockpit():
    m.node = 'deck'; z0, z1, w = -.30, 3.50, 1.10; m.face(((-w, FL, z1), (2 * w, 0, 0), (0, 0, z0 - z1)), mat='cockpitfloor')
    zz = np.array([-.30, .5, 1.4, 2.4, 3.3, 3.90])
    for s in (1, -1): # side decks with a rounded coaming, and the inside down to the floor
        prof = lambda q: [(shx(q) + .003, shy(q) - .003), (shx(q) - .02, shy(q) + .020), (shx(q) - .06, shy(q) + .035), (w + .07, shy(q) + .055), (w + .02, shy(q) + .05), (w, shy(q) + .015), (w - .01, .62), (w - .03, FL - .005)]; P = np.array([[(s * x, y, q) for x, y in prof(q)] for q in zz]); m.grid(P, flip=s > 0, mat='linergrp'); m.box((.05, .16, 1.5), At((s * (w - .035), .60, 1.75)), mat='teak', r=.01)
    y = float(shy(3.9)); m.face(((w, FL - .01, 3.50), (-2 * w, 0, 0), (0, y - FL + .03, 0)), mat='linergrp'); P = np.array([[(x, y + .02 + d, z) for d, z in ((0, 3.50), (.035, 3.54), (.035, 3.84), (-.022, 3.903))] for x in np.linspace(-1.30, 1.30, 5)]); m.grid(P, flip=True, mat='linergrp')
    # bulkhead to the cabin with its shut door, the wheel's console to starboard
    top = ROOF(0, -.30); e = float(shx(-.3)) - .004; m.poly([(-1.12, FL - .02), (1.12, FL - .02), (1.20, .80), (e, float(shy(-.3)) - .003), (e - .02, float(shy(-.3)) + .030), *[(x, y) for x, y, _ in END[::-1]], (-e + .02, float(shy(-.3)) + .030), (-e, float(shy(-.3)) - .003), (-1.20, .80)], At((0, 0, -.30)), mat='linergrp'); m.box((.60, 1.16, .03), At((-.28, FL + .64, -.283)), mat='louvre', r=.006, faces='+x-x+y+z'); m.box((.70, .03, .62), At((-.28, top + .012, -.56), rot('x', -4)), mat='grp', r=.012); m.box((.70, .05, .05), At((-.28, FL + .025, -.265)), mat='teak', r=.008); m.lathe([(.022, 0), (.022, .008), (.012, .012), (.014, .035), (0, .04)], At((-.03, FL + .66, -.268), rot('x', 90)), n=8, tile='brass')
    p = [(.30, FL - .01), (.30, .98), (.24, 1.12), (.10, 1.26), (-.02, 1.46), (-.30, 1.52), (-.30, FL - .01)]; m.sweep([(.14, 0, 0), (1.09, 0, 0)], p + p[:1], mat='grp', sharp=25, ends=(True, True))
    # seats: helmsman's chair, a bench to port, a bench across the stern
    m.lathe([(.17, 0), (.17, .012), (.045, .03), (.040, .46), (.09, .48)], At((.62, FL, 1.26)), n=12, tile='galv', sharp=50); m.box((.50, .12, .46), At((.62, FL + .55, 1.26)), mat='marinevinyl', r=.04, key='cs'); m.box((.50, .50, .10), At((.62, FL + .86, 1.51), rot('x', 10)), mat='marinevinyl', r=.04, key='cb')
    m.box((.62, .40, .95), At((-.76, FL + .20, 1.02)), mat='grp', r=.02, faces='+x-x+y+z-z'); m.box((.62, .11, .95), At((-.76, FL + .455, 1.02)), mat='marinevinyl', r=.04); m.box((.10, .40, .95), At((-1.03, FL + .70, 1.02), rot('z', 8)), mat='marinevinyl', r=.04)
    m.box((2.14, .40, .52), At((0, FL + .20, 3.22)), mat='grp', r=.02, faces='+x-x+y-z'); [m.box((1.06, .11, .52), At((x, FL + .455, 3.22)), mat='marinevinyl', r=.04, key='ab') for x in (-.54, .54)]; [m.box((1.06, .34, .09), At((x, FL + .66, 3.44), rot('x', 9)), mat='marinevinyl', r=.035, key='abk') for x in (-.54, .54)]
    m.node = 'fittings'; m.box((.50, .30, .30), At((-.55, FL + .15, 2.35), rot('y', 14)), mat='coolbox', r=.02, faces='+x-x+y+z-z'); m.box((.52, .06, .32), At((-.55, FL + .325, 2.35), rot('y', 14)), mat='coolbox', r=.02, lid=1); m.tube(smooth([(-.33, FL + .24, 2.30), (-.36, FL + .40, 2.31), (-.72, FL + .40, 2.40), (-.76, FL + .24, 2.40)], 9), .008, 5, tile='white')
    coil(m, (.80, FL, 2.55), .14, 5, .008, 'rope', seed=7)
WHEEL = At((.62, 1.14, .345), rot('x', -28))
def helm():
    m.node = 'wheel'; m.origin['wheel'] = WHEEL.t; T = WHEEL; m.torus(.185, .014, T * At((0, 0, 0), rot('x', 90)), 28, 8, tile='rubber'); m.lathe([(.05, -.02), (.05, .004), (.04, .014), (0, .018)], T * At((0, 0, -.005), rot('x', 90)), n=12, tile='black', sharp=40); [m.beam(T.p(rot('z', a) @ V(.04, 0, -.008)), T.p(rot('z', a) @ V(.182, 0, 0)), .034, .005, up=T.R[:, 2], tile='galv', r=.0015) for a in (90, 210, 330)]
    m.node = 'fittings'; m.lathe([(.034, -.14), (.028, -.02)], T * At((0, 0, 0), rot('x', 90)), n=10, tile='black'); F = At((.62, 1.366, .046), rot('x', -31)); m.box((.80, .19, .014), F * At((0, 0, .0)), mat='woodpanel', r=.004)
    for x, r, f in ((-.29, .046, 0), (-.18, .046, 1), (0, .062, 3), (.18, .046, 4), (.29, .046, 2)): dial(m, F * At((x, .016, .007)), r, f, dens=2.6)
    for i in range(6): m.lathe([(.011, 0), (.011, .006), (.005, .008), (.0045, .024), (0, .026)], F * At((-.085 + i * .034, -.074, .007), rot('x', 90 + (16 if i % 2 else -16))), n=6, tile='galv')
    m.lathe([(.062, 0), (.064, .02), (.056, .032), (.050, .052)], At((.62, 1.51, -.12)), n=14, tile='black', sharp=60); m.disc(At((.62, 1.562, -.12), rot('x', -90)), .050, 14, mat='dial', face=9, dens=2.2); B = At((.985, 1.12, .26)); m.box((.085, .10, .14), B, tile='black', r=.014); [(m.tube([B.t + V(x, .04, 0), B.t + V(x, .04, 0) + rot('x', a) @ V(0, .17, 0)], .008, 6, tile='galv'), m.lathe([(0, -.02), (.017, -.01), (.017, .01), (0, .02)], At(B.t + V(x, .04, 0) + rot('x', a) @ V(0, .17, 0)), n=8, tile='red' if x > 0 else 'black')) for x, a in ((-.02, 10), (.02, -8))]
    T = At((.28, 1.585, -.14), rot('y', 18)); m.box((.24, .07, .18), T, mat='wireless', r=.008, dens=1.4)
def screen():
    """windscreen: three panes in front, one at each side, in an aluminium frame, leaning back"""
    P = [V(1.20, float(shy(.55)) + .06, .62), V(1.09, 1.60, -.26), V(.42, 1.63, -.62), V(-.42, 1.63, -.62), V(-1.09, 1.60, -.26), V(-1.20, float(shy(.55)) + .06, .62)]; Q = [V(1.13, 1.32, .72), V(.99, 2.14, .14), V(.39, 2.16, -.14), V(-.39, 2.16, -.14), V(-.99, 2.14, .14), V(-1.13, 1.32, .72)]
    for i in range(5):
        m.node, m.sheet = 'glass', 'glass'; a, b, c, d = P[i], P[i + 1], Q[i + 1], Q[i]; n = unit(np.cross(b - a, d - a)); m.grid(np.array([[a, d], [b, c]]), mat='glass'); m.node, m.sheet = 'fittings', 'a'
    for L in (P, Q): m.tube(L, .016, 6, tile='galv', cap=(True, True))
    for a, b in zip(P, Q): m.tube([a, b], .014, 6, tile='galv')
def arch():
    flood(m, At((0, 2.47, 1.80), rot('x', 78)), 'lamp_deck', .62, 'white')
    m.node = 'fittings'; z = 2.02; L = [(1.30, .98, z + .10), (1.24, 1.7, z), (1.12, 2.28, z - .10), (.92, 2.48, z - .14), (.45, 2.55, z - .15), (0, 2.56, z - .15)]; path = smooth([*L, *[(-x, y, q) for x, y, q in L[-2::-1]]], 25); m.sweep(path, [(-.17, -.022), (.17, -.022), (.19, 0), (.16, .028), (-.16, .028), (-.19, 0), (-.17, -.022)], ups=unit(path - V(0, 1.2, z)), mat='grp', sharp=40)
    for x, L in ((-.75, 2.2), (.70, 1.0)): b = V(x, 2.52, z - .13); m.lathe([(.022, 0), (.022, .05), (.012, .08), (.010, .16)], At(b), n=8, tile='white', sharp=60); m.tube([b + Y_ * .14, b + V(0, L * .5, .06), b + V(0, L, .20)], [.0065, .005, .0028], 5, tile='white')
    m.lathe([(0, 0), (.24, 0), (.27, .03), (.27, .09), (.22, .16), (.10, .195), (0, .20)], At((0, 2.60, z - .15)), n=18, mat='raft', sharp=60); lamp(m, 'lamp_mast', V(.36, 2.67, z - .15), small=True, tile='white'); lamp(m, 'lamp_stern', V(0, 1.10, 3.86), small=True, tile='white'); m.tube([(0, .95, 3.86), (0, 1.04, 3.86)], .010, 6, tile='galv')
    for s, n in ((-1, 'lamp_port'), (1, 'lamp_starboard')): q = V(s * float(shx(-2.9)) * .80, float(shy(-2.9)) + .13, -2.9); lamp(m, n, q, small=True, tile='galv')
    m.lathe([(0, -.98), (.045, -.96), (.055, -.80), (.055, .80), (.045, .96), (0, .98)], At((0, 2.45, z + .12), rot('z', 90)), n=10, mat='canvasroll', sharp=60) # the awning, rolled up
    m.lathe([(0, 0), (.02, 0), (.02, .03), (.012, .04), (.012, .16), (.04, .24), (.038, .242)], At((-.36, ROOF(.36, -.8) + .04, -.72), rot('x', -90)), n=9, tile='galv', sharp=50); m.disc(At((-.36, ROOF(.36, -.8) + .04, -.958), rot('y', 180)), .037, 9, tile='black')
def fenders(): m.node = 'fittings'; [fender(m, At(side(z, .97) * [s, 1, 1] + V(s * .125, .05, 0)), .74) for s, z in ((1, -.9), (1, 1.5), (-1, -.2), (-1, 2.4))]
def build():
    for f in (hull, deck, cockpit, helm, screen, arch, drive, fenders): f()
def setup(k): k.MARKS.clear(); k.SHEER = lambda z: shy(z).astype(np.float32); k.HULLWORDS[:] = [('K 2208', -3.03, .84, .13)]; k.STERNWORDS[:] = [('LADY JUNE', 0, .60, .17)]
def data():
    P = np.concatenate([c.P for c in m.charts]); s = lambda *p: [round(float(x), 3) for x in p]
    def half(q): c = side(q, 0.); y = np.linspace(0, 1, 200); a, b = float(keel(q)), float(c[1]); return float(c[0]) * (-a / (b - a)) ** (1 / 1.08) if b > 0 > a else float(np.interp(0, side(np.full(200, q), y)[:, 1], side(np.full(200, q), y)[:, 0])) if a <= 0 else 0.
    z = [-2.88, -2.6, -2.2, -1.7, -1.1, -.4, .6, 1.8, 3.0, 3.9]; ys = np.linspace(-.52, 0, 40); vol = 0.
    for q in np.linspace(-2.9, 3.9, 120): a, b = float(keel(q)), float(side(q, 0.)[1]); c = float(side(q, 0.)[0]); w = np.where(ys < a, 0, np.where(ys < b, c * np.clip((ys - a) / (b - a), 0, 1) ** (1 / 1.08), c + .02)); vol += 2 * w.sum() * (ys[1] - ys[0]) * 6.8 / 119
    return dict(size=[round(float(np.ptp(P[:, k])), 2) for k in range(3)], hull=dict(length=8.0, beam=2.82, draft=.52, mass=round(vol * 1025 / 50) * 50, freeboard=.95, outline=[[q, round(half(q), 3)] for q in z]), points=dict(helm_stand=s(.62, FL, .72), helm_eye=s(.62, FL + 1.62, .70), seats=[s(.62, FL + .61, 1.24, 0), s(-.74, FL + .51, 1.02, 90), s(-.5, FL + .51, 3.18, 0), s(.5, FL + .51, 3.18, 0)], propeller=s(0, -.74, 4.40), exhaust=s(.45, .02, 3.95), bow=s(0, 1.45, -4.1), stern=s(0, .97, 3.9), ladder=s(.77, .1, 4.4), cam_dash=s(.2, 1.72, -.05), cam_mast=s(0, 2.95, 1.75), cam_deck=s(-.7, 1.75, 2.9), lamp_port=s(-float(shx(-2.9)) * .80, float(shy(-2.9)) + .13, -2.9), lamp_starboard=s(float(shx(-2.9)) * .80, float(shy(-2.9)) + .13, -2.9), lamp_stern=s(0, 1.10, 3.86), lamp_mast=s(.36, 2.67, 1.87), lamp_deck=s(0, 2.40, 1.82)), steering=dict(at=s(*WHEEL.t), axis=[round(float(x), 4) for x in WHEEL.R[:, 2]], radius=.185), outboard=dict(node='outboard', at=s(0, -.20, 4.02), axis=[0, 1, 0], turn=30), kw=150, knots=28)
if __name__ == '__main__': build(); d = data(); print({n: m.tris(n) for n in dict.fromkeys(c.node for c in m.charts)}, m.tris(), d['hull']); glb(m, sys.argv[1] + '/raw.glb')
