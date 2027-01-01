# Things for the water and the harbour, made as the boats are: channel buoys, a mooring buoy, life rings, oar, fender, anchor, lobster pot, fish boxes, rope ladder, ship's lamp, pieces of a jetty and of a stone quay.
#   BOAT_PHOTOS=<folder of fetch.py> python things.py <work folder> <raw folder of library/make/models> [id ...]      writes <raw>/own/<id>/model.glb and meta.json; models.txt says the rest (own:<id>)
# What floats has y = 0 at the water, what hangs has it where it hangs, everything else stands on y = 0. Jetty and quay join every 3 m along z; their decks are 0.9 and 1.6 m over y = 0, the water.
import json, os, subprocess, sys, time
import numpy as np
from kit import *
import parts
from parts import coil, crate, lifering, shackle, tyre
Y_ = V(0, 1, 0)
TILES = dict(rope=dict(u=.7, v=.075, dens=1.6, mat='rope', par=dict(color='#b9ae93')), ropeorange=dict(u=.7, v=.05, dens=1.6, mat='rope', par=dict(color='#b8602c')), ropegreen=dict(u=.7, v=.05, dens=1.6, mat='rope', par=dict(color='#4c7a5c')), twine=dict(u=.5, v=.03, dens=1.2, mat='rope', par=dict(color='#5f7a5a')), galv=dict(u=.6, v=.4, dens=.8, mat='galv'), iron=dict(u=.7, v=.5, dens=.8, mat='rusty'), black=dict(u=.4, v=.3, dens=.8, mat='plastic', par=dict(color='#1c1d1e')), rubber=dict(u=.4, v=.3, dens=.8, mat='rubber'), brass=dict(u=.3, v=.2, dens=.9, mat='brass'), lath=dict(u=.9, v=.2, dens=1, mat='slat'), white=dict(u=.4, v=.3, dens=.8, mat='enamel', par=dict(color='#c9c5b8', chips=.3)))
def new(seed=1): return Model(seed, tiles={k: {**v, 'sheet': 'a'} for k, v in TILES.items()})
def lens(m, prof, T, tint): m.lathe(prof, T, n=14, mat='lensglass', tint=tint, sharp=70, dens=1.2)

def buoy(color, word, cone):
    """a steel channel buoy: float, four legs, a mark of its shape on top, a lamp"""
    m = new(3); m.node = 'buoy'; tone = dict(color=color)
    m.lathe([(0, -1.35), (.17, -1.35), (.18, -1.30), (.18, -1.02), (.09, -.98), (.09, -.50), (.30, -.47), (.50, -.36), (.52, -.33)], n=20, mat='buoysteel', sharp=35, dens=.45, **tone); m.lathe([(.52, -.33), (.525, .02), (.52, .30), (.48, .345), (.16, .36), (0, .36)], n=24, mat='buoysteel', sharp=35, **tone)
    m.lathe([(.524, .01), (.565, .02), (.575, .06), (.565, .10), (.524, .11)], n=24, tile='rubber'); [m.torus(.035, .010, At(rot('y', a) @ V(.34, .375, 0), rot('x', 90) if a % 180 else rot('y', 90) @ rot('x', 90)), 9, 5, tile='iron') for a in (0, 180)]
    for i in range(4): # legs of angle iron, rings, the plates that show from afar
        a = rot('y', 45 + 90 * i); p, q = a @ V(.36, .35, 0), a @ V(.15, 1.13, 0); m.beam(p, q, .045, .008, up=a @ V(1, 0, 0), mat='buoysteel', r=.001, key='leg', **tone); m.beam(p, q, .008, .045, up=a @ V(1, 0, 0), mat='buoysteel', r=.001, key='leg2', **tone)
    for y, r in ((.62, .275), (.90, .205)): m.tube([rot('y', b) @ V(r, y, 0) for b in np.linspace(45, 405, 5)], .010, 5, tile='iron')
    if cone: m.lathe([(.285, .60), (.29, .605), (.03, 1.10)], n=18, mat='buoysteel', word=word, sharp=40, **tone); m.disc(At((0, .60, 0), rot('x', 90)), .285, 18, mat='buoysteel', dens=.5, **tone)
    else: m.lathe([(0, .60), (.235, .60), (.24, .605), (.24, 1.02), (.235, 1.025), (0, 1.025)], n=20, mat='buoysteel', word=word, sharp=40, **tone)
    m.lathe([(0, 1.12), (.19, 1.12), (.19, 1.135), (0, 1.135)], n=16, tile='iron', sharp=40); m.box((.17, .13, .17), At((0, 1.20, 0)), tile='white', r=.012)
    m.lathe([(.085, 1.265), (.09, 1.275), (.09, 1.30), (.074, 1.31)], n=14, tile='black', sharp=40); lens(m, [(.070, 1.31), (.076, 1.33), (.076, 1.41), (.066, 1.44), (.035, 1.465), (0, 1.47)], HERE, '#8e1f14' if not cone else '#1f7a48'); [m.tube([V(math.cos(t) * .085, 1.30, math.sin(t) * .085), V(math.cos(t) * .088, 1.40, math.sin(t) * .088), V(math.cos(t) * .05, 1.485, math.sin(t) * .05), V(0, 1.50, 0)], .0035, 4, tile='iron') for t in np.radians((0, 90, 180, 270))]; m.lathe([(0, 1.49), (.004, 1.49), (.002, 1.60), (0, 1.605)], n=5, tile='iron')
    return m
