# boat_rescue: an open rigid inflatable of 6.6 m, about 1984: orange tubes on a deep-V hull of glass fibre, console with wheel and throttle, two saddle seats behind each other, a frame with the blue lamp,
# aerial and a rolled air bag that rights her, one outboard of 90 hp. A working boat of no service in particular: "RESCUE" and a number are all that is written on it.
import sys
from kit import *
from motor import outboard
from parts import coil, dial, flood, lamp
R = np.random.default_rng(84); PAD = 3; D = .20 # the deck
m = Model(4, tiles=dict(rope=dict(u=.7, v=.05, dens=1.6, sheet='a', mat='rope', par=dict(color='#c9c3b0')), ropeorange=dict(u=.7, v=.05, dens=1.6, sheet='a', mat='rope', par=dict(color='#c06a2c')), galv=dict(u=.6, v=.4, dens=.8, sheet='a', mat='steelpipe'), black=dict(u=.4, v=.3, dens=.8, sheet='a', mat='plastic', par=dict(color='#1c1d1e')), rubber=dict(u=.4, v=.3, dens=.8, sheet='a', mat='rubber'), red=dict(u=.25, v=.25, dens=.8, sheet='a', mat='plastic', par=dict(color='#a32a1c')), white=dict(u=.35, v=.3, dens=.8, sheet='a', mat='plastic', par=dict(color='#c8c5b8')), brass=dict(u=.2, v=.2, dens=.8, sheet='a', mat='brass'), orange=dict(u=.35, v=.3, dens=.8, sheet='a', mat='plastic', par=dict(color='#c8551f'))))
S, Y_ = m.since, V(0, 1, 0)
keel, chx, chy = pchip([-3.02, -2.95, -2.7, -2.3, -1.6, -.8, 2.65], [.52, .36, .08, -.17, -.34, -.40, -.40]), pchip([-3.02, -2.95, -2.6, -2.0, -1.2, -.4, 2.65], [.03, .12, .42, .71, .88, .93, .93]), pchip([-3.02, -2.95, -2.6, -2.0, -1.2, 0, 2.65], [.54, .46, .31, .13, .02, -.05, -.05])
top = lambda z: float(np.interp(z, [-3.02, -2.6, -2.0, -1.2, 2.65], [.62, .50, .36, .27, .24])) # where the tube sits on it
# the tube: middle line of the starboard side from the cone aft to the stem, and how thick it is there
LINE = smooth([(1.00, .37, 3.26), (1.01, .37, 2.95), (1.02, .37, 2.6), (1.025, .37, 1.6), (1.025, .375, .4), (1.02, .40, -.7), (.94, .47, -1.55), (.74, .585, -2.25), (.42, .70, -2.74), (.15, .755, -2.93), (0, .765, -2.965)], 45); LEN = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(LINE, axis=0), axis=1))]); RAD = np.interp(LINE[:, 2], [-3, -2, -1, 2.55, 2.62, 3.0, 3.26], [.225, .235, .25, .25, .245, .16, .085])
def frames(side):
    """middle line, outward and upward direction of a tube"""
    P = LINE * [side, 1, 1]; d = unit(np.gradient(P, axis=0)); d[-1] = (-side, 0, 0); O = unit(np.cross(d, Y_) * side); return P, O, unit(np.cross(O, d) * side)
def on_tube(side, l, a, out=0.):
    """a point on the tube: l metres from its stern end, a degrees up from outside; with its normal and the way along"""
    P, O, U = frames(side); f = lambda A: np.array([np.interp(l, LEN, A[:, k]) for k in range(3)]); r = np.interp(l, LEN, RAD) + out; c, o, u = f(P), unit(f(O)), unit(f(U)); n = o * math.cos(math.radians(a)) + u * math.sin(math.radians(a)); return c + n * r, n, unit(np.cross(u, o) * -side) * -1
