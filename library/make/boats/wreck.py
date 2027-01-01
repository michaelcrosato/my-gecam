# shipwreck: a coaster of 17 m that has lain on its side on a beach for thirty years: plates rusted through, frames showing, wheelhouse without a pane, mast in the sand. One model of the library (kind model); y = 0 is the
# ground, what lies deeper is left out. Its lines are those of the fishing boat (hull.py), half as large again and of steel.
import numpy as np
from kit import *
import fishing as F
K = 1.36; TURN = At((0, 1.20, .4), rot('x', -3) @ rot('z', -57)) # heeled to starboard, bow a little up
R = np.random.default_rng(1958)
def new():
    m = Model(8, tiles=dict(iron=dict(u=.9, v=.7, dens=.7, sheet='a', mat='wreckiron'), galv=dict(u=.9, v=.7, dens=.7, sheet='a', mat='wreckiron'), black=dict(u=.9, v=.7, dens=.7, sheet='a', mat='wreckiron'), red=dict(u=.9, v=.7, dens=.7, sheet='a', mat='wreckiron'), greypaint=dict(u=.9, v=.7, dens=.7, sheet='a', mat='wreckiron'))); m.node = 'wreck'; return m
def noise2(a, b, s=0): return sum(np.sin(a * f + p + 2.1 * np.sin(b * g + q)) * w for f, g, p, q, w in ((1.1, .9, 1 + s, 2, .5), (2.3, 1.7, .3 + s, 5, .3), (4.9, 4.1, 2.2, 1 + s, .22), (9.1, 7.7, 4 + s, 3, .12)))
def ragged(m, P, N, holes, mat, thick=.02, A=None, **kw):
    """a sheet of plates with holes: cells whose middle is `holes` fall out, and the corners along their rim are torn out of line; seen from both sides"""
    n, k = P.shape[:2]; gone = np.zeros((n - 1, k - 1), bool); c = (P[1:, 1:] + P[:-1, :-1] + P[1:, :-1] + P[:-1, 1:]) / 4; gone = holes(c); rim = np.zeros((n, k), bool); rim[1:, 1:] |= gone; rim[:-1, :-1] |= gone; rim[1:, :-1] |= gone; rim[:-1, 1:] |= gone; du, dv = np.gradient(P, axis=0), np.gradient(P, axis=1); j = R.uniform(-.42, .42, (n, k, 2)) * rim[..., None]; j[0] = j[-1] = 0; j[:, 0] = j[:, -1] = 0; P = P + du * j[..., :1] + dv * j[..., 1:] + N * (R.normal(0, .02, (n, k)) * rim)[..., None]; skip = lambda a, b: gone[a, b]
    m.grid(P, N=N, skip=skip, flip=kw.pop('flip', False), mat=mat, A=A, **kw); return P, gone, skip
