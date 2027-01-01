# Shapes for boats and harbour things: everything is a "chart", a piece of surface that knows its own flat size in metres. So nothing is unwrapped afterwards: the packer lays the
# charts into one or two square pictures, paint.py paints each of them in metres, and a plank is as wide on the picture as it is on the boat. Used by fishing.py, rescue.py, skiff.py, things.py.
# Metres, Y up, -Z is the bow, +X starboard, y = 0 the still water line. Needs numpy only (the painting needs more, see paint.py).
import json, math, struct
import numpy as np
V = lambda *a: np.array(a, float)
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def rot(axis, deg):
    """turns about x, y or z (right-handed), or about any axis"""
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    if axis == 'x': return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], float)
    if axis == 'y': return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], float)
    if axis == 'z': return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], float)
    x, y, z = unit(axis); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])
def frame(z, up=(0, 1, 0)):
    """a turn whose third axis is z and whose second is as near to `up` as can be"""
    z = unit(z); x = np.cross(up, z)
    if np.linalg.norm(x) < 1e-6: x = np.cross((1, 0, 0), z)
    x = unit(x); return np.stack([x, np.cross(z, x), z], 1)
class At:
    """a place: turn and shift. At(p) * At(q) puts q's place into p's"""
    def __init__(s, t=(0, 0, 0), R=None): s.t = np.asarray(t, float); s.R = np.eye(3) if R is None else np.asarray(R, float)
    def __mul__(s, o): return At(s.t + s.R @ o.t, s.R @ o.R)
    def p(s, P): return np.asarray(P, float) @ s.R.T + s.t
    def n(s, N): return np.asarray(N, float) @ s.R.T
HERE = At()

class Chart:
    """P, N: points and normals; UV: metres on the flat picture; T: triangles; A: further numbers per point that the painter wants (which plank, how far along it).
    key: charts with the same key share one piece of picture (eight tyres, one painted); the first of them is the one that is painted. tile: UV lies in a shared swatch of that name."""
    __slots__ = 'P N UV T A node mat par dens key tile sheet'.split()
    def __init__(s, P, N, UV, T, node, mat, par=None, dens=1., key=None, A=None, tile=None, sheet=None):
        s.P, s.N, s.UV, s.T = np.asarray(P, float), np.asarray(N, float), np.asarray(UV, float), np.asarray(T, int).reshape(-1, 3); s.node, s.mat, s.par, s.dens, s.key, s.tile, s.sheet = node, mat, par or {}, dens, key, tile, sheet; s.A = np.zeros((len(s.P), 2)) if A is None else np.asarray(A, float)