def tubes():
    m.node = 'hull'; th = np.radians(np.linspace(-100, 260, 17))
    for side in (1, -1):
        P, O, U = frames(side); n = np.cos(th)[None, :, None] * O[:, None] + np.sin(th)[None, :, None] * U[:, None]; Q = P[:, None] + n * RAD[:, None, None]; A = np.stack(np.meshgrid(LEN, np.degrees(th), indexing='ij'), 2); m.grid(Q, np.stack(np.meshgrid(LEN, (th - th[0]) * .25, indexing='ij'), 2), N=n, flip=side < 0, mat='hypalon', side=side, A=A); m.disc(At(P[0], frame((0, 0, 1))), RAD[0], 12, mat='hypalon', dens=.6)
        m.lathe([(RAD[0] * 1.03, -.03), (RAD[0] * 1.08, .0), (RAD[0] * 1.02, .02), (RAD[0] * .6, .025), (0, .03)], At(P[0], rot('x', 90)), n=12, tile='rubber')
        # rubbing strake, life line with its patches, handles, valves
        ls = np.linspace(.45, LEN[-1], 26); q = np.array([on_tube(side, l, -30)[0] for l in ls]); w = np.array([on_tube(side, l, -30)[1] for l in ls]); m.sweep(q - w * .006, [(-.045, 0), (.045, 0), (.034, .028), (0, .036), (-.034, .028), (-.045, 0)], ups=w, mat='strakerubber', sharp=60, ends=(True, True))
        k = np.arange(.75, LEN[-1] - .1, .62)
        for a, b in zip(k, k[1:]):
            t = np.linspace(0, 1, 7); m.tube([on_tube(side, a + (b - a) * x, 47 - 34 * x * (1 - x), .014)[0] for x in t], .0065, 4, tile='rope')
        for l in k: p, n, d = on_tube(side, l, 47); m.box((.07, .11, .010), At(p + n * .003, frame(n, np.cross(n, d))), mat='patch', r=.004, faces='+x-x+y-y+z', key='patch'); m.torus(.019, .006, At(p + n * .016, frame(d, n) @ rot('x', 90)), 8, 4, tile='galv')
        for l in (1.6, 3.05, 4.4): # handles to hold on to
            p, n, d = on_tube(side, l, 118); T = At(p, frame(n, np.cross(n, d))); m.box((.26, .06, .008), T * At((0, 0, .003)), mat='patch', r=.003, faces='+x-x+y-y+z', key='pad'); m.tube(T.p([(-.10, 0, .004), (-.085, 0, .035), (-.05, 0, .05), (.05, 0, .05), (.085, 0, .035), (.10, 0, .004)]), .012, 6, tile='rubber')
        for l in (.95, 3.6, 5.6): p, n, d = on_tube(side, l, 148); m.lathe([(.033, 0), (.033, .008), (.020, .012), (.018, .018), (0, .019)], At(p, frame(n) @ rot('x', 90)), n=10, tile='black')
def hull():
    m.node = 'hull'; z = np.r_[2.65, 2.2, 1.6, .9, .2, -.4, -1.0, -1.5, -1.95, -2.3, -2.6, -2.8, -2.95, -3.02]; k = keel(z), chx(z), chy(z); f = np.array([0, .33, .36, .68, .71, 1.]); drop = np.array([0, 0, .022, .0, .022, 0])
    P = np.stack([np.stack([k[1] * x, k[0] + (k[2] - k[0]) * x ** 1.06 - drop[i] * np.clip((z + 2.9) / .8, 0, 1), z], 1) for i, x in enumerate(f)], 1); lip = np.stack([k[1] + .035 * np.clip((z + 2.9) / .6, 0, 1), k[2] + .012, z], 1); side = np.stack([k[1] + .03, [top(q) for q in z], z], 1); q = len(m.charts)
    m.grid(P, flip=False, mat='hullgrp', dens=.55); m.grid(np.stack([P[:, -1], lip], 1), mat='hullgrp', dens=.55); m.grid(np.stack([lip, side], 1), mat='hullgrp', dens=.8); m.mirror(S(q))
    y = lambda x: -.40 + .35 * abs(x) / .93; m.poly([(-.82, .60), (-.96, .40), (-.965, -.045), (-.93, -.078), (0, -.425), (.93, -.078), (.965, -.045), (.96, .40), (.82, .60)], At((0, 0, 2.65)), mat='transomgrp') # transom, outside
    m.box((.40, .62, .035), At((0, .16, 2.668)), mat='pad', r=.006, faces='+x-x+y-y+z')
