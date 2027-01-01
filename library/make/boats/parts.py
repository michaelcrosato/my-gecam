# Things that more than one boat has, and that stand in the library by themselves: ropes in coils, pulleys, lamps, anchors, chain, fish boxes, tyres, a life ring. `m` is the model they go into, a place is an At.
from kit import *
Y_ = V(0, 1, 0)
def wire(m, a, b, r=.007, drop=0., n=None, tile='wire', sides=5): m.tube(sag(a, b, drop, n or (8 if drop else 2)), r, sides, tile=tile)
def block(m, at, s=1.):
    """a pulley: two cheeks, the wheel between them, an eye"""
    for x in (-.022, .022): m.box((.010 * s, .16 * s, .095 * s), at * At((x * s, 0, 0)), r=.004, tile='buff')
    m.lathe([(0, -.012 * s), (.05 * s, -.012 * s), (.042 * s, 0), (.05 * s, .012 * s), (0, .012 * s)], at * At((0, 0, 0), rot('z', 90)), n=10, tile='iron', sharp=80); m.torus(.022 * s, .007 * s, at * At((0, .098 * s, 0), rot('x', 90)), 8, 5, tile='galv')
def shackle(m, p, q, r=.016): m.tube([p, q], r, 6, tile='galv', cap=(True, True)); d = unit(np.asarray(q, float) - p); c = (np.asarray(p, float) + q) / 2; m.tube([c - d * .09, c + d * .09], r * 1.55, 6, tile='galv')
def lamp(m, node, c, small=False, tile='greypaint', R0=None, lens=None):
    """a navigation lamp: foot, glass, lid. The glass is a part of its own where the engine lights it"""
    k = .75 if small else 1; T = At(c, R0); old = m.node, m.sheet; m.node = 'fittings'; m.lathe([(0, -.085 * k), (.05 * k, -.085 * k), (.055 * k, -.06 * k), (.045 * k, -.045 * k)], T, n=10, tile=tile, sharp=40); m.lathe([(.045 * k, .045 * k), (.060 * k, .052 * k), (.052 * k, .075 * k), (.02 * k, .095 * k), (0, .097 * k)], T, n=10, tile=tile, sharp=40)
    m.node = node; m.sheet = 'lamp' if node != 'fittings' else old[1]; m.lathe([(.040 * k, -.047 * k), (.047 * k, -.02 * k), (.047 * k, .02 * k), (.040 * k, .047 * k)], T, n=10, **(dict(mat='lens') if node != 'fittings' else dict(tile='white')), sharp=50); m.node, m.sheet = old
def flood(m, T, node='lamp_deck', k=1., tile='greypaint'):
    """a working lamp in its cage: a shallow tin pot. It shines along the third axis of T"""
    q = lambda p: [(a * k, b * k) for a, b in p]; m.lathe(q([(0, -.07), (.05, -.07), (.075, -.03), (.115, .02), (.122, .05), (.112, .052)]), T * At((0, 0, 0), rot('x', 90)), n=12, tile=tile, sharp=40); old = m.node, m.sheet; m.node, m.sheet = node, 'lamp'; m.disc(T * At((0, 0, .046 * k)), .112 * k, 12, mat='lens'); m.node, m.sheet = old
    for a in (0, 90): m.beam(T.p(rot('z', a) @ V(-.115, 0, .06) * k), T.p(rot('z', a) @ V(.115, 0, .06) * k), .005, .005, r=0, tile='galv', ends=False)
    m.box((.03 * k, .13 * k, .012), T * At((0, .10 * k, -.035 * k)), tile='galv', r=0)
def coil(m, c, R0, turns, r=.013, tile='rope', lay=(0, 1, 0), seed=0, squash=1., n=14):
    """a rope laid down in rings that do not lie exactly on each other"""
    g = np.random.default_rng(seed); th = np.linspace(0, turns * 2 * np.pi, int(turns * n) + 1); k = th / (2 * np.pi); rad = R0 * (1 + .10 * np.sin(k * 2.4 + g.random() * 6) + .05 * np.sin(th * 1.0 + k)) - .012 * (k % 3); h = r + np.floor(k) * r * 1.35 * .8 + r * .4 * np.sin(th * 2 + k); P = np.stack([np.cos(th) * rad, h, np.sin(th) * rad * squash], 1); F = frame(np.cross((1, 0, 0) if abs(lay[0]) < .9 else (0, 0, 1), lay), lay); m.tube(np.asarray(c, float) + P @ F.T, r, 5, tile=tile, cap=(True, True))