class Model:
    def __init__(s, seed=1, tiles=None): s.charts = []; s.rng = np.random.default_rng(seed); s.node = 'fittings'; s.origin = {}; s.sheet = 'a'; s.tiles = tiles or {}
    def add(s, c):
        if c.tile: # a small part takes its colour from somewhere in the swatch, each from another place; what is larger than the swatch is squeezed into it
            t = s.tiles[c.tile]; c.sheet, c.mat = t['sheet'], t['mat']
            if not c.par.pop('laid', 0):
                q = c.UV - c.UV.min(0); w = q.max(0)
                for k, room in enumerate((t['u'], t['v'])): q[:, k] = q[:, k] * room / w[k] if w[k] > room else q[:, k] + s.rng.random() * (room - w[k])
                c.UV = q
            c.par = dict(t.get('par', {}))
        c.sheet = c.sheet or s.sheet; s.charts.append(c); return c
    def _of(s, kw): return dict(node=kw.pop('node', s.node), mat=kw.pop('mat', 'plain'), dens=kw.pop('dens', 1.), key=kw.pop('key', None), tile=kw.pop('tile', None), sheet=kw.pop('sheet', None)), kw

    # --- surfaces
    def grid(s, P, uv=None, flip=False, skip=None, A=None, wrap=(False, False), flat=False, N=None, **kw):
        """A surface from rows of points P[i, j]. The picture's u runs along i, v along j, both as long as the surface is there, unless uv is given. skip(i, j): that cell is a hole. wrap: the last row is the first again, so the shading runs on."""
        o, par = s._of(kw); P = np.asarray(P, float); n, m = P.shape[:2]
        if uv is None:
            du = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1); dv = np.linalg.norm(np.diff(P, axis=1), axis=2); dv = dv[dv.sum(1).argmax()]; U, W = np.concatenate([[0], np.cumsum(du)]), np.concatenate([[0], np.cumsum(dv)]); uv = np.stack(np.meshgrid(U, W, indexing='ij'), 2)
        uv = np.asarray(uv, float)
        if N is None:
            gu, gv = np.empty_like(P), np.empty_like(P); gu[1:-1], gu[0], gu[-1] = P[2:] - P[:-2], P[1] - P[0], P[-1] - P[-2]; gv[:, 1:-1], gv[:, 0], gv[:, -1] = P[:, 2:] - P[:, :-2], P[:, 1] - P[:, 0], P[:, -1] - P[:, -2]
            if wrap[0]: gu[0] = gu[-1] = P[1] - P[-2]
            if wrap[1]: gv[:, 0] = gv[:, -1] = P[:, 1] - P[:, -2]
            N = np.cross(gu, gv); L = np.linalg.norm(N, axis=2)
            if (L < 1e-12).any(): # where a row shrinks to a point its neighbour knows the way
                for i, j in zip(*np.where(L < 1e-12)):
                    for a, b in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                        if 0 <= a < n and 0 <= b < m and L[a, b] > 1e-12: N[i, j] = N[a, b]; break
            N = unit(N) * (-1 if flip else 1)
        I = np.arange(n * m).reshape(n, m); T = []
        for i in range(n - 1):
            for j in range(m - 1):
                if skip and skip(i, j): continue
                a, b, c, d = I[i, j], I[i + 1, j], I[i + 1, j + 1], I[i, j + 1]
                q = [(a, b, c), (a, c, d)] if np.linalg.norm(P[i, j] - P[i + 1, j + 1]) <= np.linalg.norm(P[i + 1, j] - P[i, j + 1]) else [(a, b, d), (b, c, d)]
                T += [(x, z, y) if flip else (x, y, z) for x, y, z in q]
        P, N, uv, A = P.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2), None if A is None else np.asarray(A, float).reshape(-1, np.shape(A)[-1]); T = np.array(T, int).reshape(-1, 3)
        k = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) > 1e-10; T = T[k]
        if flat: P, uv = P[T].reshape(-1, 3), uv[T].reshape(-1, 2); A = None if A is None else A[T].reshape(len(P), -1); N = np.repeat(unit(np.cross(P[1::3] - P[::3], P[2::3] - P[::3])), 3, 0); T = np.arange(len(P)).reshape(-1, 3)
        used = np.unique(T); back = np.zeros(len(P), int); back[used] = np.arange(len(used)); return s.add(Chart(P[used], N[used], uv[used], back[T], par=par, A=None if A is None else A[used], **o))
    def face(s, P, at=HERE, holes=(), **kw):
        """A flat piece: P = corner, (right, up) as vectors with their lengths; holes: (x0, y0, x1, y1) in metres from the corner. Seen from the side to which right x up points."""
        o, par = s._of(kw); c, r, u = (np.asarray(x, float) for x in P); W, H = np.linalg.norm(r), np.linalg.norm(u); xs, ys = sorted({0., W, *[q for h in holes for q in (h[0], h[2])]}), sorted({0., H, *[q for h in holes for q in (h[1], h[3])]}); n = unit(np.cross(r, u)); pts, T, I = [], [], {}
        def pt(x, y):
            k = (round(x, 6), round(y, 6))
            if k not in I: I[k] = len(pts); pts.append(k)
            return I[k]
        for i in range(len(xs) - 1): # strips from bottom to top, as long as nothing is in the way: few triangles
            j = 0
            while j < len(ys) - 1:
                inside = lambda q: any(h[0] < (xs[i] + xs[i + 1]) / 2 < h[2] and h[1] < (ys[q] + ys[q + 1]) / 2 < h[3] for h in holes)
                if inside(j): j += 1; continue
                a, b, e, f = pt(xs[i], ys[j]), pt(xs[i + 1], ys[j]), pt(xs[i + 1], ys[j + 1]), pt(xs[i], ys[j + 1]); T += [(a, b, e), (a, e, f)]; j += 1
        q = np.array(pts, float); return s.add(Chart(at.p(c + q[:, :1] * r / W + q[:, 1:] * u / H), np.tile(at.n(n), (len(q), 1)), q, T, par=par, **o))
    def poly(s, pts, at=HERE, flip=False, **kw):
        """A flat polygon without holes in the x-y plane of `at`, facing its +z (flip: -z)."""
        o, par = s._of(kw); q = np.asarray(pts, float); T = earclip(q); T = [(a, c, b) for a, b, c in T] if flip else T; return s.add(Chart(at.p(np.c_[q, np.zeros(len(q))]), np.tile(at.n([0, 0, -1 if flip else 1]), (len(q), 1)), (q - q.min(0)) * ([-1, 1] if flip else [1, 1]) + ([np.ptp(q[:, 0]), 0] if flip else [0, 0]), T, par=par, **o))
    # --- solids
    def box(s, size, at=HERE, r=.004, faces='+x-x+y-y+z-z', per=None, **kw):
        """A box around the middle of `at` with edges broken by r (0: sharp). All its faces lie in one row on the picture. faces: only those are made (what stands on the deck needs no underside). per: {'+y': {...}} other settings for one face."""
        w, h, d = (float(x) for x in size); r = min(r, w * .3, h * .3, d * .3); fs = [faces[i:i + 2] for i in range(0, len(faces), 2)]; k = kw.pop('key', None)
        F = {'+x': ((w / 2, 0, 0), (0, 0, -1), (0, 1, 0), d, h), '-x': ((-w / 2, 0, 0), (0, 0, 1), (0, 1, 0), d, h), '+y': ((0, h / 2, 0), (1, 0, 0), (0, 0, -1), w, d), '-y': ((0, -h / 2, 0), (1, 0, 0), (0, 0, 1), w, d), '+z': ((0, 0, d / 2), (1, 0, 0), (0, 1, 0), w, h), '-z': ((0, 0, -d / 2), (-1, 0, 0), (0, 1, 0), w, h)}
        for f in fs:
            c, a, b, W, H = F[f]; c, a, b = V(*c), V(*a), V(*b); n = np.cross(a, b); has = [('+' if g > 0 else '-') + 'xyz'[int(np.argmax(np.abs(x)))] in fs for x, g in ((a, -a.sum()), (a, a.sum()), (b, -b.sum()), (b, b.sum()))]; e = [r if q else 0. for q in has]
            # the face itself, and half of each broken edge: shading runs from the face to the middle of the edge, as on worn wood
            xs, ys = [-W / 2] + ([-W / 2 + r] if e[0] else []) + ([W / 2 - r] if e[1] else []) + [W / 2], [-H / 2] + ([-H / 2 + r] if e[2] else []) + ([H / 2 - r] if e[3] else []) + [H / 2]; t, k3 = .2929 * r, .4226 * r; P, N, U = [], [], []
            for i, x in enumerate(xs):
                for j, y in enumerate(ys):
                    ex, ey = (-1 if i == 0 and e[0] else 1 if i == len(xs) - 1 and e[1] else 0), (-1 if j == 0 and e[2] else 1 if j == len(ys) - 1 and e[3] else 0); q = k3 if ex and ey else t; P.append(c + a * (x - ex * q) + b * (y - ey * q) - n * (q if ex or ey else 0)); N.append(unit(n + a * ex + b * ey)); U.append((x + W / 2, y + H / 2))
            I = np.arange(len(P)).reshape(len(xs), len(ys)); T = [q for i in range(len(xs) - 1) for j in range(len(ys) - 1) for q in ((I[i, j], I[i + 1, j], I[i + 1, j + 1]), (I[i, j], I[i + 1, j + 1], I[i, j + 1]))]
            o, par = s._of({**kw, **(per or {}).get(f, {})}); o['key'] = k and f'{k}{f}'; s.add(Chart(at.p(P), at.n(N), U, T, par={'edges': 1, **par}, **o))
    def beam(s, a, b, w, h, up=(0, 1, 0), r=.004, ends=True, **kw):
        """A straight timber from a to b, w wide and h high."""
        a, b = np.asarray(a, float), np.asarray(b, float); s.box((w, h, np.linalg.norm(b - a)), At((a + b) / 2, frame(b - a, up)), r=r, faces='+x-x+y-y' + ('+z-z' if ends else ''), **kw)
    def tube(s, path, r, n=8, cap=(False, False), closed=False, tile=None, period=None, twist=0., flat_uv=True, **kw):
        """A pipe or rope along points. r: one radius or one per point. tile, period: its picture is a swatch that begins anew every `period` metres, for ropes and wires."""
        o, par = s._of(kw); Q = np.asarray(path, float); m = len(Q); R = np.broadcast_to(np.asarray(r, float), (m,)).copy(); d = np.empty_like(Q); d[1:-1], d[0], d[-1] = Q[2:] - Q[:-2], Q[1] - Q[0], Q[-1] - Q[-2]
        if closed: d[0] = d[-1] = Q[1] - Q[-2]
        d = unit(d); x = np.cross(d[0], (0, 1, 0) if abs(d[0][1]) < .9 else (1, 0, 0)); x = unit(x); X = [x]
        for i in range(1, m): x = X[-1] - d[i] * (X[-1] @ d[i]); X.append(unit(x)) # carried along, never spun
        X = np.array(X); Y = np.cross(d, X); A = np.linspace(0, 2 * np.pi, n + 1); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]); ring = np.cos(A)[None, :, None] * X[:, None] + np.sin(A)[None, :, None] * Y[:, None]; P = Q[:, None] + ring * R[:, None, None]; C = 2 * np.pi * R.max()
        if tile:
            cuts = [0]; period = period or s.tiles[tile]['u']; round_ = s.tiles[tile]['v']
            for i in range(1, m - 1):
                if L[i + 1] - L[cuts[-1]] > period + 1e-6: cuts.append(i)
            cuts.append(m - 1)
            for a, b in zip(cuts, cuts[1:]):
                uv = np.stack(np.meshgrid(np.minimum(L[a:b + 1] - L[a], period), A / (2 * np.pi) * round_, indexing='ij'), 2); s.grid(P[a:b + 1], uv, N=ring[a:b + 1], tile=tile, flip=True, laid=1, **{k: v for k, v in o.items() if k != 'tile'}, **par)
        else: s.grid(P, np.stack(np.meshgrid(L, A * C / (2 * np.pi), indexing='ij'), 2), N=ring, flip=True, **{k: v for k, v in o.items() if k != 'tile'}, **par)
        for end, on in ((0, cap[0]), (-1, cap[1])):
            if on: s.disc(At(Q[end], frame(d[end] * (-1 if end == 0 else 1))), R[end], n, tile=tile, **{k: v for k, v in o.items() if k not in ('tile', 'key')}, key=o['key'] and f"{o['key']}cap{end}", **par)
    def disc(s, at, r, n=12, r0=0., **kw):
        """A round plate facing +z of `at`; r0: a hole in its middle."""
        o, par = s._of(kw); A = np.linspace(0, 2 * np.pi, n + 1)[:-1]; q = np.c_[np.cos(A), np.sin(A)]; tile = o['tile']
        if r0: P = np.r_[q * r, q * r0]; T = [t for i in range(n) for t in ((i, (i + 1) % n, n + (i + 1) % n), (i, n + (i + 1) % n, n + i))]
        else: P = q * r; T = [(0, i, i + 1) for i in range(1, n - 1)]
        uv = P + r
        s.add(Chart(at.p(np.c_[P, np.zeros(len(P))]), np.tile(at.n([0, 0, 1]), (len(P), 1)), uv, T, par={'edges': 1, **par}, **o))
    def lathe(s, prof, at=HERE, n=16, sharp=30., arc=360., close=True, **kw):
        """A turned thing: prof = (radius, height) from bottom to top along +y of `at`. Edges sharper than `sharp` degrees stay edges. Its picture: once round is u, along the profile is v."""
        o, par = s._of(kw); q = np.asarray(prof, float); A = np.radians(np.linspace(0, arc, n + 1)); d = np.diff(q, axis=0); L = np.concatenate([[0], np.cumsum(np.hypot(*d.T))]); C = np.radians(arc) * max(np.abs(q[:, 0]).max(), 1e-3); runs, a = [], 0
        for i in range(1, len(q) - 1):
            u, w = unit(d[i - 1]), unit(d[i])
            if math.degrees(math.acos(max(-1, min(1, u @ w)))) > sharp: runs.append((a, i)); a = i
        runs.append((a, len(q) - 1)); k = o.pop('key')
        for e, (a, b) in enumerate(runs):
            nn = np.array([unit((d[max(a, i - 1)] + d[min(b - 1, i)]) if a < i < b else d[a] if i == a else d[b - 1]) for i in range(a, b + 1)]); P = np.stack([np.outer(np.sin(A), q[a:b + 1, 0]), np.tile(q[a:b + 1, 1], (n + 1, 1)), np.outer(np.cos(A), q[a:b + 1, 0])], 2); N = np.stack([np.outer(np.sin(A), nn[:, 1]), np.tile(-nn[:, 0], (n + 1, 1)), np.outer(np.cos(A), nn[:, 1])], 2)
            uv = np.stack(np.meshgrid(A / A[-1] * C, L[a:b + 1] - L[a], indexing='ij'), 2); s.grid(at.p(P.reshape(-1, 3)).reshape(P.shape), uv, N=at.n(N.reshape(-1, 3)).reshape(P.shape), key=k and f'{k}/{e}', **o, **par)
    def torus(s, R, r, at=HERE, n=24, m=10, squash=1., arc=360., **kw):
        """A ring about +y of `at`."""
        A, B = np.radians(np.linspace(0, arc, n + 1)), np.linspace(0, 2 * np.pi, m + 1); a, b = np.meshgrid(A, B, indexing='ij'); q = R + r * np.cos(b); P = np.stack([q * np.sin(a), r * squash * np.sin(b), q * np.cos(a)], 2); N = np.stack([np.cos(b) * np.sin(a), np.sin(b), np.cos(b) * np.cos(a)], 2); uv = np.stack([a * R, b * r], 2)
        s.grid(at.p(P.reshape(-1, 3)).reshape(P.shape), uv, N=at.n(N.reshape(-1, 3)).reshape(P.shape), flip=False, **kw)
    def sweep(s, path, prof, up=(0, 1, 0), closed=False, sharp=30., ups=None, ends=(False, False), flip=False, parts=None, **kw):
        """A profile (x to the side, y up) carried along points, upright all the way. Every edge of the profile sharper than `sharp` is an edge. parts: {run: settings} for single sides of it."""
        o, par = s._of(kw); Q = np.asarray(path, float); d = np.empty_like(Q); d[1:-1], d[0], d[-1] = unit(Q[1:-1] - Q[:-2]) + unit(Q[2:] - Q[1:-1]), Q[1] - Q[0], Q[-1] - Q[-2]
        if closed: d[0] = d[-1] = unit(Q[1] - Q[0]) + unit(Q[-1] - Q[-2])
        d = unit(d); U = np.broadcast_to(np.asarray(up if ups is None else ups, float), Q.shape); X = unit(np.cross(d, U)); Y = np.cross(X, d); seg = unit(np.diff(Q, axis=0)); mit = np.ones(len(Q)); mit[1:-1] = 1 / np.clip((d[1:-1] * seg[1:]).sum(1), .5, 1)
        q = np.asarray(prof, float); P = Q[:, None] + X[:, None] * (q[None, :, :1] * mit[:, None, None]) + Y[:, None] * q[None, :, 1:]; e = np.diff(q, axis=0); L = np.concatenate([[0], np.cumsum(np.hypot(*e.T))]); W = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]); runs, a = [], 0
        for i in range(1, len(q) - 1):
            if math.degrees(math.acos(max(-1, min(1, unit(e[i - 1]) @ unit(e[i]))))) > sharp: runs.append((a, i)); a = i
        runs.append((a, len(q) - 1)); k = o.pop('key')
        for z, (a, b) in enumerate(runs): kk = {**o, **par, **(parts or {}).get(z, {})}; s.grid(P[:, a:b + 1], np.stack(np.meshgrid(W, L[a:b + 1] - L[a], indexing='ij'), 2), flip=flip, wrap=(closed, False), key=k and f'{k}/{z}', **kk)
        for i, on in ((0, ends[0]), (-1, ends[1])):
            if on:
                R = np.stack([X[i], Y[i], np.cross(X[i], Y[i])], 1); poly = q if abs(q[0] - q[-1]).sum() > 1e-9 else q[:-1]; T = earclip(poly); n = d[i] * (-1 if i == 0 else 1); w = np.cross(P[i][T[0][1]] - P[i][T[0][0]], P[i][T[0][2]] - P[i][T[0][0]]); T = [(a, c, b) for a, b, c in T] if w @ n < 0 else T; s.add(Chart(P[i][:len(poly)], np.tile(n, (len(poly), 1)), poly - poly.min(0), T, par=dict(par), key=k and f'{k}end{i}', **o))
    def put(s, things, at, node=None, key=True):
        """The same charts once more somewhere else, with the same pictures."""
        for c in things:
            if c.key is None and c.tile is None: c.key = f'#{id(c)}'
            s.add(Chart(at.p(c.P), at.n(c.N), c.UV, c.T, node or c.node, c.mat, {**c.par, 'laid': 1} if c.tile else c.par, c.dens, c.key, c.A, c.tile, c.sheet))
    def mirror(s, things, node=None):
        """The same on the other side of the boat, with the same pictures."""
        for c in list(things):
            if c.key is None and c.tile is None: c.key = f'#{id(c)}'
            m = s.add(Chart(c.P * [-1, 1, 1], c.N * [-1, 1, 1], c.UV, c.T[:, [0, 2, 1]], node or c.node, c.mat, {**c.par, 'laid': 1} if c.tile else c.par, c.dens, c.key, c.A, c.tile, c.sheet))
    def since(s, k): return s.charts[k:]
    def move(s, things, at):
        for c in things: c.P, c.N = at.p(c.P), at.n(c.N)
    def tris(s, node=None): return sum(len(c.T) for c in s.charts if node is None or c.node == node)