def deck():
    m.node = 'deck'; zz = np.array([2.60, 1.6, .6, -.4, -1.2, -1.7, -2.1]); w = np.array([min(float(chx(z)) + .02, .92) for z in zz]); m.grid(np.stack([np.stack([-w, np.full(7, D), zz], 1), np.stack([w, np.full(7, D), zz], 1)], 0), np.stack([np.stack([zz + 2.2, 0 * zz], 1), np.stack([zz + 2.2, 1.9 + 0 * zz], 1)], 0) * 1., mat='deckgrp', flip=False)
    zi = np.array([2.60, 1.6, .6, -.4, -1.2, -1.7, -2.1, -2.45]); q = np.array([[(float(chx(z)) + .015, D - .02, z), (float(chx(z)) + .025, top(z) + .10, z)] for z in zi]); [m.grid(q * [s, 1, 1], flip=s > 0, mat='transomgrp', inside=1, dens=.5) for s in (1, -1)] # the hull from inside, up to the tube
    # inside of the transom, top of it; the locker in the bow
    m.poly([(-.82, .60), (-.96, .40), (-.96, D - .02), (.96, D - .02), (.96, .40), (.82, .60)], At((0, 0, 2.60)), flip=True, mat='transomgrp', inside=1); m.box((1.72, .03, .06), At((0, .605, 2.625)), mat='pad', r=.008)
    b = [(-.60, -2.0), (.60, -2.0), (.50, -2.35), (.25, -2.72), (-.25, -2.72), (-.50, -2.35)]; y = .60; m.poly([(x, z) for x, z in b][::-1], At((0, y, 0), rot('x', 90)), flip=True, mat='grp', lid=1); m.face(((-.62, D - .02, -2.0), (1.24, 0, 0), (0, y - D + .02, 0)), mat='grp'); m.box((.42, .30, .012), At((0, D + .19, -1.994)), mat='grp', r=.004, faces='+x-x+y-y+z', lid=1); m.box((.05, .02, .02), At((0, D + .31, -1.98)), tile='black')
    m.node = 'fittings'; c = V(0, y, -2.40); m.lathe([(.055, 0), (.055, .012), (.030, .02), (.030, .15), (.045, .165), (.045, .18), (0, .19)], At(c), n=12, tile='galv', sharp=40); m.tube([c + V(-.10, .11, 0), c + V(.10, .11, 0)], .013, 7, tile='galv', cap=(True, True)); coil(m, c + V(.20, .005, .16), .13, 4, .009, 'rope', seed=3)
    th = np.linspace(0, 3 * 2 * np.pi, 20); m.tube(np.stack([c[0] + np.cos(th) * .040, c[1] + .05 + th / (2 * np.pi) * .019, c[2] + np.sin(th) * .040], 1), .009, 5, tile='rope')
    for s in (-1, 1): m.box((.012, .10, .012), At((s * .60, D + .20, -1.99)), tile='galv', r=0)
