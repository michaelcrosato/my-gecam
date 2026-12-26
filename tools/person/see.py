"""What a photograph says about the body in it: which way every bit of surface looks, how far away it is, and where the person ends.

The network is DAViD (Microsoft, MIT licence, trained on Microsoft's own computer-made people): 1.4 seconds a look on the processor. It takes 2.4 GB, and a process
never gives memory back entirely; so it runs in one of its own (`read`) that is gone when all pictures of a sheet have been looked at."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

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
        o.enable_cpu_mem_arena = o.enable_mem_pattern = False
        o.add_session_config_entry('session.disable_prepacking', '1')
        _net = ort.InferenceSession(str(weights), o, providers=['CPUExecutionProvider'])
    return _net


def read(weights, pictures, finer=0.5):
    """understand() for many pictures, in a process of its own.  ->  a list of (normals, matte)"""
    with tempfile.TemporaryDirectory() as d:
        a, b = Path(d) / 'in.npz', Path(d) / 'out.npz'
        np.savez(a, finer=-1 if finer is None else finer, **{f'p{i}': p for i, p in enumerate(pictures)})
        r = subprocess.run([sys.executable, __file__, str(weights), str(a), str(b)], stderr=subprocess.PIPE, text=True)
        if r.returncode:  # -9: the system took it away because the memory was full
            raise SystemExit(f'gecam person: the network could not look at the photographs ({"not enough memory: it needs 3 GB" if r.returncode in (-9, 137) else f"exit {r.returncode}"}).\n{r.stderr.strip()[-800:]}\n  Fix: free some memory and run the same command again; it goes on from here')
        with np.load(b) as z:
            return [(z[f'n{i}'], z[f'm{i}']) for i in range(len(pictures))]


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


if __name__ == '__main__':
    weights, a, b = sys.argv[1:]
    with np.load(a) as z:
        finer, pictures = float(z['finer']), [z[f'p{i}'] for i in range(len(z.files) - 1)]
    out = {}
    for i, p in enumerate(pictures):
        out[f'n{i}'], out[f'm{i}'] = (v.astype(np.float16) for v in understand(weights, p, finer if finer > 0 else None))
    np.savez(b, **out)
