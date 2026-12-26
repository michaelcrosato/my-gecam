"""Bends the library's body until it is the one in the photographs: its outline, its folds, and every seam where the photo has it.

Each photo was made over a picture of the same body from the same side, so they nearly fit. What is left is measured (where did each bit of
the pattern go, where is the outline, which way does the cloth look) and solved for in one go, softly held together like a skin."""
import copy
import os
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
import scipy.sparse as sp
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import cg
from scipy.spatial import cKDTree

from body import Camera, drawn, sample, unit
from photos import FINGERS

GREY = 0.74


class View:
    """One photograph, the camera it was taken with, and what is known about it."""

    def __init__(self, name, camera, rgb, matte, normals, share=1.0, only=None):
        """matte: how much of each pixel is person; normals: which way each looks, in the person's space; share: how much finer it is than the
        photos of the whole body; only: the triangles it shows, if not all"""
        self.name, self.c, self.rgb = name, camera, rgb.astype(np.float32) / 255 if rgb.dtype == np.uint8 else rgb
        self.matte, self.normals, self.share, self.only = matte, normals, share, only
        self.gain = None
        self._edge()

    def _edge(self):
        """towards the edge of the picture, where the person is cut off, others know better"""
        h, w = self.matte.shape
        yy, xx = np.mgrid[0:h, 0:w]
        e = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)) / max(h, w)
        self.fade = np.clip(e / 0.08, 0, 1).astype(np.float32)

    KEEP = {'rgb': (np.uint8, 255), 'matte': (np.uint8, 255), 'normals': (np.int8, 127), 'gain': (np.float16, 1), 'u': (np.float16, 1)}

    def __getstate__(self):
        """small enough for the disk; the rest is worked out again"""
        d = {k: v for k, v in self.__dict__.items() if k not in ('on', 'cover', 'lost', 'nrm', 'face', 'bary', 'depth', 'fade')}
        for k, (kind, size) in self.KEEP.items():
            if d.get(k) is not None:
                d[k] = np.round(d[k] * size).astype(kind) if size > 1 else d[k].astype(kind)
        return d

    def __setstate__(self, d):
        for k, (kind, size) in self.KEEP.items():
            if d.get(k) is not None:
                d[k] = d[k].astype(np.float32) / size
        self.__dict__.update(d)
        self._edge()

    def sure(self, s):
        """The network knows people, not sleeves: before a plain wall, colour says better where a close-up ends. And well inside the body nothing is wall."""
        h, w = self.matte.shape
        yy, xx = np.mgrid[0:h, 0:w]
        x, y = xx.ravel() / w - 0.5, yy.ravel() / h - 0.5
        A = np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], 1)
        lab = cv2.cvtColor(self.rgb.astype(np.float32), cv2.COLOR_RGB2LAB).reshape(-1, 3)
        some = np.random.default_rng(0).permutation(h * w)[:20000]
        k = (self.matte.ravel()[some] < 0.3).astype(float)
        for _ in range(12):  # the wall, a little lighter here than there; whatever is not wall loses its say
            Z = np.linalg.lstsq(A[some] * k[:, None], lab[some] * k[:, None], rcond=None)[0]
            k = (self.matte.ravel()[some] < 0.3) / (1 + (np.linalg.norm(lab[some] - A[some] @ Z, axis=1) / 3) ** 2)
        off = cv2.GaussianBlur(np.linalg.norm(lab - A @ Z, axis=1).reshape(h, w).astype(np.float32), (0, 0), 1.0)
        other = np.clip((off - 6) / 6, 0, 1)
        both = np.maximum(other, self.matte)
        _, label = cv2.connectedComponents((both > 0.5).astype(np.uint8))
        mine = np.isin(label, np.unique(label[(self.matte > 0.5) & (label > 0)]))
        body = cv2.distanceTransform((self.see(s)[0] >= 0).astype(np.uint8), cv2.DIST_L2, 5) / self.per
        self.matte = np.maximum(np.where(mine, both, self.matte), np.clip((body - 0.8) / 0.4, 0, 1)).astype(np.float32)
        return self

    @property
    def per(self):
        """pixels in a centimetre"""
        return self.c.f / self.c.far / 100

    def see(self, s):
        """what of the body this camera sees: triangle, where in it, distance"""
        return s.seen(self.c, None, self.only)

    def cut(self):
        """the person before plain grey"""
        return self.rgb * self.matte[..., None] + GREY * (1 - self.matte[..., None])

    def mirrored(self, only):
        """the same photo as one of the other half of the body, seen in a mirror"""
        v = copy.copy(self)
        F = np.array([-1.0, 1, 1])
        c = v.c = copy.copy(self.c)
        c.R, c.t, c.eye, c.cx = F[:, None] * c.R * F[None], c.t * F, c.eye * F, c.w - c.cx
        flip = lambda a: np.ascontiguousarray(a[:, ::-1])
        v.rgb, v.matte, v.normals, v.only, v.name = flip(self.rgb), flip(self.matte), flip(self.normals) * F.astype(np.float32), only, self.name + ', mirrored'
        return v