def buoy_mooring():
    """a mooring buoy: a ball of orange plastic with an iron through it, ring on top, weed below"""
    m = new(4); m.node = 'buoy'; a = np.linspace(-90, 90, 15); m.lathe([(max(0, math.cos(math.radians(x))) * .315, .06 + math.sin(math.radians(x)) * .285) for x in a], n=26, mat='floatball', color='#c4561f', sharp=80); m.lathe([(.05, .335), (.05, .36), (.02, .365), (.02, .41), (0, .412)], n=10, tile='iron', sharp=40); m.torus(.052, .011, At((0, .455, 0), rot('y', 25) @ rot('x', 90)), 16, 6, tile='iron')
    q = [(.0, .415, .04), (.05, .46, .06), (.15, .40, .10), (.27, .22, .15), (.36, .03, .20), (.50, -.005, .28), (.72, .0, .26), (.92, -.005, .12), (1.0, .0, -.08)]; m.tube(smooth(q, 22), .012, 6, tile='ropegreen', cap=(True, True)); m.lathe([(0, -.55), (.022, -.55), (.022, -.22)], n=6, tile='iron'); m.lathe([(.05, -.25), (.05, -.235), (0, -.23)], n=10, tile='iron', sharp=40)
    return m
def life_ring(board=False):
    m = new(5); m.node = 'ring'; T = At((0, .049, 0)) if not board else At((0, .70, .095), rot('x', 86) @ rot('y', 8)); lifering(m, T, .74, 'ring')
    if board:
        w, h = .94, 1.24; [m.box((w / 5 - .004, h, .022), At(((i - 2) * w / 5, .62, .011)), mat='postboard', r=.003, key=f'bb{i % 3}') for i in range(5)]; [m.box((w, .07, .02), At((0, y, .032)), mat='postboard', r=.004, key='bat') for y in (.10, 1.16)]; m.box((w + .10, .022, .16), At((0, h + .015, .06), rot('x', 14)), mat='postboard', r=.004)
        for x in (-.10, .10): m.tube([(x, .905, .02), (x, .905, .13), (x, .925, .16), (x, .955, .168)], .009, 6, tile='galv', cap=(False, True))
        m.face(((-.36, .155, .0235), (.72, 0, 0), (0, .13, 0)), mat='sign', words='LIFE RING', dens=1.3); c = V(0, .70, .06); m.box((.05, .05, .09), At(c + [0, .10, -.01]), mat='postboard', r=.005)
        for k in range(7): a = np.linspace(0, 2 * np.pi, 15); g = np.random.default_rng(k); m.tube(np.stack([c[0] + np.sin(a) * (.055 + g.uniform(-.012, .012)) + g.uniform(-.01, .01), c[1] + .115 - (1 - np.cos(a)) * (.155 + g.uniform(-.015, .02)), np.full(15, c[2] + .012 + k * .008) + .012 * np.sin(a)], 1), .0052, 4, tile='ropeorange', closed=True)
    return m