def anchor(m, T, tile='iron'):
    """an old anchor with a stock: shank along y (1.05 m), arms in x, stock in z"""
    m.beam(T.p((0, 0, 0)), T.p((0, 1.0, 0)), .055, .042, up=T.n((0, 0, 1)), r=.012, tile=tile); th = np.linspace(-1.05, 1.05, 11); r = .46; P = np.stack([np.sin(th) * r, .42 - np.cos(th) * r - .0, np.zeros(11)], 1); m.tube(T.p(P), np.interp(np.abs(th), [0, 1.05], [.032, .018]), 7, tile=tile, cap=(True, True))
    for s in (-1, 1):
        e = V(s * np.sin(.92) * r, .42 - np.cos(.92) * r, 0); d = unit(V(s * np.cos(.92), np.sin(.92), 0)); q = np.array([e + d * .15, e - d * .02 + V(0, 0, .085), e - d * .13, e - d * .02 - V(0, 0, .085)]); n = np.cross(d, V(0, 0, 1)); n = n if n @ (V(0, .4, 0) - e) > 0 else -n
        for f in (0, 1): w = q + n * (.026 if f == 0 else .014); w = w if (np.cross(w[1] - w[0], w[2] - w[0]) @ n > 0) == (f == 0) else w[::-1]; m.add(Chart(T.p(w), np.tile(T.n(n if f == 0 else -n), (4, 1)), np.array([[0, 0], [.1, .1], [.2, 0], [.1, .1]]), [(0, 1, 2), (0, 2, 3)], m.node, 'rusty', tile=tile))
    m.tube([T.p((0, .92, -.50)), T.p((0, .92, .50))], .017, 7, tile=tile)
    for z in (-.5, .5): m.lathe([(0, -.035), (.028, -.022), (.034, 0), (.028, .022), (0, .035)], T * At((0, .92, z), rot('x', 90)), n=8, tile=tile)
    m.torus(.075, .011, T * At((0, 1.06, 0), rot('z', 90)), 12, 5, tile=tile)
def chain(m, P, tile='iron', L=.085, w=.052, r=.0085):
    """links along a path, every second one turned"""
    q = np.asarray(P, float); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); n = max(2, int(d[-1] / (L * .74)))
    for i in range(n):
        a, b = (np.array([np.interp((i + e) / n * d[-1], d, q[:, k]) for k in range(3)]) for e in (0, 1)); F = frame(b - a, (0, 1, 0) if abs(unit(b - a)[1]) < .9 else (1, 0, 0)) @ rot('z', 90 * (i % 2) + 20); th = np.linspace(0, 2 * np.pi, 8); m.tube((a + b) / 2 + np.stack([np.cos(th) * w / 2, np.zeros(8), np.sin(th) * L / 2 * 1.05], 1) @ F.T, r, 3, tile=tile, closed=True)