def earclip(q):
    """triangles of a simple polygon, anticlockwise"""
    q = np.asarray(q, float); n = len(q); I = list(range(n)); area = sum(q[i][0] * q[(i + 1) % n][1] - q[(i + 1) % n][0] * q[i][1] for i in range(n)); I = I if area > 0 else I[::-1]; out = []; cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(I) > 3:
        best = None
        for k in range(len(I)):
            a, b, c = I[k - 1], I[k], I[(k + 1) % len(I)]; w = cr(q[a], q[b], q[c])
            if w <= 1e-12: continue
            if any(cr(q[a], q[b], q[p]) >= -1e-12 and cr(q[b], q[c], q[p]) >= -1e-12 and cr(q[c], q[a], q[p]) >= -1e-12 for p in I if p not in (a, b, c)): continue
            l = np.linalg.norm(q[a] - q[c]); best = (l, k, (a, b, c)) if best is None or l < best[0] else best
        if best is None: k = min(range(len(I)), key=lambda k: abs(cr(q[I[k - 1]], q[I[k]], q[I[(k + 1) % len(I)]]))); I.pop(k); continue
        out.append(best[2]); I.pop(best[1])
    out.append(tuple(I)); return out if area > 0 else [(a, b, c) for a, b, c in out]
def smooth(points, n, closed=False):
    """a fair curve through points (Catmull-Rom by chord length), n points along it, evenly spaced"""
    p = np.asarray(points, float)
    if closed: p = np.r_[p[-2:-1], p, p[1:2]]
    else: p = np.r_[[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** .5 + 1e-9)]); out = []
    for i in range(1, len(p) - 2):
        for u in np.linspace(t[i], t[i + 1], 24, endpoint=False):
            a1, a2, a3 = (p[i - 1] * (t[i] - u) + p[i] * (u - t[i - 1])) / (t[i] - t[i - 1]), (p[i] * (t[i + 1] - u) + p[i + 1] * (u - t[i])) / (t[i + 1] - t[i]), (p[i + 1] * (t[i + 2] - u) + p[i + 2] * (u - t[i + 1])) / (t[i + 2] - t[i + 1]); b1, b2 = (a1 * (t[i + 1] - u) + a2 * (u - t[i - 1])) / (t[i + 1] - t[i - 1]), (a2 * (t[i + 2] - u) + a3 * (u - t[i])) / (t[i + 2] - t[i]); out.append((b1 * (t[i + 1] - u) + b2 * (u - t[i])) / (t[i + 1] - t[i]))
    out.append(p[-2]); out = np.array(out); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]); return np.stack([np.interp(np.linspace(0, L[-1], n), L, out[:, k]) for k in range(out.shape[1])], 1)