def oar():
    import skiff; m = new(6); m.node = 'oar'; skiff.oar(m, At((0, .024, 0))); return m
def fender():
    """hangs from y = 0"""
    m = new(7); m.node = 'fender'; parts.fender(m, At()); return m
def anchor():
    """it lies on its ring, one fluke and the ends of its stock"""
    m = new(8); m.node = 'anchor'; parts.anchor(m, At(), 'iron'); T = At(R=rot('z', 112)); m.move(m.charts, T); low = min(c.P[:, 1].min() for c in m.charts); m.move(m.charts, At((.4, -low, 0))); e = T.p((0, 1.12, 0)) + [.4, -low, 0]; parts.chain(m, smooth([e, e + V(-.10, .01, .03), (e[0] - .30, .014, .16), (e[0] - .36, .014, .42), (e[0] - .10, .014, .56), (e[0] + .20, .014, .50)], 40), 'iron'); return m
def lobster_pot():
    """a lobster pot of laths on three bows, netting at its ends, a stone in it, its line coiled on top"""
    m = new(9); m.node = 'pot'; L, w, h = .82, .46, .38; g = np.random.default_rng(2)
    for z in (-L / 2 + .03, 0, L / 2 - .03): a = np.linspace(0, np.pi, 11); m.tube(np.stack([np.cos(a) * w / 2, .035 + np.sin(a) ** .8 * (h - .05), np.full(11, z)], 1), .0095, 6, tile='lath'); m.box((w + .02, .028, .035), At((0, .018, z)), tile='lath', r=.004)
    for i in range(5): m.box((.055, .012, L), At(((i - 2) * .098, .040, g.uniform(-.004, .004)), rot('y', g.uniform(-.8, .8))), tile='lath', r=.002)
    for i, a in enumerate(np.linspace(8, 172, 11)): b = math.radians(a); x, y = math.cos(b) * (w / 2 + .012), .035 + math.sin(b) ** .8 * (h - .05) + .012 * math.sin(b); m.box((.034, .009, L + g.uniform(-.02, .02)), At((x, y, g.uniform(-.006, .006)), rot('z', a - 90) @ rot('y', g.uniform(-.6, .6))), tile='lath', r=0)
    for s in (-1, 1): # netting drawn in to a hole
        z, zi = s * (L / 2 - .03), s * (L / 2 - .20); n = 13; b = np.linspace(-.12, np.pi + .12, n); o = np.stack([np.cos(b) * (w / 2 - .01), .045 + np.clip(np.sin(b), 0, 1) ** .8 * (h - .07), np.full(n, z)], 1); i = np.stack([np.cos(b) * .075, .17 + np.sin(b) * .075, np.full(n, zi)], 1); m.tube(np.stack([np.cos(t := np.linspace(0, 2 * np.pi, 13)) * .078, .17 + np.sin(t) * .078, np.full(13, zi)], 1), .005, 4, tile='lath', closed=True)
        for k in range(n):
            for d in (-2, 2):
                j = k + d
                if 0 <= j < n: m.tube([o[k], i[j]], .0021, 3, tile='twine')
    m.box((.16, .055, .24), At((.05, .075, .04), rot('y', 12)), mat='stoneblock', r=.012); coil(m, (-.02, h - .012, .0), .12, 5, .0065, 'ropegreen', seed=3); m.tube(smooth([(.16, .17, .39), (.05, .30, .47), (-.04, .40, .36), (-.06, .41, .12)], 12), .0065, 5, tile='ropegreen')
    return m