def together(work, things):
    """the same work on several things at once"""
    cv2.setNumThreads(2)
    with ThreadPoolExecutor(min(6, len(things), int(os.environ.get('OMP_NUM_THREADS', 6)))) as pool:
        return list(pool.map(work, things))


def even(rgb, size):
    """a picture without its large lights and colours, so that a drawing and a photo can be compared"""
    y = cv2.cvtColor(np.clip(rgb, 0, 1).astype(np.float32), cv2.COLOR_RGB2LAB)
    out = []
    for k, floor in ((0, 7.0), (1, 4.0), (2, 4.0)):
        a = y[..., k]
        m = cv2.GaussianBlur(a, (0, 0), size)
        out.append((a - m) / np.sqrt(cv2.GaussianBlur((a - m) ** 2, (0, 0), size) + floor ** 2))
    return np.stack(out, 2)


def follow(a, b, per):
    """where every pixel of picture a went in picture b, in pixels, and how sure that is (0..1). `per`: pixels in a centimetre"""
    wide = max(3.0 * min(per, 6.0), 8)
    A, B = even(a, wide).astype(np.float32), even(b, wide).astype(np.float32)
    byte = lambda v: np.clip(v * 45 + 128, 0, 255).astype(np.uint8)
    flows = []
    for k in (0, 1):  # brightness, and red against green
        d = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        d.setFinestScale(0 if per < 6 else 1)
        d.setPatchSize(12), d.setPatchStride(4), d.setVariationalRefinementAlpha(30), d.setVariationalRefinementIterations(8)
        flows.append(d.calc(byte(A[..., k]), byte(B[..., k]), None))
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r = float(np.clip(1.2 * per, 2.5, 9))
    blur = lambda v: cv2.GaussianBlur(v, (0, 0), r)
    best, score = None, None
    for f in flows:
        W = cv2.remap(B, (xx + f[..., 0]).astype(np.float32), (yy + f[..., 1]).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        s = 0
        for k, share in ((0, 0.6), (1, 0.25), (2, 0.15)):  # how alike the two are now, close by
            p, q = A[..., k], W[..., k]
            mp, mq = blur(p), blur(q)
            s = s + share * (blur(p * q) - mp * mq) / np.sqrt((blur(p * p) - mp ** 2 + 0.08) * (blur(q * q) - mq ** 2 + 0.08))
        if best is None:
            best, score = f, s
        else:
            m = (s > score)[..., None]
            best, score = np.where(m, f, best), np.maximum(s, score)
    # a place without any pattern says nothing; an edge only says something across itself
    gx, gy = cv2.Sobel(A[..., 0], cv2.CV_32F, 1, 0) / 8, cv2.Sobel(A[..., 0], cv2.CV_32F, 0, 1) / 8
    xx_, xy_, yy_ = blur(gx * gx), blur(gx * gy), blur(gy * gy)
    least = (xx_ + yy_) / 2 - np.sqrt(((xx_ - yy_) / 2) ** 2 + xy_ ** 2)
    return best, np.clip((score - 0.25) / 0.5, 0, 1) * np.clip(least * min(per, 6) ** 2 / 0.03, 0, 1)


def outline(mask, matte, reach):
    """points along the outline of `mask` (x, y), the way out there, and how far the photo's outline lies further out (pixels)"""
    m = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 1.2)
    inside = (matte > 0.5).astype(np.uint8)
    away = cv2.distanceTransform(1 - inside, cv2.DIST_L2, 5) - cv2.distanceTransform(inside, cv2.DIST_L2, 5)
    away = cv2.GaussianBlur(away, (0, 0), 1.0)
    P, O, D = [np.zeros((0, 2))], [np.zeros((0, 2))], [np.zeros(0)]
    gx, gy = cv2.Sobel(m, cv2.CV_32F, 1, 0), cv2.Sobel(m, cv2.CV_32F, 0, 1)
    ax, ay = cv2.Sobel(away, cv2.CV_32F, 1, 0) / 8, cv2.Sobel(away, cv2.CV_32F, 0, 1) / 8
    for c in cv2.findContours((m > 0.5).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)[0]:
        if len(c) < 30:
            continue
        x, y = c[:, 0, 0], c[:, 0, 1]
        n = -np.stack([gx[y, x], gy[y, x]], 1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        d = -away[y, x]
        same = n[:, 0] * ax[y, x] + n[:, 1] * ay[y, x]  # the photo's outline must run the same way here
        e = 5
        ok = (np.abs(d) < reach) & (same > 0.6) & (x > e) & (y > e) & (x < mask.shape[1] - 1 - e) & (y < mask.shape[0] - 1 - e)
        P.append(np.stack([x + 0.5, y + 0.5], 1)[ok]), O.append(n[ok]), D.append((d / np.maximum(same, 0.6))[ok])
    return np.concatenate(P), np.concatenate(O), np.concatenate(D)


def steady(s, v, picture=None):
    """An image model draws a view a little larger or further left than its guide. That is the camera's doing, not the body's: the camera takes it over."""
    mask = v.see(s)[0] >= 0
    P, O, D = outline(mask, v.matte, 6 * v.per)
    mid = np.array([v.c.w / 2, v.c.h / 2])
    q = P - mid
    A, b = [np.stack([(O * q).sum(1), O[:, 0], O[:, 1]], 1)], [D]
    if picture is not None:
        f, sure = follow(picture, v.cut(), v.per)
        y, x = np.nonzero((sure > 0.4) & mask)
        k = np.random.default_rng(0).permutation(len(x))[:4000]
        x, y = x[k], y[k]
        for a in range(2):
            c = np.zeros((len(x), 3))
            c[:, 0], c[:, 1 + a] = (x, y)[a] + 0.5 - mid[a], 1
            A.append(c), b.append(f[y, x, a])
    A, b = np.concatenate(A), np.concatenate(b)
    A = A * [1 / v.c.h, 1, 1]
    w = np.ones(len(b))
    for _ in range(12):
        z = np.linalg.lstsq(np.concatenate([A * w[:, None], np.eye(3) * [3, 0.5, 0.5]]), np.r_[b * w, 0, 0, 0], rcond=None)[0]
        r = np.abs(A @ z - b)
        w = 1 / np.sqrt(1 + (r / (0.25 * v.per)) ** 2)
    k = 1 + z[0] / v.c.h
    c = v.c
    c.f, c.cx, c.cy = c.f * k, mid[0] + k * (c.cx - mid[0]) + z[1], mid[1] + k * (c.cy - mid[1]) + z[2]
    return k, z[1] / v.per * 10, z[2] / v.per * 10  # size, and millimetres to the right and down


def relief(s, v, face, bary, u=None, large=2.5):
    """which way the surface looks in every pixel: its large form as the body has it, its folds as the photo shows them"""
    hit = face >= 0
    N = s.normals()
    base = np.zeros((*face.shape, 3), np.float32)
    base[hit] = (N[s.place[s.I[face[hit]]]] * bary[hit][..., None]).sum(1)
    n = v.normals
    if u is not None:
        yy, xx = np.mgrid[0:v.c.h, 0:v.c.w].astype(np.float32)
        n = cv2.remap(n.astype(np.float32), (xx + u[..., 0]).astype(np.float32), (yy + u[..., 1]).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    m = hit.astype(np.float32)
    r = large * v.per
    # what lies further in front is another piece of cloth: folds are measured within one
    soft = lambda a: cv2.GaussianBlur(a * m[..., None], (0, 0), r) / np.maximum(cv2.GaussianBlur(m, (0, 0), r), 1e-3)[..., None]
    detail = n - soft(n)
    size = np.linalg.norm(detail, axis=2, keepdims=True)
    detail *= np.minimum(1, 0.8 / np.maximum(size, 1e-6))
    out = unit(base + detail)
    out[~hit] = 0
    return out


def hold(s):
    """how stiff each place is: hands keep the library's shape (they grip things exactly), cloth gives"""
    b, hand = s.body, np.zeros(len(s.X))
    names = [k for k, n in enumerate(b.joints) if any(t in n for t in FINGERS)]
    np.maximum.at(hand, s.place, (np.isin(s.V['J'], names) * s.V['W']).sum(1))
    return hand


def neighbours(s):
    t = s.place[s.I]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]], s.twins])
    e = e[e[:, 0] != e[:, 1]]
    return np.unique(np.sort(e, 1), axis=0)


