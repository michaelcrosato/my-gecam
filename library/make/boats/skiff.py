# boat_skiff: a riveted aluminium boat of 4.3 m as they lie on every lake and in every swamp, about 1975: three box benches, slats on the bottom, oars, bucket, can of petrol, an outboard of 20 hp with a tiller.
import sys
from kit import *
from hull import Hull
from motor import outboard
from parts import coil, lamp
R = np.random.default_rng(14); PAD = 3
GUN = (.66, .43, .47) # height of the gunwale at stem, middle, transom
H = Hull(stem=[(-.13, -1.20), (-.115, -1.45), (-.05, -1.66), (.10, -1.85), (.35, -2.02), (.66, -2.14), (.8, -2.18)], stern=[(-.15, 2.08), (0, 2.095), (.5, 2.15), (.8, 2.18)],
    main=[(-.15, .02), (-.140, .22), (-.120, .43), (-.085, .575), (-.03, .645), (.08, .70), (.25, .755), (.45, .80), (.8, .84)], transom=[(-.145, .02), (-.135, .28), (-.11, .47), (-.06, .56), (.05, .61), (.25, .655), (.5, .70), (.8, .73)],
    entry=[(-.13, 1.5), (0, 1.9), (.3, 1.95), (.7, 1.8)], fine=[(-.13, 1.5), (0, 1.7), (.3, 2.1), (.7, 2.4)], run=[(-.15, 1.6), (.5, 1.8)], runp=[(-.15, 2.), (.5, 2.)], deck=GUN, rail=GUN, keel=(-.125, -.146, -.143), low=.58, half0=.012, bend=(2.2, 2.0))
SKIN = .006; FLOOR = -.070
m = Model(5, tiles=dict(rope=dict(u=.7, v=.05, dens=1.4, sheet='a', mat='rope', par=dict(color='#a89c7e')), ropeorange=dict(u=.7, v=.05, dens=1.4, sheet='a', mat='rope', par=dict(color='#b8662c')), galv=dict(u=.5, v=.35, dens=.8, sheet='a', mat='galv'), black=dict(u=.4, v=.3, dens=.8, sheet='a', mat='plastic', par=dict(color='#1c1d1e')), rubber=dict(u=.4, v=.3, dens=.8, sheet='a', mat='rubber'), tin=dict(u=.6, v=.4, dens=.9, sheet='a', mat='tinpart'), blue=dict(u=.4, v=.4, dens=.8, sheet='a', mat='plastic', par=dict(color='#2f5a7c')), iron=dict(u=.4, v=.3, dens=.8, sheet='a', mat='rusty')))
S, Y_ = m.since, V(0, 1, 0)
RIBS = np.array([-1.35, -.98, -.45, -.05, .35 - .32, .72, 1.12, 1.78]); BENCH = (1.52, .33, -.92)
def shell():
    t = np.r_[0, .012, .03, .055, .09, .13, .18, .24, .31, .39, .48, .58, .68, .78, .88, 1]; hs = H.heights(13); P = H.surface(hs, t); N = H.normals(P); P[0, :, 0] = P[:, 0, 0] = 0; g = np.array([np.linalg.norm(np.diff(P[8, :, :], axis=0), axis=1)]).cumsum(); A = np.stack([P[..., 2], np.tile(np.r_[0, g], (len(t), 1))], 2); m.node = 'hull'
    for side in (1, -1): m.grid(P * [side, 1, 1], N=N * [side, 1, 1], flip=side > 0, mat='tinout', side=side, A=A)
    m.node = 'deck'; Q = P - N * SKIN; Q[..., 0] = np.maximum(Q[..., 0], 0); Q[0, :, 0] = Q[:, 0, 0] = 0; Q[:, 0, 1] += SKIN * .6
    for side in (1, -1): m.grid(Q * [side, 1, 1], N=-N * [side, 1, 1], flip=side < 0, mat='tinin', A=A)
    ys = np.array([-.143, -.135, -.12, -.09, -.03, .08, .28, GUN[2]]); u = np.linspace(-1, 1, 5) # transom
    for z, flip, node, mat, w in ((0, False, 'hull', 'tinout', 0), (-.008, True, 'deck', 'tinin', .004)): q = np.stack([np.stack([k * (H.transom(ys) - w), ys, H.stern(ys) + z], 1) for k in u]); m.node = node; m.grid(q, flip=flip, mat=mat, transom=1, A=np.stack([q[..., 0], q[..., 1] + .15], 2))
    m.node = 'hull'; zz = np.array([-1.35, -.9, 0, 1, 2.06]) # keel and two strakes on each side of it
    m.sweep([(0, float(H.keel[1]) + .004 + (.012 if z < -1.2 else 0), z) for z in zz], [(-.018, 0), (-.012, -.018), (.012, -.018), (.018, 0)], tile='tin', sharp=30, ends=(True, True))
    for y in (-.122, -.098):
        k = len(m.charts); z = np.linspace(-.62, 2.06, 8); x = np.array([np.interp(y, H._girth(-.14, .1, H.main, 60), H.half(q, H._girth(-.14, .1, H.main, 60))) for q in z]); p = np.stack([x, np.full(8, y), z], 1); n = H.normals(p); m.sweep(p - n * .002, [(-.011, 0), (-.006, .012), (.006, .012), (.011, 0)][::-1], ups=n, tile='tin', sharp=30, ends=(True, True)); m.mirror(S(k))
