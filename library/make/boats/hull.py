# The shape of a hull out of a few curves, as a boatbuilder's drawing has them: the line of the stem, the line where the stern ends, the main frame amidships, the transom, and how full the bow and
# the run aft are at each height. half(z, y) is half the breadth there; lines() gives points along the planks from bow to stern, so that a grid of them is planked as real hulls are.
import numpy as np
from kit import pchip, unit
class Hull:
    """stem, stern: [(height, z)]; main, transom: [(height, half breadth)], transom from its lowest point up; entry, fine, run, runp: [(height, metres | power)]; deck, rail: heights at (stem, lowest point, transom); low: where the sheer is lowest, share of the length"""
    def __init__(s, stem, stern, main, transom, entry, fine, run, runp, deck, rail, keel, low=.56, half0=.075, bend=(2.2, 2.2)):
        f = lambda t: pchip(*zip(*t)); s.stem, s.stern, s.main, s._tr, s.entry, s.fine, s.run, s.runp = (f(x) for x in (stem, stern, main, transom, entry, fine, run, runp)); s.t0 = transom[0][0]; s.half0, s.deck, s.rail, s.keel, s.low, s.bend = half0, deck, rail, keel, low, bend
    def transom(s, y): y = np.asarray(y, float); return np.where(y < s.t0, s.half0, s._tr(np.maximum(y, s.t0)))
    def half(s, z, y):
        z, y = np.broadcast_arrays(np.asarray(z, float), np.asarray(y, float)); M = np.maximum(s.main(y), s.half0); q = np.clip((z - s.stem(y)) / s.entry(y), 0, 1); b = s.half0 + (M - s.half0) * (1 - (1 - q) ** s.fine(y)); q = np.clip((s.stern(y) - z) / s.run(y), 0, 1); T = np.minimum(s.transom(y), M); return b * (T + (M - T) * (1 - (1 - q) ** s.runp(y))) / M
    def _girth(s, y0, y1, at, n):
        """n heights between y0 and y1 that lie evenly along a frame"""
        y = np.linspace(y0, y1, 400); L = np.concatenate([[0], np.cumsum(np.hypot(np.diff(y), np.diff(at(y))))]); return np.interp(np.linspace(0, L[-1], n), L, y)
    def rise(s, t): return np.clip((s.low - t) / s.low, 0, 1) ** s.bend[0], np.clip((t - s.low) / (1 - s.low), 0, 1) ** s.bend[1]
    def line(s, h, t):
        """points of one line whose heights at stem, lowest point and stern are h; t: share of the way aft"""
        t = np.asarray(t, float); a, c = s.rise(t); y = h[1] + (h[0] - h[1]) * a + (h[2] - h[1]) * c; z0, z1 = s.stem(h[0]), s.stern(h[2]); z = z0 + t * (z1 - z0); return np.stack([s.half(z, y), y, z], -1)
    def at(s, h, z):
        """the point of such a line at z"""
        t = (np.asarray(z, float) - s.stem(h[0])) / (s.stern(h[2]) - s.stem(h[0])); return s.line(h, np.clip(t, 0, 1))
    def heights(s, n, up=0):
        """heights (stem, middle, stern) of n lines from the keel to the deck, and `up` more to the rail"""
        A = s._girth(s.keel[0], s.deck[0], lambda y: s.stem(y), n), s._girth(s.keel[1], s.deck[1], s.main, n), s._girth(s.keel[2], s.deck[2], s.transom, n); H = np.stack(A, 1)
        if up: H = np.r_[H, np.array([[a + (b - a) * k / up for a, b in zip(s.deck, s.rail)] for k in range(1, up + 1)])]
        return H
    def surface(s, H, t, out=0.):
        """rows of points along the lines H, out: metres outside the planks (negative: inside)"""
        P = np.stack([s.line(h, t) for h in H], 1); return P + s.normals(P) * out if out else P
    def normals(s, P):
        e = 1e-3; x, y, z = P[..., 0], P[..., 1], P[..., 2]; dz, dy = (s.half(z + e, y) - s.half(z - e, y)) / (2 * e), (s.half(z, y + e) - s.half(z, y - e)) / (2 * e); return unit(np.stack([np.ones_like(x), -dy, -dz], -1))