def layers(s, first, near=0.018):
    """Pairs of places that lie on top of each other: jacket and lining, waistcoat and jumper, shirt and belt. They must move alike, or the lower one
    comes through the upper one."""
    N = s.normals(first)
    d, j = cKDTree(first).query(first, k=40, distance_upper_bound=near)
    i = np.repeat(np.arange(len(first)), d.shape[1])
    d, j = d.ravel(), j.ravel()
    ok = np.isfinite(d) & (d > 1e-5)
    i, j, d = i[ok], j[ok], d[ok]
    along = np.abs(((first[j] - first[i]) * N[i]).sum(1)) / d
    ok = (along > 0.75) & (np.abs((N[i] * N[j]).sum(1)) > 0.5)
    i, j, d = i[ok], j[ok], d[ok]
    o = np.lexsort((d, i))  # the nearest one of each
    i, j = i[o], j[o]
    k = np.r_[True, i[1:] != i[:-1]]
    return np.unique(np.sort(np.stack([i[k], j[k]], 1), 1), axis=0)


def covers(s, first, near=0.03):
    """which places lie under others that look the same way (trousers under a coat), and how deep"""
    N = s.normals(first)
    d, j = cKDTree(first).query(first, k=48, distance_upper_bound=near)
    i = np.repeat(np.arange(len(first)), d.shape[1])
    d, j = d.ravel(), j.ravel()
    ok = np.isfinite(d) & (d > 5e-4)
    i, j, d = i[ok], j[ok], d[ok]
    deep = ((first[j] - first[i]) * N[i]).sum(1)
    ok = (deep / d > 0.8) & ((N[i] * N[j]).sum(1) > 0.3) & ~s.on_cards[i] & ~s.on_cards[j]
    return i[ok], j[ok], deep[ok]