def rims():
    """gunwale, corners, ribs, benches, slats"""
    m.node = 'deck'; z = np.r_[-2.13, -2.09, -2.02, -1.92, -1.75, -1.5, np.linspace(-1.2, 2.14, 11)]; p = H.at(GUN, z); k = len(m.charts); m.sweep(p, [(.020, -.022), (.022, .002), (.012, .011), (-.012, .011), (-.022, .002), (-.020, -.022), (.020, -.022)], mat='gunwale', sharp=60, ends=(True, True)); m.mirror(S(k)); w = float(H.transom(GUN[2])); m.sweep([(-w, GUN[2], 2.147), (w, GUN[2], 2.147)], [(-.016, -.03), (.016, -.03), (.018, .006), (-.018, .006), (-.016, -.03)], mat='gunwale', sharp=30)
    z = np.array([-1.86, -1.95, -2.03, -2.09, -2.13]); q = H.at(GUN, z); hb, y = np.maximum(q[:, 0], .012), q[:, 1] # the plate in the bow, along the sheer, and the casting that joins the gunwales
    for d, w_, f in ((.012, 0, True), (-.012, .004, False)): m.grid(np.stack([np.stack([k * (hb - w_), y + d, z], 1) for k in (-1, 0, 1)], 1), flip=f, mat='tinplate')
    m.grid(np.array([[(k * hb[0], y[0] + d, -1.86) for d in (-.012, .012)] for k in (-1, 1)]), tile='tin'); m.box((2 * hb[-1] + .052, .040, .050), At((0, y[-1] - .004, -2.142), rot('x', 12)), tile='tin', r=.012)
    m.node = 'fittings'
    for s in (1, -1): m.poly([(s * w, 2.13), (s * (w - .17), 2.13), (s * (w + .003), 1.95)][::s], At((0, GUN[2] + .008, 0), rot('x', 90)), flip=True, mat='tinplate', key='corner'); m.poly([(s * w, 2.13), (s * (w - .17), 2.13), (s * (w + .003), 1.95)][::s], At((0, GUN[2] + .003, 0), rot('x', 90)), mat='tinplate', key='cornerin')
    m.box((.12, .012, .03), At((0, float(H.at(GUN, -1.98)[1]) + .045, -1.93)), tile='tin'); [m.box((.012, .04, .03), At((x, float(H.at(GUN, -1.98)[1]) + .025, -1.93)), tile='tin') for x in (-.055, .055)]
    for q in RIBS: # pressed ribs from gunwale to gunwale
        p = np.array([H.at(h, q) for h in H.heights(12)[:-2]]); p[0, 0] = 0; n = H.normals(p); n[0] = (0, -1, 0); p = p - n * (SKIN + .001); a = np.r_[(p * [-1, 1, 1])[:0:-1], p]; nn = np.r_[(-n * [-1, 1, 1])[:0:-1], -n]; m.sweep(a, [(-.020, 0), (-.012, .016), (.012, .016), (.020, 0)][::-1], ups=nn, tile='tin', sharp=30, ends=(True, True))
    m.node = 'deck'; top = .235
    for i, z in enumerate(BENCH):
        d = .30 if i < 2 else .27; x0, x1 = (float(H.half(q, top)) - SKIN - .002 for q in (z - d / 2, z + d / 2)); m.poly([(x, w) for x, w in ((-x0, z - d / 2), (x0, z - d / 2), (x1, z + d / 2), (-x1, z + d / 2))][::-1], At((0, top, 0), rot('x', 90)), flip=True, mat='bench')
        for e, x, s in ((z - d / 2, x0, -1), (z + d / 2, x1, 1)): # front and back of the box, cut to the shape of the bottom
            c = np.array([H.at(h, e) for h in H.heights(16)]); c = c[c[:, 1] < top - .02]; y, h = np.r_[c[:, 1] + .004, top - .012], np.r_[np.maximum(c[:, 0] - SKIN, .004), x - .002]; q = [(-a, b) for a, b in zip(h, y)][::-1] + [(a, b) for a, b in zip(h, y)]; m.poly(q, At((0, 0, e - s * .008)), flip=s < 0, mat='bench', front=1); m.box((2 * x - .01, .022, .010), At((0, top - .009, e + s * .001)), mat='gunwale', r=.003, faces='+y-y' + ('+z' if s > 0 else '-z'))
    for a, b, n in ((-.74, .33 - .17, 5), (.33 + .17, 1.52 - .17, 6)): # slats one stands on, as far out as the bottom is flat
        w = min(.46, float(H.half(a, FLOOR - .03)) - .03)
        for i, x in enumerate(np.linspace(-w + .055, w - .055, n)): m.box((.11, .018, b - a - R.uniform(0, .03)), At((x + R.uniform(-.004, .004), FLOOR - .009, (a + b) / 2)), mat='slat', r=.004, faces='+x-x+y+z-z', key=f'slat{i % 3}{b > 1}')
        for z in (a + .14, b - .12): m.box((2 * min(.44, float(H.half(z, FLOOR - .05)) - .03), .03, .05), At((0, FLOOR - .033, z)), mat='slat', faces='+y+z-z', r=0)