def build():
    m = new(); H = F.H; t = np.linspace(0, 1, 47); t = t * .7 + .3 * (.5 - .5 * np.cos(np.pi * t)); rows = [*H.heights(13), *[F.lerp(F.DECK, F.RAIL, x) for x in (.34, .67, 1.)]]; B = H.surface(rows, t); N = H.normals(B); A = np.stack(np.meshgrid(t * 12.4 * K, np.arange(len(rows)) * .27, indexing='ij'), 2)
    for s in (1, -1): # the side that lies up has the great holes, the other is in the sand
        th = .50 if s < 0 else .74; f = lambda c, th=th, s=s: (noise2(c[..., 2] * .75 + 3 * s, c[..., 1] * 1.9 + s, s) > th + .5 * (c[..., 2] < -4.6) + .35 * (np.abs(c[..., 1] + 1.2) < .35)); q = B * [s, 1, 1]; P, g, sk = ragged(m, q, N * [s, 1, 1], f, 'wreckplate', flip=s > 0, A=A); m.grid(P - N * [s, 1, 1] * .018, N=-N * [s, 1, 1], skip=sk, flip=s < 0, mat='wreckplate', inside=1, A=A, dens=.6)
        for z in np.arange(-4.6, 5.6, .74): # frames
            h = [H.at(r, z) for r in rows]; p = np.array(h[1:]) * [s, 1, 1]; n = H.normals(np.array(h[1:])) * [s, 1, 1]; m.sweep(p - n * .02, [(-.03, .012), (.03, .012), (.03, .10), (.012, .10), (.012, .03), (-.03, .03), (-.03, .012)], ups=-n, tile='iron', sharp=20)
    # transom, keel and stem, rudder
    ys = np.linspace(0, F.RAIL[2], 7); u = np.linspace(-1, 1, 7); T = np.stack([np.stack([k * H.transom(ys), ys, H.stern(ys)], 1) for k in u]); m.grid(T, mat='wreckplate', A=np.stack([T[..., 0] + 3, T[..., 1]], 2)); m.grid(T - [0, 0, .02], flip=True, mat='wreckplate', inside=1, dens=.6, A=np.stack([T[..., 0] + 3, T[..., 1]], 2))
    y = np.array([2.44, 1.7, .9, .15, -.5, -.93, -1.05]); st = np.stack([H.stem(y), y], 1); out = st + np.array([[-.10, .02]] * 4 + [[-.12, -.06], [-.09, -.14], [-.02, -.20]]); inn = np.r_[st + [.06, 0], [[1.0, -1.02], [3.2, -.86], [4.75, -.44]]]; out = np.r_[out, [[1.0, -1.40], [3.2, -1.50], [4.75, -1.56]]]
    for s in (1, -1): m.grid(np.stack([np.stack([np.full(10, s * .05), inn[:, 1], inn[:, 0]], 1), np.stack([np.full(10, s * .04), out[:, 1], out[:, 0]], 1)], 1), flip=s < 0, mat='wreckplate', dens=.6, A=np.zeros((10, 2, 2)))
    e = np.stack([np.stack([np.full(10, s * .04), out[:, 1], out[:, 0]], 1) for s in (-1, 1)], 1); m.grid(e, tile='iron'); m.box((.05, 1.2, .62), At((0, -.80, 5.78), rot('x', 11) @ rot('y', 24)), tile='iron')
    m.beam((0, .1, 5.72), (0, -1.5, 5.42), .07, .10, tile='iron', up=(0, 0, 1)); m.lathe([(0, -.16), (.06, -.13), (.09, .0), (.09, .10), (0, .12)], At((0, -1.0, 5.0), rot('x', 90)), n=9, tile='iron')
    for i in (0, 1, 3): w, L = np.linspace(-1, 1, 3), np.linspace(.07, .42, 5); q = np.stack([np.stack([w * .11 * np.sqrt(np.maximum(.02, 1 - ((l - .24) / .21) ** 2)), np.full(3, l), w * .10 * (.75 - .9 * l)], 1) for l in L]); [m.grid(At((0, -1.0, 5.0), rot('z', i * 90 + 20)).p(q.reshape(-1, 3)).reshape(q.shape), flip=f, tile='iron') for f in (False, True)]
    # deck with a black hold, fallen in at places
    z = np.linspace(-5.7, 5.9, 40); k = np.linspace(-1, 1, 15); D = np.stack([np.stack([k * (H.at(F.DECK, q)[0] - .03), [F.deck_y(q, a * float(H.at(F.DECK, q)[0])) for a in k], np.full(15, q)], 1) for q in z]); sag_ = -.10 * np.clip(noise2(D[..., 2] * 1.1, D[..., 0] * 1.6, 3), 0, 1); D[..., 1] += sag_; hold = lambda c: ((np.abs(c[..., 0]) < .80) & (c[..., 2] > -2.9) & (c[..., 2] < -.7)) | (noise2(c[..., 2] * .8 + 7, c[..., 0] * 1.5, 5) > .66); n = np.tile(V(0, 1, 0), (40, 15, 1)); P, g, sk = ragged(m, D, n, hold, 'wreckdeck', A=np.stack([D[..., 2] + 6, D[..., 0] + 2], 2)); m.grid(P - [0, .02, 0], N=-n, skip=sk, flip=True, mat='wreckplate', inside=1, dens=.35, A=np.stack([D[..., 2] + 6, D[..., 0] + 2], 2))
    for a, b, c, d in (((-.84, -2.95), (.84, -2.95), 0, -1), ((.84, -2.95), (.84, -.68), 1, 0), ((.84, -.68), (-.84, -.68), 0, 1), ((-.84, -.68), (-.84, -2.95), -1, 0)): p, q = V(a[0], .60, a[1]), V(b[0], .60, b[1]); m.beam(p + [0, .12, 0], q + [0, .10, 0], .02, .52, tile='iron', r=0)
    # wheelhouse: thin walls with holes where panes were, its roof hangs
    w, z0, z1, y0, y1 = 1.12, 1.25, 3.85, .52, 2.95; hw = [(.30, 1.42, .95, 2.05), (1.25, 1.42, 1.9, 2.05)]; hf = [(.18, 1.42, .70, 2.05), (.86, 1.42, 1.38, 2.05), (1.54, 1.42, 2.06, 2.05)]
    for P_, r, L, hs in ((V(w, y0, z1), V(0, 0, -1), z1 - z0, hw), (V(-w, y0, z0), V(0, 0, 1), z1 - z0, [(.35, 0.02, 1.05, 1.95), (1.35, 1.42, 1.95, 2.05)]), (V(w, y0, z0), V(-1, 0, 0), 2 * w, hf), (V(-w, y0, z1), V(1, 0, 0), 2 * w, [(.3, 1.42, .9, 2.05), (1.2, .5, 1.75, 1.2)])):
        no = np.cross(r, V(0, 1, 0)); m.face((P_, r * L, V(0, y1 - y0, 0)), HERE, hs, mat='wreckwall'); m.face((P_ + r * L - no * .02, -r * L, V(0, y1 - y0, 0)), HERE, [(L - b, lo, L - a, hi) for a, lo, b, hi in hs], mat='wreckwall', dens=.6)
        for a, lo, b, hi in hs: [m.beam(P_ + r * p + V(0, q, 0) + no * .012, P_ + r * p2 + V(0, q2, 0) + no * .012, .04, .02, up=no, tile='iron', r=0, ends=False) for p, q, p2, q2 in ((a, lo, b, lo), (a, hi, b, hi), (a, lo, a, hi), (b, lo, b, hi))]
    u, v = np.meshgrid(np.linspace(-1.25, 1.25, 11), np.linspace(1.0, 4.05, 12), indexing='ij'); Y = y1 + .05 * (1 - (u / 1.25) ** 2) - .25 * np.clip(u - .3, 0, 1) ** 1.5 * np.clip(v - 2.2, 0, 2) - .03 * noise2(u * 2, v * 2, 1); G = np.stack([u, Y, v], 2); hol = lambda c: (noise2(c[..., 2] * 1.6 + 2, c[..., 0] * 2.2, 8) > .62); n = np.tile(V(0, 1, 0), (11, 12, 1)); P, g, sk = ragged(m, G, n, hol, 'wreckwall', flip=True, A=np.stack([u, v], 2)); m.grid(P - [0, .02, 0], N=-n, skip=sk, mat='wreckwall', dens=.5, A=np.stack([u, v], 2))
    m.tube([(-.7, 2.95, 3.3), (-.7, 3.5, 3.3), (-.78, 3.75, 3.36)], .09, 9, tile='iron', cap=(False, True))
    # what is left of the rail, the mast's stump, the winch
    for s in (1, -1):
        for a, b in ((1.3, 2.4), (3.3, 5.6)) if s < 0 else ((2.2, 4.5),): p = [H.at(F.RAIL, z) * [s, 1, 1] + V(-.03 * s, .30 + .05 * math.sin(z * 5 + s) - (.18 if i == 0 else 0), .05 * math.sin(z * 9)) for i, z in enumerate(np.linspace(a, b, 5))]; m.tube(p, .020, 5, tile='iron', cap=(True, True)); [m.tube([H.at(F.RAIL, z) * [s, 1, 1] + V(-.03 * s, 0, 0), H.at(F.RAIL, z) * [s, 1, 1] + V(-.03 * s + .04, .32, .03)], .018, 5, tile='iron') for z in np.linspace(a + .1, b - .1, 3)]
    m.tube([(0, .7, -3.3), (.01, 1.9, -3.32), (.10, 2.35, -3.38)], [.12, .115, .10], 11, tile='iron', cap=(False, True)); F.m.charts.clear(); F.winch(); W = F.m.charts[:]; F.m.charts.clear()
    for c in W: c.node, c.tile, c.sheet, c.key, c.par = 'wreck', 'iron', None, None, {}; m.add(c)
    P = lambda v: TURN.p(np.asarray(v, float) * K)
    for c in m.charts: c.P = P(c.P); c.N = TURN.n(c.N)
    # the mast lies in the sand beside her, a stay still on it
    a, b = V(4.3, .10, -5.2), V(9.0, .16, .6); m.tube([a + (b - a) * x + V(0, .03 * math.sin(x * 5), 0) for x in np.linspace(0, 1, 6)], np.linspace(.13, .08, 6), 10, tile='iron', cap=(True, True)); c = a + (b - a) * .72; m.box((1.3, .07, .07), At(c + V(0, .10, 0), rot('y', 40) @ rot('z', 6)), tile='iron'); m.tube(smooth([b, b + V(-1.2, -.10, .5), V(6.0, .03, 1.9), V(4.6, .03, .9), V(3.6, .35, -1.6)], 18), .012, 4, tile='iron')
    for c in m.charts: # nobody sees what is under the ground
        k = (c.P[c.T][..., 1].max(1) > -.35); c.T = c.T[k]; used = np.unique(c.T)
        if len(used) and len(used) < len(c.P): back = np.zeros(len(c.P), int); back[used] = np.arange(len(used)); c.P, c.N, c.UV, c.A, c.T = c.P[used], c.N[used], c.UV[used], c.A[used], back[c.T]
    m.charts = [c for c in m.charts if len(c.T)]; return m
if __name__ == '__main__': import sys; m = build(); P = np.concatenate([c.P for c in m.charts]); print(m.tris(), P.min(0).round(2), P.max(0).round(2)); glb(m, sys.argv[1] + '/raw.glb')