def console():
    m.node = 'deck'; prof = [(.10, 0), (.03, .60), (.12, .90), (.20, .985), (.32, 1.0), (.60, .80), (.62, .72), (.60, 0)]; prof = [(-z, y) for z, y in prof]; w = .32 # seen from starboard: bow to the right
    q = np.array(prof); k = len(m.charts); m.sweep([(-w, D, 0), (w, D, 0)], [(-a, b) for a, b in prof[::-1]] + [(-prof[-1][0], prof[-1][1])], mat='grp', sharp=28, ends=(True, True), console=1)
    m.node = 'fittings'; T = At((0, D + .905, .455), rot('x', -90 + 35.5)); F = At(T.t, rot('x', -54.5)) # the sloping dash: its normal looks up and aft
    m.box((.54, .26, .02), F * At((0, .0, .004)), mat='panel', r=.006)
    for i, (x, y, r, f) in enumerate(((-.19, .055, .046, 3), (-.085, .055, .046, 4), (.19, .055, .046, 1))): dial(m, F * At((x, y, .015)), r, f, dens=2.6)
    for i in range(5): x = -.21 + i * .036; m.lathe([(.011, 0), (.011, .006), (.005, .008), (.0045, .024), (0, .026)], F * At((x, -.055, .014), rot('x', 90 + (16 if i % 2 else -16))), n=6, tile='galv')
    m.lathe([(.016, 0), (.016, .010), (.010, .012), (0, .013)], F * At((.17, -.05, .014), rot('x', 90)), n=8, tile='red'); m.tube(F.p([(.17, -.05, .028), (.20, -.10, .05), (.23, -.17, .02), (.20, -.22, -.02)]), .004, 4, tile='red') # the cord that stops the engine
    c = V(0, D + 1.0, .24); m.lathe([(.062, 0), (.064, .02), (.056, .032), (.050, .052)], At(c), n=14, tile='black', sharp=60); m.disc(At(c + [0, .052, 0], rot('x', -90)), .050, 14, mat='dial', face=9, dens=2.2); m.tube([c + V(-.055, .03, 0), c + V(-.050, .075, .0), c + V(0, .092, 0), c + V(.050, .075, 0), c + V(.055, .03, 0)], .005, 5, tile='black') # compass
    # wireless under the dash to port, throttle to starboard
    m.box((.20, .075, .16), At((-.20, D + .70, .66)), mat='wireless', r=.008, dens=1.4); m.box((.05, .11, .032), At((-.335, D + .78, .50), rot('z', 6)), tile='black', r=.01); m.tube(smooth([(-.335, D + .72, .50), (-.35, D + .60, .55), (-.30, D + .58, .62), (-.24, D + .67, .67)], 9), .004, 4, tile='black')
    B = At((w + .045, D + .84, .42)); m.box((.085, .13, .15), B, tile='black', r=.014); a = rot('x', 24) @ V(0, .20, 0); m.tube([B.t + V(.03, .04, 0), B.t + V(.03, .04, 0) + a * .8, B.t + V(.03, .04, 0) + a], [.011, .010, .010], 7, tile='galv'); m.lathe([(0, -.05), (.018, -.045), (.020, .03), (0, .05)], At(B.t + V(.005, .04, 0) + a, rot('z', 90)), n=8, tile='black')
    # screen and the pipe round it
    m.tube(smooth([(-w - .03, D + .45, .20), (-w - .03, D + .98, .13), (-w + .02, D + 1.20, .06), (-w + .10, D + 1.25, .045), (w - .10, D + 1.25, .045), (w - .02, D + 1.20, .06), (w + .03, D + .98, .13), (w + .03, D + .45, .20)], 26), .0125, 7, tile='galv'); m.node, m.sheet = 'glass', 'glass'; m.face(((w - .02, D + .93, .135), (-2 * w + .04, 0, 0), (0, .29, -.085)), mat='glass'); m.node, m.sheet = 'fittings', 'a'
    m.tube(smooth([(-w - .0, D + .52, .62), (-w - .045, D + .60, .66), (-w - .045, D + .80, .62), (-w, D + .86, .56)], 9), .0125, 7, tile='galv')
WHEEL = At((0, D + .93, .735), rot('x', -35))
def wheel():
    m.node = 'wheel'; m.origin['wheel'] = WHEEL.t; T = WHEEL; m.torus(.175, .0135, T * At((0, 0, 0), rot('x', 90)), 28, 8, tile='rubber'); m.lathe([(.045, -.02), (.045, .004), (.036, .014), (0, .017)], T * At((0, 0, -.005), rot('x', 90)), n=12, tile='black', sharp=40)
    for a in (90, 210, 330): d = rot('z', a) @ V(1, 0, 0); m.beam(T.p(d * .035 + [0, 0, -.008]), T.p(d * .172 + [0, 0, .0]), .030, .005, up=T.R[:, 2], tile='galv', r=.0015)
    m.node = 'fittings'; m.lathe([(.032, -.13), (.028, -.02)], T * At((0, 0, 0), rot('x', 90)), n=10, tile='black')
def seats():
    m.node = 'deck'
    for i, z in enumerate((1.37, 2.0)):
        m.box((.26, .60, .50), At((0, D + .29, z)), mat='grp', r=.03, faces='+x-x+y+z-z', key='pod'); m.box((.34, .15, .58), At((0, D + .66, z)), mat='saddle', r=.045, key='saddle'); m.box((.30, .24, .09), At((0, D + .83, z + .27), rot('x', 10)), mat='saddle', r=.035, faces='+x-x+y+z-z', key='saddleback'); m.box((.30, .03, .54), At((0, D + .015, z)), mat='grp', r=.01, faces='+x-x+y+z-z', key='podfoot')
        m.node = 'fittings'; m.tube(smooth([(-.13, D + .74, z + .335), (-.13, D + .98, z + .36), (-.06, D + 1.03, z + .37), (.06, D + 1.03, z + .37), (.13, D + .98, z + .36), (.13, D + .74, z + .335)], 14), .0115, 6, tile='galv'); m.node = 'deck'