def tuck(s, under):
    """what lay under other clothes stays under them: it is pushed in where it would come through"""
    i, j, deep = under
    for _ in range(3):
        N = s.normals()
        short = np.minimum(deep, 0.007) - ((s.X[j] - s.X[i]) * N[i]).sum(1)
        far = np.zeros(len(s.X))
        np.maximum.at(far, i, np.clip(short, 0, 0.02))
        if far.max() < 5e-4:
            break
        s.X = s.X - N * far[:, None]


def eyes(s, first):
    """the balls of the eyes keep their form and go where the lids round them went"""
    if 'eyes' not in s.names or s.names.index('eyes') not in s.V['part']:
        return
    J, part = s.body.J, np.zeros(len(s.X), int)
    part[s.place] = s.V['part']
    s.eye = {}
    for side in ('left', 'right'):
        ball = np.zeros(len(s.X), bool)
        ball[s.place[(s.V['part'] == s.names.index('eyes')) & ((s.V['J'] == J[side + 'Eye']) * s.V['W']).sum(1).astype(bool)]] = True
        if not ball.any():
            continue
        lids = np.nonzero(part == s.names.index('head'))[0]
        d, _ = cKDTree(first[ball]).query(first[lids])
        rim = lids[(d < 0.004) & (first[lids][:, 2] > np.median(first[ball][:, 2]))]
        if len(rim) > 6:
            s.eye[side] = np.median(s.X[rim] - first[rim], 0)
            s.X[ball] = first[ball] + s.eye[side]