def fish_crate(full=False):
    m = new(10); m.node = 'crate'; crate(m, At())
    if full:
        g = np.random.default_rng(7); u, v = np.meshgrid(np.linspace(0, 1, 11), np.linspace(0, 1, 8), indexing='ij'); m.grid(np.stack([-.382 + u * .764, .165 + .016 * np.sin(u * 17 + v * 5) * np.sin(v * 13) + g.random(u.shape) * .02, -.207 + v * .414], 2), flip=True, mat='ice', dens=.9)
        for i in range(15): k = g.uniform(.82, 1.12); T = At((g.uniform(-.17, .17), .196 + .017 * (i // 4), -.145 + .073 * (i % 5) + g.uniform(-.012, .012)), rot('y', (0 if g.random() < .5 else 180) + 90 + g.uniform(-13, 13)) @ rot('x', g.uniform(-4, 4)) @ rot('z', 90 + g.uniform(-14, 14))); fish(m, T, k, i % 3)
    return m
def fish(m, T, k=1., v=0):
    """a cod-like fish of 38 cm: nose to -z, back to +y"""
    z = np.array([-.19, -.18, -.155, -.11, -.05, .02, .08, .125, .150]); h = np.array([.004, .018, .032, .043, .047, .040, .026, .014, .011]) * k; w = np.array([.003, .013, .022, .028, .028, .022, .013, .006, .004]) * k; a = np.linspace(-np.pi, np.pi, 10); P = np.stack([np.stack([np.sin(a) * W, np.cos(a) * H - .004, np.full(10, Z * k)], 1) for Z, H, W in zip(z, h, w)]); m.grid(T.p(P.reshape(-1, 3)).reshape(P.shape), wrap=(False, True), mat='fish', key=f'fish{v}', dens=1.5, A=np.stack(np.meshgrid(z, a / np.pi, indexing='ij'), 2))
    for s in (1, -1): m.poly([(q[1] * -s * k, q[0] * k) for q in ((.012, .148), (.050, .195), (.030, .190), (0, .182), (-.030, .190), (-.050, .195), (-.012, .148))][::s], T * At((s * .001, 0, 0), np.stack([V(0, 0, -s), V(0, 1, 0), V(s, 0, 0)], 1)), mat='fish', fin=1, key='tail')
def rope_ladder():
    """a rope ladder of ten steps; hangs from y = 0"""
    m = new(11); m.node = 'ladder'; n, s = 10, .30; wob = lambda y: V(.010 * math.sin(y * 2.1), 0, .012 * math.sin(y * 1.7 + 1))
    for x in (-.19, .19):
        for d in (-.028, .028): m.tube([V(x + (.0 if i % 2 else .004), -i * s / 2 + (.0), d * (1 if i % 2 == 0 else .35)) + wob(i * s / 2) for i in range(2 * n + 1)], .0085, 4, tile='rope', cap=(True, True))
        for i in range(1, n): [m.torus(.018, .008, At(V(x, -i * s + e, 0) + wob(i * s)), 7, 4, tile='rope') for e in (.028, -.028)]
        m.tube(smooth([(x, .0, .02), (x, .10, .0), (x * .5, .20, 0), (0, .23, 0)], 8), .0085, 5, tile='rope')
    for i in range(1, n): m.box((.47, .028, .105), At(V(0, -i * s, 0) + wob(i * s), rot('z', [1.2, -1.5, .6, -.4][i % 4])), mat='step', r=.007, key=f'step{i % 3}')
    return m
def ship_lamp():
    """an anchor lamp of a ship: galvanised, ribbed glass in a cage, a lid with a chimney, a handle"""
    m = new(12); m.node = 'lamp'; m.lathe([(0, 0), (.088, 0), (.092, .006), (.092, .070), (.086, .078), (.066, .082)], n=18, mat='galv', sharp=40); lens(m, [(.064, .082), (.070, .092), (.066, .102), (.074, .112), (.068, .122), (.077, .134), (.077, .150), (.068, .162), (.074, .172), (.066, .182), (.070, .192), (.064, .202)], HERE, '#c9c3a8'); m.lathe([(.066, .202), (.090, .206), (.092, .214), (.060, .248), (.036, .262), (.036, .285), (.058, .288), (.058, .296), (.02, .310), (0, .312)], n=18, mat='galv', sharp=40)
    for a in range(6): c, s = math.cos(a * math.pi / 3), math.sin(a * math.pi / 3); m.tube([(c * .088, .072, s * .088), (c * .090, .14, s * .090), (c * .088, .210, s * .088)], .003, 5, tile='galv')
    m.torus(.0905, .003, At((0, .142, 0)), 18, 4, tile='galv'); t = np.linspace(-.25, np.pi + .25, 13); m.tube(np.stack([np.cos(t) * .098, .215 + np.sin(t) * .155, 0 * t], 1), .0035, 5, tile='galv', cap=(True, True)); m.lathe([(.012, .06), (.012, .115), (.006, .13), (0, .132)], n=8, tile='brass'); m.box((.05, .035, .02), At((0, .03, .098)), tile='galv', r=.003)
    return m
def jetty(end=False):
    """three metres of a wooden jetty: planks across, two bearers, one pair of piles in the middle; `end`: the head of it, piles that stand up to make fast to, a ladder down, a tyre"""
    m = new(13 + end); m.node = 'jetty'; g = np.random.default_rng(13 + end); W, D = 1.8, .90; n = 20; p = 3. / n
    for i in range(n):
        z = -1.5 + (i + .5) * p; w = W + g.uniform(-.05, .06); gone = i == 6 and not end; k = 'new' if gone else i % 9; m.box((w, .045, p - g.uniform(.008, .018)), At((g.uniform(-.02, .02), D - .0225 + g.uniform(-.004, .003), z), rot('y', g.uniform(-.5, .5)) @ rot('z', g.uniform(-.25, .25))), mat='jettyplank', r=.006, key=f'pl{k}', faces='+x-x+y+z-z', new=int(gone))
    for x in (-.66, 0, .66): m.box((.12, .20, 3.0), At((x, D - .145, 0)), mat='bearer', r=.008, key='bearer')
    for z in ((0,) if not end else (-.1, 1.36)): # bents: two piles, a beam across, two braces
        for x in (-.70, .70):
            hi = D + (.62 if end and z > 1 else .50 if end and x > 0 else -.26); y = np.linspace(-2.6, hi, 5); m.tube([V(x + .02 * math.sin(q * 2 + x), q, z + .02 * math.cos(q * 1.7 + x)) + V(0, 0, 0) for q in y], [.125, .122, .12, .118, .112], 11, mat='pile', cap=(False, True), key=None if hi > D else 'pile')
        m.box((1.72, .20, .13), At((0, D - .345, z + .13)), mat='bearer', r=.008, key='cross'); a, b = V(-.62, .42, z + .15), V(.62, -.75, z + .15); m.beam(a, b, .10, .05, up=(0, 0, 1), mat='bearer', r=.006, key='brace', dens=.7)
    if end:
        for x in (-.21, .21): m.beam((x + .0, D + .55, 1.575), (x, -1.0, 1.575), .055, .045, up=(0, 0, 1), mat='bearer', r=.006, key='rail_')
        for y in np.arange(-.85, D + .45, .29): m.tube([(-.21, y, 1.575), (.21, y, 1.575)], .017, 7, tile='galv')
        tyre(m, At((-.70, .38, 1.36 + .22), rot('x', 90) @ rot('y', 25))); [m.tube([(-.70 + s * .06, .62, 1.60), (-.70 + s * .07, D + .20, 1.46), (-.70 + s * .10, D + .28, 1.38), (-.70, D + .30, 1.24)], .010, 5, tile='rope') for s in (-1, 1)]; m.torus(.128, .010, At((-.70, D + .29, 1.36)), 16, 5, tile='rope')
        c = V(.52, D, -.62); m.box((.09, .02, .26), At(c + [0, .01, 0]), tile='iron'); [m.lathe([(.018, 0), (.016, .06)], At(c + V(0, .015, z)), n=8, tile='iron') for z in (-.05, .05)]; m.tube([c + V(0, .085, z) for z in (-.17, -.10, 0, .10, .17)], [.010, .016, .018, .016, .010], 8, tile='iron', cap=(True, True))
        coil(m, (-.45, D, .55), .19, 5, .013, 'rope', seed=5)
    return m
def quay(ladder=False):
    """three metres of a stone quay: a wall of blocks down into the water, coping stones, setts behind; with an iron ladder let into it and a bollard, or plain. The water is at -x"""
    m = new(16 + ladder); m.node = 'quay'; g = np.random.default_rng(16 + ladder); H, B = 1.6, -2.4; cope = .34; n = 8; hs = (H - cope - B) / n
    for i in range(n): # courses of the wall, every other one shifted; the ladder stands in a groove
        y = B + i * hs; cuts = np.r_[-1.5, np.sort((-1.5 + np.array([.0, 1.0, 2.0]) + (.5 if i % 2 else 0) + g.uniform(-.10, .10, 3))[(0 if i % 2 else 1):]), 1.5]; cuts = cuts[np.r_[True, np.diff(cuts) > .2]]; cuts[-1] = 1.5
        for a, b in zip(cuts, cuts[1:]):
            for q, r in ([(a, b)] if not ladder else [(a, min(b, -.27)), (max(a, .27), b)]):
                if r - q > .04: x = g.uniform(-.012, .012); m.box((.30, hs - .012, r - q - .012), At((.15 + x, y + hs / 2, (q + r) / 2)), mat='stoneblock', r=.022, faces='-x+y-y+z-z', dens=.9 if y > -1.1 else .45, wall=1)
    m.face(((.10, B, -1.5), (0, 0, 3.0), (0, H - .1 - B, 0)), mat='mortar', flipx=1, dens=.35) # what is behind the joints
    if ladder: m.face(((.24, B, -.29), (0, 0, .58), (0, H - B, 0)), mat='stoneblock', wall=1, dens=.6); [m.box((.26, H - B, .02), At((.12, (H + B) / 2, s * .275)), mat='stoneblock', faces='+z-z', dens=.4, wall=1) for s in (-1, 1)]
    for a, b in ((-1.5, -.52), (-.52, .52), (.52, 1.5)): # coping
        for q, r in ([(a, b)] if not (ladder and a < 0 < b) else [(a, -.27), (.27, b)]): m.box((.72, cope, r - q - .010), At((.35 + g.uniform(-.008, .008), H - cope / 2 + g.uniform(-.005, .004), (q + r) / 2)), mat='stoneblock', r=.030, faces='+x-x+y+z-z', coping=1)
    if ladder: m.box((.44, cope, .54), At((.49, H - cope / 2 - .004, 0)), mat='stoneblock', r=.02, faces='-x+y', coping=1)
    m.face(((.70, H - .012, 1.5), (1.60, 0, 0), (0, 0, -3.0)), mat='setts'); m.face(((2.30, B, 1.5), (0, 0, -3.0), (0, H - .012 - B, 0)), mat='ashlar', dens=.35)
    for s in (1, -1): m.face(((.02 if s > 0 else 2.30, B, s * 1.493), (s * 2.28, 0, 0), (0, H - .02 - B, 0)), mat='ashlar', dens=.35) # closed all round, for the end of a quay is seen
    if ladder:
        for s in (-1, 1): m.box((.055, H - B + .02, .016), At((.10, (H + B) / 2 - .06, s * .20)), mat='rustflat', r=.003); m.tube(smooth([(.10, H - .08, s * .20), (.10, H + .10, s * .20), (.20, H + .22, s * .20), (.36, H + .20, s * .20), (.42, H - .02, s * .20)], 10), .014, 6, tile='iron')
        for y in np.arange(B + .3, H, .29): m.tube([(.10, y, -.20), (.10, y, .20)], .0125, 7, tile='iron')
        b = At((.92, H - .012, .92)); m.lathe([(.22, 0), (.225, .012), (.225, .035), (.17, .05), (.135, .09), (.122, .16), (.120, .30), (.135, .37), (.170, .415), (.182, .45), (.172, .485), (.12, .51), (0, .52)], b, n=20, mat='castiron', sharp=60); t = np.linspace(0, 2.4 * 2 * np.pi, 34); m.tube(b.p(np.stack([np.cos(t) * .142, .125 + t / (2 * np.pi) * .032, np.sin(t) * .142], 1)), .015, 6, tile='rope', cap=(True, True)); m.tube(smooth([b.p((.142 * math.cos(2.4 * 2 * np.pi), .20, .142 * math.sin(2.4 * 2 * np.pi))), (.55, H + .10, .62), (.12, H + .03, .38 + .22), (-.04, H - .05, .60), (-.05, H - .55, .60)], 14), .015, 6, tile='rope', cap=(True, True))
        m.torus(.075, .011, At((-.03, H - .62, -.95), rot('y', 90) @ rot('x', 82)), 14, 6, tile='iron'); m.lathe([(.022, 0), (.022, .05), (0, .052)], At((-.012, H - .545, -.95), rot('z', 90)), n=8, tile='iron')
    return m
def wreck(): import wreck as W; return W.build()
#          maker, points a side, metres it is seen from the texture
THINGS = dict(buoy_red=(lambda: buoy('#8e2a1e', '4', False), 1024), buoy_green=(lambda: buoy('#1f5a3c', '7', True), 1024), buoy_mooring=(buoy_mooring, 512), life_ring=(life_ring, 512), life_ring_board=(lambda: life_ring(True), 1024), oar=(oar, 512), fender=(fender, 256), anchor=(anchor, 512), lobster_pot=(lobster_pot, 512), fish_crate=(fish_crate, 512), fish_crate_full=(lambda: fish_crate(True), 1024), rope_ladder=(rope_ladder, 512), ship_lamp=(ship_lamp, 512), jetty=(jetty, 1024), jetty_end=(lambda: jetty(True), 1024), quay_stone=(quay, 1024), quay_stone_ladder=(lambda: quay(True), 1024), shipwreck=(wreck, 2048))
if __name__ == '__main__':
    import paint, looks; from embed import embed
    work, raw, only = sys.argv[1], sys.argv[2], sys.argv[3:]; here = os.path.dirname(os.path.abspath(__file__))
    for id, (make, size) in THINGS.items():
        if only and id not in only: continue
        t = time.time(); w = f'{work}/{id}'; os.makedirs(w, exist_ok=True); m = make(); L = pack(m, size, sheets=['a'], pad=2 if size < 1024 else 3, start=2500.); glb(m, f'{w}/raw.glb', L); glb(m, f'{w}/bake.glb', L, bake=True); subprocess.run(['blender', '-b', '--factory-startup', '--python', f'{here}/shade.py', '--', f'{w}/bake.glb', w, str(size), '40'], capture_output=True); looks.MARKS.clear(); paint.save(w, 'a', *paint.sheet(L['a'], tuple(np.load(f'{w}/a.{k}.npy').astype(np.float32) for k in ('ao', 'occ')))); d = f'{raw}/own/{id}'; os.makedirs(d, exist_ok=True); embed(w, f'{d}/model.glb', 95); json.dump(dict(license='CC0-1.0', author='gecam', source='made by library/make/boats/things.py', name=id), open(f'{d}/meta.json', 'w')); P = np.concatenate([c.P for c in m.charts]); print(f"{id:18} {m.tris():5} triangles, {L['a'].scale:.0f} points a metre, {np.ptp(P, 0).round(2)}, from {P.min(0).round(2)}, {time.time() - t:.0f} s", flush=True)
