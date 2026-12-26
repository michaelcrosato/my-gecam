"""The library's body: mesh, skeleton, bone weights and pictures, made fine and round, bent into any pose and drawn from any side.

Space: metres, Y up, the person faces +Z, the person's left is +X. All turns zero = T-pose. Soles at Y = 0."""
import json
from pathlib import Path

import numpy as np
import torch
from PIL import Image

PARTS = ('cloth', 'gear', 'skin', 'head', 'eyes', 'hair', 'glasses')


def tensor(a, dtype=torch.float32):
    return torch.as_tensor(np.array(a), dtype=dtype)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def turned(v):
    """turns as axis times angle, n x 3 -> matrices"""
    v = np.asarray(v, float)
    t = np.linalg.norm(v, axis=-1, keepdims=True)
    k, K = v / np.maximum(t, 1e-9), np.zeros((*v.shape[:-1], 3, 3))
    K[..., 0, 1], K[..., 0, 2], K[..., 1, 0], K[..., 1, 2], K[..., 2, 0], K[..., 2, 1] = -k[..., 2], k[..., 1], k[..., 2], -k[..., 0], -k[..., 1], k[..., 0]
    return np.eye(3) + np.sin(t)[..., None] * K + (1 - np.cos(t)[..., None]) * K @ K


class Body:
    def __init__(self, folder):
        folder = Path(folder)
        d = json.loads((folder / 'body.json').read_text())
        raw = (folder / 'body.bin').read_bytes()
        kind = {'f4': np.float32, 'u4': np.uint32, 'u1': np.uint8}
        get = lambda s, w: np.frombuffer(raw, kind[s[2]], s[1], s[0]).reshape(-1, w).copy()
        self.folder, self.id, self.about, self.info, self.data = folder, d['id'], d['about'], d['info'], d['data']
        self.joints, self.parent = d['joints'], d['parent']
        self.J = {n: i for i, n in enumerate(self.joints)}
        self.rest = np.array(d['rest'], float).reshape(-1, 3)
        self.parts = {}
        for p in d['parts']:
            self.parts[p['name']] = dict(P=get(p['P'], 3), N=get(p['N'], 3), U=get(p['U'], 2), J=get(p['J'], 4), W=get(p['W'], 4), C=get(p['C'], 4) if p['C'] else None,
                                         I=get(p['I'], 3).astype(np.int64), image=p['image'], M={n: get(m, 3) for n, m in zip(p['morphs'], p['M'])})
        self.at = np.zeros((len(self.rest), 3))  # joints in the T-pose
        for i, up in enumerate(self.parent):
            self.at[i] = self.rest[i] + (self.at[up] if up >= 0 else 0)
        self.binds = np.array(d['binds'], float).reshape(-1, 4, 4).transpose(0, 2, 1)  # the mesh was modelled with the arms half down: this undoes that
        self.pictures = {}

    def picture(self, name):
        """a texture as floats 0..1, h x w x 4"""
        if name not in self.pictures:
            f = next(self.folder.glob(name + '.*'))
            self.pictures[name] = np.asarray(Image.open(f).convert('RGBA'), np.float32) / 255
        return self.pictures[name]

    def moves(self, turns):
        """turns: {joint: axis-angle in the parent's space}, and under 'slide' {joint: offset} for the face
        ->  per joint a 4x4 that carries the T-pose into the pose, one for the mesh as modelled, and the joints' places"""
        v, rest = np.zeros((len(self.rest), 3)), self.rest.copy()
        for n, t in turns.items():
            if n != 'slide':
                v[self.J[n]] = t
        for n, t in turns.get('slide', {}).items():
            rest[self.J[n]] += t
        R, G = turned(v), np.zeros((len(self.rest), 4, 4))
        for i, up in enumerate(self.parent):
            T = np.eye(4)
            T[:3, :3], T[:3, 3] = R[i], rest[i]
            G[i] = G[up] @ T if up >= 0 else T
        back = np.repeat(np.eye(4)[None], len(G), 0)
        back[:, :3, 3] = -self.at
        return G @ back, G @ self.binds, G[:, :3, 3].copy()


def stand(arm=62, legs=4):
    """how the person stands for the photographs: arms a good way off the body, elbows a little bent, feet apart"""
    a, l = np.radians(arm), np.radians(legs)
    return {'leftUpperArm': (0, 0, -a), 'rightUpperArm': (0, 0, a), 'leftLowerArm': (0, -0.2, 0), 'rightLowerArm': (0, 0.2, 0),
            'leftUpperLeg': (0, 0, l), 'rightUpperLeg': (0, 0, -l), 'leftFoot': (0, 0, -l), 'rightFoot': (0, 0, l)}