def cavity(s, first):
    """The inside of the mouth: teeth and tongue, and what of the head cannot be seen while the lips are shut.
    ->  its places, how far each goes with the whole and not with its neighbours (0 at the lips), and the skin round the lips"""
    J, n = s.body.J, len(first)
    lip, t = (s.joints[J['lipTop']] + s.joints[J['lipBottom']]) / 2, s.place[s.I]
    head = np.nonzero(s.V['part'][s.I[:, 0]] == s.names.index('head'))[0]
    mine, tooth = np.zeros(n, bool), np.zeros(n, bool)
    mine[t[head]] = True
    near = mine & (np.linalg.norm((first - lip - [0, 0, -0.03]) / [1, 1, 1.3], axis=1) < 0.06)
    box = head[(np.abs(first[t[head]].mean(1) - lip) < [0.032, 0.018, 0.05]).all(1) & (first[t[head]].mean(1)[:, 2] < lip[2] - 0.001)]
    c = s.texture(box, np.full((len(box), 3), 1 / 3))[:, :3]
    red = head[(np.linalg.norm(first[t[head]].mean(1) - s.joints[J['lipBottom']], axis=1) < 0.01) & (s.normals(first)[t[head][:, 0]][:, 2] > 0.3)]
    lips = np.median(s.texture(red, np.full((len(red), 3), 1 / 3))[:, :3].mean(1)) if len(red) else 0.4
    pale = c.min(1) > 0.74 * c.max(1)
    white = np.zeros(n, bool)
    tooth[t[box[pale & (c.mean(1) > 0.4)]]] = True
    pale_place = tooth.copy()
    white[t[box[pale & (c.mean(1) > max(0.4, 1.25 * lips))]]] = True  # so are dark lips now and then, but not this bright
    seen, N = np.zeros(n, bool), s.normals(first)
    for turn, lift in ((0, 0), (40, 0), (320, 0), (80, 0), (280, 0), (0, 25), (0, -25)):
        c = Camera(turn, 400, 400, 1600, middle=lip, lift=lift)
        depth, p = s.seen(c, first)[2], c(first)
        depth = np.where(np.isfinite(depth), depth, 99).astype(np.float32)
        x, y = (np.clip(p[:, k], 0, 399).astype(int) for k in (0, 1))
        seen |= (p[:, 2] < depth[y, x] + 0.0015) & ((N * c.rays(first)).sum(1) > 0.05)
        if (turn, lift) == (0, 0):
            hidden = p[:, 2] > depth[y, x] + 0.0015
            gap = (p[:, 2] > cv2.erode(depth, np.ones((7, 7), np.uint8))[y, x] + 0.0015) & (np.abs(first - lip) < [0.028, 0.005, 1]).all(1)  # there may be one between the lips
            tooth &= hidden | (white & gap)  # a white moustache and grey stubble are neither
            E = neighbours(s)
            for _ in range(3):  # and whatever is as white beside them
                beside = np.zeros(n, bool)
                beside[E[tooth[E[:, 0]], 1]] = beside[E[tooth[E[:, 1]], 0]] = True
                tooth |= beside & (hidden | gap) & pale_place
    skin = np.nonzero(mine & seen & ~tooth)[0]
    if not len(skin):  # a helmet with its visor down
        return np.zeros(0, int), np.zeros(0), skin
    deep, _ = cKDTree(first[skin]).query(first)
    share = np.where(tooth, 1, np.where(seen, 0, np.clip((deep - 0.003) / 0.005, 0, 1))) * near
    ring = skin[np.linalg.norm(first[skin] - lip, axis=1) < 0.022]
    inner = np.nonzero(share > 0)[0]
    return inner, share[inner], ring