def gear():
    m.node = 'fittings'; m.box((.44, .33, .028), At((0, .285, 2.098), rot('x', 5.6)), mat='pad', r=.006, faces='+x-x+y-y-z'); m.box((.40, .30, .022), At((0, .30, 2.138), rot('x', 5.6)), mat='pad', r=.005)
    for s in (1, -1): # rowlocks
        q = H.at(GUN, .02) * [s, 1, 1]; m.box((.045, .035, .10), At(q + [0, .012, 0]), tile='galv'); a = np.linspace(-1.1, np.pi + 1.1, 11); m.tube([q + V(0, .03, 0), q + V(0, .055, 0)], .008, 6, tile='galv'); m.tube(q + np.stack([0 * a, .100 - .045 * np.sin(a), -.045 * np.cos(a)], 1), .007, 6, tile='galv', cap=(True, True))
    oar(m, At((.42, .262, -.10), rot('y', 1.5) @ rot('x', 1.2) @ rot('z', 9))); oar(m, At((-.47, .262, -.06), rot('y', -2.5) @ rot('x', 1.2) @ rot('z', -14)))
    # bucket, petrol, anchor with its line, cushion, tackle box
    c = At((-.30, FLOOR, 1.10), rot('y', 30)); bucket(m, c); q = V(.34, FLOOR - .01, 1.12); m.box((.27, .23, .38), At(q + [0, .125, 0], rot('y', 5)), mat='fueltank', r=.035, faces='+x-x+y+z-z'); m.lathe([(.033, 0), (.033, .028), (0, .032)], At(q + [.02, .24, .10]), n=9, tile='black'); m.tube([q + V(-.05, .24, .08), q + V(-.05, .275, .07), q + V(.05, .275, -.05), q + V(.05, .24, -.06)], .009, 5, tile='iron')
    m.tube(smooth([q + V(-.03, .245, -.10), q + V(.02, .33, -.05), (.44, .36, 1.42), (.40, .30, 1.78), (.24, .34, 2.02), (.12, .55, 2.12)], 18), .006, 5, tile='rubber'); m.lathe([(0, -.05), (.016, -.03), (.022, 0), (.016, .03), (0, .05)], At((.43, .335, 1.58), rot('x', 80)), n=7, tile='rubber')
    g = V(-.12, FLOOR + .115, -.38); T = At(g, rot('y', 150) @ rot('x', 105)); m.tube(T.p([(0, 0, 0), (0, .36, 0)]), .011, 6, tile='iron', cap=(True, True)); m.torus(.022, .006, T * At((0, .38, 0), rot('z', 90)), 8, 4, tile='iron')
    for a in range(4): d = rot('y', a * 90 + 45) @ V(1, 0, 0); m.tube(T.p([V(0, .02, 0), d * .07 + V(0, .00, 0), d * .125 + V(0, .05, 0), d * .14 + V(0, .13, 0)]), [.011, .010, .008, .003], 5, tile='iron')
    coil(m, (.13, FLOOR, -.36), .13, 6, .006, 'ropeorange', seed=4, n=12); m.tube(smooth([(.05, .245, -1.00), (-.10, .243, -.86), (-.03, .30, -1.12), (.03, .12, -1.45), (.02, .30, -1.78), (0, .60, -2.02)], 18), .006, 5, tile='rope'); m.torus(.022, .006, At((0, .36, -2.045), rot('x', 90)), 9, 5, tile='galv')
    m.box((.40, .07, .38), At((.24, .235 + .034, 1.53), rot('y', 4)), mat='boatcushion', r=.028, faces='+x-x+y+z-z'); m.box((.34, .16, .17), At((-.20, FLOOR + .08, .66), rot('y', -12)), mat='tacklebox', r=.012, faces='+x-x+y+z-z'); m.tube([(-.27, FLOOR + .16, .665), (-.265, FLOOR + .195, .665), (-.14, FLOOR + .195, .64), (-.135, FLOOR + .16, .64)], .005, 5, tile='galv')