def frame_():
    """the arch aft: lamp, aerial, the rolled bag that turns her up again"""
    m.node = 'fittings'; H = 2.08
    for z, y in ((2.36, H), (2.58, H - .04)): m.tube(smooth([(-.80, .52, z), (-.79, 1.2, z - .02), (-.72, y - .22, z - .05), (-.58, y - .03, z - .06), (-.40, y, z - .06), (.40, y, z - .06), (.58, y - .03, z - .06), (.72, y - .22, z - .05), (.79, 1.2, z - .02), (.80, .52, z)], 24), .021, 8, tile='galv')
    for s in (-1, 1):
        for y in (.95, 1.55): x = s * float(np.interp(y, [.5, 1.2, 1.86], [.80, .79, .72])); m.tube([(x, y, 2.33), (x, y, 2.55)], .013, 6, tile='galv')
        for z in (2.36, 2.58): m.lathe([(.05, 0), (.05, .01), (.027, .016), (.027, .04)], At((s * .80, .50, z)), n=10, tile='galv', sharp=50); m.box((.12, .30, .10), At((s * .80, .36, z)), mat='grp', r=.02, faces='+x-x+y+z-z', key='foot')
        m.tube([(s * .5, H, 2.30), (s * .5, H - .04, 2.52)], .013, 6, tile='galv')
    c = V(0, H + .13, 2.42); m.lathe([(0, -.56), (.085, -.545), (.125, -.50), (.135, -.40), (.14, .0), (.135, .40), (.125, .50), (.085, .545), (0, .56)], At(c, rot('z', 90)), n=12, mat='airbag', sharp=60)
    for x in (-.42, -.14, .14, .42): m.lathe([(.143, -.022), (.146, -.018), (.146, .018), (.143, .022)], At(c + [x, 0, 0], rot('z', 90)), n=14, tile='black')
    b = V(.0, H + .02, 2.14); m.box((.16, .02, .16), At(b), tile='galv'); m.lathe([(.075, 0), (.075, .02), (.066, .03)], At(b + Y_ * .01), n=14, tile='black', sharp=40); m.node, m.sheet = 'lamp_blue', 'lamp'; m.lathe([(.064, .03), (.064, .10), (.056, .125), (.035, .142), (0, .147)], At(b + Y_ * .01), n=14, mat='lens', color='#1c4fae', sharp=60); m.node, m.sheet = 'fittings', 'a'; 
    m.beam(b + V(0, 0, .0), (0, H - .005, 2.30), .05, .012, tile='galv')
    for x, L in ((-.62, 1.9), (.62, .75)): p = V(x, H - .06, 2.31); m.lathe([(.022, 0), (.022, .05), (.012, .08), (.010, .16)], At(p), n=8, tile='black', sharp=60); m.tube([p + Y_ * .14, p + V(0, L * .5, .03), p + V(0, L, .12)], [.0065, .005, .0028], 5, tile='white')
    lamp(m, 'lamp_port', V(-.76, 1.66, 2.22), small=True, tile='black'); lamp(m, 'lamp_starboard', V(.76, 1.66, 2.22), small=True, tile='black'); lamp(m, 'lamp_stern', V(.30, H - .13, 2.62), small=True, tile='black'); flood(m, At((-.34, H - .15, 2.20), rot('y', 180) @ rot('x', 8)), 'lamp_search', .72, 'black')
    for s in (-1, 1): m.box((.02, .05, .12), At((s * .755, 1.60, 2.28)), tile='galv', r=0)