def crate(m, T, mat='crate', full=True, key='crate'):
    """a fish box: 80 x 45 x 27 cm, open"""
    w, h, d, t = .80, .27, .45, .016; m.box((w, h, d), T * At((0, h / 2, 0)), faces='+x-x+z-z' if full else '+x-x+z-z', mat=mat, r=.01, key=key)
    I = T * At((0, t, 0))
    for a, L, dd in ((0, w, d), (180, w, d), (90, d, w), (270, d, w)): m.face(((-L / 2 + t, 0, -dd / 2 + t), (L - 2 * t, 0, 0), (0, h - t, 0)), I * At((0, 0, 0), rot('y', a)), mat=mat, inside=1, key=f'{key}in{a % 180}')
    m.face(((-w / 2 + t, 0, d / 2 - t), (w - 2 * t, 0, 0), (0, 0, -d + 2 * t)), I, mat=mat, inside=1, key=key + 'bot'); o = [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
    for i in range(4): a, b = np.array(o[i]), np.array(o[(i + 1) % 4]); k = 1 - 2 * t / np.array([w, d]); P = np.array([[(a[0], h, a[1]), (a[0] * k[0], h, a[1] * k[1])], [(b[0], h, b[1]), (b[0] * k[0], h, b[1] * k[1])]]); m.grid(T.p(P.reshape(-1, 3)).reshape(2, 2, 3), flip=True, mat=mat, key=f'{key}rim{i % 2}')
def vent(m, T):
    """a cowl ventilator"""
    m.lathe([(.12, 0), (.13, .01), (.10, .05), (.095, .10), (.095, .42)], T, n=12, tile='white', sharp=60); n, k = 12, 5; A = np.linspace(0, 2 * np.pi, n + 1); P = []
    for i in range(k + 1):
        a = i / k * 1.45; r = np.interp(i / k, [0, .5, .85, 1], [.095, .11, .15, .185]); c = V(0, .42 + np.sin(a) * .13, (1 - np.cos(a)) * .13); P.append(c + np.outer(np.cos(A), (r, 0, 0)) + np.outer(np.sin(A), rot('x', math.degrees(a)) @ V(0, 0, -r)))
    P = np.array(P); m.grid(T.p(P.reshape(-1, 3)).reshape(P.shape), flip=True, wrap=(False, True), tile='white'); Q = P[1:]; m.grid(T.p((Q * [.97, 1, .97]).reshape(-1, 3)).reshape(Q.shape), wrap=(False, True), tile='red')
def netheap(m, T):
    """a trawl thrown down in a heap, its head rope with floats on top"""
    g = np.random.default_rng(12); n, k = 17, 7; A, B = np.linspace(0, 2 * np.pi, n), np.linspace(0, 1, k); f = lambda a, b: .32 * (1 - b ** 2.2) * (1 + .22 * np.sin(3 * a + 1) * b + .16 * np.sin(5 * a + 2 * b * 3)) + .02 * np.sin(9 * a + 7 * b)
    P = np.array([[((.10 + .40 * b * (1 + .10 * np.sin(2 * a + 1) + .07 * np.sin(5 * a))) * np.cos(a) if b else 0, max(0, f(a, b)) if b < 1 else 0, (.62 * b * (1 + .10 * np.sin(3 * a) + .05 * np.sin(7 * a))) * np.sin(a) if b else 0) for b in B] for a in A]); m.grid(T.p(P.reshape(-1, 3)).reshape(P.shape), wrap=(True, False), mat='net', uv=np.stack([P[..., 0] + .7, P[..., 2] + .8], 2)); a = np.linspace(.3, 5.4, 26); q = np.stack([np.cos(a) * (.24 + .08 * np.sin(3 * a)), .30 + .06 * np.sin(4 * a), np.sin(a) * (.36 + .05 * np.cos(2 * a))], 1); q[:, 1] = [max(.05, f(x, .55)) + .05 for x in a]; m.tube(T.p(q), .011, 5, tile='ropetar')
    for i in range(1, 25, 3): d = unit(q[min(i + 1, 25)] - q[i - 1]); m.lathe([(.0, -.055), (.03, -.05), (.045, -.02), (.045, .02), (.03, .05), (0, .055)], T * At(q[i] + [0, .02, 0], frame(d) @ rot('x', 90)), n=8, tile='orange', sharp=80)
def tyre(m, T, key='tyre'):
    prof = [(.178, -.052), (.205, -.080), (.262, -.084), (.300, -.060), (.306, 0), (.300, .060), (.262, .084), (.205, .080), (.178, .052), (.262, .050), (.262, -.050), (.178, -.052)]; m.lathe(prof, T, n=16, mat='tyre', sharp=100, key=key)
def lifering(m, T, d=.74, node='fittings'):
    m.torus(d / 2 - .065, .062, T, 24, 8, squash=.8, mat='lifering', key='ring'); th = np.linspace(0, 2 * np.pi, 33); r = d / 2 + .005 + .035 * np.abs(np.sin(2 * th)); m.tube(T.p(np.stack([np.cos(th) * r, .0 * th, np.sin(th) * r], 1)), .006, 4, tile='rope', closed=True)
def oilskin(m, T, L, k):
    """a long oilskin coat on a hook: hood, shoulders, folds that fall straight"""
    n, r = 13, 8; A = np.linspace(-np.pi / 2, np.pi / 2, n); prof = [(0, .02), (.05, .05), (.10, .10), (.18, .17), (.30, .20), (.55, .20), (.80, .23), (1, .24)]; P = np.array([[(np.sin(a) * w * (1 + .10 * np.sin(5 * a + 2 * k)), -y * L, .012 + np.cos(a) * (.07 + .05 * y) * min(1, w / .12) * (1 + .28 * np.sin(6 * a + k + 3 * y))) for y, w in prof] for a in A]); m.grid(T.p(P.reshape(-1, 3)).reshape(P.shape), flip=True, mat='oilskin', color=['#c99a22', '#4f5a3a'][k]); m.tube([T.p((0, -.01, -.02)), T.p((0, -.01, .03)), T.p((0, .02, .045))], .006, 5, tile='brass')
def dial(m, T, r, i, tile='black', dens=4.):
    """an instrument: ring, and the face under its glass (which one: look_dial)"""
    m.lathe([(r * 1.04, 0), (r * 1.04, .004), (r, .012), (r * .9, .012), (r * .86, 0)], T * At((0, 0, 0), rot('x', 90)), n=16, tile=tile, sharp=50); m.disc(T * At((0, 0, .003)), r * .88, 16, mat='dial', face=i, dens=dens)
def fender(m, T, L=.98):
    """a boat's fender: a grey-white sausage of plastic on its line, which is L long down to its lower end"""
    B = T * At((0, -L, 0)); m.lathe([(0, 0), (.02, .0), (.026, .05), (.040, .065), (.070, .085), (.094, .125), (.10, .17), (.10, .52), (.094, .565), (.070, .605), (.040, .625), (.026, .64), (.022, .69), (0, .69)], B, n=16, mat='fenderskin', sharp=70, key='fender'); t = .64 - L; m.tube(T.p([(0, t, 0), (.004, t * .6, .002), (-.004, t * .25, 0), (0, .0, 0)]), .0075, 5, tile='rope', cap=(True, True)); m.torus(.018, .0075, T * At((0, t + .015, 0), rot('x', 90)), 9, 5, tile='rope')