BOWLAMP, POLE = V(0, float(H.at(GUN, -1.98)[1]) + .010, -2.00), V(.50, GUN[2] + .01, 2.10)
def lamps():
    """what a small boat shows at night: red and green in one lamp at the bow, a white one on a pole aft"""
    m.node = 'fittings'; T = At(BOWLAMP); m.lathe([(0, 0), (.036, 0), (.036, .008), (.028, .012)], T, n=12, tile='black', sharp=40); m.lathe([(.028, .046), (.033, .049), (.031, .056), (0, .060)], T, n=12, tile='black', sharp=40); ring = lambda a, b, s: np.array([[BOWLAMP + V(s * np.sin(q) * .026, h, -np.cos(q) * .026) for h in (.012, .046)] for q in np.radians(np.linspace(a, b, 6))]); m.grid(ring(112.5, 247.5, 1), flip=True, tile='black')
    for n, s in (('lamp_port', -1), ('lamp_starboard', 1)): m.node, m.sheet = n, 'lamp'; m.grid(ring(0, 112.5, s), flip=s > 0, mat='lens')
    m.node, m.sheet = 'fittings', 'a'; m.tube([POLE + V(0, -.16, 0), POLE + V(0, .62, 0)], .011, 6, tile='galv', cap=(True, False)); m.box((.05, .07, .06), At(POLE + V(0, -.02, 0)), tile='black'); lamp(m, 'lamp_stern', POLE + V(0, .68, 0), small=True, tile='black')