def gear():
    """what lies in her: paddles, throw line, first aid box, tank, boathook"""
    m.node = 'fittings'
    for s in (-1, 1):
        a, na, _ = on_tube(s, 2.4, 165, .03); b, nb, _ = on_tube(s, 3.8, 165, .03); d = unit(b - a); m.tube([a, a + (b - a) * .72], .016, 7, tile='orange', cap=(True, False)); q = a + (b - a) * .70; T = At(q, frame(d, na)); P = np.array([[T.p((x * w, .010 * u, z)) for x in (-1, 1)] for z, w, u in ((0, .018, 1), (.08, .06, 1), (.20, .085, 1), (.38, .085, 1), (.45, .07, 1))]); m.grid(P, tile='orange'); m.grid(P - na * .014, flip=True, tile='orange'); m.lathe([(0, -.05), (.018, -.045), (.018, .045), (0, .05)], At(a, frame(np.cross(d, na)) @ rot('x', 90)), n=7, tile='black')
        for t in (.12, .60): c, n, _ = on_tube(s, 2.4 + 1.4 * t, 165, .012); m.box((.05, .075, .035), At(c + n * .015, frame(n, np.cross(n, d))), tile='rubber', r=.006)
    m.box((.34, .24, .20), At((-.52, D + .12, .38), rot('y', 3)), mat='firstaid', r=.02, dens=1.2); m.box((.10, .02, .03), At((-.52, D + .25, .38), rot('y', 3)), tile='black', r=.005)
    q = V(.53, D, 2.25); m.box((.26, .30, .42), At(q + [0, .15, 0], rot('y', -4)), mat='fueltank', r=.035, faces='+x-x+y+z-z'); m.lathe([(.035, 0), (.035, .03), (0, .034)], At(q + [.03, .30, -.12]), n=9, tile='black'); m.tube(smooth([q + V(-.05, .31, .12), q + V(-.10, .36, .22), (.25, .66, 2.62), (.10, .70, 2.80)], 12), .008, 5, tile='rubber')
    c = V(-.50, D, 2.10); m.lathe([(0, .0), (.085, .0), (.095, .04), (.095, .20), (.07, .25), (.02, .27)], At(c), n=12, mat='throwbag', sharp=70); coil(m, c + V(0, .24, 0), .045, 2, .007, 'ropeorange', seed=8)
    coil(m, V(-.45, D, -1.15), .17, 4, .010, 'rope', seed=6); m.torus(.032, .009, At((0, .33, -2.975), rot('x', 60)), 10, 5, tile='galv')
    m.lathe([(0, 0), (.05, 0), (.055, .02), (.055, .30), (.04, .345), (.018, .36), (.018, .40), (0, .40)], At((-.40, D + .02, .70)), n=12, tile='red', sharp=50)
AXIS = V(0, .60, 2.83)
def motor(): m.node = 'outboard'; m.origin['outboard'] = AXIS; outboard(m, At(AXIS), 1., .96, '#34383b', '#b9542a', '90')
def build():
    for f in (tubes, hull, deck, console, wheel, seats, frame_, gear, motor): f()
def setup(k): k.MARKS.clear(); k.TUBEWORDS[:] = [('RESCUE', 3.05, 9, .19), ('07', 5.02, 10, .17)]
def data():
    P = np.concatenate([c.P for c in m.charts]); s = lambda *p: [round(float(x), 3) for x in p]; z = [-2.62, -2.3, -1.9, -1.4, -.8, 0, .8, 1.6, 2.2, 2.65]
    def half(q): x = np.linspace(0, 1, 60); y = keel(q) + (chy(q) - keel(q)) * x; i = np.argmax(y > 0); return float(chx(q)) * (x[i] if y.max() > 0 else 1.)
    return dict(size=[round(float(np.ptp(P[:, k])), 2) for k in range(3)], hull=dict(length=6.55, beam=2.55, draft=.40, mass=1400, freeboard=.42, outline=[[q, round(half(q), 3)] for q in z]), points=dict(helm_stand=s(0, D, .95), helm_eye=s(0, D + 1.62, .93), seats=[s(0, D + .735, 1.37, 0), s(0, D + .735, 2.0, 0), s(.93, .61, -.6, 270), s(-.93, .61, -.6, 90), s(.93, .61, .5, 270), s(-.93, .61, .5, 90)], propeller=s(0, AXIS[1] - .96 - .185, AXIS[2] + .43), exhaust=s(0, AXIS[1] - .96, AXIS[2] + .40), bow=s(0, .99, -3.19), stern=s(0, .62, 2.68), ladder=s(1.30, 0, 1.9), cam_dash=s(.18, D + 1.12, .20), cam_mast=s(0, 2.02, 2.05), cam_deck=s(-.45, 1.25, -1.7), lamp_port=s(-.76, 1.66, 2.22), lamp_starboard=s(.76, 1.66, 2.22), lamp_stern=s(.30, 1.95, 2.62), lamp_blue=s(0, 2.19, 2.14), lamp_search=s(-.34, 1.93, 2.15)), steering=dict(at=s(*WHEEL.t), axis=[round(float(x), 4) for x in WHEEL.R[:, 2]], radius=.175), outboard=dict(node='outboard', at=s(*AXIS), axis=[0, 1, 0], turn=32), kw=66, knots=32)
if __name__ == '__main__': build(); print({n: m.tris(n) for n in dict.fromkeys(c.node for c in m.charts)}, m.tris()); glb(m, sys.argv[1] + '/raw.glb')