LOWER = ('jaw', 'lipBottom', 'leftLipBottom', 'rightLipBottom', 'tongue')


def blend(G, J, W):
    """per point: the blended 3x4 of its four joints"""
    W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
    return np.einsum('nk,nkab->nab', W, G[J][:, :, :3, :])


def bend(A, x):
    return np.einsum('nab,nb->na', A[:, :3, :3], x) + A[:, :3, 3]


class Surface:
    """All parts of a body as one fine, round mesh. P is the place in the pose it was made for."""
    twins = np.zeros((0, 2), int)

    def __init__(self, body, turns, longest=0.015, parts=PARTS):
        self.body = body
        self.toT, self.toModel, self.joints = body.moves(turns)
        V, I = {k: [] for k in ('P', 'N', 'U', 'J', 'W', 'part')}, []
        n = 0
        for k, name in enumerate(parts):
            p = body.parts.get(name)
            if p is None:
                continue
            A = blend(self.toModel, p['J'], p['W'])
            V['P'].append(bend(A, p['P'])), V['N'].append(unit(np.einsum('nab,nb->na', A[:, :, :3], p['N'])))
            V['U'].append(p['U']), V['J'].append(p['J'].astype(np.int64)), V['W'].append(p['W'] / p['W'].sum(1, keepdims=True)), V['part'].append(np.full(len(p['P']), k))
            I.append(p['I'] + n)
            n += len(p['P'])
        V = {k: np.concatenate(v) for k, v in V.items()}
        I = np.concatenate(I)
        used = np.unique(I)
        to = np.full(n, -1)
        to[used] = np.arange(len(used))
        self.V, self.I, self.names = {k: v[used] for k, v in V.items()}, to[I], parts
        while self._split(longest):
            pass
        self._trim()
        self.place = self._places()
        self.twins = self._twins()
        self.X = np.zeros((self.place.max() + 1, 3))
        self.X[self.place] = self.V['P']
        self._outwards()

    def _trim(self):
        """hair and glasses lie on cards whose texture says where there is nothing: those bits go"""
        cards = np.isin(self.V['part'][self.I[:, 0]], [k for k, n in enumerate(self.names) if n in ('hair', 'glasses')])
        if not cards.any():
            return
        ids = np.nonzero(cards)[0]
        full = np.mean([self.texture(ids, np.repeat([b], len(ids), 0))[:, 3] for b in ((1 / 3, 1 / 3, 1 / 3), (0.7, 0.15, 0.15), (0.15, 0.7, 0.15), (0.15, 0.15, 0.7))], 0)
        keep = np.ones(len(self.I), bool)
        keep[ids[full < 0.4]] = False
        self.I = self.I[keep]
        used, back = np.unique(self.I, return_inverse=True)
        self.V, self.I = {k: v[used] for k, v in self.V.items()}, back.reshape(-1, 3)

    def _places(self):
        # cloth, skin and head are one skin; hair, eyes and glasses lie on it, but are not grown together with it
        apart = np.array([k if n in ('eyes', 'hair', 'glasses') else -1 for k, n in enumerate(self.names)])[self.V['part']]
        # the lips touch, and yet a mouth can open: what hangs on the jaw is another place than what hangs on the skull
        below = (np.isin(self.V['J'], [self.body.J[n] for n in LOWER if n in self.body.J]) * self.V['W']).sum(1) > 0.5
        return np.unique(np.concatenate([np.round(self.V['P'] / 1e-4), apart[:, None], below[:, None]], 1).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)

    def _twins(self):
        """pairs of places that touch without being one: upper and lower lip"""
        at = np.unique(np.round(self.V['P'] / 1e-4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
        pairs = np.unique(np.stack([at, self.place], 1), axis=0)
        same = pairs[1:, 0] == pairs[:-1, 0]
        a, b = pairs[:-1, 1][same], pairs[1:, 1][same]
        head = np.zeros(self.place.max() + 1, bool)
        head[self.place[self.V['part'] == self.names.index('head')]] = True
        return np.stack([a, b], 1)[head[a] & head[b]]

    def _split(self, longest):
        """every edge that is too long gets a point in its middle, lifted onto the curve that the normals describe"""
        V, I, place = self.V, self.I, self._places()
        m = place.max() + 1
        S = np.zeros((m, 3))
        np.add.at(S, place, V['N'])
        S = unit(S)
        hard = np.zeros(m, bool)
        hard[place[(V['N'] * S[place]).sum(1) < 0.82]] = True
        a, b = I[:, [0, 1, 2]].reshape(-1), I[:, [1, 2, 0]].reshape(-1)
        L = np.linalg.norm(V['P'][a] - V['P'][b], axis=1)
        card = np.isin(V['part'][a], [k for k, n in enumerate(self.names) if n in ('hair', 'glasses')])
        cut = (L > np.where(card, 0.6, 1) * longest) & (place[a] != place[b])
        if not cut.any():
            return False
        lo, hi = np.minimum(a, b), np.maximum(a, b)
        keys, first, back = np.unique(lo[cut] * len(place) + hi[cut], return_index=True, return_inverse=True)
        i, j = lo[cut][first], hi[cut][first]
        n = len(place)
        d = V['P'][j] - V['P'][i]
        soft = ~(hard[place[i]] | hard[place[j]] | card[cut][first])
        w0, w1 = (d * S[place[i]]).sum(1) * soft, -(d * S[place[j]]).sum(1) * soft
        far = np.linalg.norm(d, axis=1)
        bow = (w0[:, None] * S[place[i]] + w1[:, None] * S[place[j]]) / 8
        size = np.linalg.norm(bow, axis=1)
        bow *= np.minimum(1, 0.12 * far / np.maximum(size, 1e-9))[:, None]
        mid = {'P': (V['P'][i] + V['P'][j]) / 2 - bow, 'N': unit(V['N'][i] + V['N'][j] + 1e-6 * S[place[i]]), 'U': (V['U'][i] + V['U'][j]) / 2, 'part': V['part'][i]}
        # bone weights of both ends together, the four strongest
        J2, W2 = np.concatenate([V['J'][i], V['J'][j]], 1), np.concatenate([V['W'][i], V['W'][j]], 1) / 2
        for k in range(7, 3, -1):  # the same joint from both ends: once
            for q in range(4):
                same = J2[:, k] == J2[:, q]
                W2[same, q] += W2[same, k]
                W2[same, k] = 0
        top = np.argsort(-W2, 1)[:, :4]
        J2, W2 = np.take_along_axis(J2, top, 1), np.take_along_axis(W2, top, 1)
        mid['J'], mid['W'] = J2, W2 / W2.sum(1, keepdims=True)
        self.V = {k: np.concatenate([v, mid[k]]) for k, v in V.items()}
        e = np.full(len(a), -1)
        e[np.nonzero(cut)[0]] = n + back.reshape(-1)
        e = e.reshape(-1, 3)
        x, y, z = e[:, 0], e[:, 1], e[:, 2]
        A, B, C = I[:, 0], I[:, 1], I[:, 2]
        out = []
        tri = lambda q, *t: out.append(np.stack([v[q] for v in t], 1))
        k = (e >= 0).sum(1)
        q = k == 0
        tri(q, A, B, C)
        q = k == 3
        tri(q, A, x, z), tri(q, x, B, y), tri(q, z, y, C), tri(q, x, y, z)
        for p1, p2, p3, u, v, w in ((A, B, C, x, y, z), (B, C, A, y, z, x), (C, A, B, z, x, y)):
            q = (k == 1) & (u >= 0)
            tri(q, p1, u, p3), tri(q, u, p2, p3)
            q = (k == 2) & (u < 0)  # the edge p1 p2 stays whole
            tri(q, p3, w, v), tri(q, w, p1, p2), tri(q, w, p2, v)
        self.I = np.concatenate(out)
        return True

    def _outwards(self):
        """hair lies on cards that show both sides: all of them are turned to look away from the head"""
        self.cards = np.isin(self.V['part'][self.I[:, 0]], [k for k, n in enumerate(self.names) if n in ('hair', 'glasses')])
        self.on_cards = np.zeros(len(self.X), bool)  # the same for places
        if not self.cards.any():
            return
        head, P = self.joints[self.body.J['head']] + [0, 0.07, -0.005], self.V['P']
        t = self.I[self.cards]
        a, b, c = P[t[:, 0]], P[t[:, 1]], P[t[:, 2]]
        mid = (a + b + c) / 3
        out = mid - np.c_[np.full(len(t), head[0]), np.minimum(mid[:, 1], head[1]), np.full(len(t), head[2])]
        wrong = (np.cross(b - a, c - a) * out).sum(1) < 0
        t[wrong] = t[wrong][:, [0, 2, 1]]
        self.I[self.cards] = t
        self.on_cards[self.place[t]] = True

    # ------------------------------------------------------------ what one can ask

    def seen(self, c, X=None, only=None):
        """What a camera sees of it: for each pixel the triangle (-1: none), where in it, how far away. Cloth and skin are seen from outside only, as the engine
        draws them; cards from both sides."""
        x = (self.X if X is None else X)[self.place]
        t = self.I
        front = ((np.cross(x[t[:, 1]] - x[t[:, 0]], x[t[:, 2]] - x[t[:, 0]])) * (c.eye - x[t[:, 0]])).sum(1) > 0
        ids = np.nonzero((front | self.cards) & (True if only is None else only))[0]
        face, bary, depth = zbuffer(c, x, t[ids])
        hit = face >= 0
        face[hit] = ids[face[hit]]
        return face, bary, depth

    def points(self):
        return self.X[self.place]

    def normals(self, X=None):
        """smooth normals per place"""
        X = self.X if X is None else X
        t = self.place[self.I]
        f = np.cross(X[t[:, 1]] - X[t[:, 0]], X[t[:, 2]] - X[t[:, 0]])
        n = np.zeros_like(X)
        for k in range(3):
            np.add.at(n, t[:, k], f)
        return unit(n)

    def joint_moves(self):
        """per vertex the 3x4 that carries its T-pose place into this pose"""
        return blend(self.toT, self.V['J'], self.V['W'])

    def texture(self, face, bary, what='color'):
        """what the library's pictures show at places on triangles: rgba 0..1"""
        out = np.zeros((len(face), 4), np.float32)
        uv = (self.V['U'][self.I[face]] * bary[..., None]).sum(1)
        part = self.V['part'][self.I[face, 0]]
        for k, name in enumerate(self.names):
            m = part == k
            if m.any():
                image = self.body.parts[name]['image'][what]
                if image is not None:
                    out[m] = sample(self.body.picture(image), uv[m, 0] * self.body.picture(image).shape[1] - 0.5, uv[m, 1] * self.body.picture(image).shape[0] - 0.5)
        return out


def sample(image, x, y):
    """an array h x w x k at pixel places (0 = middle of the first), smoothly"""
    h, w = image.shape[:2]
    x, y = np.clip(x, 0, w - 1.001), np.clip(y, 0, h - 1.001)
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b = (x - i)[:, None], (y - j)[:, None]
    f = image.reshape(h, w, -1)
    return ((f[j, i] * (1 - a) + f[j, np.minimum(i + 1, w - 1)] * a) * (1 - b) + (f[np.minimum(j + 1, h - 1), i] * (1 - a) + f[np.minimum(j + 1, h - 1), np.minimum(i + 1, w - 1)] * a) * b).astype(np.float32)


# ---------------------------------------------------------------- cameras

class Camera:
    """A camera on a circle around `middle`. `turn` 0 sees the front, 90 the person's left side, 180 the back. `scale`: pixels a metre at the middle.
    `up`: what is up in the picture. OpenCV axes: x right, y down, z away."""

    def __init__(self, turn, w, h, scale, middle=(0, 0.92, 0), far=9.0, lift=0.0, up=(0, 1, 0)):
        a, b = np.radians(turn), np.radians(lift)
        self.w, self.h, self.turn, self.lift = w, h, turn, lift
        up = unit(np.array(up, float))
        front = unit(np.array([0, 0, 1.0]) - up[2] * up)
        left = np.cross(up, front)
        self.eye = np.array(middle, float) + far * (np.sin(a) * np.cos(b) * left + np.sin(b) * up + np.cos(a) * np.cos(b) * front)
        f = unit(np.array(middle, float) - self.eye)
        r = unit(np.cross(f, up))
        self.R = np.stack([r, np.cross(f, r), f])  # world to camera
        self.t = -self.R @ self.eye
        self.far, self.f, self.cx, self.cy = far, scale * far, w / 2, h / 2

    def crop(self, x, y, w, h, scale=1.0):
        """the same camera looking at a piece of its picture, enlarged"""
        c = Camera.__new__(Camera)
        c.__dict__.update(self.__dict__)
        c.w, c.h, c.f, c.cx, c.cy = int(round(w * scale)), int(round(h * scale)), self.f * scale, (self.cx - x) * scale, (self.cy - y) * scale
        return c

    def __call__(self, x):
        """points -> x, y in pixels (0 = left edge of the first pixel), distance"""
        v = x @ self.R.T + self.t
        return np.stack([self.f * v[:, 0] / v[:, 2] + self.cx, self.f * v[:, 1] / v[:, 2] + self.cy, v[:, 2]], 1)

    def rays(self, x):
        """unit directions from points to the lens"""
        return unit(self.eye - x)


def zbuffer(c, x, faces, chunk=3_000_000):
    """for each pixel the triangle seen there (-1: none), where in it, and how far away"""
    t = c(x)[faces]
    lo = np.maximum(np.ceil(t[..., :2].min(1) - 0.5), 0).astype(np.int64)
    hi = np.floor(t[..., :2].max(1) - 0.5).astype(np.int64)
    hi = np.minimum(hi, [c.w - 1, c.h - 1])
    size = np.maximum(hi - lo + 1, 0)
    size[(t[..., 2] < 0.05).any(1)] = 0
    count = size[:, 0] * size[:, 1]
    depth, face, bary = np.full(c.w * c.h, np.inf), np.full(c.w * c.h, -1, np.int64), np.zeros((c.w * c.h, 3))
    order = np.nonzero(count)[0]
    ends, start = np.cumsum(count[order]), 0
    while start < len(order):
        base = ends[start - 1] if start else 0
        stop = max(start + 1, int(np.searchsorted(ends, base + chunk)))
        ids = order[start:stop]
        start = stop
        n = count[ids]
        f = np.repeat(ids, n)
        k = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)
        px, py = lo[f, 0] + k % size[f, 0], lo[f, 1] + k // size[f, 0]
        X, Y = px + 0.5, py + 0.5
        a, b, d = t[f, 0], t[f, 1], t[f, 2]
        area = (b[:, 0] - a[:, 0]) * (d[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (d[:, 0] - a[:, 0])
        with np.errstate(divide='ignore', invalid='ignore'):
            w1 = ((X - a[:, 0]) * (d[:, 1] - a[:, 1]) - (Y - a[:, 1]) * (d[:, 0] - a[:, 0])) / area
            w2 = ((b[:, 0] - a[:, 0]) * (Y - a[:, 1]) - (b[:, 1] - a[:, 1]) * (X - a[:, 0])) / area
        ok = (w1 >= -1e-6) & (w2 >= -1e-6) & (w1 + w2 <= 1 + 1e-6)
        f, px, py, w1, w2 = f[ok], px[ok], py[ok], w1[ok], w2[ok]
        w = np.stack([1 - w1 - w2, w1, w2], 1) / t[f][..., 2]
        z, at = 1 / w.sum(1), py * c.w + px
        o = np.argsort(-z, kind='stable')  # the nearest is written last
        z, at, f, w = z[o], at[o], f[o], w[o]
        win = z < depth[at]
        z, at, f, w = z[win], at[win], f[win], w[win]
        depth[at], face[at], bary[at] = z, f, w * z[:, None]
    return face.reshape(c.h, c.w), bary.reshape(c.h, c.w, 3), depth.reshape(c.h, c.w)


def drawn(s, c, X=None, colors=None, back=0.74, light=0.3, fine=2, only=None):
    """a plain picture of the surface: the library's textures (or `colors` per vertex) in soft light, as bytes.  ->  picture, mask"""
    big = c.crop(0, 0, c.w, c.h, fine)
    face, bary, _ = s.seen(big, X, only)
    hit = face >= 0
    fi, w = face[hit], bary[hit]
    col = s.texture(fi, w)[:, :3] if colors is None else (colors[s.I[fi]] * w[..., None]).sum(1)
    n = unit((s.normals(X)[s.place[s.I[fi]]] * w[..., None]).sum(1))
    shade = 1 - light + light * (0.6 * np.clip(-(n @ c.R[2]), 0, 1) + 0.4 * (0.5 + 0.5 * n[:, 1]))
    im = np.full((big.h, big.w, 3), back, np.float32)
    im[hit] = col * shade[:, None]
    if fine > 1:
        im = im.reshape(c.h, fine, c.w, fine, 3).mean((1, 3))
        hit = hit.reshape(c.h, fine, c.w, fine).mean((1, 3))
    return (np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8), hit