def sag(a, b, drop, n=10):
    """a rope that hangs between two points"""
    t = np.linspace(0, 1, n)[:, None]; a, b = np.asarray(a, float), np.asarray(b, float); return a + (b - a) * t - V(0, 1, 0) * (4 * drop * t * (1 - t))
def pchip(xs, ys):
    """a curve through values that never swings beyond them"""
    x, y = np.asarray(xs, float), np.asarray(ys, float); h, d = np.diff(x), np.diff(y) / np.diff(x); m = np.zeros(len(x)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1): m[i] = 0 if d[i - 1] * d[i] <= 0 else 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])
    def f(q):
        q = np.asarray(q, float); i = np.clip(np.searchsorted(x, q) - 1, 0, len(x) - 2); t = (q - x[i]) / h[i]; a = t * t * (3 - 2 * t); out = y[i] * (1 - a) + y[i + 1] * a + h[i] * (t * (1 - t) ** 2 * m[i] - t * t * (1 - t) * m[i + 1]); return np.where(q < x[0], y[0] + m[0] * (q - x[0]), np.where(q > x[-1], y[-1] + m[-1] * (q - x[-1]), out))
    return f

# --- laying the charts into pictures
class Layout: pass
def pack(model, size=2048, pad=3, sheets=None, start=400.):
    """Lays all charts of each sheet into a square of `size`, as large as they go in: returns {sheet: Layout}. Swatches (model.tiles: {name: {u, v: metres, dens, sheet, mat, par}}) are pieces like others. Pieces longer than the picture must be cut before."""
    out = {}
    for sh in sheets or sorted({c.sheet for c in model.charts if c.sheet}):
        first, order = {}, []
        for c in model.charts:
            if c.sheet != sh: continue
            k = ('tile', c.tile) if c.tile else c.key or id(c)
            if k in first: continue
            if c.tile: t = model.tiles[c.tile]; w, h, d = t['u'], t['v'], t.get('dens', 1.)
            else: lo = c.UV.min(0); c.UV = c.UV - lo; w, h = c.UV.max(0); d = c.dens
            first[k] = len(order); order.append([k, c, w, h, d])
        for c in model.charts: # those that share a picture begin at the same corner
            if c.sheet == sh and not c.tile and c.key and order[first[c.key]][1] is not c: c.UV = c.UV - c.UV.min(0)
        def lay(s):
            R = sorted(range(len(order)), key=lambda i: -max(order[i][2], order[i][3]) * order[i][4]); free = [(0, 0, size, size)]; at = [None] * len(order)
            for i in R:
                _, _, w, h, d = order[i]; w, h = max(2, math.ceil(w * d * s)) + 2 * pad, max(2, math.ceil(h * d * s)) + 2 * pad; best = None
                for x, y, W, H in free:
                    for a, b, turn in ((w, h, 0), (h, w, 1)):
                        if a <= W and b <= H:
                            q = (min(W - a, H - b), max(W - a, H - b))
                            if best is None or q < best[0]: best = (q, x, y, a, b, turn)
                if best is None: return None
                _, x, y, a, b, turn = best; at[i] = (x + pad, y + pad, a - 2 * pad, b - 2 * pad, turn); new = []
                for X, Y, W, H in free:
                    if x >= X + W or x + a <= X or y >= Y + H or y + b <= Y: new.append((X, Y, W, H)); continue
                    if x > X: new.append((X, Y, x - X, H))
                    if x + a < X + W: new.append((x + a, Y, X + W - x - a, H))
                    if y > Y: new.append((X, Y, W, y - Y))
                    if y + b < Y + H: new.append((X, y + b, W, Y + H - y - b))
                new.sort(key=lambda r: -r[2] * r[3]); keep = []
                for r in new:
                    if r[2] < 2 * pad + 2 or r[3] < 2 * pad + 2: continue
                    if not any(q[0] <= r[0] and q[1] <= r[1] and q[0] + q[2] >= r[0] + r[2] and q[1] + q[3] >= r[1] + r[3] for q in keep): keep.append(r)
                free = keep
            return at
        lo, hi, best = 10., start, None
        while hi - lo > 1.5:
            m = (lo + hi) / 2; a = lay(m)
            if a: best, lo = (m, a), m
            else: hi = m
        if not best: raise ValueError(f'sheet {sh}: nothing fits')
        L = Layout(); L.size, L.scale, L.items = size, best[0], []
        for (k, c, w, h, d), (x, y, a, b, turn) in zip(order, best[1]): q = Layout(); q.key, q.chart, q.w, q.h, q.x, q.y, q.pw, q.ph, q.turn, q.dens = k, c, w, h, x, y, a, b, turn, d; L.items.append(q)
        L.by = {q.key: q for q in L.items}; out[sh] = L
    return out
