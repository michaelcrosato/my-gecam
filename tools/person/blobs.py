"""Turns the painted body into soft blobs, and sharpens them until their picture is the photographs'.

Every blob lies on the skin or the cloth: a flat ellipse, thin along the way the surface looks, with one colour. It may slide, turn, stretch and lift
off a little; it keeps the joints and weights of the bit of surface it was born on."""
import os
import time

import cv2
import numpy as np
import torch
from scipy.spatial import cKDTree

from body import Camera, sample, tensor, unit
from shape import hold, neighbours, together
from pack import shares
from splat import draw, flat

THREADS = int(os.environ.get('OMP_NUM_THREADS', 8))
THIN = 0.18  # thickness against the shorter side
CLOTHES, FACE, HAIR, MOUTH, LID, HAND, SKIN, SHOES = range(8)
ROUGH = np.array([0.88, 0.55, 0.62, 0.35, 0.55, 0.6, 0.6, 0.6])


def scatter(s, wish, n, seed=1, only=None):
    """n places on the surface, thick where `wish` (per place of the mesh) is high, evenly apart.  ->  triangle, where in it, how far apart"""
    rng = np.random.default_rng(seed)
    t = s.place[s.I]
    a, b, c = s.X[t[:, 0]], s.X[t[:, 1]], s.X[t[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    p = area * wish[t].mean(1)
    if only is not None:
        p = p * only
    many = int(n * 4)
    f = rng.choice(len(t), many, p=p / p.sum())
    r = np.sqrt(rng.random(many))
    q = rng.random(many)
    w = np.stack([1 - r, r * (1 - q), r * q], 1)
    x = (s.X[t[f]] * w[..., None]).sum(1)
    d = np.maximum((wish[t[f]] * w).sum(1), 1e-6)
    want = np.sqrt((p.sum() / n) / d)  # how far apart they should be here
    # One after the other: stay only where there is room all round; the room shrinks until there are enough. The closely covered places come first, and everybody asks for the room
    # he needs himself: in a random order one large blob from beside the lips could sweep a finger's breadth of them away, and it was luck who came out whole.
    tree = cKDTree(x)
    order = rng.permutation(many)
    order = order[np.argsort(np.round(3 * np.log2(want[order])), kind='stable')]
    lo, hi, best = 0.3, 1.2, None
    for _ in range(10):
        k = (lo + hi) / 2
        free, there, keep = np.ones(many, bool), np.zeros(many, bool), []
        near = tree.query_ball_point(x, want * k, workers=THREADS)
        for i in order:
            if free[i] and not there[near[i]].any():
                keep.append(i)
                there[i] = True
                free[near[i]] = False
        if len(keep) >= n:
            lo, best = k, keep
        else:
            hi = k
    keep = rng.permutation(np.array(best or keep))[:n]  # the few too many go anywhere
    return f[keep], w[keep], want[keep]


class Blobs(torch.nn.Module):
    FIXED, FREE = ('x0', 'n', 'T', 'size', 'born', 'first', 'low', 'high', 'both'), ('move', 'a', 'b', 'c', 'color', 'alpha')

    def __init__(self, x, n, size, color, alpha=0.9, low=None, high=None):
        """x: places, n: which way the surface looks, size: metres to each side, low, high: how small and how large it may become (logarithm of its share)"""
        super().__init__()
        n = unit(n)
        up = np.where(np.abs(n[:, 1:2]) < 0.9, [[0, 1, 0]], [[1, 0, 0]])
        u = unit(np.cross(up, n))
        k = len(x)
        self.register_buffer('x0', tensor(x)), self.register_buffer('n', tensor(n))
        self.register_buffer('T', tensor(np.stack([u, np.cross(n, u)], 2)))  # n x 3 x 2
        self.register_buffer('size', tensor(size)), self.register_buffer('born', torch.arange(k))
        self.register_buffer('first', tensor(np.clip(color, 0.004, 0.996)))  # the colour painted there: whoever is hardly seen keeps it
        self.register_buffer('both', torch.zeros(k, dtype=torch.bool))  # hair is seen from both sides
        self.register_buffer('low', torch.full((k,), -1.6) if low is None else tensor(low))
        self.register_buffer('high', torch.full((k,), 1.0) if high is None else tensor(high))
        P = lambda v: torch.nn.Parameter(tensor(v))
        self.move = P(np.zeros((k, 3)))  # along the surface twice, and off it; in sizes
        self.a, self.b, self.c = P(np.zeros(k)), P(np.zeros(k)), P(np.zeros(k))
        self.color, self.alpha = P(np.clip(color, 0.004, 0.996)), P(np.full(k, np.log(alpha / (1 - alpha))))

    def forward(self):
        m = self.move * self.size[:, None]
        x = self.x0 + (self.T @ m[:, :2, None])[..., 0] + self.n * m[:, 2:]
        a, c = self.size * self.a.exp(), self.size * self.c.exp()
        L = torch.zeros(len(x), 2, 2)
        L[:, 0, 0], L[:, 1, 0], L[:, 1, 1] = a, self.size * self.b, c
        M = self.T @ L
        thin = THIN * torch.minimum(a, c).detach() + 0.0003
        S = M @ M.transpose(1, 2) + (thin ** 2)[:, None, None] * self.n[:, :, None] * self.n[:, None]
        return x, S, torch.sigmoid(self.alpha) * 0.985, self.color


def like(a, b, w, k=11, s=1.5):
    """1 - structural similarity, weighted per pixel (h x w x 3 pictures)"""
    g = torch.exp(-(torch.arange(k) - k // 2) ** 2 / (2 * s * s)).float()
    g = g / g.sum()
    n = a.shape[2]
    A, B = a.permute(2, 0, 1)[None], b.permute(2, 0, 1)[None]
    blur = lambda v: torch.nn.functional.conv2d(torch.nn.functional.conv2d(v, g.view(1, 1, 1, k).expand(n, 1, 1, k), groups=n, padding=(0, k // 2)), g.view(1, 1, k, 1).expand(n, 1, k, 1), groups=n, padding=(k // 2, 0))
    ma, mb = blur(A), blur(B)
    va, vb, ab = blur(A * A) - ma ** 2, blur(B * B) - mb ** 2, blur(A * B) - ma * mb
    q = ((2 * ma * mb + 1e-4) * (2 * ab + 9e-4)) / ((ma ** 2 + mb ** 2 + 1e-4) * (va + vb + 9e-4))
    return ((1 - q[0].mean(0)) * w).sum() / w.sum().clamp(min=1)


class Target:
    """what a camera should see: colours, how much each pixel counts, and the outline; cut down to the person"""

    def __init__(self, camera, rgb, weight, cover, scale=1.0, own=None, bent=None, tight=None):
        """own: which blobs this picture shows, if not all; bent: the pose it was made in, as a matrix and a step for every blob;
        tight: how much more than elsewhere a hole would count"""
        ys, xs = np.nonzero(cover > 0.05)
        m = 6
        x0, x1, y0, y1 = max(0, xs.min() - m), min(camera.w, xs.max() + m), max(0, ys.min() - m), min(camera.h, ys.max() + m)
        cut = lambda a: np.ascontiguousarray(a[y0:y1, x0:x1]).astype(np.float32)
        self.c = camera.crop(x0, y0, x1 - x0, y1 - y0, scale)
        fit = lambda a: cv2.resize(cut(a), (self.c.w, self.c.h), interpolation=cv2.INTER_AREA) if scale != 1 else cut(a)
        self.rgb, self.w, self.cover, self.tight = (torch.from_numpy(fit(a)) for a in (rgb, weight, cover, np.ones_like(cover) if tight is None else tight))
        self.own, self.bent = own, bent

    def draw(self, blobs, paint=None):
        """the blobs as this camera sees them  ->  picture, what is left of the background"""
        x, S, alpha, color = blobs()
        n, born = blobs.n, blobs.born
        if self.own is not None:
            alpha = alpha * self.own[born]
        if self.bent is not None:
            M, t = self.bent[0][born], self.bent[1][born]
            x, S, n = (M @ x[..., None])[..., 0] + t, M @ S @ M.transpose(1, 2), torch.nn.functional.normalize((M @ n[..., None])[..., 0], dim=1)
        # the engine leaves out what looks away from the lens
        eye = torch.as_tensor(self.c.eye, dtype=torch.float32)
        away = (n * torch.nn.functional.normalize(eye - x.detach(), dim=1)).sum(1) < -0.3
        alpha = torch.where(away & ~blobs.both, torch.zeros(()), alpha)
        mu, cov, z = flat(self.c, x, S)
        return draw(mu, cov, alpha, color if paint is None else paint, z, self.c.w, self.c.h)


def sharpen(blobs, targets, steps, log=print, lift=0.35, seed=3, rate=1.0, moves=(0.2, 0.32, 0.44, 0.56), share=0.05):
    """The fit itself: one photo after the other, over changing backgrounds, so that nothing can hide in them.
    At `moves` (parts of the way) the blobs nobody misses go to where the picture is still worst."""
    rng = np.random.default_rng(seed)
    lr = dict(move=0.03, a=0.02, b=0.02, c=0.02, color=0.008, alpha=0.06)
    opt = torch.optim.Adam([dict(params=[getattr(blobs, k)], lr=v * rate, base=v * rate) for k, v in lr.items()], eps=1e-12, betas=(0.9, 0.99))
    t0, told, order = time.time(), [], None
    jumps = {int(m * steps) for m in moves} if share else set()
    n = len(blobs.x0)
    for k in range(steps):
        i = k % len(targets)
        if i == 0:
            order = rng.permutation(len(targets))
        t = targets[order[i]]
        for g in opt.param_groups:
            g['lr'] = g['base'] * (0.1 ** max(0, (k / steps - 0.55) / 0.45))
        im, left = t.draw(blobs)
        color = blobs.color
        back = torch.tensor(rng.random(3), dtype=torch.float32)
        want = t.rgb * t.cover[..., None] + back * (1 - t.cover[..., None])
        got = im + left[..., None] * back
        wsum = t.w.sum().clamp(min=1)
        d = (got - want).abs().mean(2)
        size = t.cover.sum().clamp(min=1)
        out = (1 - left - t.cover).abs()
        loss = 0.75 * (d * t.w).sum() / wsum + 0.25 * like(got, want, t.w) + 0.35 * (out * t.tight).sum() / size
        m, a, c = blobs.move, blobs.a, blobs.c
        stay = (m[:, :2] ** 2).mean() * 0.02 + ((m[:, 2] / lift) ** 2).mean() * 0.004
        form = (4 * torch.relu(a - blobs.high) ** 2 + 4 * torch.relu(c - blobs.high) ** 2 + 4 * torch.relu(blobs.low - a) ** 2 + 4 * torch.relu(blobs.low - c) ** 2).mean() * 0.05 + (torch.relu(blobs.b.abs() - 1.5) ** 2).mean() * 0.05
        solid = (1 - torch.sigmoid(blobs.alpha)).mean() * 0.004
        # hidden blobs must not wander: they come to light when the body bends
        calm = ((color - blobs.first) ** 2).mean() * 0.15 + (a ** 2 + c ** 2 + blobs.b ** 2).mean() * 0.002
        opt.zero_grad(set_to_none=True)
        (loss + stay + form + solid + calm).backward()
        opt.step()
        with torch.no_grad():
            blobs.color.clamp_(0.002, 0.998)
            # How large one may be is more than a wish: skin under a sleeve grew to a hand's width to stop up the sleeve from inside, and stood out of it as a haze.
            for q in (blobs.a, blobs.c):
                q.copy_(torch.minimum(q, blobs.high + 0.1))
            blobs.b.clamp_(-1.5, 1.5)
        told.append(float(loss))
        if k + 1 in jumps:
            _relocate(blobs, opt, targets, int(n * share), rng)
        if (k + 1) % max(1, steps // 4) == 0:
            log(f'  {k + 1} steps, {time.time() - t0:.0f} s: off by {np.mean(told[-len(targets):]):.4f}')
    return blobs


def _relocate(blobs, opt, targets, many, rng):
    """the blobs that show least are set beside those whose surroundings are still most wrong"""
    n = len(blobs.x0)
    wrong, shown = np.zeros(n), np.zeros(n)
    for t in targets:
        with torch.no_grad():
            im, left = t.draw(blobs)
            err = (((im + left[..., None] * 0.5) - (t.rgb * t.cover[..., None] + 0.5 * (1 - t.cover[..., None]))).abs().mean(2) + 0.5 * (1 - left - t.cover).abs()) * t.w
        # how much of each blob is seen, and how much is wrong there: the change of a made-up colour
        paint = torch.zeros(n, 2, requires_grad=True)
        im, _ = t.draw(blobs, paint)
        per = (t.c.f / t.c.far) ** 2
        (im * torch.stack([err, t.w], 2)).sum().backward()
        wrong += paint.grad[:, 0].numpy() / per
        shown += paint.grad[:, 1].numpy() / per
    size = blobs.size.numpy() ** 2
    use = shown / size + 1e-3 * rng.random(n)
    idle = np.argsort(use)[:many]
    idle = idle[use[idle] < 0.8]
    worst = np.argsort(-wrong)
    worst = worst[~np.isin(worst, idle)][:len(idle)]
    with torch.no_grad():
        i, j = torch.from_numpy(idle), torch.from_numpy(worst)
        u = torch.randn(len(i), 2) * 0.6
        for k in Blobs.FIXED:
            getattr(blobs, k)[i] = getattr(blobs, k)[j]
        for k in Blobs.FREE:
            p = getattr(blobs, k)
            p[i] = p[j]
            st = opt.state[p]
            for q in ('exp_avg', 'exp_avg_sq'):
                st[q][i] = 0 if q == 'exp_avg' else st[q][j]
        s0, s1 = blobs.a[j].exp(), blobs.c[j].exp()
        blobs.move[i, :2] += u * torch.stack([s0, s1], 1)
        blobs.move[j, :2] -= u * torch.stack([s0, s1], 1) * 0.5
        for q in (blobs.a, blobs.c):
            q[i] -= 0.35
            q[j] -= 0.35
        blobs.b[i] *= 0.7
        blobs.b[j] *= 0.7


@torch.no_grad()
def shot(blobs, c, back=0.74, soft=0.2, colors=None):
    """a picture of blobs (a Blobs, or places, shapes, opacities and colours)  ->  picture, how much of each pixel they cover"""
    x, S, alpha, color = blobs() if callable(blobs) else (tensor(v) for v in blobs)
    mu, cov, z = flat(c, x, S, soft)
    im, left = draw(mu, cov, alpha, color if colors is None else tensor(colors), z, c.w, c.h)
    return (im + left[..., None] * back).numpy(), 1 - left.numpy()


# ---------------------------------------------------------------- what is where

def around(s, middle=(0, 0.9, 0), size=2.1, h=700):
    """cameras all round, also from above and below"""
    w = int(h * 0.75)
    return [Camera(t, w, h, h / size, middle=middle, lift=l) for l, n in ((0, 12), (35, 6), (-30, 6), (75, 2)) for t in np.arange(n) * 360 / n]


def exposure(s, cameras, X=None):
    """from how many sides each place can be seen, 0..1"""
    X = s.X if X is None else X
    out, N = np.zeros(len(X)), s.normals(X)
    for c in cameras:
        face, bary, depth = s.seen(c, X)
        p = c(X)
        far = cv2.erode(np.where(np.isfinite(depth), depth, 99).astype(np.float32), np.ones((3, 3), np.uint8))
        look = (N * c.rays(X)).sum(1)
        out += (sample(far[..., None], p[:, 0] - 0.5, p[:, 1] - 0.5)[:, 0] > p[:, 2] - 0.006) & (np.where(s.on_cards, np.abs(look), look) > 0.05)
    return out / len(cameras)


# what people do with their bodies at the most: arms up to 150 degrees, to the front, folded, crouched, seated, a long step, bent and twisted
def _far():
    r = np.radians
    both = lambda d: {('left' if s > 0 else 'right') + k: (x, s * y, s * z) for k, (x, y, z) in d.items() for s in (1, -1)}
    return (both({'Shoulder': (0, 0, r(12)), 'UpperArm': (0, 0, r(50)), 'UpperLeg': (0, 0, r(28))}),
            {**both({'UpperArm': (0, r(-75), r(35)), 'LowerArm': (0, r(-20), 0)}), **both({'UpperLeg': (r(-95), 0, r(15)), 'LowerLeg': (r(90), 0, 0)})},
            {**both({'UpperArm': (0, r(-60), r(-50)), 'LowerArm': (0, r(-130), 0), 'UpperLeg': (r(-122), 0, r(10)), 'LowerLeg': (r(148), 0, 0)}), 'spine': (r(20), 0, 0), 'chest': (r(15), 0, 0)},
            {**both({'UpperArm': (0, r(35), r(-55)), 'LowerArm': (0, r(-60), 0)}), 'leftUpperLeg': (r(-50), 0, 0), 'leftLowerLeg': (r(30), 0, 0), 'rightUpperLeg': (r(28), 0, 0), 'rightLowerLeg': (r(65), 0, 0), 'spine': (0, r(25), 0), 'neck': (0, r(40), 0)})


FAR = _far()
REST = {'leftUpperArm': (0, 0, -1.36), 'rightUpperArm': (0, 0, 1.36), 'leftLowerArm': (0, -0.25, 0), 'rightLowerArm': (0, 0.25, 0)}  # how people stand most of the time

SPEAKING = {**REST, 'jaw': (0.19, 0, 0)}
BLINK = {**REST, 'slide': {'leftLidTop': (0, -0.011, 0), 'rightLidTop': (0, -0.011, 0)}}  # as the engine does it


def in_motion(s, a, paint, f, w, per=260):
    """Pictures of the painted surface in other poses, with what each pose does to every blob (f, w: where it was born). So the blobs learn to stay closed."""
    t = s.place[s.I[f]]
    W = np.einsum('nk,nkj->nj', w, a.W[t])
    joint, share = shares(W)  # as roughly as the engine will have it
    W = np.zeros_like(W)
    np.add.at(W, (np.arange(len(W))[:, None], joint), share / 255)
    A = np.repeat(np.eye(4)[None], len(W), 0)
    A[:, :3] = np.einsum('nj,jab->nab', W, s.toT[:, :3])
    back = np.linalg.inv(A)
    # (turn, lift) of the cameras; who stands before somebody seated looks down on his thighs
    looks = [(REST, ((20, 0), (110, 0), (200, 0), (290, 0), (30, 50), (210, 50)))] + [(p, v) for p, v in zip(FAR, (((0, 0), (90, -20), (180, 0), (30, -45), (330, -45), (270, 10)), ((30, 0), (90, 10), (180, 0), (315, -25), (10, 45), (150, 45)), ((25, 5), (90, 0), (180, 10), (300, 0), (10, 50), (190, 40)), ((40, 0), (160, 0), (270, 0))))]
    def one(job):
        X, B, c = job
        big = c.crop(0, 0, c.w, c.h, 2)
        face, bary, _ = s.seen(big, X)
        hit = face >= 0
        t = s.place[s.I[face[hit]]]
        im = np.zeros((big.h, big.w, 6), np.float32)  # colour, cover, pull, not the inside of the mouth
        im[hit, :3], _ = paint.at(t, bary[hit], face=face[hit])
        im[hit, 3] = 1
        im[hit, 4] = (a.tear[t] * bary[hit]).sum(1)
        im[hit, 5] = (a.part[t] != MOUTH).all(1)
        im = im.reshape(c.h, 2, c.w, 2, 6).mean((1, 3))
        cover, skin = im[..., 3], np.where(im[..., 3] > 0, im[..., 5] / np.maximum(im[..., 3], 1e-3), 1) > 0.99
        M = np.einsum('nab,nbc->nac', B[:, :, :3], back[:, :3, :3])
        step = np.einsum('nab,nb->na', B[:, :, :3], back[:, :3, 3]) + B[:, :, 3]
        tight = 1 + 5 * np.clip(im[..., 4] - 1.3, 0, 1)
        return Target(c, im[..., :3] / np.maximum(cover, 1e-3)[..., None], (cover > 0.9) * skin * np.sqrt(tight), cover, bent=(tensor(M), tensor(step)), tight=tight * skin)
    jobs = []
    for pose, views in looks:
        X, _ = moved(s, pose, a.W)
        B = np.einsum('nj,jab->nab', W, s.body.moves(pose)[0][:, :3])
        lo, hi = X.min(0), X.max(0)
        size = np.linalg.norm(hi - lo) * 0.9
        jobs += [(X, B, Camera(turn, int(size * per), int(size * per), per, middle=(lo + hi) / 2, lift=lift)) for turn, lift in views]
    # and close: with the mouth open upper and lower lip must part cleanly, with the lids down the balls of the eyes must be gone
    J = s.body.J
    for pose, w, h, per, middle in ((SPEAKING, 200, 220, 1000, lambda P: P[J['head']] + [0, 0.045, 0.06]), (BLINK, 210, 90, 1500, lambda P: (P[J['leftEye']] + P[J['rightEye']]) / 2 + [0, 0, 0.02])):
        X, _ = moved(s, pose, a.W)
        G, _, P = s.body.moves(pose)
        B = np.einsum('nj,jab->nab', W, G[:, :3])
        jobs += [(X, B, Camera(turn, w, h, per, middle=middle(P))) for turn in (0, 40, 320)]
    return together(one, jobs)


def moved(s, turns, W):
    """the surface in another pose, and what each place's own joints make of a step along it. W: weights of all joints per place"""
    A = np.repeat(np.eye(4)[None], len(s.X), 0)
    A[:, :3] = np.einsum('nj,jab->nab', W, s.toT[:, :3])
    B = np.einsum('nj,jab->nab', W, s.body.moves(turns)[0][:, :3])
    back = np.linalg.inv(A)
    return np.einsum('nab,nb->na', B[:, :, :3], np.einsum('nab,nb->na', back[:, :3, :3], s.X) + back[:, :3, 3]) + B[:, :, 3], np.einsum('nab,nbc->nac', B[:, :, :3], back[:, :3, :3])


def eased(s, paint, W):
    """The library's cloth is glued to arm or trunk within a hand's width, so a raised arm tears it. A real shirt rides up along the whole side: there the weights
    change over a longer way."""
    J, near = s.body.J, np.zeros(len(s.X))
    for side in ('left', 'right'):
        at = s.joints[J[side + 'UpperArm']] + [0, -0.10, 0]
        near = np.maximum(near, np.exp(-(np.linalg.norm((s.X - at) / [1, 1.25, 1], axis=1) / 0.17) ** 2))
    trust = 0.6 * (1 - near) ** 2 + 0.012
    used = [k for k in range(W.shape[1]) if (W[:, k] * near).max() > 0.02]
    out = W.copy()
    out[:, used] = paint.smooth(W[:, used].astype(float), trust)
    out = np.clip(W + (out - W) * np.clip(near * 3, 0, 1)[:, None], 0, None)
    return (out / out.sum(1, keepdims=True)).astype(np.float32)


def torn(s, W):
    """how much further each place is drawn out, when somebody moves, than its own matrices tell its blob (1: not at all); and the poses that show it"""
    n, bent = len(s.X), [moved(s, t, W) for t in FAR]
    E = neighbours(s)
    d = s.X[E[:, 1]] - s.X[E[:, 0]]
    size = np.linalg.norm(d, axis=1)
    long, tear = np.maximum(size, 0.002), np.ones(n)
    for X, A in bent:
        true = np.linalg.norm(X[E[:, 1]] - X[E[:, 0]], axis=1)
        for k in (0, 1):
            own = np.maximum(np.linalg.norm(np.einsum('nab,nb->na', A[E[:, k]], d), axis=1), 0.25 * long)
            np.maximum.at(tear, E[:, k], np.where(size > 0.002, true / own, 1))
    return tear, bent


def lab(rgb):
    return cv2.cvtColor(np.clip(rgb, 0, 1).astype(np.float32)[None], cv2.COLOR_RGB2LAB)[0]


def skinlike(L):
    """a colour (or many) that bare skin can have under a grey sky"""
    L = np.asarray(L)
    strong, hue = np.hypot(L[..., 1], L[..., 2]), np.arctan2(L[..., 2], L[..., 1])
    return (strong > 8) & (strong < 42) & (hue > 0.25) & (hue < 1.3) & (L[..., 0] > 14)


class Atlas:
    """what each place of the surface belongs to: part of the person, how rough, how closely blobs should lie there"""

    def __init__(self, s, paint):
        self.s, self.paint = s, paint
        b, J, n = s.body, s.body.J, len(s.X)
        name = np.array(s.names)[s.V['part']]
        first = np.zeros(n, int)
        first[s.place] = np.arange(len(s.place))
        self.name = name[first]
        W = np.zeros((n, len(J)), np.float32)  # weights of all joints per place
        for k in range(4):
            np.maximum.at(W, (s.place, s.V['J'][:, k]), s.V['W'][:, k].astype(np.float32))
        self.W = W = W / W.sum(1, keepdims=True)
        joints = lambda *t: W[:, [k for q, k in J.items() if any(x in q for x in t)]].sum(1)
        close_ = [Camera(t, 500, 500, 1300, middle=s.joints[J['head']] + [0, 0.07, 0.02], lift=l) for t, l in ((0, 0), (25, 0), (335, 0), (60, 0), (300, 0), (0, 25), (0, -25), (180, 0), (120, 0), (240, 0))]
        self.exposed = exposure(s, around(s) + close_)
        self.W = W = eased(s, paint, W)
        # Where two bones pull, so much closer blobs must lie, or gaps open
        tear, bent = torn(s, W)
        self.ever = np.max([self.exposed, *[exposure(s, around(s, size=2.8), X) for X, _ in bent]], 0)
        body_ = np.isin(self.name, ('cloth', 'gear', 'skin'))
        tear = np.where(body_, np.clip(tear, 1, 5), 1)
        self.tear = np.maximum(paint.smooth(tear[:, None], np.full(n, 0.25))[:, 0], 1)
        # rims of cuffs, collars and hats, fingers: a blob longer than a quarter of the bend's radius would stick out like a bristle
        E, N = neighbours(s), s.normals()
        bend = np.linalg.norm(N[E[:, 1]] - N[E[:, 0]], axis=1) / np.maximum(np.linalg.norm(s.X[E[:, 1]] - s.X[E[:, 0]], axis=1), 0.003)
        most = np.zeros(n)
        for k in (0, 1):
            np.maximum.at(most, E[:, k], bend)
        most = paint.smooth(most[:, None], np.full(n, 0.5))[:, 0]
        self.largest = np.clip(0.25 / np.maximum(most, 1), 0.0022, 0.02) * np.clip(self.tear, 1, 4) ** 1.5  # but armpits need them large
        # the library says what is bare skin and what are shoes: its roughness picture carries a code in red
        t = s.place[s.I]
        code, rough = np.zeros(n), np.full(n, 0.8)
        tex = s.texture(np.arange(len(s.I)), np.full((len(s.I), 3), 1 / 3), 'orm')
        for k in range(3):
            code[t[:, k]], rough[t[:, k]] = np.round(tex[:, 0] * 3), tex[:, 1]
        hand, foot, head = hold(s), joints('Foot', 'Toes'), W[:, J['head']] + W[:, J['jaw']] + W[:, J['leftEye']] + W[:, J['rightEye']] + W[:, J['lipBottom']:].sum(1)
        # the tone of the skin: nose, cheeks and brow, as the photo has them
        face = self.name == 'head'
        spots = [s.joints[J[k]] for k in ('nose', 'leftCheek', 'rightCheek', 'browMiddle')]
        d = np.min([np.linalg.norm(s.X - p, axis=1) for p in spots], 0)
        near = face & (d < 0.022) & (self.exposed > 0)
        L = lab(paint.color)
        tone = np.median(L[near], 0)
        self.tone = np.median(paint.color[near], 0)
        if not skinlike(tone):  # a mask, a visor or a balaclava: the hands, if they are bare, or anything that can be skin
            near = (hand > 0.8) & (self.exposed > 0.2) & skinlike(L)
            tone = np.median(L[near], 0) if near.sum() > 200 else np.array([62, 16, 15])
            self.tone = np.median(paint.color[near], 0) if near.sum() > 200 else np.array([0.72, 0.55, 0.49])
        off = np.sqrt(((L - tone)[:, 0] / 2.2) ** 2 + (L - tone)[:, 1] ** 2 + (L - tone)[:, 2] ** 2)
        bare = paint.smooth((off < 11).astype(float)[:, None], np.full(n, 0.6))[:, 0] > 0.5
        part = np.zeros(n, int)
        cloth = np.isin(self.name, ('cloth', 'gear'))
        body = np.isin(self.name, ('cloth', 'gear', 'skin'))
        part[self.name == 'skin'] = SKIN
        part[body & (code == 3)] = SHOES
        part[body & np.isin(code, (1, 2))] = CLOTHES
        part[body & ~cloth & (hand > 0.5)] = HAND
        part[body & (hand > 0.5) & (code == 0)] = HAND
        if not paint.texture:  # Other clothes than the library's: what has the colour of the face is bare, if it is bare in the library as well or goes on from there without a break.
            near = body & bare & (paint.smooth((code == 0).astype(float)[:, None], np.full(n, 0.3))[:, 0] > 0.3)
            for _ in range(80):  # a rust-red jacket has the colour of a face, too, but between it and the hand there is a cuff
                more = near | (body & (off < 7) & (paint.beside @ near.astype(float) > 0))
                if (more == near).all():
                    break
                near = more
            bare = np.where(body, near, bare)
            part[body & (code != 3)] = np.where(bare, np.where(hand > 0.5, HAND, SKIN), np.where(hand > 0.7, HAND, CLOTHES))[body & (code != 3)]
        part[face] = np.where(bare[face], np.where(head[face] > 0.45, FACE, SKIN), HAIR)
        part[self.name == 'eyes'] = FACE
        part[np.isin(self.name, ('hair', 'glasses'))] = HAIR
        lips = s.joints[J['lipTop']]
        inside = face & (self.exposed == 0) & (np.linalg.norm((s.X - lips - [0, 0, -0.03]) / [1, 1, 1.3], axis=1) < 0.06) & (s.X[:, 2] < lips[2] - 0.004)
        if hasattr(s, 'inner'):
            inside[s.inner[0][s.inner[1] > 0.5]] = True
        part[inside] = MOUTH
        self.part, self.hand, self.head, self.foot = part, hand, head, foot
        self.rough = np.where(paint.texture & (rough > 0.02), rough, ROUGH[part])
        # where the photos show fine things, there blobs lie closer
        fine = np.zeros(n)
        total = np.zeros(n)
        for v, w in zip(paint.views, paint.W):
            g = lab(v.on.reshape(-1, 3)).reshape(v.on.shape)[..., 0]
            k = v.per * 0.25  # details of a few millimetres
            band = cv2.GaussianBlur(g, (0, 0), max(0.5, k)) - cv2.GaussianBlur(g, (0, 0), max(1.5, 4 * k))
            e = np.sqrt(cv2.GaussianBlur(band ** 2, (0, 0), max(2, 4 * k)))
            p = v.c(s.X)
            fine += sample(e[..., None], p[:, 0] - 0.5, p[:, 1] - 0.5)[:, 0] * w
            total += w
        fine = np.where(total > 0.1, fine / np.maximum(total, 1e-6), np.nan)
        mid = np.nanmedian(fine)
        self.fine = np.clip(np.nan_to_num(fine / mid, nan=0.6), 0.25, 3)
        close = np.choose(part, [1.0, 3.2, 2.0, 0, 0, 3.2, 2.0, 1.1])
        high = s.X[:, 1] / b.info['height']  # chest and shoulders fill the picture, trousers seldom do
        close = close * np.interp(high, [0.1, 0.45, 0.56, 0.75, 1], [0.7, 0.75, 1.15, 1.5, 1.2])
        # Everybody looks at the face first: smooth as it is, it is never plain. Long hair is fine all over and would take what the lips need.
        fine = np.where(part == FACE, np.maximum(self.fine, 0.85), np.where(part == HAIR, np.minimum(self.fine, 1.6), self.fine))
        self.wish = close * (0.35 + 0.65 * fine) * np.clip(0.12 + self.ever / 0.06, 0.12, 1)
        lip = np.linalg.norm((s.X - (s.joints[J['lipTop']] + s.joints[J['lipBottom']]) / 2) / [1.3, 1, 1.5], axis=1)
        self.wish *= 1 + 1.3 * np.clip((0.028 - lip) / 0.01, 0, 1) * (part == FACE)  # lips stretch when they speak
        eyes = np.min([np.linalg.norm((s.X - s.joints[J[k]]) / [1.3, 1, 1.5], axis=1) for k in ('leftEye', 'rightEye')], 0)
        self.wish *= 1 + 1.5 * np.clip((0.024 - eyes) / 0.008, 0, 1) * (self.name != 'cloth')  # everybody looks at the eyes
        self.dense = np.clip(self.tear, 1, 2.5)  # so many more blobs, of the size they have elsewhere
        self.wish = self.wish * self.dense
        # Much hair takes many blobs. Whatever is left, the face has a tenth of all: a thin one lets through what lies behind it.
        tri = s.place[s.I]
        room = np.linalg.norm(np.cross(s.X[tri[:, 1]] - s.X[tri[:, 0]], s.X[tri[:, 2]] - s.X[tri[:, 0]]), axis=1) * self.wish[tri].mean(1)
        mine = room[(part[tri] == FACE).sum(1) >= 2].sum()
        if 0 < mine < 0.1 * room.sum():
            self.wish = np.where(part == FACE, self.wish * min((room.sum() - mine) / (9 * mine), 1.6), self.wish)
