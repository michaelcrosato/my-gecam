"""Lays the photographs onto the bent body: brings each one exactly over it, says which photo knows which bit of the surface best, and fills in what none has seen."""
import cv2
import numpy as np
import scipy.sparse as sp
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import cg
from scipy.spatial import cKDTree
from scipy.spatial.distance import cdist

from body import drawn, sample, unit
from shape import GREY, follow, hold, neighbours, outline, relief, together


def spread(value, sure, levels=8):
    """fills a picture (h x w x k) where nobody is sure from the places around that are: pulled up a pyramid and pushed down again"""
    V, S = [value * sure[..., None]], [sure]
    for _ in range(levels):
        if min(S[-1].shape) < 4:
            break
        V.append(cv2.pyrDown(V[-1]).reshape(*[(n + 1) // 2 for n in S[-1].shape], -1) * 4), S.append(cv2.pyrDown(S[-1]) * 4)
    out = V[-1] / np.maximum(S[-1], 1e-6)[..., None]
    for v, s in zip(V[-2::-1], S[-2::-1]):
        up = cv2.pyrUp(out, dstsize=(s.shape[1], s.shape[0])).reshape(*s.shape, -1)
        k = np.clip(s, 0, 1)[..., None]
        out = up * (1 - k) + v / np.maximum(s, 1e-6)[..., None] * k
    return out


VEIL = 0.02


def light(c):
    """from the numbers of a picture to the light they stand for"""
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def shown(x):
    """and back"""
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055).astype(np.float32)


def unveiled(c):
    """A photograph lies under a thin veil of stray light: black comes out dark grey, deep red a little pink. Over the 23 people first made in clothes that the library has, too,
    it was photo = 0.02 + 1.0 x library, in linear light. A game's camera puts a veil of its own over everything, so this one comes off: wanted are the colours of
    things, not those of a picture of them."""
    x = light(c)
    return shown(x * x / (x + VEIL) * (1 + VEIL))  # darkness fades into black and does not break off


def strange(c, other, face=False):
    """how far two colours are apart, as the logarithm of a share. face: where the first is somebody's face. In the shadow of a brim it is up to three times as dark, and still that face"""
    r = np.log((np.clip(c, 0, 1) + 0.06) / (np.clip(other, 0, 1) + 0.06))
    m = r.mean(1)
    return np.where(face, np.maximum(1.5 * np.abs(r - m[:, None]).max(1), np.maximum(m, -m - 0.9)), np.abs(r).max(1))


class Paint:
    """The body in the colours of the photographs. `texture`: the library's pictures show the same clothes, so they can lend their pattern where no photo looked"""
    clear = False  # the veil is still on them: so the image model gets to see its own photographs
    dye = None  # what the light of each place is multiplied with then, for red, green and blue

    def __init__(self, s, views, texture=True):
        self.s, self.views, self.texture = s, list(views), texture
        E, n = neighbours(s), len(s.X)
        self.near = sp.csr_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n))
        self.lib = None
        if texture:  # the library's colour at every place of the mesh
            first = np.zeros((n, 3), np.float32)
            many = np.zeros(n)
            t = s.place[s.I]
            for k in range(3):
                b = np.full((len(s.I), 3), 0.1)
                b[:, k] = 0.8
                np.add.at(first, t[:, k], s.texture(np.arange(len(s.I)), b)[:, :3])
                np.add.at(many, t[:, k], 1)
            self.lib = first / np.maximum(many, 1)[:, None]
            self.throat = np.zeros(n)
            if hasattr(s, 'inner'):
                self.throat[s.inner[0]] = s.inner[1]
            self.hair = np.zeros(n, bool)
            self.hair[s.place[np.isin(s.V['part'], [k for k, q in enumerate(s.names) if q == 'hair'])]] = True
            self.face = np.zeros(n, bool)
            self.face[s.place[np.isin(s.V['part'], [k for k, q in enumerate(s.names) if q in ('head', 'eyes')])]] = True
            # Wires, antennas, the ball of a microphone, earrings: no thicker than a photograph is out of place, so it shows what lies beside them. They keep the library's colours.
            _, piece = connected_components(self.near, directed=False)
            of = lambda name: np.unique(s.place[np.isin(s.V['part'], [k for k, q in enumerate(s.names) if q == name])])
            loose = of('cloth')
            loose = loose[np.bincount(piece)[piece[loose]] < 200]
            small = np.zeros(n, bool)
            small[loose] = True
            off = np.zeros(n)
            if len(loose):
                off[loose] = cKDTree(s.X[~small]).query(s.X[loose])[0]
            each = [loose[piece[loose] == k] for k in np.unique(piece[loose])]
            free = [i for i in each if np.percentile(off[i], 70) > 0.009]  # the library calls earrings cloth
            self.badges = [i for i in each if len(i) > 5 and np.percentile(off[i], 70) <= 0.009]  # and this lies on it: badges, name plates, pens
            gear = np.unique(np.concatenate([of('gear'), *free]))
            self.tiny = np.zeros(n, bool)
            for i, near in zip(gear, cKDTree(s.X[gear]).query_ball_point(s.X[gear], 0.02) if len(gear) else ()):
                near = gear[near]
                near = near[piece[near] == piece[i]]
                _, across, along = np.sqrt(np.maximum(np.linalg.eigvalsh(np.cov(s.X[near].T)), 0)) if len(near) > 3 else (0, 0, 0)
                self.tiny[i] = across < 0.0045 or along < 0.0078  # a wire, or a ball
        self.W = self.two = None

    def __getstate__(self):
        return {k: v for k, v in self.__dict__.items() if k not in ('W', 'near', 'lib', 'tone', 'color', 'known', 'face', 'facing', 'risky', 'beside', 'pattern', 'tiny', 'badges', 'two')}

    def __setstate__(self, d):
        views = d['views']
        self.__init__(d['s'], views, d['texture'])

        def put(v):
            v.face, v.bary, v.depth = v.see(self.s)
            self.put(v)
        together(put, views)
        self.finish()

    # ------------------------------------------------------------ which photo knows what

    def judge(self, sharp=5.0):
        """per view and place 0..1: how good a witness this photo is for this bit of surface, against the best of them"""
        s, W, beside = self.s, [], []
        N = s.normals()
        for v in self.views:
            p = v.c(s.X)
            x, y = p[:, 0] - 0.5, p[:, 1] - 0.5
            look = (N * v.c.rays(s.X)).sum(1)
            look = np.where(s.on_cards, np.abs(look), look)
            depth = np.where(np.isfinite(v.depth), v.depth, 99).astype(np.float32)
            inside = (x > 0) & (y > 0) & (x < v.c.w - 1) & (y < v.c.h - 1)
            around = lambda how, cm: sample(how(depth, np.ones((2 * int(round(cm * v.per)) + 1,) * 2, np.uint8))[..., None], x, y)[:, 0] - p[:, 2]
            seen = (around(cv2.erode, 0.25) > -0.015) & inside
            beside.append(seen & ((around(cv2.erode, 1.2) < -0.02) | (around(cv2.dilate, 1.2) > 0.02)))  # a finger's breadth from an outline the photo may show what lies on the other side of it
            if v.only is not None:
                own = np.zeros(len(s.X), bool)
                own[s.place[s.I[v.only]]] = True
                seen &= own
            fine = 1 + (v.share - 1) * sample(v.fade[..., None], x, y)[:, 0]
            seen = seen * (1 - sample(v.lost[..., None], x, y)[:, 0])
            W.append(np.clip((look - 0.12) / 0.88, 0, 1) * seen * np.where(v.share > 1, fine * sample(v.fade[..., None], x, y)[:, 0], 1))
        W = np.stack(W)
        A = self.beside = sp.diags(1 / (1 + np.asarray(self.near.sum(1)).ravel())) @ (self.near + sp.identity(len(s.X)))
        seen = W > 0
        for _ in range(4):
            W = (A @ W.T).T
        W = W * seen
        best = W.max(0)
        self.facing, self.risky = np.where(beside, 0.3, 1) * W, beside
        first = self.facing.max(0)
        rim = np.where(beside, 0, W).max(0) < 0.1  # nobody saw it but close to an outline, where hair lets the wall shine through
        self.W = np.where(best > 0.02, (self.facing / np.maximum(first, 1e-6)) ** sharp, 0) * np.where(rim, np.clip((best - 0.1) / 0.2, 0, 1), np.clip(best / 0.12, 0, 1))
        if self.texture:
            self.W[:, self.tiny] = 0
        return self

    def gather(self, what='on'):
        """per place: what the best witnesses say (colour or direction), and how well it is known"""
        X = self.s.X
        total, out = np.zeros(len(X)), np.zeros((len(X), 3))
        for v, w in zip(self.views, self.W):
            p = v.c(X)
            out += sample(getattr(v, what), p[:, 0] - 0.5, p[:, 1] - 0.5) * w[:, None]
            total += w
        return out / np.maximum(total, 1e-6)[:, None], np.clip(total, 0, 1)

    def doubt(self, other):
        """A photo that sees a place only from the side, and quite another colour there than the library would have, saw what lies beside it: the vest instead of the
        sleeve behind it. other: the library's colours in the light of the photos"""
        X, L = self.s.X, np.log(self.lib.mean(1) + 0.06)
        a, b = L, L ** 2
        for _ in range(3):
            a, b = self.beside @ a, self.beside @ b
        self.pattern = np.sqrt(np.maximum(b - a * a, 0))  # lines and checks of the photo lie a little elsewhere: there only larger stains count
        for i, v in enumerate(self.views):
            p = v.c(X)
            c = sample(v.on, p[:, 0] - 0.5, p[:, 1] - 0.5)
            a, b = strange(c, other, self.face) * (self.W[i] > 0), (self.W[i] > 0).astype(float)
            for _ in range(3):
                a, b = self.beside @ a, self.beside @ b
            self.W[i] *= np.where(self.hair, self.hairy(c), self.belief(c, other, self.facing[i], self.pattern * ~self.risky[i], a / np.maximum(b, 1e-6), self.face))

    def belief(self, c, other, facing, pattern, wide=0.0, face=False):
        """0..1: how far a photo is believed that shows the colours c where `other` is expected"""
        return 1 - np.clip((np.maximum(strange(c, other, face) - pattern, wide) - 0.4) / 0.25, 0, 1) * (1 - np.clip((facing - 0.5) / 0.25, 0, 1))

    def lent(self, col, known, tone):
        """What the photos make of the library's colours is best asked where they saw the same stuff: a white band goes on white under the arm, though all round it is blue"""
        sure = np.nonzero((known > 0.9) & (self.facing.max(0) > 0.45) & ~self.hair & (self.throat == 0))[0]
        need = np.nonzero((known < 0.95) & ~self.hair & (self.throat == 0))[0]
        if len(sure) < 200 or not len(need):
            return tone
        sure = np.random.default_rng(2).choice(sure, min(len(sure), 3500), False)
        L, tone, X = np.log(self.lib + 0.03), tone.copy(), self.s.X
        r = np.log((np.clip(col[sure], 0, 1) + 0.03)) - L[sure]
        for i in range(0, len(need), 1500):
            n = need[i:i + 1500]
            w = np.exp(-0.5 * (cdist(X[n], X[sure], 'sqeuclidean') / 0.13 ** 2 + cdist(L[n], L[sure], 'sqeuclidean') / 0.3 ** 2))
            total = w.sum(1, keepdims=True)
            t = w @ r / np.maximum(total, 1e-9)
            w = w * np.exp(-0.5 * cdist(t, r, 'sqeuclidean') / 0.4 ** 2)  # not those that were painted over by something else
            t = w @ r / np.maximum(w.sum(1, keepdims=True), 1e-9)
            c = np.clip(total / 3, 0, 1) * np.clip(w.sum(1, keepdims=True) / 0.5, 0, 1)
            tone[n] = tone[n] * (1 - c) + np.clip(t, -1.5, 1.5) * c
        return tone

    def tones(self, col, known):
        """the colour of the hair and that of the face beside it"""
        J, sure = self.s.body.J, (known > 0.5) & (self.facing.max(0) > 0.5)
        near = np.min([np.linalg.norm(self.s.X - self.s.joints[J[k]], axis=1) for k in ('nose', 'leftCheek', 'rightCheek')], 0) < 0.03
        a, b = sure & self.hair, sure & near & ~self.hair
        self.two = (np.median(col[a], 0), np.median(col[b], 0)) if a.sum() > 50 and b.sum() > 50 else None

    def hairy(self, c):
        """0..1: strands of hair that have the colour of the cheek were taken for it"""
        if self.two is None:
            return np.ones(len(c))
        hair, skin = (strange(c, t[None]) for t in self.two)
        return 1 - np.clip((hair - skin) / 0.3, 0, 1) * np.clip((hair - 0.4) / 0.2, 0, 1)

    def smooth(self, value, trust):
        """`value` where it is trusted, and what lies next to it on the body elsewhere"""
        L = sp.diags(np.asarray(self.near.sum(1)).ravel()) - self.near
        H = (L + sp.diags(trust + 1e-6)).tocsr()
        M = sp.diags(1 / H.diagonal())
        mean = (value * trust[:, None]).sum(0) / trust.sum()
        return np.stack([cg(H, (trust + 1e-6) * np.where(trust > 1e-3, value[:, c], mean[c]), x0=np.where(trust > 1e-3, value[:, c], mean[c]), rtol=1e-4, maxiter=800, M=M)[0] for c in range(value.shape[1])], 1)

    def finish(self):
        """works out who knows what, and what the rest looks like (armpits, soles, the inside of the mouth)"""
        self.judge()
        for again in (True, False) if self.texture else (False,):
            col, known = self.gather()
            k = np.clip((known - 0.05) / 0.3, 0, 1)
            if self.texture:  # the library's pattern, in the light and wear of the photo beside it. Compared are means over a hand's width: the patterns never fit to the line
                a, b = self.smooth(col, k * 0.02), self.smooth(self.lib, k * 0.02)
                self.tone = np.clip(np.log((np.clip(a, 0, 1) + 0.03) / (np.clip(b, 0, 1) + 0.03)), -1.2, 1.2)
                if not again:
                    self.tone = self.lent(col, known, self.tone)
                sure = (known > 0.9) & ~self.face & ~self.hair
                if self.tiny.any() and sure.sum() > 200:  # they have no neighbours to ask
                    self.tone[self.tiny] = np.median(self.tone[sure], 0)
                self.tone += np.log([0.5, 0.36, 0.36]) * (self.throat * (1 - k))[:, None]  # what lies behind the lips lies in the dark
                other = np.exp(self.tone) * (self.lib + 0.03) - 0.03
            if again:
                self.tones(col, known)
                self.doubt(other)
        if self.texture:  # a badge that the photographs have replaced must not come back at its edges, where they are not believed
            sure = np.nonzero((known > 0.6) & (self.facing.max(0) > 0.5) & ~self.hair & ~self.face)[0]
            for on in self.badges if len(sure) > 200 else ():
                seen = on[(known[on] > 0.6) & (self.facing.max(0)[on] > 0.5)]
                if len(seen) > 3 and np.median(strange(col[seen], other[seen])) > 0.4:
                    other[on] = col[sure[cKDTree(self.s.X[sure]).query(self.s.X[on])[1]]]
        self.known = known
        if self.texture:
            strands = self.smooth(col, k * 20)  # between its strands the library's hair has no colour that means anything
            if self.two is not None:
                h = self.hairy(strands)[:, None]
                strands = strands * h + self.two[0] * (1 - h)
            other = np.where(self.hair[:, None], strands, other)
        else:
            other = self.smooth(col, k * 20)
        self.color = np.clip(col * k[:, None] + other * (1 - k[:, None]), 0, 1)
        return self

    # ------------------------------------------------------------ the photo, moved onto the body

    def settle(self, v, picture, keep=1.0):
        """The last little shift of a photo, so that it lies exactly on the body: v.on (its colours as the body's own picture), v.cover (its matte), v.nrm (directions)"""
        s, per = self.s, v.per
        v.face, v.bary, v.depth = v.see(s)
        mask = v.face >= 0
        flow, sure = follow(picture, v.cut(), per)
        sure = sure * mask * (np.linalg.norm(flow, axis=2) < 2.5 * per)
        P, O, D = outline(mask, v.matte, 3.0 * per)
        x, y = P[:, 0].astype(int), P[:, 1].astype(int)
        edge, w = np.zeros((*mask.shape, 2), np.float32), np.zeros(mask.shape, np.float32)
        np.add.at(edge, (y, x), O * D[:, None])
        np.add.at(w, (y, x), 1)
        r = min(0.5 * per, 5)
        ew = cv2.GaussianBlur(w, (0, 0), r)
        ed = cv2.GaussianBlur(edge, (0, 0), r) / np.maximum(ew, 1e-6)[..., None]
        k = np.clip(ew / (0.2 / r), 0, 1)
        total = sure + 3 * k
        u = (flow * sure[..., None] + ed * 3 * k[..., None]) / np.maximum(total, 1e-6)[..., None]
        u = spread(u.astype(np.float32), np.clip(total, 0, 1).astype(np.float32))
        v.u = cv2.GaussianBlur(u, (0, 0), min(0.5 * per, 5)) * keep
        return self.put(v)

    def put(self, v):
        """lays a photo down by the shift that was found for it"""
        s, c, per, u = self.s, v.c, v.per, v.u
        yy, xx = np.mgrid[0:c.h, 0:c.w].astype(np.float32)
        at = (xx + u[..., 0]).astype(np.float32), (yy + u[..., 1]).astype(np.float32)
        move = lambda a: cv2.remap(a.astype(np.float32), *at, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        # colours of the person only: along the outline the wall shines through, so there the colour comes from a little further in
        inner = np.clip(cv2.distanceTransform((v.matte > 0.5).astype(np.uint8), cv2.DIST_L2, 5) - min(0.5 * per, 3), 0, 1)
        person = spread(v.rgb.astype(np.float32), inner.astype(np.float32), 5)
        person = v.rgb * inner[..., None] + person * (1 - inner[..., None])
        v.on, v.cover = np.clip(move(person), 0, 1), np.clip(move(v.matte), 0, 1)
        # Cloth as pale as the wall is taken for the wall now and then, above all the inside of an apron. Where the body is, and nobody within a finger's breadth, it was
        # the network that was wrong: this photo knows nothing there.
        gone = cv2.distanceTransform((v.cover < 0.5).astype(np.uint8), cv2.DIST_L2, 5) / per
        v.lost = np.where(v.face >= 0, np.clip((gone - 0.8) / 0.6, 0, 1), 0).astype(np.float32)
        if v.gain is not None:
            v.on = np.clip(v.on * v.gain, 0, 1)
        if self.clear:
            v.on = unveiled(v.on)
            if self.dye is not None:
                hit, k = v.face >= 0, np.ones((*v.face.shape, 3), np.float32)
                k[hit] = (self.dye[s.place[s.I[v.face[hit]]]] * v.bary[hit][..., None]).sum(1)
                v.on = shown(light(v.on) * k)
        v.nrm = relief(s, v, v.face, v.bary, u)
        return v

    def unveil(self, dye=None):
        """From the colours of the photographs to those of the things in them; the last step before the blobs. dye: factors for the light of each place"""
        if not self.clear:
            self.clear, self.dye = True, dye
            together(self.put, self.views)
            self.finish()
        return self

    def lay(self, times=2, only=None):
        """all photos onto the body, each over what the others say"""
        for _ in range(times):
            together(lambda v: self.settle(v, self.picture(v.c, only=v.only)[0]), [v for v in self.views if only is None or v in only])
            self.finish()
        return self

    def match(self, v, large=4.0, tone=None):
        """Another photo has a little other light and colour. In the large it takes those of the photos before it, its details stay.
        tone: one and the same change for the hand in it, instead of what is measured here.  ->  how much it was, the change in the middle"""
        v.gain = None
        self.settle(v, self.picture(v.c, only=v.only)[0])
        old, hit, known = self.picture(v.c, only=v.only)
        m = v.face >= 0
        hand = np.zeros(hit.shape, np.float32)
        if v.only is not None:
            hand[m] = (hold(self.s)[self.s.place[self.s.I[v.face[m]]]] * v.bary[m]).sum(1)
        look = np.zeros(hit.shape)
        look[m] = np.clip(-(unit((self.s.normals()[self.s.place[self.s.I[v.face[m]]]] * v.bary[m][..., None]).sum(1)) @ v.c.R[2]), 0, 1)
        sure = (hit * np.clip((known - 0.5) / 0.4, 0, 1) * (v.fade > 0.15) * np.clip((look - 0.3) / 0.3, 0, 1)).astype(np.float32)
        r = np.nan_to_num(np.log((old + 0.03) / (v.on + 0.03))).astype(np.float32)
        those = (sure > 0.3) & ((hand > 0.5) if v.only is not None else True)
        middle = np.array([np.median(r[..., k][those]) if those.sum() > 200 else 0 for k in range(3)], np.float32)
        # light and colour of a photo differ a little and softly; whatever differs much is another thing in the same place, a hand before the thigh
        sure = sure * np.exp(-((np.abs(r - middle).max(2) / 0.22) ** 2)).astype(np.float32)
        r = middle + np.clip(r - middle, -0.25, 0.25)
        k = cv2.GaussianBlur(sure, (0, 0), large * v.per)[..., None]
        g = cv2.GaussianBlur(r * sure[..., None], (0, 0), large * v.per) / np.maximum(k, 1e-4)
        t = np.clip(k / 0.15, 0, 1)
        g = g * t + middle * (1 - t)
        grey = g.mean(2, keepdims=True)
        g = np.clip(grey, -0.35, 0.35) + np.clip(g - grey, -0.12, 0.12)
        if tone is not None:  # that is for the hand itself; its sleeve is matched like everything else
            hand = cv2.GaussianBlur(np.clip(hand * 2 - 0.5, 0, 1), (0, 0), 2)[..., None]
            g = g * (1 - hand) + np.asarray(tone, np.float32) * hand
        v.gain = np.exp(g).astype(np.float32)
        v.on = np.clip(v.on * v.gain, 0, 1)
        return float(np.abs(g[m]).mean()), middle

    # ------------------------------------------------------------ pictures of it

    def at(self, t, b, x=None, face=None, what='on'):
        """what is painted at places on triangles (t: three places of the mesh, b: where between them), and how well it is known"""
        x = (self.s.X[t] * b[..., None]).sum(1) if x is None else x
        total, out = np.zeros(len(x)), np.zeros((len(x), 3))
        mean = lambda a: (a[t] * b).sum(1)
        if what == 'nrm':
            other = (self.s.normals()[t] * b[..., None]).sum(1)
        else:
            other = (self.color[t] * b[..., None]).sum(1)
            if self.texture and face is not None:
                lent = np.exp((self.tone[t] * b[..., None]).sum(1)) * (self.s.texture(face, b)[:, :3] + 0.03) - 0.03
                other = np.where(self.hair[t[:, :1]], other, lent)
        for i, (v, w) in enumerate(zip(self.views, self.W)):
            k = mean(w)
            m = k > 1e-3
            if m.any():
                p = v.c(x[m])
                c, k = sample(getattr(v, what), p[:, 0] - 0.5, p[:, 1] - 0.5), k[m]
                if what == 'on' and self.texture and face is not None:
                    low, hair = mean(self.facing[i])[m], self.hair[t[m, 0]]
                    q = np.nonzero((low < 0.75) & ~hair)[0]
                    j = np.nonzero(m)[0][q]
                    k[q] *= self.belief(c[q], other[j], low[q], ((self.pattern * ~self.risky[i])[t[j]] * b[j]).sum(1), face=self.face[t[j, 0]])
                    k[hair] *= self.hairy(c[hair])
                out[m] += c * k[:, None]
                total[m] += k
        sure = np.clip((total - 0.05) / 0.3, 0, 1)
        out = out / np.maximum(total, 1e-6)[:, None]
        return out * sure[:, None] + np.clip(other, -1 if what == 'nrm' else 0, 1) * (1 - sure[:, None]), sure

    def picture(self, c, fine=1, only=None, back=GREY):
        """The body from any side, painted straight from the photographs, pixel by pixel.  ->  picture (floats), mask, how well each pixel is known"""
        s = self.s
        big = c.crop(0, 0, c.w, c.h, fine)
        face, bary, _ = s.seen(big, None, only)
        hit = face >= 0
        f = face[hit]
        col, sure = self.at(s.place[s.I[f]], bary[hit], face=f)
        im, known = np.full((big.h, big.w, 3), back, np.float32), np.zeros((big.h, big.w), np.float32)
        im[hit], known[hit] = col, sure
        if fine > 1:
            shrink = lambda a: a.reshape(c.h, fine, c.w, fine, -1).mean((1, 3))
            im, hit, known = shrink(im), shrink(hit.astype(np.float32))[..., 0], shrink(known)[..., 0]
        return im, hit, known


def begin(s, views, texture=True):
    """the first painting: nobody can be asked yet but the library's own pictures (or, for other clothes, only the outline)"""
    p = Paint(s, views, texture)
    for v in views:
        p.settle(v, drawn(s, v.c, fine=1, only=v.only)[0].astype(np.float32) / 255 if texture else v.cut())
    return p.finish()