def carry(s, first):
    """the inside of the mouth keeps its form and goes where the lips went: no photo looked in there"""
    inner, share, ring = s.inner
    if len(inner) and len(ring):
        s.X[inner] = first[inner] + (s.X[inner] - first[inner]) * (1 - share[:, None]) + ((s.X - first)[ring].mean(0) + [0, 0, -0.001]) * share[:, None]


def soles(s, views):
    """For somebody in other shoes than the library's: a body in high heels can stand in flat boots. Where the photo from that side shows shoe between arch and
    ground, the sole goes down to it."""
    N, J = s.normals(), s.body.J
    foot = np.zeros((len(s.X), 2))
    for k, side in enumerate(('left', 'right')):
        np.maximum.at(foot[:, k], s.place, (np.isin(s.V['J'], [i for n, i in J.items() if n.startswith(side) and ('Foot' in n or 'Toe' in n)]) * s.V['W']).sum(1))
    code = s.texture(np.arange(len(s.I)), np.full((len(s.I), 3), 1 / 3), 'orm')[:, 0]  # the library marks its shoes with a full red
    shoe = np.zeros(len(s.X), bool)
    shoe[s.place[s.I[code > 0.85]]] = True
    E = neighbours(s)
    _, piece = connected_components(sp.csr_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (len(s.X),) * 2), directed=False)
    shoe &= np.isin(piece, np.unique(piece[s.X[:, 1] < s.X[:, 1].min() + 0.012]))  # not the hem of trousers, which hangs above the ground
    for v in views:
        k = {90: 0, 270: 1}.get(v.c.turn)
        if k is None or v.share != 1 or v.c.lift or v.only is not None:
            continue
        under = np.nonzero(shoe & (foot[:, k] > 0.5) & (foot.argmax(1) == k) & (N[:, 1] < -0.3) & (s.X[:, 1] < 0.08))[0]
        if not len(under):
            continue
        p = v.c(s.X[under])
        x, y = np.clip(p[:, 0].astype(int), 0, v.c.w - 1), np.clip(p[:, 1].astype(int), 0, v.c.h - 1)
        gone = np.array([next((i for i, a in enumerate(v.matte[b:, a0]) if a < 0.5), 0) for a0, b in zip(x, y)]) / v.per / 100  # metres of shoe below it
        down = np.where(gone > 0.006, np.minimum(gone, s.X[under, 1] - s.X[:, 1].min()), 0)
        s.X[under, 1] -= np.clip(down, 0, 0.06)


