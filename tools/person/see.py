"""What a photograph says about the body in it: which way every bit of surface looks, how far away it is, and where the person ends.

The network is DAViD (Microsoft, MIT licence, trained on Microsoft's own computer-made people): 1.4 seconds a look on the processor."""
import os

import cv2
import numpy as np

SIDE = 512
_net = None


def net(weights):
    global _net
    if _net is None:
        import onnxruntime as ort
        o = ort.SessionOptions()
        o.intra_op_num_threads = int(os.environ.get('OMP_NUM_THREADS', 8))
        _net = ort.InferenceSession(str(weights), o, providers=['CPUExecutionProvider'])
    return _net


def forget():
    """gives the network's 2.5 GB back"""
    global _net
    _net = None


def look(weights, rgb):
    """rgb: a square piece of a photo, bytes -> normals (x right, y up, z to the viewer), depth, how much of each pixel is person"""
    n, s = rgb.shape[0], net(weights)
    x = cv2.resize(rgb[..., ::-1], (SIDE, SIDE), interpolation=cv2.INTER_AREA if n > SIDE else cv2.INTER_CUBIC).astype(np.float32) / 255
    d, m, a = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})
    up = lambda v: cv2.resize(v, (n, n), interpolation=cv2.INTER_CUBIC if n > SIDE else cv2.INTER_AREA)
    return up(m[0].transpose(1, 2, 0)), up(d[0]), np.clip(up(a[0, 0]), 0, 1)


def understand(weights, rgb, finer=0.5):
    """The whole picture, looked at once as a whole and then in overlapping pieces where the person is (`finer`: their share of the longer side; None: no
    second look). The finer look counts more.  ->  normals, matte"""
    h, w = rgb.shape[:2]
    n = max(h, w)
    t, l = (n - h) // 2, (n - w) // 2
    big = cv2.copyMakeBorder(rgb, t, n - h - t, l, n - w - l, cv2.BORDER_REPLICATE)
    m, _, a = look(weights, big)
    N, A, S = m.astype(np.float32), a.astype(np.float32), np.ones((n, n), np.float32)
    if finer:
        k = int(round(n * finer))
        ys, xs = np.nonzero(a > 0.5)
        # pieces side by side over the person, no more than it takes
        def steps(lo, hi):
            lo, hi = max(0, lo - 0.05 * k), min(n, hi + 0.05 * k)
            many = max(1, int(np.ceil((hi - lo - 0.2 * k) / (0.8 * k))))
            mid = (lo + hi) / 2 if many == 1 else np.linspace(lo + k / 2, hi - k / 2, many)
            return np.clip(np.atleast_1d(mid) - k / 2, 0, n - k).round().astype(int)
        edge = np.minimum(np.arange(k) + 0.5, k - np.arange(k) - 0.5) / k
        soft = np.clip(edge / 0.12, 0.02, 1)
        soft = (soft[:, None] * soft[None]).astype(np.float32) * 6
        for y in steps(ys.min(), ys.max()) if len(ys) else ():
            row = xs[(ys >= y) & (ys < y + k)]
            for x in steps(row.min(), row.max()) if len(row) else ():
                if (a[y:y + k, x:x + k] > 0.5).mean() < 0.02:
                    continue
                m, _, q = look(weights, big[y:y + k, x:x + k])
                N[y:y + k, x:x + k] += m * soft[..., None]
                A[y:y + k, x:x + k] += q * soft
                S[y:y + k, x:x + k] += soft
    N, A = (N / S[..., None])[t:t + h, l:l + w], (A / S)[t:t + h, l:l + w]
    return N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-6), A


def to_world(normals, camera):
    """from the viewer's axes into the person's space"""
    R = camera.R
    return normals[..., :1] * R[0] - normals[..., 1:2] * R[1] - normals[..., 2:] * R[2]