def uv_of(c, L):
    """where the points of a chart lie on its picture, 0..1, v downwards as glTF wants it"""
    q = L.by[('tile', c.tile) if c.tile else c.key or id(c)]; a, b = np.clip(c.UV[:, 0] / max(q.w, 1e-9), 0, 1), np.clip(c.UV[:, 1] / max(q.h, 1e-9), 0, 1)
    if q.turn: X, Y = q.x + b * q.pw, q.y + a * q.ph
    else: X, Y = q.x + a * q.pw, q.y + (1 - b) * q.ph
    return np.stack([X, Y], 1) / L.size

# --- writing it
def quat(R):
    w = math.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2; return [float((R[2, 1] - R[1, 2]) / (4 * w)), float((R[0, 2] - R[2, 0]) / (4 * w)), float((R[1, 0] - R[0, 1]) / (4 * w)), float(w)]
def glb(model, path, layouts=None, bake=False, origins=None, materials=None):
    """One node for each name, one mesh part in it for each sheet. bake: things that share a picture get theirs only once, the others lie beside it, so that shadows are baked from the first."""
    origins = origins or model.origin; names = list(dict.fromkeys(c.node for c in model.charts)); buf, views, accs, meshes, nodes = bytearray(), [], [], [], []; sheets = list(dict.fromkeys(c.sheet for c in model.charts)); mats = [{'name': str(s), **((materials or {}).get(s, {'pbrMetallicRoughness': {'baseColorFactor': [.6, .6, .6, 1], 'metallicFactor': 0, 'roughnessFactor': .7}}))} for s in sheets]; seen = set()
    def acc(a, kind, target, comp):
        while len(buf) % 4: buf.append(0)
        b = a.tobytes(); views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), 'target': target}); buf.extend(b); e = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': kind}
        if kind == 'VEC3' and target == 34962: e['min'], e['max'] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        accs.append(e); return len(accs) - 1
    for name in names:
        prims = []; o = np.asarray(origins.get(name, (0, 0, 0)), float)
        for s in sheets:
            cs = [c for c in model.charts if c.node == name and c.sheet == s and len(c.T)]
            if not cs: continue
            P, N, U, T, k = [], [], [], [], 0
            for c in cs:
                uv = uv_of(c, layouts[s]) if layouts and s in layouts else c.UV
                if bake and layouts and s in layouts:
                    q = ('tile', c.tile) if c.tile else c.key or id(c)
                    if q in seen or c.tile: uv = uv + 9
                    seen.add(q)
                P.append(c.P - o); N.append(c.N); U.append(uv); T.append(c.T + k); k += len(c.P)
            prims.append({'attributes': {'POSITION': acc(np.concatenate(P).astype('<f4'), 'VEC3', 34962, 5126), 'NORMAL': acc(unit(np.concatenate(N)).astype('<f4'), 'VEC3', 34962, 5126), 'TEXCOORD_0': acc(np.concatenate(U).astype('<f4'), 'VEC2', 34962, 5126)}, 'indices': acc(np.concatenate(T).reshape(-1).astype('<u4'), 'SCALAR', 34963, 5125), 'material': sheets.index(s)})
        meshes.append({'name': name, 'primitives': prims}); nodes.append({'name': name, 'mesh': len(meshes) - 1, **({'translation': [float(x) for x in o]} if np.abs(o).sum() else {}), **({'rotation': quat(model.turn[name])} if name in getattr(model, 'turn', {}) else {})})
    js = json.dumps({'asset': {'version': '2.0', 'generator': 'gecam library/make/boats'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}).encode(); js += b' ' * (-len(js) % 4); buf += b'\0' * (-len(buf) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(buf)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