def fit(s, views, rounds=3, log=print, picture=None, first=None, marks=None):
    """moves the surface s.X onto the photographs. `picture(view)` draws the body as the photo should show it (None: only outline and folds count);
    without it the library's own textures are compared. marks: the places of the face, which count there instead of the pattern"""
    picture = picture or (lambda v: drawn(s, v.c, fine=1, only=v.only)[0].astype(np.float32) / 255)
    E, stiff = neighbours(s), hold(s)
    m = len(s.X)
    first = s.X.copy() if first is None else first
    if not hasattr(s, 'inner'):
        s.inner = cavity(s, first)
    deg = np.bincount(E.ravel(), minlength=m).astype(float)
    # each place against the middle of its neighbours
    G = sp.csr_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (m, m))
    L = sp.identity(m, format='csr') - sp.diags(1 / np.maximum(deg, 1)) @ G
    P2, under = np.concatenate([layers(s, first), s.twins]), covers(s, first)  # the mouth stays shut
    for r in range(rounds):
        rows, vals, rhs, k = [], [], [], 0  # rows of the big sum, in millimetres each divided by its trust

        def add(idx, coef, want):
            nonlocal k
            n = len(want)
            rows.append((np.repeat(np.arange(k, k + n), idx.shape[1]), idx.ravel()))
            vals.append(coef.ravel()), rhs.append(want)
            k += n
        N = s.normals()
        want_n, want_w, told, told_marks = np.zeros((m, 3)), np.zeros(m), [], ''

        def measure(v):
            face, bary, depth = v.see(s)
            drawing = picture(v)
            flow, sure = (np.zeros((v.c.h, v.c.w, 2), np.float32), np.zeros((v.c.h, v.c.w), np.float32)) if drawing is None else follow(drawing, v.cut(), v.per)
            return face, bary, depth, flow, sure, outline(face >= 0, v.matte, 5 * v.per), relief(s, v, face, bary, flow * sure[..., None])
        for v, (face, bary, depth, flow, sure, (P, O, D), folds) in zip(views, together(measure, views)):
            c, per = v.c, v.per
            p = c(s.X)
            look = (N * c.rays(s.X)).sum(1)
            look = np.where(s.on_cards, np.abs(look), look)
            x, y = p[:, 0] - 0.5, p[:, 1] - 0.5
            inside = (x > 1) & (y > 1) & (x < c.w - 2) & (y < c.h - 2)
            near = sample(np.where(np.isfinite(depth), depth, 99)[..., None], x, y)[:, 0]
            seen = (np.abs(near - p[:, 2]) < 0.012) & (look > 0.2) & inside
            edge = sample(v.fade[..., None], x, y)[:, 0]
            # the lens, straightened out around each place
            z = p[:, 2]
            q = s.X @ c.R.T + c.t
            Jx = (c.f / z)[:, None] * (c.R[0] - (q[:, 0] / z)[:, None] * c.R[2])
            Jy = (c.f / z)[:, None] * (c.R[1] - (q[:, 1] / z)[:, None] * c.R[2])
            scale = 1000 * z / c.f  # millimetres a pixel
            # 1. the pattern
            i = np.nonzero(seen)[0]
            f, w = sample(flow, x[i], y[i]), sample(sure[..., None], x[i], y[i])[:, 0] * np.clip((look[i] - 0.2) / 0.4, 0, 1) * edge[i]
            w = w * (np.linalg.norm(f, axis=1) < 5 * per)
            if marks is not None:
                w = w * (1 - marks.weight[i])
            ok = w > 0.02
            i, f, w = i[ok], f[ok], w[ok]
            t = np.sqrt(w) * scale[i] / 3.0
            idx = np.stack([i * 3, i * 3 + 1, i * 3 + 2], 1)
            add(idx, Jx[i] * t[:, None], f[:, 0] * t), add(idx, Jy[i] * t[:, None], f[:, 1] * t)
            # 2. the outline
            cand = np.nonzero((np.abs(near - z) < 0.05) & (np.abs(look) < 0.35) & inside)[0]
            if len(P) and len(cand):
                d, j = cKDTree(p[cand, :2]).query(P, k=1)
                ok = d < 0.7 * per
                j, o, d = cand[j[ok]], O[ok], D[ok]
                t = np.sqrt(np.minimum(1, 4.6 / per)) * edge[j] * scale[j] / 3.0  # fine photos have more points along the same outline
                idx = np.stack([j * 3, j * 3 + 1, j * 3 + 2], 1)
                add(idx, (Jx[j] * o[:, :1] + Jy[j] * o[:, 1:]) * t[:, None], d * t)
                told.append(np.median(np.abs(D)) / per * 10)
            # 3. which way the cloth looks
            i = np.nonzero(seen & (look > 0.35))[0]
            n = unit(sample(folds, x[i], y[i]))
            w = np.clip((look[i] - 0.35) / 0.4, 0, 1) ** 2 * ((n * N[i]).sum(1) > 0.35) * edge[i] * v.share
            want_n[i] += n * w[:, None]
            want_w[i] += w
        if marks is not None:  # eyes, lips, nose: where the network finds them
            off = []
            for v, t, b, to, fine in marks.rows:
                c = v.c
                x = (s.X[t] * b[..., None]).sum(1)
                p, q = c(x), x @ c.R.T + c.t
                z = p[:, 2:]
                for a in range(2):
                    Ja = (c.f / z) * (c.R[a] - (q[:, a:a + 1] / z) * c.R[2])
                    trust = 1000 * z[:, 0] / c.f / fine
                    idx = (t[:, :, None] * 3 + np.arange(3)).reshape(len(t), 9)
                    add(idx, (b[:, :, None] * Ja[:, None]).reshape(len(t), 9) * trust[:, None], (to[:, a] - p[:, a]) * trust)
                off.append(np.median(np.linalg.norm(to - p[:, :2], axis=1)) / v.per * 10)
            if off:
                told_marks = f'; face {np.mean(off):.1f} mm off'
        ok = want_w > 0.05
        want_n[ok] = unit(want_n[ok])
        e = E[ok[E[:, 0]] & ok[E[:, 1]]]
        n = unit(want_n[e[:, 0]] + want_n[e[:, 1]])
        agree = np.clip(((want_n[e[:, 0]] * want_n[e[:, 1]]).sum(1) - 0.5) / 0.4, 0, 1)
        d = s.X[e[:, 0]] - s.X[e[:, 1]]
        t = np.sqrt(np.minimum(want_w[e].min(1), 1) * agree) * 1000 / 1.3 * (1 - 0.85 * stiff[e].max(1))
        idx = np.concatenate([e[:, :1] * 3 + a for a in range(3)] + [e[:, 1:] * 3 + a for a in range(3)], 1)
        add(idx, np.concatenate([n, -n], 1) * t[:, None], -(n * d).sum(1) * t)
        A = sp.csr_matrix((np.concatenate(vals), (np.concatenate([a for a, _ in rows]), np.concatenate([b for _, b in rows]))), (k, 3 * m))
        b = np.concatenate(rhs)
        # 4. held together: neighbours move alike, nothing goes far without a reason
        was = s.X - first
        e0, e1 = E[:, 0], E[:, 1]
        length = np.maximum(np.linalg.norm(first[e0] - first[e1], axis=1), 0.003)
        w1 = 1 / (length * 0.25) * (1 + 6 * stiff[E].max(1))
        D1 = sp.csr_matrix((np.r_[w1, -w1], (np.r_[np.arange(len(E)), np.arange(len(E))], np.r_[e0, e1])), (len(E), m))
        w3 = np.full(len(P2), 1 / 1.2)
        D3 = sp.csr_matrix((np.r_[w3, -w3] * 1000, (np.r_[np.arange(len(P2)), np.arange(len(P2))], np.r_[P2[:, 0], P2[:, 1]])), (len(P2), m))
        size = np.bincount(E.ravel(), np.r_[length, length], minlength=m) / np.maximum(deg, 1)
        D2 = sp.diags(1 / (np.maximum(size, 0.003) * 0.12) * (1 + 4 * stiff)) @ L
        H1 = D1.T @ D1 + D2.T @ D2 + D3.T @ D3 + sp.diags(np.full(m, 25.0 ** 2))
        H = (A.T @ A + sp.kron(H1, sp.identity(3), format='csr')).tocsr()
        x, _ = cg(H, A.T @ b - (H1 @ was).ravel(), rtol=1e-4, maxiter=600, M=sp.diags(1 / H.diagonal()))
        s.X = s.X + x.reshape(-1, 3)
        tuck(s, under)
        eyes(s, first)
        carry(s, first)
        if getattr(s, 'reshod', False):
            soles(s, views)
        log(f'  round {r + 1}: outlines {np.mean(told):.1f} mm off (worst {max(told):.1f}), moved {1000 * np.median(np.linalg.norm(s.X - first, axis=1)):.0f} mm in the middle, {1000 * np.percentile(np.linalg.norm(s.X - first, axis=1), 99):.0f} mm at most{told_marks}')
    return s