def oar(m, T, L=2.05, key='oar'):
    """an oar along z, its blade ahead (-z): shaft, leather where the rowlock bears, blade with a painted tip"""
    z = np.array([.98, .97, .84, .83, .45, .20, -.45, -.62]) * L / 2.05; r = np.array([.0165, .018, .0175, .021, .022, .023, .021, .017]); m.tube(T.p(np.stack([0 * z, 0 * z, z], 1)), r, 8, mat='oar', cap=(True, False), key=key); b = [(-.58, .018, .016), (-.68, .045, .011), (-.80, .066, .008), (-.94, .070, .006), (-1.02, .066, .005), (-1.045, .052, .004)]
    for s in (1, -1): P = np.array([[(x * w, s * t * (1 - .75 * x * x), z * L / 2.05) for x in (-1, -.4, 0, .4, 1)] for z, w, t in b]); m.grid(T.p(P.reshape(-1, 3)).reshape(P.shape), flip=s > 0, mat='oar', blade=1, key=f'{key}b{s}')
def bucket(m, T, tile='blue'):
    m.lathe([(0, .004), (.098, .0), (.102, .008), (.130, .235), (.137, .238), (.137, .250), (.129, .250), (.099, .012), (0, .012)], T, n=16, tile=tile, sharp=60); a = np.linspace(0, np.pi, 11); m.tube(T.p(np.stack([np.cos(a) * .135, .225 - np.sin(a) * .06 * .4, np.sin(a) * .145], 1)), .003, 4, tile='galv')
AXIS = V(0, .50, 2.235); TILL = .62
def motor(): m.node = 'outboard'; m.origin['outboard'] = AXIS; outboard(m, At(AXIS), .66, .66, '#8d9491', '#2f4f78', '20', tiller=TILL)
def build():
    for f in (shell, rims, gear, lamps, motor): f()
def setup(k):
    k.MARKS.clear(); k.RIBLINES[:] = [float(x) for x in RIBS]; k.BOWWORDS[:] = [('14', -1.38, .30, .15)]
def data():
    P = np.concatenate([c.P for c in m.charts]); s = lambda *p: [round(float(x), 3) for x in p]; y = np.linspace(-.146, 0, 60); zz = np.linspace(-2.1, 2.1, 300); Y, Z = np.meshgrid(y, zz); vol = 2 * np.where((Z > H.stem(Y)) & (Z < H.stern(Y)), H.half(Z, Y), 0).sum() * (y[1] - y[0]) * (zz[1] - zz[0]); z = [-1.70, -1.55, -1.3, -1.0, -.6, 0, .6, 1.2, 1.7, 2.09]
    return dict(size=[round(float(np.ptp(P[:, k])), 2) for k in range(3)], hull=dict(length=4.3, beam=1.62, draft=.15, mass=round(vol * 1025 / 10) * 10, freeboard=.43, outline=[[q, round(float(H.half(q, 0.)), 3)] for q in z]), points=dict(helm_stand=s(.24, FLOOR, 1.12), helm_eye=s(.24, 1.03, 1.46), seats=[s(.24, .30, 1.52, 0), s(-.30, .235, 1.52, 0), s(.0, .235, .33, 180), s(.0, .235, -.92, 180)], propeller=s(0, AXIS[1] - .66 - .185 * .66, AXIS[2] + .43 * .66), exhaust=s(0, AXIS[1] - .66, AXIS[2] + .27), bow=s(0, .64, -2.16), stern=s(0, .47, 2.15), ladder=s(.84, 0, .7), cam_dash=s(.0, .62, -1.75), cam_mast=s(0, 1.5, 1.9), cam_deck=s(.0, .95, -1.55), lamp_port=s(*(BOWLAMP + V(-.03, .03, -.028))), lamp_starboard=s(*(BOWLAMP + V(.03, .03, -.028))), lamp_stern=s(*(POLE + V(0, .68, 0)))), tiller=dict(at=s(AXIS[0], AXIS[1] + .13 * .66, AXIS[2]), length=round(TILL - .06, 3), grip=s(0, AXIS[1] + .135 * .66, AXIS[2] - TILL + .04)), outboard=dict(node='outboard', at=s(*AXIS), axis=[0, 1, 0], turn=40), kw=15, knots=17)
if __name__ == '__main__': build(); d = data(); print({n: m.tris(n) for n in dict.fromkeys(c.node for c in m.charts)}, m.tris(), d['hull']); glb(m, sys.argv[1] + '/raw.glb')
